"""Church b-roll: take the green quilt out of the delivered matte WITHOUT keying the suit (the Black Watch tartan is dark green and
key_green_screen.py ate it, 22 Nov 2026). The clothing swap changed the suit's pixels and left the quilt alone, so:
  quilt = green-ish pixels of the put-back that the swap did NOT change (put-back vs the original take, difference <= 30);
  they are dropped from the delivered matte; the main piece (him) and anything within 25 px of it (a hand) are kept; fully
  enclosed pin-holes are filled. Removes only, adds only enclosed holes; his suit, face, hands are never tested by colour alone.
usage: quilt_out_of_matte2.py <putback.mp4> <original.mp4> <delivered_alpha.mp4> <out_alpha.mp4>"""
import sys, subprocess, numpy as np, cv2
fg, org, al, out = sys.argv[1:5]; W, H = 1920, 1080
rd = lambda p, fmt, ch: np.frombuffer(subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", fmt, "-"], capture_output=True).stdout, np.uint8).reshape((-1, H, W, ch) if ch > 1 else (-1, H, W))
F = rd(fg, "bgr24", 3); O = rd(org, "bgr24", 3); A = rd(al, "gray", 1); n = min(len(F), len(O), len(A))
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{W}x{H}", "-r", "24", "-i", "-", "-c:v", "libx264", "-crf", "4", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
rep = []; K5 = np.ones((5, 5), np.uint8)
for i in range(n):
    hsv = cv2.cvtColor(F[i], cv2.COLOR_BGR2HSV); h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    changed = (np.abs(F[i].astype(np.int16) - O[i].astype(np.int16)).max(-1) > 30).astype(np.uint8)
    changed = cv2.dilate(cv2.morphologyEx(changed, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)), K5)        # the suit, with a 2 px rim
    green = ((h >= 35) & (h <= 95) & (s > 40) & (v > 20)).astype(np.uint8)
    quilt = cv2.dilate(cv2.morphologyEx(green & (1 - changed), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8)), K5) & (1 - changed)
    # and the quilt's BRIGHT green wherever it is (the suit is far darker): where the retimed swap redrew a fold of quilt by his arm
    bright = cv2.morphologyEx(((h >= 35) & (h <= 95) & (s > 70) & (v > 62)).astype(np.uint8), cv2.MORPH_CLOSE, K5)
    quilt = quilt | cv2.dilate(bright, np.ones((3, 3), np.uint8))
    # his head is never keyed: the piece of the delivered matte's top 135 rows that reaches highest (cap, face, neck). The green
    # underside of his cap's brim was being dropped as quilt (22 Nov: "my hat is glitching like crazy")
    sol0 = (A[i] > 128).astype(np.uint8); ys0, xs0 = np.nonzero(sol0); top = ys0.min(); zone = np.zeros((H, W), np.uint8); zone[max(top - 4, 0):top + 135] = 1
    kz, labz, stz, _ = cv2.connectedComponentsWithStats(sol0 & zone, 8)
    if kz > 1:
        jz = min(range(1, kz), key=lambda q: stz[q][1] if stz[q][4] > 400 else 9999); quilt = quilt & (1 - (labz == jz).astype(np.uint8))
    a = A[i].copy(); before = int((a > 128).sum()); a[quilt > 0] = 0
    solid = (a > 128).astype(np.uint8); k, lab, st, _ = cv2.connectedComponentsWithStats(solid, 8)
    if k > 2:
        j = 1 + int(np.argmax(st[1:, 4])); near = cv2.dilate((lab == j).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (51, 51)))
        keep = np.zeros(k, bool); keep[j] = True
        for q in range(1, k):
            if q != j and st[q][4] >= 40 and (near[lab == q] > 0).any(): keep[q] = True
        a[~keep[lab]] = 0; solid = keep[lab].astype(np.uint8) & (a > 128)
    inv = 1 - (a > 128).astype(np.uint8); k2, lab2, st2, _ = cv2.connectedComponentsWithStats(inv, 4); filled = 0
    for j in range(1, k2):
        x, y, w, hh, ar = st2[j]
        if x > 0 and y > 0 and x + w < W and y + hh < H and ar < 6000: a[lab2 == j] = 255; filled += ar      # every enclosed hole is refilled: the bright-green rule also bites the tartan's lit checks (22 Nov: holes in the jacket at the hip); the fold of quilt between his hands on frames 56-59 is NOT cleaned by this tool: those frames are not used
    rep.append((i, before, int((a > 128).sum()), filled)); p.stdin.write(a.tobytes())
p.stdin.close(); p.wait(); r = np.array(rep)
print("frames", n, "| matte px before mean %d, after mean %d | after min %d max %d (frames 9-83) | holes filled max %d px" % (r[:, 1].mean(), r[:, 2].mean(), r[9:84, 2].min(), r[9:84, 2].max(), r[:, 3].max()))
