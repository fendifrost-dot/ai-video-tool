"""His ORIGINAL pixels over a plate, no grade (Meditate, 26 Nov 2026).

usage: alpha_over.py fg.mp4 alpha.mp4 plate.mp4 out.mp4 [--erode 1.5] [--feather 1.2] [--shadow 0.45]
       [--shadow-blur 22] [--shadow-drop 10] [--plate-start 0] [--dx 0] [--dy 0] [--scale 1]

- fg and output share fg's size; alpha and plate are resized to it. Frame i of fg pairs with frame i of alpha.
- His pixels are the take's own: out = fg*a + plate*(1-a). Nothing changes his colour (light the scene to match him).
- Matte edge: erode (px) then feather (gaussian sigma px) — per frame, nothing carried between frames.
- Contact shadow on the plate under him: the lowest 22 % of his matte, dropped and blurred, darkens the plate only.
- Optional placement (--scale about the bottom-centre of his matte, --dx/--dy) for a camera whose plate is off by a few px.
"""
import argparse, subprocess, json
import numpy as np, cv2

ap = argparse.ArgumentParser()
ap.add_argument("fg"); ap.add_argument("alpha"); ap.add_argument("plate"); ap.add_argument("out")
ap.add_argument("--erode", type=float, default=1.5); ap.add_argument("--feather", type=float, default=1.2)
ap.add_argument("--shadow", type=float, default=0.45); ap.add_argument("--shadow-blur", type=float, default=22)
ap.add_argument("--shadow-drop", type=int, default=10); ap.add_argument("--plate-start", type=float, default=0)
ap.add_argument("--dx", type=float, default=0); ap.add_argument("--dy", type=float, default=0)
ap.add_argument("--scale", type=float, default=1.0); ap.add_argument("--crf", type=int, default=14)
A = ap.parse_args()

def probe(p):
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                   "stream=width,height,r_frame_rate", "-of", "json", p], capture_output=True, text=True).stdout)
    s = j["streams"][0]; n, d = s["r_frame_rate"].split("/"); return s["width"], s["height"], float(n) / float(d)

def reader(p, w, h, ch, ss=0.0):
    fmt = "gray" if ch == 1 else "rgb24"
    args = ["ffmpeg", "-loglevel", "error"] + (["-ss", str(ss)] if ss else []) + ["-i", p, "-vf", f"scale={w}:{h}:flags=bicubic", "-f", "rawvideo", "-pix_fmt", fmt, "-"]
    pr = subprocess.Popen(args, stdout=subprocess.PIPE); sz = w * h * ch
    while True:
        b = pr.stdout.read(sz)
        if len(b) < sz: break
        yield np.frombuffer(b, np.uint8).reshape(h, w) if ch == 1 else np.frombuffer(b, np.uint8).reshape(h, w, 3)

W, H, FPS = probe(A.fg)
out = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
                        "-i", "-", "-c:v", "libx264", "-crf", str(A.crf), "-preset", "slow", "-pix_fmt", "yuv420p", A.out], stdin=subprocess.PIPE)
fgs, als, pls = reader(A.fg, W, H, 3), reader(A.alpha, W, H, 1), reader(A.plate, W, H, 3, A.plate_start)
k = max(1, int(round(A.erode * 2)) + 1)
ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
n = 0; last_p = None
for f, a in zip(fgs, als):
    p = next(pls, None)
    p = last_p if p is None else p; last_p = p
    a = a.astype(np.float32) / 255
    if A.erode > 0: a = cv2.erode(a, ker)
    if A.feather > 0: a = cv2.GaussianBlur(a, (0, 0), A.feather)
    f = f.astype(np.float32)
    if A.scale != 1 or A.dx or A.dy:
        rows = np.where(a.max(1) > 0.5)[0]; cols = np.where(a.max(0) > 0.5)[0]
        bx, by = (cols.min() + cols.max()) / 2 if len(cols) else W / 2, rows.max() if len(rows) else H
        M = np.float32([[A.scale, 0, bx - A.scale * bx + A.dx], [0, A.scale, by - A.scale * by + A.dy]])
        f = cv2.warpAffine(f, M, (W, H), flags=cv2.INTER_CUBIC); a = cv2.warpAffine(a, M, (W, H), flags=cv2.INTER_LINEAR)
    pl = p.astype(np.float32)
    if A.shadow > 0:
        rows = np.where(a.max(1) > 0.5)[0]
        if len(rows):
            top, bot = rows.min(), rows.max(); cut = int(bot - 0.22 * (bot - top))
            s = a.copy(); s[:cut] = 0
            s = np.roll(s, A.shadow_drop, axis=0)
            s = cv2.GaussianBlur(s, (0, 0), A.shadow_blur)
            s = np.clip(s * 1.6, 0, 1)
            pl = pl * (1 - A.shadow * s)[..., None]
    o = f * a[..., None] + pl * (1 - a[..., None])
    out.stdin.write(np.clip(o, 0, 255).astype(np.uint8).tobytes()); n += 1
out.stdin.close(); out.wait()
print("wrote", A.out, n, "frames", W, H, FPS)
