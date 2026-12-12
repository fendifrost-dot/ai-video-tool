"""Read a head (or the grey head ball) the way his head is read on the front take: dome left/right and top/forehead.
usage: read_ball2.py <image> <cx> <cy> <r> [label]   (pixels of that image)"""
import sys, numpy as np, cv2
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
im = cv2.imread(sys.argv[1]); cx, cy, r = map(float, sys.argv[2:5]); b = lin(im.astype(np.float32) / 255); L = 0.0722 * b[..., 0] + 0.7152 * b[..., 1] + 0.2126 * b[..., 2]
yy, xx = np.mgrid[:im.shape[0], :im.shape[1]]; ball = (xx - cx) ** 2 + (yy - cy) ** 2 < (0.97 * r) ** 2; row = (yy - (cy - r)) / (2 * r); band = ball & (row > 0.06) & (row < 0.30); half = np.sqrt(np.clip(r ** 2 - (yy - cy) ** 2, 0, None)); inner = np.abs(xx - cx) < 0.76 * half
lr = L[band & inner & (xx < cx)].mean() / L[band & inner & (xx > cx)].mean(); cw = np.abs(xx - cx) < 0.38 * r; tf = L[ball & cw & (row > 0.06) & (row < 0.18)].mean() / L[ball & cw & (row > 0.24) & (row < 0.36)].mean()
print(f"{sys.argv[5] if len(sys.argv) > 5 else sys.argv[1].split('/')[-1]}: dome left/right {lr:.3f}, top/forehead {tf:.3f}, level {L[band & inner].mean():.3f}")
