#!/usr/bin/env python3
"""Right (full-body) figure face landmarks per frame, from the v1c render (same right-body placement as v1d/v1e), YuNet (OpenCV FaceDetectorYN, opencv_zoo
face_detection_yunet_2023mar). Keeps the largest face with box x>1300 & w>=100 (the right head; small faces = memory photos / plate). Writes
right_face_landmarks.json {sf: {eyes:[[x,y],[x,y]], nose:[x,y], mouth:[[x,y],[x,y]], box:[x,y,w,h], conf, frontal}} ; frames without a detection are absent (profile -> v1c PRB fallback).
frontal = conf * (eye distance / face width) * (1 - |nose_x - eye_mid_x| / eye distance)."""
import cv2, numpy as np, subprocess, json, os
D = os.path.dirname(os.path.abspath(__file__)); V = f'{D}/../verse_v9look_v1c.mp4'; W, H, X0 = 800, 720, 1120
det = cv2.FaceDetectorYN.create(f'{D}/face_detection_yunet_2023mar.onnx', '', (W, H), 0.6, 0.3, 50)
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', V, '-vf', f'crop={W}:{H}:{X0}:0', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], stdout=subprocess.PIPE)
out = {}; i = 0
while True:
    b = p.stdout.read(W * H * 3)
    if len(b) < W * H * 3: break
    sf = 3070 + i; i += 1
    _, f = det.detect(np.frombuffer(b, np.uint8).reshape(H, W, 3))
    if f is None: continue
    f = [r for r in f if r[0] + X0 > 1300 and r[2] >= 100]
    if not f: continue
    r = max(f, key=lambda r: r[2] * r[3]); P = lambda a, b_: [round(float(r[a]) + X0, 1), round(float(r[b_]), 1)]
    e1, e2, no = np.array(P(4, 5)), np.array(P(6, 7)), np.array(P(8, 9)); ed = float(np.hypot(*(e2 - e1)))
    out[sf] = dict(eyes=[P(4, 5), P(6, 7)], nose=P(8, 9), mouth=[P(10, 11), P(12, 13)], box=[round(float(r[0]) + X0), round(float(r[1])), round(float(r[2])), round(float(r[3]))], conf=round(float(r[14]), 3),
                   frontal=round(float(r[14]) * ed / max(float(r[2]), 1) * (1 - abs(float(no[0] - (e1[0] + e2[0]) / 2)) / max(ed, 1)), 3))
json.dump(out, open(f'{D}/right_face_landmarks.json', 'w'))
best = max(out.items(), key=lambda kv: kv[1]['frontal'] if kv[1]['box'][2] >= 120 else 0)
print(len(out), 'frames with a right-head face; most frontal (w>=120):', best[0], best[1])
