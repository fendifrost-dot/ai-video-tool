"""Whole-frame 1970s 35 mm print look (Meditate, 26 Nov 2026). A post effect on the FINISHED frame: him and the scene
together, one pass, last (grain is one pass at the end).

usage: film_finish.py in.mp4 out.mp4 [--strength 1.0] [--grain 0.055] [--halation 0.35] [--weave 0.8] [--flicker 0.012]
       [--seed 7] [--audio-from in.mp4]

- print colour: lifted blacks, rolled-off highlights, slight desaturation, warm brown shift (Eastmancolor print feel)
- halation: highlights blurred wide and added back in red-orange
- softness: a touch of blur blended in (no digital sharpness)
- grain: luma-weighted, fresh every frame, slightly clumped (two scales)
- gate weave: smooth random walk, sub-pixel, plus a tiny exposure flicker
- vignette
"""
# Ported from originals/meditate_t7/meditate_2026-11-26/tools/film_finish.py
# Usage: python film_finish.py --shot examples/film_finish.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_ending", "film_finish")
MS, S = shot.method, shot.free
import argparse, json, subprocess
import numpy as np, cv2

import types
A = types.SimpleNamespace(src=str(shot.path("src_video")), out=str(shot.out("out_video")), **MS)
rng = np.random.default_rng(A.seed)

j = json.loads(subprocess.run([settings.ffmpeg("ffprobe"), "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate",
                               "-of", "json", A.src], capture_output=True, text=True).stdout)["streams"][0]
W, H = j["width"], j["height"]; n_, d_ = j["r_frame_rate"].split("/"); FPS = float(n_) / float(d_)
has_audio = "audio" in subprocess.run([settings.ffmpeg("ffprobe"), "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", A.src],
                                      capture_output=True, text=True).stdout
rd = subprocess.Popen([settings.ffmpeg(), "-loglevel", "error", "-i", A.src, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
cmd = [settings.ffmpeg(), "-loglevel", "error", "-n", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-"]
if has_audio: cmd += ["-i", A.src, "-map", "0:v", "-map", "1:a", "-c:a", "copy"]
cmd += ["-c:v", "libx264", "-crf", str(A.crf), "-preset", "slow", "-pix_fmt", "yuv420p", A.out]
wr = subprocess.Popen(cmd, stdin=subprocess.PIPE)

s = A.strength
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
r = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2)
vign = (1 - 0.28 * s * np.clip(r - 0.35, 0, None) ** 1.6)[..., None].astype(np.float32)
# print curve: a film S (deeper mids, soft toe lifted only a little, rolled shoulder)
lut_x = np.linspace(0, 1, 256)
sc = 1 / (1 + np.exp(-6.0 * (lut_x - 0.5)))
sc = (sc - sc[0]) / (sc[-1] - sc[0])
curve = (0.55 * sc + 0.45 * lut_x)
curve = 0.03 * s + (1 - 0.03 * s - 0.04 * s) * curve
curve = curve.astype(np.float32)
warm = np.array([1.03, 1.0, 0.93], np.float32) ** s
wx = wy = 0.0
fsz = W * H * 3; i = 0
while True:
    b = rd.stdout.read(fsz)
    if len(b) < fsz: break
    f = np.frombuffer(b, np.uint8).reshape(H, W, 3).astype(np.float32) / 255
    # softness
    f = f * (1 - 0.35 * s) + cv2.GaussianBlur(f, (0, 0), 0.9) * 0.35 * s
    # halation
    lum = f @ np.array([0.299, 0.587, 0.114], np.float32)
    hi = np.clip((lum - 0.80) / 0.20, 0, 1)
    hal = cv2.GaussianBlur(hi, (0, 0), 0.012 * W + 6)
    f = f + A.halation * s * hal[..., None] * np.array([0.9, 0.32, 0.12], np.float32)
    # colour: desaturate a little, warm, print curve
    g = (f @ np.array([0.299, 0.587, 0.114], np.float32))[..., None]
    f = g + (f - g) * (1 - 0.10 * s)
    f[..., 0] = np.clip(f[..., 0] + 0.10 * s * np.clip(f[..., 0] - g[..., 0], 0, None), 0, 1)   # print reds run rich
    f = np.clip(f * warm, 0, 1)
    f = curve[np.clip((f * 255).astype(np.int32), 0, 255)]
    # flicker + vignette
    f = f * (1 + A.flicker * rng.standard_normal()) * vign
    # grain: two scales, luma weighted (strongest in mids)
    g1 = rng.standard_normal((H, W)).astype(np.float32)
    g2 = cv2.resize(rng.standard_normal((H // 2, W // 2)).astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)
    gr = (0.6 * g1 + 0.7 * g2)
    l2 = f.mean(2)
    wgt = (0.35 + 1.3 * l2 * (1 - l2))[..., None]
    f = f + A.grain * s * gr[..., None] * wgt * np.array([1.0, 0.95, 1.1], np.float32)
    # gate weave
    wx = 0.85 * wx + A.weave * 0.35 * rng.standard_normal(); wy = 0.85 * wy + A.weave * 0.45 * rng.standard_normal()
    M = np.float32([[1, 0, wx], [0, 1, wy]])
    f = cv2.warpAffine(np.clip(f, 0, 1), M, (W, H), borderMode=cv2.BORDER_REFLECT)
    wr.stdin.write((np.clip(f, 0, 1) * 255).astype(np.uint8).tobytes()); i += 1
wr.stdin.close(); wr.wait()
print("wrote", A.out, i, "frames")
