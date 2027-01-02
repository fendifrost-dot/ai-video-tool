"""S05 (3 Dec 2026): bring this Beeble run's relight ratio onto the locked shot's by the cut. $0.
S05's frames 1-60 are lit from a new Beeble job; the locked shot's frame 1 from the 29 Nov job. On the 24 frames both
jobs cover (S05 61-84 = locked 1-24) the two ratios differ by a fixed pattern (job to job) plus frame noise. The fixed
pattern = the per-pixel median over those 24 frames of locked / new, blurred 6 px (he sits still: his head moves 1 px).
It is applied to S05's frames with a weight that eases from 0 at frame <start> to 1 at frame 60, so no frame steps and
the last frame carries the locked shot's light. join_ratio.py cannot do this: it fades between two sets over frames
both have, and S05's own 60 frames exist in one set only.
usage: join_to_locked.py <new dir> <locked dir> <out dir> <start frame> <alpha passes dir>"""
import sys, os, cv2, numpy as np
new, old, out, START, P = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5]; os.makedirs(out, exist_ok=True)
rd = lambda d, n: cv2.imread(os.path.join(d, "r_%04d.png" % n), cv2.IMREAD_UNCHANGED).astype(np.float32) / 16384.0
lum = lambda x: x @ np.array([0.0722, 0.7152, 0.2126], np.float32)
def link(src, n):
    dst = os.path.join(out, "r_%04d.png" % n)
    if os.path.lexists(dst): os.remove(dst)
    os.symlink(src, dst)
C = np.median(np.stack([rd(old, i) / np.maximum(rd(new, 60 + i), 1e-3) for i in range(1, 25)], 0), 0); C = np.clip(cv2.GaussianBlur(C, (0, 0), 6.0), 0.8, 1.25)
print("fixed pattern locked / new: mean %.4f, 1 %% %.3f, 99 %% %.3f" % (C.mean(), np.percentile(C, 1), np.percentile(C, 99)))
for j in range(1, 61):
    if j <= START: link(os.path.join(new, "r_%04d.png" % j), j); continue
    t = (j - START) / (60.0 - START); w = t * t * (3 - 2 * t); cv2.imwrite(os.path.join(out, "r_%04d.png" % j), np.clip(rd(new, j) * C ** w * 16384, 0, 65535).round().astype(np.uint16))
for i in range(1, 25): link(os.path.join(old, "r_%04d.png" % i), 60 + i)
a = cv2.imread(os.path.join(P, "Alpha", "Alpha_000060.png"), 0); m = cv2.erode((a > 250).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
d = [np.abs(lum(rd(out, j + 1)) - lum(rd(out, j)))[m].mean() for j in range(30, 62)]
print("frame-to-frame change of the joined ratio, frames 30-62: median %.4f, largest %.4f at %d -> %d; at the cut 60 -> 61 (locked frame 1): %.4f" % (np.median(d), max(d), 30 + int(np.argmax(d)), 31 + int(np.argmax(d)), d[30]))
