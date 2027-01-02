"""Church b-roll: take the green quilt out of the delivered matte WITHOUT keying the suit (the Black Watch tartan is dark green;
key_green_screen.py ate it, 22 Nov 2026). The quilt is BRIGHT green, the suit dark: per frame, matte pixels that are quilt-green
(hue 35-95, saturation > 70, value > 62; left of his torso also the quilt's dark folds: saturation > 55, value > 26) are dropped, the largest piece (him) is kept, enclosed pin-holes are filled.
Removes only; adds only fully enclosed holes. usage: quilt_out_of_matte.py <fg.mp4> <delivered_alpha.mp4> <out_alpha.mp4>"""
import sys, subprocess, numpy as np, cv2
fg, al, out = sys.argv[1:4]; W, H = 1920, 1080
rd = lambda p, fmt, ch: np.frombuffer(subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", fmt, "-"], capture_output=True).stdout, np.uint8).reshape((-1, H, W, ch) if ch > 1 else (-1, H, W))
F = rd(fg, "bgr24", 3); A = rd(al, "gray", 1).copy(); n = min(len(F), len(A))
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{W}x{H}", "-r", "24", "-i", "-", "-c:v", "libx264", "-crf", "4", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
# his centre column per frame: the median of the delivered matte's top quarter on the frames where the matte is him alone
# (area within 15 % of the median area); on the frames where the quilt came with him, carried over from the clean frames
area = np.array([(A[i] > 128).sum() for i in range(n)]); med = np.median(area); raw = []
for i in range(n):
    ys, xs = np.nonzero(A[i] > 128); raw.append(np.median(xs[ys < np.percentile(ys, 25)]))
good = np.nonzero(area < 1.15 * med)[0]; CX = np.interp(np.arange(n), good, np.array(raw)[good])
print("quilt came with him on frames", [int(i) for i in range(n) if i not in set(good.tolist())])
rep = []
for i in range(n):
    hsv = cv2.cvtColor(F[i], cv2.COLOR_BGR2HSV); h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    quilt = ((h >= 35) & (h <= 95) & (s > 70) & (v > 62))
    # left of his torso (the quilt's side) its shadowed folds are darker: a looser rule there. His centre column = the median of the
    # delivered matte's top quarter (head and shoulders), where the quilt never is.
    cx = int(CX[i])
    left = np.zeros((H, W), bool); left[:, :max(cx - 70, 0)] = True
    quilt = (quilt | (left & (h >= 35) & (h <= 95) & (s > 55) & (v > 26))).astype(np.uint8)
    quilt = cv2.morphologyEx(quilt, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))            # the quilt's stitch lines and folds
    quilt = cv2.dilate(quilt, np.ones((5, 5), np.uint8))                                   # its soft edge in the matte
    a = A[i].copy(); before = int((a > 128).sum()); a[quilt > 0] = 0
    # thin dark strands of quilt left hanging from his hand: on the quilt's side, what a 9 px opening removes goes, unless it is skin
    sol = (a > 128).astype(np.uint8); thin = sol & (1 - cv2.morphologyEx(sol, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))))
    skin = (h <= 25) & (s > 35) & (v > 70)
    a[(thin > 0) & left & ~skin] = 0
    solid = (a > 128).astype(np.uint8); k, lab, st, _ = cv2.connectedComponentsWithStats(solid, 8)
    if k > 1:
        j = 1 + int(np.argmax(st[1:, 4])); a[(lab != j)] = 0; solid = (lab == j).astype(np.uint8)
    inv = 1 - solid; k2, lab2, st2, _ = cv2.connectedComponentsWithStats(inv, 4); filled = 0
    for j in range(1, k2):
        x, y, w, hh, ar = st2[j]
        if x > 0 and y > 0 and x + w < W and y + hh < H and ar < 6000: a[lab2 == j] = 255; filled += ar
    rep.append((i, before, int((a > 128).sum()), filled)); p.stdin.write(a.tobytes())
p.stdin.close(); p.wait()
r = np.array(rep); print("frames", n, "| matte px before mean %d, after mean %d | most removed on frame %d (%d px) | holes filled max %d px" % (r[:, 1].mean(), r[:, 2].mean(), r[np.argmax(r[:, 1] - r[:, 2]), 0], (r[:, 1] - r[:, 2]).max(), r[:, 3].max()))
