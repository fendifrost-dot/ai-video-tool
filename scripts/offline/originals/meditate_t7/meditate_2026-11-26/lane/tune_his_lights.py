"""Fine-tune HIS lights on the rendered picture itself (the hall renders through a film curve, so light does not add
up exactly in the picture: solve_his_lights.py gets near, this closes it). $0.
usage: tune_his_lights.py <out_dir> <e0 "a,w,f,r,v,c"> [--depth 350] [--iters 2] [--level 0.236]
Each round: the picture with the current energies, then one with each light raised 30 %; the changes those make to
(dome left/right, dome top/forehead, ball level) give the step that lands on his numbers with the smallest change."""
import argparse, os, subprocess, json
import numpy as np, cv2
ap = argparse.ArgumentParser(); ap.add_argument("out"); ap.add_argument("e0"); ap.add_argument("--depth", default="350"); ap.add_argument("--iters", type=int, default=2); ap.add_argument("--level", type=float, default=0.236)
ap.add_argument("--t1", type=float, default=1.104); ap.add_argument("--t3", type=float, default=0.996); A = ap.parse_args()
W = "/Volumes/T7/_avt_work/meditate_2026-11-26"; BL = "/Applications/Blender 5.3.app/Contents/MacOS/Blender"; os.makedirs(A.out, exist_ok=True)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
def lum(im): b = lin(im.astype(np.float32) / 255); return 0.0722 * b[..., 0] + 0.7152 * b[..., 1] + 0.2126 * b[..., 2]
base = cv2.imread(W + "/hall/v5_front3/6547/f_0001.png"); ref = cv2.imread(W + "/hall/v5_probe/6547/f_0001.png")
d = np.abs(ref.astype(np.int16) - base.astype(np.int16)).sum(2); mk = (d > 24).astype(np.uint8); n, lab, st, _ = cv2.connectedComponentsWithStats(mk)
k = sorted([k for k in range(1, n) if st[k, 4] > 3000], key=lambda k: st[k, 1])[0]; bx, by, bw, bh = st[k, :4]; ball = lab == k
def read(e, tag):
    out = os.path.join(A.out, tag); f = os.path.join(out, "6547", "f_0001.png")
    if not os.path.exists(f):
        subprocess.run([BL, "-b", "--factory-startup", "-P", W + "/hall/meditate_hall_build_v8.py", "--", W + "/hall/tex", out, "--cam", "6547", "--level", "1", "--still", "1", "--frames", "1", "--pct", "100", "--samples", "32", "--pre", "96", "--probe", "1",
                        "--hall-key", "0", "--hislights", ",".join(f"{v:.3f}" for v in e), "--sun", "12", "--hall-depth", A.depth], stdout=open(os.path.join(A.out, tag + ".log"), "w"), stderr=subprocess.STDOUT)
    L = lum(cv2.imread(f)); r0, r1 = by + int(0.06 * bh), by + int(0.30 * bh); m = ball[r0:r1]; cols = np.nonzero(m.any(0))[0]; c0, c1 = cols.min(), cols.max(); cx = (c0 + c1) // 2
    inner = m.copy(); inner[:, :c0 + int(0.12 * (c1 - c0))] = False; inner[:, c1 - int(0.12 * (c1 - c0)):] = False; s = L[r0:r1]; q0, q1 = cx - (c1 - c0) // 4, cx + (c1 - c0) // 4
    return np.array([s[:, :cx][inner[:, :cx]].mean() / s[:, cx:][inner[:, cx:]].mean(), L[by + int(0.06 * bh):by + int(0.18 * bh), q0:q1].mean() / L[by + int(0.24 * bh):by + int(0.36 * bh), q0:q1].mean(), L[ball].mean()])
e = np.array([float(v) for v in A.e0.split(",")]); T = np.array([A.t1, A.t3, A.level]); wgt = np.array([1.0, 1.0, 1.0 / A.level])
for it in range(A.iters):
    y = read(e, f"it{it}_base"); print(f"round {it}: energies {np.round(e, 2).tolist()} -> dome L/R {y[0]:.3f}, top/forehead {y[1]:.3f}, level {y[2]:.4f}", flush=True)
    idx = [j for j in range(6) if e[j] > 0.05]; J = np.zeros((3, len(idx)))
    for c, j in enumerate(idx):
        e2 = e.copy(); e2[j] *= 1.3; J[:, c] = (read(e2, f"it{it}_up{j}") - y) / 0.3          # change per unit of log-ish energy
    step = np.linalg.lstsq((J * wgt[:, None]).T @ (J * wgt[:, None]) + 0.004 * np.eye(len(idx)), (J * wgt[:, None]).T @ ((T - y) * wgt), rcond=None)[0]
    step = np.clip(step, -0.6, 0.9)
    for c, j in enumerate(idx): e[j] = max(0.0, e[j] * (1 + step[c]))
y = read(e, "final"); print(f"FINAL energies {np.round(e, 2).tolist()} -> dome L/R {y[0]:.3f} (his {A.t1}), top/forehead {y[1]:.3f} (his {A.t3}), level {y[2]:.4f} (target {A.level})")
json.dump({"hislights_arg": ",".join(f"{v:.2f}" for v in e), "reads": y.tolist(), "targets": T.tolist()}, open(os.path.join(A.out, "tuned.json"), "w"), indent=1)
