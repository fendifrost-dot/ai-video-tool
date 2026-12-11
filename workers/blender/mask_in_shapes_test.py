"""Hand-given shapes on his matte (mask_in_shapes.py), on synthetic take frames: nothing here is footage of anybody.

Run: /Users/workhard/.avt-venv/bin/python -I workers/blender/mask_in_shapes_test.py (from the repo root)

Needs numpy and OpenCV (the worker's Python). ffmpeg is used, when it is on the machine, to write take frames the
way the worker decodes them (with their colour tags), to show the tags survive. No Blender.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import guide_fixture as F  # noqa: E402
import mask_in_shapes as S  # noqa: E402

SCRIPT = os.path.join(HERE, "mask_in_shapes.py")
W, H = 120, 200
FFMPEG = shutil.which("ffmpeg") or next((p for p in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg") if os.path.exists(p)), None)


def guide(frames, start=1, count=None):
    return {"frames": frames, "people": [{"kind": "take_card", "name": "him", "start_frame": start, "count": count or frames}]}


def solid_take(folder, numbers, alpha=255):
    """Take frames: noisy colour everywhere (so a changed colour byte shows), the matte one flat value."""
    os.makedirs(folder, exist_ok=True)
    for n in numbers:
        rng = np.random.default_rng(n)
        picture = rng.integers(0, 256, (H, W, 4), dtype=np.uint8)
        picture[:, :, 3] = alpha
        cv2.imwrite(os.path.join(folder, S.FRAME_PATTERN % n), picture)


def read(folder, n):
    return cv2.imread(os.path.join(folder, S.FRAME_PATTERN % n), cv2.IMREAD_UNCHANGED)


def lay(folder, the_guide, shapes):
    """The script as the worker runs it. Returns (exit code, stderr, record)."""
    files = {}
    for name, value in (("guide", the_guide), ("shapes", {"shapes": shapes})):
        files[name] = os.path.join(folder, f"{name}.json")
        with open(files[name], "w") as fh:
            json.dump(value, fh)
    out = os.path.join(folder, "shapes_done.json")
    ran = subprocess.run([sys.executable, "-I", SCRIPT, "--guide", files["guide"], "--take-dir", os.path.join(folder, "take"), "--shapes", files["shapes"], "--out", out],
                         capture_output=True, text=True, timeout=120)
    record = None
    if ran.returncode == 0:
        with open(out) as fh:
            record = json.load(fh)
    return ran.returncode, ran.stderr, record


def shape(op, polygon, feather=1, frames=None):
    return {"op": op, "polygon": polygon, "feather": feather, "frames": frames}


class Folder(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.mkdtemp(prefix="avt-maskin-shapes-")
        self.take = os.path.join(self.folder, "take")
        self.addCleanup(shutil.rmtree, self.folder, True)


class TheShapeItself(unittest.TestCase):
    def test_a_square_on_the_pixel_grid_with_no_feather_is_exactly_its_pixels(self):
        mask = S.shape_mask([[10, 20], [40, 20], [40, 50], [10, 50]], 0, W, H)
        want = np.zeros((H, W))
        want[20:50, 10:40] = 1.0
        self.assertTrue(np.array_equal(mask, want))

    def test_an_edge_half_way_through_a_pixel_covers_half_of_it(self):
        mask = S.shape_mask([[10, 20], [40.5, 20], [40.5, 50], [10, 50]], 0, W, H)
        self.assertAlmostEqual(float(mask[30, 40]), 0.5, places=6)
        self.assertEqual(float(mask[30, 39]), 1.0)
        self.assertEqual(float(mask[30, 41]), 0.0)

    def test_the_feather_reaches_two_feathers_past_the_outline_and_no_further(self):
        for feather in (0.5, 1, 2.5, 8):
            reach = S.feather_reach(feather)
            mask = S.shape_mask([[30, 40], [90, 40], [90, 160], [30, 160]], feather, W, H)
            hard = np.zeros((H, W), bool)
            hard[40:160, 30:90] = True
            far_out = cv2.dilate(hard.astype(np.uint8), np.ones((2 * reach + 3, 2 * reach + 3), np.uint8)) == 0
            deep_in = cv2.erode(hard.astype(np.uint8), np.ones((2 * reach + 3, 2 * reach + 3), np.uint8)) == 1
            self.assertEqual(float(mask[far_out].max()), 0.0, feather)
            self.assertTrue(np.all(np.abs(mask[deep_in] - 1.0) < 1e-9), feather)
            # inside the reach it is a ramp, part-way on both sides of the outline
            self.assertTrue(0.0 < float(mask[100, 30 - 1]) < 0.5, feather)
            self.assertTrue(0.5 < float(mask[100, 30]) < 1.0, feather)

    def test_points_partly_outside_the_picture_reach_its_edge(self):
        mask = S.shape_mask([[-50, 150], [W + 50, 150], [W + 50, H + 80], [-50, H + 80]], 1, W, H)
        self.assertTrue(np.all(mask[160:, :] == 1.0))
        self.assertTrue(np.all(mask[:145, :] == 0.0))


class LaidOnHisMatte(Folder):
    def test_a_cut_takes_exactly_the_shape_out_and_leaves_every_other_byte(self):
        solid_take(self.take, [1, 2, 3])
        before = [read(self.take, n) for n in (1, 2, 3)]
        polygon = [[10, 20], [40, 20], [40, 50], [10, 50]]
        code, err, record = lay(self.folder, guide(3), [shape("cut", polygon, feather=2)])
        self.assertEqual(code, 0, err)
        mask = S.shape_mask(polygon, 2, W, H)
        for n, old in zip((1, 2, 3), before):
            new = read(self.take, n)
            self.assertTrue(np.array_equal(new[:, :, :3], old[:, :, :3]), "his colour bytes")
            want = np.where(mask > 0, np.clip(np.rint(255 * (1 - mask)), 0, 255), 255).astype(np.uint8)
            self.assertTrue(np.array_equal(new[:, :, 3], want))
            self.assertTrue(np.all(new[20 + 5:50 - 5, 10 + 5:40 - 5, 3] == 0))
        sh = record["shapes"][0]
        self.assertEqual(sh["frames"], [1, 3])
        self.assertTrue(sh["whole_shot"])
        self.assertEqual(sh["at"]["first"]["over_half_before"], W * H)
        self.assertEqual(sh["at"]["first"]["over_half_before"] - sh["at"]["first"]["over_half_after"], int((mask >= 0.5 + 1 / 510).sum()))
        self.assertEqual(sh["changed_most"], {"frame": 1, "px": int((mask > 1 / 510).sum())})
        self.assertFalse(sh["none_changed"])

    def test_an_add_puts_the_shape_in_and_never_lowers_the_matte(self):
        solid_take(self.take, [1, 2], alpha=100)
        polygon = [[60, 100], [100, 100], [100, 140], [60, 140]]
        code, err, record = lay(self.folder, guide(2), [shape("add", polygon, feather=0)])
        self.assertEqual(code, 0, err)
        new = read(self.take, 1)[:, :, 3]
        self.assertTrue(np.all(new[100:140, 60:100] == 255))
        self.assertEqual(int((new == 255).sum()), 40 * 40)
        self.assertTrue(np.all(new[new != 255] == 100))
        self.assertEqual(record["shapes"][0]["at"]["first"]["over_half_after"] - record["shapes"][0]["at"]["first"]["over_half_before"], 1600)

    def test_the_order_matters_a_cut_after_an_add_wins_and_an_add_after_a_cut_wins(self):
        square = [[20, 20], [60, 20], [60, 60], [20, 60]]
        solid_take(self.take, [1], alpha=0)
        self.assertEqual(lay(self.folder, guide(1), [shape("add", square, 0), shape("cut", square, 0)])[0], 0)
        self.assertEqual(int(read(self.take, 1)[:, :, 3].max()), 0)
        solid_take(self.take, [1], alpha=0)
        self.assertEqual(lay(self.folder, guide(1), [shape("cut", square, 0), shape("add", square, 0)])[0], 0)
        self.assertEqual(int((read(self.take, 1)[:, :, 3] == 255).sum()), 1600)

    def test_a_shape_is_laid_only_on_the_guide_frames_it_names(self):
        solid_take(self.take, range(1, 7))
        before = {n: read(self.take, n) for n in range(1, 7)}
        code, err, record = lay(self.folder, guide(6), [shape("cut", [[0, 0], [W, 0], [W, 40], [0, 40]], 0, frames=[2, 4])])
        self.assertEqual(code, 0, err)
        for n in range(1, 7):
            touched = not np.array_equal(read(self.take, n), before[n])
            self.assertEqual(touched, 2 <= n <= 4, n)
        sh = record["shapes"][0]
        self.assertEqual((sh["frames"], sh["whole_shot"], sh["changed_frames"]), ([2, 4], False, 3))
        self.assertEqual([sh["at"][k]["frame"] for k in ("first", "middle", "last")], [2, 3, 4])
        self.assertEqual(record["take_frames_written"], 3)

    def test_the_take_frames_are_the_guide_frames_moved_by_the_cards_start(self):
        # the card shows take frames 11 to 16 on guide frames 1 to 6
        solid_take(self.take, range(11, 17))
        code, err, record = lay(self.folder, guide(6, start=11), [shape("cut", [[0, 0], [W, 0], [W, 40]], 0, frames=[3, 3])])
        self.assertEqual(code, 0, err)
        self.assertEqual(record["shapes"][0]["at"]["first"], {**record["shapes"][0]["at"]["first"], "frame": 3, "take_frame": 13})
        self.assertEqual(int(read(self.take, 13)[:, :, 3].min()), 0)
        self.assertEqual(int(read(self.take, 12)[:, :, 3].min()), 255)

    def test_a_held_last_frame_is_one_picture_and_the_record_says_where_else_it_shows(self):
        # a take of 3 frames on a guide of 6: take frame 3 shows on guide frames 3 to 6
        solid_take(self.take, [1, 2, 3])
        code, err, record = lay(self.folder, guide(6, count=3), [shape("cut", [[0, 0], [W, 0], [W, 40]], 0, frames=[1, 4])])
        self.assertEqual(code, 0, err)
        self.assertEqual(record["shapes"][0]["held_beyond"], [[5, 6]])

    def test_a_shape_that_changes_nothing_is_said_not_refused(self):
        solid_take(self.take, [1, 2], alpha=0)
        code, err, record = lay(self.folder, guide(2), [shape("cut", [[0, 0], [30, 0], [30, 30]])])
        self.assertEqual(code, 0, err)
        self.assertEqual((record["shapes"][0]["none_changed"], record["shapes"][0]["changed_frames"], record["take_frames_written"]), (True, 0, 0))

    def test_a_point_more_than_a_picture_outside_or_frames_past_the_shot_stop_it_in_words(self):
        solid_take(self.take, [1, 2])
        code, err, _r = lay(self.folder, guide(2), [shape("cut", [[-W - 1, 0], [10, 0], [10, 10]])])
        self.assertEqual(code, 1)
        self.assertIn("He was not masked in: the shapes on his matte were not laid (shape 1 has a point", err)
        code, err, _r = lay(self.folder, guide(2), [shape("cut", [[0, 0], [10, 0], [10, 10]], frames=[1, 3])])
        self.assertEqual(code, 1)
        self.assertIn("names guide frames 1 to 3 and the shot has 2", err)

    @unittest.skipUnless(FFMPEG, "ffmpeg is not on this machine")
    def test_a_frame_decoded_with_colour_tags_keeps_every_tag_and_every_colour_byte(self):
        os.makedirs(self.take)
        F.make_take(os.path.join(self.folder, "src"), 1, W, H)
        subprocess.run([FFMPEG, "-hide_banner", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc=size={W}x{H}:rate=1,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709",
                        "-f", "lavfi", "-i", f"color=white:size={W}x{H}:rate=1", "-filter_complex", "[0:v]scale=in_color_matrix=bt709:out_range=full,format=rgba[t];[1:v]format=gray[m];[t][m]alphamerge=shortest=1[c]",
                        "-map", "[c]", "-frames:v", "1", "-pix_fmt", "rgba", os.path.join(self.take, S.FRAME_PATTERN % 1)], check=True)
        path = os.path.join(self.take, S.FRAME_PATTERN % 1)
        with open(path, "rb") as fh:
            old_chunks = [t for t, _c in S.png_chunks(fh.read())]
        old = read(self.take, 1)
        code, err, _r = lay(self.folder, guide(1), [shape("cut", [[10, 10], [50, 10], [50, 50], [10, 50]])])
        self.assertEqual(code, 0, err)
        with open(path, "rb") as fh:
            new_chunks = [t for t, _c in S.png_chunks(fh.read())]
        self.assertEqual([t for t in new_chunks if t != b"IDAT"], [t for t in old_chunks if t != b"IDAT"])
        self.assertTrue({b"cICP", b"gAMA", b"cHRM"} & set(old_chunks))
        new = read(self.take, 1)
        self.assertTrue(np.array_equal(new[:, :, :3], old[:, :, :3]))
        self.assertEqual(int(new[30, 30, 3]), 0)


if __name__ == "__main__":
    unittest.main()
