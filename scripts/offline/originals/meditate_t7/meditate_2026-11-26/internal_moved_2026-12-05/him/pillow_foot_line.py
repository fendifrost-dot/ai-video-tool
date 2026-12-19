"""The pillow's FOOT LINE in his placed cut-out, column by column, for terrace_set2.py --fg-foot. $0. 1 Dec 2026.
Fendi on c9: "The pillow absolutely is moving throughout the shot it creeps forward". Cause (notes §71): his card stood
the whole pillow at ONE distance (2.2461 m, its lowest foot); the real front edge runs from 2.365 m (left end) to
2.249 m (right end) and the right side face goes back to 2.76 m, so only the right end stood on the stone.
Here: per column of the 4K placed frame the lowest row of the cut-out (alpha > 0.5), median of five frames of the take
(the pillow does not move: 1-2 px), where the lowest thing is the red pillow, not his knee past its ends. Written in the 1080 frame's
coordinates (column centre, bottom edge of the lowest pixel), lightly smoothed (median 9, gaussian 3 columns at 4K).
usage: pillow_foot_line.py <static_fg dir> <out.npy> [check.jpg]"""
import cv2, sys, numpy as np
d, out = sys.argv[1], sys.argv[2]; chk = sys.argv[3] if len(sys.argv) > 3 else None; MINROW = 2950
lows = []
for n in (1, 48, 96, 144, 192):
    a = cv2.imread("%s/f_%04d.png" % (d, n), cv2.IMREAD_UNCHANGED); al = a[..., 3] > (a.dtype == np.uint16 and 32767 or 127); H, W = al.shape
    lows.append(np.where(al.any(0), H - 1 - np.argmax(al[::-1], 0), -1))
low = np.median(np.stack(lows), 0); ok = low >= MINROW
# only where the lowest thing IS the pillow (red satin), not his knee past its ends: the 5 px above the foot, frame 1
a1 = cv2.imread("%s/f_0001.png" % d, cv2.IMREAD_UNCHANGED); hsv = cv2.cvtColor((a1[..., :3] / 257.0).astype(np.uint8), cv2.COLOR_BGR2HSV); red = ((hsv[..., 0] < 8) | (hsv[..., 0] > 168)) & (hsv[..., 1] > 110)
ok &= np.array([red[max(int(low[x]) - 6, 0):max(int(low[x]) - 1, 1), x].mean() > 0.5 if low[x] > 6 else False for x in range(W)])
xs_ = np.nonzero(ok)[0]; ok[:] = False; ok[xs_.min():xs_.max() + 1] = True; low = np.where(low < 0, np.nan, low)
xs = np.nonzero(ok)[0]; x0, x1 = xs.min(), xs.max(); assert ok[x0:x1 + 1].all(), "the foot line has a gap"
r = low[x0:x1 + 1].astype(np.float32); pad = 4; rp = np.pad(r, pad, mode="edge"); r = np.median(np.stack([rp[i:i + len(r)] for i in range(2 * pad + 1)]), 0)
k = np.exp(-0.5 * (np.arange(-9, 10) / 3.0) ** 2); k /= k.sum(); r = np.convolve(np.pad(r, 9, mode="edge"), k, mode="valid")
cols = (np.arange(x0, x1 + 1) + 0.5) / 2.0; rows = (r + 1.0) / 2.0; np.save(out, np.stack([cols, rows]).astype(np.float32))
F, CY, Hc = 1564.45, 926.0, 1.0; s = Hc * F / (rows - CY); i_low = int(np.argmax(rows))
print("foot line: 4K columns %d to %d; lowest foot at column %d (row %.1f at 4K)" % (x0, x1, x0 + i_low, 2 * rows[i_low]))
for x in list(range(x0, x1, 80)) + [x1]: print("  4K column %4d: foot row %.1f -> the stone there is %.3f m from the camera" % (x, 2 * rows[x - x0], s[x - x0]))
if chk:
    a = cv2.imread("%s/f_0001.png" % d, cv2.IMREAD_UNCHANGED); al = a[..., 3:4].astype(np.float32) / 65535; im = ((a[..., :3] / 257.0) * al + 90 * (1 - al)).astype(np.uint8)
    for x in range(x0, x1 + 1): cv2.circle(im, (x, int(round(2 * rows[x - x0]))), 1, (0, 255, 255), -1)
    cv2.imwrite(chk, im[2780:3320, 380:1580], [cv2.IMWRITE_JPEG_QUALITY, 92])
