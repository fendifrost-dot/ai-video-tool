"""After the matte: any green left INSIDE his matte on the sleeve edge (the jacket's sleeve patch the swap kept) takes the knit 18 px to its right, $0."""
import subprocess, sys, numpy as np, cv2
fg, al, out = sys.argv[1:4]; W, H = 1920, 1080; X0, Y0, X1, Y1 = 610, 500, 740, 680
rd = lambda p, g: np.frombuffer(subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", "gray" if g else "bgr24", "-"], capture_output=True).stdout, np.uint8).reshape((-1, H, W) if g else (-1, H, W, 3)).copy()
F, A = rd(fg, False), rd(al, True); tot = []
for f, a in zip(F, A):
    roi = f[Y0:Y1, X0:X1]; hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV).astype(np.int32)
    green = (hsv[..., 0] > 35) & (hsv[..., 0] < 100) & (hsv[..., 1] > 45)
    m = cv2.dilate((green & (a[Y0:Y1, X0:X1] > 100)).astype(np.uint8), np.ones((7, 7), np.uint8))
    aa = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.2)[..., None]
    f[Y0:Y1, X0:X1] = (f[Y0:Y1, X0 + 18:X1 + 18] * aa + roi * (1 - aa)).astype(np.uint8); tot.append(int(m.sum()))
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "30", "-i", "-", "-c:v", "libx264", "-crf", "8", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
p.stdin.write(F.tobytes()); p.stdin.close(); p.wait(); print("sleeve px min/mean/max", min(tot), int(np.mean(tot)), max(tot))
