"""Step 2 preview: the light change ON HIM for a chosen sun, one frame, from Beeble's passes. $0. 1 Dec 2026.
A DECLARED TEST (his standing rule: never change his light; reopened by him as a test on 1 Dec): shown beside the
untouched frame, nothing replaces c10.
What changed against test T3 (beeble_test/relight.py, 29 Nov), by the points of notes §70 B:
  - the scene's light is no longer the model that had been built to EQUAL his room's light; it is a SUN he chooses
    plus an even sky, the same sun that casts his shadow in the same picture;
  - it is not squeezed into 4 terms (a level + one direction): each surface direction gets
        E(n) = sky x pi x (1 + up)/2  +  stone bounce 0.45 x E_stone x (1 - up)/2  +  sun x max(0, n . to_sun)
    with the sun's light on the stone 1.22 x the sky's (his shadow at 0.45 of the lit stone, as the monks' is).
His room's light E_room(n) is T3's own reading on his head (model.npz 'room', 4 terms per channel).
  A  his own pixels x E(n) / E_room(n), scaled per channel so his mean brightness and white stay; the ratio is held
     between 0.5 and 2.0 (beyond that his own pixels' noise and his room's shading would show)
  B  Beeble's base colour x E(n), same scale rule. No self-shadowing in either (his arm does not shade his chest).
Normals: x right, y up, z to the camera (Beeble), turned by model.npz 'th' (floor made level), blurred 1.5 px.
usage: relight_preview.py <model.npz> <passes dir> <take dir> <frame> <sun x,y,z in picture axes (right, up, to camera)> <out dir>
  -> <out>/r_%04d.png (ratio, 16-bit, 32768 = 1.0)  <out>/b_%04d.png (B's picture, 16-bit sRGB)  for apply_ratio.py"""
import sys, os, numpy as np, cv2
X0, Y0, W, H = 436, 1400, 1152, 2048
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
M = np.load(sys.argv[1]); pd, td, i = sys.argv[2], sys.argv[3], int(sys.argv[4]); l = np.array([float(v) for v in sys.argv[5].split(",")], np.float32); l /= np.linalg.norm(l); out = sys.argv[6]; os.makedirs(out, exist_ok=True); th = float(M["th"])
rd = lambda name: cv2.imread(os.path.join(pd, name, "%s_%06d.png" % (name, i)))
n = rd("Normal").astype(np.float32)[..., ::-1] / 255 * 2 - 1; n = cv2.GaussianBlur(n, (0, 0), 1.5); n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-4)
c, s = np.cos(th), np.sin(th); n = np.stack([n[..., 0], n[..., 1] * c - n[..., 2] * s, n[..., 1] * s + n[..., 2] * c], -1)
SKY = 1.0; SUN_H = 1.22 * np.pi * SKY; SUN = SUN_H / l[1]; E_stone = np.pi * SKY + SUN_H; up = n[..., 1]
E = np.pi * SKY * (1 + up) / 2 + 0.45 * E_stone * (1 - up) / 2 + SUN * np.clip(n @ l, 0, None)                 # one number per pixel: the light is taken as white
Er = np.clip(np.concatenate([np.ones_like(n[..., :1]), n], -1) @ M["room"].T, 0.02, None)                       # his room's light, per channel B,G,R
a = rd("Alpha")[..., 0]; m = cv2.erode((a > 250).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
T = lin(cv2.imread(os.path.join(td, "f_%04d.png" % i))[Y0:Y0 + H, X0:X0 + W].astype(np.float32) / 255); A = lin(rd("BaseColor").astype(np.float32) / 255)
r = E[..., None] / Er; kA = T[m].mean(0) / (T[m] * r[m]).mean(0); r = np.clip(r * kA, 0.5, 2.0); kA2 = T[m].mean(0) / (T[m] * r[m]).mean(0); r = np.clip(r * kA2, 0.5, 2.0)
Bp = A * E[..., None]; kB = T[m].mean(0) / Bp[m].mean(0); Bp = Bp * kB
cv2.imwrite(os.path.join(out, "r_%04d.png" % i), np.clip(r * 32768, 0, 65535).round().astype(np.uint16)); cv2.imwrite(os.path.join(out, "b_%04d.png" % i), (np.clip(srgb(Bp), 0, 1) * 65535).round().astype(np.uint16))
L = r[m] @ np.array([0.0722, 0.7152, 0.2126], np.float32); lit = (n[m] @ l) > 0
print("sun (right, up, to camera) %s: %.0f %% of his solid pixels face it; ratio on his own pixels 1 %% %.2f, 10 %% %.2f, median %.2f, 90 %% %.2f, 99 %% %.2f; held at 0.5 on %.1f %%, at 2.0 on %.1f %%" % (np.round(l, 3), 100 * lit.mean(), *np.percentile(L, [1, 10, 50, 90, 99]), 100 * (L <= 0.505).mean(), 100 * (L >= 1.99).mean()))
