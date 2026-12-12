"""Point tracks (KLT, forward-backward checked) through every frame of the lighting clip, and the grey panel's
corners wherever it shows. 1080x1920 copies. $0.
usage: clip_tracks.py <frames dir> <out.npz>"""
import sys, os, glob, numpy as np, cv2
src, outp = sys.argv[1], sys.argv[2]
files = sorted(glob.glob(os.path.join(src, "f_*.jpg"))); N = len(files)
lk = dict(winSize=(31, 31), maxLevel=5, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 40, 0.01))
TARGET, MIND = 1400, 14
def panel(bgr):
    g = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float32); hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    m = ((hsv[..., 1] < 45) & (g > 60) & (g < 155)).astype(np.uint8); m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m); best = None
    for k in range(1, n):
        x, y, w, h, a = st[k]
        if a < 6000 or h < 1.6 * w or x <= 2 or y <= 2 or x + w >= 1078 or y + h >= 1918: continue
        pm = cv2.morphologyEx((lab == k).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8))
        cnt = max(cv2.findContours(pm, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)
        rect = cv2.minAreaRect(cnt); ra = rect[1][0] * rect[1][1]
        if ra <= 0 or cv2.contourArea(cnt) / ra < 0.93: continue
        asp = max(rect[1]) / max(min(rect[1]), 1)
        if not 1.7 < asp < 3.4: continue
        if best is None or a > best[0]: best = (a, cnt[:, 0, :].astype(np.float64), g)
    if best is None: return None
    _, cnt, g = best; box = cv2.boxPoints(cv2.minAreaRect(cnt.astype(np.float32)))
    box = box[np.argsort(np.arctan2(box[:, 1] - box[:, 1].mean(), box[:, 0] - box[:, 0].mean()))]
    lines = []
    for i in range(4):
        a, b = box[i], box[(i + 1) % 4]; L = np.linalg.norm(b - a); t = (b - a) / L; nrm = np.array([-t[1], t[0]])
        s = (cnt - a) @ t / L; dist = np.abs((cnt - a) @ nrm); sel = cnt[(s > 0.15) & (s < 0.85) & (dist < 7)]
        if len(sel) < 8: return None
        pts = []
        for p in sel[::2]:
            xs = np.clip(np.round(p[0] + np.arange(-5, 6) * nrm[0]).astype(int), 0, 1079); ys = np.clip(np.round(p[1] + np.arange(-5, 6) * nrm[1]).astype(int), 0, 1919)
            gr = np.abs(np.diff(cv2.GaussianBlur(g[ys, xs][None, :], (1, 3), 0.8)[0])); j = int(gr.argmax()); off = 0.0
            if 0 < j < len(gr) - 1:
                den = gr[j - 1] - 2 * gr[j] + gr[j + 1]; off = 0.5 * (gr[j - 1] - gr[j + 1]) / den if den else 0.0
            pts.append(p + (j - 5 + 0.5 + off) * nrm)
        vx, vy, x0, y0 = cv2.fitLine(np.array(pts, np.float32), cv2.DIST_HUBER, 0, 0.01, 0.01).ravel(); lines.append(np.cross([x0, y0, 1.0], [x0 + vx, y0 + vy, 1.0]))
    c = []
    for i in range(4): p = np.cross(lines[i - 1], lines[i]); c.append(p[:2] / p[2])
    return np.array(c)                                                    # TL, TR, BR, BL
obs_t, obs_f, obs_xy = [], [], []; pan = np.full((N, 4, 2), np.nan)
prev = None; pts = np.zeros((0, 2), np.float32); ids = np.zeros(0, np.int64); nid = 0
for i, p in enumerate(files):
    bgr = cv2.imread(p); g = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    c = panel(bgr)
    if c is not None: pan[i] = c
    if prev is not None and len(pts):
        nxt, st, _ = cv2.calcOpticalFlowPyrLK(prev, g, pts, None, **lk); back, st2, _ = cv2.calcOpticalFlowPyrLK(g, prev, nxt, None, **lk)
        ok = (st[:, 0] == 1) & (st2[:, 0] == 1) & (np.linalg.norm(back - pts, axis=1) < 1.0) & (nxt[:, 0] > 4) & (nxt[:, 0] < 1076) & (nxt[:, 1] > 4) & (nxt[:, 1] < 1916)
        pts, ids = nxt[ok], ids[ok]
    # top up where the picture has no tracked point
    if len(pts) < TARGET:
        mask = np.full(g.shape, 255, np.uint8)
        for x, y in pts: cv2.circle(mask, (int(x), int(y)), MIND, 0, -1)
        mask[g > 245] = 0                                                # never on a blown-out lamp
        new = cv2.goodFeaturesToTrack(g, TARGET - len(pts), 0.004, MIND, mask=mask, blockSize=7)
        if new is not None:
            new = new[:, 0, :]; pts = np.vstack([pts, new]) if len(pts) else new; ids = np.concatenate([ids, np.arange(nid, nid + len(new))]); nid += len(new)
    obs_t.append(ids.copy()); obs_f.append(np.full(len(ids), i)); obs_xy.append(pts.copy()); prev = g
    if i % 48 == 0: print(f"frame {i} ({i / 24:.1f}s): {len(pts)} points alive, panel {'yes' if c is not None else 'no'}", flush=True)
T = np.concatenate(obs_t); Fr = np.concatenate(obs_f); XY = np.concatenate(obs_xy)
np.savez(outp, track=T, frame=Fr, xy=XY, panel=pan, n_frames=N)
ln = np.bincount(T); print("tracks", len(ln), "; median length", np.median(ln), "; longer than 24 frames:", int((ln > 24).sum()))
# how many points carry over each one-second step: the weak links
for a in range(0, N - 24, 24):
    s0 = set(T[Fr == a].tolist()); s1 = set(T[Fr == a + 24].tolist()); print(f"  {a / 24:4.0f}s -> {a / 24 + 1:4.0f}s: {len(s0 & s1):5d} points carried over", end="\n" if (a // 24) % 4 == 3 else "")
vis = np.isfinite(pan[:, 0, 0]); print("\npanel seen on frames:", int(vis.sum()), "; runs:", [(int(a), int(b)) for a, b in zip(np.flatnonzero(np.diff(np.r_[0, vis.astype(int)]) == 1), np.flatnonzero(np.diff(np.r_[vis.astype(int), 0]) == -1))])
