"""The room behind him in METRES, from the front take's measured camera (28 Nov 2026, $0).
usage: room_from_take.py <take frame 2160x3840 png> <out.json> [--debug out.jpg]
Camera 6547 (measure_camera_vps.py): focal 3128.9 px at 2160 wide, tilt 1.24 deg down, roll 3.52 deg, lens 1.00 m
over the floor, at hall (-0.056, 2.63, 1.0) looking along -Y (hall: he sits at the origin, +X = frame left, +Z up,
z = 0 the floor under his cushion). Finds the grey panel's four corners and the skirting's foot, and puts them on
the floor and the wall in hall metres. Prints its own checks (panel edges vertical / level, panel size)."""
import sys, json, math
import numpy as np, cv2
src, outp = sys.argv[1], sys.argv[2]; dbg = sys.argv[sys.argv.index("--debug") + 1] if "--debug" in sys.argv else None
F, CX, CY = 3128.9, 1080.0, 1920.0; TILT, ROLL = math.radians(1.235), math.radians(3.52); CAM = np.array([-0.056, 2.63, 1.0])
def Rcam(tilt, roll):
    """camera axes (x right, y down, z forward) -> hall axes."""
    c, s = math.cos(roll), math.sin(roll); Rr = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])
    c, s = math.cos(tilt), math.sin(tilt); Rt = np.array([[1, 0, 0], [0, c, s], [0, -s, c]])     # axis dips by tilt
    L = np.array([[-1, 0, 0], [0, 0, -1], [0, -1, 0.0]])                                           # level camera -> hall
    return L @ Rt @ Rr
def ray(R, uv): d = R @ np.array([(uv[0] - CX) / F, (uv[1] - CY) / F, 1.0]); return d / np.linalg.norm(d)
im = cv2.imread(src); g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32); hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
m = ((hsv[..., 1] < 40) & (g > 70) & (g < 150)).astype(np.uint8); m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((15, 15), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(m)
k = max((k for k in range(1, n) if st[k, 3] > 1.5 * st[k, 2] and st[k, 4] > 20000), key=lambda k: st[k, 4])
pm = (lab == k).astype(np.uint8); pm = cv2.morphologyEx(pm, cv2.MORPH_CLOSE, np.ones((41, 41), np.uint8))
cnt = max(cv2.findContours(pm, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)[:, 0, :].astype(np.float64)
box = cv2.boxPoints(cv2.minAreaRect(cnt.astype(np.float32)))
# four sides: contour points nearest each side of the box, middle 70 % of the side, a line fitted to each
box = box[np.argsort(np.arctan2(box[:, 1] - box[:, 1].mean(), box[:, 0] - box[:, 0].mean()))]      # TL, TR, BR, BL (y down)
lines = []
for i in range(4):
    a, b = box[i], box[(i + 1) % 4]; t = (b - a) / np.linalg.norm(b - a); nrm = np.array([-t[1], t[0]])
    s = (cnt - a) @ t / np.linalg.norm(b - a); dist = np.abs((cnt - a) @ nrm)
    sel = cnt[(s > 0.15) & (s < 0.85) & (dist < 12)]
    # sub-pixel: along the normal, the place where grey meets wall (largest gradient)
    pts = []
    for p in sel[::3]:
        prof = np.array([g[int(round(p[1] + q * nrm[1])), int(round(p[0] + q * nrm[0]))] for q in range(-8, 9)])
        gr = np.abs(np.diff(cv2.GaussianBlur(prof[None, :], (1, 5), 1.0)[0])); j = int(gr.argmax())
        if 0 < j < len(gr) - 1:
            den = gr[j - 1] - 2 * gr[j] + gr[j + 1]; off = 0.5 * (gr[j - 1] - gr[j + 1]) / den if den else 0.0
        else: off = 0.0
        pts.append(p + (j - 8 + 0.5 + off) * nrm)
    pts = np.array(pts); vx, vy, x0, y0 = cv2.fitLine(pts.astype(np.float32), cv2.DIST_HUBER, 0, 0.01, 0.01).ravel()
    lines.append(np.cross([x0, y0, 1.0], [x0 + vx, y0 + vy, 1.0]))
corn = []
for i in range(4):
    p = np.cross(lines[i - 1], lines[i]); corn.append(p[:2] / p[2])
corn = np.array(corn)                                                                             # TL, TR, BR, BL
# the skirting's foot: per column the strongest bright-over-dark step under the panel's bottom
foot = []
gb = cv2.GaussianBlur(g, (0, 0), 2.0)
for u in list(range(170, 560, 6)):
    col = gb[2500:3250, u]; d = col[:-6] - col[6:]; j = int(d.argmax())
    if d[j] > 25: foot.append((u + 0.5, 2500 + j + 3.5))
foot = np.array(foot); vx, vy, x0, y0 = cv2.fitLine(foot.astype(np.float32), cv2.DIST_HUBER, 0, 0.01, 0.01).ravel()
res = np.abs((foot - [x0, y0]) @ np.array([-vy, vx]))
out = {}
for sign in (+1, -1):
    R = Rcam(TILT, sign * ROLL)
    fl = []
    for uv in ((foot[0, 0], y0 + (foot[0, 0] - x0) * vy / vx), (foot[-1, 0], y0 + (foot[-1, 0] - x0) * vy / vx)):
        d = ray(R, uv); t = -CAM[2] / d[2]; fl.append(CAM + t * d)
    fl = np.array(fl); wdir = (fl[1] - fl[0]) / np.linalg.norm(fl[1] - fl[0]); nrm = np.array([-wdir[1], wdir[0], 0.0])
    if nrm[1] < 0: nrm = -nrm                                                                     # the wall faces the camera
    P = []
    for uv in corn:
        d = ray(R, uv); t = ((fl[0] - CAM) @ nrm) / (d @ nrm); P.append(CAM + t * d)
    P = np.array(P); wd = np.linalg.norm(P[1] - P[0]), np.linalg.norm(P[2] - P[3]); ht = np.linalg.norm(P[3] - P[0]), np.linalg.norm(P[2] - P[1])
    lean = [math.degrees(math.asin(abs((P[3] - P[0])[2]) / ht[0])), math.degrees(math.asin(abs((P[2] - P[1])[2]) / ht[1]))]
    level = [math.degrees(math.asin((P[1] - P[0])[2] / wd[0])), math.degrees(math.asin((P[2] - P[3])[2] / wd[1]))]
    out[sign] = dict(R=R, floor=fl, nrm=nrm, P=P, wd=wd, ht=ht, lean=lean, level=level)
    print(f"roll sign {sign:+d}: wall foot from {fl[0].round(3)} to {fl[1].round(3)}; wall turned {math.degrees(math.atan2(wdir[1], wdir[0])):.2f} deg from the X axis; "
          f"wall at Y {fl[0][1] - fl[0][0] * wdir[1] / wdir[0]:.3f} behind him (x=0)")
    print(f"   panel width {wd[0]:.4f} / {wd[1]:.4f} m, height {ht[0]:.4f} / {ht[1]:.4f} m; side edges {lean[0]:.2f} / {lean[1]:.2f} deg from level-plane (90 = plumb); top/bottom edges {level[0]:+.2f} / {level[1]:+.2f} deg off level")
    print("   corners TL TR BR BL (m):", P.round(4).tolist())
best = max(out, key=lambda s: min(out[s]["lean"]) - abs(out[s]["level"][0]) - abs(out[s]["level"][1]))
o = out[best]; print("chosen roll sign", best, "; skirting line fit residual px mean/max", res.mean().round(2), res.max().round(2), "from", len(foot), "columns")
json.dump({"take_frame": src, "camera": {"focal_px": F, "cx": CX, "cy": CY, "tilt_deg": 1.235, "roll_deg": best * 3.52, "pos_hall": CAM.tolist(), "R_cam_to_hall": o["R"].tolist()},
           "panel_px_TL_TR_BR_BL": corn.tolist(), "panel_hall_m": o["P"].tolist(), "wall_foot_hall_m": o["floor"].tolist(), "wall_normal": o["nrm"].tolist(),
           "skirting_px": foot.tolist()}, open(outp, "w"), indent=1)
if dbg:
    v = im.copy()
    for i in range(4): cv2.line(v, tuple(int(round(x)) for x in corn[i]), tuple(int(round(x)) for x in corn[(i + 1) % 4]), (0, 0, 255), 3)
    for p in foot: cv2.circle(v, (int(p[0]), int(p[1])), 4, (0, 255, 0), -1)
    cv2.imwrite(dbg, cv2.resize(v, (810, 1440)), [cv2.IMWRITE_JPEG_QUALITY, 88])
