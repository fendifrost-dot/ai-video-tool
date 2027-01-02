"""Two relight ratio sets joined across the frames they share (2 Dec 2026). $0.
The 5 s Beeble passes (frames 1-120, 29 Nov) and the second run (frames 97-192, 2 Dec) are two jobs of the same model,
so the ratio of one frame can differ a little between them. Over the shared frames the ratio is cross-faded (smoothstep,
old -> new), so no frame steps. Printed: how far the two sets differ on the shared frames (on his solid pixels), against
the ratio's own frame-to-frame change, so the join is measured, not assumed.
usage: join_ratio.py <old dir r_%04d.png> <new dir r_%04d.png> <out dir> <first shared> <last shared> <last frame> <alpha passes dir (old, Alpha/Alpha_%06d.png)>"""
import sys, os, cv2, numpy as np
old, new, out, S0, S1, LAST, adir = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]), int(sys.argv[6]), sys.argv[7]; os.makedirs(out, exist_ok=True)
rd = lambda d, n: cv2.imread(os.path.join(d, "r_%04d.png" % n), cv2.IMREAD_UNCHANGED).astype(np.float32) / 16384.0
def link(src, n):
    dst = os.path.join(out, "r_%04d.png" % n)
    if os.path.lexists(dst): os.remove(dst)
    os.symlink(os.path.join(src, "r_%04d.png" % n), dst)
for n in range(1, S0): link(old, n)
for n in range(S1 + 1, LAST + 1): link(new, n)
dif, step_old, step_new, prev = [], [], [], None
for n in range(S0, S1 + 1):
    a, b = rd(old, n), rd(new, n); m = cv2.erode((cv2.imread(os.path.join(adir, "Alpha", "Alpha_%06d.png" % n))[..., 0] > 250).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    d = np.abs(a - b)[m]; dif.append((float(d.mean()), float(np.percentile(d, 99)), float((b[m].mean() / a[m].mean()))))
    if prev is not None: step_old.append(float(np.abs(a - prev[0])[m].mean())); step_new.append(float(np.abs(b - prev[1])[m].mean()))
    prev = (a, b)
    u = (n - S0 + 1) / (S1 - S0 + 2); w = u * u * (3 - 2 * u)
    dst = os.path.join(out, "r_%04d.png" % n)
    if os.path.lexists(dst): os.remove(dst)
    cv2.imwrite(dst, np.clip((a * (1 - w) + b * w) * 16384, 0, 65535).round().astype(np.uint16))
D = np.array(dif)
print("shared frames %d-%d: the two pass sets' ratios differ by mean %.4f (99 %% %.3f) of a ratio near 0.75; mean level new/old %.4f (min %.4f, max %.4f)" % (S0, S1, D[:, 0].mean(), D[:, 1].mean(), D[:, 2].mean(), D[:, 2].min(), D[:, 2].max()))
print("the ratio's own frame-to-frame change on those frames: old set %.4f, new set %.4f" % (np.mean(step_old), np.mean(step_new)))
print("the cross-fade moves each frame by at most %.4f of the difference per frame (smoothstep over %d frames)" % (1.5 / (S1 - S0 + 2), S1 - S0 + 1))
print("joined ratio set written:", out)
