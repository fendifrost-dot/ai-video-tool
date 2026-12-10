"""The maths of a built set, proven without Blender. Plain unittest.

Run: cd workers/blender && python -m unittest set_geometry_test
"""
import json
import math
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import set_geometry as G  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
FIXTURE = os.path.join(HERE, "__fixtures__", "meditate_terrace_plan.json")


def volume(verts, faces):
    """The volume a closed mesh holds. Positive only when every face is wound to point out."""
    total = 0.0
    for face in faces:
        a = verts[face[0]]
        for i in range(1, len(face) - 1):
            b, c = verts[face[i]], verts[face[i + 1]]
            total += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6.0
    return total


def closed(faces):
    """Every edge is used by exactly two faces, once each way."""
    seen = {}
    for face in faces:
        for i in range(len(face)):
            edge = (face[i], face[(i + 1) % len(face)])
            seen[edge] = seen.get(edge, 0) + 1
    return all(n == 1 and seen.get((b, a)) == 1 for (a, b), n in seen.items())


class Primitives(unittest.TestCase):
    def test_a_lathe_is_closed_and_holds_the_volume_of_what_it_turns(self):
        verts, faces = G.lathe_mesh([(0.5, 0.0), (0.5, 2.0)], 64)
        self.assertTrue(closed(faces))
        self.assertAlmostEqual(volume(verts, faces), math.pi * 0.25 * 2.0, delta=0.01)
        # a baluster: narrow, wide, narrow, and closed at both ends without being told to
        verts, faces = G.lathe_mesh([(0.02, 0.0), (0.035, 0.2), (0.02, 0.4), (0.03, 0.6)], 12)
        self.assertTrue(closed(faces))
        self.assertGreater(volume(verts, faces), 0)
        self.assertEqual(min(v[2] for v in verts), 0.0)
        self.assertAlmostEqual(max(v[2] for v in verts), 0.6)
        self.assertAlmostEqual(max(math.hypot(v[0], v[1]) for v in verts), 0.035)

    def test_a_lathe_refuses_a_profile_it_cannot_turn(self):
        with self.assertRaisesRegex(ValueError, "at least two points"):
            G.lathe_mesh([(1, 0)])
        with self.assertRaisesRegex(ValueError, "below 0"):
            G.lathe_mesh([(-1, 0), (1, 1)])
        with self.assertRaisesRegex(ValueError, "above 0 somewhere"):
            G.lathe_mesh([(0, 0), (0, 1)])
        with self.assertRaisesRegex(ValueError, "3 segments"):
            G.lathe_mesh([(1, 0), (1, 1)], 2)

    def test_a_cone_a_ball_and_a_box_hold_their_volume(self):
        verts, faces = G.cylinder_mesh(1.0, 3.0, 64, radius_top=0.0)
        self.assertTrue(closed(faces))
        self.assertAlmostEqual(volume(verts, faces), math.pi * 3.0 / 3.0, delta=0.01)
        verts, faces = G.sphere_mesh(0.085, 48)
        self.assertTrue(closed(faces))
        self.assertAlmostEqual(volume(verts, faces), 4.0 / 3.0 * math.pi * 0.085 ** 3, delta=3e-5)
        self.assertAlmostEqual(min(v[2] for v in verts), -0.085)
        verts, faces = G.box_mesh((0.12, 0.12, 0.95))
        self.assertTrue(closed(faces))
        self.assertAlmostEqual(volume(verts, faces), 0.12 * 0.12 * 0.95)
        self.assertEqual((min(v[2] for v in verts), max(v[2] for v in verts)), (0.0, 0.95))
        with self.assertRaisesRegex(ValueError, "above 0 on every side"):
            G.box_mesh((1, 0, 1))

    def test_a_bevel_cuts_the_top_edge_back_and_a_bevel_too_large_is_dropped(self):
        square = [(0, 0), (1, 0), (1, 1), (0, 1)]
        plain_v, plain_f = G.slab_mesh(square, 0.0, 0.1)
        cut_v, cut_f = G.slab_mesh(square, 0.0, 0.1, 0.02)
        self.assertEqual(len(plain_v), 8)
        self.assertEqual(len(cut_v), 12)
        self.assertTrue(closed(cut_f))
        self.assertLess(volume(cut_v, cut_f), volume(plain_v, plain_f))
        top = [v for v in cut_v if abs(v[2] - 0.1) < 1e-9]
        self.assertAlmostEqual(min(v[0] for v in top), 0.02)
        self.assertAlmostEqual(max(v[0] for v in top), 0.98)
        # a bevel wider than half the slab leaves nothing of the top face: the slab keeps a square edge
        self.assertEqual(len(G.slab_mesh(square, 0.0, 2.0, 0.6)[0]), 8)
        # and one taller than the slab is dropped too
        self.assertEqual(len(G.slab_mesh(square, 0.0, 0.01, 0.02)[0]), 8)
        # the outline may be given clockwise: the slab still points out
        self.assertGreater(volume(*G.slab_mesh(square[::-1], 0.0, 0.1, 0.02)), 0)

    def test_an_extrude_takes_a_concave_footprint_and_holds_its_area(self):
        ell = [(0, 0), (4, 0), (4, 1), (1, 1), (1, 3), (0, 3)]
        verts, faces = G.extrude_mesh(ell, 2.0)
        self.assertTrue(closed(faces))
        self.assertAlmostEqual(volume(verts, faces), 6.0 * 2.0)
        self.assertAlmostEqual(volume(*G.extrude_mesh(ell[::-1], 2.0)), 12.0)
        with self.assertRaisesRegex(ValueError, "no area"):
            G.extrude_mesh([(0, 0), (1, 1), (2, 2)], 1.0)
        with self.assertRaisesRegex(ValueError, "height above 0"):
            G.extrude_mesh(ell, 0)


class Paving(unittest.TestCase):
    REGION = [(1.08, -5.34), (1.08, 6.5), (0.076, 6.5), (-2.23, -5.34)]

    def test_flags_fill_the_floor_stay_inside_it_and_never_touch(self):
        flags = G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=11)
        self.assertGreater(len(flags), 60)
        region = G.anticlockwise(self.REGION)
        area = sum(G.polygon_area(f) for f in flags)
        whole = G.polygon_area(region)
        # the flags cover most of the floor; the rest is joint, and slivers left out at the edge
        self.assertGreater(area / whole, 0.85)
        self.assertLess(area / whole, 1.0)
        for flag in flags:
            self.assertTrue(G.is_convex(flag))
            for x, y in flag:
                for i in range(len(region)):
                    ax, ay = region[i]
                    bx, by = region[(i + 1) % len(region)]
                    self.assertGreaterEqual((bx - ax) * (y - ay) - (by - ay) * (x - ax), -1e-6)
        # no two flags overlap: the piece they share is nothing
        for i in range(0, len(flags), 7):
            for j in range(i + 1, min(len(flags), i + 40)):
                shared = G.clip_convex(flags[i], flags[j])
                self.assertTrue(not shared or G.polygon_area(shared) < 1e-9)

    def test_the_flags_are_irregular_and_a_seed_repeats_them(self):
        a = G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=11)
        b = G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=11)
        c = G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=12)
        self.assertEqual(a, b)
        self.assertNotEqual(a, c)
        areas = sorted(G.polygon_area(f) for f in a)
        self.assertGreater(areas[-1] / areas[len(areas) // 4], 1.5)

    def test_a_paving_refuses_what_it_cannot_lay(self):
        with self.assertRaisesRegex(ValueError, "convex outline"):
            G.flagstone_layout([(0, 0), (4, 0), (4, 1), (1, 1), (1, 3), (0, 3)], 0.3, 0.6, 0.01)
        with self.assertRaisesRegex(ValueError, "narrower than the smallest flag"):
            G.flagstone_layout(self.REGION, 0.3, 0.6, 0.3)
        with self.assertRaisesRegex(ValueError, "smallest side above 0"):
            G.flagstone_layout(self.REGION, 0.6, 0.3, 0.01)
        with self.assertRaisesRegex(ValueError, "more than"):
            G.flagstone_layout([(0, 0), (60, 0), (60, 60), (0, 60)], 0.2, 0.25, 0.01)

    def test_every_flag_is_its_own_slab_with_its_own_tone_and_lift(self):
        flags = G.flagstone_layout(self.REGION, 0.35, 0.75, 0.012, seed=11)
        verts, faces, tones = G.paving_mesh(flags, 0.06, height_jitter=0.008, bevel=0.006, seed=11)
        self.assertEqual(len(faces), len(tones))
        self.assertTrue(closed(faces))
        self.assertGreater(volume(verts, faces), 0)
        self.assertEqual(min(v[2] for v in verts), 0.0)
        top = max(v[2] for v in verts)
        self.assertGreater(top, 0.06)
        self.assertLessEqual(top, 0.068 + 1e-9)
        self.assertGreater(len(set(tones)), len(flags) * 0.9)


class Lines(unittest.TestCase):
    def test_posts_by_spacing_land_on_both_ends_and_never_stand_further_apart_than_asked(self):
        posts = G.repeat_positions((1.08, -5.34, 0), (1.08, 6.5, 0), spacing=0.6)
        self.assertEqual(posts[0], (1.08, -5.34, 0.0))
        self.assertAlmostEqual(posts[-1][1], 6.5)
        gaps = [b[1] - a[1] for a, b in zip(posts, posts[1:])]
        self.assertLessEqual(max(gaps), 0.6 + 1e-9)
        self.assertAlmostEqual(max(gaps), min(gaps))
        self.assertEqual(len(posts), 21)

    def test_balusters_sit_between_two_posts_and_not_on_them(self):
        between = G.repeat_positions((0, 0, 0), (0.6, 0, 0), count=3, ends="none")
        self.assertEqual([round(p[0], 6) for p in between], [0.15, 0.3, 0.45])
        self.assertEqual([round(p[0], 6) for p in G.repeat_positions((0, 0, 0), (0.6, 0, 0), count=3)], [0.0, 0.3, 0.6])
        self.assertEqual([round(p[0], 6) for p in G.repeat_positions((0, 0, 0), (0.6, 0, 0), count=2, ends="start")], [0.0, 0.3])
        self.assertEqual(G.repeat_positions((0, 0, 0), (0.1, 0, 0), spacing=0.6, ends="none"), [])
        self.assertEqual(G.repeat_positions((0, 0, 0), (1, 0, 0), count=1), [(0.0, 0.0, 0.0)])

    def test_a_repeat_refuses_a_layout_it_cannot_read(self):
        with self.assertRaisesRegex(ValueError, "one of the two"):
            G.repeat_positions((0, 0, 0), (1, 0, 0))
        with self.assertRaisesRegex(ValueError, "one of the two"):
            G.repeat_positions((0, 0, 0), (1, 0, 0), count=2, spacing=0.5)
        with self.assertRaisesRegex(ValueError, "above 0"):
            G.repeat_positions((0, 0, 0), (1, 0, 0), spacing=0)
        with self.assertRaisesRegex(ValueError, "ends must be"):
            G.repeat_positions((0, 0, 0), (1, 0, 0), count=2, ends="middle")

    def test_a_hanging_line_meets_both_ends_and_hangs_by_its_sag_in_the_middle(self):
        line = G.catenary_points((0, 0, 2.0), (4, 0, 2.0), 0.3, 24)
        self.assertEqual(len(line), 25)
        self.assertAlmostEqual(line[0][2], 2.0, places=6)
        self.assertAlmostEqual(line[-1][2], 2.0, places=6)
        self.assertAlmostEqual(line[12][2], 1.7, places=6)
        self.assertAlmostEqual(min(p[2] for p in line), 1.7, places=6)
        # a true catenary, not a parabola: a deep one hangs lower at the quarter point than a parabola would
        deep = G.catenary_points((0, 0, 5.0), (4, 0, 5.0), 3.0, 24)
        parabola = 5.0 - 3.0 * (1 - (2 * 0.25 - 1) ** 2)
        self.assertLess(deep[6][2], parabola - 0.05)
        # the two ends at different heights: the sag is below the straight line between them
        slope = G.catenary_points((0, 0, 1.0), (4, 0, 3.0), 0.3, 24)
        self.assertAlmostEqual(slope[0][2], 1.0, places=6)
        self.assertAlmostEqual(slope[-1][2], 3.0, places=6)
        self.assertAlmostEqual(slope[12][2], 2.0 - 0.3, places=6)
        # no sag is a straight line
        self.assertAlmostEqual(G.catenary_points((0, 0, 1), (4, 0, 1), 0, 4)[2][2], 1.0)
        with self.assertRaisesRegex(ValueError, "below 0"):
            G.catenary_points((0, 0, 1), (4, 0, 1), -0.1)

    def test_pennants_hang_evenly_along_the_line_and_none_at_its_ends(self):
        line = G.catenary_points((0, 0, 2.0), (4, 0, 2.0), 0.3, 48)
        hung = G.pennants_along(line, 7)
        self.assertEqual(len(hung), 7)
        xs = [p[0][0] for p in hung]
        self.assertGreater(xs[0], 0.3)
        self.assertLess(xs[-1], 3.7)
        self.assertAlmostEqual(xs[3], 2.0, places=3)
        self.assertEqual(sorted(xs), xs)
        # the line runs along +X, so every pennant is turned to it
        for _, heading in hung:
            self.assertAlmostEqual(heading, 0.0, places=6)
        self.assertEqual(G.pennants_along(line, 0), [])
        verts, _faces = G.pennant_mesh(0.18, 0.22)
        self.assertEqual((max(v[2] for v in verts), min(v[2] for v in verts)), (0.0, -0.22))
        _tube_v, tube_f = G.tube_mesh(line, 0.004)
        self.assertTrue(closed(tube_f))


class Terrain(unittest.TestCase):
    def test_mountains_cover_their_arc_meet_the_ground_at_their_edges_and_stay_under_the_peak(self):
        verts, faces = G.terrain_mesh((2500, 9000), (-420, 1800), (135, 405), seed=3, around=96, outward=24)
        self.assertEqual(len(verts), 97 * 25)
        self.assertEqual(len(faces), 96 * 24)
        zs = [v[2] for v in verts]
        self.assertAlmostEqual(min(zs), -420.0, places=6)
        self.assertLessEqual(max(zs), 1800.0)
        self.assertGreater(max(zs), 400.0)
        for x, y, z in verts:
            d = math.hypot(x, y)
            self.assertGreaterEqual(d, 2500 - 1e-6)
            self.assertLessEqual(d, 9000 + 1e-6)
            if abs(d - 2500) < 1e-6 or abs(d - 9000) < 1e-6:
                self.assertAlmostEqual(z, -420.0, places=6)
        # the open side: nothing stands between 45 and 135 degrees, which is toward +Y
        for x, y, _ in verts:
            ang = math.degrees(math.atan2(y, x)) % 360
            self.assertFalse(45.001 < ang < 134.999)
        # every face points up
        for face in faces[::37]:
            a, b, c = verts[face[0]], verts[face[1]], verts[face[2]]
            nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            self.assertGreater(nz, 0)

    def test_a_full_ring_closes_on_itself_and_a_seed_repeats_it(self):
        verts, _faces = G.terrain_mesh((1000, 2000), (0, 500), (0, 360), seed=1, around=24, outward=4)
        self.assertEqual(len(verts), 24 * 5)
        self.assertEqual(G.terrain_mesh((1000, 2000), (0, 500), (0, 360), seed=1, around=24, outward=4)[0], verts)
        self.assertNotEqual(G.terrain_mesh((1000, 2000), (0, 500), (0, 360), seed=2, around=24, outward=4)[0], verts)

    def test_a_terrain_refuses_what_it_cannot_build(self):
        with self.assertRaisesRegex(ValueError, "near edge above 0"):
            G.terrain_mesh((0, 100), (0, 10), (0, 90))
        with self.assertRaisesRegex(ValueError, "above its base"):
            G.terrain_mesh((10, 100), (10, 10), (0, 90))
        with self.assertRaisesRegex(ValueError, "full turn"):
            G.terrain_mesh((10, 100), (0, 10), (0, 400))
        with self.assertRaisesRegex(ValueError, "at most"):
            G.terrain_mesh((10, 100), (0, 10), (0, 90), around=1000, outward=1000)


class Cameras(unittest.TestCase):
    def test_heading_0_looks_toward_minus_y_with_plus_x_on_frame_left(self):
        right, up, back = G.camera_rotation(heading=0, tilt=0)
        self.assertEqual([round(v, 9) + 0.0 for v in right], [-1.0, 0.0, 0.0])
        self.assertEqual([round(v, 9) + 0.0 for v in up], [0.0, 0.0, 1.0])
        self.assertEqual([round(v, 9) + 0.0 for v in back], [0.0, 1.0, 0.0])
        # a positive heading turns the view toward +X; a positive tilt looks down
        fwd = [-v for v in G.camera_rotation(heading=40.53, tilt=1.689)[2]]
        self.assertGreater(fwd[0], 0)
        self.assertLess(fwd[1], 0)
        self.assertLess(fwd[2], 0)
        heading, tilt = G.heading_tilt_of(G.camera_rotation(heading=-29.47, tilt=-0.681))
        self.assertAlmostEqual(heading, -29.47, places=6)
        self.assertAlmostEqual(tilt, -0.681, places=6)

    def test_a_camera_that_looks_at_a_point_faces_it_and_is_not_rolled(self):
        rot = G.camera_rotation(position=(2.2, 0.38, 0.9), look_at=(0.0, 0.38, 0.8))
        fwd = [-v for v in rot[2]]
        self.assertAlmostEqual(fwd[0], -2.2 / math.hypot(2.2, 0.1), places=9)
        self.assertAlmostEqual(rot[0][2], 0.0, places=9)
        with self.assertRaisesRegex(ValueError, "straight up or straight down"):
            G.camera_rotation(position=(0, 0, 5), look_at=(0, 0, 0))
        with self.assertRaisesRegex(ValueError, "needs a position"):
            G.camera_rotation(look_at=(0, 0, 0))

    def test_an_orbit_goes_once_round_at_one_height_and_does_not_repeat_its_first_place(self):
        places = G.orbit_positions((0.0, 0.38), 2.2, 0.9, 96)
        self.assertEqual(len(places), 96)
        for x, y, z in places:
            self.assertAlmostEqual(math.hypot(x, y - 0.38), 2.2, places=9)
            self.assertEqual(z, 0.9)
        self.assertEqual((round(places[0][0], 9), round(places[0][1], 9)), (2.2, 0.38))
        self.assertAlmostEqual(places[24][0], 0.0, places=9)
        self.assertAlmostEqual(places[24][1], 2.58, places=9)
        self.assertGreater(math.dist(places[0], places[-1]), 0.1)
        # a part turn ends where it says
        half = G.orbit_positions((0, 0), 1.0, 0.0, 5, start=0, arc=180)
        self.assertAlmostEqual(half[-1][0], -1.0, places=9)
        with self.assertRaisesRegex(ValueError, "radius above 0"):
            G.orbit_positions((0, 0), 0, 1, 4)

    def test_the_lens_and_the_horizon_row_are_set_the_way_the_terrace_set_sets_them(self):
        # terrace_set2.py: lens = F * 36 / 1920, shift_y = (prow - 960) / 1920
        self.assertAlmostEqual(G.lens_of(G.focal_pixels(1564.45, 1080, 1080), 1920), 1564.45 * 36.0 / 1920.0)
        self.assertAlmostEqual(G.shift_y_of(926, 1920), (926 - 960) / 1920)
        self.assertEqual(G.shift_y_of(None, 1920), 0.0)
        # a focal given for a 1080 frame, on a preview half the size
        self.assertAlmostEqual(G.focal_pixels(1564.45, 1080, 540), 782.225)


class Void(unittest.TestCase):
    def test_a_level_camera_that_saw_nothing_counts_every_pixel_below_its_horizon_row_as_void(self):
        import numpy as np

        rot = G.camera_rotation(heading=0, tilt=0)
        alpha = np.zeros((1920, 1080), np.float32)
        got = G.void_stats(alpha, rot, 1564.45, horizon_row=926)
        self.assertEqual(got["pixels"], 1920 * 1080)
        self.assertEqual(got["void"], (1920 - 926) * 1080)
        self.assertEqual(got["sky"], 926 * 1080)
        self.assertEqual(got["object"], 0)
        self.assertAlmostEqual(got["void_share"], (1920 - 926) / 1920)
        # with no horizon row the lens axis is the middle row
        self.assertEqual(G.void_stats(alpha, rot, 1564.45)["void"], 960 * 1080)

    def test_a_frame_the_set_fills_has_no_void_and_one_hole_below_the_horizon_is_counted_exactly(self):
        import numpy as np

        rot = G.camera_rotation(heading=0, tilt=0)
        alpha = np.ones((960, 540), np.float32)
        self.assertEqual(G.void_stats(alpha, rot, 782.2, horizon_row=463)["void"], 0)
        alpha[700:703, 100:110] = 0.0          # 30 pixels the camera saw nothing in, below the horizon
        alpha[10:12, 0:5] = 0.0                # 10 pixels of sky
        got = G.void_stats(alpha, rot, 782.2, horizon_row=463)
        self.assertEqual((got["void"], got["sky"], got["object"]), (30, 10, 960 * 540 - 40))
        self.assertEqual(got["void"] + got["sky"] + got["object"], got["pixels"])

    def test_a_camera_tilted_down_sees_more_void_and_the_single_pixel_rule_agrees_with_the_count(self):
        import numpy as np

        alpha = np.zeros((96, 54), np.float32)
        level = G.void_stats(alpha, G.camera_rotation(heading=79.2, tilt=0), 78.0)
        down = G.void_stats(alpha, G.camera_rotation(heading=79.2, tilt=13.905), 78.0)
        self.assertEqual(level["void"], 48 * 54)
        self.assertGreater(down["void"], level["void"])
        rot = G.camera_rotation(heading=79.2, tilt=13.905)
        by_hand = sum(1 for r in range(96) for c in range(54) if G.ray_world_z(rot, 78.0, 54, 96, None, c, r) < 0)
        self.assertEqual(down["void"], by_hand)
        with self.assertRaisesRegex(ValueError, "rows and columns"):
            G.void_stats(np.zeros((2, 2, 4)), rot, 78.0)

    def test_frames_are_said_as_the_stretches_they_make(self):
        self.assertEqual(G.frame_ranges([5, 3, 4, 9, 9]), [(3, 5), (9, 9)])
        self.assertEqual(G.frame_ranges([]), [])


class Plan(unittest.TestCase):
    def test_the_meditate_plan_is_inside_the_limits_and_its_repeats_are_counted(self):
        with open(FIXTURE) as fh:
            plan = json.load(fh)
        nodes, instances = G.check_plan(plan)
        self.assertGreater(nodes, 40)
        self.assertLessEqual(nodes, G.MAX_OBJECTS)
        self.assertGreater(instances, 200)
        self.assertLessEqual(instances, G.MAX_INSTANCES)

    def test_a_plan_that_asks_for_too_much_is_refused_in_words(self):
        box = {"name": "b", "kind": "box", "size": [1, 1, 1]}
        many = {"name": "r", "kind": "repeat", "child": box, "from": [0, 0, 0], "to": [100000, 0, 0], "spacing": 0.01}
        with self.assertRaisesRegex(ValueError, "lays out more than"):
            G.count_nodes([many])
        with self.assertRaisesRegex(ValueError, "writes more than"):
            G.count_nodes([dict(box, name=f"b{i}") for i in range(G.MAX_OBJECTS + 1)])
        deep = box
        for i in range(G.MAX_DEPTH + 1):
            deep = {"name": f"g{i}", "kind": "group", "children": [deep]}
        with self.assertRaisesRegex(ValueError, "deep"):
            G.count_nodes([deep])
        with self.assertRaisesRegex(ValueError, "does not know"):
            G.count_nodes([{"name": "x", "kind": "teapot"}])
        with self.assertRaisesRegex(ValueError, "version"):
            G.check_plan({"version": 2, "objects": [box], "materials": {}, "ground": {}})
        with self.assertRaisesRegex(ValueError, "no ground"):
            G.check_plan({"version": 1, "objects": [box], "materials": {}})

    def test_a_repeat_is_counted_by_arithmetic_and_refused_before_any_list_is_built(self):
        # found in review, 10 Dec 2026: the count used to be the length of a list of every place
        with self.assertRaisesRegex(ValueError, "more than 6000 places"):
            G.repeat_positions([0, 0, 0], [100000, 0, 0], spacing=1e-9)
        with self.assertRaisesRegex(ValueError, "more than 6000 places"):
            G.repeat_positions([0, 0, 0], [1, 0, 0], spacing=5e-324)
        self.assertEqual(G.repeat_layout([0, 0, 0], [1, 0, 0], spacing=10, ends="none")[0], 0)
        self.assertEqual(G.repeat_layout([0, 0, 0], [6, 0, 0], spacing=0.6), (11, 10))
        box = {"name": "b", "kind": "box"}
        empty = {"name": "inner", "kind": "repeat", "from": [0, 0, 0], "to": [1, 0, 0], "spacing": 10, "ends": "none", "child": box}
        with self.assertRaisesRegex(ValueError, "more than 6000 places"):
            G.count_nodes([{"name": "outer", "kind": "repeat", "from": [0, 0, 0], "to": [100000, 0, 0], "spacing": 1e-9, "child": empty}])
        with self.assertRaisesRegex(ValueError, "lays out nothing"):
            G.count_nodes([empty])

    def test_a_paving_is_held_by_the_box_its_layout_walks_and_the_plan_by_its_totals(self):
        sliver = [[0, 0], [0.001, 0], [100000.001, 100000], [100000, 100000]]
        with self.assertRaisesRegex(ValueError, "more than 40000 flags over the box"):
            G.flagstone_layout(sliver, 0.2, 0.3, 0.01)
        with self.assertRaisesRegex(ValueError, "more than 40000 flags over the box"):
            G.count_nodes([{"name": "s", "kind": "paving", "region": sliver, "flag": [0.2, 0.3]}])
        # a floor the count lets through is a floor the layout lays: the two hold the same number
        self.assertLessEqual(len(G.flagstone_layout([[0, 0], [77.4, 0], [77.4, 77.4], [0, 77.4]], 1.0, 1.0, 0.0)), G.MAX_FLAGS)
        floor = {"name": "f", "kind": "paving", "region": [[0, 0], [30, 0], [30, 30], [0, 30]], "flag": [0.5, 0.6]}
        self.assertEqual(G.count_nodes([floor]), (1, 1))
        with self.assertRaisesRegex(ValueError, "more than 60000 flags in all"):
            G.count_nodes([{"name": "r", "kind": "repeat", "from": [0, 0, 0], "to": [6000, 0, 0], "count": 600, "child": floor}])
        with self.assertRaisesRegex(ValueError, "more than 200000 terrain cells in all"):
            G.count_nodes([{"name": f"t{i}", "kind": "terrain", "segments": [200, 200]} for i in range(6)])

    def test_a_coverage_picture_that_is_not_a_measurement_is_refused(self):
        import numpy as np
        good = np.zeros((4, 6)); good[2:, :] = 1.0
        G.check_coverage(good, "v")
        with self.assertRaisesRegex(ValueError, "not numbers"):
            G.check_coverage(np.full((4, 6), np.nan), "v")
        with self.assertRaisesRegex(ValueError, "neither covered nor empty"):
            G.check_coverage(np.full((4, 6), 0.5), "v")

    def test_colours_go_from_the_screen_to_light(self):
        self.assertEqual(G.srgb_to_linear(0), 0.0)
        self.assertAlmostEqual(G.srgb_to_linear(1), 1.0)
        self.assertAlmostEqual(G.srgb_to_linear(0.5), 0.21404, places=4)



def png_header(width, height, rest=b"", depth=8):
    """A PNG's first bytes: the signature and a first chunk (IHDR) that declares this size. Not a whole picture."""
    return G.PNG_MAGIC + (13).to_bytes(4, "big") + b"IHDR" + width.to_bytes(4, "big") + height.to_bytes(4, "big") + bytes([depth, 2, 0, 0, 0]) + rest


JPEG_START = b"\xff\xd8"
JPEG_APP0 = b"\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"


def jpeg_frame(width, height):
    """A JPEG frame header (SOF0) that declares this size."""
    return bytes([0xFF, 0xC0, 0x00, 0x0B, 0x08]) + height.to_bytes(2, "big") + width.to_bytes(2, "big") + bytes([1, 1, 0x11, 0])


def jpeg_header(width, height, frame=0xC0):
    """A JPEG's first bytes: an application block, then a frame header that declares this size."""
    return (b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00" + bytes([0xFF, frame, 0x00, 0x0B, 0x08])
            + height.to_bytes(2, "big") + width.to_bytes(2, "big") + bytes([1, 1, 0x11, 0]))


class AnObjectsPictureStartsAtItsOwnPlace(unittest.TestCase):
    """Where an object's texture starts in the repeat: from its name, the same every build, never alike by distance."""

    def test_it_is_a_part_of_one_repeat_on_each_axis_and_the_same_every_time(self):
        for name in ("post", "post.002", "wall_north", "terrace_floor", ""):
            shift = G.picture_shift(name)
            self.assertEqual(len(shift), 3)
            self.assertTrue(all(0.0 <= v < 1.0 for v in shift), shift)
            self.assertEqual(shift, G.picture_shift(name))
        # worked out once by hand from sha256("post"): a build on another day and another machine gives the same
        self.assertEqual(G.picture_shift("post"), tuple(int.from_bytes(__import__("hashlib").sha256(b"post").digest()[4 * i:4 * i + 4], "big") / 2 ** 32 for i in range(3)))

    def test_two_objects_do_not_start_alike(self):
        names = [f"post.{i:03d}" for i in range(2, 202)] + ["post"]
        shifts = [G.picture_shift(name) for name in names]
        self.assertEqual(len(set(shifts)), len(names))
        # and not nearly alike on every axis at once: the closest pair of 201 is still apart
        closest = min(max(abs(a[k] - b[k]) for k in range(3)) for i, a in enumerate(shifts) for b in shifts[i + 1:])
        self.assertGreater(closest, 0.005)


class APictureSizeIsReadFromItsHeader(unittest.TestCase):
    """What a texture file declares, with nothing decoded: the same reading as setBuild.mjs pictureSize."""

    def test_a_png_and_a_jpeg_say_their_size(self):
        self.assertEqual(G.picture_size(png_header(4096, 2048)), (4096, 2048))
        self.assertEqual(G.picture_size(png_header(60000, 60000)), (60000, 60000))
        self.assertEqual(G.picture_size(jpeg_header(8192, 4096)), (8192, 4096))
        self.assertEqual(G.picture_size(jpeg_header(200, 300, frame=0xC2)), (200, 300))
        # fill bytes and a comment before the frame header
        self.assertEqual(G.picture_size(b"\xff\xd8\xff\xfe\x00\x04hi\xff\xff\xff\xc2\x00\x0b\x08" + (300).to_bytes(2, "big") + (200).to_bytes(2, "big") + bytes(4)), (200, 300))
        # a table of the frame-header range (DHT, C4) is not a frame header
        self.assertEqual(G.picture_size(b"\xff\xd8\xff\xc4\x00\x09" + b"\x7f" * 7 + b"\xff\xc0\x00\x0b\x08" + (16).to_bytes(2, "big") + (32).to_bytes(2, "big") + bytes(4)), (32, 16))

    def test_bytes_with_no_readable_header_say_nothing(self):
        for data in (b"", b"<html>", G.PNG_MAGIC, G.PNG_MAGIC + b"no first chunk here at all", b"\xff\xd8\xff\xd9", b"\xff\xd8\xff\xda\x00\x08123456", b"\xff\xd8\xff\xe0\x00\x01", jpeg_header(64, 64)[:24]):
            self.assertIsNone(G.picture_size(data), data)

    def test_a_jpeg_is_not_read_from_behind_a_marker_two_readers_read_differently(self):
        # FF 00 after the application block, written as if it were a block that reaches over the real frame
        # header (17000 by 64) to a decoy (16 by 16). A reader that steps by lengths lands on the decoy; Blender's
        # hunts for the next marker and finds the real one.
        real = jpeg_frame(17000, 64)
        crafted = JPEG_START + JPEG_APP0 + b"\xff\x00" + (2 + len(real)).to_bytes(2, "big") + real + jpeg_frame(16, 16) + b"scan"
        self.assertIsNone(G.picture_size(crafted))
        self.assertEqual(G.picture_size(JPEG_START + JPEG_APP0 + real), (17000, 64))
        # every other place where the walk is not a plain run of blocks
        for code in (0x02, 0x4F, 0xBF, 0xC8, 0xD0, 0xD7, 0x01, 0xD8, 0xDC, 0xDE, 0xF0, 0xFD):
            over = JPEG_START + JPEG_APP0 + bytes([0xFF, code]) + (2 + len(real)).to_bytes(2, "big") + real + jpeg_frame(16, 16)
            self.assertIsNone(G.picture_size(over), hex(code))
        for data in (
            JPEG_START + JPEG_APP0 + b"\xff\xff\x00" + (2 + len(real)).to_bytes(2, "big") + real + jpeg_frame(16, 16),  # behind a fill byte
            JPEG_START + JPEG_APP0 + b"\x00" + jpeg_frame(16, 16),  # a byte that is not FF between two blocks
            JPEG_START + b"\xff\xe0\xff\xff" + jpeg_frame(16, 16),  # a block longer than the file
            JPEG_START + JPEG_APP0 + b"\xff\xc0\x00\x07\x08" + (16).to_bytes(2, "big") * 2 + bytes(8),  # a frame header too short
            JPEG_START + JPEG_APP0 + jpeg_frame(16, 16)[:9],
        ):
            self.assertIsNone(G.picture_size(data), data)
        # tables, a restart interval and a comment may stand before the frame header
        blocks = b"".join(bytes([0xFF, code, 0x00, 0x04, 0x01, 0x02]) for code in (0xDB, 0xC4, 0xCC, 0xDD, 0xE1, 0xEF, 0xFE))
        self.assertEqual(G.picture_size(JPEG_START + JPEG_APP0 + blocks + jpeg_frame(640, 480)), (640, 480))

    def test_a_picture_of_16_bits_a_channel_counts_four_times(self):
        self.assertEqual(G.picture_header(png_header(64, 32, depth=16)), (64, 32, 16))
        self.assertEqual(G.picture_header(png_header(64, 32)), (64, 32, 8))
        self.assertEqual(G.picture_header(jpeg_header(64, 32)), (64, 32, 8))
        self.assertEqual([G.picture_weight(png_header(64, 32, depth=d)) for d in (1, 2, 4, 8, 16)], [1, 1, 1, 1, 4])
        self.assertEqual(G.picture_weight(jpeg_header(64, 32)), 1)
        self.assertEqual([G.pixel_weight(False), G.pixel_weight(True)], [1, 4])
        # a bit depth no PNG has is a header that cannot be read
        for depth in (0, 3, 32):
            self.assertIsNone(G.picture_size(png_header(64, 32, depth=depth)), depth)
        self.assertIsNone(G.picture_size(png_header(64, 32)[:28]))

    def test_a_whole_file_ends_the_way_its_kind_ends(self):
        end = b"\x00\x00\x00\x00IEND\xaeB`\x82"
        self.assertTrue(G.picture_ends_whole(png_header(8, 8, b"data" + end)))
        self.assertFalse(G.picture_ends_whole(png_header(8, 8, b"data")))
        self.assertTrue(G.picture_ends_whole(jpeg_header(8, 8) + b"scan\xff\xd9"))
        self.assertTrue(G.picture_ends_whole(jpeg_header(8, 8) + b"scan\xff\xd9\x00\x00"))
        self.assertFalse(G.picture_ends_whole(jpeg_header(8, 8) + b"scan"))
        self.assertFalse(G.picture_ends_whole(b"<html>"))

    def test_the_limits_are_the_ones_a_scene_file_and_memory_can_hold(self):
        self.assertEqual(G.MAX_TEXTURE_SIDE, 16384)
        self.assertEqual(G.MAX_TEXTURE_PIXELS_TOTAL, 64 * 4096 * 4096)
        self.assertEqual(G.MAX_TEXTURE_BYTES_TOTAL, 768 * 1024 * 1024)


if __name__ == "__main__":
    unittest.main()
