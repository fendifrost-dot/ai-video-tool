"""The plate's light and the colour cut put on HIS PLACED FRAMES (before the camera move). $0. 1 Dec 2026.
= relight_sunB/apply_ratio_placed.py (the ratio carried by the homography fitted on his own pixels, 0.11 px) plus:
  --sat f   his most saturated colours pulled toward grey by (1 - f) in linear light, ONLY where the HSV saturation is
            above 0.55 (full effect from 0.85): the teal robe (0.95) and the red pillow, NOT his skin (0.39-0.48).
            Measured 1 Dec: his robe reads 0.95, the plate's most saturated things (the monks' sunlit robes) 0.85-0.90.
No black lift, no haze, no softening here: measured 1 Dec, the plate's near blacks are DEEPER than his (1 % point 2 vs 5
levels) and its edges are as sharp as his (0.69 vs 0.74 px), so each of those would move him AWAY from the plate.
--pillow-soft s / --pillow-sat f (Director, 1 Dec evening: "Soften the cushion's edge and calm its red a little"): on the
  red cushion only (red hue, rows below his lap, grown 15 px): its matte edge feathered INWARD over about 1.3 s px
  (alpha = 2 x blur(alpha, s) - 1, so nothing outside his matte is ever shown), and its red pulled a further (1 - f) toward grey.
--pillow-dust <foot npy, 1080 grid of the placed frame, UNSCALED> (final fix pass, 2 Dec: "break the straight bottom edge with a little
  stone texture or dust"): along the cushion's traced foot line, ONE fixed pattern (seeded, the same in every frame, so it rides
  with him and the floor): the stone eats 0 to about 6 px (4K) into the bottom edge in a few places (alpha), and the lowest 14 px
  of the cloth carry a little pale dust (up to 40 %, fading upward). The cushion only (red mask); nothing above row 2800.
usage: apply_grade_placed.py <ratio dir r_%04d.png (16384 = 1.0)> <placed static_fg dir> <take_to_placed_H.npy> <out dir> <first> <last> [--sat 0.8] [--no-light] [--pillow-soft 2.0] [--pillow-sat 0.85]"""
# Ported from originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/integrate/apply_grade_placed.py
# Usage: python apply_grade_placed.py --shot examples/apply_grade_placed.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_plate", "apply_grade_placed")
MS, S = shot.method, shot.free
import sys, os, numpy as np, cv2
NOL = bool(S.get("no_light", False)); rdir = None if NOL else str(shot.path("ratio_dir")); fg, Hp, out, F0, F1 = str(shot.path("placed_dir")), str(shot.path("take_to_placed_H")), str(shot.out("out_dir")), int(S["first"]), int(S["last"]); X0, Y0, W, H = S["crop"]
SAT, PSOFT, PSAT = float(MS["sat"]), float(MS["pillow_soft"]), float(MS["pillow_sat"]); CTOP = int(S["cushion_top_row"])
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
Hm = np.load(Hp); os.makedirs(out, exist_ok=True); wY = np.array([0.0722, 0.7152, 0.2126], np.float32)
DUST = str(shot.path("pillow_dust_foot_npy")) if S.get("pillow_dust_foot_npy") else None
if DUST:
    fc, fr = np.load(DUST); rng = np.random.default_rng(MS["dust_seed"]); xs4 = np.arange(2160, dtype=np.float32); yf = np.interp(xs4, 2 * fc, 2 * fr, left=-1e4, right=-1e4)      # the foot's row in each 4K column
    nz = lambda sg: (lambda v: (v - v.min()) / (v.max() - v.min()))(cv2.GaussianBlur(rng.standard_normal((1, 2160)).astype(np.float32), (0, 0), sg)[0])
    eat = 6.0 * np.clip((nz(9) - 0.50) / 0.50, 0, 1) + 3.5 * np.clip((nz(3) - 0.72) / 0.28, 0, 1)                                                        # px the stone eats, per column
    dy = yf[None, :] - np.arange(3840, dtype=np.float32)[:, None]                                                                                       # px above the foot line
    Dalpha = np.clip((dy - eat[None, :] + 1.0) / 2.0, 0, 1); Dalpha[dy > 12] = 1; Dalpha[:, yf < 0] = 1
    n2 = cv2.GaussianBlur(rng.standard_normal((3840 // 4, 2160 // 4)).astype(np.float32), (0, 0), 1.2); n2 = cv2.resize((n2 - n2.min()) / (n2.max() - n2.min()), (2160, 3840), interpolation=cv2.INTER_CUBIC)
    Dw = 0.40 * np.exp(-np.clip(dy, 0, None) / 5.0) * (0.35 + 0.65 * n2) * (dy >= 0) * (dy < 14) * (yf > 0)[None, :]
    print("cushion's bottom edge: the stone eats up to %.1f px (4K), more than 1 px on %.0f %% of its length; dust up to %.0f %%" % (float(eat[yf > 0].max()), 100 * float((eat[yf > 0] > 1).mean()), 100 * float(Dw.max())), flush=True)
for i in range(F0, F1 + 1):
    f = cv2.imread(os.path.join(fg, "f_%04d.png" % i), cv2.IMREAD_UNCHANGED); o = f.copy(); v = lin(f[..., :3].astype(np.float32) / 65535)
    if not NOL:
        r = cv2.imread(os.path.join(rdir, "r_%04d.png" % i), cv2.IMREAD_UNCHANGED).astype(np.float32) / 16384.0; full = np.ones((3840, 2160, 3), np.float32); full[Y0:Y0 + H, X0:X0 + W] = r
        v = v * cv2.warpPerspective(full, Hm, (2160, 3840), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(1, 1, 1))
    if SAT < 1.0:
        mx, mn = v.max(-1), v.min(-1); S = (mx - mn) / np.maximum(mx, 1e-5); w = np.clip((S - 0.55) / 0.30, 0, 1); w = w * w * (3 - 2 * w); k = (1 - (1 - SAT) * w)[..., None]
        Y = (v @ wY)[..., None]; v = Y + (v - Y) * k
    if PSOFT > 0 or PSAT < 1.0:
        hsv = cv2.cvtColor((f[..., :3] >> 8).astype(np.uint8), cv2.COLOR_BGR2HSV); redm = (((hsv[..., 0] < 10) | (hsv[..., 0] > 168)) & (hsv[..., 1] > 90) & ((f[..., 3] >> 8) > 127)).astype(np.uint8); redm[:CTOP] = 0
        redm = cv2.morphologyEx(redm, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)); Pm = cv2.GaussianBlur(cv2.dilate(redm, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))).astype(np.float32), (0, 0), 6)
        if PSAT < 1.0: Pc = cv2.GaussianBlur(redm.astype(np.float32), (0, 0), 2)[..., None]; Y = (v @ wY)[..., None]; v = v * (1 - Pc) + (Y + (v - Y) * PSAT) * Pc
        if PSOFT > 0: af = f[..., 3].astype(np.float32) / 65535; a2 = np.clip(2 * cv2.GaussianBlur(af, (0, 0), PSOFT) - 1, 0, 1); o[..., 3] = (np.clip(af * (1 - Pm) + a2 * Pm, 0, 1) * 65535).round().astype(np.uint16)
    if DUST:
        if not (PSOFT > 0 or PSAT < 1.0): hsv = cv2.cvtColor((f[..., :3] >> 8).astype(np.uint8), cv2.COLOR_BGR2HSV); redm = (((hsv[..., 0] < 10) | (hsv[..., 0] > 168)) & (hsv[..., 1] > 90) & ((f[..., 3] >> 8) > 127)).astype(np.uint8); redm[:CTOP] = 0; Pm = cv2.GaussianBlur(cv2.dilate(redm, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))).astype(np.float32), (0, 0), 6)
        wd = (Dw * Pm)[..., None]; Y = (v @ wY)[..., None]; v = v * (1 - wd) + (Y * 1.6 + 0.02) * np.array([0.80, 0.92, 1.00], np.float32) * wd
        o[..., 3] = (o[..., 3].astype(np.float32) * (1 - (1 - Dalpha) * Pm)).round().astype(np.uint16)
    o[..., :3] = (np.clip(srgb(v), 0, 1) * 65535).round().astype(np.uint16)
    cv2.imwrite(os.path.join(out, "f_%04d.png" % i), o, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    if i in (F0, (F0 + F1) // 2, F1):
        a = (f[..., 3] >> 8) > 127; ch = np.abs(o[..., :3].astype(np.float32) - f[..., :3].astype(np.float32))[a] / 257
        print("frame %d: his placed pixels moved by mean %.2f, 99 %% %.1f levels of 255; alpha changed on %d px (the cushion's edge only when --pillow-soft is given)" % (i, ch.mean(), np.percentile(ch, 99), int((o[..., 3] != f[..., 3]).sum())), flush=True)
print("placed frames written", F0, "to", F1)
