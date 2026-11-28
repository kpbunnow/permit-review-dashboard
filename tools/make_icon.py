"""Build the app icon from the artwork in assets/app-icon.png.

    python tools/make_icon.py                     rebuild PermitDashboard.ico
    python tools/make_icon.py --favicon           print the page's <link rel="icon"> line
    python tools/make_icon.py --import ART.png    use new artwork, then rebuild

PermitDashboard.ico (what the desktop shortcut shows) holds PNG entries at
256, 64, 48, 32 and 16 px, all scaled from assets/app-icon.png (512 px, with
a transparent background). The page favicon, which gives the app window and
taskbar its icon, is the 64 px entry as a data: URI in src/template.html;
tests/test_desktop_app.py fails if the two drift apart.

--import takes any large 8-bit RGB or RGBA PNG (non-interlaced). When the
picture has an opaque near-white background, that background is removed: only
white that is connected to the picture's edge is cut out, so white inside the
artwork is untouched, and a soft drop shadow becomes real partial
transparency (it looks right on any wallpaper). The result is cropped square
and saved as assets/app-icon.png.

Standard library only: its own small PNG reader/writer and an area-averaging
resizer, so re-running gives the same pixels on any machine and nothing has to
be installed or downloaded.
"""

import base64
import os
import struct
import sys
import zlib
from collections import deque

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, "assets", "app-icon.png")
OUT = os.path.join(ROOT, "PermitDashboard.ico")
SIZES = (256, 64, 48, 32, 16)
SOURCE_SIZE = 512
FAVICON_SIZE = 64


# ---------------------------------------------------------------------------
# PNG reading and writing (8-bit RGB / RGBA, not interlaced)
# ---------------------------------------------------------------------------

def _png_chunks(data):
    """The IHDR fields and the joined IDAT bytes of a PNG file."""
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG file")
    pos, idat, header = 8, [], None
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos:pos + 4])
        kind = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + length]
        if kind == b"IHDR":
            header = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            idat.append(body)
        pos += 12 + length
    return header, b"".join(idat)


def _paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    return a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)


def _unfilter(ftype, line, prev, bpp):
    """Undo one scanline's PNG filter in place (types 0-4)."""
    stride = len(line)
    if ftype == 1:                                          # Sub
        for i in range(bpp, stride):
            line[i] = (line[i] + line[i - bpp]) & 255
    elif ftype == 2:                                        # Up
        for i in range(stride):
            line[i] = (line[i] + prev[i]) & 255
    elif ftype == 3:                                        # Average
        for i in range(stride):
            left = line[i - bpp] if i >= bpp else 0
            line[i] = (line[i] + ((left + prev[i]) >> 1)) & 255
    elif ftype == 4:                                        # Paeth
        for i in range(stride):
            a = line[i - bpp] if i >= bpp else 0
            c = prev[i - bpp] if i >= bpp else 0
            line[i] = (line[i] + _paeth(a, prev[i], c)) & 255
    elif ftype != 0:
        raise ValueError("unknown PNG filter %d" % ftype)


def read_png(data):
    """Decode PNG bytes. Returns (width, height, RGBA bytearray)."""
    header, idat = _png_chunks(data)
    width, height, depth, ctype, _comp, _filt, interlace = header
    if depth != 8 or ctype not in (2, 6) or interlace != 0:
        raise ValueError("need an 8-bit RGB or RGBA PNG that is not interlaced "
                         "(this one: depth %d, colour type %d, interlace %d)"
                         % (depth, ctype, interlace))
    bpp = 3 if ctype == 2 else 4
    raw = zlib.decompress(idat)
    stride = width * bpp
    rgba = bytearray(width * height * 4)
    prev = bytearray(stride)
    pos = 0
    for y in range(height):
        ftype = raw[pos]
        line = bytearray(raw[pos + 1:pos + 1 + stride])
        pos += 1 + stride
        _unfilter(ftype, line, prev, bpp)
        prev = line
        base = y * width * 4
        if bpp == 4:
            rgba[base:base + width * 4] = line
        else:
            for x in range(width):
                rgba[base + x * 4:base + x * 4 + 3] = line[x * 3:x * 3 + 3]
                rgba[base + x * 4 + 3] = 255
    return width, height, rgba


def write_png(width, height, rgba):
    """Encode RGBA bytes as a PNG."""
    def chunk(kind, body):
        c = kind + body
        return struct.pack(">I", len(body)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)
    rows = b"".join(b"\x00" + bytes(rgba[y * width * 4:(y + 1) * width * 4]) for y in range(height))
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


# ---------------------------------------------------------------------------
# Background removal (only for --import)
# ---------------------------------------------------------------------------

def _is_background_like(r, g, b):
    """Bright and neutral: white paper-of-the-picture, or its grey shadow."""
    lo = min(r, g, b)
    return lo >= 150 and max(r, g, b) - lo <= 14


def _neighbours(i, width, height):
    """Indexes of the up to four pixels beside pixel i."""
    x, y = i % width, i // width
    for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
        if 0 <= nx < width and 0 <= ny < height:
            yield ny * width + nx


def _background_from_edges(width, height, rgba):
    """Flood-fill background-like pixels inward from the picture's edge."""
    outside = bytearray(width * height)
    queue = deque()

    def seed(i):
        if not outside[i]:
            p = i * 4
            if _is_background_like(rgba[p], rgba[p + 1], rgba[p + 2]):
                outside[i] = 1
                queue.append(i)

    for x in range(width):
        seed(x)
        seed((height - 1) * width + x)
    for y in range(height):
        seed(y * width)
        seed(y * width + width - 1)
    while queue:
        for j in _neighbours(queue.popleft(), width, height):
            seed(j)
    return outside


def _edge_ring(outside, width, height, depth=2):
    """Pixels within `depth` steps of the cut-out area, not in it."""
    ring = bytearray(width * height)
    frontier = [i for i in range(width * height) if outside[i]]
    for _ in range(depth):
        grown = []
        for i in frontier:
            for j in _neighbours(i, width, height):
                if not outside[j] and not ring[j]:
                    ring[j] = 1
                    grown.append(j)
        frontier = grown
    return ring


def cut_out_background(width, height, rgba):
    """Make the near-white background (and its soft shadow) transparent.

    Only background-like pixels reachable from the picture's edge are removed,
    so white INSIDE the artwork (which the outline encloses) is kept. A shadow
    pixel's greyness becomes its opacity (black at that alpha); the faint
    light ring where the outline meets the background is faded out.
    """
    n = width * height
    outside = _background_from_edges(width, height, rgba)
    out = bytearray(rgba)
    for i in range(n):
        if outside[i]:
            p = i * 4
            grey = (rgba[p] + rgba[p + 1] + rgba[p + 2]) / 3.0
            alpha = 0 if grey >= 247 else round(255 * (1 - grey / 255.0) * 0.9)
            out[p:p + 4] = bytes((0, 0, 0, alpha))
    # Fade a two-pixel ring of very light edge pixels next to the cut-out area.
    ring = _edge_ring(outside, width, height)
    for i in range(n):
        if ring[i]:
            p = i * 4
            whiteness = min(rgba[p], rgba[p + 1], rgba[p + 2])
            if whiteness > 205:
                out[p + 3] = max(0, min(255, round(255 * (250 - whiteness) / 45.0)))
    return out


def crop_square(width, height, rgba, margin=0.01):
    """Crop to the visible content, padded to a square (transparent padding)."""
    xs, ys = [], []
    for y in range(height):
        row = y * width * 4
        for x in range(width):
            if rgba[row + x * 4 + 3] > 8:
                xs.append(x)
                ys.append(y)
    x0, x1, y0, y1 = min(xs), max(xs) + 1, min(ys), max(ys) + 1
    side = int(max(x1 - x0, y1 - y0) * (1 + 2 * margin)) + 1
    ox = x0 - (side - (x1 - x0)) // 2
    oy = y0 - (side - (y1 - y0)) // 2
    out = bytearray(side * side * 4)
    for y in range(side):
        sy = oy + y
        if not 0 <= sy < height:
            continue
        for x in range(side):
            sx = ox + x
            if 0 <= sx < width:
                out[(y * side + x) * 4:(y * side + x) * 4 + 4] = rgba[(sy * width + sx) * 4:(sy * width + sx) * 4 + 4]
    return side, side, out


# ---------------------------------------------------------------------------
# Resizing: area averaging on premultiplied colour (no halo from transparent pixels)
# ---------------------------------------------------------------------------

def _axis_weights(src, dst):
    """For each output index, [(source index, weight), ...] covering its span."""
    scale = src / dst
    table = []
    for o in range(dst):
        a, b = o * scale, (o + 1) * scale
        spans, i = [], int(a)
        while i < b and i < src:
            lo, hi = max(a, i), min(b, i + 1)
            if hi > lo:
                spans.append((i, (hi - lo) / scale))
            i += 1
        table.append(spans)
    return table


def resize(width, height, rgba, new_w, new_h):
    if (width, height) == (new_w, new_h):
        return bytearray(rgba)
    xw, yw = _axis_weights(width, new_w), _axis_weights(height, new_h)
    # Horizontal pass -> premultiplied float rows.
    mid = []
    for y in range(height):
        base = y * width * 4
        row = []
        for spans in xw:
            r = g = b = a = 0.0
            for i, w in spans:
                p = base + i * 4
                al = rgba[p + 3] / 255.0
                r += rgba[p] * al * w
                g += rgba[p + 1] * al * w
                b += rgba[p + 2] * al * w
                a += al * w
            row.append((r, g, b, a))
        mid.append(row)
    out = bytearray(new_w * new_h * 4)
    for y, spans in enumerate(yw):
        for x in range(new_w):
            r = g = b = a = 0.0
            for j, w in spans:
                pr, pg, pb, pa = mid[j][x]
                r += pr * w
                g += pg * w
                b += pb * w
                a += pa * w
            p = (y * new_w + x) * 4
            if a > 0:
                out[p:p + 4] = bytes((min(255, round(r / a)), min(255, round(g / a)),
                                      min(255, round(b / a)), min(255, round(a * 255))))
    return out


# ---------------------------------------------------------------------------
# Outputs
# ---------------------------------------------------------------------------

def load_source():
    with open(SOURCE, "rb") as fh:
        return read_png(fh.read())


def png_at(size, source=None):
    width, height, rgba = source or load_source()
    return write_png(size, size, resize(width, height, rgba, size, size))


def ico(sizes=SIZES):
    source = load_source()
    images = [png_at(s, source) for s in sizes]
    out = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    for s, data in zip(sizes, images):
        out += struct.pack("<BBBBHHII", 0 if s >= 256 else s, 0 if s >= 256 else s,
                           0, 0, 1, 32, len(data), offset)
        offset += len(data)
    return out + b"".join(images)


def favicon_link():
    uri = base64.b64encode(png_at(FAVICON_SIZE)).decode("ascii")
    return '<link rel="icon" type="image/png" href="data:image/png;base64,%s">' % uri


def import_artwork(path):
    with open(path, "rb") as fh:
        width, height, rgba = read_png(fh.read())
    rgba = cut_out_background(width, height, rgba)
    width, height, rgba = crop_square(width, height, rgba)
    os.makedirs(os.path.dirname(SOURCE), exist_ok=True)
    with open(SOURCE, "wb") as fh:
        fh.write(write_png(SOURCE_SIZE, SOURCE_SIZE, resize(width, height, rgba, SOURCE_SIZE, SOURCE_SIZE)))
    print("wrote", os.path.relpath(SOURCE, ROOT), os.path.getsize(SOURCE), "bytes")


if __name__ == "__main__":
    if "--import" in sys.argv:
        import_artwork(sys.argv[sys.argv.index("--import") + 1])
    if "--favicon" in sys.argv:
        print(favicon_link())
    else:
        with open(OUT, "wb") as fh:
            fh.write(ico())
        print("wrote", os.path.relpath(OUT, ROOT), os.path.getsize(OUT), "bytes")
