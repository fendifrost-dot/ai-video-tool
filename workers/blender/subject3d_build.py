"""Build a front-view relief from his takes. $0, on the Studio, as the AVT job subject-3d-build.

usage: python -I subject3d_build.py --job job.json --out DIR [--models DIR]

job.json: {"front": {"assetId", "path", "offsetSeconds", "driftPpm", "name"},
           "views": [{... same fields, optional "yawDeg" ...}], "samples": 24}

The front take is the camera the shots use. The other views are the same performance from other
angles. Every take is already lined up to the song (song_time = take_time * (1 + driftPpm / 1e6)
+ offsetSeconds), so the same song moment can be read in each of them.

What it does, at `samples` moments spread over the part of the song every take covers:
  1. finds him in each take (a person segmenter; nothing is drawn or changed),
  2. reads how far each height of him reaches forward and back from the view that stands most to
     his side, and takes the middle of all the moments, so one gesture does not move it,
  3. measures how far the takes disagree: the two side views against each other, his hands'
     height and his mouth against the front take at the same song moment.

It writes DIR/subject.json ({"profile", "views", "report"}) and DIR/report.jpg (the sheet a person
looks at). Progress goes to stdout as "PROGRESS <0..1> <words>". The last line of stdout is one
JSON object. On failure it exits 1 and the last line of stderr says why in plain words.

The four takes are four performances, not four cameras on one. So only what holds still between
them is taken from a side view: his shape. His picture in a shot is always the front take's own
pixels.
"""
import json
import math
import os
import sys

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import subject3d as S  # noqa: E402

NOMINAL_HEIGHT_M = 0.90      # only for the centimetres printed in the report; a shot uses its own placement
SIDE_FROM_DEG = 50.0         # a view less far round than this does not show his depth
FACE_MOST = 0.6              # his face has to read in this share of the moments for its angle to be the camera's
MARGIN_SECONDS = 2.0
SHEET_H = 560


def stop(words):
    sys.stderr.write(str(words).strip() + "\n")
    sys.exit(1)


def say(fraction, words):
    print(f"PROGRESS {max(0.0, min(1.0, fraction)):.3f} {words}", flush=True)


def options(argv):
    opt = {argv[i]: argv[i + 1] for i in range(0, len(argv) - 1, 2)}
    if not opt.get("--job") or not opt.get("--out"):
        stop("subject3d_build.py needs --job and --out")
    return opt


class Take:
    def __init__(self, spec, role):
        self.role = role
        self.asset_id = str(spec.get("assetId") or "")
        self.path = str(spec.get("path") or "")
        self.name = str(spec.get("name") or os.path.basename(self.path))
        self.offset = float(spec.get("offsetSeconds"))
        self.drift = float(spec.get("driftPpm") or 0.0)
        self.given_yaw = spec.get("yawDeg")
        self.sync_status = str(spec.get("syncStatus") or "")
        if not os.path.isfile(self.path):
            stop(f"the {role} take {self.name} is not on this machine")
        self.cap = cv2.VideoCapture(self.path)
        fps = self.cap.get(cv2.CAP_PROP_FPS) or 0.0
        count = self.cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0.0
        if fps <= 0 or count <= 0:
            stop(f"the {role} take {self.name} could not be opened as a video")
        self.seconds = count / fps
        rate = 1.0 + self.drift / 1e6
        self.song_from, self.song_to = self.offset, self.offset + self.seconds * rate
        self.rate = rate
        self.classes, self.hands, self.faces = [], [], []
        self.keep = None      # one frame kept small, for the sheet

    def frame_at(self, song_seconds):
        t = (song_seconds - self.offset) / self.rate
        self.cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, t) * 1000.0)
        ok, bgr = self.cap.read()
        return bgr if ok else None


def spread_of(profiles):
    """How much his front edge moves between moments, as a fraction of his height."""
    if len(profiles) < 2:
        return None
    return float(np.mean(np.std(np.stack([p["front"] for p in profiles]), axis=0)))


def correlation(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    if len(a) < 6 or np.std(a) < 1e-6 or np.std(b) < 1e-6:
        return None
    return float(np.corrcoef(a, b)[0, 1])


def outline_on(bgr, class_map, colour=(80, 255, 80)):
    h = SHEET_H
    small = cv2.resize(bgr, (int(round(bgr.shape[1] * h / bgr.shape[0])), h), interpolation=cv2.INTER_AREA)
    mask = cv2.resize((class_map > 0).astype(np.uint8), (small.shape[1], h), interpolation=cv2.INTER_NEAREST)
    edges, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(small, edges, -1, colour, 2)
    return small


def label(img, lines):
    bar = np.full((22 * len(lines) + 10, img.shape[1], 3), 24, np.uint8)
    for i, text in enumerate(lines):
        cv2.putText(bar, text[: max(8, img.shape[1] // 9)], (8, 22 * (i + 1)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (235, 235, 235), 1, cv2.LINE_AA)
    return np.vstack([bar, img])


def profile_panel(profile, others, width=300):
    """His side outline as measured: height down the picture, forward to the left."""
    h = SHEET_H
    img = np.full((h, width, 3), 32, np.uint8)
    f, b = np.asarray(profile["front"]), np.asarray(profile["back"])
    lo, hi = float(min(b.min(), -0.9)), float(max(f.max(), 0.05))
    x_of = lambda v: int(round((hi - v) / (hi - lo) * (width - 40))) + 20
    y_of = lambda i: int(round(20 + i / (len(f) - 1.0) * (h - 40)))
    cv2.line(img, (x_of(0.0), 10), (x_of(0.0), h - 10), (90, 90, 90), 1)
    for other in others:
        pts = np.array([[x_of(v), y_of(i)] for i, v in enumerate(other["front"])], np.int32)
        cv2.polylines(img, [pts], False, (120, 120, 200), 1, cv2.LINE_AA)
    body = np.array([[x_of(v), y_of(i)] for i, v in enumerate(f)] + [[x_of(v), y_of(i)] for i, v in reversed(list(enumerate(b)))], np.int32)
    cv2.fillPoly(img, [body], (70, 110, 70))
    cv2.polylines(img, [body], True, (80, 255, 80), 2, cv2.LINE_AA)
    return img


def relief_panel(front_mask, profile):
    z = S.relief(front_mask, front_mask, profile, NOMINAL_HEIGHT_M)
    top, bottom, left, right = S.rows_of(front_mask)
    x0, x1 = int(np.nanmin(left)), int(np.nanmax(right))
    m = int(0.12 * (bottom - top))
    y0, y1, x0, x1 = max(0, top - m), min(z.shape[0], bottom + m), max(0, x0 - m), min(z.shape[1], x1 + m)
    span = max(0.05, float(-z[front_mask].min()))
    shade = cv2.applyColorMap(np.uint8(255 * np.clip(1 + z / span, 0, 1)), cv2.COLORMAP_TURBO)
    shade[~front_mask] = 32
    crop = shade[y0:y1, x0:x1]
    k = SHEET_H / float(crop.shape[0])
    return cv2.resize(crop, (max(40, int(round(crop.shape[1] * k))), SHEET_H), interpolation=cv2.INTER_CUBIC), z


def main(argv):
    opt = options(argv)
    with open(opt["--job"]) as fh:
        job = json.load(fh)
    out_dir = opt["--out"]
    os.makedirs(out_dir, exist_ok=True)
    folder = S.models_dir(opt.get("--models"))
    classes = S.load_segmenter(folder)
    if classes is None:
        stop(S.model_problem(folder, S.SEGMENTER_FILE) or f"the person segmenter ({S.SEGMENTER_FILE}) could not be started on this machine.")
    reader = S.load_face_reader(folder)
    if reader is None:
        # without it no take's angle can be read, and a front view would be taken for a side view: his width as his depth
        stop(S.model_problem(folder, S.FACE_FILE) or f"the face reader ({S.FACE_FILE}) could not be started on this machine.")

    front = Take(job.get("front") or {}, "front")
    views = [Take(v, "view") for v in (job.get("views") or [])]
    if not views:
        stop("a front-view relief needs the front take and at least one other view")
    takes = [front] + views
    lo = max([0.0] + [t.song_from for t in takes]) + MARGIN_SECONDS
    hi = min(t.song_to for t in takes) - MARGIN_SECONDS
    if hi - lo < 4.0:
        stop("the takes do not cover the same stretch of the song, so the same moment cannot be read in each of them")
    n = int(max(6, min(64, job.get("samples") or 24)))
    times = [float(v) for v in np.linspace(lo, hi, n)]
    middle = n // 2

    total = n * len(takes)
    done = 0
    for i, t_song in enumerate(times):
        for take in takes:
            bgr = take.frame_at(t_song)
            cm = S.read_person(bgr, classes) if bgr is not None else None
            if cm is not None and not (cm > 0).any():
                cm = None
            take.classes.append(cm)
            take.hands.append(S.hands_height(cm) if cm is not None else None)
            take.faces.append(S.read_face(bgr, cm, reader) if cm is not None else None)
            if cm is not None and (take.keep is None or i == middle):
                take.keep = outline_on(bgr, cm)
            done += 1
        say(0.9 * done / total, f"read moment {i + 1} of {n}")

    found_front = [c for c in front.classes if c is not None]
    if len(found_front) < max(3, n // 3):
        stop(f"he was found in only {len(found_front)} of {n} moments of the front take {front.name}. Is this the right take?")
    sections = [S.front_sections(c > 0) for c in found_front]
    front_half = np.median(np.stack([s["half"] for s in sections]), axis=0)

    notes = []
    records, side_profiles, unsure = [], {}, []
    for take in takes:
        found = [c for c in take.classes if c is not None]
        faces = [f for f in take.faces if f is not None]
        if take.role == "front":
            yaw, yaw_from = 0.0, "given"
        elif isinstance(take.given_yaw, (int, float)) and math.isfinite(take.given_yaw):
            yaw, yaw_from = float(take.given_yaw), "given"
        elif len(faces) >= max(2, FACE_MOST * max(1, len(found))):
            yaw, yaw_from = float(np.median([f["yaw"] for f in faces])), "face"
        else:
            # A face read in few of the moments is a face seen from the side: it reads only when he turns his head
            # to the camera, so its angle is his head's, not the camera's (IMG_6548 read 45 degrees on 9 of 24
            # moments of a true side view). The angle is read off his outline below.
            yaw, yaw_from = 90.0, "assumed"
            unsure.append(take.asset_id)
        if take.sync_status and take.sync_status not in ("confirmed", "manual"):
            notes.append(f"{take.name}: its place on the song is measured, not confirmed. The moments compared across takes rest on it.")
        cut = sum(1 for c in found if S.cut_by_frame(c > 0))
        cut_off = take.role == "view" and cut > len(found) / 3.0
        spread = None
        if take.role == "view" and abs(yaw) >= SIDE_FROM_DEG and abs(yaw) <= 180 - SIDE_FROM_DEG and len(found) >= max(3, n // 3):
            per_moment = []
            for c in found:
                try:
                    per_moment.append(S.side_profile(c > 0, yaw, front_half))
                except ValueError:
                    continue
            if len(per_moment) >= 3:
                side_profiles[take.asset_id] = {"median": S.median_profile(per_moment), "yaw": yaw, "n": len(per_moment)}
                spread = spread_of(per_moment)
        records.append({
            "assetId": take.asset_id, "role": take.role, "yawDeg": round(yaw, 1), "yawFrom": yaw_from,
            "samples": n, "found": len(found), "faceReadable": len(faces), "usedForProfile": False,
            "profileSpread": None if spread is None else round(spread, 4),
            "cutByFrame": bool(cut_off),
        })

    # The side views whose angle the face could not give: the one where his torso reaches least front to back is
    # the truest profile (his torso is wider than deep, so any other angle shows more). The others get their angle
    # from how much more they show, and are read again with it.
    unsure = [k for k in unsure if k in side_profiles]
    if unsure:
        truest = min(unsure, key=lambda k: S.torso_reach(side_profiles[k]["median"]))
        true_profile = side_profiles[truest]["median"]
        by_id = {t.asset_id: t for t in takes}
        for k in unsure:
            rec = next(r for r in records if r["assetId"] == k)
            if k == truest:
                notes.append(f"{by_id[k].name}: taken as the view square-on to his side. Of the side views it shows his torso narrowest.")
                continue
            angle = S.angle_from_outline(side_profiles[k]["median"], true_profile, front_half)
            if angle is None:
                notes.append(f"{by_id[k].name}: taken as a view from his side; its exact angle could not be read off his outline.")
                continue
            rec["yawDeg"], rec["yawFrom"] = round(angle, 1), "outline"
            if angle < SIDE_FROM_DEG:
                del side_profiles[k]
                rec["profileSpread"] = None
                continue
            again = []
            for c in (c for c in by_id[k].classes if c is not None):
                try:
                    again.append(S.side_profile(c > 0, angle, front_half))
                except ValueError:
                    continue
            if len(again) >= 3:
                side_profiles[k] = {"median": S.median_profile(again), "yaw": angle, "n": len(again)}
                rec["profileSpread"] = round(spread_of(again), 4)

    if not side_profiles:
        stop("none of the other views shows him from the side, so his depth cannot be measured. Add a take shot from his side and line it up to the song.")
    # A take where he runs off the side of the frame does not hold his full depth: it is used only when no other
    # side view exists. Then the view most square-on to his side; between two alike, the steadier one.
    cut_off = {r["assetId"]: r["cutByFrame"] for r in records}
    steady = {r["assetId"]: r["profileSpread"] or 0.0 for r in records}
    best = min(side_profiles, key=lambda k: (cut_off.get(k, False), round(abs(90.0 - abs(side_profiles[k]["yaw"])) / 10.0), steady.get(k, 0.0)))
    for k in side_profiles:
        if cut_off.get(k):
            name = next(t.name for t in takes if t.asset_id == k)
            notes.append(f"{name}: he runs off the edge of the frame in this take, so his full depth is not in it." + (" It is the only side view, so it is used; expect his legs too shallow." if k == best else " It is used for the angle of the other views, not for his depth."))
    profile = side_profiles[best]["median"]
    for rec in records:
        rec["usedForProfile"] = rec["assetId"] == best
    name_of = {t.asset_id: t.name for t in takes}
    say(0.93, "measured his depth")

    f, b = np.asarray(profile["front"]), np.asarray(profile["back"])
    at = lambda frac: int(round(frac * (S.N_HEIGHTS - 1)))
    cm_of = lambda v: round(float(v) * NOMINAL_HEIGHT_M, 3)
    win = max(2, S.N_HEIGHTS // 20)
    steps = np.abs(f[win:] - f[:-win])
    k = int(np.argmax(steps))
    slope = float(steps[k] / (win / (S.N_HEIGHTS - 1.0)))
    cross = []
    for other_id, other in side_profiles.items():
        if other_id == best:
            continue
        diff = float(np.mean(np.abs(np.asarray(other["median"]["front"]) - f)))
        cross.append({"assetId": other_id, "frontDiff": round(diff, 4)})
        notes.append(f"{name_of.get(other_id, 'another view')} puts his front edge {round(diff * NOMINAL_HEIGHT_M * 100)} cm from where {name_of.get(best, 'the side view')} puts it, on average. That is how sure the depth is.")

    pose, mouth = [], []
    for take in views:
        pairs = [(a, c) for a, c in zip(front.hands, take.hands) if a is not None and c is not None]
        if pairs:
            d = np.abs(np.array([a - c for a, c in pairs]))
            pose.append({"assetId": take.asset_id, "handsHeightMedianDiff": round(float(np.median(d)), 4), "handsHeightMaxDiff": round(float(d.max()), 4), "samples": len(pairs)})
        both = [(a["mouth"], c["mouth"]) for a, c in zip(front.faces, take.faces) if a is not None and c is not None]
        agree = correlation([p[0] for p in both], [p[1] for p in both]) if both else None
        mouth.append({"assetId": take.asset_id, "readable": sum(1 for c in take.faces if c is not None), "agreement": None if agree is None else round(agree, 3)})

    behind = [r for r in records if r["role"] == "view" and abs(r["yawDeg"]) >= 135]
    report = {
        "version": 1,
        "sampleTimes": [round(t, 3) for t in times],
        "profileFrom": best,
        "depth": {"assumedHeightM": NOMINAL_HEIGHT_M, "faceM": cm_of(f[at(0.10)]), "chestM": cm_of(f[at(0.35)]), "lapM": cm_of(f[at(0.70)]), "backM": cm_of(b.min())},
        "seam": {"steepestStepM": cm_of(steps[k]), "atHeight": round((k + win / 2.0) / (S.N_HEIGHTS - 1.0), 3), "stretchAt15deg": round(1.0 + slope * math.tan(math.radians(15.0)), 2)},
        "crossCheck": cross,
        "poseMismatch": pose,
        "mouth": mouth,
        "back": {"seatedBackView": bool(behind), "note": "A view from behind him was given. It measures his depth only: the relief shows his front take alone." if behind else "None of these views is from behind him. The relief shows his front take alone, so a camera cannot go behind him."},
        "notes": notes + [
            "The takes are separate performances. Only his shape is taken from the side view; his picture in a shot is always the front take's own pixels.",
            f"Centimetres here assume he measures {NOMINAL_HEIGHT_M:.2f} m seated. A shot uses the size its own placement gives.",
        ],
    }

    # the sheet
    panels = []
    for take, rec in zip(takes, records):
        if take.keep is None:
            continue
        what = "front take" if take.role == "front" else f"{abs(rec['yawDeg']):.0f} deg round ({rec['yawFrom']})"
        lines = [take.name, what, f"found {rec['found']}/{n}, face read {rec['faceReadable']}/{n}"] + (["his depth is read here"] if rec["usedForProfile"] else [""])
        panels.append(label(take.keep, lines))
    middle_front = front.classes[middle] if front.classes[middle] is not None else found_front[len(found_front) // 2]
    depth_img, _z = relief_panel(S.clean_mask(middle_front > 0), profile)
    others = [side_profiles[k_]["median"] for k_ in side_profiles if k_ != best]
    panels.append(label(profile_panel(profile, others), ["his side outline", "forward is left", "thin line: other side view", ""]))
    panels.append(label(depth_img, ["depth on the front take", "red near, blue far", f"face {abs(report['depth']['faceM']) * 100:.0f} cm behind his shins", ""]))
    tall = max(p.shape[0] for p in panels)
    sheet = np.hstack([cv2.copyMakeBorder(p, 0, tall - p.shape[0], 0, 6, cv2.BORDER_CONSTANT, value=(24, 24, 24)) for p in panels])
    sheet_path = os.path.join(out_dir, "report.jpg")
    if not cv2.imwrite(sheet_path, sheet, [cv2.IMWRITE_JPEG_QUALITY, 88]):
        stop("the report sheet could not be written")

    subject_path = os.path.join(out_dir, "subject.json")
    with open(subject_path, "w") as fh:
        json.dump({
            "profile": {"front": [round(float(v), 5) for v in f], "back": [round(float(v), 5) for v in b]},
            "views": records,
            "report": report,
        }, fh)
    say(1.0, "done")
    print(json.dumps({"ok": True, "subject": subject_path, "sheet": sheet_path}), flush=True)


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except SystemExit:
        raise
    except Exception as e:  # the last line the worker reads is a sentence, not the end of a traceback
        import traceback
        traceback.print_exc()
        stop(f"the build stopped on something it did not expect ({type(e).__name__}: {str(e)[:200]}). Build it again; if it stops again, try without the last take added.")
