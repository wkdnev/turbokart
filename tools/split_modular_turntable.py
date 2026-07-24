#!/usr/bin/env python3
"""Normalize aligned 3x3 combined, kart, and driver atlases into 104x88 layers."""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path

from PIL import Image


def discard_edge_fragments(
    image: Image.Image, edge: int = 3, alpha_threshold: int = 12
) -> Image.Image:
    """Remove small neighbouring sprites that bleed across a generated cell edge."""
    cleaned = image.copy()
    alpha = cleaned.getchannel("A")
    width, height = cleaned.size
    pixels = alpha.load()
    seen = bytearray(width * height)
    components: list[tuple[list[int], bool]] = []

    for y in range(height):
        for x in range(width):
            start = y * width + x
            if seen[start] or pixels[x, y] <= alpha_threshold:
                continue
            seen[start] = 1
            queue = deque([(x, y)])
            points: list[int] = []
            touches_edge = False
            while queue:
                px, py = queue.popleft()
                points.append(py * width + px)
                touches_edge |= (
                    px <= edge
                    or py <= edge
                    or px >= width - edge - 1
                    or py >= height - edge - 1
                )
                for nx, ny in ((px - 1, py), (px + 1, py), (px, py - 1), (px, py + 1)):
                    if nx < 0 or ny < 0 or nx >= width or ny >= height:
                        continue
                    offset = ny * width + nx
                    if seen[offset] or pixels[nx, ny] <= alpha_threshold:
                        continue
                    seen[offset] = 1
                    queue.append((nx, ny))
            components.append((points, touches_edge))

    if not components:
        return cleaned
    largest = max(range(len(components)), key=lambda index: len(components[index][0]))
    for index, (points, touches_edge) in enumerate(components):
        if index == largest or not touches_edge:
            continue
        for offset in points:
            pixels[offset % width, offset // width] = 0
    cleaned.putalpha(alpha)
    return cleaned


def clear_cell_border(image: Image.Image, border: int = 2) -> Image.Image:
    """Discard generation residue and neighbouring-cell bleed at atlas edges."""
    if border <= 0:
        return image
    cleaned = image.copy()
    alpha = cleaned.getchannel("A")
    width, height = cleaned.size
    alpha.paste(0, (0, 0, width, border))
    alpha.paste(0, (0, height - border, width, height))
    alpha.paste(0, (0, 0, border, height))
    alpha.paste(0, (width - border, 0, width, height))
    cleaned.putalpha(alpha)
    return cleaned


def union_box(boxes: list[tuple[int, int, int, int] | None]) -> tuple[int, int, int, int]:
    opaque = [box for box in boxes if box is not None]
    if not opaque:
        raise ValueError("turntable cell contains no opaque pixels")
    return (
        min(box[0] for box in opaque),
        min(box[1] for box in opaque),
        max(box[2] for box in opaque),
        max(box[3] for box in opaque),
    )


def aspect_crop(
    box: tuple[int, int, int, int], cell_w: int, cell_h: int, aspect: float
) -> tuple[int, int, int, int]:
    left, top, right, bottom = box
    width, height = right - left, bottom - top
    # A small source-space safety margin protects antialiased edge pixels.
    margin = max(3, round(max(width, height) * 0.015))
    left -= margin
    top -= margin
    right += margin
    bottom += margin
    width, height = right - left, bottom - top

    if width / height < aspect:
        target_w = round(height * aspect)
        grow = target_w - width
        left -= grow // 2
        right += grow - grow // 2
    else:
        target_h = round(width / aspect)
        grow = target_h - height
        top -= grow // 2
        bottom += grow - grow // 2

    # Shift rather than truncate whenever the expanded crop touches a cell edge.
    if left < 0:
        right -= left
        left = 0
    if right > cell_w:
        left -= right - cell_w
        right = cell_w
    if top < 0:
        bottom -= top
        top = 0
    if bottom > cell_h:
        top -= bottom - cell_h
        bottom = cell_h
    return max(0, left), max(0, top), min(cell_w, right), min(cell_h, bottom)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("combined", type=Path)
    parser.add_argument("kart", type=Path)
    parser.add_argument("driver", type=Path)
    parser.add_argument("output_dir", type=Path)
    parser.add_argument("--width", type=int, default=104)
    parser.add_argument("--height", type=int, default=88)
    parser.add_argument("--padding", type=int, default=6)
    parser.add_argument(
        "--flip-frames",
        default="",
        help="comma-separated frame indices whose authored handedness must be normalized",
    )
    args = parser.parse_args()
    flip_frames = {
        int(value) for value in args.flip_frames.split(",") if value.strip()
    }
    if not flip_frames.issubset(range(9)):
        raise ValueError("--flip-frames indices must be between 0 and 8")

    atlases = {
        "combined": Image.open(args.combined).convert("RGBA"),
        "kart": Image.open(args.kart).convert("RGBA"),
        "driver": Image.open(args.driver).convert("RGBA"),
    }
    sizes = {image.size for image in atlases.values()}
    if len(sizes) != 1:
        raise ValueError(f"atlas sizes must match, got {sorted(sizes)}")
    atlas_w, atlas_h = next(iter(sizes))
    if atlas_w % 3 or atlas_h % 3:
        raise ValueError("atlases must divide evenly into a 3x3 grid")

    cell_w, cell_h = atlas_w // 3, atlas_h // 3
    usable = (args.width - args.padding * 2, args.height - args.padding * 2)
    target_aspect = usable[0] / usable[1]
    output_dirs = {name: args.output_dir / name for name in (*atlases.keys(), "composed")}
    for directory in output_dirs.values():
        directory.mkdir(parents=True, exist_ok=True)

    for index in range(9):
        column, row = index % 3, index // 3
        source_box = (
            column * cell_w,
            row * cell_h,
            (column + 1) * cell_w,
            (row + 1) * cell_h,
        )
        cells = {
            name: clear_cell_border(discard_edge_fragments(image.crop(source_box)))
            for name, image in atlases.items()
        }
        bounds = union_box([cell.getchannel("A").getbbox() for cell in cells.values()])
        crop_box = aspect_crop(bounds, cell_w, cell_h, target_aspect)

        normalized: dict[str, Image.Image] = {}
        for name, cell in cells.items():
            layer = cell.crop(crop_box).resize(usable, Image.Resampling.LANCZOS)
            frame = Image.new("RGBA", (args.width, args.height), (0, 0, 0, 0))
            frame.alpha_composite(layer, (args.padding, args.padding))
            if index in flip_frames:
                frame = frame.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            frame.save(output_dirs[name] / f"frame-{index}.png", optimize=True)
            normalized[name] = frame

        composed = Image.new("RGBA", (args.width, args.height), (0, 0, 0, 0))
        composed.alpha_composite(normalized["kart"])
        composed.alpha_composite(normalized["driver"])
        composed.save(output_dirs["composed"] / f"frame-{index}.png", optimize=True)


if __name__ == "__main__":
    main()
