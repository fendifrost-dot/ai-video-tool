"""A lamp's place in hall metres from its bright core on several posed frames of the lighting clip. $0.
usage: light_from_path.py <sfm.npz> <frames dir> <name> <first> <last> <x0,y0,x1,y1 search box at the first frame | auto>
        [--step 2] [--thr 252] [--also sfm2.npz first last box]
Per frame: the blown-out blob nearest the last one found (so a second lamp or a lit wall is not picked up), its
centre and size. The lamp = the point nearest all those rays; the spread printed is the rays' miss distance and the
answer from each half of the frames alone."""
import sys, os, numpy as np, cv2
F, CX, CY = 1564.45, 540.0, 960.0
def rot(rv): return cv2.Rodrigues(np.asarray(rv, np.float64))[0]
def blobs(fdir, a, b, box, step, thr):
    out = []; last = None
    for i in range(a, b + 1, step):
        g = cv2.imread(os.path.join(fdir, f"f_{i:04d}.jpg"), cv2.IMREAD_GRAYSCALE); m = (g >= thr).astype(np.uint8); m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        n, lab, st, cen = cv2.connectedComponentsWithStats(m); best = None
        for k in range(1, n):
            x, y, w, h, ar = st[k]
            if ar < 300: continue
            if last is None:
                if not (box[0] <= cen[k, 0] <= box[2] and box[1] <= cen[k, 1] <= box[3]): continue
                d = -ar
            else:
                d = np.hypot(cen[k, 0] - last[0], cen[k, 1] - last[1])
                if d > 90 or not (0.5 < ar / last[2] < 2.0): continue
            if best is None or d < best[0]: best = (d, k)
        if best is None: continue
        k = best[1]; x, y, w, h, ar = st[k]
        if x <= 1 or y <= 1 or x + w >= 1079 or y + h >= 1919: last = (cen[k, 0], cen[k, 1], ar); continue      # cut by the frame edge: not a centre
        out.append((i, cen[k, 0], cen[k, 1], w, h, ar)); last = (cen[k, 0], cen[k, 1], ar)
    return np.array(out)
def rays(S, B):
    D, C = [], []
    for i, x, y, *_ in B:
        i = int(i)
        if S["state"][i] not in (1, 2): continue
        R = rot(S["rvec"][i]); d = R.T @ np.array([(x - CX) / F, (y - CY) / F, 1.0]); D.append(d / np.linalg.norm(d)); C.append(-R.T @ S["tvec"][i])
    return np.array(D), np.array(C)
def nearest(D, C):
    A = np.zeros((3, 3)); b = np.zeros(3)
    for d, c in zip(D, C): M = np.eye(3) - np.outer(d, d); A += M; b += M @ c
    X = np.linalg.solve(A, b); miss = np.array([np.linalg.norm((np.eye(3) - np.outer(d, d)) @ (X - c)) for d, c in zip(D, C)]); return X, miss
a = sys.argv; S = np.load(a[1]); fdir, name, f0, f1 = a[2], a[3], int(a[4]), int(a[5]); box = [float(v) for v in a[6].split(",")]
step = int(a[a.index("--step") + 1]) if "--step" in a else 2; thr = int(a[a.index("--thr") + 1]) if "--thr" in a else 252
B = blobs(fdir, f0, f1, box, step, thr); D, C = rays(S, B); src = [f"{os.path.basename(a[1])} {f0}-{f1}: {len(D)} rays"]
if "--also" in a:
    j = a.index("--also"); S2 = np.load(a[j + 1]); B2 = blobs(fdir, int(a[j + 2]), int(a[j + 3]), [float(v) for v in a[j + 4].split(",")], step, thr); D2, C2 = rays(S2, B2)
    src.append(f"{os.path.basename(a[j + 1])} {a[j + 2]}-{a[j + 3]}: {len(D2)} rays"); X1, _ = nearest(D, C) if len(D) > 2 else (None, None); D, C = np.vstack([D, D2]), np.vstack([C, C2]); B = np.vstack([B, B2])
X, miss = nearest(D, C); h = len(D) // 2; Xa, _ = nearest(D[:h], C[:h]); Xb, _ = nearest(D[h:], C[h:])
ang = np.degrees(np.arccos(np.clip((D @ D.T).min(), -1, 1))); dist = np.linalg.norm(C - X, axis=1)
size = np.median([max(w, hh) / F * dd for (i, x, y, w, hh, ar), dd in zip(B[:len(dist)], dist)])
print(f"{name}: X {X[0]:+.3f}  Y {X[1]:+.3f}  Z {X[2]:.3f} m   ({'; '.join(src)})")
print(f"   rays miss it by median {np.median(miss) * 100:.1f} cm, max {miss.max() * 100:.1f} cm; widest angle between rays {ang:.1f} deg; phone {dist.min():.2f}-{dist.max():.2f} m from it; first half {Xa.round(3)}  second half {Xb.round(3)}  (apart {np.linalg.norm(Xa - Xb) * 100:.1f} cm)")
print(f"   bright core about {size * 100:.0f} cm across; distance from his hips (origin, z 0 = floor) {np.linalg.norm(X):.2f} m; from his head (0, 0, 0.98): {np.linalg.norm(X - [0, 0, 0.98]):.2f} m")
