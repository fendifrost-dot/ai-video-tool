"""MATTE FIX, A TEST IN ONE SMALL REGION: the hinge of his glasses (screen left). $0. 29 Nov 2026.
usage: hinge_matte.py <take dir f_%04d.png> <our alpha dir> <Beeble Alpha dir> <fg dir in> <fg dir out> <N> [check.jpg]
WHY: our matte is 8-12 px soft at the hinge (alpha 2-98 % right across the metal). comp_scene.py's
edge_colour_from_inside_px paints every soft-edge pixel with the skin colour just inside, so the hinge comes out as a
brown smear (Fendi, 29 Nov: "this next to my glasses is really bothering me"). Beeble's matte is 1-2 px soft there and
holds the hinge solid.
WHAT: inside ONE box that follows the hinge (template match on the take, frame 40's hinge), the card's alpha becomes
Beeble's alpha, feathered into ours at the box's border. Colour is not touched. Everything outside the box's
footprint is copied bit for bit (printed: pixels changed outside = 0). Take -> card mapping as apply_ratio.py."""
import sys, os, json, shutil, numpy as np, cv2
take, adir, bdir, fin, fout, N = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5], int(sys.argv[6]); check = sys.argv[7] if len(sys.argv) > 7 else None
X0, Y0, W, H = 436, 1400, 1152, 2048; REF = 40; TX0, TY0, TX1, TY1 = 950, 2050, 995, 2105; BX0, BY0, BX1, BY1 = 950, 2056, 987, 2099; SR = 40
os.makedirs(fout, exist_ok=True); t = json.load(open(os.path.join(fin, "track.json"))); shutil.copy(os.path.join(fin, "track.json"), os.path.join(fout, "track.json"))
c, s = np.cos(np.radians(3.518)), np.sin(np.radians(3.518)); Rin = np.array([[c, s], [-s, c]]); tt = np.array([214.89868, -63.607952])
E0 = np.eye(3); E0[:2, :2] = Rin; E0[:2, 2] = -Rin @ tt + np.array([0.0, -1.0]); p1 = np.array(t["per_frame"][0], np.float32) * 2
bn = sorted(n for n in os.listdir(bdir) if not n.startswith(".")); assert len(bn) >= N, len(bn)
gray = lambda i: cv2.cvtColor(cv2.imread(os.path.join(take, "f_%04d.png" % i)), cv2.COLOR_BGR2GRAY)
tpl = gray(REF)[TY0:TY1, TX0:TX1]; offs, sc, sums, tiles = [], [], [], []
for i in range(1, N + 1):
    g = gray(i); r = cv2.matchTemplate(g[TY0 - SR:TY1 + SR, TX0 - SR:TX1 + SR], tpl, cv2.TM_CCOEFF_NORMED); _, mx, _, loc = cv2.minMaxLoc(r); dx, dy = loc[0] - SR, loc[1] - SR; offs.append((dx, dy)); sc.append(mx)
    box = np.zeros((3840, 2160), np.float32); box[BY0 + dy:BY1 + dy, BX0 + dx:BX1 + dx] = 1.0; box = cv2.GaussianBlur(box, (0, 0), 2.5)
    ba = cv2.imread(os.path.join(bdir, bn[i - 1]), cv2.IMREAD_UNCHANGED); ba = ba[..., 0] if ba.ndim == 3 else ba; ba = ba.astype(np.float32) / (65535.0 if ba.dtype == np.uint16 else 255.0)
    full = np.zeros((3840, 2160), np.float32); full[Y0:Y0 + H, X0:X0 + W] = ba
    Hm = cv2.getPerspectiveTransform(p1, np.array(t["per_frame"][i - 1], np.float32) * 2) @ E0
    ww = cv2.warpPerspective(box, Hm, (2160, 3840), flags=cv2.INTER_LINEAR); wb = cv2.warpPerspective(full, Hm, (2160, 3840), flags=cv2.INTER_LINEAR)
    f = cv2.imread(os.path.join(fin, "f_%04d.png" % i), cv2.IMREAD_UNCHANGED); o = f.copy(); reg = ww > 1e-3; a0 = f[..., 3].astype(np.float32) / 65535.0
    o[..., 3] = np.where(reg, np.clip(((1 - ww) * a0 + ww * wb) * 65535.0, 0, 65535).round(), f[..., 3]).astype(np.uint16)
    cv2.imwrite(os.path.join(fout, "f_%04d.png" % i), o, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    ys, xs = np.nonzero(reg); a1 = o[..., 3].astype(np.float32) / 65535.0; soft = lambda a: int(((a > 0.02) & (a <= 0.98) & reg).sum()); sums.append((float(a0[reg].sum()), float(a1[reg].sum())))
    if i in (1, REF, N // 2 + 20, N):
        print(f"frame {i}: hinge found at offset {dx:+d},{dy:+d} (match {mx:.3f}); region {xs.min()}-{xs.max()} x {ys.min()}-{ys.max()} of the card; soft pixels in it {soft(a0)} -> {soft(a1)}; "
              f"pixels changed outside the region {int(((o != f).any(2) & ~reg).sum())}; colour changed anywhere {int((o[..., :3] != f[..., :3]).sum())}")
        if check is not None:
            y0, x0 = max(0, ys.min() - 30), max(0, xs.min() - 30); cr = lambda im: cv2.resize(im[y0:y0 + 110, x0:x0 + 100], None, fx=6, fy=6, interpolation=cv2.INTER_NEAREST)
            on = lambda k: ((k[..., :3] / 257.0) * (k[..., 3:] / 65535.0) + np.array([200, 190, 180.0]) * (1 - k[..., 3:] / 65535.0)).astype(np.uint8)
            tiles.append(np.hstack([cr(on(f)), cr(on(o)), cr(cv2.cvtColor((f[..., 3] >> 8).astype(np.uint8), cv2.COLOR_GRAY2BGR)), cr(cv2.cvtColor((o[..., 3] >> 8).astype(np.uint8), cv2.COLOR_GRAY2BGR))]))
o_ = np.array(offs); s_ = np.array(sums); d = np.abs(np.diff(s_, axis=0))
print(f"hinge track over {N} frames: x {o_[:, 0].min():+d}..{o_[:, 0].max():+d}, y {o_[:, 1].min():+d}..{o_[:, 1].max():+d}, biggest one-frame step {np.abs(np.diff(o_, axis=0)).max()} px, weakest match {min(sc):.3f}")
print(f"matte inside the region, frame-to-frame change of its sum: before mean {d[:, 0].mean():.1f} max {d[:, 0].max():.1f}; after mean {d[:, 1].mean():.1f} max {d[:, 1].max():.1f} (pixels)")
if check is not None and tiles: cv2.imwrite(check, np.vstack(tiles), [cv2.IMWRITE_JPEG_QUALITY, 92])
print("card frames written", N)
