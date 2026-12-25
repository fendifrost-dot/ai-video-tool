"""Floor light (feet on the floor), window (well-seen points) and vanity (rays from the standing spot + depth of
well-seen desk points), in hall metres, from the measured path. $0. Picks are 1080-wide pixel coordinates."""
import sys, json, numpy as np, cv2
d = sys.argv[1]; F, CX, CY = 1564.45, 540.0, 960.0
S = np.load(f"{d}/sfm_fwd.npz"); par = np.load(f"{d}/sfm_fwd_parallax.npy"); tr = np.load(f"{d}/tracks.npz"); T, Fr, XY = tr["track"], tr["frame"], tr["xy"].astype(np.float64); bnd = np.searchsorted(Fr, np.arange(841)); pid = {int(t_): k for k, t_ in enumerate(S["pt_id"])}
rot = lambda rv: cv2.Rodrigues(np.asarray(rv, np.float64))[0]; cen = lambda f: -rot(S["rvec"][f]).T @ S["tvec"][f]
def ray(f, uv): dd = rot(S["rvec"][f]).T @ np.array([(uv[0] - CX) / F, (uv[1] - CY) / F, 1.0]); return cen(f), dd / np.linalg.norm(dd)
def floor(f, uv, z=0.0): c, dd = ray(f, uv); return c + dd * (z - c[2]) / dd[2]
def on_vertical(f, uv, xy):
    c, dd = ray(f, uv); A_ = np.array([[dd[0], 0], [dd[1], 0]]); tt = ((xy - c[:2]) @ dd[:2]) / (dd[:2] @ dd[:2]); return c + dd * tt
out = {}
# ---- floor light
feet360 = [floor(360, p, 0.01) for p in ((621, 1381), (1007, 1490), (897, 1190))]; c360 = np.mean(feet360, 0); feet340 = [floor(340, p, 0.01) for p in ((739, 1397), (1020, 1197))]
print("FLOOR LIGHT stand: feet on the floor (frame 360):", np.round(feet360, 3)[:, :2].tolist(), "-> centre", c360[:2].round(3), "; leg spread", [round(float(np.linalg.norm(a - b)), 2) for a, b in ((feet360[0], feet360[1]), (feet360[1], feet360[2]), (feet360[0], feet360[2]))], "m")
print("   same feet from frame 340 (left, rear):", np.round(feet340, 3)[:, :2].tolist(), "; apart from frame 360's:", [round(float(np.linalg.norm(a - b)) * 100, 1) for a, b in ((feet340[0], feet360[0]), (feet340[1], feet360[2]))], "cm")
hub = on_vertical(360, (827, 1308), c360[:2]); led = [on_vertical(360, (707, 997), c360[:2]), on_vertical(340, (816, 1005), c360[:2])]; Fp = np.mean(led, 0)
dist = np.linalg.norm(Fp - cen(360)); w = np.linalg.norm(np.array([643, 927]) - [750, 950]) / F * dist; h = np.linalg.norm(np.array([750, 950]) - [777, 1067]) / F * dist
print(f"   pole hub {hub[2]:.2f} m up; LIGHT CENTRE X {Fp[0]:+.3f}  Y {Fp[1]:+.3f}  Z {Fp[2]:.3f} m (frames 360 / 340 agree to {np.linalg.norm(led[0] - led[1]) * 100:.1f} cm); phone {dist:.2f} m from it; lit face about {w * 100:.0f} x {h * 100:.0f} cm; from his head {np.linalg.norm(Fp - [0, 0, 0.98]):.2f} m")
out["F_floor_led"] = {"pos": Fp.tolist(), "size_m": [float(w), float(h)], "stand_xy": c360[:2].tolist()}
# ---- window: well-seen points in the window views
ids = np.unique(np.concatenate([T[bnd[f]:bnd[f + 1]] for f in range(236, 300)])); P = np.array([S["pt"][pid[int(i)]] for i in ids if int(i) in pid and par[pid[int(i)]] >= 4]); P = P[(np.abs(P) < 6).all(1)]
print(f"WINDOW side: {len(P)} points seen from >= 4 deg apart: X {np.percentile(P[:, 0], [10, 50, 90]).round(2)}, Y {np.percentile(P[:, 1], [10, 50, 90]).round(2)}, Z {np.percentile(P[:, 2], [10, 50, 90]).round(2)}")
# sill objects: the row of things on the sill; the glass is behind them. Wall direction = the door wall's (114.3 deg), through the far side of the sill row
wdir = np.array([np.cos(np.radians(114.3)), np.sin(np.radians(114.3))]); nrm = np.array([wdir[1], -wdir[0]]); off = P[:, :2] @ nrm; along = P[:, :2] @ wdir
print(f"   across the room (out from his centre line, + = frame left): 10/50/90/98 % at {np.percentile(off, [10, 50, 90, 98]).round(2)} m; along the wall {np.percentile(along, [5, 95]).round(2)} m")
o98 = np.percentile(off, 97); a5, a95 = np.percentile(along, [5, 95]); wc = nrm * o98 + wdir * (a5 + a95) / 2; Wp = np.array([wc[0], wc[1], 1.25]); print(f"   window plane {o98:.2f} m out; WINDOW centre taken as X {Wp[0]:+.2f}  Y {Wp[1]:+.2f}  Z {Wp[2]:.2f} (sill row {a95 - a5:.2f} m long; glass height not measured: blinds)")
out["W_window"] = {"pos": Wp.tolist(), "wall_dir_deg": 114.3, "width_m": float(a95 - a5)}
# ---- vanity: mirror bottom corners on frame 396, depth from well-seen points in the desk views
for f in (396, 400, 404):
    ids_, xy_ = T[bnd[f]:bnd[f + 1]], XY[bnd[f]:bnd[f + 1]]; R_ = rot(S["rvec"][f]); c = cen(f)
    Q = np.array([(x, y, (R_ @ S["pt"][pid[int(t_)]] + S["tvec"][f])[2], *S["pt"][pid[int(t_)]]) for t_, (x, y) in zip(ids_, xy_) if int(t_) in pid and par[pid[int(t_)]] >= 3])
    if len(Q): print(f"VANITY view frame {f}: {len(Q)} well-seen points; depth in front of the phone 10/50/90 %: {np.percentile(Q[:, 2], [10, 50, 90]).round(2)} m; heights {np.percentile(Q[:, 5], [10, 50, 90]).round(2)}; upper-left quarter (mirror side) depths: {np.percentile(Q[(Q[:, 1] < 700), 2], [25, 50, 75]).round(2) if (Q[:, 1] < 700).sum() > 4 else 'few'}")
c, dl = ray(396, (300, 385)); _, dr = ray(396, (690, 350)); ang = np.degrees(np.arccos(dl @ dr)); print(f"   mirror bottom corners on frame 396 are {ang:.1f} deg apart; bearing of the mirror's middle from the standing spot {c.round(2)}: {((dl + dr) / 2).round(3)}")
json.dump(out, open(f"{d}/lights_FW.json", "w"), indent=1)
