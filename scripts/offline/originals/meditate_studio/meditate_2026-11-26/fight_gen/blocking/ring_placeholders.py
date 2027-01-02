# Flat placeholders for the ring of eight men, projected with camera 6547 (terrace/weapon_racks.json):
# pos (-0.056, 2.63, 1.0), focal 1564.45 px at 1080 wide, cx 540, cy 926; he sits at the origin facing +Y.
import sys, json, cv2, numpy as np
src, out, small, js = sys.argv[1:5]
im = cv2.imread(src); H, W = im.shape[:2]; k = W / 1080.0
F, CX, CY = 1564.45 * k, 540.0 * k, 926.0 * k
CAM = (-0.056, 2.63, 1.0)
def proj(X, Y, Z):
    d = CAM[1] - Y
    return CX - F * (X - CAM[0]) / d, CY + F * (CAM[2] - Z) / d, d
MEN = [  # name, X, Y (m), note
    ("M1", -0.50, 0.87, "front, frame-right, short blade"),
    ("M2", 0.70, -0.60, "beside him, frame-left"),
    ("M4", -0.80, -0.60, "beside him, frame-right, staff"),
    ("M3", 1.10, -1.50, "frame-left, mid"),
    ("M5", -1.15, -1.50, "frame-right, mid"),
    ("M6", 0.60, -2.20, "back, frame-left"),
    ("M7", -0.70, -2.20, "back, frame-right"),
    ("M8", -0.05, -2.90, "back, centre"),
]
HT, HALF, HEAD = 1.75, 0.23, 0.115
rows = []
order = sorted(MEN, key=lambda m: m[2])  # far first
for name, X, Y, note in order:
    u, vf, d = proj(X, Y, 0.0); _, vh, _ = proj(X, Y, HT); _, vs, _ = proj(X, Y, HT - 2 * HEAD - 0.04)
    hw = F * HALF / d; hr = F * HEAD / d
    cv2.rectangle(im, (int(u - hw), int(vs)), (int(u + hw), int(vf)), (255, 0, 255), -1)
    cv2.circle(im, (int(u), int(vh + hr)), int(hr), (255, 0, 255), -1)
    rows.append(dict(name=name, X=X, Y=Y, depth_m=round(d, 2), u=round(u), feet_row=round(vf), head_row=round(vh), height_px=round(vf - vh), note=note))
    print(rows[-1])
# his cushion at the origin: 0.54 wide, 0.46 deep, 0.12 high
def P(X, Y, Z):
    u, v, _ = proj(X, Y, Z); return [int(u), int(v)]
top = np.array([P(-0.27, 0.23, 0.12), P(0.27, 0.23, 0.12), P(0.27, -0.23, 0.12), P(-0.27, -0.23, 0.12)])
front = np.array([P(-0.27, 0.23, 0.0), P(0.27, 0.23, 0.0), P(0.27, 0.23, 0.12), P(-0.27, 0.23, 0.12)])
cv2.fillPoly(im, [top], (255, 255, 0)); cv2.fillPoly(im, [front], (200, 200, 0))
# M1 is in front of the cushion's depth: redraw nothing (he does not overlap it)
cv2.imwrite(out, im, [cv2.IMWRITE_JPEG_QUALITY, 93])
cv2.imwrite(small, cv2.resize(im, None, fx=0.45, fy=0.45, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 85])
json.dump(dict(camera=dict(pos=CAM, focal_px_1080=1564.45, cx=540, cy=926), image=[W, H], man_height_m=HT, men=rows, cushion=dict(w=0.54, d=0.46, h=0.12, at=[0, 0])), open(js, "w"), indent=1)
