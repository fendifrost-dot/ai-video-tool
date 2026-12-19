"""Where the phone was on every frame of the lighting clip that shows the grey panel, in hall metres. $0.
The panel's four corners (measured from the front take, lane/room_from_take.py) give the pose; the skirting's foot,
a long line on the same wall, picks between the two mirror answers a flat target allows and then tightens it.
usage: clip_anchors.py <room_from_take.json> <tracks.npz> <frames dir> <out.npz> [--focal 1564.45]"""
import sys, os, json, math, numpy as np, cv2
from scipy.optimize import least_squares
room = json.load(open(sys.argv[1])); tr = np.load(sys.argv[2]); fdir, outp = sys.argv[3], sys.argv[4]
F0 = float(sys.argv[sys.argv.index("--focal") + 1]) if "--focal" in sys.argv else 1564.45
P3 = np.array(room["panel_hall_m"]); foot = np.array(room["wall_foot_hall_m"]); wd = (foot[1] - foot[0]) / np.linalg.norm(foot[1] - foot[0])
pan = tr["panel"]; N = int(tr["n_frames"]); CX, CY = 540.0, 960.0
def proj(rv, tv, X, f):
    R, _ = cv2.Rodrigues(rv); x = X @ R.T + tv; return np.c_[f * x[:, 0] / x[:, 2] + CX, f * x[:, 1] / x[:, 2] + CY], x[:, 2]
def foot_edge(g, rv, tv, f, search=14):
    """edge points of the skirting's foot (bright above, dark below) near where this pose puts it."""
    S = foot[0][None, :] + np.linspace(-2.0, 3.0, 101)[:, None] * wd[None, :]; uv, z = proj(rv, tv, S, f)
    ok = (z > 0.3) & (uv[:, 0] > 8) & (uv[:, 0] < 1072) & (uv[:, 1] > 20) & (uv[:, 1] < 1900); uv = uv[ok]
    if len(uv) < 4: return np.zeros((0, 2)), 0.0
    out, score = [], []
    for k in range(len(uv)):
        u, v = uv[k]; ui = int(round(u)); rows = np.arange(int(v) - search, int(v) + search + 1); rows = rows[(rows > 3) & (rows < 1916)]
        col = g[rows, ui].astype(np.float32); d = col[:-4] - col[4:]
        if len(d) < 5: continue
        j = int(d.argmax())
        if d[j] > 22 and col[max(j - 2, 0)] > 120: out.append((u, rows[j] + 2.0)); score.append(d[j])
    return np.array(out).reshape(-1, 2), float(np.sum(score))
def refine(rv, tv, c2, edge, f, wline=0.5):
    def res(p):
        uv, _ = proj(p[:3], p[3:], P3, f); r = [(uv - c2).ravel()]
        if len(edge):
            ab, _ = proj(p[:3], p[3:], np.array([foot[0] - 2 * wd, foot[0] + 3 * wd]), f); t = (ab[1] - ab[0]) / np.linalg.norm(ab[1] - ab[0]); n = np.array([-t[1], t[0]])
            r.append(wline * ((edge - ab[0]) @ n))
        return np.concatenate(r)
    s = least_squares(res, np.r_[rv.ravel(), tv.ravel()], loss="soft_l1", f_scale=1.5); r = res(s.x)
    return s.x[:3], s.x[3:], float(np.sqrt(np.mean(r[:8] ** 2))), (float(np.sqrt(np.mean((r[8:] / wline) ** 2))) if len(edge) else np.nan)
K = np.array([[F0, 0, CX], [0, F0, CY], [0, 0, 1.0]])
RV, TV = np.full((N, 3), np.nan), np.full((N, 3), np.nan); info = []
for i in range(N):
    if not np.isfinite(pan[i, 0, 0]): continue
    g = cv2.GaussianBlur(cv2.imread(os.path.join(fdir, f"f_{i:04d}.jpg"), cv2.IMREAD_GRAYSCALE), (0, 0), 1.2)
    n, rvs, tvs, errs = cv2.solvePnPGeneric(P3, pan[i], K, None, flags=cv2.SOLVEPNP_IPPE); best = None
    for rv, tv in zip(rvs, tvs):
        rv, tv = rv.ravel(), tv.ravel(); edge, sc = foot_edge(g, rv, tv, F0)
        if len(edge) >= 6:
            rv2, tv2, ec, el = refine(rv, tv, pan[i], edge, F0); edge2, sc2 = foot_edge(g, rv2, tv2, F0, search=6)   # once more, tight
            if len(edge2) >= 6: rv2, tv2, ec, el = refine(rv2, tv2, pan[i], edge2, F0); edge, sc = edge2, sc2
        else: rv2, tv2, ec, el = rv, tv, float(np.sqrt(np.mean((proj(rv, tv, P3, F0)[0] - pan[i]) ** 2))), np.nan
        R, _ = cv2.Rodrigues(rv2); C = -R.T @ tv2
        cand = (len(edge), -ec, rv2, tv2, C, ec, el)
        if not (0.3 < C[2] < 2.2): continue
        if best is None or (cand[0], cand[1]) > (best[0], best[1]): best = cand
    if best is None: continue
    ne, _, rv2, tv2, C, ec, el = best; RV[i], TV[i] = rv2, tv2; info.append((i, ne, ec, el, *C))
info = np.array(info); np.savez(outp, rvec=RV, tvec=TV, info=info, focal=F0)
print(f"focal {F0}: anchored frames {len(info)}; corner residual px median {np.median(info[:, 2]):.2f} max {info[:, 2].max():.2f}; skirting residual px median {np.nanmedian(info[:, 3]):.2f}; skirting points median {int(np.median(info[:, 1]))}")
for a, b in ((0, 135), (626, 839)):
    s = info[(info[:, 0] >= a) & (info[:, 0] <= b)]; d = np.linalg.norm(np.diff(s[:, 4:7], axis=0), axis=1)
    print(f"  frames {a}-{b}: {len(s)} anchored; phone from {s[0, 4:7].round(3)} to {s[-1, 4:7].round(3)}; frame-to-frame step median {np.median(d) * 100:.2f} cm, max {d.max() * 100:.1f} cm")
    for q in s[::max(len(s) // 8, 1)]: print(f"     frame {int(q[0]):3d}: phone at X {q[4]:+.3f} Y {q[5]:+.3f} Z {q[6]:.3f} m  corner {q[2]:.2f} px  skirting {q[3]:.2f} px on {int(q[1])} points")
