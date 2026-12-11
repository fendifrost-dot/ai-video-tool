"""His take card laid over the plate, the proof printed, his outline finished (method "mask-in", second half).

Run by the worker and by nothing else, with the worker's Python (numpy, OpenCV), after mask_in.py:

  python -I mask_in_comp.py --card <card pass> --plate <plate frames> --conform conform.json
         --settings '<json>' --out <job folder> [--inputs inputs.json] [--ffmpeg ffmpeg]

  --card     mask_in.py's folder: f_####.png (16-bit RGBA, straight alpha, one a guide frame) and card.json
  --plate    the plate's frames at the guide's size, f_####.png, each named for its PLATE frame (the worker
             decoded them with one ffmpeg command, allowlist.mjs plateDecodeCommand)
  --conform  which plate frame each guide frame shows, and what was done to the plate to get there
             (maskIn.mjs plateConform): this script follows it and decides nothing about time itself
  --settings the outline finish, every number given (maskIn.mjs MASK_IN_FINISH)

What it is: his real take, on one flat card, over a plate. His pixels are laid, not redrawn. It reads only
while the camera stays near the card's front; it is not a 3D figure.

What it does on every guide frame, in order:

  1. composite: card over plate, straight alpha from his matte (out = plate x (1 - a) + card x a);
  2. THE PROOF: inside the solid core of his matte (alpha exactly 1, then eroded CORE_ERODE_PX pixels) the
     composite must equal his card to the last 8-bit level. The most it differs is printed and has to be 0;
     any other number stops the job and nothing is written. So inside the core his pixels are his card's;
  3. the outline finish, the chain's own (scripts/edit/blender/comp_scene.py, docs/videos/meditate/build/
     08_FINISH.md): his outline takes the colour of his body just inside it (edge colour from inside), then
     a light wrap of the blurred plate on his edge band. Each is off at 0. The most these change inside the
     core is measured and reported, by name;
  4. after every frame is written: ONE film grain, last, over the whole frame (film_grain.py, unchanged),
     with the vignette when one is asked for. Off at 0.

NOTHING HERE WORKS ON THE MATTE ACROSS TIME, and nothing chokes, medians, holds, freezes or re-keys it
(docs/PROBLEM_INDEX.md, "Never"). The matte is used as it came. `edge_tween` is taken and reported and
applies nothing: the chain's outline blend works across a HELD picture toward the next one, and a card shows
a new take frame on every guide frame, so there is no hold to blend across. The report says so.

No model, no upscaler. The plate was resampled once by the worker's decode (the conform says with which
filter); this script resamples nothing.

TWO KINDS OF LENGTH, each said in the report with the number used here beside the number given:

  - a length on HIM (edge_colour) is in pixels of his take, since the soft edge of a matte is so many
    pixels of the take wide. The chain ran at 4K with his take near its own size, so its 3.0 was about 3
    pixels of his take. On each frame it is multiplied by how many pixels of this frame one pixel of his
    take covers (take_px_scale), so the remedy keeps its reach on him when the camera pushes in. The edge
    band of the wrap follows his size on screen the same way, as comp_scene.py's does;
  - a length on THE FRAME (the grain's clump size, the blur of the plate that wraps onto his edge) is in
    pixels of a frame 3840 high, as the chain measured it, and is scaled by this frame's height over 3840.

Writes into --out: frames/f_####.png (8-bit RGB, after the outline finish, before the grain), the three
stills and still_head_closest.png (the same pictures: before the grain and before any encode),
finished.mp4 when a grain or a vignette is on (the frames with the grain, silent), and report.json.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import time

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
GRAIN = os.path.join(HERE, "film_grain.py")
REPORT_VERSION = 1
FPS = 24
FRAME_PATTERN = "f_%04d.png"
FULL_HEIGHT = 3840.0         # the chain's pixel lengths are measured on a frame this high
CORE_ERODE_PX = 3            # the solid core: alpha exactly 1, eroded this many pixels of this frame
BODY = 0.98                  # comp_scene.py's own line between his body and his soft edge
WIDE_BLUR_PX = 30.0          # comp_scene.py: the plate blurred this wide (at 3840 high) is what wraps onto his edge
NOT_SOLID_WARN = 0.02        # past this share of his body under alpha 1, the report warns
CROP_MARGIN = 0.5            # the head crop: this share of the head's box added on every side
CROP_MIN = 64
STILLS = ("first", "middle", "last")
HEAD_STILL = "still_head_closest.png"
SETTINGS = {                 # name: (least, most). The chain's numbers are maskIn.mjs MASK_IN_FINISH; none is a default here
    "edge_colour": (0.0, 12.0),
    "edge_tween": (0.0, 24.0),
    "wrap": (0.0, 0.15),
    "grain": (0.0, 8.0),
    "grain_size": (0.3, 3.0),
    "vignette": (0.0, 0.6),
}
LIMITS = [
    "one flat view of the take: it reads only while the camera stays near the card's front. It is not a 3D figure.",
    "nothing of the set is drawn in front of him: where the plate has something in front of where his card stands, he is laid over it.",
    "his take is laid as its asset holds it: this job does not relight or grade him to the plate.",
]


def say(progress, words):
    print(f"PROGRESS {max(0.0, min(1.0, progress)):.3f} {words}", flush=True)


def blur(x, sigma):
    return cv2.GaussianBlur(x, (0, 0), sigma) if sigma > 0.05 else x


def to8(x):
    """A picture of numbers from 0 to 1 as the 8-bit picture that is written."""
    return (np.clip(x, 0.0, 1.0) * 255.0).round().astype(np.uint8)


def px_here(px_at_full, height):
    """A length measured on a frame 3840 pixels high, as pixels of a frame `height` high."""
    return float(px_at_full) * float(height) / FULL_HEIGHT


def read_settings(text):
    try:
        s = json.loads(text)
    except ValueError as e:
        raise ValueError("the finish settings are not JSON") from e
    if not isinstance(s, dict):
        raise ValueError("the finish settings are not a record")
    unknown = sorted(k for k in s if k not in SETTINGS)
    if unknown:
        raise ValueError("the finish has no setting called " + ", ".join(unknown))
    missing = [k for k in SETTINGS if k not in s]
    if missing:
        raise ValueError("the finish is missing: " + ", ".join(missing))
    for name, (low, high) in SETTINGS.items():
        v = s[name]
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not np.isfinite(v) or v < low or v > high:
            raise ValueError(f"{name} must be a number from {low:g} to {high:g}")
    return {k: float(s[k]) for k in SETTINGS}


def read_card(path):
    """One card frame: (colour 0..1, alpha 0..1, solid) with solid true where the alpha is exactly 1."""
    image = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if image is None or image.ndim != 3 or image.shape[2] != 4 or image.dtype not in (np.uint8, np.uint16):
        raise ValueError(f"his card's frame {os.path.basename(path)} is not an RGBA picture")
    top = 65535 if image.dtype == np.uint16 else 255
    alpha = image[..., 3]
    return image[..., 2::-1].astype(np.float32) / top, alpha.astype(np.float32) / top, alpha == top


def read_plate(path, width, height):
    image = cv2.imread(path, cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError(f"the plate's frame {os.path.basename(path)} could not be read")
    if image.shape[:2] != (height, width):
        raise ValueError(f"the plate's frame {os.path.basename(path)} is {image.shape[1]} by {image.shape[0]} and the guide is {width} by {height}")
    return image[..., ::-1].astype(np.float32) / 255.0


def over(colour, alpha, plate):
    """Straight alpha: the card's colour over the plate."""
    a = alpha[..., None]
    return plate * (1.0 - a) + colour * a


def core_of(solid, erode_px=CORE_ERODE_PX):
    """The solid core of his matte: alpha exactly 1, eroded `erode_px` pixels. A boolean picture."""
    if erode_px <= 0:
        return solid.copy()
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * erode_px + 1, 2 * erode_px + 1))
    return cv2.erode(solid.astype(np.uint8), kernel, borderType=cv2.BORDER_CONSTANT, borderValue=0) > 0


def most_apart(a, b, where):
    """The most two pictures of 0..1 differ where `where` is true, in 8-bit levels of the written picture."""
    if not where.any():
        return 0
    return int(np.abs(to8(a)[where].astype(np.int16) - to8(b)[where].astype(np.int16)).max())


def edge_colour(colour, alpha, sigma):
    """comp_scene.py's edge colour from inside: his soft edge takes the colour of his body just inside it.
    The take's own background is left in the soft edge of a matte; this keeps the edge's shape (its alpha)
    and not that colour. Only pixels at or under BODY alpha change, and only next to his body."""
    if sigma <= 0.05:
        return colour, 0
    body = (alpha > BODY).astype(np.float32)
    near = blur(body, sigma)
    fill = blur(colour * body[..., None], sigma) / np.maximum(near, 1e-4)[..., None]
    use = (alpha <= BODY) & (near > 1e-3)
    return np.where(use[..., None], fill, colour).astype(np.float32), int((use & (alpha > 0)).sum())


def edge_band(alpha, scale):
    """comp_scene.py's edge band: where the wrap goes. `scale` is his size on screen, pixels of this frame
    to one pixel of the take, so the band keeps its width on him at any framing."""
    r = max(1, int(round(4 * scale)))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    inner = blur(cv2.erode(alpha, kernel), max(0.6, 5 * scale))
    return blur(np.clip(alpha - inner, 0, 1), 0.6) * alpha


def wrap_onto(picture, him, plate, band, share, wide_sigma):
    """comp_scene.py's light wrap: `share` of the blurred plate screened onto his colour, on the edge band."""
    wide = blur(plate, wide_sigma)
    wrapped = him * (1 - share) + (1 - (1 - him) * (1 - wide)) * share
    return picture * (1 - band[..., None]) + wrapped * band[..., None]


def box_of(mask):
    """[x0, y0, x1, y1] of a boolean picture, x1 and y1 one past the last pixel; None when it is empty."""
    rows, cols = np.flatnonzero(mask.any(axis=1)), np.flatnonzero(mask.any(axis=0))
    if len(rows) == 0:
        return None
    return [int(cols[0]), int(rows[0]), int(cols[-1]) + 1, int(rows[-1]) + 1]


def ranges_of(frames):
    out = []
    for f in frames:
        if out and f == out[-1][1] + 1:
            out[-1][1] = f
        else:
            out.append([f, f])
    return out


def crop_box(head, matte_box, width, height):
    """The head crop's box in the frame: the head's own box with CROP_MARGIN of it on every side. With no
    head measured it is the top third of his matte's box. Returns ([x0, y0, x1, y1], where it came from)."""
    if head is not None:
        x0, y0, x1, y1 = head
        source = "the head's box from the take's matte, put through the camera"
    else:
        x0, y0, x1, y1 = matte_box[0], matte_box[1], matte_box[2], matte_box[1] + (matte_box[3] - matte_box[1]) / 3.0
        source = "the top third of his matte's box: no head was measured on that frame"
    mx, my = max(CROP_MIN / 2.0, CROP_MARGIN * (x1 - x0)), max(CROP_MIN / 2.0, CROP_MARGIN * (y1 - y0))
    box = [int(max(0, np.floor(x0 - mx))), int(max(0, np.floor(y0 - my))), int(min(width, np.ceil(x1 + mx))), int(min(height, np.ceil(y1 + my)))]
    if box[2] - box[0] < 2 or box[3] - box[1] < 2:
        box = [0, 0, width, height]
        source = "the whole frame: the head's box is outside it"
    return box, source


def closest_frame(faces, scales, present):
    """The guide frame where he is largest: his face widest, or with no face measured the take's pixels
    largest. Only frames where his matte is in the picture count. Returns (frame, why)."""
    best, why = None, None
    for values, words in ((faces, "his face is widest"), (scales, "the take's pixels are largest: no face was measured")):
        rows = [(v, -n) for n, v in enumerate(values, start=1) if v is not None and n in present]
        if rows:
            best, why = -max(rows)[1], words
            break
    if best is None:
        best, why = min(present), "the first frame he is in: nothing was measured"
    return best, why


def read_json(path, what):
    try:
        with open(path) as fh:
            return json.load(fh)
    except (OSError, ValueError) as e:
        raise ValueError(f"{what} could not be read ({type(e).__name__})") from e


def count_pictures(path):
    cap = cv2.VideoCapture(path)
    n = 0
    while cap.grab():
        n += 1
    cap.release()
    return n


def grain_pass(frames_dir, out_dir, frames, settings, height, ffmpeg):
    """ONE grain, last, over the whole frame: film_grain.py as it is. The frames reach it through a file that
    loses nothing (FFV1), so the grained file is the only encode his pixels meet. Returns what was run."""
    lossless, done = os.path.join(out_dir, "comp.mkv"), os.path.join(out_dir, "finished.mp4")
    size = px_here(settings["grain_size"], height)
    env = dict(os.environ)
    if os.path.isabs(ffmpeg):
        env["PATH"] = os.path.dirname(ffmpeg) + os.pathsep + env.get("PATH", "")
    quiet = [ffmpeg, "-hide_banner", "-nostdin", "-v", "error", "-y"]
    subprocess.run(quiet + ["-framerate", str(FPS), "-start_number", "1", "-i", os.path.join(frames_dir, FRAME_PATTERN), "-an", "-c:v", "ffv1", "-pix_fmt", "bgr0", lossless], check=True, env=env)
    ran = subprocess.run([sys.executable, "-I", GRAIN, lossless, done, "--strength", f"{settings['grain']:g}", "--size", f"{size:.4f}", "--vignette", f"{settings['vignette']:g}"],
                         check=True, env=env, capture_output=True, text=True)
    os.remove(lossless)
    if not os.path.exists(done) or os.path.getsize(done) < 1000:
        raise ValueError("the grain step wrote no file")
    got = count_pictures(done)
    if got != frames:
        raise ValueError(f"the grained file has {got} pictures and the guide has {frames}")
    return {"file": "finished.mp4", "by": "film_grain.py, unchanged: a new random field on every frame, strongest in the mid-tones, over the whole frame",
            "strength": settings["grain"], "size_px_at_3840": settings["grain_size"], "size_px_here": round(size, 4), "vignette": settings["vignette"],
            "through": "a lossless FFV1 file, so the grained file is the one encode", "said": (ran.stdout or "").strip().splitlines()[:1]}


def run(args):
    started = time.time()
    settings = read_settings(args.settings)
    card_report = read_json(os.path.join(args.card, "card.json"), "the card pass's record")
    conform = read_json(args.conform, "the plate's conform")
    inputs = read_json(args.inputs, "the record of the inputs") if args.inputs else None
    if card_report.get("rendered") is not True or card_report.get("pass") != "card":
        raise ValueError("the card pass was not rendered")
    frames, width, height = int(card_report["frames"]), int(card_report["width"]), int(card_report["height"])
    person = card_report["person"]
    shown = conform.get("frames")
    if not isinstance(shown, list) or len(shown) != frames or not all(isinstance(v, int) and not isinstance(v, bool) and v >= 1 for v in shown):
        raise ValueError(f"the plate's conform does not give a plate frame for each of the guide's {frames} frames")
    if conform.get("width") != width or conform.get("height") != height:
        raise ValueError("the plate's conform is for another frame size than the card pass")
    for n in range(1, frames + 1):
        if not os.path.isfile(os.path.join(args.card, FRAME_PATTERN % n)):
            raise ValueError(f"his card's frame {n} is missing")
    for number in sorted(set(shown)):
        if not os.path.isfile(os.path.join(args.plate, FRAME_PATTERN % number)):
            raise ValueError(f"the plate's frame {number} was not decoded")
    frames_dir = os.path.join(args.out, "frames")
    os.makedirs(frames_dir, exist_ok=True)

    wide_here = px_here(WIDE_BLUR_PX, height)
    ec_px = []
    scales, faces = person["take_px_scale"], person["face"]["px"]
    boxes, solid_share, core_px, edge_px = [], [], [], []
    proof = {"levels": 0, "frame": None, "pixels": 0}
    body_apart = {"levels": 0, "frame": None}
    finish_apart = {"levels": 0, "frame": None}
    no_core = []
    for n in range(1, frames + 1):
        colour, alpha, solid = read_card(os.path.join(args.card, FRAME_PATTERN % n))
        if alpha.shape != (height, width):
            raise ValueError(f"his card's frame {n} is {alpha.shape[1]} by {alpha.shape[0]} and the guide is {width} by {height}")
        plate = read_plate(os.path.join(args.plate, FRAME_PATTERN % shown[n - 1]), width, height)
        core = core_of(solid)
        body = alpha >= BODY
        # 1 and 2: the plain composite, and the proof on it, before anything touches his outline
        plain = over(colour, alpha, plate)
        apart = most_apart(plain, colour, core)
        count = int(core.sum())
        proof["pixels"] += count
        if apart > proof["levels"]:
            proof["levels"], proof["frame"] = apart, n
        if apart != 0:
            raise ValueError(f"on frame {n} the composite differs from his card by {apart} of 255 levels inside the solid core of his matte. It has to be 0: his pixels there are his card's own. Nothing was written")
        through = most_apart(plain, colour, body)
        if through > body_apart["levels"]:
            body_apart["levels"], body_apart["frame"] = through, n
        present = bool((alpha >= 0.5).any())
        if present and count == 0:
            no_core.append(n)
        # 3: the outline finish
        scale = scales[n - 1]
        ec_here = 0.0 if scale is None else settings["edge_colour"] * float(scale)
        ec_px.append(round(ec_here, 4))
        him, changed = edge_colour(colour, alpha, ec_here)
        picture = over(him, alpha, plate)
        if settings["wrap"] > 0 and scale is not None:
            picture = wrap_onto(picture, him, plate, edge_band(alpha, float(scale)), settings["wrap"], wide_here)
        moved = most_apart(picture, colour, core)
        if moved > finish_apart["levels"]:
            finish_apart["levels"], finish_apart["frame"] = moved, n
        if not cv2.imwrite(os.path.join(frames_dir, FRAME_PATTERN % n), cv2.cvtColor(to8(picture), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_PNG_COMPRESSION, 3]):
            raise ValueError(f"frame {n} could not be written")
        boxes.append(box_of(alpha >= 0.5))
        body_count = int(body.sum())
        solid_share.append(None if body_count == 0 else round(float(solid.sum()) / body_count, 5))
        core_px.append(count)
        edge_px.append(changed)
        say(0.9 * n / frames, f"him over the plate, frame {n} of {frames}")

    present = [n for n in range(1, frames + 1) if boxes[n - 1] is not None]
    if not present:
        raise ValueError(f"his card is in the picture on none of the guide's {frames} frames: there is nobody to mask in. Check where the guide's camera looks and where the card stands")
    if proof["pixels"] == 0:
        raise ValueError("his matte is solid nowhere (no pixel of it is alpha 1 with 3 pixels of alpha 1 round it), so there is no core to prove his pixels on. Check the matte asset is the take's matte, white where he is")
    print(f"MASKIN proof: inside the solid core of his matte (alpha 1, eroded {CORE_ERODE_PX} px) the composite differs from his card by at most {proof['levels']} of 255 levels: "
          f"{proof['pixels']} pixels checked over {frames} frames, before the outline finish", flush=True)

    # the stills: the frames as written, before the grain and before any encode
    stills = []
    for label, n in zip(STILLS, (1, (frames + 1) // 2, frames)):
        name = f"still_{label}.png"
        shutil.copyfile(os.path.join(frames_dir, FRAME_PATTERN % n), os.path.join(args.out, name))
        stills.append({"label": label, "frame": n, "file": name})
    # his head at the closest frame, cut out as it is (no resize), so the ear and the edge can be judged on the plate
    near, why = closest_frame(faces, scales, set(present))
    box, box_from = crop_box(person["head_px"][near - 1], boxes[near - 1], width, height)
    frame = cv2.imread(os.path.join(frames_dir, FRAME_PATTERN % near), cv2.IMREAD_COLOR)
    if not cv2.imwrite(os.path.join(args.out, HEAD_STILL), frame[box[1]:box[3], box[0]:box[2]]):
        raise ValueError("the head still could not be written")
    head_still = {"file": HEAD_STILL, "frame": near, "why_this_frame": why, "box_px": box, "box_from": box_from, "width": box[2] - box[0], "height": box[3] - box[1],
                  "face_px": faces[near - 1], "take_px_scale": scales[near - 1], "resized": False}

    # 4: one grain, last
    grain = None
    if settings["grain"] > 0 or settings["vignette"] > 0:
        say(0.92, "the film grain, once, over the whole frame")
        grain = grain_pass(frames_dir, args.out, frames, settings, height, args.ffmpeg)
        print(f"MASKIN grain: film_grain.py once, last: strength {settings['grain']:g}, clump size {grain['size_px_here']:g} px here ({settings['grain_size']:g} at 3840 high), vignette {settings['vignette']:g}", flush=True)

    measured = [v for v in solid_share if v is not None]
    thin = [n for n, v in enumerate(solid_share, start=1) if v is not None and 1.0 - v > NOT_SOLID_WARN]
    angles = person["angle"]["degrees"]
    warn_past = float(person["angle"]["warn_past"])
    side = [n for n, a in enumerate(angles, start=1) if warn_past < a <= 90.0]
    behind = [n for n, a in enumerate(angles, start=1) if a > 90.0]
    absent = [n for n in range(1, frames + 1) if boxes[n - 1] is None]
    held = person["take"].get("held_frames") or []
    warnings = []
    if side or behind:
        warnings.append(f"the camera is more than {warn_past:g} degrees off the front of his card on {len(side) + len(behind)} of {frames} frames (most {max(angles):.1f})"
                        + (f", and behind it on {len(behind)}" if behind else "") + ". A card is one flat view of the take: from the side it thins, and from behind it is mirrored.")
    if absent:
        warnings.append(f"his card is not in the picture on {len(absent)} of {frames} frames.")
    if thin:
        warnings.append(f"his matte is not fully solid inside him on {len(thin)} of {frames} frames (at the least {min(measured) * 100:.1f}% of his body is alpha 1). The plate shows through his body there by up to "
                        f"{body_apart['levels']} of 255 levels. The matte was used as it came: nothing was choked, filled or re-keyed.")
    if no_core:
        warnings.append(f"on {len(no_core)} of {frames} frames his matte has no solid core, so the proof had nothing to check on those frames.")
    if held:
        warnings.append(f"the take has {person['take']['count']} frames and the guide {frames}: its last frame is held for {sum(b - a + 1 for a, b in held)} frames.")
    if card_report.get("left_out"):
        warnings.append(f"the guide's other people are not drawn by a mask-in: {', '.join(card_report['left_out'][:6])}.")
    take_fps = ((inputs or {}).get("take") or {}).get("fps")
    if isinstance(take_fps, (int, float)) and not isinstance(take_fps, bool) and take_fps > 0 and abs(take_fps - FPS) > 0.05:
        warnings.append(f"the take is {take_fps:g} frames a second and a guide is {FPS}. The card shows one take frame on each guide frame, so the take plays at {FPS / take_fps:.2f} of its own speed.")
    speed = conform.get("speed")
    if conform.get("map") == "nearest":
        warnings.append(f"the plate was paired by the nearest frame in time: {conform.get('dropped_count', 0)} plate frames dropped, {conform.get('repeated_count', 0)} guide frames repeat the frame before.")
    elif isinstance(speed, (int, float)) and not isinstance(speed, bool) and abs(speed - 1.0) > 1e-9:
        warnings.append(f"the plate was paired by frame number and plays at {speed:.2f} of its own speed.")
    if isinstance(conform.get("colour"), dict) and conform["colour"].get("tagged") is False:
        warnings.append("the plate's file does not say which colour matrix it was written with: ffmpeg's own reading was used.")
    # his face at its widest over the whole move (the first such frame), whether or not his matte is in the picture there
    widest = max(((v, -n) for n, v in enumerate(faces, start=1) if v is not None), default=None)
    widest = (None, None) if widest is None else (widest[0], -widest[1])
    report = {
        "version": REPORT_VERSION,
        "kind": "mask-in",
        "what_it_is": "his real take on one flat card, laid over a plate through the guide's camera. His pixels are laid, not redrawn.",
        "limits": LIMITS,
        "rendered": True,
        "guide_name": card_report.get("guide_name", ""),
        "frames": frames,
        "fps": FPS,
        "width": width,
        "height": height,
        "inputs": inputs,
        "plate": conform,
        "card_pass": {k: card_report.get(k) for k in ("samples", "engine", "blender", "scene", "timings")},
        "camera": card_report["camera"],
        "person": {
            **{k: person[k] for k in ("name", "kind", "limit", "at", "heading", "take", "card", "quad_px", "head_px", "take_px_scale")},
            "matte_box_px": boxes,
            "angle": {"degrees": angles, "warn_past": warn_past, "warn_frames": ranges_of(side), "behind_frames": ranges_of(behind), "most": max(angles)},
            "face": {"px": faces, "from": person["face"].get("from"), "first": faces[0], "last": faces[-1], "widest": widest[0], "widest_frame": widest[1]},
            "absent_frames": ranges_of(absent),
        },
        "matte": {
            "used": "as it came with the take: no temporal step, no choke, median, hold, freeze or re-key",
            "solid_share": solid_share,
            "least_solid_share": None if not measured else min(measured),
            "not_solid_frames": ranges_of(thin),
            "core_px": core_px,
            "core": f"alpha exactly 1, eroded {CORE_ERODE_PX} px",
            "no_core_frames": ranges_of(no_core),
        },
        "proof": {
            "what": "the most the composite differs from his card inside the solid core of his matte, in 8-bit levels of the written picture, before the outline finish",
            "levels": proof["levels"],
            "has_to_be": 0,
            "pixels": proof["pixels"],
            "frames": frames,
            "core_erode_px": CORE_ERODE_PX,
            # the rest of his body, where the matte is 0.98 to 1: the plate shows through by this much
            "body": {"what": "the same, over all of his body (alpha 0.98 and up): where the matte is under 1 the plate shows through", "levels": body_apart["levels"], "frame": body_apart["frame"]},
        },
        "finish": {
            "settings": settings,
            "order": ["card over plate (straight alpha)", "the proof", "edge colour from inside", "light wrap on the edge band", "film grain, once, last"],
            "scale_rule": {"on_him": "a length on him is in pixels of his take, multiplied on each frame by how many pixels of this frame one pixel of his take covers (take_px_scale)",
                           "on_the_frame": f"a length on the frame is in pixels of a frame {FULL_HEIGHT:g} high, scaled by this frame's height ({height}) over it"},
            "edge_colour": {"px_of_take": settings["edge_colour"], "px_here": ec_px, "px_here_least": min(ec_px), "px_here_most": max(ec_px), "px_here_at_head_still": ec_px[near - 1],
                            "applied": max(ec_px) > 0.05,
                            "changes": "only pixels at or under alpha 0.98 next to his body: never the core", "pixels_most": max(edge_px) if edge_px else 0},
            "edge_tween": {"px_at_3840": settings["edge_tween"], "applied": False, "frames": 0,
                           "why": "the chain's outline blend works across a held picture toward the next one. A card shows a new take frame on every guide frame, and a held last frame has no next picture, so there is nothing to blend across. Nothing temporal is done to the matte."},
            "wrap": {"share": settings["wrap"], "applied": settings["wrap"] > 0, "plate_blur_px_at_3840": WIDE_BLUR_PX, "plate_blur_px_here": round(wide_here, 3),
                     "band": "comp_scene.py's edge band, at his size on screen (take_px_scale)"},
            "core_change": {"what": "the most the outline finish changed inside the solid core (the wrap's band reaches a few pixels inside his edge), in 8-bit levels, before the grain",
                            "levels": finish_apart["levels"], "frame": finish_apart["frame"]},
            "grain": grain if grain else {"applied": False},
            "not_done": ["a choke of the matte", "a relight or a grade of him", "the scene's lens blur (the plate is a picture with its own lens)", "any step across time"],
        },
        "left_out": card_report.get("left_out") or [],
        "stills": stills,
        "head_still": head_still,
        "stills_are": "the frames after the outline finish, before the grain and before any encode",
        "clip": {"dir": "frames", "pattern": FRAME_PATTERN, "start": 1, "frames": frames, "finished": grain["file"] if grain else None},
        "warnings": warnings,
        "timings": {"seconds": round(time.time() - started, 1), "a_frame": round((time.time() - started) / frames, 3)},
    }
    with open(os.path.join(args.out, "report.json"), "w") as fh:
        json.dump(report, fh, separators=(",", ":"))
        fh.write("\n")
    say(1.0, "done")
    print(json.dumps({"ok": True, "report": "report.json", "proof": proof["levels"], "clip": report["clip"], "stills": [s["file"] for s in stills] + [HEAD_STILL]}), flush=True)


def main():
    parser = argparse.ArgumentParser(prog="mask_in_comp.py")
    for name in ("card", "plate", "conform", "settings", "out"):
        parser.add_argument("--" + name, required=True)
    parser.add_argument("--inputs", default="")
    parser.add_argument("--ffmpeg", default="ffmpeg")
    args = parser.parse_args()
    try:
        run(args)
    except ValueError as e:
        print(f"He was not masked in: {e}. Queue the mask-in again when that is put right.", file=sys.stderr, flush=True)
        sys.exit(1)
    except subprocess.CalledProcessError as e:
        tail = ((e.stderr or "") if isinstance(e.stderr, str) else "").strip().splitlines()[-1:] or [""]
        print(f"He was not masked in: {os.path.basename(str(e.cmd[0]))} stopped with exit {e.returncode} ({tail[0][:200]}). Check AVT_FFMPEG on the Studio worker, then queue the mask-in again.", file=sys.stderr, flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
