"""relight_take.py on rendered spheres: the room light read back, the scene light put on, the edge, the fade.

Run: python -I workers/blender/relight_take_test.py
 or: cd workers/blender && python -m unittest relight_take_test

No Blender, no files and no footage of anybody. Every picture is made here: a ball lit by a light that is known
exactly (a level and one direction), its normal pass and base colour pass written the way the passes come
(8-bit), its matte a disc with a soft edge.
"""
import os
import sys
import unittest

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import relight_take as R  # noqa: E402

WIDTH, HEIGHT, RADIUS = 576, 640, 220
CENTRE = (288.0, 320.0)
BALL_BOX = (int(CENTRE[0] - RADIUS), int(CENTRE[1] - RADIUS), int(CENTRE[0] + RADIUS) + 1, int(CENTRE[1] + RADIUS) + 1)
# his room, B,G,R: a level, then toward x, y, z. Soft light from above and in front, a little from frame left.
ROOM = np.array([[0.62, -0.12, 0.20, 0.18], [0.50, -0.10, 0.17, 0.20], [0.48, -0.11, 0.19, 0.21]])
UP = np.array([0.0, 1.0, 0.0])
SUN = np.array([0.166, 0.766, -0.621]) / np.linalg.norm([0.166, 0.766, -0.621])  # high and behind him, the source's own
NO_RIM = R.RelightParams(rim=0.0)


def ball(width=WIDTH, height=HEIGHT, radius=RADIUS, centre=CENTRE):
    """A ball as the take camera sees it: its true normals (x right, y up, z to the camera), its matte with a
    soft edge about 2 px wide, and each pixel's distance from the centre in pixels."""
    yy, xx = np.mgrid[:height, :width].astype(np.float32)
    dx, dy = (xx - centre[0]) / radius, -(yy - centre[1]) / radius
    nz = np.sqrt(np.clip(1 - dx * dx - dy * dy, 0, None))
    on = dx * dx + dy * dy < 1
    normals = np.where(on[..., None], np.stack([dx, dy, nz], -1), np.array([0, 0, 1], np.float32)).astype(np.float32)
    far = np.hypot(xx - centre[0], yy - centre[1])
    alpha = np.clip((radius - far) / 2 + 0.5, 0, 1).astype(np.float32)
    return normals, alpha, far


def normal_pass(normals):
    """The normals as the 8-bit pass holds them: R,G,B = (x,y,z + 1) / 2 x 255, stored B,G,R."""
    return np.round((normals[..., ::-1] + 1) / 2 * 255).astype(np.uint8)


def base_colour(width=WIDTH, height=HEIGHT):
    """A base colour with soft stripes, linear, B,G,R, between about 0.2 and 0.7."""
    yy, xx = np.mgrid[:height, :width].astype(np.float32)
    wave = 0.5 + 0.5 * np.sin(xx / 23.0) * np.cos(yy / 31.0)
    return np.stack([0.25 + 0.20 * wave, 0.35 + 0.25 * wave, 0.45 + 0.25 * (1 - wave)], -1).astype(np.float32)


def lit_by(normals, room):
    """The known room light on true normals, B,G,R."""
    return (room[:, 0] + normals @ room[:, 1:].T).astype(np.float32)


def as_srgb(linear, top):
    return np.round(np.clip(R.linear_to_srgb(linear), 0, 1) * top).astype(np.uint8 if top == 255 else np.uint16)


class Scene:
    """One ball in the room light: every picture the step is handed, made the way they come."""

    def __init__(self, room=ROOM, brighten=None):
        self.true_normals, self.alpha, self.far = ball()
        self.base = base_colour()
        take = self.base * lit_by(self.true_normals, room)
        if brighten is not None:
            take = take * brighten[..., None]
        self.take_u16 = as_srgb(take, 65535)
        self.take_u8 = as_srgb(take, 255)
        self.take = R.srgb_to_linear(self.take_u8.astype(np.float32) / 255)
        self.base_read = R.srgb_to_linear(as_srgb(self.base, 255).astype(np.float32) / 255)
        self.normals = R.decode_normals(normal_pass(self.true_normals))
        self.solid = R.solid_core(self.alpha)


def rotation_about_x(degrees):
    c, s = np.cos(np.radians(degrees)), np.sin(np.radians(degrees))
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


class ColourAndPasses(unittest.TestCase):
    def test_srgb_to_linear_and_back_is_the_value_it_started_from(self):
        values = np.linspace(0, 1, 4097, dtype=np.float32)
        self.assertLess(float(np.abs(R.linear_to_srgb(R.srgb_to_linear(values)) - values).max()), 2e-6)
        self.assertAlmostEqual(float(R.srgb_to_linear(np.float32(0.04045))), 0.04045 / 12.92, places=7)
        self.assertAlmostEqual(float(R.srgb_to_linear(np.float32(1.0))), 1.0, places=6)

    def test_the_normal_pass_is_read_as_x_right_y_up_z_to_the_camera_at_length_one(self):
        true_normals, _alpha, far = ball()
        read = R.decode_normals(normal_pass(true_normals))
        self.assertLess(float(np.abs(np.linalg.norm(read, axis=-1) - 1).max()), 1e-4)
        well_inside = far < RADIUS - 6
        self.assertLess(float(np.abs(read - true_normals)[well_inside].max()), 0.02)
        right, top = read[int(CENTRE[1]), int(CENTRE[0]) + 150], read[int(CENTRE[1]) - 150, int(CENTRE[0])]
        self.assertGreater(right[0], 0.6)   # frame right of the centre faces +x
        self.assertGreater(top[1], 0.6)     # above the centre faces +y (up the frame)
        self.assertGreater(read[int(CENTRE[1]), int(CENTRE[0])][2], 0.99)

    def test_the_solid_core_is_the_matte_over_250_eroded_by_a_square_that_scales_with_the_width(self):
        alpha = np.zeros((400, 1152), np.float32)
        alpha[100:300, 200:600] = 1.0
        alpha[100:300, 600:620] = 240 / 255   # not solid: under 250
        core = R.solid_core(alpha)
        self.assertEqual((int(core.sum()), bool(core[104, 204]), bool(core[103, 204])), ((200 - 8) * (400 - 8), True, False))
        half = cv2.resize(alpha, (576, 200), interpolation=cv2.INTER_NEAREST)
        self.assertEqual(int(R.solid_core(half).sum()), (100 - 4) * (200 - 4))   # 9 px at 1152 is a 5 px square at 576
        self.assertTrue(np.array_equal(R.matte_to_unit(np.array([[0, 255]], np.uint8)), np.array([[0, 1]], np.float32)))
        self.assertTrue(np.array_equal(R.matte_to_unit(np.array([[0, 65535]], np.uint16)), np.array([[0, 1]], np.float32)))


class TheRoomLight(unittest.TestCase):
    def test_a_ball_under_a_known_room_light_is_fitted_back_to_within_2_percent(self):
        scene = Scene()
        fit = R.fit_room_light([(scene.take, scene.base_read, scene.normals, scene.solid)], BALL_BOX)
        self.assertEqual(fit.room.shape, (3, 4))
        known, read = lit_by(scene.true_normals, ROOM)[scene.solid], R.room_light(scene.true_normals, fit.room)[scene.solid]
        self.assertLess(float(np.abs(read / known - 1).max()), 0.02)
        self.assertLess(float(np.abs(fit.room[:, 0] / ROOM[:, 0] - 1).max()), 0.02)        # the level
        self.assertLess(float(np.abs(fit.room[:, 1:] - ROOM[:, 1:]).max()), 0.02 * ROOM[:, 0].min())  # the direction
        self.assertTrue((fit.explained > 0.98).all(), fit.explained)
        self.assertTrue((fit.kept > 100000).all() and (fit.kept <= int(scene.solid.sum())).all(), fit.kept)

    def test_frames_are_pooled_and_a_head_box_may_be_given_for_each(self):
        scene = Scene()
        sample = (scene.take, scene.base_read, scene.normals, scene.solid)
        left = (BALL_BOX[0], BALL_BOX[1], int(CENTRE[0]), BALL_BOX[3])
        right = (int(CENTRE[0]), BALL_BOX[1], BALL_BOX[2], BALL_BOX[3])
        halves = R.fit_room_light([sample, sample], [left, right])
        whole = R.fit_room_light([sample], BALL_BOX)
        self.assertLess(float(np.abs(halves.room - whole.room).max()), 1e-3)
        self.assertLess(abs(int(halves.kept[1]) - int(whole.kept[1])), 2000)
        with self.assertRaises(ValueError) as stopped:
            R.fit_room_light([sample, sample], [left, right, left])
        self.assertIn("once for each of the 2 sampled frames", str(stopped.exception))

    def test_one_pass_drops_what_does_not_fit_and_the_light_is_still_read(self):
        """A patch of his head that is not lit like the rest (a glint, a shadow) is dropped, not read as a direction."""
        scene = Scene()
        take = scene.take.copy()
        take[300:340, 250:330] *= 3.0
        fit = R.fit_room_light([(take, scene.base_read, scene.normals, scene.solid)], BALL_BOX)
        clean = R.fit_room_light([(scene.take, scene.base_read, scene.normals, scene.solid)], BALL_BOX)
        self.assertLess(int(fit.kept[1]), int(clean.kept[1]) - 2500)
        known, read = lit_by(scene.true_normals, ROOM)[scene.solid], R.room_light(scene.true_normals, fit.room)[scene.solid]
        self.assertLess(float(np.abs(read / known - 1).max()), 0.02)

    def test_pixels_whose_base_colour_is_near_black_are_left_out_of_that_channel_only(self):
        scene = Scene()
        base = scene.base_read.copy()
        base[200:260, 200:380, 0] = 0.005   # blue is black there; green and red are not
        fit = R.fit_room_light([(scene.take, base, scene.normals, scene.solid)], BALL_BOX)
        clean = R.fit_room_light([(scene.take, scene.base_read, scene.normals, scene.solid)], BALL_BOX)
        self.assertLessEqual(int(fit.kept[0]), int(clean.kept[0]) - 60 * 180 + 200)
        self.assertEqual((int(fit.kept[1]), int(fit.kept[2])), (int(clean.kept[1]), int(clean.kept[2])))
        self.assertLess(float(np.abs(fit.room[0] - clean.room[0]).max()), 0.01)

    def test_too_few_pixels_stops_in_words(self):
        scene = Scene()
        small = (int(CENTRE[0]) - 15, int(CENTRE[1]) - 15, int(CENTRE[0]) + 15, int(CENTRE[1]) + 15)   # 900 pixels
        with self.assertRaises(ValueError) as stopped:
            R.fit_room_light([(scene.take, scene.base_read, scene.normals, scene.solid)], small)
        said = str(stopped.exception)
        self.assertIn("his room's light cannot be read: only 900 usable pixels of his head are left in the blue channel, and 2,000 are needed.", said)
        self.assertIn("Check that the head box lies on his head", said)
        with self.assertRaises(ValueError) as none_given:
            R.fit_room_light([], BALL_BOX)
        self.assertIn("no frames were given", str(none_given.exception))

    def test_the_room_light_never_goes_under_its_floor(self):
        dark = np.array([[0.1, 0.0, 0.0, 0.5]] * 3)   # goes negative on a surface facing away
        away = np.array([[[0.0, 0.0, -1.0]]], np.float32)
        self.assertTrue(np.allclose(R.room_light(away, dark), 0.02))
        self.assertTrue(np.allclose(R.room_light(-away, dark), 0.6))


class TheSceneLight(unittest.TestCase):
    def test_the_ground_in_the_sun_and_the_ground_in_shade_are_the_ratio_apart(self):
        """Flat ground facing up: sky pi and no bounce; in the sun it also takes ratio x pi, whatever the sun's height."""
        ground = np.array([[0.0, 1.0, 0.0]], np.float32)
        lit = R.scene_light(ground, UP, SUN, 0.0, NO_RIM)
        self.assertAlmostEqual(float(lit.white[0]), np.pi + 6.7 * np.pi, places=4)
        self.assertAlmostEqual(lit.sun_full, 6.7 * np.pi / float(SUN @ UP), places=4)
        self.assertAlmostEqual(float(lit.sun_term[0]) / np.pi, 6.7, places=4)
        down = R.scene_light(-ground, UP, SUN, 0.0, NO_RIM)   # facing the ground: no sky, no sun, the bounce
        self.assertAlmostEqual(float(down.white[0]), 0.20 * (np.pi + 6.7 * np.pi), places=4)
        self.assertTrue(np.allclose(down.coloured[0], down.white[0] * np.array([0.81, 1.00, 1.10]), rtol=1e-5))
        self.assertTrue(np.allclose(lit.coloured[0], np.pi * np.array([1.10, 1.00, 0.95]) + 6.7 * np.pi * np.array([0.985, 1.00, 1.007]), rtol=1e-5))

    def test_the_edge_value_is_the_least_the_suns_cosine_may_be(self):
        to_camera = np.array([[0.0, 0.0, 1.0]], np.float32)   # faces away from a sun behind him
        self.assertEqual(float(R.scene_light(to_camera, UP, SUN, 0.0, NO_RIM).sun_term[0]), 0.0)
        with_edge = R.scene_light(to_camera, UP, SUN, np.array([0.5], np.float32), NO_RIM)
        self.assertAlmostEqual(float(with_edge.sun_term[0]), 0.5 * with_edge.sun_full, places=4)
        facing = R.scene_light(SUN[None].astype(np.float32), UP, SUN, np.array([0.5], np.float32), NO_RIM)
        self.assertAlmostEqual(float(facing.sun_term[0]), facing.sun_full, places=3)

    def test_a_sun_under_the_horizon_and_a_vector_that_is_not_a_unit_stop_in_words(self):
        one = np.array([[0.0, 0.0, 1.0]], np.float32)
        with self.assertRaises(ValueError) as low:
            R.scene_light(one, UP, np.array([0.0, -0.6, 0.8]))
        self.assertIn("the sun is at or under the horizon as the take camera sees it", str(low.exception))
        with self.assertRaises(ValueError) as long:
            R.scene_light(one, np.array([0.0, 2.0, 0.0]), SUN)
        self.assertIn("the up direction has to be a unit vector; its length is 2.0000", str(long.exception))

    def test_a_camera_pitched_25_degrees_gives_the_same_light_when_up_and_the_sun_turn_with_it(self):
        """What the pitched camera sees as n, the level camera sees as n turned back. The same ball, the same light."""
        normals, _alpha, _far = ball()
        turn = rotation_about_x(25)
        up_pitched, sun_pitched = turn @ UP, turn @ SUN
        self.assertGreater(abs(up_pitched[2]), 0.4)   # up really is no longer the frame's y
        level_view = (normals @ turn).astype(np.float32)   # the same surfaces as the level camera sees them (turn.T @ n)
        pitched = R.scene_light(normals, up_pitched, sun_pitched, 0.0, NO_RIM)
        level = R.scene_light(level_view, UP, SUN, 0.0, NO_RIM)
        self.assertLess(float(np.abs(pitched.white / level.white - 1).max()), 1e-4)
        self.assertLess(float(np.abs(pitched.coloured / level.coloured - 1).max()), 1e-4)
        self.assertAlmostEqual(pitched.sun_full, level.sun_full, places=3)
        # and it is not the answer a level camera would give for those normals
        self.assertGreater(float(np.abs(pitched.white / R.scene_light(normals, UP, SUN, 0.0, NO_RIM).white - 1).max()), 0.2)

    def test_the_whole_ratio_is_the_same_under_a_pitched_camera_when_the_room_light_turns_too(self):
        normals, alpha, _far = ball()
        turn = rotation_about_x(25)
        room_pitched = np.concatenate([ROOM[:, :1], ROOM[:, 1:] @ turn.T], axis=1)
        constants = R.ClipConstants(np.array([1.1, 1.0, 0.9], np.float32), 0.17, [], [])
        pitched = R.relight_ratio(normals, alpha, room_pitched, turn @ UP, turn @ SUN, constants, NO_RIM)
        level = R.relight_ratio((normals @ turn).astype(np.float32), alpha, ROOM, UP, SUN, constants, NO_RIM)
        self.assertLess(float(np.abs(pitched / level - 1).max()), 1e-4)


class TheEdgeLight(unittest.TestCase):
    def setUp(self):
        _normals, self.alpha, self.far = ball()
        self.sun_screen = SUN[:2]
        self.rim = R.edge_light(self.alpha, self.sun_screen)
        self.cx, self.cy = int(CENTRE[0]), int(CENTRE[1])

    def test_it_is_positive_on_the_side_toward_the_sun_and_zero_on_the_side_away(self):
        top, bottom = self.rim[self.cy - RADIUS + 1, self.cx], self.rim[self.cy + RADIUS - 1, self.cx]
        left, right = self.rim[self.cy, self.cx - RADIUS + 1], self.rim[self.cy, self.cx + RADIUS - 1]
        self.assertAlmostEqual(float(top), float(self.sun_screen[1]), delta=0.03)   # outward is straight up: the sun's y
        self.assertEqual(float(bottom), 0.0)
        self.assertEqual(float(left), 0.0)                                           # the sun is a little to frame right
        self.assertAlmostEqual(float(right), float(self.sun_screen[0]), delta=0.03)
        yy = np.mgrid[:HEIGHT, :WIDTH][0]
        lower_half_away = (yy > self.cy + 60) & (np.mgrid[:HEIGHT, :WIDTH][1] < self.cx)
        self.assertEqual(float(self.rim[lower_half_away].max()), 0.0)

    def test_it_fades_with_depth_inside_him_and_is_zero_past_six_reaches(self):
        reach = 5.0 * WIDTH / 1152.0
        column = self.rim[:, self.cx]
        at = lambda depth: float(column[self.cy - RADIUS + int(depth)])
        self.assertAlmostEqual(at(1 + round(reach * 2)) / at(1), np.exp(-round(reach * 2) / reach), delta=0.03)
        self.assertEqual(at(6 * reach + 2), 0.0)
        self.assertEqual(float(self.rim[self.far < RADIUS - 6 * reach - 2].max()), 0.0)
        self.assertEqual(float(self.rim[self.cy, self.cx]), 0.0)
        # a short reach, where the matte's blurred slope still runs deeper than six reaches: the cut is what ends it
        short = R.edge_light(self.alpha, self.sun_screen, rim_px=1.0)[:, self.cx]
        self.assertGreater(float(short[self.cy - RADIUS + 1]), 0.5)
        self.assertEqual(float(short[self.cy - RADIUS + 5]), 0.0)

    def test_its_length_follows_the_suns_screen_length_and_its_strength(self):
        doubled = R.edge_light(self.alpha, 2 * self.sun_screen)
        halved = R.edge_light(self.alpha, self.sun_screen, rim=0.5)
        self.assertTrue(np.allclose(doubled, 2 * self.rim, atol=1e-6))
        self.assertTrue(np.allclose(halved, 0.5 * self.rim, atol=1e-6))

    def test_the_reach_scales_with_the_frame_width(self):
        _n, alpha2, _far = ball(WIDTH * 2, HEIGHT * 2, RADIUS * 2, (CENTRE[0] * 2, CENTRE[1] * 2))
        twice = R.edge_light(alpha2, self.sun_screen)
        small = float(self.rim[self.cy - RADIUS + 4, self.cx])     # 3 px past the first pixel at this width
        large = float(twice[2 * self.cy - 2 * RADIUS + 7, 2 * self.cx])   # 6 px past the first pixel at twice the width
        self.assertAlmostEqual(small, large, delta=0.04)

    def test_no_matte_gives_no_edge_light(self):
        self.assertEqual(float(R.edge_light(np.zeros((40, 60), np.float32), self.sun_screen).max()), 0.0)

    def test_the_ratio_carries_it_and_a_given_direction_is_used_at_length_one(self):
        # normals that do not turn at his outline at all (every pixel faces the camera): what the edge light is for.
        # Without it the sun, behind him, reaches nothing.
        flat = np.zeros((HEIGHT, WIDTH, 3), np.float32)
        flat[..., 2] = 1.0
        scene = Scene()
        scene.normals = flat
        constants = R.ClipConstants(np.ones(3, np.float32), 0.17, [], [])
        off = R.relight_ratio(scene.normals, scene.alpha, ROOM, UP, SUN, constants, NO_RIM)
        on = R.relight_ratio(scene.normals, scene.alpha, ROOM, UP, SUN, constants, R.RelightParams())
        self.assertLess(float(np.ptp(off[..., 1])), 1e-5)
        right_edge = (self.cy, self.cx + RADIUS - 2)
        bottom_edge = (self.cy + RADIUS - 2, self.cx)
        self.assertGreater(float(on[right_edge][1]), float(off[right_edge][1]) * 1.2)
        self.assertEqual(float(on[bottom_edge][1]), float(off[bottom_edge][1]))
        self.assertTrue(np.array_equal(on[self.far < RADIUS - 20], off[self.far < RADIUS - 20]))
        # a direction given by hand, any length: the same as that direction at length 1
        by_hand = R.relight_ratio(scene.normals, scene.alpha, ROOM, UP, SUN, constants, R.RelightParams(rim_direction=(5.0, 7.7)))
        unit = R.relight_ratio(scene.normals, scene.alpha, ROOM, UP, SUN, constants, R.RelightParams(rim_direction=(5.0 / np.hypot(5.0, 7.7), 7.7 / np.hypot(5.0, 7.7))))
        self.assertTrue(np.allclose(by_hand, unit, atol=1e-5))
        self.assertGreater(float(by_hand[right_edge][1]), float(on[right_edge][1]))   # it turns the edge light toward frame right


class TheKnee(unittest.TestCase):
    def test_the_middle_is_untouched_and_both_ends_bend(self):
        ratio = np.array([0.0, 0.2, 0.55, 0.7, 1.0, 1.6, 2.0, 9.0], np.float32)
        out = R.soft_knee(ratio)
        self.assertTrue(np.array_equal(out[2:6], ratio[2:6]))
        self.assertAlmostEqual(float(out[7]), 2.6, places=3)
        self.assertAlmostEqual(float(out[6]), 1.6 + np.tanh(0.4), places=5)
        self.assertAlmostEqual(float(out[1]), 0.55 + 0.15 * np.tanh((0.2 - 0.55) / 0.15), places=5)
        self.assertGreater(float(out[0]), 0.40)
        self.assertTrue((np.diff(out) > 0).all())

    def test_low_scales_the_floor_and_leaves_the_top_where_it_is(self):
        ratio = np.array([0.0, 0.44, 0.5, 2.0], np.float32)
        out = R.soft_knee(ratio, low=0.8)
        self.assertGreater(float(out[0]), 0.40 * 0.8)
        self.assertLess(float(out[0]), 0.40 * 0.8 + 0.01)
        self.assertEqual(float(out[1]), float(ratio[1]))    # 0.44 is the floor now: at it, nothing bends
        self.assertEqual(float(out[2]), 0.5)
        self.assertAlmostEqual(float(out[3]), 1.6 + np.tanh(0.4), places=5)


class TheRelight(unittest.TestCase):
    """The ball in the room, relit to the scene."""

    HEAD = (BALL_BOX[0], BALL_BOX[1], BALL_BOX[2], int(CENTRE[1]) + 60)

    def relit(self, params=NO_RIM):
        scene = Scene()
        room = R.fit_room_light([(scene.take, scene.base_read, scene.normals, scene.solid)], BALL_BOX).room
        constants = R.clip_constants([(scene.take, scene.normals, scene.alpha)], room, UP, SUN, self.HEAD, params)
        ratio = R.relight_ratio(scene.normals, scene.alpha, room, UP, SUN, constants, params)
        return scene, room, constants, ratio

    def test_the_relit_ball_is_its_base_colour_times_the_scene_light_within_3_percent_away_from_the_knee(self):
        scene, _room, constants, ratio = self.relit()
        extended = R.extend_ratio(ratio, scene.alpha)
        out = R.srgb_to_linear(R.apply_relight(scene.take_u16, extended.ratio).astype(np.float32) / 65535)
        light = R.scene_light(scene.true_normals, UP, SUN, 0.0, NO_RIM).coloured
        wanted = scene.base * light * constants.white * constants.exposure
        plain = light / lit_by(scene.true_normals, ROOM) * constants.white * constants.exposure   # the ratio with no knee
        away_from_the_knee = scene.solid & (plain.min(-1) > 0.60) & (plain.max(-1) < 1.55) & (wanted.max(-1) < 0.98)
        self.assertGreater(int(away_from_the_knee.sum()), 80000)
        self.assertLess(float(np.abs(out / wanted - 1)[away_from_the_knee].max()), 0.03)
        # the sun does reach the top of the ball, and there the knee holds the ratio under 2.6
        sunlit = scene.solid & (plain.max(-1) > 3.0)
        self.assertGreater(int(sunlit.sum()), 2000)
        self.assertLess(float(ratio[sunlit].max()), 2.6)

    def test_the_exposure_puts_his_face_in_shade_at_the_face_level_and_the_white_hold_keeps_his_colour(self):
        scene, room, constants, ratio = self.relit()
        stats = R.relight_stats(scene.take, scene.normals, scene.alpha, ratio, UP, SUN, self.HEAD, NO_RIM)
        self.assertAlmostEqual(stats["face_ratio"], 0.85, places=3)
        self.assertEqual(stats["face_from"], "his face in shade")
        lower = R.RelightParams(rim=0.0, face_level=0.70)
        darker = R.clip_constants([(scene.take, scene.normals, scene.alpha)], room, UP, SUN, self.HEAD, lower)
        self.assertAlmostEqual(darker.exposure / constants.exposure, 0.70 / 0.85, places=5)
        self.assertTrue(np.array_equal(darker.white, constants.white))
        # the white hold by itself: under white light, with no colours and no exposure, his mean colour is held
        white_only = R.scene_light(scene.normals, UP, SUN, 0.0, NO_RIM).white[..., None] / R.room_light(scene.normals, room) * constants.white
        before = scene.take[scene.solid].astype(np.float64).mean(0)
        after = (scene.take[scene.solid].astype(np.float64) * white_only[scene.solid]).mean(0)
        self.assertLess(float(np.abs(after / before - 1).max()), 1e-4)

    def test_the_report_numbers_are_what_the_ratio_holds(self):
        scene, _room, _constants, ratio = self.relit()
        stats = R.relight_stats(scene.take, scene.normals, scene.alpha, ratio, UP, SUN, self.HEAD, NO_RIM)
        self.assertEqual(sorted(stats), sorted([
            "face_ratio", "face_px", "face_from", "ratio_p01", "ratio_p10", "ratio_p50", "ratio_p90", "ratio_p99",
            "sun_reaches", "rolled_high", "rolled_low", "mean_before", "mean_after"]))
        on_core = ratio[scene.solid] @ R.LUMA_BGR
        self.assertAlmostEqual(stats["ratio_p50"], float(np.median(on_core)), places=5)
        self.assertTrue(stats["ratio_p01"] <= stats["ratio_p10"] <= stats["ratio_p50"] <= stats["ratio_p90"] <= stats["ratio_p99"])
        self.assertAlmostEqual(stats["rolled_high"], float((on_core > 1.6).mean()), places=6)
        self.assertGreater(stats["rolled_high"], 0.02)
        self.assertEqual(stats["rolled_low"], float((on_core < 0.55).mean()))
        # the sun is behind the ball: it reaches the top of it and not the front
        truth = scene.true_normals[scene.solid] @ SUN.astype(np.float32) > 0.02
        self.assertAlmostEqual(stats["sun_reaches"], float(truth.mean()), delta=0.01)
        self.assertTrue(0.05 < stats["sun_reaches"] < 0.5)
        mean_take = scene.take[scene.solid].astype(np.float64)
        self.assertAlmostEqual(stats["mean_before"], float(mean_take.mean(0) @ R.LUMA_BGR), places=5)
        self.assertAlmostEqual(stats["mean_after"], float((mean_take * ratio[scene.solid]).mean(0) @ R.LUMA_BGR), places=5)
        self.assertTrue(all(isinstance(v, (int, float, str)) for v in stats.values()))

    def test_when_his_face_in_shade_is_too_small_the_head_box_is_used_and_the_notes_say_so(self):
        scene, room, _constants, _ratio = self.relit()
        # a box on the ball's left flank: the surface there faces sideways (nz under 0.6), so no "face" is found
        flank = (BALL_BOX[0] + 6, int(CENTRE[1]) - 20, BALL_BOX[0] + 36, int(CENTRE[1]) + 60)
        constants = R.clip_constants([(scene.take, scene.normals, scene.alpha)], room, UP, SUN, flank, NO_RIM)
        self.assertEqual(constants.frames[0]["face_from"], "his head box out of the sun")
        self.assertIn("On sampled frame 1 fewer than 500 pixels of his face in shade were found, so the exposure was set on all", constants.notes[1])
        self.assertIn(f"{constants.frames[0]['face_px']:,} solid pixels of his head box that the sun does not reach", constants.notes[1])
        plain = R.clip_constants([(scene.take, scene.normals, scene.alpha)], room, UP, SUN, self.HEAD, NO_RIM)
        self.assertEqual(plain.notes, [R.KNOWN_LIMIT])
        self.assertEqual(plain.frames[0]["face_from"], "his face in shade")

    def test_the_known_limit_is_said_in_the_notes_and_in_the_module(self):
        _scene, _room, constants, _ratio = self.relit()
        self.assertEqual(constants.notes[0], R.KNOWN_LIMIT)
        self.assertIn("He does not shade himself", R.KNOWN_LIMIT)
        self.assertIn("his shape in depth, which this step does not have", R.KNOWN_LIMIT)
        self.assertIn("HIS OWN SHADE IS AN OUTLINE RULE HERE, NOT GEOMETRY", R.__doc__)
        self.assertIn("he does not shade himself at all (KNOWN_LIMIT)", R.__doc__)

    def test_a_head_box_off_him_and_an_empty_matte_stop_in_words(self):
        scene, room, _constants, _ratio = self.relit()
        with self.assertRaises(ValueError) as off:
            R.clip_constants([(scene.take, scene.normals, scene.alpha)], room, UP, SUN, (0, 0, 20, 20), NO_RIM)
        self.assertIn("the exposure cannot be set on sampled frame 1: no solid pixel of his head box is out of the sun", str(off.exception))
        with self.assertRaises(ValueError) as empty:
            R.clip_constants([(scene.take, scene.normals, np.zeros_like(scene.alpha))], room, UP, SUN, self.HEAD, NO_RIM)
        self.assertIn("sampled frame 1 has no solid pixels of him", str(empty.exception))
        with self.assertRaises(ValueError) as none_given:
            R.clip_constants([], room, UP, SUN, self.HEAD, NO_RIM)
        self.assertIn("no frames were given", str(none_given.exception))


class OneHoldForTheClip(unittest.TestCase):
    def test_the_constants_are_the_median_of_the_sampled_frames_and_every_frame_gets_the_same_ratio(self):
        """Three frames of the same ball. On each a different part of him is brighter in the take (a sleeve that
        moves, say), so a hold worked out on each frame by itself would differ and his brightness would pump."""
        _normals, _alpha, far = ball()
        yy, xx = np.mgrid[:HEIGHT, :WIDTH]
        plain = np.ones((HEIGHT, WIDTH), np.float32)
        top_bright = np.where(yy < CENTRE[1] - 100, 1.8, 1.0).astype(np.float32)
        bottom_bright = np.where(yy > CENTRE[1] + 100, 1.8, 1.0).astype(np.float32)
        scenes = [Scene(brighten=b) for b in (top_bright, plain, bottom_bright)]
        room = R.fit_room_light([(scenes[1].take, scenes[1].base_read, scenes[1].normals, scenes[1].solid)], BALL_BOX).room
        head = TheRelight.HEAD
        constants = R.clip_constants([(s.take, s.normals, s.alpha) for s in scenes], room, UP, SUN, head, NO_RIM)

        each = [R.clip_constants([(s.take, s.normals, s.alpha)], room, UP, SUN, head, NO_RIM) for s in scenes]
        holds = np.stack([c.white for c in each])
        self.assertGreater(float(holds[:, 1].max() / holds[:, 1].min()), 1.05)        # frame by frame they differ
        self.assertTrue(np.allclose(constants.white, np.median(holds, axis=0), rtol=1e-6))   # the clip's is their median
        self.assertTrue(np.allclose([f["white"] for f in constants.frames], holds, atol=1e-5))
        self.assertAlmostEqual(constants.exposure, float(np.median([f["exposure"] for f in constants.frames])), places=5)
        self.assertEqual(len(constants.frames), 3)

        ratios = [R.relight_ratio(s.normals, s.alpha, room, UP, SUN, constants, NO_RIM) for s in scenes]
        self.assertTrue(np.array_equal(ratios[0], ratios[1]) and np.array_equal(ratios[1], ratios[2]))
        # so a part of him that did not change in the take comes out the same on all three frames
        still = far < 60
        outs = [R.apply_relight(s.take_u16, R.extend_ratio(r, s.alpha).ratio) for s, r in zip(scenes, ratios)]
        self.assertTrue(np.array_equal(outs[0][still], outs[1][still]) and np.array_equal(outs[1][still], outs[2][still]))
        # with a hold of its own on each frame, the same part would not
        own = [R.apply_relight(s.take_u16, R.relight_ratio(s.normals, s.alpha, room, UP, SUN, c, NO_RIM)) for s, c in zip(scenes, each)]
        self.assertFalse(np.array_equal(own[0][still], own[2][still]))

    def test_the_ratio_does_not_read_the_take(self):
        import inspect

        self.assertEqual(list(inspect.signature(R.relight_ratio).parameters), ["normals", "alpha", "room", "up", "sun", "constants", "params"])


class PastHisOutline(unittest.TestCase):
    def field(self):
        """A smooth ratio on him that changes by well under 1 % a pixel, and rubbish outside him."""
        _normals, alpha, far = ball()
        yy, xx = np.mgrid[:HEIGHT, :WIDTH].astype(np.float32)
        smooth = 0.9 + 0.25 * np.sin(xx / 90.0) + 0.2 * np.cos(yy / 70.0)
        ratio = np.stack([smooth, smooth * 1.05, smooth * 0.93], -1).astype(np.float32)
        ratio[alpha <= 0.5] = np.nan
        return ratio, alpha, far

    def test_there_is_no_step_at_alpha_one_half(self):
        ratio, alpha, _far = self.field()
        out = R.extend_ratio(ratio, alpha).ratio
        self.assertTrue(np.isfinite(out).all())
        inside = alpha > 0.5
        worst = 0.0
        for a, b, ia, ib in ((out[:, :-1], out[:, 1:], inside[:, :-1], inside[:, 1:]), (out[:-1], out[1:], inside[:-1], inside[1:])):
            across = ia != ib
            self.assertGreater(int(across.sum()), 500)
            worst = max(worst, float((np.abs(a - b) / np.minimum(a, b))[across].max()))
        self.assertLess(worst, 0.01)

    def test_on_him_the_ratio_is_untouched_and_past_the_far_band_it_is_exactly_one(self):
        ratio, alpha, far = self.field()
        extended = R.extend_ratio(ratio, alpha)
        inside = alpha > 0.5
        self.assertTrue(np.array_equal(extended.ratio[inside], ratio[inside]))
        self.assertTrue((extended.weight[inside] == 1).all())
        far_px = 24 * WIDTH / 1152.0
        beyond = far > RADIUS + far_px + 1.5
        self.assertTrue((extended.ratio[beyond] == 1.0).all())
        self.assertTrue((extended.weight[beyond] == 0.0).all())
        # the soft edge of his matte (alpha between 0 and 0.5) keeps the ratio of the pixels just inside it
        soft_edge = (alpha > 0) & (alpha <= 0.5)
        self.assertGreater(int(soft_edge.sum()), 500)
        self.assertTrue((extended.weight[soft_edge] == 1).all())
        self.assertTrue((np.abs(extended.ratio[soft_edge] - 1) > 0.001).any())

    def test_the_fade_to_one_is_smooth_between_the_near_and_the_far_band(self):
        ratio, alpha, far = self.field()
        extended = R.extend_ratio(ratio, alpha)
        near_px, far_px = 12 * WIDTH / 1152.0, 24 * WIDTH / 1152.0
        just_out = (far > RADIUS + 1) & (far < RADIUS + near_px - 1.5)
        self.assertTrue((extended.weight[just_out] == 1).all())
        band = (far > RADIUS + near_px + 1) & (far < RADIUS + far_px - 1)
        self.assertTrue(((extended.weight[band] > 0) & (extended.weight[band] < 1)).all())
        row = extended.weight[int(CENTRE[1]), int(CENTRE[0]) + RADIUS:int(CENTRE[0]) + RADIUS + 20]
        self.assertTrue((np.diff(row) <= 0).all())
        self.assertLess(float(np.abs(np.diff(row)).max()), 0.35)
        # nowhere outside him does the ratio jump between neighbours
        # nowhere outside him does the ratio jump between neighbours: the steepest the fade can be is 1.5 / its width
        outside = alpha <= 0.5
        out = extended.ratio
        jump = np.abs(out[:, 1:] - out[:, :-1])[outside[:, 1:] & outside[:, :-1]].max()
        furthest_from_one = float(np.abs(ratio[alpha > 0.5] - 1).max())
        self.assertLess(float(jump), 1.5 / (far_px - near_px) * furthest_from_one + 0.02)

    def test_the_bands_scale_with_the_frame_width(self):
        _n, alpha, far = ball(WIDTH * 2, HEIGHT * 2, RADIUS * 2, (CENTRE[0] * 2, CENTRE[1] * 2))
        ratio = np.full(alpha.shape + (3,), 0.8, np.float32)
        extended = R.extend_ratio(ratio, alpha)   # this picture is 1152 wide: 12 and 24 px as written
        self.assertLess(float(np.abs(extended.ratio[(far > 2 * RADIUS + 1) & (far < 2 * RADIUS + 10.5)] - 0.8).max()), 1e-6)
        self.assertTrue((extended.ratio[far > 2 * RADIUS + 25.5] == 1.0).all())
        self.assertTrue((extended.ratio[(far > 2 * RADIUS + 13) & (far < 2 * RADIUS + 23)] < 1.0).all())

    def test_no_matte_gives_a_ratio_of_one_and_a_full_matte_gives_the_ratio_back(self):
        ratio = np.full((30, 40, 3), 0.7, np.float32)
        nothing = R.extend_ratio(ratio, np.zeros((30, 40), np.float32))
        self.assertTrue((nothing.ratio == 1).all() and (nothing.weight == 0).all())
        everything = R.extend_ratio(ratio, np.ones((30, 40), np.float32))
        self.assertTrue(np.array_equal(everything.ratio, ratio) and (everything.weight == 1).all())

    def test_a_flat_room_behind_him_gets_no_hairline_at_his_edge(self):
        """His take with his room still around him, one flat colour everywhere: after the relight no neighbour
        pair across his outline differs by more than the ratio's own change on him."""
        scene = Scene()
        room = R.fit_room_light([(scene.take, scene.base_read, scene.normals, scene.solid)], BALL_BOX).room
        constants = R.clip_constants([(scene.take, scene.normals, scene.alpha)], room, UP, SUN, TheRelight.HEAD, NO_RIM)
        ratio = R.relight_ratio(scene.normals, scene.alpha, room, UP, SUN, constants, NO_RIM)
        extended = R.extend_ratio(ratio, scene.alpha)
        flat = np.full((HEIGHT, WIDTH, 3), 30000, np.uint16)
        out = R.srgb_to_linear(R.apply_relight(flat, extended.ratio).astype(np.float32) / 65535)
        inside = scene.alpha > 0.5
        across = inside[:, :-1] != inside[:, 1:]
        on_him = inside[:, :-1] & inside[:, 1:] & (scene.far[:, :-1] > RADIUS - 4)
        step = np.abs(out[:, 1:] - out[:, :-1]) / np.minimum(out[:, 1:], out[:, :-1])
        self.assertLessEqual(float(step[across].max()), float(step[on_him].max()) + 0.01)
        untouched = scene.far > RADIUS + 24 * WIDTH / 1152.0 + 1.5
        self.assertTrue(np.array_equal(R.apply_relight(flat, extended.ratio)[untouched], flat[untouched]))


class TheMultiply(unittest.TestCase):
    def test_a_ratio_of_one_and_a_saturation_of_one_give_the_take_back_bit_for_bit(self):
        rng = np.random.default_rng(7)
        ones = np.ones((90, 120, 3), np.float32)
        for top, kind in ((255, np.uint8), (65535, np.uint16)):
            take = rng.integers(0, top + 1, (90, 120, 3)).astype(kind)
            take[0, :3] = [[0, 0, 0], [top, top, top], [1, top - 1, top // 2]]
            out = R.apply_relight(take, ones)
            self.assertEqual((out.dtype, out.shape), (take.dtype, take.shape))
            self.assertTrue(np.array_equal(out, take), kind)
            self.assertTrue(np.array_equal(R.apply_relight(take, ones, 1.0, np.ones((90, 120), np.float32)), take), kind)
        with_matte = rng.integers(0, 65536, (90, 120, 4)).astype(np.uint16)
        self.assertTrue(np.array_equal(R.apply_relight(with_matte, ones), with_matte))
        # and through extend_ratio: a ratio of 1 on him stays 1 everywhere
        _n, alpha, _far = ball(120, 90, 30, (60.0, 45.0))
        self.assertTrue(np.array_equal(R.apply_relight(with_matte, R.extend_ratio(ones, alpha).ratio), with_matte))

    def test_the_multiply_is_in_linear_light_and_keeps_the_type_and_the_matte(self):
        take = np.full((8, 8, 4), 30000, np.uint16)
        take[..., 3] = 12345
        ratio = np.ones((8, 8, 3), np.float32)
        ratio[2:6, 2:6] = [0.5, 1.0, 1.5]
        out = R.apply_relight(take, ratio)
        linear = float(R.srgb_to_linear(np.float32(30000 / 65535)))
        wanted = [round(float(R.linear_to_srgb(np.float32(linear * k))) * 65535) for k in (0.5, 1.0, 1.5)]
        self.assertEqual(out[3, 3, :3].tolist(), wanted)
        self.assertEqual(wanted[1], 30000)
        self.assertTrue((out[..., 3] == 12345).all())
        self.assertTrue(np.array_equal(out[0], take[0]))
        bright = R.apply_relight(np.full((2, 2, 3), 250, np.uint8), np.full((2, 2, 3), 2.5, np.float32))
        self.assertTrue((bright == 255).all())   # past white it stops at white
        with self.assertRaises(ValueError) as wrong_type:
            R.apply_relight(np.zeros((2, 2, 3), np.float32), np.ones((2, 2, 3), np.float32))
        self.assertIn("the take has to be an 8-bit or a 16-bit picture; this one is float32", str(wrong_type.exception))
        with self.assertRaises(ValueError) as wrong_shape:
            R.apply_relight(np.zeros((2, 2, 3), np.uint8), np.ones((3, 2, 3), np.float32))
        self.assertIn("is not the take's", str(wrong_shape.exception))

    def test_the_saturation_acts_about_brightness_in_linear_light_and_only_under_the_weight(self):
        take = np.zeros((4, 6, 3), np.uint16)
        take[...] = [12000, 30000, 52000]
        ratio = np.full((4, 6, 3), 0.9, np.float32)
        weight = np.zeros((4, 6), np.float32)
        weight[:, :2], weight[:, 2:4] = 1.0, 0.5
        ratio[:, 4:] = 1.0
        grey = R.apply_relight(take, ratio, 0.0, weight)
        self.assertTrue(grey[0, 0, 0] == grey[0, 0, 1] == grey[0, 0, 2])              # full weight, saturation 0: grey
        linear = R.srgb_to_linear(take[0, 0].astype(np.float32) / 65535) * 0.9
        self.assertAlmostEqual(float(R.srgb_to_linear(np.float32(grey[0, 0, 0] / 65535))), float(linear @ R.LUMA_BGR), places=4)
        half = R.srgb_to_linear(grey[0, 2].astype(np.float32) / 65535)                # half weight: half way to grey
        self.assertTrue(np.allclose(half, (linear + float(linear @ R.LUMA_BGR)) / 2, atol=2e-4))
        self.assertTrue(np.array_equal(grey[:, 4:], take[:, 4:]))                     # ratio 1 and no weight: the take's own
        # a weight left out: wherever the ratio is not 1
        by_ratio = R.apply_relight(take, ratio, 0.0)
        self.assertTrue(np.array_equal(by_ratio[:, :4], np.broadcast_to(grey[0, 0], (4, 4, 3))))
        self.assertTrue(np.array_equal(by_ratio[:, 4:], take[:, 4:]))
        # saturation 1 with a weight changes nothing the ratio did not
        self.assertTrue(np.array_equal(R.apply_relight(take, ratio, 1.0, weight), R.apply_relight(take, ratio)))


class ClippedHighlights(unittest.TestCase):
    """A highlight the camera clipped says nothing of how bright he was there: it is left out of the room fit."""

    def scene_with_a_clipped_patch(self):
        scene = Scene()
        yy, xx = np.mgrid[:HEIGHT, :WIDTH]
        patch = (np.hypot(xx - (CENTRE[0] - 60), yy - (CENTRE[1] - 90)) < 70) & scene.solid
        take = scene.take.copy()
        take[patch] = 1.0                                  # burnt to white: the shading there is not the room's
        return scene, take, int(patch.sum())

    def test_a_patch_burnt_to_white_is_left_out_and_the_room_is_still_read_within_2_per_cent(self):
        scene, take, burnt = self.scene_with_a_clipped_patch()
        self.assertGreater(burnt, 5000)
        clean = R.fit_room_light([(scene.take, scene.base_read, scene.normals, scene.solid)], BALL_BOX)
        fit = R.fit_room_light([(take, scene.base_read, scene.normals, scene.solid)], BALL_BOX)
        self.assertLess(float(np.abs(fit.room - ROOM).max()), 0.02 * float(np.abs(ROOM).max()))
        self.assertTrue(np.all(fit.kept < clean.kept - 0.8 * burnt))      # the burnt pixels are not what it stands on

    def test_kept_in_they_pull_the_fit_away_which_is_why_they_are_out_by_default(self):
        scene, take, _burnt = self.scene_with_a_clipped_patch()
        kept_in = R.fit_room_light([(take, scene.base_read, scene.normals, scene.solid)], BALL_BOX, max_take=None)
        left_out = R.fit_room_light([(take, scene.base_read, scene.normals, scene.solid)], BALL_BOX)
        self.assertGreater(float(np.abs(kept_in.room - ROOM).max()), 3 * float(np.abs(left_out.room - ROOM).max()))
        self.assertEqual(R.ROOM_CLIPPED, 0.95)

    def test_a_head_that_is_all_clipped_stops_in_words(self):
        scene = Scene()
        with self.assertRaises(ValueError) as stop:
            R.fit_room_light([(np.ones_like(scene.take), scene.base_read, scene.normals, scene.solid)], BALL_BOX)
        self.assertIn("not clipped to white in the take", str(stop.exception))


def block(width=576, height=640, box=(200, 100, 380, 560)):
    """A matte that is one upright block (x0, y0, x1, y1), hard edged."""
    alpha = np.zeros((height, width), np.float32)
    alpha[box[1]:box[3], box[0]:box[2]] = 1.0
    return alpha


class HisOwnShade(unittest.TestCase):
    """The outline rule: a pixel loses the sun when his matte goes on toward the sun across the screen."""

    BEHIND = np.array([0.0, 0.7071, -0.7071])       # straight behind him, 45 degrees up: up the screen

    def test_the_band_under_his_sun_facing_outline_keeps_the_sun_and_deep_inside_is_shaded(self):
        shade = R.self_shade_mask(block(), UP, self.BEHIND)
        self.assertEqual(shade.shape, (640, 576))
        self.assertLess(float(shade[100:103, 220:360].max()), 0.02)       # the top rows: nothing of him toward the sun
        self.assertGreater(float(shade[200:540, 220:360].min()), 0.98)    # deep inside: a full run of him above
        self.assertEqual(float(shade[:, :195].max()), 0.0)                # off him: no shade
        self.assertEqual(float(shade[:95].max()), 0.0)
        column = shade[100:200, 290]
        self.assertTrue(np.all(np.diff(column) >= -1e-4))                 # it deepens smoothly going in from the outline
        self.assertLess(float(np.abs(np.diff(column)).max()), 0.08)       # a soft edge, no step

    def test_a_thin_part_of_him_toward_the_sun_shades_only_in_part(self):
        alpha = block(box=(200, 300, 380, 560))
        alpha[270:280, 200:380] = 1.0                                     # a 10 px bar above a 20 px gap: thinner than a run
        with_bar = R.self_shade_mask(alpha, UP, self.BEHIND)
        without = R.self_shade_mask(block(box=(200, 300, 380, 560)), UP, self.BEHIND)
        top = (slice(300, 302), slice(230, 350))
        self.assertLess(float(without[top].max()), 0.02)
        self.assertGreater(float(with_bar[top].min()), 0.05)              # the bar takes some of the sun
        self.assertLess(float(with_bar[top].max()), 0.6)                  # and not all of it: it is not a full run

    def test_the_sun_from_screen_right_shades_his_left_side_not_his_right(self):
        from_right = np.array([0.7071, 0.7071 * 0.5, -0.7071 * 0.866])
        from_right = from_right / np.linalg.norm(from_right)
        shade = R.self_shade_mask(block(box=(150, 200, 430, 420)), UP, from_right)
        self.assertLess(float(shade[300, 425]), 0.05)                     # his screen-right edge faces the sun
        self.assertGreater(float(shade[330, 160]), 0.95)                  # his screen-left side has all of him toward the sun

    def test_a_higher_sun_reaches_less_far(self):
        alpha = np.zeros((640, 576), np.float32)
        alpha[40:120, 200:380] = 1.0                                      # a part of him above
        alpha[250:600, 200:380] = 1.0                                     # and a part 130 px under it
        low = np.array([0.0, np.sin(np.radians(45)), -np.cos(np.radians(45))])
        high = np.array([0.0, np.sin(np.radians(75)), -np.cos(np.radians(75))])
        at = (slice(251, 254), slice(230, 350))
        self.assertGreater(float(R.self_shade_mask(alpha, UP, low)[at].min()), 0.9)    # 45 degrees: the upper part reaches it (200 px here)
        self.assertLess(float(R.self_shade_mask(alpha, UP, high)[at].max()), 0.05)     # 75 degrees: it does not (70 px here)

    def test_the_lengths_scale_with_the_width_of_the_picture(self):
        small = R.self_shade_mask(block(), UP, self.BEHIND)
        big_alpha = cv2.resize(block(), (1152, 1280), interpolation=cv2.INTER_NEAREST)
        big = R.self_shade_mask(big_alpha, UP, self.BEHIND)
        self.assertLess(float(np.abs(cv2.resize(big, (576, 640), interpolation=cv2.INTER_AREA) - small).max()), 0.08)

    def test_a_sun_with_no_direction_across_the_screen_and_an_empty_matte_shade_nothing(self):
        straight_behind = np.array([0.0, 0.03, -1.0]) / np.linalg.norm([0.0, 0.03, -1.0])
        level_up = np.array([0.0, 0.0, -1.0])   # so that "up" here is not the screen's: the sun sits on the lens's axis
        self.assertEqual(float(R.self_shade_mask(block(), np.array([0.0, 1.0, 0.0]), straight_behind).max()), 0.0)
        self.assertEqual(float(R.self_shade_mask(np.zeros((64, 64), np.float32), UP, self.BEHIND).max()), 0.0)
        del level_up

    def test_it_takes_the_sun_only_and_leaves_the_sky_and_the_bounce(self):
        normals = np.zeros((4, 4, 3), np.float32)
        normals[..., 1] = 1.0                                             # facing straight up: full sky, full sun
        open_ = R.scene_light(normals, UP, SUN, 0.0, NO_RIM)
        half = R.scene_light(normals, UP, SUN, 0.0, NO_RIM, shade=np.full((4, 4), 0.5, np.float32))
        full = R.scene_light(normals, UP, SUN, 0.0, NO_RIM, shade=np.ones((4, 4), np.float32))
        self.assertTrue(np.allclose(half.sun_term, 0.5 * open_.sun_term, rtol=1e-6))
        self.assertEqual(float(full.sun_term.max()), 0.0)
        self.assertTrue(np.allclose(open_.white - open_.sun_term, full.white, rtol=1e-6))   # what is left is sky and bounce
        self.assertEqual(open_.sun_full, full.sun_full)

    def test_in_the_ratio_his_own_shade_darkens_only_where_the_rule_finds_it_and_only_as_much_as_asked(self):
        scene = Scene()
        normals = np.zeros_like(scene.normals)
        normals[..., 1] = 1.0                                             # every pixel faces up, so the sun reaches all of it
        room = R.fit_room_light([(scene.take, scene.base_read, scene.normals, scene.solid)], BALL_BOX).room
        constants = R.ClipConstants(np.ones(3, np.float32), 0.2, [], [])
        off = R.relight_ratio(normals, scene.alpha, room, UP, SUN, constants, NO_RIM)
        on = R.relight_ratio(normals, scene.alpha, room, UP, SUN, constants, R.RelightParams(rim=0.0, self_shade=1.0))
        half = R.relight_ratio(normals, scene.alpha, room, UP, SUN, constants, R.RelightParams(rim=0.0, self_shade=0.5))
        mask = R.self_shade_mask(scene.alpha, UP, SUN)
        lit, shaded = (mask < 0.02) & (scene.alpha > 0.5), (mask > 0.99) & scene.solid
        self.assertGreater(int(lit.sum()), 300)
        self.assertGreater(int(shaded.sum()), 5000)
        self.assertTrue(np.all(on[lit] <= off[lit] + 1e-6) and np.all(on[lit] >= 0.97 * off[lit]))   # the band at his sun-facing outline keeps the sun
        self.assertTrue(np.all(on[shaded] < half[shaded]) and np.all(half[shaded] < off[shaded]))

    def test_the_limit_is_said_as_an_outline_rule_and_goes_in_the_notes_when_it_is_on(self):
        self.assertIn("an outline rule, not geometry", R.SELF_SHADE_LIMIT)
        self.assertIn("Look at his lap, his hands and his shoulders", R.SELF_SHADE_LIMIT)
        scene = Scene()
        room = R.fit_room_light([(scene.take, scene.base_read, scene.normals, scene.solid)], BALL_BOX).room
        notes = R.clip_constants([(scene.take, scene.normals, scene.alpha)], room, UP, SUN, BALL_BOX, R.RelightParams(rim=0.0, self_shade=1.0)).notes
        self.assertEqual(notes[0], R.SELF_SHADE_LIMIT)
        self.assertNotIn(R.KNOWN_LIMIT, notes)
        self.assertEqual(R.RelightParams().self_shade, 0.0)               # the module's own default: off


class TheHeadBoxFromHisMatte(unittest.TestCase):
    def figure(self):
        alpha = np.zeros((600, 400), np.float32)
        cv2.circle(alpha, (200, 100), 50, 1.0, -1)                        # a head: rows 50 to 150
        alpha[150:550, 80:320] = 1.0                                      # shoulders and body under it
        return alpha

    def test_it_is_the_top_fifth_of_his_matte_and_the_columns_it_holds_there(self):
        x0, y0, x1, y1 = R.head_box_from_matte(self.figure())
        self.assertEqual((y0, y1), (50, 150))                             # rows 50 to 549: 500 rows, a fifth is 100
        self.assertTrue(148 <= x0 <= 152 and 249 <= x1 <= 252)            # the head's own width, not the shoulders'

    def test_a_soft_edge_under_a_half_does_not_count_and_an_empty_matte_stops_in_words(self):
        alpha = self.figure()
        alpha[20:50, 150:250] = 0.4
        self.assertEqual(R.head_box_from_matte(alpha)[1], 50)
        with self.assertRaises(ValueError) as stop:
            R.head_box_from_matte(np.zeros((40, 40), np.float32))
        self.assertIn("holds no pixel of him", str(stop.exception))


def camera_axes(aim, roll=0.0):
    """A camera's right, up and back in the world for the way it looks: guide_geometry's own function."""
    import guide_geometry as GG

    return np.array(GG.axes_of(aim, roll), np.float64)


def sun_of(elevation, azimuth):
    """set_build.sun_direction's rule: (cos e cos a, cos e sin a, sin e), z up."""
    e, a = np.radians(elevation), np.radians(azimuth)
    return np.array([np.cos(e) * np.cos(a), np.cos(e) * np.sin(a), np.sin(e)])


class TheSunAsThePassesSeeIt(unittest.TestCase):
    """up and sun are computed from the camera, the sun and the crop. Checked against the source's own numbers."""

    # camera 6547 as the source used it: a 2160 x 3840 take, the passes cropped at 436,1400 and 1152 x 2048, focal 3128.9 px
    FRAME, FOCAL = (2160, 3840), 3128.9
    CROP_CENTRE = (436 + 1152 / 2, 1400 + 2048 / 2)
    SOURCE_TURN = 0.2026                             # the source's `th`: the passes' view below level, in radians
    SOURCE_SUN = np.array([0.166, 0.766, -0.621])    # the source's sun in its levelled view (x right, y up, z to the camera)

    def below_level(self, up):
        return float(np.arctan2(up[2], up[1]))       # how far the view looks below level: the world's up leans toward the camera

    def test_with_the_crop_in_the_middle_and_a_level_camera_up_is_up_the_frame(self):
        level = camera_axes((0.0, -1.0, 0.0))
        up, sun = R.view_vectors(level, sun_of(45, 264), (1080, 1920), self.FRAME, self.FOCAL)
        self.assertTrue(np.allclose(up, [0, 1, 0], atol=1e-6))
        self.assertTrue(np.allclose(sun, [0.0739, 0.7071, -0.7032], atol=5e-4))
        self.assertTrue(np.allclose(R.crop_turn((1080, 1920), self.FRAME, self.FOCAL), np.eye(3)))

    def test_camera_6547s_crop_turns_the_view_down_the_same_way_as_the_source_and_most_of_its_size(self):
        level = camera_axes((0.0, -1.0, 0.0))
        up, _sun = R.view_vectors(level, sun_of(45, 264), self.CROP_CENTRE, self.FRAME, self.FOCAL)
        crop_alone = self.below_level(up)
        # the crop's middle is 504 px under the frame's: atan(504 / 3128.9) = 0.1597 rad, the same sign as the source's 0.2026
        self.assertAlmostEqual(crop_alone, np.arctan(504 / 3128.9), delta=0.001)
        self.assertGreater(crop_alone, 0)
        self.assertGreater(crop_alone / self.SOURCE_TURN, 0.75)
        # the rest is the camera's own pitch: with the camera 2.46 degrees down the two add up to the source's number
        own_pitch = self.SOURCE_TURN - np.arctan(504 / 3128.9)
        self.assertAlmostEqual(np.degrees(own_pitch), 2.46, delta=0.02)
        pitched = camera_axes((0.0, -np.cos(own_pitch), -np.sin(own_pitch)))
        up, _sun = R.view_vectors(pitched, sun_of(45, 264), self.CROP_CENTRE, self.FRAME, self.FOCAL)
        self.assertAlmostEqual(self.below_level(up), self.SOURCE_TURN, delta=0.002)
        # the crop is also 68 px left of the middle: a turn of 1.2 degrees the source left out
        self.assertAlmostEqual(abs(float(np.degrees(np.arcsin(up[0])))), 0.0, delta=0.4)

    def test_the_plans_sun_seen_from_the_front_camera_is_the_sources_sun_within_10_degrees(self):
        # the B1 guide's first camera key stands at (-0.05, 2.03, 0.62) and looks at him near (0, 0.44): he faces +y
        aim = np.array([0.0, 0.44, 0.62]) - np.array([-0.05, 2.03, 0.62])
        aim /= np.linalg.norm(aim)
        up, sun = R.view_vectors(camera_axes(tuple(aim)), sun_of(45, 264), (1080, 1920), self.FRAME, self.FOCAL)
        self.assertTrue(np.allclose(up, [0, 1, 0], atol=1e-6))            # that key looks level
        source = self.SOURCE_SUN / np.linalg.norm(self.SOURCE_SUN)
        apart = float(np.degrees(np.arccos(np.clip(sun @ source, -1, 1))))
        self.assertLess(apart, 10.0)
        self.assertEqual([int(np.sign(v)) for v in sun], [1, 1, -1])      # to screen right, up, and behind him: the source's signs
        self.assertEqual(R.sun_words(up, sun), "from behind him, 45 degrees up, a little to screen right")

    def test_a_sun_at_the_cameras_right_hand_is_at_screen_right(self):
        looking_north = camera_axes((0.0, 1.0, 0.0))                      # its right hand is the world's +x
        _up, sun = R.view_vectors(looking_north, sun_of(30, 0), (50, 50), (100, 100), 500.0)
        self.assertGreater(float(sun[0]), 0.8)
        self.assertEqual(R.sun_words(_up, sun), "from screen right, 30 degrees up")
        _up, sun = R.view_vectors(looking_north, sun_of(30, 270), (50, 50), (100, 100), 500.0)
        self.assertEqual(R.sun_words(_up, sun), "from in front of him (the camera's side), 30 degrees up")
        _up, sun = R.view_vectors(looking_north, sun_of(60, 135), (50, 50), (100, 100), 500.0)
        self.assertEqual(R.sun_words(_up, sun), "from behind him, 60 degrees up, to screen left")

    def test_a_relight_through_the_turned_view_is_the_relight_through_the_level_one(self):
        # the same ball, its normals written as a view pitched 25 degrees down sees them, lit through view_vectors: the same ratio
        scene = Scene()
        pitch = 25.0
        down = camera_axes((0.0, -np.cos(np.radians(pitch)), -np.sin(np.radians(pitch))))
        level = camera_axes((0.0, -1.0, 0.0))
        up_l, sun_l = R.view_vectors(level, sun_of(50, 255), (50, 50), (100, 100), 500.0)
        up_d, sun_d = R.view_vectors(down, sun_of(50, 255), (50, 50), (100, 100), 500.0)
        to_down = down @ level.T                                          # a vector in the level view, as the pitched view sees it
        self.assertTrue(np.allclose(to_down @ up_l, up_d, atol=1e-6) and np.allclose(to_down @ sun_l, sun_d, atol=1e-6))
        normals_d = (scene.true_normals @ to_down.T).astype(np.float32)
        room_d = np.concatenate([ROOM[:, :1], ROOM[:, 1:] @ to_down.T], axis=1)
        constants = R.ClipConstants(np.ones(3, np.float32), 0.2, [], [])
        a = R.relight_ratio(scene.true_normals, scene.alpha, ROOM, up_l, sun_l, constants, NO_RIM)
        b = R.relight_ratio(normals_d, scene.alpha, room_d, up_d, sun_d, constants, NO_RIM)
        self.assertLess(float(np.abs(a - b)[scene.solid].max()), 2e-3)

    def test_a_rotation_that_is_not_three_unit_axes_and_a_focal_of_nothing_stop_in_words(self):
        with self.assertRaises(ValueError) as stop:
            R.view_vectors(np.eye(3) * 2, sun_of(45, 0), (50, 50), (100, 100), 500.0)
        self.assertIn("three unit rows at right angles", str(stop.exception))
        with self.assertRaises(ValueError):
            R.crop_turn((50, 50), (100, 100), 0.0)


if __name__ == "__main__":
    unittest.main()
