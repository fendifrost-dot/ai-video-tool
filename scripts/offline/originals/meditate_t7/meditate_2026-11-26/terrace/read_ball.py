"""Read the head ball of a terrace layout render the way his head is read in the take. usage: read_ball.py <png> ..."""
import sys, numpy as np, cv2
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
for p in sys.argv[1:]:
    im = cv2.imread(p); k = im.shape[1] / 1080; b = lin(im.astype(np.float32) / 255); L = 0.0722 * b[..., 0] + 0.7152 * b[..., 1] + 0.2126 * b[..., 2]
    cx, cy, r = (540 - 1564.45 * 0.056 / 2.63) * k, (926 - 1564.45 * (0.98 - 1.0) / 2.63) * k, 1564.45 * 0.11 / 2.63 * k; yy, xx = np.mgrid[:im.shape[0], :im.shape[1]]; ball = (xx - cx) ** 2 + (yy - cy) ** 2 < (0.97 * r) ** 2
    top = cy - r; row = (yy - top) / (2 * r); band = ball & (row > 0.06) & (row < 0.30); half = np.sqrt(np.clip(r ** 2 - (yy - cy) ** 2, 0, None)); inner = np.abs(xx - cx) < 0.76 * half
    lr = L[band & inner & (xx < cx)].mean() / L[band & inner & (xx > cx)].mean(); cw = np.abs(xx - cx) < 0.38 * r
    tf = L[ball & cw & (row > 0.06) & (row < 0.18)].mean() / L[ball & cw & (row > 0.24) & (row < 0.36)].mean()
    print(f"{p.split('/')[-1]}: head ball left/right {lr:.3f} (his 1.104), top/forehead {tf:.3f} (his 0.996), level {L[ball].mean():.3f}; sky/ground: top of frame {L[:int(60 * k)].mean():.2f}, floor in front {L[int(1750 * k):].mean():.2f}")
