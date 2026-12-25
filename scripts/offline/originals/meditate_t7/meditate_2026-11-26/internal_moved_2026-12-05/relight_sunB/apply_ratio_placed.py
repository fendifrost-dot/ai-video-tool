"""Step 4: the light ratio (relight_sun.py, in the take's crop) put on HIS PLACED FRAMES, before the camera move. $0. 1 Dec 2026.
Why not beeble_test/apply_ratio.py (T3, 29 Nov): it moved the ratio onto his card pass with a turn-and-shift fitted on
the mattes plus the four track points. Measured today against his own pixels: 7 px off at his head and 5 px at his
pillow on frame 1 (the placement also levels a 1.2 deg tilt, so it is not a plain turn), and 12 px and more at his head
by frame 120 on the folded card. T3 and the two-sun preview carried that error.
Here the take -> placed frame mapping is a homography fitted on matched points of his own pixels (SIFT, 1132 points,
median error 0.11 px on frame 1; frames 60 / 120 / 192 fit the same mapping within 0.09 px; the take moved by it equals
the placed frame within 0.58 levels mean). The ratio multiplies his placed pixels in linear light; alpha untouched.
The card pass is then rendered from these frames by terrace_set2.py exactly as c10's was.
usage: apply_ratio_placed.py <ratio dir r_%04d.png> <placed static_fg dir> <take_to_placed_H.npy> <out dir> <first> <last>"""
import sys, os, numpy as np, cv2
rdir, fg, Hp, out, F0, F1 = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]), int(sys.argv[6]); X0, Y0, W, H = 436, 1400, 1152, 2048
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
Hm = np.load(Hp); os.makedirs(out, exist_ok=True)
for i in range(F0, F1 + 1):
    f = cv2.imread(os.path.join(fg, "f_%04d.png" % i), cv2.IMREAD_UNCHANGED); o = f.copy()
    r = cv2.imread(os.path.join(rdir, "r_%04d.png" % i), cv2.IMREAD_UNCHANGED).astype(np.float32) / 32768.0; full = np.ones((3840, 2160, 3), np.float32); full[Y0:Y0 + H, X0:X0 + W] = r
    rw = cv2.warpPerspective(full, Hm, (2160, 3840), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(1, 1, 1))
    o[..., :3] = (np.clip(srgb(lin(f[..., :3].astype(np.float32) / 65535) * rw), 0, 1) * 65535).round().astype(np.uint16)
    cv2.imwrite(os.path.join(out, "f_%04d.png" % i), o, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    if i in (F0, (F0 + F1) // 2, F1):
        a = (f[..., 3] >> 8) > 127; ch = np.abs(o[..., :3].astype(np.float32) - f[..., :3].astype(np.float32))[a] / 257
        print("frame %d: his placed pixels moved by mean %.2f, 99 %% %.1f, max %.0f levels of 255; alpha identical: %s" % (i, ch.mean(), np.percentile(ch, 99), ch.max(), bool((o[..., 3] == f[..., 3]).all())), flush=True)
print("placed frames written", F0, "to", F1)
