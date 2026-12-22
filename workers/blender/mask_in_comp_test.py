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
SKY_OFF = {"sky_r": 0, "sky_g": 0, "sky_b": 0, "sky_amount": 0, "sky_reach": 26, "contact": 0, "shadow_base": 0}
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
    return {"card": card, "plate": plate, "conform": conform, "out": os.path.join(folder, "out"), "inputs": inputs_file, "ffmpeg": FFMPEG or "ffmpeg", "shadow": "", "shapes": "", "relight": "", "match": ""}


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
        old = {k: v for k, v in OFF.items() if k not in ("scene_gain_r", "scene_gain_g", "scene_gain_b", "shadow", "shadow_soft", *SKY_KEYS, "contact", "shadow_base")}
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
                main.run(types.SimpleNamespace(settings=json.dumps({k: v for k, v in settings.items() if k not in (*SKY_KEYS, "contact", "shadow_base")}), **{k: v for k, v in theirs.items() if k != "shapes"}))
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
                    main.run(types.SimpleNamespace(settings=json.dumps({k: v for k, v in settings.items() if k not in (*SKY_KEYS, "contact", "shadow_base")}), **theirs))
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


def lifted(rows=40):
    """A card edit: his matte cleared over the last `rows` rows, so his lower outline is in the picture."""
    def edit(rgba):
        rgba[-rows:, :, 3] = 0
    return edit


class AContactShadowUnderHim(Folder):
    """contact: a soft dark band on the PLATE directly under the lower outline of his matte. An outline rule."""

    def block(self, bottom=200):
        alpha = np.zeros((HEIGHT, WIDTH), np.float32)
        alpha[60:bottom, 40:140] = 1.0
        return alpha

    def test_the_band_is_whole_at_his_lower_outline_and_gone_within_a_share_of_his_width(self):
        band, reach = M.contact_band(self.block())
        self.assertEqual(reach, 6)                                       # 0.06 of his 100 pixels of width
        self.assertGreater(float(band[200, 60:120].min()), 0.95)         # the row right under his outline: whole
        self.assertTrue(np.all(np.diff(band[200:212, 90]) <= 1e-6))      # it only falls going down
        self.assertTrue(0.3 < float(band[203, 90]) < 0.7)                # half way down the reach, about half
        self.assertEqual(float(band[200 + reach + 4:, :].max()), 0.0)    # gone a little past the reach (the reach and its soft edge)
        self.assertEqual(float(band[:199 - reach - 4].max()), 0.0)       # and nothing higher than the reach above his outline, under him
        self.assertEqual(float(band[:, :30].max()), 0.0)                 # nothing beside him
        self.assertEqual((M.CONTACT_LOW, M.CONTACT_REACH, M.CONTACT_LEAST), (0.12, 0.06, 2))

    def test_it_follows_a_slanted_outline(self):
        alpha = self.block()
        for x in range(40, 140):
            alpha[200:200 + (x - 40) // 10, x] = 1.0                     # his lower edge drops 1 px every 10 columns
        band, _reach = M.contact_band(alpha)
        left, right = int(np.argmax(band[:, 45])), int(np.argmax(band[:, 135]))
        self.assertTrue(8 <= right - left <= 10)                         # the band's strongest row drops with it

    def test_what_hangs_high_and_what_leaves_the_frame_get_no_band(self):
        alpha = self.block()
        alpha[80:120, 140:170] = 1.0                                     # an arm held out, well above his lowest fifth
        band, _reach = M.contact_band(alpha)
        self.assertEqual(float(band[:, 145:].max()), 0.0)
        to_the_edge = self.block(bottom=HEIGHT)                          # he leaves the picture at the bottom
        self.assertEqual(M.contact_band(to_the_edge), (None, 6))
        self.assertEqual(M.contact_band(np.zeros((HEIGHT, WIDTH), np.float32)), (None, 0))

    def test_it_darkens_the_plate_under_him_in_linear_light_never_him_and_the_proof_holds(self):
        off, on = (make_job(os.path.join(self.folder, name), edit=lifted()) for name in ("off", "on"))
        report_off, _said = run(off, OFF)
        report, said = run(on, {**OFF, "contact": 0.6})
        self.assertEqual(report["proof"]["levels"], 0)
        self.assertEqual(report_off["contact"], {"asked": False, "applied": False, "strength": 0.0})
        record = report["contact"]
        self.assertTrue(record["applied"])
        self.assertEqual((record["strength"], record["frames"], record["reach_px"]), (0.6, 3, {"least": 6, "most": 6}))
        self.assertEqual(record["limits"], M.CONTACT_LIMITS)
        row = HEIGHT - 40                                                # the first clear row under his body
        for n in (1, 2, 3):
            a, b = out_frame(off, n).astype(np.float32) / 255, out_frame(on, n).astype(np.float32) / 255
            under = (slice(row, row + 1), slice(60, 120))
            kept = M.lin(b[under]).mean() / M.lin(a[under]).mean()
            self.assertAlmostEqual(float(kept), 1 - 0.6 * 0.95, delta=0.06)                  # whole at the outline: it keeps about 0.4 of its light
            self.assertTrue(np.array_equal(out_frame(off, n)[:row - 8], out_frame(on, n)[:row - 8]))      # him and the plate above: the same bytes
            self.assertTrue(np.array_equal(out_frame(off, n)[row + 12:], out_frame(on, n)[row + 12:]))    # and the plate past the reach
        self.assertIn("a contact shadow was laid on the plate under his lower outline (contact 0.6), a test until the owner judges it", report["his_pixels"]["plate"])
        self.assertIn("a contact shadow under his lower outline (contact 0.6), on the plate", report["finish"]["order"])
        self.assertEqual(sum(1 for line in said if line.startswith("MASKIN contact: ")), 1)
        self.assertTrue(any("Its limits: (1) it is an outline rule" in w for w in report["warnings"]))

    def test_it_comes_after_his_shadow_and_works_without_one(self):
        job = make_job(os.path.join(self.folder, "both"), edit=lifted())
        job["shadow"] = shadow_pass(os.path.join(self.folder, "both"), 3, a_band)
        report, _said = run(job, {**OFF, "shadow": 0.5, "contact": 0.4})
        order = report["finish"]["order"]
        self.assertLess(order.index("his shadow laid on the plate (shadow 0.5, the sun 4 degrees wide), in linear light"), order.index("a contact shadow under his lower outline (contact 0.4), on the plate"))
        self.assertEqual(report["proof"]["levels"], 0)

    def test_asked_where_he_leaves_the_picture_nothing_is_changed_and_it_says_so(self):
        off, on = (make_job(os.path.join(self.folder, name)) for name in ("off", "on"))     # the fixture's body runs off the bottom
        run(off, OFF)
        report, _said = run(on, {**OFF, "contact": 0.8})
        self.assertEqual((report["contact"]["asked"], report["contact"]["applied"], report["contact"]["frames"]), (True, False, 0))
        self.assertIn("his lower outline is on no frame", report["contact"]["what"])
        for n in (1, 2, 3):
            self.assertEqual(frame_bytes(off, n), frame_bytes(on, n))

    def test_the_number_is_held_to_its_bounds_and_may_not_be_left_out(self):
        for bad in (-0.1, 1.01, True):
            with self.assertRaises(ValueError):
                M.read_settings(json.dumps({**OFF, "contact": bad}))
        self.assertIn("the finish is missing: contact", stopped_with(self, make_job(os.path.join(self.folder, "none")), {k: v for k, v in OFF.items() if k != "contact"}))


def slanted(rows=40, rise=16):
    """A card edit: his matte cleared under a slanted line, so his lower outline is in the picture and is not
    level: it ends `rows` above the picture's last row at his right end (column 139) and `rise` rows higher at his
    left end (column 40)."""
    def edit(rgba):
        for x in range(WIDTH):
            rgba[slanted_cut(x, rows, rise):, x, 3] = 0
    return edit


def slanted_cut(x, rows=40, rise=16):
    """The first clear row under his slanted base in column `x`."""
    return HEIGHT - rows - int(round(rise * (139 - min(max(x, 40), 139)) / 99))


def under_him(n):
    """A shadow factor that starts on the row under the lowest point of the slanted base (row 280) and keeps a
    quarter of the light: what one flat plane at his lowest row gives with the sun behind him."""
    factor = np.ones((HEIGHT, WIDTH), np.float32)
    factor[HEIGHT - 40:HEIGHT - 10, 10:170] = 0.25
    return factor


class HisShadowCarriedUpToHisBase(Folder):
    """shadow_base: where his base is not level in his take, his shadow (on one flat plane at his lowest row) is
    carried up to it, column by column, on the factor. Off at 0."""

    def figure(self, rise=20, bottom=200):
        """A block from row 60, columns 40 to 139, whose lower outline ends on `bottom` at its right end and
        `rise` rows higher at its left end. Returns (alpha, the last row of his matte in each column)."""
        alpha = np.zeros((HEIGHT, WIDTH), np.float32)
        last = np.zeros(WIDTH, int)
        for x in range(40, 140):
            last[x] = bottom - int(round(rise * (139 - x) / 99))
            alpha[60:last[x] + 1, x] = 1.0
        return alpha, last

    def plane(self, top=201, keeps=0.25):
        factor = np.ones((HEIGHT, WIDTH), np.float32)
        factor[top:260, 20:160] = keeps
        return factor

    def test_a_level_base_whose_shadow_meets_it_is_given_back_as_it_was(self):
        alpha, _last = self.figure(rise=0)
        factor = self.plane()
        self.assertEqual(M.base_fill(factor, alpha, 0.25)[1:], (0, 0, 25, 0, 0))
        self.assertIs(M.base_fill(factor, alpha, 0.25)[0], factor)                 # the very array: nothing was done
        # one soft row at the start of his shadow: that row is given his shadow's level, and nothing else changes
        soft = self.plane()
        soft[201, 20:160] = 0.8
        filled, rows, pixels, most, beyond, _higher = M.base_fill(soft, alpha, 0.25)
        self.assertEqual((rows, most, beyond), (1, 25, 0))
        changed = np.argwhere(filled != soft)
        self.assertEqual((int(changed[:, 0].min()), int(changed[:, 0].max()), int(changed[:, 1].min()), int(changed[:, 1].max())), (201, 201, 40, 139))
        self.assertAlmostEqual(float(filled[201, 90]), 0.25, places=6)
        self.assertLessEqual(pixels, 100)

    def test_a_base_that_is_not_level_has_his_shadow_carried_up_to_it_in_every_column(self):
        alpha, last = self.figure(rise=20)                                         # his left end ends 20 rows above his lowest row
        factor = self.plane()                                                      # his shadow starts under his lowest row, all the way across
        lit = [int((factor[last[x] + 1:201, x] > 0.5).sum()) for x in (40, 60, 90, 120, 139)]
        self.assertEqual(lit, [20, 16, 10, 4, 0])                                  # the strip of lit floor between his base and his shadow
        filled, rows, pixels, most, beyond, _higher = M.base_fill(factor, alpha, 0.25)
        self.assertEqual((rows, most, beyond), (20, 25, 0))                        # 0.25 of his 100 columns
        for x in range(42, 139):                                                   # (the two end columns are eased in)
            self.assertTrue(np.allclose(filled[last[x] + 1:201, x], 0.25, atol=1e-6), f"column {x}")
        self.assertTrue(0.25 < float(filled[190, 40]) < 1.0)                       # his end column: eased, not a wall
        # nothing inside his matte, nothing above his base, nothing beside him and nothing under where his shadow starts
        same = filled == factor
        self.assertTrue(same[alpha >= 0.5].all())
        for x in range(40, 140):
            self.assertTrue(same[:last[x] + 1, x].all(), f"column {x}")
        self.assertTrue(same[:, :40].all() and same[:, 140:].all() and same[201:].all())
        self.assertTrue(np.all(filled <= factor))                                  # nothing is made lighter
        self.assertGreaterEqual(float(filled.min()), 0.25 - 1e-6)                  # and nothing darker than his shadow is
        strip = sum(200 - last[x] for x in range(40, 140))
        self.assertTrue(0.97 * strip <= pixels <= strip, (pixels, strip))

    def test_light_between_an_arm_and_his_body_and_under_an_elbow_stays_lit(self):
        alpha, last = self.figure(rise=20)
        alpha[150:170, 80:100] = 0.0                                               # light between an arm and his body
        alpha[172:178, 60:70] = 0.0                                                # and a gap six rows above his base
        alpha[100:120, 140:170] = 1.0                                              # an elbow held out, 80 rows above his lowest row
        factor = self.plane()
        factor[125:140, 140:170] = 0.25                                            # a shadow that starts five rows under the elbow
        filled, rows, _pixels, most, _beyond, higher = M.base_fill(factor, alpha, 0.25)
        self.assertEqual((rows, most), (20, 32))                                   # 0.25 of his 130 columns, the elbow counted
        self.assertEqual(higher, 30)                                               # the elbow's columns, over a shadow: counted as outline left out, never filled
        self.assertTrue(np.array_equal(filled[:181], factor[:181]))                # nothing above the highest point of his base
        self.assertTrue(np.array_equal(filled[:, 140:], factor[:, 140:]))          # nothing in the elbow's columns: the floor under it stays lit
        self.assertEqual(float(filled[120:125, 140:170].min()), 1.0)
        self.assertEqual(float(filled[150:170, 80:100].min()), 1.0)
        self.assertEqual(float(filled[172:178, 60:70].min()), 1.0)
        self.assertTrue(np.allclose(filled[last[65] + 1:201, 65], 0.25, atol=1e-6))  # and under that gap's column his base is still met

    def test_it_carries_no_further_than_the_share_of_his_width(self):
        alpha, last = self.figure(rise=20)
        filled, rows, _pixels, most, beyond, higher = M.base_fill(self.plane(), alpha, 0.1)
        self.assertEqual((most, beyond), (10, 0))
        self.assertLessEqual(rows, 10)
        factor = self.plane()
        left = [x for x in range(40, 140) if 200 - last[x] > 10]                   # his base there ends more than the most rows above his lowest row
        for x in left:
            self.assertTrue(np.array_equal(filled[:, x], factor[:, x]), f"column {x}")      # not taken for his base: lit floor is left there
        self.assertEqual((len(left), higher), (48, 48))                             # and every one of them is counted, since his shadow starts under it
        self.assertTrue(np.allclose(filled[last[120] + 1:201, 120], 0.25, atol=1e-6))
        # a level base whose shadow starts 15 rows under it, with 10 the most: nothing is carried, and the columns are counted
        level, _last = self.figure(rise=0)
        far = self.plane(top=216)
        got = M.base_fill(far, level, 0.1)
        self.assertIs(got[0], far)
        self.assertEqual(got[1:], (0, 0, 10, 100, 0))
        self.assertEqual((M.base_fill(far, level, 0.2)[1], M.base_fill(far, level, 0.2)[3:]), (15, (20, 0, 0)))      # with 20 the most, all 15 rows are carried

    def test_his_own_side_coming_down_to_the_floor_is_not_his_base(self):
        alpha = np.zeros((HEIGHT, WIDTH), np.float32)
        for x in range(40, 140):
            alpha[60:201 - 5 * max(0, 59 - x), x] = 1.0                            # his left side comes down 5 rows a column to his base
        factor = self.plane()
        self.assertIs(M.base_fill(factor, alpha, 0.25)[0], factor)                 # columns 55 to 58 end within 25 rows of his lowest row, and are his side
        self.assertEqual(M.BASE_STEEP, 1.0)

    def test_with_the_sun_in_front_of_him_or_no_shadow_or_nobody_nothing_is_changed(self):
        alpha, _last = self.figure(rise=20)
        behind = np.ones((HEIGHT, WIDTH), np.float32)
        behind[100:181, 0:40] = 0.25                                               # his shadow falls away from the camera: none under his base
        self.assertIs(M.base_fill(behind, alpha, 0.25)[0], behind)
        lit = np.ones((HEIGHT, WIDTH), np.float32)
        self.assertEqual(M.base_fill(lit, alpha, 0.25)[1:], (0, 0, 25, 0, 0))
        self.assertEqual(M.base_fill(self.plane(), np.zeros((HEIGHT, WIDTH), np.float32), 0.25)[1:], (0, 0, 0, 0, 0))
        to_the_edge = np.zeros((HEIGHT, WIDTH), np.float32)
        to_the_edge[60:, 40:140] = 1.0                                             # he leaves the picture at the bottom: no base in it
        self.assertEqual(M.base_fill(self.plane(), to_the_edge, 0.25)[1:], (0, 0, 25, 0, 0))

    def test_in_a_render_the_floor_between_his_base_and_his_shadow_darkens_never_him_and_the_proof_holds(self):
        off, on = (make_job(os.path.join(self.folder, name), edit=slanted()) for name in ("off", "on"))
        for job, name in ((off, "off"), (on, "on")):
            job["shadow"] = shadow_pass(os.path.join(self.folder, name), 3, under_him)
        report_off, said_off = run(off, {**OFF, "shadow": 0.6})
        report, said = run(on, {**OFF, "shadow": 0.6, "shadow_base": 0.25})
        self.assertNotIn("base", report_off["shadow"])
        self.assertFalse(any(line.startswith("MASKIN shadow base") for line in said_off))
        self.assertEqual((report["proof"]["levels"], report_off["proof"]["levels"]), (0, 0))
        record = report["shadow"]["base"]
        self.assertEqual((record["asked"], record["applied"], record["share"], record["frames"], record["frames_list"]), (True, True, 0.25, 3, [[1, 3]]))
        self.assertEqual((record["rows"], record["rows_most"], record["rows_most_frame"], record["rows_allowed"]["least"], record["rows_allowed"]["most"]), ([16, 16, 16], 16, 1, 25, 25))
        self.assertEqual(record["beyond"]["columns"], [0, 0, 0])
        self.assertEqual(record["px_most"], max(record["px"]))
        strip = sum(HEIGHT - 40 - slanted_cut(x) for x in range(40, 140))
        self.assertTrue(0.95 * strip <= record["px"][0] <= strip, (record["px"], strip))
        self.assertEqual(record["limits"], M.BASE_LIMITS)
        self.assertEqual((record["higher"]["columns"], record["higher"]["frames"], record["gaps"]["frames"], record["gaps"]["frames_list"]), ([0, 0, 0], 0, 0, []))
        self.assertIn("At the most 16 rows in one column (on frame 1, where the most allowed was 25 rows: 25% of his shown width, the width of his whole matte on that frame, arms included)", record["what"])
        self.assertIn("the floor between the two was given the darkest level his shadow reaches under it before it next lightens", record["what"])
        self.assertIn("the factor is changed at no pixel where his matte is 0.5 or more. It changes the plate.", record["what"])
        self.assertNotIn("no pixel inside his matte", json.dumps(report))
        self.assertGreater(report["shadow"]["in_shadow"]["px"][0], report_off["shadow"]["in_shadow"]["px"][0])     # counted as it was laid
        for n in (1, 2, 3):
            a, b = out_frame(off, n), out_frame(on, n)
            card = card_frame(n, edit=slanted())
            self.assertTrue(np.array_equal(a[card[..., 3] == 65535], b[card[..., 3] == 65535]), f"frame {n}: a solid pixel of him changed")
            self.assertTrue(np.array_equal(a[:HEIGHT - 56], b[:HEIGHT - 56]))                 # above the highest point of his base: the same bytes
            self.assertTrue(np.array_equal(a[HEIGHT - 40:], b[HEIGHT - 40:]))                 # from where his shadow starts down: the same bytes
            self.assertTrue(np.array_equal(a[:, :40], b[:, :40]) and np.array_equal(a[:, 140:], b[:, 140:]))      # and beside him
            x, y = 60, HEIGHT - 45                                                            # floor between his base and his shadow
            self.assertGreaterEqual(y, slanted_cut(x))
            kept = M.lin(b[y, x].astype(np.float32) / 255).mean() / M.lin(a[y, x].astype(np.float32) / 255).mean()
            self.assertAlmostEqual(float(kept), 1 - 0.6 * 0.75, delta=0.03)                   # as dark as his shadow is where it starts
        self.assertIn("his shadow was carried up to his base where his base is not level in his take (shadow_base 0.25), a test until the owner judges it", report["his_pixels"]["plate"])
        self.assertNotIn("carried up", report_off["his_pixels"]["plate"])
        order = report["finish"]["order"]
        self.assertLess(order.index("his shadow carried up to his base (shadow_base 0.25), on its factor"), order.index("his shadow laid on the plate (shadow 0.6, the sun 4 degrees wide), in linear light"))
        self.assertEqual(sum(1 for line in said if line.startswith("MASKIN shadow base: ")), 1)
        self.assertTrue(any("carried up to his base (shadow_base 0.25), on 3 of 3 frames" in w and "Its limits: (1) it is a rule in the picture" in w for w in report["warnings"]))

    def test_a_share_too_small_for_his_base_says_how_many_columns_were_left(self):
        job = make_job(self.folder, edit=slanted())
        job["shadow"] = shadow_pass(self.folder, 3, lambda n: np.where(np.arange(HEIGHT)[:, None] >= HEIGHT - 30, np.float32(0.25), np.float32(1.0)) * np.ones((HEIGHT, WIDTH), np.float32))
        report, _said = run(job, {**OFF, "shadow": 0.6, "shadow_base": 0.12})                 # 12 rows the most; his shadow starts 10 rows under his lowest point
        record = report["shadow"]["base"]
        self.assertTrue(record["applied"])
        self.assertEqual(record["rows_allowed"]["most"], 12)
        self.assertGreater(record["beyond"]["columns"][0], 0)
        self.assertEqual(record["beyond"]["frames"], 3)
        self.assertTrue(any("his shadow starts further under part of his base than the most rows" in w and "a larger shadow_base carries further" in w for w in report["warnings"]))

    def test_asked_with_no_shadow_or_with_nothing_to_carry_nothing_is_changed_and_it_says_so(self):
        off, on, met = (make_job(os.path.join(self.folder, name), edit=slanted()) for name in ("off", "on", "met"))
        run(off, OFF)
        report, _said = run(on, {**OFF, "shadow_base": 0.2})
        self.assertEqual(report["shadow"]["applied"], False)
        self.assertEqual((report["shadow"]["base"]["asked"], report["shadow"]["base"]["applied"], report["shadow"]["base"]["share"]), (True, False, 0.2))
        self.assertIn("no shadow is laid on the plate (shadow 0). Nothing was changed for it.", report["shadow"]["base"]["what"])
        self.assertTrue(any(w.startswith("His shadow was asked to be carried up to his base (shadow_base 0.2) and no shadow is laid") for w in report["warnings"]))
        self.assertNotIn("carried up", report["his_pixels"]["plate"])
        for n in (1, 2, 3):
            self.assertEqual(frame_bytes(off, n), frame_bytes(on, n))
        # a shadow that does not start under his base (a band beside him, on frame 1 and 2 only): asked, and nothing to carry
        with_band, plain = (make_job(os.path.join(self.folder, name), edit=slanted()) for name in ("band", "plain"))
        beside = lambda n: np.where((np.arange(WIDTH)[None, :] < 30) & (n < 3), np.float32(0.25), np.float32(1.0)) * np.ones((HEIGHT, WIDTH), np.float32)  # noqa: E731
        with_band["shadow"] = shadow_pass(os.path.join(self.folder, "band"), 3, beside)
        plain["shadow"] = shadow_pass(os.path.join(self.folder, "plain"), 3, beside)
        run(plain, {**OFF, "shadow": 0.5})
        report, _said = run(with_band, {**OFF, "shadow": 0.5, "shadow_base": 0.2})
        self.assertEqual((report["shadow"]["base"]["applied"], report["shadow"]["base"]["frames"], report["shadow"]["base"]["rows"]), (False, 0, [0, 0, 0]))
        self.assertIn("on no frame does it start under his base", report["shadow"]["base"]["what"])
        self.assertNotIn("carried up", report["his_pixels"]["plate"])                # asked, laid a shadow, carried on no frame: not said of the plate
        self.assertNotIn("his shadow carried up to his base (shadow_base 0.2), on its factor", report["finish"]["order"])
        for n in (1, 2, 3):
            self.assertEqual(frame_bytes(plain, n), frame_bytes(with_band, n))

    def test_a_base_higher_than_the_most_rows_is_counted_and_the_most_rows_move_with_his_arms(self):
        """The reviewer's case: a seat 200 columns wide that rises 40 rows, shadow_base 0.18. The most rows are a
        share of his WHOLE matte's width, so with his arms in they are 36, and the columns of his seat that end
        more than 36 rows above his lowest row are not taken for his base: lit floor stays under them. That used to
        be silent. With an arm held out the same number allows 43 rows and the whole seat is filled."""
        height, width = 320, 300
        def seat(arm):
            alpha = np.zeros((height, width), np.float32)
            last = np.zeros(width, int)
            for x in range(30, 230):
                last[x] = 250 - int(round(40 * (229 - x) / 199))
                alpha[60:last[x] + 1, x] = 1.0
            if arm:
                alpha[100:110, 230:270] = 1.0                                      # an arm held out 40 px, 140 rows above his lowest row
            return alpha, last
        def shadow(to):
            factor = np.ones((height, width), np.float32)
            factor[251:310, 10:to] = 0.25
            return factor
        alpha, last = seat(arm=False)
        factor = shadow(290)
        filled, rows, _pixels, most, beyond, higher = M.base_fill(factor, alpha, 0.18)
        left = [x for x in range(30, 230) if 250 - last[x] > most]
        self.assertEqual((most, beyond, len(left), left[0], left[-1]), (36, 0, 18, 30, 47))
        for x in left:
            self.assertTrue(np.array_equal(filled[:, x], factor[:, x]), f"column {x}")
            self.assertEqual(float(filled[last[x] + 1:251, x].min()), 1.0)        # lit floor between his base and his shadow, left
        self.assertEqual(higher, 18)                                               # and said: one for every such column
        self.assertLessEqual(rows, 36)
        # the same seat and number, an arm held out to the side: his matte is 240 wide, 43 rows are allowed, and all of it is filled
        alpha, last = seat(arm=True)
        factor = shadow(230)                                                       # his shadow under his seat only
        filled, rows, _pixels, most, beyond, higher = M.base_fill(factor, alpha, 0.18)
        self.assertEqual((most, rows, beyond, higher), (43, 40, 0, 0))
        for x in range(33, 227):
            self.assertTrue(np.allclose(filled[last[x] + 1:251, x], 0.25, atol=1e-6), f"column {x}")
        # and with his shadow also under that arm, the arm's columns are counted too: the rule cannot tell an arm from a seat
        factor = shadow(290)
        filled, _rows, _pixels, _most, _beyond, higher = M.base_fill(factor, alpha, 0.18)
        self.assertEqual(higher, 40)
        self.assertTrue(np.array_equal(filled[:, 230:], factor[:, 230:]))           # counted, never filled

    def test_a_soft_bottom_edge_is_darkened_only_under_the_part_that_is_half_or_more(self):
        """His matte ends in a soft edge: three rows of 0.75, 0.5 and 0.25 under his solid base. His base is the
        lowest pixel that is 0.5 or more; the factor is carried from the row under THAT, so the plate under the
        0.25 row is darkened, and no pixel that is 0.5 or more is."""
        alpha, last = self.figure(rise=20, bottom=197)
        for x in range(40, 140):
            alpha[last[x] + 1, x], alpha[last[x] + 2, x], alpha[last[x] + 3, x] = 0.75, 0.5, 0.25
        factor = self.plane()                                                      # his shadow from row 201
        filled, rows, _pixels, _most, beyond, higher = M.base_fill(factor, alpha, 0.25)
        self.assertEqual((rows, beyond, higher), (21, 0, 0))                        # rows 180 to 200 at his high end: from the row under his 0.5 row, two under his solid base
        self.assertTrue(np.array_equal(filled[alpha >= 0.5], factor[alpha >= 0.5]))
        for x in (60, 90, 110):
            self.assertEqual(float(filled[last[x] + 2, x]), 1.0)                   # under his 0.5 row: left
            self.assertAlmostEqual(float(filled[last[x] + 3, x]), 0.25, places=6)  # under his 0.25 row: his shadow's level
            self.assertTrue(np.allclose(filled[last[x] + 3:201, x], 0.25, atol=1e-6))

    def test_each_frame_is_filled_by_itself_and_what_it_is_given_is_not_changed(self):
        slanted_alpha, _ = self.figure(rise=20)
        level_alpha, _ = self.figure(rise=0)
        factor = self.plane()
        kept = factor.copy()
        alone = M.base_fill(factor, slanted_alpha, 0.25)
        self.assertTrue(np.array_equal(factor, kept))                              # the factor it was given is not written to
        M.base_fill(factor, level_alpha, 0.25)                                     # another frame in between
        M.base_fill(self.plane(top=216), slanted_alpha, 0.1)
        again = M.base_fill(factor, slanted_alpha, 0.25)
        self.assertTrue(np.array_equal(alone[0], again[0]))                        # nothing is carried from one frame to the next
        self.assertEqual(alone[1:], again[1:])

    def test_a_frame_skipped_between_frames_it_was_carried_on_is_said_and_a_stray_patch_of_matte_does_that(self):
        """A solid patch of matte under him on one frame becomes his lowest row there: no column of his base lies
        within the most rows of it, and nothing is carried on that frame. The report lists the frame as a gap and
        warns; the frames either side are as they are without the patch."""
        clean, stray = (make_job(os.path.join(self.folder, name), edit=slanted()) for name in ("clean", "stray"))
        path = os.path.join(stray["card"], M.FRAME_PATTERN % 2)
        card = cv2.imread(path, cv2.IMREAD_UNCHANGED)
        card[HEIGHT - 8:HEIGHT - 5, 88:91, 3] = 65535                              # 3 by 3 pixels, 32 rows under the lowest point of his base
        cv2.imwrite(path, card)
        for job, name in ((clean, "clean"), (stray, "stray")):
            job["shadow"] = shadow_pass(os.path.join(self.folder, name), 3, under_him)
        report_clean, _ = run(clean, {**OFF, "shadow": 0.6, "shadow_base": 0.25})
        report, _said = run(stray, {**OFF, "shadow": 0.6, "shadow_base": 0.25})
        record = report["shadow"]["base"]
        self.assertEqual((record["applied"], record["frames"], record["frames_list"], record["rows"][1], record["px"][1]), (True, 2, [[1, 1], [3, 3]], 0, 0))
        self.assertEqual((record["gaps"]["frames"], record["gaps"]["frames_list"]), (1, [[2, 2]]))
        self.assertEqual(record["beyond"]["columns"], [0, 0, 0])                   # his base is not within the most rows of that patch: not `beyond`
        self.assertGreater(record["higher"]["columns"][1], 90)                     # counted as outline left out, with his shadow under it
        self.assertEqual((record["higher"]["columns"][0], record["higher"]["columns"][2], record["higher"]["frames"]), (0, 0, 1))
        warning = next(w for w in report["warnings"] if w.startswith("his shadow was carried up to his base"))
        self.assertIn("On 1 frame (2) nothing was carried, between frames on which it was: look at them. A solid patch of matte under him on a frame becomes his lowest row there and switches it off for that frame.", warning)
        self.assertIn("On 1 frame part of his lower outline ends more than the most rows above his lowest row with his shadow starting under it (in up to ", warning)
        self.assertEqual(M.base_left(record), " ".join(s for s in (M.base_left({"higher": record["higher"]}), M.base_left({"gaps": record["gaps"]}))))
        self.assertEqual((report_clean["shadow"]["base"]["gaps"]["frames"], M.base_left(report_clean["shadow"]["base"])), (0, ""))
        for n in (1, 3):
            self.assertEqual(frame_bytes(clean, n), frame_bytes(stray, n))          # the frames either side: the same bytes
        self.assertEqual(M.base_gaps([0, 5, 0, 0, 7, 0]), [3, 4])
        self.assertEqual(M.base_gaps([0, 0, 0]), [])
        self.assertEqual(M.range_words([[3, 5], [9, 9]]), "3 to 5, 9")

    def test_the_number_is_held_to_its_bounds_and_may_not_be_left_out(self):
        for bad in (-0.01, 0.26, True, "0.1"):
            with self.assertRaises(ValueError):
                M.read_settings(json.dumps({**OFF, "shadow_base": bad}))
        self.assertEqual(M.read_settings(json.dumps({**OFF, "shadow_base": 0.25}))["shadow_base"], 0.25)
        self.assertIn("the finish is missing: shadow_base", stopped_with(self, make_job(os.path.join(self.folder, "none")), {k: v for k, v in OFF.items() if k != "shadow_base"}))
        self.assertEqual((M.BASE_START, M.BASE_FELL, M.BASE_SIDE, M.BASE_SIDE_LEAST, M.BASE_TOUCHED), (0.5, 0.05, 0.0625, 0.75, 0.01))
        self.assertEqual(len(M.BASE_LIMITS), 5)


def match_file(folder, sky_from, target=None, relight_run=False, sun=None, gain=None):
    """The match record AVT hands the worker, as maskIn.mjs maskInMatched writes it. `gain` is its account of the
    scene gain: None (a gain given on the render: nothing is worked out), or the rule to work it out by."""
    record = {"asked": True, "numbers": [{"name": "shadow", "value": 0, "from": "the tool's default"}, {"name": "sky_rgb", "value": target, "from": sky_from}],
              "sky": {"from": sky_from, "target_rgb": target, "rule": "test"}, "relight": {"run": relight_run, "what": "test"}, "sun": sun, "record_note": None, "warnings": [], "not_measured": "not measured"}
    if gain is not None:
        record["gain"] = gain
        record["numbers"] = [{"name": key, "value": value, "from": gain["fallback"]["from"]} for key, value in zip(("scene_gain_r", "scene_gain_g", "scene_gain_b"), gain["fallback"]["rgb"])] + record["numbers"]
    path = os.path.join(folder, "match.json")
    with open(path, "w") as fh:
        json.dump(record, fh)
    return path


# plates as the reviewer measured them: the scene's reference sky is pale; most plates of the scene are near it; one is a deep blue
SCENE_SKY = (0.80, 0.855, 0.925)          # about lightness 86, -1, -10 in CIE Lab
NEAR_SKY = (0.78, 0.82, 0.85)             # a pale plate sky a little off the scene's: within 12
GREY_SKY = (0.50, 0.505, 0.52)            # a dull grey sky: far from the scene's in lightness, and pale


class MatchedToTheSceneTheSky(Folder):
    """Match mode: a sky colour from the set's light record shifts the plate's sky only when the plate's sky is far
    from the scene's AND strong enough in colour to key. A sky given on the render is applied as asked."""

    MATCHED = {**OFF, "sky_r": SCENE_SKY[0], "sky_g": SCENE_SKY[1], "sky_b": SCENE_SKY[2], "sky_amount": 1}
    ASKED = {"options": {"match": True}}

    def pair(self, name, plate_of, sky_from=M.FROM_RECORD):
        matched = make_job(os.path.join(self.folder, f"{name}-matched"), plate_of=plate_of, inputs=self.ASKED)
        matched["match"] = match_file(os.path.join(self.folder, f"{name}-matched"), sky_from, list(SCENE_SKY))
        return matched, make_job(os.path.join(self.folder, f"{name}-plain"), plate_of=plate_of)

    def test_the_rule_itself_on_the_three_kinds_of_plate(self):
        scene = [86.6, -0.7, -9.8]
        for pale in ([81.0, -1.0, -2.0], [85.0, 0.4, -8.0], [83.0, -0.3, -5.0]):
            rule = M.match_sky(pale, scene, 26.0)
            self.assertEqual((rule["shift"], rule["left"]), (False, "within"), pale)
            self.assertIn("is within 12 of the scene's", rule["words"])
        deep = M.match_sky([51.5, 2.9, -38.0], scene, 26.0)
        self.assertEqual((deep["shift"], deep["left"]), (True, None))
        self.assertAlmostEqual(deep["apart"], 33.4, delta=0.1)
        self.assertIn("it has been shifted; its light may still disagree: look at it", deep["words"])
        grey = M.match_sky([55.0, 0.0, -3.0], scene, 26.0)
        self.assertEqual((grey["shift"], grey["left"]), (False, "pale"))
        self.assertIn("the plate's sky is pale, so a shift would also move pale stone and white cloth: left as it is; if it must move, give the sky numbers on the render", grey["words"])
        # at the two lines: 12 apart is still the same sky; a strength of colour equal to the reach is enough to key
        self.assertEqual(M.match_sky([86.6, -0.7, 2.2], scene, 26.0)["left"], "within")
        self.assertTrue(M.match_sky([50.0, 0.0, -26.0], scene, 26.0)["shift"])
        self.assertEqual(M.MATCH_SKY_APART, 12.0)

    def test_a_deep_sky_far_from_the_scenes_is_shifted_exactly_as_a_sky_asked_on_the_render_is(self):
        matched, plain = self.pair("deep", sky_plate)
        report, said = run(matched, self.MATCHED)
        run(plain, self.MATCHED)
        for n in (1, 2, 3):
            self.assertEqual(frame_bytes(matched, n), frame_bytes(plain, n))
        self.assertTrue(report["sky"]["applied"])
        decision = report["match"]["sky"]["decision"]
        self.assertEqual((decision["shifted"], decision["left"], decision["apart_most"]), (True, None, 12.0))
        self.assertGreater(decision["apart"], 12)
        self.assertGreaterEqual(decision["chroma"], 26)
        self.assertTrue(any(w.startswith("This plate's sky was not the scene's (") and w.endswith("it has been shifted; its light may still disagree: look at it.") for w in report["match"]["warnings"]))
        self.assertIn({"name": "plate_sky_lab", "value": report["sky"]["measured_lab"], "from": "measured on the plate"}, report["match"]["numbers"])
        self.assertEqual(sum(1 for line in said if line.startswith("MASKIN match: ")), 1)

    def test_a_pale_sky_near_the_scenes_is_left_as_it_is_and_no_byte_of_the_plate_changes(self):
        near = lambda n: sky_plate(n, sky=NEAR_SKY)
        matched, plain = self.pair("near", near)
        report, said = run(matched, self.MATCHED)
        run(plain, OFF)
        for n in (1, 2, 3):
            self.assertEqual(frame_bytes(matched, n), frame_bytes(plain, n))
        sky = report["sky"]
        self.assertEqual((sky["asked"], sky["applied"], sky["found"], sky["left"]), (True, False, True, "within"))
        self.assertLessEqual(sky["apart"], 12)
        self.assertIn("is within 12 of the scene's", sky["what"])
        self.assertEqual(report["match"]["sky"]["decision"]["shifted"], False)
        self.assertEqual(report["match"]["warnings"], [])                 # the same sky: nothing to know
        self.assertEqual(report["his_pixels"]["plate"], "the plate's sky is left as it is: it is within 12 of the scene's; the plate is laid as it was decoded: no gain; no shadow of him is laid on the plate")
        self.assertTrue(any(line.startswith("MASKIN sky: matched to the scene, the plate's sky was not shifted: the plate's sky is within 12") for line in said))
        self.assertNotIn("the plate's sky brought toward", " ".join(report["finish"]["order"]))

    def test_a_pale_sky_far_from_the_scenes_is_left_as_it_is_with_a_warning(self):
        grey = lambda n: sky_plate(n, sky=GREY_SKY)
        matched, plain = self.pair("grey", grey)
        report, _said = run(matched, self.MATCHED)
        run(plain, OFF)
        for n in (1, 2, 3):
            self.assertEqual(frame_bytes(matched, n), frame_bytes(plain, n))
        sky = report["sky"]
        self.assertEqual((sky["applied"], sky["left"]), (False, "pale"))
        self.assertGreater(sky["apart"], 12)
        self.assertLess(sky["chroma"], 26)
        self.assertEqual(len(report["match"]["warnings"]), 1)
        self.assertTrue(report["match"]["warnings"][0].startswith("The plate's sky is pale, so a shift would also move pale stone and white cloth: left as it is; if it must move, give the sky numbers on the render"))
        self.assertIn("it is pale, so a shift would also move pale stone and white cloth", report["his_pixels"]["plate"])

    def test_a_sky_given_on_the_render_is_applied_as_asked_even_on_a_pale_plate(self):
        grey = lambda n: sky_plate(n, sky=GREY_SKY)
        matched, plain = self.pair("given", grey, sky_from="given on this render")
        report, _said = run(matched, self.MATCHED)
        run(plain, self.MATCHED)
        for n in (1, 2, 3):
            self.assertEqual(frame_bytes(matched, n), frame_bytes(plain, n))
        self.assertTrue(report["sky"]["applied"])
        self.assertNotIn("decision", report["match"]["sky"])
        self.assertTrue(any(w.startswith("the plate's sky is pale (its colour is") for w in report["warnings"]))     # the sky step's own caution still said

    def test_a_plate_with_no_sky_is_said_and_nothing_changes(self):
        matched, plain = self.pair("rough", rough_plate)
        report, _said = run(matched, self.MATCHED)
        run(plain, OFF)
        self.assertEqual(frame_bytes(matched, 2), frame_bytes(plain, 2))
        self.assertEqual(report["match"]["warnings"], ["The plate had no sky to read, so its sky could not be compared with the scene's and nothing of it was changed."])

    def test_a_match_record_without_the_job_asking_or_the_job_asking_without_a_record_is_refused(self):
        alone = make_job(os.path.join(self.folder, "alone"), inputs={"options": {}})
        alone["match"] = match_file(os.path.join(self.folder, "alone"), M.FROM_RECORD, list(SCENE_SKY))
        self.assertIn("a match record was given and the job did not ask to match the scene", stopped_with(self, alone, OFF))
        asked = make_job(os.path.join(self.folder, "asked"), inputs=self.ASKED)
        self.assertIn("the job asked to match the scene and no match record was handed to the composite", stopped_with(self, asked, OFF))
        off, _said = run(make_job(os.path.join(self.folder, "off")), OFF)
        self.assertEqual(off["match"], {"asked": False})


FINISHED_SKY = (0.67, 0.724, 0.76)        # the scene's sky as it should read in a finished frame: about lightness 74.2, -2.9, -6.3
LIGHT_SKY = (0.80, 0.86, 0.90)            # a plate sky lighter than that and near it in colour: about lightness 86
DARK_SKY = (0.60, 0.65, 0.685)            # a plate sky already darker than the scene's: about lightness 67


def computed(fallback=(1.0, 1.0, 1.0), source="the tool's default"):
    """maskInMatched's account of a scene gain to be worked out on the plate."""
    return {"rule": "computed", "target_rgb": list(FINISHED_SKY), "clamp": [0.6, 1.0], "fallback": {"rgb": list(fallback), "from": source}, "what": "test"}


class MatchedToTheSceneTheGain(Folder):
    """Match mode: with no scene gain given on the render, the gain is worked out for each plate, not copied: one
    number on all three channels, the brightness of the scene's sky (as it should read in the finished frame) over
    the brightness of the plate's own sky, kept between 0.6 and 1."""

    MATCHED = {**OFF, "sky_r": FINISHED_SKY[0], "sky_g": FINISHED_SKY[1], "sky_b": FINISHED_SKY[2], "sky_amount": 1}
    ASKED = {"options": {"match": True}}

    def job(self, name, plate_of, gain):
        made = make_job(os.path.join(self.folder, name), plate_of=plate_of, inputs=self.ASKED)
        made["match"] = match_file(os.path.join(self.folder, name), M.FROM_RECORD, list(FINISHED_SKY), gain=gain)
        return made

    def test_the_helper_on_the_plates_that_were_measured(self):
        # the approved shot's sky in the finished frame is about lightness 74.3; a plate whose own sky reads 85 is
        # dimmed to about 0.71 of its light, and one that reads 71 is already darker and is left at 1
        light = M.match_gain([85.3, -1.0, -6.0], FINISHED_SKY)
        self.assertAlmostEqual(light["gain"], 0.71, delta=0.01)
        self.assertEqual(light["clamped"], None)
        self.assertAlmostEqual(light["raw"], light["target_y"] / light["plate_y"], delta=2e-3)
        self.assertIn("the plate is multiplied by 0.70", light["words"])
        dark = M.match_gain([71.0, -1.0, -6.0], FINISHED_SKY)
        self.assertEqual((dark["gain"], dark["clamped"]), (1.0, "high"))
        self.assertGreater(dark["raw"], 1.1)
        self.assertIn("a plate is never brightened, so its gain is 1 and its sky stays darker than the scene's: look at it", dark["words"])
        bright = M.match_gain([99.0, 0.0, 0.0], FINISHED_SKY)
        self.assertEqual((bright["gain"], bright["clamped"]), (0.6, "low"))
        self.assertIn("its sky stays lighter than the scene's", bright["words"])
        # the brightness of a lightness, at the ends and at 50
        self.assertAlmostEqual(M.sky_y(100), 1.0, places=6)
        self.assertAlmostEqual(M.sky_y(0), 0.0, places=6)
        self.assertAlmostEqual(M.sky_y(50), 0.18419, places=4)
        self.assertEqual((M.MATCH_GAIN_LEAST, M.MATCH_GAIN_MOST), (0.6, 1.0))

    def test_a_light_plate_is_dimmed_by_the_number_its_own_sky_gives_and_the_frames_are_those_of_that_gain_asked_plainly(self):
        light = lambda n: sky_plate(n, sky=LIGHT_SKY)
        matched = self.job("light", light, computed(fallback=(0.7, 0.72, 0.68), source=M.FROM_RECORD))
        report, said = run(matched, {**self.MATCHED, "scene_gain_r": 0.7, "scene_gain_g": 0.72, "scene_gain_b": 0.68})
        gain = report["match"]["gain"]
        self.assertEqual((gain["rule"], gain["found"], gain["shifted"], gain["clamped"]), ("computed", True, False, None))
        self.assertEqual(gain["plate_sky_lab"], report["sky"]["measured_lab"])
        self.assertEqual(gain["plate_sky_after_lab"], gain["plate_sky_lab"])            # the sky was within 12: not shifted
        self.assertEqual(gain["gain"], M.match_gain(gain["plate_sky_lab"], FINISHED_SKY)["gain"])
        self.assertTrue(0.6 < gain["gain"] < 0.8, gain["gain"])
        # not the record's three numbers: one number, the same on red, green and blue
        self.assertEqual(report["scene_gain"]["rgb"], [gain["gain"]] * 3)
        self.assertEqual([report["finish"]["settings"][k] for k in ("scene_gain_r", "scene_gain_g", "scene_gain_b")], [gain["gain"]] * 3)
        for key in ("scene_gain_r", "scene_gain_g", "scene_gain_b"):
            self.assertIn({"name": key, "value": gain["gain"], "from": "computed from the plate's sky and the scene's"}, report["match"]["numbers"])
        self.assertTrue(any(line.startswith("MASKIN match: the scene gain: the plate's sky reads lightness ") for line in said))
        self.assertEqual(report["match"]["warnings"], [])
        # the same bytes as a render that asked for that gain itself, with the sky left alone
        plain = make_job(os.path.join(self.folder, "plain"), plate_of=light)
        run(plain, {**OFF, "scene_gain_r": gain["gain"], "scene_gain_g": gain["gain"], "scene_gain_b": gain["gain"]})
        for n in (1, 2, 3):
            self.assertEqual(frame_bytes(matched, n), frame_bytes(plain, n))

    def test_a_plate_already_darker_than_the_scene_is_never_brightened_and_no_byte_of_it_changes(self):
        dark = lambda n: sky_plate(n, sky=DARK_SKY)
        matched = self.job("dark", dark, computed())
        report, _said = run(matched, self.MATCHED)
        plain = make_job(os.path.join(self.folder, "dark-plain"), plate_of=dark)
        run(plain, OFF)
        for n in (1, 2, 3):
            self.assertEqual(frame_bytes(matched, n), frame_bytes(plain, n))
        gain = report["match"]["gain"]
        self.assertEqual((gain["found"], gain["gain"], gain["clamped"]), (True, 1.0, "high"))
        self.assertGreater(gain["raw"], 1.0)
        self.assertFalse(report["scene_gain"]["applied"])
        self.assertTrue(any("a plate is never brightened" in w for w in report["match"]["warnings"]))

    def test_a_plate_with_no_sky_to_read_uses_the_records_gains_or_none_and_says_which(self):
        with_record = self.job("rough-record", rough_plate, computed(fallback=(0.7, 0.72, 0.68), source=M.FROM_RECORD))
        report, _said = run(with_record, {**self.MATCHED, "scene_gain_r": 0.7, "scene_gain_g": 0.72, "scene_gain_b": 0.68})
        self.assertEqual(report["match"]["gain"]["found"], False)
        self.assertEqual(report["scene_gain"]["rgb"], [0.7, 0.72, 0.68])
        self.assertTrue(any(w == "The plate has no sky to read, so its gain could not be worked out: the gains of the set's light record were used." for w in report["match"]["warnings"]))
        self.assertIn({"name": "scene_gain_r", "value": 0.7, "from": M.FROM_RECORD}, report["match"]["numbers"])
        none = self.job("rough-none", rough_plate, computed())
        report, _said = run(none, self.MATCHED)
        self.assertFalse(report["scene_gain"]["applied"])
        self.assertTrue(any(w == "The plate has no sky to read, so its gain could not be worked out: no gain was applied (the record gives none)." for w in report["match"]["warnings"]))

    def test_a_sky_that_is_shifted_to_the_scenes_needs_no_gain_after_it(self):
        report, _said = run(self.job("deep", sky_plate, computed()), self.MATCHED)
        gain = report["match"]["gain"]
        self.assertTrue(report["sky"]["applied"])
        self.assertEqual((gain["shifted"], gain["gain"]), (True, 1.0))
        self.assertEqual(gain["plate_sky_after_lab"], report["sky"]["target_lab"])

    def test_a_gain_given_on_the_render_is_used_as_given_and_nothing_is_worked_out(self):
        light = lambda n: sky_plate(n, sky=LIGHT_SKY)
        made = make_job(os.path.join(self.folder, "given"), plate_of=light, inputs=self.ASKED)
        made["match"] = match_file(os.path.join(self.folder, "given"), M.FROM_RECORD, list(FINISHED_SKY))
        report, said = run(made, {**self.MATCHED, "scene_gain_r": 0.9, "scene_gain_g": 0.9, "scene_gain_b": 0.9})
        self.assertEqual(report["scene_gain"]["rgb"], [0.9, 0.9, 0.9])
        self.assertNotIn("gain", report["match"])
        self.assertFalse(any(line.startswith("MASKIN match: the scene gain") for line in said))

    def test_the_gain_is_worked_out_even_when_the_render_switched_the_sky_step_off(self):
        light = lambda n: sky_plate(n, sky=LIGHT_SKY)
        report, _said = run(self.job("sky-off", light, computed()), OFF)
        self.assertEqual(report["sky"], {"asked": False, "applied": False})
        gain = report["match"]["gain"]
        self.assertEqual(gain["found"], True)
        self.assertTrue(0.6 < gain["gain"] < 0.8)
        self.assertEqual(report["scene_gain"]["rgb"], [gain["gain"]] * 3)
        self.assertIn({"name": "plate_sky_lab", "value": gain["plate_sky_lab"], "from": "measured on the plate"}, report["match"]["numbers"])


RELIGHT_ASKED = {"normal_asset_id": "00000000-0000-4000-8000-00000000000a", "base_colour_asset_id": "00000000-0000-4000-8000-00000000000b", "crop_x": 10, "crop_y": 20, "take_focal_px": 900.0, "camera_frame": 1, "self_shade": 1}


def relight_file(folder, applied=True, **over):
    """mask_in_relight.py's record, cut to what the composite reads."""
    record = {"asked": True, "applied": applied, "version": 1,
              "passes": {"normal": {"asset_id": RELIGHT_ASKED["normal_asset_id"], "sha256": "a" * 64}, "base_colour": {"asset_id": RELIGHT_ASKED["base_colour_asset_id"], "sha256": "b" * 64}},
              "take_size": [WIDTH, HEIGHT], "crop": [10, 20, 100, 200], "take_focal_px": 900.0, "camera_frame": 1,
              "sun": {"elevation": 45, "azimuth": 264, "words": "from behind him, 45 degrees up, a little to screen right"},
              "what": "his own pixels were multiplied by a smooth light ratio measured from his take and the scene's sun." if applied else "a relight was asked for and was NOT run: too few pixels.",
              "take_frames_written": 3 if applied else 0}
    if applied:
        record.update({"ratio": {"min": 0.5, "max": 2.1, "mean": 0.9, "largest_step": 0.2}, "proof": {"written_levels": 0, "multiply_levels": 1, "pixels": 5000, "take_frames": 3},
                       "outside_crop": {"take_frames": 0, "most_px": 0, "most_take_frame": None}})
    else:
        record.update({"reason": "too_few_pixels", "why": "his room's light cannot be read: only 400 usable pixels."})
    record.update(over)
    path = os.path.join(folder, "relight_done.json")
    with open(path, "w") as fh:
        json.dump(record, fh)
    return path


class HisTakesLightInTheReport(Folder):
    """The relight runs on his take's frames before the card pass (mask_in_relight.py). The composite keeps its
    record, says what it was, and changes no pixel for it: the card pass already holds the relit take."""

    INPUTS = {"options": {"relight": RELIGHT_ASKED}}

    def job(self, name, applied=True, **over):
        job = make_job(os.path.join(self.folder, name), inputs=self.INPUTS)
        job["relight"] = relight_file(os.path.join(self.folder, name), applied, **over)
        return job

    def test_the_record_is_kept_and_said_in_his_pixels_the_limits_the_order_and_what_was_not_done(self):
        report, _said = run(self.job("on"), CHAIN)
        self.assertTrue(report["relight"]["applied"])
        self.assertEqual(report["relight"]["proof"], {"written_levels": 0, "multiply_levels": 1, "pixels": 5000, "take_frames": 3})
        his = report["his_pixels"]
        self.assertEqual(his["light"], M.RELIT_LINE)
        self.assertIn("his own pixels were multiplied by a smooth light ratio measured from his take and the scene's sun", his["light"])
        self.assertIn("nothing of him was generated and nothing was drawn", his["light"])
        self.assertEqual(his["model"], "no model runs in this job and nothing of him is generated; the relight read two passes a separate tool made from his take before the job")
        self.assertIn(M.RELIT_LIMIT, report["limits"])
        self.assertNotIn(M.NOT_RELIT_LIMIT, report["limits"])
        self.assertEqual(report["finish"]["order"][0], "his take's light brought to the scene's: his own pixels multiplied by a smooth ratio, on his take's frames before the card pass")
        self.assertNotIn("a relight or a grade of him", report["finish"]["not_done"])
        self.assertIn("a grade of him to the plate (his take's light WAS brought to the scene's by a ratio on his own pixels: relight)", report["finish"]["not_done"])
        self.assertEqual(report["proof"]["levels"], 0)
        self.assertNotRegex(json.dumps(report), r"(?i)redraw|repaint|rebuil|re-creat|recreat")

    def test_a_plate_step_says_what_it_does_to_him_for_the_job_it_is_in(self):
        """With no relight a plate step says nothing is done to his take's pixels in the core of his matte. With a
        relight run in the same job that is not true of the job, so the step says it did nothing to his pixels
        and that the relight did, before the card pass."""
        settings = {**CHAIN, "scene_gain_r": 0.8, "scene_gain_g": 0.85, "scene_gain_b": 0.8}
        plain = "It changes the plate. Nothing is done to his take's pixels inside the core of his matte (the proof); at his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is."
        relit = "It changes the plate. This step does nothing to his pixels; the relight did, before the card pass. At his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is."
        self.assertEqual((M.PLATE_EDGE, M.PLATE_EDGE_RELIT), (plain, relit))
        self.assertEqual((M.plate_edge(False), M.plate_edge(True)), (plain, relit))
        without, _said = run(make_job(os.path.join(self.folder, "edge_off")), settings)
        self.assertIn(plain, without["scene_gain"]["what"])
        self.assertTrue(without["his_pixels"]["plate"].endswith(plain))
        self.assertNotIn("the relight did", json.dumps(without))
        with_one, _said = run(self.job("edge_on"), settings)
        self.assertIn(relit, with_one["scene_gain"]["what"])
        self.assertTrue(with_one["his_pixels"]["plate"].endswith(relit))
        self.assertNotIn("Nothing is done to his take's pixels", json.dumps(with_one))
        # a relight that was asked for and did not run changed nothing of him: the first wording stands
        not_run, _said = run(self.job("edge_not", applied=False), settings)
        self.assertIn(plain, not_run["scene_gain"]["what"])

    def test_a_saturation_other_than_one_is_said_and_a_grade_of_him_is_then_not_listed_as_not_done(self):
        """Saturation mixes his channels: with it off 1 the relit line says his colour's strength was scaled, and
        "a grade of him" is no longer listed among the things this job did not do."""
        grade = "a grade of him to the plate (his take's light WAS brought to the scene's by a ratio on his own pixels: relight)"
        report, _said = run(self.job("sat", look={"saturation": 1.2}), CHAIN)
        self.assertEqual(report["his_pixels"]["light"], M.relit_line(1.2))
        self.assertIn(", in linear light, and his colour's strength was scaled by 1.2 about each pixel's own brightness (saturation), before the card pass", report["his_pixels"]["light"])
        self.assertNotIn(grade, report["finish"]["not_done"])
        self.assertNotIn("a relight or a grade of him", report["finish"]["not_done"])
        plain, _said = run(self.job("sat_one", look={"saturation": 1.0}), CHAIN)
        self.assertEqual(plain["his_pixels"]["light"], M.RELIT_LINE)
        self.assertEqual(M.relit_line(1), M.RELIT_LINE)
        self.assertNotIn("colour's strength", M.RELIT_LINE)
        self.assertIn(grade, plain["finish"]["not_done"])

    def test_the_relights_own_things_to_know_are_carried_into_the_reports(self):
        lines = ["The crop's size (100 by 200) was taken from the pass's own picture: his take was relit from x 10, y 20 to x 110, y 220. Passes made at another crop than crop_x and crop_y would lay the light off him, and this job cannot tell.",
                 "The ratio's mean on him changes by 4.09% between take frames 1 and 2: the passes flicker, so his shading can boil. Watch it in motion."]
        report, _said = run(self.job("known", warnings=lines), CHAIN)
        for line in lines:
            self.assertIn(line, report["warnings"])
        # a relight that did not run has none to carry
        not_run, _said = run(self.job("known_not", applied=False, warnings=lines), CHAIN)
        self.assertFalse(any("his shading can boil" in w for w in not_run["warnings"]))

    def test_the_contact_bands_limits_say_it_follows_the_matte_frame_by_frame(self):
        self.assertIn("the band follows his matte on each frame by itself: a hem or an outline that flickers in the matte flickers the band.", M.CONTACT_LIMITS)

    def test_without_one_the_report_says_what_it_always_said(self):
        report, _said = run(make_job(os.path.join(self.folder, "off")), CHAIN)
        self.assertEqual(report["relight"], {"asked": False, "applied": False})
        self.assertNotIn("light", report["his_pixels"])
        self.assertEqual(report["his_pixels"]["model"], "no model touches him and nothing of him is generated")
        self.assertIn(M.NOT_RELIT_LIMIT, report["limits"])
        self.assertIn("a relight or a grade of him", report["finish"]["not_done"])

    def test_asked_for_and_not_run_is_said_and_the_job_goes_on(self):
        report, _said = run(self.job("not", applied=False), CHAIN)
        self.assertEqual((report["relight"]["asked"], report["relight"]["applied"]), (True, False))
        self.assertEqual(report["his_pixels"]["light"], M.NOT_RELIT_LINE)
        self.assertIn(M.NOT_RELIT_LIMIT, report["limits"])
        self.assertTrue(any("was NOT run" in w for w in report["warnings"]))

    def test_the_written_frames_do_not_depend_on_the_record(self):
        with_record, without = self.job("with"), make_job(os.path.join(self.folder, "without"))
        run(with_record, CHAIN)
        run(without, CHAIN)
        for n in (1, 2, 3):
            self.assertEqual(frame_bytes(with_record, n), frame_bytes(without, n))

    def test_part_of_him_outside_the_crop_is_a_thing_to_know(self):
        report, _said = run(self.job("beyond", outside_crop={"take_frames": 2, "most_px": 812, "most_take_frame": 2}), CHAIN)
        self.assertTrue(any(w.startswith("part of him lies outside the passes' crop and keeps the take's light: up to 812 pixels of his matte on take frame 2") for w in report["warnings"]))

    def test_a_relight_asked_without_its_record_a_record_not_asked_another_relights_or_one_with_no_proof_is_refused(self):
        asked = make_job(os.path.join(self.folder, "asked"), inputs=self.INPUTS)
        self.assertIn("no record of that step was handed to the composite", stopped_with(self, asked, CHAIN))
        alone = make_job(os.path.join(self.folder, "alone"), inputs={"options": {}})
        alone["relight"] = relight_file(os.path.join(self.folder, "alone"))
        self.assertIn("a record of a relight was given and the job asked for none", stopped_with(self, alone, CHAIN))
        self.assertIn("is not of the relight the job asked for", stopped_with(self, self.job("other", crop=[11, 20, 100, 200]), CHAIN))
        self.assertIn("is not of the relight the job asked for", stopped_with(self, self.job("lens", take_focal_px=901.0), CHAIN))
        self.assertIn("does not carry its proof", stopped_with(self, self.job("unproved", proof={"written_levels": 1, "multiply_levels": 0, "pixels": 10}), CHAIN))
        self.assertIn("does not carry its proof", stopped_with(self, self.job("loose", proof={"written_levels": 0, "multiply_levels": 2, "pixels": 10}), CHAIN))


class LeftOffTheseAreTheFramesOfMainBefore(Folder):
    def test_with_no_contact_relight_or_match_the_frames_are_byte_for_byte_those_of_main_at_f1a39ab2(self):
        """mask_in_comp.py as it was at f1a39ab2 (the plate's sky, before the contact shadow, the relight and the
        match), run on the same jobs: with all three off, the same bytes, on every kind of job that commit ran."""
        import importlib.util

        try:
            text = subprocess.run(["git", "show", "f1a39ab2:workers/blender/mask_in_comp.py"], cwd=HERE, capture_output=True, text=True, check=True).stdout
        except (OSError, subprocess.CalledProcessError):
            self.skipTest("git or commit f1a39ab2 is not here (a shallow clone)")
        if '"contact"' in text:
            self.skipTest("that commit already has the contact shadow")
        path = os.path.join(self.folder, "main_f1a39ab2_mask_in_comp.py")
        with open(path, "w") as fh:
            fh.write(text.replace('HERE = os.path.dirname(os.path.abspath(__file__))', f'HERE = {HERE!r}'))
        spec = importlib.util.spec_from_file_location("main_f1a39ab2_mask_in_comp", path)
        main = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(main)
        cases = (("off", OFF, False), ("chain", CHAIN, False), ("firmed", {**CHAIN, "matte_floor": 0.15, "matte_ceiling": 0.6}, False),
                 ("plate", {**CHAIN, "scene_gain_r": 0.701, "scene_gain_g": 0.724, "scene_gain_b": 0.679, "shadow": 0.72}, True),
                 ("sky", {**CHAIN, "sky_r": SKY_HAZE[0], "sky_g": SKY_HAZE[1], "sky_b": SKY_HAZE[2], "sky_amount": 1}, False))
        for plate_name, plate_of in (("noise", None), ("sky", sky_plate)):
            for name, settings, cast in cases:
                ours, theirs = (make_job(os.path.join(self.folder, f"{who}-{plate_name}-{name}"), plate_of=plate_of, edit=lifted()) for who in ("ours", "main"))
                if cast:
                    ours["shadow"] = shadow_pass(os.path.join(self.folder, f"ours-{plate_name}-{name}"), 3, a_band)
                    theirs["shadow"] = shadow_pass(os.path.join(self.folder, f"main-{plate_name}-{name}"), 3, a_band)
                run(ours, settings)
                with contextlib.redirect_stdout(io.StringIO()):
                    main.run(types.SimpleNamespace(settings=json.dumps({k: v for k, v in settings.items() if k not in ("contact", "shadow_base")}), **{k: v for k, v in theirs.items() if k not in ("relight", "match")}))
                for n in (1, 2, 3):
                    self.assertEqual(hashlib.sha256(frame_bytes(ours, n)).hexdigest(), hashlib.sha256(frame_bytes(theirs, n)).hexdigest(), f"{plate_name}, {name}, frame {n}")

    def test_with_no_shadow_base_the_frames_and_the_report_are_those_of_main_at_fc66b7a9(self):
        """mask_in_comp.py as it was at fc66b7a9 (before his shadow is carried up to his base), run on the same
        jobs: with shadow_base 0, the same bytes in every frame, and the same report but for the number's own name
        among the settings (and the clock)."""
        import importlib.util

        try:
            text = subprocess.run(["git", "show", "fc66b7a9:workers/blender/mask_in_comp.py"], cwd=HERE, capture_output=True, text=True, check=True).stdout
        except (OSError, subprocess.CalledProcessError):
            self.skipTest("git or commit fc66b7a9 is not here (a shallow clone)")
        if '"shadow_base"' in text:
            self.skipTest("that commit already carries his shadow up to his base")
        path = os.path.join(self.folder, "main_fc66b7a9_mask_in_comp.py")
        with open(path, "w") as fh:
            fh.write(text.replace('HERE = os.path.dirname(os.path.abspath(__file__))', f'HERE = {HERE!r}'))
        spec = importlib.util.spec_from_file_location("main_fc66b7a9_mask_in_comp", path)
        main = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(main)
        cases = (("off", OFF, None), ("chain", CHAIN, None), ("firmed", {**CHAIN, "matte_floor": 0.15, "matte_ceiling": 0.6}, None),
                 ("plate", {**CHAIN, "scene_gain_r": 0.701, "scene_gain_g": 0.724, "scene_gain_b": 0.679, "shadow": 0.72}, a_band),
                 ("under", {**CHAIN, "shadow": 0.6, "contact": 0.4}, under_him),
                 ("sky", {**CHAIN, "sky_r": SKY_HAZE[0], "sky_g": SKY_HAZE[1], "sky_b": SKY_HAZE[2], "sky_amount": 1}, None))
        for name, settings, cast in cases:
            self.assertEqual(settings["shadow_base"], 0)
            ours, theirs = (make_job(os.path.join(self.folder, f"{who}-{name}"), plate_of=sky_plate, edit=slanted()) for who in ("ours", "main"))
            if cast:
                ours["shadow"] = shadow_pass(os.path.join(self.folder, f"ours-{name}"), 3, cast)
                theirs["shadow"] = shadow_pass(os.path.join(self.folder, f"main-{name}"), 3, cast)
            report, _said = run(ours, settings)
            with contextlib.redirect_stdout(io.StringIO()):
                main.run(types.SimpleNamespace(settings=json.dumps({k: v for k, v in settings.items() if k != "shadow_base"}), **theirs))
            for n in (1, 2, 3):
                self.assertEqual(hashlib.sha256(frame_bytes(ours, n)).hexdigest(), hashlib.sha256(frame_bytes(theirs, n)).hexdigest(), f"{name}, frame {n}")
            with open(os.path.join(theirs["out"], "report.json")) as fh:
                before = json.load(fh)
            self.assertEqual(report["finish"]["settings"].pop("shadow_base"), 0.0)
            # the occluder came later (options.occluder): left off, the report says only that none was asked
            self.assertEqual(report.pop("occluder"), {"asked": False, "applied": False})
            for said in (report, before):
                said.pop("timings")
            self.assertEqual(json.dumps(report, sort_keys=True), json.dumps(before, sort_keys=True), name)


def occluder_job(folder, box, frames=3, missing=(), settings=None, value=255):
    """make_job with an occluder matte of the plate: white (`value`) inside `box` (x0, y0, x1, y1), black elsewhere,
    one frame for each plate frame, as the worker decodes it (8-bit, the guide's size)."""
    job = make_job(folder, takes=tuple(range(1, frames + 1)), inputs={"occluder": {"asset_id": "00000000-0000-4000-8000-0000000000e1", "sha256": "e1" * 32, "verified": True, "frames": frames, "width": WIDTH, "height": HEIGHT}})
    occ = os.path.join(folder, "occluder")
    os.makedirs(occ)
    x0, y0, x1, y1 = box
    for number in range(1, frames + 1):
        if number in missing:
            continue
        grey = np.zeros((HEIGHT, WIDTH, 3), np.uint8)
        grey[y0:y1, x0:x1] = value
        cv2.imwrite(os.path.join(occ, M.FRAME_PATTERN % number), grey)
    job["occluder"] = occ
    job["occluder_settings"] = json.dumps(settings or {"feather": 0, "dilate": 0})
    return job


# across his body below the middle: the coffee table in front of his thighs
TABLE = (20, int(HEIGHT * 0.55), WIDTH - 20, int(HEIGHT * 0.75))


class TheOccluder(Folder):
    def test_where_the_occluder_is_white_the_written_frame_is_the_plate_and_the_proof_still_reads_0(self):
        job = occluder_job(self.folder, TABLE)
        report, said = run(job, OFF)
        x0, y0, x1, y1 = TABLE
        for n in (1, 2, 3):
            plate = cv2.cvtColor(plate_frame(n), cv2.COLOR_BGR2RGB)
            self.assertEqual(int(np.abs(out_frame(job, n)[y0:y1, x0:x1].astype(int) - plate[y0:y1, x0:x1].astype(int)).max()), 0)
        proof = report["proof"]
        self.assertEqual(proof["levels"], 0)
        self.assertEqual(proof["pixels"], sum(report["matte"]["proof_core_px"]))
        occ = report["occluder"]
        self.assertEqual((occ["asked"], occ["applied"], occ["asset_id"], occ["frames"], occ["feather"], occ["dilate"]), (True, True, "00000000-0000-4000-8000-0000000000e1", 3, 0.0, 0))
        self.assertEqual(len(occ["core_px_covered"]), 3)
        self.assertGreater(min(occ["core_px_covered"]), 0)
        self.assertEqual(occ["covered"]["first"], {"frame": 1, "pixels": occ["core_px_covered"][0]})
        self.assertEqual(occ["covered"]["middle"]["frame"], 2)
        self.assertEqual(occ["covered"]["last"]["frame"], 3)
        self.assertEqual(occ["covered"]["most"]["pixels"], max(occ["core_px_covered"]))
        self.assertIn(M.OCCLUDER_WARNING, report["warnings"])
        self.assertIn("a test until the owner judges it", occ["warning"])
        self.assertTrue(any("occluder matte" in step for step in report["finish"]["order"]))
        order = report["finish"]["order"]
        self.assertLess(order.index("light wrap on the edge band"), next(i for i, step in enumerate(order) if "occluder" in step))
        self.assertLess(next(i for i, step in enumerate(order) if "occluder" in step), order.index("the frame written"))
        # the same job with no occluder checks more of him: the covered core is what the proof left out
        plain = make_job(os.path.join(self.folder, "plain"))
        before, _ = run(plain, OFF)
        self.assertLess(proof["pixels"], before["proof"]["pixels"])
        self.assertEqual(before["occluder"], {"asked": False, "applied": False})
        # outside the occluder the written frames are the frames with no occluder, byte for byte
        for n in (1, 2, 3):
            a, b = out_frame(job, n), out_frame(plain, n)
            a[y0:y1, x0:x1] = 0
            b[y0:y1, x0:x1] = 0
            self.assertTrue(np.array_equal(a, b), n)

    def test_a_feathered_and_dilated_occluder_still_proves_0_and_reaches_only_as_far_as_its_edge(self):
        job = occluder_job(self.folder, TABLE, settings={"feather": 2.5, "dilate": 3})
        report, _ = run(job, CHAIN)
        self.assertEqual(report["proof"]["levels"], 0)
        self.assertEqual((report["occluder"]["feather"], report["occluder"]["dilate"]), (2.5, 3))
        x0, y0, x1, y1 = TABLE
        plate = cv2.cvtColor(plate_frame(2), cv2.COLOR_BGR2RGB)
        # deep inside the box, past the dilate and the feather, it is the plate
        self.assertEqual(int(np.abs(out_frame(job, 2)[y0 + 10:y1 - 10, x0 + 10:x1 - 10].astype(int) - plate[y0 + 10:y1 - 10, x0 + 10:x1 - 10].astype(int)).max()), 0)

    def test_a_missing_occluder_frame_or_settings_without_frames_stops_the_job(self):
        job = occluder_job(self.folder, TABLE, missing=(2,))
        self.assertIn("the occluder matte's frame 2", stopped_with(self, job, OFF))
        half = make_job(os.path.join(self.folder, "half"))
        half["occluder"] = ""
        half["occluder_settings"] = json.dumps({"feather": 1, "dilate": 0})
        self.assertIn("the occluder needs both", stopped_with(self, half, OFF))
        bad = occluder_job(os.path.join(self.folder, "bad"), TABLE, settings={"feather": 9, "dilate": 0})
        self.assertIn("feather", stopped_with(self, bad, OFF))

    def test_left_out_nothing_changes(self):
        job = make_job(self.folder)
        report, _ = run(job, OFF)
        self.assertEqual(report["occluder"], {"asked": False, "applied": False})
        self.assertNotIn(M.OCCLUDER_WARNING, report["warnings"])


if __name__ == "__main__":
    unittest.main()
