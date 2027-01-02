"""Read the grey head ball in a hall probe render the way his head is read in the take. usage: read_probe.py <f_0001.png> ..."""
import sys, numpy as np, cv2
W = "/Volumes/T7/_avt_work/meditate_2026-11-26"; lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
def lum(im): b = lin(im.astype(np.float32) / 255); return 0.0722 * b[..., 0] + 0.7152 * b[..., 1] + 0.2126 * b[..., 2]
base = cv2.imread(W + "/hall/v5_front3/6547/f_0001.png"); ref = cv2.imread(W + "/hall/v5_probe/6547/f_0001.png"); d = np.abs(ref.astype(np.int16) - base.astype(np.int16)).sum(2); n, lab, st, _ = cv2.connectedComponentsWithStats((d > 24).astype(np.uint8))
k = sorted([k for k in range(1, n) if st[k, 4] > 3000], key=lambda k: st[k, 1])[0]; bx, by, bw, bh = st[k, :4]; ball = lab == k
for p in sys.argv[1:]:
    L = lum(cv2.imread(p)); r0, r1 = by + int(0.06 * bh), by + int(0.30 * bh); m = ball[r0:r1]; cols = np.nonzero(m.any(0))[0]; c0, c1 = cols.min(), cols.max(); cx = (c0 + c1) // 2; inner = m.copy(); inner[:, :c0 + int(0.12 * (c1 - c0))] = False; inner[:, c1 - int(0.12 * (c1 - c0)):] = False; s = L[r0:r1]; q0, q1 = cx - (c1 - c0) // 4, cx + (c1 - c0) // 4
    print(f"{p.split('/')[-3]}: head ball left/right {s[:, :cx][inner[:, :cx]].mean() / s[:, cx:][inner[:, cx:]].mean():.3f} (his 1.104), top/forehead {L[by + int(0.06 * bh):by + int(0.18 * bh), q0:q1].mean() / L[by + int(0.24 * bh):by + int(0.36 * bh), q0:q1].mean():.3f} (his 0.996), level {L[ball].mean():.4f} (target 0.236)")
