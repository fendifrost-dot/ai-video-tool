"""Close-up plate: the wall behind him at 2x (the camera's tighter frame), well out of focus, with the same slow zoom-out for parallax."""
import subprocess, sys, numpy as np, cv2
src, out, n = sys.argv[1], sys.argv[2], int(sys.argv[3])
im = cv2.imread(src); H, W = im.shape[:2]; ow, oh = 1920, 1080; cx, cy = 1840.0, 760.0
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{ow}x{oh}", "-r", "30", "-i", "-",
                      "-c:v", "libx264", "-crf", "10", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
for i in range(n):
    s = (ow / W) * 2.0 * (1.02 - 0.02 * i / max(1, n - 1))
    M = np.array([[s, 0, ow / 2 - s * cx], [0, s, oh / 2 - s * cy]], np.float32)
    f = cv2.GaussianBlur(cv2.warpAffine(im, M, (ow, oh), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE), (0, 0), 7)
    p.stdin.write(f.tobytes())
p.stdin.close(); p.wait(); print("wrote", out)
