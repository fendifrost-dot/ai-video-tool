"""The fire and smoke spec and its geometry, without Blender.

Run: cd workers/blender && python -m unittest vfx_spec_test
"""
import math
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vfx_geometry as G  # noqa: E402
import vfx_spec as V  # noqa: E402

CAM = {"kind": "static", "location": [0, -6, 1.6], "rotation_deg": [85, 0, 0], "lens_mm": 30}


def spec(**over):
    s = {"version": 1, "width": 720, "height": 1280, "fps": 24, "frames": 24, "camera": dict(CAM),
         "emitters": [{"kind": "fire", "at_px": [360, 1050]}]}
    s.update(over)
    return s


class Geometry(unittest.TestCase):
    def test_pixel_to_floor_and_back(self):
        cam = V.check(spec())["camera"]
        for px, py in ((360, 1050), (100, 900), (650, 1250)):
            hit = G.pixel_to_floor(cam, 1, px, py, 720, 1280)
            self.assertIsNotNone(hit)
            self.assertAlmostEqual(hit[2], 0.0)
            back = G.world_to_pixel(cam, 1, hit, 720, 1280)
            self.assertAlmostEqual(back[0], px, places=6)
            self.assertAlmostEqual(back[1], py, places=6)

    def test_sky_sees_no_floor(self):
        cam = V.check(spec())["camera"]
        self.assertIsNone(G.pixel_to_floor(cam, 1, 360, 10, 720, 1280))

    def test_centre_pixel_is_on_the_optical_axis(self):
        cam = V.check(spec())["camera"]
        o, d = G.pixel_ray(cam, 1, 360, 640, 720, 1280)
        # rotation 85 deg about X: the camera looks along +Y, tilted 5 deg down
        self.assertAlmostEqual(d[0], 0.0, places=9)
        self.assertAlmostEqual(math.degrees(math.atan2(-d[2], d[1])), 5.0, places=6)

    def test_slide_check_of_a_static_camera_does_not_move(self):
        cam = V.check(spec())["camera"]
        base = G.pixel_to_floor(cam, 1, 360, 1050, 720, 1280)
        rows = G.slide_check(cam, 24, base, 720, 1280)
        self.assertFalse(rows["tracked"])
        self.assertEqual({tuple(r["base_px"]) for r in rows["rows"]}, {(360.0, 1050.0)})

    def test_slide_check_against_a_plate_track(self):
        cam = V.check(spec())["camera"]
        base = G.pixel_to_floor(cam, 1, 360, 1050, 720, 1280)
        track = [(360 + f * 0.5, 1050) for f in range(24)]
        rows = G.slide_check(cam, 24, base, 720, 1280, track)
        self.assertTrue(rows["tracked"])
        self.assertAlmostEqual(rows["worst_off_track_px"], 11.5)

    def test_domain_holds_every_emitter_and_sits_on_the_floor(self):
        centre, size = G.domain_box([{"at": [0, 0, 0], "radius": 0.3}, {"at": [2, 1, 0], "radius": 0.5}], (1, 0, 0))
        self.assertAlmostEqual(centre[2] - size[2] / 2, 0.0)
        for x, y in ((0, 0), (2, 1)):
            self.assertLess(abs(x - centre[0]), size[0] / 2)
            self.assertLess(abs(y - centre[1]), size[1] / 2)


class Spec(unittest.TestCase):
    def test_places_an_emitter_from_a_pixel(self):
        c = V.check(spec())
        self.assertEqual(c["emitters"][0]["placed_from_px"], [360.0, 1050.0])
        self.assertAlmostEqual(c["emitters"][0]["at"][2], 0.0)
        self.assertEqual(c["q"], V.QUALITY["preview"])

    def test_keyed_camera_needs_one_key_a_frame(self):
        key = {"location": [0, -6, 1.6], "rotation_deg": [85, 0, 0], "lens_mm": 30}
        V.check(spec(camera={"kind": "keys", "keys": [key] * 24}))
        with self.assertRaisesRegex(V.SpecError, "one key per frame"):
            V.check(spec(camera={"kind": "keys", "keys": [key] * 23}))

    def test_refusals_name_the_field(self):
        cases = [
            (spec(width=700), "width x height"),
            (spec(quality="ultra"), "quality"),
            (spec(samples=4096), "unknown field"),
            (spec(emitters=[]), "emitters"),
            (spec(emitters=[{"kind": "lava", "at": [0, 0, 0]}]), "kind"),
            (spec(emitters=[{"kind": "fire"}]), "exactly one of at"),
            (spec(emitters=[{"kind": "fire", "at": [0, 0, 0], "at_px": [1, 1]}]), "exactly one of at"),
            (spec(emitters=[{"kind": "fire", "at_px": [360, 10]}]), "does not see the floor"),
            (spec(emitters=[{"kind": "fire", "at": [0, 0, 0], "start": 10, "end": 5}]), "before its start"),
            (spec(emitters=[{"kind": "fire", "at": [0, 0, 0], "script": "x.py"}]), "unknown field"),
            (spec(frames=True), "frames"),
            (spec(camera={"kind": "static", "location": [0, 0, 0], "rotation_deg": [0, 0, 0], "lens_mm": "30"}), "lens_mm"),
            (spec(light={"strength": 1, "colour": "red"}), "light takes only"),
        ]
        for bad, words in cases:
            with self.assertRaisesRegex(V.SpecError, words):
                V.check(bad)

    def test_burst_ends_on_its_own(self):
        c = V.check(spec(emitters=[{"kind": "burst", "at": [0, 0, 0], "start": 3}]))
        self.assertEqual((c["emitters"][0]["start"], c["emitters"][0]["end"]), (3, 8))


if __name__ == "__main__":
    unittest.main()
