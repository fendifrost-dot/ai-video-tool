"""Ambulance and hospital montage v2 (Partnership, 1:09.94-1:16.52), from the three Wan clips, at real speed, 24 fps.
Fendi, 22 Nov 2026: "blur his face even though you can't see it": the patient's head is followed in every cut
(template match frame to frame from a point read on the frame) and blurred with a soft-edged ellipse.
usage: build_montage.py <dir with street/inside/hall _wan3_raw.mp4> <out dir>"""
import sys, os, json
import cv2, numpy as np
D, out = sys.argv[1], sys.argv[2]; os.makedirs(out + "/f", exist_ok=True); os.makedirs(out + "/dbg", exist_ok=True)
def rd(name):
    c = cv2.VideoCapture(f"{D}/{name}_wan3_raw.mp4"); F = []
    while True:
        ok, f = c.read()
        if not ok: break
        F.append(f)
    return F
CL = {k: rd(k) for k in ("street", "inside", "hall")}
# cut list: clip, first source frame, output frames, head centre at that frame (source px), blur radius (source px)
CUTS = [("street", 9, 22, (1336, 596), 34), ("inside", 15, 22, (1180, 340), 95), ("street", 90, 21, (1138, 524), 34), ("inside", 60, 22, None, 95),
        ("hall", 78, 22, (954, 570), 46), ("inside", 108, 22, None, 95), ("hall", 106, 27, None, 46)]
def track(F, a, b, p, R):
    """centre per frame a..b, following the patch around p frame to frame"""
    cx, cy = p; pts = {a: (cx, cy)}; T = int(R * 1.3) + 16; S = 28
    for i in range(a + 1, b + 1):
        g0 = cv2.cvtColor(F[i - 1], cv2.COLOR_BGR2GRAY); g1 = cv2.cvtColor(F[i], cv2.COLOR_BGR2GRAY); H, W = g0.shape
        X, Y = int(round(min(max(cx, T + S), W - T - S))), int(round(min(max(cy, T + S), H - T - S)))
        tpl = g0[Y - T:Y + T, X - T:X + T]; win = g1[Y - T - S:Y + T + S, X - T - S:X + T + S]
        r = cv2.matchTemplate(win, tpl, cv2.TM_CCOEFF_NORMED); _, mx, _, loc = cv2.minMaxLoc(r)
        cx, cy = cx + loc[0] - S, cy + loc[1] - S; pts[i] = (cx, cy)
    return pts
def blur(f, c, R):
    x, y = c; H, W = f.shape[:2]; x0, y0, x1, y1 = int(max(x - 2 * R, 0)), int(max(y - 2 * R, 0)), int(min(x + 2 * R, W)), int(min(y + 2 * R, H))
    roi = f[y0:y1, x0:x1].astype(np.float32); bl = cv2.GaussianBlur(roi, (0, 0), R * 0.5)
    m = np.zeros(roi.shape[:2], np.float32); cv2.ellipse(m, (int(x - x0), int(y - y0)), (int(R), int(R * 0.9)), 0, 0, 360, 1.0, -1)
    m = cv2.GaussianBlur(m, (0, 0), R * 0.22)[..., None]; g = f.copy(); g[y0:y1, x0:x1] = np.clip(roi * (1 - m) + bl * m, 0, 255).astype(np.uint8); return g
tracks = {}; last = {}
# one continuous track per clip stretch, so a later cut of the same clip starts where the track is
tracks["street_a"] = track(CL["street"], 9, 40, (1336, 596), 34); tracks["street_b"] = track(CL["street"], 90, 120, (1138, 524), 34)
tracks["inside"] = track(CL["inside"], 15, 140, (1180, 340), 95); tracks["hall"] = track(CL["hall"], 78, 142, (954, 570), 46)
def centre(clip, k):
    if clip == "street": return (tracks["street_a"] if k <= 40 else tracks["street_b"])[k]
    return tracks[clip][k]
n = 0; rng = np.random.default_rng(3); log = []
for ci, (clip, a, m, _, R) in enumerate(CUTS):
    for j in range(m):
        k = int(round(a + j * 1.25)); c = centre(clip, k); f = blur(CL[clip][k], c, R)
        f = cv2.resize(f, (1937, 1080), interpolation=cv2.INTER_LANCZOS4)[:, 8:1928]
        f = np.clip(f.astype(np.float32) + rng.normal(0, 2.2, f.shape[:2] + (1,)).astype(np.float32), 0, 255).astype(np.uint8)     # a little sensor noise over the whole frame
        cv2.imwrite(f"{out}/f/f_{n:04d}.png", f)
        if j in (0, m - 1):
            d = cv2.resize(CL[clip][k], (642, 358)); cv2.circle(d, (int(c[0] / 3), int(c[1] / 3)), int(R / 3), (0, 255, 0), 1); cv2.putText(d, f"cut {ci + 1} {clip} f{k}", (6, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 255, 255), 2); cv2.imwrite(f"{out}/dbg/c{ci + 1}_{j:02d}.jpg", d)
        log.append([n, clip, k, round(c[0], 1), round(c[1], 1), R]); n += 1
json.dump({"cuts": [list(c[:3]) for c in CUTS], "frames": log}, open(out + "/montage_log.json", "w")); print("frames", n)
