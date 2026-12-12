"""A locked-off room (fight plate x his shadow) and his placed cut-out seen through a MOVING camera, $0.
The hall is built in Blender, so every pixel of the locked camera's picture has a real depth: each frame is carried
to the moving camera by that depth (true parallax: the columns slide against the back wall), and his cut-out is a
card at his own distance. Nothing generative; his pixels are resampled once, never redrawn.

usage: reproject_room.py <campath.json> <depth_dir d_0000 + d_0001..> <env_dir f_####.png> <fg_dir f_####.png RGBA16>
                         <out_passes_dir> <move name> [--focal 1564.45] [--cx 540] [--cy 926] [--him 2.33]
                         [--grow 2] [--only N,N] [--stats]
Writes <out>/<move>_env, <move>_fg, and scene_<move>.json (his depth and his card's corners per frame) for
scripts/edit/blender/comp_scene.py. Camera path: as hall/meditate_hall_build_v4.py --pass depth reads it.

Per frame: target pixel + target depth -> a point in space -> the locked camera's pixel. Seen there too (its depth
agrees with the locked camera's depth map)? Take the picture there. Hidden there (it was behind a column) or
outside the frame? It is a hole: filled along its row from the neighbour that lies on the same surface (nearest in
depth), never from the thing that hid it. Holes are counted and printed: a move that opens big holes is refused
by the numbers, not by eye."""
import argparse, json, os
import numpy as np, cv2

ap = argparse.ArgumentParser()
for a in ("campath", "depth", "env", "fg", "out", "move"): ap.add_argument(a)
ap.add_argument("--focal", type=float, default=1564.45); ap.add_argument("--cx", type=float, default=540.0); ap.add_argument("--cy", type=float, default=926.0)
ap.add_argument("--him", type=float, default=2.33); ap.add_argument("--grow", type=int, default=2)
ap.add_argument("--only", default=""); ap.add_argument("--stats", action="store_true")
A = ap.parse_args()
path = json.load(open(A.campath))["frames"]; N = len(path); W, H = 1080, 1920
F = A.focal; CX, CY = A.cx, A.cy
def rd_depth(p):
    d = cv2.imread(p, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535 * 50.0
    d[d <= 0.01] = 50.0                                   # nothing there: the sky
    if A.grow: d = cv2.erode(d, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * A.grow + 1, 2 * A.grow + 1)))   # near things a touch fatter
    return d
Zs = rd_depth(os.path.join(A.depth, "d_0000.png"))
uu, vv = np.meshgrid(np.arange(W, dtype=np.float32) + 0.5, np.arange(H, dtype=np.float32) + 0.5)
def pose(q):
    """R, C with X_source = R X_target + C, in picture axes (x right, y down, z forward)."""
    y, p = q.get("yaw", 0.0), q.get("pitch", 0.0)
    Ry = np.array([[np.cos(y), 0, np.sin(y)], [0, 1, 0], [-np.sin(y), 0, np.cos(y)]]); Rx = np.array([[1, 0, 0], [0, np.cos(p), -np.sin(p)], [0, np.sin(p), np.cos(p)]])
    S = np.diag([1.0, -1.0, -1.0])
    return S @ (Ry @ Rx) @ S, np.array([q["dx"], -q["dy"], q["dz"]])
for s in ("env", "fg"): os.makedirs(os.path.join(A.out, f"{A.move}_{s}"), exist_ok=True)
only = {int(v) for v in A.only.split(",")} if A.only else None
depth_pf, corners_pf, holes_pf = [], [], []
fg0 = cv2.imread(os.path.join(A.fg, "f_0001.png"), cv2.IMREAD_UNCHANGED); a0 = fg0[..., 3] > 32768; ys, xs = np.nonzero(a0)
cen = np.array([xs.mean() + 0.5, ys.mean() + 0.5]); sc0 = json.load(open(os.path.join(os.path.dirname(A.fg.rstrip("/")), "placement.json"))) if os.path.exists(os.path.join(os.path.dirname(A.fg.rstrip("/")), "placement.json")) else {}
Ks = np.array([[F, 0, CX], [0, F, CY], [0, 0, 1.0]])
_st = os.path.join(A.out, "scene_static.json")          # his card's corners in the locked camera (setup_comp_inputs.py)
CARD0 = np.array(json.load(open(_st))["card_corners_px_per_frame"][0]) if os.path.exists(_st) else np.array([[0, H], [W, H], [W, 0], [0, 0.0]])
for i in range(1, N + 1):
    q = path[i - 1]; R, C = pose(q); Ft = F * q.get("lens", 1.0); Kt = np.array([[Ft, 0, CX], [0, Ft, CY], [0, 0, 1.0]])
    # his card: the plane z = him in the locked camera, a homography into the moving one
    Hm = Kt @ R.T @ (A.him * np.eye(3) - np.outer(C, [0, 0, 1.0])) @ np.linalg.inv(Ks)
    pc = R.T @ (A.him * np.linalg.inv(Ks) @ np.array([cen[0], cen[1], 1.0]) - C); depth_pf.append(float(pc[2]))
    cr = np.hstack([CARD0, np.ones((4, 1))]) @ Hm.T; corners_pf.append((cr[:, :2] / cr[:, 2:]).tolist())
    if only and i not in only: continue
    Zt = rd_depth(os.path.join(A.depth, f"d_{i:04d}.png"))
    X = np.stack([(uu - CX) / Ft * Zt, (vv - CY) / Ft * Zt, Zt], -1) @ R.T + C           # the point, in the locked camera
    zs = X[..., 2]; us = F * X[..., 0] / zs + CX; vs = F * X[..., 1] / zs + CY
    inside = (us > 0.5) & (us < W - 0.5) & (vs > 0.5) & (vs < H - 0.5) & (zs > 0.05)
    mx, my = (us - 0.5).astype(np.float32), (vs - 0.5).astype(np.float32)
    zseen = cv2.remap(Zs, mx, my, cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE)
    hidden = zs > zseen * 1.04 + 0.06                     # something nearer stood in front of this point
    hole = ~inside | hidden
    env = cv2.imread(os.path.join(A.env, f"f_{i:04d}.png"), cv2.IMREAD_UNCHANGED).astype(np.float32)
    out = cv2.remap(env, mx, my, cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE); np.clip(out, 0, 65535, out=out)
    if hole.any():
        # fill each hole pixel from its row: the nearest seen pixel to the left or to the right, whichever lies at the
        # depth nearest its own (the same surface carried on, never the column that hid it)
        idx = np.arange(W)[None, :].repeat(H, 0)
        left = np.maximum.accumulate(np.where(~hole, idx, -1), axis=1)
        right = np.minimum.accumulate(np.where(~hole, idx, 10 ** 6)[:, ::-1], axis=1)[:, ::-1]
        rows = np.arange(H)[:, None].repeat(W, 1); lz = np.where(left >= 0, Zt[rows, np.clip(left, 0, W - 1)], np.inf); rz = np.where(right < W, Zt[rows, np.clip(right, 0, W - 1)], np.inf)
        use_left = np.abs(np.log(lz / Zt)) <= np.abs(np.log(rz / Zt)); use_left |= ~(right < W); use_left &= left >= 0
        src = np.where(use_left, np.clip(left, 0, W - 1), np.clip(right, 0, W - 1))
        fill = out[rows, src]
        got = (left >= 0) | (right < W)
        soft = cv2.GaussianBlur(np.where(hole[..., None], fill, out), (0, 0), sigmaX=0.6, sigmaY=2.0)   # break the row streaks
        out = np.where((hole & got)[..., None], soft, out)
    holes_pf.append((i, float(hidden[inside].mean() if inside.any() else 0), float((~inside).mean())))
    cv2.imwrite(os.path.join(A.out, f"{A.move}_env", f"f_{i:04d}.png"), out.round().astype(np.uint16))
    fg = cv2.imread(os.path.join(A.fg, f"f_{i:04d}.png"), cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
    pm = np.dstack([fg[..., :3] * fg[..., 3:], fg[..., 3]])
    Hpix = np.array([[1, 0, -0.5], [0, 1, -0.5], [0, 0, 1.0]]) @ Hm @ np.array([[1, 0, 0.5], [0, 1, 0.5], [0, 0, 1.0]])
    w = cv2.warpPerspective(pm, Hpix, (W, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    al = np.clip(w[..., 3:], 0, 1); col = np.where(al > 1e-4, w[..., :3] / np.maximum(al, 1e-4), 0)
    cv2.imwrite(os.path.join(A.out, f"{A.move}_fg", f"f_{i:04d}.png"), (np.clip(np.dstack([col, al]), 0, 1) * 65535).round().astype(np.uint16))
    if A.stats or i % 24 == 0: print(f"frame {i}: hidden-then-seen {holes_pf[-1][1] * 100:.2f} % of the frame, outside the plate {holes_pf[-1][2] * 100:.2f} %, his depth {depth_pf[-1]:.3f} m", flush=True)
S0 = {}
for cand in (os.path.join(A.out, "scene_static.json"),):
    if os.path.exists(cand): S0 = json.load(open(cand))
S0.update({"performer_depth_per_frame": depth_pf, "card_corners_px_per_frame": corners_pf, "move": A.move, "campath": os.path.abspath(A.campath)})
json.dump(S0, open(os.path.join(A.out, f"scene_{A.move}.json"), "w"))
if holes_pf:
    h = np.array(holes_pf); print(f"frames {len(h)}; worst hidden-then-seen {h[:, 1].max() * 100:.2f} % (frame {int(h[h[:, 1].argmax(), 0])}); worst outside the plate {h[:, 2].max() * 100:.2f} % (frame {int(h[h[:, 2].argmax(), 0])})")
