"""The head point is measured from the alpha, and only when asked."""
import os
import struct
import tempfile
import unittest
import zlib

import numpy as np

from detect_subject import _matte_bgr, detect_face_box, head_point, measure_folder, read_rgba, summarize_detector_notes


def png16(width, height, pixels):
    """16-bit RGBA. pixels is rows of (r, g, b, a) in 0..65535."""
    raw = b""
    for row in pixels:
        raw += b"\x00"
        for red, green, blue, alpha in row:
            raw += struct.pack(">HHHH", red, green, blue, alpha)
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    ihdr = struct.pack(">IIBBBBB", width, height, 16, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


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

    def test_subject_auto_uses_the_face_centre_and_not_the_torso(self):
        folder = tempfile.mkdtemp()
        open(os.path.join(folder, "f_0040.png"), "wb").write(png(100, 200, (10, 190, 20, 80)))
        open(os.path.join(folder, "f_0100.png"), "wb").write(png(100, 200, (10, 190, 20, 80)))

        def detect(_path):
            return {"box": (30, 12, 20, 24), "detector": "test"}

        point = measure_folder(folder, 40, 192, detect=detect)
        self.assertEqual(point["source"], "face")
        self.assertEqual(point["image_row"], 24)
        self.assertEqual(point["image_col"], 40)
        self.assertEqual(point["row"], int(round(24 * 3840 / 200)))
        self.assertEqual(point["col"], int(round(40 * 2160 / 100)))
        self.assertNotEqual(point["image_row"], (10 + 190) // 2)
        self.assertEqual(point["frames"], 2)

    def test_no_face_does_not_fall_back_to_the_alpha_centre(self):
        folder = tempfile.mkdtemp()
        open(os.path.join(folder, "f_0001.png"), "wb").write(png(40, 80, (5, 70, 4, 30)))
        point = measure_folder(folder, detect=lambda _path: None)
        self.assertIsNone(point["row"])
        self.assertIn("no face", point["error"])

    def test_a_missing_detector_is_reported_and_no_point_is_invented(self):
        folder = tempfile.mkdtemp()
        open(os.path.join(folder, "f_0001.png"), "wb").write(png(20, 20, (0, 10, 0, 10)))

        def detect(_path):
            raise RuntimeError("face detector is not installed (opencv or mediapipe)")

        point = measure_folder(folder, detect=detect)
        self.assertIsNone(point["row"])
        self.assertIn("not installed", point["error"])

    def test_frames_outside_the_lock_range_are_not_read(self):
        folder = tempfile.mkdtemp()
        seen = []
        for name in ("f_0001.png", "f_0040.png", "f_0200.png"):
            open(os.path.join(folder, name), "wb").write(png(16, 16, (0, 8, 0, 8)))

        def detect(path):
            seen.append(os.path.basename(path))
            return {"box": (1, 1, 4, 4), "detector": "test"}

        measure_folder(folder, 40, 192, detect=detect)
        self.assertEqual(seen, ["f_0040.png"])

    def test_opencv5_without_cascade_classifier_uses_yunet(self):
        class Image:
            ndim = 3
            shape = (20, 16, 3)

            def astype(self, _kind):
                return self

            def __getitem__(self, _item):
                return self

        class Detector:
            def setInputSize(self, _size):
                return None

            def detect(self, _image):
                return (1, [[4, 2, 8, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.95]])

        class CV2:
            IMREAD_UNCHANGED = -1
            COLOR_BGR2GRAY = 6
            COLOR_GRAY2BGR = 8

            def imread(self, _path, _flag):
                return Image()

            def cvtColor(self, image, _code):
                return image

            def equalizeHist(self, image):
                return image

            def FaceDetectorYN_create(self, _model, _config, _size, *_rest):
                return Detector()

            def __getattr__(self, name):
                raise AttributeError(f"module 'cv2' has no attribute '{name}'")

        folder = tempfile.mkdtemp()
        path = os.path.join(folder, "f_0001.png")
        open(path, "wb").write(png(16, 20, (0, 10, 0, 8)))
        found = detect_face_box(path, cv2_module=CV2())
        self.assertEqual(found["detector"], "yunet")
        self.assertEqual(found["box"], (4, 2, 8, 6))
        self.assertFalse(any("CascadeClassifier" in item for item in found.get("errors", [])))

    def test_a_cascade_attribute_error_is_caught_and_the_next_detector_runs(self):
        def haar():
            raise AttributeError("module 'cv2' has no attribute 'CascadeClassifier'")

        found = detect_face_box("unused", steps=[("haar", haar), ("yunet", lambda: (8, 4, 10, 12))])
        self.assertEqual(found["detector"], "yunet")
        self.assertEqual(found["box"], (8, 4, 10, 12))
        self.assertIn("CascadeClassifier", found["errors"][0])
        self.assertIn("AttributeError", found["errors"][0])

    def test_a_16_bit_card_is_matted_by_its_own_full_scale(self):
        # Opaque red at 65535 must become 255. Dividing that alpha by 255 blows the matte out.
        pixels = [
            [(65535, 0, 0, 65535), (65535, 0, 0, 0)],
            [(32896, 0, 0, 32896), (255, 0, 0, 255)],
        ]
        raw = png16(2, 2, pixels)
        self.assertEqual(raw[24], 16)
        folder = tempfile.mkdtemp()
        path = os.path.join(folder, "f_0100.png")
        open(path, "wb").write(raw)
        card = np.array(pixels, dtype=np.uint16)
        matted = _matte_bgr(None, card)
        self.assertEqual(str(matted.dtype), "uint8")
        self.assertEqual(tuple(int(v) for v in matted[0, 0]), (255, 0, 0))
        self.assertEqual(tuple(int(v) for v in matted[0, 1]), (128, 128, 128))
        eight = np.array([[[255, 0, 0, 255]]], dtype=np.uint8)
        self.assertEqual(tuple(int(v) for v in _matte_bgr(None, eight)[0, 0]), (255, 0, 0))
        self.assertTrue(os.path.isfile(path))

    def test_a_miss_names_yunet_and_how_many_frames(self):
        folder = tempfile.mkdtemp()
        for name in ("f_0040.png", "f_0100.png"):
            open(os.path.join(folder, name), "wb").write(png(8, 8, (0, 4, 0, 4)))

        def detect(_path):
            return {"box": None, "error": "yunet: no face above 0.6; haar: AttributeError: module 'cv2' has no attribute 'CascadeClassifier'"}

        point = measure_folder(folder, 40, 192, detect=detect)
        self.assertIsNone(point["row"])
        self.assertIn("yunet: no face above 0.6 on 2 frames", point["error"])
        self.assertIn("CascadeClassifier", point["error"])
        self.assertEqual(summarize_detector_notes([
            "yunet: no face above 0.6",
            "yunet: no face above 0.6",
        ], 2), "yunet: no face above 0.6 on 2 frames")


if __name__ == "__main__":
    unittest.main()
