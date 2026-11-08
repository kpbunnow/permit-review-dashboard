"""Generate the app icon: PermitDashboard.ico, plus the page favicon.

    python tools/make_icon.py

Writes PermitDashboard.ico (PNG-compressed entries at 256/64/48/32/16 px, the
file the desktop shortcut uses) and prints nothing else. With --favicon it
prints the <link rel="icon"> line (a 64 px PNG as a data: URI) for
src/template.html instead.

Drawn from a few shapes with 3x3 anti-aliasing, so there is no image
library, no downloaded artwork and no binary asset to trust: re-running this
produces the same bytes. Standard library only.
"""

import base64
import math
import os
import struct
import sys
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "PermitDashboard.ico")
SIZES = (256, 64, 48, 32, 16)

INDIGO_TOP = (99, 102, 241)       # the dashboard's accent colour family
INDIGO_BOT = (55, 48, 163)
WHITE = (255, 255, 255)
BAR = (79, 70, 229)
GREEN = (22, 163, 74)


def _rounded_box(px, py, cx, cy, hx, hy, r):
    """Signed distance to a rounded rectangle (negative = inside)."""
    qx, qy = abs(px - cx) - (hx - r), abs(py - cy) - (hy - r)
    outside = math.hypot(max(qx, 0.0), max(qy, 0.0))
    return outside + min(max(qx, qy), 0.0) - r


def _segment(px, py, ax, ay, bx, by):
    """Distance from a point to the segment a-b."""
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def _sample(u, v):
    """Colour (r, g, b, a) at unit-square coordinates u, v in 0..1."""
    # Rounded indigo tile.
    d = _rounded_box(u, v, 0.5, 0.5, 0.5, 0.5, 0.22)
    if d > 0:
        return (0, 0, 0, 0.0)
    t = v
    base = tuple(INDIGO_TOP[i] + (INDIGO_BOT[i] - INDIGO_TOP[i]) * t for i in range(3))
    colour = base
    # White sheet of paper.
    if _rounded_box(u, v, 0.5, 0.5, 0.27, 0.34, 0.05) < 0:
        colour = WHITE
        # Three lines of text on it.
        for y, x2 in ((0.30, 0.64), (0.43, 0.64), (0.56, 0.52)):
            if _rounded_box(u, v, (0.34 + x2) / 2, y, (x2 - 0.34) / 2, 0.022, 0.022) < 0:
                colour = BAR
    # Green check badge, lower right.
    if math.hypot(u - 0.70, v - 0.70) < 0.17:
        colour = GREEN
        if min(_segment(u, v, 0.62, 0.705, 0.675, 0.76),
               _segment(u, v, 0.675, 0.76, 0.78, 0.64)) < 0.026:
            colour = WHITE
    return (colour[0], colour[1], colour[2], 1.0)


def render(size):
    """RGBA bytes (size x size) with 3x3 supersampling."""
    rows = []
    n = 3
    for y in range(size):
        row = bytearray([0])                              # PNG filter: none
        for x in range(size):
            r = g = b = a = 0.0
            for sy in range(n):
                for sx in range(n):
                    cr, cg, cb, ca = _sample((x + (sx + 0.5) / n) / size,
                                             (y + (sy + 0.5) / n) / size)
                    r += cr * ca; g += cg * ca; b += cb * ca; a += ca
            if a > 0:
                row += bytes((round(r / a), round(g / a), round(b / a), round(255 * a / (n * n))))
            else:
                row += b"\x00\x00\x00\x00"
        rows.append(bytes(row))
    return b"".join(rows)


def png(size):
    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)
    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)     # 8-bit RGBA
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(render(size), 9)) + chunk(b"IEND", b""))


def ico(sizes=SIZES):
    images = [png(s) for s in sizes]
    out = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    for s, data in zip(sizes, images):
        out += struct.pack("<BBBBHHII", 0 if s >= 256 else s, 0 if s >= 256 else s,
                           0, 0, 1, 32, len(data), offset)
        offset += len(data)
    return out + b"".join(images)


def favicon_link():
    uri = base64.b64encode(png(64)).decode("ascii")
    return '<link rel="icon" type="image/png" href="data:image/png;base64,%s">' % uri


if __name__ == "__main__":
    if "--favicon" in sys.argv:
        print(favicon_link())
    else:
        with open(OUT, "wb") as fh:
            fh.write(ico())
        print("wrote", os.path.relpath(OUT, ROOT), os.path.getsize(OUT), "bytes")
