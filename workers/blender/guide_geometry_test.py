"""The maths of a shot guide, proven without Blender. Plain unittest.

Run: cd workers/blender && python -m unittest guide_geometry_test
"""
import json
import math
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guide_fixture as F  # noqa: E402
import guide_geometry as GG  # noqa: E402
import set_geometry as G  # noqa: E402

SET = "00000000-0000-4000-8000-0000000000aa"
SHOT = "00000000-0000-4000-8000-0000000000bb"


def guide(**over):
    base = {"version": 1, "set": {"id": SET, "plan_revision": 1}, "shot_id": SHOT, "frames": 25,
            "camera": {"keys": [{"frame": 1, "at": [0, 4, 1], "look_at": [0, 0, 1], "focal": 24}, {"frame": 25, "at": [2, 2, 1.5], "look_at": [0, 0, 1.2], "focal": 50}]}}
    base.update(over)
    return base


def volume(verts, faces):
    total = 0.0
    for face in faces:
        a = verts[face[0]]
        for i in range(1, len(face) - 1):
            b, c = verts[face[i]], verts[face[i + 1]]
            total += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6.0
    return total


def closed(faces):
    edges = {}
    for face in faces:
        for i in range(len(face)):
            edge = (face[i], face[(i + 1) % len(face)])
            edges[edge] = edges.get(edge, 0) + 1
    return all(count == 1 and edges.get((b, a)) == 1 for (a, b), count in edges.items())


UPRIGHT = ("standing", "seated_cross_legged")


class Keys(unittest.TestCase):
    def test_a_value_is_the_keys_own_at_a_key_and_held_outside_them(self):
        frames, values = [5, 10, 20], [(0.0, 1.0), (10.0, 3.0), (-4.0, 3.0)]
        for smooth in (False, True):
            for frame, value in zip(frames, values):
                self.assertEqual(GG.along(frames, values, frame, smooth), value)
            self.assertEqual(GG.along(frames, values, 1, smooth), values[0])
            self.assertEqual(GG.along(frames, values, 99, smooth), values[-1])

    def test_linear_is_a_straight_line_between_two_keys(self):
        self.assertEqual(GG.along([1, 11], [(0.0,), (5.0,)], 3), (1.0,))
        self.assertEqual(GG.along([1, 11], [(0.0,), (5.0,)], 6), (2.5,))

    def test_smooth_starts_and_ends_at_rest_and_has_no_corner_at_a_key(self):
        frames, values = [1, 21, 61], [(0.0,), (2.0,), (10.0,)]
        at = lambda f: GG.along(frames, values, f, True)[0]  # noqa: E731
        # at rest at both ends: the first step is far smaller than a straight line's
        self.assertLess(abs(at(1.01) - at(1)) / 0.01, 0.01)
        self.assertLess(abs(at(61) - at(60.99)) / 0.01, 0.01)
        # the slope just before the middle key is the slope just after it
        before, after = (at(21) - at(20.999)) / 0.001, (at(21.001) - at(21)) / 0.001
        self.assertAlmostEqual(before, after, places=3)
        # and that slope is the two neighbouring slopes, each weighed by the other side's length
        self.assertAlmostEqual(before, (0.1 * 40 + 0.2 * 20) / 60, places=3)
        # halfway between two keys at rest it is halfway between their values
        self.assertAlmostEqual(GG.along([1, 11], [(0.0,), (5.0,)], 6, True)[0], 2.5)

    def test_keys_come_in_order_and_inside_the_guide(self):
        self.assertEqual(GG.read_keys([{"frame": 1}, {"frame": 9}], 9, "camera"), [1, 9])
        for keys in ([{"frame": 2}, {"frame": 2}], [{"frame": 5}, {"frame": 3}], [{"frame": 0}], [{"frame": 10}], [{"frame": 1.5}], [{"frame": True}], [7]):
            with self.assertRaises(ValueError):
                GG.read_keys(keys, 9, "camera")


class Camera(unittest.TestCase):
    def test_a_heading_and_a_tilt_are_a_direction(self):
        for (heading, tilt), want in (((0, 0), (0, -1, 0)), ((90, 0), (1, 0, 0)), ((180, 0), (0, 1, 0)), ((-90, 0), (-1, 0, 0)), ((0, 90), (0, 0, -1)), ((0, -90), (0, 0, 1))):
            got = GG.aim_of(heading, tilt)
            for a, b in zip(got, want):
                self.assertAlmostEqual(a, b, places=12)

    def test_the_axes_are_square_level_and_right_handed(self):
        for aim in ((0, -1, 0), (1, 2, -0.5), (-3, 0.1, 0.9), (0, 0, -1), (0, 0, 1)):
            right, up, back = GG.axes_of(aim)
            self.assertAlmostEqual(GG._length(right), 1.0)
            self.assertAlmostEqual(GG._length(up), 1.0)
            self.assertAlmostEqual(GG._dot(right, up), 0.0)
            self.assertAlmostEqual(GG._dot(right, back), 0.0)
            self.assertAlmostEqual(right[2], 0.0)
            for a, b in zip(GG._cross(right, up), back):
                self.assertAlmostEqual(a, b)
            for a, b in zip(back, GG._mul(GG._unit(aim), -1.0)):
                self.assertAlmostEqual(a, b)
        # looking toward -Y with Z up, the right of the frame is -X and up is +Z
        right, up, _back = GG.axes_of((0, -1, 0))
        self.assertEqual((right, up), ((-1.0, 0.0, 0.0), (0.0, 0.0, 1.0)))
        # a roll turns right and up about the lens and leaves the lens where it was
        rolled = GG.axes_of((0, -1, 0), 90.0)
        self.assertAlmostEqual(abs(rolled[0][2]), 1.0)
        self.assertEqual(rolled[2], (0.0, 1.0, 0.0))

    def test_the_track_stands_on_every_key_and_looks_where_the_key_looks(self):
        g = guide()
        track = GG.camera_track(g)
        self.assertEqual(len(track), 25)
        for key in g["camera"]["keys"]:
            row = track[key["frame"] - 1]
            self.assertEqual(row["at"], tuple(float(v) for v in key["at"]))
            self.assertEqual(row["focal"], float(key["focal"]))
            want = GG._unit(GG._sub(key["look_at"], key["at"]))
            for a, b in zip(row["aim"], want):
                self.assertAlmostEqual(a, b, places=12)
        self.assertAlmostEqual(track[12]["at"][0], 1.0)
        self.assertAlmostEqual(track[12]["focal"], 37.0)

    def test_heading_keys_turn_the_long_way_when_the_numbers_say_so(self):
        keys = [{"frame": 1, "at": [0, 0, 1], "heading": 350, "tilt": 0, "focal": 30}, {"frame": 3, "at": [0, 0, 1], "heading": 370, "focal": 30}]
        track = GG.camera_track(guide(frames=3, camera={"keys": keys}))
        for a, b in zip(track[1]["aim"], GG.aim_of(360, 0)):
            self.assertAlmostEqual(a, b)
        keys[1]["heading"] = 10
        back = GG.camera_track(guide(frames=3, camera={"keys": keys}))
        for a, b in zip(back[1]["aim"], GG.aim_of(180, 0)):
            self.assertAlmostEqual(a, b)

    def test_a_move_that_mixes_the_two_ways_to_aim_or_looks_at_itself_is_refused(self):
        mixed = [{"frame": 1, "at": [0, 0, 1], "look_at": [0, 1, 1], "focal": 30}, {"frame": 3, "at": [0, 0, 1], "heading": 0, "focal": 30}]
        with self.assertRaisesRegex(ValueError, "mix look_at"):
            GG.camera_track(guide(frames=3, camera={"keys": mixed}))
        with self.assertRaisesRegex(ValueError, "the point it stands on"):
            GG.camera_track(guide(frames=3, camera={"keys": [{"frame": 1, "at": [0, 0, 1], "look_at": [0, 0, 1], "focal": 30}]}))
        for bad in ({"focal": 3.9}, {"focal": 2001}, {"focal": "24"}, {"at": [0, 0]}, {"at": [0, 0, float("nan")]}, {"at": [0, 0, GG.REACH + 1]}):
            key = {"frame": 1, "at": [0, 0, 1], "look_at": [0, 1, 1], "focal": 30}
            key.update(bad)
            with self.assertRaises(ValueError):
                GG.camera_track(guide(frames=3, camera={"keys": [key]}))

    def test_a_shake_is_the_same_for_the_same_seed_and_never_passes_its_amplitude(self):
        shake = {"amplitude": 0.8, "seed": 7}
        rows = [GG.shake_at(shake, f) for f in range(1, 481)]
        self.assertEqual(rows, [GG.shake_at(dict(shake), f) for f in range(1, 481)])
        self.assertNotEqual(rows, [GG.shake_at({"amplitude": 0.8, "seed": 8}, f) for f in range(1, 481)])
        self.assertLessEqual(max(abs(r[0]) for r in rows), 0.8)
        self.assertLessEqual(max(abs(r[1]) for r in rows), 0.8)
        self.assertLessEqual(max(abs(r[2]) for r in rows), 0.4)
        self.assertGreater(max(abs(r[0]) for r in rows), 0.4)
        self.assertEqual(GG.shake_at(None, 5), (0.0, 0.0, 0.0))
        self.assertEqual(GG.shake_at({"amplitude": 0, "seed": 1}, 5), (0.0, 0.0, 0.0))
        with self.assertRaises(ValueError):
            GG.shake_at({"amplitude": GG.SHAKE_MAX + 0.1}, 1)
        # the camera turns and does not move: the place is the unshaken one, and the aim is within the amplitudes
        still = GG.camera_track(guide())
        shaken = GG.camera_track(guide(camera={**guide()["camera"], "shake": shake}))
        for a, b in zip(still, shaken):
            self.assertEqual(a["at"], b["at"])
            turned = math.degrees(math.acos(max(-1.0, min(1.0, GG._dot(a["aim"], b["aim"])))))
            self.assertLessEqual(turned, 0.8 * math.sqrt(2) + 1e-9)
        self.assertTrue(any(a["aim"] != b["aim"] for a, b in zip(still, shaken)))

    def test_a_point_lands_where_a_pinhole_puts_it(self):
        rotation = GG.axes_of((0, -1, 0))
        focal_px = GG.focal_pixels(36.0, 1280)
        self.assertEqual(focal_px, 1280.0)
        self.assertEqual(GG.project((0, -5, 1), (0, 0, 1), rotation, focal_px, 720, 1280), (360.0, 640.0, 5.0))
        # +X is the left of a frame that looks toward -Y, and +Z is its top
        col, row, depth = GG.project((1, -5, 2), (0, 0, 1), rotation, focal_px, 720, 1280)
        self.assertAlmostEqual(col, 360 - 1280 / 5)
        self.assertEqual(depth, 5.0)
        self.assertAlmostEqual(row, 640 - 1280 / 5)
        self.assertEqual(GG.project((0, 5, 1), (0, 0, 1), rotation, focal_px, 720, 1280)[:2], (None, None))

    def test_the_guide_itself_is_held_to_its_limits(self):
        self.assertEqual(GG.check_guide(guide()), (25, 0))
        self.assertEqual(GG.size_of(guide()), (720, 1280))
        self.assertEqual(GG.size_of(guide(size="1080x1920")), (1080, 1920))
        self.assertEqual(GG.size_of(guide(size="1920x1080")), (1920, 1080))
        self.assertEqual(GG.size_of(guide(size="1280x720")), (1280, 720))
        for bad in ({"version": 2}, {"frames": 0}, {"frames": GG.MAX_FRAMES + 1}, {"frames": 2.5}, {"size": "1080x1080"}, {"camera": {"keys": []}}, {"camera": {"keys": [{}] * (GG.MAX_KEYS + 1)}},
                    {"camera": {"keys": [{}], "interpolation": "bezier"}}, {"people": [{"name": "a", "kind": "robot"}]}, {"people": [{"name": "a", "kind": "stand_in"}, {"name": "A", "kind": "stand_in"}]},
                    {"people": [{"name": "p%d" % i, "kind": "stand_in"} for i in range(GG.MAX_PEOPLE + 1)]}):
            with self.assertRaises(ValueError, msg=str(bad)):
                GG.check_guide(guide(**bad))


class People(unittest.TestCase):
    def test_a_standing_figure_has_its_feet_on_the_floor_and_its_crown_at_its_height(self):
        for height in (0.3, 1.5, 1.83, 3.0):
            lo, hi = GG.parts_box(GG.stand_in_parts("standing", height))
            self.assertAlmostEqual(lo[2], 0.0, places=9)
            self.assertAlmostEqual(hi[2], height, places=9)

    def test_a_seated_figure_sits_on_the_floor_with_its_crown_a_seated_height_up(self):
        for height in (1.5, 1.83):
            lo, hi = GG.parts_box(GG.stand_in_parts("seated_cross_legged", height))
            self.assertAlmostEqual(lo[2], 0.0, places=9)
            self.assertAlmostEqual(hi[2], GG.SEATED_TOP * height, places=9)
            self.assertLess(hi[2], height * 0.6)

    def test_every_part_is_a_closed_solid_wound_to_face_out(self):
        for pose in GG.POSES:
            parts = GG.stand_in_parts(pose, 1.8)
            self.assertGreaterEqual(len(parts), 12)
            self.assertEqual(len({name for name, _v, _f in parts}), len(parts))
            for name, verts, faces in parts:
                self.assertTrue(closed(faces), f"{pose} {name}")
                self.assertGreater(volume(verts, faces), 0.0, f"{pose} {name}")

    def test_the_figure_reads_from_every_side_and_shows_which_way_it_faces(self):
        for pose in UPRIGHT:
            parts = dict((name, verts) for name, verts, _f in GG.stand_in_parts(pose, 1.8))
            lo, hi = GG.parts_box(GG.stand_in_parts(pose, 1.8))
            # real depth as well as width: not a flat cut-out
            self.assertGreater(hi[1] - lo[1], 0.15)
            self.assertGreater(hi[0] - lo[0], 0.3)
            # the nose is in front of the head, toward -Y, the way a heading of 0 faces
            self.assertLess(min(v[1] for v in parts["nose"]), min(v[1] for v in parts["head"]))
            self.assertLess(sum(v[1] for v in parts["foot_left"]) / len(parts["foot_left"]), 0.0)
        with self.assertRaises(ValueError):
            GG.stand_in_parts("kneeling", 1.8)
        with self.assertRaises(ValueError):
            GG.stand_in_parts("standing", 3.5)

    def test_a_figure_is_turned_by_its_heading_then_moved_to_its_place(self):
        self.assertEqual(GG.placed((1.0, 2.0, 3.0), (10.0, 20.0, 30.0, 0.0)), (11.0, 22.0, 33.0))
        got = GG.placed((0.0, -1.0, 0.0), (5.0, 5.0, 0.0, 90.0))
        for a, b in zip(got, (6.0, 5.0, 0.0)):
            self.assertAlmostEqual(a, b)
        # the same way a heading turns a camera: a figure with heading 90 faces +X
        for a, b in zip(GG.facing_of(90), (1.0, 0.0, 0.0)):
            self.assertAlmostEqual(a, b)
        lo, hi = GG.parts_box(GG.stand_in_parts("standing", 1.7), (3.0, -2.0, 0.5, 45.0))
        self.assertAlmostEqual(lo[2], 0.5)
        self.assertAlmostEqual(hi[2], 2.2)

    def test_a_person_stands_still_or_moves_along_a_path_in_straight_lines(self):
        still = GG.person_track({"name": "a", "kind": "stand_in", "at": [1, 2, 0], "heading": 30}, 4)
        self.assertEqual(still, [(1.0, 2.0, 0.0, 30.0)] * 4)
        moving = GG.person_track({"name": "b", "kind": "stand_in", "heading": 10, "path": [{"frame": 2, "at": [0, 0, 0]}, {"frame": 6, "at": [4, 0, 0], "heading": 50}]}, 8)
        self.assertEqual(moving[0], (0.0, 0.0, 0.0, 10.0))
        self.assertEqual(moving[1], (0.0, 0.0, 0.0, 10.0))
        self.assertEqual(moving[3], (2.0, 0.0, 0.0, 30.0))
        self.assertEqual(moving[5], (4.0, 0.0, 0.0, 50.0))
        self.assertEqual(moving[7], (4.0, 0.0, 0.0, 50.0))
        for bad in ({"at": [0, 0, 0], "path": [{"frame": 1, "at": [0, 0, 0]}, {"frame": 2, "at": [1, 0, 0]}]}, {"path": [{"frame": 1, "at": [0, 0, 0]}]}, {"at": [0, 0]}, {}):
            with self.assertRaises(ValueError):
                GG.person_track({"name": "c", "kind": "stand_in", **bad}, 8)
        with self.assertRaisesRegex(ValueError, "only a stand_in"):
            GG.person_track({"name": "d", "kind": "take_card", "path": [{"frame": 1, "at": [0, 0, 0]}, {"frame": 2, "at": [1, 0, 0]}]}, 8)


class Card(unittest.TestCase):
    def test_a_card_stands_where_asked_at_the_asked_size_and_faces_its_heading(self):
        card = GG.card_corners((2.0, 3.0, 0.5), 0.0, 1.6, 9 / 16)
        self.assertAlmostEqual(card["height"], 1.6)
        self.assertAlmostEqual(card["width"], 0.9)
        bl, br, tr, tl = card["corners"]
        # it faces -Y, so from in front (standing at -Y, looking toward +Y) the viewer's right is +X
        self.assertEqual(card["normal"], GG.aim_of(0, 0))
        for got, want in ((bl, (1.55, 3.0, 0.5)), (br, (2.45, 3.0, 0.5)), (tr, (2.45, 3.0, 2.1)), (tl, (1.55, 3.0, 2.1)), (card["centre"], (2.0, 3.0, 1.3))):
            for a, b in zip(got, want):
                self.assertAlmostEqual(a, b, places=12)
        # turned to face +Y the card's left and right change sides, so its picture still reads the right way round
        back = GG.card_corners((2.0, 3.0, 0.5), 180.0, 1.6, 9 / 16)
        self.assertAlmostEqual(back["corners"][0][0], 2.45)
        self.assertAlmostEqual(back["corners"][1][0], 1.55)
        # an anchor puts another point of the picture on the place
        seat = GG.card_corners((0.0, 0.0, 0.0), 0.0, 2.0, 0.5, anchor=(0.25, 0.75))
        for a, b in zip(seat["point"](0.25, 0.75), (0.0, 0.0, 0.0)):
            self.assertAlmostEqual(a, b)
        self.assertAlmostEqual(seat["corners"][3][2], 1.5)
        self.assertAlmostEqual(seat["corners"][0][2], -0.5)

    def test_the_angle_is_0_square_on_90_edge_on_and_past_90_behind(self):
        card = GG.card_corners((0.0, 0.0, 0.0), 0.0, 2.0, 0.5)
        centre = card["centre"]
        self.assertAlmostEqual(GG.card_angle((0.0, -3.0, centre[2]), card), 0.0)
        self.assertAlmostEqual(GG.card_angle((3.0, 0.0, centre[2]), card), 90.0)
        self.assertAlmostEqual(GG.card_angle((0.0, 3.0, centre[2]), card), 180.0)
        self.assertAlmostEqual(GG.card_angle((3.0, -3.0, centre[2]), card), 45.0)
        self.assertAlmostEqual(GG.card_angle((0.0, -3.0, centre[2] + 3.0), card), 45.0)
        self.assertEqual(GG.card_angle(centre, card), 0.0)
        self.assertEqual(GG.CARD_WARN_DEGREES, 20.0)


class Face(unittest.TestCase):
    def test_the_head_is_found_above_the_neck_of_a_synthetic_take(self):
        alpha = F.frame(3, 270, 480)[..., 3] / 255.0
        box = GG.head_box(alpha)
        self.assertEqual(box["found"], "the neck")
        self.assertAlmostEqual((box["u0"] + box["u1"]) / 2.0, F.HEAD["cx"], delta=0.01)
        self.assertAlmostEqual(box["u1"] - box["u0"], 2 * F.HEAD["rx"], delta=0.02)
        self.assertAlmostEqual(box["v0"], F.HEAD["cy"] - F.HEAD["ry"], delta=0.01)
        # the neck starts where the head narrows: between the head's middle and the body's top
        self.assertGreater(box["v1"], F.HEAD["cy"])
        self.assertLess(box["v1"], F.BODY["y0"])

    def test_a_matte_with_no_neck_takes_the_top_of_the_outline_and_says_so(self):
        import numpy as np

        alpha = np.zeros((100, 60))
        alpha[10:90, 20:40] = 1.0
        box = GG.head_box(alpha)
        self.assertIn("no neck", box["found"])
        self.assertAlmostEqual(box["v0"], 0.10)
        self.assertAlmostEqual(box["v1"], 0.10 + GG.HEAD_NO_NECK * 0.8, delta=0.011)
        self.assertAlmostEqual(box["u1"] - box["u0"], 20 / 60)
        self.assertIsNone(GG.head_box(np.zeros((10, 10))))

    def test_the_face_width_is_the_heads_share_put_through_the_camera(self):
        card = GG.card_corners((0.0, 0.0, 0.0), 0.0, 1.6, 9 / 16)
        box = {"u0": 0.4, "u1": 0.6, "v0": 0.1, "v1": 0.3, "found": "the neck"}
        share, source = GG.face_share(box)
        self.assertAlmostEqual(share, GG.FACE_OF_HEAD * 0.2)
        self.assertIn("matte", source)
        self.assertEqual(GG.face_share(box, 0.11), (0.11, "the guide's own face_width"))
        at = (0.0, -2.0, 1.6 * 0.8)
        rotation = GG.axes_of((0, 1, 0))
        focal_px = GG.focal_pixels(36.0, 1280)
        got = GG.face_width_px(card, box, share, at, rotation, focal_px, 720, 1280)
        # 0.16 of a card 0.9 m wide is 0.144 m, at 2 m, through a lens of 1280 pixels
        self.assertAlmostEqual(got, 0.144 * 1280 / 2.0, places=6)
        # twice as far, half as wide; a longer lens, wider; from the side, thinner
        self.assertAlmostEqual(GG.face_width_px(card, box, share, (0.0, -4.0, at[2]), rotation, focal_px, 720, 1280), got / 2.0, places=6)
        self.assertAlmostEqual(GG.face_width_px(card, box, share, at, rotation, focal_px * 2, 720, 1280), got * 2.0, places=6)
        side = (2.0 * math.sin(math.radians(60)), -2.0 * math.cos(math.radians(60)), at[2])
        aim = GG._unit(GG._sub((0.0, 0.0, at[2]), side))
        self.assertAlmostEqual(GG.face_width_px(card, box, share, side, GG.axes_of(aim), focal_px, 720, 1280), got * math.cos(math.radians(60)), delta=got * 0.01)
        # behind the camera there is no face to measure
        self.assertIsNone(GG.face_width_px(card, box, share, (0.0, 2.0, at[2]), rotation, focal_px, 720, 1280))
        self.assertEqual(GG.FACE_MIN_PX, 96)



# ---- held after the mutation check of 10 Dec 2026: each test below failed to exist when a changed line survived ----

def matte(rows, width=100, height=400, value=1.0):
    import numpy as np

    out = np.zeros((height, width))
    for r0, r1, c0, c1 in rows:
        out[r0:r1, c0:c1] = value
    return out


def degrees_between(a, b):
    return math.degrees(math.acos(max(-1.0, min(1.0, GG._dot(a, b)))))


class KeysHeld(unittest.TestCase):
    def test_a_smooth_curve_leans_on_both_neighbours_by_the_other_sides_length(self):
        # even keys 10 frames apart on 10, 20, 30: the middle key's slope is 1 a frame
        self.assertAlmostEqual(GG.along([1, 11, 21], [(10.0,), (20.0,), (30.0,)], 6, True)[0], 13.75, places=9)
        # keys 4 and 16 frames apart: the slope is (2.5 x 16 + 0.625 x 4) / 20 = 2.125 a frame
        self.assertAlmostEqual(GG.along([1, 5, 21], [(10.0,), (20.0,), (30.0,)], 3, True)[0], 13.9375, places=9)
        self.assertAlmostEqual(GG.along([1, 5, 21], [(10.0,), (20.0,), (30.0,)], 3, False)[0], 15.0, places=9)

    def test_the_camera_moves_in_straight_lines_unless_the_guide_says_smooth(self):
        keys = [{"frame": 1, "at": [0, 4, 1], "look_at": [0, 0, 1], "focal": 24}, {"frame": 13, "at": [1, 3, 1], "look_at": [0, 0, 1], "focal": 30},
                {"frame": 25, "at": [4, 0, 2], "look_at": [0, 0, 1], "focal": 60}]
        plain = GG.camera_track(guide(camera={"keys": keys}))
        linear = GG.camera_track(guide(camera={"keys": keys, "interpolation": "linear"}))
        smooth = GG.camera_track(guide(camera={"keys": keys, "interpolation": "smooth"}))
        self.assertEqual([row["at"] for row in plain], [row["at"] for row in linear])
        for got, want in zip(plain[6]["at"], (0.5, 3.5, 1.0)):
            self.assertAlmostEqual(got, want, places=9)
        self.assertAlmostEqual(plain[6]["focal"], 27.0, places=9)
        self.assertGreater(abs(smooth[6]["at"][0] - 0.5), 0.01)
        for n in (1, 13, 25):
            self.assertEqual(smooth[n - 1]["at"], plain[n - 1]["at"])


class CameraHeld(unittest.TestCase):
    def test_a_heading_and_a_tilt_together_are_one_direction(self):
        for heading, tilt in ((90, 60), (30, 20), (-140, -35)):
            h, t = math.radians(heading), math.radians(tilt)
            for got, want in zip(GG.aim_of(heading, tilt), (math.sin(h) * math.cos(t), -math.cos(h) * math.cos(t), -math.sin(t))):
                self.assertAlmostEqual(got, want, places=12)
        for got, want in zip(GG.aim_of(90, 60), (0.5, 0.0, -math.sqrt(3) / 2)):
            self.assertAlmostEqual(got, want, places=12)

    def test_a_camera_looking_straight_down_still_has_square_axes(self):
        for aim in ((0.0, 0.0, -1.0), (0.0, 0.0, 1.0)):
            right, up, back = GG.axes_of(aim)
            self.assertEqual(right, (1.0, 0.0, 0.0))
            for axis in (right, up, back):
                self.assertAlmostEqual(GG._length(axis), 1.0, places=12)
            self.assertAlmostEqual(GG._dot(right, up), 0.0, places=12)
            for got, want in zip(back, GG._mul(aim, -1.0)):
                self.assertAlmostEqual(got, want, places=12)

    def test_a_shake_is_the_recorded_one_for_its_seed(self):
        # Read from this module on 10 Dec 2026, not worked out by hand: a guide stores a seed, and the same seed has
        # to give the same turn after any later edit here. A changed wave, phase or clock shows as a changed number.
        want = {1: (0.657109354, 0.137569244, -0.239608236), 13: (-0.23509343, -0.381311495, -0.072284793), 100: (0.728378949, 0.079441117, 0.152167215)}
        for frame, row in want.items():
            for got, value in zip(GG.shake_at({"amplitude": 1.0, "seed": 7}, frame), row):
                self.assertAlmostEqual(got, value, places=8)
        # twice the amplitude is twice the turn, and the roll is half of what a pan may be
        for got, value in zip(GG.shake_at({"amplitude": 2.0, "seed": 7}, 13), want[13]):
            self.assertAlmostEqual(got, 2 * value, places=8)
        # no seed is seed 0; a seed is a whole number from 0 to 2^31 - 1
        self.assertEqual(GG.shake_at({"amplitude": 1.0}, 13), GG.shake_at({"amplitude": 1.0, "seed": 0}, 13))
        self.assertNotEqual(GG.shake_at({"amplitude": 1.0}, 13), GG.shake_at({"amplitude": 1.0, "seed": 1}, 13))
        GG.shake_at({"amplitude": 1.0, "seed": 2 ** 31 - 1}, 1)
        for seed in (-1, 2 ** 31, 1.5, "7", True):
            with self.assertRaises(ValueError, msg=str(seed)):
                GG.shake_at({"amplitude": 1.0, "seed": seed}, 1)
        GG.shake_at({"amplitude": GG.SHAKE_MAX}, 1)
        self.assertEqual(GG.SHAKE_MAX, 5.0)

    def test_a_shake_turns_the_camera_the_way_its_numbers_say(self):
        # a positive pan turns the camera to its left (the heading goes down) and a positive tilt looks down
        shake = {"amplitude": 1.0, "seed": 7}
        track = GG.camera_track(guide(camera={"keys": [{"frame": 1, "at": [0, 4, 1], "heading": 180, "tilt": 0, "focal": 24}], "shake": shake}))
        for frame in (13, 20):
            pan, tilt, roll = GG.shake_at(shake, frame)
            self.assertGreater(min(abs(pan), abs(tilt)), 0.15)
            self.assertEqual(track[frame - 1]["shake"], (pan, tilt, roll))
            self.assertLess(degrees_between(track[frame - 1]["aim"], GG.aim_of(180 - pan, tilt)), 0.01)
            self.assertGreater(degrees_between(track[frame - 1]["aim"], GG.aim_of(180 + pan, tilt)), 0.25)
            self.assertGreater(degrees_between(track[frame - 1]["aim"], GG.aim_of(180 - pan, -tilt)), 0.25)

    def test_a_heading_and_a_tilt_are_held_to_their_ranges(self):
        def turned(heading, tilt):
            return GG.camera_track(guide(camera={"keys": [{"frame": 1, "at": [0, 4, 1], "heading": heading, "tilt": tilt, "focal": 24}]}))

        turned(36000.0, 90.0)
        turned(-36000.0, -90.0)
        for heading, tilt in ((36000.5, 0), (-36000.5, 0), (0, 90.5), (0, -90.5)):
            with self.assertRaises(ValueError, msg=f"{heading} {tilt}"):
                turned(heading, tilt)
        for focal, fine in ((GG.FOCAL[0], True), (GG.FOCAL[1], True), (GG.FOCAL[0] - 0.5, False), (GG.FOCAL[1] + 0.5, False)):
            keys = [{"frame": 1, "at": [0, 4, 1], "heading": 0, "focal": focal}]
            if fine:
                GG.camera_track(guide(camera={"keys": keys}))
            else:
                with self.assertRaises(ValueError, msg=str(focal)):
                    GG.camera_track(guide(camera={"keys": keys}))
        self.assertEqual(GG.FOCAL, (4.0, 2000.0))
        GG.camera_track(guide(camera={"keys": [{"frame": 1, "at": [GG.REACH, 0, 1], "heading": 0, "focal": 24}]}))
        with self.assertRaises(ValueError):
            GG.camera_track(guide(camera={"keys": [{"frame": 1, "at": [GG.REACH + 0.5, 0, 1], "heading": 0, "focal": 24}]}))

    def test_a_smooth_tilt_that_overshoots_stops_at_straight_down(self):
        # 0 to 90 degrees in two frames, then held: the curve runs past 90 after the second key, and the camera does not
        keys = [{"frame": 1, "at": [0, 4, 1], "heading": 40, "tilt": 0, "focal": 24}, {"frame": 3, "at": [0, 4, 1], "heading": 40, "tilt": 90, "focal": 24},
                {"frame": 25, "at": [0, 4, 1], "heading": 40, "tilt": 90, "focal": 24}]
        track = GG.camera_track(guide(camera={"keys": keys, "interpolation": "smooth"}))
        for got, want in zip(track[3]["aim"], (0.0, 0.0, -1.0)):
            self.assertAlmostEqual(got, want, places=9)

    def test_a_guide_is_held_at_its_limits_exactly_and_by_its_shape(self):
        one = {"keys": [{"frame": 1, "at": [0, 4, 1], "look_at": [0, 0, 1], "focal": 24}]}
        self.assertEqual(GG.check_guide(guide(frames=1, camera=one)), (1, 0))
        self.assertEqual(len(GG.camera_track(guide(frames=1, camera=one))), 1)
        self.assertEqual(GG.check_guide(guide(frames=GG.MAX_FRAMES)), (480, 0))
        self.assertEqual(GG.check_guide(guide(camera={"keys": [{}] * GG.MAX_KEYS})), (25, 0))
        people = [{"name": "p%d" % i, "kind": "stand_in", "at": [i, 0, 0]} for i in range(GG.MAX_PEOPLE)]
        self.assertEqual(GG.check_guide(guide(people=people)), (25, GG.MAX_PEOPLE))
        self.assertEqual(GG.check_guide(guide(people=[{"name": "him", "kind": "take_card"}, {"name": "guard", "kind": "stand_in"}])), (25, 2))
        path = [{"frame": i + 1, "at": [i, 0, 0]} for i in range(GG.MAX_PATH_KEYS)]
        self.assertEqual(GG.check_guide(guide(frames=200, people=[{"name": "walker", "kind": "stand_in", "path": path}])), (200, 1))
        with self.assertRaises(ValueError):
            GG.check_guide(guide(frames=200, people=[{"name": "walker", "kind": "stand_in", "path": path + [{"frame": 150, "at": [0, 0, 0]}]}]))
        self.assertEqual((GG.MAX_KEYS, GG.MAX_PEOPLE, GG.MAX_PATH_KEYS, GG.FPS), (120, 60, 120, 24))
        for bad in ({"camera": "wide"}, {"camera": {"keys": "two"}}, {"camera": {}}, {"people": "him"}, {"people": ["him"]}, {"people": [{"name": 5, "kind": "stand_in"}]},
                    {"people": [{"kind": "stand_in"}]}, {"people": [{"name": "a"}]}):
            with self.assertRaises(ValueError, msg=str(bad)):
                GG.check_guide(guide(**bad))


class PeopleHeld(unittest.TestCase):
    def test_a_solid_is_the_size_it_was_asked_for(self):
        # a box, its top widened on X about its own middle
        verts, _faces = GG._block((0, 0, 0), (2, 1, 3), 1.5)
        self.assertEqual(verts, [(0.0, 0, 0), (2.0, 0, 0), (2.0, 1, 0), (0.0, 1, 0), (-0.5, 0, 3), (2.5, 0, 3), (2.5, 1, 3), (-0.5, 1, 3)])
        verts, _faces = GG._block((1, 0, 0), (2, 1, 3))
        self.assertEqual(sorted({v[0] for v in verts}), [1.0, 2.0])
        # a ball: its middle and its three radii
        verts, _faces = GG._ball((1, 2, 3), (0.5, 0.25, 0.125))
        for axis, (low, high) in enumerate(((0.5, 1.5), (1.75, 2.25), (2.875, 3.125))):
            self.assertAlmostEqual(min(v[axis] for v in verts), low, places=9)
            self.assertAlmostEqual(max(v[axis] for v in verts), high, places=9)
        # a round bar, upright and leaning: each end a ring of evenly spaced points at its own radius about the axis
        for p0, p1 in (((0, 0, 0), (0, 0, 2)), ((0, 0, 0), (0, 0, -2)), ((1, 2, 3), (2, 4, 4))):
            verts, faces = GG._limb(p0, p1, 0.5, 0.25)
            self.assertEqual(len(verts), 20)
            self.assertTrue(closed(faces))
            self.assertGreater(volume(verts, faces), 0)
            axis = GG._unit(GG._sub(p1, p0))
            for centre, radius, ring in ((p0, 0.5, verts[:10]), (p1, 0.25, verts[10:])):
                spokes = [GG._sub(v, centre) for v in ring]
                for spoke in spokes:
                    self.assertAlmostEqual(GG._length(spoke), radius, places=9)
                    self.assertAlmostEqual(GG._dot(spoke, axis), 0.0, places=9)
                for a, b in zip(spokes, spokes[1:] + spokes[:1]):
                    self.assertAlmostEqual(degrees_between(GG._unit(a), GG._unit(b)), 36.0, places=6)

    def test_a_figure_is_the_same_figure_at_any_height_and_the_same_on_both_sides(self):
        for pose in GG.POSES:
            small, large = GG.stand_in_parts(pose, 1.0), GG.stand_in_parts(pose, 2.0)
            self.assertEqual([p[0] for p in small], [p[0] for p in large])
            for (_name, a, _fa), (_n, b, _fb) in zip(small, large):
                for va, vb in zip(a, b):
                    for x, y in zip(va, vb):
                        self.assertAlmostEqual(2 * x, y, places=9)
            parts = {name: verts for name, verts, _faces in small}
            for name, verts in parts.items():
                if not name.endswith("_left"):
                    continue
                other = parts[name[:-5] + "_right"]
                low, high = GG.parts_box([(name, verts, [])]), GG.parts_box([("o", other, [])])
                # the right side's box is the left side's box seen in a mirror across X
                for got, want in zip(high[0] + high[1], (-low[1][0], low[0][1], low[0][2], -low[0][0], low[1][1], low[1][2])):
                    self.assertAlmostEqual(got, want, places=9, msg=f"{pose} {name}")
                # the left side is on +X, but for a crossed leg's shin and foot, which reach over to the other side
                if not (pose == "seated_cross_legged" and name in ("shin_left", "foot_left")):
                    self.assertGreater(low[0][0] + low[1][0], 0.0, msg=f"{pose} {name}: the left side is on +X")

    def test_a_lying_figure_is_the_standing_one_laid_face_down_along_its_heading(self):
        for h in (1.5, 1.8):
            lying = dict((name, verts) for name, verts, _f in GG.stand_in_parts("lying", h))
            lo, hi = GG.parts_box(GG.stand_in_parts("lying", h))
            self.assertAlmostEqual(lo[2], 0.0, places=9)
            self.assertLess(hi[2], 0.25 * h)
            # head toward -Y (the way it faces), feet toward +Y, its middle on the origin
            self.assertAlmostEqual(lo[1], -h / 2.0, places=9)
            self.assertAlmostEqual(hi[1], h / 2.0 + 0.0, delta=0.002 * h)
            self.assertLess(max(v[1] for v in lying["head"]), min(v[1] for v in lying["foot_left"]))
            # face down: the nose is under the head
            self.assertLess(min(v[2] for v in lying["nose"]), min(v[2] for v in lying["head"]))
            # the same width as the standing figure, left still on +X
            standing = GG.parts_box(GG.stand_in_parts("standing", h))
            self.assertAlmostEqual(lo[0], standing[0][0], places=9)
            self.assertAlmostEqual(hi[0], standing[1][0], places=9)

    def test_a_figure_stays_inside_a_persons_reach(self):
        h = 1.7
        standing = GG.parts_box(GG.stand_in_parts("standing", h))
        seated = GG.parts_box(GG.stand_in_parts("seated_cross_legged", h))
        # standing: hands at the hips, toes forward (-Y), nothing behind the heels but the torso
        for got, want in zip(standing[0] + standing[1], (-0.192 * h, -0.110 * h, 0.0, 0.192 * h, 0.060 * h, h)):
            self.assertAlmostEqual(got, want, delta=0.002 * h)
        # seated: knees out, ankles crossed in front, crown 0.52 of the height up
        for got, want in zip(seated[0] + seated[1], (-0.240 * h, -0.243 * h, 0.0, 0.240 * h, 0.060 * h, 0.52 * h)):
            self.assertAlmostEqual(got, want, delta=0.002 * h)
        # no part is wider than a crossed shin or longer than a leg, and every part has a size
        for pose in UPRIGHT:
            for name, verts, faces in GG.stand_in_parts(pose, h):
                low, high = GG.parts_box([(name, verts, faces)])
                size = [high[k] - low[k] for k in range(3)]
                self.assertLess(max(size[0], size[1]), 0.30 * h, msg=f"{pose} {name}")
                self.assertLess(size[2], 0.5 * h, msg=f"{pose} {name}")
                self.assertGreater(min(size), 0.01 * h, msg=f"{pose} {name}")
                self.assertGreater(volume(verts, faces), 0.0, msg=f"{pose} {name}")
        self.assertEqual(GG.parts_box(GG.stand_in_parts("standing", h)), GG.parts_box(GG.stand_in_parts("standing", h), (0.0, 0.0, 0.0, 0.0)))

    def test_a_point_of_a_figure_is_turned_then_moved(self):
        self.assertEqual(GG.placed((1, 2, 3), (10, 20, 30, 0)), (11.0, 22.0, 33))
        for got, want in zip(GG.placed((1, 2, 3), (10, 20, 30, 90)), (8.0, 21.0, 33.0)):
            self.assertAlmostEqual(got, want, places=9)
        c, s = math.cos(math.radians(60)), math.sin(math.radians(60))
        for got, want in zip(GG.placed((1, 2, 3), (10, 20, 30, 60)), (10 + c - 2 * s, 20 + s + 2 * c, 33.0)):
            self.assertAlmostEqual(got, want, places=9)

    def test_a_person_faces_heading_0_unless_told_and_has_one_place_a_frame(self):
        self.assertEqual(GG.person_track({"name": "a", "kind": "stand_in", "at": [1, 2, 0]}, 3), [(1.0, 2.0, 0.0, 0.0)] * 3)
        path = [{"frame": 2, "at": [0, 0, 0]}, {"frame": 6, "at": [4, 0, 0], "heading": 90}]
        track = GG.person_track({"name": "a", "kind": "stand_in", "path": path}, 9)
        self.assertEqual(len(track), 9)
        self.assertEqual(track[0], (0.0, 0.0, 0.0, 0.0))
        self.assertEqual(track[3], (2.0, 0.0, 0.0, 45.0))
        self.assertEqual(track[8], (4.0, 0.0, 0.0, 90.0))
        GG.person_track({"name": "a", "kind": "stand_in", "at": [1, 2, 0], "heading": 36000.0}, 1)
        with self.assertRaises(ValueError):
            GG.person_track({"name": "a", "kind": "stand_in", "at": [1, 2, 0], "heading": 36000.5}, 1)
        with self.assertRaises(ValueError):
            GG.person_track({"name": "a", "kind": "stand_in", "path": [{"frame": 1, "at": [0, 0, 0]}, {"frame": 2, "at": [1, 0, 0], "heading": 36000.5}]}, 3)


class CardHeld(unittest.TestCase):
    def test_a_card_turned_a_quarter_stands_upright_across_y(self):
        card = GG.card_corners((1.0, 2.0, 0.5), 90.0, 2.0, 0.5)
        want = [(1.0, 1.5, 0.5), (1.0, 2.5, 0.5), (1.0, 2.5, 2.5), (1.0, 1.5, 2.5)]
        for corner, point in zip(card["corners"], want):
            for got, value in zip(corner, point):
                self.assertAlmostEqual(got, value, places=9)
        for got, value in zip(card["normal"], (1.0, 0.0, 0.0)):
            self.assertAlmostEqual(got, value, places=9)
        # at any heading it stays upright: two corners on the floor line, two straight above them
        for heading in (37.0, 200.0):
            corners = GG.card_corners((0.0, 0.0, 0.0), heading, 2.0, 0.5)["corners"]
            self.assertAlmostEqual(corners[0][2], 0.0, places=9)
            self.assertAlmostEqual(corners[1][2], 0.0, places=9)
            for low, high in ((corners[0], corners[3]), (corners[1], corners[2])):
                self.assertAlmostEqual(low[0], high[0], places=9)
                self.assertAlmostEqual(low[1], high[1], places=9)
                self.assertAlmostEqual(high[2], 2.0, places=9)
            self.assertAlmostEqual(GG._length(GG._sub(corners[1], corners[0])), 1.0, places=9)


class FaceHeld(unittest.TestCase):
    def test_the_head_of_a_plain_outline_is_read_to_the_row(self):
        # a head 40 wide over a neck 16 wide over shoulders 80 wide, a raised arm beside them, the matte at exactly 0.5
        box = GG.head_box(matte([(40, 120, 30, 70), (120, 140, 42, 58), (140, 400, 10, 90), (40, 400, 92, 97)], value=0.5))
        self.assertEqual(box["found"], "the neck")
        for key, want in (("u0", 0.30), ("u1", 0.70), ("v0", 0.10), ("v1", 0.295)):
            self.assertAlmostEqual(box[key], want, places=9, msg=key)
        self.assertIsNone(GG.head_box(matte([(40, 120, 30, 70)], value=0.49)))

    def test_a_brim_at_the_very_top_is_not_taken_for_the_whole_head(self):
        # five rows 60 wide over a head 40 wide: the neck is not looked for in the first 4% of the outline (15 rows of 360)
        box = GG.head_box(matte([(40, 45, 20, 80), (45, 120, 30, 70), (120, 140, 42, 58), (140, 400, 10, 90)]))
        self.assertEqual(box["found"], "the neck")
        self.assertAlmostEqual(box["v1"], (40 + 15) / 400, places=9)

    def test_a_narrowing_below_the_top_half_is_not_a_neck(self):
        box = GG.head_box(matte([(0, 60, 20, 80), (60, 100, 40, 60)], height=100))
        self.assertIn("no neck", box["found"])
        for key, want in (("u0", 0.2), ("u1", 0.8), ("v0", 0.0), ("v1", 0.15)):
            self.assertAlmostEqual(box[key], want, places=9, msg=key)
        self.assertEqual((GG.HEAD_SEARCH, GG.HEAD_NO_NECK, GG.HEAD_NECK, GG.FACE_OF_HEAD), (0.5, 0.15, 0.85, 0.8))

    def test_a_very_small_outline_still_gives_a_head(self):
        for rows, neck in ((1, 1), (4, 1), (23, 3), (24, 4)):
            box = GG.head_box(matte([(10, 10 + rows, 20, 80)], height=100))
            self.assertIn("no neck", box["found"], msg=str(rows))
            self.assertAlmostEqual(box["v0"], 0.10, places=9)
            self.assertAlmostEqual(box["v1"], (10 + neck) / 100, places=9, msg=str(rows))
            self.assertAlmostEqual(box["u1"] - box["u0"], 0.6, places=9)

    def test_the_face_is_measured_at_the_heads_own_height_on_the_card(self):
        # a camera high above the card looking down at it: the top of the card is nearer than its foot, so where
        # up the card the face is taken changes its width in pixels
        card = GG.card_corners((0.0, 0.0, 0.0), 0.0, 2.0, 0.5)
        box = {"u0": 0.4, "u1": 0.6, "v0": 0.1, "v1": 0.3, "found": "the neck"}
        at = (0.0, -1.0, 4.0)
        rotation = GG.axes_of(GG._unit(GG._sub((0.0, 0.0, 1.0), at)))
        got = GG.face_width_px(card, box, 0.16, at, rotation, 1000.0, 720, 1280)
        ends = [GG.project(card["point"](0.5 + side * 0.08, 0.2), at, rotation, 1000.0, 720, 1280) for side in (-1.0, 1.0)]
        self.assertAlmostEqual(got, math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]), places=9)
        lower = [GG.project(card["point"](0.5 + side * 0.08, 0.4 / 3.0), at, rotation, 1000.0, 720, 1280) for side in (-1.0, 1.0)]
        self.assertGreater(abs(got - math.hypot(lower[1][0] - lower[0][0], lower[1][1] - lower[0][1])), 0.5)
        self.assertAlmostEqual(GG.face_share(box)[0], 0.16, places=12)
        # a camera in the card's own plane looking along it has one end of the face behind it: no width, not half of one
        beside = (0.0, -0.001, 1.6)
        self.assertIsNone(GG.face_width_px(card, {"u0": 0.3, "u1": 0.7, "v0": 0.1, "v1": 0.3, "found": "the neck"}, 0.4, beside, GG.axes_of((1.0, 0.0, 0.0)), 1000.0, 720, 1280))
        self.assertEqual(GG.face_share(box, 0.21), (0.21, "the guide's own face_width"))


def small_plan():
    box = {"name": "seat", "kind": "box", "size": [1, 1, 0.1], "material": "cloth"}
    return {"version": 1, "name": "small", "materials": {"cloth": {"kind": "plain", "colour": [0.5, 0.1, 0.1]}}, "ground": {"level": 0.0}, "objects": [
        {"name": "floor", "kind": "paving", "joint_material": "cloth"},
        {"name": "cushion", "kind": "group", "children": [box, dict(box, name="pad"), {"name": "tassels", "kind": "repeat", "from": [0, 0, 0], "to": [1, 0, 0], "count": 4, "child": dict(box, name="tassel")}]},
        {"name": "rail", "kind": "repeat", "from": [0, 0, 0], "to": [6, 0, 0], "spacing": 0.6, "child": dict(box, name="post")},
        {"name": "flags", "kind": "flagline", "pennants": 5},
        {"name": "wall", "kind": "box", "size": [4, 0.2, 3], "material": "cloth"},
    ]}


NOT_A_NAME = "holds a name that is not an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit"


def leaving(*names, **more):
    return guide(set=dict({"id": SET, "plan_revision": 1, "leave_out": list(names)}, **more))


class LeavesOut(unittest.TestCase):
    def test_a_guide_that_names_nothing_leaves_nothing_out_and_draws_the_very_same_plan(self):
        plan = small_plan()
        for g in (guide(), leaving(), guide(set=None)):
            self.assertEqual(GG.leave_out_of(g), ())
            drawn, left = GG.plan_without(plan, GG.leave_out_of(g))
            self.assertIs(drawn, plan)
            self.assertIsNone(left)

    def test_the_names_come_back_in_the_guides_order(self):
        self.assertEqual(GG.leave_out_of(leaving("wall", "cushion")), ("wall", "cushion"))
        self.assertEqual(GG.leave_out_of(leaving(*[f"n{i}" for i in range(GG.MAX_LEAVE_OUT)])), tuple(f"n{i}" for i in range(GG.MAX_LEAVE_OUT)))
        # a name is held to the pattern a plan object's name is held to: 40 characters is the longest
        self.assertEqual(GG.LEAVE_OUT_NAME, "[A-Za-z0-9][A-Za-z0-9_.-]{0,39}")
        self.assertEqual(GG.leave_out_of(leaving("x" * 40, "9.post-a", "rack_L")), ("x" * 40, "9.post-a", "rack_L"))

    def test_a_list_that_is_not_names_is_refused_in_words(self):
        # a list given as null is not a list: the worker's and the edge's check refuse it too (shotGuide.mjs readLeaveOut)
        for bad, words in (("cushion", "not a list of at most 20 names"), ({"cushion": True}, "not a list of at most 20 names"), ([f"n{i}" for i in range(21)], "not a list of at most 20 names"),
                           (None, "not a list of at most 20 names"),
                           ([""], NOT_A_NAME), (["x" * 41], NOT_A_NAME), ([7], NOT_A_NAME), ([None], NOT_A_NAME), ([True], NOT_A_NAME), ([["cushion"]], NOT_A_NAME),
                           # a line break (in it, and at its end, which `$` alone would pass), an angle bracket, a NUL, a space, a first character that is no letter or digit, a letter that is not ASCII
                           (["a\nb"], NOT_A_NAME), (["cushion\n"], NOT_A_NAME), (["<cushion>"], NOT_A_NAME), (["a\x00b"], NOT_A_NAME), (["rack L"], NOT_A_NAME), (["cushion "], NOT_A_NAME),
                           (["_cushion"], NOT_A_NAME), ([".cushion"], NOT_A_NAME), (["coussin\u00e9"], NOT_A_NAME), (["\u0663"], NOT_A_NAME),
                           (["cushion", "wall", "cushion"], 'names "cushion" twice')):
            with self.assertRaisesRegex(ValueError, words, msg=repr(bad)):
                GG.leave_out_of(guide(set={"id": SET, "plan_revision": 1, "leave_out": bad}))
            # and the guide's own check says the same, so a render and a mask-in both stop on it
            with self.assertRaisesRegex(ValueError, words, msg=repr(bad)):
                GG.check_guide(guide(set={"id": SET, "plan_revision": 1, "leave_out": bad}))

    def test_a_guide_that_leaves_something_out_is_the_same_guide_in_every_other_way(self):
        plain, with_list = guide(), leaving("cushion")
        self.assertEqual(GG.check_guide(with_list), GG.check_guide(plain))
        self.assertEqual(GG.camera_track(with_list), GG.camera_track(plain))
        self.assertEqual(GG.size_of(with_list), GG.size_of(plain))

    def test_a_named_top_level_object_goes_with_everything_it_makes_and_the_rest_is_drawn_as_it_was(self):
        plan = small_plan()
        before = json.dumps(plan, sort_keys=True)
        drawn, left = GG.plan_without(plan, ("cushion",))
        self.assertEqual([node["name"] for node in drawn["objects"]], ["floor", "rail", "flags", "wall"])
        # two boxes and four tassels
        self.assertEqual(left, {"names": ["cushion"], "objects": 6})
        # the plan that was handed in is not changed, and everything but the objects is the plan's own
        self.assertEqual(json.dumps(plan, sort_keys=True), before)
        self.assertEqual({k: v for k, v in drawn.items() if k != "objects"}, {k: v for k, v in plan.items() if k != "objects"})
        for kept in drawn["objects"]:
            self.assertIs(kept, next(node for node in plan["objects"] if node["name"] == kept["name"]))

    def test_the_count_is_the_drawn_objects_of_every_name_together(self):
        plan = small_plan()
        # the floor and its bed, eleven posts, a line and five pennants
        drawn, left = GG.plan_without(plan, ("flags", "floor", "rail"))
        self.assertEqual([node["name"] for node in drawn["objects"]], ["cushion", "wall"])
        self.assertEqual(left, {"names": ["flags", "floor", "rail"], "objects": 2 + 11 + 6})
        self.assertEqual(left["objects"], sum(G.drawn_objects(node) for node in plan["objects"]) - sum(G.drawn_objects(node) for node in drawn["objects"]))

    def test_a_name_no_top_level_object_has_stops_the_job_and_every_such_name_is_listed(self):
        plan = small_plan()
        with self.assertRaisesRegex(ValueError, r"""^the guide leaves out "cushon", and the set's plan has no top-level object of that name\. set\.leave_out names top-level objects of the plan, each by its name$"""):
            GG.plan_without(plan, ("cushion", "cushon"))
        with self.assertRaisesRegex(ValueError, r"""leaves out "Cushion", "throne", and the set's plan has no top-level object of those names"""):
            GG.plan_without(plan, ("Cushion", "wall", "throne"))
        # an object inside a group or a repeat is not a top-level object: its top-level one is what a guide names, and the words say which
        for inner, holder in (("seat", "cushion"), ("pad", "cushion"), ("tassels", "cushion"), ("tassel", "cushion"), ("post", "rail")):
            with self.assertRaises(ValueError) as caught:
                GG.plan_without(plan, (inner,))
            self.assertEqual(str(caught.exception), f'the guide leaves out "{inner}", and the set\'s plan has no top-level object of that name. "{inner}" is inside "{holder}": name that. '
                                                    "set.leave_out names top-level objects of the plan, each by its name")
        # each missing name that is inside something gets its own line; one that is nowhere in the plan gets none
        with self.assertRaises(ValueError) as caught:
            GG.plan_without(plan, ("tassel", "throne", "wall", "post"))
        self.assertEqual(str(caught.exception), 'the guide leaves out "tassel", "throne", "post", and the set\'s plan has no top-level object of those names. "tassel" is inside "cushion": name that. '
                                                '"post" is inside "rail": name that. set.leave_out names top-level objects of the plan, each by its name')
        # a name that would break a line of the job's log is shown with nothing in it that could
        with self.assertRaises(ValueError) as caught:
            GG.plan_without(plan, ('a\nb"c',))
        self.assertIn('"a?b?c"', str(caught.exception))
        self.assertNotIn("\n", str(caught.exception))

    def test_leaving_out_every_object_stops_the_job(self):
        with self.assertRaisesRegex(ValueError, "leaves out every object of the set's plan: there would be no set to draw"):
            GG.plan_without(small_plan(), ("floor", "cushion", "rail", "flags", "wall"))

    def test_the_meditate_plans_cushion_is_two_drawn_objects(self):
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "__fixtures__", "meditate_terrace_plan.json")) as fh:
            plan = json.load(fh)
        drawn, left = GG.plan_without(plan, GG.leave_out_of(leaving("cushion")))
        self.assertEqual(left, {"names": ["cushion"], "objects": 2})
        self.assertEqual(len(drawn["objects"]), len(plan["objects"]) - 1)
        self.assertNotIn("cushion", [node["name"] for node in drawn["objects"]])
        self.assertEqual(G.check_plan(drawn)[1], G.check_plan(plan)[1] - 2)

    def test_the_sentence_says_what_was_left_out_and_how_many_objects_that_was(self):
        self.assertEqual(GG.left_out_words({"names": ["cushion"], "objects": 2}), "Left out of this render, as the guide asks: cushion. That is 2 drawn objects fewer than the plan lays out. The plan is not changed.")
        self.assertEqual(GG.left_out_words({"names": ["rock", "wall"], "objects": 1}), "Left out of this render, as the guide asks: rock, wall. That is 1 drawn object fewer than the plan lays out. The plan is not changed.")


class Props(unittest.TestCase):
    """A prop: a plain solid standing on the centre of its bottom face, still or moving along its keys."""

    BOOK = {"name": "book", "kind": "box", "size": [0.16, 0.24, 0.04], "colour": [0.4, 0.2, 0.1],
            "path": [{"frame": 5, "at": [0, 0, 1.2]}, {"frame": 13, "at": [0.2, 0, 1.2], "rotate": [0, 20, 0]}, {"frame": 25, "at": [0.5, 0.1, 0], "rotate": [0, 0, 40]}]}

    def test_a_box_and_a_cylinder_stand_on_the_centre_of_their_bottom_face_like_a_plan_box(self):
        verts, faces = GG.prop_mesh(self.BOOK)
        self.assertEqual((verts, faces), G.box_mesh([0.16, 0.24, 0.04]))
        self.assertTrue(closed(faces))
        self.assertAlmostEqual(volume(verts, faces), 0.16 * 0.24 * 0.04, places=9)
        self.assertEqual(min(v[2] for v in verts), 0.0)
        self.assertAlmostEqual(sum(v[0] for v in verts) / len(verts), 0.0, places=12)
        can = GG.prop_mesh({"name": "can", "kind": "cylinder", "radius": 0.05, "height": 0.12, "at": [0, 0, 0]})
        self.assertTrue(closed(can[1]))
        self.assertEqual((min(v[2] for v in can[0]), max(v[2] for v in can[0])), (0.0, 0.12))

    def test_a_still_prop_is_the_same_on_every_frame(self):
        still = {"name": "cup", "kind": "box", "size": [0.1, 0.1, 0.1], "at": [1, 2, 0.8], "rotate": [0, 0, 30]}
        self.assertEqual(GG.prop_track(still, 4), [(1.0, 2.0, 0.8, 0.0, 0.0, 30.0)] * 4)
        self.assertEqual(GG.prop_track({**still, "rotate": None}, 2)[0][3:], (0.0, 0.0, 0.0))

    def test_a_linear_path_is_held_outside_its_keys_and_a_straight_line_between_them(self):
        track = GG.prop_track(self.BOOK, 30)
        self.assertEqual(track[0], (0.0, 0.0, 1.2, 0.0, 0.0, 0.0))        # frame 1: held at the first key (frame 5)
        self.assertEqual(track[4], (0.0, 0.0, 1.2, 0.0, 0.0, 0.0))
        for k, want in enumerate((0.1, 0.0, 1.2, 0.0, 10.0, 0.0)):         # frame 9: half way to the key on 13
            self.assertAlmostEqual(track[8][k], want, places=9)
        self.assertEqual(track[24], (0.5, 0.1, 0.0, 0.0, 0.0, 40.0))
        self.assertEqual(track[29], track[24])                              # held after the last key
        self.assertIsNone(GG.prop_keys(self.BOOK, 30)["keys"][1]["left"])

    def test_a_smooth_paths_bezier_handles_draw_the_very_curve_along_draws(self):
        smooth = dict(self.BOOK, interpolation="smooth")
        keyed = GG.prop_keys(smooth, 30)
        track = GG.prop_track(smooth, 30)
        self.assertTrue(keyed["smooth"])
        keys = keyed["keys"]
        for a, b in zip(keys, keys[1:]):
            for frame in range(a["frame"] + 1, b["frame"]):
                t = (frame - a["frame"]) / (b["frame"] - a["frame"])
                for k in range(6):
                    # the handles are a third of the way along: x is linear in t, so the value is the cubic at t
                    (lx, p1), (rx, p2) = a["right"][k], b["left"][k]
                    self.assertAlmostEqual(lx, a["frame"] + (b["frame"] - a["frame"]) / 3.0)
                    self.assertAlmostEqual(rx, b["frame"] - (b["frame"] - a["frame"]) / 3.0)
                    p0, p3 = a["value"][k], b["value"][k]
                    cubic = (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3
                    self.assertAlmostEqual(cubic, track[frame - 1][k], places=9)
        # it starts and ends at rest: the end handles are level
        self.assertEqual([v for _f, v in keys[0]["right"]], list(keys[0]["value"]))
        self.assertEqual([v for _f, v in keys[-1]["left"]], list(keys[-1]["value"]))

    def test_a_bad_prop_is_refused_in_a_sentence_that_names_it(self):
        for prop, words in (({**self.BOOK, "at": [0, 0, 0]}, "book: it gives at or rotate and a path"),
                            ({**self.BOOK, "path": self.BOOK["path"][:1]}, "book: a path needs at least two keys"),
                            ({**self.BOOK, "interpolation": "bouncy"}, "book: its interpolation"),
                            ({**self.BOOK, "size": [0.001, 1, 1]}, "book: size is outside"),
                            ({"name": "can", "kind": "cylinder", "radius": 50, "height": 1, "at": [0, 0, 0]}, "can: radius is outside")):
            with self.assertRaises(ValueError) as caught:
                GG.prop_mesh(prop)
                GG.prop_track(prop, 30)
            self.assertIn(words, str(caught.exception))
        with self.assertRaisesRegex(ValueError, "two props are named"):
            GG.check_guide(guide(props=[self.BOOK, dict(self.BOOK, name="BOOK")]))
        with self.assertRaisesRegex(ValueError, "at most 12"):
            GG.check_guide(guide(props=[dict(self.BOOK, name=f"b{i}") for i in range(13)]))
        self.assertEqual(GG.check_guide(guide(props=[self.BOOK])), (25, 0))


if __name__ == "__main__":
    unittest.main()
