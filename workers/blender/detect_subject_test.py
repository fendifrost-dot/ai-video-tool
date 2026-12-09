"""The head point is measured from the alpha, and only when asked."""
import os
import struct
import tempfile
import unittest
import zlib

from detect_subject import head_point, read_rgba


def png(width, height, alpha_box):
    raw = b""
    top, bottom, left, right = alpha_box
    for y in range(height):
        raw += b"\x00"
        for x in range(width):
            on = top <= y <= bottom and left <= x <= right
            raw += bytes((255, 0, 0, 255 if on else 0))
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


class DetectTest(unittest.TestCase):
    def test_the_point_is_near_the_top_of_the_alpha_and_centred_there(self):
        path = os.path.join(tempfile.mkdtemp(), "f_0001.png")
        open(path, "wb").write(png(100, 200, (40, 140, 20, 60)))
        _w, _h, alpha = read_rgba(path)
        point = head_point(alpha, 100, 200)
        self.assertEqual(point["row"], 48)
        self.assertEqual(point["col"], 40)


if __name__ == "__main__":
    unittest.main()
