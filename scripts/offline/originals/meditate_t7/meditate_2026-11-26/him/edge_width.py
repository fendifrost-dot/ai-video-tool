"""How sharp are the sharpest edges of HIM and of the SCENE in one finished frame, in the same unit, $0. 28 Nov 2026.
usage: edge_width.py <frame.png|jpg (no grain)> <his alpha, same size, 8 or 16 bit>   prints the blur (sigma, px) each one's
strong edges correspond to (step height / peak slope / 2.507: exact for a clean step blurred by a Gaussian), and the
softening that would bring his to the scene's: sqrt(scene^2 - his^2). Only edges INSIDE him (matte eroded 25 px) and
only scene edges away from him (matte dilated 40 px), so his outline is in neither."""
import sys, numpy as np, cv2
im = cv2.imread(sys.argv[1]); al = cv2.imread(sys.argv[2], cv2.IMREAD_UNCHANGED); al = al[..., 3] if al.ndim == 3 else al; al = (al.astype(np.float32) / (65535 if al.dtype == np.uint16 else 255)) > 0.5
g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32); gs = cv2.GaussianBlur(g, (0, 0), 0.6); gx = cv2.Sobel(gs, cv2.CV_32F, 1, 0, ksize=3) / 8; gy = cv2.Sobel(gs, cv2.CV_32F, 0, 1, ksize=3) / 8; mag = np.hypot(gx, gy)
him = cv2.erode(al.astype(np.uint8), np.ones((51, 51), np.uint8)) > 0; ys0, xs0 = np.nonzero(al); box = np.zeros_like(al); box[max(ys0.min() - 500, 0):ys0.max() + 300, max(xs0.min() - 700, 0):xs0.max() + 700] = True
scene = box & ~(cv2.dilate(al.astype(np.uint8), np.ones((81, 81), np.uint8)) > 0)
def widths(region):
    m = mag * region; thr = np.percentile(mag[region], 99.0); loc = (m >= cv2.dilate(m, np.ones((5, 5), np.uint8))) & (m > thr); ys, xs = np.nonzero(loc); out = []
    for y, x in zip(ys[::3], xs[::3]):
        ux, uy = gx[y, x] / mag[y, x], gy[y, x] / mag[y, x]; t = np.arange(-7, 8, dtype=np.float32); px = x + t * ux; py = y + t * uy
        if px.min() < 1 or py.min() < 1 or px.max() > g.shape[1] - 2 or py.max() > g.shape[0] - 2: continue
        prof = cv2.remap(g, px[None, :].astype(np.float32), py[None, :].astype(np.float32), cv2.INTER_LINEAR)[0]; step = abs(prof[-3:].mean() - prof[:3].mean()); slope = np.abs(np.diff(prof)).max()
        if step > 25: out.append(step / slope / 2.507)
    return np.array(out)
wh, ws = widths(him), widths(scene); f = lambda w: "n %d: sharpest tenth %.2f px, median %.2f px" % (len(w), np.percentile(w, 10), np.median(w))
print("him  ", f(wh)); print("scene", f(ws))
for nm, q in (("sharpest tenth", 10), ("median", 50)):
    h, s = np.percentile(wh, q), np.percentile(ws, q); print("  by the %s: softening that brings him to the scene = %.2f px" % (nm, np.sqrt(max(s * s - h * h, 0))))
