"""Where each of his cameras stood, in hall metres, from the grey panel on his wall (28 Nov 2026, $0).
usage: solve_cams.py <room_from_take.json> <out.json> <debug_dir>
The panel's four corners are known in hall metres from the front take (room_from_take.py). In each other take the
panel's VISIBLE sides are fitted to sub-pixel (rough ends per side below, from the panel's own outline; the fit looks
8 px either side for the grey-to-wall step). A corner = where two fitted sides cross. A corner that is out of frame
or behind him gives a weaker condition instead: it must lie ON its visible side. Camera = the pose that satisfies
these with the lens's own focal length (6549 also uses its tilt and roll from measure_camera_vps.py, VERIFIED).
CHECK printed first: the front take's empty frame solved the same way must land on camera 6547's known place."""
import sys, json, math, os, numpy as np, cv2
from scipy.optimize import least_squares
room = json.load(open(sys.argv[1])); outp, dbg = sys.argv[2:4]; os.makedirs(dbg, exist_ok=True); W_ = "/Volumes/T7/_avt_work/meditate_2026-11-26/"
P = dict(zip(("TL", "TR", "BR", "BL"), np.array(room["panel_hall_m"], np.float64))); q47 = room["panel_px_TL_TR_BR_BL"]
# the panel's six screws: found as round bright spots inside the panel (28 Nov), put on the wall plane by the front camera's own rays
cam = room["camera"]; R47 = np.array(cam["R_cam_to_hall"]); C47 = np.array(cam["pos_hall"]); PN = np.array(room["panel_hall_m"], np.float64); nrm_w = np.cross(PN[1] - PN[0], PN[3] - PN[0]); nrm_w /= np.linalg.norm(nrm_w); d_w = nrm_w @ PN.mean(0)
def on_wall(uv): r = R47 @ np.array([(uv[0] - cam["cx"]) / cam["focal_px"], (uv[1] - cam["cy"]) / cam["focal_px"], 1.0]); return C47 + (d_w - nrm_w @ C47) / (nrm_w @ r) * r
SCREWS_EMPTY = {"sTL": (1015.8, 1320.1), "sTR": (1283.4, 1366.1), "sML": (990.1, 1729.3), "sMR": (1258.4, 1752.2), "sBL": (966.2, 2131.5), "sBR": (1233.4, 2133.6)}
for k_, uv_ in SCREWS_EMPTY.items(): P[k_] = on_wall(uv_)
SEEN = {"6547e": dict(SCREWS_EMPTY), "6548": {"sMR": (1990.7, 309.8), "sML": (1411.6, 312.9), "sBR": (1946.8, 1015.5)}, "6549": {"sML": (1799.5, 272.7), "sBL": (1705.6, 1118.6)}, "6550": {"sML": (807.0, 1019.4), "sBL": (774.7, 1453.6)}}
HIDDEN = {"6550": {"BR"}}                                             # behind his robe: only its side's line counts
TAKES = {  # frame, focal px at 2160 wide, rough ends of each visible side (x, y), (tilt down, roll) if known
    "6547e": (W_ + "lights/take6547_empty_t1.png", 3128.9, {"top": (q47[0], q47[1]), "right": (q47[1], q47[2]), "bottom": (q47[2], q47[3]), "left": (q47[3], q47[0])}, None),
    "6548": (W_ + "cams/f_6548.jpg", 3128.9, {"left": ((1392, 0), (1346, 832)), "bottom": ((1476, 1055), (1984, 1058)), "right": ((1984, 1058), (2050, 0))}, None),
    "6549": (W_ + "cams/f_6549.jpg", 3128.9, {"left": ((1786, 0), (1664, 1158)), "bottom": ((1664, 1158), (2159, 1199))}, (13.905, -3.766)),
    "6550": (W_ + "cams/f_6550.jpg", 1564.45, {"top": ((828, 572), (1010, 850)), "right": ((1010, 850), (980, 1380)), "bottom": ((840, 1500), (758, 1475)), "left": ((758, 1475), (828, 572))}, None)}
SIDES = {"top": ("TL", "TR"), "right": ("TR", "BR"), "bottom": ("BR", "BL"), "left": ("BL", "TL")}
def fit_side(g, a, b):
    a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); t = (b - a) / L; n = np.array([-t[1], t[0]]); H, W = g.shape; pts = []
    for s in np.linspace(0.14, 0.86, int(L * 0.72 / 3)):
        p = a + s * L * t; xs = [(int(round(p[0] + q * n[0])), int(round(p[1] + q * n[1]))) for q in range(-10, 11)]
        if min(x for x, _ in xs) < 0 or max(x for x, _ in xs) >= W or min(y for _, y in xs) < 0 or max(y for _, y in xs) >= H: continue
        prof = np.array([g[y, x] for x, y in xs]); gr = np.abs(np.diff(cv2.GaussianBlur(prof[None, :], (1, 5), 1.0)[0])); j = int(gr.argmax()); off = 0.0
        if gr[j] < 4: continue
        if 0 < j < len(gr) - 1:
            den = gr[j - 1] - 2 * gr[j] + gr[j + 1]; off = 0.5 * (gr[j - 1] - gr[j + 1]) / den if den else 0.0
        pts.append(p + (j - 10 + 0.5 + off) * n)
    pts = np.array(pts); vx, vy, x0, y0 = cv2.fitLine(pts.astype(np.float32), cv2.DIST_HUBER, 0, 0.01, 0.01).ravel(); p0 = np.array([x0, y0], np.float64); d = np.array([vx, vy], np.float64)
    r = (pts - p0) @ np.array([-d[1], d[0]]); keep = np.abs(r) < max(2.0, 2.5 * np.median(np.abs(r)))                 # drop his shoulder, a screw, a shadow
    vx, vy, x0, y0 = cv2.fitLine(pts[keep].astype(np.float32), cv2.DIST_L2, 0, 0.01, 0.01).ravel(); p0 = np.array([x0, y0], np.float64); d = np.array([vx, vy], np.float64)
    return p0, d, float(np.sqrt(np.mean(((pts[keep] - p0) @ np.array([-d[1], d[0]])) ** 2))), int(keep.sum())
def cross(l1, l2): t = np.linalg.solve(np.array([l1[1], -l2[1]]).T, l2[0] - l1[0]); return l1[0] + t[0] * l1[1]
def angles(R):
    fw = R.T @ np.array([0, 0, 1.0]); rt = R.T @ np.array([1.0, 0, 0]); return math.degrees(math.atan2(fw[0], -fw[1])), math.degrees(math.asin(-fw[2])), math.degrees(math.atan2(-rt[2], math.hypot(rt[0], rt[1])))
def solve(corn, lines, F, W, H, prior):
    """corn {name: px}; lines [(corner name, p0, d)]: that corner lies on that image line."""
    K = np.array([[F, 0, W / 2], [0, F, H / 2], [0, 0, 1.0]])
    def resid(x):
        R, _ = cv2.Rodrigues(x[:3]); out = []
        for nm, u in corn.items(): q = K @ (R @ P[nm] + x[3:]); out += list(q[:2] / q[2] - u)
        for nm, p0, d in lines: q = K @ (R @ P[nm] + x[3:]); out.append((q[:2] / q[2] - p0) @ np.array([-d[1], d[0]]))
        if prior: _, ti, ro = angles(R); out += [40.0 * (ti - prior[0]), 40.0 * (ro - prior[1])]                      # 1 deg counted as 40 px
        return np.array(out)
    best = None
    for hd in range(-80, 81, 20):                                    # starts: a level camera 1.5 m from the panel, at every heading; the fit does the rest
        for dist in (1.2, 2.5):
            for hgt in (0.3, 1.0):
                h = math.radians(hd); fw = np.array([math.sin(h), -math.cos(h), 0.0]); C0 = np.array([PN[3][0], PN[3][1], hgt]) - fw * dist; rt = np.array([-math.cos(h), -math.sin(h), 0.0]); dn = np.array([0, 0, -1.0]); R0 = np.array([rt, dn, fw])
                x0 = np.concatenate([cv2.Rodrigues(R0)[0].ravel(), -R0 @ C0]); s = least_squares(resid, x0, method="trf", x_scale="jac", max_nfev=400); R, _ = cv2.Rodrigues(s.x[:3]); C = -R.T @ s.x[3:]
                infront = all((R @ X + s.x[3:])[2] > 0.1 for X in PN); rms = float(np.sqrt(np.mean(s.fun ** 2)))
                if infront and C[2] > 0.02 and (best is None or rms < best[2] - 1e-6): best = (R, C, rms, K)
    return best
res = {}
for name, (path, F, sides, prior) in TAKES.items():
    im = cv2.imread(path); g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32); H, W = g.shape; fit = {k: fit_side(g, *v) for k, v in sides.items()}; corn, lines, used = {}, [], []
    for cn in ("TL", "TR", "BR", "BL"):
        mine = [k for k, v in SIDES.items() if cn in v and k in fit]
        if len(mine) == 2 and cn not in HIDDEN.get(name, ()):
            p = cross(fit[mine[0]], fit[mine[1]])
            if 0 <= p[0] < W and 0 <= p[1] < H: corn[cn] = p; used.append(cn); continue
        for k in mine: lines.append((cn, fit[k][0], fit[k][1])); used.append(f"{cn} on the {k} side")
    for k_, uv_ in SEEN.get(name, {}).items(): corn[k_] = np.array(uv_, float); used.append("screw " + k_[1:])
    best = solve(corn, lines, F, W, H, prior)
    if best is None: print(name, "no solution", used); continue
    R, C, rms, K = best; hd, ti, ro = angles(R); proj = lambda X: (K @ (R @ (np.array(X, float) - C)))[:2] / (K @ (R @ (np.array(X, float) - C)))[2]
    rng = np.random.default_rng(1); sp = []
    for _ in range(12):
        b2 = solve({k: v + rng.normal(0, 1.0, 2) for k, v in corn.items()}, [(n_, p0 + rng.normal(0, 1.0, 2), d) for n_, p0, d in lines], F, W, H, prior)
        if b2: sp.append(b2[1] - C)
    sd = np.std(np.array(sp), 0) if sp else np.zeros(3); n_eq = 2 * len(corn) + len(lines) + (2 if prior else 0)
    res[name] = {"pos_hall": C.tolist(), "heading_deg": hd, "tilt_down_deg": ti, "roll_deg": ro, "focal_px": F, "frame": [W, H], "rms_px": rms, "conditions": n_eq, "used": used, "R_hall_to_cam": R.tolist(), "his_seat_px": proj([0, 0, 0]).tolist(), "his_head_px": proj([0, 0, 0.9]).tolist(), "pos_sd_m_for_1px": sd.tolist(), "side_fit_rms_px": {k: v[2] for k, v in fit.items()}}
    print(f"{name}: lens ({C[0]:+.3f}, {C[1]:+.3f}, {C[2]:.3f}) m, {np.linalg.norm(C[:2]):.2f} m from his seat; looks {hd:+.1f} deg off -Y, tilt {ti:+.1f} down, roll {ro:+.1f}; {n_eq} conditions for 6 unknowns, fit {rms:.2f} px; sides straight to {max(v[2] for v in fit.values()):.2f} px; 1 px of noise moves the lens ({sd[0] * 100:.0f}, {sd[1] * 100:.0f}, {sd[2] * 100:.0f}) cm; his seat falls at ({proj([0, 0, 0])[0]:.0f}, {proj([0, 0, 0])[1]:.0f}), 0.9 m above it ({proj([0, 0, 0.9])[0]:.0f}, {proj([0, 0, 0.9])[1]:.0f}) [{', '.join(used)}]")
    d = im.copy()
    for k, (p0, dd, _, _) in fit.items(): cv2.line(d, tuple(np.int32(p0 - 1500 * dd)), tuple(np.int32(p0 + 1500 * dd)), (0, 255, 0), 3)
    for X, col in (([0, 0, 0], (0, 0, 255)), ([0, 0, 0.9], (255, 0, 255))): cv2.circle(d, tuple(np.int32(proj(X))), 30, col, 8)
    for z in (0.0, 0.5):                                               # a 0.66 m square round his seat on the floor and a ring at 0.5 m: does the room's floor sit where the take's floor is
        sq = [proj([sx * 0.33, sy * 0.33, z]) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; cv2.polylines(d, [np.int32(sq)], True, (0, 200, 255), 4)
    cv2.imwrite(os.path.join(dbg, f"solve_{name}.jpg"), cv2.resize(d, None, fx=0.3, fy=0.3))
json.dump(res, open(outp, "w"), indent=1)
