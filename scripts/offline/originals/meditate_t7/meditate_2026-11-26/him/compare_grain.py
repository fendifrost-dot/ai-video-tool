"""GRAIN TEST side by side, the same frames at native 4K pixel size, $0. 28 Nov 2026.
usage: compare_grain.py <fg4k dir> <out.mp4> <out_still.jpg> <N> <label=clip.mp4> <label=clip.mp4> [<label=clip.mp4>]
A window 720x1280 of the 4K frame that follows him (head and torso with scene beside him), one panel per clip, no
resizing. Prints per clip: fine grain on the flat sky (std of the picture minus its 2 px blur), how much of that grain
is the SAME from one frame to the next (correlation: 0 = it all moves, 1 = it is stuck to the picture), and the fine
detail he carries against the scene beside him (mean Laplacian)."""
import sys, subprocess, numpy as np, cv2, os
fg, out, still, N = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]); clips = [a.split("=", 1) for a in sys.argv[5:]]; K = len(clips); PW, PH = 720, 1280
def rd(p):
    pr = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
    while len(b := pr.stdout.read(2160 * 3840 * 3)) == 2160 * 3840 * 3: yield np.frombuffer(b, np.uint8).reshape(3840, 2160, 3)
vw = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{PW * K}x{PH + 44}", "-r", "24", "-i", "-", "-c:v", "libx264", "-crf", "13", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
hp = lambda g: g - cv2.GaussianBlur(g, (0, 0), 2.0); gray = lambda x: cv2.cvtColor(x, cv2.COLOR_BGR2GRAY).astype(np.float32); lap = lambda g: np.abs(cv2.Laplacian(g, cv2.CV_32F, ksize=3))
SKY = (slice(250, 650), slice(150, 750)); prev = [None] * K; stats = [dict(g=[], c=[], him=[], scene=[]) for _ in range(K)]; i = 0
for frames in zip(*[rd(p) for _, p in clips]):
    i += 1
    if i > N: break
    al = cv2.imread(os.path.join(fg, f"f_{i:04d}.png"), cv2.IMREAD_UNCHANGED)[..., 3] > 32768; ys, xs = np.nonzero(al); cx = int(xs.mean()); top = int(ys.min())
    x0 = int(np.clip(cx - PW // 2, 0, 2160 - PW)); y0 = int(np.clip(top - 150, 0, 3840 - PH)); bar = np.zeros((44, PW * K, 3), np.uint8); panels = []
    for k, (f, (lab, _)) in enumerate(zip(frames, clips)):
        cv2.putText(bar, lab, (PW * k + 14, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.62, (255, 255, 255), 2); panels.append(f[y0:y0 + PH, x0:x0 + PW])
        h = hp(gray(f[SKY])); stats[k]["g"].append(float(h.std()))
        if prev[k] is not None: stats[k]["c"].append(float(np.corrcoef(h.ravel(), prev[k].ravel())[0, 1]))
        prev[k] = h
        if i in (1, 48, 96):
            body = cv2.erode(al.astype(np.uint8), np.ones((25, 25), np.uint8)) > 0; ring = (cv2.dilate(al.astype(np.uint8), np.ones((401, 401), np.uint8)) > 0) & ~(cv2.dilate(al.astype(np.uint8), np.ones((41, 41), np.uint8)) > 0); e = lap(gray(f)); stats[k]["him"].append(float(e[body].mean())); stats[k]["scene"].append(float(e[ring].mean()))
    fr = np.vstack([bar, np.hstack(panels)]); vw.stdin.write(fr.tobytes())
    if i == 48: cv2.imwrite(still, fr, [cv2.IMWRITE_JPEG_QUALITY, 94])
vw.stdin.close(); vw.wait()
for (lab, _), s in zip(clips, stats):
    print("%-44s sky grain %.2f levels; same from frame to frame %.2f; fine detail him %.1f, scene beside him %.1f (him/scene %.2f)" % (lab, np.mean(s["g"]), np.mean(s["c"]), np.mean(s["him"]), np.mean(s["scene"]), np.mean(s["him"]) / np.mean(s["scene"])))
