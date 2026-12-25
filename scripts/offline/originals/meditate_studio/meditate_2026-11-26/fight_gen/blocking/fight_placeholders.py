# Markers for a hit's cast still, on the EMPTY fight plate, projected with camera 6547 (terrace/weapon_racks.json):
# pos (-0.056, 2.63, 1.0) m, focal 1564.45 px at 1080 wide, cx 540, cy 926. He stands at the origin facing +Y;
# frame-right = -X. Standing man: a narrow bar + head disc (two alternating colours). Man down: a flat yellow box
# from feet to shoulders + a green head disc (box_bgr / head_bgr per man for a second man down). Cushion: a cyan box at the origin.
# usage: fight_placeholders.py plate.jpg config.json out.jpg small.jpg
import sys, json, cv2, numpy as np
src, cfgp, out, small = sys.argv[1:5]
cfg = json.load(open(cfgp))
im = cv2.imread(src); H, W = im.shape[:2]; k = W / 1080.0
F, CX, CY = 1564.45 * k, 540.0 * k, 926.0 * k
CAM = (-0.056, 2.63, 1.0)
def proj(X, Y, Z):
    d = CAM[1] - Y
    return CX - F * (X - CAM[0]) / d, CY + F * (CAM[2] - Z) / d, d
def P(X, Y, Z):
    u, v, _ = proj(X, Y, Z); return [int(round(u)), int(round(v))]
HT, HALF, HEAD = 1.75, 0.14, 0.105
COLS = [(255, 0, 255), (0, 140, 255)]
things = [("stand", m) for m in cfg["standing"]] + [("down", m) for m in cfg["down"]]
def depth(t):
    m = t[1]; return -(m["Y"] if t[0] == "stand" else min(m["feet"][1], m["head"][1]))
# colours alternate along the frame (by X), so neighbours never share one
rank = {m["name"]: j for j, m in enumerate(sorted(cfg["standing"], key=lambda m: m["X"]))}
for kind, m in sorted(things, key=depth, reverse=True):  # far first
    if kind == "stand":
        col = COLS[rank[m["name"]] % 2]
        X, Y = m["X"], m["Y"]
        u, vf, d = proj(X, Y, 0.0); _, vh, _ = proj(X, Y, HT); _, vs, _ = proj(X, Y, HT - 2 * HEAD - 0.04)
        hw = F * HALF / d; hr = F * HEAD / d
        cv2.rectangle(im, (int(u - hw), int(vs)), (int(u + hw), int(vf)), col, -1)
        cv2.circle(im, (int(u), int(vh + hr)), int(hr), col, -1)
        m.update(depth_m=round(d, 2), u=round(u), feet_row=round(vf), head_row=round(vh))
    else:
        FEET, HEADP = np.array(m["feet"], float), np.array(m["head"], float)
        ax = HEADP - FEET; L = float(np.linalg.norm(ax)); ax /= L; nrm = np.array([-ax[1], ax[0]])
        a, b = FEET, HEADP - ax * 0.24
        c = [a + nrm * 0.24, b + nrm * 0.24, b - nrm * 0.24, a - nrm * 0.24]
        pts = np.array([P(x, y, z) for x, y in c for z in (0.0, 0.24)])
        cv2.fillPoly(im, [cv2.convexHull(pts)], tuple(m.get("box_bgr", (0, 255, 255))))
        hc = HEADP - ax * 0.12; u, v, d = proj(hc[0], hc[1], 0.12)
        cv2.circle(im, (int(u), int(v)), int(F * 0.115 / d), tuple(m.get("head_bgr", (0, 255, 0))), -1)
        m.update(length_m=round(L, 2), feet_px=P(FEET[0], FEET[1], 0), head_px=P(HEADP[0], HEADP[1], 0))
if cfg.get("cushion", True):
    top = np.array([P(-0.27, 0.23, 0.12), P(0.27, 0.23, 0.12), P(0.27, -0.23, 0.12), P(-0.27, -0.23, 0.12)])
    front = np.array([P(-0.27, 0.23, 0.0), P(0.27, 0.23, 0.0), P(0.27, 0.23, 0.12), P(-0.27, 0.23, 0.12)])
    cv2.fillPoly(im, [top], (255, 255, 0)); cv2.fillPoly(im, [front], (200, 200, 0))
cv2.imwrite(out, im, [cv2.IMWRITE_JPEG_QUALITY, 93])
cv2.imwrite(small, cv2.resize(im, None, fx=0.4, fy=0.4, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 85])
cfg["image"] = [W, H]; json.dump(cfg, open(cfgp, "w"), indent=1)
print(W, H, len(cfg["standing"]), "standing", len(cfg["down"]), "down")
