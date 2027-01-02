"""Three frames at the head of the clip keep a patch of his brown jacket cuff where the sweater's cuff should be (the swap's
source leak). Replace only that patch with the same pixels of the first clean frame (frame 4; the arm is still), $0.
The patch = pixels inside his matte, in the wrist band of rows, that are much darker than the clean frame's cream cuff
(plus the bright fleck beside it), dilated 4 px and feathered. Prints what it changed."""
import subprocess, sys, numpy as np, cv2
fg, al, out = sys.argv[1], sys.argv[2], sys.argv[3]; W, H = 1920, 1080; BAD, CLEAN = (1, 2, 3), 4
rd = lambda p, g: np.frombuffer(subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", "gray" if g else "bgr24", "-"],
                                capture_output=True).stdout, np.uint8).reshape((-1, H, W) if g else (-1, H, W, 3)).copy()
F, A = rd(fg, False), rd(al, True)
ref = F[CLEAN].astype(np.int16); refL = cv2.cvtColor(F[CLEAN], cv2.COLOR_BGR2GRAY).astype(np.int16)
for i in BAD:
    L = cv2.cvtColor(F[i], cv2.COLOR_BGR2GRAY).astype(np.int16)
    band = np.zeros((H, W), bool); band[780:1080] = True
    dark = band & (A[i] > 128) & (A[CLEAN] > 128) & (refL - L > 55) & (refL > 150)
    n, lab, st, _ = cv2.connectedComponentsWithStats(dark.astype(np.uint8), 8)
    keep = np.zeros((H, W), np.uint8)
    for k in range(1, n):
        cx = st[k, cv2.CC_STAT_LEFT] + st[k, cv2.CC_STAT_WIDTH] / 2
        print("  frame", i, "component area", int(st[k, cv2.CC_STAT_AREA]), "x", int(st[k, cv2.CC_STAT_LEFT]), int(st[k, cv2.CC_STAT_LEFT] + st[k, cv2.CC_STAT_WIDTH]), "y", int(st[k, cv2.CC_STAT_TOP]), int(st[k, cv2.CC_STAT_TOP] + st[k, cv2.CC_STAT_HEIGHT])) if st[k, cv2.CC_STAT_AREA] >= 150 else None
        if st[k, cv2.CC_STAT_AREA] >= 150 and cx > float(sys.argv[4]): keep[lab == k] = 1
    if keep.sum() == 0: print("frame", i, "nothing found"); continue
    ys, xs = np.nonzero(keep); box = np.zeros((H, W), np.uint8); box[max(0, ys.min() - 6):ys.max() + 45, max(0, xs.min() - 4):xs.max() + 25] = 1
    odd = box.astype(bool) & (A[i] > 128) & (A[CLEAN] > 128) & (L - refL > 45)      # the bright fleck beside the patch only
    m = cv2.dilate((keep.astype(bool) | odd).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    a = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.5)[..., None]
    F[i] = (F[CLEAN] * a + F[i] * (1 - a)).astype(np.uint8)
    print("frame", i, "patch px", int(m.sum()), "box x", int(xs.min()), int(xs.max()), "y", int(ys.min()), int(ys.max()))
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "30", "-i", "-",
                      "-c:v", "libx264", "-crf", "8", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
p.stdin.write(F.tobytes()); p.stdin.close(); p.wait()
