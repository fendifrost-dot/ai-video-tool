"""STEP 4 (a DECLARED TEST beside the untouched version): the light change ON HIM for sun B, every frame that has
Beeble passes. $0. 1 Dec 2026. = sun_preview/relight_preview.py (the picture Fendi chose sun B from) with two changes:
  - it runs a range of frames in one go;
  - the sun against the sky is a parameter. The preview had the sun's light on the stone at 1.22 x the sky's; the
    shadow he chose and c11 carries is 1.97 x (notes 73 B: the model's sky is partly hidden). His light and his
    shadow must come from the same sun, so 1.97 is the value for the shot; 1.22 reproduces the preview.
E(n) = sky x pi x (1 + up)/2  +  stone bounce 0.45 x E_stone x (1 - up)/2  +  sun x max(0, n . to_sun)
A  his own pixels x E(n) / E_room(n) (E_room = T3's reading of his room on his head, model.npz 'room'), scaled per
   channel so his mean brightness and white stay; ratio held between 0.5 and 2.0.   B  Beeble base colour x E(n).
No self-shadowing in either. Normals: x right, y up, z to the camera, turned by model.npz 'th', blurred 1.5 px.
usage: relight_sun.py <model.npz> <passes dir> <take dir> <first> <last> <sun x,y,z picture axes> <out dir> [sun/sky on the stone, default 1.97]
  -> <out>/r_%04d.png (ratio, 16-bit, 32768 = 1.0)  <out>/b_%04d.png (B's picture)  for apply_ratio.py; stats.csv"""
import sys, os, numpy as np, cv2
X0, Y0, W, H = 436, 1400, 1152, 2048
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
M = np.load(sys.argv[1]); pd, td, F0, F1 = sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]); l = np.array([float(v) for v in sys.argv[6].split(",")], np.float32); l /= np.linalg.norm(l); out = sys.argv[7]; os.makedirs(out, exist_ok=True); th = float(M["th"]); RATIO = float(sys.argv[8]) if len(sys.argv) > 8 else 1.97
st = open(os.path.join(out, "stats.csv"), "w"); st.write("frame,p01,p10,p50,p90,p99,held_low_pct,held_high_pct\n")
for i in range(F0, F1 + 1):
    rd = lambda name: cv2.imread(os.path.join(pd, name, "%s_%06d.png" % (name, i)))
    n = rd("Normal").astype(np.float32)[..., ::-1] / 255 * 2 - 1; n = cv2.GaussianBlur(n, (0, 0), 1.5); n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-4)
    c, s = np.cos(th), np.sin(th); n = np.stack([n[..., 0], n[..., 1] * c - n[..., 2] * s, n[..., 1] * s + n[..., 2] * c], -1)
    SKY = 1.0; SUN_H = RATIO * np.pi * SKY; SUN = SUN_H / l[1]; E_stone = np.pi * SKY + SUN_H; up = n[..., 1]
    E = np.pi * SKY * (1 + up) / 2 + 0.45 * E_stone * (1 - up) / 2 + SUN * np.clip(n @ l, 0, None)                 # one number per pixel: the light is taken as white
    Er = np.clip(np.concatenate([np.ones_like(n[..., :1]), n], -1) @ M["room"].T, 0.02, None)                       # his room's light, per channel B,G,R
    a = rd("Alpha")[..., 0]; m = cv2.erode((a > 250).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    T = lin(cv2.imread(os.path.join(td, "f_%04d.png" % i))[Y0:Y0 + H, X0:X0 + W].astype(np.float32) / 255); A = lin(rd("BaseColor").astype(np.float32) / 255)
    r = E[..., None] / Er; kA = T[m].mean(0) / (T[m] * r[m]).mean(0); r = np.clip(r * kA, 0.5, 2.0); kA2 = T[m].mean(0) / (T[m] * r[m]).mean(0); r = np.clip(r * kA2, 0.5, 2.0)
    Bp = A * E[..., None]; kB = T[m].mean(0) / Bp[m].mean(0); Bp = Bp * kB
    cv2.imwrite(os.path.join(out, "r_%04d.png" % i), np.clip(r * 32768, 0, 65535).round().astype(np.uint16)); cv2.imwrite(os.path.join(out, "b_%04d.png" % i), (np.clip(srgb(Bp), 0, 1) * 65535).round().astype(np.uint16))
    L = r[m] @ np.array([0.0722, 0.7152, 0.2126], np.float32); lit = (n[m] @ l) > 0
    q = np.percentile(L, [1, 10, 50, 90, 99]); st.write("%d,%.3f,%.3f,%.3f,%.3f,%.3f,%.2f,%.2f\n" % (i, *q, 100 * (L <= 0.505).mean(), 100 * (L >= 1.99).mean()))
    if i in (F0, (F0 + F1) // 2, F1): print("frame %d, sun/sky %.2f: %.0f %% of his solid pixels face the sun; ratio on his own pixels 1 %% %.2f, 10 %% %.2f, median %.2f, 90 %% %.2f, 99 %% %.2f; held at 0.5 on %.1f %%, at 2.0 on %.1f %%" % (i, RATIO, 100 * lit.mean(), *q, 100 * (L <= 0.505).mean(), 100 * (L >= 1.99).mean()), flush=True)
