"""Solve the energies of HIS lights in the hall so that probes at his seat read as he does in his take. $0.
usage: solve_his_lights.py <out_dir> [--render 1]
1. Targets, from his take (shot 1, 4K): dome of his head left/right; dome top band / forehead band; his cushion's
   visible left end / right end.
2. One Blender render per light alone (unit energy, everything else off) + one of the hall's own light alone, with
   grey balls at his seat and the plain cushion: light adds up, so any mix is a sum of these.
3. Energies >= 0 solved (least squares, held near a prior) so the three ratios and the level match.
Writes <out_dir>/his_lights.json and prints the check."""
import argparse, json, os, subprocess, sys
import numpy as np, cv2
from scipy.optimize import nnls
ap = argparse.ArgumentParser(); ap.add_argument("out"); ap.add_argument("--render", type=int, default=1); A = ap.parse_args()
W = "/Volumes/T7/_avt_work/meditate_2026-11-26"; BL = "/Applications/Blender 5.3.app/Contents/MacOS/Blender"; os.makedirs(A.out, exist_ok=True)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
def lum(bgr): b = lin(bgr.astype(np.float32) / 255); return 0.0722 * b[..., 0] + 0.7152 * b[..., 1] + 0.2126 * b[..., 2]
def lum16(p): im = cv2.imread(p, cv2.IMREAD_UNCHANGED).astype(np.float32); im = im / (65535 if im.max() > 255 else 255); b = lin(im[..., :3]); return 0.0722 * b[..., 0] + 0.7152 * b[..., 1] + 0.2126 * b[..., 2]
def fr(p, i, w, h):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-vf", f"select='eq(n\\,{i})',scale={w}:{h}:flags=area", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3)
# ---------------- 1. targets on his take
T1 = []; T3 = []
for i in range(0, 192, 24):
    t = fr(W + "/shot1c/take4k_6547_f35-43.mp4", i, 2160, 3840); a = cv2.cvtColor(fr(W + "/shot1c/alpha4k_e_holes.mp4", i, 2160, 3840), cv2.COLOR_BGR2GRAY)
    ys, xs = np.nonzero(a > 127); top = ys.min(); hh = int(0.115 * (ys.max() - top)); L_ = lum(t)
    r0, r1 = top + int(0.06 * hh), top + int(0.30 * hh); m = a[r0:r1] > 250; cols = np.nonzero(m.any(0))[0]; c0, c1 = cols.min(), cols.max(); cx = (c0 + c1) // 2
    inner = m.copy(); inner[:, :c0 + int(0.12 * (c1 - c0))] = False; inner[:, c1 - int(0.12 * (c1 - c0)):] = False
    T1.append(L_[r0:r1][:, :cx][inner[:, :cx]].mean() / L_[r0:r1][:, cx:][inner[:, cx:]].mean())
    q0, q1 = cx - (c1 - c0) // 4, cx + (c1 - c0) // 4
    T3.append(L_[top + int(0.06 * hh):top + int(0.18 * hh), q0:q1].mean() / L_[top + int(0.24 * hh):top + int(0.36 * hh), q0:q1].mean())
T1 = float(np.mean(T1)); T3 = float(np.mean(T3))
# his cushion: the take's frame carried to the placed (levelled) frame, where the Blender cushion is
placed = cv2.imread(W + "/shot1c/placed_h/static_fg/f_0001.png", cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
t1080 = fr(W + "/shot1c/take4k_6547_f35-43.mp4", 0, 1080, 1920); a1080 = cv2.cvtColor(fr(W + "/shot1c/alpha4k_e_holes.mp4", 0, 1080, 1920), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
M = np.eye(2, 3, dtype=np.float32); cc, M = cv2.findTransformECC(placed[..., 3], a1080, M, cv2.MOTION_EUCLIDEAN, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 400, 1e-7), None, 5)
take_p = cv2.warpAffine(t1080, M, (1080, 1920), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
hsv = cv2.cvtColor(take_p, cv2.COLOR_BGR2HSV); cush_take = (hsv[..., 1] < 45) & (hsv[..., 2] > 140) & (placed[..., 3] < 0.03)
base = cv2.imread(W + "/hall/v5_front3/6547/f_0001.png"); hb = cv2.cvtColor(base, cv2.COLOR_BGR2HSV)
cush_bl = np.zeros(base.shape[:2], bool); cush_bl[1400:1650, 230:790] = (hb[1400:1650, 230:790, 1] < 40) & (hb[1400:1650, 230:790, 2] > 150)
both = cush_take & cush_bl; ys, xs = np.nonzero(both); cxc = 505
cl = both & (np.arange(1080)[None, :] < cxc - 150); cr = both & (np.arange(1080)[None, :] > cxc + 150)
Lt = lum(take_p); T2 = float(Lt[cl].mean() / Lt[cr].mean()) if cl.sum() > 300 and cr.sum() > 300 else None
print(f"TARGETS from his take: dome left/right {T1:.3f}; dome top/forehead {T3:.3f}; cushion left end/right end {T2 if T2 is None else round(T2, 3)} (pixels {int(cl.sum())}, {int(cr.sum())}; ECC {cc:.3f})")
# ---------------- 2. one render per light
ref = cv2.imread(W + "/hall/v5_probe/6547/f_0001.png"); d = np.abs(ref.astype(np.int16) - base.astype(np.int16)).sum(2); mk = (d > 24).astype(np.uint8); n, lab, st, _ = cv2.connectedComponentsWithStats(mk)
k = sorted([k for k in range(1, n) if st[k, 4] > 3000], key=lambda k: st[k, 1])[0]; bx, by, bw, bh = st[k, :4]; ball = lab == k
def regions(L):
    r0, r1 = by + int(0.06 * bh), by + int(0.30 * bh); m = ball[r0:r1]; cols = np.nonzero(m.any(0))[0]; c0, c1 = cols.min(), cols.max(); cx = (c0 + c1) // 2
    inner = m.copy(); inner[:, :c0 + int(0.12 * (c1 - c0))] = False; inner[:, c1 - int(0.12 * (c1 - c0)):] = False; s = L[r0:r1]
    q0, q1 = cx - (c1 - c0) // 4, cx + (c1 - c0) // 4
    return dict(domeL=float(s[:, :cx][inner[:, :cx]].mean()), domeR=float(s[:, cx:][inner[:, cx:]].mean()), top=float(L[by + int(0.06 * bh):by + int(0.18 * bh), q0:q1].mean()), fore=float(L[by + int(0.24 * bh):by + int(0.36 * bh), q0:q1].mean()),
                ball=float(L[ball].mean()), cushL=float(L[cl].mean()) if cl.any() else 0.0, cushR=float(L[cr].mean()) if cr.any() else 0.0)
names = ["A_wardrobe_led", "W_window", "F_floor_led", "R_round_bulb", "V_vanity_led", "C_room_bounce"]; unit = [40.0, 200.0, 40.0, 30.0, 60.0, 200.0]
common = ["--cam", "6547", "--level", "1", "--still", "1", "--frames", "1", "--pct", "100", "--samples", "32", "--pre", "96", "--probe", "1", "--hall-key", "0"]      # every option is a PAIR: a single "--name=value" token shifts every pair after it (the old light args carried "--sunvec=..." and so never applied --bd or --haze; the hall is kept as it has actually been rendered)
def render(tag, extra):
    out = os.path.join(A.out, tag); f = os.path.join(out, "6547", "f_0001.png")
    if A.render and not os.path.exists(f):
        subprocess.run([BL, "-b", "--factory-startup", "-P", W + "/hall/meditate_hall_build_v8.py", "--", W + "/hall/tex", out] + common + extra, stdout=open(os.path.join(A.out, tag + ".log"), "w"), stderr=subprocess.STDOUT)
    return regions(lum16(f))
C = []
for j, nm in enumerate(names):
    e = ["0"] * 6; e[j] = str(unit[j]); C.append(render("only_" + nm, ["--hislights", ",".join(e), "--sun", "0", "--bd", "0", "--world", "0", "--lant", "0"]))
Hl = render("hall_only", ["--hislights", "0,0,0,0,0,0", "--sun", "12"])
for nm, c in zip(names, C): print(f"  {nm:16s} at {unit[names.index(nm)]:.0f} W: ball {c['ball']:.4f}, dome L/R {c['domeL'] / max(c['domeR'], 1e-9):.2f}, top/forehead {c['top'] / max(c['fore'], 1e-9):.2f}, cushion L/R {c['cushL'] / max(c['cushR'], 1e-9):.2f}")
print(f"  hall's own light: ball {Hl['ball']:.4f}, dome L/R {Hl['domeL'] / max(Hl['domeR'], 1e-9):.2f}")
# ---------------- 3. solve (x = multiples of the unit energies)
LEVEL = float(lin(np.array(125 / 255.0)))          # the head ball's level when a white card at his seat reads as his wall (calibrated 27 Nov)
rows = []; rhs = []
def eq(fa, fb, T, w):
    rows.append([w * (c[fa] - T * c[fb]) for c in C]); rhs.append(-w * (Hl[fa] - T * Hl[fb]))
sc = 1.0 / LEVEL
eq("domeL", "domeR", T1, 6 * sc); eq("top", "fore", T3, 3 * sc)
if T2: eq("cushL", "cushR", T2, 2 * sc)
rows.append([2 * sc * c["ball"] for c in C]); rhs.append(2 * sc * (LEVEL - Hl["ball"]))
lam = 0.15; prior = np.ones(6)
for j in range(6): r = [0.0] * 6; r[j] = lam; rows.append(r); rhs.append(lam * prior[j])
x, res = nnls(np.array(rows), np.array(rhs)); E = [float(x[j] * unit[j]) for j in range(6)]
mix = {k_: Hl[k_] + sum(x[j] * C[j][k_] for j in range(6)) for k_ in Hl}
print("SOLVED energies (W):", {n_: round(e, 1) for n_, e in zip(names, E)})
print(f"PREDICTED: dome L/R {mix['domeL'] / mix['domeR']:.3f} (his {T1:.3f}); top/forehead {mix['top'] / mix['fore']:.3f} (his {T3:.3f}); cushion L/R {mix['cushL'] / max(mix['cushR'], 1e-9):.3f} (his {T2}); ball level {mix['ball']:.4f} (target {LEVEL:.4f})")
json.dump({"names": names, "energies_w": E, "hislights_arg": ",".join(f"{e:.2f}" for e in E), "targets": {"dome_lr": T1, "dome_top_fore": T3, "cushion_lr": T2}, "predicted": {"dome_lr": mix["domeL"] / mix["domeR"], "dome_top_fore": mix["top"] / mix["fore"], "cushion_lr": mix["cushL"] / max(mix["cushR"], 1e-9), "ball": mix["ball"]}}, open(os.path.join(A.out, "his_lights.json"), "w"), indent=1)
