"""A2 on camera 6550 (7 Dec 2026): his matte for take frames K341-367. = build_matte_rap.py's method for camera 6550:
Beeble's Alpha (native crop 1536x2048 at x 460, y 700, decorated cushion) blurred 1.2 px, joined with the cushion's
fixed outline (pillow/gate_6550.png, box rows 2200-2700, cols 350-2000). No earring patch (6547's patch is placed by
6547's template). usage: build_matte_6550.py <shot dir> <passes dir> <n>"""
import sys, os, cv2, numpy as np
D, P, n = sys.argv[1], sys.argv[2], int(sys.argv[3]); out = os.path.join(D, "alpha_pillow"); os.makedirs(out, exist_ok=True)
X, Y, CW, CH = 460, 700, 1536, 2048; st = np.zeros((3840, 2160), np.uint8); st[2200:2700, 350:2000] = cv2.imread(os.path.join(D, "gate_6550.png"), 0)
prev = None; steps = []
for j in range(1, n + 1):
    b = cv2.GaussianBlur(cv2.imread(os.path.join(P, "Alpha", "Alpha_%06d.png" % j), 0), (0, 0), 1.2); full = np.zeros((3840, 2160), np.uint8); full[Y:Y + CH, X:X + CW] = b
    m = np.maximum(full, st); cv2.imwrite(os.path.join(out, "f_%04d.png" % j), m, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    if prev is not None: steps.append(np.abs(m.astype(np.int16) - prev).mean())
    prev = m.astype(np.int16)
print("matte: %d frames; mean change frame to frame %.3f, max %.3f levels" % (n, np.mean(steps), np.max(steps)))
