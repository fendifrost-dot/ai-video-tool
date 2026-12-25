"""His head and cap from the ORIGINAL take on every frame of a --base swap put-back, by an explicit mask (he is in profile and the
put-back's own face finder sees 0 faces, so on some frames the cap came from the swap and on others from the take: Fendi, 22 Nov 2026:
"my hat is glitching like crazy"). Head mask per frame = his matte, the top 135 rows of it, minus the take's yellow shirt (the big yellow piece, closed so the
shirt's printed figures go with it; the cap's gold lettering and his gold glasses stay), below the jaw only skin and beard, the piece that holds the cap; 1.5 px feather. Inside it the output IS the take.
usage: head_from_original.py <putback.mp4> <original.mp4> <matte.mp4> <out.mp4> [debug.jpg]"""
import sys, subprocess, numpy as np, cv2
pb, org, al, out = sys.argv[1:5]; W, H = 1920, 1080
rd = lambda p, fmt, ch: np.frombuffer(subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", fmt, "-"], capture_output=True).stdout, np.uint8).reshape((-1, H, W, ch) if ch > 1 else (-1, H, W))
P = rd(pb, "bgr24", 3); O = rd(org, "bgr24", 3); A = rd(al, "gray", 1); n = min(len(P), len(O), len(A))
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "24", "-i", "-", "-c:v", "libx264", "-crf", "10", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
worst = 0; areas = []; tiles = []
for i in range(n):
    M = (A[i] > 128).astype(np.uint8); ys, xs = np.nonzero(M); top = ys.min(); Z = np.zeros((H, W), np.uint8); Z[max(top - 4, 0):top + 135] = 1
    hsv = cv2.cvtColor(O[i], cv2.COLOR_BGR2HSV); yel = ((hsv[..., 0] >= 14) & (hsv[..., 0] <= 38) & (hsv[..., 1] > 60) & (hsv[..., 2] > 110)).astype(np.uint8)
    yel = cv2.morphologyEx(yel, cv2.MORPH_CLOSE, np.ones((17, 17), np.uint8))
    # only the SHIRT is yellow to drop: the big yellow piece(s) reaching below his chin. The cap's gold lettering and his gold glasses stay his.
    ky, laby, sty, _ = cv2.connectedComponentsWithStats(yel, 8); shirt = np.zeros((H, W), np.uint8)
    for q in range(1, ky):
        if sty[q][4] > 2500 or sty[q][1] + sty[q][3] > top + 150: shirt[laby == q] = 1
    yel = cv2.dilate(shirt, np.ones((5, 5), np.uint8))
    hm = cv2.dilate(M, np.ones((3, 3), np.uint8)) & Z & (1 - yel)
    # below his jaw only skin or beard is his: the take's pale shirt collar in shadow (not yellow enough to be caught above) is not
    low = np.zeros((H, W), bool); low[top + 95:] = True
    skin_or_dark = ((hsv[..., 0] <= 25) & (hsv[..., 1] > 35)) | (hsv[..., 2] < 60)
    hm[low & ~skin_or_dark] = 0
    k, lab, st, cen = cv2.connectedComponentsWithStats(hm, 8)
    if k > 1:
        j = min(range(1, k), key=lambda q: st[q][1] if st[q][4] > 400 else 9999); hm = (lab == j).astype(np.uint8)       # the piece that reaches highest: the cap
    hm = cv2.morphologyEx(hm, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))                    # pin-holes in the beard, the brim's green underside
    inv = 1 - hm; k2, lab2, st2, _ = cv2.connectedComponentsWithStats(inv, 4)
    for q in range(1, k2):
        x, y, ww, hh, ar = st2[q]
        if ar < 1500 and x > 0 and y > 0: hm[lab2 == q] = 1
    hm &= Z
    w = cv2.GaussianBlur(hm.astype(np.float32), (0, 0), 1.5)[..., None]; w[hm > 0] = np.maximum(w[hm > 0], 0.999)
    core = cv2.erode(hm, np.ones((5, 5), np.uint8)) > 0
    f = np.clip(O[i].astype(np.float32) * w + P[i].astype(np.float32) * (1 - w), 0, 255).astype(np.uint8); f[core] = O[i][core]
    worst = max(worst, int(np.abs(f[core].astype(int) - O[i][core].astype(int)).max()) if core.any() else 0); areas.append(int(hm.sum())); p.stdin.write(f.tobytes())
    if 9 <= i <= 83 and (i - 9) % 3 == 0:
        cx = int(np.median(xs[ys < top + 60])); b = (slice(max(top - 14, 0), top + 170), slice(cx - 95, cx + 95)); t = cv2.resize(f[b], (190, 184)); e = cv2.resize((hm[b] * 255), (190, 184), interpolation=cv2.INTER_NEAREST)
        t[cv2.Canny(e, 50, 150) > 0] = (0, 255, 0); cv2.putText(t, str(i), (3, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 255, 255), 1); tiles.append(t)
p.stdin.close(); p.wait()
print("frames", n, "| head mask px min %d median %d max %d | max |out-original| inside the head mask's core: %d" % (min(areas[9:84]), int(np.median(areas[9:84])), max(areas[9:84]), worst))
if len(sys.argv) > 5: cv2.imwrite(sys.argv[5], np.vstack([np.hstack(tiles[:13]), np.hstack(tiles[13:25] + [np.zeros_like(tiles[0])] * (13 - len(tiles[13:25])))]))
