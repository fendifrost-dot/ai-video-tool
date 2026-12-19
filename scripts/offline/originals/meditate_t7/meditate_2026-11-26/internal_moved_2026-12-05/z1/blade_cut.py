"""Z1: the blade lies IN FRONT of him (the map's hand-cut front layer). His card's alpha is cut where the blade is, frame by
frame, with the blade matte rendered through the same camera, so the scene's own blade shows there. His colour is untouched.
usage: blade_cut.py <his card dir (16-bit RGBA)> <blade matte dir> <out dir> <frames> [--grow px] [--soft px]"""
import cv2, sys, os, shutil, numpy as np
fg, bl, out, N = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]); opt = lambda k, d: float(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d
G, SF = opt("--grow", 0), opt("--soft", 0.7); os.makedirs(out, exist_ok=True); tot = 0
for i in range(1, N + 1):
    f = cv2.imread(os.path.join(fg, "f_%04d.png" % i), cv2.IMREAD_UNCHANGED); m = cv2.imread(os.path.join(bl, "f_%04d.png" % i), 0).astype(np.float32) / 255
    if G > 0: m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(2 * G + 1), int(2 * G + 1))))
    if SF > 0: m = cv2.GaussianBlur(m, (0, 0), SF)
    a = f[..., 3].astype(np.float32); cutpx = int(((a > 32768) & (m > 0.5)).sum()); tot += cutpx; f[..., 3] = np.round(a * (1 - np.clip(m, 0, 1))).astype(np.uint16)
    cv2.imwrite(os.path.join(out, "f_%04d.png" % i), f, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    if i in (1, N): print("frame %d: the blade covers %d px of him" % (i, cutpx), flush=True)
shutil.copy(os.path.join(fg, "track.json"), os.path.join(out, "track.json")); print("blade cut out of his card on", N, "frames; mean", tot // N, "px")
