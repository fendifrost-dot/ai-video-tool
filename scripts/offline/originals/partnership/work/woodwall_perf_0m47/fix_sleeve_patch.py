"""The swap left a strip of the jacket's green sleeve patch on the sweater's sleeve edge. Recolour it from the knit beside it, $0:
bright green pixels inside a fixed box on the sleeve (the quilt behind is darker green) take the pixel 16 px to their right."""
import subprocess, sys, numpy as np, cv2
src, out = sys.argv[1], sys.argv[2]; W, H = 1920, 1080; X0, Y0, X1, Y1 = 686, 536, 724, 640
fr = np.frombuffer(subprocess.run(["ffmpeg", "-loglevel", "error", "-i", src, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout, np.uint8).reshape((-1, H, W, 3)).copy()
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "30", "-i", "-", "-c:v", "libx264", "-crf", "10", "-preset", "slow", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
tot = []
for f in fr:
    roi = f[Y0:Y1, X0:X1]; hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
    m = ((hsv[..., 0] > 38) & (hsv[..., 0] < 100) & (hsv[..., 1] > 70) & (hsv[..., 2] > 118)).astype(np.uint8)
    m = cv2.dilate(m, np.ones((5, 5), np.uint8))
    src_px = f[Y0:Y1, X0 + 16:X1 + 16]
    a = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.0)[..., None]
    f[Y0:Y1, X0:X1] = (src_px * a + roi * (1 - a)).astype(np.uint8); tot.append(int(m.sum())); p.stdin.write(f.tobytes())
p.stdin.close(); p.wait(); print("patch px min/mean/max", min(tot), int(np.mean(tot)), max(tot))
