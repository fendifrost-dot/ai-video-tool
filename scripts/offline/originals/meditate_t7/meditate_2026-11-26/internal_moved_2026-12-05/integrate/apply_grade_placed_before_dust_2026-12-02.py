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
usage: apply_grade_placed.py <ratio dir r_%04d.png (16384 = 1.0)> <placed static_fg dir> <take_to_placed_H.npy> <out dir> <first> <last> [--sat 0.8] [--no-light] [--pillow-soft 2.0] [--pillow-sat 0.85]"""
import sys, os, numpy as np, cv2
A = sys.argv; rdir, fg, Hp, out, F0, F1 = A[1], A[2], A[3], A[4], int(A[5]), int(A[6]); X0, Y0, W, H = 436, 1400, 1152, 2048
SAT = float(A[A.index("--sat") + 1]) if "--sat" in A else 1.0; PSOFT = float(A[A.index("--pillow-soft") + 1]) if "--pillow-soft" in A else 0.0; PSAT = float(A[A.index("--pillow-sat") + 1]) if "--pillow-sat" in A else 1.0; NOL = "--no-light" in A
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
Hm = np.load(Hp); os.makedirs(out, exist_ok=True); wY = np.array([0.0722, 0.7152, 0.2126], np.float32)
for i in range(F0, F1 + 1):
    f = cv2.imread(os.path.join(fg, "f_%04d.png" % i), cv2.IMREAD_UNCHANGED); o = f.copy(); v = lin(f[..., :3].astype(np.float32) / 65535)
    if not NOL:
        r = cv2.imread(os.path.join(rdir, "r_%04d.png" % i), cv2.IMREAD_UNCHANGED).astype(np.float32) / 16384.0; full = np.ones((3840, 2160, 3), np.float32); full[Y0:Y0 + H, X0:X0 + W] = r
        v = v * cv2.warpPerspective(full, Hm, (2160, 3840), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(1, 1, 1))
    if SAT < 1.0:
        mx, mn = v.max(-1), v.min(-1); S = (mx - mn) / np.maximum(mx, 1e-5); w = np.clip((S - 0.55) / 0.30, 0, 1); w = w * w * (3 - 2 * w); k = (1 - (1 - SAT) * w)[..., None]
        Y = (v @ wY)[..., None]; v = Y + (v - Y) * k
    if PSOFT > 0 or PSAT < 1.0:
        hsv = cv2.cvtColor((f[..., :3] >> 8).astype(np.uint8), cv2.COLOR_BGR2HSV); redm = (((hsv[..., 0] < 10) | (hsv[..., 0] > 168)) & (hsv[..., 1] > 90) & ((f[..., 3] >> 8) > 127)).astype(np.uint8); redm[:2800] = 0
        redm = cv2.morphologyEx(redm, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)); Pm = cv2.GaussianBlur(cv2.dilate(redm, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))).astype(np.float32), (0, 0), 6)
        if PSAT < 1.0: Pc = cv2.GaussianBlur(redm.astype(np.float32), (0, 0), 2)[..., None]; Y = (v @ wY)[..., None]; v = v * (1 - Pc) + (Y + (v - Y) * PSAT) * Pc
        if PSOFT > 0: af = f[..., 3].astype(np.float32) / 65535; a2 = np.clip(2 * cv2.GaussianBlur(af, (0, 0), PSOFT) - 1, 0, 1); o[..., 3] = (np.clip(af * (1 - Pm) + a2 * Pm, 0, 1) * 65535).round().astype(np.uint16)
    o[..., :3] = (np.clip(srgb(v), 0, 1) * 65535).round().astype(np.uint16)
    cv2.imwrite(os.path.join(out, "f_%04d.png" % i), o, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    if i in (F0, (F0 + F1) // 2, F1):
        a = (f[..., 3] >> 8) > 127; ch = np.abs(o[..., :3].astype(np.float32) - f[..., :3].astype(np.float32))[a] / 257
        print("frame %d: his placed pixels moved by mean %.2f, 99 %% %.1f levels of 255; alpha changed on %d px (the cushion's edge only when --pillow-soft is given)" % (i, ch.mean(), np.percentile(ch, 99), int((o[..., 3] != f[..., 3]).sum())), flush=True)
print("placed frames written", F0, "to", F1)
