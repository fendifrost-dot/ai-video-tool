"""Solve HIS lights' strengths from the pattern they paint on the wall behind his seat (28 Nov 2026). $0.
Target: the take's own first second, the empty room: the white back wall at a grid of points (panel, switch,
socket, skirting, cushion left out). Model: his room as a white box in Blender (hall/meditate_hall_build_v8.py
--probe-room 1), one render per light alone, Standard view so light adds up. Strengths >= 0 by least squares on the
wall pattern (one free exposure factor). CHECK, not used in the fit: the grey head ball's left/right and
top/forehead against his head in the take (1.104, 0.996).
usage: wall_solve.py <out_dir> [--prior a,w,f,r,v,c] [--lam 0.0]"""
import sys, os, json, subprocess, numpy as np, cv2
from scipy.optimize import nnls
W = "/Volumes/T7/_avt_work/meditate_2026-11-26"; BL = "/Applications/Blender 5.3.app/Contents/MacOS/Blender"; out = sys.argv[1]; os.makedirs(out, exist_ok=True)
room = json.load(open(W + "/lights/measure/room_from_take.json")); Rt = np.array(room["camera"]["R_cam_to_hall"]); Ct = np.array(room["camera"]["pos_hall"])
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
def lum(im): im = im.astype(np.float32); im = im / (65535 if im.max() > 255 else 255); b = lin(im[..., :3]); return 0.0722 * b[..., 0] + 0.7152 * b[..., 1] + 0.2126 * b[..., 2]
take = cv2.imread(W + "/lights/take6547_empty_t1.png"); Lt = cv2.blur(lum(take), (41, 41)); hsv = cv2.cvtColor(take, cv2.COLOR_BGR2HSV)
A0 = np.array([0.675, -0.057]); u = np.array([-0.834, -0.551]); u /= np.linalg.norm(u)
pts = []
for sx in np.arange(-0.9, 1.45, 0.15):
    for z in np.arange(0.35, 2.45, 0.15):
        X = np.array([A0[0] + sx * u[0], A0[1] + sx * u[1], z]); x = Rt.T @ (X - Ct); ut, vt = 3128.9 * x[0] / x[2] + 1080, 3128.9 * x[1] / x[2] + 1920
        ur, vr = 540 - 1564.45 * (X[0] + 0.056) / (2.63 - X[1]), 926 - 1564.45 * (X[2] - 1.0) / (2.63 - X[1])            # the level camera's picture
        if not (60 < ut < 2100 and 60 < vt < 3780 and 30 < ur < 1050 and 30 < vr < 1890): continue
        win = hsv[int(vt) - 25:int(vt) + 26, int(ut) - 25:int(ut) + 26]
        if win[..., 1].max() > 45 or win[..., 2].min() < 150: continue                                                  # not clean white wall (panel, switch, cushion, the teal thing)
        pts.append((sx, z, ut, vt, ur, vr, Lt[int(vt), int(ut)]))
P = np.array(pts); print(f"wall points on clean white paint: {len(P)}; the take's wall brightness (linear) from {P[:, 6].min():.3f} to {P[:, 6].max():.3f}, i.e. the wall is {P[:, 6].max() / P[:, 6].min():.2f}x brighter at its brightest than its darkest")
names = ["A_wardrobe_led", "W_window", "F_floor_led", "R_round_bulb", "V_vanity_led", "C_room_bounce"]; unit = [4.0, 30.0, 4.0, 6.0, 8.0, 30.0]
common = ["--cam", "6547", "--level", "1", "--still", "1", "--frames", "1", "--pct", "100", "--samples", "32", "--pre", "2", "--probe", "1", "--hall-key", "0", "--probe-room", "1", "--sun", "0", "--bd", "0", "--world", "0", "--lant", "0", "--hall-depth", "0"]
def render(tag, e, probe="1"):
    o = os.path.join(out, tag + ("" if probe == "1" else "_wall")); f = os.path.join(o, "6547", "f_0001.png")
    if not os.path.exists(f): subprocess.run([BL, "-b", "--factory-startup", "-P", W + "/hall/meditate_hall_build_v8.py", "--", W + "/hall/tex", o] + [("0" if (c_ == "1" and common[i_ - 1] == "--probe") else c_) if probe == "0" else c_ for i_, c_ in enumerate(common)] + ["--hislights", ",".join(str(v) for v in e)], stdout=open(os.path.join(out, tag + probe + ".log"), "w"), stderr=subprocess.STDOUT)
    return cv2.imread(f, cv2.IMREAD_UNCHANGED)
base = cv2.imread(W + "/hall/v5_front3/6547/f_0001.png"); ref = cv2.imread(W + "/hall/v5_probe/6547/f_0001.png"); d = np.abs(ref.astype(np.int16) - base.astype(np.int16)).sum(2); n, lab, st, _ = cv2.connectedComponentsWithStats((d > 24).astype(np.uint8))
k = sorted([k for k in range(1, n) if st[k, 4] > 3000], key=lambda k: st[k, 1])[0]; bx, by, bw, bh = st[k, :4]; ball = lab == k
def head(L):
    r0, r1 = by + int(0.06 * bh), by + int(0.30 * bh); m = ball[r0:r1]; cols = np.nonzero(m.any(0))[0]; c0, c1 = cols.min(), cols.max(); cx = (c0 + c1) // 2; inner = m.copy(); inner[:, :c0 + int(0.12 * (c1 - c0))] = False; inner[:, c1 - int(0.12 * (c1 - c0)):] = False; s = L[r0:r1]; q0, q1 = cx - (c1 - c0) // 4, cx + (c1 - c0) // 4
    return np.array([s[:, :cx][inner[:, :cx]].mean(), s[:, cx:][inner[:, cx:]].mean(), L[by + int(0.06 * bh):by + int(0.18 * bh), q0:q1].mean(), L[by + int(0.24 * bh):by + int(0.36 * bh), q0:q1].mean(), L[ball].mean()])
Cw, Ch = [], []
for j, nm in enumerate(names):
    e = [0.0] * 6; e[j] = unit[j]; imw = render("only_" + nm, e, "0"); L = cv2.blur(lum(imw), (21, 21)); Cw.append(L[P[:, 5].astype(int), P[:, 4].astype(int)]); im = render("only_" + nm, e, "1"); Ch.append(head(lum(im)))
    print(f"  {nm:15s} alone ({unit[j]:.0f} W): wall {Cw[-1].min():.4f}..{Cw[-1].max():.4f} brightest at {P[Cw[-1].argmax(), 0]:+.2f} m along / {P[Cw[-1].argmax(), 1]:.2f} m up; head ball L/R {Ch[-1][0] / Ch[-1][1]:.2f}, top/forehead {Ch[-1][2] / Ch[-1][3]:.2f}")
Cw, Ch = np.array(Cw).T, np.array(Ch).T; t = P[:, 6] / P[:, 6].mean()
prior = np.array([float(v) for v in sys.argv[sys.argv.index("--prior") + 1].split(",")]) if "--prior" in sys.argv else None; lam = float(sys.argv[sys.argv.index("--lam") + 1]) if "--lam" in sys.argv else 0.0
# shape fit: sum_j x_j C_j(p) = k t(p). Fix the gauge with the mean: solve x >= 0 for the pattern, mean normalised
Cn = Cw / Cw.mean(0).sum() * 6
A_ = np.vstack([Cn, 8.0 * Cn.mean(0)[None, :]]); b_ = np.r_[t, 8.0]
if prior is not None and lam > 0: pr = prior / unit; pr = pr / (Cn.mean(0) @ pr); A_ = np.vstack([A_, lam * np.eye(6)]); b_ = np.r_[b_, lam * pr]
if "--head" in sys.argv:
    wh = float(sys.argv[sys.argv.index("--head") + 1]); hs = Ch[4].mean() * Cn.mean(0).sum() / 6 / max(Cw.mean(0).sum() / 6, 1e-9)      # head rows on the wall rows' footing
    Chn = Ch / Cw.mean(0).sum() * 6; k_ = 1.0 / max(np.abs(Chn[4]).mean(), 1e-9)
    A_ = np.vstack([A_, wh * k_ * (Chn[0] - 1.104 * Chn[1])[None, :], wh * k_ * (Chn[2] - 0.996 * Chn[3])[None, :]]); b_ = np.r_[b_, 0.0, 0.0]
x, _ = nnls(A_, b_); fit = Cn @ x; fit /= fit.mean(); err = fit / t - 1
E = x * np.array(unit) / (Cw.mean(0).sum() / 6); H = Ch @ (x / (Cw.mean(0).sum() / 6)); x = x / (Cw.mean(0).sum() / 6)
print(f"FIT of the wall pattern: rms error {np.sqrt(np.mean(err ** 2)) * 100:.1f} %, worst {np.abs(err).max() * 100:.1f} % over {len(t)} points (a flat wall would miss by {np.std(t) * 100:.1f} %)")
print("   strengths, relative (W, before the overall level):", {n_: round(float(e), 2) for n_, e in zip(names, E)}); share = (Ch[4] * x) / (Ch[4] * x).sum(); print("   share of the light on his head:", {n_: f"{s_ * 100:.0f} %" for n_, s_ in zip(names, share)})
print(f"CHECK on his head (not fitted): left/right {H[0] / H[1]:.3f} (his 1.104), top/forehead {H[2] / H[3]:.3f} (his 0.996)")
print("   --hislights (relative, a,w,f,r,v,c):", ",".join(f"{e:.3f}" for e in E), "; head ball level with these", round(float(H[4]), 4))
json.dump({"names": names, "relative_w": E.tolist(), "ball": float(H[4]), "wall_rms": float(np.sqrt(np.mean(err ** 2))), "head_lr": float(H[0] / H[1]), "head_tf": float(H[2] / H[3]), "points": P.tolist(), "fit": fit.tolist()}, open(os.path.join(out, "wall_solve.json"), "w"))
