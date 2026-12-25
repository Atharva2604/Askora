"""Generate Askora extension icons (16/48/128 px) with no dependencies.

Draws an emerald rounded square with a white chat bubble + 3 dots.
Run:  python make_icons.py
"""
import os
import struct
import zlib

INDIGO = (5, 150, 105, 255)
INDIGO_DARK = (4, 120, 87, 255)
WHITE = (255, 255, 255, 255)
DOT = (5, 150, 105, 255)
TRANSPARENT = (0, 0, 0, 0)


def inside_round_rect(x, y, x0, y0, x1, y1, r):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def inside_circle(x, y, cx, cy, r):
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def draw(size):
    px = [[TRANSPARENT for _ in range(size)] for _ in range(size)]
    u = size / 16.0  # unit so all sizes look identical

    for y in range(size):
        for x in range(size):
            fx, fy = x + 0.5, y + 0.5

            # background rounded square
            if inside_round_rect(fx, fy, 0, 0, size - 1, size - 1, 3 * u):
                c = INDIGO
                # subtle darker bottom edge
                if fy > size - 2.2 * u:
                    c = INDIGO_DARK
                # white chat bubble
                if inside_round_rect(fx, fy, 2.5 * u, 3 * u, 13.5 * u, 10.5 * u, 1.6 * u):
                    c = WHITE
                # bubble tail (small triangle-ish blob bottom-left)
                if inside_circle(fx, fy, 5 * u, 11.6 * u, 1.7 * u) and fy > 10.6 * u:
                    c = WHITE
                # three dots inside the bubble
                for i, dcx in enumerate((5.4 * u, 8 * u, 10.6 * u)):
                    if inside_circle(fx, fy, dcx, 6.7 * u, 0.9 * u):
                        c = DOT
                px[y][x] = c
    return px


def write_png(path, size):
    raw = b"".join(
        b"\x00" + b"".join(struct.pack("4B", *px) for px in row) for row in draw(size)
    )

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)  # RGBA
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png)
    print(f"wrote {path} ({size}x{size}, {len(png)} bytes)")


if __name__ == "__main__":
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "icons")
    os.makedirs(out, exist_ok=True)
    for s in (16, 48, 128):
        write_png(os.path.join(out, f"icon{s}.png"), s)
