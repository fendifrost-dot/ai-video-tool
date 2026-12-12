"""1080p against 4K, the same frames of the same shot, side by side at 4K pixel size, $0. 28 Nov 2026.
usage: compare_1080_4k.py <shot 1080.mp4> <shot 4k.mp4> <fg4k dir (his card pass, for his outline)> <out.mp4> <out_still.jpg> [N frames]
Left = the 1080p file enlarged 2x (what a 4K screen or an upscale shows of it); right = the 4K render. A window
1080x1920 of the 4K frame that follows him (his torso and head, with scene beside him). Also prints how much fine
detail (Laplacian energy) he carries against the scene beside him, in each version: the mismatch Fendi asked about."""
import sys, subprocess, numpy as np, cv2, os
a_p, b_p, fg, out, still = sys.argv[1:6]; N = int(sys.argv[6]) if len(sys.argv) > 6 else 96
def rd(p, w, h):
    pr = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
    while len(b := pr.stdout.read(w * h * 3)) == w * h * 3: yield np.frombuffer(b, np.uint8).reshape(h, w, 3)
vw = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", "2160x1960", "-r", "24", "-i", "-", "-c:v", "libx264", "-crf", "14", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
lap = lambda g: cv2.Laplacian(g.astype(np.float32), cv2.CV_32F, ksize=3)
rows = []; i = 0
for a, b in zip(rd(a_p, 1080, 1920), rd(b_p, 2160, 3840)):
    i += 1
    if i > N: break
    al = cv2.imread(os.path.join(fg, f"f_{i:04d}.png"), cv2.IMREAD_UNCHANGED)[..., 3] > 32768; ys, xs = np.nonzero(al); cx = int(xs.mean()); top = int(ys.min())
    x0 = int(np.clip(cx - 540, 0, 2160 - 1080)); y0 = int(np.clip(top - 380, 0, 3840 - 1920)); A2 = cv2.resize(a, (2160, 3840), interpolation=cv2.INTER_CUBIC)
    L, R_ = A2[y0:y0 + 1920, x0:x0 + 1080], b[y0:y0 + 1920, x0:x0 + 1080]; bar = np.zeros((40, 2160, 3), np.uint8)
    cv2.putText(bar, "1080p file, enlarged 2x", (30, 29), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2); cv2.putText(bar, "4K render: him native, scene enlarged 1.4x", (1110, 29), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2)
    fr = np.vstack([bar, np.hstack([L, R_])]); vw.stdin.write(fr.tobytes())
    if i in (1, 48, 96):
        body = cv2.erode(al.astype(np.uint8), np.ones((25, 25), np.uint8)) > 0; ring = (cv2.dilate(al.astype(np.uint8), np.ones((401, 401), np.uint8)) > 0) & ~(cv2.dilate(al.astype(np.uint8), np.ones((41, 41), np.uint8)) > 0)
        r = []
        for im in (A2, b): g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY); e = np.abs(lap(g)); r += [float(e[body].mean()), float(e[ring].mean())]
        rows.append((i, *r))
    if i == 48: cv2.imwrite(still, fr, [cv2.IMWRITE_JPEG_QUALITY, 93]); cv2.imwrite(still[:-4] + "_face.jpg", np.hstack([L[250:900, 200:880], R_[250:900, 200:880]]), [cv2.IMWRITE_JPEG_QUALITY, 93])
vw.stdin.close(); vw.wait()
print("fine detail (mean Laplacian, 4K pixels): frame | 1080p x2: him, scene beside him | 4K: him, scene beside him")
for r in rows: print(f"  {r[0]:3d} | {r[1]:.2f}, {r[2]:.2f} (him/scene {r[1] / r[2]:.2f}) | {r[3]:.2f}, {r[4]:.2f} (him/scene {r[3] / r[4]:.2f})")
