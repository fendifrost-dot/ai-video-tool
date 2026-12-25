"""Colour match of his placed cut-out to the hall (Meditate handoff v2, 27 Nov 2026, solution 4), $0. Colour only:
his geometry, face shape and mouth are not touched; nothing is redrawn. A VARIANT for Fendi's eye: the 26 Nov rule
was "light the scene to match him, do not regrade him", and this regrades him.
usage: grade_him.py <placed/static_fg dir> <out dir> [--robe-sat 0.72] [--robe-val 0.89] [--gold-sat 0.90]
        [--contrast 0.91] [--lift 0.07] [--haze R,G,B] [--cool 0.02] [--side 0.04] [--frames N]
In order, per frame, in linear light where it is light:
  robe (teal hue, masked, soft edge): saturation x --robe-sat, brightness x --robe-val; gold trim: saturation x --gold-sat;
  whole of him: contrast x --contrast about mid grey; blacks lifted --lift toward the hall's haze colour;
  mids cooled by --cool (blue up, red down, the same amount, weighted to the mid-tones: no red is ADDED anywhere);
  the hall's light comes from the open left and the sky: left side of him +--side, right side -- side (a ramp across him).
Skin (the face-skin hue band) is left out of the saturation changes."""
import argparse, glob, os
import numpy as np, cv2
ap = argparse.ArgumentParser(); ap.add_argument("src"); ap.add_argument("out")
ap.add_argument("--robe-sat", type=float, default=0.72); ap.add_argument("--robe-val", type=float, default=0.89); ap.add_argument("--gold-sat", type=float, default=0.90)
ap.add_argument("--contrast", type=float, default=0.91); ap.add_argument("--lift", type=float, default=0.07); ap.add_argument("--haze", default="150,150,152")
ap.add_argument("--cool", type=float, default=0.02); ap.add_argument("--side", type=float, default=0.04); ap.add_argument("--frames", type=int, default=0)
A = ap.parse_args(); os.makedirs(A.out, exist_ok=True)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
haze = lin(np.array([float(v) for v in A.haze.split(",")], np.float32) / 255)
files = sorted(glob.glob(os.path.join(A.src, "f_*.png")))
if A.frames: files = files[:A.frames]
for p in files:
    im = cv2.imread(p, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535; bgr, a = im[..., :3], im[..., 3]
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)                   # H 0-360, S and V 0-1 for float input
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    soft = lambda m: cv2.GaussianBlur(m.astype(np.float32), (0, 0), 2.0)
    robe = soft((h > 155) & (h < 200) & (s > 0.30) & (v > 0.08))           # teal
    gold = soft((h > 38) & (h < 70) & (s > 0.35) & (v > 0.35))             # the trim's yellow-gold
    s2 = s * (1 - robe * (1 - A.robe_sat)) * (1 - gold * (1 - A.gold_sat)); v2 = v * (1 - robe * (1 - A.robe_val))
    out = cv2.cvtColor(np.dstack([h, np.clip(s2, 0, 1), np.clip(v2, 0, 1)]), cv2.COLOR_HSV2BGR)
    L = lin(out)[..., ::-1]                                        # RGB, linear
    L = 0.18 * np.power(np.clip(L, 0, None) / 0.18, A.contrast)   # contrast about mid grey
    L = L * (1 - A.lift) + haze * A.lift                          # blacks toward the hall's haze
    lum = L.mean(2, keepdims=True); mid = np.exp(-((np.log2(np.clip(lum, 1e-4, None) / 0.18)) ** 2) / 8.0)
    L = L * (1 + mid * np.array([-A.cool, 0.0, A.cool], np.float32))
    xs = np.nonzero((a > 0.5).any(0))[0]
    if len(xs):
        ramp = np.clip((np.arange(im.shape[1], dtype=np.float32) - xs.min()) / max(1, xs.max() - xs.min()), 0, 1)
        L = L * (1 + A.side * (1 - 2 * ramp))[None, :, None]
    o = np.dstack([np.clip(srgb(L), 0, 1)[..., ::-1], a])
    cv2.imwrite(os.path.join(A.out, os.path.basename(p)), (o * 65535).round().astype(np.uint16))
print("graded", len(files), "frames ->", A.out, "| robe sat x%.2f val x%.2f, gold sat x%.2f, contrast x%.2f, lift %.2f, cool %.2f, side +-%.2f" % (A.robe_sat, A.robe_val, A.gold_sat, A.contrast, A.lift, A.cool, A.side))
