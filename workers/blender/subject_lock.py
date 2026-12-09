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
DEFAULT_BLEND_IN = 12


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


def _lengths(span, blend_in, blend_out):
    """Empty blend_in is 12 frames of smoothing. Empty blend_out holds through the end. Explicit 0 snaps."""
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

    lock y is 0 at the top. Blender y is 0 at the bottom. The zoom is undone
    here so the point lands on that target after the zoom about the centre.
    """
    if x is None or y is None or follow is None:
        return start
    weight = max(0.0, min(100.0, float(follow))) / 100.0
    natural_display = display_of(start, zoom)
    blended_display = (
        natural_display[0] + (float(x) - natural_display[0]) * weight,
        natural_display[1] + ((1.0 - float(y)) - natural_display[1]) * weight,
    )
    return cam_for_display(blended_display, zoom)


def sample_lock(frame, spec, start):
    """Camera-view point to shift onto, or None when the lock is not in effect.

    At the first frame of a blend the result is `start`, so the picture does
    not jump. follow is applied after the blend envelope.
    """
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


def shown_subject(col, row, spec, frame):
    """Where the plate point lands,  x from the left and y from the top, after the lock and the zoom."""
    natural = plate_to_ndc(col, row)
    goal = sample_lock(frame, spec, natural)
    if goal is None:
        shown = display_of(natural, zoom_at(frame, spec))
    else:
        shown = display_of(goal, zoom_at(frame, spec))
    return (shown[0], 1.0 - shown[1])
