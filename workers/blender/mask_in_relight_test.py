"""His take's light brought to the scene's (mask_in_relight.py), on synthetic frames: nothing here is footage of anybody.

Run: /Users/workhard/.avt-venv/bin/python -I workers/blender/mask_in_relight_test.py (from the repo root)

Needs numpy and OpenCV (the worker's Python). No Blender and no ffmpeg. Every picture is made here: a ball on a
block lit by a room light that is known exactly, its normal pass and base colour pass written the way the passes
come (8-bit pictures at the crop's own size), set inside a larger take frame whose other pixels are noise, so a
changed byte outside the crop shows.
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
import guide_geometry as GG  # noqa: E402
import mask_in_relight as M  # noqa: E402
import relight_take as R  # noqa: E402

SCRIPT = os.path.join(HERE, "mask_in_relight.py")
TAKE_W, TAKE_H = 420, 560
CROP_X, CROP_Y, CROP_W, CROP_H = 50, 60, 320, 448
FOCAL = 900.0
ROOM = np.array([[0.62, -0.12, 0.20, 0.18], [0.50, -0.10, 0.17, 0.20], [0.48, -0.11, 0.19, 0.21]])    # B,G,R rows
SUN = {"elevation": 45, "azimuth": 264, "from": "a test"}
LOOK = {"ratio": 6.7, "face_level": 0.85, "saturation": 1, "bounce": 0.2, "rim": 1, "rim_px": 5,
        "sky_colour": [0.95, 1.0, 1.1], "sun_colour": [1.007, 1.0, 0.985], "bounce_colour": [1.1, 1.0, 0.81]}
SET = "00000000-0000-4000-8000-0000000000aa"
SHOT = "00000000-0000-4000-8000-0000000000bb"


def guide(frames=4, count=3, start=1):
    return {"version": 1, "name": "test", "set": {"id": SET, "plan_revision": 1}, "shot_id": SHOT, "frames": frames,
            "camera": {"keys": [{"frame": 1, "at": [-0.05, 2.03, 0.62], "look_at": [0, 0.44, 0.62], "focal": 30}, {"frame": frames, "at": [1.6, 1.2, 0.9], "look_at": [0, 0.44, 0.62], "focal": 40}]},
            "people": [{"name": "him", "kind": "take_card", "at": [0, 0.44, 0], "heading": 180, "height": 1.4, "take_asset_id": SET, "matte_asset_id": SHOT, "start_frame": start, "count": count}]}


def figure():
    """In the crop: a ball (his head) on a block (his body). Returns (normals x right y up z to the camera, matte 0..1)."""
    yy, xx = np.mgrid[:CROP_H, :CROP_W].astype(np.float32)
    cx, cy, radius = 160.0, 170.0, 120.0
    dx, dy = (xx - cx) / radius, -(yy - cy) / radius
    on = dx * dx + dy * dy < 1
    normals = np.where(on[..., None], np.stack([dx, dy, np.sqrt(np.clip(1 - dx * dx - dy * dy, 0, None))], -1), np.array([0.0, 0.6, 0.8], np.float32)).astype(np.float32)
    ball = np.clip((radius - np.hypot(xx - cx, yy - cy)) / 2 + 0.5, 0, 1)
    block = np.clip(np.minimum(np.minimum(xx - 60, 260 - xx), np.minimum(yy - 270, 440 - yy)) / 2 + 0.5, 0, 1)
    return normals, np.maximum(ball, block).astype(np.float32)


def base_colour():
    yy, xx = np.mgrid[:CROP_H, :CROP_W].astype(np.float32)
    wave = 0.5 + 0.5 * np.sin(xx / 23.0) * np.cos(yy / 31.0)
    return np.stack([0.25 + 0.20 * wave, 0.35 + 0.25 * wave, 0.45 + 0.25 * (1 - wave)], -1).astype(np.float32)


def srgb8(linear):
    return np.round(np.clip(R.linear_to_srgb(linear), 0, 1) * 255).astype(np.uint8)


def write_inputs(folder, numbers, brighten=None):
    """The take frames (RGBA, noise outside the crop) and the two passes, numbered as the take's frames are."""
    normals, alpha = figure()
    base = base_colour()
    for name in ("take", "normal", "base"):
        os.makedirs(os.path.join(folder, name), exist_ok=True)
    for n in numbers:
        lit = base * (ROOM[:, 0] + normals @ ROOM[:, 1:].T).astype(np.float32) * (1.0 if brighten is None else brighten.get(n, 1.0))
        picture = np.random.default_rng(n).integers(0, 256, (TAKE_H, TAKE_W, 4), dtype=np.uint8)
        picture[..., 3] = 0
        picture[CROP_Y:CROP_Y + CROP_H, CROP_X:CROP_X + CROP_W, :3] = srgb8(lit)
        picture[CROP_Y:CROP_Y + CROP_H, CROP_X:CROP_X + CROP_W, 3] = np.round(alpha * 255)
        cv2.imwrite(os.path.join(folder, "take", M.FRAME_PATTERN % n), picture)
        cv2.imwrite(os.path.join(folder, "normal", M.FRAME_PATTERN % n), np.round((normals[..., ::-1] + 1) / 2 * 255).astype(np.uint8))
        cv2.imwrite(os.path.join(folder, "base", M.FRAME_PATTERN % n), srgb8(base))


def request(**over):
    said = {"crop": {"x": CROP_X, "y": CROP_Y}, "take_focal_px": FOCAL, "camera_frame": 1, "self_shade": 1, "head_box": None, "look": dict(LOOK), "sun": dict(SUN),
            "passes": {"normal": {"asset_id": "n", "sha256": "a" * 64}, "base_colour": {"asset_id": "b", "sha256": "b" * 64}}}
    said.update(over)
    return said


def read(folder, n):
    return cv2.imread(os.path.join(folder, "take", M.FRAME_PATTERN % n), cv2.IMREAD_UNCHANGED)


def relight(folder, the_guide, the_request):
    """The script as the worker runs it. Returns (exit code, stdout, stderr, record)."""
    files = {}
    for name, value in (("guide", the_guide), ("relight", the_request)):
        files[name] = os.path.join(folder, f"{name}.json")
        with open(files[name], "w") as fh:
            json.dump(value, fh)
    out = os.path.join(folder, "relight_done.json")
    ran = subprocess.run([sys.executable, "-I", SCRIPT, "--guide", files["guide"], "--take-dir", os.path.join(folder, "take"), "--normal-dir", os.path.join(folder, "normal"),
                          "--base-dir", os.path.join(folder, "base"), "--relight", files["relight"], "--out", out], capture_output=True, text=True, timeout=300)
    record = None
    if ran.returncode == 0:
        with open(out) as fh:
            record = json.load(fh)
    return ran.returncode, ran.stdout, ran.stderr, record


class Folder(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.mkdtemp(prefix="avt-maskin-relight-")
        self.addCleanup(shutil.rmtree, self.folder, True)


class Relit(Folder):
    def expected(self, before, the_guide, the_request, numbers):
        """The module's own answer for these inputs, worked here: what the script has to have written."""
        normals_true, _alpha = figure()
        camera = GG.camera_track(the_guide)[the_request["camera_frame"] - 1]
        up, sun = R.view_vectors(np.array(camera["rotation"]), M.sun_direction(SUN["elevation"], SUN["azimuth"]), (CROP_X + CROP_W / 2, CROP_Y + CROP_H / 2), (TAKE_W, TAKE_H), FOCAL)
        look = the_request["look"]
        params = R.RelightParams(ratio=look["ratio"], bounce=look["bounce"], face_level=look["face_level"], rim=look["rim"], rim_px=look["rim_px"], self_shade=the_request["self_shade"],
                                 sky_colour=tuple(look["sky_colour"][::-1]), sun_colour=tuple(look["sun_colour"][::-1]), bounce_colour=tuple(look["bounce_colour"][::-1]))
        crop = (slice(CROP_Y, CROP_Y + CROP_H), slice(CROP_X, CROP_X + CROP_W))
        normals = R.decode_normals(np.round((normals_true[..., ::-1] + 1) / 2 * 255).astype(np.uint8))
        base = R.srgb_to_linear(srgb8(base_colour()).astype(np.float32) / 255)
        room_s, clip_s, boxes = [], [], []
        for n in M.sample_frames(numbers):
            colour, alpha = before[n][crop][..., :3], R.matte_to_unit(before[n][crop][..., 3])
            linear = R.srgb_to_linear(colour.astype(np.float32) / 255)
            boxes.append(R.head_box_from_matte(alpha))
            room_s.append((linear, base, normals, R.solid_core(alpha)))
            clip_s.append((linear, normals, alpha))
        room = R.fit_room_light(room_s, boxes).room
        constants = R.clip_constants(clip_s, room, up, sun, boxes, params)
        out = {}
        for n in numbers:
            colour, alpha = before[n][crop][..., :3], R.matte_to_unit(before[n][crop][..., 3])
            extended = R.extend_ratio(R.relight_ratio(normals, alpha, room, up, sun, constants, params), alpha)
            want = before[n].copy()
            want[crop][..., :3] = R.apply_relight(np.ascontiguousarray(colour), extended.ratio, look["saturation"], extended.weight)
            out[n] = want
        return out, up, sun, constants

    def test_every_frame_is_his_take_times_the_modules_ratio_inside_the_crop_and_every_other_byte_is_kept(self):
        write_inputs(self.folder, [1, 2, 3])
        before = {n: read(self.folder, n) for n in (1, 2, 3)}
        code, out, err, record = relight(self.folder, guide(), request())
        self.assertEqual((code, err), (0, ""))
        want, up, sun, constants = self.expected(before, guide(), request(), [1, 2, 3])
        crop = (slice(CROP_Y, CROP_Y + CROP_H), slice(CROP_X, CROP_X + CROP_W))
        for n in (1, 2, 3):
            after = read(self.folder, n)
            self.assertTrue(np.array_equal(after, want[n]), f"frame {n}")
            self.assertTrue(np.array_equal(after[..., 3], before[n][..., 3]))             # his matte, byte for byte
            outside = np.ones((TAKE_H, TAKE_W), bool)
            outside[crop] = False
            self.assertTrue(np.array_equal(after[outside], before[n][outside]))           # outside the crop, byte for byte
            self.assertGreater(int((after[crop][..., :3] != before[n][crop][..., :3]).any(-1).sum()), 40000)
        self.assertTrue(record["applied"] and record["asked"])
        self.assertEqual((record["take_size"], record["crop"], record["take_frames_written"]), ([TAKE_W, TAKE_H], [CROP_X, CROP_Y, CROP_W, CROP_H], 3))
        self.assertEqual(record["proof"]["written_levels"], 0)
        self.assertLessEqual(record["proof"]["multiply_levels"], 1)
        self.assertGreater(record["proof"]["pixels"], 3 * 60000)
        self.assertTrue(np.allclose(record["sun"]["view"], sun, atol=1e-5) and np.allclose(record["sun"]["up_view"], up, atol=1e-5))
        self.assertEqual(record["sun"]["words"], "from behind him, 45 degrees up, a little to screen right")
        self.assertIn("computed, not typed", record["sun"]["computed_from"])
        self.assertTrue(np.allclose(record["constants"]["white"], constants.white[::-1], atol=1e-5))
        self.assertAlmostEqual(record["constants"]["exposure"], constants.exposure, places=5)
        self.assertIn("his own pixels were multiplied by a smooth light ratio measured from his take and the scene's sun", record["what"])
        self.assertIn("Nothing of him was generated and nothing was drawn", record["what"])
        for word in ("redraw", "repaint", "rebuil", " 3D"):
            self.assertNotIn(word, json.dumps(record))
        said = [line for line in out.splitlines() if line.startswith("MASKIN relight: ")]
        self.assertEqual(said[:-1], [f"MASKIN relight: {line}" for line in record["warnings"]])   # the things to know first, then what was done
        self.assertIn("nothing drawn", said[-1])
        self.assertIn("A test until the owner judges it", said[-1])

    def test_the_ratio_is_said_as_numbers_and_it_is_smooth(self):
        write_inputs(self.folder, [1, 2, 3])
        _code, _out, _err, record = relight(self.folder, guide(), request())
        ratio = record["ratio"]
        self.assertTrue(0.3 < ratio["min"] < ratio["mean"] < ratio["max"] < 2.7)
        self.assertTrue(0 < ratio["largest_step"] <= ratio["max"] - ratio["min"])     # said, with the take frame it is on
        self.assertIn(ratio["largest_step_take_frame"], (1, 2, 3))
        # smooth, as a number: half of all neighbouring solid pixels differ by under half a hundredth here
        self.assertLess(ratio["step_median"], 0.005)
        self.assertIn("how smooth the ratio is", ratio["step_median_what"])
        # and the same number on a rough ratio (a noisy normal pass) is many times that: the line above fails on it
        rough = tempfile.mkdtemp(prefix="avt-maskin-relight-rough-")
        self.addCleanup(shutil.rmtree, rough, True)
        write_inputs(rough, [1, 2, 3])
        for n in (1, 2, 3):
            path = os.path.join(rough, "normal", M.FRAME_PATTERN % n)
            noise = np.random.default_rng(40 + n).integers(-10, 11, (CROP_H, CROP_W, 3))
            cv2.imwrite(path, np.clip(cv2.imread(path).astype(np.int16) + noise, 0, 255).astype(np.uint8))
        _code, _out, _err, noisy = relight(rough, guide(), request())
        self.assertGreater(noisy["ratio"]["step_median"], 0.01)
        self.assertGreater(noisy["ratio"]["step_median"], 5 * ratio["step_median"])
        self.assertIn("his solid pixels", ratio["on"])
        self.assertEqual(len(record["stats"]), 3)
        self.assertAlmostEqual(record["stats"][0]["face_ratio"], 0.85, delta=0.03)   # his face in shade sits at the face level
        self.assertEqual(len(record["room"]["light"]), 3)
        self.assertLess(float(np.abs(np.array(record["room"]["light"])[::-1] - ROOM).max()), 0.03)   # red, green, blue rows: the room it was lit by
        self.assertEqual(record["self_shade"]["strength"], 1)
        self.assertEqual(record["self_shade"]["limit"], R.SELF_SHADE_LIMIT)
        self.assertEqual(record["limits"], M.LIMITS)

    def test_the_ratios_mean_is_said_for_every_frame_and_passes_that_flicker_are_warned_of(self):
        write_inputs(self.folder, [1, 2, 3])
        _code, out, _err, record = relight(self.folder, guide(), request())
        frames = record["frames"]
        self.assertEqual(frames["take_frames"], [1, 2, 3])
        self.assertEqual(len(frames["mean"]), 3)
        self.assertEqual(len(set(frames["mean"])), 1)                    # the same passes on every frame: the same mean
        self.assertAlmostEqual(frames["mean"][0], record["ratio"]["mean"], delta=1e-3)
        self.assertEqual((frames["largest_change_pct"], frames["largest_change_take_frames"]), (0.0, [None, None]))
        self.assertFalse(any("flicker" in line for line in record["warnings"]))
        self.assertIn("set once for the clip", record["constants"]["what"])
        self.assertNotIn("pump", json.dumps(record))
        # a normal pass that leans on one frame: the ratio's mean moves on that frame, and it is said
        again = tempfile.mkdtemp(prefix="avt-maskin-relight-flicker-")
        self.addCleanup(shutil.rmtree, again, True)
        write_inputs(again, [1, 2, 3])
        path = os.path.join(again, "normal", M.FRAME_PATTERN % 2)
        leaning = cv2.imread(path).astype(np.float32)
        leaning[..., 2] = np.clip(leaning[..., 2] + 40, 0, 255)         # the red channel is x: every normal leans to the right
        cv2.imwrite(path, leaning.astype(np.uint8))
        _code, out, _err, moved = relight(again, guide(), request())
        self.assertGreater(moved["frames"]["largest_change_pct"], M.FRAME_CHANGE_WARN)
        self.assertEqual(moved["frames"]["largest_change_take_frames"], [1, 2])
        line = f"The ratio's mean on him changes by {M.short(moved['frames']['largest_change_pct'])}% between take frames 1 and 2: the passes flicker, so his shading can boil. Watch it in motion."
        self.assertIn(line, moved["warnings"])
        self.assertIn(f"MASKIN relight: {line}", out)

    def test_the_crop_used_and_the_passes_size_are_said_and_that_the_size_came_from_the_pass(self):
        write_inputs(self.folder, [1, 2, 3])
        passes = {"normal": {"asset_id": "n", "sha256": "a" * 64, "frames": 3, "fps": 24, "width": CROP_W, "height": CROP_H}, "base_colour": {"asset_id": "b", "sha256": "b" * 64, "frames": 3, "fps": 24, "width": CROP_W, "height": CROP_H}}
        _code, _out, _err, record = relight(self.folder, guide(), request(passes=passes))
        self.assertEqual(record["crop"], [CROP_X, CROP_Y, CROP_W, CROP_H])
        self.assertEqual(record["pass_size"], [CROP_W, CROP_H])
        self.assertEqual(record["passes"], passes)
        self.assertEqual(record["warnings"][0], f"The crop's size ({CROP_W} by {CROP_H}) was taken from the pass's own picture: his take was relit from x {CROP_X}, y {CROP_Y} to x {CROP_X + CROP_W}, y {CROP_Y + CROP_H}. "
                         "Passes made at another crop than crop_x and crop_y would lay the light off him, and this job cannot tell.")

    def test_a_camera_off_his_cards_front_is_measured_and_warned_of(self):
        write_inputs(self.folder, [1, 2, 3])
        _code, _out, _err, record = relight(self.folder, guide(), request())
        camera = record["sun"]["camera"]
        self.assertLess(camera["card_angle"], M.CARD_ANGLE_WARN)            # the guide's first camera stands in front of him
        self.assertEqual((abs(camera["tilt"]), abs(camera["roll"])), (0.0, 0.0))
        self.assertFalse(any("off his card's front" in line for line in record["warnings"]))
        # the guide's last camera stands well to his side and above him
        aside = tempfile.mkdtemp(prefix="avt-maskin-relight-aside-")
        self.addCleanup(shutil.rmtree, aside, True)
        write_inputs(aside, [1, 2, 3])
        the_guide = guide()
        _code, _out, _err, turned = relight(aside, the_guide, request(camera_frame=4))
        camera = turned["sun"]["camera"]
        track = GG.camera_track(the_guide)[3]
        card = GG.card_corners((0, 0.44, 0), 180, 1.4, TAKE_W / TAKE_H)
        self.assertAlmostEqual(camera["card_angle"], GG.card_angle(track["at"], card), delta=0.06)
        self.assertGreater(camera["card_angle"], 45)
        self.assertGreater(camera["tilt"], 5)                               # it looks down at him
        self.assertIn(f"The sun was placed with a camera {M.short(camera['card_angle'])} degrees off his card's front: it is that far wrong around him; pick a camera_frame where the camera faces him.", turned["warnings"])

    def test_highlights_the_relight_clips_are_counted_and_warned_of(self):
        write_inputs(self.folder, [1, 2, 3])
        before = {n: read(self.folder, n) for n in (1, 2, 3)}
        _code, _out, _err, record = relight(self.folder, guide(), request(look=dict(LOOK, face_level=2.0)))
        crop = (slice(CROP_Y, CROP_Y + CROP_H), slice(CROP_X, CROP_X + CROP_W))
        pixels = solid_px = 0
        for n in (1, 2, 3):
            solid = before[n][crop][..., 3] >= 250
            was, now = before[n][crop][..., :3][solid].max(-1), read(self.folder, n)[crop][..., :3][solid].max(-1)
            pixels, solid_px = pixels + int(((now >= 255) & (was < 255)).sum()), solid_px + int(solid.sum())
        clipped = record["clipped"]
        self.assertEqual((clipped["pixels"], clipped["solid_pixels"]), (pixels, solid_px))
        self.assertAlmostEqual(clipped["share_pct"], pixels / solid_px * 100, delta=0.001)
        self.assertGreater(clipped["share_pct"], 5)
        self.assertIn(f"{M.short(clipped['share_pct'])}% of his solid pixels reached full white after the relight and were not there before ({pixels} of {solid_px}): his highlights are clipped. Lower face_level or ratio.", record["warnings"])
        # a lower face level clips next to nothing, and nothing is warned of
        low = tempfile.mkdtemp(prefix="avt-maskin-relight-low-")
        self.addCleanup(shutil.rmtree, low, True)
        write_inputs(low, [1, 2, 3])
        _code, _out, _err, gentle = relight(low, guide(), request(look=dict(LOOK, face_level=0.5)))
        self.assertLess(gentle["clipped"]["share_pct"], M.CLIPPED_WARN)
        self.assertFalse(any("clipped" in line for line in gentle["warnings"]))

    def test_a_saturation_other_than_one_is_said_where_the_relight_is_said(self):
        write_inputs(self.folder, [1, 2, 3])
        _code, out, _err, record = relight(self.folder, guide(), request(look=dict(LOOK, saturation=1.3)))
        self.assertIn("(his room's light on his surface), and his colour's strength was scaled by 1.3 about each pixel's own brightness (saturation). Nothing of him was generated", record["what"])
        self.assertIn("and his colour's strength was scaled by 1.3", [l for l in out.splitlines() if "his own pixels multiplied" in l][0])
        plain = tempfile.mkdtemp(prefix="avt-maskin-relight-plain-")
        self.addCleanup(shutil.rmtree, plain, True)
        write_inputs(plain, [1, 2, 3])
        _code, _out, _err, one = relight(plain, guide(), request())
        self.assertNotIn("colour's strength", one["what"])
        self.assertIn("(his room's light on his surface). Nothing of him was generated", one["what"])

    def test_the_two_numbers_are_the_clips_so_a_brighter_frame_stays_brighter_by_as_much(self):
        write_inputs(self.folder, [1, 2, 3], brighten={2: 1.3})
        before = {n: read(self.folder, n) for n in (1, 2, 3)}
        _code, _out, _err, record = relight(self.folder, guide(), request(self_shade=0))
        self.assertEqual(len(record["constants"]["frames"]), 3)
        self.assertEqual(record["self_shade"]["limit"], R.KNOWN_LIMIT)
        core = np.zeros((TAKE_H, TAKE_W), bool)
        core[CROP_Y + 120:CROP_Y + 220, CROP_X + 110:CROP_X + 210] = True          # well inside his head
        lin = lambda p: R.srgb_to_linear(p[core][:, :3].astype(np.float32) / 255).astype(np.float64).mean()
        gain_before = lin(before[2]) / lin(before[1])
        gain_after = lin(read(self.folder, 2)) / lin(read(self.folder, 1))
        self.assertAlmostEqual(gain_before, 1.3, delta=0.02)
        self.assertAlmostEqual(gain_after, gain_before, delta=0.03)      # not pulled back to the others: one hold for the clip

    def test_the_colours_are_red_green_blue_in_the_request(self):
        write_inputs(self.folder, [1, 2, 3])
        relight(self.folder, guide(), request(self_shade=0))
        neutral = read(self.folder, 1)
        shutil.rmtree(os.path.join(self.folder, "take"))
        write_inputs(self.folder, [1, 2, 3])
        look = dict(LOOK, sky_colour=[1.5, 1.0, 0.6])                     # a red sky (the sun's own colour is lost where the knee holds it)
        _code, _out, _err, record = relight(self.folder, guide(), request(self_shade=0, look=look))
        red = read(self.folder, 1)
        head = (slice(CROP_Y + 60, CROP_Y + 280), slice(CROP_X + 50, CROP_X + 270))   # his head, sunlit top and shaded face
        on = red[head][..., 3] > 250
        warmth = lambda p: float(p[head][..., 2][on].astype(np.float64).mean() - p[head][..., 0][on].astype(np.float64).mean())   # red less blue (B,G,R on disk)
        self.assertGreater(warmth(red), warmth(neutral) + 4)             # the first of the three numbers is red
        self.assertEqual(record["look"]["sky_colour"], [1.5, 1.0, 0.6])

    def test_the_take_camera_is_the_guides_camera_on_the_frame_named(self):
        write_inputs(self.folder, [1, 2, 3])
        _code, _out, _err, first = relight(self.folder, guide(), request(self_shade=0))
        shutil.rmtree(os.path.join(self.folder, "take"))
        write_inputs(self.folder, [1, 2, 3])
        _code, _out, _err, last = relight(self.folder, guide(), request(self_shade=0, camera_frame=4))
        self.assertEqual((first["camera_frame"], last["camera_frame"]), (1, 4))
        self.assertGreater(float(np.abs(np.array(first["sun"]["view"]) - np.array(last["sun"]["view"])).max()), 0.2)
        self.assertEqual(first["sun"]["world"], last["sun"]["world"])
        self.assertIn("to screen left", last["sun"]["words"])            # from the last key the camera has gone round to his side

    def test_a_take_frame_held_at_the_end_is_relit_once(self):
        write_inputs(self.folder, [5, 6])
        _code, _out, _err, record = relight(self.folder, guide(frames=6, count=2, start=5), request())
        self.assertEqual((record["take_frames_written"], record["sampled_take_frames"]), (2, [5, 6]))

    def test_a_head_box_given_wins_over_the_one_read_off_his_matte(self):
        write_inputs(self.folder, [1, 2, 3])
        _code, _out, _err, read_off = relight(self.folder, guide(), request())
        self.assertEqual(read_off["head_box"]["from"], "his matte")
        x0, y0, x1, y1 = read_off["head_box"]["take_px"][0]
        self.assertEqual((y0, y1 - y0), (CROP_Y + 50, 79))               # the top fifth of his 391 rows, in pixels of the take
        self.assertTrue(CROP_X + 44 <= x0 <= CROP_X + 50 and CROP_X + 270 <= x1 <= CROP_X + 276)   # the ball's width 79 rows down
        shutil.rmtree(os.path.join(self.folder, "take"))
        write_inputs(self.folder, [1, 2, 3])
        box = [CROP_X + 60, CROP_Y + 70, CROP_X + 260, CROP_Y + 270]
        _code, _out, _err, given = relight(self.folder, guide(), request(head_box=box))
        self.assertEqual((given["head_box"]["from"], given["head_box"]["take_px"]), ("given on this render", [box, box, box]))


class NotRun(Folder):
    def test_a_head_with_too_few_pixels_changes_nothing_says_so_and_the_job_goes_on(self):
        write_inputs(self.folder, [1, 2, 3])
        before = {n: read(self.folder, n) for n in (1, 2, 3)}
        tiny = [CROP_X + 150, CROP_Y + 150, CROP_X + 170, CROP_Y + 170]              # 400 pixels: under the 2,000 needed
        code, out, err, record = relight(self.folder, guide(), request(head_box=tiny))
        self.assertEqual((code, err), (0, ""))
        self.assertEqual((record["asked"], record["applied"], record["reason"], record["take_frames_written"]), (True, False, "too_few_pixels", 0))
        self.assertIn("his room's light cannot be read", record["why"])
        self.assertIn("was NOT run", record["what"])
        self.assertIn("His take is laid with the light it was filmed in", record["what"])
        for n in (1, 2, 3):
            self.assertTrue(np.array_equal(read(self.folder, n), before[n]))
        self.assertIn("MASKIN relight: asked for and NOT run", out)

    def test_a_crop_that_leaves_the_take_stops_it_in_words_and_changes_nothing(self):
        write_inputs(self.folder, [1, 2, 3])
        before = read(self.folder, 1)
        code, _out, err, _record = relight(self.folder, guide(), request(crop={"x": 200, "y": 60}))
        self.assertEqual(code, 1)
        self.assertTrue(err.startswith("He was not masked in: his take's light was not brought to the scene's ("))
        self.assertIn("reaches outside his take's picture (420 by 560)", err)
        self.assertTrue(np.array_equal(read(self.folder, 1), before))

    def test_a_pass_with_a_frame_missing_or_of_another_size_stops_it_in_words(self):
        write_inputs(self.folder, [1, 2, 3])
        os.remove(os.path.join(self.folder, "normal", M.FRAME_PATTERN % 2))
        code, _out, err, _record = relight(self.folder, guide(), request())
        self.assertEqual(code, 1)
        self.assertIn("the normal pass has no frame for take frame 2", err)
        write_inputs(self.folder, [1, 2, 3])
        small = cv2.imread(os.path.join(self.folder, "base", M.FRAME_PATTERN % 1))[:-10]
        cv2.imwrite(os.path.join(self.folder, "base", M.FRAME_PATTERN % 1), small)
        code, _out, err, _record = relight(self.folder, guide(), request())
        self.assertEqual(code, 1)
        self.assertIn("the two are one crop of his take", err)

    def test_a_request_out_of_its_bounds_and_a_camera_frame_past_the_guide_stop_it_in_words(self):
        write_inputs(self.folder, [1, 2, 3])
        for bad, words in ((request(take_focal_px=5), "take_focal_px has to be a number from 100"), (request(look=dict(LOOK, ratio=400)), "ratio has to be a number from 1 to 40"),
                           (request(look=dict(LOOK, sun_colour=[1, 1])), "sun_colour has to be three numbers: red, green, blue"), (request(head_box=[10, 10, 10, 40]), "head box is empty"),
                           (request(camera_frame=9), "names guide frame 9 for the take's camera and the guide has 4 frames")):
            code, _out, err, _record = relight(self.folder, guide(), bad)
            self.assertEqual(code, 1, words)
            self.assertIn(words, err)

    def test_the_largest_step_is_between_neighbours_that_are_both_solid(self):
        ratio = np.ones((6, 8, 3), np.float32)
        ratio[:, 4:] = 1.5                                                # a line down the middle: a step of 0.5
        ratio[2, 1, 1] = 1.2                                              # and one pixel 0.2 off, on one channel
        solid = np.ones((6, 8), bool)
        self.assertAlmostEqual(M.largest_step(ratio, solid), 0.5, places=6)
        solid[:, 4] = False                                               # the line is no longer between two solid pixels
        self.assertAlmostEqual(M.largest_step(ratio, solid), 0.2, places=6)
        self.assertEqual(M.largest_step(ratio, np.zeros((6, 8), bool)), 0.0)

    def test_the_sun_is_the_plans_rule_and_the_sampled_frames_hold_the_first_middle_and_last(self):
        self.assertTrue(np.allclose(M.sun_direction(45, 264), [-0.07391, -0.70323, 0.70711], atol=1e-5))
        self.assertTrue(np.allclose(M.sun_direction(90, 0), [0, 0, 1], atol=1e-9))
        self.assertEqual(M.sample_frames(list(range(10, 211))), [10, 60, 110, 160, 210])
        self.assertEqual(M.sample_frames([7, 7, 8]), [7, 8])
        self.assertEqual(M.sample_frames([3]), [3])


if __name__ == "__main__":
    unittest.main()
