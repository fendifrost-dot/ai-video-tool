"""The video plate as the room of shot 1 (30 Nov 2026), $0. After lane/prep_room.py (registered to the still, balanced to it):
1. the thin border the registration leaves uncovered (the model drew the place a few per cent wide) takes the STILL's own
   pixels, feathered 20 px, instead of a smeared edge;
2. his shadow from the terrace's light model (him/shadow/ratio_*.png, the same ratios and floor mask as layers_6547_him);
3. the scene's exposure and white brought to him (finish_terrace_4k.sh's gain: his white pillow over the whitewash).
usage: room_from_plate.py <reg dir> <plate4k.png> <out dir> <N>"""
import cv2, sys, os, json, numpy as np
reg, platep, out, N = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]); os.makedirs(out, exist_ok=True)
W_ = "/Volumes/T7/_avt_work/meditate_2026-11-26/"
P = cv2.imread(platep).astype(np.float32) / 255; H, W = P.shape[:2]
J = json.load(open(os.path.join(reg, "prep_room.json"))); M = np.array(J["affine_plate_to_clip"], np.float32)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); cx = M[0, 0] * xx + M[0, 1] * yy + M[0, 2]; cy = M[1, 0] * xx + M[1, 1] * yy + M[1, 2]
inside = ((cx >= 2) & (cx <= W - 3) & (cy >= 2) & (cy <= H - 3)).astype(np.uint8)
d = cv2.distanceTransform(inside, cv2.DIST_L2, 5); cov = np.clip(d / 20.0, 0, 1)[..., None]
print("uncovered border (px at 4K): left %d, right %d, top %d, bottom %d; share of the frame from the still %.2f %%" % ((inside[H // 2] == 0)[: W // 2].sum(), (inside[H // 2] == 0)[W // 2:].sum(), (inside[:, W // 2] == 0)[: H // 2].sum(), (inside[:, W // 2] == 0)[H // 2:].sum(), 100 * (1 - cov.mean())))
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
Rt = {n: cv2.resize(cv2.imread(W_ + "him/shadow/ratio_%04d.png" % n, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535, (W, H), interpolation=cv2.INTER_LINEAR) for n in (1, 96, 192)}
L = W_ + "terrace/layers_6547_him/"; near = cv2.imread(L + "near.png", 0) > 127; stand = cv2.imread(L + "stand.png", 0) > 127
fl = (near & ~stand).astype(np.float32); hh = int(round(fl.shape[0] * W / fl.shape[1])); ff = cv2.GaussianBlur(cv2.resize(fl, (W, hh), interpolation=cv2.INTER_LINEAR)[:H], (0, 0), 2.1)
G = np.array([0.679, 0.724, 0.701], np.float32)   # B, G, R
Plin = lin(P)
for n in range(1, N + 1):
    f = cv2.imread(os.path.join(reg, "f_%04d.png" % n)).astype(np.float32) / 255
    if n <= 96: u = (n - 1) / 95; r = Rt[1] * (1 - u) + Rt[96] * u
    else: u = (n - 96) / 96; r = Rt[96] * (1 - u) + Rt[192] * u
    r = np.maximum(r, 0.45); rr = 1 - (1 - r) * ff
    o = (lin(f) * cov + Plin * (1 - cov)) * rr[..., None] * G
    cv2.imwrite(os.path.join(out, "f_%04d.png" % n), (np.clip(srgb(o), 0, 1) * 65535).round().astype(np.uint16), [cv2.IMWRITE_PNG_COMPRESSION, 1])
    if n in (1, 96, 192): print("frame", n, "darkest shadow ratio on the floor %.3f; mean level of the frame %.1f" % (float(rr.min()), float(srgb(o).mean() * 255)), flush=True)
print("wrote", N, "room frames to", out)
