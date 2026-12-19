# Hit 2's place still: the cast still (eight men, camera 6547) with a flat marker where man 1 lies after hit 1.
# Projected with camera 6547 (terrace/weapon_racks.json). He stands at the origin; frame-right = -X.
import sys, json, cv2, numpy as np
src, out, small, js = sys.argv[1:5]
im = cv2.imread(src); H, W = im.shape[:2]; k = W / 1080.0
F, CX, CY = 1564.45 * k, 540.0 * k, 926.0 * k
CAM = (-0.056, 2.63, 1.0)
def P(X, Y, Z):
    d = CAM[1] - Y
    return [int(round(CX - F * (X - CAM[0]) / d)), int(round(CY + F * (CAM[2] - Z) / d))]
# the man on his back: feet toward the cushion, head toward frame-right and away from the camera
FEET, HEAD = np.array([0.0, -0.85]), np.array([-1.25, -1.30])  # 1.33 m: on his back with a knee bent, inside the narrow frame
ax = (HEAD - FEET); L = float(np.linalg.norm(ax)); ax /= L; nrm = np.array([-ax[1], ax[0]])
HALF_W, THICK = 0.24, 0.24
def box(a, b, hw, z0, z1):
    c = [a + nrm * hw, b + nrm * hw, b - nrm * hw, a - nrm * hw]
    top = np.array([P(x, y, z1) for x, y in c]); bot = np.array([P(x, y, z0) for x, y in c])
    return top, bot
top, bot = box(FEET, HEAD - ax * 0.24, HALF_W, 0.0, THICK)
hull = cv2.convexHull(np.vstack([top, bot]))
cv2.fillPoly(im, [hull], (0, 255, 255))
hc = HEAD - ax * 0.12; u, v = P(hc[0], hc[1], 0.12); d = CAM[1] - hc[1]
cv2.circle(im, (u, v), int(F * 0.115 / d), (0, 255, 0), -1)
cv2.imwrite(out, im, [cv2.IMWRITE_JPEG_QUALITY, 93])
cv2.imwrite(small, cv2.resize(im, None, fx=0.4, fy=0.4, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 85])
json.dump(dict(camera=dict(pos=CAM, focal_px_1080=1564.45, cx=540, cy=926), image=[W, H], fallen=dict(name="M1", feet=FEET.tolist(), head=HEAD.tolist(), length_m=round(L, 2), feet_px=P(FEET[0], FEET[1], 0), head_px=P(HEAD[0], HEAD[1], 0))), open(js, "w"), indent=1)
print(L, P(FEET[0], FEET[1], 0), P(HEAD[0], HEAD[1], 0), W, H)
