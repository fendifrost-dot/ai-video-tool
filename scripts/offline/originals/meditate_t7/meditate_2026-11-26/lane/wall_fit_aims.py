"""Fit where his lamps POINT (and the two unpinned places, inside their error bars) to the pattern on the wall
behind his seat and to his head's two readings. Closed-form light (inverse square, cosine lobes, no shadows), so it
is fast; the answer is then PROVED in Blender (wall_solve.py-style render), not trusted from here. $0.
usage: wall_fit_aims.py <wall_solve.json> <out.json>"""
import sys, json, numpy as np
from scipy.optimize import least_squares
J = json.load(open(sys.argv[1])); P = np.array(J["points"]); A0 = np.array([0.675, -0.057]); u = np.array([-0.834, -0.551]); u /= np.linalg.norm(u)
keep = ~((P[:, 0] < 0.15) & (P[:, 1] < 1.4)); P = P[keep]; Xw = np.c_[A0[0] + P[:, 0] * u[0], A0[1] + P[:, 0] * u[1], P[:, 1]]; nw = np.array([-u[1], u[0], 0.0]); nw = nw if nw[1] > 0 else -nw; t = P[:, 6] / P[:, 6].mean()
# his head as a matte ball seen from the take's camera, cut into the same bands the take is read in
Rb, Cb, cam = 0.11, np.array([0.0, 0.0, 0.98]), np.array([-0.056, 2.63, 1.0]); g = np.linspace(-1, 1, 81); xx, zz = np.meshgrid(g, g); ok = xx ** 2 + zz ** 2 < 0.97; yy = np.sqrt(np.clip(1 - xx ** 2 - zz ** 2, 0, 1)); N = np.c_[xx[ok], yy[ok], zz[ok]]; hx, hz = xx[ok], zz[ok]
row = (1 - hz) / 2                                      # 0 = top of the ball, 1 = bottom
band = (row > 0.06) & (row < 0.30); half = np.sqrt(np.clip(1 - hz ** 2, 0, 1)); inner = np.abs(hx) < 0.76 * half
mL, mR = band & inner & (hx < 0), band & inner & (hx > 0)                       # picture left = +X, and the picture's x runs to -X
mL, mR = band & inner & (hx > 0), band & inner & (hx < 0)
cw = np.abs(hx) < 0.5 * np.sqrt(1 - (1 - 2 * 0.18) ** 2); mT, mF = (row > 0.06) & (row < 0.18) & cw, (row > 0.24) & (row < 0.36) & cw
Xh = Cb + Rb * N
Dj = np.array(J.get("door", [])); Xd = np.c_[Dj[:, 4], Dj[:, 5], Dj[:, 1]]; nd = np.array([0.911, 0.412, 0.0]); td = Dj[:, 6] / P[:, 6].mean()
def unit(v): return v / np.linalg.norm(v)
def aim_dir(pos, yaw, pit, base):
    """the lamp's facing: base direction (toward him) turned by yaw about the vertical and tipped by pit."""
    b = unit(base - pos); az = np.arctan2(b[1], b[0]) + yaw; el = np.arcsin(b[2]) + pit; return np.array([np.cos(el) * np.cos(az), np.cos(el) * np.sin(az), np.sin(el)])
def lamp(pos, n, X, nx, lobe=True):
    d = X - pos; r = np.linalg.norm(d, axis=1); l = d / r[:, None]; emit = np.clip(l @ n, 0, None) if lobe else 1.0; recv = np.clip(-(l * nx).sum(1), 0, None); return emit * recv / r ** 2
him = np.array([0.0, 0.0, 0.85]); pA, pF, pW = np.array([0.87, 0.56, 1.74]), np.array([0.83, 2.18, 0.43]), np.array([1.10, 2.30, 1.30])
def model(p):
    eA, eW, eF, eR, eV, eC, yA, tA, yF, tF, yV, tV, zV, yoff, rx, ry, kd = p
    pV = np.array([-0.22, 2.75 + yoff, zV]); pR = np.array([-0.80 + rx, 1.50 + ry, 0.52]); nA, nF, nV = aim_dir(pA, yA, tA, him), aim_dir(pF, yF, tF, him), aim_dir(pV, yV, tV, him); nW = unit(him - pW)
    out = []
    for X, nx in ((Xw, np.tile(nw, (len(Xw), 1))), (Xh, N), (Xd, np.tile(nd, (len(Xd), 1)))):
        c = np.zeros(len(X))
        for gx in (-1.1, 0, 1.1):
            for gy in (-1.1, 0, 1.1): c += lamp(np.array([0.3 + gx, 1.5 + gy, 2.55]), np.array([0, 0, -1.0]), X, nx) / 9
        out.append(np.c_[eA * lamp(pA, nA, X, nx), eW * lamp(pW, nW, X, nx), eF * lamp(pF, nF, X, nx), eR * lamp(pR, None, X, nx, False), eV * lamp(pV, nV, X, nx), eC * c])
    return out, (pV, pR, nA, nF, nV)
def res(p, full=False):
    (w, h, dd), geo = model(p); k0 = w.sum(1).mean(); sw = w.sum(1) / k0; sdr = p[16] * dd.sum(1) / k0; sh = h.sum(1); lr = sh[mL].mean() / sh[mR].mean(); tf = sh[mT].mean() / sh[mF].mean()
    r = np.r_[(sw / t - 1), 0.8 * (sdr / td - 1), 6 * (lr - 1.104), 6 * (tf - 0.996), 0.02 * (p[6:12] / 0.6), 0.05 * (p[13:16] / 0.3)]
    return (r, sw, lr, tf, w, h, geo, sdr) if full else r
lo = [0] * 6 + [-1.0, -0.9, -1.0, -0.9, -0.9, -0.6, 1.20, -0.25, -0.35, -0.35, 0.7]; hi = [50] * 6 + [1.0, 0.9, 1.0, 0.9, 0.9, 0.9, 1.85, 0.25, 0.35, 0.35, 1.15]
rng = np.random.default_rng(3); best = None
for k in range(60):
    p0 = np.r_[rng.uniform(0.2, 3, 6), rng.uniform(-0.4, 0.4, 6), rng.uniform(1.3, 1.7), 0, rng.uniform(-0.2, 0.2, 2), 0.95]; q = least_squares(res, p0, bounds=(lo, hi), loss="linear")
    if best is None or q.cost < best.cost: best = q
p = best.x; r, sw, lr, tf, w, h, (pV, pR, nA, nF, nV), sdr = res(p, True); ed = sdr / td - 1; print(f"door: rms {np.sqrt(np.mean(ed ** 2)) * 100:.1f} % on {len(td)} points (door paint factor {p[16]:.2f}); model bottom/top of the door {sdr[Dj[:, 1] < 0.6].mean() / sdr[Dj[:, 1] > 1.4].mean():.2f}, take {td[Dj[:, 1] < 0.6].mean() / td[Dj[:, 1] > 1.4].mean():.2f}"); err = sw / t - 1; names = ["A_wardrobe_led", "W_window", "F_floor_led", "R_round_bulb", "V_vanity_led", "C_room_bounce"]
print(f"closed-form fit: wall rms {np.sqrt(np.mean(err ** 2)) * 100:.1f} % (worst {np.abs(err).max() * 100:.1f} %) on {len(t)} points; head left/right {lr:.3f} (his 1.104), top/forehead {tf:.3f} (his 0.996)")
sh_w = w.mean(0) / w.mean(0).sum(); sh_h = h.mean(0) / h.mean(0).sum()
for j, nm in enumerate(names): print(f"   {nm:15s} share of the wall's light {sh_w[j] * 100:4.0f} %, of his head's {sh_h[j] * 100:4.0f} %")
deg = np.degrees; print(f"   vanity LED: height {p[12]:.2f} m, {p[13] * 100:+.0f} cm along Y, turned {deg(p[10]):+.0f} deg / tipped {deg(p[11]):+.0f} deg from 'at his chest' (facing {nV.round(2)}); wardrobe LED turned {deg(p[6]):+.0f} / tipped {deg(p[7]):+.0f}; floor LED turned {deg(p[8]):+.0f} / tipped {deg(p[9]):+.0f}; round bulb at {pR.round(2)}")
def tgt(pos, n): return (pos + n * 2.5).tolist()
json.dump({"names": names, "rel_energy": p[:6].tolist(), "A": {"pos": pA.tolist(), "aim": tgt(pA, nA)}, "F": {"pos": pF.tolist(), "aim": tgt(pF, nF)}, "V": {"pos": pV.tolist(), "aim": tgt(pV, nV)}, "R": {"pos": pR.tolist()}, "W": {"pos": pW.tolist(), "aim": him.tolist()},
           "wall_rms": float(np.sqrt(np.mean(err ** 2))), "head_lr": float(lr), "head_tf": float(tf), "share_head": sh_h.tolist()}, open(sys.argv[2], "w"), indent=1)
