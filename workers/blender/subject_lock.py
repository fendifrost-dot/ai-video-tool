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
# Technical smoothing when blend_in is left empty. Not a framing choice.
# An empty blend_out does not release: the lock holds through lock_to.
DEFAULT_BLEND_IN = 24
# During the blend, the aim may turn at most this many times the move's own
# per-frame turn. 0 turns the cap off. Not a framing target.
DEFAULT_ANGLE_CAP = 1.5
# Sensor model for the aim direction. The frame is 1 wide and the focal length
# is 1 in that unit. It converts a screen point into a direction so the blend
# can slerp. It is not a lens setting and it does not move the camera.
AIM_FOCAL = 1.0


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


def zoom_at(frame, spec):
    """The shot's zoom at this frame. 1 when the shot did not set one."""
    start = spec.get("zoom0")
    end = spec.get("zoom1")
    if start is None and end is None:
        return 1.0
    start = 1.0 if start is None else float(start)
    end = start if end is None else float(end)
    frames = spec.get("frames") or 1
    if frames <= 1:
        return end
    t = ease((frame - 1) / (frames - 1), spec.get("ease") or "sine")
    return start + (end - start) * t


def display_of(cam_ndc, zoom):
    """Where a camera-view point sits after the zoom about the frame centre.

    The zoom crops toward the centre, so a point aimed in the camera view
    lands closer to the middle than lock_y asked for. y is Blender's: 0 at
    the bottom, 1 at the top.
    """
    z = zoom if zoom and zoom > 0 else 1.0
    return (
        0.5 + (cam_ndc[0] - 0.5) / z,
        0.5 + (cam_ndc[1] - 0.5) / z,
    )


def cam_for_display(display_ndc, zoom):
    """The camera-view point that the zoom will carry onto display_ndc."""
    z = zoom if zoom and zoom > 0 else 1.0
    return (
        0.5 + (display_ndc[0] - 0.5) * z,
        0.5 + (display_ndc[1] - 0.5) * z,
    )


def _norm(vector):
    length = math.sqrt(sum(part * part for part in vector)) or 1.0
    return tuple(part / length for part in vector)


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def aim_direction(ndc, focal=AIM_FOCAL):
    """Unit aim through a camera-view point. The camera looks down -Z."""
    return _norm((float(ndc[0]) - 0.5, float(ndc[1]) - 0.5, -focal))


def ndc_of_direction(direction, focal=AIM_FOCAL):
    d = _norm(direction)
    z = d[2] if abs(d[2]) >= 1e-8 else (-1e-8 if d[2] <= 0 else 1e-8)
    scale = -focal / z
    return (0.5 + d[0] * scale, 0.5 + d[1] * scale)


def _slerp(a, b, t):
    """Slerp two aim directions. The short way around."""
    a = _norm(a)
    b = _norm(b)
    dot = max(-1.0, min(1.0, _dot(a, b)))
    if dot < 0.0:
        b = tuple(-part for part in b)
        dot = -dot
    if dot > 0.9995:
        return _norm(tuple(a[i] + (b[i] - a[i]) * t for i in range(3)))
    theta = math.acos(dot)
    sine = math.sin(theta)
    w1 = math.sin((1.0 - t) * theta) / sine
    w2 = math.sin(t * theta) / sine
    return _norm(tuple(w1 * a[i] + w2 * b[i] for i in range(3)))


def slerp_ndc(a, b, t, focal=AIM_FOCAL):
    """Screen point `t` of the way from a to b, along the aim rotation."""
    if t <= 0.0:
        return (float(a[0]), float(a[1]))
    if t >= 1.0:
        return (float(b[0]), float(b[1]))
    return ndc_of_direction(_slerp(aim_direction(a, focal), aim_direction(b, focal), t), focal)


def aim_angle(a, b, focal=AIM_FOCAL):
    """Radians between the aims through two camera-view points."""
    dot = max(-1.0, min(1.0, _dot(aim_direction(a, focal), aim_direction(b, focal))))
    return math.acos(dot)


def _lengths(span, blend_in, blend_out):
    """Empty blend_in is 24 frames of smoothing. Empty blend_out holds through the end. Explicit 0 snaps."""
    inn = DEFAULT_BLEND_IN if blend_in is None else max(0.0, float(blend_in))
    out = 0.0 if blend_out is None else max(0.0, float(blend_out))
    if span > 0 and inn + out > span and inn + out > 0:
        scale = span / (inn + out)
        inn *= scale
        out *= scale
    return inn, out


def envelope(frame, start_frame, end_frame, blend_in, blend_out, ease_name):
    if frame < start_frame or frame > end_frame:
        return 0.0
    span = max(1.0, float(end_frame - start_frame))
    inn, out = _lengths(span, blend_in, blend_out)
    if inn <= 0:
        w_in = 1.0
    elif frame <= start_frame + inn:
        w_in = ease((frame - start_frame) / inn, ease_name)
    else:
        w_in = 1.0
    if out <= 0:
        w_out = 1.0
    elif frame >= end_frame - out:
        w_out = ease((end_frame - frame) / out, ease_name)
    else:
        w_out = 1.0
    return w_in * w_out


def _display_target(start, x, y, follow, zoom):
    """start is the camera-view point with no shift. Result is the camera-view aim.

    lock y is 0 at the top. Blender y is 0 at the bottom. The weight slerps the
    aim from where this frame already puts the point to the target. The zoom is
    undone so the point lands on that target after the zoom about the centre.
    """
    if x is None or y is None or follow is None:
        return start
    weight = max(0.0, min(100.0, float(follow))) / 100.0
    natural_display = display_of(start, zoom)
    target_display = (float(x), 1.0 - float(y))
    blended_display = slerp_ndc(natural_display, target_display, weight)
    return cam_for_display(blended_display, zoom)


def _angle_cap(spec):
    """Missing cap is 1.5. An explicit 0 leaves the blend uncapped."""
    if not spec or spec.get("angle_cap") is None:
        return DEFAULT_ANGLE_CAP
    return max(0.0, float(spec["angle_cap"]))


def _cap_step(prev, frame, unlocked, candidate, cap):
    """Keep this frame's aim turn within cap times the move's own turn.

    A still frame (no turn of its own) is not capped: the blend still eases.
    A gap in the frame list is not capped across the gap.
    """
    if prev is None or cap is None or cap <= 0:
        return candidate
    if prev.get("frame") is None or frame != prev["frame"] + 1:
        return candidate
    base = aim_angle(prev["unlocked"], unlocked)
    if base < 1e-6:
        return candidate
    limit = cap * base
    step = aim_angle(prev["applied"], candidate)
    if step <= limit + 1e-9:
        return candidate
    return slerp_ndc(prev["applied"], candidate, limit / step)


def _sample_uncapped(frame, spec, start):
    if not spec or start is None:
        return None
    zoom = zoom_at(frame, spec)
    ease_name = spec.get("ease") or "sine"
    keys = spec.get("keys") or []
    if keys:
        ordered = sorted(keys, key=lambda key: key["frame"])
        if frame < ordered[0]["frame"] or frame > ordered[-1]["frame"]:
            return None
        if frame >= ordered[-1]["frame"]:
            last = ordered[-1]
            return _display_target(start, last.get("x"), last.get("y"), last.get("follow"), zoom)
        for earlier, later in zip(ordered, ordered[1:]):
            if earlier["frame"] <= frame <= later["frame"]:
                span = later["frame"] - earlier["frame"] or 1
                inn, out = _lengths(span, later.get("blend_in", spec.get("blend_in")), later.get("blend_out", spec.get("blend_out")))
                if inn <= 0:
                    t = 1.0
                elif frame <= earlier["frame"] + inn:
                    t = ease((frame - earlier["frame"]) / inn, later.get("ease") or ease_name)
                elif out > 0 and frame >= later["frame"] - out:
                    t = ease((later["frame"] - frame) / out, later.get("ease") or ease_name)
                else:
                    t = 1.0
                x = earlier.get("x", later.get("x"))
                y = earlier.get("y", later.get("y"))
                if later.get("x") is not None and earlier.get("x") is not None:
                    x = earlier["x"] + (later["x"] - earlier["x"]) * t
                    y = earlier["y"] + (later["y"] - earlier["y"]) * t
                follow = earlier.get("follow", 0) + (later.get("follow", 0) - earlier.get("follow", 0)) * t
                return _display_target(start, x, y, follow, zoom)
        return None
    if spec.get("from") is not None and frame < spec["from"]:
        return None
    end = spec.get("to")
    if end is not None and frame > end:
        return None
    begin = spec.get("from") if spec.get("from") is not None else 1
    finish = end if end is not None else begin
    weight = envelope(frame, begin, finish, spec.get("blend_in"), spec.get("blend_out"), ease_name)
    follow = 0.0 if spec.get("follow") is None else float(spec["follow"]) * weight
    return _display_target(start, spec.get("x"), spec.get("y"), follow, zoom)


def sample_lock(frame, spec, start, prev=None):
    """Camera-view point to shift onto, or None when the lock is not in effect.

    At the first frame of a blend the result is `start`, so the picture does
    not jump. The blend slerps, with ease-in-out unless the shot set another
    ease. prev, when the previous frame was measured, caps the turn.
    """
    goal = _sample_uncapped(frame, spec, start)
    if goal is None:
        return None
    return _cap_step(prev, frame, start, goal, _angle_cap(spec))


def shown_subject(col, row, spec, frame):
    """Where the plate point lands,  x from the left and y from the top, after the lock and the zoom."""
    natural = plate_to_ndc(col, row)
    goal = sample_lock(frame, spec, natural)
    if goal is None:
        shown = display_of(natural, zoom_at(frame, spec))
    else:
        shown = display_of(goal, zoom_at(frame, spec))
    return (shown[0], 1.0 - shown[1])
