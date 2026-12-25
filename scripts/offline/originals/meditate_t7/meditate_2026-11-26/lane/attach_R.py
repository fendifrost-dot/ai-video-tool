"""The round-bulb stretch (frames 418-513) into hall metres through ITS OWN FLOOR, and the bulb's place. $0.
Rotation: the frames both reconstructions pose (380-411), rotation only. Floor: the lowest dense layer of the
stretch's own points, a plane fitted to it (gravity corrected by that plane). Scale: the phone's height over that
floor at frame 414 = its measured height at frame 411. Place: the phone at 414 = the phone at 411."""
import sys, json, numpy as np, cv2
d = sys.argv[1]; F, CX, CY = 1564.45, 540.0, 960.0
Fw, Ri = np.load(f"{d}/sfm_fwd.npz"), np.load(f"{d}/sfm_islR.npz")
tr = np.load(f"{d}/tracks.npz"); T, Fr = tr["track"], tr["frame"]
rot = lambda rv: cv2.Rodrigues(np.asarray(rv, np.float64))[0]; cen = lambda S, f: -rot(S["rvec"][f]).T @ S["tvec"][f]
As = [rot(Fw["rvec"][f]).T @ rot(Ri["rvec"][f]) for f in range(384, 412) if Fw["state"][f] == 2 and Ri["state"][f] == 2]
U, _, Vt = np.linalg.svd(sum(As)); A = U @ np.diag([1, 1, np.linalg.det(U @ Vt)]) @ Vt
sp = [np.degrees(np.arccos(np.clip((np.trace(a @ A.T) - 1) / 2, -1, 1))) for a in As]; print(f"rotation island -> hall from {len(As)} shared frames: they differ from their mean by median {np.median(sp):.2f} deg, worst {max(sp):.2f} deg")
first = {}; 
for t_, f_ in zip(T, Fr):
    if t_ not in first: first[int(t_)] = int(f_)
late = np.array([first[int(t_)] >= 418 for t_ in Ri["pt_id"]]); P = Ri["pt"][late] @ A.T; Cc = np.array([A @ cen(Ri, f) for f in range(414, 514)])
print("points first seen in the round-bulb stretch:", len(P))
# the floor: of all horizontal-ish planes, the lowest one many points lie on
z = P[:, 2]; lo = np.percentile(z, 0.5); hi = np.percentile(z, 60); bins = np.linspace(lo, hi, 80); hist, _ = np.histogram(z, bins); w = bins[1] - bins[0]
dense = np.flatnonzero(hist >= max(8, 0.35 * hist.max())); k = dense[0]; z0 = bins[k] + w / 2
print(f"heights (island units, up = hall up): lowest dense layer at {z0:.4f} ({hist[k]} points in a {w:.4f} bin; the busiest bin has {hist.max()}); phone at {Cc[0, 2]:.4f}..{Cc[:, 2].max():.4f}")
sel = np.abs(z - z0) < 2.5 * w
for _ in range(4):
    Q = P[sel]; c = Q.mean(0); _, _, Vv = np.linalg.svd(Q - c); n = Vv[2] * np.sign(Vv[2, 2]); dist = (P - c) @ n; sel = np.abs(dist) < 1.5 * w
tiltc = np.degrees(np.arccos(np.clip(n[2], -1, 1))); print(f"plane through that layer: {int(sel.sum())} points, its normal is {tiltc:.2f} deg off the carried-over 'up', thickness rms {np.sqrt(np.mean(dist[sel] ** 2)):.4f}")
# rotate so the plane's normal is exactly up
v = np.cross(n, [0, 0, 1.0]); sn = np.linalg.norm(v); G = np.eye(3) if sn < 1e-9 else cv2.Rodrigues(v / sn * np.arcsin(sn))[0]
A2 = G @ A; P2 = Ri["pt"] @ A2.T; zf = float((Ri["pt"][late][sel] @ A2.T)[:, 2].mean())
h414 = (A2 @ cen(Ri, 414))[2] - zf; H = float(cen(Fw, 411)[2]); s = H / h414
print(f"scale: phone {h414:.4f} island units over the floor at frame 414 = {H:.3f} m at frame 411  ->  1 unit = {s:.4f} m")
t = cen(Fw, 411) - s * (A2 @ cen(Ri, 414)); t[2] = -s * zf
toH = lambda X: s * (X @ A2.T) + t
print("phone path in hall metres (frame: X Y Z):", "; ".join(f"{f}: {toH(cen(Ri, f)).round(2).tolist()}" for f in (414, 430, 446, 462, 478, 494, 510)))
zz = toH(Ri["pt"][late])[:, 2]; print(f"heights of the stretch's points: 1 % {np.percentile(zz, 1):+.3f}  5 % {np.percentile(zz, 5):+.3f}  50 % {np.percentile(zz, 50):+.3f}  99 % {np.percentile(zz, 99):+.3f} m")
json.dump({"s": float(s), "R": A2.tolist(), "t": t.tolist()}, open(f"{d}/R_stretch_to_hall.json", "w"))
# ---- the bulb: its blown-out disc on every frame, the point nearest all rays
def blob(f, last):
    g = cv2.imread(f"fr1080/f_{f:04d}.jpg", cv2.IMREAD_GRAYSCALE); m = cv2.morphologyEx((g >= 252).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)); n_, lab, st, ce = cv2.connectedComponentsWithStats(m); best = None
    for k_ in range(1, n_):
        x, y, w_, h_, ar = st[k_]
        if ar < 4000 or not 0.75 < w_ / h_ < 1.33 or ar / (w_ * h_) < 0.68: continue                    # a disc
        if x <= 1 or y <= 1 or x + w_ >= 1079 or y + h_ >= 1919: continue
        if best is None or ar > best[2]: best = (ce[k_, 0], ce[k_, 1], ar, w_, h_)
    return best
D, C, rows = [], [], []
for f in list(range(418, 456)) + list(range(490, 508)):
    b = blob(f, None)
    if b is None or Ri["state"][f] != 2: continue
    Rc = rot(Ri["rvec"][f]) @ A2.T; dd = Rc.T @ np.array([(b[0] - CX) / F, (b[1] - CY) / F, 1.0]); D.append(dd / np.linalg.norm(dd)); C.append(toH(cen(Ri, f))); rows.append((f, b[0], b[1], (b[3] + b[4]) / 2))
D, C, rows = np.array(D), np.array(C), np.array(rows)
def nearest(D, C):
    M_ = np.zeros((3, 3)); v_ = np.zeros(3)
    for dd, c in zip(D, C): Q = np.eye(3) - np.outer(dd, dd); M_ += Q; v_ += Q @ c
    X = np.linalg.solve(M_, v_); return X, np.array([np.linalg.norm((np.eye(3) - np.outer(dd, dd)) @ (X - c)) for dd, c in zip(D, C)])
X, miss = nearest(D, C); e = rows[:, 0] < 470; Xa, _ = nearest(D[e], C[e]); Xb, _ = (nearest(D[~e], C[~e]) if (~e).sum() > 2 else (np.full(3, np.nan), None))
dist = np.linalg.norm(C - X, axis=1); dia = np.median(rows[:, 3] / F * dist)
print(f"ROUND BULB: X {X[0]:+.3f}  Y {X[1]:+.3f}  Z {X[2]:.3f} m from {len(D)} frames ({int(e.sum())} on the first pass, {int((~e).sum())} on the second); rays miss by median {np.median(miss) * 100:.1f} cm, max {miss.max() * 100:.1f} cm; widest angle between rays {np.degrees(np.arccos(np.clip((D @ D.T).min(), -1, 1))):.1f} deg")
print(f"   first pass alone {Xa.round(3)}, second pass alone {Xb.round(3)}; phone {dist.min():.2f}-{dist.max():.2f} m from it; glowing disc {dia * 100:.1f} cm across")
# the lamp's foot, picked on frame 436 (base disc centre), where its ray meets the floor
Rc = rot(Ri["rvec"][436]) @ A2.T; dd = Rc.T @ np.array([(637 - CX) / F, (1580 - CY) / F, 1.0]); c = toH(cen(Ri, 436)); foot = c + dd * (0.015 - c[2]) / dd[2]
print(f"   its foot on the floor (frame 436 pick): X {foot[0]:+.3f} Y {foot[1]:+.3f}; the bulb's centre is {np.hypot(*(X[:2] - foot[:2])) * 100:.1f} cm to the side of the foot and {X[2]:.2f} m up")
json.dump({"R_round_bulb": X.tolist(), "foot": foot.tolist(), "diameter_m": float(dia)}, open(f"{d}/light_R.json", "w"))
