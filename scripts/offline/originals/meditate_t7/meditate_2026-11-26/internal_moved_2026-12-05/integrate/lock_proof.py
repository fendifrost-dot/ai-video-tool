"""Is the cushion locked to the stone at its contact line? A picture anyone can check. $0. 2 Dec 2026.
The final review read "the cushion still drifts about 10 px at 4K against the stone joints by frame 90, worse by frame 119".
For each frame: a crop of the FINISHED file held on the cushion's own lowest point (from his card pass's matte), at native
4K pixels, enlarged 2x, with a fixed tick grid. Joints that touch the contact line must stay on their ticks; joints further
toward the camera move away from the line as the crane rises (the floor is seen from higher: it stretches), which a real
cushion on real stone does too.
usage: lock_proof.py <card pass dir f_%04d.png> <finished.mp4> <out.jpg> <frame> [<frame> ...]"""
import sys, cv2, numpy as np
fgd, src, out = sys.argv[1], sys.argv[2], sys.argv[3]; frames = [int(v) for v in sys.argv[4:]]
cap = cv2.VideoCapture(src); F = {}; n = 0
while True:
    ok, im = cap.read()
    if not ok: break
    n += 1
    if n in frames: F[n] = im
rows = []; ref = None
for f in frames:
    a = cv2.imread("%s/f_%04d.png" % (fgd, f), cv2.IMREAD_UNCHANGED)[..., 3] > 32767; ys, xs = np.nonzero(a); cols = np.arange(xs.min() + 40, xs.max() - 40)
    low = np.array([np.nonzero(a[:, c])[0].max() for c in cols]); k = int(np.argmax(cv2.GaussianBlur(low.astype(np.float32).reshape(1, -1), (0, 0), 6)[0])); ax, ay = int(cols[k]), int(low[k])      # the foot's lowest point
    wide = xs.max() - xs.min()
    if ref is None: ref = wide
    s = ref / wide                                                                                 # the push-in's growth taken out, so the same stones fill the same crop
    M = np.float32([[s, 0, 380 - s * ax], [0, s, 150 - s * ay]]); crop = cv2.warpAffine(F[f], M, (760, 330), flags=cv2.INTER_CUBIC)
    big = cv2.resize(crop, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    for x in range(0, big.shape[1], 80): cv2.line(big, (x, 0), (x, 14), (255, 255, 255), 2); cv2.line(big, (x, big.shape[0] - 14), (x, big.shape[0]), (255, 255, 255), 2)
    cv2.line(big, (0, 300), (24, 300), (0, 255, 255), 2); cv2.line(big, (big.shape[1] - 24, 300), (big.shape[1], 300), (0, 255, 255), 2)
    cv2.putText(big, "frame %d (clip %.2f s): held on the cushion's lowest point, size normalised (x %.3f)" % (f, (f - 1) / 24.0, s), (30, 48), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2, cv2.LINE_AA); rows.append(big)
    print("frame %d: the cushion's lowest point at (%d, %d) in the 4K frame; his outline %d px wide" % (f, ax, ay, wide))
cv2.imwrite(out, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 92]); print("written", out)
