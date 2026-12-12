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
CHAIN = {"edge_colour": 3, "edge_tween": 6, "wrap": 0.15, "grain": 0, "grain_size": 0.9, "vignette": 0, "matte_floor": 0, "matte_ceiling": 1,
         "scene_gain_r": 1, "scene_gain_g": 1, "scene_gain_b": 1, "shadow": 0, "shadow_soft": 4,
         "sky_r": 0, "sky_g": 0, "sky_b": 0, "sky_amount": 0, "sky_reach": 26, "contact": 0, "shadow_base": 0}
SHADOW_SCRIPT = os.path.join(HERE, "mask_in_shadow.py")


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
        self.assertEqual(sorted(n for n in os.listdir(out) if n.endswith(".png")), ["still_first.png", "still_head_closest.png", "still_head_closest_outline_touched.png", "still_last.png", "still_middle.png"])
        # the proof stands past the wrap's reach at his size on screen on each frame, and says how far
        scales = report["person"]["take_px_scale"]
        self.assertEqual(report["proof"]["erode_px"], [max(1, math.ceil(4 * v)) + math.ceil(20 * v) + 1 + 4 + 1 for v in scales])
        self.assertEqual(report["proof"]["pixels"], sum(report["matte"]["proof_core_px"]))
        self.assertGreater(report["finish"]["core_change"]["pixels"], 1000)
        change = report["finish"]["core_change"]
        self.assertLess(change["depth_px"], report["proof"]["finish_reach_px"][change["depth_frame"] - 1])       # the reach is never under what was measured
        self.assertTrue(any(w.startswith("the outline finish changed his card's pixels") for w in report["warnings"]))
        self.assertEqual(report["card_resample"]["interpolation"], "Linear")
        self.assertEqual(report["card_resample"]["shown_px_per_take_px"]["first"], scales[0])
        self.assertEqual(report["card_resample"]["shown_px_per_take_px"]["at_widest_face"], scales[3])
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


STRIPES = (1, 2, 4)            # widths in take pixels
LOW, HIGH = 80, 180
STRIPE_TAKE = (360, 640)


def stripe_take(folder, count=2):
    """A take of vertical stripes, solid everywhere: three bands, 1, 2 and 4 take pixels wide, of 80 and 180."""
    import cv2
    import numpy as np

    width, height = STRIPE_TAKE
    rgba = np.zeros((height, width, 4), np.uint8)
    rgba[..., 3] = 255
    cols = np.arange(width)
    for k, wide in enumerate(STRIPES):
        rgba[k * height // 3:(k + 1) * height // 3, :, :3] = np.where((cols // wide) % 2 == 0, LOW, HIGH)[None, :, None]
    os.makedirs(folder, exist_ok=True)
    for n in range(1, count + 1):
        cv2.imwrite(os.path.join(folder, "f_%04d.png" % n), cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGRA))


def stripe_guide(scale):
    """A camera square on to the card, so one take pixel covers `scale` frame pixels. Frame 1: the card's pixels
    on the frame's. Frame 2: the camera half a frame pixel to the side."""
    width, height = STRIPE_TAKE
    depth = GG.focal_pixels(35, HEIGHT) * 1.6 / height / scale
    half = 0.5 * 1.6 / height / scale
    guide = base_guide(frames=2, camera={"keys": [{"frame": 1, "at": [0, -depth, 0.8], "look_at": [0, 0, 0.8], "focal": 35}, {"frame": 2, "at": [half, -depth, 0.8], "look_at": [half, 0, 0.8], "focal": 35}]})
    guide["people"] = [dict(guide["people"][0], start_frame=1, count=2)]
    return guide


def kept(out, n, scale):
    """The share of each band's RMS contrast frame n kept ({"1px": ..}), and the least alpha where it was read."""
    import numpy as np

    image = card_picture(out, n)
    green = image[..., 1].astype(np.float64) / 257.0
    cy, cx, span = HEIGHT // 2, WIDTH // 2, int(STRIPE_TAKE[0] * scale * 0.4)
    shares, least = {}, 65535
    for k, wide in enumerate(STRIPES):
        row = cy + int((k - 1) * STRIPE_TAKE[1] * scale / 3)
        shares[f"{wide}px"] = float(green[row - 3:row + 4, cx - span:cx + span].std() / ((HIGH - LOW) / 2.0))
        least = min(least, int(image[row - 3:row + 4, cx - span:cx + span, 3].min()))
    return shares, least


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the mask-in test is skipped")
class ResamplesHisTakeAsMeasured(unittest.TestCase):
    """What the card pass keeps of fine detail, measured on stripes. The numbers mask_in.py reports
    (CARD_RESAMPLE_MEASURED) are held here to what a render gives."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-maskin-stripes-")
        cls.take = os.path.join(cls.folder, "take")
        stripe_take(cls.take)
        cls.runs = {scale: run_card(os.path.join(cls.folder, name), stripe_guide(scale), cls.take) for name, scale in (("one", 1.0), ("half", 0.5), ("between", 0.875))}

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def setUp(self):
        for ran, _out, _report in self.runs.values():
            self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])

    def test_at_one_to_one_on_the_grid_his_pixels_come_through_as_they_are(self):
        import numpy as np

        _ran, out, report = self.runs[1.0]
        self.assertAlmostEqual(report["person"]["take_px_scale"][0], 1.0, places=3)
        resample = report["card_resample"]
        self.assertEqual((resample["interpolation"], resample["filter_px"], resample["filter_px_least"], resample["filter_px_most"]), ("Linear", [0.01, 0.01], 0.01, 0.01))
        shares, least = kept(out, 1, 1.0)
        self.assertEqual(least, 65535)
        for band in ("1px", "2px", "4px"):
            self.assertGreater(shares[band], 0.985, band)
            self.assertAlmostEqual(shares[band], resample["measured"]["at_1_to_1"]["on_the_grid"][band], delta=0.02)
        # and to the level: a row of the 1 px band is the take's own 80 and 180, within one level
        image = card_picture(out, 1)
        row = np.round(image[HEIGHT // 2 - STRIPE_TAKE[1] // 3, WIDTH // 2 - 100:WIDTH // 2 + 100, 1] / 257.0).astype(int)
        self.assertLessEqual(int(np.minimum(np.abs(row - LOW), np.abs(row - HIGH)).max()), 1)
        self.assertEqual(sorted(set(np.abs(np.diff(row)) > 90)), [True])

    def test_half_a_pixel_off_the_grid_two_neighbours_are_averaged_and_the_report_says_so(self):
        _ran, out, report = self.runs[1.0]
        shares, _least = kept(out, 2, 1.0)
        said = report["card_resample"]["measured"]["at_1_to_1"]["half_a_pixel_off"]
        self.assertLess(shares["1px"], 0.03)                        # detail one pixel wide is lost there: no filter choice keeps it
        for band in ("1px", "2px", "4px"):
            self.assertAlmostEqual(shares[band], said[band], delta=0.03)
        self.assertIn("Half a pixel off, two neighbours are averaged", report["card_resample"]["measured"]["means"])

    def test_shown_smaller_than_it_is_the_filter_widens_and_no_moire_comes_through(self):
        _ran, out, report = self.runs[0.5]
        self.assertAlmostEqual(report["person"]["take_px_scale"][0], 0.5, places=3)
        self.assertEqual(report["card_resample"]["filter_px"], [1.5, 1.5])
        said = report["card_resample"]["measured"]["at_0.5"]
        for n, where_ in ((1, "on_the_grid"), (2, "half_a_pixel_off")):
            shares, _least = kept(out, n, 0.5)
            self.assertLess(shares["1px"], 0.02)                    # stripes half a frame pixel wide: nothing of them may show
            for band in ("2px", "4px"):
                self.assertAlmostEqual(shares[band], said[where_][band], delta=0.03)

    def test_between_the_two_the_filter_is_a_straight_ramp(self):
        _ran, _out, report = self.runs[0.875]
        self.assertAlmostEqual(report["person"]["take_px_scale"][0], 0.875, places=3)
        for got in report["card_resample"]["filter_px"]:
            self.assertAlmostEqual(got, 0.01 + 1.49 * 0.5, delta=0.01)
        self.assertIn("0.01 px where one pixel of his take covers one pixel of the frame or more", report["card_resample"]["filter_rule"])
        self.assertIn("720 by 1280, the guide's size", report["card_resample"]["output"])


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


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the mask-in test is skipped")
class AGuideThatLeavesSetObjectsOutIsLaidTheSame(unittest.TestCase):
    """A guide may leave top-level objects of its set's plan out of its own render (set.leave_out). A mask-in
    reads the guide's camera and its take card and draws no set: it takes such a guide, and the list changes
    nothing in the card pass or the shadow pass. A name no plan has is taken too: a mask-in has no plan."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-maskin-leave-out-")
        cls.take = os.path.join(cls.folder, "take")
        F.make_take(cls.take, 6, *TAKE)
        cls.plain = the_guide(frames=2, camera={"keys": [{"frame": 1, "at": [0, -3, 0.9], "look_at": [0, 0, 0.9], "focal": 35}, {"frame": 2, "at": [0.3, -1.5, 1.1], "look_at": [0, 0, 1.2], "focal": 40}]})
        cls.less = dict(cls.plain, set=dict(cls.plain["set"], leave_out=["cushion", "no_such_object"]))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    @staticmethod
    def but_times(report):
        return {k: v for k, v in report.items() if k != "timings"}

    def same_pictures(self, a, b):
        """Every frame of the two folders, decoded: the same size, the same depth and the same value in every pixel.
        (The files themselves differ: Blender writes the time into each PNG.)"""
        import cv2
        import numpy as np

        names = sorted(n for n in os.listdir(a) if n.endswith(".png"))
        self.assertEqual(names, sorted(n for n in os.listdir(b) if n.endswith(".png")))
        self.assertEqual(len(names), 2)
        for name in names:
            x, y = (cv2.imread(os.path.join(folder, name), cv2.IMREAD_UNCHANGED) for folder in (a, b))
            self.assertEqual((x.shape, x.dtype.name), (y.shape, y.dtype.name), name)
            self.assertTrue(np.array_equal(x, y), name)

    def test_the_card_pass_takes_the_guide_and_renders_the_same_frames_and_the_same_record(self):
        plain = run_card(os.path.join(self.folder, "card_plain"), self.plain, self.take)
        less = run_card(os.path.join(self.folder, "card_less"), self.less, self.take)
        for ran, _out, _report in (plain, less):
            self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
        self.assertEqual(self.but_times(less[2]), self.but_times(plain[2]))
        self.same_pictures(plain[1], less[1])
        # the record's own left_out is the people a mask-in does not draw, as before: nothing of the set is in it
        self.assertEqual(less[2]["left_out"], ["guard", "monk", "walker"])
        self.assertNotIn("no_such_object", json.dumps(less[2]))

    def test_the_shadow_pass_takes_the_guide_and_renders_the_same_factor_and_the_same_record(self):
        plain = run_shadow(os.path.join(self.folder, "shadow_plain"), (40, 60), self.plain, self.take)
        less = run_shadow(os.path.join(self.folder, "shadow_less"), (40, 60), self.less, self.take)
        for ran, _out, _report in (plain, less):
            self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
        self.assertEqual(self.but_times(less[2]), self.but_times(plain[2]))
        self.same_pictures(plain[1], less[1])
        self.assertNotIn("no_such_object", json.dumps(less[2]))

    def test_a_list_that_is_not_a_list_of_names_is_still_a_guide_that_does_not_pass(self):
        bad = dict(self.plain, set=dict(self.plain["set"], leave_out="cushion"))
        ran, out, _ = run_card(os.path.join(self.folder, "card_bad"), bad, self.take, extra=("--no-render",))
        self.assertEqual(ran.returncode, 1)
        last = [line for line in ran.stderr.splitlines() if line.startswith("He was not masked in:")]
        self.assertEqual(len(last), 1, ran.stderr[-1500:])
        self.assertIn("set.leave_out is not a list of at most 20 names", last[0])
        self.assertFalse(os.path.exists(os.path.join(out, "card.json")))


def run_shadow(folder, sun, guide, take_folder, soft=4.0, extra=(), timeout=900):
    """The shadow pass as the worker runs it: the guide, the take folders and the plan's sun as two numbers (`sun`
    is (elevation, azimuth), or None to hand none)."""
    os.makedirs(folder, exist_ok=True)
    files = {}
    for name, value in (("guide", guide), ("cards", {"him": take_folder})):
        files[name] = os.path.join(folder, f"{name}.json")
        with open(files[name], "w") as fh:
            json.dump(value, fh)
    out = os.path.join(folder, "shadow")
    given_sun = [] if sun is None else ["--sun-elevation", str(sun[0]), "--sun-azimuth", str(sun[1])]
    ran = subprocess.run([BLENDER, "--python-exit-code", "1", "-b", "--factory-startup", "-P", SHADOW_SCRIPT, "--", "--guide", files["guide"], "--cards", files["cards"],
                          *given_sun, "--out", out, "--soft", str(soft), "--samples", "32", *extra], capture_output=True, text=True, timeout=timeout)
    report = None
    if ran.returncode == 0:
        with open(os.path.join(out, "shadow.json")) as fh:
            report = json.load(fh)
    return ran, out, report


def enclosed_lit(factor):
    """Pixels inside his shadow that are fully lit: factor 1 (0.999 and up) and not joined to the frame's border
    without crossing a pixel under 0.5. A line or a hole in the shadow shows here."""
    import cv2
    import numpy as np

    open_ = (factor >= 0.5).astype(np.uint8)
    count, labels = cv2.connectedComponents(open_, connectivity=4)
    border = set(np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]])).tolist())
    inside = (open_ == 1) & ~np.isin(labels, list(border))
    return int((inside & (factor >= 0.999)).sum())


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the mask-in test is skipped")
class CastsHisShadowFromTheSetsSun(unittest.TestCase):
    """The shadow pass with the plan's sun behind him and to the side, his card at the origin facing -Y, the guide's
    camera level at first (the horizon in frame) and pushing in."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-maskin-shadow-")
        cls.take = os.path.join(cls.folder, "take")
        F.make_take(cls.take, 6, *TAKE)
        cls.guide = the_guide()
        # the sun 40 degrees up at azimuth 60: behind him (+Y) and to +X, so his shadow falls toward -Y and -X
        cls.ran, cls.out, cls.report = run_shadow(cls.folder, (40, 60), cls.guide, cls.take)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def setUp(self):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-2000:])

    def factor(self, n):
        import cv2

        image = cv2.imread(os.path.join(self.out, "f_%04d.png" % n), cv2.IMREAD_UNCHANGED)
        self.assertEqual((image.dtype.name, image.shape), ("uint16", (HEIGHT, WIDTH)))
        return image / 65535.0

    def test_it_writes_one_grey_factor_a_frame_and_a_record_that_says_what_it_is(self):
        self.assertEqual(sorted(os.listdir(self.out)), ["f_0001.png", "f_0002.png", "f_0003.png", "f_0004.png", "shadow.json"])
        r = self.report
        self.assertEqual((r["pass"], r["frames"], r["width"], r["height"], r["engine"]), ("shadow", 4, WIDTH, HEIGHT, "BLENDER_EEVEE"))
        self.assertEqual((r["sun"]["elevation"], r["sun"]["azimuth"], r["sun"]["soft_degrees"]), (40.0, 60.0, 4.0))
        self.assertIn("its plan's sky.sun", r["sun"]["from"])
        # one ground plane at his contact: the fixture's matte reaches the bottom of its picture, the card stands at 0
        self.assertFalse(r["set_in_pass"])
        self.assertIn("one flat ground plane at the height of his contact", r["ground"]["what"])
        self.assertIn("lowest solid row of his matte", r["ground"]["how"])
        # (the card stands at z 0 on the bottom middle of its picture, 1.6 m high)
        self.assertAlmostEqual(r["ground"]["z"], (1.0 - r["ground"]["contact_share_down"]) * 1.6, places=3)
        self.assertFalse(r["ground"]["low_sun"])
        # the plane holds his whole shadow: his card's height cast at 40 degrees is well inside it
        self.assertGreater(r["ground"]["reach"], 1.6 / math.tan(math.radians(40)))
        self.assertEqual(r["caster"]["what"], "his front outline turned to face the sun: an approximation of his shape from the sun's side, not his true side outline")
        self.assertFalse(r["caster"]["seen_by_camera"])
        # turned square to the sun across the ground (azimuth 60), by the shorter of the two turns: 30 degrees, not 150,
        # so his left stays his left; the caster's back faces the sun
        facing = GG.facing_of(r["caster"]["turned_to"])
        self.assertAlmostEqual(math.degrees(math.atan2(facing[1], facing[0])) % 360, 240.0, places=3)
        self.assertAlmostEqual(r["caster"]["turn_degrees"], -30.0, places=3)
        self.assertEqual(len(r["caster"]["pivot"]["at"]), 3)
        self.assertEqual(len(r["limits"]), 6)
        self.assertGreater(r["timings"]["render"], 0)

    def test_his_shadow_falls_away_from_the_sun_and_nothing_else_is_in_the_factor(self):
        import numpy as np

        factor = self.factor(1)
        dark = factor < 0.5
        self.assertGreater(int(dark.sum()), 2000)
        self.assertGreaterEqual(float(factor.min()), 0.0)
        self.assertLessEqual(float(factor.max()), 1.0)
        # nothing but his shadow is in it: everywhere else is 1, and above the horizon (the camera is level on frame 1) all of it
        self.assertGreater(float((factor > 0.999).mean()), 0.9)
        self.assertEqual(float(factor[: HEIGHT // 2 - 2].min()), 1.0)
        # no line or hole inside it
        for n in (1, 2, 3, 4):
            self.assertEqual(enclosed_lit(self.factor(n)), 0)
        # on frame 1 the camera looks along +Y at him from 3 m: his shadow falls toward -X (frame left) and toward the camera (down the frame)
        ys, xs = np.nonzero(dark)
        self.assertLess(float(xs.mean()), WIDTH / 2)
        self.assertGreater(float(ys.mean()), HEIGHT / 2)

    def test_the_factor_of_a_frame_follows_the_take_frame_the_card_shows(self):
        import numpy as np

        counts = [int((self.factor(n) < 0.5).sum()) for n in (1, 2, 3, 4)]
        self.assertGreater(counts[0], 0)
        self.assertGreater(len(set(counts)), 1)          # the camera pushes in (his shadow leaves the bottom of the frame) and the take's frames differ
        self.assertFalse(np.array_equal(self.factor(1), self.factor(4)))

    def test_laid_on_the_plate_the_proof_is_zero_and_the_plate_darkens_only_where_the_factor_says(self):
        import cv2
        import numpy as np

        card_ran, card_out, _ = run_card(os.path.join(self.folder, "cardpass"), self.guide, self.take)
        self.assertEqual(card_ran.returncode, 0, card_ran.stderr[-1500:])
        plate = os.path.join(self.folder, "plate")
        os.makedirs(plate, exist_ok=True)
        for number in (1, 2, 3, 4):
            cv2.imwrite(os.path.join(plate, "f_%04d.png" % number), np.full((HEIGHT, WIDTH, 3), 170, np.uint8))
        conform = os.path.join(self.folder, "conform.json")
        with open(conform, "w") as fh:
            json.dump({"map": "index", "frames": [1, 2, 3, 4], "width": WIDTH, "height": HEIGHT, "speed": 1, "said": []}, fh)
        out = os.path.join(self.folder, "out")
        settings = dict(CHAIN, shadow=0.72, scene_gain_r=0.9)
        ran = subprocess.run([sys.executable, "-I", COMP, "--card", card_out, "--plate", plate, "--conform", conform, "--settings", json.dumps(settings), "--out", out, "--shadow", self.out],
                             capture_output=True, text=True, timeout=600)
        self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
        with open(os.path.join(out, "report.json")) as fh:
            report = json.load(fh)
        self.assertEqual(report["proof"]["levels"], 0)
        counts = [int((self.factor(n) < 0.5).sum()) for n in (1, 2, 3, 4)]
        self.assertEqual(report["shadow"]["in_shadow"]["px"], counts)
        self.assertEqual(report["shadow"]["in_shadow"]["frames"], sum(1 for c in counts if c > 0))
        self.assertEqual(report["shadow"]["in_shadow"]["px_at"], {"first": counts[0], "middle": counts[1], "last": counts[3]})
        got = cv2.imread(os.path.join(out, "frames", "f_0001.png"), cv2.IMREAD_COLOR).astype(int)
        card = card_picture(card_out, 1)
        clear = card[..., 3] == 0
        factor = self.factor(1)
        lit, shade = clear & (factor > 0.999), clear & (factor < 0.01)
        self.assertGreater(int(shade.sum()), 500)
        # lit: only the gain; in full shadow the plate keeps 0.28 of its light, in linear light
        lin = ((170 / 255 + 0.055) / 1.055) ** 2.4
        to8 = lambda v: round(255 * (1.055 * v ** (1 / 2.4) - 0.055))  # noqa: E731
        self.assertEqual(set(got[lit][:, 2].tolist()), {to8(lin * 0.9)})
        self.assertEqual(set(got[lit][:, 1].tolist()), {170})
        self.assertLessEqual(abs(int(np.median(got[shade][:, 1])) - to8(lin * 0.28)), 1)


def make_shape_take(folder, count, cols, rows, notch=False, width=270, height=480):
    """Take frames of a plain block figure: solid from `cols` (shares across, from the left) and `rows` (shares
    down, from the top), clear elsewhere. With `notch` its upper right quarter (as the picture reads) is cleared."""
    import cv2
    import numpy as np

    os.makedirs(folder, exist_ok=True)
    c0, c1 = int(cols[0] * width), int(cols[1] * width)
    r0, r1 = int(rows[0] * height), int(rows[1] * height)
    for n in range(1, count + 1):
        picture = np.zeros((height, width, 4), np.uint8)
        picture[r0:r1, c0:c1] = (90, 120, 150, 255)
        if notch:
            picture[r0:(r0 + r1) // 2, (c0 + c1) // 2:c1] = 0
        cv2.imwrite(os.path.join(folder, "f_%04d.png" % n), picture)


TOP_H, TOP_FOCAL = 8.0, 20.0
TOP_M_PER_PX = TOP_H * 36.0 / TOP_FOCAL / HEIGHT          # metres of ground to one pixel, seen straight down from 8 m


def top_down_guide(heading=0.0):
    """A guide whose camera looks straight down from 8 m at his card: frame right is +X, frame up is +Y."""
    keys = [{"frame": 1, "at": [0, 0, TOP_H], "look_at": [0, 0, 0], "focal": TOP_FOCAL}, {"frame": 4, "at": [0, 0, TOP_H], "look_at": [0, 0, 0], "focal": TOP_FOCAL}]
    guide = the_guide(camera={"keys": keys})
    guide["people"] = [dict(p, heading=heading) for p in guide["people"] if p["kind"] == "take_card"]
    return guide


def ground_points(mask):
    """The ground (x, y) in metres of every True pixel of a straight-down frame."""
    import numpy as np

    rows, cols = np.nonzero(mask)
    return (cols + 0.5 - WIDTH / 2) * TOP_M_PER_PX, -(rows + 0.5 - HEIGHT / 2) * TOP_M_PER_PX


def read_factor(out, n):
    import cv2

    return cv2.imread(os.path.join(out, "f_%04d.png" % n), cv2.IMREAD_UNCHANGED) / 65535.0


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the mask-in test is skipped")
class HisShadowKeepsHisSidesHisBaseAndItsWholeness(unittest.TestCase):
    """Straight down on the ground plane: which side of his shadow a notch lands on, where his shadow starts (at his
    base, also when his feet stand above the card's anchor), that nothing lit is inside it, and a very low sun."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-maskin-shadow-sides-")
        cls.notched = os.path.join(cls.folder, "notched")
        make_shape_take(cls.notched, 6, (0.3, 0.7), (0.1, 1.0), notch=True)
        cls.plain = os.path.join(cls.folder, "plain")
        make_shape_take(cls.plain, 6, (0.3, 0.7), (0.1, 1.0))
        cls.aside = os.path.join(cls.folder, "aside")
        make_shape_take(cls.aside, 6, (0.05, 0.35), (0.3, 1.0))
        cls.runs = {}
        # a sun behind him and to his left (azimuth 120), and one in front of him and to his right (azimuth 300)
        for name, azimuth in (("behind", 120.0), ("front", 300.0)):
            cls.runs[name] = run_shadow(os.path.join(cls.folder, name), (40, azimuth), top_down_guide(), cls.notched)
        # the sun at azimuth 355: square to it is a turn of 85 degrees for a card facing -Y
        cls.runs["aside"] = run_shadow(os.path.join(cls.folder, "aside"), (40, 355.0), top_down_guide(), cls.aside)
        # an upright figure whose matte ends 0.15 of the card above its bottom edge, the card's anchor: his feet stand
        # 0.24 m above the anchor (on B1 the anchor stood 0.38 m under the floor). The sun behind him (azimuth 90):
        # his shadow falls toward -Y, down the frame, from his base
        cls.raised = os.path.join(cls.folder, "raised")
        make_shape_take(cls.raised, 6, (0.3, 0.7), (0.1, 0.85))
        cls.runs["raised"] = run_shadow(os.path.join(cls.folder, "raised"), (40, 90.0), top_down_guide(), cls.raised)
        # a wide base (a seated figure: 0.72 m of a 0.9 m card) with the sun behind him and to his left: a turn of 30 degrees
        cls.wide = os.path.join(cls.folder, "wide")
        make_shape_take(cls.wide, 6, (0.1, 0.9), (0.1, 1.0))
        cls.runs["wide"] = run_shadow(os.path.join(cls.folder, "wide"), (40, 120.0), top_down_guide(), cls.wide)
        # a sun 2 degrees up: the plane is sized for 5 and the record says so; it still renders
        cls.runs["low"] = run_shadow(os.path.join(cls.folder, "low"), (2, 90.0), top_down_guide(), cls.plain)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def ran(self, name):
        ran, out, report = self.runs[name]
        self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
        return out, report

    def notch_side(self, name, azimuth):
        """Where the far half of his shadow lies across its own axis: + toward the picture's right (+X here), - left."""
        import numpy as np

        out, report = self.ran(name)
        xs, ys = ground_points(read_factor(out, 1) < 0.5)
        self.assertGreater(xs.size, 1500)
        a = math.radians(azimuth)
        away = np.array([-math.cos(a), -math.sin(a)])                     # his shadow falls away from the sun
        across = np.array([1.0, 0.0]) - away * away[0]                    # the card's right (+X), square to the shadow
        across /= np.linalg.norm(across)
        pivot = np.array(report["caster"]["pivot"]["at"][:2])
        along = (xs - pivot[0]) * away[0] + (ys - pivot[1]) * away[1]
        side = (xs - pivot[0]) * across[0] + (ys - pivot[1]) * across[1]
        far = along > np.median(along)
        near = ~far
        return float(side[far].mean() - side[near].mean()), report

    def test_a_notch_in_his_upper_right_lands_on_the_right_of_his_shadow_with_the_sun_behind_him(self):
        shift, report = self.notch_side("behind", 120.0)
        # the upper right of the picture is cleared, so the far (upper) half of his shadow sits to the LEFT
        self.assertLess(shift, -0.05)
        self.assertLessEqual(abs(report["caster"]["turn_degrees"]), 90.0)
        self.assertAlmostEqual(report["caster"]["turn_degrees"], 30.0, places=3)

    def test_a_notch_in_his_upper_right_lands_on_the_right_of_his_shadow_with_the_sun_in_front_of_him(self):
        shift, report = self.notch_side("front", 300.0)
        self.assertLess(shift, -0.05)
        self.assertAlmostEqual(report["caster"]["turn_degrees"], 30.0, places=3)

    def test_turned_85_degrees_an_off_centre_figure_keeps_his_shadow_at_his_base(self):
        import numpy as np

        out, report = self.ran("aside")
        self.assertAlmostEqual(report["caster"]["turn_degrees"], 85.0, places=3)
        # his base stands at the middle of his lowest band: 0.2 across a card 1.6 x 0.5625 = 0.9 m wide, anchored at 0.5
        base_x = (report["caster"]["pivot"]["share_across"] - 0.5) * 1.6 * TAKE[0] / TAKE[1]
        self.assertAlmostEqual(report["caster"]["pivot"]["share_across"], 0.2, delta=0.01)
        self.assertAlmostEqual(report["caster"]["pivot"]["at"][0], base_x, places=3)
        self.assertAlmostEqual(report["caster"]["pivot"]["at"][1], 0.0, places=3)
        xs, ys = ground_points(read_factor(out, 1) < 0.5)
        nearest = float(np.min(np.hypot(xs - base_x, ys)))
        self.assertLess(nearest, 0.05)                                    # attached: about a pixel from his base
        # turned about the card's anchor instead, his base would stand about 0.27 m from there

    def test_his_shadow_starts_at_his_base_on_a_plane_at_his_contact_with_no_lit_gap(self):
        import numpy as np

        out, report = self.ran("raised")
        # the plane stands at his feet, not at the card's anchor (z 0): 0.15 of a 1.6 m card above it
        self.assertAlmostEqual(report["ground"]["contact_share_down"], 0.85, delta=0.003)
        self.assertAlmostEqual(report["ground"]["z"], 0.24, delta=0.005)
        factor = read_factor(out, 1)
        dark = factor < 0.5
        # his base is the line y = 0 (the card's plane), x from -0.18 to 0.18 m: straight below the camera, the middle row
        base_row = HEIGHT / 2
        half = int(0.15 / TOP_M_PER_PX)
        cols = slice(int(WIDTH / 2) - half, int(WIDTH / 2) + half)
        first = [int(np.flatnonzero(dark[:, c])[0]) for c in range(cols.start, cols.stop)]
        # the first shadow row touches his base row within two pixels across his width (on a plane at 0 it would
        # start about 0.29 m, 25 pixels, away from him)
        self.assertLessEqual(max(abs(r - base_row) for r in first), 2.0)
        self.assertEqual(enclosed_lit(factor), 0)

    def test_a_wide_base_meets_his_shadow_along_its_width_when_his_outline_is_turned(self):
        import numpy as np

        out, report = self.ran("wide")
        self.assertAlmostEqual(abs(report["caster"]["turn_degrees"]), 30.0, places=3)
        self.assertEqual(report["caster"]["twist"]["rows"], 96)
        self.assertAlmostEqual(report["caster"]["twist"]["none_at_share_down"], 1.0, delta=0.003)
        self.assertAlmostEqual(report["caster"]["twist"]["all_at_share_down"], 0.1, delta=0.003)
        dark = read_factor(out, 1) < 0.5
        # his base is the line y = 0, x from -0.36 to 0.36 m. Across its middle 0.5 m the first shadow row is his base
        # row: turned whole about its middle by 30 degrees, the ends of this stretch would start 0.125 m (11 pixels) off
        base_row = HEIGHT / 2
        half = int(0.25 / TOP_M_PER_PX)
        first = [int(np.flatnonzero(dark[:, c])[0]) for c in range(int(WIDTH / 2) - half, int(WIDTH / 2) + half)]
        self.assertLessEqual(max(abs(r - base_row) for r in first), 2.0)
        # and no dark pixel lies behind his base (up the frame from it) by more than the soft edge
        self.assertEqual(int(dark[: int(base_row) - 3].sum()), 0)

    def test_nothing_lit_is_inside_any_of_his_shadows(self):
        for name in ("behind", "front", "aside", "raised", "low", "wide"):
            out, _report = self.ran(name)
            for n in (1, 4):
                self.assertEqual(enclosed_lit(read_factor(out, n)), 0, f"{name}, frame {n}")

    def test_a_very_low_sun_is_said_and_still_rendered(self):
        out, report = self.ran("low")
        self.assertTrue(report["ground"]["low_sun"])
        self.assertIn("lower than 5 degrees", report["ground"]["low_sun_words"])
        self.assertAlmostEqual(report["ground"]["reach"], (1.6 + 0.9) / math.tan(math.radians(5)) + 2.5, places=2)
        self.assertEqual(sorted(os.listdir(out)), ["f_0001.png", "f_0002.png", "f_0003.png", "f_0004.png", "shadow.json"])


BASE_CARD = 1.2                       # metres: the card's height in the base-gap tests
BASE_COLS, BASE_ROWS = (0.2, 0.8), (0.15, 0.9)          # a block with a flat base 0.9 of the picture down: 0.12 m above the card's anchor
BASE_Z = (1.0 - BASE_ROWS[1]) * BASE_CARD


def base_guide_through(distance, frames=1):
    """A guide whose camera stands `distance` metres in front of the middle of his base, 0.6 m above it, looking
    slightly down at a point 0.3 m above it, at the real mask-in size. His card is at the origin facing -Y."""
    keys = [{"frame": 1, "at": [0, -distance, BASE_Z + 0.6], "look_at": [0, 0, BASE_Z + 0.3], "focal": 35}]
    if frames > 1:
        keys.append(dict(keys[0], frame=frames))
    guide = the_guide(camera={"keys": keys})
    guide.update(frames=frames, size="1080x1920")
    guide["people"] = [dict(p, height=BASE_CARD, start_frame=1, count=frames) for p in guide["people"] if p["kind"] == "take_card"]
    return guide


def base_gap(out, report, guide, n=1, step=0.0005, far=0.3):
    """On the ground plane, straight in front of the middle of his base (from the pass's own pivot, the way his card
    faces): the factor every `step` metres from 0.05 m behind his base line to `far` in front of it, read through the
    guide's camera on frame `n`. Returns (gap, line): `gap` is the metres from his base line to where the factor first
    takes half of its full darkening (None when it never does), `line` is [(metres, factor)]."""
    import numpy as np

    factor = read_factor(out, n)
    height, width = factor.shape
    row = GG.camera_track(guide)[n - 1]
    focal_px = GG.focal_pixels(row["focal"], height)
    pivot, z = report["caster"]["pivot"]["at"], report["ground"]["z"]
    front = GG.facing_of(report["caster"]["card_heading"])
    full = 1.0 - float(factor.min())
    line = []
    for i in range(int(round(-0.05 / step)), int(round(far / step)) + 1):
        d = i * step
        col, r, _depth = GG.project((pivot[0] + front[0] * d, pivot[1] + front[1] * d, z), row["at"], row["rotation"], focal_px, width, height)
        x, y = col - 0.5, r - 0.5                                          # a pixel's middle is at half past its index
        x0, y0 = int(np.floor(x)), int(np.floor(y))
        if x0 < 0 or y0 < 0 or x0 + 1 >= width or y0 + 1 >= height:
            continue
        fx, fy = x - x0, y - y0
        line.append((d, float(factor[y0, x0] * (1 - fx) * (1 - fy) + factor[y0, x0 + 1] * fx * (1 - fy) + factor[y0 + 1, x0] * (1 - fx) * fy + factor[y0 + 1, x0 + 1] * fx * fy)))
    gap = next((d for d, value in line if d >= 0 and 1.0 - value >= 0.5 * full), None)
    return gap, line


def base_gap_in_picture(out, report, guide, n, base_z, factor=None, point=None):
    """Down the picture from the middle of his base on frame `n` (the point of his card over the pass's pivot at the
    height `base_z`, where his matte ends on that frame) to the first pixel whose factor takes half of its full
    darkening: (pixels, metres at his card's own scale in the frame). This is how a detached shadow is seen in a
    finished frame: lit floor between the bottom of his outline and his shadow. None when the column never darkens.
    `point` measures from another point of his base (x, y, z) in place of its middle; `factor` measures a factor
    that was changed after the pass wrote it, against the pass's own darkest."""
    import numpy as np

    written = read_factor(out, n)
    factor = written if factor is None else factor
    height, width = factor.shape
    row = GG.camera_track(guide)[n - 1]
    focal_px = GG.focal_pixels(row["focal"], height)
    pivot = report["caster"]["pivot"]["at"]
    col, r, depth = GG.project(point or (pivot[0], pivot[1], base_z), row["at"], row["rotation"], focal_px, width, height)
    full = 1.0 - float(written.min())
    top = int(np.floor(r))
    dark = np.flatnonzero(1.0 - factor[top:, int(np.floor(col))] >= 0.5 * full)
    if dark.size == 0:
        return None
    px = float(top + dark[0] - r)
    return px, px * depth / focal_px


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the mask-in test is skipped")
class HisShadowStartsAtHisBaseThroughTheGuidesCamera(unittest.TestCase):
    """The distance from his base to his shadow in millimetres, through a guide camera looking slightly down, as a
    mask-in sees it (the tests above look straight down from 8 m, where a pixel is 11 mm of ground). Two measures:
    along the ground in front of the middle of his base, and down the picture from it (a sun from the side lays his
    shadow along his card's own line, so a plane under his base shows down the picture and not along the ground in
    front of him). A flat base on the shot's contact row has its shadow start at it; a base that stands above that
    row on a frame does not."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-maskin-shadow-base-")
        cls.take = os.path.join(cls.folder, "take")
        make_shape_take(cls.take, 1, BASE_COLS, BASE_ROWS)
        cls.runs = {}
        # the sun 45 degrees up: straight behind his card (azimuth 90), and 84 degrees off that (azimuth 174, a turn of 84)
        for distance in (1.2, 3.0):
            for azimuth in (90.0, 174.0):
                guide = base_guide_through(distance)
                cls.runs[(distance, azimuth)] = (guide, *run_shadow(os.path.join(cls.folder, f"d{distance}_a{azimuth:g}"), (45, azimuth), guide, cls.take))
        # three take frames: his base ends 15 rows of 480 (37.5 mm of this card) higher on the first than on the other
        # two, so the shot's contact row (the median) is the other two's
        cls.uneven = os.path.join(cls.folder, "uneven")
        make_shape_take(cls.uneven, 3, BASE_COLS, BASE_ROWS)
        make_shape_take(cls.uneven, 1, BASE_COLS, (BASE_ROWS[0], 417 / 480))
        for azimuth in (90.0, 174.0):
            guide = base_guide_through(1.2, frames=3)
            cls.runs[("uneven", azimuth)] = (guide, *run_shadow(os.path.join(cls.folder, f"uneven_a{azimuth:g}"), (45, azimuth), guide, cls.uneven))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def ran(self, name):
        guide, ran, out, report = self.runs[name]
        self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
        return guide, out, report

    def test_a_flat_base_on_the_contact_row_meets_his_shadow_within_five_millimetres(self):
        for distance in (1.2, 3.0):
            for azimuth, turn in ((90.0, 0.0), (174.0, 84.0)):
                guide, out, report = self.ran((distance, azimuth))
                where_ = f"camera {distance} m away, sun azimuth {azimuth:g}"
                self.assertEqual((report["width"], report["height"]), (1080, 1920))
                self.assertAlmostEqual(report["ground"]["contact_share_down"], BASE_ROWS[1], delta=0.002)
                self.assertAlmostEqual(report["ground"]["z"], BASE_Z, delta=0.003)
                self.assertAlmostEqual(report["caster"]["pivot"]["share_across"], 0.5, delta=0.01)
                self.assertAlmostEqual(report["caster"]["turn_degrees"], turn, places=3)
                gap, line = base_gap(out, report, guide)
                self.assertIsNotNone(gap, where_)
                self.assertLess(gap, 0.005, f"{where_}: his shadow starts {gap * 1000:.1f} mm from his base")
                # and the measure is not met by a shadow that lies over everything: 30 mm behind his base line the ground is lit
                # (from 3 m a pixel is about 8 mm of this ground, so nearer than that the edge's own pixel is read)
                behind = [value for d, value in line if abs(d + 0.03) < 1e-9]
                self.assertEqual(len(behind), 1, where_)
                self.assertGreater(behind[0], 0.99, where_)
                # down the picture from the middle of his base: the same, at his card's own scale
                seen = base_gap_in_picture(out, report, guide, 1, BASE_Z)
                self.assertIsNotNone(seen, where_)
                self.assertLess(abs(seen[1]), 0.005, f"{where_}: down the picture his shadow starts {seen[0]:.1f} px ({seen[1] * 1000:.1f} mm at his card's scale) from his base")

    def test_a_base_above_the_shots_contact_row_on_a_frame_leaves_that_much_lit_floor_before_his_shadow(self):
        # The plane is taken once for the shot, at the median of the three frames' lowest rows: the other two's. On
        # frame 1 his base stands 15 rows (37.5 mm) above it. This is the plane's own rule, not the render: the same
        # two measures read under 5 mm on frame 3, whose base is on the contact row.
        above = 15 / 480 * BASE_CARD
        raised = BASE_Z + above
        # the sun straight behind him, 45 degrees up: his shadow starts that far in front of his base line
        guide, out, report = self.ran(("uneven", 90.0))
        self.assertAlmostEqual(report["ground"]["contact_share_down"], BASE_ROWS[1], delta=0.002)
        first, _line = base_gap(out, report, guide, n=1)
        self.assertIsNotNone(first)
        self.assertAlmostEqual(first, above, delta=0.003)
        last, _line = base_gap(out, report, guide, n=3)
        self.assertIsNotNone(last)
        self.assertLess(last, 0.005)
        self.assertGreater(base_gap_in_picture(out, report, guide, 1, raised)[1], above)
        self.assertLess(abs(base_gap_in_picture(out, report, guide, 3, BASE_Z)[1]), 0.005)
        # the sun 84 degrees off that: his shadow lies along his card's line ON THE PLANE, so in front of the middle of
        # his base the ground measure sees next to nothing, and down the picture there is a strip of lit floor between
        # his base and his shadow as tall as his base stands above the plane, at his card's scale
        guide, out, report = self.ran(("uneven", 174.0))
        self.assertAlmostEqual(report["caster"]["turn_degrees"], 84.0, places=3)
        first, _line = base_gap(out, report, guide, n=1)
        self.assertIsNotNone(first)
        self.assertLess(first, 0.01)
        px, metres = base_gap_in_picture(out, report, guide, 1, raised)
        self.assertGreater(px, 30.0)
        self.assertAlmostEqual(metres, above, delta=0.2 * above)
        self.assertLess(abs(base_gap_in_picture(out, report, guide, 3, BASE_Z)[1]), 0.005)


# A base that is NOT level, as measured on the matte of a real mask-in on 12 Dec 2026 (2160 by 3840, the same on
# every frame looked at): the bottom of the solid matte by eighths of his box was 67, 49, 36, 25, 13, 5, 0 and 5 rows
# above his lowest row, about 1476 take pixels to a metre, the plane's row 0.8448 of the way down. Here at half that
# size, on a plain block: no footage of anybody.
SLANT_TAKE = (1080, 1920)
SLANT_COLS = (297, 784)                      # his box across, half of 974 columns, about the middle of the picture
SLANT_TOP, SLANT_LOW = 672, 1621             # his block's first row, and his lowest solid row ((1621 + 1) / 1920 = 0.8448)
SLANT_RISE = (33.5, 24.5, 18.0, 12.5, 6.5, 2.5, 0.0, 2.5)
SLANT_CARD = 2.6                             # metres: 738 take pixels to a metre, half of 1476
SLANT_Z = (1.0 - (SLANT_LOW + 1) / SLANT_TAKE[1]) * SLANT_CARD
SLANT_SHARE = 0.1                            # shadow_base in these tests: his left end stands 0.07 of his width above his lowest row


def slant_bottom(x, rise):
    """The last solid row of the block in take column `x`: straight lines through the eighths' middles."""
    import numpy as np

    middles = SLANT_COLS[0] + (np.arange(8) + 0.5) * (SLANT_COLS[1] - SLANT_COLS[0]) / 8
    return int(round(SLANT_LOW - float(np.interp(x, middles, rise))))


def make_slant_take(folder, rise=SLANT_RISE, arm=False):
    """One take frame of the block. With `arm`: a hole in it above its base (light between an arm and his body,
    take rows 1300 to 1500) and a bar held out to the picture's right, 580 rows above his base (an elbow)."""
    import cv2
    import numpy as np

    os.makedirs(folder, exist_ok=True)
    picture = np.zeros((SLANT_TAKE[1], SLANT_TAKE[0], 4), np.uint8)
    for x in range(*SLANT_COLS):
        picture[SLANT_TOP:slant_bottom(x, rise) + 1, x] = (90, 120, 150, 255)
    if arm:
        picture[1300:1500, 400:440] = 0
        picture[1000:1040, SLANT_COLS[1]:SLANT_COLS[1] + 120] = (90, 120, 150, 255)
    cv2.imwrite(os.path.join(folder, "f_0001.png"), picture)


def slant_guide(distance):
    """A guide whose camera stands `distance` metres in front of his card, 0.6 m above his lowest row and looking
    slightly down, at the real mask-in size: 1.386 m gives about 1347 picture pixels to a metre at his card."""
    guide = the_guide(camera={"keys": [{"frame": 1, "at": [0, -distance, SLANT_Z + 0.6], "look_at": [0, 0, SLANT_Z + 0.3], "focal": 35}]})
    guide.update(frames=1, size="1080x1920")
    guide["people"] = [dict(p, height=SLANT_CARD, start_frame=1, count=1) for p in guide["people"] if p["kind"] == "take_card"]
    return guide


def slant_point(column, row):
    """Where a point of his take's picture (a column, and the bottom edge of a row) stands in the scene: his card
    is at the origin, facing -Y, on the middle of its bottom edge."""
    return GG.card_corners((0.0, 0.0, 0.0), 0.0, SLANT_CARD, SLANT_TAKE[0] / SLANT_TAKE[1])["point"](column / SLANT_TAKE[0], (row + 1) / SLANT_TAKE[1])


def slant_in_picture(guide, column, row, size=(1080, 1920)):
    """The picture (column, row) of that point through the guide's camera on frame 1."""
    track = GG.camera_track(guide)[0]
    col, r, _depth = GG.project(slant_point(column, row), track["at"], track["rotation"], GG.focal_pixels(track["focal"], size[1]), *size)
    return col, r


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the mask-in test is skipped")
class HisShadowIsCarriedUpToABaseThatIsNotLevel(unittest.TestCase):
    """shadow_base (mask_in_comp.py base_fill) on what the two Blender passes really write: the card pass's alpha
    and the shadow pass's factor, for a base slanted as the one measured on 12 Dec 2026, a level base, and a figure
    with light above its base. The measure is base_gap_in_picture: down the picture from his base to his shadow."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-maskin-shadow-slant-")
        cls.takes = {"slant": {}, "level": {"rise": (0.0,) * 8}, "arm": {"arm": True}}
        cls.guide = slant_guide(1.386)
        cls.runs = {}
        for name, how in cls.takes.items():
            take = os.path.join(cls.folder, name, "take")
            make_slant_take(take, **how)
            card = run_card(os.path.join(cls.folder, name, "cardpass"), cls.guide, take)
            # the sun 45 degrees up: straight behind his card (azimuth 90), and 84 degrees off that (azimuth 174)
            for azimuth in (90.0, 174.0):
                cls.runs[(name, azimuth)] = (take, card, run_shadow(os.path.join(cls.folder, name, f"a{azimuth:g}"), (45, azimuth), cls.guide, take))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def ran(self, name, azimuth):
        """(the card pass's alpha, the shadow pass's factor, its folder, its record) of one run."""
        import numpy as np

        _take, (card_ran, card_out, _card_report), (ran, out, report) = self.runs[(name, azimuth)]
        self.assertEqual(card_ran.returncode, 0, card_ran.stderr[-2000:])
        self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
        return card_picture(card_out, 1)[..., 3].astype(np.float32) / 65535.0, read_factor(out, 1).astype(np.float32), out, report

    def gaps(self, out, report, factor, rise):
        """The pixels of lit floor down the picture from his base to his shadow, at the middle of each eighth of his
        base: None where his shadow never comes under that column."""
        found = []
        for k in range(8):
            x = SLANT_COLS[0] + (k + 0.5) * (SLANT_COLS[1] - SLANT_COLS[0]) / 8
            seen = base_gap_in_picture(out, report, self.guide, 1, None, factor=factor, point=slant_point(x, slant_bottom(x, rise)))
            found.append(None if seen is None else seen[0])
        return found

    def test_a_base_slanted_as_the_one_measured_has_its_lit_strip_closed_to_under_two_pixels(self):
        import numpy as np

        sys.path.insert(0, HERE)
        import mask_in_comp as M

        for azimuth in (90.0, 174.0):
            alpha, factor, out, report = self.ran("slant", azimuth)
            self.assertAlmostEqual(report["ground"]["contact_share_down"], 0.8448, delta=0.0005)       # the plane stands at his lowest row
            before = self.gaps(out, report, factor, SLANT_RISE)
            filled, rows, pixels, most, beyond, higher = M.base_fill(factor, alpha, SLANT_SHARE)
            after = self.gaps(out, report, filled, SLANT_RISE)
            where_ = f"sun azimuth {azimuth:g}: before {before}, after {after}"
            # as the pass writes it: lit floor under his base, more the higher his base stands above his lowest row
            self.assertGreater(max(g for g in before if g is not None), 40.0, where_)
            self.assertLess(abs(before[6]), 2.0, where_)                                                # and none at his lowest point
            # carried up: under two pixels wherever his shadow comes under that part of his base at all
            for k, (was, now) in enumerate(zip(before, after)):
                if was is None or was > most:
                    continue
                self.assertIsNotNone(now, where_)
                self.assertLess(abs(now), 2.0, f"eighth {k + 1}, {where_}")
            self.assertGreaterEqual(sum(1 for g in before if g is not None and g > 4.0), 4, where_)
            self.assertTrue(40 < rows <= most, (rows, most))
            self.assertGreater(pixels, 10000)
            self.assertEqual((beyond, higher), (0, 0), where_)                                           # nothing of his base is left out by this number
            # nothing is made lighter, nothing darker than his shadow gets, and the factor is changed at no pixel where his matte is 0.5 or more
            self.assertTrue(np.all(filled <= factor))
            self.assertGreaterEqual(float(filled.min()), float(factor.min()))
            self.assertTrue(np.array_equal(filled[alpha >= 0.5], factor[alpha >= 0.5]))
        # with the sun straight behind him every eighth had lit floor under it, and every eighth is closed
        alpha, factor, out, report = self.ran("slant", 90.0)
        closed = self.gaps(out, report, M.base_fill(factor, alpha, SLANT_SHARE)[0], SLANT_RISE)
        self.assertTrue(all(g is not None and abs(g) < 2.0 for g in closed), closed)
        # the number is its own cap, and the strip is taller than his base's rise: his highest end stands 0.07 of his
        # width above his lowest row, and a share of 0.07 allows fewer rows than the lit floor under that end, leaves
        # it lit, and counts the columns it left
        short, _rows, _pixels, most, beyond, higher = M.base_fill(factor, alpha, 0.07)
        left = self.gaps(out, report, short, SLANT_RISE)
        self.assertLess(most, self.gaps(out, report, factor, SLANT_RISE)[0])
        self.assertGreater(left[0], 40.0, left)
        self.assertTrue(all(abs(g) < 2.0 for g in left[1:]), left)
        self.assertGreater(beyond, 50)                                              # his base there is within the most rows of his lowest row: `beyond`
        self.assertEqual(higher, 0)                                                 # and no part of it ends above them

    def test_a_level_base_is_left_as_the_pass_wrote_it_to_within_a_pixel(self):
        import numpy as np

        sys.path.insert(0, HERE)
        import mask_in_comp as M

        level = (0.0,) * 8
        for azimuth in (90.0, 174.0):
            alpha, factor, out, report = self.ran("level", azimuth)
            before = self.gaps(out, report, factor, level)
            filled, rows, _pixels, _most, beyond, higher = M.base_fill(factor, alpha, SLANT_SHARE)
            after = self.gaps(out, report, filled, level)
            where_ = f"sun azimuth {azimuth:g}: before {before}, after {after}"
            for was, now in zip(before, after):
                self.assertEqual(was is None, now is None, where_)
                if was is not None:
                    self.assertLess(abs(was), 2.0, where_)
                    self.assertLessEqual(abs(now - was), 1.0, where_)
            # all that was added, as rows of full shadow for each column of his base: under one
            across = slant_in_picture(self.guide, SLANT_COLS[1], SLANT_LOW)[0] - slant_in_picture(self.guide, SLANT_COLS[0], SLANT_LOW)[0]
            self.assertLess(float((factor - filled).sum()) / across, 1.0, where_)
            self.assertLessEqual(rows, 6, where_)                                    # (a few rows at his base's two corners, eased in)
            self.assertEqual((beyond, higher), (0, 0), where_)
            self.assertTrue(np.array_equal(filled[alpha >= 0.5], factor[alpha >= 0.5]))

    def test_light_between_an_arm_and_his_body_and_under_an_elbow_stays_as_the_pass_wrote_it(self):
        import numpy as np

        sys.path.insert(0, HERE)
        import mask_in_comp as M

        for azimuth in (90.0, 174.0):
            alpha, factor, out, report = self.ran("arm", azimuth)
            filled, rows, _pixels, most, _beyond, higher = M.base_fill(factor, alpha, SLANT_SHARE)
            self.assertGreater(rows, 40)                                             # his base is carried as it is without the arm
            self.assertGreater(higher, 20)                                           # the elbow, held out over his shadow: counted as outline left out, and never filled
            # the hole is in the picture, clear, and above his base; nothing at or above the highest point of his base is changed
            col, r = slant_in_picture(self.guide, 420, 1400)
            self.assertLess(float(alpha[int(r), int(col)]), 0.5)
            highest = int(np.floor(slant_in_picture(self.guide, SLANT_COLS[0], slant_bottom(SLANT_COLS[0], SLANT_RISE))[1])) - 8
            self.assertGreater(highest, int(r) + 100)
            self.assertTrue(np.array_equal(filled[:highest], factor[:highest]))
            # every pixel that was changed lies under the lowest pixel of his matte in its own column
            inside = alpha >= 0.5
            lowest = (alpha.shape[0] - 1) - np.argmax(inside[::-1], axis=0)
            changed = np.argwhere(filled != factor)
            self.assertGreater(len(changed), 10000)
            self.assertTrue(np.all(changed[:, 0] > lowest[changed[:, 1]]))
            self.assertTrue(inside.any(axis=0)[changed[:, 1]].all())
            # nor anything in the columns the elbow is held out over, beyond the end of his base: the floor under it stays as it was
            beside = int(np.ceil(slant_in_picture(self.guide, SLANT_COLS[1], SLANT_LOW)[0])) + 2
            elbow = slant_in_picture(self.guide, SLANT_COLS[1] + 30, 1020)
            self.assertGreater(float(alpha[int(elbow[1]), int(elbow[0])]), 0.5)
            self.assertTrue(np.array_equal(filled[:, beside:], factor[:, beside:]))

    def test_laid_on_a_plate_the_floor_under_his_base_is_in_his_shadow_the_proof_is_zero_and_he_is_untouched(self):
        import cv2
        import numpy as np

        take, (card_ran, card_out, _card_report), (ran, shadow_out, _report) = self.runs[("slant", 90.0)]
        self.assertEqual((card_ran.returncode, ran.returncode), (0, 0))
        plate = os.path.join(self.folder, "plate")
        os.makedirs(plate, exist_ok=True)
        cv2.imwrite(os.path.join(plate, "f_0001.png"), np.full((1920, 1080, 3), 170, np.uint8))
        conform = os.path.join(self.folder, "conform.json")
        with open(conform, "w") as fh:
            json.dump({"map": "index", "frames": [1], "width": 1080, "height": 1920, "speed": 1, "said": []}, fh)
        frames, reports = {}, {}
        for name, share in (("as_it_was", 0), ("carried", SLANT_SHARE)):
            out = os.path.join(self.folder, f"out_{name}")
            done = subprocess.run([sys.executable, "-I", COMP, "--card", card_out, "--plate", plate, "--conform", conform, "--settings", json.dumps(dict(CHAIN, shadow=0.72, shadow_base=share)),
                                   "--out", out, "--shadow", shadow_out], capture_output=True, text=True, timeout=600)
            self.assertEqual(done.returncode, 0, done.stderr[-2000:])
            with open(os.path.join(out, "report.json")) as fh:
                reports[name] = json.load(fh)
            frames[name] = cv2.imread(os.path.join(out, "frames", "f_0001.png"), cv2.IMREAD_COLOR).astype(int)
        self.assertEqual((reports["as_it_was"]["proof"]["levels"], reports["carried"]["proof"]["levels"]), (0, 0))
        self.assertNotIn("base", reports["as_it_was"]["shadow"])
        said = reports["carried"]["shadow"]["base"]
        self.assertEqual((said["asked"], said["applied"], said["share"], said["frames"]), (True, True, SLANT_SHARE, 1))
        self.assertTrue(40 < said["rows_most"] <= said["rows_allowed"]["most"])
        self.assertEqual(said["beyond"]["columns"], [0])
        # the floor a few rows under his base at the middle of its first eighth: lit before (the plate's own 170), and in
        # his shadow after (0.28 of its light, in linear light)
        x = SLANT_COLS[0] + 0.5 * (SLANT_COLS[1] - SLANT_COLS[0]) / 8
        col, r = slant_in_picture(self.guide, x, slant_bottom(x, SLANT_RISE))
        at = (int(r) + 6, int(col))
        lin = ((170 / 255 + 0.055) / 1.055) ** 2.4
        self.assertEqual(frames["as_it_was"][at][1], 170)
        self.assertLessEqual(abs(frames["carried"][at][1] - round(255 * (1.055 * (lin * 0.28) ** (1 / 2.4) - 0.055))), 1)
        # him: every pixel of the proof's core (his matte taken in by the outline finish's own reach, where the light wrap
        # of the plate does not come) is the same in the two frames, and what changed is all under his base
        alpha = card_picture(card_out, 1)[..., 3]
        reach = int(reports["carried"]["proof"]["erode_px_most"])
        inside = cv2.erode((alpha == 65535).astype(np.uint8), np.ones((2 * reach + 1, 2 * reach + 1), np.uint8)) == 1
        self.assertGreater(int(inside.sum()), 100000)
        self.assertTrue(np.array_equal(frames["as_it_was"][inside], frames["carried"][inside]))
        changed = np.argwhere((frames["as_it_was"] != frames["carried"]).any(axis=2))
        highest = slant_in_picture(self.guide, SLANT_COLS[0], slant_bottom(SLANT_COLS[0], SLANT_RISE))[1]
        self.assertGreater(len(changed), 10000)
        self.assertGreaterEqual(int(changed[:, 0].min()), int(highest) - reach)    # (the light wrap's band at his edge reads the darker plate)


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the mask-in test is skipped")
class TheShadowPassRefusesWhatItCannotCast(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-maskin-shadow-no-")
        cls.take = os.path.join(cls.folder, "take")
        F.make_take(cls.take, 6, *TAKE)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def refused(self, name, sun, words, soft=4.0):
        ran, out, _ = run_shadow(os.path.join(self.folder, name), sun, the_guide(), self.take, soft=soft, extra=("--no-render",))
        self.assertEqual(ran.returncode, 1, ran.stdout[-1500:])
        last = [line for line in ran.stderr.splitlines() if line.startswith("He was not masked in:")]
        self.assertEqual(len(last), 1, ran.stderr[-1500:])
        self.assertIn(words, last[0])
        self.assertFalse(os.path.exists(os.path.join(out, "shadow.json")))

    def test_no_sun_stops_the_pass_in_words(self):
        self.refused("nosun", None, "no sun was handed to the shadow pass")

    def test_a_sun_outside_a_plans_bounds_is_refused(self):
        self.refused("high", (95, 60), "--sun-elevation must be a number of degrees from 0.5 to 90")
        self.refused("round", (40, 800), "--sun-azimuth must be a number of degrees from -360 to 720")

    def test_a_sun_wider_than_twelve_degrees_is_refused(self):
        self.refused("wide", (40, 60), "--soft must be a number of degrees from 0 to 12", soft=13.0)


SHAPES_SCRIPT = os.path.join(HERE, "mask_in_shapes.py")


def lay_shapes(folder, guide, take_folder, shapes):
    """mask_in_shapes.py as the worker runs it, on `take_folder`, before any pass reads it. Returns the record."""
    files = {}
    for name, value in (("guide", guide), ("shapes", {"shapes": shapes})):
        files[name] = os.path.join(folder, f"shapes_{name}.json")
        with open(files[name], "w") as fh:
            json.dump(value, fh)
    out = os.path.join(folder, "shapes_done.json")
    ran = subprocess.run([sys.executable, "-I", SHAPES_SCRIPT, "--guide", files["guide"], "--take-dir", take_folder, "--shapes", files["shapes"], "--out", out], capture_output=True, text=True, timeout=300)
    if ran.returncode != 0:
        raise AssertionError(ran.stderr[-2000:])
    with open(out) as fh:
        return json.load(fh)


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the mask-in test is skipped")
class EveryPassReadsTheMatteTheShapesLeave(unittest.TestCase):
    """Shapes laid on the take frames before the passes: the card pass's alpha, the proof's core and the shadow
    pass's contact all follow them, and the proof stays 0 with a cut through the old core."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-maskin-shapes-")
        # a band cut across his body (take rows 280 to 300 of 480), through the deep core, on every frame
        cls.take = os.path.join(cls.folder, "take")
        F.make_take(cls.take, 6, *TAKE)
        cls.guide = the_guide()
        cls.record = lay_shapes(cls.folder, cls.guide, cls.take, [{"op": "cut", "polygon": [[0, 280], [270, 280], [270, 300], [0, 300]], "feather": 0, "frames": None}])
        cls.ran, cls.out, cls.report = run_card(cls.folder, cls.guide, cls.take)
        # a block figure standing on the take's bottom row, its lowest 15% cut (the strip under a cushion), then cast
        cls.cushion = os.path.join(cls.folder, "cushion")
        make_shape_take(cls.cushion, 6, (0.3, 0.7), (0.1, 1.0))
        cls.cut_record = lay_shapes(os.path.join(cls.folder), top_down_guide(), cls.cushion, [{"op": "cut", "polygon": [[-10, 408], [280, 408], [280, 500], [-10, 500]], "feather": 1, "frames": None}])
        cls.cast = run_shadow(os.path.join(cls.folder, "cast"), (40, 90.0), top_down_guide(), cls.cushion)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def test_the_card_pass_shows_the_cut_and_the_proof_is_zero_on_the_core_it_left(self):
        import cv2
        import numpy as np

        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-2000:])
        self.assertGreater(self.record["shapes"][0]["changed_most"]["px"], 20 * 100)
        # on the card pass, the band is clear through his body: no alpha-1 row joins the top of his body to the bottom
        card = card_picture(self.out, 4)
        solid = (card[..., 3] == 65535).astype(np.uint8)
        count, labels = cv2.connectedComponents(solid, connectivity=8)
        self.assertGreaterEqual(count - 1, 2)
        # laid over a plate with the chain's outline finish: the proof is 0, and its core is the matte the cut left
        plate, out = os.path.join(self.folder, "plate"), os.path.join(self.folder, "out")
        os.makedirs(plate)
        for n in (1, 2, 3, 4):
            cv2.imwrite(os.path.join(plate, "f_%04d.png" % n), np.full((HEIGHT, WIDTH, 3), 90, np.uint8))
        conform = os.path.join(self.folder, "conform.json")
        with open(conform, "w") as fh:
            json.dump({"map": "index", "frames": [1, 2, 3, 4], "width": WIDTH, "height": HEIGHT, "speed": 1, "said": []}, fh)
        ran = subprocess.run([sys.executable, "-I", COMP, "--card", self.out, "--plate", plate, "--conform", conform, "--settings", json.dumps(CHAIN), "--out", out], capture_output=True, text=True, timeout=600)
        self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
        with open(os.path.join(out, "report.json")) as fh:
            report = json.load(fh)
        self.assertEqual(report["proof"]["levels"], 0)
        self.assertGreater(report["proof"]["pixels"], 1000)
        core = cv2.erode((card[..., 3] == 65535).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)), borderType=cv2.BORDER_CONSTANT, borderValue=0) > 0
        self.assertEqual(int(core.sum()), report["matte"]["core_px"][3])

    def test_his_shadow_starts_at_the_bottom_of_the_cut_not_at_the_takes_last_row(self):
        ran, _out, report = self.cast
        self.assertEqual(ran.returncode, 0, ran.stderr[-2000:])
        # 408 of 480 rows are left: his contact is 0.85 of the picture down, and the plane stands there (0.15 of a 1.6 m card)
        self.assertAlmostEqual(report["ground"]["contact_share_down"], 408 / 480, delta=0.003)
        self.assertAlmostEqual(report["ground"]["z"], 1.6 * (1 - 408 / 480), delta=0.005)


if __name__ == "__main__":
    unittest.main()
