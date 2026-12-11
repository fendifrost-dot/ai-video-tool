"""mask_in_comp.py on synthetic card frames and a synthetic plate: the proof, the finish, the pairing.

Run: cd workers/blender && python -m unittest mask_in_comp_test

No Blender and no footage of anybody. The "card pass" is guide_fixture's plain figure written as 16-bit
RGBA, the shape mask_in.py writes; the plate is noise. The grain test needs ffmpeg and is skipped without it.
"""
import contextlib
import io
import json
import os
import shutil
import sys
import tempfile
import types
import unittest

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import guide_fixture as F  # noqa: E402
import mask_in_comp as M  # noqa: E402

WIDTH, HEIGHT = 180, 320
OFF = {"edge_colour": 0, "edge_tween": 0, "wrap": 0, "grain": 0, "grain_size": 0.9, "vignette": 0}
CHAIN = {"edge_colour": 3, "edge_tween": 6, "wrap": 0.15, "grain": 0, "grain_size": 0.9, "vignette": 0}
FFMPEG = shutil.which("ffmpeg") or next((p for p in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg") if os.path.exists(p)), None)


def card_frame(index, alpha_top=65535):
    """One card frame as mask_in.py writes it: 16-bit, straight alpha, B G R A on disk."""
    rgba = F.frame(index, WIDTH, HEIGHT).astype(np.uint16) * 257
    if alpha_top != 65535:
        rgba[..., 3] = np.minimum(rgba[..., 3], alpha_top)
    return rgba


def plate_frame(number):
    rng = np.random.default_rng(number)
    return cv2.GaussianBlur(rng.integers(0, 256, (HEIGHT, WIDTH, 3), dtype=np.uint8), (0, 0), 3)


def make_job(folder, takes=(1, 2, 3), shown=None, faces=None, alpha_top=65535, left_out=(), plates=None):
    """A job folder: card/ (frames and card.json), plate/ and conform.json. Returns the argparse-shaped args."""
    frames = len(takes)
    shown = list(shown or range(1, frames + 1))
    card, plate = os.path.join(folder, "card"), os.path.join(folder, "plate")
    os.makedirs(card)
    os.makedirs(plate)
    for n, take in enumerate(takes, start=1):
        cv2.imwrite(os.path.join(card, M.FRAME_PATTERN % n), cv2.cvtColor(card_frame(take, alpha_top), cv2.COLOR_RGBA2BGRA))
    for number in sorted(set(plates if plates is not None else shown)):
        cv2.imwrite(os.path.join(plate, M.FRAME_PATTERN % number), plate_frame(number))
    head = [F.HEAD["cx"] - F.HEAD["rx"], F.HEAD["cy"] - F.HEAD["ry"], F.HEAD["cx"] + F.HEAD["rx"], F.HEAD["cy"] + F.HEAD["ry"]]
    head_px = [round(head[0] * WIDTH, 2), round(head[1] * HEIGHT, 2), round(head[2] * WIDTH, 2), round(head[3] * HEIGHT, 2)]
    report = {
        "version": 1, "pass": "card", "guide_name": "test", "rendered": True, "frames": frames, "fps": 24, "width": WIDTH, "height": HEIGHT,
        "samples": 16, "engine": "BLENDER_EEVEE", "blender": "test", "scene": {}, "timings": {},
        "camera": {"at": [[0, -3, 1]] * frames, "aim": [[0, 0, 1]] * frames, "focal": [35] * frames, "shake": None, "interpolation": "linear", "sensor": 36},
        "person": {"name": "him", "kind": "take_card", "limit": "one flat view", "at": [0, 0, 0], "heading": 0,
                   "take": {"start_frame": takes[0], "count": frames, "frames": list(takes), "held_frames": [], "picture": {"width": WIDTH, "height": HEIGHT}, "pattern": "f_%04d.png"},
                   "card": {"width": 0.9, "height": 1.6}, "quad_px": [[[0, HEIGHT], [WIDTH, HEIGHT], [WIDTH, 0], [0, 0]]] * frames,
                   "head_px": [head_px] * frames, "take_px_scale": [1.0] * frames,
                   "angle": {"degrees": [2.0] * frames, "warn_past": 20.0},
                   "face": {"px": list(faces or [40.0] * frames), "from": "test"}},
        "left_out": list(left_out),
        "clip": {"dir": ".", "pattern": "f_%04d.png", "start": 1, "frames": frames},
    }
    with open(os.path.join(card, "card.json"), "w") as fh:
        json.dump(report, fh)
    conform = os.path.join(folder, "conform.json")
    with open(conform, "w") as fh:
        json.dump({"map": "index", "frames": shown, "width": WIDTH, "height": HEIGHT, "said": ["paired"], "speed": 1}, fh)
    return {"card": card, "plate": plate, "conform": conform, "out": os.path.join(folder, "out"), "inputs": "", "ffmpeg": FFMPEG or "ffmpeg"}


def run(job, settings):
    """mask_in_comp.run in this process. Returns (report, the lines it printed)."""
    said = io.StringIO()
    with contextlib.redirect_stdout(said):
        M.run(types.SimpleNamespace(settings=json.dumps(settings), **job))
    with open(os.path.join(job["out"], "report.json")) as fh:
        return json.load(fh), said.getvalue().splitlines()


def out_frame(job, n):
    return cv2.cvtColor(cv2.imread(os.path.join(job["out"], "frames", M.FRAME_PATTERN % n), cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)


class Folder(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.mkdtemp(prefix="avt-maskin-comp-")
        self.addCleanup(shutil.rmtree, self.folder, True)


class TheProof(Folder):
    def test_inside_the_solid_core_the_composite_is_his_card_and_the_number_is_printed(self):
        job = make_job(self.folder)
        report, said = run(job, OFF)
        self.assertEqual(report["proof"]["levels"], 0)
        self.assertEqual(report["proof"]["has_to_be"], 0)
        self.assertGreater(report["proof"]["pixels"], 3 * 5000)
        line = next(l for l in said if l.startswith("MASKIN proof:"))
        self.assertIn("at most 0 of 255 levels", line)
        self.assertIn(f"{report['proof']['pixels']} pixels checked over 3 frames", line)
        self.assertIn("before the outline finish", line)

    def test_with_the_finish_off_his_pixels_are_his_cards_and_the_rest_is_the_plate(self):
        job = make_job(self.folder)
        run(job, OFF)
        for n, take in enumerate((1, 2, 3), start=1):
            card = card_frame(take)
            got = out_frame(job, n)
            solid = card[..., 3] == 65535
            self.assertTrue(np.array_equal(got[solid], (card[..., :3][solid] // 257).astype(np.uint8)), f"frame {n}: a solid pixel of him changed")
            clear = card[..., 3] == 0
            self.assertTrue(np.array_equal(got[clear], cv2.cvtColor(plate_frame(n), cv2.COLOR_BGR2RGB)[clear]), f"frame {n}: the plate changed where he is not")

    def test_a_composite_that_alters_his_core_stops_the_job_and_writes_no_report(self):
        job = make_job(self.folder)
        honest = M.over
        self.addCleanup(setattr, M, "over", honest)
        M.over = lambda colour, alpha, plate: honest(colour * 0.97, alpha, plate)
        with self.assertRaises(ValueError) as stopped, contextlib.redirect_stdout(io.StringIO()):
            M.run(types.SimpleNamespace(settings=json.dumps(OFF), **job))
        self.assertIn("inside the solid core of his matte. It has to be 0", str(stopped.exception))
        self.assertFalse(os.path.exists(os.path.join(job["out"], "report.json")))

    def test_the_core_is_alpha_exactly_one_eroded(self):
        solid = np.zeros((40, 40), bool)
        solid[10:30, 10:30] = True
        core = M.core_of(solid)
        self.assertFalse(core[10 + M.CORE_ERODE_PX - 1, 20])
        self.assertTrue(core[10 + M.CORE_ERODE_PX, 20])
        # at the frame's own border the core does not reach the border: outside the frame is not him
        self.assertFalse(M.core_of(np.ones((20, 20), bool))[0, 10])
        self.assertEqual(M.most_apart(np.zeros((4, 4, 3), np.float32), np.ones((4, 4, 3), np.float32), np.zeros((4, 4), bool)), 0)

    def test_a_matte_that_is_solid_nowhere_stops_the_job_in_words(self):
        job = make_job(self.folder, alpha_top=65000)
        with self.assertRaises(ValueError) as stopped, contextlib.redirect_stdout(io.StringIO()):
            M.run(types.SimpleNamespace(settings=json.dumps(OFF), **job))
        self.assertIn("solid nowhere", str(stopped.exception))

    def test_nobody_in_the_picture_stops_the_job_in_words(self):
        job = make_job(self.folder, alpha_top=0)
        with self.assertRaises(ValueError) as stopped, contextlib.redirect_stdout(io.StringIO()):
            M.run(types.SimpleNamespace(settings=json.dumps(OFF), **job))
        self.assertIn("there is nobody to mask in", str(stopped.exception))


class TheOutlineFinish(Folder):
    def test_edge_colour_from_inside_changes_only_his_soft_edge(self):
        card = card_frame(1)
        colour, alpha = card[..., :3].astype(np.float32) / 65535, card[..., 3].astype(np.float32) / 65535
        # the take's own background in his soft edge: loud, as a real matte's edge carries the wall behind him
        soft = (alpha > 0) & (alpha <= M.BODY)
        colour[soft] = (1.0, 0.0, 1.0)
        got, changed = M.edge_colour(colour, alpha, 1.0)
        body = alpha > M.BODY
        self.assertTrue(np.array_equal(got[body], colour[body]))
        self.assertGreater(changed, 100)
        # the bottom edge of his body's left side: the soft pixels there are now the body's blue, not magenta
        y = int(0.7 * HEIGHT)
        xs = np.flatnonzero(soft[y])
        self.assertGreater(len(xs), 0)
        for x in xs:
            self.assertLess(abs(float(got[y, x, 0]) - F.BODY_COLOUR[0] / 255), 0.03)
            self.assertLess(abs(float(got[y, x, 2]) - F.BODY_COLOUR[2] / 255), 0.03)
        same, none = M.edge_colour(colour, alpha, 0.0)
        self.assertIs(same, colour)
        self.assertEqual(none, 0)

    def test_the_finish_is_reported_with_what_it_changed_inside_the_core(self):
        job = make_job(self.folder)
        report, _ = run(job, dict(CHAIN, wrap=0))
        finish = report["finish"]
        self.assertEqual(finish["core_change"]["levels"], 0)       # edge colour never reaches the core
        # a length on him is in pixels of his take, times his size on screen (1.0 in this job)
        self.assertEqual(finish["edge_colour"]["px_of_take"], 3)
        self.assertEqual(finish["edge_colour"]["px_here"], [3.0, 3.0, 3.0])
        self.assertEqual((finish["edge_colour"]["px_here_least"], finish["edge_colour"]["px_here_most"], finish["edge_colour"]["applied"]), (3.0, 3.0, True))
        self.assertEqual(finish["grain"], {"applied": False})
        self.assertIn("a choke of the matte", finish["not_done"])
        shutil.rmtree(job["out"])
        wrapped, _ = run(job, CHAIN)
        self.assertEqual(wrapped["proof"]["levels"], 0)            # the proof is taken before the finish
        self.assertGreaterEqual(wrapped["finish"]["core_change"]["levels"], 0)
        self.assertTrue(wrapped["finish"]["wrap"]["applied"])

    def test_the_edge_tween_is_recorded_and_changes_no_pixel(self):
        job = make_job(self.folder)
        report, _ = run(job, dict(OFF, edge_tween=6))
        with_tween = [out_frame(job, n) for n in (1, 2, 3)]
        self.assertEqual(report["finish"]["edge_tween"]["applied"], False)
        self.assertEqual(report["finish"]["edge_tween"]["px_at_3840"], 6)
        self.assertIn("Nothing temporal is done to the matte", report["finish"]["edge_tween"]["why"])
        shutil.rmtree(job["out"])
        run(job, OFF)
        for n in (1, 2, 3):
            self.assertTrue(np.array_equal(with_tween[n - 1], out_frame(job, n)))

    def test_a_frame_depends_on_its_own_card_and_plate_frame_and_on_no_other(self):
        # the same take frame over the same plate frame, with different neighbours: the same picture
        job = make_job(self.folder, takes=(1, 2, 1, 3, 1), shown=[4, 2, 4, 9, 4])
        run(job, CHAIN)
        self.assertTrue(np.array_equal(out_frame(job, 1), out_frame(job, 3)))
        self.assertTrue(np.array_equal(out_frame(job, 1), out_frame(job, 5)))
        self.assertFalse(np.array_equal(out_frame(job, 1), out_frame(job, 2)))

    def test_a_setting_outside_its_bounds_or_unknown_or_missing_is_refused(self):
        for bad, words in ((dict(CHAIN, wrap=0.5), "wrap must be a number from 0 to 0.15"), (dict(CHAIN, edge_choke=0.15), "no setting called edge_choke"),
                           ({"wrap": 0.1}, "the finish is missing"), (dict(CHAIN, grain=True), "grain must be a number"), (dict(CHAIN, grain=float("nan")), "grain must be a number")):
            with self.assertRaises(ValueError) as refused:
                M.read_settings(json.dumps(bad))
            self.assertIn(words, str(refused.exception))
        with self.assertRaises(ValueError):
            M.read_settings("[1]")

    @unittest.skipUnless(FFMPEG, "ffmpeg is not on this machine")
    def test_the_grain_goes_on_once_last_and_the_stills_stay_before_it(self):
        job = make_job(self.folder)
        report, said = run(job, dict(CHAIN, grain=1.7))
        grain = report["finish"]["grain"]
        self.assertEqual(grain["file"], "finished.mp4")
        self.assertEqual(report["clip"]["finished"], "finished.mp4")
        self.assertEqual(M.count_pictures(os.path.join(job["out"], "finished.mp4")), 3)
        self.assertFalse(os.path.exists(os.path.join(job["out"], "comp.mkv")))
        self.assertTrue(any(l.startswith("MASKIN grain:") for l in said))
        still = cv2.imread(os.path.join(job["out"], "still_first.png"), cv2.IMREAD_COLOR)
        self.assertTrue(np.array_equal(still, cv2.imread(os.path.join(job["out"], "frames", "f_0001.png"), cv2.IMREAD_COLOR)))
        self.assertEqual(report["stills_are"], "the frames after the outline finish, before the grain and before any encode")


class ThePairingAndTheStills(Folder):
    def test_each_guide_frame_shows_the_plate_frame_the_conform_gives(self):
        job = make_job(self.folder, shown=[3, 3, 5])
        report, _ = run(job, OFF)
        clear = card_frame(1)[..., 3] == 0
        for n, number in enumerate([3, 3, 5], start=1):
            self.assertTrue(np.array_equal(out_frame(job, n)[clear], cv2.cvtColor(plate_frame(number), cv2.COLOR_BGR2RGB)[clear]))
        self.assertEqual(report["plate"]["frames"], [3, 3, 5])

    def test_a_plate_frame_that_was_not_decoded_or_a_conform_of_another_length_is_refused(self):
        job = make_job(self.folder, shown=[1, 2, 7], plates=[1, 2])
        with self.assertRaises(ValueError) as missing:
            M.run(types.SimpleNamespace(settings=json.dumps(OFF), **job))
        self.assertIn("the plate's frame 7 was not decoded", str(missing.exception))
        with open(job["conform"], "w") as fh:
            json.dump({"frames": [1, 2], "width": WIDTH, "height": HEIGHT}, fh)
        with self.assertRaises(ValueError) as short:
            M.run(types.SimpleNamespace(settings=json.dumps(OFF), **job))
        self.assertIn("does not give a plate frame for each of the guide's 3 frames", str(short.exception))

    def test_a_plate_frame_of_another_size_is_refused(self):
        job = make_job(self.folder)
        cv2.imwrite(os.path.join(job["plate"], "f_0002.png"), np.zeros((HEIGHT // 2, WIDTH // 2, 3), np.uint8))
        with self.assertRaises(ValueError) as refused, contextlib.redirect_stdout(io.StringIO()):
            M.run(types.SimpleNamespace(settings=json.dumps(OFF), **job))
        self.assertIn("and the guide is 180 by 320", str(refused.exception))

    def test_the_three_stills_are_the_first_middle_and_last_frames_as_written(self):
        job = make_job(self.folder, takes=(1, 2, 3, 4, 5))
        report, _ = run(job, CHAIN)
        self.assertEqual([(s["label"], s["frame"], s["file"]) for s in report["stills"]], [("first", 1, "still_first.png"), ("middle", 3, "still_middle.png"), ("last", 5, "still_last.png")])
        for still in report["stills"]:
            a = cv2.imread(os.path.join(job["out"], still["file"]), cv2.IMREAD_COLOR)
            self.assertTrue(np.array_equal(a, cv2.imread(os.path.join(job["out"], "frames", M.FRAME_PATTERN % still["frame"]), cv2.IMREAD_COLOR)))

    def test_the_head_still_is_his_head_at_the_frame_his_face_is_widest_cut_out_as_it_is(self):
        job = make_job(self.folder, faces=[50.0, 90.5, 70.0])
        report, _ = run(job, CHAIN)
        head = report["head_still"]
        self.assertEqual((head["file"], head["frame"], head["why_this_frame"], head["resized"]), ("still_head_closest.png", 2, "his face is widest", False))
        self.assertEqual(head["face_px"], 90.5)
        x0, y0, x1, y1 = head["box_px"]
        crop = cv2.imread(os.path.join(job["out"], "still_head_closest.png"), cv2.IMREAD_COLOR)
        self.assertEqual(crop.shape[:2], (y1 - y0, x1 - x0))
        self.assertTrue(np.array_equal(crop, cv2.imread(os.path.join(job["out"], "frames", "f_0002.png"), cv2.IMREAD_COLOR)[y0:y1, x0:x1]))
        # the head's own box is inside the crop with room round it
        hx0, hy0, hx1, hy1 = report["person"]["head_px"][1]
        self.assertLess(x0, hx0 - 10)
        self.assertGreater(x1, hx1 + 10)
        self.assertGreater(y1, hy1 + 10)
        self.assertEqual(report["person"]["face"]["first"], 50.0)
        self.assertEqual(report["person"]["face"]["last"], 70.0)
        self.assertEqual((report["person"]["face"]["widest"], report["person"]["face"]["widest_frame"]), (90.5, 2))

    def test_the_closest_frame_and_the_crop_without_a_face_or_a_head(self):
        self.assertEqual(M.closest_frame([None, 80.0, 80.0], [1, 2, 3], {1, 2, 3}), (2, "his face is widest"))
        self.assertEqual(M.closest_frame([None, 80.0, 99.0], [1, 2, 3], {1, 2}), (2, "his face is widest"))
        self.assertEqual(M.closest_frame([None, None], [0.5, 1.5], {1, 2})[0], 2)
        self.assertEqual(M.closest_frame([None, None], [None, None], {2})[0], 2)
        box, where = M.crop_box(None, [40, 30, 140, 330], 180, 320)
        self.assertIn("top third", where)
        self.assertEqual((box[1], box[3]), (0, 180))
        box, where = M.crop_box([400, 400, 500, 500], [0, 0, 10, 10], 180, 320)
        self.assertEqual(box, [0, 0, 180, 320])

    def test_the_report_says_what_it_is_and_what_to_know(self):
        job = make_job(self.folder, left_out=["guard"])
        report, _ = run(job, OFF)
        self.assertEqual(report["kind"], "mask-in")
        self.assertIn("one flat view of the take", report["limits"][0])
        self.assertIn("not a 3D figure", report["limits"][0])
        self.assertIn("nothing of the set is drawn in front of him", report["limits"][1])
        self.assertEqual(report["left_out"], ["guard"])
        self.assertTrue(any("guard" in w for w in report["warnings"]))
        self.assertEqual(len(report["person"]["matte_box_px"]), 3)
        x0, y0, x1, y1 = report["person"]["matte_box_px"][0]
        self.assertAlmostEqual(x0 / WIDTH, F.BODY["x0"], delta=0.02)
        self.assertEqual(y1, HEIGHT)
        self.assertIn("no temporal step", report["matte"]["used"])
        self.assertEqual(len(report["matte"]["solid_share"]), 3)


if __name__ == "__main__":
    unittest.main()
