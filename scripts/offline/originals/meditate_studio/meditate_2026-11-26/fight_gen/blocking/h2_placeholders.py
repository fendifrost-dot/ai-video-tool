# Hit 2's place still, built from the EMPTY plate (Gemini refuses to edit the cast still once a man lies in it):
# seven standing men as narrow bars (the cast line-up minus M1), the cushion, and M1 lying where hit 1 put him.
# Camera 6547 (terrace/weapon_racks.json). He stands at the origin; frame-right = -X.
import sys, json, cv2, numpy as np
src, out, small, js = sys.argv[1:5]
im = cv2.imread(src); H, W = im.shape[:2]; k = W / 1080.0
F, CX, CY = 1564.45 * k, 540.0 * k, 926.0 * k
CAM = (-0.056, 2.63, 1.0)
def proj(X, Y, Z):
    d = CAM[1] - Y
    return CX - F * (X - CAM[0]) / d, CY + F * (CAM[2] - Z) / d, d
def P(X, Y, Z):
    u, v, _ = proj(X, Y, Z); return [int(round(u)), int(round(v))]
MEN = [("M4", -0.90, -1.87), ("M7", -0.56, -2.37), ("M8", -0.19, -2.67), ("M6", 0.19, -2.67),
       ("M5", 0.56, -2.37), ("M3", 0.90, -1.87), ("M2", 1.12, -1.27)]
HT, HALF, HEAD = 1.75, 0.14, 0.105
COLS = [(255, 0, 255), (0, 140, 255)]
rows = []
for i, (name, X, Y) in enumerate(sorted(MEN, key=lambda m: m[1])):
    col = COLS[i % 2]
    u, vf, d = proj(X, Y, 0.0); _, vh, _ = proj(X, Y, HT); _, vs, _ = proj(X, Y, HT - 2 * HEAD - 0.04)
    hw = F * HALF / d; hr = F * HEAD / d
    cv2.rectangle(im, (int(u - hw), int(vs)), (int(u + hw), int(vf)), col, -1)
    cv2.circle(im, (int(u), int(vh + hr)), int(hr), col, -1)
    rows.append(dict(name=name, X=X, Y=Y, depth_m=round(d, 2), u=round(u), feet_row=round(vf), head_row=round(vh)))
# M1 on his back: feet toward the cushion, head toward frame-right (1.33 m: a knee bent, inside the narrow frame)
FEET, HEADP = np.array([0.0, -0.85]), np.array([-1.25, -1.30])
ax = HEADP - FEET; L = float(np.linalg.norm(ax)); ax /= L; nrm = np.array([-ax[1], ax[0]])
a, b = FEET, HEADP - ax * 0.24
c = [a + nrm * 0.24, b + nrm * 0.24, b - nrm * 0.24, a - nrm * 0.24]
pts = np.array([P(x, y, z) for x, y in c for z in (0.0, 0.24)])
cv2.fillPoly(im, [cv2.convexHull(pts)], (0, 255, 255))
hc = HEADP - ax * 0.12; u, v, d = proj(hc[0], hc[1], 0.12)
cv2.circle(im, (int(u), int(v)), int(F * 0.115 / d), (0, 255, 0), -1)
# the cushion at the origin: 0.54 wide, 0.46 deep, 0.12 high
top = np.array([P(-0.27, 0.23, 0.12), P(0.27, 0.23, 0.12), P(0.27, -0.23, 0.12), P(-0.27, -0.23, 0.12)])
front = np.array([P(-0.27, 0.23, 0.0), P(0.27, 0.23, 0.0), P(0.27, 0.23, 0.12), P(-0.27, 0.23, 0.12)])
cv2.fillPoly(im, [top], (255, 255, 0)); cv2.fillPoly(im, [front], (200, 200, 0))
cv2.imwrite(out, im, [cv2.IMWRITE_JPEG_QUALITY, 93])
cv2.imwrite(small, cv2.resize(im, None, fx=0.4, fy=0.4, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 85])
json.dump(dict(camera=dict(pos=CAM, focal_px_1080=1564.45, cx=540, cy=926), image=[W, H], men=rows, fallen=dict(name="M1", feet=FEET.tolist(), head=HEADP.tolist(), length_m=round(L, 2)), cushion=dict(w=0.54, d=0.46, h=0.12, at=[0, 0])), open(js, "w"), indent=1)
print(W, H, len(rows))
