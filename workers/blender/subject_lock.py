"""Close-up lock for one crane move.

The zoom aim is not solved by hand. In Blender, each frame,
crane_launch.py projects the subject point with
bpy_extras.object_utils.world_to_camera_view and shifts the camera so that
point walks from where he starts to the upper third. The arithmetic here is
the same walk, so the T1 move can be tested without starting Blender.

Plate pixels: row 0 is the top, column 0 is the left. The 6547 plate is
2160 wide by 3840 tall. Blender's camera y is 0 at the bottom.
"""
import math

PLATE_W = 2160
PLATE_H = 3840
# Column centre, upper third. Blender ndc: x left to right, y bottom to top.
LOCK_TARGET = (0.5, 2.0 / 3.0)


def ease(t, name="sine"):
    x = min(1.0, max(0.0, t))
    if name == "linear":
        return x
    if name == "ease-in":
        return x * x
    if name == "ease-out":
        return 1 - (1 - x) * (1 - x)
    if name == "cubic":
        return x * x * (3 - 2 * x)
    if name == "snap":
        return 8 * x ** 4 if x < 0.5 else 1 - 8 * (1 - x) ** 4
    return 0.5 - 0.5 * math.cos(math.pi * x)


def plate_to_ndc(col, row, width=PLATE_W, height=PLATE_H):
    return (col / width, 1.0 - row / height)


def goal_ndc(frame, frames, ease_name, start, target=LOCK_TARGET):
    if frames <= 1:
        return target
    weight = ease((frame - 1) / (frames - 1), ease_name)
    return (
        start[0] + (target[0] - start[0]) * weight,
        start[1] + (target[1] - start[1]) * weight,
    )


def shift_to_goal(base, goal):
    """One shift of 1 moves a world point by one frame. Screen = base - shift."""
    return (base[0] - goal[0], base[1] - goal[1])


def screen_after(base, shift):
    return (base[0] - shift[0], base[1] - shift[1])


def unlocked_ndc(frame, frames=192, ease_name="sine"):
    """Where the failed hand-solve put the aim: row 1080 col 500, then the floor.

    Job f6320746 ended at row 3578, column 0. That drift is what the lock undoes.
    It is not the aim that gets sent.
    """
    weight = ease((frame - 1) / (frames - 1), ease_name) if frames > 1 else 1.0
    row = 1080 + (3578 - 1080) * weight
    col = 500 + (0 - 500) * weight
    return plate_to_ndc(col, row)


def locked_screen(frame, frames=192, ease_name="sine", start=None):
    start = start or plate_to_ndc(500, 1080)
    base = unlocked_ndc(frame, frames, ease_name)
    goal = goal_ndc(frame, frames, ease_name, start)
    return screen_after(base, shift_to_goal(base, goal))
