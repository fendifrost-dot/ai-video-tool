"""Close-up before | after of one spot that follows his head, from two finished 4K clips. $0. 29 Nov 2026.
usage: closeup_pair.py <fg4k dir (alpha: where his head is)> <out.mp4> <out_still.jpg> <N> <dx> <dy> <w> <h> <zoom> <label=clip.mp4> <label=clip.mp4>
The window's top-left corner is (head centre x + dx, head top + dy) of each frame; both clips are cropped the same.
Prints, inside the window: mean and biggest per-pixel difference between the two clips, and the frame-to-frame change
of each (2 px blur) so a fix that adds flicker shows."""
import sys, os, subprocess, numpy as np, cv2
fg, out, still, N, dx, dy, w, h, z = sys.argv[1], sys.argv[2], sys.argv[3], *[int(a) for a in sys.argv[4:10]]; clips = [a.split("=", 1) for a in sys.argv[10:12]]
def rd(p):
    pr = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
    while len(b := pr.stdout.read(2160 * 3840 * 3)) == 2160 * 3840 * 3: yield np.frombuffer(b, np.uint8).reshape(3840, 2160, 3)
PW, PH = w * z, h * z; PW += PW % 2; PH += PH % 2
vw = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{PW * 2}x{PH + 44}", "-r", "24", "-i", "-", "-c:v", "libx264", "-crf", "14", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
prev = [None, None]; ch = [[], []]; diff = []; i = 0; pos = None
for fa, fb in zip(rd(clips[0][1]), rd(clips[1][1])):
    i += 1
    if i > N: break
    al = cv2.imread(os.path.join(fg, "f_%04d.png" % i), cv2.IMREAD_UNCHANGED)[..., 3] > 32768; ys, xs = np.nonzero(al); top = int(ys.min()); cx = int(xs[ys < top + 300].mean())
    pos = (cx + dx, top + dy) if pos is None else (0.7 * pos[0] + 0.3 * (cx + dx), 0.7 * pos[1] + 0.3 * (top + dy)); x0, y0 = int(round(pos[0])), int(round(pos[1]))
    bar = np.zeros((44, PW * 2, 3), np.uint8); ps = []
    for k, f in enumerate((fa, fb)):
        c = f[y0:y0 + h, x0:x0 + w]; g = cv2.GaussianBlur(cv2.cvtColor(c, cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 2.0)
        if prev[k] is not None: ch[k].append(float(np.abs(g - prev[k]).mean()))
        prev[k] = g; ps.append(cv2.resize(c, (PW, PH), interpolation=cv2.INTER_CUBIC)); cv2.putText(bar, clips[k][0], (PW * k + 12, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
    d = np.abs(fa[y0:y0 + h, x0:x0 + w].astype(np.int16) - fb[y0:y0 + h, x0:x0 + w]); diff.append((float(d.mean()), int(d.max())))
    fr = np.vstack([bar, np.hstack(ps)]); vw.stdin.write(fr.tobytes())
    if i == 40: cv2.imwrite(still, fr, [cv2.IMWRITE_JPEG_QUALITY, 94])
vw.stdin.close(); vw.wait(); d = np.array(diff)
print(f"window {w}x{h} px at x{z}: the two clips differ by mean {d[:, 0].mean():.2f}, biggest {int(d[:, 1].max())} levels; frame-to-frame change {clips[0][0]} {np.mean(ch[0]):.2f}, {clips[1][0]} {np.mean(ch[1]):.2f}")
