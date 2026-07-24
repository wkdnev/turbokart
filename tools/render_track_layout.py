#!/usr/bin/env python3
"""Render track geometry JSON from stdin for quick top-down layout audits."""

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw


def scaled_point(point, scale):
    return tuple(round(value * scale) for value in point)


def main():
    data = json.load(sys.stdin)
    output = Path(sys.argv[1])
    pixels = int(sys.argv[2]) if len(sys.argv) > 2 else 768
    scale = pixels / data["size"]
    image = Image.new("RGB", (pixels, pixels), "#25a43a")
    draw = ImageDraw.Draw(image)

    for area in data.get("roadAreas", []):
        points = [scaled_point(point, scale) for point in area["points"]]
        draw.polygon(points, fill="#d9a43a")
        draw.line(points + [points[0]], fill="#7d4c23", width=max(2, round(12 * scale)), joint="curve")

    line = [scaled_point(point, scale) for point in data["line"]]
    closed = line + [line[0]]
    draw.line(closed, fill="#7d4c23", width=round((data["roadW"] + 12) * scale), joint="curve")
    draw.line(closed, fill="#d9a43a", width=round(data["roadW"] * scale), joint="curve")

    for island in data.get("roadIslands", []):
        if "points" in island:
            points = [scaled_point(point, scale) for point in island["points"]]
            draw.polygon(points, fill="#18862d")
            draw.line(points + [points[0]], fill="#7d4c23", width=max(2, round(12 * scale)), joint="curve")
        else:
            cx, cy = scaled_point((island["x"], island["y"]), scale)
            rx, ry = round(island["rx"] * scale), round(island["ry"] * scale)
            draw.ellipse((cx-rx-3, cy-ry-3, cx+rx+3, cy+ry+3), fill="#7d4c23")
            draw.ellipse((cx-rx, cy-ry, cx+rx, cy+ry), fill="#18862d")

    draw.line(closed, fill="#8d622a", width=max(1, round(3 * scale)), joint="curve")
    output.parent.mkdir(parents=True, exist_ok=True)
    image.save(output)


if __name__ == "__main__":
    main()
