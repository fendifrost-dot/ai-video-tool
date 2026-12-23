"""A shot guide, rendered in Blender on a tiny set with a synthetic take, and the frames read back.

Run: cd workers/blender && python -m unittest shot_guide_test

Blender is found the way the worker finds it (set_build_test.find_blender). With no Blender on the machine
every test here is skipped. The set is a floor, a crate and a post from the terrace fixture's materials. The
"take" is guide_fixture's: coloured frames with a matte, nothing of anybody. A guide has two fixed sizes, so
the frames are 720 by 1280; there are four of them a render, at 1 sample.

AVT_GUIDE_MEASURES=<file> writes the numbers these tests measured to that file as JSON.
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
from set_build_test import BLENDER, FIXTURE  # noqa: E402

SCRIPT = os.path.join(HERE, "shot_guide.py")
SET = "00000000-0000-4000-8000-0000000000aa"
SHOT = "00000000-0000-4000-8000-0000000000bb"
# the take card's two assets: a guide names ids, never a folder
TAKE_ID = "00000000-0000-4000-8000-0000000000c1"
MATTE_ID = "00000000-0000-4000-8000-0000000000c2"
WIDTH, HEIGHT = 720, 1280
TAKE = (270, 480)
MEASURES = {}


def tearDownModule():
    path = os.environ.get("AVT_GUIDE_MEASURES")
    if path and MEASURES:
        with open(path, "w") as fh:
            json.dump(MEASURES, fh, indent=1, sort_keys=True)


def tiny_plan(**over):
    with open(FIXTURE) as fh:
        base = json.load(fh)
    ground = dict(base["ground"], level=0.0, radius=100.0, horizon_top=20.0)
    ground.pop("note", None)
    wood = next(name for name, spec in base["materials"].items() if spec["kind"] == "aged_wood")
    materials = dict(base["materials"], marker={"kind": "plain", "colour": [0.9, 0.05, 0.05], "roughness": 0.9})
    plan = {"version": 1, "name": "tiny", "materials": materials, "sky": json.loads(json.dumps(base["sky"])), "ground": ground,
            "objects": [{"name": "crate", "kind": "box", "at": [6, 0, 0], "size": [2, 2, 2], "material": wood},
                        # a red post in front of the card's body, between it and the camera
                        {"name": "post", "kind": "box", "at": [0.15, -0.5, 0], "size": [0.1, 0.1, 0.6], "material": "marker"}]}
    plan.update(over)
    return plan


def base_guide(**over):
    guide = {"version": 1, "name": "test", "set": {"id": SET, "plan_revision": 1}, "shot_id": SHOT, "frames": 4,
             "camera": {"keys": [{"frame": 1, "at": [0, -3, 0.9], "look_at": [0, 0, 0.9], "focal": 35}, {"frame": 4, "at": [0, -2.4, 0.85], "look_at": [0, 0, 0.85], "focal": 40}]},
             "people": [
                 {"name": "him", "kind": "take_card", "at": [0, 0, 0], "heading": 0, "height": 1.6, "take_asset_id": TAKE_ID, "matte_asset_id": MATTE_ID, "start_frame": 3, "count": 3},
                 {"name": "guard", "kind": "stand_in", "pose": "standing", "height": 1.8, "at": [0.75, 1.0, 0], "heading": 30, "colour": [0.1, 0.7, 0.1]},
                 {"name": "monk", "kind": "stand_in", "pose": "seated_cross_legged", "height": 1.7, "at": [-0.8, 1.0, 0.25], "heading": -20},
                 {"name": "walker", "kind": "stand_in", "height": 1.6, "heading": 90, "colour": [0.8, 0.8, 0.05], "path": [{"frame": 1, "at": [-1.6, 3, 0]}, {"frame": 4, "at": [-0.4, 3, 0], "heading": 120}]},
             ]}
    guide.update(over)
    return guide


def run_guide(folder, plan, guide, cards=None, extra=(), timeout=900, script=None):
    os.makedirs(folder, exist_ok=True)
    files = {}
    for name, value in (("plan", plan), ("guide", guide), ("cards", cards)):
        if value is None:
            continue
        files[name] = os.path.join(folder, f"{name}.json")
        with open(files[name], "w") as fh:
            json.dump(value, fh)
    out = os.path.join(folder, "out")
    args = ["-P", script or SCRIPT, "--", "--plan", files["plan"], "--guide", files["guide"], "--out", out, "--samples", "1", *extra]
    if cards is not None:
        args += ["--cards", files["cards"]]
    ran = subprocess.run([BLENDER, "--python-exit-code", "1", "-b", "--factory-startup", *args], capture_output=True, text=True, timeout=timeout)
    report = None
    if ran.returncode == 0:
        with open(os.path.join(out, "report.json")) as fh:
            report = json.load(fh)
    return ran, out, report


def picture(out, n):
    import cv2

    image = cv2.imread(os.path.join(out, "frames", "f_%04d.png" % n), cv2.IMREAD_UNCHANGED)
    return image[..., 2::-1].astype(int)      # R, G, B, top row first


def where(guide, n, point):
    """The pixel a point of the world lands on in guide frame n, worked out from the spec alone."""
    row = GG.camera_track(guide)[n - 1]
    col, line, depth = GG.project(point, row["at"], row["rotation"], GG.focal_pixels(row["focal"], HEIGHT), WIDTH, HEIGHT)
    assert depth > 0
    return int(math.floor(line)), int(math.floor(col))


def patch(image, at, half=2):
    r, c = at
    return image[r - half:r + half + 1, c - half:c + half + 1].reshape(-1, 3)


def strip_times(report):
    return {k: v for k, v in report.items() if k != "timings"}


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the guide test is skipped")
class RendersAGuide(unittest.TestCase):
    """One guide rendered three times: twice as it is, and once with the set's sun and look changed."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-shot-guide-test-")
        cls.take = os.path.join(cls.folder, "take")
        F.make_take(cls.take, 6, TAKE[0], TAKE[1], start=1)
        cls.plan, cls.guide = tiny_plan(), base_guide()
        cards = {"him": cls.take}
        cls.ran, cls.out, cls.report = run_guide(os.path.join(cls.folder, "a"), cls.plan, cls.guide, cards)
        cls.again = run_guide(os.path.join(cls.folder, "b"), cls.plan, cls.guide, cards)
        relit = tiny_plan(look={"exposure": 1.0, "contrast": "high"})
        relit["sky"]["sun"].update({"strength": 9.0, "azimuth": 20, "elevation": 12, "colour": [1.0, 0.5, 0.2]})
        cls.relit = run_guide(os.path.join(cls.folder, "c"), relit, cls.guide, cards)
        cls.card = GG.card_corners((0.0, 0.0, 0.0), 0.0, 1.6, TAKE[0] / TAKE[1])

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def setUp(self):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-3000:])

    def test_it_renders_every_frame_three_stills_and_a_report_and_leaves_no_scratch_file(self):
        r = self.report
        self.assertTrue(r["rendered"])
        self.assertEqual((r["frames"], r["fps"], r["width"], r["height"], r["size"]), (4, 24, WIDTH, HEIGHT, "720x1280"))
        self.assertEqual(sorted(os.listdir(os.path.join(self.out, "frames"))), ["f_0001.png", "f_0002.png", "f_0003.png", "f_0004.png"])
        self.assertEqual(picture(self.out, 1).shape, (HEIGHT, WIDTH, 3))
        self.assertEqual(r["stills"], [{"label": "first", "frame": 1, "file": "still_first.png"}, {"label": "middle", "frame": 2, "file": "still_middle.png"}, {"label": "last", "frame": 4, "file": "still_last.png"}])
        for still in r["stills"]:
            with open(os.path.join(self.out, still["file"]), "rb") as a, open(os.path.join(self.out, "frames", "f_%04d.png" % still["frame"]), "rb") as b:
                self.assertEqual(a.read(), b.read())
        self.assertEqual(sorted(n for n in os.listdir(self.out) if n.startswith("tmp_")), [])
        self.assertFalse(any(n.endswith(".blend") for n in os.listdir(self.out)))
        last = next(json.loads(line) for line in reversed(self.ran.stdout.splitlines()) if line.startswith('{"ok"'))
        self.assertIs(last["ok"], True)
        self.assertEqual(last["report"], "report.json")
        self.assertEqual(r["clip"], {"dir": "frames", "pattern": "f_%04d.png", "start": 1, "frames": 4})

    def test_it_is_eevee_with_no_motion_blur_and_no_depth_of_field(self):
        self.assertIn("EEVEE", self.report["engine"])
        self.assertNotIn("CYCLES", self.report["engine"])
        self.assertEqual(self.report["scene"], {"motion_blur": False, "depth_of_field": False, "fps": 24})

    def test_the_camera_the_scene_held_is_the_camera_the_keys_ask_for(self):
        camera = self.report["camera"]
        keys = self.guide["camera"]["keys"]
        self.assertEqual([k["frame"] for k in camera["keys"]], [k["frame"] for k in keys])
        for got, key in zip(camera["keys"], keys):
            self.assertLess(math.dist(got["at"], key["at"]), 1e-5)
            self.assertLess(abs(got["focal"] - key["focal"]), 1e-4)
            want = GG._unit(GG._sub(key["look_at"], key["at"]))
            self.assertLess(math.degrees(math.acos(min(1.0, GG._dot(got["aim"], want)))), 1e-3)
            self.assertLess(got["at_error"], 1e-5)
            self.assertLess(got["aim_error"], 1e-3)
        # and on every frame between the keys, against the track worked out from the spec
        track = GG.camera_track(self.guide)
        worst_at = max(math.dist(a, row["at"]) for a, row in zip(camera["at"], track))
        worst_aim = max(math.degrees(math.acos(min(1.0, GG._dot(a, row["aim"])))) for a, row in zip(camera["aim"], track))
        worst_focal = max(abs(f - row["focal"]) for f, row in zip(camera["focal"], track))
        self.assertLess(worst_at, 2e-5)
        self.assertLess(worst_aim, 2e-3)
        self.assertLess(worst_focal, 1e-4)
        MEASURES["camera"] = {"worst_key_error": camera["worst_key_error"], "worst_at_m_all_frames": worst_at, "worst_aim_degrees_all_frames": worst_aim, "worst_focal_mm_all_frames": worst_focal}
        # the picture agrees: the red post's right edge is in the column the spec's camera puts it in, on both key frames
        worst_edge = 0
        for n in (1, 4):
            image = picture(self.out, n)
            row, col = where(self.guide, n, (0.2, -0.55, 0.3))
            red = [c for c in range(col - 40, col + 40) if is_red(image[row][c])]
            self.assertGreater(len(red), 5)
            worst_edge = max(worst_edge, abs(red[-1] + 1 - col))
        self.assertLessEqual(worst_edge, 1)
        MEASURES["camera"]["post_edge_column_error_px"] = worst_edge

    def test_a_stand_in_has_its_feet_on_the_floor_and_is_the_asked_height(self):
        people = {p["name"]: p for p in self.report["people"]}
        guard, monk, walker = people["guard"], people["monk"], people["walker"]
        self.assertAlmostEqual(guard["box"]["min"][2], 0.0, places=4)
        self.assertAlmostEqual(guard["box"]["max"][2], 1.8, places=4)
        self.assertEqual((guard["pose"], guard["height"], guard["at"], guard["heading"], guard["moves"]), ("standing", 1.8, [0.75, 1.0, 0.0], 30.0, False))
        # seated on something 0.25 m high: it sits on that, and its crown is a seated height above it
        self.assertAlmostEqual(monk["box"]["min"][2], 0.25, places=4)
        self.assertAlmostEqual(monk["box"]["max"][2], 0.25 + GG.SEATED_TOP * 1.7, places=4)
        # the figure is over its place, not beside it
        for person in (guard, monk):
            lo, hi = person["box"]["min"], person["box"]["max"]
            for axis in (0, 1):
                self.assertLess(lo[axis] + 0.05, person["at"][axis])
                self.assertGreater(hi[axis] - 0.05, person["at"][axis])
        self.assertIn("does not animate", guard["limbs"])
        self.assertTrue(walker["moves"])
        self.assertEqual([p[:3] for p in walker["track"]], [[-1.6, 3.0, 0.0], [-1.2, 3.0, 0.0], [-0.8, 3.0, 0.0], [-0.4, 3.0, 0.0]])
        self.assertEqual([p[3] for p in walker["track"]], [90.0, 100.0, 110.0, 120.0])
        MEASURES["stand_in"] = {"standing_feet_z": guard["box"]["min"][2], "standing_top_z": guard["box"]["max"][2], "asked_height": 1.8, "seated_on_z": monk["box"]["min"][2], "seated_top_z": monk["box"]["max"][2],
                                "seated_top_expected": 0.25 + GG.SEATED_TOP * 1.7}
        # the picture agrees: the guard's own green is where its chest is, its top is at its height, and the yellow
        # walker's head is where its path puts it on the first frame and on the last, and was not there before it arrived
        first, last = picture(self.out, 1), picture(self.out, 4)
        self.assertTrue(all(is_green(p) for p in patch(first, where(self.guide, 1, (0.75, 1.0, 1.2)), 1)))
        row, col = where(self.guide, 1, (0.75, 1.0, 1.8))
        green = [r for r in range(row - 30, row + 30) if is_green(first[r][col])]
        self.assertLessEqual(abs(green[0] - row), 2)
        MEASURES["stand_in"]["crown_row_error_px"] = abs(green[0] - row)
        self.assertTrue(all(is_yellow(p) for p in patch(first, where(self.guide, 1, (-1.6, 3.0, 1.45)), 1)))
        self.assertTrue(all(is_yellow(p) for p in patch(last, where(self.guide, 4, (-0.4, 3.0, 1.45)), 1)))
        self.assertFalse(any(is_yellow(p) for p in patch(first, where(self.guide, 1, (-0.4, 3.0, 1.45)), 1)))

    def test_the_card_stands_where_asked_at_the_asked_size(self):
        him = next(p for p in self.report["people"] if p["name"] == "him")
        self.assertEqual(him["kind"], "take_card")
        self.assertAlmostEqual(him["card"]["height"], 1.6, places=4)
        self.assertAlmostEqual(him["card"]["width"], 1.6 * TAKE[0] / TAKE[1], places=4)
        worst = max(math.dist(got, want) for got, want in zip(him["card"]["corners"], self.card["corners"]))
        self.assertLess(worst, 1e-4)
        self.assertEqual(him["card"]["corners"][0], [-0.45, 0.0, 0.0])
        self.assertEqual(him["card"]["corners"][2], [0.45, 0.0, 1.6])
        self.assertIs(him["card"]["lit"], False)
        self.assertIn("one flat view", him["limit"])
        self.assertEqual(him["take"]["picture"], {"width": TAKE[0], "height": TAKE[1]})
        MEASURES["card"] = {"worst_corner_error_m": worst, "height": him["card"]["height"], "width": him["card"]["width"]}
        # the picture agrees: the card's outline in the frame is where the spec's camera puts the matte's own edges
        # (the matte's edge is soft, so the edge is taken where a pixel is nearer the head's colour than what is behind it)
        image = picture(self.out, 4)
        head_top = where(self.guide, 4, self.card["point"](0.5, F.HEAD["cy"] - F.HEAD["ry"]))
        column = image[:, head_top[1]]
        colour, behind = F.head_colour(5), column[head_top[0] - 14]
        rows = [r for r in range(head_top[0] - 14, head_top[0] + 14) if np_dist(column[r], colour) < np_dist(column[r], behind)]
        self.assertLessEqual(abs(rows[0] - head_top[0]), 2)
        MEASURES["card"]["head_top_row_error_px"] = abs(rows[0] - head_top[0])

    def test_each_guide_frame_shows_its_own_take_frame_with_the_takes_own_pixels(self):
        him = next(p for p in self.report["people"] if p["name"] == "him")
        self.assertEqual(him["take"]["frames"], [3, 4, 5, 5])
        self.assertEqual(him["take"]["held_frames"], [[4, 4]])
        self.assertEqual((him["take"]["start_frame"], him["take"]["count"]), (3, 3))
        worst = 0
        for n, take_frame in enumerate(him["take"]["frames"], start=1):
            image = picture(self.out, n)
            head = patch(image, where(self.guide, n, self.card["point"](0.5, 0.15)))
            body = patch(image, where(self.guide, n, self.card["point"](0.35, 0.5)))
            worst = max(worst, int(abs(head - F.head_colour(take_frame)).max()), int(abs(body - F.BODY_COLOUR).max()))
            self.assertLessEqual(int(abs(head - F.head_colour(take_frame)).max()), 1, f"guide frame {n} does not show take frame {take_frame}")
            self.assertLessEqual(int(abs(body - F.BODY_COLOUR).max()), 1)
            # it is not a neighbouring take frame's head
            for other in (take_frame - 1, take_frame + 1):
                self.assertGreater(int(abs(head - F.head_colour(other)).max()), 4)
            # the mouth is where this take frame has it, and nowhere a neighbour has it
            mouth = patch(image, where(self.guide, n, self.card["point"](F.mouth_centre(take_frame), 0.265)), 1)
            self.assertLessEqual(int(abs(mouth - F.MOUTH_COLOUR).max()), 2)
            elsewhere = F.mouth_centre(take_frame) + (0.07 if F.mouth_centre(take_frame) < F.HEAD["cx"] else -0.07)
            self.assertGreater(int(abs(patch(image, where(self.guide, n, self.card["point"](elsewhere, 0.265)), 1) - F.MOUTH_COLOUR).min()), 30)
        MEASURES["take_pixels"] = {"worst_channel_error_of_255": worst, "frames": him["take"]["frames"]}

    def test_no_clear_pixel_of_the_take_shows_and_what_stands_in_front_of_the_card_hides_it(self):
        for n in (1, 4):
            image = picture(self.out, n)
            magenta = int(((image[..., 0] > 170) & (image[..., 2] > 170) & (image[..., 1] < 110)).sum())
            self.assertEqual(magenta, 0, f"frame {n} shows {magenta} pixels of the take's clear colour")
            # the post is between the camera and the card's body: there the picture is the post, not the body
            self.assertTrue(all(is_red(p) for p in patch(image, where(self.guide, n, (0.15, -0.55, 0.3)), 1)))
            # the same point of the card with nothing in front of it would be the body: it is the body just beside the post
            beside = patch(image, where(self.guide, n, self.card["point"](0.35, 0.8)), 1)
            self.assertLessEqual(int(abs(beside - F.BODY_COLOUR).max()), 1)
        MEASURES["take_pixels_clear_colour_shown"] = 0

    def test_the_sets_light_and_look_do_not_reach_the_card(self):
        ran, out, report = self.relit
        self.assertEqual(ran.returncode, 0, ran.stderr[-3000:])
        worst_card, least_set = 0, 999.0
        for n in (1, 4):
            a, b = picture(self.out, n), picture(out, n)
            for point in (self.card["point"](0.5, 0.15), self.card["point"](0.35, 0.5), self.card["point"](0.35, 0.85)):
                at = where(self.guide, n, point)
                worst_card = max(worst_card, int(abs(patch(a, at) - patch(b, at)).max()))
            floor = where(self.guide, n, (-0.48, -0.3, 0.0))
            least_set = min(least_set, np_dist(np_mean(patch(a, floor)), np_mean(patch(b, floor))))
        self.assertEqual(worst_card, 0)
        self.assertGreater(least_set, 20.0)
        MEASURES["unlit"] = {"card_pixel_change_under_a_new_sun_and_look": worst_card, "floor_pixel_change": least_set}

    def test_the_face_width_is_reported_on_every_frame_and_a_small_face_is_flagged(self):
        him = next(p for p in self.report["people"] if p["name"] == "him")
        face = him["face"]
        self.assertEqual(len(face["px"]), 4)
        self.assertIn("matte", face["from"])
        self.assertEqual(face["limit"], 96)
        track = GG.camera_track(self.guide)
        # the fixture's head is 0.26 of the take frame wide; a face is taken as 0.8 of the head
        metres = GG.FACE_OF_HEAD * 2 * F.HEAD["rx"] * him["card"]["width"]
        errors = []
        for px, row in zip(face["px"], track):
            want = metres * GG.focal_pixels(row["focal"], HEIGHT) / abs(row["at"][1])
            errors.append(abs(px - want) / want)
            self.assertLess(abs(px - want) / want, 0.04)
        self.assertLess(face["px"][0], 96)
        self.assertGreater(face["px"][3], 96)
        under = [n + 1 for n, px in enumerate(face["px"]) if px < 96]
        self.assertEqual(face["under_frames"], [[under[0], under[-1]]])
        self.assertEqual(face["under_count"], len(under))
        self.assertEqual(face["least"], min(face["px"]))
        self.assertTrue(any("under 96 pixels" in w for w in self.report["warnings"]))
        # square-on all the way: no angle warning
        self.assertLess(him["angle"]["most"], 10.0)
        self.assertEqual(him["angle"]["warn_frames"], [])
        MEASURES["face"] = {"px": face["px"], "worst_relative_error_vs_independent_estimate": max(errors), "under_frames": face["under_frames"]}
        # the head in the picture is as wide as the report's arithmetic says: its colour spans about px / 0.8
        image = picture(self.out, 4)
        row, _col = where(self.guide, 4, self.card["point"](0.5, F.HEAD["cy"]))
        colour = F.head_colour(5)
        _r, left = where(self.guide, 4, self.card["point"](F.HEAD["cx"] - F.HEAD["rx"] - 0.06, F.HEAD["cy"]))
        _r, right = where(self.guide, 4, self.card["point"](F.HEAD["cx"] + F.HEAD["rx"] + 0.06, F.HEAD["cy"]))
        cols = [c for c in range(left, right + 1) if np_dist(image[row][c], colour) < min(np_dist(image[row][c], image[row][left]), np_dist(image[row][c], image[row][right]))]
        self.assertAlmostEqual((cols[-1] - cols[0] + 1) * GG.FACE_OF_HEAD, face["px"][3], delta=0.03 * face["px"][3])
        MEASURES["face"]["head_width_in_the_picture_px"] = cols[-1] - cols[0] + 1

    def test_no_void_and_no_frame_inside_anything_from_in_front_of_the_card(self):
        self.assertEqual(self.report["void"]["frames"], [])
        self.assertEqual(self.report["void"]["pixels"], WIDTH * HEIGHT)
        self.assertEqual(self.report["inside_frames"], [])
        self.assertEqual(self.report["under_ground_frames"], [])
        self.assertEqual(self.report["set"]["textures_left_out"], [])

    def test_the_same_guide_renders_the_same_report_and_the_same_pixels(self):
        ran, out, report = self.again
        self.assertEqual(ran.returncode, 0, ran.stderr[-3000:])
        self.assertEqual(strip_times(report), strip_times(self.report))
        worst = max(int(abs(picture(self.out, n) - picture(out, n)).max()) for n in range(1, 5))
        MEASURES["determinism"] = {"report_equal_but_for_timings": True, "worst_pixel_difference_of_255": worst}
        self.assertLessEqual(worst, 1)


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the guide test is skipped")
class CountsVoidOnTheSetAlone(unittest.TestCase):
    """From above the far band the camera looks past the floor's edge at nothing. A person in front of that
    nothing does not hide it from the count: the void is the set's own."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-shot-guide-void-")
        keys = [{"frame": 1, "at": [0, 0, 80], "heading": 0, "tilt": 10, "focal": 36}, {"frame": 2, "at": [0, 0, 80], "heading": 0, "tilt": 12, "focal": 36}]
        giant = {"name": "giant", "kind": "stand_in", "height": 3.0, "at": [0, -2.5, 77.5], "heading": 180}
        cls.with_person = run_guide(os.path.join(cls.folder, "a"), tiny_plan(), base_guide(frames=2, camera={"keys": keys}, people=[giant]))
        cls.alone = run_guide(os.path.join(cls.folder, "b"), tiny_plan(), base_guide(frames=2, camera={"keys": keys}, people=[]))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def test_void_is_counted_and_a_person_does_not_cover_it(self):
        for ran, _out, _report in (self.with_person, self.alone):
            self.assertEqual(ran.returncode, 0, ran.stderr[-3000:])
        void = self.with_person[2]["void"]
        self.assertEqual([f["frame"] for f in void["frames"]], [1, 2])
        self.assertGreater(void["frames"][0]["void"], 0.05 * WIDTH * HEIGHT)
        self.assertEqual(void["void_pixels"], sum(f["void"] for f in void["frames"]))
        self.assertEqual(void["worst"], max(void["frames"], key=lambda f: f["void"]))
        self.assertEqual(void["frames"], self.alone[2]["void"]["frames"])
        # the giant is in the picture, over part of that void: the frames differ, the count does not
        a, b = picture(self.with_person[1], 1), picture(self.alone[1], 1)
        covered = int((abs(a - b).max(axis=2) > 20).sum())
        self.assertGreater(covered, 2000)
        self.assertTrue(any("show void" in w for w in self.with_person[2]["warnings"]))
        MEASURES["void"] = {"frames": void["frames"], "pixels_the_person_covers_in_the_picture": covered, "same_count_with_and_without_the_person": True}


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the guide test is skipped")
class ReportsWithoutRendering(unittest.TestCase):
    """--no-render: the scene is built and the camera is moved through it, and no picture is made."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-shot-guide-dry-")
        # through the crate (x 5 to 7), under the ground, and into the guard
        keys = [{"frame": 1, "at": [3, 0, 1], "heading": 90, "tilt": 0, "focal": 30}, {"frame": 9, "at": [7.5, 0, 1], "heading": 90, "tilt": 0, "focal": 30},
                {"frame": 12, "at": [9, 0, -0.5], "heading": 90, "tilt": 0, "focal": 30}, {"frame": 16, "at": [0.75, 6, 1.2], "heading": 0, "tilt": 0, "focal": 30},
                {"frame": 20, "at": [0.75, 1.0, 1.2], "heading": 0, "tilt": 0, "focal": 30}]
        people = [p for p in base_guide()["people"] if p["name"] == "guard"]
        cls.guide = base_guide(frames=20, size="1080x1920", camera={"keys": keys, "interpolation": "smooth", "shake": {"amplitude": 0.5, "seed": 3}}, people=people)
        cls.ran, cls.out, cls.report = run_guide(os.path.join(cls.folder, "a"), tiny_plan(), cls.guide, extra=["--no-render"])

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def setUp(self):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-3000:])

    def test_nothing_is_rendered_and_the_report_says_so(self):
        self.assertIs(self.report["rendered"], False)
        self.assertEqual(self.report["clip"]["frames"], 0)
        self.assertEqual(os.listdir(os.path.join(self.out, "frames")), [])
        self.assertEqual((self.report["width"], self.report["height"], self.report["size"]), (1080, 1920, "1080x1920"))
        self.assertEqual(self.report["stills"], [])

    def test_a_camera_inside_an_object_or_a_person_or_under_the_ground_is_reported_and_the_job_finishes(self):
        inside = {f["frame"]: f["object"] for f in self.report["inside_frames"]}
        track = GG.camera_track(self.guide)
        in_crate = [n for n in range(1, 21) if 5.0 < track[n - 1]["at"][0] < 7.0 and abs(track[n - 1]["at"][1]) < 1.0 and 0.0 < track[n - 1]["at"][2] < 2.0]
        self.assertGreaterEqual(len(in_crate), 2)
        for n in in_crate:
            self.assertEqual(inside.get(n), "crate", f"frame {n}")
        self.assertEqual(inside.get(1), None)
        self.assertEqual(inside.get(20), "person guard")
        under = [n for n in range(1, 21) if track[n - 1]["at"][2] < 0.0]
        self.assertIn(12, under)
        self.assertEqual(self.report["under_ground_frames"], [[under[0], under[-1]]])
        self.assertTrue(any("inside an object" in w for w in self.report["warnings"]))
        self.assertTrue(any("under the ground" in w for w in self.report["warnings"]))
        MEASURES["inside"] = {"inside_frames": self.report["inside_frames"], "under_ground_frames": self.report["under_ground_frames"]}

    def test_a_smooth_shaken_move_still_stands_on_its_keys(self):
        camera = self.report["camera"]
        self.assertEqual(camera["interpolation"], "smooth")
        self.assertEqual((camera["shake"]["amplitude"], camera["shake"]["seed"]), (0.5, 3))
        self.assertEqual(len(camera["shake"]["turns"]), 20)
        for got, key in zip(camera["keys"], self.guide["camera"]["keys"]):
            self.assertLess(math.dist(got["at"], key["at"]), 1e-5)
            # the aim is the key's heading, turned by no more than the shake
            self.assertLessEqual(math.degrees(math.acos(min(1.0, GG._dot(got["aim"], GG.aim_of(key["heading"], key["tilt"]))))), 0.5 * math.sqrt(2) + 1e-3)
            self.assertLess(got["aim_error"], 1e-3)


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the guide test is skipped")
class RefusesABadGuide(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-shot-guide-bad-")
        cls.take = os.path.join(cls.folder, "take")
        F.make_take(cls.take, 2, 64, 96, start=1)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def refused(self, name, guide, words, cards=None, plan=None):
        ran, out, _report = run_guide(os.path.join(self.folder, name), plan or tiny_plan(), guide, cards, extra=["--no-render"])
        self.assertEqual(ran.returncode, 1, f"{name}: {ran.stdout[-500:]}")
        said = [line for line in ran.stderr.splitlines() if line.startswith("The guide was not rendered:")]
        self.assertEqual(len(said), 1, ran.stderr[-1500:])
        self.assertIn(words, said[0])
        self.assertFalse(os.path.exists(os.path.join(out, "report.json")))

    def test_each_bad_guide_stops_with_one_sentence_and_writes_no_report(self):
        card = {"name": "him", "kind": "take_card", "at": [0, 0, 0], "heading": 0, "height": 1.6, "take_asset_id": TAKE_ID, "matte_asset_id": MATTE_ID, "start_frame": 1, "count": 2}
        keys = base_guide()["camera"]["keys"]
        self.refused("version", base_guide(version=2, people=[]), "guide version 1")
        self.refused("size", base_guide(size="1080x1080", people=[]), "size is not one of")
        self.refused("frames", base_guide(frames=481, people=[]), "frames")
        self.refused("key_order", base_guide(people=[], camera={"keys": [keys[1], keys[0]]}), "does not come after")
        self.refused("mixed", base_guide(people=[], camera={"keys": [keys[0], {"frame": 4, "at": [0, -2, 1], "heading": 0, "focal": 50}]}), "mix look_at")
        self.refused("pose", base_guide(people=[{"name": "a", "kind": "stand_in", "at": [0, 0, 0], "pose": "kneeling"}]), "pose")
        self.refused("no_folder", base_guide(people=[card]), "no folder of take frames")
        self.refused("missing_frame", base_guide(people=[dict(card, count=3)]), "take frame 3 is not in its folder", cards={"him": self.take})
        self.refused("plan", base_guide(people=[]), "version", plan=dict(tiny_plan(), version=7))

    def test_a_take_frame_with_no_matte_is_refused(self):
        import cv2
        import numpy as np

        folder = os.path.join(self.folder, "flat")
        os.makedirs(folder, exist_ok=True)
        for n in (1, 2):
            cv2.imwrite(os.path.join(folder, "f_%04d.png" % n), np.full((96, 64, 3), 90, np.uint8))
        card = {"name": "him", "kind": "take_card", "at": [0, 0, 0], "heading": 0, "height": 1.6, "take_asset_id": TAKE_ID, "matte_asset_id": MATTE_ID, "start_frame": 1, "count": 2}
        self.refused("no_matte", base_guide(people=[card]), "a card needs RGBA", cards={"him": folder})


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the guide test is skipped")
class HidesAndShowsTheCard(unittest.TestCase):
    """What is in front of a card hides it, a person as much as the set; and a card seen from behind is still there."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-shot-guide-card-")
        cls.take = os.path.join(cls.folder, "take")
        F.make_take(cls.take, 2, TAKE[0], TAKE[1], start=1)
        cls.card_spec = {"name": "him", "kind": "take_card", "at": [0, 0, 0], "heading": 0, "height": 1.6, "take_asset_id": TAKE_ID, "matte_asset_id": MATTE_ID, "start_frame": 1, "count": 2}
        cls.card = GG.card_corners((0.0, 0.0, 0.0), 0.0, 1.6, TAKE[0] / TAKE[1])
        # a green figure a metre tall stands between the camera and the card's body
        cls.front = base_guide(frames=2, camera={"keys": [{"frame": 1, "at": [0, -3, 0.9], "look_at": [0, 0, 0.9], "focal": 35}]},
                               people=[cls.card_spec, {"name": "guard", "kind": "stand_in", "height": 1.0, "at": [-0.12, -0.6, 0], "heading": 0, "colour": [0.1, 0.7, 0.1]}])
        # under a look that is not the Standard view, so a set or a person drawn by the card's pass would show as a change
        looked = tiny_plan(look={"exposure": 1.0, "contrast": "high"})
        cls.front_run = run_guide(os.path.join(cls.folder, "front"), looked, cls.front, {"him": cls.take})
        cls.plain = base_guide(frames=2, camera=cls.front["camera"], people=[cls.front["people"][1]])
        cls.plain_run = run_guide(os.path.join(cls.folder, "plain"), looked, cls.plain)
        # the camera stands behind the card (the card faces -Y) and looks back at it
        cls.behind = base_guide(frames=2, camera={"keys": [{"frame": 1, "at": [0, 3, 0.9], "look_at": [0, 0, 0.9], "focal": 35}]}, people=[cls.card_spec])
        cls.behind_run = run_guide(os.path.join(cls.folder, "behind"), tiny_plan(), cls.behind, {"him": cls.take})

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def test_a_person_standing_in_front_of_the_card_hides_it(self):
        ran, out, report = self.front_run
        self.assertEqual(ran.returncode, 0, ran.stderr[-3000:])
        for n in (1, 2):
            image = picture(out, n)
            # the middle of the figure's chest: behind it, on the same line from the camera, is the card's body
            chest = patch(image, where(self.front, n, (-0.12, -0.6, 0.62)), 1)
            self.assertTrue(all(is_green(p) for p in chest), f"frame {n}: the card is drawn over the figure in front of it: {chest[0]}")
            self.assertGreater(int(abs(chest - F.BODY_COLOUR).max(axis=1).min()), 30)
            # beside the figure the card is still the card
            beside = patch(image, where(self.front, n, self.card["point"](0.68, 0.5)), 1)
            self.assertLessEqual(int(abs(beside - F.BODY_COLOUR).max()), 1)
        MEASURES["card_hidden_by_a_person_in_front"] = True

    def test_the_cards_pass_draws_the_card_and_nothing_else(self):
        """The same guide with and without its card: the two pictures differ only where the card shows. The figure
        and the post in front of the card, the floor and the sky are the set's own picture, under the set's look,
        to the level: the card's pass holds them out and does not draw them a second time under its own view."""
        import numpy as np

        ran, out, _report = self.front_run
        plain_ran, plain_out, _plain = self.plain_run
        self.assertEqual(ran.returncode, 0, ran.stderr[-3000:])
        self.assertEqual(plain_ran.returncode, 0, plain_ran.stderr[-3000:])
        changed_outside = 0
        for n in (1, 2):
            a, b = picture(out, n), picture(plain_out, n)
            changed = np.abs(a - b).max(axis=2) > 1
            corners = [where(self.front, n, c) for c in self.card["corners"]]
            top, bottom = min(r for r, _c in corners) - 2, max(r for r, _c in corners) + 2
            left, right = min(c for _r, c in corners) - 2, max(c for _r, c in corners) + 2
            self.assertGreater(int(changed[top:bottom, left:right].sum()), 1000, "the card does not show at all")
            outside = changed.copy()
            outside[top:bottom, left:right] = False
            changed_outside += int(outside.sum())
            # inside the card's rectangle, the figure's chest and the post are in front of the card: no change there
            for point in ((-0.12, -0.6, 0.62), (0.15, -0.55, 0.3)):
                r, c = where(self.front, n, point)
                self.assertEqual(int(changed[r - 1:r + 2, c - 1:c + 2].sum()), 0, f"frame {n}: what stands in front of the card is drawn by the card's pass at {point}")
        self.assertEqual(changed_outside, 0)
        MEASURES["card_pass_changes_outside_the_card"] = changed_outside

    def test_a_card_seen_from_behind_is_still_drawn_and_the_report_says_it_is_seen_from_behind(self):
        ran, out, report = self.behind_run
        self.assertEqual(ran.returncode, 0, ran.stderr[-3000:])
        him = report["people"][0]
        self.assertTrue(all(a > 170.0 for a in him["angle"]["degrees"]), him["angle"]["degrees"])
        self.assertEqual(him["angle"]["behind_frames"], [[1, 2]])
        for n, take_frame in ((1, 1), (2, 2)):
            image = picture(out, n)
            head = patch(image, where(self.behind, n, self.card["point"](0.5, 0.15)))
            body = patch(image, where(self.behind, n, self.card["point"](0.35, 0.5)))
            self.assertLessEqual(int(abs(head - F.head_colour(take_frame)).max()), 1, f"frame {n}: the card is not drawn from behind")
            self.assertLessEqual(int(abs(body - F.BODY_COLOUR).max()), 1)
        MEASURES["card_drawn_from_behind"] = {"degrees": him["angle"]["degrees"]}


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the guide test is skipped")
class ReportsTheCameraTheSceneHeld(unittest.TestCase):
    """The report's camera is read back from the scene, not copied from the guide. Here the step that places the
    camera is made to place it half a metre to the side, and the report has to say where it really stood."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-shot-guide-held-")
        cls.driver = os.path.join(cls.folder, "driver.py")
        with open(cls.driver, "w") as fh:
            fh.write(
                "import sys\n"
                f"sys.path.insert(0, {HERE!r})\n"
                "import shot_guide\n"
                "real = shot_guide.set_camera\n"
                "def aside(obj, row):\n"
                "    real(obj, dict(row, at=(row['at'][0] + 0.5, row['at'][1], row['at'][2]), focal=row['focal'] + 3.0))\n"
                "shot_guide.set_camera = aside\n"
                "shot_guide.main()\n"
            )
        cls.guide = base_guide(people=[])
        cls.ran, cls.out, cls.report = run_guide(os.path.join(cls.folder, "a"), tiny_plan(), cls.guide, extra=["--no-render"], script=cls.driver)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def test_a_camera_the_scene_did_not_hold_where_asked_is_reported_where_it_stood(self):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-3000:])
        track = GG.camera_track(self.guide)
        camera = self.report["camera"]
        for n, (at, focal, asked) in enumerate(zip(camera["at"], camera["focal"], track), start=1):
            self.assertAlmostEqual(at[0] - asked["at"][0], 0.5, places=4, msg=f"frame {n}: the report copies the guide's camera")
            self.assertAlmostEqual(focal - asked["focal"], 3.0, places=3)
        for key in camera["keys"]:
            self.assertAlmostEqual(key["at_error"], 0.5, places=4)
            self.assertAlmostEqual(key["focal_error"], 3.0, places=3)
        self.assertAlmostEqual(camera["worst_key_error"]["at"], 0.5, places=4)


def leaving(guide, *names):
    """The same guide, leaving the named top-level objects of the plan out of its own render."""
    return dict(guide, set=dict(guide["set"], leave_out=list(names)))


def without_left_out(report):
    """A report with what only a leave_out adds or changes taken off: the rest has to be the report of a plan that never had the objects."""
    out = strip_times(report)
    out["set"] = {k: v for k, v in out["set"].items() if k not in ("left_out", "planned")}
    return out


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the guide test is skipped")
class LeavesOutWhatTheGuideNames(unittest.TestCase):
    """A plan with a magenta screen and a magenta cushion (a group of two) hung in front of a camera that looks past the
    floor's edge at nothing. Rendered three ways: as it is, with the guide leaving both out, and from a plan that
    never had them. Leaving them out has to give the third render: its picture, its void and its report."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-shot-guide-leave-out-")
        bare = tiny_plan()
        # a colour no sky, ground or crate has
        bare["materials"]["magenta"] = {"kind": "plain", "colour": [0.9, 0.03, 0.9], "roughness": 0.9}
        cls.bare = bare
        # in front of the camera (which looks toward -Y from 80 m up), over part of the nothing it sees
        cls.screen_at, cls.pad_at = (-3.0, -20.0, 80.0), (3.0, -20.0, 78.0)
        screen = {"name": "screen", "kind": "box", "at": [cls.screen_at[0], cls.screen_at[1], cls.screen_at[2] - 3.0], "size": [4, 0.5, 6], "material": "magenta"}
        cushion = {"name": "cushion", "kind": "group", "at": [cls.pad_at[0], cls.pad_at[1], cls.pad_at[2] - 2.0], "children": [
            {"name": "cushion_pad", "kind": "box", "at": [0, 0, 0], "size": [4, 0.5, 4], "material": "magenta"},
            {"name": "cushion_roll", "kind": "cylinder", "at": [0, 0, 4], "radius": 0.6, "height": 1.0, "material": "magenta"}]}
        cls.full = dict(bare, objects=[*bare["objects"], screen, cushion])
        keys = [{"frame": 1, "at": [0, 0, 80], "heading": 0, "tilt": 10, "focal": 36}, {"frame": 2, "at": [0, 0, 80], "heading": 0, "tilt": 12, "focal": 36}]
        cls.guide = base_guide(frames=2, camera={"keys": keys}, people=[])
        cls.as_it_is = run_guide(os.path.join(cls.folder, "a"), cls.full, cls.guide)
        cls.left_out = run_guide(os.path.join(cls.folder, "b"), cls.full, leaving(cls.guide, "cushion", "screen"))
        cls.never_had = run_guide(os.path.join(cls.folder, "c"), cls.bare, cls.guide)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def setUp(self):
        for ran, _out, _report in (self.as_it_is, self.left_out, self.never_had):
            self.assertEqual(ran.returncode, 0, ran.stderr[-3000:])

    def test_a_guide_that_leaves_nothing_out_draws_everything_and_its_report_does_not_mention_it(self):
        report = self.as_it_is[2]
        self.assertNotIn("left_out", report["set"])
        image = picture(self.as_it_is[1], 1)
        for point in (self.screen_at, self.pad_at):
            self.assertTrue(all(is_magenta(p) for p in patch(image, where(self.guide, 1, point))), f"{point}: {patch(image, where(self.guide, 1, point))[0]}")

    def test_the_picture_is_the_picture_of_a_plan_that_never_had_them(self):
        worst = max(int(abs(picture(self.left_out[1], n) - picture(self.never_had[1], n)).max()) for n in (1, 2))
        self.assertLessEqual(worst, 1)
        image = picture(self.left_out[1], 1)
        for point in (self.screen_at, self.pad_at):
            self.assertFalse(any(is_magenta(p) for p in patch(image, where(self.guide, 1, point))), f"{point}: {patch(image, where(self.guide, 1, point))[0]}")
        # and they were in the picture when the guide did not leave them out: a lot of it changed
        changed = int((abs(picture(self.as_it_is[1], 1) - image).max(axis=2) > 20).sum())
        self.assertGreater(changed, 5000)
        MEASURES.setdefault("leave_out", {}).update({"worst_pixel_difference_of_255_from_a_plan_without_them": worst, "pixels_they_covered_on_frame_1": changed})

    def test_the_void_is_counted_on_the_set_without_them(self):
        hidden, shown, bare = self.as_it_is[2]["void"], self.left_out[2]["void"], self.never_had[2]["void"]
        self.assertEqual(shown, bare)
        self.assertEqual([f["frame"] for f in shown["frames"]], [1, 2])
        # they stood over part of the nothing: with them drawn, less void was counted on every frame
        for with_them, without_them in zip(hidden["frames"], shown["frames"]):
            self.assertLess(with_them["void"], without_them["void"] - 5000)
        MEASURES.setdefault("leave_out", {})["void_pixels"] = {"drawn": hidden["void_pixels"], "left_out": shown["void_pixels"], "a_plan_without_them": bare["void_pixels"]}

    def test_the_report_names_them_and_counts_the_drawn_objects_they_were(self):
        full, left, bare = self.as_it_is[2]["set"], self.left_out[2]["set"], self.never_had[2]["set"]
        self.assertEqual(left["left_out"], {"names": ["cushion", "screen"], "objects": 3,
                                            "words": "Left out of this render, as the guide asks: cushion, screen. That is 3 drawn objects fewer than the plan lays out. The plan is not changed."})
        # the scene's own count of the set fell by exactly that many, to the count of a plan that never had them
        self.assertEqual(full["objects"] - left["objects"], left["left_out"]["objects"])
        self.assertEqual(left["objects"], bare["objects"])
        # what the plan lays out is still said whole: the plan is not changed
        self.assertEqual(left["planned"], full["planned"])
        self.assertEqual(left["planned"]["instances"], bare["planned"]["instances"] + 3)
        # and everything else in the report is the report of a plan that never had them
        self.assertEqual(without_left_out(self.left_out[2]), without_left_out(self.never_had[2]))


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the guide test is skipped")
class LeavesOutWithoutRendering(unittest.TestCase):
    """--no-render: what a leave_out does to the checks that need no picture, and what stops the job."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-shot-guide-leave-out-dry-")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def dry(self, name, plan, guide):
        return run_guide(os.path.join(self.folder, name), plan, guide, extra=["--no-render"])

    def test_a_camera_inside_a_left_out_object_is_inside_nothing(self):
        # through the crate (x 5 to 7), as ReportsWithoutRendering goes
        keys = [{"frame": 1, "at": [3, 0, 1], "heading": 90, "tilt": 0, "focal": 30}, {"frame": 9, "at": [7.5, 0, 1], "heading": 90, "tilt": 0, "focal": 30}]
        guide = base_guide(frames=9, camera={"keys": keys}, people=[])
        ran, _out, report = self.dry("in", tiny_plan(), guide)
        self.assertEqual(ran.returncode, 0, ran.stderr[-3000:])
        self.assertIn("crate", {f["object"] for f in report["inside_frames"]})
        ran, _out, report = self.dry("out", tiny_plan(), leaving(guide, "crate"))
        self.assertEqual(ran.returncode, 0, ran.stderr[-3000:])
        self.assertEqual(report["inside_frames"], [])
        self.assertEqual(report["set"]["left_out"]["names"], ["crate"])
        self.assertEqual(report["set"]["left_out"]["objects"], 1)

    def test_an_empty_list_is_no_list(self):
        guide = base_guide(people=[])
        plain, empty = self.dry("plain", tiny_plan(), guide), self.dry("empty", tiny_plan(), leaving(guide))
        for ran, _out, _report in (plain, empty):
            self.assertEqual(ran.returncode, 0, ran.stderr[-3000:])
        self.assertEqual(strip_times(empty[2]), strip_times(plain[2]))
        self.assertNotIn("left_out", empty[2]["set"])

    def test_the_count_is_the_scenes_own_on_the_meditate_plan(self):
        # a floor with its bed, a line of pennants, a repeat and two groups: every kind whose count is not one
        with open(FIXTURE) as fh:
            plan = json.load(fh)
        keys = [{"frame": 1, "at": [0, 3.8, 0.5], "look_at": [0, 0.38, 0.7], "focal": 24}]
        guide = base_guide(frames=1, camera={"keys": keys}, people=[])
        names = ["cushion", "terrace_floor", "flags_back", "windows", "rack_L"]
        whole, less = self.dry("whole", plan, guide), self.dry("less", plan, leaving(guide, *names))
        for ran, _out, _report in (whole, less):
            self.assertEqual(ran.returncode, 0, ran.stderr[-3000:])
        left = less[2]["set"]["left_out"]
        self.assertEqual(left["names"], names)
        self.assertEqual(left["objects"], 2 + 2 + 15 + 8 + 19)
        self.assertEqual(whole[2]["set"]["objects"] - less[2]["set"]["objects"], left["objects"])
        self.assertNotIn("left_out", whole[2]["set"])
        # the progress line says the number this render builds, not the whole plan's: the plan's count less what the names lay out
        import set_geometry as G
        nodes, planned = G.count_nodes(plan["objects"])
        built_nodes, built = G.count_nodes([node for node in plan["objects"] if node["name"] not in names])
        self.assertEqual(whole[2]["set"]["planned"], {"objects": nodes, "instances": planned})
        self.assertLess(built, planned)
        self.assertIn(f"PROGRESS 0.010 building {planned} objects from {nodes} in the plan\n", whole[0].stdout)
        self.assertIn(f"PROGRESS 0.010 building {built} objects from {built_nodes} in the plan, without the {planned - built} that the 5 named in the guide's leave_out lay out\n", less[0].stdout)
        self.assertNotIn(f"building {planned} objects", less[0].stdout)
        MEASURES["leave_out_meditate"] = {"objects_drawn": whole[2]["set"]["objects"], "objects_drawn_with_the_list": less[2]["set"]["objects"], "left_out": left}

    def refused(self, name, guide, words, plan=None):
        ran, out, _report = self.dry(name, plan or tiny_plan(), guide)
        self.assertEqual(ran.returncode, 1, f"{name}: {ran.stdout[-500:]}")
        said = [line for line in ran.stderr.splitlines() if line.startswith("The guide was not rendered:")]
        self.assertEqual(len(said), 1, ran.stderr[-1500:])
        self.assertIn(words, said[0])
        self.assertFalse(os.path.exists(os.path.join(out, "report.json")))

    def test_a_name_the_plan_does_not_have_stops_the_job_and_is_listed(self):
        guide = base_guide(people=[])
        self.refused("unknown", leaving(guide, "crate", "cushion"), """the guide leaves out "cushion", and the set's plan has no top-level object of that name""")
        self.refused("two_unknown", leaving(guide, "throne", "post", "Crate"), """the guide leaves out "throne", "Crate", and the set's plan has no top-level object of those names""")
        self.refused("everything", leaving(guide, "crate", "post"), "leaves out every object of the set's plan")
        # a part of a group is not a top-level object: the words say which one to name
        with open(FIXTURE) as fh:
            meditate = json.load(fh)
        keys = [{"frame": 1, "at": [0, 3.8, 0.5], "look_at": [0, 0.38, 0.7], "focal": 24}]
        self.refused("inside", leaving(base_guide(frames=1, camera={"keys": keys}, people=[]), "cushion_body"),
                     """the guide leaves out "cushion_body", and the set's plan has no top-level object of that name. "cushion_body" is inside "cushion": name that. set.leave_out names""", plan=meditate)
        # a name no plan object could have is refused as the list, before the plan is asked
        self.refused("line_break", leaving(guide, "crate\n"), "set.leave_out holds a name that is not an object's name: 1 to 40 letters, digits, dots, dashes or underscores")
        self.refused("not_names", dict(guide, set=dict(guide["set"], leave_out="crate")), "set.leave_out is not a list of at most 20 names")
        self.refused("twice", leaving(guide, "crate", "crate"), """set.leave_out names "crate" twice""")


def node_json(expression):
    """What an expression on the worker's allowlist module comes to, as JSON: the worker's own command, not a copy of it."""
    source = f"import({json.dumps(os.path.join(HERE, 'allowlist.mjs'))}).then((m) => console.log(JSON.stringify({expression})))"
    return json.loads(subprocess.run(["node", "-e", source], capture_output=True, text=True, check=True).stdout)


FFMPEG, FFPROBE = shutil.which(os.environ.get("AVT_FFMPEG") or "ffmpeg"), shutil.which(os.environ.get("AVT_FFPROBE") or "ffprobe")


def probe_video(path):
    argv = node_json(f"m.takeProbeCommand({{ ffprobe: {json.dumps(FFPROBE)}, file: {json.dumps(path)} }})")
    printed = subprocess.run(argv, capture_output=True, text=True, check=True).stdout
    return node_json(f"m.readTakeProbe({json.dumps(printed)})")


@unittest.skipUnless(BLENDER and FFMPEG and FFPROBE and shutil.which("node"), "Blender, ffmpeg, ffprobe or node is not on this machine: the take decode test is skipped")
class ATakeFromItsTwoVideos(unittest.TestCase):
    """A synthetic take and its matte, each a video as a project holds them, through the worker's own two
    commands (ffprobe and ffmpeg, both real) and then through Blender: the guide shows the take's own frames."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-shot-guide-video-")
        # the matte is filed at another frame rate and at about half the size: it is still paired by frame number
        cls.matte_size = (TAKE[0] // 2 + 1, TAKE[1] // 2)
        cls.take, cls.matte = F.make_take_videos(os.path.join(cls.folder, "src"), 12, TAKE[0], TAKE[1], ffmpeg=FFMPEG, take_fps=24, matte_fps=30, matte_size=cls.matte_size)
        cls.take_is, cls.matte_is = probe_video(cls.take), probe_video(cls.matte)
        cls.frames = os.path.join(cls.folder, "frames")
        os.makedirs(cls.frames)
        args = {"ffmpeg": FFMPEG, "takeFile": cls.take, "matteFile": cls.matte, "outDir": cls.frames, "first": 7, "count": 3, "width": cls.take_is["width"], "height": cls.take_is["height"]}
        cls.decode = node_json(f"m.takeDecodeCommand({json.dumps(args)})")
        cls.decoded = subprocess.run(cls.decode, capture_output=True, text=True)
        card = {"name": "him", "kind": "take_card", "at": [0, 0, 0], "heading": 0, "height": 1.6, "take_asset_id": TAKE_ID, "matte_asset_id": MATTE_ID, "start_frame": 7, "count": 3}
        cls.guide = base_guide(people=[card])
        cls.ran, cls.out, cls.report = run_guide(os.path.join(cls.folder, "a"), tiny_plan(), cls.guide, {"him": cls.frames})
        cls.card = GG.card_corners((0.0, 0.0, 0.0), 0.0, 1.6, TAKE[0] / TAKE[1])

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def test_the_two_videos_are_counted_and_only_the_frames_the_card_shows_are_decoded(self):
        # the probe reads each file's own frame rate too: the take's is told to AVT, and nothing is held to it
        self.assertEqual(self.take_is, {"frames": 12, "width": TAKE[0], "height": TAKE[1], "fps": 24})
        self.assertEqual(self.matte_is, {"frames": 12, "width": self.matte_size[0], "height": self.matte_size[1], "fps": 30})
        self.assertEqual(self.decoded.returncode, 0, self.decoded.stderr[-2000:])
        self.assertEqual(sorted(os.listdir(self.frames)), ["f_0007.png", "f_0008.png", "f_0009.png"])

    def test_each_decoded_frame_is_its_own_take_frame_at_the_takes_size_with_the_matte_as_its_alpha(self):
        import cv2

        worst_colour, worst_solid, worst_clear = 0, 255, 0
        for index in (7, 8, 9):
            got = cv2.cvtColor(cv2.imread(os.path.join(self.frames, "f_%04d.png" % index), cv2.IMREAD_UNCHANGED), cv2.COLOR_BGRA2RGBA).astype(int)
            want = F.frame(index, TAKE[0], TAKE[1]).astype(int)
            self.assertEqual(got.shape, want.shape)
            solid, clear = want[..., 3] == 255, want[..., 3] == 0
            worst_colour = max(worst_colour, int(abs(got[..., :3] - want[..., :3])[solid].max()))
            # well inside him the alpha is whole, well outside it is none: the matte's narrow range was opened out
            inside = cv2.erode(solid.astype("uint8"), None, iterations=6).astype(bool)
            outside = cv2.erode(clear.astype("uint8"), None, iterations=6).astype(bool)
            worst_solid, worst_clear = min(worst_solid, int(got[..., 3][inside].min())), max(worst_clear, int(got[..., 3][outside].max()))
            head = got[int(0.2 * TAKE[1]), TAKE[0] // 2, :3]
            self.assertLessEqual(int(abs(head - F.head_colour(index)).max()), 2, f"f_{index:04d}.png is not take frame {index}")
        self.assertLessEqual(worst_colour, 3)
        self.assertGreaterEqual(worst_solid, 250)
        self.assertLessEqual(worst_clear, 6)
        MEASURES["take_decode"] = {"ffmpeg": "real", "worst_colour_error_of_255": worst_colour, "least_alpha_inside": worst_solid, "most_alpha_outside": worst_clear}

    def test_the_guide_rendered_from_them_shows_each_take_frame(self):
        self.assertEqual(self.ran.returncode, 0, self.ran.stderr[-3000:])
        him = self.report["people"][0]
        self.assertEqual(him["take"]["frames"], [7, 8, 9, 9])
        self.assertEqual((him["take"]["picture"]["width"], him["take"]["picture"]["height"]), TAKE)
        for n, take_frame in enumerate(him["take"]["frames"], start=1):
            image = picture(self.out, n)
            head = patch(image, where(self.guide, n, self.card["point"](0.5, 0.15)))
            self.assertLessEqual(int(abs(head - F.head_colour(take_frame)).max()), 3, f"guide frame {n} does not show take frame {take_frame}")
            for other in (take_frame - 1, take_frame + 1):
                self.assertGreater(int(abs(head - F.head_colour(other)).max()), 4)
            magenta = int(((image[..., 0] > 170) & (image[..., 2] > 170) & (image[..., 1] < 110)).sum())
            self.assertEqual(magenta, 0, f"frame {n} shows {magenta} pixels of the take's clear colour")


def is_red(p):
    return int(p[0]) > 2 * int(p[1]) + 20 and int(p[0]) > 2 * int(p[2]) + 20


def is_magenta(p):
    return int(p[0]) > 2 * int(p[1]) + 20 and int(p[2]) > 2 * int(p[1]) + 20


def is_green(p):
    return int(p[1]) > 1.5 * int(p[0]) + 10 and int(p[1]) > 1.5 * int(p[2]) + 10


def is_yellow(p):
    return int(p[2]) < 0.5 * int(p[0]) and int(p[2]) < 0.5 * int(p[1]) and abs(int(p[0]) - int(p[1])) < 0.35 * int(p[0]) + 10


def np_dist(a, b):
    return float(sum((float(x) - float(y)) ** 2 for x, y in zip(a, b)) ** 0.5)


def np_mean(rows):
    return [float(sum(row[k] for row in rows)) / len(rows) for k in range(3)]


def is_red(p):
    return int(p[0]) > int(p[1]) + 60 and int(p[0]) > int(p[2]) + 60


BOOK_PATH = [{"frame": 1, "at": [-0.3, -1.0, 0.6]}, {"frame": 5, "at": [-0.1, -1.0, 0.6], "rotate": [0, 20, 0]}, {"frame": 9, "at": [0.6, -1.0, 0.0], "rotate": [0, 0, 40]}]


def prop_guide(interpolation=None, frames=9, **over):
    book = {"name": "book", "kind": "box", "size": [0.3, 0.2, 0.08], "colour": [0.95, 0.05, 0.05], "path": BOOK_PATH, "note": "slides off the stack and falls"}
    if interpolation:
        book["interpolation"] = interpolation
    stack = {"name": "stack", "kind": "cylinder", "radius": 0.1, "height": 0.3, "at": [1.2, -0.6, 0], "rotate": [0, 0, 15], "colour": [0.2, 0.2, 0.8]}
    keys = [{"frame": 1, "at": [0, -4.0, 0.6], "look_at": [0, -1.0, 0.4], "focal": 30}, {"frame": frames, "at": [0, -4.0, 0.6], "look_at": [0, -1.0, 0.4], "focal": 30}]
    return base_guide(**{"frames": frames, "camera": {"keys": keys}, "people": [], "props": [book, stack], **over})


@unittest.skipUnless(BLENDER, "Blender is not on this machine: the prop test is skipped")
class MovesAProp(unittest.TestCase):
    """A book keyed along a path (linear and smooth, with no picture), and once rendered: the scene holds it where
    guide_geometry.prop_track says on every frame, and it shows in the picture where it is."""

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.mkdtemp(prefix="avt-shot-guide-props-")
        cls.plan = tiny_plan()
        cls.linear = run_guide(os.path.join(cls.folder, "linear"), cls.plan, prop_guide(), extra=("--no-render",))
        cls.smooth = run_guide(os.path.join(cls.folder, "smooth"), cls.plan, prop_guide("smooth"), extra=("--no-render",))
        cls.drawn = run_guide(os.path.join(cls.folder, "drawn"), cls.plan, prop_guide("smooth"))
        cls.none = run_guide(os.path.join(cls.folder, "none"), cls.plan, prop_guide(props=[]), extra=("--no-render",))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.folder, ignore_errors=True)

    def setUp(self):
        for ran, _out, _report in (self.linear, self.smooth, self.drawn, self.none):
            self.assertEqual(ran.returncode, 0, ran.stderr[-3000:])

    def assert_track(self, report, guide):
        book = report["props"][0]
        want = GG.prop_track(guide["props"][0], guide["frames"])
        self.assertEqual(len(book["track"]), guide["frames"])
        for n, (held, asked) in enumerate(zip(book["track"], want), start=1):
            for k in range(6):
                self.assertAlmostEqual(held[k], asked[k], delta=2e-3 if k >= 3 else 2e-4, msg=f"frame {n}, channel {k}")
        self.assertLess(book["worst_at_error"], 1e-4)
        return book

    def test_a_linear_path_is_held_at_a_middle_frame_half_way_between_its_keys(self):
        book = self.assert_track(self.linear[2], prop_guide())
        self.assertEqual((book["moves"], book["interpolation"], book["keys"], book["kind"]), (True, "linear", 3, "box"))
        x, y, z, rx, ry, rz = book["track"][2]                  # frame 3, half way from the key on 1 to the key on 5
        self.assertAlmostEqual(x, -0.2, places=4)
        self.assertAlmostEqual(z, 0.6, places=4)
        self.assertAlmostEqual(ry, 10.0, places=2)
        self.assertEqual(book["track"][8], [0.6, -1.0, 0.0, 0.0, 0.0, 40.0])

    def test_a_smooth_path_is_the_curve_the_guide_maths_draws(self):
        book = self.assert_track(self.smooth[2], prop_guide("smooth"))
        self.assertEqual(book["interpolation"], "smooth")
        self.assertNotAlmostEqual(book["track"][2][0], -0.2, places=3)  # not the straight line

    def test_a_still_prop_stands_where_asked_and_the_report_lists_both(self):
        stack = self.linear[2]["props"][1]
        self.assertEqual((stack["name"], stack["kind"], stack["moves"], stack["at"]), ("stack", "cylinder", False, [1.2, -0.6, 0.0]))
        self.assertAlmostEqual(stack["rotate"][2], 15.0, places=3)
        self.assertNotIn("track", stack)

    def test_a_guide_with_no_props_writes_the_report_it_always_wrote(self):
        self.assertNotIn("props", self.none[2])

    def test_the_book_shows_in_the_picture_where_it_is_and_is_not_counted_as_void(self):
        report, out = self.drawn[2], self.drawn[1]
        self.assert_track(report, prop_guide("smooth"))
        guide = prop_guide("smooth")
        first = picture(out, 1)
        last = picture(out, 9)
        centre = where(guide, 1, (-0.3, -1.0, 0.64))
        self.assertTrue(all(is_red(p) for p in patch(first, centre)), patch(first, centre)[0])
        self.assertFalse(any(is_red(p) for p in patch(last, centre)), patch(last, centre)[0])
        self.assertTrue(all(is_red(p) for p in patch(last, where(guide, 9, (0.6, -1.0, 0.04)))))
        self.assertEqual(report["void"]["frames"], [])


if __name__ == "__main__":
    unittest.main()
