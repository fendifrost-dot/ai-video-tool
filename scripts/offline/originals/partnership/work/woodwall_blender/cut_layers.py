"""Cut his bear emblems out of HIS picture of the wall, and the grey Benz out of the scene still, as RGBA layers (GrabCut
from boxes measured on the pictures), $0. The emblems keep his picture's own pixels: his artwork is not redrawn."""
import cv2, numpy as np, json
def cut(img, rect, name, iters=8, pad=12):
    x0, y0, x1, y1 = rect
    m = np.zeros(img.shape[:2], np.uint8); bg = np.zeros((1, 65), np.float64); fg = np.zeros((1, 65), np.float64)
    cv2.grabCut(img, m, (x0, y0, x1 - x0, y1 - y0), bg, fg, iters, cv2.GC_INIT_WITH_RECT)
    a = ((m == 1) | (m == 3)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(a, 8)
    a = (lab == (1 + np.argmax(st[1:, cv2.CC_STAT_AREA]))).astype(np.uint8)
    a = cv2.morphologyEx(a, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    inv = 1 - a; n, lab, st, _ = cv2.connectedComponentsWithStats(inv, 4)          # fill enclosed holes
    for k in range(1, n):
        x, y, w, h, ar = st[k]
        if x > x0 - 2 and y > y0 - 2 and x + w < x1 + 2 and y + h < y1 + 2: a[lab == k] = 1
    al = cv2.GaussianBlur(a.astype(np.float32), (0, 0), 1.0)
    ys, xs = np.nonzero(a); bx = [int(xs.min()) - pad, int(ys.min()) - pad, int(xs.max()) + pad, int(ys.max()) + pad]
    rgba = np.dstack([img, (al * 255).astype(np.uint8)])[bx[1]:bx[3], bx[0]:bx[2]]
    cv2.imwrite(f"layers/{name}.png", rgba); return bx
import os; os.makedirs("layers", exist_ok=True)
w = cv2.imread("ref/his_wall_picture_d6154460.jpg"); out = {"wall_size": [w.shape[1], w.shape[0]]}
for name, r in {"bear1": (232, 280, 645, 1005), "bear23": (662, 280, 1445, 1015), "bear4": (1515, 285, 1945, 1005)}.items():
    out[name] = cut(w, r, name)
c = cv2.imread("ref/gemini_wall_benz_7fc34514.jpg"); out["car_src_size"] = [c.shape[1], c.shape[0]]
out["car"] = cut(c, (735, 600, 1835, 1075), "car", 10)
json.dump(out, open("layers/layers.json", "w"), indent=1); print(json.dumps(out))
# check sheet: each layer over magenta
tiles = []
for n in ("bear1", "bear23", "bear4", "car"):
    L = cv2.imread(f"layers/{n}.png", cv2.IMREAD_UNCHANGED); a = L[..., 3:4] / 255.0
    t = (L[..., :3] * a + np.array([255, 0, 255]) * (1 - a)).astype(np.uint8); s = 500 / t.shape[0]
    tiles.append(cv2.resize(t, (int(t.shape[1] * s), 500)))
cv2.imwrite("layers/check.jpg", np.hstack(tiles))
