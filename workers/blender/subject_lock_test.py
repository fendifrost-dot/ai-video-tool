"""The T1 close-up. His subject point stays in the picture, and ends on the upper third."""
import unittest

from crane_launch import call_render, take_frames_list, take_lock
from subject_lock import LOCK_TARGET, locked_screen, plate_to_ndc, unlocked_ndc


class LockTest(unittest.TestCase):
    def test_t1_subject_stays_in_frame_and_ends_on_the_upper_third(self):
        start = plate_to_ndc(500, 1080)
        for frame in range(1, 193):
            x, y = locked_screen(frame, 192, "sine", start)
            self.assertGreaterEqual(x, 0.0)
            self.assertLessEqual(x, 1.0)
            self.assertGreaterEqual(y, 0.0)
            self.assertLessEqual(y, 1.0)
        end = locked_screen(192, 192, "sine", start)
        self.assertLessEqual(abs(end[0] - LOCK_TARGET[0]), 0.15)
        self.assertLessEqual(abs(end[1] - LOCK_TARGET[1]), 0.15)
        # The hand-solve that job f6320746 sent walks onto the floor. The lock does not send that aim.
        floor = unlocked_ndc(192)
        self.assertLess(floor[1], 0.1)
        self.assertGreater(end[1], 0.5)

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
        argv, lock = take_lock(argv + ["--subject-row", "1080", "--subject-col", "500", "--lock-frames", "192", "--lock-ease", "sine", "--lock-distance", "2.2461"])
        self.assertEqual(wanted, {1, 5, 192})
        self.assertEqual(argv, ["plate", "--rise", "1.2"])
        self.assertEqual(lock["row"], 1080)
        self.assertEqual(lock["col"], 500)
        self.assertEqual(lock["distance"], 2.2461)


if __name__ == "__main__":
    unittest.main()
