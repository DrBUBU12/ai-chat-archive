#!/usr/bin/env python3
"""Generate the extension icons with nothing but the standard library.

Draws a rounded blue tile with a white magnifier at 512x512, then box-filters
it down to the three sizes Chrome asks for.
"""

import os
import struct
import zlib

SIZE = 512
ACCENT = (47, 111, 237)
WHITE = (255, 255, 255)


def blank(size):
    return [[(0, 0, 0, 0) for _ in range(size)] for _ in range(size)]


def blend(dst, src, alpha):
    if alpha <= 0:
        return dst
    a = alpha / 255.0
    return tuple(round(dst[i] * (1 - a) + src[i] * a) for i in range(3)) + (
        max(dst[3], round(alpha)),
    )


def rounded_rect_alpha(x, y, left, top, right, bottom, radius):
    if x < left or x > right or y < top or y > bottom:
        return 0.0
    cx = min(max(x, left + radius), right - radius)
    cy = min(max(y, top + radius), bottom - radius)
    dx = x - cx
    dy = y - cy
    dist = (dx * dx + dy * dy) ** 0.5
    return 1.0 if dist <= radius else 0.0


def draw():
    img = blank(SIZE)
    margin = 24
    radius = 110

    for y in range(SIZE):
        for x in range(SIZE):
            if rounded_rect_alpha(x, y, margin, margin, SIZE - margin, SIZE - margin, radius):
                img[y][x] = ACCENT + (255,)

    cx, cy, r, stroke = 232, 224, 104, 34
    for y in range(SIZE):
        for x in range(SIZE):
            dx = x - cx
            dy = y - cy
            dist = (dx * dx + dy * dy) ** 0.5
            if abs(dist - r) <= stroke / 2:
                img[y][x] = WHITE + (255,)

    # Handle: a thick capsule from the circle edge to the lower right.
    x0, y0 = cx + r * 0.72, cy + r * 0.72
    x1, y1 = x0 + 86, y0 + 86
    half = 19
    for y in range(SIZE):
        for x in range(SIZE):
            vx, vy = x1 - x0, y1 - y0
            wx, wy = x - x0, y - y0
            t = max(0.0, min(1.0, (wx * vx + wy * vy) / (vx * vx + vy * vy)))
            px, py = x0 + t * vx, y0 + t * vy
            if ((x - px) ** 2 + (y - py) ** 2) ** 0.5 <= half:
                img[y][x] = WHITE + (255,)

    return img


def downsample(img, factor):
    size = len(img) // factor
    out = blank(size)
    for y in range(size):
        for x in range(size):
            sr = sg = sb = sa = 0
            for dy in range(factor):
                for dx in range(factor):
                    r, g, b, a = img[y * factor + dy][x * factor + dx]
                    sr += r * a
                    sg += g * a
                    sb += b * a
                    sa += a
            count = factor * factor
            if sa == 0:
                out[y][x] = (0, 0, 0, 0)
            else:
                out[y][x] = (
                    sr // sa,
                    sg // sa,
                    sb // sa,
                    sa // count,
                )
    return out


def write_png(path, img):
    height = len(img)
    width = len(img[0])
    raw = bytearray()
    for row in img:
        raw.append(0)
        for pixel in row:
            raw.extend(pixel)

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as handle:
        handle.write(png)


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    out_dir = os.path.join(here, "..", "icons")
    os.makedirs(out_dir, exist_ok=True)

    base = draw()
    for target, factor in ((128, 4), (48, 512 // 48), (16, 32)):
        scaled = downsample(base, factor)
        write_png(os.path.join(out_dir, f"icon{target}.png"), scaled)
        print(f"wrote icon{target}.png")


if __name__ == "__main__":
    main()
