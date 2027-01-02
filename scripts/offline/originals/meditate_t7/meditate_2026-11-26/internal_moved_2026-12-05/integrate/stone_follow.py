"""Does the plate's stone follow the set's camera move? Unbiased: the frame-1 patch is first warped by the FLOOR PLANE's
own mapping for that frame (from the move), so the floor's stretch under the rising camera is taken out; what is left is
the stone's slide against the geometry his card stands on. Scene pass only (no him, no grain). $0. 1 Dec 2026.
usage: stone_follow.py <scene pass dir f_%04d.png (4K)> <N>"""
import cv2, sys, math, numpy as np
d, N = sys.argv[1], int(sys.argv[2]); F, CX, CY, H = 1564.45, 540.0, 926.0, 1.0
def Rx(a): c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def Rz(a): c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
R0 = Rz(math.radians(180)) @ Rx(math.radians(90)); L0 = np.array([0, 0, H]); ease = lambda f: 0.5 * (1 - math.cos(math.pi * (f - 1) / 191.0))
def proj4k(u, v, f):
    t = ease(f); dd = H / ((v - CY) / F); wp = R0 @ np.array([(u - CX) / F * dd, -(v - CY) / F * dd, -dd]) + L0
    R = Rz(math.radians(180 + 0.6 * t)) @ Rx(math.radians(90 - 6.0 * t)); p = R.T @ (wp - np.array([-0.05 * t, -0.22 * t, H + 0.30 * t])); return 2 * (CX + F * p[0] / -p[2]), 2 * (CY - F * p[1] / -p[2])
g = lambda f: cv2.GaussianBlur(cv2.cvtColor(cv2.imread("%s/f_%04d.png" % (d, f)), cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 1.2)
f1 = g(1); frames = [f for f in (24, 48, 72, 96, 120, 144, 168, 192) if f <= N]; worst = 0
for name, u, v in (("lit stone left of the pillow", 170.0, 1575.0), ("stone at the pillow's foot, middle", 500.0, 1612.0), ("lit stone right of the pillow", 860.0, 1585.0), ("stone 0.5 m in front", 520.0, 1760.0)):
    hw, hh = 60.0, 36.0; q1 = np.float32([[u - hw, v - hh], [u + hw, v - hh], [u + hw, v + hh], [u - hw, v + hh]]); row = []
    for f in frames:
        s1 = np.float32([proj4k(a, b, 1) for a, b in q1]); sf = np.float32([proj4k(a, b, f) for a, b in q1]); Mh = cv2.getPerspectiveTransform(s1, sf); w = cv2.warpPerspective(f1, Mh, (2160, 3840), flags=cv2.INTER_CUBIC)
        x0, y0, x1, y1 = int(sf[:, 0].min()) + 8, int(sf[:, 1].min()) + 8, int(sf[:, 0].max()) - 8, int(sf[:, 1].max()) - 8; t = w[y0:y1, x0:x1]; im = g(f)[y0 - 24:y1 + 24, x0 - 24:x1 + 24]
        r = cv2.matchTemplate(im, t, cv2.TM_CCOEFF_NORMED); _, mx, _, loc = cv2.minMaxLoc(r); yy, xx = loc[1], loc[0]
        sub = lambda a, b, c: 0.5 * (a - c) / (a - 2 * b + c) if abs(a - 2 * b + c) > 1e-6 else 0.0
        dx = xx - 24 + (sub(r[yy, xx - 1], r[yy, xx], r[yy, xx + 1]) if 0 < xx < r.shape[1] - 1 else 0); dy = yy - 24 + (sub(r[yy - 1, xx], r[yy, xx], r[yy + 1, xx]) if 0 < yy < r.shape[0] - 1 else 0)
        row.append("%+.1f,%+.1f (%.2f)" % (dx, dy, mx)); worst = max(worst, abs(dx), abs(dy))
    print("%-36s off the move, x,y px at 4K (match), frames %s: %s" % (name, frames, "  ".join(row)), flush=True)
print("the stone's largest slide against the move: %.1f px at 4K" % worst)
