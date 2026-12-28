"""Geometry for the fire and smoke method ("vfx-fire"), kept out of Blender so it can be tested with plain Python.

A spot on the plate is a pixel. The effect needs a point on the floor. This module turns one into the other through
the same camera the render uses (pinhole, sensor fit vertical or horizontal, Blender's camera axes: the camera looks
down its own -Z, +Y is up in the picture), and back again so the report can say where the effect's base lands on
every frame (the slide check).

No numpy: Blender's own Python runs this too.
"""
import math

MAX_FRAMES = 1200


def _rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return ((1, 0, 0), (0, c, -s), (0, s, c))


def _rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return ((c, 0, s), (0, 1, 0), (-s, 0, c))


def _rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return ((c, -s, 0), (s, c, 0), (0, 0, 1))


def _mul(a, b):
    return tuple(tuple(sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)) for i in range(3))


def _apply(m, v):
    return tuple(sum(m[i][k] * v[k] for k in range(3)) for i in range(3))


def rotation_matrix(rotation_deg):
    """Blender's default XYZ Euler: R = Rz * Ry * Rx."""
    rx, ry, rz = (math.radians(float(x)) for x in rotation_deg)
    return _mul(_rot_z(rz), _mul(_rot_y(ry), _rot_x(rx)))


def sensor_size(camera, width, height):
    """(sensor width, sensor height) in mm for the frame's aspect."""
    sensor = float(camera.get("sensor_mm", 36.0))
    fit = camera.get("sensor_fit", "VERTICAL")
    if fit == "VERTICAL":
        return sensor * width / height, sensor
    if fit == "HORIZONTAL":
        return sensor, sensor * height / width
    raise ValueError(f"sensor_fit must be VERTICAL or HORIZONTAL, not {fit!r}")


def camera_at(camera, frame):
    """The camera's location and rotation on a frame (1-based). A static camera is the same on every frame;
    a keyed camera holds one entry per frame and is never interpolated or extended."""
    if camera.get("kind") == "static":
        return camera["location"], camera["rotation_deg"], float(camera["lens_mm"])
    if camera.get("kind") == "keys":
        keys = camera["keys"]
        if not 1 <= frame <= len(keys):
            raise ValueError(f"the keyed camera has {len(keys)} frames, frame {frame} was asked")
        k = keys[frame - 1]
        return k["location"], k["rotation_deg"], float(k.get("lens_mm", camera.get("lens_mm", 0)))
    raise ValueError(f"camera kind must be static or keys, not {camera.get('kind')!r}")


def pixel_ray(camera, frame, px, py, width, height):
    """The world ray (origin, unit direction) through pixel (px, py), pixel (0, 0) at the top left."""
    loc, rot, lens = camera_at(camera, frame)
    sw, sh = sensor_size(camera, width, height)
    x = (px / width - 0.5) * sw
    y = (0.5 - py / height) * sh
    d = _apply(rotation_matrix(rot), (x, y, -lens))
    n = math.sqrt(sum(c * c for c in d))
    return tuple(float(c) for c in loc), tuple(c / n for c in d)


def pixel_to_floor(camera, frame, px, py, width, height, floor_z=0.0):
    """The point on the floor (z = floor_z) seen at pixel (px, py), or None when that pixel sees no floor
    (above the horizon, or the camera is under the floor)."""
    o, d = pixel_ray(camera, frame, px, py, width, height)
    if abs(d[2]) < 1e-9:
        return None
    t = (floor_z - o[2]) / d[2]
    if t <= 0:
        return None
    return (o[0] + t * d[0], o[1] + t * d[1], floor_z)


def world_to_pixel(camera, frame, point, width, height):
    """Where a world point lands in the picture on a frame, as (px, py, depth in metres), or None behind the camera."""
    loc, rot, lens = camera_at(camera, frame)
    sw, sh = sensor_size(camera, width, height)
    r = rotation_matrix(rot)
    rel = tuple(point[i] - loc[i] for i in range(3))
    # camera space = R^T * rel
    c = tuple(sum(r[k][i] * rel[k] for k in range(3)) for i in range(3))
    if c[2] >= -1e-9:
        return None
    depth = -c[2]
    x = c[0] / depth * lens
    y = c[1] / depth * lens
    return ((x / sw + 0.5) * width, (0.5 - y / sh) * height, depth)


def slide_check(camera, frames, base, width, height, plate_track=None):
    """Where the effect's base lands on every frame. With the plate's own floor track (one pixel per frame, from a
    solve of the plate), the report says how far apart the two are; without one it says so, and the effect is
    only as locked as the camera given to it."""
    rows = []
    worst = None
    for f in range(1, frames + 1):
        p = world_to_pixel(camera, f, base, width, height)
        row = {"frame": f, "base_px": None if p is None else [round(p[0], 2), round(p[1], 2)]}
        if plate_track is not None and p is not None:
            tx, ty = plate_track[f - 1]
            off = math.hypot(p[0] - tx, p[1] - ty)
            row["off_track_px"] = round(off, 2)
            worst = off if worst is None else max(worst, off)
        rows.append(row)
    return {"rows": rows, "worst_off_track_px": None if worst is None else round(worst, 2),
            "tracked": plate_track is not None}


def domain_box(emitters, wind=(0.0, 0.0, 0.0), floor_z=0.0, height_m=None):
    """A gas domain that holds every emitter with room to rise and drift: (centre, size) in metres.
    The floor is the domain's bottom, so smoke spreads on it instead of falling through."""
    if not emitters:
        raise ValueError("a fire or smoke effect needs at least one emitter")
    xs = [e["at"][0] for e in emitters]
    ys = [e["at"][1] for e in emitters]
    r = max(float(e.get("radius", 0.3)) for e in emitters)
    burst = any(e.get("kind") == "burst" for e in emitters)
    tall = height_m if height_m is not None else max(2.5, (12.0 if burst else 8.0) * r)
    side = max(1.5, (7.0 if burst else 4.0) * r)
    drift_x = float(wind[0]) * tall * 0.5
    drift_y = float(wind[1]) * tall * 0.5
    x0 = min(xs) - side + min(0.0, drift_x)
    x1 = max(xs) + side + max(0.0, drift_x)
    y0 = min(ys) - side + min(0.0, drift_y)
    y1 = max(ys) + side + max(0.0, drift_y)
    centre = ((x0 + x1) / 2, (y0 + y1) / 2, floor_z + tall / 2)
    return centre, (x1 - x0, y1 - y0, tall)
