"""Rap shots (5 Dec 2026): the matte for take frames of one shot. $0 beyond the Beeble run. = y2/build_matte_y2.py with
the shot's folder and frame count as arguments. Beeble's Alpha (native crop 1152x2048 at x 436, y 1400) blurred 1.2 px;
the earring's matte patch (s05/earring_add.png) put back at its tracked place; joined with the pillow's fixed outline;
below row 3060 the locked shot's frame-1 matte. Frame n+1 = the locked shot's own frame 1 (take_pillow and matte), only
so level_and_place.py can be fed it first.
usage: build_matte_rap.py <shot dir> <passes dir> <n>"""
import sys, os, cv2, numpy as np
W = "/Volumes/T7/_avt_work/meditate_2026-11-26/"; N = "/Users/workhard/avt_work/meditate_2026-11-26/"; D, P, n = sys.argv[1], sys.argv[2], int(sys.argv[3]); out = os.path.join(D, "alpha_pillow"); os.makedirs(out, exist_ok=True); X, Y, CW, CH, R = 436, 1400, 1152, 2048, 26
st = cv2.imread(W + "him/pillow_static.png", 0); add = cv2.imread(N + "s05/earring_add.png", 0)
lock = cv2.imread(W + "him/alpha_pillow/f_0001.png", 0).astype(np.float32); wl = np.clip((np.arange(3840, dtype=np.float32)[:, None] - 3060.0) / 20.0, 0, 1)
t1 = cv2.imread(W + "him/take_pillow/f_0001.png"); ex, ey = 1173, 2160; tpl = t1[ey - R:ey + R, ex - R:ex + R]
def find(fr, pos, Wn):
    x0, y0 = pos; reg = fr[y0 - R - Wn:y0 + R + Wn, x0 - R - Wn:x0 + R + Wn]; r = cv2.matchTemplate(reg, tpl, cv2.TM_CCOEFF_NORMED); _, mx, _, ml = cv2.minMaxLoc(r); return (x0 - Wn + ml[0], y0 - Wn + ml[1]), mx
p = (ex, ey); tr = []
for j in range(1, n + 1):
    fr = cv2.imread(os.path.join(D, "take_pillow", "f_%04d.png" % j)); p, sc = find(fr, p, 140 if j == 1 else 14); tr.append((p[0], p[1], sc))
    b = cv2.GaussianBlur(cv2.imread(os.path.join(P, "Alpha", "Alpha_%06d.png" % j), 0), (0, 0), 1.2); full = np.zeros((3840, 2160), np.uint8); full[Y:Y + CH, X:X + CW] = b
    x, y = p
    if sc >= 0.9: full[y - R:y + R, x - R:x + R] = np.maximum(full[y - R:y + R, x - R:x + R], add)
    m = np.maximum(full, st).astype(np.float32); m = m * (1 - wl) + lock * wl
    cv2.imwrite(os.path.join(out, "f_%04d.png" % j), np.clip(m, 0, 255).round().astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1])
tr = np.array(tr); np.save(os.path.join(D, "earring_track.npy"), tr)
print("matte: %d frames built; earring track score min %.3f median %.3f (patch added where >= 0.9: %d frames); x %d to %d, y %d to %d; largest step %d px" % (n, tr[:, 2].min(), np.median(tr[:, 2]), int((tr[:, 2] >= 0.9).sum()), tr[:, 0].min(), tr[:, 0].max(), tr[:, 1].min(), tr[:, 1].max(), max(np.abs(np.diff(tr[:, 0])).max(), np.abs(np.diff(tr[:, 1])).max())))
for d, s in ((os.path.join(out, "f_%04d.png" % (n + 1)), W + "him/alpha_pillow/f_0001.png"), (os.path.join(D, "take_pillow", "f_%04d.png" % (n + 1)), W + "him/take_pillow/f_0001.png")):
    if not os.path.lexists(d): os.symlink(s, d)
