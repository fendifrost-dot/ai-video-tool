"""The maths of a shot guide, proven without Blender. Plain unittest.

Run: cd workers/blender && python -m unittest guide_geometry_test
"""
import math
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guide_fixture as F  # noqa: E402
import guide_geometry as GG  # noqa: E402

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
        for bad in ({"version": 2}, {"frames": 0}, {"frames": GG.MAX_FRAMES + 1}, {"frames": 2.5}, {"size": "1920x1080"}, {"camera": {"keys": []}}, {"camera": {"keys": [{}] * (GG.MAX_KEYS + 1)}},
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
        for pose in GG.POSES:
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


if __name__ == "__main__":
    unittest.main()
