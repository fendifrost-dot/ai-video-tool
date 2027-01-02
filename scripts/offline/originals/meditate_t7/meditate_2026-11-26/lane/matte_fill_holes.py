"""His matte with its HOLES filled where the hole does not show the room behind him, frame by frame, add-only, $0.
usage: matte_fill_holes.py <take.mp4> <alpha.mp4> <out_alpha.mp4> [--wall-s 45] [--wall-v 120] [--max-px 40000]
A hole = a region the matte leaves out (alpha < 0.5) that is closed in by his solid matte on every side (it does not
reach the frame's border through other left-out pixels). A real gap (between his arm and his body) shows the room's
light wall through it; a dropped piece of HIM (the underside of a cuff, a fold) does not. So: a hole whose pixels in
the take are mostly NOT wall (saturation > --wall-s or value < --wall-v) is filled; a hole that shows the wall is
left open. Nothing outside a hole changes; nothing is carried between frames; it only adds.
A TEST (28 Nov 2026), not in the problem index: the two colour keys tried first added specks and cushion folds."""
import argparse, subprocess
import numpy as np, cv2
ap = argparse.ArgumentParser(); ap.add_argument("take"); ap.add_argument("alpha"); ap.add_argument("out")
ap.add_argument("--wall-s", type=int, default=45); ap.add_argument("--wall-v", type=int, default=120); ap.add_argument("--max-px", type=int, default=40000)
A = ap.parse_args()
wh = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "csv=p=0", A.take], capture_output=True, text=True).stdout.strip().split(",")
W, H = int(wh[0]), int(wh[1]); fps = wh[2]
pt = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", A.take, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
pa = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", A.alpha, "-f", "rawvideo", "-pix_fmt", "gray", "-"], stdout=subprocess.PIPE)
po = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{W}x{H}", "-r", fps, "-i", "-", "-c:v", "libx264", "-crf", "6", "-preset", "medium", "-pix_fmt", "yuv420p", "-color_range", "pc", A.out], stdin=subprocess.PIPE)
filled = []; kept = []; n = 0
while True:
    bt = pt.stdout.read(W * H * 3); ba = pa.stdout.read(W * H)
    if len(bt) < W * H * 3 or len(ba) < W * H: break
    t = np.frombuffer(bt, np.uint8).reshape(H, W, 3); a8 = np.frombuffer(ba, np.uint8).reshape(H, W); a = a8.astype(np.float32) / 255
    low = (a < 0.5).astype(np.uint8)
    k, lab, st, _ = cv2.connectedComponentsWithStats(low, connectivity=4)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    hsv = None; out = a.copy(); f = 0; kp = 0
    for c in range(1, k):
        if c in border or st[c, 4] < 40 or st[c, 4] > A.max_px: continue
        if hsv is None: hsv = cv2.cvtColor(t, cv2.COLOR_BGR2HSV)
        x, y, w, h = st[c, 0], st[c, 1], st[c, 2], st[c, 3]; m = lab[y:y + h, x:x + w] == c; px = hsv[y:y + h, x:x + w][m]
        wall = ((px[:, 1] < A.wall_s) & (px[:, 2] > A.wall_v)).mean()
        if wall < 0.5:
            sub = out[y:y + h, x:x + w]; sub[m] = 1.0; f += int(st[c, 4])
        else: kp += int(st[c, 4])
    if f:                                                          # close the seam between the fill and his own soft edge
        grown = cv2.dilate((out > 0.999).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        seam = grown & (a < 0.999) & (cv2.dilate(((out - a) > 0.5).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0)
        out[seam] = np.maximum(out[seam], 1.0)
    filled.append(f); kept.append(kp)
    po.stdin.write((np.clip(out, 0, 1) * 255).round().astype(np.uint8).tobytes()); n += 1
po.stdin.close(); po.wait()
print(f"frames {n}; hole pixels filled per frame: median {int(np.median(filled))}, min {min(filled)}, max {max(filled)}; real gaps left open per frame: median {int(np.median(kept))} px")
