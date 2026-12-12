"""Weapon-rack placeholders painted on ANY camera's still, from the one list of racks (terrace/weapon_racks.json).
usage: weapons_guide2.py <still.jpg> <layout .json of that camera> <weapon_racks.json> <rack names, comma> <out_guide.jpg>
The camera is the one terrace_layout2.py wrote next to its render (position, heading, true tilt, focal at 1080 wide,
principal row). A rack stands along X (seen face-on from camera 6547) or along Y ("along": "y", against the left
railing). Writes <out>_paint.png (white = painted) and <out>_racks.json (each rack's foot row, columns and distance
from this camera, for the set). 28 Nov 2026, $0."""
import sys, json, math, numpy as np, cv2
still_p, cam_p, racks_p, names, out_p = sys.argv[1:6]; cam = json.load(open(cam_p)); ALL = {r["name"]: r for r in json.load(open(racks_p))["racks"]}
S = cv2.imread(still_p); PH, PW = S.shape[:2]; K = PW / 1080.0; F = cam["focal_px_1080"]; CX, CY = 540.0, cam["cy_row"]; C = np.array(cam["pos"]); h = math.radians(cam["heading_deg"]); t = math.radians(cam["tilt_down_deg"])
fw = np.array([math.sin(h) * math.cos(t), -math.cos(h) * math.cos(t), -math.sin(t)]); rt = np.array([-math.cos(h), -math.sin(h), 0.0]); dn = np.cross(fw, rt)
def px(X): v = np.array(X, float) - C; z = v @ fw; return np.array([(CX + F * (v @ rt) / z) * K, (CY + F * (v @ dn) / z) * K]), z
def bar(img, a, b, thick_m, col):
    (pa, za), (pb, zb) = px(a), px(b)
    if za < 0.2 or zb < 0.2: return
    cv2.line(img, tuple(np.int32(np.round(pa))), tuple(np.int32(np.round(pb))), col, max(2, int(round(F * thick_m / ((za + zb) / 2) * K))), cv2.LINE_AA)
G = S.copy(); WOOD = (28, 38, 52); STEEL = (120, 122, 124); paint = np.zeros((PH, PW), np.uint8); info = {}
for nm in names.split(","):
    R = ALL[nm]; L = G.copy(); w = R["w"]; top = R.get("frame_h", 1.0); along = R.get("along", "x")
    P = (lambda s, z: (R["x"] + s, R["y"], z)) if along == "x" else (lambda s, z: (R["x"], R["y"] + s, z))
    for s in (-w / 2, w / 2):
        bar(L, P(s, 0), P(s, top), 0.07, WOOD); f0, z0 = px(P(s, 0.0)); cv2.ellipse(L, (int(f0[0]), int(f0[1])), (int(F * 0.14 / z0 * K), max(2, int(F * 0.03 / z0 * K))), 0, 0, 360, WOOD, -1, cv2.LINE_AA)
    for z in ((0.12, 0.55 * top, top) if top >= 0.9 else (0.12, top)): bar(L, P(-w / 2, z), P(w / 2, z), 0.06, WOOD)
    for off, hgt, kind in R["weapons"]:
        s = off * w; bar(L, P(s, 0.02), P(s, hgt - (0.0 if kind == "staff" else 0.32)), 0.035, WOOD)
        if kind != "staff":
            (tp, zt), (bs, _) = px(P(s, hgt)), px(P(s, hgt - 0.34)); u = F / zt * K
            if kind == "spear": pts = [tp, bs + (-0.035 * u, -0.10 * u), bs, bs + (0.035 * u, -0.10 * u)]
            elif kind == "halberd": pts = [tp, bs + (-0.02 * u, 0), bs + (0.03 * u, 0), bs + (0.11 * u, -0.14 * u), bs + (0.07 * u, -0.30 * u)]
            elif kind == "sabre": pts = [tp + (0.02 * u, 0), bs + (-0.02 * u, 0), bs + (0.03 * u, 0), bs + (0.065 * u, -0.20 * u)]
            else: pts = None
            if pts: cv2.fillPoly(L, [np.int32(np.round(pts))], STEEL, cv2.LINE_AA)
            else:
                for d_ in (-0.07, 0.0, 0.07): bar(L, P(s + d_, hgt - 0.30), P(s + d_, hgt), 0.02, STEEL)
                bar(L, P(s - 0.07, hgt - 0.30), P(s + 0.07, hgt - 0.30), 0.025, STEEL)
    n_st = 5 if w >= 0.6 else 2
    for i_ in range(n_st):                                              # throwing stars on pegs under the top rail
        c, zc = px(P((-0.32 + 0.64 * i_ / max(n_st - 1, 1)) * w, 0.86 * top)); u = F / zc * K; r1, r2 = 0.058 * u, 0.022 * u
        cv2.fillPoly(L, [np.int32([(c[0] + (r1 if j % 2 == 0 else r2) * math.cos(math.pi * j / 4 + 0.4 * i_), c[1] + (r1 if j % 2 == 0 else r2) * math.sin(math.pi * j / 4 + 0.4 * i_)) for j in range(8)])], STEEL, cv2.LINE_AA)
    ch = np.abs(L.astype(np.int16) - G.astype(np.int16)).max(2) > 0; G[ch] = L[ch]; paint[ch] = 255
    (a, za), (b, zb) = px(P(-w / 2, 0)), px(P(w / 2, 0)); (tp, _) = px(P(0, max(v[1] for v in R["weapons"]))); zc = px(P(0, 0))[1]
    info[nm] = {"foot_row_still": float((a[1] + b[1]) / 2), "foot_rows_still": [float(a[1]), float(b[1])], "cols_still": sorted([float(a[0]), float(b[0])]), "top_row_still": float(tp[1]), "depth_m": float(zc), "depths_m": [float(za), float(zb)]}
    print(f"{nm}: feet at rows {a[1] / K:.0f} / {b[1] / K:.0f} (1080), columns {min(a[0], b[0]) / K:.0f}-{max(a[0], b[0]) / K:.0f}, top row {tp[1] / K:.0f}, {zc:.2f} m along the view; painted {int(ch.sum())} px")
cv2.imwrite(out_p, G, [cv2.IMWRITE_JPEG_QUALITY, 95]); cv2.imwrite(out_p[:-4] + "_paint.png", paint); json.dump(info, open(out_p[:-4] + "_racks.json", "w"), indent=1)
