"""The weapon racks cut out of the image model's edit and brought onto the ORIGINAL still's pixel grid, $0. 28 Nov 2026.
usage: weapons_cut.py <original still.jpg> <edit with racks.jpg> <placeholder _paint.png> <out_dir> [--foot 1686]
The edit is a redraw (every pixel differs a little, and it came back slightly zoomed): it is registered to the
original by a similarity fitted on SIFT matches, then ONLY the racks are taken from it:
  racks_rgba.png   the racks above their foot row, straight alpha, full frame: a card at the racks' distance in the set
  plate_weapons.jpg  the original still + what of the racks lies ON the floor (the sled feet below the foot row) + the
                   racks' shadow on the stone (the edit's floor darker than the original's, as a soft multiply)
  sheet.jpg        racks over grey | the new plate | the shadow multiply, to look at before building
Nothing else of the edit is used: monks, railing, stupas, monastery, mountains stay the approved still's."""
import sys, os, numpy as np, cv2
orig_p, edit_p, paint_p, out = sys.argv[1:5]; FOOT = int(sys.argv[sys.argv.index("--foot") + 1]) if "--foot" in sys.argv else 1686
os.makedirs(out, exist_ok=True); A = cv2.imread(orig_p); B0 = cv2.imread(edit_p); PH, PW = A.shape[:2]; paint = cv2.imread(paint_p, cv2.IMREAD_GRAYSCALE) > 127
if B0.shape != A.shape: B0 = cv2.resize(B0, (PW, PH), interpolation=cv2.INTER_LANCZOS4)
ga, gb = cv2.cvtColor(A, cv2.COLOR_BGR2GRAY), cv2.cvtColor(B0, cv2.COLOR_BGR2GRAY); sift = cv2.SIFT_create(8000); ka, da = sift.detectAndCompute(ga, (~cv2.dilate(paint.astype(np.uint8), np.ones((41, 41), np.uint8)).astype(bool)).astype(np.uint8) * 255); kb, db = sift.detectAndCompute(gb, None)
good = [m for m, n in cv2.BFMatcher().knnMatch(db, da, k=2) if m.distance < 0.7 * n.distance]; pb = np.float32([kb[m.queryIdx].pt for m in good]); pa = np.float32([ka[m.trainIdx].pt for m in good])
M, inl = cv2.estimateAffinePartial2D(pb, pa, ransacReprojThreshold=3); res = np.linalg.norm((pb @ M[:, :2].T + M[:, 2]) - pa, axis=1)[inl.ravel() > 0]
print(f"registration: {int(inl.sum())} of {len(good)} matches, scale {np.hypot(M[0, 0], M[0, 1]):.4f}, shift ({M[0, 2]:.1f}, {M[1, 2]:.1f}) px, residual median {np.median(res):.2f} px, 90th {np.percentile(res, 90):.2f} px")
B = cv2.warpAffine(B0, M, (PW, PH), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
# ---- the racks: GrabCut on the registered edit, seeded by where it differs from the original inside the placeholder's zone
bl = lambda im, s: cv2.GaussianBlur(im.astype(np.float32), (0, 0), s); d = np.abs(bl(A, 2.0) - bl(B, 2.0)).max(2)
zone = cv2.dilate(paint.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (131, 131))) > 0
if "--zone-x" in sys.argv: zx0, zx1 = map(int, sys.argv[sys.argv.index("--zone-x") + 1].split(",")); zone[:, :zx0] = False; zone[:, zx1:] = False          # one rack at a time (camera 6550 sees two, at different distances)
if True: ys, xs = np.nonzero(zone); alpha = np.zeros((PH, PW), np.float32)
n_, lab = cv2.connectedComponents(zone.astype(np.uint8))
for k_ in range(1, n_):
    yy, xx = np.nonzero(lab == k_); y0, y1, x0, x1 = max(yy.min() - 40, 0), min(yy.max() + 140, PH), max(xx.min() - 40, 0), min(xx.max() + 40, PW)
    roi = B[y0:y1, x0:x1]; dd = d[y0:y1, x0:x1]; m = np.full(roi.shape[:2], cv2.GC_PR_BGD, np.uint8)
    m[dd > 34] = cv2.GC_PR_FGD; m[cv2.erode((dd > 60).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0] = cv2.GC_FGD; m[dd < 9] = cv2.GC_BGD; m[:6] = cv2.GC_BGD; m[:, :6] = cv2.GC_BGD; m[:, -6:] = cv2.GC_BGD
    cv2.grabCut(roi, m, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK); fg = ((m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD)).astype(np.uint8)
    nn, ll, st, _ = cv2.connectedComponentsWithStats(fg); fg = np.isin(ll, [j for j in range(1, nn) if st[j, 4] > 60]).astype(np.uint8); alpha[y0:y1, x0:x1] = np.maximum(alpha[y0:y1, x0:x1], fg)
    print(f"rack {k_}: box x {x0}-{x1}, y {y0}-{y1}; cut {int(fg.sum())} px")
if "--matte" in sys.argv:
    # the racks' outline from the image model's own matte of its edit (racks painted flat white on the photograph):
    # registered to the edit by SIFT on everything that is not white, then only the white inside the racks' zones is kept
    m0 = cv2.imread(sys.argv[sys.argv.index("--matte") + 1]); m0 = cv2.resize(m0, (PW, PH), interpolation=cv2.INTER_LANCZOS4) if m0.shape != A.shape else m0
    w0 = (m0.min(2) > 238).astype(np.uint8); km, dm = sift.detectAndCompute(cv2.cvtColor(m0, cv2.COLOR_BGR2GRAY), (1 - cv2.dilate(w0, np.ones((15, 15), np.uint8))) * 255); kB, dB = sift.detectAndCompute(cv2.cvtColor(B, cv2.COLOR_BGR2GRAY), None)
    gd = [m for m, n in cv2.BFMatcher().knnMatch(dm, dB, k=2) if m.distance < 0.7 * n.distance]; pm = np.float32([km[m.queryIdx].pt for m in gd]); pB = np.float32([kB[m.trainIdx].pt for m in gd]); Mm, il = cv2.estimateAffinePartial2D(pm, pB, ransacReprojThreshold=3)
    rs = np.linalg.norm((pm @ Mm[:, :2].T + Mm[:, 2]) - pB, axis=1)[il.ravel() > 0]; print(f"matte registration: {int(il.sum())} of {len(gd)} matches, residual median {np.median(rs):.2f} px, 90th {np.percentile(rs, 90):.2f} px")
    wh = (cv2.warpAffine(m0, Mm, (PW, PH), flags=cv2.INTER_LANCZOS4).min(2) > 232).astype(np.uint8) & zone.astype(np.uint8); nn, ll, st, _ = cv2.connectedComponentsWithStats(wh)
    # a rack is the big white piece of its zone (far racks on the wide camera are only ~5000 px)
    amax = max([st[j, 4] for j in range(1, nn)] + [1]); big = [j for j in range(1, nn) if st[j, 4] > max(0.3 * amax, 800)]; body = cv2.dilate(np.isin(ll, big).astype(np.uint8), np.ones((9, 9), np.uint8))       # a rack is one big piece; a star or blade tip may hang 4 px off it
    keepc = [j for j in range(1, nn) if j in big or (st[j, 4] > 30 and (body[ll == j]).any())]; alpha = np.isin(ll, keepc).astype(np.float32); print(f"matte: {len(big)} racks, {int(alpha.sum())} px; dropped {nn - 1 - len(keepc)} stray white pieces")
    # a pole the matte left broken (wood in front of a maroon robe): closed along its own length. 101 rows is less than
    # the gap between the top and the bottom rail (~270 rows), so no see-through gap between two poles is filled.
    cl_ = cv2.morphologyEx(alpha.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((101, 1), np.uint8)); print(f"poles closed along their length: {int(cl_.sum() - alpha.sum())} px"); alpha = cl_.astype(np.float32)
Bc = B.copy()
if "--front" in sys.argv:
    # what a monk sitting IN FRONT of a rack hides at the still's camera comes into view when the camera cranes (he
    # slides ~40 px against the rack): a post or pole is carried on straight down, a rail straight on sideways, into
    # the 48 px next to him, by mirroring its own pixels. Hidden behind him at frame 1; only long runs (>= 100 px) count.
    fr = cv2.imread(sys.argv[sys.argv.index("--front") + 1], cv2.IMREAD_GRAYSCALE) > 127; RR = 48; al = alpha > 0
    Z = (cv2.dilate(fr.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * RR + 1, 2 * RR + 1))) > 0) & ~al & (np.arange(PH)[:, None] <= FOOT); add = np.zeros_like(al)
    for x_ in np.nonzero(Z.any(0))[0]:
        for r in np.nonzero(Z[1:, x_] & ~Z[:-1, x_] & al[:-1, x_])[0] + 1:                  # Z begins right under rack pixels
            n = 0
            while r - 1 - n >= 0 and al[r - 1 - n, x_]: n += 1
            if n < 100 or r > FOOT - 40: continue                                             # not under the bottom rail: a pole ends in the rail, it does not hang below it
            i = 0
            while i < min(RR, n) and r + i < PH and Z[r + i, x_]: Bc[r + i, x_] = B[r - 1 - i, x_]; add[r + i, x_] = True; i += 1
    for y_ in np.nonzero(Z.any(1))[0]:
        for sgn in (1, -1):                                                                  # rack pixels to the right (1) or the left (-1) of the hidden stretch
            zr = Z[y_]; nb = np.roll(zr, -sgn); ar = np.roll(al[y_], -sgn); edge = np.nonzero(zr & ~nb & ar)[0]
            for c in edge:
                n = 0
                while 0 <= c + sgn * (1 + n) < PW and al[y_, c + sgn * (1 + n)]: n += 1
                if n < 100: continue
                c1 = c + sgn; up = 0; dn = 0                                               # the rack pixel the stretch touches: part of a POST (a tall run)? then no rail passes through it
                while y_ - 1 - up >= 0 and al[y_ - 1 - up, c1]: up += 1
                while y_ + 1 + dn < PH and al[y_ + 1 + dn, c1]: dn += 1
                if up + dn + 1 >= 100: continue
                i = 0
                while i < min(RR, n) and 0 <= c - sgn * i < PW and Z[y_, c - sgn * i]: Bc[y_, c - sgn * i] = B[y_, c + sgn * (1 + i)]; add[y_, c - sgn * i] = True; i += 1
    alpha = np.maximum(alpha, add.astype(np.float32)); print(f"carried on behind the monks in front: {int(add.sum())} px")
np.save(os.path.join(out, "alpha_raw.npy"), alpha.astype(np.uint8))
a_soft = cv2.GaussianBlur(alpha, (0, 0), 0.8); upper = np.arange(PH)[:, None] <= FOOT; a_card = a_soft * upper
cv2.imwrite(os.path.join(out, "racks_rgba.png"), np.dstack([Bc, (a_card * 255).round().astype(np.uint8)]))
# ---- the plate: the original + the racks' feet on the floor + their shadow
lum = lambda im: bl(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), 7.0) + 1.0; r = lum(B) / lum(A)
floor_zone = np.zeros((PH, PW), bool); floor_zone[FOOT - 10:FOOT + 330] = True; rackcols = cv2.dilate(alpha, np.ones((1, 301), np.uint8)).max(0) > 0; floor_zone &= rackcols[None, :]
ref = np.median(r[FOOT + 400:FOOT + 800]); r = r / ref; sh = np.clip(r, 0.40, 1.0); sh[sh > 0.90] = 1.0; sh = np.where(floor_zone & (cv2.dilate(alpha, np.ones((5, 5), np.uint8)) == 0), sh, 1.0)
dark = (sh < 0.90).astype(np.uint8); nn, ll, st, _ = cv2.connectedComponentsWithStats(dark); feet = cv2.dilate((alpha > 0).astype(np.uint8), np.ones((25, 25), np.uint8)) > 0
keep = np.zeros_like(dark)
for j in range(1, nn):
    if st[j, 4] > 400 and (feet & (ll == j)).any(): keep[ll == j] = 1                 # a shadow starts at the rack that casts it
sh = np.where(keep > 0, sh, 1.0); sh = cv2.GaussianBlur(sh.astype(np.float32), (0, 0), 2.5); print(f"shadow: {int(keep.sum())} px, darkest {sh.min():.2f}, floor brightness edit/original {ref:.3f}")
if "--shadow" in sys.argv:
    # 28 Nov, his light: the image model drew the racks' shadows as crisp bars falling TOWARD the camera (a hard sun
    # behind the scene); his own light is soft and comes from the camera's side. So the racks' shadow is taken from the
    # terrace's own light model instead (terrace_layout2.py with and without the racks, the floor's linear ratio,
    # 1080x1920 = the still's top 1920/0.7031 rows): a soft contact shadow. Applied in linear light.
    rr = cv2.imread(sys.argv[sys.argv.index("--shadow") + 1], cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535.0; hh = int(round(rr.shape[0] * PW / rr.shape[1])); rr = cv2.resize(rr, (PW, hh), interpolation=cv2.INTER_LINEAR)
    sh = np.ones((PH, PW), np.float32); sh[:min(hh, PH)] = rr[:PH]; sh = sh ** (1 / 2.2); print(f"shadow from the light model: darkest {sh.min() ** 2.2:.2f} (linear), {int((sh < 0.99).sum())} px")      # the line below raises it back to linear
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
P = srgb(lin(A.astype(np.float32) / 255) * (sh[..., None] ** 2.2)) * 255.0            # sh was measured on display values
a_floor = (a_soft * (np.arange(PH)[:, None] > FOOT - 8))[..., None]; P = P * (1 - a_floor) + B.astype(np.float32) * a_floor      # 8 rows of overlap under the card's lower edge: no bright seam at the foot row
if "--clean" in sys.argv:                                        # the clean still (the floor under the relief, seen through its cracks) gets the same shadow and feet
    C = cv2.imread(sys.argv[sys.argv.index("--clean") + 1]); Cw = srgb(lin(C.astype(np.float32) / 255) * (sh[..., None] ** 2.2)) * 255.0; Cw = Cw * (1 - a_floor) + B.astype(np.float32) * a_floor
    cv2.imwrite(os.path.join(out, "clean_weapons.jpg"), np.clip(Cw, 0, 255).round().astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 97])
cv2.imwrite(os.path.join(out, "plate_weapons.jpg"), np.clip(P, 0, 255).round().astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 97]); cv2.imwrite(os.path.join(out, "shadow_mult.png"), (sh * 255).round().astype(np.uint8)); cv2.imwrite(os.path.join(out, "edit_registered.jpg"), B, [cv2.IMWRITE_JPEG_QUALITY, 96])
grey = np.full_like(A, 128); comp = (P * (1 - a_card[..., None]) + B.astype(np.float32) * a_card[..., None]).round().astype(np.uint8)
y0, y1 = 850, 2050; sheet = np.hstack([(grey * (1 - a_soft[..., None]) + B * a_soft[..., None]).astype(np.uint8)[y0:y1], comp[y0:y1], cv2.cvtColor((sh * 255).astype(np.uint8), cv2.COLOR_GRAY2BGR)[y0:y1]])
cv2.imwrite(os.path.join(out, "sheet.jpg"), cv2.resize(sheet, None, fx=0.42, fy=0.42, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 90]); cv2.imwrite(os.path.join(out, "frame1_expected.jpg"), comp, [cv2.IMWRITE_JPEG_QUALITY, 96])
print("wrote", out)
