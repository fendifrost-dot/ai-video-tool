"""Clouds that travel (Fendi, 1 Dec 2026: "if they're frozen on playback, add subtle drift"). $0.
The video plate's sky is frozen (frame 1 to 192: 0.00 px). The far card's frames (sky, clouds, mountains; the racks,
monks and building are other layers in front) get their sky slid sideways above ONE line that lies in clear sky between
the lowest cloud and the highest peak. layers_from_plate.py --cloud-drift used terrace_layers.py's per-column ridge
rule, which stops at the TOP of the clouds on this plate: only empty sky moved (measured: clouds +1 px of 12). Not used.
usage: cloud_drift.py <far dir without drift> <out far dir> <N> <px over 192 frames (4K)> <line row, 4K grid> [ramp 40]"""
import sys, os, cv2, numpy as np
src, out, N, D, LINE = sys.argv[1], sys.argv[2], int(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5]); RAMP = float(sys.argv[6]) if len(sys.argv) > 6 else 40.0; os.makedirs(out, exist_ok=True)
a = cv2.imread(os.path.join(src, "c_0001.jpg")); H, W = a.shape[:2]; rows = np.arange(H, dtype=np.float32)[:, None, None]; t = np.clip((LINE + RAMP - rows) / (2 * RAMP), 0, 1); w = t * t * (3 - 2 * t)
for n in range(1, N + 1):
    c = cv2.imread(os.path.join(src, "c_%04d.jpg" % n)).astype(np.float32); dx = D * (n - 1) / 191.0
    m = cv2.warpAffine(c, np.float32([[1, 0, dx], [0, 1, 0]]), (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    cv2.imwrite(os.path.join(out, "c_%04d.jpg" % n), np.clip(c * (1 - w) + m * w, 0, 255).round().astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 97])
print("sky above row %.0f (ramp +-%.0f) slides %.1f px by frame %d" % (LINE, RAMP, D * (N - 1) / 191.0, N))
