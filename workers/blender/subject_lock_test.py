"""The aim lock only moves a point when the shot asks, and it can let go."""
import os
import subprocess
import sys
import unittest

from crane_launch import call_render, take_frames_list, take_lock
from subject_lock import sample_lock


class LockTest(unittest.TestCase):
    def test_a_lock_with_no_target_adds_nothing(self):
        self.assertIsNone(sample_lock(40, {}, (0.2, 0.7)))
        self.assertIsNone(sample_lock(40, {"x": 0.5, "y": 0.5}, (0.2, 0.7)))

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
        self.assertIsNone(released)
        before = sample_lock(1, {"from": 40, "to": 80, "x": 0.5, "y": 0.2, "follow": 100}, start)
        self.assertIsNone(before)
        after = sample_lock(90, {"from": 40, "to": 80, "x": 0.5, "y": 0.2, "follow": 100}, start)
        self.assertIsNone(after)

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
