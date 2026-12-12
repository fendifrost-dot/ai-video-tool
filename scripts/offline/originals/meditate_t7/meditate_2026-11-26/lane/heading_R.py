"""Fix the round-bulb stretch's compass heading and place with the laptop on the chair, which shows both in that
stretch (frames 466, 484) and from the tripod spot (frames 608, 610, posed from the grey panel's run). $0.
Unknown: a turn about the vertical and a slide on the floor (3 numbers). Gravity and scale stay from the floor.
Test: the same fit with the scale left free; it should come back near 1."""
import sys, json, numpy as np, cv2
from scipy.optimize import least_squares
d = sys.argv[1]; F, CX, CY = 1564.45, 540.0, 960.0
Bw, Ri = np.load(f"{d}/sfm_bwd.npz"), np.load(f"{d}/sfm_islR.npz"); J = json.load(open(f"{d}/R_stretch_to_hall.json")); s, A, t = J["s"], np.array(J["R"]), np.array(J["t"])
tr = np.load(f"{d}/tracks.npz"); T, Fr, XY = tr["track"], tr["frame"], tr["xy"].astype(np.float64); bnd = np.searchsorted(Fr, np.arange(841))
rot = lambda rv: cv2.Rodrigues(np.asarray(rv, np.float64))[0]; cen = lambda S, f: -rot(S["rvec"][f]).T @ S["tvec"][f]; toH = lambda X: s * (X @ A.T) + t
close = {466: [(311, 525), (561, 478), (596, 652), (350, 693)], 484: [(523, 572), (775, 534), (798, 699), (546, 736)]}       # TL TR BR BL
far = {608: [(502, 1476), (671, 1439), (699, 1547), (517, 1571)], 610: [(613, 1409), (783, 1376), (806, 1473), (631, 1506)], 606: [(352, 1520), (529, 1478), (549, 1579), None]}
pid = {int(t_): k for k, t_ in enumerate(Ri["pt_id"])}
# the screen's plane: the stretch's own 3D points that fall inside the screen on frame 466
ids, xy = T[bnd[466]:bnd[467]], XY[bnd[466]:bnd[467]]; quad = np.array(close[466], np.float32)
inq = np.array([cv2.pointPolygonTest(quad, (float(x), float(y)), False) > 0 for x, y in xy]); Pq = np.array([toH(Ri["pt"][pid[int(t_)]]) for t_, q in zip(ids, inq) if q and int(t_) in pid])
c = np.median(Pq, 0); keep = np.linalg.norm(Pq - c, axis=1) < 0.35; _, _, Vv = np.linalg.svd(Pq[keep] - Pq[keep].mean(0)); n = Vv[2]; c = Pq[keep].mean(0)
print(f"laptop screen: {int(keep.sum())} reconstructed points on it, plane thickness rms {np.sqrt(np.mean(((Pq[keep] - c) @ n) ** 2)) * 100:.1f} cm, centre {c.round(3)}")
corners = []
for f, pk in close.items():
    Rc = rot(Ri["rvec"][f]) @ A.T; C = toH(cen(Ri, f)); row = []
    for (u, v) in pk: dd = Rc.T @ np.array([(u - CX) / F, (v - CY) / F, 1.0]); row.append(C + dd * ((c - C) @ n) / (dd @ n))
    corners.append(row)
corners = np.array(corners); L = corners.mean(0); print(f"   its corners from the two close frames agree to {np.linalg.norm(corners[0] - corners[1], axis=1).max() * 100:.1f} cm; screen {np.linalg.norm(L[1] - L[0]) * 100:.1f} x {np.linalg.norm(L[3] - L[0]) * 100:.1f} cm")
piv = toH(cen(Ri, 414))
def move(X, p):
    th, tx, ty = p[:3]; k = p[3] if len(p) > 3 else 1.0; cth, sth = np.cos(th), np.sin(th); Rz = np.array([[cth, -sth, 0], [sth, cth, 0], [0, 0, 1.0]])
    Y = (X - piv) @ Rz.T * k + piv + [tx, ty, 0]; Y[..., 2] = X[..., 2] * k; return Y
def res(p):
    r = []; Y = move(L, p)
    for f, pk in far.items():
        R_, tv = rot(Bw["rvec"][f]), Bw["tvec"][f]
        for X, q in zip(Y, pk):
            if q is None: continue
            x = R_ @ X + tv; r += [F * x[0] / x[2] + CX - q[0], F * x[1] / x[2] + CY - q[1]]
    return np.array(r)
r0 = res(np.zeros(3)); best = None
for th0 in np.radians(np.arange(-60, 61, 10)):
    q = least_squares(res, [th0, 0, 0], loss="soft_l1", f_scale=6.0)
    if best is None or q.cost < best.cost: best = q
p = best.x; r = res(p); q4 = least_squares(res, [p[0], p[1], p[2], 1.0], loss="soft_l1", f_scale=6.0)
print(f"before: the laptop lands {np.sqrt(np.mean(r0 ** 2)):.0f} px rms from where the tripod frames show it")
print(f"fit: turn {np.degrees(p[0]):+.2f} deg about the vertical, slide X {p[1] * 100:+.1f} cm Y {p[2] * 100:+.1f} cm  ->  {np.sqrt(np.mean(r ** 2)):.1f} px rms on {len(r) // 2} corner sightings (per frame: " + ", ".join(f"{f}: {np.sqrt(np.mean(res(p)[i:i + 8] ** 2)):.1f}" for f, i in ((608, 0), (610, 8))) + ")")
print(f"test with the scale left free: scale x{q4.x[3]:.3f}, turn {np.degrees(q4.x[0]):+.2f} deg, slide {q4.x[1] * 100:+.1f} / {q4.x[2] * 100:+.1f} cm, {np.sqrt(np.mean(res(q4.x) ** 2)):.1f} px")
Lr = json.load(open(f"{d}/light_R.json")); X = move(np.array(Lr["R_round_bulb"]), p); ft = move(np.array(Lr["foot"]), p); X4 = move(np.array(Lr["R_round_bulb"]), q4.x)
print(f"ROUND BULB after the heading fix: X {X[0]:+.3f}  Y {X[1]:+.3f}  Z {X[2]:.3f} m  (with the free scale it would be {X4.round(3)}: {np.linalg.norm(X - X4) * 100:.1f} cm away); its foot X {ft[0]:+.3f} Y {ft[1]:+.3f}")
x = rot(Bw["rvec"][610]) @ X + Bw["tvec"][610]; print(f"check: on frame 610 this puts the bulb at pixel ({F * x[0] / x[2] + CX:.0f}, {F * x[1] / x[2] + CY:.0f}); the clip shows its glare cut by the bottom edge around (1041, 1894+)")
for f in (0, 700): x = rot(Bw["rvec"][700]) @ X + Bw["tvec"][700]
print(f"check: from the tripod (frame 700) the bulb would sit at pixel ({F * x[0] / x[2] + CX:.0f}, {F * x[1] / x[2] + CY:.0f}) of 1080 x 1920: {'OUT of frame, as the clip shows' if not (0 < F * x[0] / x[2] + CX < 1080 and 0 < F * x[1] / x[2] + CY < 1920) else 'IN frame (the clip does not show it there)'}")
phone = np.array([move(toH(cen(Ri, f)), p) for f in (414, 446, 478, 510)]); print("phone path after the fix:", phone.round(2).tolist())
json.dump({"R_round_bulb": X.tolist(), "foot": ft.tolist(), "diameter_m": Lr["diameter_m"], "fit": p.tolist(), "free_scale": float(q4.x[3]), "alt_free_scale": X4.tolist()}, open(f"{d}/light_R.json", "w"))
