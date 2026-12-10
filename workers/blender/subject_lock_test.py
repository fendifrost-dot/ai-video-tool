"""The aim lock only moves a point when the shot asks, and it can let go."""
import math
import os
import subprocess
import sys
import tempfile
import unittest

from crane_launch import (
    apply_fg_scale,
    barycentric,
    call_render,
    camera_tilt,
    choose_lock_point,
    face_local,
    face_world_point,
    last_lock_frame,
    lock_point_line,
    lock_ray,
    own_shift,
    plate_cy,
    plate_focal,
    plate_uv,
    point_on_card,
    read_set_arguments,
    read_sidecar,
    shift_at,
    shift_curves,
    take_frames_list,
    take_lock,
    take_over_shift,
    view_line,
    write_sidecar,
)
from subject_lock import aim_angle, sample_lock, shown_subject, slerp_ndc


class LockTest(unittest.TestCase):
    def test_a_lock_with_no_target_adds_nothing(self):
        self.assertIsNone(sample_lock(40, {}, (0.2, 0.7)))
        self.assertEqual(sample_lock(40, {"x": 0.5, "y": 0.5}, (0.2, 0.7)), (0.2, 0.7))

    def test_follow_zero_and_a_gap_between_keys_let_the_move_go_past_him(self):
        start = (0.2, 0.7)
        held = sample_lock(10, {"keys": [
            {"frame": 1, "x": 0.5, "y": 0.25, "follow": 100, "ease": "linear"},
            {"frame": 20, "x": 0.5, "y": 0.25, "follow": 100, "ease": "linear"},
            {"frame": 30, "x": 0.1, "y": 0.9, "follow": 0, "ease": "linear"},
            {"frame": 80, "x": 0.8, "y": 0.4, "follow": 100, "ease": "linear"},
        ]}, start)
        self.assertIsNotNone(held)
        released = sample_lock(30, {"keys": [
            {"frame": 1, "x": 0.5, "y": 0.25, "follow": 100, "ease": "linear"},
            {"frame": 30, "x": 0.1, "y": 0.9, "follow": 0, "ease": "linear"},
        ]}, start)
        self.assertEqual(released, start)
        before = sample_lock(1, {"from": 40, "to": 80, "x": 0.5, "y": 0.2, "follow": 100}, start)
        self.assertIsNone(before)
        after = sample_lock(90, {"from": 40, "to": 80, "x": 0.5, "y": 0.2, "follow": 100}, start)
        self.assertIsNone(after)

    def _moving(self, frame):
        return (0.30 + frame * 0.0015, 0.75 - frame * 0.0012)

    def _screen(self, frame, spec):
        start = self._moving(frame)
        goal = sample_lock(frame, spec, start)
        return start if goal is None else goal

    def test_engaging_the_lock_does_not_jump(self):
        spec = {"x": 0.5, "y": 0.35, "follow": 100, "from": 40, "to": 192, "zoom0": 1, "zoom1": 3, "frames": 192, "ease": "sine"}
        def step(frame):
            a, b = self._screen(frame - 1, spec), self._screen(frame, spec)
            return math.hypot(b[0] - a[0], b[1] - a[1])
        at = step(40)
        neighbours = [step(frame) for frame in (38, 39, 41, 42)]
        self.assertLessEqual(at, 1.5 * (sum(neighbours) / len(neighbours)) + 1e-9)

    def test_zero_strength_matches_the_unlocked_aim_on_that_frame(self):
        spec = {"x": 0.5, "y": 0.35, "follow": 0, "from": 40, "to": 192, "zoom0": 1, "zoom1": 3, "frames": 192}
        for frame in (40, 100, 192):
            start = self._moving(frame)
            got = sample_lock(frame, spec, start)
            self.assertAlmostEqual(got[0], start[0], places=9)
            self.assertAlmostEqual(got[1], start[1], places=9)

    def test_an_empty_blend_out_holds_through_the_last_frame(self):
        spec = {
            "x": 0.48, "y": 0.35, "follow": 100,
            "from": 40, "to": 192,
            "zoom0": 1, "zoom1": 3, "frames": 192, "ease": "sine",
        }
        landed = shown_subject(1007, 2054, spec, 192)
        self.assertLessEqual(abs(landed[0] - 0.48), 0.03)
        self.assertLessEqual(abs(landed[1] - 0.35), 0.03)

    def test_slerp_is_not_a_straight_slide_across_the_frame(self):
        a = (0.05, 0.08)
        b = (0.92, 0.88)
        mid = slerp_ndc(a, b, 0.5)
        straight = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        self.assertGreater(abs(mid[0] - straight[0]) + abs(mid[1] - straight[1]), 0.005)

    def test_an_empty_blend_in_eases_over_24_frames(self):
        spec = {
            "x": 0.5, "y": 0.2, "follow": 100,
            "from": 40, "to": 192, "angle_cap": 0,
        }
        start = (0.2, 0.35)
        early = sample_lock(52, spec, start)
        full = sample_lock(64, spec, start)
        self.assertGreater(abs(early[0] - start[0]) + abs(early[1] - start[1]), 0.01)
        self.assertGreater(abs(full[0] - early[0]) + abs(full[1] - early[1]), 0.01)
        self.assertAlmostEqual(full[0], 0.5, places=6)
        self.assertAlmostEqual(full[1], 0.8, places=6)
        steps = []
        prev = None
        for frame in range(40, 65):
            goal = sample_lock(frame, spec, start, prev)
            if prev is not None:
                steps.append((frame, aim_angle(prev["applied"], goal)))
            prev = {"frame": frame, "unlocked": start, "applied": goal}
        by_frame = dict(steps)
        self.assertLess(by_frame[41], by_frame[52])

    def test_an_empty_cap_finishes_the_blend_on_time(self):
        # Job 2324190c: lock 40→192, y 0.35, blends and cap empty. The face is col 995, row 2110.
        spec = {
            "x": 0.5, "y": 0.35, "follow": 100,
            "from": 40, "to": 192,
            "zoom0": 1, "zoom1": 3, "frames": 192, "ease": "sine",
        }
        self.assertNotIn("angle_cap", spec)
        mid = shown_subject(995, 2110, spec, 52)
        done = shown_subject(995, 2110, spec, 64)
        later = shown_subject(995, 2110, spec, 78)
        end = shown_subject(995, 2110, spec, 192)
        self.assertGreater(abs(mid[1] - 0.35), 0.02)
        self.assertLessEqual(abs(done[0] - 0.5), 0.02)
        self.assertLessEqual(abs(done[1] - 0.35), 0.02)
        self.assertLessEqual(abs(later[1] - done[1]), 1e-9)
        self.assertLessEqual(abs(end[0] - 0.5), 0.02)
        self.assertLessEqual(abs(end[1] - 0.35), 0.02)
        capped = dict(spec, angle_cap=1.5)
        prev = None
        ratios = []
        for frame in range(2, 193):
            unlocked = self._moving(frame)
            goal = sample_lock(frame, capped, unlocked, prev)
            applied = unlocked if goal is None else goal
            if prev is not None and frame == prev["frame"] + 1 and 41 <= frame <= 80:
                base = aim_angle(prev["unlocked"], unlocked)
                step = aim_angle(prev["applied"], applied)
                if base > 1e-6:
                    ratios.append(step / base)
            prev = {"frame": frame, "unlocked": unlocked, "applied": applied}
        self.assertGreater(len(ratios), 10)
        self.assertLessEqual(max(ratios), 1.5 + 1e-6)

    def test_the_blend_does_not_outrun_the_move_when_the_cap_is_on(self):
        spec = {
            "x": 0.5, "y": 0.35, "follow": 100,
            "from": 40, "to": 192, "angle_cap": 1.5,
            "zoom0": 1, "zoom1": 3, "frames": 192, "ease": "sine",
        }
        open_cap = dict(spec, angle_cap=0, blend_in=12)
        prev = None
        open_steps = []
        for frame in range(40, 53):
            unlocked = self._moving(frame)
            goal = sample_lock(frame, open_cap, unlocked, prev)
            if prev is not None and goal is not None:
                open_steps.append(aim_angle(prev["applied"], goal))
            prev = {"frame": frame, "unlocked": unlocked, "applied": unlocked if goal is None else goal}
        self.assertGreater(max(open_steps), 1.5 * aim_angle(self._moving(45), self._moving(46)))

    def test_a_plate_point_lands_on_the_lock_target(self):
        # Plate point row 2054, column 1007. lock_y 0.35 is from the top.
        spec = {
            "x": 0.48, "y": 0.35, "follow": 100,
            "from": 40, "to": 192, "blend_in": 24, "blend_out": 0,
            "zoom0": 1, "zoom1": 3, "frames": 192, "ease": "sine",
        }
        landed = shown_subject(1007, 2054, spec, 192)
        self.assertLessEqual(abs(landed[0] - 0.48), 0.03)
        self.assertLessEqual(abs(landed[1] - 0.35), 0.03)
        at_engage = shown_subject(1007, 2054, spec, 40)
        untouched = shown_subject(1007, 2054, {**spec, "follow": 0}, 40)
        self.assertLessEqual(abs(at_engage[0] - untouched[0]), 0.03)
        self.assertLessEqual(abs(at_engage[1] - untouched[1]), 0.03)

    def test_env_and_fg_use_one_world_point(self):
        # plate_cam at T=0: local -Z is world -Y, local +Y is world +Z, origin (0, 0, 1).
        rotation = ((-1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0))
        origin = (0.0, 0.0, 1.0)
        focal = plate_focal(None)
        cy = plate_cy("926")
        self.assertAlmostEqual(focal, 3128.9, places=2)
        self.assertAlmostEqual(cy, 1852.0, places=1)
        shared = dict(col=995, row=2110, distance=2.2461, focal=focal, cx=1080, cy=cy, rotation=rotation, translation=origin)
        env = face_world_point(**shared)
        fg = face_world_point(**shared)
        self.assertEqual(env, fg)
        moved_camera = face_world_point(**shared)
        self.assertEqual(moved_camera, env)
        local = face_local(995, 2110, 2.2461, focal, 1080, cy)
        self.assertAlmostEqual(local[2], -2.2461, places=4)
        self.assertLess(env[1], 0.0)
        scaled = apply_fg_scale((0.0, 0.0, -2.2461), "0.9,0,-1,-2.2461")
        self.assertAlmostEqual(scaled[1], -0.1, places=4)
        plane = (0.0603, -2.2461, 0.8148)
        hit = (0.0700, -2.2600, 0.7800)
        chosen, note, fatal = choose_lock_point(plane, hit, 0.0488)
        self.assertEqual(chosen, hit)
        self.assertFalse(fatal)
        self.assertIn("LOCK_CHECK him 0.0488 m", note)
        stand_in, stand_note, stand_fatal = choose_lock_point(plane, None, 0.0488)
        self.assertEqual(stand_in, plane)
        self.assertFalse(stand_fatal)
        self.assertIn("0.0488", stand_note)
        _point, far_note, far_fatal = choose_lock_point(plane, None, 0.12)
        self.assertTrue(far_fatal)
        self.assertIn("LOCK_CHECK", far_note)
        shared_hit = choose_lock_point(plane, hit, 0.0488)[0]
        self.assertEqual(choose_lock_point(plane, hit, 0.0488)[0], shared_hit)
        folder = tempfile.mkdtemp()
        path = os.path.join(folder, "crane_lock_point.json")
        write_sidecar(path, hit, 0.0488)
        self.assertEqual(read_sidecar(path)[0], hit)

    def test_the_lock_reads_the_camera_the_set_is_given_and_the_sets_own_defaults(self):
        # no flag: terrace_set2.py's own defaults (--F 1564.45, --prow 960, --tilt-cam 0), not camera 6547's row
        lock = read_set_arguments({}, ["plate", "clean", "/job/fg", "--layers", "l", "--frames", "192"])
        self.assertAlmostEqual(plate_focal(lock["focal"]), 3128.9, places=2)
        self.assertAlmostEqual(plate_cy(lock["prow"]), 1920.0, places=6)
        self.assertEqual(camera_tilt(lock["tilt_cam"]), 0.0)
        self.assertIsNone(lock["fg_scale"])
        self.assertEqual(lock["out"], "/job/fg")
        self.assertFalse(lock["keyed"])
        # take 6550's camera, as the worker sends it
        lock = read_set_arguments({}, [
            "plate", "clean", "/job/env", "--prow", "948", "--F", "782.225", "--H", "0.2713", "--tilt-cam", "-0.681",
            "--fg-scale", "0.9,-0.0402,-1,-2.5414", "--keys", "1:0,0,0,0,0,1:e",
        ])
        self.assertAlmostEqual(plate_focal(lock["focal"]), 1564.45, places=6)
        self.assertAlmostEqual(plate_cy(lock["prow"]), 1896.0, places=6)
        self.assertEqual(camera_tilt(lock["tilt_cam"]), -0.681)
        self.assertEqual(lock["fg_scale"], "0.9,-0.0402,-1,-2.5414")
        self.assertTrue(lock["keyed"])
        # --F is always a base focal: a long lens is doubled too, never taken for plate pixels
        self.assertAlmostEqual(plate_focal("3000"), 6000.0, places=6)
        self.assertAlmostEqual(plate_cy("2000"), 4000.0, places=6)

    @staticmethod
    def _set_camera(rest):
        """The camera terrace_set2.py builds from these arguments, read with the script's own parsing rule and its own
        fallbacks, both taken from its source: (focal, row, tilt) in the base 1080x1920 frame."""
        import os
        import re
        source = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "terrace_set2.py")).read()
        assert "opt = {a[i]: a[i + 1] for i in range(3, len(a) - 1, 2)}" in source
        opt = {rest[i]: rest[i + 1] for i in range(3, len(rest) - 1, 2)}
        fallback = {flag: float(re.search(r'g\("' + re.escape(flag) + r'", ([-0-9.]+)\)', source).group(1)) for flag in ("--F", "--prow", "--tilt-cam")}
        return tuple(float(opt.get(flag, fallback[flag])) for flag in ("--F", "--prow", "--tilt-cam"))

    def test_the_lock_and_the_set_are_one_camera_for_empty_and_for_set_values(self):
        paths = ["plate", "clean", "/job/env"]
        for flags in (
            [],                                                                  # nothing named: both fall back alike
            ["--prow", "926"],                                                   # camera 6547, as the worker sends it
            ["--frames", "192", "--prow", "948", "--F", "782.225", "--H", "0.2713", "--tilt-cam", "-0.681"],
            ["--F", "3000.5", "--prow", "2000"],                                 # a long lens, a row past the frame
            ["--tilt-cam", "13.9", "--prow", "948", "--pass", "fg"],
        ):
            rest = paths + flags
            focal, row, tilt = self._set_camera(rest)
            lock = read_set_arguments({}, rest)
            self.assertAlmostEqual(plate_focal(lock["focal"]), focal * 2, places=9, msg=str(flags))
            self.assertAlmostEqual(plate_cy(lock["prow"]), row * 2, places=9, msg=str(flags))
            self.assertAlmostEqual(camera_tilt(lock["tilt_cam"]), tilt, places=12, msg=str(flags))
        # the case that bit shot B1: no --prow. The set builds at its fallback, and the lock now aims with that same
        # row (it used 926 here, and its log said cy 1852.0, while the set was at 960)
        self.assertEqual(self._set_camera(paths)[1], 960.0)
        self.assertEqual(plate_cy(read_set_arguments({}, paths)["prow"]), 1920.0)

    @staticmethod
    def _plate_rotation(tilt_deg):
        # plate_cam in terrace_set2.py: rotation_euler (90 degrees - tilt, 0, 180 degrees), as rows of a matrix
        t = math.radians(tilt_deg)
        return ((-1.0, 0.0, 0.0), (0.0, -math.sin(t), math.cos(t)), (0.0, math.cos(t), math.sin(t)))

    def test_a_level_camera_gives_the_point_it_always_gave(self):
        focal, cy = plate_focal(None), plate_cy("926")
        local = face_local(995, 2110, 2.2461, focal, 1080, cy)
        self.assertEqual(local, ((995 - 1080) / focal * 2.2461, (cy - 2110) / focal * 2.2461, -2.2461))
        self.assertEqual(face_local(995, 2110, 2.2461, focal, 1080, cy, 0.0), local)
        self.assertEqual(lock_ray(995, 2110, 2.2461, focal, 1080, cy), ((0.0, 0.0, 0.0), local))
        self.assertEqual(self._plate_rotation(0.0), ((-1.0, 0.0, 0.0), (0.0, -0.0, 1.0), (0.0, 1.0, 0.0)))

    def test_on_a_camera_that_tilts_the_point_is_on_his_upright_card(self):
        # the card stands upright `distance` from the lens, measured level, whatever the row and the tilt
        for tilt, height, base_focal in ((-0.681, 0.2713, 782.225), (13.9, 0.68, 1564.45), (0.0, 1.0, 1564.45)):
            focal, cy = plate_focal(str(base_focal)), plate_cy("960")
            rotation, origin = self._plate_rotation(tilt), (0.0, 0.0, height)
            for row in (300, 1920, 2600, 3700):
                world = face_world_point(900, row, 2.2461, focal, 1080, cy, rotation, origin, tilt_deg=tilt)
                self.assertAlmostEqual(world[1], -2.2461, places=9)
            # and it is on the still camera's ray through that pixel
            local = face_local(900, 2600, 2.2461, focal, 1080, cy, tilt)
            self.assertAlmostEqual(local[0] / -local[2], (900 - 1080) / focal, places=12)
            self.assertAlmostEqual(local[1] / -local[2], (cy - 2600) / focal, places=12)
        # what the level formula would have done on take 6550's camera: 1.2 cm off the card at his feet
        focal, cy = plate_focal("782.225"), plate_cy("960")
        flat = face_world_point(900, 3700, 2.2461, focal, 1080, cy, self._plate_rotation(-0.681), (0.0, 0.0, 0.2713))
        self.assertGreater(abs(flat[1] + 2.2461), 0.01)

    def test_a_scaled_card_is_met_at_the_pixels_own_point_of_him(self):
        focal, cy, tilt = plate_focal("782.225"), plate_cy("960"), -0.681
        scale = "0.9,-0.0402,-0.2713,-2.2461"
        col, row, distance = 1010, 1500, 2.2461
        on_card = face_local(col, row, distance, focal, 1080, cy, tilt)
        scaled = apply_fg_scale(on_card, scale)
        origin, direction = lock_ray(col, row, distance, focal, 1080, cy, tilt, scale)
        # the ray reaches the scaled card exactly at the scaled point: origin + 0.9 x direction
        for i in range(3):
            self.assertAlmostEqual(origin[i] + 0.9 * direction[i], scaled[i], places=12)
        # a relief keeps each point on its own ray (r x the card point); scaled, it is still on the lock's ray
        for r in (0.88, 1.0, 1.06):
            relief = apply_fg_scale(tuple(r * v for v in on_card), scale)
            for i in range(3):
                self.assertAlmostEqual(origin[i] + 0.9 * r * direction[i], relief[i], places=12)
        # the old ray, from the lens through the pixel, crosses the scaled card's plane at another part of him.
        # The scaled card is the plane through three scaled card points.
        a, b, c = (apply_fg_scale(face_local(cc, rr, distance, focal, 1080, cy, tilt), scale) for cc, rr in ((0, 0), (2160, 0), (0, 3840)))
        u = tuple(b[i] - a[i] for i in range(3))
        v = tuple(c[i] - a[i] for i in range(3))
        normal = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        reach = sum(normal[i] * a[i] for i in range(3)) / sum(normal[i] * on_card[i] for i in range(3))
        old_hit = tuple(reach * on_card[i] for i in range(3))
        miss = math.sqrt(sum((old_hit[i] - scaled[i]) ** 2 for i in range(3)))
        self.assertGreater(miss, 0.04)
        # no scale: the still camera's own ray, as before
        self.assertEqual(lock_ray(col, row, distance, focal, 1080, cy, tilt), ((0.0, 0.0, 0.0), on_card))
        with self.assertRaises(ValueError):
            lock_ray(col, row, distance, focal, 1080, cy, tilt, "0.9,0,-1")

    def test_the_point_line_is_unchanged_for_a_level_unscaled_shot(self):
        self.assertEqual(lock_point_line((0.0603, -2.2461, 0.8148), 3128.9, 1852.0), "LOCK_POINT 0.0603 -2.2461 0.8148 focal 3128.90 cy 1852.0")
        self.assertEqual(
            lock_point_line((0.0603, -2.2461, 0.8148), 1564.45, 1896.0, -0.681, "0.9,-0.0402,-1,-2.5414"),
            "LOCK_POINT 0.0603 -2.2461 0.8148 focal 1564.45 cy 1896.0 tilt -0.681 his size 0.9",
        )

    def test_a_point_parented_to_the_card_stays_on_the_face_when_the_camera_rises(self):
        # The card is a plane. UV (0, 0) is the bottom left, (1, 1) the top right.
        # Frame 1 freezes a world point. A 1.2 m rise carries the card, not that point.
        u, v = plate_uv(995, 2110)
        corners = ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))
        plane = ((-1.0, -1.0, -2.2461), (1.0, -1.0, -2.2461), (1.0, 1.0, -2.2461), (-1.0, 1.0, -2.2461))
        triangles = (
            ((corners[0], corners[1], corners[2]), (plane[0], plane[1], plane[2])),
            ((corners[0], corners[2], corners[3]), (plane[0], plane[2], plane[3])),
        )
        local = point_on_card(triangles, u, v)
        self.assertIsNotNone(local)
        rise = 1.2
        parented = (local[0], local[1] + rise, local[2])
        camera = (0.0, rise, 0.0)
        on_face = tuple(parented[i] - camera[i] for i in range(3))
        frozen = tuple(local[i] - camera[i] for i in range(3))
        self.assertAlmostEqual(on_face[1], local[1], places=6)
        self.assertGreater(abs(frozen[1] - local[1]), 0.5)
        hit = barycentric(corners[:3], plane[:3], u, v)
        self.assertIsNotNone(hit)
        self.assertAlmostEqual(hit[0], local[0], places=6)

    def test_the_view_log_names_the_frames_he_asked_for(self):
        self.assertEqual(view_line(192, 0.5, 0.35), "LOCK_VIEW frame 192 x 0.5000 y 0.3500")

    def test_the_launcher_imports_when_blender_starts_it_from_another_directory(self):
        launcher = os.path.join(os.path.dirname(os.path.abspath(__file__)), "crane_launch.py")
        proc = subprocess.run(
            [sys.executable, "-c", "import runpy, sys; runpy.run_path(sys.argv[1], run_name='crane_launch_import')", launcher],
            cwd="/tmp",
            capture_output=True,
            text=True,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)

    def test_an_animation_call_renders_only_the_listed_frames(self):
        painted = []

        class Scene:
            def __init__(self):
                self.frame_current = 1

            def frame_set(self, frame):
                self.frame_current = frame

        scene = Scene()

        def original(**kwargs):
            painted.append((scene.frame_current, kwargs.get("animation")))

        result = call_render(original, scene, {1, 5, 192}, (), {"animation": True})
        self.assertEqual(result, {"FINISHED"})
        self.assertEqual([frame for frame, _ in painted], [1, 5, 192])
        self.assertTrue(all(animation is False for _, animation in painted))

    def test_a_single_frame_outside_the_list_is_cancelled(self):
        class Scene:
            frame_current = 2

        called = []
        result = call_render(lambda **kwargs: called.append(kwargs), Scene(), {1, 5}, (), {"write_still": True})
        self.assertEqual(result, {"CANCELLED"})
        self.assertEqual(called, [])

    def test_lock_flags_are_taken_off_the_terrace_arguments(self):
        argv, wanted = take_frames_list(["plate", "--frames-list", "1,5,192", "--rise", "1.2"])
        argv, absent = take_lock(argv + ["--subject-row", "1080", "--subject-col", "500"])
        self.assertIsNone(absent)
        argv, lock = take_lock(argv + [
            "--subject-row", "1080", "--subject-col", "500", "--lock-distance", "2.2",
            "--lock-json", '{"x": 0.2, "y": 0.8, "follow": 40}',
        ])
        self.assertEqual(wanted, {1, 5, 192})
        self.assertEqual(argv, ["plate", "--rise", "1.2"])
        self.assertEqual(lock["row"], 1080)
        self.assertEqual(lock["x"], 0.2)
        self.assertEqual(lock["follow"], 40)
        self.assertEqual(lock["distance"], 2.2)


class _Point:
    def __init__(self, frame, value):
        self.co = (frame, value)


class _Curve:
    """A straight line between two keys, as Blender's linear curve reads."""

    def __init__(self, path, first, last):
        self.data_path = path
        self.keyframe_points = [_Point(*first), _Point(*last)]

    def evaluate(self, frame):
        (f0, v0), (f1, v1) = (point.co for point in self.keyframe_points)
        t = min(1.0, max(0.0, (frame - f0) / float(f1 - f0)))
        return v0 + (v1 - v0) * t


class _Bag:
    def __init__(self, curves):
        self.fcurves = list(curves)


class _Strip:
    def __init__(self, bag):
        self._bag = bag

    def channelbag(self, slot):
        return self._bag


class _Layer:
    def __init__(self, strips):
        self.strips = strips


class _Action:
    """Blender 5: curves live in layers, strips and a bag per slot. No action.fcurves."""

    def __init__(self, curves):
        self.layers = [_Layer([_Strip(_Bag(curves))])]


class _LegacyAction:
    def __init__(self, curves):
        self.fcurves = list(curves)


class _Anim:
    def __init__(self, action):
        self.action = action
        self.action_slot = object()


class _CamData:
    def __init__(self, action=None, shift_x=0.0, shift_y=0.0):
        self.shift_x = shift_x
        self.shift_y = shift_y
        self.animation_data = _Anim(action) if action is not None else None


class KeyedShiftTest(unittest.TestCase):
    """A keyed lens shift is read again at render time, so a lock's shift never reached the picture."""

    def curves(self):
        return [
            _Curve("location", (1, 0.0), (131, 1.0)),
            _Curve("lens", (1, 29.0), (131, 58.0)),
            _Curve("shift_x", (1, 0.0), (131, 0.13)),
            _Curve("shift_y", (1, -0.0354), (131, -0.0354)),
        ]

    def test_a_shift_that_is_not_keyed_is_left_alone(self):
        self.assertIsNone(take_over_shift(_CamData(), 1, 131))
        only_move = _CamData(_Action([_Curve("location", (1, 0.0), (131, 1.0))]), shift_y=-0.0354)
        self.assertIsNone(take_over_shift(only_move, 1, 131))
        self.assertEqual(len(only_move.animation_data.action.layers[0].strips[0].channelbag(None).fcurves), 1)

    def test_the_keyed_shift_is_sampled_then_only_its_curves_are_removed(self):
        data = _CamData(_Action(self.curves()))
        bag = data.animation_data.action.layers[0].strips[0].channelbag(None)
        table = take_over_shift(data, 1, 131)
        self.assertEqual(sorted(table), list(range(1, 132)))
        self.assertAlmostEqual(table[1][0], 0.0)
        self.assertAlmostEqual(table[66][0], 0.065)
        self.assertAlmostEqual(table[131][0], 0.13)
        self.assertAlmostEqual(table[40][1], -0.0354)
        self.assertEqual([curve.data_path for curve in bag.fcurves], ["location", "lens"])

    def test_an_older_blender_keeps_curves_on_the_action(self):
        data = _CamData(_LegacyAction(self.curves()))
        table = take_over_shift(data, 1, 131)
        self.assertAlmostEqual(table[131][0], 0.13)
        self.assertEqual([curve.data_path for curve in data.animation_data.action.fcurves], ["location", "lens"])

    def test_a_shift_keyed_on_one_axis_only_is_refused_and_nothing_is_removed(self):
        data = _CamData(_Action([_Curve("shift_x", (1, 0.0), (10, 0.09))]), shift_y=-0.02)
        with self.assertRaises(ValueError):
            take_over_shift(data, 1, 10)
        self.assertEqual(len(shift_curves(data)), 1)

    def test_keys_outside_the_scene_range_are_covered_and_the_ends_hold(self):
        data = _CamData(_Action([_Curve("shift_x", (1, 0.0), (192, 0.19)), _Curve("shift_y", (1, 0.0), (192, 0.0))]))
        table = take_over_shift(data, 20, 60)
        self.assertEqual((min(table), max(table)), (1, 192))
        self.assertEqual(shift_at(table, 0), table[1])
        self.assertEqual(shift_at(table, 500), table[192])

    def test_a_build_with_both_lists_reads_each_curve_once(self):
        curves = self.curves()
        action = _Action(curves)
        action.fcurves = list(curves)
        data = _CamData(action)
        self.assertEqual(len(shift_curves(data)), 2)
        self.assertAlmostEqual(take_over_shift(data, 1, 131)[131][0], 0.13)

    def test_an_action_with_no_slot_finds_nothing_so_the_job_can_refuse(self):
        data = _CamData(_Action(self.curves()))
        data.animation_data.action_slot = None
        self.assertEqual(shift_curves(data), [])
        self.assertIsNone(take_over_shift(data, 1, 131))

    def test_a_keyed_move_takes_its_own_shift_from_the_table(self):
        state = {"shift": {1: (0.0, -0.02), 2: (0.01, -0.02)}, "left": (0.4, 0.3), "own": (9.0, 9.0)}
        self.assertEqual(own_shift(state, 2, (0.4, 0.3)), (0.01, -0.02))

    def test_a_single_move_keeps_its_own_shift_under_the_last_locks(self):
        base = (0.0, -0.0177)
        state = {"shift": None, "left": None, "own": None}
        self.assertEqual(own_shift(state, 1, base), base)
        state.update(own=base, left=(0.21, 0.08))
        self.assertEqual(own_shift(state, 2, (0.21, 0.08)), base)
        # The set script wrote a new shift for this frame: that is the move's own.
        self.assertEqual(own_shift(state, 3, (0.05, -0.03)), (0.05, -0.03))

    def test_the_last_lock_frame_comes_from_the_keys_or_the_end(self):
        self.assertEqual(last_lock_frame({"to": 131}), 131)
        self.assertEqual(last_lock_frame({"keys": [{"frame": 1}, {"frame": 80}, {"frame": 30}], "to": 5}), 80)
        self.assertIsNone(last_lock_frame({"x": 0.5}))


if __name__ == "__main__":
    unittest.main()
