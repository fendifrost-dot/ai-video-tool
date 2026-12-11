"""Hand-given shapes on his matte, laid once on the take frames a mask-in decoded (method "mask-in", step 0).

Run by the Studio worker (maskInJob.mjs) with its own Python (numpy and OpenCV), after his take and its matte are
decoded into RGBA frames (f_####.png, the take's frame numbers) and before anything reads them:

    python -I mask_in_shapes.py --guide guide.json --take-dir takes/01 --shapes shapes.json --out shapes_done.json

`shapes.json` is {"shapes": [...]}: the job's options.matte_shapes as maskIn.mjs maskInShapesOf checked them.
Each shape is {op: "cut" | "add", polygon: [[x, y], ...], feather, frames: [first, last] | null}, in pixels of his
take's own picture (x right, y down, 0 0 the top-left corner of its top-left pixel), frames counted in GUIDE
frames from 1 (null: the whole shot).

What it does, and nothing else:
  - each polygon is filled by the share of every take pixel it covers (4 x 4 samples a pixel, a sample in when
    its centre is inside, by the even-odd rule), then, with a
    feather over 0, blurred by a Gaussian of sigma feather / 2 cut at 2 x feather px. The shape is the same on
    every frame it names: it is NOT TRACKED;
  - a cut multiplies the matte by (1 - shape); an add takes the larger of the matte and the shape;
  - in the order given, on the matte as it came, on each take frame a guide frame in the shape's range shows;
  - only the alpha channel is written back. Every colour byte of his take stays as it was decoded, and a pixel
    the shape does not reach keeps its alpha byte as it was.

Why here and not later: the card pass, the outline finish, the proof's core, the stills and the shadow pass (its
caster's shape and his contact row) all read these frames. Changed once here, they all see one matte.

A take frame held over several guide frames (the take's last frame, when the take is shorter than the guide) is
one picture: a shape on any of those guide frames is on all of them, and the record says on which guide frames
outside the range that happens (held_beyond).

Writes `--out`, the record the composite puts in the report (matte.shapes), and prints one JSON line
{"ok": true}. A shape it cannot lay stops it with one sentence on stderr.
"""
import argparse
import json
import math
import os
import sys
import time

FRAME_PATTERN = "f_%04d.png"
SUPERSAMPLE = 4
HALF = 128                    # "over alpha 0.5" on an 8-bit matte: 128 and up
VERSION = 1
NOT_TRACKED = ("the shapes are not tracked: each is the same polygon, in pixels of his take's own picture, on every frame it names. It suits a thing that does not move in the take, "
               "such as a cushion or a floor line; a thing that moves, such as his ear, needs tracking, which this does not have")
RULE = ("each polygon is filled by the share of every take pixel it covers, then blurred by a Gaussian of sigma feather/2 cut at 2 x feather px; a cut multiplies the matte by (1 - shape), "
        "an add takes the larger of the matte and the shape; in the order given, on the matte as it came, on each frame the shape names, before the card pass")


def feather_reach(feather):
    """How far past its outline a shape's blur reaches, in take pixels."""
    return int(math.ceil(2.0 * float(feather))) if feather > 0 else 0


def fill(polygon, width, height):
    """The polygon filled on a canvas `width` by `height`: a sample is in when its centre is inside (even-odd rule; a
    centre exactly on a left or top edge is in, on a right or bottom edge out, so a square on the grid fills exactly its
    own samples). Coordinates are in samples, 0 0 the top-left corner of the top-left sample."""
    import numpy as np

    pts = np.asarray(polygon, np.float64)
    x0, y0 = pts[:, 0], pts[:, 1]
    x1, y1 = np.roll(x0, -1), np.roll(y0, -1)
    canvas = np.zeros((height, width), np.uint8)
    top = max(0, int(math.floor(float(y0.min()) - 0.5)))
    bottom = min(height - 1, int(math.ceil(float(y0.max()) - 0.5)))
    for row in range(top, bottom + 1):
        y = row + 0.5
        crossing = ((y0 <= y) & (y1 > y)) | ((y1 <= y) & (y0 > y))
        if not crossing.any():
            continue
        xs = np.sort(x0[crossing] + (y - y0[crossing]) * (x1[crossing] - x0[crossing]) / (y1[crossing] - y0[crossing]))
        for a, b in zip(xs[0::2], xs[1::2]):
            first, last = max(0, int(math.ceil(a - 0.5))), min(width, int(math.ceil(b - 0.5)))
            if last > first:
                canvas[row, first:last] = 1
    return canvas


def shape_mask(polygon, feather, width, height):
    """The shape on his take's picture: a float64 array (height, width) from 0 to 1. Each pixel holds the share of it
    the polygon covers (16 samples a pixel), then, with a feather over 0, a Gaussian blur of sigma feather / 2 cut at
    2 x feather px."""
    import cv2
    import numpy as np

    pad = feather_reach(feather) + 1
    w, h = width + 2 * pad, height + 2 * pad
    points = (np.asarray(polygon, np.float64) + pad) * SUPERSAMPLE
    canvas = fill(points, w * SUPERSAMPLE, h * SUPERSAMPLE)
    cover = canvas.reshape(h, SUPERSAMPLE, w, SUPERSAMPLE).mean(axis=(1, 3), dtype=np.float64)
    if feather > 0:
        reach = feather_reach(feather)
        cover = cv2.GaussianBlur(cover, (2 * reach + 1, 2 * reach + 1), float(feather) / 2.0, borderType=cv2.BORDER_CONSTANT)
    return np.clip(cover[pad:pad + height, pad:pad + width], 0.0, 1.0)


def lay(alpha, shape, op):
    """One shape on an 8-bit matte. Only the pixels the shape reaches are written; the rest keep their byte."""
    import numpy as np

    out = alpha.copy()
    where = shape > 0
    if not where.any():
        return out
    a = alpha[where].astype(np.float64) / 255.0
    s = shape[where]
    new = a * (1.0 - s) if op == "cut" else np.maximum(a, s)
    out[where] = np.clip(np.rint(new * 255.0), 0, 255).astype(np.uint8)
    return out


PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def png_chunks(data):
    """A PNG's chunks as (type, whole chunk bytes)."""
    import struct

    if not data.startswith(PNG_SIGNATURE):
        raise ValueError("a take frame is not a PNG file")
    out, i = [], len(PNG_SIGNATURE)
    while i < len(data):
        (n,) = struct.unpack(">I", data[i:i + 4])
        out.append((data[i + 4:i + 8], data[i:i + 12 + n]))
        i += 12 + n
    return out


def write_keeping_chunks(path, picture):
    """Write the frame back with its new matte, keeping every other chunk of the decoded file as it was (its colour
    tags among them: cICP, cHRM, gAMA), so what reads it next reads the same colour as before. Only the picture data
    (IDAT) is new, from the same 8-bit RGBA layout (the IHDR has to come out identical)."""
    import cv2

    with open(path, "rb") as fh:
        old = png_chunks(fh.read())
    ok, encoded = cv2.imencode(".png", picture)
    if not ok:
        raise ValueError(f"{os.path.basename(path)} could not be encoded again")
    new = png_chunks(encoded.tobytes())
    head_old = [c for t, c in old if t == b"IHDR"]
    head_new = [c for t, c in new if t == b"IHDR"]
    if len(head_old) != 1 or head_old != head_new:
        raise ValueError(f"{os.path.basename(path)} is not an 8-bit RGBA PNG of the layout this step writes")
    data = b"".join(c for t, c in new if t == b"IDAT")
    out, placed = [PNG_SIGNATURE], False
    for t, c in old:
        if t == b"IDAT":
            if not placed:
                out.append(data)
                placed = True
            continue
        out.append(c)
    tmp = path + ".shapes.tmp"
    with open(tmp, "wb") as fh:
        fh.write(b"".join(out))
    os.replace(tmp, path)


def take_card_of(guide):
    cards = [p for p in guide.get("people") or [] if isinstance(p, dict) and p.get("kind") == "take_card"]
    if len(cards) != 1:
        raise ValueError(f"a mask-in lays one take card and this guide has {len(cards)}")
    return cards[0]


def ranges_of(numbers):
    out = []
    for n in sorted(numbers):
        if out and n == out[-1][1] + 1:
            out[-1][1] = n
        else:
            out.append([n, n])
    return out


def run(args):
    import cv2
    import numpy as np

    started = time.time()
    with open(args.guide) as fh:
        guide = json.load(fh)
    with open(args.shapes) as fh:
        shapes = json.load(fh).get("shapes")
    if not isinstance(shapes, list) or not shapes:
        raise ValueError("no shape was handed to this step")
    frames = int(guide["frames"])
    person = take_card_of(guide)
    start, count = int(person["start_frame"]), int(person["count"])
    take_frames = [min(start + n, start + count - 1) for n in range(frames)]      # shot_guide.py build_card's pairing
    shown_on = {}
    for g, t in enumerate(take_frames, start=1):
        shown_on.setdefault(t, []).append(g)

    first = cv2.imread(os.path.join(args.take_dir, FRAME_PATTERN % take_frames[0]), cv2.IMREAD_UNCHANGED)
    if first is None or first.ndim != 3 or first.shape[2] != 4 or first.dtype != np.uint8:
        raise ValueError(f"take frame {take_frames[0]} is not an 8-bit picture with a matte")
    height, width = first.shape[:2]

    plans = []
    for i, shape in enumerate(shapes, start=1):
        op, polygon, feather, given = shape.get("op"), shape.get("polygon"), float(shape.get("feather", 1)), shape.get("frames")
        if op not in ("cut", "add"):
            raise ValueError(f"shape {i} is neither a cut nor an add")
        if not isinstance(polygon, list) or len(polygon) < 3:
            raise ValueError(f"shape {i} has fewer than three points")
        for x, y in polygon:
            if not (math.isfinite(x) and math.isfinite(y)) or x < -width or x > 2 * width or y < -height or y > 2 * height:
                raise ValueError(f"shape {i} has a point ({x:g}, {y:g}) more than one picture's size outside his take's picture ({width} by {height})")
        if not (0 <= feather <= 8):
            raise ValueError(f"shape {i} has a feather of {feather:g}; it runs from 0 to 8 px")
        span = [1, frames] if given is None else [int(given[0]), int(given[1])]
        if span[0] < 1 or span[1] > frames or span[0] > span[1]:
            raise ValueError(f"shape {i} names guide frames {span[0]} to {span[1]} and the shot has {frames}")
        on_take = sorted({take_frames[g - 1] for g in range(span[0], span[1] + 1)})
        beyond = sorted(g for t in on_take for g in shown_on[t] if not span[0] <= g <= span[1])
        plans.append({"op": op, "polygon": [[x, y] for x, y in polygon], "feather": feather, "frames": span, "whole_shot": given is None,
                      "mask": shape_mask(polygon, feather, width, height), "take": set(on_take), "beyond": beyond, "counts": {}})

    edited = 0
    for t in sorted(shown_on):
        if not any(t in p["take"] for p in plans):
            continue
        path = os.path.join(args.take_dir, FRAME_PATTERN % t)
        picture = cv2.imread(path, cv2.IMREAD_UNCHANGED)
        if picture is None or picture.shape != (height, width, 4) or picture.dtype != np.uint8:
            raise ValueError(f"take frame {t} is not an 8-bit {width} by {height} picture with a matte")
        alpha = picture[:, :, 3].copy()
        for p in plans:
            if t not in p["take"]:
                continue
            after = lay(alpha, p["mask"], p["op"])
            p["counts"][t] = {"over_half_before": int((alpha >= HALF).sum()), "over_half_after": int((after >= HALF).sum()), "changed": int((after != alpha).sum())}
            alpha = after
        if not np.array_equal(alpha, picture[:, :, 3]):
            picture[:, :, 3] = alpha
            write_keeping_chunks(path, picture)
            edited += 1

    said = []
    for i, p in enumerate(plans, start=1):
        a, b = p["frames"]
        middle = (a + b) // 2
        at = {}
        for label, g in (("first", a), ("middle", middle), ("last", b)):
            c = p["counts"][take_frames[g - 1]]
            at[label] = {"frame": g, "take_frame": take_frames[g - 1], **c}
        per_guide = [(p["counts"][take_frames[g - 1]]["changed"], g) for g in range(a, b + 1)]
        most_px = max(v for v, _g in per_guide)
        most_frame = min(g for v, g in per_guide if v == most_px)
        said.append({
            "op": p["op"], "polygon": p["polygon"], "feather": p["feather"], "frames": [a, b], "whole_shot": p["whole_shot"],
            "take_frames": [min(p["take"]), max(p["take"])],
            "held_beyond": ranges_of(p["beyond"]),
            "reach_px": feather_reach(p["feather"]),
            "covers_px": int((p["mask"] > 0).sum()),
            "at": at,
            "changed_most": {"frame": most_frame, "px": most_px},
            "changed_frames": sum(1 for v, _g in per_guide if v > 0),
            "none_changed": most_px == 0,
        })
    record = {
        "applied": True,
        "version": VERSION,
        "what": "hand-given shapes laid on his matte, in the order given, before the card pass: every step after it reads the matte as the shapes leave it. His take's colour pixels are not changed, only its matte; an add shows what the take has there, which can be his room, and where this report says the matte as it came it means the matte as the shapes left it.",
        "not_tracked": NOT_TRACKED,
        "rule": RULE,
        "counted_over": "pixels whose matte is over alpha 0.5 (128 of 255 and up), before and after that one shape; changed: pixels whose matte byte that shape changed",
        "take_size": [width, height],
        "shapes": said,
        "take_frames_written": edited,
        "seconds": round(time.time() - started, 2),
    }
    with open(args.out, "w") as fh:
        json.dump(record, fh, separators=(",", ":"))
        fh.write("\n")
    print(json.dumps({"ok": True, "shapes": len(said), "take_frames_written": edited}), flush=True)


def main():
    parser = argparse.ArgumentParser(prog="mask_in_shapes.py")
    for name in ("guide", "take-dir", "shapes", "out"):
        parser.add_argument("--" + name, required=True)
    args = parser.parse_args()
    try:
        run(args)
    except (ValueError, KeyError, TypeError) as e:
        print(f"He was not masked in: the shapes on his matte were not laid ({e}). Nothing was rendered. Queue the mask-in again when that is put right.", file=sys.stderr, flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
