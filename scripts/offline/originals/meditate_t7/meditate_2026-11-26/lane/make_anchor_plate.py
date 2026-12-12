"""A fight start still with his REAL cut-out as a size anchor, $0 (the method that fixed the fighters' scale on
shot 1, 27 Nov 2026). WORKING picture only: the model's copy of him never shows, his real take covers it.
usage: make_anchor_plate.py <plate.png> <placed fg frame.png (1080x1920 RGBA16)> <shadow dir> <shadow frame no> <out.png>
        [--scale 0.85] [--inside 10]
The plate (any size, 9:16) is multiplied by his Blender shadow for that frame; his cut-out, shrunk --scale about its
own centre and held --inside px (at 1080) inside his own outline, is laid on it. Also writes <out>_mask.png (1080x1920,
white = the anchor) and <out>_1080.png."""
import argparse, os
import numpy as np, cv2
ap = argparse.ArgumentParser()
for a in ("plate", "fg", "shadow", "sframe", "out"): ap.add_argument(a)
ap.add_argument("--scale", type=float, default=0.85); ap.add_argument("--inside", type=int, default=10)
A = ap.parse_args()
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
plate = cv2.imread(A.plate).astype(np.float32) / 255; PH, PW = plate.shape[:2]; k = PW / 1080
fg = cv2.imread(A.fg, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535; a = fg[..., 3]
ys, xs = np.nonzero(a > 0.5); cx, cy = xs.mean(), ys.mean(); S = A.scale
rd = lambda p: cv2.imread(p, cv2.IMREAD_UNCHANGED)[..., :3].astype(np.float32) / 65535 + 1 / 256
s0, s1 = rd(os.path.join(A.shadow, "s_0000.png")), rd(os.path.join(A.shadow, f"s_{int(A.sframe):04d}.png"))
r = np.clip(lin(s1) / lin(s0), 0, 1).mean(2); r[r > 0.985] = 1; r = cv2.resize(cv2.GaussianBlur(r, (0, 0), 0.8), (PW, PH), interpolation=cv2.INTER_CUBIC)
room = srgb(lin(plate) * r[..., None])
M = np.float32([[S * k, 0, (cx - S * cx) * k], [0, S * k, (cy - S * cy) * k]])
pm = np.dstack([fg[..., :3] * a[..., None], a]); w = cv2.warpAffine(pm, M, (PW, PH), flags=cv2.INTER_CUBIC, borderValue=0)
real = cv2.resize((a > 0.5).astype(np.uint8), (PW, PH), interpolation=cv2.INTER_NEAREST); e = int(round(A.inside * k))
inside = cv2.GaussianBlur(cv2.erode(real, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * e + 1, 2 * e + 1))).astype(np.float32), (0, 0), 1.5)
al = np.clip(w[..., 3:], 0, 1); col = np.where(al > 1e-4, w[..., :3] / np.maximum(al, 1e-4), 0); al = al * inside[..., None]
out = np.clip(room * (1 - al) + np.clip(col, 0, 1) * al, 0, 1); o8 = (out * 255).round().astype(np.uint8)
cv2.imwrite(A.out, o8); base = A.out[:-4]
am = cv2.resize(al[..., 0], (1080, 1920), interpolation=cv2.INTER_AREA) > 0.05
cv2.imwrite(base + "_mask.png", (am * 255).astype(np.uint8)); cv2.imwrite(base + "_1080.png", cv2.resize(o8, (1080, 1920), interpolation=cv2.INTER_AREA))
print(f"wrote {A.out} {PW}x{PH}; anchor {int(am.sum())} px of his {int((a > 0.5).sum())}; outside his real outline: {int((am & ~(a > 0.5)).sum())}")
