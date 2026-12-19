"""His shadow's ratio pictures, finished for the bake (Director's pass, 1 Dec evening: "too black and hard, and it
doesn't touch you ... lighter and softer, with a thin dark line where the cushion meets the stone"). $0.
Seen in c12 at 2x: (1) the shadow was one even grey right up to the cushion, nothing darker at the contact;
(2) the dark floor UNDER the pillow box showed as a slab to the RIGHT of the cushion, where a sun from behind-right
puts no shadow. Lighter and softer are the render's own knobs (shadow_ratio_parts.py --k, the sun's width). Here:
  - nothing is darkened right of the cushion's right end (ramp 3 px);
  - a CONTACT LINE: along the cushion's traced foot line the ratio is multiplied by 1 - depth x exp(-0.5 (d / sigma)^2),
    d = distance from the foot line, 1080-grid px. sigma 2.5 = about 10 px at 4K to half strength both sides (the upper
    side is under the cushion). It is where a soft cushion bulges over the stone and shuts the sky out.
  - --bump <the plate's still> [--bump-px 3] (final fix pass, 2 Dec: "Make it follow the bumpy stone"): the ratio is read
    a few px along the shadow's own direction on the picture (-0.52, 0.85: toward camera-left and the camera), by the
    stone's relief = the still's brightness with everything wider than 12 px taken out (joints are grooves: the shadow
    reaches further into them; raised stone: it stops sooner). Only the shadow's edges can move; its inside is even.
usage: shadow_finish.py <ratio dir in> <out dir> <foot npy (scaled, 1080 grid)> [--depth 0.55] [--sigma 2.5] [--bump still.jpg] [--bump-px 3]"""
import sys, os, cv2, numpy as np
A = sys.argv; src, out, foot = A[1], A[2], A[3]; g = lambda k, d: float(A[A.index(k) + 1]) if k in A else d; DEP, SIG = g("--depth", 0.55), g("--sigma", 2.5); os.makedirs(out, exist_ok=True)
fc, fr = np.load(foot); H, W = 1920, 1080
line = np.zeros((H, W), np.uint8); cv2.polylines(line, [np.stack([fc, fr], 1).round().astype(np.int32).reshape(-1, 1, 2)], False, 255, 1, cv2.LINE_AA)
d = cv2.distanceTransform((line < 128).astype(np.uint8), cv2.DIST_L2, 5); contact = 1 - DEP * np.exp(-0.5 * (d / SIG) ** 2)
xx = np.arange(W, dtype=np.float32)[None, :]; right = np.clip((xx - (float(fc.max()) + 1.0)) / 3.0, 0, 1)        # 1 = right of the cushion's right end
BUMP = A[A.index("--bump") + 1] if "--bump" in A else None; BPX = g("--bump-px", 3.0); mapx = mapy = None
if BUMP:
    pl = cv2.imread(BUMP); pl = cv2.resize(pl, (W, int(round(pl.shape[0] * W / pl.shape[1]))), interpolation=cv2.INTER_AREA)[:H]; assert pl.shape[:2] == (H, W), pl.shape
    y = cv2.cvtColor(pl, cv2.COLOR_BGR2GRAY).astype(np.float32); hp = cv2.GaussianBlur(y, (0, 0), 1.5) - cv2.GaussianBlur(y, (0, 0), 12); hgt = cv2.GaussianBlur(np.clip(hp / max(float(np.percentile(np.abs(hp[1100:]), 95)), 1e-3), -1, 1), (0, 0), 0.8)
    yy, xg = np.mgrid[0:H, 0:W].astype(np.float32); mapx = xg + hgt * BPX * -0.52; mapy = yy + hgt * BPX * 0.85
for n in (1, 96, 192):
    r = cv2.imread(os.path.join(src, "ratio_%04d.png" % n), cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
    if BUMP: r0 = r; r = cv2.remap(r, mapx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); print("frame %d: the stone's relief moves the shadow's edge by up to %.1f px (1080 grid); ratio changed by more than 0.02 on %.2f %% of the frame, mean ratio %.4f -> %.4f" % (n, BPX, 100 * float((np.abs(r - r0) > 0.02).mean()), float(r0.mean()), float(r.mean())))
    r2 = (r * (1 - right) + 1.0 * right) * contact
    cv2.imwrite(os.path.join(out, "ratio_%04d.png" % n), (np.clip(r2, 0, 1) * 65535).round().astype(np.uint16))
    yb = int(fr.max()); print("frame %d: 4 px under the foot line at cols 350 / 500 / 650: %s; 20 px under: %s; right of the cushion (col %d, rows %d-%d) darkest %.3f (was %.3f)" % (n, " ".join("%.3f" % r2[int(np.interp(c, fc, fr)) + 4, c] for c in (350, 500, 650)), " ".join("%.3f" % r2[int(np.interp(c, fc, fr)) + 20, c] for c in (350, 500, 650)), int(fc.max()) + 8, yb - 60, yb, float(r2[yb - 60:yb, int(fc.max()) + 8].min()), float(r[yb - 60:yb, int(fc.max()) + 8].min())))
