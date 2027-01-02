"""His shadow's ratio pictures, finished for the bake (Director's pass, 1 Dec evening: "too black and hard, and it
doesn't touch you ... lighter and softer, with a thin dark line where the cushion meets the stone"). $0.
Seen in c12 at 2x: (1) the shadow was one even grey right up to the cushion, nothing darker at the contact;
(2) the dark floor UNDER the pillow box showed as a slab to the RIGHT of the cushion, where a sun from behind-right
puts no shadow. Lighter and softer are the render's own knobs (shadow_ratio_parts.py --k, the sun's width). Here:
  - nothing is darkened right of the cushion's right end (ramp 3 px);
  - a CONTACT LINE: along the cushion's traced foot line the ratio is multiplied by 1 - depth x exp(-0.5 (d / sigma)^2),
    d = distance from the foot line, 1080-grid px. sigma 2.5 = about 10 px at 4K to half strength both sides (the upper
    side is under the cushion). It is where a soft cushion bulges over the stone and shuts the sky out.
usage: shadow_finish.py <ratio dir in> <out dir> <foot npy (scaled, 1080 grid)> [--depth 0.55] [--sigma 2.5]"""
import sys, os, cv2, numpy as np
A = sys.argv; src, out, foot = A[1], A[2], A[3]; g = lambda k, d: float(A[A.index(k) + 1]) if k in A else d; DEP, SIG = g("--depth", 0.55), g("--sigma", 2.5); os.makedirs(out, exist_ok=True)
fc, fr = np.load(foot); H, W = 1920, 1080
line = np.zeros((H, W), np.uint8); cv2.polylines(line, [np.stack([fc, fr], 1).round().astype(np.int32).reshape(-1, 1, 2)], False, 255, 1, cv2.LINE_AA)
d = cv2.distanceTransform((line < 128).astype(np.uint8), cv2.DIST_L2, 5); contact = 1 - DEP * np.exp(-0.5 * (d / SIG) ** 2)
xx = np.arange(W, dtype=np.float32)[None, :]; right = np.clip((xx - (float(fc.max()) + 1.0)) / 3.0, 0, 1)        # 1 = right of the cushion's right end
for n in (1, 96, 192):
    r = cv2.imread(os.path.join(src, "ratio_%04d.png" % n), cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
    r2 = (r * (1 - right) + 1.0 * right) * contact
    cv2.imwrite(os.path.join(out, "ratio_%04d.png" % n), (np.clip(r2, 0, 1) * 65535).round().astype(np.uint16))
    yb = int(fr.max()); print("frame %d: 4 px under the foot line at cols 350 / 500 / 650: %s; 20 px under: %s; right of the cushion (col %d, rows %d-%d) darkest %.3f (was %.3f)" % (n, " ".join("%.3f" % r2[int(np.interp(c, fc, fr)) + 4, c] for c in (350, 500, 650)), " ".join("%.3f" % r2[int(np.interp(c, fc, fr)) + 20, c] for c in (350, 500, 650)), int(fc.max()) + 8, yb - 60, yb, float(r2[yb - 60:yb, int(fc.max()) + 8].min()), float(r[yb - 60:yb, int(fc.max()) + 8].min())))
