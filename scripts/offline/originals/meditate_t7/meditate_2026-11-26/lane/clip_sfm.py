"""The phone's path through the lighting clip in hall metres, from the point tracks, started on the frames the grey
panel anchors (lane/clip_anchors.py). One pass forward from the start anchors or backward from the end anchors. $0.
usage: clip_sfm.py <tracks.npz> <anchors.npz> <out.npz> fwd|bwd [--stop N]
Each new frame: its pose from the 3D points it still sees (PnP, RANSAC); points get their 3D once two posed views
of them differ by 2 degrees; every 8 frames the last 40 poses and their points are adjusted together. A frame with
too few 3D points keeps the phone where it was and only turns (flagged 'turn only')."""
import sys, math, numpy as np, cv2, time
from collections import defaultdict
from scipy.optimize import least_squares
from scipy.sparse import lil_matrix
tr = np.load(sys.argv[1]); an = np.load(sys.argv[2]); outp, direction = sys.argv[3], sys.argv[4]
F = float(an["focal"]); CX, CY = 540.0, 960.0; K = np.array([[F, 0, CX], [0, F, CY], [0, 0, 1.0]]); N = int(tr["n_frames"])
T, Fr, XY = tr["track"], tr["frame"], tr["xy"].astype(np.float64); bounds = np.searchsorted(Fr, np.arange(N + 1))
fid = lambda i: T[bounds[i]:bounds[i + 1]]; fxy = lambda i: XY[bounds[i]:bounds[i + 1]]
aRV, aTV = an["rvec"], an["tvec"]; is_anchor = np.isfinite(aRV[:, 0])
room = __import__("json").load(open(sys.argv[sys.argv.index("--room") + 1])); P3 = np.array(room["panel_hall_m"]); PAN = tr["panel"]
ISL = direction.startswith("isl")
if ISL:
    _, ia, ib, i0, i1 = direction.split(":"); ia, ib, i0, i1 = int(ia), int(ib), int(i0), int(i1)
    seed_l = [i0, i1]; order = seed_l + list(range(i0 + 1, i1)) + list(range(i1 + 1, ib + 1)) + list(range(i0 - 1, ia - 1, -1))
    c_, a_, b_ = np.intersect1d(fid(i0), fid(i1), return_indices=True); p0, p1 = fxy(i0)[a_], fxy(i1)[b_]
    E, m_ = cv2.findEssentialMat(p0, p1, K, method=cv2.RANSAC, prob=0.9999, threshold=1.0); n_in, Rr, tr_, m2 = cv2.recoverPose(E, p0, p1, K, mask=m_)
    Hh, mh = cv2.findHomography(p0, p1, cv2.RANSAC, 2.0); print(f"island seed {i0}-{i1}: {len(c_)} common points, essential inliers {int(m_.sum())}, in front {n_in}; one-plane/turn-only fit holds {int(mh.sum())} (lower than essential = real depth)", flush=True)
    aRV = np.full((N, 3), np.nan); aTV = np.full((N, 3), np.nan); aRV[i0] = 0; aTV[i0] = 0; aRV[i1] = cv2.Rodrigues(Rr)[0].ravel(); aTV[i1] = tr_.ravel() * 0.15
    is_anchor = np.isfinite(aRV[:, 0])
elif direction == "fwd": seed_l = [0, 30, 60] + list(range(86, 136)); order = seed_l + list(range(136, N))
else: seed_l = [839, 800, 760, 720] + list(range(700, 625, -1)); order = seed_l + list(range(625, -1, -1))
seed_l = [i for i in seed_l if is_anchor[i]]; seed = set(seed_l); order = [i for i in order if i in seed or not (i in (0, 30, 60, 839, 800, 760, 720))]
CLOSED = "--closed" in sys.argv                                     # closed: the panel also holds the far end
anchor_ok = lambda f_: (not ISL) and is_anchor[f_] and (CLOSED or f_ in seed)
PARALLAX = float(sys.argv[sys.argv.index("--parallax") + 1]) if "--parallax" in sys.argv else 0.4
STOP = int(sys.argv[sys.argv.index("--stop") + 1]) if "--stop" in sys.argv else None
RV, TV = np.full((N, 3), np.nan), np.full((N, 3), np.nan); state = np.zeros(N, np.int8)      # 1 anchor, 2 PnP, 3 turn only
X3 = {}; obs = defaultdict(list)                                                                # track -> [(frame, x, y)]
def rot(rv): return cv2.Rodrigues(np.asarray(rv, np.float64))[0]
def rays_world(i, xy): R = rot(RV[i]); d = np.c_[(xy[:, 0] - CX) / F, (xy[:, 1] - CY) / F, np.ones(len(xy))] @ R; return d / np.linalg.norm(d, axis=1, keepdims=True), -R.T @ TV[i]
def project(rv, tv, X): x = X @ rot(rv).T + tv; return np.c_[F * x[:, 0] / x[:, 2] + CX, F * x[:, 1] / x[:, 2] + CY], x[:, 2]
def triangulate(tid, tol=2.0):
    o = [q for q in obs[tid] if state[q[0]] in (1, 2)]
    if len(o) < (2 if ISL else 3): return None
    par = PARALLAX
    sel = [o[k] for k in sorted(set(np.linspace(0, len(o) - 1, min(len(o), 7)).round().astype(int)))]
    D, C = [], []
    for f_, x_, y_ in sel: d, c = rays_world(f_, np.array([[x_, y_]])); D.append(d[0]); C.append(c)
    D, C = np.array(D), np.array(C)
    if math.degrees(math.acos(np.clip((D @ D.T).min(), -1, 1))) < par: return None
    A = np.zeros((3, 3)); b = np.zeros(3)
    for d, c in zip(D, C): M = np.eye(3) - np.outer(d, d); A += M; b += M @ c
    try: X = np.linalg.solve(A, b)
    except np.linalg.LinAlgError: return None
    for f_, x_, y_ in sel:
        uv, z = project(RV[f_], TV[f_], X[None, :])
        if z[0] < 0.15 or z[0] > 150 or np.hypot(uv[0, 0] - x_, uv[0, 1] - y_) > tol: return None
    return X
def rodrigues_many(rv, X):
    th = np.linalg.norm(rv, axis=1, keepdims=True)
    with np.errstate(invalid="ignore", divide="ignore"): v = np.nan_to_num(rv / th)
    c, s = np.cos(th), np.sin(th); return c * X + s * np.cross(v, X) + (1 - c) * np.sum(v * X, axis=1, keepdims=True) * v
def bundle(free, fixed, max_nfev=25, tol_out=6.0):
    """adjust the poses of `free` frames and every 3D point they see; `fixed` frames hold the scale."""
    frames = list(free) + list(fixed); fpos = {f_: k for k, f_ in enumerate(frames)}; nf = len(free)
    pts = {}; ci, pi, uv = [], [], []
    for f_ in frames:
        ids, xy = fid(f_), fxy(f_)
        for t_, p_ in zip(ids, xy):
            if t_ in X3:
                if t_ not in pts: pts[t_] = len(pts)
                ci.append(fpos[f_]); pi.append(pts[t_]); uv.append(p_)
    if not pts or nf == 0: return 0.0
    ci, pi, uv = np.array(ci), np.array(pi), np.array(uv); plist = list(pts); Xa = np.array([X3[t_] for t_ in plist])
    la = [k for k, f_ in enumerate(free) if anchor_ok(f_)]; lci = np.repeat(np.array(la, int), 4); lX = np.tile(P3, (len(la), 1)); luv = np.array([PAN[free[k]] for k in la]).reshape(-1, 2)
    prv = np.array([aRV[free[k]] for k in la]).reshape(-1, 3); ptv = np.array([aTV[free[k]] for k in la]).reshape(-1, 3); la = np.array(la, int)
    cnt = np.bincount(pi, minlength=len(plist)); keep = cnt[pi] >= 2; ci, pi, uv = ci[keep], pi[keep], uv[keep]
    rv_all = np.array([RV[f_] for f_ in frames]); tv_all = np.array([TV[f_] for f_ in frames])
    x0 = np.r_[rv_all[:nf].ravel(), tv_all[:nf].ravel(), Xa.ravel()]
    def res(p):
        rv = rv_all.copy(); tv = tv_all.copy(); rv[:nf] = p[:3 * nf].reshape(nf, 3); tv[:nf] = p[3 * nf:6 * nf].reshape(nf, 3); X = p[6 * nf:].reshape(-1, 3)
        x = rodrigues_many(rv[ci], X[pi]) + tv[ci]; z = np.where(np.abs(x[:, 2]) < 1e-6, 1e-6, x[:, 2])
        r0 = np.c_[F * x[:, 0] / z + CX - uv[:, 0], F * x[:, 1] / z + CY - uv[:, 1]].ravel()
        if not len(la): return r0
        xl = rodrigues_many(rv[lci], lX) + tv[lci]; r1 = 1.5 * np.c_[F * xl[:, 0] / xl[:, 2] + CX - luv[:, 0], F * xl[:, 1] / xl[:, 2] + CY - luv[:, 1]].ravel()
        return np.r_[r0, r1, ((rv[la] - prv) / 0.004).ravel(), ((tv[la] - ptv) / 0.03).ravel()]
    m0 = 2 * len(ci); m = m0 + 8 * len(la) + 6 * len(la); S = lil_matrix((m, len(x0)), dtype=int); r_ = np.arange(len(ci)); fr_ = ci < nf
    for j, k in enumerate(la):
        for q in range(8): S[m0 + 8 * j + q, 3 * k:3 * k + 3] = 1; S[m0 + 8 * j + q, 3 * nf + 3 * k:3 * nf + 3 * k + 3] = 1
        for q in range(3): S[m0 + 8 * len(la) + 3 * j + q, 3 * k + q] = 1; S[m0 + 8 * len(la) + 3 * len(la) + 3 * j + q, 3 * nf + 3 * k + q] = 1
    for k in range(3):
        S[2 * r_[fr_], 3 * ci[fr_] + k] = 1; S[2 * r_[fr_] + 1, 3 * ci[fr_] + k] = 1
        S[2 * r_[fr_], 3 * nf + 3 * ci[fr_] + k] = 1; S[2 * r_[fr_] + 1, 3 * nf + 3 * ci[fr_] + k] = 1
        S[2 * r_, 6 * nf + 3 * pi + k] = 1; S[2 * r_ + 1, 6 * nf + 3 * pi + k] = 1
    s = least_squares(res, x0, jac_sparsity=S, x_scale="jac", loss="huber", f_scale=1.5, method="trf", max_nfev=max_nfev, ftol=1e-5, xtol=1e-6)
    p = s.x
    for k, f_ in enumerate(free): RV[f_] = p[3 * k:3 * k + 3]; TV[f_] = p[3 * nf + 3 * k:3 * nf + 3 * k + 3]
    Xn = p[6 * nf:].reshape(-1, 3); r = np.abs(res(p)[:m0]).reshape(-1, 2).max(1)
    bad = np.zeros(len(plist)); np.maximum.at(bad, pi, r)
    for k, t_ in enumerate(plist):
        if bad[k] > tol_out: X3.pop(t_, None)                       # a point that will not sit still is dropped
        else: X3[t_] = Xn[k]
    return float(np.sqrt(np.mean(np.minimum(r, 10) ** 2)))
log = []; t0 = time.time(); posed = []
for n_, i in enumerate(order):
    ids, xy = fid(i), fxy(i)
    for t_, p_ in zip(ids, xy): obs[t_].append((i, p_[0], p_[1]))
    if i in seed:
        RV[i], TV[i], state[i] = aRV[i], aTV[i], 1; ninl = -1
        if i == seed_l[-1]:
            posed.append(i)
            for rnd in range(3):
                for f_ in seed_l:
                    for t_ in fid(f_):
                        if t_ not in X3 and len(obs[t_]) >= (2 if ISL else 4):
                            X = triangulate(t_, tol=4.0 if rnd == 0 else 2.5)
                            if X is not None: X3[t_] = X
                n0 = len(X3); rms = 0.0 if ISL else bundle(list(seed_l), [], max_nfev=40); print(f"seed round {rnd}: {n0} points in, {len(X3)} kept, rms {rms:.2f} px", flush=True)
            d = [np.linalg.norm((-rot(RV[f_]).T @ TV[f_]) - (-rot(aRV[f_]).T @ aTV[f_])) for f_ in seed_l]; print(f"seed poses moved from the panel-only answer: median {np.median(d) * 100:.1f} cm, max {max(d) * 100:.1f} cm")
            posed.pop()
    else:
        have = np.array([t_ in X3 for t_ in ids]); ninl = 0; prev = min(posed, key=lambda f_: abs(f_ - i))
        if have.sum() >= 8:
            obj = np.array([X3[t_] for t_ in ids[have]]); img = xy[have]
            ok, rv, tv, inl = cv2.solvePnPRansac(obj, img, K, None, RV[prev].copy().reshape(3, 1), TV[prev].copy().reshape(3, 1), useExtrinsicGuess=True, iterationsCount=300, reprojectionError=3.0, confidence=0.999, flags=cv2.SOLVEPNP_ITERATIVE)
            if not (ok and inl is not None and len(inl) >= 12):
                ok, rv, tv, inl = cv2.solvePnPRansac(obj, img, K, None, RV[prev].copy().reshape(3, 1), TV[prev].copy().reshape(3, 1), useExtrinsicGuess=True, iterationsCount=500, reprojectionError=6.0, confidence=0.999, flags=cv2.SOLVEPNP_ITERATIVE)
            if ok and inl is not None and len(inl) >= 8:
                rv, tv = cv2.solvePnPRefineLM(obj[inl[:, 0]], img[inl[:, 0]], K, None, rv, tv); C = -rot(rv.ravel()).T @ tv.ravel(); Cp = -rot(RV[prev]).T @ TV[prev]
                if np.linalg.norm(C - Cp) < 0.45: RV[i], TV[i], state[i], ninl = rv.ravel(), tv.ravel(), 2, len(inl)
                for k in np.setdiff1d(np.arange(have.sum()), inl[:, 0]):
                    pass
        if state[i] == 0:
            # turn only: the rotation that carries the last frame's points onto this frame's, the phone held in place
            pid, pxy = fid(prev), fxy(prev); common, ia, ib = np.intersect1d(pid, ids, return_indices=True)
            if len(common) >= 6:
                a = np.c_[(pxy[ia, 0] - CX) / F, (pxy[ia, 1] - CY) / F, np.ones(len(ia))]; b = np.c_[(xy[ib, 0] - CX) / F, (xy[ib, 1] - CY) / F, np.ones(len(ib))]
                a /= np.linalg.norm(a, axis=1, keepdims=True); b /= np.linalg.norm(b, axis=1, keepdims=True); w = np.ones(len(a))
                for _ in range(6):
                    U, _, Vt = np.linalg.svd((b * w[:, None]).T @ a); Rr = U @ np.diag([1, 1, np.linalg.det(U @ Vt)]) @ Vt; e = np.linalg.norm(a @ Rr.T - b, axis=1) * F; w = 1.0 / (1.0 + (e / 2.0) ** 2)
                Rn = Rr @ rot(RV[prev]); Cp = -rot(RV[prev]).T @ TV[prev]; RV[i] = cv2.Rodrigues(Rn)[0].ravel(); TV[i] = -Rn @ Cp; state[i] = 3
            else:
                RV[i], TV[i], state[i] = RV[prev], TV[prev], 3
    posed.append(i)
    # new 3D points: tracks alive here, posed often enough, with enough parallax
    new = 0
    if state[i] in (1, 2):
        for t_ in ids:
            if t_ not in X3 and len(obs[t_]) >= (2 if ISL else 3):
                X = triangulate(t_, tol=3.0)
                if X is not None: X3[t_] = X; new += 1
    if n_ % 4 == 3 and state[i] != 1:
        near_ = sorted(posed, key=lambda f_: abs(f_ - i)); win = [f_ for f_ in near_[:28] if state[f_] in (2, 3) or (state[f_] == 1 and len(posed) > len(seed_l) + 8)]; fixed = [f_ for f_ in near_[:90] if f_ not in win]
        keepR = {f_: (RV[f_].copy(), TV[f_].copy()) for f_ in win}; rms = bundle(win, fixed, max_nfev=15)
        mv = max(np.linalg.norm((-rot(RV[f_]).T @ TV[f_]) - (-rot(keepR[f_][0]).T @ keepR[f_][1])) for f_ in win) if win else 0.0
        if mv > 0.5:
            for f_ in win: RV[f_], TV[f_] = keepR[f_]
            print(f"   adjustment at frame {i} refused (a pose jumped {mv:.2f} m)", flush=True)
        for f_ in win:
            if state[f_] == 3: state[f_] = 2 if sum(t_ in X3 for t_ in fid(f_)) >= 30 else 3
    log.append((i, state[i], ninl, new, len(X3)))
    if state[i] == 3 and (len(log) < 2 or log[-2][1] != 3): print(f"   LOST at frame {i} ({i / 24:.2f}s): points with 3D in view {int(np.sum([t_ in X3 for t_ in ids]))} of {len(ids)}", flush=True)
    if n_ % 24 == 0 or i == order[-1]:
        C = -rot(RV[i]).T @ TV[i]; print(f"frame {i:3d} ({i / 24:5.1f}s) {('anchor', 'anchor', 'PnP', 'TURN ONLY')[state[i]]:9s} inliers {ninl:4d} new pts {new:4d} total {len(X3):6d}  phone X {C[0]:+.2f} Y {C[1]:+.2f} Z {C[2]:.2f}  [{time.time() - t0:.0f}s]", flush=True)
    if STOP is not None and i == STOP: break
ids3 = np.array(list(X3), np.int64); P = np.array([X3[t_] for t_ in ids3]) if len(ids3) else np.zeros((0, 3))
np.savez(outp, rvec=RV, tvec=TV, state=state, pt_id=ids3, pt=P, log=np.array(log), focal=F)
st = np.array([l[1] for l in log]); print("frames by PnP:", int((st == 2).sum()), "; turn only:", int((st == 3).sum()), "; turn-only frames:", [l[0] for l in log if l[1] == 3][:80])
