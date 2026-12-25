"""S05 (3 Dec 2026): the matte for take frames 780-839. $0 (the Alpha pass came with the 12-credit Beeble run).
The locked shot's matte was a separate paid matte. Here: Beeble's Alpha pass (native crop 1152x2048 at x 436, y 1400),
measured against the locked shot's matte on the 24 shared frames: overlap 0.9975, edge band 1.6 px against 4.4 px,
and it leaves out his earring. So: (1) blurred 1.2 px (the value closest to the locked matte in the edge band);
(2) the earring's matte patch (locked matte minus Beeble's, shot-1 frame 1, 52 px window) put back at the earring's
tracked place (template match, score >= 0.98, it moves +-1 px in these 60 frames); (3) joined with the pillow's fixed
outline (pillow_static.png), as decorate_and_matte.py does. Frames 61-84 link to the locked shot's own matte 1-24.
usage: build_matte.py <passes dir> <out dir>"""
import sys, os, cv2, numpy as np
W = "/Volumes/T7/_avt_work/meditate_2026-11-26/"; P, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True); X, Y, CW, CH, R = 436, 1400, 1152, 2048, 26
st = cv2.imread(W + "him/pillow_static.png", 0); tr = np.load("earring_track.npy"); add = cv2.imread("earring_add.png", 0)
lock = cv2.imread(W + "him/alpha_pillow/f_0001.png", 0).astype(np.float32); wl = np.clip((np.arange(3840, dtype=np.float32)[:, None] - 3060.0) / 20.0, 0, 1)
for j in range(1, 61):
    b = cv2.GaussianBlur(cv2.imread(os.path.join(P, "Alpha", "Alpha_%06d.png" % j), 0), (0, 0), 1.2); full = np.zeros((3840, 2160), np.uint8); full[Y:Y + CH, X:X + CW] = b
    x, y = int(tr[j - 1, 0]), int(tr[j - 1, 1]); full[y - R:y + R, x - R:x + R] = np.maximum(full[y - R:y + R, x - R:x + R], add)
    m = np.maximum(full, st).astype(np.float32); m = m * (1 - wl) + lock * wl          # (4) below row 3070 everything on the outline is the PILLOW (his knees pass it above row 3050): a still thing keeps the locked shot's frame-1 matte there, so its lower outline is the locked shot's to the pixel
    cv2.imwrite(os.path.join(out, "f_%04d.png" % j), np.clip(m, 0, 255).round().astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1])
for i in range(1, 25):
    d = os.path.join(out, "f_%04d.png" % (60 + i))
    if not os.path.lexists(d): os.symlink(W + "him/alpha_pillow/f_%04d.png" % i, d)
print("matte: 60 frames built, 61-84 linked to the locked shot's")
