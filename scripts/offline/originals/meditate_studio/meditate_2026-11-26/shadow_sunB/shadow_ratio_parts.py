"""His shadow on the stone from SUN B, as a ratio to bake into the plate (step 3, Fendi 1 Dec 2026: "Let's do Sun B"). $0.
The light model's pictures are LINEAR here (terrace_layout2.py --linear 1) and the two lights are rendered apart:
    light on the stone = SKY part + k x SUN part            (sky_*.png: the even sky alone; sun_*.png: sun B alone, strength 1)
    ratio = (sky_with + k x sun_with) / (sky_base + k x sun_base)       with = his cut-out card and pillow box in the model
so k (how strong the sun is against the sky = how dark his shadow is) is chosen AFTER the render.
  --k v            use this k
  --match <dir>    choose k so the ratio agrees best with the picture Fendi chose from: the preview's own ratio
                   (<dir>/base.png and with_0001.png, made through Blender's AgX view; the rule of compose_preview.py),
                   least squares on the stone in front of his pillow where either is under 0.9
Rules kept from shadow_ratio.py (c9): both pictures blurred 2 px, never above 1, a darkening under 0.8 % is render noise
(faded in up to 2.8 %), nothing above the horizon, a soft window round his seat. The window is the preview's (rows from
1100, columns 60-1020) and does NOT fade at the bottom of the frame (a shadow does not stop there).
usage: shadow_ratio_parts.py <dir with sky_base, sun_base, sky_with_####, sun_with_####> <out dir> (--k v | --match <preview dir>) [check.jpg]
  -> <out dir>/ratio_####.png (16 bit, 1080x1920), ratio.log"""
import cv2, sys, os, glob, numpy as np
d, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True); arg = lambda k: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else None
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
def rd(p):
    im = cv2.imread(p, cv2.IMREAD_UNCHANGED); assert im is not None, p
    return cv2.GaussianBlur(lin(im[..., :3].astype(np.float32) / (65535 if im.dtype == np.uint16 else 255)).mean(2), (0, 0), 2)
Sb, Tb = rd(os.path.join(d, "sky_base.png")), rd(os.path.join(d, "sun_base.png")); Hh, Ww = Sb.shape
win = np.zeros((Hh + 200, Ww), np.float32); win[1100:, 60:1020] = 1; win = cv2.GaussianBlur(win, (0, 0), 30)[:Hh]
FOOT = 1622                                                                  # his pillow's foot row at the frame centre (1080 frame)
def ratio(Sw, Tw, k, gate=True):
    r = np.clip((Sw + k * Tw + 1e-4) / (Sb + k * Tb + 1e-4), 0, 1.0)
    if gate: dk = 1 - r; dk = dk * np.clip((dk - 0.008) / 0.02, 0, 1); r = 1 - dk * win
    r[:930] = 1.0; return r
frames = sorted(os.path.basename(f)[9:13] for f in glob.glob(os.path.join(d, "sky_with_*.png")))
P = {n: (rd(os.path.join(d, "sky_with_%s.png" % n)), rd(os.path.join(d, "sun_with_%s.png" % n))) for n in frames}
log = open(os.path.join(out, "ratio.log"), "w")
def say(*a):
    s = " ".join(str(v) for v in a); print(s, flush=True); log.write(s + "\n")
say("stone lit by the sky alone / by the sun alone (strength 1), linear, row 1700 cols 300-800: %.4f / %.4f" % (float(Sb[1700, 300:800].mean()), float(Tb[1700, 300:800].mean())))
if arg("--match"):
    m = arg("--match"); b = rd(m + "/base.png"); a = rd(m + "/with_0001.png"); rp = np.clip((a + 1e-3) / (b + 1e-3), 0, 1.0); rp[:930] = 1
    Sw, Tw = P["0001"]; zone = np.zeros((Hh, Ww), bool); zone[FOOT + 6:, :] = True                      # the stone in FRONT of his pillow (what shows)
    best = None
    for k in np.arange(0.2, 12.01, 0.02):
        r = ratio(Sw, Tw, k, gate=False); z = zone & ((r < 0.9) | (rp < 0.9)); e = float(np.sqrt(((r - rp)[z] ** 2).mean()))
        if best is None or e < best[1]: best = (float(k), e, int(z.sum()))
    k = best[0]; say("k matched to the preview Fendi chose from (%s): %.2f; rms difference of the two ratios %.3f over %d px" % (m, k, best[1], best[2]))
else: k = float(arg("--k")); say("k given:", k)
sh = float(Sb[1700, 300:800].mean()) / float((Sb + k * Tb)[1700, 300:800].mean()); say("open stone in full sun shadow would be at %.3f of lit (sky / (sky + k sun)); sun on the stone = %.2f x the sky" % (sh, 1 / sh - 1))
shown = []
for n in frames:
    r = ratio(*P[n], k); cv2.imwrite(os.path.join(out, "ratio_%s.png" % n), (r * 65535).round().astype(np.uint16))
    say(n, "darkest %.3f; px under 0.97: %d; under 0.80: %d; under 0.50: %d" % (r.min(), int((r < 0.97).sum()), int((r < 0.80).sum()), int((r < 0.5).sum())))
    for dd in (2, 4, 10, 20, 40, 80, 120, 160): say("   %3d px in front of the foot line (row %d), cols 300 / 400 / 500 / 600: %s" % (dd, FOOT + dd, " ".join("%.3f" % float(np.median(r[FOOT + dd, c - 10:c + 10])) for c in (300, 400, 500, 600))))
    say("   far from him (rows 1000-1150): mean %.4f min %.3f; bottom rows 1900-1919: mean %.4f min %.3f" % (float(r[1000:1150].mean()), float(r[1000:1150].min()), float(r[1900:].mean()), float(r[1900:].min())))
    shown.append((r[1250:] * 255).astype(np.uint8))
if len(sys.argv) > 5 and sys.argv[-1].endswith(".jpg"): cv2.imwrite(sys.argv[-1], np.hstack(shown), [cv2.IMWRITE_JPEG_QUALITY, 90])
