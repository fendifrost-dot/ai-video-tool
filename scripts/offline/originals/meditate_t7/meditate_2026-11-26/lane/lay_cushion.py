"""The decorated cushion laid back onto the Blender hall frames, in place (the camera is locked). $0.
usage: lay_cushion.py <env_dir f_####.png> <decorated_rgba.png> <out_dir>
The cushion is the one Fendi asked for (27 Nov: "can we decorate it"), cut out of its photograph with its tassels.
Small stray specks of the cut-out that are not gold (not a tassel) are dropped."""
import sys, os, glob
import numpy as np, cv2
env, cut, out = sys.argv[1:4]; os.makedirs(out, exist_ok=True)
c = cv2.imread(cut, cv2.IMREAD_UNCHANGED); a = c[..., 3].astype(np.float32) / 255; rgb = c[..., :3].astype(np.float32)
m = (a > 0.5).astype(np.uint8); n, lab, st, _ = cv2.connectedComponentsWithStats(m); big = max(range(1, n), key=lambda i: st[i, 4]); hsv = cv2.cvtColor(c[..., :3], cv2.COLOR_BGR2HSV)
for i in range(1, n):
    if i == big: continue
    h = hsv[lab == i]; gold = ((h[:, 0] > 14) & (h[:, 0] < 34) & (h[:, 1] > 80)).mean()
    if st[i, 4] < 600 and gold < 0.5: a[cv2.dilate((lab == i).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0] = 0
files = sorted(glob.glob(os.path.join(env, "f_*.png")))
for f in files:
    im = cv2.imread(f, cv2.IMREAD_UNCHANGED)[..., :3]; sc = 257.0 if im.dtype == np.uint16 else 1.0
    o = im.astype(np.float32) * (1 - a[..., None]) + rgb * sc * a[..., None]
    cv2.imwrite(os.path.join(out, os.path.basename(f)), o.round().astype(im.dtype))
print("laid the cushion on", len(files), "frames")
