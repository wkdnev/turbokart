#!/usr/bin/env python3
"""Split a 2x2 chroma-keyed turntable into normalized transparent frames."""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output_dir", type=Path)
    parser.add_argument("--width", type=int, default=320)
    parser.add_argument("--height", type=int, default=256)
    parser.add_argument("--padding", type=int, default=12)
    args = parser.parse_args()

    atlas = Image.open(args.input).convert("RGBA")
    cell_w, cell_h = atlas.width // 2, atlas.height // 2
    args.output_dir.mkdir(parents=True, exist_ok=True)

    cells = [(0, 0), (1, 0), (0, 1), (1, 1)]
    for index, (column, row) in enumerate(cells):
        left, top = column * cell_w, row * cell_h
        frame = atlas.crop((left, top, left + cell_w, top + cell_h))
        alpha_box = frame.getchannel("A").getbbox()
        if alpha_box is None:
            raise ValueError(f"cell {index} contains no opaque pixels")
        frame = frame.crop(alpha_box)

        usable_w = args.width - args.padding * 2
        usable_h = args.height - args.padding * 2
        scale = min(usable_w / frame.width, usable_h / frame.height)
        size = (max(1, round(frame.width * scale)), max(1, round(frame.height * scale)))
        frame = frame.resize(size, Image.Resampling.LANCZOS)

        output = Image.new("RGBA", (args.width, args.height), (0, 0, 0, 0))
        x = (args.width - frame.width) // 2
        y = args.height - args.padding - frame.height
        output.alpha_composite(frame, (x, y))
        output.save(args.output_dir / f"frame-{index}.png", optimize=True)


if __name__ == "__main__":
    main()
