"""Y2's plate layers: the AFTERMATH still (AF) with the Seedance AF video only where something MOVES, at the still's
sharpness, with his baked shadow. $0. 4 Dec 2026. One script for what him/hybrid_plate.py + integrate/carry_still.py +
him/layers_from_plate.py did for the locked shot (those hard-code the MONK still and the monks' boxes).

Same rules as the locked shot's plate (HIS_TAKE_IN_A_BUILT_PLATE.md, step B):
  out  = the AF still (its light, sharper), except inside M where it is the registered video frame brought to the
         still's tone at that place
  M    = every man lying down, where he is in this frame or in the still. A man is found WITHOUT a person model
         (the selfie segmenter is unreliable on masked men lying flat): the picture against the EMPTY plate of the same
         camera (fight_gen/gemini/terrace_6547_empty_v1.jpg, to which the AF still is registered, 0.7 px), over 30
         levels after a 3 px blur, within 70 px of where the still has a man. Their own shadows come with them.
         + everything that changes over the clip and is NOT floor and not round the racks (flags)
  men  = the STILL's fine detail (finer than 5 px) fetched through DIS optical flow frame -> still, the video's coarse
         colour kept (carry_still.py's rule, same thresholds), only inside M
  shadow = his shadow on the stone exactly as baked into the locked shot's plate: ratio = locked plate frame 1
         (layers_6547_c16/plate/p_0001.jpg) / the monk still, read in the window round his seat (he sits the same way;
         the ratio is the same on the locked frames 1, 96 and 192), 1 elsewhere
Writes <out>/plate/p_####.jpg and <out>/far/c_####.jpg (2160 x 3870, as the set reads them) and links the set's masks.
usage: plate_y2.py <reg dir> <out layers dir> <first video frame> <N> [--sheet out.jpg] [--dust g]"""
import cv2, sys, os, json, numpy as np
reg, out, F0, N = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); opt = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
sheet = opt("--sheet"); DUST = float(opt("--dust", "0"))
N_ = "/Users/workhard/avt_work/meditate_2026-11-26/"; W_ = "/Volumes/T7/_avt_work/meditate_2026-11-26/"; L0 = N_ + "terrace/layers_6547_c16/"; WP = W_ + "terrace/weapons_6547c/"; W, HV = 2160, 3840
for d in ("plate", "far"): os.makedirs(os.path.join(out, d), exist_ok=True)
for f in ("near.png", "stand.png", "front.png", "foot_row.npy"):
    if not os.path.exists(os.path.join(out, f)): os.symlink(L0 + f, os.path.join(out, f))
A0 = cv2.imread(N_ + "y2/af_r1_registered.jpg"); E0 = cv2.imread(N_ + "fight_gen/gemini/terrace_6547_empty_v1.jpg"); P0 = cv2.imread(WP + "plate_weapons.jpg"); PH, PW = A0.shape[:2]; H = int(round(PH * W / PW))
up = lambda im, it=cv2.INTER_CUBIC: cv2.resize(im, (W, H), interpolation=it)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
el = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
A8 = up(A0); A8s = up(A0, cv2.INTER_LANCZOS4); E8 = up(E0); S = lin(A8.astype(np.float32) / 255); Eb = cv2.GaussianBlur(E8, (0, 0), 3).astype(np.float32)
ms = cv2.imread(N_ + "y2/af_men_still.png", 0) > 127; ms70 = cv2.dilate(ms.astype(np.uint8), el(70)) > 0
near = up(cv2.imread(L0 + "near.png", 0), cv2.INTER_LINEAR) > 127; stand = up(cv2.imread(L0 + "stand.png", 0), cv2.INTER_LINEAR) > 127; floor = near & ~stand
ra = cv2.dilate((up(cv2.imread(WP + "racks_rgba.png", cv2.IMREAD_UNCHANGED)[..., 3], cv2.INTER_LINEAR) > 40).astype(np.uint8), el(30)) > 0
J = json.load(open(os.path.join(reg, "prep_room.json"))); Af = np.array(J["affine_plate_to_clip"], np.float32); yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); cx = Af[0, 0] * xx + Af[0, 1] * yy + Af[0, 2]; cy = Af[1, 0] * xx + Af[1, 1] * yy + Af[1, 2]
cov = np.clip(cv2.distanceTransform(((cx >= 2) & (cx <= W - 3) & (cy >= 2) & (cy <= HV - 3) & (yy <= HV - 3)).astype(np.uint8), cv2.DIST_L2, 5) / 20.0, 0, 1)
def V(n):
    v = A8.copy(); v[:HV] = cv2.imread(os.path.join(reg, "f_%04d.png" % (F0 + n - 1))); return v
# his shadow as baked into the locked shot's plate (window round his seat)
pl = cv2.imread(L0 + "plate/p_0001.jpg"); b3 = lambda im: lin(cv2.GaussianBlur(im, (0, 0), 3).astype(np.float32) / 255).mean(2)
rr = np.clip(b3(pl) / np.maximum(b3(up(P0)), 1e-4), 0.03, 1.0); win = np.zeros((H, W), np.float32); win[2850:3760, 300:1640] = 1; win = cv2.GaussianBlur(win, (0, 0), 25); rr = 1 - (1 - rr) * win
print("his baked shadow: darkest %.3f; under 0.9 on %.2f %% of the frame" % (float(rr.min()), 100 * float((rr < 0.9).mean())), flush=True)
# what changes over the clip, outside the floor and the racks
g = lambda im: cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (0, 0), 2.0).astype(np.float32); lo_ = hi_ = None
for n in range(1, N + 1, 2):
    q = g(V(n)); lo_ = q if lo_ is None else np.minimum(lo_, q); hi_ = q if hi_ is None else np.maximum(hi_, q)
T = ((hi_ - lo_) > 22) & ~floor & ~ra & ~ms70; T[:1750] = False      # the sky and the peaks stay the still's (the video redrew the clouds); flags and what moves at the railing only T = cv2.morphologyEx(T.astype(np.uint8), cv2.MORPH_OPEN, el(2)); T = cv2.dilate(T, el(8)) > 0
print("still: men %.2f %% of the frame; moving and not floor %.2f %%; video covers %.2f %%" % (100 * ms.mean(), 100 * T.mean(), 100 * float((cov > 0.999).mean())), flush=True)
q4 = 4; sm = lambda a: cv2.resize(a, (W // q4, H // q4), interpolation=cv2.INTER_AREA); Sq = sm(S)
def tone(v, w):
    """local ratio still / video from the pixels both pictures share unchanged (w), per channel (hybrid_plate.py)"""
    vq = sm(v); o = None; got = None
    for sg in (8, 30, 120):
        ws = cv2.GaussianBlur(w, (0, 0), sg); r_ = cv2.GaussianBlur(Sq * w[..., None], (0, 0), sg) / np.maximum(cv2.GaussianBlur(vq * w[..., None], (0, 0), sg), 1e-5); ok = (ws > 0.08)[..., None].astype(np.float32)
        if o is None: o, got = r_ * ok, ok
        else: o = o + r_ * ok * (1 - got); got = np.maximum(got, ok)
    gl = (Sq * w[..., None]).reshape(-1, 3).sum(0) / np.maximum((vq * w[..., None]).reshape(-1, 3).sum(0), 1e-5); o = o + gl * (1 - got)
    return cv2.resize(np.clip(cv2.GaussianBlur(o, (0, 0), 3), 0.6, 1.6), (W, H), interpolation=cv2.INTER_LINEAR)
w0 = sm((~cv2.dilate(ms.astype(np.uint8), el(90)).astype(bool) & ~ra & (cov > 0.999)).astype(np.float32))
# the men's boxes for the flow (each blob of the still's men, padded)
nb, lab, st, _ = cv2.connectedComponentsWithStats(ms.astype(np.uint8)); BOX = [(max(0, st[i, 0] - 90), max(0, st[i, 1] - 90), min(W, st[i, 0] + st[i, 2] + 90), min(HV, st[i, 1] + st[i, 3] + 90)) for i in range(1, nb) if st[i, 4] > 20000]
print("boxes for the men:", BOX, flush=True)
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); dis.setFinestScale(1); gray = lambda im: cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
def flow_box(f, s):
    gf, gs = cv2.GaussianBlur(gray(f), (0, 0), 1.5), cv2.GaussianBlur(gray(s), (0, 0), 1.5); fw = dis.calc(gf, gs, None); bw = dis.calc(gs, gf, None)
    hh, ww = gf.shape; y_, x_ = np.mgrid[0:hh, 0:ww].astype(np.float32); bx = cv2.remap(bw, x_ + fw[..., 0], y_ + fw[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return fw, np.hypot(fw[..., 0] + bx[..., 0], fw[..., 1] + bx[..., 1])
med = None; qb = lambda im8: cv2.GaussianBlur(cv2.resize(im8, (W // 4, H // 4), interpolation=cv2.INTER_AREA), (0, 0), 2.5).astype(np.float32)
if DUST > 0:   # the dust that hangs and settles: the video frame against the video's own LATE state (reg/clean_late.png, dust settled), coarse (10 px at 4K), laid over the still outside the men
    cl = A8.copy(); cl[:HV] = cv2.imread(os.path.join(reg, "clean_late.png")); med = qb(cl); ramp = np.clip((np.arange(H, dtype=np.float32)[:, None] - 1250) / 300.0, 0, 1)
    covw = np.clip(cv2.distanceTransform((cov > 0).astype(np.uint8), cv2.DIST_L2, 5) / 160.0, 0, 1); covw = covw * covw * (3 - 2 * covw)       # the dust thins out over 160 px toward the border the video does not cover (20 px left a wall of dust at x 70-90)
    TN = tone(lin(cl.astype(np.float32) / 255), w0)       # ONE tone map for the clip, read on the settled frames: a per-frame map read through the dust pulled the dust toward the still
shown = []; stats = []
for n in range(1, N + 1):
    v8 = V(n); v = lin(v8.astype(np.float32) / 255); tn = TN if med is not None else tone(v, w0); vt = v * tn; vt8 = (np.clip(srgb(vt), 0, 1) * 255).round().astype(np.uint8)
    mv = (np.abs(cv2.GaussianBlur(vt8, (0, 0), 3).astype(np.float32) - Eb).max(2) > 30) & ms70 & (cov > 0.5); mv = cv2.morphologyEx(mv.astype(np.uint8), cv2.MORPH_OPEN, el(4)); mv = cv2.morphologyEx(mv, cv2.MORPH_CLOSE, el(12))
    men = np.maximum(mv, ms.astype(np.uint8)); M = (cv2.dilate(men, el(6)) > 0) | T; Mf = cv2.GaussianBlur(M.astype(np.float32), (0, 0), 2.0) * cov
    o = S * (1 - Mf[..., None]) + vt * Mf[..., None]
    if med is not None:
        # DUST IS A VEIL, not a brightening (first build: the still's railing stayed crisp under an added glow, and the
        # video's dust inside the men's masks ended on a hard line). Where the video differs from its own settled state
        # by more than 4 levels at 10 px scale it IS the picture (all of it from 16 levels up); under that the
        # difference is added to the still.
        dq = cv2.resize(qb(v8) - med, (W, H), interpolation=cv2.INTER_LINEAR)
        ad = np.clip((np.abs(dq).max(2) - 4.0) / 12.0, 0, 1); ad = cv2.GaussianBlur(ad * ad * (3 - 2 * ad), (0, 0), 6) * covw * ramp
        a_ = np.maximum(Mf, ad)[..., None]; o = S * (1 - a_) + vt * a_
        o = lin(np.clip(np.clip(srgb(o), 0, 1) + DUST * (dq / 255.0) * tn * (1 - a_) * (covw * ramp)[..., None], 0, 1)); dust_amt = float(ad.mean() * 100)
    o8 = (np.clip(srgb(o), 0, 1) * 255).round().astype(np.uint8); pre = o8.copy()
    car = tot = 0.0
    for (x0, y0, x1, y1) in BOX:
        f = o8[y0:y1, x0:x1]; fw, fb = flow_box(f, A8[y0:y1, x0:x1]); hh, ww = f.shape[:2]; y_, x_ = np.mgrid[0:hh, 0:ww].astype(np.float32)
        c = cv2.remap(A8s[y0:y1, x0:x1], x_ + fw[..., 0], y_ + fw[..., 1], cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE); lo = lambda a: cv2.GaussianBlur(a.astype(np.float32), (0, 0), 5.0)
        d = np.abs(lo(c) - lo(f)).max(2); conf = np.clip((26.0 - d) / 12.0, 0, 1) * np.clip((5.0 - fb) / 3.0, 0, 1); conf = cv2.morphologyEx(conf, cv2.MORPH_CLOSE, el(9)); conf = cv2.GaussianBlur(cv2.erode(conf, el(3)), (0, 0), 4.0)
        pmf = Mf[y0:y1, x0:x1] * (cv2.dilate(men[y0:y1, x0:x1], el(8)) > 0); w = (conf * pmf)[..., None]; mix = lo(f) + (c.astype(np.float32) - lo(c))
        o8[y0:y1, x0:x1] = np.clip(f.astype(np.float32) * (1 - w) + mix * w, 0, 255).round().astype(np.uint8); tot += float(pmf.sum()); car += float((conf * pmf).sum())
    stats.append(car / max(tot, 1))
    cv2.imwrite(os.path.join(out, "far", "c_%04d.jpg" % n), o8, [cv2.IMWRITE_JPEG_QUALITY, 97])
    p8 = (np.clip(srgb(lin(o8.astype(np.float32) / 255) * rr[..., None]), 0, 1) * 255).round().astype(np.uint8); cv2.imwrite(os.path.join(out, "plate", "p_%04d.jpg" % n), p8, [cv2.IMWRITE_JPEG_QUALITY, 97])
    if n in (1, N // 2, N):
        print("frame %d: video on %.2f %% of the frame; the still's detail carried on %.0f %% of it%s" % (n, 100 * Mf.mean(), 100 * stats[-1], ("; dust veil (video shown through) on %.2f %% of the frame" % dust_amt) if med is not None else ""), flush=True)
        if sheet: ov = p8.copy(); ov[..., 2] = np.maximum(ov[..., 2], (Mf * 160).astype(np.uint8)); shown.append(np.hstack([v8[2000:HV], pre[2000:HV], p8[2000:HV], ov[2000:HV]]))
if sheet: cv2.imwrite(sheet, cv2.resize(np.vstack(shown), None, fx=0.22, fy=0.22, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 88])
print("carried share min %.0f %% median %.0f %%; wrote %d plate and far frames to %s" % (100 * min(stats), 100 * float(np.median(stats)), N, out))
