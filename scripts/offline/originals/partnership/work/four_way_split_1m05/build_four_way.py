"""Four-way split screen for the gap at 1:05.10-1:09.94 (Fendi, 22 Nov 2026): "a four-way split screen, two Lexuses, the two Benzes,
have the corner just alternate Mercedes, Lexus, top Mercedes, Lexus, bottom ... left top corner upside down, right top corner right
side up, left bottom corner right side up, right bottom corner upside down. We can use the same scenes and actually have all the cars
going in reverse, have the frame reversed. Use the same shots we used for those cars for the previous clips."
  top left  = yellow Benz, Hill Country, day (his Gemini clip)      UPSIDE DOWN     top right    = white Lexus, Smokies, day      right side up
  bottom left = grey Benz, Lake Shore Drive, night (his Gemini clip) right side up  bottom right = green Lexus, the Loop, night   UPSIDE DOWN
Each quadrant is the same driving shot as in the two split screens (the camera move those stretches were cut from), played BACKWARDS:
116 frames. Benz clips are 24 fps (frames 124-239); the Lexus clips are 30 fps played frame for frame (frames 30-145), as in their split.
The dealer plates on the Benzes are followed frame to frame from the box found on frame 192 (both ways) and blurred while they are in view.
usage: build_four_way.py <yellow.mp4> <grey.mp4> <white.mp4> <green.mp4> <out dir>"""
import sys, os, json
import cv2, numpy as np
yel, gry, wht, grn, out = sys.argv[1:6]; os.makedirs(out + "/f", exist_ok=True); os.makedirs(out + "/dbg", exist_ok=True); N = 116
def rd(p, a, b):
    c = cv2.VideoCapture(p); c.set(cv2.CAP_PROP_POS_FRAMES, a); F = []
    for _ in range(a, b + 1):
        ok, f = c.read(); assert ok, (p, a, b); F.append(f)
    return F
def find_plate(f, key, px, py, pw, ph):
    R = 60; x0, y0 = max(int(px - pw - R), 0), max(int(py - ph - R), 0); roi = f[y0:int(py + ph + R), x0:int(px + pw + R)]
    hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
    m = ((hsv[..., 2] > (150 if key == "g" else 160)) & (hsv[..., 1] < (70 if key == "g" else 80))).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8)); k, lab, st, cen = cv2.connectedComponentsWithStats(m); best = None
    for j in range(1, k):
        x, y, w, h, ar = st[j]
        if not (1.2 * pw <= w <= 3.0 * pw and 1.2 * ph <= h <= 3.0 * ph) or ar < (0.3 if key == "g" else 0.6) * w * h: continue
        d = np.hypot(cen[j][0] + x0 - px, cen[j][1] + y0 - py)
        if best is None or d < best[0]: best = (d, x + x0, y + y0, w, h)
    assert best is not None, key; return best[1:]
PRI = {"y": (840, 484, 28, 19), "g": (560, 467, 46, 25)}          # the plate's place on frame 192 (centre, half size), as in build_split.py
def plate_track(F, key, a0=124, k0=192):
    """box per frame index (None where the plate is not in view): forward from frame 192 to the end, backward to where the match fails"""
    s0 = find_plate(F[k0 - a0], key, *PRI[key]); boxes = {k0: s0}
    for step in (1, -1):
        cx, cy, w, h = s0[0] + s0[2] / 2, s0[1] + s0[3] / 2, float(s0[2]), float(s0[3]); k = k0; bad = 0
        while a0 <= k + step <= a0 + len(F) - 1:
            g0 = cv2.cvtColor(F[k - a0], cv2.COLOR_BGR2GRAY); g1 = cv2.cvtColor(F[k + step - a0], cv2.COLOR_BGR2GRAY); H, W = g0.shape
            w *= (0.992 if step > 0 else 1.010); h *= (0.992 if step > 0 else 1.010)        # it shrinks as the car leaves, grows going back
            tw, th = int(w / 2 + 8), int(h / 2 + 8); S = 18; X, Y = int(round(cx)), int(round(cy))
            if X - tw - S < 0 or Y - th - S < 0 or X + tw + S >= W or Y + th + S >= H: break
            r = cv2.matchTemplate(g1[Y - th - S:Y + th + S, X - tw - S:X + tw + S], g0[Y - th:Y + th, X - tw:X + tw], cv2.TM_CCOEFF_NORMED); _, mx, _, loc = cv2.minMaxLoc(r)
            bad = bad + 1 if mx < 0.55 else 0
            if bad >= 3: break
            cx, cy = X + loc[0] - S, Y + loc[1] - S; k += step; boxes[k] = (cx - w / 2, cy - h / 2, w, h)
    return boxes
def blur_plate(f, bx):
    x, y, w, h = bx; pad = 0.45; H, W = f.shape[:2]
    x0, y0, x1, y1 = int(max(x - w * pad, 0)), int(max(y - h * pad, 0)), int(min(np.ceil(x + w * (1 + pad)), W)), int(min(np.ceil(y + h * (1 + pad)), H))
    roi = f[y0:y1, x0:x1].astype(np.float32); bl = cv2.GaussianBlur(roi, (0, 0), max(h * 0.6, 6.0)); m = np.zeros(roi.shape[:2], np.float32)
    cv2.rectangle(m, (int(x - x0 - w * 0.18), int(y - y0 - h * 0.18)), (int(x - x0 + w * 1.18), int(y - y0 + h * 1.18)), 1.0, -1)
    m = cv2.GaussianBlur(m, (0, 0), max(h * 0.14, 1.5))[..., None]; g = f.copy(); g[y0:y1, x0:x1] = np.clip(roi * (1 - m) + bl * m, 0, 255).astype(np.uint8); return g
Y, G = rd(yel, 124, 239), rd(gry, 124, 239); Wh, Gr = rd(wht, 30, 145), rd(grn, 30, 145)
by, bg = plate_track(Y, "y"), plate_track(G, "g")
print("yellow plate followed on frames %d-%d, grey on %d-%d (of 124-239)" % (min(by), max(by), min(bg), max(bg)))
def quad(f, flip):
    q = cv2.resize(f, (958, 538), interpolation=cv2.INTER_AREA); return cv2.rotate(q, cv2.ROTATE_180) if flip else q
for j in range(N):
    i = N - 1 - j                                                                              # backwards
    y = blur_plate(Y[i], by[124 + i]) if 124 + i in by else Y[i]; g = blur_plate(G[i], bg[124 + i]) if 124 + i in bg else G[i]
    fr = np.zeros((1080, 1920, 3), np.uint8)
    fr[:538, :958] = quad(y, True); fr[:538, 962:] = quad(Wh[i], False); fr[542:, :958] = quad(g, False); fr[542:, 962:] = quad(Gr[i], True)
    cv2.imwrite(f"{out}/f/f_{j:04d}.png", fr)
    if i % 13 == 0:
        d = np.hstack([cv2.resize(Y[i], (640, 360)), cv2.resize(G[i], (640, 360))])
        for bx, off, key in ((by.get(124 + i), 0, "y"), (bg.get(124 + i), 640, "g")):
            if bx is not None: x, y0, w, h = [v / 2 for v in bx]; cv2.rectangle(d, (int(x + off), int(y0)), (int(x + w + off), int(y0 + h)), (0, 255, 0), 1)
        cv2.putText(d, f"src {124 + i}", (6, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 255), 2); cv2.imwrite(f"{out}/dbg/b_{124 + i:04d}.jpg", d)
json.dump({"frames": N, "order": "reversed", "yellow_plate_frames": [min(by), max(by)], "grey_plate_frames": [min(bg), max(bg)]}, open(out + "/four_way_log.json", "w"))
