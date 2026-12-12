"""Remove the small black clip at the throat (his lav mic, which the swap kept) from the put-back, $0.
Per frame: near-black pixels inside a fixed box at the collar's V (static take), mask unioned over +-1 frame, dilated,
inpainted (Telea) from the collar and sweater around it. Touches nothing outside the box; prints the pixels changed."""
import subprocess, sys, numpy as np, cv2
src, out = sys.argv[1], sys.argv[2]
X0, Y0, X1, Y1 = (int(v) for v in sys.argv[3].split(',')) if len(sys.argv) > 3 else (838, 456, 904, 512)
THR = int(sys.argv[4]) if len(sys.argv) > 4 else 100
W, H, FPS = 1920, 1080, "30"
raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", src, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout
fr = np.frombuffer(raw, np.uint8).reshape((-1, H, W, 3)).copy()
masks = []
for f in fr:
    roi = f[Y0:Y1, X0:X1]
    m = (roi.max(axis=2) < THR).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    keep = np.zeros_like(m)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] >= 25: keep[lab == i] = 1
    masks.append(keep)
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", FPS, "-i", "-",
                      "-c:v", "libx264", "-crf", "12", "-preset", "slow", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
tot = []
for i, f in enumerate(fr):
    m = masks[i].copy()
    if i > 0: m |= masks[i - 1]
    if i + 1 < len(fr): m |= masks[i + 1]
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    full = np.zeros((H, W), np.uint8); full[Y0:Y1, X0:X1] = m * 255
    pad = 24
    sub = f[Y0 - pad:Y1 + pad, X0 - pad:X1 + pad].copy(); sm = full[Y0 - pad:Y1 + pad, X0 - pad:X1 + pad]
    rep = cv2.inpaint(sub, sm, 7, cv2.INPAINT_TELEA)
    a = cv2.GaussianBlur(sm.astype(np.float32) / 255, (0, 0), 1.2)[..., None]
    f[Y0 - pad:Y1 + pad, X0 - pad:X1 + pad] = (rep * a + sub * (1 - a)).astype(np.uint8)
    tot.append(int(m.sum())); p.stdin.write(f.tobytes())
p.stdin.close(); p.wait()
print("frames", len(fr), "mask px min/mean/max", min(tot), int(np.mean(tot)), max(tot), "box", (X0, Y0, X1, Y1))
