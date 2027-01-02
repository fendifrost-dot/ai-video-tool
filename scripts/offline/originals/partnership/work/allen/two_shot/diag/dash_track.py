import glob, sys
sys.path.insert(0, "diag")
import cv2, numpy as np
from dash_seg import dash_mask
takes = sorted(glob.glob("take/t_*.png")); H, W = 720, 1280
ref = cv2.imread(takes[0]); m0, _ = dash_mask(ref)
edge = cv2.morphologyEx(m0, cv2.MORPH_GRADIENT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61)))
edge[:, 930:] = 0                                   # his face crosses the right end
crit = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 100, 1e-6)
A = np.eye(2, 3, dtype=np.float32); As = [A.copy()]; ccs = []
prev = cv2.cvtColor(ref, cv2.COLOR_BGR2GRAY)
for f in takes[1:]:
    g = cv2.cvtColor(cv2.imread(f), cv2.COLOR_BGR2GRAY)
    m = cv2.warpAffine(edge, A, (W, H), flags=cv2.INTER_NEAREST)
    Wm = np.eye(2, 3, dtype=np.float32)
    try:
        c, Wm = cv2.findTransformECC(prev, g, Wm, cv2.MOTION_TRANSLATION, crit, m, 3)
    except cv2.error:
        c = 0.0; Wm = np.eye(2, 3, dtype=np.float32)
    ccs.append(c); A = A.copy(); A[:, 2] += Wm[:, 2]; As.append(A.copy()); prev = g
As = np.array(As); np.save("diag/dash_track.npy", As)
print("dash edge match min %.3f median %.3f failed %d" % (min(ccs), np.median(ccs), sum(c == 0 for c in ccs)))
tops = np.load("diag/dash_tops.npy")
left = np.array([np.argmax(t < H) if (t < H).any() else W for t in tops])
good = [k for k in range(89) if 200 < left[k] < 400 and tops[k][800] > 600]
pred = left[0] + As[:, 0, 2]
err = np.array([pred[k] - left[k] for k in good])
print("frames where the per-frame outline is usable:", len(good), " tracked left end vs per-frame outline: mean %.1f, worst %.1f px" % (np.abs(err).mean(), np.abs(err).max()))
print("tracked dx:", np.round(As[::6, 0, 2]).tolist()); print("tracked dy:", np.round(As[::6, 1, 2]).tolist())
print("err by frame:", [(k, int(round(pred[k] - left[k]))) for k in good[::5]])
tiles = []
for k in (0, 7, 9, 12, 16, 20, 30, 50, 70, 88):
    img = cv2.imread(takes[k]); m = cv2.warpAffine(m0, As[k], (W, H), flags=cv2.INTER_NEAREST)
    c, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cv2.drawContours(img, c, -1, (0, 255, 0), 2)
    cv2.putText(img, str(k), (20, 450), 0, 1.5, (255, 255, 255), 3); tiles.append(cv2.resize(img[400:], (640, 160)))
cv2.imwrite("diag/dash_tracked.jpg", np.vstack([np.hstack(tiles[:5]), np.hstack(tiles[5:])]), [cv2.IMWRITE_JPEG_QUALITY, 85])
