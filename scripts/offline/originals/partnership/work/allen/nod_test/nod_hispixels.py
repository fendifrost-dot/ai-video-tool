"""TEST: keep the still's OWN pixels and only move them the way LivePortrait moved its render.

LivePortrait redraws the face inside its mask even with no motion. Here its frames are used only as a motion
guide: dense optical flow from its rest frame to each frame is applied to the approved still. Where nothing
moves the output is the still, bit for bit (printed).

usage: nod_hispixels.py <still.png> <liveportrait_frames_dir> <out_dir>
"""
import glob
import os
import sys

import cv2
import numpy as np

still_p, lp_dir, out_dir = sys.argv[1:4]
os.makedirs(out_dir, exist_ok=True)
still = cv2.imread(still_p)
h, w = still.shape[:2]
files = sorted(glob.glob(os.path.join(lp_dir, "f_*.png")))
mask = cv2.imread(os.path.join(lp_dir, "mask.png"), 0).astype(np.float32) / 255.0
rest = cv2.cvtColor(cv2.imread(files[0]), cv2.COLOR_BGR2GRAY)
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
dis.setFinestScale(0)
gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
peak, same = 0.0, 0
for i, f in enumerate(files):
    cur = cv2.cvtColor(cv2.imread(f), cv2.COLOR_BGR2GRAY)
    if np.array_equal(cur, rest):
        out, mag = still.copy(), 0.0
    else:
        # backward flow: for each pixel of the moved frame, where it came from in the rest frame
        flow = dis.calc(cur, rest, None)
        flow = cv2.GaussianBlur(flow, (0, 0), 3.0) * mask[..., None]
        m = np.linalg.norm(flow, axis=2)
        mag = float(np.percentile(m[mask > 0.5], 99))
        flow[m < 0.05] = 0
        out = cv2.remap(still, gx + flow[..., 0], gy + flow[..., 1], cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
        untouched = (flow[..., 0] == 0) & (flow[..., 1] == 0)
        out[untouched] = still[untouched]
    peak = max(peak, mag)
    same += int(np.array_equal(out, still))
    cv2.imwrite(os.path.join(out_dir, os.path.basename(f)), out)
print(f"frames {len(files)}; identical to the still: {same}; largest head movement (99th pct inside the mask): {peak:.1f} px")
