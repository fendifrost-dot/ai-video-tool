"""A terrace still cut into its layers for ANY of his cameras (the Hyenas / showroom way), $0, deterministic. 28 Nov 2026.
usage: terrace_layers2.py <cam_cfg.json> <cam> <out_dir> [--plate still_with_feet.jpg] [--clean clean_with_feet.jpg]
                          [--frames 192] [--masks-only]
cam_cfg.json[cam]: still, clean, near_matte (the image model's own matte: terrace and everything on it painted white),
  foot      [[x, y], ...] TRACED BY EYE on the still's pixel grid: the line where the stone floor meets what stands on
            it (railing foot, wall foot). Everything of the near layer below it is floor.
  front     [[x0, y0, x1, y1], ...] boxes traced by eye round monks who sit IN FRONT of that line (cut by GrabCut on
            the robe colours); they stand on their own floor.
  robes     boxes round monks who sit AT the line (added to the near layer the same way)
  near_poly [[[x, y], ...], ...] things the matte missed, traced by eye (the monastery wall on camera 6550)
  flag_rows [y0, y1] rows where prayer flags hang (they flutter)
Writes near.png, stand.png, front.png, foot_row.npy, sheet.jpg, plate/p_####.jpg (flags flutter by a fixed wave),
far/c_####.jpg (the clean still, registered to the still, its sky drifting 14 px over the clip)."""
import sys, os, json, numpy as np, cv2
cfg = json.load(open(sys.argv[1]))[sys.argv[2]]; out = sys.argv[3]; arg = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
N = int(arg("--frames", 192)); B = os.path.dirname(os.path.abspath(sys.argv[1])) + "/"; rp = lambda p: p if p.startswith("/") else B + p
for d in ("plate", "far"): os.makedirs(os.path.join(out, d), exist_ok=True)
S0 = cv2.imread(rp(cfg["still"])); PH, PW = S0.shape[:2]; S = cv2.imread(arg("--plate")) if arg("--plate") else S0
sift = cv2.SIFT_create(8000)
def register(img, ref, mask=None, name=""):
    """img brought onto ref's pixel grid by a similarity fitted on SIFT matches (the image model returns its edits a little zoomed)."""
    if img.shape != ref.shape: img = cv2.resize(img, (ref.shape[1], ref.shape[0]), interpolation=cv2.INTER_LANCZOS4)
    ka, da = sift.detectAndCompute(cv2.cvtColor(ref, cv2.COLOR_BGR2GRAY), None); kb, db = sift.detectAndCompute(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), mask)
    good = [m for m, n in cv2.BFMatcher().knnMatch(db, da, k=2) if m.distance < 0.7 * n.distance]
    if len(good) < 25:
        # too little picture left in the matte to match: slide it instead until its white outline lies on the still's own edges
        # (the image model's edits come back at scale ~0.9887; shifts searched -6..18 px across, -10..40 px down)
        wm = ((img.min(2) > 225) & (img.max(2).astype(int) - img.min(2) < 22)).astype(np.uint8); cn = np.vstack([c[:, 0, :] for c in cv2.findContours(wm, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)[0] if len(c) > 200]).astype(np.float32)[::3]
        cn = cn[(cn[:, 0] > 5) & (cn[:, 0] < ref.shape[1] - 6) & (cn[:, 1] > 5) & (cn[:, 1] < ref.shape[0] - 6)]
        g = cv2.GaussianBlur(cv2.cvtColor(ref, cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 1.5); gm = cv2.magnitude(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)); best = None
        for sc in (0.9887, 1.0):
            for dx in range(-6, 19, 2):
                for dy in range(-10, 41, 2):
                    q = cn * sc + (dx, dy); ok = (q[:, 0] >= 0) & (q[:, 0] < ref.shape[1] - 1) & (q[:, 1] >= 0) & (q[:, 1] < ref.shape[0] - 1); v = gm[q[ok, 1].astype(int), q[ok, 0].astype(int)].mean()
                    if best is None or v > best[0]: best = (v, sc, dx, dy)
        print(f"{name}: only {len(good)} matches; placed by its outline on the still's edges: scale {best[1]}, shift ({best[2]}, {best[3]}), edge strength {best[0]:.1f}")
        return cv2.warpAffine(img, np.float32([[best[1], 0, best[2]], [0, best[1], best[3]]]), (ref.shape[1], ref.shape[0]), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
    pb = np.float32([kb[m.queryIdx].pt for m in good]); pa = np.float32([ka[m.trainIdx].pt for m in good]); M, inl = cv2.estimateAffinePartial2D(pb, pa, ransacReprojThreshold=3)
    res = np.linalg.norm((pb @ M[:, :2].T + M[:, 2]) - pa, axis=1)[inl.ravel() > 0]; print(f"{name}: {int(inl.sum())} of {len(good)} matches, scale {np.hypot(M[0, 0], M[0, 1]):.4f}, shift ({M[0, 2]:.1f}, {M[1, 2]:.1f}), residual median {np.median(res):.2f} px")
    return cv2.warpAffine(img, M, (ref.shape[1], ref.shape[0]), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
def robe_cut(box):
    bx0, by0, bx1, by1 = box; roi = S0[by0:by1, bx0:bx1]; h_ = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV); robe = (((h_[..., 0] < 7) | (h_[..., 0] > 168)) & (h_[..., 1] > 105) & (h_[..., 2] > 35) & (h_[..., 2] < 190)).astype(np.uint8)      # maroon only: the railing's orange-brown wood (hue 8-20) is not a robe
    robe = cv2.morphologyEx(robe, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)); n_, lab_, st_, _ = cv2.connectedComponentsWithStats(robe); big = np.isin(lab_, [k for k in range(1, n_) if st_[k, 4] > 900]).astype(np.uint8); full = np.zeros((PH, PW), np.uint8)
    if big.sum() == 0: return full
    m_ = np.full(roi.shape[:2], cv2.GC_BGD, np.uint8); m_[cv2.dilate(big, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61))) > 0] = cv2.GC_PR_BGD; m_[cv2.dilate(big, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))) > 0] = cv2.GC_PR_FGD; m_[cv2.erode(big, np.ones((7, 7), np.uint8)) > 0] = cv2.GC_FGD
    cv2.grabCut(roi, m_, None, np.zeros((1, 65)), np.zeros((1, 65)), 3, cv2.GC_INIT_WITH_MASK); fg = ((m_ == cv2.GC_FGD) | (m_ == cv2.GC_PR_FGD)).astype(np.uint8); full[by0:by1, bx0:bx1] = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)); return full
# ---- near: the matte's white, the floor under the traced line, the traced polygons, the monks
m0 = cv2.imread(rp(cfg["near_matte"])); w0 = ((m0.min(2) > 225) & (m0.max(2).astype(int) - m0.min(2) < 22)).astype(np.uint8)
mw = register(m0, S0, (1 - cv2.dilate(cv2.resize(w0, (PW, PH)) if w0.shape != (PH, PW) else w0, np.ones((15, 15), np.uint8))) * 255, "near matte"); pk_ = int(np.argmax(np.bincount(m0.min(2).ravel(), minlength=256)[200:]) + 200)                    # the paint's own level (each matte comes back a little different: 233 to 255)
mn_ = mw.min(2).astype(np.float32); flat = cv2.dilate((np.abs(mn_ - cv2.blur(mn_, (3, 3))) < 2.5).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0                    # paint is flat; snow, cloud and whitewash have grain
white = ((mn_ > cfg.get("white_min", pk_ - 18)) & (mw.max(2).astype(int) - mw.min(2) < cfg.get("white_spread", 12)) & flat).astype(np.uint8)        # white_min: camera 6548's matte came back with its railing in light grey (226-240) on a washed-out picture; white = cv2.morphologyEx(white, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8)); white = cv2.morphologyEx(white, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))      # paint is flat 255; real snow, cloud and whitewash are not
FOOT = np.array(cfg["foot"], np.float32); foot_row = np.interp(np.arange(PW), FOOT[:, 0], FOOT[:, 1]); below = np.arange(PH)[:, None] >= foot_row[None, :]
# the matte's white counts only where it touches the terrace: within 30 px above the line or joined to such white (a bright cloud or snow is not terrace)
seed = white & (np.arange(PH)[:, None] >= foot_row[None, :] - 30); n_, lab_ = cv2.connectedComponents(white); keep_ids = np.unique(lab_[seed > 0]); white = (np.isin(lab_, keep_ids[keep_ids > 0])).astype(np.uint8)
if cfg.get("matte_erode", 0): white = cv2.erode(white, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * cfg["matte_erode"] + 1,) * 2))
hsv0 = cv2.cvtColor(S0, cv2.COLOR_BGR2HSV)
if cfg.get("sky_above"): white[(np.arange(PH)[:, None] < cfg["sky_above"]) & (hsv0[..., 2] > 185) & (hsv0[..., 1] < 50)] = 0          # snow or cloud above the railing is not terrace
for poly in cfg.get("not_near", []): cv2.fillPoly(white, [np.int32(poly)], 0)
near = (white > 0) | below
for poly in cfg.get("near_poly", []): pm = np.zeros((PH, PW), np.uint8); cv2.fillPoly(pm, [np.int32(poly)], 1); near |= pm > 0
front = np.zeros((PH, PW), np.uint8)
for box in cfg.get("front", []): front |= cv2.dilate(robe_cut(box), np.ones((7, 7), np.uint8))
for poly in cfg.get("front_poly", []):
    # a monk traced by eye (a little inside his outline); his edge is then left to GrabCut within 12 px of the trace
    pm = np.zeros((PH, PW), np.uint8); cv2.fillPoly(pm, [np.int32(poly)], 1); x0_, y0_, w_, h_ = cv2.boundingRect(np.int32(poly)); x0_, y0_, x1_, y1_ = max(x0_ - 30, 0), max(y0_ - 30, 0), min(x0_ + w_ + 30, PW), min(y0_ + h_ + 30, PH)
    roi = S0[y0_:y1_, x0_:x1_]; pr = pm[y0_:y1_, x0_:x1_]; gm_ = np.full(roi.shape[:2], cv2.GC_BGD, np.uint8); gm_[cv2.dilate(pr, np.ones((61, 61), np.uint8)) > 0] = cv2.GC_PR_BGD; gm_[cv2.dilate(pr, np.ones((21, 21), np.uint8)) > 0] = cv2.GC_PR_FGD; gm_[cv2.erode(pr, np.ones((15, 15), np.uint8)) > 0] = cv2.GC_FGD      # the trace runs up to ~25 px inside his outline (a nose, a fold)
    cv2.grabCut(roi, gm_, None, np.zeros((1, 65)), np.zeros((1, 65)), 5, cv2.GC_INIT_WITH_MASK); fg_ = ((gm_ == cv2.GC_FGD) | (gm_ == cv2.GC_PR_FGD)).astype(np.uint8); fg_ = cv2.morphologyEx(fg_, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)); front[y0_:y1_, x0_:x1_] |= fg_ | pr                        # everything inside the trace is him; GrabCut only adds the rim outside it
for box in cfg.get("robes", []): near |= robe_cut(box) > 0
near |= front > 0; near = cv2.morphologyEx(near.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)); near[below] = 1
stand = ((near > 0) & ~below).astype(np.uint8) | front; front &= near
hsv = cv2.cvtColor(S0, cv2.COLOR_BGR2HSV); fr0, fr1 = cfg.get("flag_rows", [0, 0]); flag = ((hsv[..., 1] > 115) & (hsv[..., 2] > 90)).astype(np.uint8); flag[:fr0] = 0; flag[fr1:] = 0; flag[front > 0] = 0
flag = cv2.morphologyEx(flag, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
for box in cfg.get("robes", []) + cfg.get("front", []): flag[box[1]:box[3], box[0]:box[2]] = 0          # a saffron robe is not a flag
if cfg.get("bake"):
    # Racks that stand AGAINST a railing (cameras 6548, 6549, 6550) are at the railing's own distance, so they need no
    # card: the image model's edit is laid into the still inside a box traced round each rack (feathered 16 px, never
    # over a monk who sits in front), and what of the rack rises against the far view joins the standing layer:
    # where the edit differs from the still by more than 40 levels, or where the model's own matte of the rack is white.
    bk = cfg["bake"]; E = register(cv2.imread(rp(bk["edit"])), S0, None, "weapons edit"); Mt = register(cv2.imread(rp(bk["matte"])), E, None, "weapons matte") if bk.get("matte") else None
    dif = np.abs(cv2.GaussianBlur(S0.astype(np.float32), (0, 0), 2) - cv2.GaussianBlur(E.astype(np.float32), (0, 0), 2)).max(2); zm = np.zeros((PH, PW), np.uint8)
    for (zx0, zy0, zx1, zy1) in bk["zones"]: zm[zy0:zy1, zx0:zx1] = 1
    add = (dif > 40) & (zm > 0)
    if Mt is not None: add |= (Mt.min(2) > 236) & (Mt.max(2).astype(int) - Mt.min(2) < 12) & (zm > 0) & (dif > 14)
    add = cv2.morphologyEx(add.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)); n_, lab_, st_, _ = cv2.connectedComponentsWithStats(add); add = np.isin(lab_, [k for k in range(1, n_) if st_[k, 4] > 150]).astype(np.uint8); add[front > 0] = 0
    feather = cv2.GaussianBlur(cv2.erode(zm, np.ones((33, 33), np.uint8)).astype(np.float32), (0, 0), 8); feather = np.maximum(feather, cv2.GaussianBlur(add.astype(np.float32), (0, 0), 1.0) * (zm > 0)); feather[front > 0] = 0
    S0 = (S0.astype(np.float32) * (1 - feather[..., None]) + E.astype(np.float32) * feather[..., None]).round().astype(np.uint8); cv2.imwrite(os.path.join(out, "plate_weapons.jpg"), S0, [cv2.IMWRITE_JPEG_QUALITY, 97])
    if not arg("--plate"): S = S0
    newly = (add > 0) & (near == 0); near |= add; stand |= (add & ~below.astype(np.uint8)); print(f"racks laid into the still: {int(zm.sum())} px of boxes; joined to the standing layer against the far view: {int(newly.sum())} px")
print(f"near {near.mean() * 100:.1f} % of the picture (matte white {white.mean() * 100:.1f} %); floor {((near > 0) & (stand == 0)).mean() * 100:.1f} %, standing {stand.mean() * 100:.1f} %, sitting in front of the line {front.mean() * 100:.1f} %; flag pixels {int(flag.sum())}")
if cfg.get("final_plate"):
    # camera 6549: the robe at the frame's edge is taken out altogether (it broke apart in the move and frames nothing):
    # the still becomes the image model's picture with it removed (racks already in it); nothing sits in front any more
    S0 = register(cv2.imread(rp(cfg["final_plate"])), S0, None, "final plate"); front[:] = 0; stand = ((near > 0) & ~below).astype(np.uint8); cv2.imwrite(os.path.join(out, "plate_weapons.jpg"), S0, [cv2.IMWRITE_JPEG_QUALITY, 97])
    if not arg("--plate"): S = S0
    for f_ in ("plate_behind.jpg", "behind.png", "front_labels.npy"):
        if os.path.exists(os.path.join(out, f_)): os.remove(os.path.join(out, f_))
nl_, fl_ = cv2.connectedComponents(front); np.save(os.path.join(out, "front_labels.npy"), fl_.astype(np.uint8))          # one monk = one upright sheet at ONE distance (terrace_set2.py)
cv2.imwrite(os.path.join(out, "near.png"), near * 255); cv2.imwrite(os.path.join(out, "stand.png"), stand * 255); cv2.imwrite(os.path.join(out, "front.png"), front * 255); cv2.imwrite(os.path.join(out, "flag.png"), flag * 255); np.save(os.path.join(out, "foot_row.npy"), foot_row)
# what is BEHIND a monk who sits in front of the line (the railing, the floor) is not in the still: it is carried in from
# round him (inpainting, 28 Nov) so that a moving camera finds railing there and not the far view. terrace_set2.py lays it
# as a second sheet at the line's distance, just behind the first.
hole = cv2.dilate(front, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (33, 33))) if front.any() else front
if hole.any():
    if cfg.get("behind"):                                             # the image model's own picture of the place with those monks taken out (28 Nov): real railing behind them, not a smear
        filled = register(cv2.imread(rp(cfg["behind"])), S0, (1 - hole) * 255, "monks removed")
    else:
        sc_ = 0.5; small = cv2.resize(S0, None, fx=sc_, fy=sc_, interpolation=cv2.INTER_AREA); hs = cv2.resize(hole, (small.shape[1], small.shape[0]), interpolation=cv2.INTER_NEAREST); filled = cv2.resize(cv2.inpaint(small, hs, 5, cv2.INPAINT_TELEA), (PW, PH), interpolation=cv2.INTER_CUBIC)
    hole = cv2.dilate(hole, np.ones((15, 15), np.uint8)); hf_ = cv2.GaussianBlur(hole.astype(np.float32), (0, 0), 3)[..., None]; filled = (S0 * (1 - hf_) + filled * hf_).round().astype(np.uint8)
    behind = np.where(hole[..., None] > 0, filled, S0); cv2.imwrite(os.path.join(out, "plate_behind.jpg"), behind, [cv2.IMWRITE_JPEG_QUALITY, 95]); cv2.imwrite(os.path.join(out, "behind.png"), cv2.dilate(hole, np.ones((9, 9), np.uint8)) * 255)
grey = np.full_like(S0, 128); ln = S0.copy(); cv2.polylines(ln, [np.int32(FOOT)], False, (0, 255, 0), 3)
sh = np.hstack([np.where(near[..., None] > 0, S0, grey), np.where(stand[..., None] > 0, S0, grey), np.where(front[..., None] > 0, S0, grey), ln]); cv2.imwrite(os.path.join(out, "sheet.jpg"), cv2.resize(sh, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 88])
if "--masks-only" in sys.argv: sys.exit(0)
# ---- the clean still on the still's grid; movement by fixed curves
C = register(cv2.imread(arg("--clean")) if arg("--clean") else cv2.imread(rp(cfg["clean"])), S0, None, "clean still") if not arg("--clean") else cv2.imread(arg("--clean"))
cv2.imwrite(os.path.join(out, "clean_registered.jpg"), C, [cv2.IMWRITE_JPEG_QUALITY, 96])
fm = cv2.GaussianBlur(cv2.dilate(flag, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))).astype(np.float32), (0, 0), 3); xx, yy = np.meshgrid(np.arange(PW, dtype=np.float32), np.arange(PH, dtype=np.float32))
gc = cv2.cvtColor(C, cv2.COLOR_BGR2GRAY); sky = np.zeros((PH, PW), np.uint8); gb = cv2.GaussianBlur(gc, (0, 0), 4).astype(np.float32); gy = np.abs(cv2.Sobel(gb, cv2.CV_32F, 0, 1, ksize=3)); top_lim = int(min(foot_row.min(), 0.6 * PH))
for x_ in range(PW):
    col = gy[:top_lim, x_]; ridge = np.argmax(col > 5.5) if (col > 5.5).any() else int(0.5 * top_lim); sky[: max(ridge - 6, 0), x_] = 1
sky = cv2.medianBlur(sky * 255, 31) // 255; skyf = cv2.GaussianBlur(sky.astype(np.float32), (0, 0), 4); print(f"sky area of the clean still {sky.mean() * 100:.1f} %")
for i in range(N):
    t = i / 24.0; ph = 2 * np.pi * (1.6 * t - xx / 46.0); A = 2.0 * (0.75 + 0.25 * np.sin(2 * np.pi * 0.23 * t + xx / 300.0))
    p = cv2.remap(S, xx + fm * 0.6 * A * np.cos(ph), yy + fm * A * np.sin(ph), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); cv2.imwrite(os.path.join(out, "plate", f"p_{i + 1:04d}.jpg"), p, [cv2.IMWRITE_JPEG_QUALITY, 95])
    moved_ = cv2.warpAffine(C, np.float32([[1, 0, 14.0 * i / max(N - 1, 1)], [0, 1, 0]]), (PW, PH), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    cv2.imwrite(os.path.join(out, "far", f"c_{i + 1:04d}.jpg"), (C.astype(np.float32) * (1 - skyf[..., None]) + moved_.astype(np.float32) * skyf[..., None]).round().astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 95])
print("wrote", N, "plate frames and", N, "far frames")
