"""Does the pillow stay on its stone through the move? Read from HIS MATTE, not from colour. $0. 1 Dec 2026.
pillow_creep.py finds the pillow's foot as the lowest red pixel; with the pillow's rim in shade on a dark shadow that
test misreads single points (c12: +49.8 on one point of frame 24, -17.1 on another of frame 48 after a brightness gate).
Here: the foot = the lowest pixel of his card pass's alpha in that column (the frames the compositor lays in), against
where the crane move puts the stone point under it; and the stone's own texture is followed on LIT stone left and right
of his shadow in the finished file.
usage: foot_lock.py <card pass dir f_%04d.png> <finished.mp4> <foot npy (scaled)> <N>"""
import cv2, sys, math, numpy as np
fgd, src, foot, N = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]); F, CX, CY, H = 1564.45, 540.0, 926.0, 1.0
def Rx(a): c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def Rz(a): c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
R0 = Rz(math.radians(180)) @ Rx(math.radians(90)); L0 = np.array([0, 0, H]); ease = lambda f: 0.5 * (1 - math.cos(math.pi * (f - 1) / 191.0))
def proj4k(u, v, f):
    t = ease(f); d = H / ((v - CY) / F); wp = R0 @ np.array([(u - CX) / F * d, -(v - CY) / F * d, -d]) + L0
    R = Rz(math.radians(180 + 0.6 * t)) @ Rx(math.radians(90 - 6.0 * t)); p = R.T @ (wp - np.array([-0.05 * t, -0.22 * t, H + 0.30 * t])); return 2 * (CX + F * p[0] / -p[2]), 2 * (CY - F * p[1] / -p[2])
fc, fr = np.load(foot); n = len(fc); idx = [int(v) for v in np.linspace(15, n - 40, 8)]; frames = [f for f in (1, 12, 24, 36, 48, 60, 72, 84, 96, 108, 120, 144, 168, 192) if f <= N]
worst = 0; base = None
for f in frames:
    a = cv2.imread("%s/f_%04d.png" % (fgd, f), cv2.IMREAD_UNCHANGED)[..., 3] > 32768; out = []
    for k in idx:
        x, y = proj4k(float(fc[k]), float(fr[k]), f); xi = int(round(x - 0.5)); col = a[int(y) - 120:int(y) + 120, xi - 1:xi + 2].all(1); yy = np.nonzero(col)[0]; out.append((yy.max() + 1 + int(y) - 120) - y if len(yy) else np.nan)
    out = np.array(out); base = out if base is None else base; d = out - base; worst = max(worst, float(np.nanmax(np.abs(d)))); print("frame %3d  pillow foot against its stone point, change since frame 1 (8 points, left to right): %s" % (f, " ".join("%+5.1f" % v for v in d)), flush=True)
print("largest slide of the pillow's foot on its stone point: %.1f px at 4K (matte against the move)" % worst)
cap = cv2.VideoCapture(src); fs = {}; i = 0
while True:
    ok, im = cap.read()
    if not ok: break
    i += 1
    if i in frames: fs[i] = cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 1.5)
ws = 0
for name, u, v in (("lit stone left of him", 150.0, 1560.0), ("lit stone right of him", 880.0, 1580.0), ("lit stone far right", 960.0, 1700.0)):
    x1, y1 = proj4k(u, v, 1); t = fs[1][int(y1) - 50:int(y1) + 50, int(x1) - 80:int(x1) + 80]; row = []
    for f in frames[1:]:
        x, y = proj4k(u, v, f); y0, x0 = int(y) - 50 - 30, int(x) - 80 - 30
        if y0 < 0 or x0 < 0 or y0 + 160 > fs[f].shape[0] or x0 + 220 > fs[f].shape[1]: row.append("out"); continue
        r = cv2.matchTemplate(fs[f][y0:y0 + 160, x0:x0 + 220], t, cv2.TM_CCOEFF_NORMED); _, mx, _, loc = cv2.minMaxLoc(r); dx, dy = loc[0] - 30 - (int(x1) - x1) + (int(x) - x), loc[1] - 30 - (int(y1) - y1) + (int(y) - y); row.append("%+.0f,%+.0f" % (dx, dy)); ws = max(ws, abs(dx), abs(dy)) if mx > 0.5 else ws
    print("%-24s off the move (x,y) at frames %s: %s" % (name, frames[1:], " ".join(row)))
print("the stone's own texture stays within %.0f px of the move" % ws)
