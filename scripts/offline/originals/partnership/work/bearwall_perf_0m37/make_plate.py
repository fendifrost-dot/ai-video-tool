"""Moving plate from the rendered room still: a slow zoom-OUT of 2.6 % so that, under the composite's whole-frame
push-in of 5 %, the wall (5 m away) grows 2.4 % while he (2.5 m away) grows 5 %: the parallax of a 12 cm dolly-in.
Soft focus on the wall (his take's phone focus is on him)."""
import subprocess, sys, numpy as np, cv2
src, out, n, fps = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
im = cv2.imread(src); H, W = im.shape[:2]; ow, oh = 1920, 1080
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{ow}x{oh}", "-r", fps, "-i", "-",
                      "-c:v", "libx264", "-crf", "10", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
for i in range(n):
    s = (ow / W) * (1.026 - 0.026 * i / max(1, n - 1))
    M = np.array([[s, 0, ow / 2 - s * W / 2], [0, s, oh / 2 - s * H / 2]], np.float32)
    f = cv2.warpAffine(im, M, (ow, oh), flags=cv2.INTER_AREA)
    f = cv2.GaussianBlur(f, (0, 0), 2.2)
    p.stdin.write(f.tobytes())
p.stdin.close(); p.wait(); print("wrote", out)
