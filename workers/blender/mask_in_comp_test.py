"""mask_in_comp.py on synthetic card frames and a synthetic plate: the proof, the finish, the pairing.

Run: cd workers/blender && python -m unittest mask_in_comp_test

No Blender and no footage of anybody. The "card pass" is guide_fixture's plain figure written as 16-bit
RGBA, the shape mask_in.py writes; the plate is noise. The grain test needs ffmpeg and is skipped without it.
"""
import contextlib
import hashlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import types
import unittest
from unittest import mock

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import guide_fixture as F  # noqa: E402
import mask_in_comp as M  # noqa: E402

WIDTH, HEIGHT = 180, 320
SKY_KEYS = ("sky_r", "sky_g", "sky_b", "sky_amount", "sky_reach")
SKY_OFF = {"sky_r": 0, "sky_g": 0, "sky_b": 0, "sky_amount": 0, "sky_reach": 26, "contact": 0}
OFF = {"edge_colour": 0, "edge_tween": 0, "wrap": 0, "grain": 0, "grain_size": 0.9, "vignette": 0, "matte_floor": 0, "matte_ceiling": 1,
       "scene_gain_r": 1, "scene_gain_g": 1, "scene_gain_b": 1, "shadow": 0, "shadow_soft": 4, **SKY_OFF}
CHAIN = {"edge_colour": 3, "edge_tween": 6, "wrap": 0.15, "grain": 0, "grain_size": 0.9, "vignette": 0, "matte_floor": 0, "matte_ceiling": 1,
         "scene_gain_r": 1, "scene_gain_g": 1, "scene_gain_b": 1, "shadow": 0, "shadow_soft": 4, **SKY_OFF}
FFMPEG = shutil.which("ffmpeg") or next((p for p in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg") if os.path.exists(p)), None)


def card_frame(index, alpha_top=65535, edit=None):
    """One card frame as mask_in.py writes it: 16-bit, straight alpha, B G R A on disk. `edit` changes it in place."""
    rgba = F.frame(index, WIDTH, HEIGHT).astype(np.uint16) * 257
    if alpha_top != 65535:
        rgba[..., 3] = np.minimum(rgba[..., 3], alpha_top)
    if edit is not None:
        edit(rgba)
    return rgba


def plate_frame(number):
    rng = np.random.default_rng(number)
    return cv2.GaussianBlur(rng.integers(0, 256, (HEIGHT, WIDTH, 3), dtype=np.uint8), (0, 0), 3)


def make_job(folder, takes=(1, 2, 3), shown=None, faces=None, alpha_top=65535, left_out=(), plates=None, scale=1.0, edit=None, conform_colour=None, inputs=None, plate_of=None):
    """A job folder: card/ (frames and card.json), plate/ and conform.json. Returns the argparse-shaped args.
    `scale` is what the card pass says one take pixel covers; `edit` changes each card frame in place;
    `conform_colour` and `inputs` are what the worker writes about the plate's and the take's files;
    `plate_of` draws plate frame `number` (B G R, as it is written) in place of noise."""
    frames = len(takes)
    shown = list(shown or range(1, frames + 1))
    card, plate = os.path.join(folder, "card"), os.path.join(folder, "plate")
    os.makedirs(card)
    os.makedirs(plate)
    for n, take in enumerate(takes, start=1):
        cv2.imwrite(os.path.join(card, M.FRAME_PATTERN % n), cv2.cvtColor(card_frame(take, alpha_top, edit), cv2.COLOR_RGBA2BGRA))
    for number in sorted(set(plates if plates is not None else shown)):
        cv2.imwrite(os.path.join(plate, M.FRAME_PATTERN % number), (plate_of or plate_frame)(number))
    head = [F.HEAD["cx"] - F.HEAD["rx"], F.HEAD["cy"] - F.HEAD["ry"], F.HEAD["cx"] + F.HEAD["rx"], F.HEAD["cy"] + F.HEAD["ry"]]
    head_px = [round(head[0] * WIDTH, 2), round(head[1] * HEIGHT, 2), round(head[2] * WIDTH, 2), round(head[3] * HEIGHT, 2)]
    report = {
        "version": 1, "pass": "card", "guide_name": "test", "rendered": True, "frames": frames, "fps": 24, "width": WIDTH, "height": HEIGHT,
        "samples": 16, "engine": "BLENDER_EEVEE", "blender": "test", "scene": {}, "timings": {},
        "camera": {"at": [[0, -3, 1]] * frames, "aim": [[0, 0, 1]] * frames, "focal": [35] * frames, "shake": None, "interpolation": "linear", "sensor": 36},
        "person": {"name": "him", "kind": "take_card", "limit": "one flat view", "at": [0, 0, 0], "heading": 0,
                   "take": {"start_frame": takes[0], "count": frames, "frames": list(takes), "held_frames": [], "picture": {"width": WIDTH, "height": HEIGHT}, "pattern": "f_%04d.png"},
                   "card": {"width": 0.9, "height": 1.6}, "quad_px": [[[0, HEIGHT], [WIDTH, HEIGHT], [WIDTH, 0], [0, 0]]] * frames,
                   "head_px": [head_px] * frames, "take_px_scale": [scale] * frames,
                   "angle": {"degrees": [2.0] * frames, "warn_past": 20.0},
                   "face": {"px": list(faces or [40.0] * frames), "from": "test"}},
        "left_out": list(left_out),
        "card_resample": {"interpolation": "Linear", "filter_px": [0.01] * frames},
        "clip": {"dir": ".", "pattern": "f_%04d.png", "start": 1, "frames": frames},
    }
    with open(os.path.join(card, "card.json"), "w") as fh:
        json.dump(report, fh)
    conform = os.path.join(folder, "conform.json")
    with open(conform, "w") as fh:
        json.dump({"map": "index", "frames": shown, "width": WIDTH, "height": HEIGHT, "said": ["paired"], "speed": 1, **({"colour": conform_colour} if conform_colour else {})}, fh)
    inputs_file = ""
    if inputs is not None:
        inputs_file = os.path.join(folder, "inputs.json")
        with open(inputs_file, "w") as fh:
            json.dump(inputs, fh)
    return {"card": card, "plate": plate, "conform": conform, "out": os.path.join(folder, "out"), "inputs": inputs_file, "ffmpeg": FFMPEG or "ffmpeg", "shadow": "", "shapes": ""}


def stopped_with(test, job, settings):
    """mask_in_comp.run has to stop: the sentence it stopped with."""
    with test.assertRaises(ValueError) as stopped, contextlib.redirect_stdout(io.StringIO()):
        M.run(types.SimpleNamespace(settings=json.dumps(settings), **job))
    return str(stopped.exception)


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
    def test_the_written_frames_are_read_back_and_hold_the_cards_pixels_on_the_deep_core(self):
        job = make_job(self.folder)
        report, said = run(job, OFF)
        proof = report["proof"]
        self.assertEqual((proof["levels"], proof["has_to_be"]), (0, 0))
        # with the finish off nothing reaches inside him: the deep core is the plain core's depth, taken with a square
        self.assertEqual((proof["erode_px"], proof["finish_reach_px"], proof["core_erode_px"]), ([3, 3, 3], [0, 0, 0], 3))
        self.assertEqual(proof["pixels"], sum(report["matte"]["proof_core_px"]))
        self.assertGreater(proof["pixels"], 3 * 5000)
        self.assertIn("read back from disk", proof["what"])
        self.assertIn("the card pass's frames rounded to 8 bits", proof["what"])
        self.assertEqual(len(proof["does_not_cover"]), 3)
        self.assertIn("resamples his take once", proof["does_not_cover"][0])
        line = next(l for l in said if l.startswith("MASKIN proof:"))
        self.assertIn("the written pre-grain frames, read back from disk, differ from the card pass's frames by at most 0 of 255 levels", line)
        self.assertIn("eroded 3 to 3 px", line)
        self.assertIn(f"{proof['pixels']} pixels checked on 3 of 3 frames", line)
        self.assertFalse(any(l.startswith("MASKIN finish:") for l in said))
        self.assertIn("it does not say they are his take's untouched pixels", report["limits"][3])

    def test_with_the_wrap_on_the_proof_is_taken_past_the_wraps_reach_and_says_how_far(self):
        job = make_job(self.folder)
        report, said = run(job, CHAIN)
        proof, change = report["proof"], report["finish"]["core_change"]
        # at 1 take pixel a frame pixel: the band's erosion (4), its wide blur (4 x 5, and 1) and its fine blur (3, and 1)
        self.assertEqual(M.finish_reach(M.read_settings(json.dumps(CHAIN)), 1.0), {"edge_colour": 0, "wrap": 29})
        self.assertEqual((proof["finish_reach_px"], proof["erode_px"]), ([29, 29, 29], [30, 30, 30]))
        self.assertEqual(proof["levels"], 0)
        self.assertEqual(proof["pixels"], sum(report["matte"]["proof_core_px"]))
        self.assertGreater(proof["pixels"], 3 * 1000)
        self.assertLess(proof["pixels"], sum(report["matte"]["core_px"]))
        # what the finish did nearer his outline is its own measurement, and it is not nothing
        self.assertGreater(change["levels"], 5)
        self.assertGreater(change["pixels"], 1000)
        self.assertEqual(change["core_px"], report["matte"]["core_px"][change["frame"] - 1])
        self.assertGreater(change["depth_px"], 3)
        self.assertLess(change["depth_px"], 29)                    # the reach is never under what was measured
        self.assertEqual(change["frames"], 3)
        line = next(l for l in said if l.startswith("MASKIN finish:"))
        self.assertIn(f"by up to {change['levels']} of 255 levels: {change['pixels']} of {change['core_px']} pixels of the 3 px core on frame {change['frame']}", line)
        his = report["his_pixels"]
        self.assertEqual(his["outline"], "edge pixels take the colour of his own neighbouring pixels; a light wrap of the blurred plate goes on his edge band")
        self.assertIn(f"by up to {change['levels']} of 255 levels in a band reaching {change['depth_px']:g} px inside his outline", his["changed_by_the_finish"])
        self.assertNotIn("repaint", json.dumps(report).lower())
        warning = next(w for w in report["warnings"] if w.startswith("the outline finish changed his card's pixels"))
        self.assertIn(f"up to {change['levels']} of 255 levels", warning)
        self.assertIn(f"{change['pixels']} of {change['core_px']} core pixels", warning)
        self.assertIn(f"reaching {change['depth_px']:g} px inside his outline", warning)

    def test_the_wraps_band_is_nothing_past_the_reach_at_any_size_on_screen(self):
        alpha = np.zeros((600, 600), np.float32)
        alpha[40:560, 40:560] = 1.0
        alpha[300:304, 296:300] = 0.9                               # a part inside him his matte does not hold solid
        settings = M.read_settings(json.dumps(CHAIN))
        for scale in (0.2, 0.37, 0.5, 1.0, 1.26, 2.0, 3.3):
            band = M.edge_band(alpha, scale)
            deep = M.core_of(alpha >= 1.0, M.proof_erode(settings, scale), square=True)
            self.assertGreater(int(deep.sum()), 1000, scale)
            self.assertLess(float(band[deep].max()), 1e-6, f"scale {scale}: the band reaches past the erosion")
            self.assertGreater(float(band[M.core_of(alpha >= 1.0)].max()), 0.01, f"scale {scale}: the band never reached the plain core")
        self.assertEqual(M.finish_reach(M.read_settings(json.dumps(dict(CHAIN, wrap=0))), 1.0), {"edge_colour": 0, "wrap": 0})
        self.assertEqual(M.finish_reach(settings, None), {"edge_colour": 0, "wrap": 0})
        self.assertEqual(M.proof_erode(M.read_settings(json.dumps(OFF)), 2.0), M.CORE_ERODE_PX)
        self.assertEqual([M.finish_reach(settings, v)["wrap"] for v in (0.2, 0.5, 1.26, 2.0)], [1 + 5 + 4, 2 + 11 + 4, 6 + 27 + 4, 8 + 41 + 4])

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

    def test_a_written_frame_altered_deep_inside_him_fails_the_proof(self):
        job = make_job(self.folder)
        report, _ = run(job, CHAIN)
        erode = report["proof"]["erode_px"]
        frames = os.path.join(job["out"], "frames")
        proof, deep_px, _core_px, _change = M.prove_written(job["card"], frames, 3, erode)
        self.assertEqual((proof["levels"], deep_px), (0, report["matte"]["proof_core_px"]))
        # one pixel of frame 2 on disk, in the middle of his body, one level off
        y, x = int(0.6 * HEIGHT), WIDTH // 2
        solid = card_frame(2)[..., 3] == 65535
        self.assertTrue(M.core_of(solid, erode[1], square=True)[y, x])
        path = os.path.join(frames, M.FRAME_PATTERN % 2)
        picture = cv2.imread(path, cv2.IMREAD_COLOR)
        picture[y, x, 1] += 1
        cv2.imwrite(path, picture)
        with self.assertRaises(ValueError) as stopped:
            M.prove_written(job["card"], frames, 3, erode)
        self.assertIn("on frame 2 the written picture differs from the card pass's frame by 1 of 255 levels on 1 pixels of the deep core of his matte", str(stopped.exception))
        self.assertIn("It has to be 0 there", str(stopped.exception))
        # a frame that is not there to read back is not a pass
        os.remove(path)
        with self.assertRaises(ValueError) as gone:
            M.prove_written(job["card"], frames, 3, erode)
        self.assertIn("the written frame 2 could not be read back", str(gone.exception))

    def test_a_proof_taken_nearer_his_outline_than_the_finish_reaches_stops_the_job_and_writes_no_report(self):
        # the reach understated (as if the wrap reached nowhere): the proof then stands on pixels the wrap changed,
        # and the job stops on what is on disk
        job = make_job(self.folder)
        honest = M.finish_reach
        self.addCleanup(setattr, M, "finish_reach", honest)
        M.finish_reach = lambda settings, scale: {"edge_colour": 0, "wrap": 0}
        said = stopped_with(self, job, CHAIN)
        self.assertIn("the written picture differs from the card pass's frame by", said)
        self.assertIn("eroded 3 px", said)
        self.assertFalse(os.path.exists(os.path.join(job["out"], "report.json")))

    def test_a_matte_too_thin_to_prove_past_the_wrap_stops_the_job_and_names_the_wrap(self):
        # shown at twice its size the wrap reaches 53 px inside him, and this figure is nowhere that deep
        job = make_job(self.folder, scale=2.0)
        said = stopped_with(self, job, CHAIN)
        self.assertIn("too thin to take the proof on", said)
        self.assertIn("reaches up to 53 pixels inside his outline", said)
        self.assertIn("wrap at 0", said)
        self.assertFalse(os.path.exists(os.path.join(job["out"], "report.json")))
        report, _ = run(job, dict(CHAIN, wrap=0))
        self.assertEqual((report["proof"]["levels"], report["proof"]["erode_px"]), (0, [3, 3, 3]))

    def test_the_core_is_alpha_exactly_one_eroded(self):
        solid = np.zeros((40, 40), bool)
        solid[10:30, 10:30] = True
        core = M.core_of(solid)
        self.assertFalse(core[10 + M.CORE_ERODE_PX - 1, 20])
        self.assertTrue(core[10 + M.CORE_ERODE_PX, 20])
        # at the frame's own border the core does not reach the border: outside the frame is not him
        self.assertFalse(M.core_of(np.ones((20, 20), bool))[0, 10])
        # the square core: every pixel within that many rows and columns is solid, corners too
        solid[12, 12] = False
        self.assertTrue(bool(M.core_of(solid, 2)[14, 14]))
        self.assertFalse(M.core_of(solid, 2, square=True)[14, 14])
        self.assertTrue(M.core_of(solid, 2, square=True)[15, 15])
        self.assertEqual(float(M.depth_inside(solid)[20, 10]), 1.0)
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
        self.assertFalse(any(w.startswith("the outline finish changed") for w in report["warnings"]))
        self.assertEqual(finish["order"][3:5], ["the frame written", "the proof, on the written frames"])
        shutil.rmtree(job["out"])
        wrapped, _ = run(job, CHAIN)
        self.assertEqual(wrapped["proof"]["levels"], 0)            # taken on the written frames, past the wrap's reach
        self.assertGreater(wrapped["finish"]["core_change"]["levels"], 0)      # the wrap's band does reach the plain core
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


def cut_to_black(rgba):
    """A take cut to black outside a hard outline, under its soft matte: no colour where the matte is under half."""
    rgba[rgba[..., 3] < 32768, :3] = 0


def a_soft_patch_in_his_head(rgba):
    """A part inside him his matte does not hold solid (an ear, an earring): alpha 0.9 in the middle of his head."""
    y, x = int(F.HEAD["cy"] * HEIGHT), int(F.HEAD["cx"] * WIDTH)
    rgba[y - 3:y + 3, x - 3:x + 3, 3] = int(0.9 * 65535)


class WhatTheFinishTouched(Folder):
    def test_a_take_cut_to_black_under_a_soft_matte_is_counted_and_warned_about(self):
        job = make_job(self.folder, edit=cut_to_black)
        report, _ = run(job, CHAIN)
        cut = report["matte"]["cut_to_black"]
        dark, edge = cut["px"][0]
        self.assertGreater(dark, 100)
        self.assertGreater(cut["worst_share"], cut["warn_past"])
        self.assertAlmostEqual(cut["worst_share"], max(d / e for d, e in cut["px"]), places=3)
        warning = next(w for w in report["warnings"] if w.startswith("his take looks cut to black"))
        self.assertIn("those edge pixels take the colour of his own neighbouring pixels", warning)
        self.assertIn("With edge_colour at 0 they show as a dark rim", warning)
        shutil.rmtree(job["out"])
        bare, _ = run(job, dict(CHAIN, edge_colour=0))
        self.assertIn("edge_colour is 0, so they show as a dark rim round him", next(w for w in bare["warnings"] if w.startswith("his take looks cut to black")))
        self.assertEqual(M.cut_to_black(*M.read_card(os.path.join(job["card"], "f_0001.png"))[:2], 1.0), (dark, edge))

    def test_a_take_that_keeps_its_colour_in_its_soft_edge_is_not_warned_about(self):
        report, _ = run(make_job(self.folder), CHAIN)
        self.assertEqual(report["matte"]["cut_to_black"]["worst_share"], 0.0)
        self.assertGreater(report["matte"]["cut_to_black"]["px"][0][1], 100)
        self.assertFalse(any("cut to black" in w for w in report["warnings"]))

    def test_the_marked_head_still_shows_what_the_outline_step_touched(self):
        job = make_job(self.folder, edit=a_soft_patch_in_his_head)
        report, _ = run(job, CHAIN)
        head, paint = report["head_still"], report["head_still"]["outline_touched"]
        self.assertEqual(paint["file"], "still_head_closest_outline_touched.png")
        plain = cv2.imread(os.path.join(job["out"], head["file"]), cv2.IMREAD_COLOR)
        marked = cv2.imread(os.path.join(job["out"], paint["file"]), cv2.IMREAD_COLOR)
        self.assertEqual(plain.shape, marked.shape)
        is_marked = (marked == np.array(paint["marked_rgb"][::-1], np.uint8)).all(axis=2)
        differs = (marked != plain).any(axis=2)
        self.assertEqual(int(is_marked.sum()), paint["pixels"])
        self.assertTrue(np.array_equal(differs | is_marked, is_marked))      # nothing else in the crop changed
        # the patch in the middle of his head is touched, is marked, and is counted as inside him
        self.assertEqual(paint["pixels_inside"], 36)
        x0, y0 = head["box_px"][:2]
        self.assertTrue(is_marked[int(F.HEAD["cy"] * HEIGHT) - y0, int(F.HEAD["cx"] * WIDTH) - x0])
        warning = next(w for w in report["warnings"] if w.startswith("the outline step touched"))
        self.assertIn(f"36 pixels inside him in the head crop (of {paint['pixels']} touched there)", warning)
        self.assertIn("took the colour of his own neighbouring pixels", warning)
        self.assertIn("still_head_closest_outline_touched.png", warning)

    def test_with_edge_colour_off_or_a_solid_head_nothing_inside_him_is_marked(self):
        job = make_job(self.folder, edit=a_soft_patch_in_his_head)
        report, _ = run(job, dict(CHAIN, edge_colour=0))
        self.assertEqual((report["head_still"]["outline_touched"]["pixels"], report["head_still"]["outline_touched"]["pixels_inside"]), (0, 0))
        marked = cv2.imread(os.path.join(job["out"], "still_head_closest_outline_touched.png"), cv2.IMREAD_COLOR)
        self.assertTrue(np.array_equal(marked, cv2.imread(os.path.join(job["out"], "still_head_closest.png"), cv2.IMREAD_COLOR)))
        self.assertFalse(any(w.startswith("the outline step touched") for w in report["warnings"]))
        shutil.rmtree(self.folder)
        os.makedirs(self.folder)
        solid, _ = run(make_job(self.folder), CHAIN)
        self.assertGreater(solid["head_still"]["outline_touched"]["pixels"], 100)           # his outer edge
        self.assertEqual(solid["head_still"]["outline_touched"]["pixels_inside"], 0)
        self.assertFalse(any(w.startswith("the outline step touched") for w in solid["warnings"]))


FIRM = dict(OFF, matte_floor=0.15, matte_ceiling=0.6)


def three_soft_patches_in_his_head(rgba):
    """Three parts inside his head his matte does not hold solid, side by side: alpha 0.9 (over the ceiling), 0.4
    (between the two numbers) and 0.1 (under the floor)."""
    y, x = int(F.HEAD["cy"] * HEIGHT), int(F.HEAD["cx"] * WIDTH)
    for dx, share in ((-8, 0.9), (0, 0.4), (8, 0.1)):
        rgba[y - 3:y + 3, x + dx - 3:x + dx + 3, 3] = int(share * 65535)


def patch(image, dx):
    y, x = int(F.HEAD["cy"] * HEIGHT), int(F.HEAD["cx"] * WIDTH)
    return image[y - 3:y + 3, x + dx - 3:x + dx + 3]


class TheSoftEdgeOfHisMatteFirmed(Folder):
    def test_left_out_the_matte_is_the_very_matte_that_came(self):
        alpha = np.linspace(0, 1, 11, dtype=np.float32).reshape(1, 11)
        solid = alpha >= 1.0
        got_alpha, got_solid = M.firm_matte(alpha, solid, 0.0, 1.0)
        self.assertIs(got_alpha, alpha)
        self.assertIs(got_solid, solid)
        self.assertFalse(M.matte_firmed(M.read_settings(json.dumps(OFF))))
        report, said = run(make_job(self.folder, edit=three_soft_patches_in_his_head), OFF)
        matte = report["matte"]
        self.assertEqual(matte["used"], M.MATTE_AS_IT_CAME)
        self.assertEqual(matte["firmed"], {"applied": False, "floor": 0.0, "ceiling": 1.0, "what": "matte_floor 0 and matte_ceiling 1: the matte is used as it came"})
        self.assertEqual(report["proof"]["core_alpha"], "as it came")
        self.assertEqual(report["proof"]["pixels_as_it_came"], report["proof"]["pixels"])
        self.assertEqual(report["his_pixels"]["matte"], "his matte is used as it came")
        self.assertEqual(report["finish"]["order"][0], "card over plate (straight alpha)")
        self.assertIn("a choke of the matte", report["finish"]["not_done"])
        self.assertFalse(any(l.startswith("MASKIN matte:") for l in said))
        self.assertFalse(any("firmed" in w for w in report["warnings"]))

    def test_the_remap_is_the_rule_it_says_and_never_divides_by_too_little(self):
        alpha = np.array([[0.0, 0.1, 0.15, 0.3, 0.375, 0.6, 0.8, 1.0]], np.float32)
        got, solid = M.firm_matte(alpha, alpha >= 1.0, 0.15, 0.6)
        np.testing.assert_allclose(got, [[0, 0, 0, 1 / 3, 0.5, 1, 1, 1]], atol=1e-6)
        self.assertEqual(solid.tolist(), [[False, False, False, False, False, True, True, True]])
        # at or under the floor is exactly clear and at or over the ceiling exactly solid, not nearly
        self.assertEqual((float(got[0, 2]), float(got[0, 5])), (0.0, 1.0))
        # a ceiling alone leaves the faintest edge where it was; a floor alone leaves solid where it was
        np.testing.assert_allclose(M.firm_matte(alpha, alpha >= 1.0, 0.0, 0.6)[0], [[0, 1 / 6, 0.25, 0.5, 0.625, 1, 1, 1]], atol=1e-6)
        np.testing.assert_allclose(M.firm_matte(alpha, alpha >= 1.0, 0.2, 1.0)[0], [[0, 0, 0, 0.125, 0.21875, 0.5, 0.75, 1]], atol=1e-6)
        with self.assertRaises(ValueError):
            M.firm_matte(alpha, alpha >= 1.0, 0.4, 0.45)
        for bad, words in ((dict(OFF, matte_floor=0.41), "matte_floor must be a number from 0 to 0.4"), (dict(OFF, matte_ceiling=0.49), "matte_ceiling must be a number from 0.5 to 1"),
                           ({k: v for k, v in OFF.items() if k != "matte_floor"}, "the finish is missing")):
            with self.assertRaises(ValueError) as refused:
                M.read_settings(json.dumps(bad))
            self.assertIn(words, str(refused.exception))
        # the least the bounds let the two stand apart is allowed
        self.assertTrue(M.matte_firmed(M.read_settings(json.dumps(dict(OFF, matte_floor=0.4, matte_ceiling=0.5)))))

    def test_firmed_the_written_frame_follows_the_firmed_matte_on_his_whole_outline(self):
        job = make_job(self.folder, edit=three_soft_patches_in_his_head)
        report, said = run(job, FIRM)
        card = card_frame(1, edit=three_soft_patches_in_his_head)
        his = (card[..., :3] // 257).astype(np.uint8)
        plate = cv2.cvtColor(plate_frame(1), cv2.COLOR_BGR2RGB)
        written = out_frame(job, 1)
        # over the ceiling: his own pixel, to the level. Under the floor: the plate, to the level
        np.testing.assert_array_equal(patch(written, -8), patch(his, -8))
        np.testing.assert_array_equal(patch(written, 8), patch(plate, 8))
        # between the two: the remap's share of him, (0.4 - 0.15) / 0.45
        share = (0.4 - 0.15) / 0.45
        mixed = patch(his, 0).astype(np.float64) * share + patch(plate, 0).astype(np.float64) * (1 - share)
        self.assertLessEqual(float(np.abs(patch(written, 0).astype(np.float64) - mixed).max()), 1.0)
        # the same remap reached his outer edge: no pixel of the frame holds a share of him the matte as it came put under the floor
        came = card[..., 3].astype(np.float64) / 65535
        faint = (came > 0) & (came <= 0.15)
        self.assertGreater(int(faint.sum()), 36)
        np.testing.assert_array_equal(written[faint], plate[faint])
        strong = (came >= 0.6) & (came < 1)
        self.assertGreater(int(strong.sum()), 36)
        np.testing.assert_array_equal(written[strong], his[strong])

    def test_firmed_the_report_says_so_everywhere_and_counts_what_it_did_at_his_head(self):
        report, said = run(make_job(self.folder, edit=three_soft_patches_in_his_head), FIRM)
        matte, proof = report["matte"], report["proof"]
        self.assertTrue(matte["used"].startswith("FIRMED, not as it came"))
        firmed = matte["firmed"]
        self.assertEqual((firmed["applied"], firmed["floor"], firmed["ceiling"], firmed["edge_line_at"], firmed["edge_moves"]), (True, 0.15, 0.6, 0.375, "outward"))
        self.assertIn("which is what a choke does to that part", firmed["floor_cuts"])
        at = firmed["head_still"]
        self.assertEqual(at["to_solid"] + at["to_clear"] + at["still_part_clear"], at["part_clear"])
        # the three patches are 36 pixels each, and his head's own soft edge is counted with them
        self.assertGreaterEqual(at["to_solid"], 36)
        self.assertGreaterEqual(at["to_clear"], 36)
        self.assertGreaterEqual(at["still_part_clear"], 36)
        self.assertEqual(at["frame"], report["head_still"]["frame"])
        # the proof is still 0, on a core that holds the whole deep core of the matte as it came
        self.assertEqual((proof["levels"], proof["core_alpha"]), (0, "firmed"))
        self.assertGreater(proof["pixels_as_it_came"], 3 * 5000)
        self.assertGreaterEqual(proof["pixels"], proof["pixels_as_it_came"])
        self.assertIn("this is not the matte as it came, and it is a test until the owner judges it", report["his_pixels"]["matte"])
        self.assertTrue(report["finish"]["order"][0].startswith("the soft edge of his matte firmed (matte floor 0.15, ceiling 0.6)"))
        self.assertNotIn("a choke of the matte", report["finish"]["not_done"])
        line = next(l for l in said if l.startswith("MASKIN matte:"))
        self.assertIn("the soft edge of his matte was firmed (matte floor 0.15, ceiling 0.6). This is not the matte as it came", line)
        warned = next(w for w in report["warnings"] if w.startswith("the soft edge of his matte was firmed"))
        self.assertIn("A firmed matte can bring out a fringe of the room he was filmed in", warned)
        self.assertNotRegex(json.dumps(report), r"(?i)redraw|repaint|rebuil|re-creat|recreat")

    def test_which_way_his_outline_moves_is_said_from_the_two_numbers(self):
        for settings, moves in ((dict(OFF, matte_floor=0.3, matte_ceiling=0.9), "inward"), (dict(OFF, matte_floor=0.2, matte_ceiling=0.8), "nowhere"), (dict(OFF, matte_ceiling=0.7), "outward")):
            folder = tempfile.mkdtemp(prefix="avt-maskin-comp-")
            self.addCleanup(shutil.rmtree, folder, True)
            report, _said = run(make_job(folder), settings)
            self.assertEqual(report["matte"]["firmed"]["edge_moves"], moves)
        self.assertIn("the floor is 0", report["matte"]["firmed"]["floor_cuts"])

    def test_firming_does_not_stand_in_for_a_matte_that_is_solid_nowhere(self):
        words = stopped_with(self, make_job(self.folder, alpha_top=int(0.8 * 65535)), FIRM)
        self.assertIn("his matte is solid nowhere", words)
        self.assertIn("Firming the matte does not stand in for a solid matte", words)

    def test_the_width_of_his_soft_edge_is_measured_from_outside_him_in_pixels_of_his_take(self):
        ramp = np.zeros((40, 80), np.float32)
        ramp[:, 30:37] = np.linspace(0.125, 0.875, 7, dtype=np.float32)
        ramp[:, 37:] = 1.0
        self.assertEqual(M.soft_edge_width(ramp, 1.0), 7.0)
        self.assertEqual(M.soft_edge_width(ramp, 2.0), 3.5)
        hard = np.zeros((40, 80), np.float32)
        hard[:, 37:] = 1.0
        self.assertEqual(M.soft_edge_width(hard, 1.0), 0.0)
        self.assertIsNone(M.soft_edge_width(np.zeros((40, 80), np.float32), 1.0))
        self.assertIsNone(M.soft_edge_width(ramp, None))
        self.assertEqual(M.band_px(7.0, 1.82), 13)
        # firmed, the same edge is narrower
        firmed, _solid = M.firm_matte(ramp, ramp >= 1.0, 0.15, 0.6)
        self.assertLess(M.soft_edge_width(firmed, 1.0), 7.0)

    def test_edge_colour_on_a_take_shown_larger_than_its_own_size_is_a_thing_to_know(self):
        # the wrap is off here: on this small figure, at 1.82, no pixel of him is deep enough to prove past the wrap's reach
        edge_on = dict(CHAIN, wrap=0)
        report, _said = run(make_job(self.folder, scale=1.82), edge_on)
        warned = [w for w in report["warnings"] if w.startswith("his take is shown larger than its own size")]
        self.assertEqual(len(warned), 1)
        self.assertIn("up to 1.82 frame pixels to one pixel of his take", warned[0])
        self.assertIn("On Meditate B1 the band was gone with edge colour 0 and wrap 0 (seen on the draft, not judged by the owner", warned[0])
        self.assertEqual(report["matte"]["soft_edge"]["frame"], report["head_still"]["frame"])
        for settings, scale in ((dict(CHAIN, edge_colour=0, wrap=0), 1.82), (edge_on, 1.0)):
            folder = tempfile.mkdtemp(prefix="avt-maskin-comp-")
            self.addCleanup(shutil.rmtree, folder, True)
            quiet, _said = run(make_job(folder, scale=scale), settings)
            self.assertFalse(any(w.startswith("his take is shown larger than its own size") for w in quiet["warnings"]))


class WhatTheFilesSaid(Folder):
    def test_an_untagged_plate_or_take_is_said_with_the_matrix_it_was_read_with(self):
        job = make_job(self.folder, conform_colour={"space": None, "range": None, "tagged": False, "assumed": "bt709", "height": 1280},
                       inputs={"take": {"fps": 24, "colour": {"space": None, "tagged": False, "assumed": None, "height": 480}}})
        report, _ = run(job, OFF)
        plate = next(w for w in report["warnings"] if w.startswith("the plate's file does not say"))
        self.assertIn("decoded as BT.709 because it is 1280 pixels high (720 or more)", plate)
        take = next(w for w in report["warnings"] if w.startswith("the take's file does not say"))
        self.assertIn("under 720 pixels high, so ffmpeg's own reading of an untagged file (BT.601) was used", take)

    def test_tagged_files_and_a_24_fps_take_raise_no_line(self):
        job = make_job(self.folder, conform_colour={"space": "bt709", "range": "tv", "tagged": True, "assumed": None, "height": 1280},
                       inputs={"take": {"fps": 23.976, "colour": {"space": "bt709", "tagged": True, "assumed": None, "height": 2160}}})
        report, _ = run(job, OFF)
        self.assertEqual(report["warnings"], [])

    def test_a_take_at_another_rate_paired_by_frame_number_says_the_speed_it_plays_at(self):
        job = make_job(self.folder, inputs={"take": {"fps": 30}})
        report, _ = run(job, OFF)
        self.assertEqual(len(report["warnings"]), 1)
        self.assertIn("the take is 30 frames a second and a guide is 24", report["warnings"][0])
        self.assertIn('take_frame_map "index"', report["warnings"][0])
        self.assertIn("0.80 of its own speed", report["warnings"][0])

    def test_the_report_says_how_his_take_was_resampled_and_at_what_size_it_is_shown(self):
        job = make_job(self.folder, faces=[50.0, 90.5, 70.0])
        report, _ = run(job, OFF)
        resample = report["card_resample"]
        self.assertEqual((resample["interpolation"], resample["filter_px"]), ("Linear", [0.01, 0.01, 0.01]))
        self.assertEqual(resample["shown_px_per_take_px"], {"first": 1.0, "last": 1.0, "at_widest_face": 1.0, "widest_face_frame": 2, "least": 1.0, "most": 1.0})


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
        self.assertIn("resampled once", report["limits"][3])
        self.assertEqual(len(report["limits"]), 4)
        his = report["his_pixels"]
        self.assertEqual((his["model"], his["resampled_times"]), ("no model touches him and nothing of him is generated", 1))
        self.assertIn("sized and positioned to follow the camera", his["resampled_by"])
        self.assertEqual(his["outline"], "the outline step is off")
        self.assertIn("changed no pixel inside the 3 px solid core", his["changed_by_the_finish"])
        self.assertIn("one encode, with no grain", his["then"])
        # nothing a person reads says his pixels were repainted, redrawn or rebuilt
        text = json.dumps(report).lower()
        for word in ("repaint", "redraw", "rebuil", "re-creat", "recreat"):
            self.assertNotIn(word, text)
        self.assertEqual(report["left_out"], ["guard"])
        self.assertTrue(any("guard" in w for w in report["warnings"]))
        self.assertEqual(len(report["person"]["matte_box_px"]), 3)
        x0, y0, x1, y1 = report["person"]["matte_box_px"][0]
        self.assertAlmostEqual(x0 / WIDTH, F.BODY["x0"], delta=0.02)
        self.assertEqual(y1, HEIGHT)
        self.assertIn("no temporal step", report["matte"]["used"])
        self.assertEqual(len(report["matte"]["solid_share"]), 3)


def shadow_pass(folder, frames, factor_of, soft=4.0, ground=None):
    """A shadow pass folder as mask_in_shadow.py writes it: f_####.png (16-bit grey factor) and shadow.json."""
    out = os.path.join(folder, "shadow")
    os.makedirs(out)
    for n in range(1, frames + 1):
        cv2.imwrite(os.path.join(out, M.SHADOW_PATTERN % n), (np.clip(factor_of(n), 0, 1) * 65535).round().astype(np.uint16))
    with open(os.path.join(out, "shadow.json"), "w") as fh:
        json.dump({"version": 2, "pass": "shadow", "rendered": True, "frames": frames, "width": WIDTH, "height": HEIGHT, "samples": 8, "engine": "BLENDER_EEVEE", "blender": "test",
                   "sun": {"elevation": 45.0, "azimuth": 258.0, "direction": [-0.147, -0.692, 0.707], "soft_degrees": soft, "from": "the guide's built set: its plan's sky.sun"},
                   "ground": ground or {"what": "test ground", "z": 0.0612, "how": "test", "contact_share_down": 0.97, "reach": 6.2, "low_sun": False}, "set_in_pass": False,
                   "shadow_rays": 4, "smoothing": "none",
                   "caster": {"what": M.SHADOW_CASTER, "at": [0, 0, 0], "card_heading": 180.0, "turned_to": 168.0, "turn_degrees": -12.0,
                              "pivot": {"what": "test", "share_across": 0.48, "at": [-0.02, 0, 0]}, "shape": "test"},
                   "factor": "test", "timings": {"seconds": 1.5}}, fh)
    return out


def a_band(n):
    """A shadow factor: a band across the lower third, 0.25 of the light left, softer on frame 2, absent on frame 3."""
    factor = np.ones((HEIGHT, WIDTH), np.float32)
    if n == 1:
        factor[220:300, 10:170] = 0.25
    elif n == 2:
        factor[230:300, 20:160] = 0.6
    return factor


class ThePlateToHisWhiteAndHisShadow(Folder):
    GAIN = {**OFF, "scene_gain_r": 0.701, "scene_gain_g": 0.724, "scene_gain_b": 0.679}
    SHADOW = {**OFF, "shadow": 0.72, "shadow_soft": 4}

    def test_left_at_1_and_0_the_plate_is_the_very_array_that_was_read(self):
        plate = np.random.default_rng(3).random((8, 8, 3)).astype(np.float32)
        self.assertIs(M.plate_finish(plate, None, 0.0, None), plate)
        self.assertFalse(M.gain_on(OFF))
        self.assertFalse(M.shadow_on(OFF))

    def test_left_off_the_written_frames_are_byte_for_byte_those_of_a_finish_without_the_keys(self):
        a = make_job(os.path.join(self.folder, "a"))
        run(a, OFF)
        old = {k: v for k, v in OFF.items() if k not in ("scene_gain_r", "scene_gain_g", "scene_gain_b", "shadow", "shadow_soft", *SKY_KEYS)}
        self.assertRaises(ValueError, M.read_settings, json.dumps(old))
        report, said = run(a, OFF)
        self.assertEqual(report["scene_gain"], {"applied": False, "rgb": [1.0, 1.0, 1.0]})
        self.assertEqual(report["shadow"]["applied"], False)
        self.assertFalse(any(l.startswith(("MASKIN plate:", "MASKIN shadow:")) for l in said))
        # a run with the gain and the shadow written out as off is the run with them off: same bytes
        b = make_job(os.path.join(self.folder, "b"))
        run(b, {**OFF})
        for n in (1, 2, 3):
            with open(os.path.join(a["out"], "frames", M.FRAME_PATTERN % n), "rb") as x, open(os.path.join(b["out"], "frames", M.FRAME_PATTERN % n), "rb") as y:
                self.assertEqual(x.read(), y.read())

    def test_the_gain_is_in_linear_light_on_the_plate_only_and_the_proof_holds(self):
        job = make_job(self.folder)
        report, said = run(job, self.GAIN)
        self.assertEqual((report["proof"]["levels"], report["proof"]["has_to_be"]), (0, 0))
        for n, take in enumerate((1, 2, 3), start=1):
            card = card_frame(take)
            got = out_frame(job, n).astype(np.float64)
            solid = card[..., 3] == 65535
            self.assertTrue(np.array_equal(got[solid], (card[..., :3][solid] // 257).astype(np.float64)), f"frame {n}: a solid pixel of him changed")
            clear = card[..., 3] == 0
            plate = cv2.cvtColor(plate_frame(n), cv2.COLOR_BGR2RGB).astype(np.float64) / 255
            want = np.clip(M.srgb(M.lin(plate) * np.array([0.701, 0.724, 0.679])), 0, 1) * 255
            self.assertLessEqual(np.abs(got[clear] - want[clear]).max(), 0.51, f"frame {n}: the plate is not the gain in linear light")
        gain = report["scene_gain"]
        self.assertTrue(gain["applied"])
        self.assertEqual(gain["rgb"], [0.701, 0.724, 0.679])
        self.assertIn("read off the Blender terrace plate, not off this plate: no number is a rule", gain["chain"])
        self.assertTrue(report["finish"]["order"][0].startswith("the plate brought to his white (red 0.701, green 0.724, blue 0.679)"))
        self.assertIn("the plate was brought to his white", report["his_pixels"]["plate"])
        # no shadow was asked, so the gain is not said to come before one
        self.assertNotIn("his shadow", gain["what"])
        self.assertIn("at his soft edge and in the wrap band the picture is a mix of him and the plate as finished", gain["what"])
        self.assertTrue(any(l.startswith("MASKIN plate: brought to his white") for l in said))
        self.assertTrue(any("the plate was brought to his white" in w and "test until the owner judges it" in w for w in report["warnings"]))

    def test_his_shadow_darkens_the_plate_by_its_factor_never_him_and_the_proof_holds(self):
        job = make_job(self.folder)
        job["shadow"] = shadow_pass(self.folder, 3, a_band)
        report, said = run(job, self.SHADOW)
        self.assertEqual((report["proof"]["levels"], report["proof"]["has_to_be"]), (0, 0))
        for n, take in enumerate((1, 2, 3), start=1):
            card = card_frame(take)
            got = out_frame(job, n).astype(np.float64)
            solid = card[..., 3] == 65535
            self.assertTrue(np.array_equal(got[solid], (card[..., :3][solid] // 257).astype(np.float64)), f"frame {n}: a solid pixel of him changed")
            clear = card[..., 3] == 0
            plate = cv2.cvtColor(plate_frame(n), cv2.COLOR_BGR2RGB).astype(np.float64) / 255
            factor = a_band(n).astype(np.float64)
            want = np.clip(M.srgb(M.lin(plate) * (1 - 0.72 * (1 - factor))[..., None]), 0, 1) * 255
            self.assertLessEqual(np.abs(got[clear] - want[clear]).max(), 0.51, f"frame {n}: the plate is not darkened by the factor")
            if n == 3:
                # a factor of 1 everywhere: the plate comes back as it was, level for level
                self.assertTrue(np.array_equal(got[clear], cv2.cvtColor(plate_frame(n), cv2.COLOR_BGR2RGB)[clear].astype(np.float64)))
        shadow = report["shadow"]
        self.assertEqual((shadow["applied"], shadow["strength"], shadow["soft_degrees"]), (True, 0.72, 4.0))
        self.assertEqual((shadow["sun"]["elevation"], shadow["sun"]["azimuth"]), (45.0, 258.0))
        self.assertEqual(shadow["in_shadow"]["frames"], 1)
        self.assertEqual(shadow["in_shadow"]["px_at"], {"first": 80 * 160, "middle": 0, "last": 0})
        self.assertEqual(shadow["caster"]["what"], M.SHADOW_CASTER)
        self.assertEqual((shadow["caster"]["turn_degrees"], shadow["caster"]["pivot"]["share_across"], shadow["set_in_pass"], shadow["ground"]["z"]), (-12.0, 0.48, False, 0.0612))
        self.assertEqual(len(shadow["limits"]), 6)
        self.assertIn("one flat ground plane at the height of his contact", shadow["limits"][0])
        self.assertIn("does not climb a wall, a step or anything else", shadow["limits"][0])
        self.assertIn("turned at most 90 degrees so that his left stays his left", shadow["limits"][1])
        self.assertIn("can disagree with the set plan's sun", shadow["limits"][2])
        self.assertIn("the guide's set and its stand-in people are not in this pass", shadow["limits"][3])
        self.assertIn("test until the owner judges it", shadow["limits"][5])
        # said exactly: the plate changes, his core does not (the proof), and his soft edge mixes him with the plate as finished
        for said_of_him in (shadow["what"], report["his_pixels"]["plate"]):
            self.assertIn("Nothing is done to his take's pixels inside the core of his matte (the proof); at his soft edge and in the wrap band the picture is a mix of him and the plate as finished", said_of_him)
        self.assertNotIn("not touched", json.dumps(report))
        self.assertTrue(report["finish"]["order"][0].startswith("his shadow laid on the plate (shadow 0.72, the sun 4 degrees wide)"))
        self.assertTrue(any(l.startswith("MASKIN shadow: his shadow laid on the plate") for l in said))
        self.assertTrue(any("cast from the sun at elevation 45.0 and azimuth 258.0" in w and "(2) the caster is his front outline turned to face the sun" in w
                            and "one flat ground plane at 0.061 m, the height of his contact" in w and "lower than" not in w for w in report["warnings"]))

    def test_a_sun_too_low_for_the_plane_is_said_in_the_warning(self):
        job = make_job(self.folder)
        words = "the sun is lower than 5 degrees: the ground plane is sized for a 5 degree sun, so the far end of his shadow can end where the plane ends"
        job["shadow"] = shadow_pass(self.folder, 3, a_band, ground={"what": "test", "z": 0.0, "how": "test", "contact_share_down": 1.0, "reach": 30.0, "low_sun": True, "low_sun_words": words})
        report, _ = run(job, {**OFF, "shadow": 0.5})
        self.assertTrue(report["shadow"]["ground"]["low_sun"])
        self.assertTrue(any("The sun is lower than 5 degrees" in w for w in report["warnings"]))

    def test_the_gain_comes_before_the_shadow_and_the_order_says_so(self):
        job = make_job(self.folder)
        job["shadow"] = shadow_pass(self.folder, 3, a_band)
        report, _ = run(job, {**self.GAIN, "shadow": 0.5, "matte_floor": 0.1})
        order = report["finish"]["order"]
        self.assertTrue(order[0].startswith("the plate brought to his white"))
        self.assertTrue(order[1].startswith("his shadow laid on the plate"))
        self.assertTrue(order[2].startswith("the soft edge of his matte firmed"))
        self.assertEqual(report["proof"]["levels"], 0)

    def test_a_shadow_asked_without_its_pass_or_a_pass_not_asked_or_of_another_sun_is_refused(self):
        job = make_job(self.folder)
        self.assertIn("the shadow pass was not run", stopped_with(self, job, self.SHADOW))
        job["shadow"] = shadow_pass(self.folder, 3, a_band)
        self.assertIn("the finish asks for no shadow", stopped_with(self, job, OFF))
        self.assertIn("another width of sun", stopped_with(self, job, {**self.SHADOW, "shadow_soft": 8}))
        os.remove(os.path.join(job["shadow"], M.SHADOW_PATTERN % 2))
        self.assertIn("frame 2 is missing", stopped_with(self, job, self.SHADOW))

    def test_left_off_the_frames_are_byte_for_byte_those_of_main_before_these_numbers(self):
        """mask_in_comp.py as it was at 93247b71 (before the five plate numbers), run on the same job: the same bytes."""
        import importlib.util

        try:
            text = subprocess.run(["git", "show", "93247b71:workers/blender/mask_in_comp.py"], cwd=HERE, capture_output=True, text=True, check=True).stdout
        except (OSError, subprocess.CalledProcessError):
            self.skipTest("git or commit 93247b71 is not here (a shallow clone)")
        if "shadow" in text:
            self.skipTest("origin/main already has the plate numbers")
        path = os.path.join(self.folder, "main_mask_in_comp.py")
        with open(path, "w") as fh:
            fh.write(text.replace('HERE = os.path.dirname(os.path.abspath(__file__))', f'HERE = {HERE!r}'))
        spec = importlib.util.spec_from_file_location("main_mask_in_comp", path)
        main = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(main)
        old_keys = ("edge_colour", "edge_tween", "wrap", "grain", "grain_size", "vignette", "matte_floor", "matte_ceiling")
        for name, settings in (("off", OFF), ("chain", CHAIN), ("firmed", {**CHAIN, "matte_floor": 0.15, "matte_ceiling": 0.6})):
            ours, theirs = make_job(os.path.join(self.folder, f"ours-{name}")), make_job(os.path.join(self.folder, f"main-{name}"))
            run(ours, settings)
            with contextlib.redirect_stdout(io.StringIO()):
                main.run(types.SimpleNamespace(settings=json.dumps({k: settings[k] for k in old_keys}), **{k: v for k, v in theirs.items() if k not in ("shadow", "shapes")}))
            for n in (1, 2, 3):
                with open(os.path.join(ours["out"], "frames", M.FRAME_PATTERN % n), "rb") as x, open(os.path.join(theirs["out"], "frames", M.FRAME_PATTERN % n), "rb") as y:
                    self.assertEqual(hashlib.sha256(x.read()).hexdigest(), hashlib.sha256(y.read()).hexdigest(), f"{name}, frame {n}")

    def test_the_numbers_are_held_to_their_bounds(self):
        for key, bad in (("scene_gain_r", 0.1), ("scene_gain_b", 2.5), ("shadow", 0.95), ("shadow_soft", 13)):
            with self.assertRaises(ValueError):
                M.read_settings(json.dumps({**OFF, key: bad}))


def a_shapes_record(shapes, frames=3, width=WIDTH, height=HEIGHT):
    """mask_in_shapes.py's record for `shapes` (as the options give them), with plain counts."""
    said = []
    for sh in shapes:
        a, b = sh.get("frames") or [1, frames]
        count = {"over_half_before": 100, "over_half_after": 80, "changed": 20}
        said.append({"op": sh["op"], "polygon": sh["polygon"], "feather": float(sh.get("feather", 1)), "frames": [a, b], "whole_shot": sh.get("frames") is None,
                     "take_frames": [a, b], "held_beyond": [], "reach_px": 2, "covers_px": 50,
                     "at": {k: {"frame": g, "take_frame": g, **count} for k, g in (("first", a), ("middle", (a + b) // 2), ("last", b))},
                     "changed_most": {"frame": a, "px": 20}, "changed_frames": b - a + 1, "none_changed": False})
    return {"applied": True, "version": 1, "what": "hand-given shapes", "not_tracked": M.SHAPES_NOT_TRACKED, "rule": "rule", "take_size": [width, height], "shapes": said, "take_frames_written": frames, "seconds": 0.1}


class HisMatteShapedByHand(Folder):
    """The composite does not lay the shapes (mask_in_shapes.py did, on his take's frames, before the card pass): it
    holds their record to the job's own options and says it in the report. Its pixels do not depend on it."""

    SHAPES = [{"op": "cut", "polygon": [[0, 280], [180, 280], [180, 400]], "feather": 1, "frames": None}, {"op": "add", "polygon": [[5, 5], [20, 5], [20, 20]], "feather": 0, "frames": [2, 3]}]

    def shaped_job(self, name, record=True, shapes=None):
        shapes = self.SHAPES if shapes is None else shapes
        job = make_job(os.path.join(self.folder, name), inputs={"options": {"frame_map": None, "finish": OFF, "matte_shapes": shapes}})
        if record:
            job["shapes"] = os.path.join(self.folder, name, "shapes_done.json")
            with open(job["shapes"], "w") as fh:
                json.dump(a_shapes_record(shapes), fh)
        return job

    def test_the_record_is_kept_in_the_report_and_said_with_its_limits(self):
        report, said = run(self.shaped_job("kept"), OFF)
        shapes = report["matte"]["shapes"]
        self.assertTrue(shapes["applied"])
        self.assertEqual([s["op"] for s in shapes["shapes"]], ["cut", "add"])
        self.assertEqual(shapes["line"], "his matte was changed by 2 hand-given shapes (1 cut and 1 add) before he was laid over the plate: they are not tracked, his take's colour pixels are not changed, and it is a test until the owner judges it")
        self.assertTrue(report["matte"]["used"].startswith("CHANGED, not as it came: 2 hand-given shapes were (1 cut and 1 add) laid on his take's matte before the card pass; they are not tracked."))
        self.assertEqual(report["finish"]["order"][0], "his matte changed by 2 hand-given shapes (1 cut and 1 add), on his take's frames before the card pass")
        self.assertTrue(report["his_pixels"]["matte"].endswith("; his matte is otherwise used as the shapes leave it"))
        words = " ".join(report["warnings"])
        self.assertIn("Shape 1: a cut of 3 points, feather 1 px, on the whole shot; pixels over alpha 0.5, 100 before and 80 after on the first", words)
        self.assertIn("Shape 2: an add of 3 points, feather 0 px, on guide frames 2 to 3", words)
        self.assertIn("The shapes are not tracked", words)
        self.assertIn("It is a test until the owner judges it.", words)
        self.assertEqual(report["proof"]["levels"], 0)

    def test_a_shape_that_changed_nothing_is_a_warning_not_a_refusal(self):
        job = self.shaped_job("nothing")
        with open(job["shapes"]) as fh:
            record = json.load(fh)
        record["shapes"][1].update(none_changed=True, changed_frames=0, changed_most={"frame": 2, "px": 0})
        with open(job["shapes"], "w") as fh:
            json.dump(record, fh)
        report, _said = run(job, OFF)
        self.assertIn("shape 2 changed no pixel of his matte on any frame it names. Check that its points lie on his take's picture, in its own pixels (x right, y down).", report["warnings"])

    def test_shapes_given_without_their_record_a_record_not_given_or_another_shape_are_refused(self):
        self.assertIn("no record of laying them", stopped_with(self, self.shaped_job("none", record=False), OFF))
        job = make_job(os.path.join(self.folder, "unasked"), inputs={"options": {"frame_map": None, "finish": OFF}})
        job["shapes"] = os.path.join(self.folder, "unasked", "shapes_done.json")
        with open(job["shapes"], "w") as fh:
            json.dump(a_shapes_record(self.SHAPES), fh)
        self.assertIn("not of the shapes the job gave", stopped_with(self, job, OFF))
        other = self.shaped_job("other")
        with open(other["shapes"], "w") as fh:
            json.dump(a_shapes_record([{**self.SHAPES[0], "polygon": [[0, 281], [180, 280], [180, 400]]}, self.SHAPES[1]]), fh)
        self.assertIn("not of the shapes the job gave", stopped_with(self, other, OFF))

    def test_the_written_frames_do_not_depend_on_the_record(self):
        """The record is words: with or without it, the same card pass gives the same bytes."""
        shaped, plain = self.shaped_job("with"), make_job(os.path.join(self.folder, "without"))
        run(shaped, OFF)
        run(plain, OFF)
        for n in (1, 2, 3):
            with open(os.path.join(shaped["out"], "frames", M.FRAME_PATTERN % n), "rb") as x, open(os.path.join(plain["out"], "frames", M.FRAME_PATTERN % n), "rb") as y:
                self.assertEqual(x.read(), y.read(), f"frame {n}")


class NoShapesIsMainAt5ac423a0(Folder):
    def test_with_no_shapes_the_frames_are_byte_for_byte_those_of_main_at_5ac423a0(self):
        """mask_in_comp.py as it was at 5ac423a0 (the ground-plane shadow, before matte shapes), run on the same job with
        every finish this test file knows, the plate numbers and the shadow among them: the same bytes."""
        import importlib.util

        try:
            text = subprocess.run(["git", "show", "5ac423a0:workers/blender/mask_in_comp.py"], cwd=HERE, capture_output=True, text=True, check=True).stdout
        except (OSError, subprocess.CalledProcessError):
            self.skipTest("git or commit 5ac423a0 is not here (a shallow clone)")
        if "matte_shapes" in text or "--shapes" in text:
            self.skipTest("that commit already has matte shapes")
        path = os.path.join(self.folder, "main_5ac423a0_mask_in_comp.py")
        with open(path, "w") as fh:
            fh.write(text.replace('HERE = os.path.dirname(os.path.abspath(__file__))', f'HERE = {HERE!r}'))
        spec = importlib.util.spec_from_file_location("main_5ac423a0_mask_in_comp", path)
        main = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(main)
        cases = (("off", OFF, False), ("chain", CHAIN, False), ("firmed", {**CHAIN, "matte_floor": 0.15, "matte_ceiling": 0.6}, False),
                 ("plate", {**CHAIN, "scene_gain_r": 0.701, "scene_gain_g": 0.724, "scene_gain_b": 0.679, "shadow": 0.72}, True))
        for name, settings, cast in cases:
            ours, theirs = make_job(os.path.join(self.folder, f"ours-{name}")), make_job(os.path.join(self.folder, f"main-{name}"))
            if cast:
                ours["shadow"] = shadow_pass(os.path.join(self.folder, f"ours-{name}"), 3, a_band)
                theirs["shadow"] = shadow_pass(os.path.join(self.folder, f"main-{name}"), 3, a_band)
            run(ours, settings)
            with contextlib.redirect_stdout(io.StringIO()):
                main.run(types.SimpleNamespace(settings=json.dumps({k: v for k, v in settings.items() if k not in SKY_KEYS}), **{k: v for k, v in theirs.items() if k != "shapes"}))
            for n in (1, 2, 3):
                with open(os.path.join(ours["out"], "frames", M.FRAME_PATTERN % n), "rb") as x, open(os.path.join(theirs["out"], "frames", M.FRAME_PATTERN % n), "rb") as y:
                    self.assertEqual(hashlib.sha256(x.read()).hexdigest(), hashlib.sha256(y.read()).hexdigest(), f"{name}, frame {n}")


SKY_BLUE = (0.29, 0.475, 0.706)          # a deep blue sky, about lightness 49, +2, -36 in CIE Lab
SKY_HAZE = (0.748, 0.782, 0.821)         # a pale haze, about lightness 80, -1, -6
SKY_HORIZON = int(HEIGHT * 0.4)
SKY_ON = {**OFF, "sky_r": SKY_HAZE[0], "sky_g": SKY_HAZE[1], "sky_b": SKY_HAZE[2], "sky_amount": 1}


def sky_plate(number, sky=SKY_BLUE, patch=None, drift=0.0):
    """A synthetic plate frame (B G R, 8-bit): a smooth sky with a soft ramp over the top 40%, and under it a stone
    colour with per-pixel light-and-dark noise, which is nowhere near the sky's colour and nowhere smooth.
    `patch` paints a flat block (x0, y0, x1, y1, (r, g, b)) into the ground; `drift` moves the sky's colour a
    little with the frame number."""
    rng = np.random.default_rng(100 + number)
    rgb = np.zeros((HEIGHT, WIDTH, 3), np.float32)
    ramp = np.linspace(-0.03, 0.03, SKY_HORIZON, dtype=np.float32)[:, None, None]
    rgb[:SKY_HORIZON] = np.array(sky, np.float32) + ramp + drift * number
    rgb[SKY_HORIZON:] = np.array([0.55, 0.5, 0.42], np.float32) + (rng.random((HEIGHT - SKY_HORIZON, WIDTH, 1), dtype=np.float32) - 0.5) * 0.5
    if patch is not None:
        x0, y0, x1, y1, colour = patch
        rgb[y0:y1, x0:x1] = np.array(colour, np.float32)
    return cv2.cvtColor((np.clip(rgb, 0, 1) * 255).round().astype(np.uint8), cv2.COLOR_RGB2BGR)


def graded_plate(number):
    """A plate whose sky has its own gradient: deep blue over its upper part (so the sky's middle colour is the deep
    blue), then grading evenly to near white at the horizon, over the same noisy stone ground as sky_plate. Its
    lightness never falls on the way down the sky."""
    bgr = sky_plate(number)
    grade = np.clip(np.linspace(-1.2, 1.0, SKY_HORIZON, dtype=np.float32), 0.0, 1.0)[:, None, None]
    rgb = np.array(SKY_BLUE, np.float32) * (1.0 - grade) + np.array([0.95, 0.96, 0.97], np.float32) * grade
    bgr[:SKY_HORIZON] = cv2.cvtColor((np.broadcast_to(rgb, (SKY_HORIZON, WIDTH, 3)) * 255).round().astype(np.uint8), cv2.COLOR_RGB2BGR)
    return bgr


def rough_plate(number, patch=None):
    """A plate with no sky: per-pixel noise everywhere, so nothing in it is smooth. `patch` paints a flat blue square."""
    bgr = np.random.default_rng(200 + number).integers(0, 256, (HEIGHT, WIDTH, 3), dtype=np.uint8)
    if patch is not None:
        x0, y0, x1, y1 = patch
        bgr[y0:y1, x0:x1] = (np.array(SKY_BLUE[::-1]) * 255).round().astype(np.uint8)
    return bgr


def lab_cv(rgb8):
    """CIE Lab by OpenCV's own conversion, a second opinion on mask_in_comp's."""
    return cv2.cvtColor(rgb8.astype(np.float32) / 255.0, cv2.COLOR_RGB2Lab)


def frame_bytes(job, n):
    with open(os.path.join(job["out"], "frames", M.FRAME_PATTERN % n), "rb") as fh:
        return fh.read()


class ThePlatesSkyToAGivenColour(Folder):
    """sky_r, sky_g, sky_b, sky_amount and sky_reach: a colour key on the PLATE, before the gain, the shadow and him."""

    def test_the_colour_numbers_are_cie_lab_and_come_back_as_they_went(self):
        rgb = np.random.default_rng(5).random((40, 40, 3)).astype(np.float32)
        lab = M.rgb_to_lab(rgb)
        self.assertLessEqual(np.abs(lab - cv2.cvtColor(rgb, cv2.COLOR_RGB2Lab)).max(), 0.5)
        self.assertLessEqual(np.abs(M.lab_to_rgb(lab) - rgb).max(), 1e-4)
        for grey in (0.0, 0.2, 0.5, 1.0):
            L, a, b = M.rgb_to_lab(np.array([grey, grey, grey], np.float32))
            self.assertLessEqual(max(abs(a), abs(b)), 1e-3)
        self.assertAlmostEqual(float(M.rgb_to_lab(np.array([1, 1, 1], np.float32))[0]), 100.0, places=3)

    def test_the_key_is_whole_within_four_tenths_of_the_reach_and_nothing_at_the_reach(self):
        measured = [50.0, 2.0, -36.0]
        # colours at set distances along b, and one that differs in lightness only: lightness counts a quarter, so 40 of it is a distance of 20
        far = [0.0, 10.0, 10.4, 18.2, 26.0, 30.0]
        lab = np.array([[[50.0, 2.0, -36.0 + d] for d in far] + [[90.0, 2.0, -36.0]]], np.float32)
        key = M.sky_key(lab, measured, 26.0, 10)           # 10 wide: the blur is under a twentieth of a pixel and is not run
        self.assertEqual([round(float(v), 4) for v in key[0][:6]], [1.0, 1.0, 1.0, 0.5, 0.0, 0.0])
        t = (26.0 - 20.0) / (26.0 * 0.6)
        self.assertAlmostEqual(float(key[0][6]), t * t * (3 - 2 * t), places=5)
        # the blur is 1.5 px at 1080 wide and scales with the frame
        edge = np.zeros((40, 1080, 3), np.float32) + np.array([50.0, 2.0, 60.0], np.float32)
        edge[:, :540] = measured
        soft = M.sky_key(edge, measured, 26.0, 1080)[20]
        self.assertAlmostEqual(float(soft[539]), 1 - float(soft[540]), places=4)
        self.assertTrue(0.55 < float(soft[539]) < 0.7 and float(soft[533]) > 0.999 and float(soft[546]) < 0.001)

    def test_the_sky_is_brought_to_the_colour_asked_and_the_rest_of_the_plate_is_the_plate(self):
        job = make_job(self.folder, plate_of=sky_plate)
        report, said = run(job, SKY_ON)
        sky = report["sky"]
        self.assertEqual((sky["asked"], sky["applied"], sky["found"]), (True, True, True))
        measured, target = np.array(sky["measured_lab"]), np.array(sky["target_lab"])
        self.assertLessEqual(np.abs(measured - lab_cv(sky_plate(1)[..., ::-1])[:SKY_HORIZON].reshape(-1, 3).mean(axis=0)).max(), 1.0)
        self.assertLessEqual(np.abs(target - np.array([80.0, -1.0, -6.0])).max(), 1.0)
        for n, take in enumerate((1, 2, 3), start=1):
            clear = card_frame(take)[..., 3] == 0
            plate = cv2.cvtColor(sky_plate(n), cv2.COLOR_BGR2RGB)
            got = out_frame(job, n)
            # the ground, two pixels clear of the horizon: the very values that were decoded
            ground = clear.copy()
            ground[:SKY_HORIZON + 2] = False
            self.assertTrue(np.array_equal(got[ground], plate[ground]), f"frame {n}: the ground changed")
            # the sky: each pixel moved by (target - measured) in Lab, by OpenCV's own arithmetic, to within 2 levels
            above = clear.copy()
            above[SKY_HORIZON - 2:] = False
            want = cv2.cvtColor(lab_cv(plate) + (target - measured).astype(np.float32), cv2.COLOR_Lab2RGB) * 255
            self.assertLessEqual(np.abs(got[above].astype(np.float64) - want[above]).max(), 2.0, f"frame {n}: the sky is not the shift asked")
            self.assertLessEqual(np.abs(lab_cv(got)[above].mean(axis=0) - target).max(), 1.0, f"frame {n}: the sky is not at the target")
        # what the report says of it, in numbers and in words
        self.assertEqual(sky["target_rgb"], [SKY_HAZE[0], SKY_HAZE[1], SKY_HAZE[2]])
        self.assertEqual((sky["amount"], sky["reach"]), (1.0, 26.0))
        self.assertEqual((sky["sampled_frames"], sky["sampled_plate_frames"]), ([1, 2, 3], [1, 2, 3]))
        self.assertEqual((sky["least_share"], sky["top_share"]), (0.02, 0.3))
        self.assertGreater(sky["smooth_share"], 0.9)
        touched = sky["touched"]
        self.assertEqual(len(touched["share"]), 3)
        for share in (*touched["share"], *touched["share_full"]):
            self.assertTrue(0.38 <= share <= 0.42, share)
        self.assertEqual(touched["share_at"], {"first": touched["share"][0], "middle": touched["share"][1], "last": touched["share"][2]})
        self.assertEqual(sky["key"]["full_within"], 10.4)
        self.assertEqual(sky["key"]["none_at"], 26.0)
        self.assertEqual(sky["limits"], M.SKY_LIMITS)
        self.assertIn("It does not draw clouds", sky["limits"][0])
        self.assertTrue(sky["what"].startswith("the plate's sky was brought toward the colour asked (red 0.748, green 0.782, blue 0.821; amount 1, reach 26)"))
        self.assertTrue(sky["what"].endswith(M.PLATE_EDGE))
        self.assertTrue(report["finish"]["order"][0].startswith("the plate's sky brought toward red 0.748, green 0.782, blue 0.821 (amount 1, reach 26), a colour key on the plate"))
        self.assertTrue(report["his_pixels"]["plate"].startswith("the plate's sky was brought toward the colour asked (red 0.748, green 0.782, blue 0.821; amount 1, reach 26), a colour shift on the plate and a test until the owner judges it; "))
        self.assertTrue(report["his_pixels"]["plate"].endswith(M.PLATE_EDGE))
        warning = next(w for w in report["warnings"] if w.startswith("the plate's sky was brought toward"))
        for words in ("The plate's own sky measured as lightness ", "the target is lightness ", "The key touched ", "of the plate's pixels on the first frame", "It does not draw clouds", "a test until the owner judges it"):
            self.assertIn(words, warning)
        line = next(l for l in said if l.startswith("MASKIN sky:"))
        self.assertIn("the plate's sky brought toward red 0.748, green 0.782, blue 0.821 (amount 1, reach 26)", line)
        self.assertIn("A colour shift on the plate only, no clouds drawn", line)
        self.assertNotRegex(json.dumps(report["sky"]) + warning + line, r"(?i)redraw|repaint|rebuil|re-creat|recreat|regenerat|approved|verified|\b3D\b")

    def test_his_pixels_are_not_read_or_written_and_the_proof_still_holds_and_is_printed(self):
        # with the outline finish off, every solid pixel of him is his card's, sky or no sky
        on, off = make_job(os.path.join(self.folder, "on"), plate_of=sky_plate), make_job(os.path.join(self.folder, "off"), plate_of=sky_plate)
        plain, _said = run(on, SKY_ON)
        run(off, OFF)
        self.assertEqual((plain["proof"]["levels"], plain["proof"]["has_to_be"]), (0, 0))
        for n, take in enumerate((1, 2, 3), start=1):
            card = card_frame(take)
            solid = card[..., 3] == 65535
            self.assertTrue(np.array_equal(out_frame(on, n)[solid], (card[..., :3][solid] // 257).astype(np.uint8)), f"frame {n}: a solid pixel of him changed")
            self.assertTrue(np.array_equal(out_frame(on, n)[solid], out_frame(off, n)[solid]))
        # with the chain's finish on as well, the proof is taken on the deep core, holds at 0 and is printed
        chained = make_job(os.path.join(self.folder, "chain"), plate_of=sky_plate)
        report, said = run(chained, {**CHAIN, **{k: SKY_ON[k] for k in SKY_KEYS}})
        self.assertTrue(report["sky"]["applied"])
        self.assertEqual((report["proof"]["levels"], report["proof"]["has_to_be"]), (0, 0))
        self.assertGreater(report["proof"]["pixels"], 3 * 1000)
        self.assertTrue(any(l.startswith("MASKIN proof: the written pre-grain frames, read back from disk, differ from the card pass's frames by at most 0 of 255 levels") for l in said))
        # another take over the same plate: the sky is measured and keyed the same, since nothing of him is read for it
        other = make_job(os.path.join(self.folder, "other"), takes=(4, 5, 6), plate_of=sky_plate)
        theirs, _said = run(other, {**CHAIN, **{k: SKY_ON[k] for k in SKY_KEYS}})
        self.assertEqual(theirs["sky"], report["sky"])

    def test_a_plate_with_no_sky_is_left_as_it_is_and_the_job_goes_on_and_says_so(self):
        on, off = make_job(os.path.join(self.folder, "on"), plate_of=rough_plate), make_job(os.path.join(self.folder, "off"), plate_of=rough_plate)
        report, said = run(on, SKY_ON)
        run(off, OFF)
        sky = report["sky"]
        self.assertEqual((sky["asked"], sky["applied"], sky["found"], sky["measured_lab"]), (True, False, False, None))
        self.assertLess(sky["smooth_share"], 0.02)
        self.assertNotIn("touched", sky)
        self.assertRegex(sky["what"], r"^a sky colour was asked for \(red 0\.748, green 0\.782, blue 0\.821\) and the plate has no sky to read: only 0\.\d% of the pixels looked at \(the top 30% of 3 plate frames\) are smooth, and 2% is the least\. Nothing of the plate was changed for it, and the job went on\.$")
        self.assertIn(sky["what"][0].upper() + sky["what"][1:], report["warnings"])
        self.assertTrue(any(l.startswith("MASKIN sky: a sky colour was asked for and the plate has no sky to read") for l in said))
        self.assertFalse(any("sky" in step for step in report["finish"]["order"]))
        self.assertEqual(report["his_pixels"]["plate"], "a sky colour was asked for and the plate has no sky to read: its sky is left as it is; the plate is laid as it was decoded: no gain; no shadow of him is laid on the plate")
        self.assertEqual(report["proof"]["levels"], 0)
        for n in (1, 2, 3):
            self.assertEqual(frame_bytes(on, n), frame_bytes(off, n), f"frame {n}")

    def test_under_two_in_a_hundred_smooth_is_no_sky_and_over_it_is(self):
        # the top 30% of this frame is 96 rows of 180 pixels; the smooth part is taken in by a pixel or two on each side
        small = lambda number: rough_plate(number, patch=(20, 10, 34, 24))           # 14 by 14: well under 2%
        large = lambda number: rough_plate(number, patch=(20, 10, 60, 50))           # 40 by 40: about 7%
        low = lambda number: rough_plate(number, patch=(20, 200, 120, 300))          # a large flat blue area, but not in the top 30%
        got = {}
        for name, plate_of in (("small", small), ("large", large), ("low", low)):
            report, _said = run(make_job(os.path.join(self.folder, name), plate_of=plate_of), SKY_ON)
            got[name] = report["sky"]
        self.assertEqual([got[k]["found"] for k in ("small", "large", "low")], [False, True, False])
        self.assertTrue(got["small"]["smooth_share"] < 0.02 <= got["large"]["smooth_share"])
        self.assertLessEqual(np.abs(np.array(got["large"]["measured_lab"]) - lab_cv(np.array([[np.array(SKY_BLUE) * 255]]).round())[0, 0]).max(), 0.6)

    def test_the_sky_is_measured_once_and_every_frame_gets_the_same_shift(self):
        drifting = lambda number: sky_plate(number, drift=0.004)
        job = make_job(self.folder, takes=(1, 2, 3, 4, 5, 6, 7, 8, 9), plate_of=drifting)
        report, _said = run(job, SKY_ON)
        sky = report["sky"]
        self.assertEqual(sky["sampled_frames"], [1, 3, 5, 7, 9])
        self.assertEqual(M.sky_sample_frames(1), [1])
        self.assertEqual(M.sky_sample_frames(2), [1, 2])
        self.assertEqual(M.sky_sample_frames(144), [1, 36, 72, 108, 144])
        move = np.array(sky["target_lab"]) - np.array(sky["measured_lab"])
        self.assertEqual(sky["shift_lab"], [round(float(v), 2) for v in move])
        moved = []
        for n in range(1, 10):
            above = card_frame(n)[..., 3] == 0
            above[SKY_HORIZON - 2:] = False
            moved.append((lab_cv(out_frame(job, n))[above].mean(axis=0) - lab_cv(cv2.cvtColor(drifting(n), cv2.COLOR_BGR2RGB))[above].mean(axis=0)))
        # the same shift on a frame whose sky is darker and on one whose sky is lighter: the sky's own drift is kept
        self.assertLessEqual(np.abs(np.array(moved) - move).max(), 0.8)
        # held plate frames are read once each
        held = make_job(os.path.join(self.folder, "held"), shown=[2, 2, 4], plate_of=sky_plate)
        self.assertEqual(run(held, SKY_ON)[0]["sky"]["sampled_plate_frames"], [2, 4])

    def test_the_amount_is_a_share_of_the_shift_and_the_reach_is_how_far_the_key_goes(self):
        half = make_job(os.path.join(self.folder, "half"), plate_of=sky_plate)
        report, _said = run(half, {**SKY_ON, "sky_amount": 0.5})
        sky = report["sky"]
        middle = (np.array(sky["measured_lab"]) + np.array(sky["target_lab"])) / 2
        above = card_frame(1)[..., 3] == 0
        above[SKY_HORIZON - 2:] = False
        self.assertLessEqual(np.abs(lab_cv(out_frame(half, 1))[above].mean(axis=0) - middle).max(), 1.0)
        self.assertEqual(sky["shift_lab"], [round(float(v), 2) for v in (np.array(sky["target_lab"]) - np.array(sky["measured_lab"])) * 0.5])
        # a flat block in the ground whose colour is 32 from the sky's own: outside a reach of 26, inside a reach of 45
        block = np.clip(M.lab_to_rgb(np.array([49.3, 2.1, -36.0 + 32.0], np.float32)), 0, 1)
        with_block = lambda number: sky_plate(number, patch=(2, 220, 34, 260, tuple(float(v) for v in block)))
        inner = (slice(224, 256), slice(5, 31))
        narrow, wide = make_job(os.path.join(self.folder, "narrow"), plate_of=with_block), make_job(os.path.join(self.folder, "wide"), plate_of=with_block)
        run(narrow, SKY_ON)
        wide_report, _said = run(wide, {**SKY_ON, "sky_reach": 45})
        plate = cv2.cvtColor(with_block(1), cv2.COLOR_BGR2RGB)
        self.assertTrue(np.array_equal(card_frame(1)[..., 3][inner], np.zeros((32, 26), np.uint16)), "the block has to be clear of the card")
        self.assertTrue(np.array_equal(out_frame(narrow, 1)[inner], plate[inner]))
        self.assertGreater(np.abs(out_frame(wide, 1)[inner].astype(int) - plate[inner].astype(int)).max(), 5)
        self.assertGreater(wide_report["sky"]["touched"]["share"][0], report["sky"]["touched"]["share"][0] + 0.02)

    def test_the_sky_comes_before_the_gain_and_the_order_says_so(self):
        job = make_job(self.folder, plate_of=sky_plate)
        gain = (0.701, 0.724, 0.679)
        report, said = run(job, {**SKY_ON, "scene_gain_r": gain[0], "scene_gain_g": gain[1], "scene_gain_b": gain[2]})
        order = report["finish"]["order"]
        self.assertTrue(order[0].startswith("the plate's sky brought toward"))
        self.assertTrue(order[1].startswith("the plate brought to his white"))
        sky = report["sky"]
        plate = cv2.cvtColor(sky_plate(1), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
        shifted, _key = M.sky_shift(plate, {"measured": sky["measured_lab"], "target": sky["target_lab"], "amount": 1.0, "reach": 26.0})
        want = np.clip(M.srgb(M.lin(shifted) * np.array(gain, np.float32)), 0, 1) * 255
        clear = card_frame(1)[..., 3] == 0
        self.assertLessEqual(np.abs(out_frame(job, 1)[clear].astype(np.float64) - want[clear]).max(), 0.51)
        self.assertEqual(report["proof"]["levels"], 0)
        # the log: the sky's line, then what to know about it (here a large shift), then the gain's line
        self.assertEqual([l.split(":")[0] for l in said if l.startswith(("MASKIN sky", "MASKIN plate"))], ["MASKIN sky", "MASKIN sky", "MASKIN plate"])
        self.assertTrue([l for l in said if l.startswith("MASKIN sky")][1].startswith("MASKIN sky: the sky's shift is large beside the key's falloff ("))

    def test_left_off_nothing_is_measured_and_the_plate_is_the_very_array_that_was_read(self):
        plate = np.random.default_rng(1).random((8, 8, 3)).astype(np.float32)
        out, key = M.sky_shift(plate, None)
        self.assertIs(out, plate)
        self.assertIsNone(key)
        self.assertFalse(M.sky_on(M.read_settings(json.dumps(OFF))))
        # a colour written down with an amount of 0 is off: the three numbers say nothing by themselves
        self.assertFalse(M.sky_on(M.read_settings(json.dumps({**SKY_ON, "sky_amount": 0}))))
        job = make_job(self.folder, plate_of=sky_plate)
        report, said = run(job, OFF)
        self.assertEqual(report["sky"], {"asked": False, "applied": False})
        self.assertFalse(any(l.startswith("MASKIN sky:") for l in said))
        self.assertFalse(any("sky" in w for w in report["warnings"]))
        self.assertEqual(report["his_pixels"]["plate"], "the plate is laid as it was decoded: no gain; no shadow of him is laid on the plate")

    def test_left_off_the_frames_are_byte_for_byte_those_of_main_at_95eac165(self):
        """mask_in_comp.py as it was at 95eac165 (before the sky numbers), run on the same jobs, on a plate of noise
        and on a plate with a sky: with the sky off, and with a sky colour written down at amount 0, the same bytes."""
        import importlib.util

        try:
            text = subprocess.run(["git", "show", "95eac165:workers/blender/mask_in_comp.py"], cwd=HERE, capture_output=True, text=True, check=True).stdout
        except (OSError, subprocess.CalledProcessError):
            self.skipTest("git or commit 95eac165 is not here (a shallow clone)")
        if "sky_amount" in text:
            self.skipTest("that commit already has the sky numbers")
        path = os.path.join(self.folder, "main_95eac165_mask_in_comp.py")
        with open(path, "w") as fh:
            fh.write(text.replace('HERE = os.path.dirname(os.path.abspath(__file__))', f'HERE = {HERE!r}'))
        spec = importlib.util.spec_from_file_location("main_95eac165_mask_in_comp", path)
        main = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(main)
        written_down = {"sky_r": SKY_HAZE[0], "sky_g": SKY_HAZE[1], "sky_b": SKY_HAZE[2], "sky_amount": 0, "sky_reach": 40}
        cases = (("off", OFF, False), ("chain", CHAIN, False), ("firmed", {**CHAIN, "matte_floor": 0.15, "matte_ceiling": 0.6}, False),
                 ("plate", {**CHAIN, "scene_gain_r": 0.701, "scene_gain_g": 0.724, "scene_gain_b": 0.679, "shadow": 0.72}, True),
                 ("written-down", {**CHAIN, **written_down}, False))
        for plate_name, plate_of in (("noise", None), ("sky", sky_plate)):
            for name, settings, cast in cases:
                ours, theirs = (make_job(os.path.join(self.folder, f"{who}-{plate_name}-{name}"), plate_of=plate_of) for who in ("ours", "main"))
                if cast:
                    ours["shadow"] = shadow_pass(os.path.join(self.folder, f"ours-{plate_name}-{name}"), 3, a_band)
                    theirs["shadow"] = shadow_pass(os.path.join(self.folder, f"main-{plate_name}-{name}"), 3, a_band)
                run(ours, settings)
                with contextlib.redirect_stdout(io.StringIO()):
                    main.run(types.SimpleNamespace(settings=json.dumps({k: v for k, v in settings.items() if k not in SKY_KEYS}), **theirs))
                for n in (1, 2, 3):
                    self.assertEqual(hashlib.sha256(frame_bytes(ours, n)).hexdigest(), hashlib.sha256(frame_bytes(theirs, n)).hexdigest(), f"{plate_name}, {name}, frame {n}")

    def test_a_sky_with_its_own_gradient_can_show_a_band_and_the_report_warns_of_it(self):
        job = make_job(os.path.join(self.folder, "graded"), plate_of=graded_plate)
        report, said = run(job, SKY_ON)
        sky = report["sky"]
        self.assertTrue(sky["applied"])
        # the fault is real: down the plate's sky the lightness only rises, and in the written frame it falls back
        # where the sky grades out of the reach (a column clear of the card)
        self.assertTrue(np.array_equal(card_frame(1)[:SKY_HORIZON, 5:30, 3], np.zeros((SKY_HORIZON, 25), np.uint16)), "the column has to be clear of the card")
        before = lab_cv(cv2.cvtColor(graded_plate(1), cv2.COLOR_BGR2RGB))[:SKY_HORIZON, 5:30, 0].mean(axis=1)
        after = lab_cv(out_frame(job, 1))[:SKY_HORIZON, 5:30, 0].mean(axis=1)
        self.assertGreaterEqual(np.diff(before).min(), -0.5)
        self.assertLess((after - np.maximum.accumulate(after)).min(), -8.0, "the test plate no longer shows the band")
        # so the limits say it, and the report warns: from its own numbers, 1.5 x shift / (0.6 x reach) over 1
        self.assertIn("Where the sky grades out of the reach a band can show, and with a large shift its tones can reverse there. Look at the sky from top to horizon.", sky["limits"][2])
        far, width, ratio = M.sky_band(sky["shift_lab"], sky["reach"])
        self.assertAlmostEqual(width, 15.6)
        self.assertAlmostEqual(far, float(np.sqrt(sky["shift_lab"][1] ** 2 + sky["shift_lab"][2] ** 2 + 0.25 * sky["shift_lab"][0] ** 2)))
        self.assertGreater(ratio, 1.0)
        warning = next(w for w in report["warnings"] if w.startswith("the sky's shift is large beside the key's falloff"))
        self.assertRegex(warning, r"^the sky's shift is large beside the key's falloff: the keyed colour moves \d+\.\d \(in the key's own colour distance, the amount included\) while the key falls from whole to nothing over 15\.6, "
                                  r"\d+\.\d times the most that keeps the sky's tones in order\. Where the sky grades out of the reach, toward a horizon or a cloud, its tones can reverse and a band can show: look at the sky from top to horizon\. "
                                  r"A smaller sky_amount makes it gentler; so does a wider sky_reach, which takes in more of the plate\.$")
        self.assertTrue(any(l.startswith("MASKIN sky: the sky's shift is large beside the key's falloff (") and l.endswith("Look at the sky from top to horizon") for l in said))
        # a warning, not a stop: the frames were written and the proof holds
        self.assertEqual(report["proof"]["levels"], 0)
        self.assertEqual(len(sky["touched"]["share"]), 3)
        # a flat sky moved a little: no band is warned of, in the report or in the log
        near = tuple(float(v) for v in np.clip(M.lab_to_rgb(M.rgb_to_lab(np.array(SKY_BLUE, np.float32)) + np.array([4.0, -1.0, 5.0], np.float32)), 0, 1))
        calm, calm_said = run(make_job(os.path.join(self.folder, "calm"), plate_of=sky_plate), {**OFF, "sky_r": near[0], "sky_g": near[1], "sky_b": near[2], "sky_amount": 1})
        self.assertTrue(calm["sky"]["applied"])
        self.assertLess(M.sky_band(calm["sky"]["shift_lab"], calm["sky"]["reach"])[2], 1.0)
        self.assertFalse(any("shift is large" in w for w in calm["warnings"]))
        self.assertFalse(any("shift is large" in l for l in calm_said))
        # the same large shift at half the amount is half as steep, and a wider reach is gentler
        self.assertAlmostEqual(M.sky_band([v * 0.5 for v in sky["shift_lab"]], 26.0)[2], ratio / 2)
        self.assertLess(M.sky_band(sky["shift_lab"], 60.0)[2], ratio)
        # the line itself: over 1 warns, at 1 or under does not
        at = {"applied": True, "measured_lab": [50.0, 0.0, -40.0], "reach": 26.0}
        self.assertEqual(M.sky_cautions({**at, "shift_lab": [0.0, 0.0, 10.3]}), [])
        self.assertEqual(len(M.sky_cautions({**at, "shift_lab": [0.0, 0.0, 10.5]})), 1)
        self.assertEqual(M.sky_cautions({"applied": False}), [])

    def test_a_pale_sky_takes_in_pale_stone_and_white_cloth_and_the_report_warns_of_it(self):
        # two flat blocks in the ground, clear of the card: pale stone and white cloth
        blocks = lambda sky: (lambda number: cv2.rectangle(sky_plate(number, sky=sky, patch=(2, 180, 34, 215, (0.80, 0.78, 0.74))), (2, 230), (33, 264), (235, 235, 235), -1))
        stone, cloth = (slice(184, 211), slice(5, 31)), (slice(234, 261), slice(5, 31))
        target = {"sky_r": 0.55, "sky_g": 0.68, "sky_b": 0.86, "sky_amount": 1}
        for where in (stone, cloth):
            self.assertTrue(np.array_equal(card_frame(1)[..., 3][where], np.zeros((27, 26), np.uint16)), "the blocks have to be clear of the card")
        # a pale haze sky at the resting reach: both blocks are within the reach and move with the sky, and the report warns
        pale_job = make_job(os.path.join(self.folder, "pale"), plate_of=blocks(SKY_HAZE))
        pale, pale_said = run(pale_job, {**OFF, **target})
        before = cv2.cvtColor(blocks(SKY_HAZE)(1), cv2.COLOR_BGR2RGB)
        self.assertTrue(pale["sky"]["applied"])
        self.assertLess(M.sky_chroma(pale["sky"]["measured_lab"]), 26.0)
        for where in (stone, cloth):
            self.assertGreater(np.abs(out_frame(pale_job, 1)[where].astype(int) - before[where].astype(int)).max(), 10)
        warning = next(w for w in pale["warnings"] if w.startswith("the plate's sky is pale"))
        self.assertRegex(warning, r"^the plate's sky is pale \(its colour is \d+\.\d from grey, and the reach is 26\): stone, white cloth and cloud of about its lightness are within the reach and were shifted with it\. Look at the stills\.$")
        self.assertTrue(any(l.startswith("MASKIN sky: the plate's sky is pale (") for l in pale_said))
        self.assertIn("With a pale or grey sky, pale stone, white cloth and cloud are within the reach and move with it.", pale["sky"]["limits"][1])
        self.assertEqual(pale["proof"]["levels"], 0)
        # a deep blue sky at the same reach: the same blocks are the very values that were decoded, and nothing is said of a pale sky
        blue_job = make_job(os.path.join(self.folder, "blue"), plate_of=blocks(SKY_BLUE))
        blue, blue_said = run(blue_job, {**OFF, **target})
        before = cv2.cvtColor(blocks(SKY_BLUE)(1), cv2.COLOR_BGR2RGB)
        self.assertGreaterEqual(M.sky_chroma(blue["sky"]["measured_lab"]), 26.0)
        for where in (stone, cloth):
            self.assertTrue(np.array_equal(out_frame(blue_job, 1)[where], before[where]))
        self.assertFalse(any("is pale" in w for w in blue["warnings"]))
        self.assertFalse(any("is pale" in l for l in blue_said))
        # the line is the reach itself
        at = {"applied": True, "shift_lab": [1.0, 0.0, 1.0], "reach": 26.0}
        self.assertEqual(M.sky_cautions({**at, "measured_lab": [80.0, 0.0, -26.0]}), [])
        self.assertEqual(len(M.sky_cautions({**at, "measured_lab": [80.0, 0.0, -25.9]})), 1)
        self.assertEqual(M.sky_cautions({**at, "reach": 8.0, "measured_lab": [80.0, -1.0, -8.5]}), [])

    def test_whether_the_plate_has_a_sky_is_decided_on_the_share_the_report_gives(self):
        # 4,999 smooth pixels of 250,000 is 0.019996: the report gives 0.02, and on that number the plate has a sky.
        # The edge function reads the report's share, so the two cannot disagree at the line.
        def measure(count):
            smooth = np.zeros((500, 500), bool)
            smooth.reshape(-1)[:count] = True
            with mock.patch.object(M, "read_plate", return_value=np.full((1000, 500, 3), 0.5, np.float32)), mock.patch.object(M, "sky_smooth_top", return_value=smooth):
                return M.measure_sky(self.folder, [1], 500, 1000)
        at = measure(4999)
        self.assertEqual((at["smooth_share"], at["found"]), (0.02, True))
        self.assertIsNotNone(at["measured_lab"])
        under = measure(4998)
        self.assertEqual((under["smooth_share"], under["found"], under["measured_lab"]), (0.01999, False, None))
        self.assertEqual((measure(5000)["smooth_share"], measure(5000)["found"]), (0.02, True))
        for got in (at, under):
            self.assertEqual(got["found"], got["smooth_share"] >= got["least_share"])

    def test_the_numbers_are_held_to_their_bounds_and_none_may_be_left_out(self):
        for key, bad in (("sky_r", -0.01), ("sky_g", 1.01), ("sky_b", 2), ("sky_amount", 1.2), ("sky_amount", -0.1), ("sky_reach", 7.9), ("sky_reach", 61), ("sky_reach", True)):
            with self.assertRaises(ValueError, msg=f"{key} {bad}"):
                M.read_settings(json.dumps({**OFF, key: bad}))
        for key in SKY_KEYS:
            self.assertIn(f"the finish is missing: {key}", stopped_with(self, make_job(os.path.join(self.folder, key)), {k: v for k, v in OFF.items() if k != key}))
        self.assertEqual(M.read_settings(json.dumps({**OFF, "sky_reach": 8, "sky_amount": 1}))["sky_reach"], 8.0)
        self.assertEqual({k: M.SETTINGS[k] for k in SKY_KEYS}, {"sky_r": (0.0, 1.0), "sky_g": (0.0, 1.0), "sky_b": (0.0, 1.0), "sky_amount": (0.0, 1.0), "sky_reach": (8.0, 60.0)})


if __name__ == "__main__":
    unittest.main()
