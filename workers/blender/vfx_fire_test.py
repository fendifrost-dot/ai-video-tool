"""Fire and smoke, simulated and rendered in Blender, then laid over a plate. A tiny run: 8 frames at preview.

Run: cd workers/blender && python -m unittest vfx_fire_test

Blender is found the way the worker finds it (set_build_test.find_blender); with no Blender every test is skipped.
The plate is a flat noisy grey made by ffmpeg, nothing of anybody. The matte covers the left half, standing for
something on the plate (him) that stays in front of the effect: those pixels must come out as the plate's own.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import vfx_spec as V  # noqa: E402
from set_build_test import BLENDER, run_blender  # noqa: E402

FFMPEG = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
FRAMES = 8


def decode_gray(path, w, h):
    raw = subprocess.run([FFMPEG, "-v", "error", "-i", path, "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                         capture_output=True, check=True).stdout
    n = len(raw) // (w * h)
    return [raw[i * w * h:(i + 1) * w * h] for i in range(n)]


@unittest.skipUnless(BLENDER and os.path.exists(FFMPEG), "Blender or ffmpeg is not on this machine: skipped")
class FireOverAPlate(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.mkdtemp(prefix="vfx-fire-test-")
        spec = V.check({"version": 1, "width": 720, "height": 1280, "fps": 24, "frames": FRAMES, "quality": "preview",
                        "camera": {"kind": "static", "location": [0, -6, 1.6], "rotation_deg": [85, 0, 0], "lens_mm": 30},
                        "emitters": [{"kind": "fire_smoke", "at_px": [500, 1050], "radius": 0.3}]})
        cls.spec_path = os.path.join(cls.dir, "spec.json")
        with open(cls.spec_path, "w") as fh:
            json.dump(spec, fh)
        cls.plate = os.path.join(cls.dir, "plate.mp4")
        subprocess.run([FFMPEG, "-y", "-v", "error", "-f", "lavfi", "-i",
                        "color=c=0x6b6458:s=720x1280:r=24,noise=alls=6:allf=t,format=yuv420p",
                        "-frames:v", str(FRAMES), "-c:v", "libx264", "-crf", "14", cls.plate], check=True)
        cls.matte = os.path.join(cls.dir, "matte.mp4")
        subprocess.run([FFMPEG, "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black:s=720x1280:r=24",
                        "-vf", "drawbox=x=0:y=0:w=360:h=1280:color=white:t=fill,format=yuv420p",
                        "-frames:v", str(FRAMES), "-c:v", "libx264", "-qp", "0", cls.matte], check=True)
        cls.sim = run_blender(["--python", os.path.join(HERE, "vfx_fire.py"), "--", "--spec", cls.spec_path,
                               "--out", os.path.join(cls.dir, "sim")], timeout=1200)
        cls.comp = run_blender(["--python", os.path.join(HERE, "vfx_comp.py"), "--", "--spec", cls.spec_path,
                                "--passes", os.path.join(cls.dir, "sim", "passes"), "--plate", cls.plate,
                                "--out", os.path.join(cls.dir, "comp"), "--ffmpeg", FFMPEG, "--matte", cls.matte], timeout=600)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dir, ignore_errors=True)

    def test_sim_rendered_every_frame_with_both_passes(self):
        self.assertIn("VFX_FIRE_DONE", self.sim.stdout, self.sim.stdout[-2000:] + self.sim.stderr[-2000:])
        passes = sorted(os.listdir(os.path.join(self.dir, "sim", "passes")))
        self.assertEqual(passes, [f"{f:04d}.exr" for f in range(1, FRAMES + 1)])
        with open(os.path.join(self.dir, "sim", "report.json")) as fh:
            report = json.load(fh)
        self.assertEqual(report["frames"], FRAMES)
        self.assertFalse(report["slide"]["tracked"])

    def test_comp_has_the_fire_and_keeps_the_matted_pixels(self):
        self.assertIn("VFX_COMP_DONE", self.comp.stdout, self.comp.stdout[-2000:] + self.comp.stderr[-2000:])
        with open(os.path.join(self.dir, "comp", "comp_report.json")) as fh:
            report = json.load(fh)
        self.assertTrue(report["effect_in_frame"])
        self.assertTrue(report["matte"]["solid_pixels_are_the_plate"])
        self.assertGreater(report["floor_light_max"], 1.0, "the fire's light reaches the floor")
        review = os.path.join(self.dir, "comp", "review.mp4")
        streams = subprocess.run([FFMPEG.replace("ffmpeg", "ffprobe"), "-v", "error", "-show_entries", "stream=codec_type",
                                  "-of", "csv=p=0", review], capture_output=True, text=True).stdout.split()
        self.assertEqual(streams, ["video"], "the review is silent")
        out = decode_gray(review, 720, 1280)
        plate = decode_gray(self.plate, 720, 1280)
        self.assertEqual(len(out), FRAMES)
        # the fire is on the right half (at_px x 500): it brightens the right half and not the left
        def mean(frame, x0, x1):
            total = 0
            for y in range(900, 1100, 4):
                row = frame[y * 720 + x0: y * 720 + x1]
                total += sum(row) / len(row)
            return total / len(range(900, 1100, 4))
        self.assertGreater(mean(out[-1], 450, 550) - mean(plate[-1], 450, 550), 20)
        self.assertLess(abs(mean(out[-1], 100, 300) - mean(plate[-1], 100, 300)), 3)


if __name__ == "__main__":
    unittest.main()
