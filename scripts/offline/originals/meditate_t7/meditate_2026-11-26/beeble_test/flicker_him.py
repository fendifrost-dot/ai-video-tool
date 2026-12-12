"""TEST T3: does a relit version add flicker ON HIM? $0. 29 Nov 2026.
usage: flicker_him.py <fg4k dir (its alpha says where he is)> <N> <label=clip.mp4> ...
Per clip, on the finished 4K picture blurred 2 px (so grain is out of it): the frame-to-frame change, in levels of 255,
median over his body (card alpha > 50 %, eroded 25 px) and over his head (the top 16 % of his height), averaged over
the frames; and the biggest one-frame jump of his mean level. All clips are measured the same way in one run, so the
numbers compare with each other (not with numbers from another script)."""
import sys, os, subprocess, numpy as np, cv2
fg, N = sys.argv[1], int(sys.argv[2]); clips = [a.split("=", 1) for a in sys.argv[3:]]
def rd(p):
    pr = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", "gray", "-"], stdout=subprocess.PIPE)
    while len(b := pr.stdout.read(2160 * 3840)) == 2160 * 3840: yield np.frombuffer(b, np.uint8).reshape(3840, 2160)
masks = []
for i in range(1, N + 1):
    al = cv2.imread(os.path.join(fg, "f_%04d.png" % i), cv2.IMREAD_UNCHANGED)[..., 3] > 32768; masks.append(cv2.erode(al.astype(np.uint8), np.ones((25, 25), np.uint8)) > 0)
for lab, p in clips:
    prev = None; body, head, lev = [], [], []
    for i, f in enumerate(rd(p)):
        if i >= N: break
        g = cv2.GaussianBlur(f.astype(np.float32), (0, 0), 2.0); m = masks[i]; lev.append(float(g[m].mean()))
        if prev is not None:
            mm = m & masks[i - 1]; ys = np.nonzero(mm.any(1))[0]; cut = ys[0] + int(0.16 * (ys[-1] - ys[0])); d = np.abs(g - prev)
            hm = mm.copy(); hm[cut:] = False; body.append(float(np.median(d[mm]))); head.append(float(np.median(d[hm])))
        prev = g
    print(f"{lab}: frame-to-frame change body {np.mean(body):.2f}, head {np.mean(head):.2f}; biggest one-frame jump of his mean level {np.abs(np.diff(lev)).max():.2f}; his mean level {np.mean(lev):.1f}")
