"""A mask-in on a synthetic take: his card rendered alone in Blender, then laid over a synthetic plate.

Run: cd workers/blender && python -m unittest mask_in_test

Blender is found the way the worker finds it (set_build_test.find_blender). With no Blender on the machine
every test here is skipped. The "take" is guide_fixture's: coloured frames with a matte, nothing of anybody.
The plate is noise. A guide has two fixed sizes, so the frames are 720 by 1280; there are four of them.
"""
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import guide_fixture as F  # noqa: E402
import guide_geometry as GG  # noqa: E402
from set_build_test import BLENDER  # noqa: E402
from shot_guide_test import SCRIPT as GUIDE_SCRIPT, base_guide, run_guide, tiny_plan, where  # noqa: E402

SCRIPT = os.path.join(HERE, "mask_in.py")
COMP = os.path.join(HERE, "mask_in_comp.py")
WIDTH, HEIGHT = 720, 1280
TAKE = (270, 480)
CHAIN = {"edge_colour": 3, "edge_tween": 6, "wrap": 0.15, "grain": 0, "grain_size": 0.9, "vignette": 0}


def the_guide(**over):
    """shot_guide_test's guide with a camera that pushes in and moves a little to the side."""
    guide = base_guide(camera={"keys": [{"frame": 1, "at": [0, -3, 0.9], "look_at": [0, 0, 0.9], "focal": 35}, {"frame": 4, "at": [0.3, -1.5, 1.1], "look_at": [0, 0, 1.2], "focal": 40}]})
    guide.update(over)
    return guide


def run_card(folder, guide, take_folder, extra=(), samples=16, timeout=900):
    os.makedirs(folder, exist_ok=True)
    guide_file, cards_file, out = os.path.join(folder, "guide.json"), os.path.join(folder, "cards.json"), os.path.join(folder, "card")
    with open(guide_file, "w") as fh:
        json.dump(guide, fh)
    with open(cards_file, "w") as fh:
        json.dump({"him": take_folder} if take_folder else {}, fh)
    ran = subprocess.run([BLENDER, "--python-exit-code", "1", "-b", "--factory-startup", "-P", SCRIPT, "--", "--guide", guide_file, "--cards", cards_file, "--out", out, "--samples", str(samples), *extra],
                         capture_output=True, text=True, timeout=timeout)
    report = None
    if ran.returncode == 0:
        with open(os.path.join(out, "card.json")) as fh:
            report = json.load(fh)
    return ran, out, report


def card_picture(out, n):
    import cv2

    return cv2.cvtColor(cv2.imread(os.path.join(out, "f_%04d.png" % n), cv2.IMREAD_UNCHANGED), cv2.COLOR_BGRA2RGBA)      # 16-bit R, G, B, A


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the mask-in test is skipped")
class RendersHisCardAlone(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-maskin-")
        cls.take = os.path.join(cls.folder, "take")
        F.make_take(cls.take, 6, *TAKE)
        cls.guide = the_guide()
        cls.ran, cls.out, cls.report = run_card(cls.folder, cls.guide, cls.take)
        cls.card = GG.card_corners((0.0, 0.0, 0.0), 0.0, 1.6, TAKE[0] / TAKE[1])

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def setUp(self):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-2000:])

    def test_it_renders_every_frame_as_16_bit_rgba_and_a_record(self):
        names = sorted(os.listdir(self.out))
        self.assertEqual(names, ["card.json", "f_0001.png", "f_0002.png", "f_0003.png", "f_0004.png"])
        image = card_picture(self.out, 1)
        self.assertEqual((image.shape, str(image.dtype)), ((HEIGHT, WIDTH, 4), "uint16"))
        self.assertEqual((self.report["pass"], self.report["rendered"], self.report["frames"], self.report["width"], self.report["height"]), ("card", True, 4, WIDTH, HEIGHT))
        self.assertEqual(self.report["clip"]["channels"], "RGBA, straight alpha")

    def test_the_scene_holds_the_camera_and_the_card_and_nothing_else(self):
        scene = self.report["scene"]
        self.assertEqual(scene["objects"], ["cam_guide", "card_him"])
        self.assertEqual((scene["motion_blur"], scene["depth_of_field"], scene["fps"], scene["depth_bits"]), (False, False, 24, 16))
        self.assertEqual(self.report["engine"], "BLENDER_EEVEE")
        self.assertEqual(self.report["left_out"], ["guard", "monk", "walker"])
        # where the guard stands there is nothing: a clear film, alpha 0
        image = card_picture(self.out, 1)
        r, c = where(self.guide, 1, (0.75, 1.0, 1.0))
        self.assertTrue(0 <= r < HEIGHT and 0 <= c < WIDTH)
        self.assertEqual(int(image[r, c, 3]), 0)
        for n in (1, 4):
            self.assertEqual(int(card_picture(self.out, n)[2, 2, 3]), 0)

    def test_the_camera_is_the_one_the_guides_own_render_holds(self):
        # the same guide through shot_guide.py (no picture): the two scripts hold the camera in the same place on every frame
        folder = os.path.join(self.folder, "as_guide")
        ran, _out, report = run_guide(folder, tiny_plan(), self.guide, cards={"him": self.take}, extra=("--no-render",), script=GUIDE_SCRIPT)
        self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
        for key in ("at", "aim", "focal"):
            self.assertEqual(self.report["camera"][key], report["camera"][key], key)
        track = GG.camera_track(self.guide)
        for n in (1, 4):
            self.assertLess(math.dist(self.report["camera"]["at"][n - 1], track[n - 1]["at"]), 1e-4)

    def test_inside_him_the_alpha_is_exactly_one_and_the_pixels_are_the_takes_own(self):
        import numpy as np

        self.assertEqual(self.report["person"]["take"]["frames"], [3, 4, 5, 5])
        self.assertEqual(self.report["person"]["take"]["held_frames"], [[4, 4]])
        for n, take_frame in enumerate(self.report["person"]["take"]["frames"], start=1):
            image = card_picture(self.out, n)
            alpha = image[..., 3]
            self.assertGreater(int((alpha == 65535).sum()), 50_000, f"frame {n}: his card has no solid inside")
            for point, colour in (((0.5, 0.15), F.head_colour(take_frame)), ((0.35, 0.5), F.BODY_COLOUR)):
                r, c = where(self.guide, n, self.card["point"](*point))
                patch = image[r - 2:r + 3, c - 2:c + 3]
                self.assertTrue((patch[..., 3] == 65535).all())
                self.assertTrue(np.array_equal(np.round(patch[..., :3] / 257.0).astype(int).reshape(-1, 3), np.tile(colour, (25, 1))), f"frame {n}: not take frame {take_frame}'s own pixels")
            # a clear pixel of the take is loud magenta. None of it is in his body (alpha 0.98 and up). It IS in his
            # soft edge, as the wall behind him is in a real take's: that is what edge colour from inside is for
            # (test_his_outline_takes_his_own_colour_and_not_the_takes_background)
            tinted = (image[..., 0].astype(int) > image[..., 1].astype(int) + 8000) & (image[..., 2].astype(int) > image[..., 1].astype(int) + 8000)
            self.assertEqual(int((tinted & (alpha >= 0.98 * 65535)).sum()), 0)
            self.assertGreater(int((tinted & (alpha > 0) & (alpha < 0.5 * 65535)).sum()), 100)

    def test_the_cards_corners_the_heads_box_and_the_takes_scale_are_where_the_camera_puts_them(self):
        import numpy as np

        person = self.report["person"]
        self.assertIn("one flat view", person["limit"])
        self.assertAlmostEqual(person["card"]["height"], 1.6, places=4)
        for n in (1, 4):
            quad = person["quad_px"][n - 1]
            row = GG.camera_track(self.guide)[n - 1]
            for got, corner in zip(quad, self.card["corners"]):
                col, line, _ = GG.project(corner, row["at"], row["rotation"], GG.focal_pixels(row["focal"], HEIGHT), WIDTH, HEIGHT)
                self.assertLess(math.hypot(got[0] - col, got[1] - line), 0.02)
            # his matte in the picture sits inside the card's corners, and its sides are the body's sides
            alpha = card_picture(self.out, n)[..., 3]
            cols = np.flatnonzero((alpha > 32767).any(axis=0))
            left = where(self.guide, n, self.card["point"](F.BODY["x0"], 0.6))[1]
            right = where(self.guide, n, self.card["point"](F.BODY["x1"], 0.6))[1]
            self.assertGreaterEqual(cols[0], min(q[0] for q in quad) - 1)
            self.assertLessEqual(abs(int(np.flatnonzero(alpha[where(self.guide, n, self.card["point"](0.5, 0.6))[0]] > 32767)[0]) - left), 2)
            self.assertLessEqual(abs(int(np.flatnonzero(alpha[where(self.guide, n, self.card["point"](0.5, 0.6))[0]] > 32767)[-1]) - right), 2)
            # the head's box holds the head: its middle is the head's colour, and above its top there is nothing
            x0, y0, x1, y1 = person["head_px"][n - 1]
            image = card_picture(self.out, n)
            take_frame = person["take"]["frames"][n - 1]
            middle = image[int((y0 + y1) / 2) - int((y1 - y0) * 0.2), int((x0 + x1) / 2)]
            self.assertTrue(np.array_equal(np.round(middle[:3] / 257.0).astype(int), np.array(F.head_colour(take_frame))))
            if y0 > 6:
                self.assertEqual(int(image[int(y0) - 5, int((x0 + x1) / 2), 3]), 0)
        # frame 1 looks at the card straight on: one take pixel is the card's height in pixels over the take's height
        quad = person["quad_px"][0]
        self.assertAlmostEqual(person["take_px_scale"][0], (quad[0][1] - quad[3][1]) / TAKE[1], places=3)
        self.assertGreater(person["take_px_scale"][3], person["take_px_scale"][0])
        self.assertEqual(len(person["face"]["px"]), 4)
        self.assertGreater(person["face"]["px"][3], person["face"]["px"][0])
        self.assertEqual(person["angle"]["warn_past"], GG.CARD_WARN_DEGREES)

    def lay(self, name, settings, plate_of):
        """mask_in_comp.py on this class's card pass over a plate made by `plate_of(number)`. Returns (out, plate, report, stdout)."""
        import cv2

        plate, out = os.path.join(self.folder, f"plate_{name}"), os.path.join(self.folder, f"out_{name}")
        os.makedirs(plate, exist_ok=True)
        shown = [1, 2, 3, 4]
        for number in shown:
            cv2.imwrite(os.path.join(plate, "f_%04d.png" % number), plate_of(number))
        conform = os.path.join(self.folder, f"conform_{name}.json")
        with open(conform, "w") as fh:
            json.dump({"map": "index", "frames": shown, "width": WIDTH, "height": HEIGHT, "speed": 1, "said": []}, fh)
        ran = subprocess.run([sys.executable, "-I", COMP, "--card", self.out, "--plate", plate, "--conform", conform, "--settings", json.dumps(settings), "--out", out], capture_output=True, text=True, timeout=600)
        self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
        with open(os.path.join(out, "report.json")) as fh:
            return out, plate, json.load(fh), ran.stdout

    def test_his_outline_takes_his_own_colour_and_not_the_takes_background(self):
        import cv2
        import numpy as np

        grey = lambda number: np.full((HEIGHT, WIDTH, 3), 128, np.uint8)  # noqa: E731
        off = dict(CHAIN, edge_colour=0, wrap=0)
        counts = {}
        for name, settings in (("raw", off), ("edge", dict(off, edge_colour=3))):
            out, _plate, report, _said = self.lay(name, settings, grey)
            self.assertEqual(report["proof"]["levels"], 0)
            total = 0
            for n in (1, 2, 3, 4):
                got = cv2.imread(os.path.join(out, "frames", "f_%04d.png" % n), cv2.IMREAD_COLOR).astype(int)
                # the take's clear colour over grey: red and blue both well over green. Nothing of him or the plate is.
                total += int(((got[..., 2] > got[..., 1] + 12) & (got[..., 0] > got[..., 1] + 12) & (got[..., 2] > 128)).sum())
            counts[name] = total
        self.assertGreater(counts["raw"], 500, "the synthetic take's clear colour should show in his raw outline")
        self.assertLess(counts["edge"], counts["raw"] * 0.25, counts)

    def test_laid_over_a_plate_the_proof_is_zero_and_the_plate_is_untouched_where_he_is_not(self):
        import cv2
        import numpy as np

        noise = lambda number: cv2.GaussianBlur(np.random.default_rng(number).integers(0, 256, (HEIGHT, WIDTH, 3), dtype=np.uint8), (0, 0), 5)  # noqa: E731
        out, plate, report, said = self.lay("chain", CHAIN, noise)
        proof = next(line for line in said.splitlines() if line.startswith("MASKIN proof:"))
        self.assertIn("at most 0 of 255 levels", proof)
        self.assertEqual(report["proof"]["levels"], 0)
        self.assertGreater(report["proof"]["pixels"], 4 * 50_000)
        self.assertEqual(report["matte"]["no_core_frames"], [])
        self.assertEqual(report["head_still"]["frame"], 4)          # the push-in ends closest
        self.assertEqual(report["head_still"]["resized"], False)
        self.assertEqual(sorted(n for n in os.listdir(out) if n.endswith(".png")), ["still_first.png", "still_head_closest.png", "still_last.png", "still_middle.png"])
        moved = 0
        for n in (1, 2, 3, 4):
            got = cv2.imread(os.path.join(out, "frames", "f_%04d.png" % n), cv2.IMREAD_COLOR)
            card = card_picture(self.out, n)
            # far from him the picture is the plate, to the level: nothing was graded, blurred or grained here
            far = cv2.erode((card[..., 3] == 0).astype(np.uint8), np.ones((41, 41), np.uint8)) > 0
            self.assertTrue(np.array_equal(got[far], cv2.imread(os.path.join(plate, "f_%04d.png" % n), cv2.IMREAD_COLOR)[far]))
            # inside the solid core, measured here from the two pictures: what the outline finish moved
            core = cv2.erode((card[..., 3] == 65535).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)), borderType=cv2.BORDER_CONSTANT, borderValue=0) > 0
            self.assertEqual(int(core.sum()), report["matte"]["core_px"][n - 1])
            his = np.round(card[..., :3][core] / 257.0).astype(int)
            moved = max(moved, int(np.abs(got[core][:, ::-1].astype(int) - his).max()))
            # far inside him (past where the wrap's band reaches) it is his card to the level, after the finish too
            deep = cv2.erode((card[..., 3] == 65535).astype(np.uint8), np.ones((121, 121), np.uint8)) > 0
            if n == 4:
                self.assertGreater(int(deep.sum()), 10_000)
            self.assertTrue(np.array_equal(got[deep][:, ::-1], np.round(card[..., :3][deep] / 257.0).astype(np.uint8)))
        # the report's own number for what the finish changed inside the core is the number measured here
        self.assertEqual(report["finish"]["core_change"]["levels"], moved)


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the mask-in test is skipped")
class RefusesWhatItCannotLay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-maskin-no-")
        cls.take = os.path.join(cls.folder, "take")
        F.make_take(cls.take, 6, *TAKE)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def refused(self, name, guide, words, take="take"):
        ran, out, _ = run_card(os.path.join(self.folder, name), guide, self.take if take == "take" else take, extra=("--no-render",))
        self.assertEqual(ran.returncode, 1, name)
        last = [line for line in ran.stderr.splitlines() if line.startswith("He was not masked in:")]
        self.assertEqual(len(last), 1, ran.stderr[-1500:])
        self.assertIn(words, last[0])
        self.assertFalse(os.path.exists(os.path.join(out, "card.json")))

    def test_a_guide_with_no_take_card_or_with_two_is_refused_in_one_sentence(self):
        guide = the_guide()
        nobody = dict(guide, people=[p for p in guide["people"] if p["kind"] != "take_card"])
        self.refused("none", nobody, "a mask-in lays one take card over a plate, and this guide has 0")
        twice = dict(guide, people=guide["people"] + [dict(guide["people"][0], name="her", at=[1, 0, 0])])
        self.refused("two", twice, "and this guide has 2")

    def test_a_card_with_no_decoded_frames_is_refused(self):
        self.refused("empty", the_guide(), "him", take=os.path.join(self.folder, "nothing-here"))


if __name__ == "__main__":
    unittest.main()
