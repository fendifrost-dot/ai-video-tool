#!/usr/bin/env python3
"""PREVIZ ONLY ($0, 5 Dec 2026): his card for a camera-move previz, from any of his four cameras. A rough cut-out (selfie
multiclass person mask + his white pillow keyed by colour, joined to him) on the camera's own 1080x1920 frame, straight
RGBA f_####.png. Never used in a delivered shot: the real shots use the matte and relight of the rap pipeline.
usage: previz_card.py <camera 6547|6548|6549|6550> <first song frame> <frames> <out dir>"""
import sys, os, subprocess, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
cam, s0, n, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]; os.makedirs(out, exist_ok=True)
OFF = {'6547': 18.113, '6548': 12.122, '6549': 10.166, '6550': 12.641}            # song = file - OFF (T7 sync/IMG_*.sync.json)
SRC = f'/Volumes/T7/MEDITATE AVT /PERFORMANCE SHOTS/IMG_{cam}.MOV'; W, H = 1080, 1920
M = '/Volumes/T7/Hyenas AVT edit/_avt_work/models'
seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=M + '/selfie_multiclass_256x256.tflite'), output_category_mask=True))
raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{s0 / 24 + OFF[cam]:.4f}', '-i', SRC, '-frames:v', str(n), '-vf', f'scale={W}:{H}:flags=area', '-r', '24',
                      '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], capture_output=True).stdout
fr = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3); assert len(fr) == n, (len(fr), n)
for i, im in enumerate(fr):
    cm = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(im, cv2.COLOR_BGR2RGB))).category_mask.numpy_view()
    p = (cm > 0).astype(np.uint8); nl, lab, st, _ = cv2.connectedComponentsWithStats(p)
    if nl > 1: k = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])); p = (lab == k).astype(np.uint8)
    ys, xs = np.where(p > 0); y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max(); ph, pw = y1 - y0, x1 - x0
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV); white = (hsv[..., 1] < 45) & (hsv[..., 2] > 140)
    zone = np.zeros_like(white); zone[int(y1 - 0.15 * ph):min(H, int(y1 + 0.25 * ph)), max(0, int(x0 - 0.10 * pw)):min(W, int(x1 + 0.10 * pw))] = True
    cand = (white & zone).astype(np.uint8); nl2, lab2, _, _ = cv2.connectedComponentsWithStats(cand); near = cv2.dilate(p, np.ones((25, 25), np.uint8)) > 0
    pil = np.isin(lab2, [j for j in range(1, nl2) if (near & (lab2 == j)).any()])
    a = ((p > 0) | pil).astype(np.float32); a = cv2.GaussianBlur(cv2.morphologyEx(a, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)), (0, 0), 1.2)
    cv2.imwrite(f'{out}/f_{i + 1:04d}.png', np.dstack([im, (a * 255).round().astype(np.uint8)]))
print('previz card', cam, 'song frames', s0, '-', s0 + n - 1, '->', out, '| face row/col of frame 1 for framing:', end=' ')
fl = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=M + '/face_landmarker.task'), num_faces=1, min_face_detection_confidence=0.2))
p0 = cv2.imread(f'{out}/f_0001.png', cv2.IMREAD_UNCHANGED)[..., 3] > 128; ys, xs = np.where(p0); y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max(); ph = y1 - y0
cy0, cy1, cx0, cx1 = max(0, y0 - 40), int(y0 + 0.40 * ph), max(0, x0 - 40), min(W, x1 + 40); crop = np.ascontiguousarray(fr[0][cy0:cy1, cx0:cx1]); sc = 640.0 / max(crop.shape[:2]); crop = cv2.resize(crop, None, fx=sc, fy=sc, interpolation=cv2.INTER_CUBIC)
r = fl.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(crop, cv2.COLOR_BGR2RGB))).face_landmarks
print('%.0f %.0f' % (cy0 + np.mean([q.y for q in r[0]]) * crop.shape[0] / sc, cx0 + np.mean([q.x for q in r[0]]) * crop.shape[1] / sc) if r else 'no face')
