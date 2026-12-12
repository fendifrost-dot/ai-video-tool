"""Does the pillow stay on its stone through the crane move? Measured on the FINISHED file. $0. 1 Dec 2026.
Fendi on c9: "The pillow absolutely is moving throughout the shot it creeps forward".
For six points of the pillow's foot line (him/pillow_foot.npy, the still camera's frame) the stone under each is one
point of the floor; the crane move (terrace_set2.py: rise 0.30, push 0.22, side 0.05, tilt -6, pan 0.6, sine ease) says
where that stone point lands in every frame. Measured in the file: the pillow's foot in that column (lowest red pixel).
The number is foot minus stone point, 4K pixels, + = the pillow has slid toward the camera.
The move itself is checked on the stone's own texture: a patch of stone in front of the pillow, cut from frame 1, is
looked for in each frame round where the move says it should be (the first replacement measure, a patch 14 px under the
foot, read the floor's own stretch under the rising camera as creep: notes §71).
usage: pillow_creep.py <shot.mp4> <pillow_foot.npy> [check.jpg]"""
import cv2, sys, math, numpy as np
src, foot = sys.argv[1], sys.argv[2]; chk = sys.argv[3] if len(sys.argv) > 3 else None
F, CX, CY, H = 1564.45, 540.0, 926.0, 1.0
def Rx(a): c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def Rz(a): c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
R0 = Rz(math.radians(180)) @ Rx(math.radians(90)); L0 = np.array([0, 0, H]); ease = lambda f: 0.5 * (1 - math.cos(math.pi * (f - 1) / 191.0))
def proj4k(u, v, f):
    """a floor point seen at (u, v) of the still camera's 1080 frame -> 4K pixel in frame f"""
    t = ease(f); d = H / ((v - CY) / F); wp = R0 @ np.array([(u - CX) / F * d, -(v - CY) / F * d, -d]) + L0
    R = Rz(math.radians(180 + 0.6 * t)) @ Rx(math.radians(90 - 6.0 * t)); p = R.T @ (wp - np.array([-0.05 * t, -0.22 * t, H + 0.30 * t])); return 2 * (CX + F * p[0] / -p[2]), 2 * (CY - F * p[1] / -p[2])
fc, fr = np.load(foot); n = len(fc); pts = [("left end", 20), ("quarter", n // 4), ("middle", n // 2), ("3/4", 3 * n // 4), ("lowest", int(np.argmax(fr))), ("right side", n - 12)]
cap = cv2.VideoCapture(src); frames = {}; i = 0
while True:
    ok, im = cap.read()
    if not ok: break
    i += 1
    if i in (1, 24, 48, 72, 96, 120, 144, 168, 192): frames[i] = im
f1 = frames[1]; g = lambda im: cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32)
def red(im):      # Studio copy 1 Dec: under the pillow the stone is now in a DARK shadow, where one grain pixel can read as saturated red (frame 24 read +49.8 on one point). Dark pixels are not counted and single pixels are opened away.
    h = cv2.cvtColor(im, cv2.COLOR_BGR2HSV); m = (((h[..., 0] < 8) | (h[..., 0] > 168)) & (h[..., 1] > 110) & (h[..., 2] > 45)).astype(np.uint8); return cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
stone = [("stone left", 330.0, 1660.0), ("stone middle", 500.0, 1672.0), ("stone right", 660.0, 1684.0)]      # floor points in front of the pillow, 1080 frame
worst = 0.0; worst_s = 0.0; rows = []
for f, im in frames.items():
    rm = red(im); out = []
    for name, k in pts:
        x, y = proj4k(float(fc[k]), float(fr[k]), f); xi = int(round(x - 0.5)); col = rm[max(int(y) - 150, 0):int(y) + 150, xi - 1:xi + 2].any(1); yy = np.nonzero(col)[0]
        dv = (yy.max() + 1 + max(int(y) - 150, 0)) - y if len(yy) else float("nan"); out.append("%s %+5.1f" % (name, dv)); worst = max(worst, abs(dv)) if name != "right side" else worst
    so = []
    for name, u, v in stone:
        x1, y1 = proj4k(u, v, 1); x, y = proj4k(u, v, f); t = g(f1)[int(y1) - 40:int(y1) + 40, int(x1) - 70:int(x1) + 70]
        y0, x0 = int(y) - 40 - 30, int(x) - 70 - 30; win = g(im)[y0:y0 + 140, x0:x0 + 200]; r = cv2.matchTemplate(win, t, cv2.TM_CCOEFF_NORMED); _, mx, _, loc = cv2.minMaxLoc(r)
        so.append("%+d,%+d (%.2f)" % (loc[0] - 30 - (int(x1) - x1) + (int(x) - x), loc[1] - 30 - (int(y1) - y1) + (int(y) - y), mx)); worst_s = max(worst_s, abs(loc[1] - 30))
    print("frame %3d  pillow foot minus its stone point: %s  |  stone patches off the move (x,y, match): %s" % (f, ", ".join(out), "; ".join(so)), flush=True)
print("largest slide of the pillow's front edge on its stone: %.1f px at 4K (the right side face, a steep edge, is listed but not counted); the stone's own texture is within %.0f px of the move" % (worst, worst_s))
if chk:
    tiles = []
    for f in [k_ for k_ in (1, 96, 120, 192) if k_ in frames][:3]:      # Studio copy 1 Dec: a 120-frame file has no frame 192
        im = frames[f].copy(); x, y = proj4k(float(fc[20]), float(fr[20]), f); x, y = int(x), int(y)
        for name, k in pts: px, py = proj4k(float(fc[k]), float(fr[k]), f); cv2.drawMarker(im, (int(round(px)), int(round(py))), (0, 255, 255), cv2.MARKER_TILTED_CROSS, 14, 2)
        t = im[y - 260:y + 140, x - 150:x + 450]; cv2.putText(t, "frame %d" % f, (12, 34), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 255, 255), 2); tiles.append(t)
    cv2.imwrite(chk, np.hstack(tiles), [cv2.IMWRITE_JPEG_QUALITY, 92])
