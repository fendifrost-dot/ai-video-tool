"""Close pin-holes fully enclosed inside his solid matte (the key ate a few sweater-graphic pixels), per frame, adds only."""
import subprocess, sys, numpy as np, cv2
src, out = sys.argv[1], sys.argv[2]; W, H = 1920, 1080
raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", src, "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True).stdout
a = np.frombuffer(raw, np.uint8).reshape((-1, H, W)).copy()
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{W}x{H}", "-r", "30", "-i", "-",
                      "-c:v", "libx264", "-crf", "4", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
added = []
for f in a:
    solid = (f > 128).astype(np.uint8)
    inv = 1 - solid
    n, lab, st, _ = cv2.connectedComponentsWithStats(inv, 4)
    fill = np.zeros_like(solid)
    for i in range(1, n):
        x, y, w, h, area = st[i]
        if area <= 600 and x > 0 and y > 0 and x + w < W and y + h < H: fill[lab == i] = 1
    added.append(int(fill.sum())); f[fill == 1] = 255; p.stdin.write(f.tobytes())
p.stdin.close(); p.wait(); print("hole px filled min/mean/max", min(added), int(np.mean(added)), max(added))
