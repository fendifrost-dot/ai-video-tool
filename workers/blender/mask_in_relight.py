"""His take's light brought to the scene's, once, on the take frames a mask-in decoded (method "mask-in", step 0b).

Run by the Studio worker (maskInJob.mjs) with its own Python (numpy and OpenCV), ONLY WHEN THE JOB ASKS
(options.relight), after his take and its matte are decoded into RGBA frames (f_####.png, the take's frame
numbers), after any hand-given shapes are laid on his matte, and before the card pass:

    python -I mask_in_relight.py --guide guide.json --take-dir takes/01 --normal-dir relight/normal
                                 --base-dir relight/base --relight relight.json --out relight_done.json

What it is: every pixel of his take inside the passes' crop is multiplied, in linear light, by one smooth number
per pixel and channel, (the scene's light on his surface) / (his room's light on his surface). HIS OWN PIXELS ARE
MULTIPLIED. Nothing of him is generated, nothing is drawn and no model runs here. relight_take.py is the maths
and says where it comes from.

It reads two more pictures a take frame, made from his take by a separate tool (Beeble) and decoded by the worker
into the two folders, each f_####.png under the take's own frame numbers, at the crop's own size:

  --normal-dir   the NORMAL pass: which way each pixel of his surface faces
  --base-dir     the BASE COLOUR pass: his colours with the light taken out (read only for his room's light)

`relight.json` is what the worker wrote from the job's checked options and the claim:

  crop            {"x", "y"}: where the passes' crop sits in the take's frame, in pixels (its size is the passes' own)
  take_focal_px   the take lens's focal length, in pixels of the take's frame
  camera_frame    the guide frame whose camera stands for the take's camera
  self_shade      0 to 1: how much of the sun his own shade takes (an outline rule, not geometry)
  head_box        [x0, y0, x1, y1] in pixels of the take's frame, or null: then it is read off his matte
  look            ratio, face_level, saturation, bounce, rim, rim_px, and sky_colour, sun_colour, bounce_colour
                  as red, green, blue
  sun             {"elevation", "azimuth", "from"}: the set plan's own sun, in degrees

The sun and the world's up as the passes see them are COMPUTED here, never typed: the plan's sun (the rule
set_build.sun_direction uses), the guide's camera on `camera_frame` (guide_geometry.camera_track), and the turn
from the take's lens axis to the ray through the crop's middle (relight_take.view_vectors).

In order:
  1. his room's light is read once, off his head, on a few take frames (clipped highlights left out);
  2. the white hold and the exposure are set ONCE FOR THE CLIP on those frames, so his brightness cannot pump;
  3. on every take frame the guide shows: the ratio inside the crop, carried a little past his outline and
     faded to exactly 1; his take times the ratio; the frame written back with its matte byte for byte and
     every pixel outside the crop byte for byte;
  4. the proof, on every frame: the file read back from disk is the picture that was computed (0 levels), and
     on his solid pixels it is his take times the ratio worked out a second way (at most 1 level of rounding).

When his head holds too few usable pixels to read his room's light, NOTHING is changed: the record says so in
words and the job goes on with his take as it was decoded.

Writes `--out`, the record the composite puts in the report (relight), prints "MASKIN relight: ..." lines for
the job's log and one JSON line {"ok": true}. Anything else it cannot do stops it with one sentence on stderr.
"""
import argparse
import json
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

FRAME_PATTERN = "f_%04d.png"
VERSION = 1
SAMPLES = 5                   # how many take frames his room's light and the clip's two numbers are read on
SOLID = 250.0 / 255.0         # "his solid pixels": his matte at 250 of 255 and up
LOOK = ("ratio", "face_level", "saturation", "bounce", "rim", "rim_px")
COLOURS = ("sky_colour", "sun_colour", "bounce_colour")
WHAT = ("his own pixels were multiplied by a smooth light ratio measured from his take and the scene's sun: in linear light, each pixel of his take inside the passes' crop times "
        "(the scene's light on his surface) / (his room's light on his surface). Nothing of him was generated and nothing was drawn; no model ran in this job")
# The same sentences as maskIn.mjs MASK_IN_RELIGHT_LIMITS (maskIn.test.ts holds them together).
LIMITS = [
    "his own pixels are multiplied by a smooth ratio. The two passes it reads (normal and base colour) were made from his take by a separate tool before this job; this job runs no model.",
    "the scene's light is a model: an open sky, one sun from the set plan's direction and the lit ground's bounce. It does not read the plate: which side a generated plate is lit from is still checked by eye.",
    "his own shade is an outline rule, not geometry: a pixel of him loses the sun when his matte goes on toward the sun across the screen. Look at his lap, his hands and his shoulders.",
    "the take's camera is taken as the guide's camera on one frame, and the lens's axis as the middle of the take's frame.",
    "only his pixels inside the passes' crop are relit: a part of him outside it keeps the take's light.",
    "it is a draft step: a test until the owner judges it.",
]


def sun_direction(elevation, azimuth):
    """The way to the sun in the world, z up: set_build.sun_direction's rule (cos e cos a, cos e sin a, sin e)."""
    e, a = math.radians(float(elevation)), math.radians(float(azimuth))
    return (math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))


def sample_frames(take_frames):
    """The take frames his room's light and the clip's two numbers are read on: SAMPLES of the frames the guide
    shows, spread evenly, the first, the middle and the last among them. A short shot gives fewer."""
    unique = sorted(set(take_frames))
    return sorted({unique[(len(unique) - 1) * k // (SAMPLES - 1)] for k in range(SAMPLES)})


def read_request(path):
    """relight.json, held to its shape. The worker wrote it from checked options; it is checked again here."""
    with open(path) as fh:
        said = json.load(fh)
    if not isinstance(said, dict):
        raise ValueError("the relight's request is not a record")

    def number(value, what, low, high):
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < low or value > high:
            raise ValueError(f"the relight's {what} has to be a number from {low:g} to {high:g}")
        return float(value)

    crop = said.get("crop") or {}
    out = {
        "crop_x": int(number(crop.get("x"), "crop x", 0, 7680)),
        "crop_y": int(number(crop.get("y"), "crop y", 0, 7680)),
        "take_focal_px": number(said.get("take_focal_px"), "take_focal_px", 100, 200000),
        "camera_frame": int(number(said.get("camera_frame", 1), "camera_frame", 1, 480)),
        "self_shade": number(said.get("self_shade", 1), "self_shade", 0, 1),
        "head_box": None,
        "passes": said.get("passes") if isinstance(said.get("passes"), dict) else {},
    }
    box = said.get("head_box")
    if box is not None:
        if not isinstance(box, list) or len(box) != 4:
            raise ValueError("the relight's head box has to be x0, y0, x1, y1 in pixels of his take's picture")
        box = [int(number(v, "head box", 0, 7680)) for v in box]
        if box[2] <= box[0] or box[3] <= box[1]:
            raise ValueError("the relight's head box is empty: x1 has to be past x0 and y1 past y0")
        out["head_box"] = box
    look = said.get("look") or {}
    bounds = {"ratio": (1, 40), "face_level": (0.2, 2), "saturation": (0, 2), "bounce": (0, 1), "rim": (0, 4), "rim_px": (0.5, 40)}
    out["look"] = {name: number(look.get(name), name, *bounds[name]) for name in LOOK}
    for name in COLOURS:
        colour = look.get(name)
        if not isinstance(colour, list) or len(colour) != 3:
            raise ValueError(f"the relight's {name} has to be three numbers: red, green, blue")
        out["look"][name] = [number(v, name, 0.2, 2) for v in colour]
    sun = said.get("sun") or {}
    out["sun"] = {"elevation": number(sun.get("elevation"), "sun elevation", 0.5, 90), "azimuth": number(sun.get("azimuth"), "sun azimuth", -360, 720),
                  "from": str(sun.get("from") or "the guide's built set: its plan's sky.sun")[:200]}
    return out


def largest_step(ratio, solid):
    """The largest difference of the ratio between two neighbouring pixels that are both solid, on any channel."""
    import numpy as np

    most = 0.0
    for a, b, both in ((ratio[:, 1:], ratio[:, :-1], solid[:, 1:] & solid[:, :-1]), (ratio[1:], ratio[:-1], solid[1:] & solid[:-1])):
        if both.any():
            most = max(most, float(np.abs(a - b).max(axis=-1)[both].max()))
    return most


def run(args):
    import cv2
    import numpy as np

    import guide_geometry as GG
    import relight_take as R
    from mask_in_shapes import take_card_of, write_keeping_chunks

    started = time.time()
    with open(args.guide) as fh:
        guide = json.load(fh)
    asked = read_request(args.relight)
    frames = int(guide["frames"])
    person = take_card_of(guide)
    start, count = int(person["start_frame"]), int(person["count"])
    take_frames = [min(start + n, start + count - 1) for n in range(frames)]      # shot_guide.py build_card's pairing
    shown = sorted(set(take_frames))
    if asked["camera_frame"] > frames:
        raise ValueError(f"the relight names guide frame {asked['camera_frame']} for the take's camera and the guide has {frames} frames")

    def read_take(t):
        picture = cv2.imread(os.path.join(args.take_dir, FRAME_PATTERN % t), cv2.IMREAD_UNCHANGED)
        if picture is None or picture.ndim != 3 or picture.shape[2] != 4 or picture.dtype != np.uint8:
            raise ValueError(f"take frame {t} is not an 8-bit picture with a matte")
        return picture

    def read_pass(folder, t, what):
        picture = cv2.imread(os.path.join(folder, FRAME_PATTERN % t), cv2.IMREAD_COLOR)
        if picture is None or picture.dtype != np.uint8:
            raise ValueError(f"the {what} pass has no frame for take frame {t}: the two passes need the same frames as the take")
        return picture

    first = read_take(shown[0])
    height, width = first.shape[:2]
    crop_h, crop_w = read_pass(args.normal_dir, shown[0], "normal").shape[:2]
    x0, y0 = asked["crop_x"], asked["crop_y"]
    if x0 + crop_w > width or y0 + crop_h > height:
        raise ValueError(f"the passes are {crop_w} by {crop_h} and the crop starts at {x0}, {y0}: that reaches outside his take's picture ({width} by {height}). Give the crop's own corner (crop_x, crop_y) in pixels of the take")
    inside = (slice(y0, y0 + crop_h), slice(x0, x0 + crop_w))

    # the sun and the world's up as the passes see them: computed, never typed
    camera = GG.camera_track(guide)[asked["camera_frame"] - 1]
    sun_world = sun_direction(asked["sun"]["elevation"], asked["sun"]["azimuth"])
    up, sun = R.view_vectors(np.array(camera["rotation"], np.float64), sun_world, (x0 + crop_w / 2.0, y0 + crop_h / 2.0), (width, height), asked["take_focal_px"])
    where = R.sun_words(up, sun)
    sun_said = {
        "elevation": asked["sun"]["elevation"], "azimuth": asked["sun"]["azimuth"], "from": asked["sun"]["from"],
        "world": [round(float(v), 6) for v in sun_world], "view": [round(float(v), 6) for v in sun], "up_view": [round(float(v), 6) for v in up],
        "words": where,
        "computed_from": f"the set plan's sun, the guide's camera on guide frame {asked['camera_frame']} standing for the take's camera, and the turn to the view through the middle of the passes' crop: computed, not typed",
    }
    if float(sun @ up) <= 0:
        raise ValueError(f"the set plan's sun is at or under the horizon as the take's camera sees it ({where}); this light model needs it above")

    look = asked["look"]
    params = R.RelightParams(ratio=look["ratio"], bounce=look["bounce"], face_level=look["face_level"], rim=look["rim"], rim_px=look["rim_px"], self_shade=asked["self_shade"],
                             sky_colour=tuple(look["sky_colour"][::-1]), sun_colour=tuple(look["sun_colour"][::-1]), bounce_colour=tuple(look["bounce_colour"][::-1]))

    def pieces(t, take=None):
        """One take frame's crop: (the whole frame, his take's colour in the crop, its matte 0 to 1, the normals)."""
        picture = read_take(t) if take is None else take
        if picture.shape != (height, width, 4):
            raise ValueError(f"take frame {t} is not {width} by {height} like the first")
        normal = read_pass(args.normal_dir, t, "normal")
        if normal.shape[:2] != (crop_h, crop_w):
            raise ValueError(f"the normal pass's frame for take frame {t} is not {crop_w} by {crop_h} like the first")
        return picture, picture[inside][..., :3], R.matte_to_unit(picture[inside][..., 3]), R.decode_normals(normal)

    # 1 and 2: his room's light and the clip's two numbers, once, on a few frames
    sampled = sample_frames(take_frames)
    room_samples, clip_samples, boxes = [], [], []
    for t in sampled:
        _picture, colour, alpha, normals = pieces(t, first if t == shown[0] else None)
        base = read_pass(args.base_dir, t, "base colour")
        if base.shape[:2] != (crop_h, crop_w):
            raise ValueError(f"the base colour pass is {base.shape[1]} by {base.shape[0]} and the normal pass {crop_w} by {crop_h}: the two are one crop of his take")
        linear = R.srgb_to_linear(colour.astype(np.float32) / 255.0)
        if asked["head_box"] is not None:
            box = (asked["head_box"][0] - x0, asked["head_box"][1] - y0, asked["head_box"][2] - x0, asked["head_box"][3] - y0)
        else:
            box = R.head_box_from_matte(alpha)
        boxes.append(box)
        room_samples.append((linear, R.srgb_to_linear(base.astype(np.float32) / 255.0), normals, R.solid_core(alpha)))
        clip_samples.append((linear, normals, alpha))
    head_said = {
        "from": "given on this render" if asked["head_box"] is not None else "his matte",
        "rule": ("the box this render gave, in pixels of his take's picture" if asked["head_box"] is not None
                 else "read off his matte inside the crop on each sampled frame: the top fifth of the matte's height, and the columns the matte holds there"),
        "take_px": [[b[0] + x0, b[1] + y0, b[2] + x0, b[3] + y0] for b in boxes],
        "take_frames": sampled,
    }
    common = {
        "asked": True, "version": VERSION,
        "passes": {k: {"asset_id": (asked["passes"].get(k) or {}).get("asset_id"), "sha256": (asked["passes"].get(k) or {}).get("sha256")} for k in ("normal", "base_colour")},
        "take_size": [width, height], "crop": [x0, y0, crop_w, crop_h], "take_focal_px": asked["take_focal_px"], "camera_frame": asked["camera_frame"],
        "sun": sun_said, "head_box": head_said, "sampled_take_frames": sampled,
        "look": {**{k: look[k] for k in LOOK}, **{k: list(look[k]) for k in COLOURS}},
        "limits": LIMITS,
    }

    def finish(record, line):
        record["seconds"] = round(time.time() - started, 2)
        with open(args.out, "w") as fh:
            json.dump(record, fh, separators=(",", ":"))
            fh.write("\n")
        print(f"MASKIN relight: {line}", flush=True)
        print(json.dumps({"ok": True, "applied": record["applied"], "take_frames_written": record["take_frames_written"]}), flush=True)

    try:
        fit = R.fit_room_light(room_samples, boxes)
    except R.TooFewPixels as e:
        why = str(e)
        finish({**common, "applied": False, "reason": "too_few_pixels", "why": why,
                "what": f"a relight was asked for and was NOT run: {why} His take is laid with the light it was filmed in, and the job went on.",
                "take_frames_written": 0},
               f"asked for and NOT run: {why} His take is laid with the light it was filmed in")
        return
    constants = R.clip_constants(clip_samples, fit.room, up, sun, boxes, params)

    # 3 and 4: every take frame the guide shows, relit inside the crop, written back and proved
    low, high, total, pixels, step, step_frame = math.inf, -math.inf, 0.0, 0, 0.0, None
    written_levels, multiply_levels, proved, outside = 0, 0, 0, []
    stats = []
    for i, t in enumerate(shown):
        picture, colour, alpha, normals = pieces(t, first if t == shown[0] else None)
        ratio = R.relight_ratio(normals, alpha, fit.room, up, sun, constants, params)
        extended = R.extend_ratio(ratio, alpha)
        relit = R.apply_relight(np.ascontiguousarray(colour), extended.ratio, look["saturation"], extended.weight)
        out = picture.copy()
        out[inside][..., :3] = relit
        if not np.array_equal(out[..., 3], picture[..., 3]):
            raise ValueError(f"take frame {t}: the relight would have changed his matte, which it never does")
        matte_whole = picture[..., 3] > 127
        beyond = int(matte_whole.sum()) - int(matte_whole[inside].sum())
        if beyond:
            outside.append((beyond, t))
        if not np.array_equal(out, picture):
            write_keeping_chunks(os.path.join(args.take_dir, FRAME_PATTERN % t), out)
        # the proof: the file as it is on disk now
        back = read_take(t)
        written_levels = max(written_levels, int(np.abs(back.astype(np.int16) - out.astype(np.int16)).max()))
        solid = alpha >= SOLID
        if solid.any():
            light = R.srgb_to_linear(colour[solid].astype(np.float32) / 255.0).astype(np.float64) * extended.ratio[solid].astype(np.float64)
            if look["saturation"] != 1.0:
                bright = (light @ R.LUMA_BGR.astype(np.float64))[:, None]
                light = bright + look["saturation"] * (light - bright)
            light = np.clip(light, 0.0, 1.0)
            second = np.round(np.where(light <= 0.0031308, light * 12.92, 1.055 * np.power(light, 1 / 2.4) - 0.055) * 255.0)
            multiply_levels = max(multiply_levels, int(np.abs(back[inside][..., :3][solid].astype(np.float64) - second).max()))
            on = ratio[solid]
            low, high, total, pixels = min(low, float(on.min())), max(high, float(on.max())), total + float(on.astype(np.float64).sum()), pixels + on.size
            proved += int(solid.sum())
            here = largest_step(ratio, solid)
            if here > step:
                step, step_frame = here, t
        if t in sampled:
            box = boxes[sampled.index(t)]
            stats.append({"take_frame": t, **R.relight_stats(R.srgb_to_linear(colour.astype(np.float32) / 255.0), normals, alpha, ratio, up, sun, box, params)})
        if (i + 1) % 8 == 0 or i + 1 == len(shown):
            print(json.dumps({"progress": round((i + 1) / len(shown), 3), "words": f"his take's light brought to the scene's, take frame {i + 1} of {len(shown)}"}), flush=True)
    if written_levels != 0:
        raise ValueError(f"the relit frames read back from disk are not the frames that were computed (they differ by {written_levels} of 255 levels)")
    if multiply_levels > 1:
        raise ValueError(f"the relit frames are not his take times the ratio on his solid pixels (they differ by {multiply_levels} of 255 levels, and rounding gives at most 1)")
    if not pixels:
        raise ValueError("no pixel of his matte inside the passes' crop is solid on any frame, so there is nothing of him to relight. Check the crop's corner (crop_x, crop_y) and that the passes are of this take")

    rgb = lambda v: [round(float(x), 6) for x in list(v)[::-1]]           # B,G,R to red, green, blue
    worst_outside = max(outside, default=None)
    ratio_said = {"on": "his solid pixels (his matte at 250 of 255 and up) inside the crop, on every take frame the guide shows, all three channels",
                  "min": round(low, 4), "max": round(high, 4), "mean": round(total / pixels, 4),
                  "largest_step": round(step, 4), "largest_step_take_frame": step_frame,
                  "largest_step_what": "the most the ratio changes between two neighbouring solid pixels, on any channel: how smooth it is"}
    record = {
        **common, "applied": True,
        "what": WHAT + ".",
        "room": {"what": "his room's light by direction, read once off his head on the sampled frames: for each of red, green and blue, a level and how the light changes toward the right, up and toward the camera",
                 "light": [[round(float(v), 5) for v in row] for row in fit.room[::-1]],
                 "explained": rgb(fit.explained), "kept_px": [int(v) for v in fit.kept[::-1]],
                 "left_out": f"pixels whose base colour is under 0.02, pixels clipped in the take (at or over {R.ROOM_CLIPPED:g} of linear light) and, after one pass, pixels further than 2.5 standard deviations from the fit"},
        "constants": {"what": "the white hold and the exposure, set ONCE FOR THE CLIP (the middle value over the sampled frames), so his brightness cannot pump from frame to frame",
                      "white": rgb(constants.white), "exposure": round(float(constants.exposure), 6),
                      "frames": [{"take_frame": t, **{**f, "white": f["white"][::-1]}} for t, f in zip(sampled, constants.frames)]},
        "self_shade": {"strength": asked["self_shade"], "rule": "a pixel of him loses the sun when, stepping from it across the screen toward the sun, his matte goes on past a short gap for at least a run; soft at its edge; on the sun's part of the light only",
                       "limit": R.SELF_SHADE_LIMIT if asked["self_shade"] > 0 else R.KNOWN_LIMIT},
        "ratio": ratio_said,
        "stats": stats,
        "proof": {"what": "on every take frame the guide shows: the file read back from disk against the picture that was computed (written_levels, has to be 0), and on his solid pixels against his take times the ratio worked out a second way in double precision (multiply_levels, at most 1 of 255: rounding). His matte and every pixel outside the crop are the bytes that were decoded",
                  "written_levels": written_levels, "multiply_levels": multiply_levels, "pixels": proved, "take_frames": len(shown)},
        "outside_crop": {"what": "pixels of his matte (over alpha 0.5) that lie outside the passes' crop: they keep the take's light",
                         "take_frames": len(outside), "most_px": worst_outside[0] if worst_outside else 0, "most_take_frame": worst_outside[1] if worst_outside else None},
        "notes": list(constants.notes),
        "take_frames_written": len(shown),
    }
    finish(record, f"his own pixels multiplied by a smooth light ratio measured from his take and the scene's sun ({where}); nothing drawn. On his solid pixels the ratio runs from {ratio_said['min']:g} to {ratio_said['max']:g} "
                   f"(mean {ratio_said['mean']:g}); the largest step between neighbouring pixels is {ratio_said['largest_step']:g}. Proof: the written frames are the computed ones (0 levels) and his take times the ratio "
                   f"(within {multiply_levels} of 255, rounding) on {proved} solid pixels of {len(shown)} take frames. A test until the owner judges it")


def main():
    parser = argparse.ArgumentParser(prog="mask_in_relight.py")
    for name in ("guide", "take-dir", "normal-dir", "base-dir", "relight", "out"):
        parser.add_argument("--" + name, required=True)
    args = parser.parse_args()
    try:
        run(args)
    except (ValueError, KeyError, TypeError) as e:
        print(f"He was not masked in: his take's light was not brought to the scene's ({e}). Nothing was rendered. Queue the mask-in again when that is put right.", file=sys.stderr, flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
