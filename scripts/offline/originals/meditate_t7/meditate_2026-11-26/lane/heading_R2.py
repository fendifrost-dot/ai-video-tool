"""Round-bulb stretch: compass heading from the tripod side, by hand-picked points (28 Nov 2026). $0.
Frame 614 (phone near the tripod, place from the end run): its rotation rebuilt from two things that do not depend
on the weak end-run rotation: the white door's knob (its 3D place measured on the anchored frames 626 and 700) and
the doorway's jamb edge, which is plumb. Then the laptop's four corners on frame 614 turn the stretch about the
phone's place at frame 414 (= frame 411 of the measured path) until the laptop lies where frame 614 shows it."""
import sys, json, numpy as np, cv2
from scipy.optimize import least_squares
d = sys.argv[1]; F, CX, CY = 1564.45, 540.0, 960.0
Bw, Ri = np.load(f"{d}/sfm_bwd.npz"), np.load(f"{d}/sfm_islR.npz"); J = json.load(open(f"{d}/R_stretch_to_hall.json")); s, A, t = J["s"], np.array(J["R"]), np.array(J["t"])
rot = lambda rv: cv2.Rodrigues(np.asarray(rv, np.float64))[0]; cen = lambda S, f: -rot(S["rvec"][f]).T @ S["tvec"][f]; toH = lambda X: s * (X @ A.T) + t
def ray(S, f, uv): R_ = rot(S["rvec"][f]); dd = R_.T @ np.array([(uv[0] - CX) / F, (uv[1] - CY) / F, 1.0]); return cen(S, f), dd / np.linalg.norm(dd)
def floor(S, f, uv, z=0.0): c, dd = ray(S, f, uv); return c + dd * (z - c[2]) / dd[2]
p1, p2 = floor(Bw, 700, (820, 1252), 0.01), floor(Bw, 700, (1050, 1365), 0.01); wdir = (p2 - p1) / np.linalg.norm(p2 - p1); n = np.array([-wdir[1], wdir[0], 0.0])
print(f"white door's foot on the floor: {p1.round(3)} -> {p2.round(3)}; it runs at {np.degrees(np.arctan2(wdir[1], wdir[0])) % 180:.1f} deg (back wall 33.5)")
kn = []
for f, uv in ((626, (892, 874)), (700, (1054, 842))): c, dd = ray(Bw, f, uv); kn.append(c + dd * ((p1 - c) @ n) / (dd @ n))
kn = np.array(kn); knob = kn.mean(0); print(f"door knob: {knob.round(3)} (the two anchored frames agree to {np.linalg.norm(kn[0] - kn[1]) * 100:.1f} cm); bottle on the floor: {floor(Bw, 800, (1062, 1385)).round(3)}")
# frame 614: rotation from the knob's bearing and a plumb jamb edge
C = np.mean([cen(Bw, f) for f in (612, 613, 614, 615, 616)], 0); print("phone at frame 614 (end run, mean of 612-616):", C.round(3))
kd = np.array([(319 - CX) / F, (1161 - CY) / F, 1.0]); kd /= np.linalg.norm(kd); kw = (knob - C) / np.linalg.norm(knob - C)
a, b = np.array([(408 - CX) / F, (487 - CY) / F, 1.0]), np.array([(646 - CX) / F, (1653 - CY) / F, 1.0]); pl = np.cross(a, b); pl /= np.linalg.norm(pl)    # the plane of the plumb edge, in camera axes
def Rof(p): return rot(p)
def res(p): R_ = Rof(p); return np.r_[(R_ @ kw - kd) * 300, (pl @ (R_ @ np.array([0, 0, 1.0]))) * 300]
R0 = rot(Bw["rvec"][614]); q = least_squares(res, cv2.Rodrigues(R0)[0].ravel()); R614 = Rof(q.x); dR = R614 @ R0.T
print(f"frame 614 rotation rebuilt: {np.degrees(np.arccos(np.clip((np.trace(dR) - 1) / 2, -1, 1))):.1f} deg away from the end run's own (residual {np.abs(q.fun).max():.3f})")
# the laptop, in the stretch (as attached), and on frame 614
Lj = json.load(open(f"{d}/laptop_corners.json")) if False else None
tr = np.load(f"{d}/tracks.npz"); T, Fr, XY = tr["track"], tr["frame"], tr["xy"].astype(np.float64); bnd = np.searchsorted(Fr, np.arange(841)); pid = {int(t_): k for k, t_ in enumerate(Ri["pt_id"])}
close = {466: [(311, 525), (561, 478), (596, 652), (350, 693)], 484: [(523, 572), (775, 534), (798, 699), (546, 736)]}
ids, xy = T[bnd[466]:bnd[467]], XY[bnd[466]:bnd[467]]; quad = np.array(close[466], np.float32)
Pq = np.array([toH(Ri["pt"][pid[int(t_)]]) for t_, (x, y) in zip(ids, xy) if int(t_) in pid and cv2.pointPolygonTest(quad, (float(x), float(y)), False) > 0]); c0 = np.median(Pq, 0); Pq = Pq[np.linalg.norm(Pq - c0, axis=1) < 0.35]; c0 = Pq.mean(0); nn = np.linalg.svd(Pq - c0)[2][2]
L = []
for f, pk in close.items():
    Rc = rot(Ri["rvec"][f]) @ A.T; Cc = toH(cen(Ri, f)); L.append([Cc + (Rc.T @ np.array([(u - CX) / F, (v - CY) / F, 1.0])) * ((c0 - Cc) @ nn) / ((Rc.T @ np.array([(u - CX) / F, (v - CY) / F, 1.0])) @ nn) for u, v in pk])
L = np.mean(L, 0); piv = toH(cen(Ri, 414)); picks = np.array([(822, 1200), (973, 1158), (1003, 1300), (836, 1342)], float)
def move(X, p):
    th = p[0]; Rz = np.array([[np.cos(th), -np.sin(th), 0], [np.sin(th), np.cos(th), 0], [0, 0, 1.0]]); Y = (X - piv) @ Rz.T + piv
    if len(p) > 1: Y = Y + [p[1], p[2], 0]
    return Y
def rl(p): x = (move(L, p) - C) @ R614.T; return (np.c_[F * x[:, 0] / x[:, 2] + CX, F * x[:, 1] / x[:, 2] + CY] - picks).ravel()
best = min((least_squares(rl, [th0], loss="soft_l1", f_scale=10.0) for th0 in np.radians(np.arange(-170, 181, 20))), key=lambda q_: q_.cost); th = best.x[0]
x = (move(L, [th]) - C) @ R614.T; print(f"HEADING: turn the stretch {np.degrees(th):+.1f} deg about the phone's place at frame 414; the laptop then lands {np.sqrt(np.mean(rl([th]) ** 2)):.0f} px rms from its picks on frame 614 (depth in front of the phone {x[:, 2].mean():.2f} m; its picked width {np.linalg.norm(picks[1] - picks[0]):.0f} px, predicted {F * 0.29 / x[:, 2].mean():.0f} px if seen square-on)")
X0 = np.array(json.load(open(f"{d}/R_bulb_attach0.json"))["X"]); bottle = floor(Bw, 800, (1062, 1385)); jf = np.mean([toH(cen(Ri, f)) + (rot(Ri["rvec"][f]) @ A.T).T @ np.array([(u - CX) / F, (v - CY) / F, 1.0]) * ((0.0 - toH(cen(Ri, f))[2]) / ((rot(Ri["rvec"][f]) @ A.T).T @ np.array([(u - CX) / F, (v - CY) / F, 1.0]))[2]) for f, (u, v) in ((456, (705, 1235)), (466, (865, 1262)))], 0)
print("doorway's right jamb foot in the stretch (as first attached):", jf.round(3), "; bottle by the white door:", bottle.round(3))
def r3(p):
    Y = move(jf, p); off = (Y - p1) @ n; along = (Y - bottle) @ wdir
    return np.r_[rl(p) / 12.0, off / 0.04, max(0.0, 0.8 - along) / 0.05, max(0.0, along - 1.25) / 0.05, (move(piv, p) - piv)[:2] / 0.35]
cands = [least_squares(r3, [th0, 0, 0], loss="soft_l1", f_scale=2.0) for th0 in np.radians(np.arange(-170, 181, 15))]; cands.sort(key=lambda q_: q_.cost)
for q_ in cands[:1] + [c_ for c_ in cands[1:] if abs(c_.x[0] - cands[0].x[0]) > 0.2][:1]:
    p = q_.x; Y = move(jf, p); Xb = move(X0, p); x = rot(Bw["rvec"][700]) @ Xb + Bw["tvec"][700]; u, v = F * x[0] / x[2] + CX, F * x[1] / x[2] + CY
    print(f"FIT cost {q_.cost:.2f}: turn {np.degrees(p[0]):+.1f} deg, slide {p[1] * 100:+.0f} / {p[2] * 100:+.0f} cm | laptop {np.sqrt(np.mean(rl(p) ** 2)):.0f} px rms on frame 614 | jamb foot {((Y - p1) @ n) * 100:+.1f} cm off the door wall's line, {((Y - bottle) @ wdir):.2f} m past the bottle | phone at 414 moved {np.linalg.norm((move(piv, p) - piv)[:2]) * 100:.0f} cm from frame 411's place")
    print(f"   ROUND BULB X {Xb[0]:+.3f}  Y {Xb[1]:+.3f}  Z {Xb[2]:.3f} m; {abs((Xb - p1) @ n) * 100:.0f} cm out from the door wall; from the tripod it is at pixel ({u:.0f}, {v:.0f}) {'(out of frame: agrees with the clip)' if not (0 < u < 1080 and 0 < v < 1920 and x[2] > 0) else '(IN FRAME: contradicts the clip)'}; laptop centre {move(L, p).mean(0).round(2).tolist()}; phone path {np.array([move(toH(cen(Ri, f)), p) for f in (414, 446, 478, 510)]).round(2)[:, :2].tolist()}")
p = cands[0].x; Xb = move(X0, p)
json.dump({"R_round_bulb": Xb.tolist(), "fit_turn_deg": float(np.degrees(p[0])), "slide_m": [float(p[1]), float(p[2])], "height_m": float(Xb[2]), "diameter_m": 0.10, "second_best": move(X0, [c_ for c_ in cands[1:] if abs(c_.x[0] - cands[0].x[0]) > 0.2][0].x).tolist()}, open(f"{d}/light_R.json", "w"))
