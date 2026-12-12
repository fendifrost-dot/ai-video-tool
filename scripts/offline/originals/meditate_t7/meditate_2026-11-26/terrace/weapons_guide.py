"""Weapon racks on the terrace: WHERE they stand (hall metres, one truth for every camera) and a crude painted
placeholder of each on camera 6547's still, for the image model to turn into the real thing. $0. 28 Nov 2026.
usage: weapons_guide.py <still.jpg> <stand.png> <out_guide.jpg> [--json racks.json]
Hall axes: he sits at the origin facing +Y; +X = frame left; Z = 0 the floor. Camera 6547 at (-0.056, 2.63, 1.0),
level, focal 1564.45 px at 1080 wide, horizon row 926 (the still is 1536 wide = 1080 / 0.7031, top-aligned).
The racks flank him BEHIND his seat (their feet at row ~1185, above his knees' widest rows 1200+), and their weapons
are full size: 1.8 to 2.1 m. The left monk sits in front of the left rack: the placeholder is not painted over him."""
import sys, json, numpy as np, cv2
still_p, stand_p, out_p = sys.argv[1:4]
CAM = np.array([-0.056, 2.63, 1.0]); F = 1564.45; CX, CY = 540.0, 926.0
RACKS = [  # centre x, y of the foot line; width; weapons: (offset along the rack as a share of the width, height m, kind)
    {"name": "rack_L", "x": 1.05, "y": -3.40, "w": 0.90, "weapons": [(-0.40, 1.85, "staff"), (-0.24, 2.05, "spear"), (-0.08, 2.00, "halberd"), (0.08, 1.95, "trident"), (0.24, 1.90, "sabre"), (0.40, 1.80, "staff")]},
    {"name": "rack_R", "x": -1.15, "y": -3.40, "w": 0.90, "weapons": [(-0.40, 1.80, "staff"), (-0.24, 1.95, "trident"), (-0.08, 2.05, "spear"), (0.08, 2.00, "halberd"), (0.24, 1.85, "staff"), (0.40, 1.92, "sabre")]},
]
if "--json" in sys.argv: json.dump({"camera_6547": {"pos": CAM.tolist(), "focal_px_1080": F, "cx": CX, "cy": CY}, "frame_height_m": 1.0, "racks": RACKS}, open(sys.argv[sys.argv.index("--json") + 1], "w"), indent=1)
S = cv2.imread(still_p); PH, PW = S.shape[:2]; K = PW / 1080.0
stand = cv2.imread(stand_p, cv2.IMREAD_GRAYSCALE) > 127
def px(X, Y, Z):
    d = CAM[1] - Y; return ((CX + F * (CAM[0] - X) / d) * K, (CY + F * (CAM[2] - Z) / d) * K)       # +X = frame left
def bar(img, p0, p1, thick_m, col):
    d = CAM[1] - p0[1]; t = max(2, int(round(F * thick_m / d * K))); a, b = px(*p0), px(*p1)
    cv2.line(img, (int(round(a[0])), int(round(a[1]))), (int(round(b[0])), int(round(b[1]))), col, t, cv2.LINE_AA)
G = S.copy(); WOOD = (28, 38, 52); STEEL = (120, 122, 124); paint = np.zeros((PH, PW), np.uint8)
for R in RACKS:
    L = G.copy(); x0, x1, y = R["x"] - R["w"] / 2, R["x"] + R["w"] / 2, R["y"]
    for xx in (x0, x1):
        bar(L, (xx, y, 0), (xx, y, 1.0), 0.07, WOOD); bar(L, (xx, y, 0.03), (xx, y + 0.0001, 0.03), 0.07, WOOD)
        a, b = px(xx - 0.0, y, 0.035), px(xx, y, 0.035); f0 = px(xx, y, 0.0)
        cv2.ellipse(L, (int(f0[0]), int(f0[1])), (int(F * 0.16 / (CAM[1] - y) * K), int(F * 0.035 / (CAM[1] - y) * K)), 0, 0, 360, WOOD, -1, cv2.LINE_AA)   # a foot
    for z in (0.12, 0.55, 1.0): bar(L, (x0, y, z), (x1, y, z), 0.06, WOOD)
    for off, h, kind in R["weapons"]:
        xx = R["x"] + off * R["w"]; bar(L, (xx, y, 0.02), (xx, y, h - (0.0 if kind == "staff" else 0.32)), 0.035, WOOD)
        if kind != "staff":
            top = px(xx, y, h); base = px(xx, y, h - 0.34); u = F / (CAM[1] - y) * K
            if kind == "spear": pts = [(top[0], top[1]), (base[0] - 0.035 * u, base[1] - 0.10 * u), (base[0], base[1]), (base[0] + 0.035 * u, base[1] - 0.10 * u)]
            elif kind == "halberd": pts = [(top[0], top[1]), (base[0] - 0.02 * u, base[1]), (base[0] + 0.03 * u, base[1]), (base[0] + 0.11 * u, base[1] - 0.14 * u), (base[0] + 0.07 * u, base[1] - 0.30 * u)]
            elif kind == "sabre": pts = [(top[0] + 0.02 * u, top[1]), (base[0] - 0.02 * u, base[1]), (base[0] + 0.03 * u, base[1]), (base[0] + 0.065 * u, base[1] - 0.20 * u)]
            else: pts = None
            if pts: cv2.fillPoly(L, [np.array(pts, np.int32)], STEEL, cv2.LINE_AA)
            else:                                                                  # trident: three tines on a bar
                for dx in (-0.07, 0.0, 0.07): bar(L, (xx + dx, y, h - 0.30), (xx + dx, y, h), 0.02, STEEL)
                bar(L, (xx - 0.07, y, h - 0.30), (xx + 0.07, y, h - 0.30), 0.025, STEEL)
    for i_ in range(5):                                                            # throwing stars hung on pegs along the top bar, between the poles (Fendi, 28 Nov)
        c = px(R["x"] + (-0.32 + 0.16 * i_) * R["w"], y, 0.86); u = F / (CAM[1] - y) * K; r1, r2 = 0.058 * u, 0.022 * u
        pts = [(c[0] + (r1 if j % 2 == 0 else r2) * np.cos(np.pi * j / 4 + 0.4 * i_), c[1] + (r1 if j % 2 == 0 else r2) * np.sin(np.pi * j / 4 + 0.4 * i_)) for j in range(8)]
        cv2.fillPoly(L, [np.array(pts, np.int32)], STEEL, cv2.LINE_AA)
    ch = np.abs(L.astype(np.int16) - G.astype(np.int16)).max(2) > 0
    # whoever sits IN FRONT of the rack keeps his pixels: the side monks, cut exactly as terrace_layers.py cuts them
    # (boxes traced by eye, GrabCut seeded on the robe colours); a monk is in front when his box reaches below the rack's foot row
    foot_row = px(R["x"], y, 0.0)[1]; front = np.zeros((PH, PW), bool)
    for (bx0, by0, bx1, by1) in ((80, 1420, 480, 1890), (1270, 1410, 1536, 1900)):
        if by1 < foot_row + 40: continue
        roi = S[by0:by1, bx0:bx1]; h_ = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV); robe = (((h_[..., 0] < 22) | (h_[..., 0] > 165)) & (h_[..., 1] > 95) & (h_[..., 2] > 40)).astype(np.uint8)
        robe = cv2.morphologyEx(robe, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)); n_, lab_, st_, _ = cv2.connectedComponentsWithStats(robe); big = np.isin(lab_, [k_ for k_ in range(1, n_) if st_[k_, 4] > 1500]).astype(np.uint8)
        if big.sum() == 0: continue
        m_ = np.full(roi.shape[:2], cv2.GC_BGD, np.uint8); m_[cv2.dilate(big, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61))) > 0] = cv2.GC_PR_BGD; m_[cv2.dilate(big, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))) > 0] = cv2.GC_PR_FGD; m_[cv2.erode(big, np.ones((7, 7), np.uint8)) > 0] = cv2.GC_FGD
        cv2.grabCut(roi, m_, None, np.zeros((1, 65)), np.zeros((1, 65)), 3, cv2.GC_INIT_WITH_MASK); fgm = ((m_ == cv2.GC_FGD) | (m_ == cv2.GC_PR_FGD)).astype(np.uint8); front[by0:by1, bx0:bx1] |= cv2.morphologyEx(fgm, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)) > 0
    ch &= ~front; G[ch] = L[ch]; paint[ch] = 255
    a, b = px(x0, y, 0), px(x1, y, 2.05); print(f"{R['name']}: foot row {foot_row:.0f} (still) = {foot_row / K:.0f} (1080); columns {b[0] / K:.0f}-{a[0] / K:.0f} (1080); top row {b[1] / K:.0f}; distance {CAM[1] - y:.2f} m; kept in front of it {int(front.sum())} px")
cv2.imwrite(out_p, G, [cv2.IMWRITE_JPEG_QUALITY, 95]); cv2.imwrite(out_p[:-4] + "_paint.png", paint)
print("wrote", out_p)
