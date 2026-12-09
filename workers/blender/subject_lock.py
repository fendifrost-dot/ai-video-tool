"""Optional aim lock. Off unless a shot asks, and only as far as that shot says.

There is no framing target in this file. x and y are fractions of the frame
the shot set (0 to 1, x from the left, y from the top). follow is 0 to 100.
A follow of 0, or a frame outside the keys, leaves the picture where the
move put it. The camera is not pulled back.

Plate pixels, when a point is named: row 0 is the top, column 0 is the left.
The 6547 plate is 2160 wide by 3840 tall. Blender's camera y is 0 at the bottom.
"""
import math

PLATE_W = 2160
PLATE_H = 3840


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


def _blend(start, x, y, follow):
    if x is None or y is None or follow is None or float(follow) <= 0:
        return None
    weight = max(0.0, min(100.0, float(follow))) / 100.0
    target = (float(x), 1.0 - float(y))
    return (
        start[0] + (target[0] - start[0]) * weight,
        start[1] + (target[1] - start[1]) * weight,
    )


def sample_lock(frame, spec, start):
    """Where to put the subject this frame, or None when the lock adds nothing."""
    if not spec:
        return None
    keys = spec.get("keys") or []
    if keys:
        ordered = sorted(keys, key=lambda key: key["frame"])
        if frame < ordered[0]["frame"] or frame > ordered[-1]["frame"]:
            return None
        if frame >= ordered[-1]["frame"]:
            last = ordered[-1]
            return _blend(start, last.get("x"), last.get("y"), last.get("follow"))
        for earlier, later in zip(ordered, ordered[1:]):
            if earlier["frame"] <= frame <= later["frame"]:
                span = later["frame"] - earlier["frame"] or 1
                t = ease((frame - earlier["frame"]) / span, later.get("ease") or "linear")
                x = earlier["x"] + (later["x"] - earlier["x"]) * t
                y = earlier["y"] + (later["y"] - earlier["y"]) * t
                follow = earlier.get("follow", 0) + (later.get("follow", 0) - earlier.get("follow", 0)) * t
                return _blend(start, x, y, follow)
        return None
    if spec.get("from") is not None and frame < spec["from"]:
        return None
    if spec.get("to") is not None and frame > spec["to"]:
        return None
    return _blend(start, spec.get("x"), spec.get("y"), spec.get("follow"))
