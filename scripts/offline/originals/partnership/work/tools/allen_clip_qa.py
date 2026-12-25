#!/usr/bin/env python3
"""QA sheet for an image-to-video clip made from a photograph (Allen memory photos, 21 Nov 2026).

Usage: allen_clip_qa.py SOURCE.png CLIP.mp4 OUT.jpg [END_SECONDS]

With END_SECONDS the sheet covers 0..END only (the stretch proposed for delivery). Without it the sheet covers
0..the suggested cut: the last moment before any face's shape leaves its opening value or the face is lost.

Top row: the source photo, then the clip at 7 evenly spaced times.
One row per face found in the source photo: the source face, then the same box from the clip at those times.
Prints: how close the first frame is to the photo, how much the picture moves, and per face how far its
shape drifts from the photo (landmarks aligned for position, size and tilt; 0 = identical shape).
The sheet is what gets judged; the numbers only point at where to look.
"""
import os
import sys

import cv2
import numpy as np

MODELS = os.environ.get("AVT_MODELS", "/Volumes/T7/Hyenas AVT edit/_avt_work/models")
CELL = 220
NT = 6


def landmarker(n=8):
    import mediapipe as mp
    from mediapipe.tasks import python as mpp
    from mediapipe.tasks.python import vision

    opts = vision.FaceLandmarkerOptions(
        base_options=mpp.BaseOptions(model_asset_path=os.path.join(MODELS, "face_landmarker.task")),
        num_faces=n,
        min_face_detection_confidence=0.3,
        min_face_presence_confidence=0.3,
    )
    return mp, vision.FaceLandmarker.create_from_options(opts)


def faces(mp, lm, bgr, up=1):
    img = bgr if up == 1 else cv2.resize(bgr, None, fx=up, fy=up, interpolation=cv2.INTER_CUBIC)
    rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    res = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb)))
    out = []
    for f in res.face_landmarks:
        pts = np.array([[p.x, p.y] for p in f], dtype=np.float64)  # normalised 0..1
        out.append(pts)
    return out


def shape_dist(a, b):
    """Procrustes residual between two landmark sets (position, scale, rotation removed)."""
    a = a - a.mean(0)
    b = b - b.mean(0)
    a /= np.linalg.norm(a)
    b /= np.linalg.norm(b)
    u, _, vt = np.linalg.svd(a.T @ b)
    r = u @ vt
    return float(np.linalg.norm(a @ r - b))


def box_of(pts, grow=1.9):
    x0, y0 = pts.min(0)
    x1, y1 = pts.max(0)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    s = max(x1 - x0, y1 - y0) * grow / 2
    return cx - s, cy - s, cx + s, cy + s


def crop(img, box):
    h, w = img.shape[:2]
    x0, y0, x1, y1 = box
    x0, x1 = int(round(x0 * w)), int(round(x1 * w))
    y0, y1 = int(round(y0 * h)), int(round(y1 * h))
    pad = cv2.copyMakeBorder(img, h, h, w, w, cv2.BORDER_CONSTANT, value=(0, 0, 0))
    c = pad[y0 + h:y1 + h, x0 + w:x1 + w]
    return cv2.resize(c, (CELL, CELL), interpolation=cv2.INTER_LANCZOS4)


def label(img, text):
    img = img.copy()
    cv2.rectangle(img, (0, 0), (CELL, 20), (0, 0, 0), -1)
    cv2.putText(img, text, (4, 15), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1, cv2.LINE_AA)
    return img


def main():
    src_p, clip_p, out_p = sys.argv[1:4]
    src = cv2.imread(src_p, cv2.IMREAD_COLOR)
    cap = cv2.VideoCapture(clip_p)
    frames = []
    while True:
        ok, f = cap.read()
        if not ok:
            break
        frames.append(f)
    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    n = len(frames)
    h, w = frames[0].shape[:2]
    src_r = cv2.resize(src, (w, h), interpolation=cv2.INTER_LANCZOS4)

    mse = np.mean((src_r.astype(np.float64) - frames[0].astype(np.float64)) ** 2)
    psnr0 = 10 * np.log10(255 ** 2 / max(mse, 1e-9))
    g0 = cv2.cvtColor(frames[0], cv2.COLOR_BGR2GRAY).astype(np.float64)
    motion = [float(np.mean(np.abs(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY).astype(np.float64) - g0))) for f in frames]
    print(f"clip {w}x{h} {n} frames {fps:.2f} fps {n / fps:.2f} s")
    print(f"first frame vs photo: PSNR {psnr0:.1f} dB")
    print(f"movement vs first frame (mean abs, 0-255): max {max(motion):.1f}, end {motion[-1]:.1f}")

    mp, lm = landmarker()
    # small faces (full-figure photos) are only found on an enlarged copy: keep the scale that finds most
    sf = []
    for up in (1, 2, 3, 4):
        if src.shape[0] * up > 4600:
            break
        got = faces(mp, lm, src, up)
        if len(got) > len(sf):
            sf = got
    sf.sort(key=lambda p: p[:, 0].mean())
    print(f"faces found in the photo: {len(sf)}")

    # landmarks every 3rd frame: drift series per face, and the suggested cut
    step = 3
    sample = list(range(0, n, step))
    small = min([(q.max(0) - q.min(0)).max() for q in sf], default=1.0) * h
    upc = 3 if small < 70 else (2 if (h < 700 or small < 140) else 1)
    per = {i: faces(mp, lm, frames[i], upc) for i in sample}
    info = []
    cut_f = n - 1
    for k, s in enumerate(sf):
        c = s.mean(0)
        size = (s.max(0) - s.min(0)).max()
        series = []
        track = {}
        last = c.copy()
        for i in sample:
            cand = [p for p in per[i] if np.linalg.norm(p.mean(0) - last) < size * 1.2]
            if not cand:
                series.append(None)
                continue
            p = min(cand, key=lambda q: np.linalg.norm(q.mean(0) - last))
            last = p.mean(0)
            track[i] = last.copy()
            series.append(shape_dist(s.copy(), p.copy()))
        first = [d for d in series[:5] if d is not None]
        base = float(np.median(first)) if first else None
        limit = max(0.15, (base or 0) + 0.08)
        bad_at = None
        if base is not None:
            for j, d in enumerate(series):
                rest = [x for x in series[j:] if x is not None]
                if d is None:
                    if not rest:  # lost and never found again
                        bad_at = sample[j]
                        break
                    continue  # a detector miss (profile faces drop out); judged by the next found sample
                nxt = rest[1] if len(rest) > 1 else d
                if d > limit and nxt > limit:
                    bad_at = sample[j]
                    break
        px = int(size * src.shape[0])
        found = [d for d in series if d is not None]
        if base is None:
            print(f"face {k + 1} (x={c[0]:.2f}, {px}px in photo): not found at the start of the clip; judge by eye")
        else:
            txt = " ".join("--" if d is None else f"{d:.2f}"[1:] for d in series[::2])
            print(f"face {k + 1} (x={c[0]:.2f}, {px}px in photo): opening {base:.3f}, max {max(found):.3f}, "
                  f"leaves its opening shape at {'never' if bad_at is None else f'{bad_at / fps:.2f}s'}")
            print(f"   drift every {2 * step / fps:.2f}s: {txt}")
            if bad_at is not None:
                cut_f = min(cut_f, bad_at)
        info.append((k, s, track))
    margin = int(round(0.25 * fps))
    sug = (n - 1) if cut_f == n - 1 else max(0, cut_f - margin)
    print(f"suggested cut: {sug / fps:.2f}s (frame {sug})")
    end_f = sug if os.environ.get('AVT_QA_SHEET_TO_CUT') else n - 1
    if len(sys.argv) > 4:
        end_f = min(n - 1, int(round(float(sys.argv[4]) * fps)))
    print(f"sheet covers 0..{end_f / fps:.2f}s")

    idx = [int(round(i * end_f / (NT - 1))) for i in range(NT)]
    rows = []
    top = [label(cv2.resize(src, (CELL, CELL), interpolation=cv2.INTER_AREA), "PHOTO")]
    top += [label(cv2.resize(frames[i], (CELL, CELL), interpolation=cv2.INTER_AREA), f"{i / fps:.1f}s") for i in idx]
    rows.append(np.hstack(top))
    for k, s, track in info:
        b = box_of(s)
        half = (b[2] - b[0]) / 2
        row = [label(crop(src, b), f"face {k + 1} PHOTO")]
        for i in idx:
            # the box follows the face: centre from the nearest tracked sample
            if track:
                j = min(track, key=lambda t: abs(t - i))
                cx, cy = track[j]
                bb = (cx - half, cy - half, cx + half, cy + half)
            else:
                bb = b
            row.append(label(crop(frames[i], bb), f"{i / fps:.1f}s"))
        rows.append(np.hstack(row))
    if not info:
        # no face found in the photo: show the centre of the picture enlarged instead
        # hand-placed face boxes for small faces: AVT_QA_BOXES="x0,y0,x1,y1;x0,y0,x1,y1" (0..1 of the picture)
        boxes = [tuple(float(v) for v in t.split(",")) for t in os.environ.get("AVT_QA_BOXES", "").split(";") if t]
        if not boxes:
            boxes = [(0.2, 0.05, 0.8, 0.65)]
        for j, b in enumerate(boxes):
            row = [label(crop(src, b), f"box {j + 1} PHOTO")]
            row += [label(crop(frames[i], b), f"{i / fps:.1f}s") for i in idx]
            rows.append(np.hstack(row))

    sheet = np.vstack(rows)
    cv2.imwrite(out_p, sheet, [cv2.IMWRITE_JPEG_QUALITY, 90])
    print("sheet:", out_p, sheet.shape[1], "x", sheet.shape[0])


if __name__ == "__main__":
    main()
