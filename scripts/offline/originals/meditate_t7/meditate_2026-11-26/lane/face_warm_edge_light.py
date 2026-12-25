"""v7 steps on his colour-matched cut-out (Meditate handoff v3, 27 Nov 2026, section 1A), $0. Colour only.
usage: face_warm_edge_light.py <graded fg dir> <ungraded fg dir> <room dir> <out dir> [--back 0.6] [--wrap 0.15]
        [--wrap-px 4] [--rim 0.04] [--rim-px 2] [--frames N]
1. Face warmth: the colour match left his skin grey. On the skin of his FACE, scalp and neck only (skin hue, the
   connected patch that holds his face; his hands, robe and trim are not touched) the pixel goes --back of the way
   to what it was in his take. It can never be warmer or redder than his own footage: no red is added.
2. Light wrap, frame-left (the open side: sky and stone): inside his outline, the --wrap-px px that face left take
   --wrap of the blurred room as a screen (PROBLEM_INDEX: wrap at most 0.15).
3. Warm rim, frame-right (the lantern side): the --rim-px px that face right get a little pale amber light
   (--rim, linear; amber 1.0, 0.9, 0.7, so green rises with red: no red cast).
His shape, alpha and everything inside the outline bands and the face patch are untouched."""
import argparse, glob, os
import numpy as np, cv2
ap = argparse.ArgumentParser()
for a in ("graded", "plain", "room", "out"): ap.add_argument(a)
ap.add_argument("--back", type=float, default=0.6); ap.add_argument("--wrap", type=float, default=0.15); ap.add_argument("--wrap-px", type=int, default=4)
ap.add_argument("--rim", type=float, default=0.04); ap.add_argument("--rim-px", type=int, default=2); ap.add_argument("--frames", type=int, default=0)
A = ap.parse_args(); os.makedirs(A.out, exist_ok=True)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
files = sorted(glob.glob(os.path.join(A.graded, "f_*.png")))
if A.frames: files = files[:A.frames]
amber = np.array([0.7, 0.9, 1.0], np.float32)          # BGR
rep = []
for p in files:
    n = os.path.basename(p)
    g = cv2.imread(p, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535; o = cv2.imread(os.path.join(A.plain, n), cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
    room = cv2.imread(os.path.join(A.room, n)).astype(np.float32) / 255
    a = g[..., 3]; solid = a > 0.5
    # 1. the face patch: skin hue in his TAKE's colours, the connected patch nearest the top of him
    hsv = cv2.cvtColor(o[..., :3], cv2.COLOR_BGR2HSV); skin = ((hsv[..., 0] > 4) & (hsv[..., 0] < 36) & (hsv[..., 1] > 0.18) & (hsv[..., 2] > 0.10) & solid).astype(np.uint8)
    skin = cv2.morphologyEx(skin, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    k, lab, st, _ = cv2.connectedComponentsWithStats(skin)
    face = np.zeros(a.shape, np.float32)
    if k > 1:
        big = [q for q in range(1, k) if st[q, cv2.CC_STAT_AREA] > 400]
        if big:
            top = min(big, key=lambda q: st[q, cv2.CC_STAT_TOP]); face = cv2.GaussianBlur((lab == top).astype(np.float32), (0, 0), 3.0)
    rgb = g[..., :3] * (1 - A.back * face[..., None]) + o[..., :3] * (A.back * face[..., None])
    # 2 and 3. the outline bands by the side they face
    s8 = solid.astype(np.uint8)
    left = (s8 & ~np.roll(s8, A.wrap_px, axis=1) & 1).astype(np.float32); left[:, :A.wrap_px] = 0     # the px to the LEFT is outside
    right = (s8 & ~np.roll(s8, -A.rim_px, axis=1) & 1).astype(np.float32); right[:, -A.rim_px:] = 0
    left = cv2.GaussianBlur(left, (0, 0), 1.0) * solid; right = cv2.GaussianBlur(right, (0, 0), 0.7) * solid
    L = lin(rgb); wide = lin(cv2.GaussianBlur(room, (0, 0), 30.0))
    scr = 1 - (1 - np.clip(L, 0, 1)) * (1 - wide)
    L = L * (1 - A.wrap * left[..., None]) + scr * (A.wrap * left[..., None])
    L = L + A.rim * right[..., None] * amber
    out = np.dstack([np.clip(srgb(L), 0, 1), a])
    cv2.imwrite(os.path.join(A.out, n), (out * 65535).round().astype(np.uint16))
    fm = face > 0.6
    if fm.any():
        f0, f1, f2 = o[..., :3][fm].mean(0)[::-1], g[..., :3][fm].mean(0)[::-1], out[..., :3][fm].mean(0)[::-1]
        rep.append((f0[0] / f0[1], f1[0] / f1[1], f2[0] / f2[1], int(fm.sum())))
r = np.array(rep)
print(f"frames {len(files)}; face patch found on {len(r)} (median {int(np.median(r[:, 3]))} px); face red/green: his take {r[:, 0].mean():.3f}, colour-matched {r[:, 1].mean():.3f}, now {r[:, 2].mean():.3f} (never above his take: {bool((r[:, 2] <= r[:, 0] + 1e-3).all())})")
