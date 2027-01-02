#!/usr/bin/env python3
"""Measure a SwitchX keep-mask render against the take it was made from.

usage: evaluate_render.py take.mp4 keepmask.mp4 render.mp4 out_dir

Prints, per region, how far the render is from the take (mean absolute difference, 0-255, on frames resized to the
render's size), and how much each region changes frame to frame in the take and in the render (flicker: the render's
number should sit near the take's own). Regions:
  kept      white of the mask, eroded 12 px (what the vendor says is kept, "only relit")
  face      the face box found in the take (MediaPipe face-skin class), inside the kept region
  generated black of the mask, eroded 12 px (the new garment)
Writes out_dir/side_by_side.mp4 (take | render), out_dir/frames_sheet.jpg and out_dir/face_sheet.jpg (take row over
render row, the same frames, face crops at the same box).
"""
import os
import subprocess
import sys

import cv2
import numpy as np
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

MODEL = "/Volumes/T7/Hyenas AVT edit/_avt_work/models/selfie_multiclass_256x256.tflite"


def read(path):
    cap = cv2.VideoCapture(path)
    out = []
    while True:
        ok, f = cap.read()
        if not ok:
            break
        out.append(f)
    cap.release()
    return out


def main():
    take_p, mask_p, render_p, out_dir = sys.argv[1:5]
    os.makedirs(out_dir, exist_ok=True)
    take, mask, render = read(take_p), read(mask_p), read(render_p)
    print(f"frames: take {len(take)} mask {len(mask)} render {len(render)}")
    n = min(len(take), len(mask), len(render))
    h, w = render[0].shape[:2]
    print(f"render size {w}x{h}; take size {take[0].shape[1]}x{take[0].shape[0]}")
    seg = vision.ImageSegmenter.create_from_options(
        vision.ImageSegmenterOptions(base_options=mp_python.BaseOptions(model_asset_path=MODEL), output_confidence_masks=True)
    )
    k = np.ones((25, 25), np.uint8)
    rows = {"kept": [], "face": [], "generated": []}
    prev_t = prev_r = None
    flick = {"kept": [[], []], "face": [[], []], "generated": [[], []]}
    face_tiles_t, face_tiles_r, frame_tiles = [], [], []
    for i in range(n):
        t = cv2.resize(take[i], (w, h), interpolation=cv2.INTER_AREA)
        r = render[i]
        m = cv2.resize(cv2.cvtColor(mask[i], cv2.COLOR_BGR2GRAY), (w, h), interpolation=cv2.INTER_AREA)
        kept = cv2.erode((m > 200).astype(np.uint8), k) > 0
        gen = cv2.erode((m < 55).astype(np.uint8), k) > 0
        res = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(cv2.cvtColor(t, cv2.COLOR_BGR2RGB))))
        probs = np.stack([cv2.resize(c.numpy_view().astype(np.float32).squeeze(), (w, h)) for c in res.confidence_masks])
        face = (probs.argmax(0) == 3) & kept
        d = np.abs(t.astype(np.int16) - r.astype(np.int16)).mean(2)
        regions = {"kept": kept, "face": face, "generated": gen}
        for name, reg in regions.items():
            if reg.sum() > 100:
                rows[name].append(float(d[reg].mean()))
        if prev_t is not None:
            dt = np.abs(t.astype(np.int16) - prev_t.astype(np.int16)).mean(2)
            dr = np.abs(r.astype(np.int16) - prev_r.astype(np.int16)).mean(2)
            for name, reg in regions.items():
                if reg.sum() > 100:
                    flick[name][0].append(float(dt[reg].mean()))
                    flick[name][1].append(float(dr[reg].mean()))
        prev_t, prev_r = t, r
        if i % max(1, n // 8) == 0 and len(frame_tiles) < 8:
            frame_tiles.append(np.vstack([cv2.resize(t, (480, 270)), cv2.resize(r, (480, 270))]))
            ys, xs = np.where(face)
            if len(xs) > 100:
                cx, cy = int(xs.mean()), int(ys.mean())
                s = int(max(xs.max() - xs.min(), ys.max() - ys.min()) * 0.9)
                x0, y0 = max(0, cx - s), max(0, cy - s)
                x1, y1 = min(w, cx + s), min(h, cy + s)
                face_tiles_t.append(cv2.resize(t[y0:y1, x0:x1], (300, 300), interpolation=cv2.INTER_CUBIC))
                face_tiles_r.append(cv2.resize(r[y0:y1, x0:x1], (300, 300), interpolation=cv2.INTER_CUBIC))
    for name in rows:
        v = np.array(rows[name])
        ft, fr = np.array(flick[name][0]), np.array(flick[name][1])
        print(f"{name:10s} render vs take: mean {v.mean():6.2f}  worst frame {v.max():6.2f}   frame-to-frame change: take {ft.mean():5.2f}  render {fr.mean():5.2f}  (render/take {fr.mean() / max(ft.mean(), 1e-6):.2f}x, worst render frame {fr.max():.2f})")
    cv2.imwrite(os.path.join(out_dir, "frames_sheet.jpg"), np.hstack(frame_tiles), [cv2.IMWRITE_JPEG_QUALITY, 90])
    if face_tiles_t:
        cv2.imwrite(os.path.join(out_dir, "face_sheet.jpg"), np.vstack([np.hstack(face_tiles_t), np.hstack(face_tiles_r)]), [cv2.IMWRITE_JPEG_QUALITY, 92])
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", take_p, "-i", render_p, "-filter_complex",
         f"[0:v]scale={w}:{h}[a];[1:v]scale={w}:{h}[b];[a][b]hstack=inputs=2", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-an",
         os.path.join(out_dir, "side_by_side.mp4")],
        check=True,
    )


if __name__ == "__main__":
    main()
