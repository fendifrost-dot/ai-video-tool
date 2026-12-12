"""One still, frame 1 (the still camera): his shadow from sun B as he chose it (soft, open stone at 0.34 of lit) beside
two as dark as the left monk's own shadow in the scene (0.13 of lit): soft (same 8 deg sun) and hard-edged (sun 1 deg wide). $0. 1 Dec 2026.
Same picture rule as sun_preview/compose_preview.py: c10's scene frame with the baked shadow4 divided out of the floor
and the new ratio put in (floor only, never under 0.20), he laid over plain in linear light: NO depth of field, lens
look or grain on either tile.   usage: compose_depths.py <out.jpg>"""
import cv2, sys, numpy as np
N_ = "/Users/workhard/avt_work/meditate_2026-11-26/"; W_ = "/Volumes/T7/_avt_work/meditate_2026-11-26/"
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
r16 = lambda p: cv2.imread(p, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
scene = lin(r16(W_ + "him/env4k_s2_m/f_0001.png")[..., :3]); L = W_ + "terrace/layers_6547_h1s2/"
up = lambda p: cv2.resize(cv2.imread(p, 0), (2160, 3870), interpolation=cv2.INTER_LINEAR)[:3840] > 127
ff = cv2.GaussianBlur((up(L + "near.png") & ~up(L + "stand.png")).astype(np.float32), (0, 0), 2.1)
to4k = lambda r: cv2.resize(r, (2160, 3840), interpolation=cv2.INTER_LINEAR)
bare = scene / (1 - (1 - to4k(np.maximum(r16(W_ + "him/shadow4/ratio_0001.png"), 0.45))) * ff)[..., None]
f = r16(N_ + "him/fg4k_foot/f_0001.png"); a = f[..., 3:4]; fg = lin(f[..., :3])
def tile(rdir, text):
    sc = bare * (1 - (1 - to4k(np.maximum(r16(rdir + "/ratio_0001.png"), 0.20))) * ff)[..., None]
    im = (np.clip(srgb(fg * a + sc * (1 - a)), 0, 1) * 255).round().astype(np.uint8)[1750:3700, 0:2010]
    im = cv2.resize(im, (1005, 975), interpolation=cv2.INTER_AREA); cv2.rectangle(im, (0, 0), (1005, 46), (0, 0, 0), -1); cv2.putText(im, text, (8, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2); return im
cv2.imwrite(sys.argv[1], np.hstack([tile(N_ + "shadow_sunB/match", "A  as you chose it (soft)"), tile(N_ + "shadow_sunB/softdark", "B  soft, as dark as the left monk's"), tile(N_ + "shadow_sunB/hard1/r", "C  as dark AND hard-edged as his")]), [cv2.IMWRITE_JPEG_QUALITY, 90])
