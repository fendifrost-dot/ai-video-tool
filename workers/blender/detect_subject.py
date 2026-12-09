"""Measure a head point on a foreground card. Does not move a camera.

The point is the top of the alpha box plus about 8 percent of its height,
and the horizontal centre of that upper portion. Plate pixels: row 0 is the
top, column 0 is the left. Prints one JSON object.
"""
import json
import os
import struct
import sys
import zlib


def _paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def read_rgba(path):
    data = open(path, "rb").read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a png")
    pos = 8
    width = height = bit = color = None
    idat = b""
    while pos + 8 <= len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        kind = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        if kind == b"IHDR":
            width, height, bit, color = struct.unpack(">IIBB", chunk[:10])
        elif kind == b"IDAT":
            idat += chunk
        elif kind == b"IEND":
            break
    if color not in (4, 6) or bit not in (8, 16):
        raise ValueError("the card needs an 8-bit or 16-bit alpha png")
    channels = 4 if color == 6 else 2
    raw = zlib.decompress(idat)
    stride = width * channels * (2 if bit == 16 else 1)
    rows = []
    prev = bytearray(stride)
    offset = 0
    for _ in range(height):
        filt = raw[offset]
        row = bytearray(raw[offset + 1:offset + 1 + stride])
        offset += 1 + stride
        for i, value in enumerate(row):
            left = row[i - channels * (bit // 8)] if i >= channels * (bit // 8) else 0
            up = prev[i]
            ul = prev[i - channels * (bit // 8)] if i >= channels * (bit // 8) else 0
            if filt == 1:
                value = (value + left) & 255
            elif filt == 2:
                value = (value + up) & 255
            elif filt == 3:
                value = (value + ((left + up) // 2)) & 255
            elif filt == 4:
                value = (value + _paeth(left, up, ul)) & 255
            row[i] = value
        prev = row
        rows.append(row)
    alpha = []
    sample = 2 if bit == 16 else 1
    for row in rows:
        line = []
        for col in range(width):
            at = (col * channels + (channels - 1)) * sample
            line.append(row[at] if bit == 8 else row[at])
        alpha.append(line)
    return width, height, alpha


def head_point(alpha, width, height):
    rows = [y for y in range(height) if any(alpha[y][x] > 16 for x in range(width))]
    if not rows:
        return None
    top, bottom = rows[0], rows[-1]
    cols = [x for y in range(top, bottom + 1) for x in range(width) if alpha[y][x] > 16]
    left, right = min(cols), max(cols)
    box_h = bottom - top + 1
    head_row = top + 0.08 * box_h
    band = max(1, int(round(0.2 * box_h)))
    band_cols = [x for y in range(top, min(height, top + band)) for x in range(width) if alpha[y][x] > 16]
    if not band_cols:
        band_cols = [left, right]
    return {"row": int(round(head_row)), "col": int(round(sum(band_cols) / len(band_cols)))}


def first_frame(folder):
    names = sorted(name for name in os.listdir(folder) if name.lower().endswith(".png"))
    if not names:
        return None
    return os.path.join(folder, names[0])


def main(argv):
    if len(argv) < 2:
        print(json.dumps({"row": None, "error": "no card folder"}))
        return 0
    folder = argv[1]
    if not os.path.isdir(folder):
        print(json.dumps({"row": None, "error": "the card folder is not on this machine"}))
        return 0
    path = first_frame(folder)
    if not path:
        print(json.dumps({"row": None, "error": "the card folder has no png"}))
        return 0
    try:
        _w, _h, alpha = read_rgba(path)
    except (OSError, ValueError, zlib.error) as error:
        print(json.dumps({"row": None, "error": str(error)}))
        return 0
    point = head_point(alpha, len(alpha[0]), len(alpha))
    print(json.dumps(point or {"row": None, "error": "the card has no alpha"}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
