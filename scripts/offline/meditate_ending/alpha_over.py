"""His ORIGINAL pixels over a plate, no grade (Meditate, 26 Nov 2026).

usage: alpha_over.py fg.mp4 alpha.mp4 plate.mp4 out.mp4 [--erode 1.5] [--feather 1.2] [--shadow 0.45]
       [--shadow-blur 22] [--shadow-drop 10] [--plate-start 0] [--dx 0] [--dy 0] [--scale 1]

- fg and output share fg's size; alpha and plate are resized to it. Frame i of fg pairs with frame i of alpha.
- His pixels are the take's own: out = fg*a + plate*(1-a). Nothing changes his colour (light the scene to match him).
- Matte edge: erode (px) then feather (gaussian sigma px) — per frame, nothing carried between frames.
- Contact shadow on the plate under him: the lowest 22 % of his matte, dropped and blurred, darkens the plate only.
- Optional placement (--scale about the bottom-centre of his matte, --dx/--dy) for a camera whose plate is off by a few px.
"""
# Ported from originals/meditate_t7/meditate_2026-11-26/tools/alpha_over.py
# Usage: python alpha_over.py --shot examples/alpha_over.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_ending", "alpha_over")
MS, S = shot.method, shot.free
import argparse, subprocess, json
import numpy as np, cv2

import types
A = types.SimpleNamespace(fg=str(shot.path("fg_video")), alpha=str(shot.path("alpha_video")), plate=str(shot.path("plate_video")), out=str(shot.out("out_video")), erode=MS["erode_px"], feather=MS["feather_px"], shadow=MS["shadow"], shadow_blur=MS["shadow_blur"], shadow_drop=MS["shadow_drop"], crf=MS["crf"], plate_start=float(S.get("plate_start", 0)), dx=float(S.get("dx", 0)), dy=float(S.get("dy", 0)), scale=float(S.get("scale", 1.0)))

def probe(p):
    j = json.loads(subprocess.run([settings.ffmpeg("ffprobe"), "-v", "error", "-select_streams", "v:0", "-show_entries",
                                   "stream=width,height,r_frame_rate", "-of", "json", p], capture_output=True, text=True).stdout)
    s = j["streams"][0]; n, d = s["r_frame_rate"].split("/"); return s["width"], s["height"], float(n) / float(d)

def reader(p, w, h, ch, ss=0.0):
    fmt = "gray" if ch == 1 else "rgb24"
    args = [settings.ffmpeg(), "-loglevel", "error"] + (["-ss", str(ss)] if ss else []) + ["-i", p, "-vf", f"scale={w}:{h}:flags=bicubic", "-f", "rawvideo", "-pix_fmt", fmt, "-"]
    pr = subprocess.Popen(args, stdout=subprocess.PIPE); sz = w * h * ch
    while True:
        b = pr.stdout.read(sz)
        if len(b) < sz: break
        yield np.frombuffer(b, np.uint8).reshape(h, w) if ch == 1 else np.frombuffer(b, np.uint8).reshape(h, w, 3)

W, H, FPS = probe(A.fg)
out = subprocess.Popen([settings.ffmpeg(), "-loglevel", "error", "-n", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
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
