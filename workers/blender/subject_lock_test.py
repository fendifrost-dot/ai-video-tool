"""The aim lock only moves a point when the shot asks, and it can let go."""
import math
import os
import subprocess
import sys
import unittest

from crane_launch import call_render, take_frames_list, take_lock
from subject_lock import display_of, sample_lock, shown_subject, zoom_at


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
        cam = start if goal is None else goal
        shown = display_of(cam, zoom_at(frame, spec))
        return shown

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

    def test_the_detected_face_lands_on_the_lock_target(self):
        # Job b10cb0e8: face at row 2054, column 1007 on the 4K plate. lock_y 0.35 is from the top.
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


if __name__ == "__main__":
    unittest.main()
