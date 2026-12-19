"""Join the two mid-clip reconstructions (round bulb, vanity) to the hall's metres. $0.
R island -> hall: the 3D points both reconstructions share (frames 380-411), a similarity found by RANSAC.
V island -> hall: rotation from the one-frame steps 511..513 -> 514..516 (points tracked across), position and
scale from the phone's place at both ends (frame 514 = where the R island leaves it, frame 596 = where the
anchored end run picks it up at 602). Prints every check; writes measure/islands_to_hall.json."""
import sys, json, numpy as np, cv2
d = sys.argv[1]; F, CX, CY = 1564.45, 540.0, 960.0
Fw, Bw, Ri, Vi = (np.load(f"{d}/sfm_{n}.npz") for n in ("fwd", "bwd", "islR", "islV")); par = np.load(f"{d}/sfm_fwd_parallax.npy")
tr = np.load(f"{d}/tracks.npz"); T, Fr, XY = tr["track"], tr["frame"], tr["xy"].astype(np.float64); bnd = np.searchsorted(Fr, np.arange(841))
rot = lambda rv: cv2.Rodrigues(np.asarray(rv, np.float64))[0]; cen = lambda S, f: -rot(S["rvec"][f]).T @ S["tvec"][f]
def umeyama(A, B):
    ma, mb = A.mean(0), B.mean(0); a, b = A - ma, B - mb; U, Sg, Vt = np.linalg.svd(b.T @ a / len(A)); D = np.diag([1, 1, np.sign(np.linalg.det(U @ Vt))])
    R = U @ D @ Vt; s = np.trace(np.diag(Sg) @ D) / (a ** 2).sum(1).mean(); return s, R, mb - s * R @ ma
# ---- R island -> hall
ids, ia, ib = np.intersect1d(Fw["pt_id"], Ri["pt_id"], return_indices=True); g = par[ia] >= 3.0; A, B = Ri["pt"][ib][g], Fw["pt"][ia][g]
rng = np.random.default_rng(1); best = None
for _ in range(3000):
    k = rng.choice(len(A), 4, replace=False); s, R, t = umeyama(A[k], B[k]); e = np.linalg.norm(A @ (s * R).T + t - B, axis=1); n = int((e < 0.04).sum())
    if best is None or n > best[0]: best = (n, e < 0.04)
sR, RR, tR = umeyama(A[best[1]], B[best[1]]); e = np.linalg.norm(A @ (sR * RR).T + tR - B, axis=1)
toH_R = lambda X: X @ (sR * RR).T + tR
dc = [np.linalg.norm(toH_R(cen(Ri, f)) - cen(Fw, f)) for f in range(380, 411) if Ri["state"][f] == 2 and Fw["state"][f] == 2]
print(f"R island -> hall: {len(A)} shared points (seen from >=3 deg apart), {best[0]} agree within 4 cm, median miss {np.median(e[best[1]]) * 100:.1f} cm; scale {sR:.4f}")
print(f"   check, the phone on the 31 shared frames: the two reconstructions put it {np.median(dc) * 100:.1f} cm apart (median), {max(dc) * 100:.1f} cm (worst)")
zR = toH_R(Ri["pt"])[:, 2]; print(f"   check, the island's own points in hall heights: lowest 1 % at {np.percentile(zR, 1):+.3f} m, 5 % at {np.percentile(zR, 5):+.3f} m (the floor is 0)")
# ---- V island -> hall
RcH = lambda f: rot(Ri["rvec"][f]) @ RR.T                                     # camera rotation of an R-island frame, in hall axes
Av = []
for f in (510, 511, 512, 513):
    for g_ in (514, 515, 516, 517):
        c, a, b = np.intersect1d(T[bnd[f]:bnd[f + 1]], T[bnd[g_]:bnd[g_ + 1]], return_indices=True)
        if len(c) < 8 or Ri["state"][f] != 2 or Vi["state"][g_] != 2: continue
        pa, pb = XY[bnd[f]:bnd[f + 1]][a], XY[bnd[g_]:bnd[g_ + 1]][b]
        ra = np.c_[(pa[:, 0] - CX) / F, (pa[:, 1] - CY) / F, np.ones(len(pa))]; rb = np.c_[(pb[:, 0] - CX) / F, (pb[:, 1] - CY) / F, np.ones(len(pb))]
        ra /= np.linalg.norm(ra, axis=1, keepdims=True); rb /= np.linalg.norm(rb, axis=1, keepdims=True); w = np.ones(len(ra))
        for _ in range(8):
            U, _, Vt = np.linalg.svd((rb * w[:, None]).T @ ra); Rr = U @ np.diag([1, 1, np.linalg.det(U @ Vt)]) @ Vt; er = np.linalg.norm(ra @ Rr.T - rb, axis=1) * F; w = 1 / (1 + (er / 2) ** 2)
        Av.append(((Rr @ RcH(f)).T @ rot(Vi["rvec"][g_]), len(c), f, g_, float(np.median(er))))
M = sum(a[0] * a[1] for a in Av); U, _, Vt = np.linalg.svd(M); RV_ = U @ np.diag([1, 1, np.linalg.det(U @ Vt)]) @ Vt
RV_ = RV_.T                                                                   # island V axes -> hall axes
RV_ = np.linalg.inv(RV_) if False else RV_
spread = [np.degrees(np.arccos(np.clip((np.trace(a[0] @ (U @ np.diag([1, 1, np.linalg.det(U @ Vt)]) @ Vt).T) - 1) / 2, -1, 1))) for a in Av]
print(f"V island rotation: {len(Av)} frame pairs across the swing (points carried {[a[1] for a in Av]}); they differ from their mean by median {np.median(spread):.2f} deg, worst {max(spread):.2f} deg")
A_V = (U @ np.diag([1, 1, np.linalg.det(U @ Vt)]) @ Vt).T                     # X_hall = s * A_V @ X_islV + t
# A maps hall -> island in the product above (Rc_hall^T Rc_isl gives island<-hall transpose); fix by test below
def chord(Am):
    c0, c1 = cen(Vi, 514), cen(Vi, 596); h0 = toH_R(cen(Ri, 513)); h1 = np.mean([cen(Bw, f) for f in (602, 603, 604, 605, 606)], 0)
    v, hv = Am @ (c1 - c0), h1 - h0; s = np.linalg.norm(hv) / np.linalg.norm(c1 - c0); ang = np.degrees(np.arccos(np.clip(v @ hv / np.linalg.norm(v) / np.linalg.norm(hv), -1, 1))); return s, ang, h0, h1, c0, c1
cands = [(chord(Am), Am) for Am in (A_V, A_V.T)]; (sV, ang, h0, h1, c0, c1), A_V = min(cands, key=lambda q: q[0][1])
print(f"   the phone's travel 514 -> 596: hall {np.linalg.norm(h1 - h0):.3f} m (from {h0.round(3)} to {h1.round(3)}); the island's own travel, turned into hall axes, points {ang:.1f} deg away from that (0 = perfect); other reading of the rotation {max(c[0][1] for c in cands):.1f} deg")
tV = h0 - sV * A_V @ c0; toH_V = lambda X: X @ (sV * A_V).T + tV
zV = toH_V(Vi["pt"])[:, 2]; print(f"   scale {sV:.4f}; the island's points in hall heights: 1 % {np.percentile(zV, 1):+.2f}, 50 % {np.percentile(zV, 50):+.2f}, 99 % {np.percentile(zV, 99):+.2f} m; phone height through the island {min(toH_V(np.array([cen(Vi, f) for f in range(514, 597)]))[:, 2]):.2f} to {max(toH_V(np.array([cen(Vi, f) for f in range(514, 597)]))[:, 2]):.2f} m")
up = A_V.T @ np.array([0, 0, 1.0]); print(f"   end miss by construction 0; the far end (596 -> 602) lands {np.linalg.norm(toH_V(c1) - h1) * 100:.1f} cm from the anchored run")
json.dump({"R": {"s": float(sR), "R": RR.tolist(), "t": tR.tolist()}, "V": {"s": float(sV), "R": A_V.tolist(), "t": tV.tolist(), "chord_angle_deg": float(ang)}}, open(f"{d}/islands_to_hall.json", "w"), indent=1)
