"""Step 2 preview pictures: frame 1 of the shot (the still camera), three lights side by side. $0. 1 Dec 2026.
  1  c10 as it is: the stone's soft shadow under the pillow (him/shadow4, baked in the plate), his pixels untouched
  2  sun A (where his key was): his shadow from that sun on the stone, the light change on his own pixels
  3  sun B (the plate's sun, behind the scene): the same
The scene frame is c10's own (env4k_s2_m/f_0001.png, at his exposure). The baked shadow4 is taken out of the floor and
the new sun's shadow put in, by the same rule layers_from_plate.py bakes with: floor only (near and not standing), the
ratio of the light model WITH his cut-out and pillow over WITHOUT (shadow_ratio.py's rule: both blurred 2 px, under
0.8 % is noise, a soft window round his seat). He is laid over with a plain over in linear light: NO depth of field,
lens look or grain here, on any of the three, so they compare with each other, not with c10's finished file.
usage: compose_preview.py <out dir>"""
import cv2, sys, os, numpy as np
N_ = "/Users/workhard/avt_work/meditate_2026-11-26/"; W_ = "/Volumes/T7/_avt_work/meditate_2026-11-26/"; P = N_ + "sun_preview/"; out = sys.argv[1]; os.makedirs(out, exist_ok=True)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
r16 = lambda p: cv2.imread(p, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
scene = lin(r16(W_ + "him/env4k_s2_m/f_0001.png")[..., :3]); L = W_ + "terrace/layers_6547_h1s2/"
up = lambda p: cv2.resize(cv2.imread(p, 0), (2160, 3870), interpolation=cv2.INTER_LINEAR)[:3840] > 127
ff = cv2.GaussianBlur((up(L + "near.png") & ~up(L + "stand.png")).astype(np.float32), (0, 0), 2.1)
def to4k(r): return cv2.resize(r, (2160, 3840), interpolation=cv2.INTER_LINEAR)
r4 = to4k(np.maximum(cv2.imread(W_ + "him/shadow4/ratio_0001.png", cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535, 0.45)); rr4 = 1 - (1 - r4) * ff
def sun_ratio(d):
    b = cv2.GaussianBlur(lin(cv2.imread(d + "/base.png").astype(np.float32) / 255).mean(2), (0, 0), 2); a = cv2.GaussianBlur(lin(cv2.imread(d + "/with_0001.png").astype(np.float32) / 255).mean(2), (0, 0), 2)
    win = np.zeros(b.shape, np.float32); win[1100:1900, 60:1020] = 1; win = cv2.GaussianBlur(win, (0, 0), 30)
    r = np.clip((a + 1e-3) / (b + 1e-3), 0, 1.0); dk = 1 - r; dk = dk * np.clip((dk - 0.008) / 0.02, 0, 1); r = 1 - dk * win; r[:930] = 1.0
    print("%s: his shadow on the stone, darkest %.2f of lit; px under 0.9: %d (1080 frame)" % (os.path.basename(d), float(r.min()), int((r < 0.9).sum()))); return 1 - (1 - to4k(r)) * ff
def over(fgdir, sc):
    f = r16(fgdir + "/f_0001.png"); a = f[..., 3:4]; return np.clip(srgb(lin(f[..., :3]) * a + sc * (1 - a)), 0, 1)
bare = scene / rr4[..., None]; fg0 = N_ + "him/fg4k_foot"
T = {"c10": over(fg0, scene)}
for s in "AB":
    sc = bare * sun_ratio(P + "sun" + s)[..., None]
    T[s + "_untouched"] = over(fg0, sc); T[s + "_own"] = over(P + "fg_%s_own" % s, sc); T[s + "_base"] = over(P + "fg_%s_base" % s, sc)
u8 = lambda im: (im * 255).round().astype(np.uint8)
for k, v in T.items(): cv2.imwrite(os.path.join(out, "f1_%s.png" % k), u8(v))
def lab(im, t, sc=1.0):
    im = im.copy(); cv2.rectangle(im, (0, 0), (im.shape[1], int(46 * sc)), (0, 0, 0), -1); cv2.putText(im, t, (10, int(33 * sc)), cv2.FONT_HERSHEY_SIMPLEX, 0.85 * sc, (255, 255, 255), 2); return im
small = lambda im, w: cv2.resize(u8(im), (w, int(round(im.shape[0] * w / im.shape[1]))), interpolation=cv2.INTER_AREA)
names = [("c10", "1  as it is now (c10)"), ("A_own", "2  SUN A: where your light was (front-left)"), ("B_own", "3  SUN B: the scene's sun (behind, right)")]
cv2.imwrite(os.path.join(out, "two_suns_whole.jpg"), np.hstack([lab(small(T[k], 900), t) for k, t in names]), [cv2.IMWRITE_JPEG_QUALITY, 90])
cv2.imwrite(os.path.join(out, "two_suns_him_and_stone.jpg"), np.hstack([lab(small(T[k][1750:3700, 150:2010], 1100), t, 1.1) for k, t in names]), [cv2.IMWRITE_JPEG_QUALITY, 90])
det = [("c10", "untouched"), ("A_own", "sun A, your own pixels"), ("A_base", "sun A, Beeble colour relit"), ("B_own", "sun B, your own pixels"), ("B_base", "sun B, Beeble colour relit")]
cv2.imwrite(os.path.join(out, "two_suns_on_him.jpg"), np.hstack([lab(small(T[k][1850:2950, 560:1560], 760), t, 0.9) for k, t in det]), [cv2.IMWRITE_JPEG_QUALITY, 92])
cv2.imwrite(os.path.join(out, "two_suns_shadow_only.jpg"), np.hstack([lab(small(T[k][1750:3700, 150:2010], 1100), t, 1.1) for k, t in [("c10", "as it is now (c10)"), ("A_untouched", "sun A shadow, you untouched"), ("B_untouched", "sun B shadow, you untouched")]]), [cv2.IMWRITE_JPEG_QUALITY, 90])
print("wrote", out)
