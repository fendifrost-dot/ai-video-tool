#!/usr/bin/env python3
"""Framing review of an assembly ($0): per shot, three frames (25/50/75 %); largest face height as a share of frame height
(mediapipe face landmarker), share of the frame covered by people (selfie multiclass person mask), and a labelled contact sheet.
usage: measure.py assembly.mp4 assembly_log.json out_dir"""
import sys, json, subprocess, os, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
src, logp, out = sys.argv[1:4]; os.makedirs(out, exist_ok=True)
M = '/Volumes/T7/Hyenas AVT edit/_avt_work/models'
lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=M + '/face_landmarker.task'), num_faces=8, min_face_detection_confidence=0.3))
seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=M + '/selfie_multiclass_256x256.tflite'), output_category_mask=True))
log = json.load(open(logp)); cap = cv2.VideoCapture(src); W, H = int(cap.get(3)), int(cap.get(4))
rows = []; thumbs = []
for sh, f0, n, kind in log:
    fh, cov = [], []
    for q in (0.25, 0.5, 0.75):
        cap.set(cv2.CAP_PROP_POS_FRAMES, f0 + int(n * q)); ok, fr = cap.read()
        if not ok: continue
        im = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(fr, cv2.COLOR_BGR2RGB))
        r = lm.detect(im); hs = [max(p.y for p in f) - min(p.y for p in f) for f in r.face_landmarks]
        fh.append(max(hs) if hs else 0.0)
        cm = seg.segment(im).category_mask.numpy_view(); cov.append(float((cm > 0).mean()))
        if q == 0.5: thumbs.append((sh, kind, fr.copy()))
    rows.append({'shot': sh, 'kind': kind, 'first_frame': f0, 'frames': n, 'face_h_share': round(float(np.median(fh)), 3) if fh else None,
                 'people_cover': round(float(np.median(cov)), 3) if cov else None})
    print(sh, kind, rows[-1]['face_h_share'], rows[-1]['people_cover'], flush=True)
json.dump(rows, open(out + '/framing.json', 'w'), indent=1)
tw, th = 180, 320; cols = 10; R = (len(thumbs) + cols - 1) // cols; sheet = np.full((R * (th + 34), cols * tw, 3), 20, np.uint8)
for i, (sh, kind, fr) in enumerate(thumbs):
    r, c = divmod(i, cols); t = cv2.resize(fr, (tw, th), interpolation=cv2.INTER_AREA); y = r * (th + 34)
    sheet[y:y + th, c * tw:(c + 1) * tw] = t; m = rows[i]
    col = (90, 220, 255) if kind in ('built', 'locked', 'raw_take') else (200, 200, 200)
    cv2.putText(sheet, f"{sh} {kind}", (c * tw + 4, y + th + 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, col, 1, cv2.LINE_AA)
    cv2.putText(sheet, f"face {m['face_h_share'] or 0:.3f} ppl {m['people_cover'] or 0:.2f}", (c * tw + 4, y + th + 29), cv2.FONT_HERSHEY_SIMPLEX, 0.38, col, 1, cv2.LINE_AA)
cv2.imwrite(out + '/sheet_v5_framing.jpg', sheet, [cv2.IMWRITE_JPEG_QUALITY, 88])
