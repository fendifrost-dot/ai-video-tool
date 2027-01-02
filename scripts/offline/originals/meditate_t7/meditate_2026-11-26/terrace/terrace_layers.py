"""The terrace still cut into its layers, the Hyenas / showroom way, $0 and deterministic. 28 Nov 2026.
usage: terrace_layers.py <still.jpg> <clean_far.jpg> <guide.jpg> <out_dir> [--frames 192]
  near.png     everything that is terrace or stands on it (floor, railing, stupas, monks, monastery, flags), white.
               Its outline is SNAPPED TO THE STILL by GrabCut: sure areas from the guide picture, a band 14 px either
               side of the guide's outline left for GrabCut to decide from the still's own colours
  stand.png    of that, what STANDS on the floor (the guide's near area that is not floor-like by the floor plane)
  plate/p_####.jpg   the still per frame: prayer flags flutter by a fixed wave (2 px, 1.6 Hz, travelling along x)
  far/c_####.jpg     the clean still per frame: the sky's cloud drifts 14 px over the clip behind a fixed ridge line
  sheet.jpg    the near layer and the standing layer over grey, to look at before building"""
import sys, os, numpy as np, cv2
still_p, clean_p, guide_p, out = sys.argv[1:5]; N = int(sys.argv[sys.argv.index("--frames") + 1]) if "--frames" in sys.argv else 192
for d in ("plate", "far"): os.makedirs(os.path.join(out, d), exist_ok=True)
S = cv2.imread(still_p); C = cv2.imread(clean_p); G = cv2.resize(cv2.imread(guide_p, cv2.IMREAD_GRAYSCALE), (S.shape[1], S.shape[0]), interpolation=cv2.INTER_LANCZOS4); PH, PW = S.shape[:2]
# ---- near: GrabCut on the still, seeded by the guide
g0 = (G > 14).astype(np.uint8); k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (29, 29)); sure_fg = cv2.erode(g0, k); sure_bg = cv2.erode(1 - g0, k)
hsv = cv2.cvtColor(S, cv2.COLOR_BGR2HSV); flag = ((hsv[..., 1] > 115) & (hsv[..., 2] > 90) & (g0 == 0)).astype(np.uint8); flag[:int(0.35 * PH)] = 0; flag[int(0.62 * PH):] = 0
y0, y1 = int(0.18 * PH), int(0.72 * PH); sc = 0.5; s2 = cv2.resize(S[y0:y1], None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA)
gm = np.full(s2.shape[:2], cv2.GC_PR_BGD, np.uint8); r = lambda m: cv2.resize(m[y0:y1], (s2.shape[1], s2.shape[0]), interpolation=cv2.INTER_NEAREST)
gm[r(g0) > 0] = cv2.GC_PR_FGD; gm[r(sure_fg) > 0] = cv2.GC_FGD; gm[r(sure_bg) > 0] = cv2.GC_BGD
cv2.grabCut(s2, gm, None, np.zeros((1, 65)), np.zeros((1, 65)), 3, cv2.GC_INIT_WITH_MASK); fg = ((gm == cv2.GC_FGD) | (gm == cv2.GC_PR_FGD)).astype(np.uint8)
near = g0.copy(); near[y0:y1] = cv2.resize(fg, (PW, y1 - y0), interpolation=cv2.INTER_NEAREST); near = cv2.morphologyEx(near, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)); near[y1:] = 1; near |= cv2.dilate(flag, np.ones((3, 3), np.uint8))
moved = float((near != g0).mean()) * 100; print(f"near layer: {near.mean() * 100:.1f} % of the picture; GrabCut moved the guide's outline on {moved:.2f} % of the pixels; prayer-flag pixels kept {int(flag.sum())}")
# ---- standing vs floor: TRACED BY EYE on the still's pixel grid (1536 x 2752), the Hyenas way; no generated depth decides it.
# The floor is everything of the near layer under this line: the left railing's foot, the far railing's foot, the
# monastery's foot. Whatever of the near layer is above the line stands on the terrace's edge.
FOOT = np.array([(0, 2000), (446, 1596), (1375, 1596), (1536, 1857)], np.float32)
foot_row = np.interp(np.arange(PW), FOOT[:, 0], FOOT[:, 1]); below = np.arange(PH)[:, None] >= foot_row[None, :]
stand = ((near > 0) & ~below).astype(np.uint8); front = np.zeros_like(stand)
# the monks who sit on the floor in front of that line (left, and right at the frame edge): boxes traced by eye, cut by
# GrabCut from the still, sure areas = robe colours (maroon, saffron)
for (bx0, by0, bx1, by1) in ((80, 1420, 480, 1890), (1270, 1410, 1536, 1900)):
    roi = S[by0:by1, bx0:bx1]; h_ = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV); robe = (((h_[..., 0] < 22) | (h_[..., 0] > 165)) & (h_[..., 1] > 95) & (h_[..., 2] > 40)).astype(np.uint8)
    robe = cv2.morphologyEx(robe, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)); n_, lab_, st_, _ = cv2.connectedComponentsWithStats(robe); big = np.isin(lab_, [k_ for k_ in range(1, n_) if st_[k_, 4] > 1500]).astype(np.uint8)
    if big.sum() == 0: continue
    m_ = np.full(roi.shape[:2], cv2.GC_BGD, np.uint8); m_[cv2.dilate(big, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61))) > 0] = cv2.GC_PR_BGD; m_[cv2.dilate(big, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))) > 0] = cv2.GC_PR_FGD; m_[cv2.erode(big, np.ones((7, 7), np.uint8)) > 0] = cv2.GC_FGD
    cv2.grabCut(roi, m_, None, np.zeros((1, 65)), np.zeros((1, 65)), 3, cv2.GC_INIT_WITH_MASK); fgm = ((m_ == cv2.GC_FGD) | (m_ == cv2.GC_PR_FGD)).astype(np.uint8); fgm = cv2.morphologyEx(fgm, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    stand[by0:by1, bx0:bx1] |= fgm & (near[by0:by1, bx0:bx1] > 0); front[by0:by1, bx0:bx1] |= fgm & (near[by0:by1, bx0:bx1] > 0)
print(f"floor {((near > 0) & (stand == 0)).mean() * 100:.1f} %, standing {stand.mean() * 100:.1f} %")
cv2.imwrite(os.path.join(out, "front.png"), front * 255); np.save(os.path.join(out, "foot_row.npy"), foot_row)      # terrace_set.py: a wall above a seated monk stands on the LINE, not on the monk's floor
cv2.imwrite(os.path.join(out, "near.png"), near * 255); cv2.imwrite(os.path.join(out, "stand.png"), stand * 255); cv2.imwrite(os.path.join(out, "flag.png"), flag * 255)
grey = np.full_like(S, 128); sh = np.hstack([np.where(near[..., None] > 0, S, grey), np.where(stand[..., None] > 0, S, grey), np.where(near[..., None] > 0, grey, S)]); cv2.imwrite(os.path.join(out, "sheet.jpg"), cv2.resize(sh, None, fx=0.28, fy=0.28, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 88])
if "--masks-only" in sys.argv: sys.exit(0)
# ---- movement by fixed curves
fm = cv2.GaussianBlur(cv2.dilate(flag, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))).astype(np.float32), (0, 0), 3); xx, yy = np.meshgrid(np.arange(PW, dtype=np.float32), np.arange(PH, dtype=np.float32))
ch = cv2.cvtColor(C, cv2.COLOR_BGR2HSV); gc = cv2.cvtColor(C, cv2.COLOR_BGR2GRAY)
sky = np.zeros((PH, PW), np.uint8)                                   # the clean still's sky: from the top down each column until the ridge (a step in brightness or a loss of blue)
gb = cv2.GaussianBlur(gc, (0, 0), 4).astype(np.float32); gy = np.abs(cv2.Sobel(gb, cv2.CV_32F, 0, 1, ksize=3))
for x_ in range(PW):
    col = gy[: int(0.55 * PH), x_]; ridge = np.argmax(col > 5.5) if (col > 5.5).any() else int(0.30 * PH); sky[: max(ridge - 6, 0), x_] = 1
sky = cv2.medianBlur(sky * 255, 31) // 255; skyf = cv2.GaussianBlur(sky.astype(np.float32), (0, 0), 4); print(f"sky area of the clean still {sky.mean() * 100:.1f} % (ridge found per column)")
for i in range(N):
    t = i / 24.0; ph = 2 * np.pi * (1.6 * t - xx / 46.0); A = 2.0 * (0.75 + 0.25 * np.sin(2 * np.pi * 0.23 * t + xx / 300.0))
    mx_ = xx + fm * 0.6 * A * np.cos(ph); my_ = yy + fm * A * np.sin(ph); p = cv2.remap(S, mx_, my_, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    cv2.imwrite(os.path.join(out, "plate", f"p_{i + 1:04d}.jpg"), p, [cv2.IMWRITE_JPEG_QUALITY, 95])
    dx = 14.0 * i / max(N - 1, 1); Msh = np.float32([[1, 0, dx], [0, 1, 0]]); moved_ = cv2.warpAffine(C, Msh, (PW, PH), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    c2 = (C.astype(np.float32) * (1 - skyf[..., None]) + moved_.astype(np.float32) * skyf[..., None]).round().astype(np.uint8); cv2.imwrite(os.path.join(out, "far", f"c_{i + 1:04d}.jpg"), c2, [cv2.IMWRITE_JPEG_QUALITY, 95])
print("wrote", N, "plate frames and", N, "far frames")
