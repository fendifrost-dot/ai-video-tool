"""Two-Benz split screen (Fendi, 21 Nov 2026): yellow Benz, Hill Country, day on TOP; grey Benz, Lake Shore Drive, night at the BOTTOM.
Both strips are his own Gemini clips, 1920x538 each; the TOP strip is turned 180 degrees (upside down), the bottom is right side up (Fendi, 21 Nov: 'The top split screen should be upside down'), with a 4 px black line (the layout of his approved split screen 90f8077a).
The dealer plate on each car is found per frame (a white blob near the expected place) and blurred.
usage: build_split.py <yellow.mp4> <grey.mp4> <out_dir> <first_frame> <n_frames>"""
import sys, os, json
import cv2, numpy as np

yel, gry, out, f0, n = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
os.makedirs(out + "/f", exist_ok=True); os.makedirs(out + "/dbg", exist_ok=True)
FPS = 24.0
# plate centre (x, y) and half size (w, h) seen at 7.6 s and 9.9 s, the prior for the search
PRI = {"y": ((880, 491, 30, 24), (682, 458, 20, 13)), "g": ((560, 467, 46, 25), (470, 469, 34, 21))}
# top row of the 1280 x 358.67 strip at the first and last frame
Y0 = {"y": (205.0, 134.0), "g": (238.0, 212.0)}


def frames(p):
    c = cv2.VideoCapture(p); c.set(cv2.CAP_PROP_POS_FRAMES, f0); r = []
    for _ in range(n):
        ok, f = c.read(); assert ok, p; r.append(f)
    return r


def find_plate(f, key, px, py, pw, ph):
    """The plate on one frame: the plate-shaped pale blob nearest the expected place."""
    R = 60; x0, y0 = max(int(px - pw - R), 0), max(int(py - ph - R), 0); roi = f[y0:int(py + ph + R), x0:int(px + pw + R)]
    hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
    m = ((hsv[..., 2] > (150 if key == "g" else 160)) & (hsv[..., 1] < (70 if key == "g" else 80))).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    k, lab, st, cen = cv2.connectedComponentsWithStats(m); best = None
    for j in range(1, k):
        x, y, w, h, ar = st[j]
        if not (1.2 * pw <= w <= 3.0 * pw and 1.2 * ph <= h <= 3.0 * ph) or ar < (0.3 if key == "g" else 0.6) * w * h: continue
        d = np.hypot(cen[j][0] + x0 - px, cen[j][1] + y0 - py)
        if best is None or d < best[0]: best = (d, x + x0, y + y0, w, h)
    assert best is not None, f"{key}: no plate near {px:.0f},{py:.0f}"
    return best[1:]


def plate_boxes(fr, key):
    """Start and end boxes found on the frame; in between the plate is followed frame to frame (template match),
    its size running evenly from the start size to the end size."""
    a, b = PRI[key]; t76, t99 = 7.6, 9.9
    pri = lambda i: [a[k] + (b[k] - a[k]) * (((f0 + i) / FPS - t76) / (t99 - t76)) for k in range(4)]
    s0 = find_plate(fr[0], key, *pri(0)); s1 = find_plate(fr[-1], key, *pri(n - 1))
    cx, cy = s0[0] + s0[2] / 2, s0[1] + s0[3] / 2; out = []; worst = 1.0
    for i, f in enumerate(fr):
        u = i / (n - 1); w = s0[2] + (s1[2] - s0[2]) * u; h = s0[3] + (s1[3] - s0[3]) * u
        if i:
            g0 = cv2.cvtColor(fr[i - 1], cv2.COLOR_BGR2GRAY); g1 = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
            tw, th = int(w / 2 + 6), int(h / 2 + 6); X, Y = int(round(cx)), int(round(cy)); S = 14
            tpl = g0[Y - th:Y + th, X - tw:X + tw]; win = g1[Y - th - S:Y + th + S, X - tw - S:X + tw + S]
            r = cv2.matchTemplate(win, tpl, cv2.TM_CCOEFF_NORMED); _, mx, _, loc = cv2.minMaxLoc(r)
            cx, cy = X + loc[0] - S, Y + loc[1] - S; worst = min(worst, mx)
        out.append((cx - w / 2, cy - h / 2, w, h))
    err = np.hypot(cx - (s1[0] + s1[2] / 2), cy - (s1[1] + s1[3] / 2))
    print(f"{key}: start box {tuple(int(v) for v in s0)}, end box {tuple(int(v) for v in s1)}, tracked end off by {err:.1f} px, worst match {worst:.2f}")
    assert err < 6, f"{key}: the track left the plate"
    arr = np.array(out, float)
    sm = np.stack([np.convolve(np.pad(arr[:, k], 2, mode="edge"), np.ones(5) / 5, "valid") for k in range(4)], 1)
    return sm, n


def blur_plate(f, bx):
    x, y, w, h = bx; pad = 0.35
    x0, y0, x1, y1 = int(x - w * pad), int(y - h * pad), int(np.ceil(x + w * (1 + pad))), int(np.ceil(y + h * (1 + pad)))
    x0, y0 = max(x0, 0), max(y0, 0)
    roi = f[y0:y1, x0:x1].astype(np.float32)
    s = max(h * 0.55, 6.0)
    bl = cv2.GaussianBlur(roi, (0, 0), s)
    m = np.zeros(roi.shape[:2], np.float32)
    cv2.rectangle(m, (int(x - x0 - w * 0.12), int(y - y0 - h * 0.12)), (int(x - x0 + w * 1.12), int(y - y0 + h * 1.12)), 1.0, -1)
    m = cv2.GaussianBlur(m, (0, 0), max(h * 0.12, 1.5))[..., None]
    f = f.copy(); f[y0:y1, x0:x1] = np.clip(roi * (1 - m) + bl * m, 0, 255).astype(np.uint8)
    return f


def strip(f, y0):
    M = np.float32([[1.5, 0, 0], [0, 1.5, -1.5 * y0]])
    return cv2.warpAffine(f, M, (1920, 538), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)


Y, G = frames(yel), frames(gry)
by, ny = plate_boxes(Y, "y"); bg, ng = plate_boxes(G, "g")
print(f"plate found: yellow {ny}/{n}, grey {ng}/{n}")
log = []
for i in range(n):
    u = i / (n - 1); u = u * u * (3 - 2 * u)
    yy = Y0["y"][0] + (Y0["y"][1] - Y0["y"][0]) * u; gy = Y0["g"][0] + (Y0["g"][1] - Y0["g"][0]) * u
    a = cv2.rotate(strip(blur_plate(Y[i], by[i]), yy), cv2.ROTATE_180); b = strip(blur_plate(G[i], bg[i]), gy)
    fr = np.zeros((1080, 1920, 3), np.uint8); fr[:538] = a; fr[542:] = b
    cv2.imwrite(f"{out}/f/f_{i:04d}.png", fr)
    if i % 8 == 0 or i == n - 1:
        d = np.vstack([Y[i].copy(), G[i].copy()])
        for bx, off in ((by[i], 0), (bg[i], 720)):
            x, y, w, h = [int(round(v)) for v in bx]; cv2.rectangle(d, (x, y + off), (x + w, y + h + off), (0, 255, 0), 1)
        cv2.imwrite(f"{out}/dbg/box_{i:04d}.jpg", cv2.resize(d, (640, 720)))
    log.append({"i": i, "yellow_y0": round(yy, 2), "grey_y0": round(gy, 2), "yellow_plate": [round(v, 1) for v in by[i]], "grey_plate": [round(v, 1) for v in bg[i]]})
json.dump({"first_frame": f0, "frames": n, "fps": FPS, "rows": log}, open(out + "/split_log.json", "w"), indent=1)
