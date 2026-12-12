"""His shadow on the stone = the terrace light model WITH him and his pillow over the same render WITHOUT. $0. 1 Dec 2026.
The two renders are terrace/terrace_layout2.py (sky the only light, camera 6547, 1080x1920): base.png without him,
with_####.png with --caster (his cut-out as an upright card) and --caster-box (his pillow's TRUE footprint).
ratio = linear(with) / linear(base), both blurred 2 px, never above 1; a darkening under 0.8 % is render noise (faded in up to 2.8 %, no step);
kept only on the stone round his seat (a soft window), nothing above the horizon. layers_from_plate.py bakes it into the
floor of the plate (floor mask, never darker than 0.45), so the set carries it through the crane move.
usage: shadow_ratio.py <base.png> <dir with with_####.png> [check.jpg]   -> <dir>/ratio_####.png (16 bit, 1080x1920)"""
import cv2, sys, os, glob, numpy as np
base, d = sys.argv[1], sys.argv[2]; chk = sys.argv[3] if len(sys.argv) > 3 else None
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
b = cv2.GaussianBlur(lin(cv2.imread(base).astype(np.float32) / 255).mean(2), (0, 0), 2)
win = np.zeros(b.shape, np.float32); win[1180:1860, 120:960] = 1; win = cv2.GaussianBlur(win, (0, 0), 40)      # the stone round his seat (his foot row is 1622)
shown = []
for f in sorted(glob.glob(os.path.join(d, "with_*.png"))):
    n = os.path.basename(f)[5:9]; a = cv2.GaussianBlur(lin(cv2.imread(f).astype(np.float32) / 255).mean(2), (0, 0), 2)
    r = np.clip((a + 1e-3) / (b + 1e-3), 0, 1.0); dk = 1 - r; dk = dk * np.clip((dk - 0.008) / 0.02, 0, 1); r = 1 - dk * win; r[:930] = 1.0      # under 0.8 % is render noise; faded in to 2.8 %, no step
    cv2.imwrite(os.path.join(d, "ratio_%s.png" % n), (r * 65535).round().astype(np.uint16))
    print(n, "darkest %.3f; px under 0.97: %d; under 0.80: %d" % (r.min(), int((r < 0.97).sum()), int((r < 0.80).sum())), flush=True)
    for dd in (4, 10, 20, 40, 80): print("   %d px in front of the foot line (row %d), centre columns: %.3f" % (dd, 1622 + dd, float(np.median(r[1622 + dd, 400:600]))))
    shown.append((r[1250:1800] * 255).astype(np.uint8))
if chk: cv2.imwrite(chk, np.hstack(shown), [cv2.IMWRITE_JPEG_QUALITY, 90])
