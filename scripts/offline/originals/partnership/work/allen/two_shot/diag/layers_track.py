"""Diagnosis: track three depth layers of the take separately (passenger headrest, rear seats, dashboard edge)
and print how differently they move. A flat cut-out glued to one of them cannot show that difference."""
import glob, sys
import cv2, numpy as np
takes = sorted(glob.glob("take/t_*.png"))
H, W = 720, 1280
def box(x0, y0, x1, y1):
    m = np.zeros((H, W), np.uint8); m[y0:y1, x0:x1] = 255; return m
layers = {"headrest": box(150, 400, 450, 700), "rear": box(455, 520, 985, 640), "mirror": box(500, 20, 1130, 330)}
crit = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 100, 1e-6)
res = {}
for name, reg in layers.items():
    A = np.eye(2, 3, dtype=np.float32); out = [A.copy()]; ccs = []
    prev = cv2.cvtColor(cv2.imread(takes[0]), cv2.COLOR_BGR2GRAY)
    for f in takes[1:]:
        g = cv2.cvtColor(cv2.imread(f), cv2.COLOR_BGR2GRAY)
        m = cv2.warpAffine(reg, A, (W, H), flags=cv2.INTER_NEAREST)
        Wm = np.eye(2, 3, dtype=np.float32)
        try:
            c, Wm = cv2.findTransformECC(prev, g, Wm, cv2.MOTION_EUCLIDEAN, crit, m, 5)
        except cv2.error:
            c = 0.0; Wm = np.eye(2, 3, dtype=np.float32)
        ccs.append(c)
        A = (np.vstack([Wm, [0, 0, 1]]) @ np.vstack([A, [0, 0, 1]]))[:2].astype(np.float32)
        out.append(A.copy()); prev = g
    res[name] = np.array(out)
    print(name, "match min %.3f median %.3f failed %d" % (min(ccs), np.median(ccs), sum(c == 0 for c in ccs)))
np.save("diag/layers.npy", res)
def centre(name, c):
    return np.array([A @ np.array([c[0], c[1], 1.0]) for A in res[name]])
ch = centre("headrest", (300, 550)); cr = centre("rear", (720, 580)); cm = centre("mirror", (800, 170))
print("frame  headrest dx,dy   rear dx,dy   mirror dx,dy   headrest-rear")
for k in range(0, 89, 8):
    dh, dr, dm = ch[k] - ch[0], cr[k] - cr[0], cm[k] - cm[0]
    print("%3d   %6.1f %6.1f   %6.1f %6.1f   %6.1f %6.1f   %6.1f %6.1f" % (k, *dh, *dr, *dm, *(dh - dr)))
rel = (ch - ch[0]) - (cr - cr[0])
print("headrest minus rear seats: x %.1f..%.1f px, y %.1f..%.1f px" % (rel[:, 0].min(), rel[:, 0].max(), rel[:, 1].min(), rel[:, 1].max()))
