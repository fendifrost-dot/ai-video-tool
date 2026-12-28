"""The spec of one fire or smoke effect ("vfx-fire"), checked before Blender opens.

The job row cannot name a script, a path, an engine, a device or a sample count: it names an effect, where it
sits, and a quality. This module turns that into numbers Blender takes, and refuses anything else by name.
No numpy: Blender's own Python runs this too.
"""
import math

import vfx_geometry as G

KINDS = ("fire", "smoke", "fire_smoke", "burst")

# Two fixed qualities. The row says which; it cannot say a resolution or a sample count.
QUALITY = {
    "preview": {"resolution": 64, "noise": False, "samples": 24, "pct": 50},
    "full": {"resolution": 160, "noise": True, "samples": 96, "pct": 100},
}

SIZES = {(720, 1280), (1080, 1920), (2160, 3840), (1280, 720), (1920, 1080), (3840, 2160)}

FIELDS = {"version", "width", "height", "fps", "frames", "camera", "floor_z", "emitters", "wind", "quality",
          "light", "seed", "height_m"}
EMITTER_FIELDS = {"kind", "at", "at_px", "radius", "start", "end", "strength", "colour_k"}


class SpecError(ValueError):
    pass


def _num(v, what, lo, hi):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        raise SpecError(f"{what} must be a number")
    if not lo <= v <= hi:
        raise SpecError(f"{what} must be between {lo} and {hi}, not {v}")
    return float(v)


def _vec(v, what, lo, hi):
    if not isinstance(v, (list, tuple)) or len(v) != 3:
        raise SpecError(f"{what} must be three numbers")
    return [_num(x, f"{what}[{i}]", lo, hi) for i, x in enumerate(v)]


def _camera(cam, frames):
    if not isinstance(cam, dict):
        raise SpecError("camera must be an object")
    kind = cam.get("kind")
    out = {"kind": kind, "sensor_mm": _num(cam.get("sensor_mm", 36.0), "camera.sensor_mm", 1, 100),
           "sensor_fit": cam.get("sensor_fit", "VERTICAL")}
    if out["sensor_fit"] not in ("VERTICAL", "HORIZONTAL"):
        raise SpecError("camera.sensor_fit must be VERTICAL or HORIZONTAL")
    if kind == "static":
        out["location"] = _vec(cam.get("location"), "camera.location", -1000, 1000)
        out["rotation_deg"] = _vec(cam.get("rotation_deg"), "camera.rotation_deg", -720, 720)
        out["lens_mm"] = _num(cam.get("lens_mm"), "camera.lens_mm", 4, 600)
    elif kind == "keys":
        keys = cam.get("keys")
        if not isinstance(keys, list) or len(keys) != frames:
            raise SpecError(f"a keyed camera needs exactly one key per frame ({frames})")
        lens = cam.get("lens_mm")
        out["lens_mm"] = None if lens is None else _num(lens, "camera.lens_mm", 4, 600)
        out["keys"] = []
        for i, k in enumerate(keys):
            entry = {"location": _vec(k.get("location"), f"camera.keys[{i}].location", -1000, 1000),
                     "rotation_deg": _vec(k.get("rotation_deg"), f"camera.keys[{i}].rotation_deg", -720, 720)}
            if "lens_mm" in k:
                entry["lens_mm"] = _num(k["lens_mm"], f"camera.keys[{i}].lens_mm", 4, 600)
            elif out["lens_mm"] is None:
                raise SpecError(f"camera.keys[{i}] has no lens_mm and the camera names none")
            out["keys"].append(entry)
    else:
        raise SpecError("camera.kind must be static or keys")
    return out


def check(spec):
    """A checked copy of the spec, with every emitter placed in metres. Raises SpecError naming the field."""
    if not isinstance(spec, dict):
        raise SpecError("the spec must be an object")
    extra = set(spec) - FIELDS
    if extra:
        raise SpecError(f"unknown field(s): {', '.join(sorted(extra))}")
    if spec.get("version") != 1:
        raise SpecError("version must be 1")
    width, height = spec.get("width"), spec.get("height")
    if (width, height) not in SIZES:
        raise SpecError(f"width x height must be one of {sorted(SIZES)}, not {width}x{height}")
    fps = spec.get("fps")
    if fps not in (24, 25, 30):
        raise SpecError("fps must be 24, 25 or 30")
    frames = spec.get("frames")
    if isinstance(frames, bool) or not isinstance(frames, int) or not 2 <= frames <= G.MAX_FRAMES:
        raise SpecError(f"frames must be a whole number from 2 to {G.MAX_FRAMES}")
    quality = spec.get("quality", "preview")
    if quality not in QUALITY:
        raise SpecError("quality must be preview or full")
    camera = _camera(spec.get("camera"), frames)
    floor_z = _num(spec.get("floor_z", 0.0), "floor_z", -100, 100)
    wind = _vec(spec.get("wind", [0, 0, 0]), "wind", -5, 5)
    seed = spec.get("seed", 1)
    if isinstance(seed, bool) or not isinstance(seed, int) or not 0 <= seed < 2 ** 31:
        raise SpecError("seed must be a whole number")
    light = spec.get("light", {"strength": 1.0})
    if not isinstance(light, dict) or set(light) - {"strength"}:
        raise SpecError("light takes only strength")
    light = {"strength": _num(light.get("strength", 1.0), "light.strength", 0, 10)}

    raw = spec.get("emitters")
    if not isinstance(raw, list) or not 1 <= len(raw) <= 4:
        raise SpecError("emitters must be a list of 1 to 4")
    emitters = []
    for i, e in enumerate(raw):
        if not isinstance(e, dict):
            raise SpecError(f"emitters[{i}] must be an object")
        extra = set(e) - EMITTER_FIELDS
        if extra:
            raise SpecError(f"emitters[{i}] has unknown field(s): {', '.join(sorted(extra))}")
        kind = e.get("kind")
        if kind not in KINDS:
            raise SpecError(f"emitters[{i}].kind must be one of {', '.join(KINDS)}")
        if ("at" in e) == ("at_px" in e):
            raise SpecError(f"emitters[{i}] needs exactly one of at (metres) or at_px (a pixel on the plate's floor)")
        start = e.get("start", 1)
        end = e.get("end", frames if kind != "burst" else min(frames, start + 5))
        for name, v in (("start", start), ("end", end)):
            if isinstance(v, bool) or not isinstance(v, int) or not 1 <= v <= frames:
                raise SpecError(f"emitters[{i}].{name} must be a frame from 1 to {frames}")
        if end < start:
            raise SpecError(f"emitters[{i}].end is before its start")
        if "at" in e:
            at = _vec(e["at"], f"emitters[{i}].at", -1000, 1000)
            placed_from = None
        else:
            px = e["at_px"]
            if not isinstance(px, (list, tuple)) or len(px) != 2:
                raise SpecError(f"emitters[{i}].at_px must be two numbers")
            x = _num(px[0], f"emitters[{i}].at_px[0]", 0, width)
            y = _num(px[1], f"emitters[{i}].at_px[1]", 0, height)
            hit = G.pixel_to_floor(camera, start, x, y, width, height, floor_z)
            if hit is None:
                raise SpecError(f"emitters[{i}].at_px ({x:g}, {y:g}) does not see the floor on frame {start}")
            at = list(hit)
            placed_from = [x, y]
        emitters.append({
            "kind": kind, "at": at, "placed_from_px": placed_from, "start": start, "end": end,
            "radius": _num(e.get("radius", 0.3), f"emitters[{i}].radius", 0.02, 5),
            "strength": _num(e.get("strength", 1.0), f"emitters[{i}].strength", 0.1, 5),
            "colour_k": _num(e.get("colour_k", 1800), f"emitters[{i}].colour_k", 800, 4000),
        })
    height_m = spec.get("height_m")
    if height_m is not None:
        height_m = _num(height_m, "height_m", 0.5, 50)
    centre, size = G.domain_box(emitters, wind, floor_z, height_m)
    return {"version": 1, "width": width, "height": height, "fps": fps, "frames": frames, "quality": quality,
            "q": dict(QUALITY[quality]), "camera": camera, "floor_z": floor_z, "wind": wind, "seed": seed,
            "light": light, "emitters": emitters, "domain": {"centre": list(centre), "size": list(size)}}
