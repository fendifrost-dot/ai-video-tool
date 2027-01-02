#!/usr/bin/env python3
"""Hyenas - 35 mm film grain, ONE global pass at the very end of the full edit (Grokbot / AVT, 13 Nov 2026).

Usage:
  grain_35mm.py IN OUT [--codec h264|prores] [--fps 24] [--params grain.json]
Grain model (display/gamma space, additive):
  - luma-weighted: amplitude peaks in the mid-tones, lower in deep blacks and highlights
  - slightly coarser in shadows: two noise fields (fine / coarse); the coarse one dominates as luma falls
  - temporally random: a new field every frame (seed + frame index, so a re-run gives the same grain)
  - subtle chroma: independent low-amplitude, coarser colour noise
No spatial filtering of the picture itself: only noise is added, so it is a uniform, global pass
(same statistics on every pixel of a given brightness, on every shot).
"""
import argparse, json, subprocess, sys
import numpy as np, cv2

DEFAULT = dict(
    amp=0.024,            # grain std-dev at mid-grey, in 0..1 display units (~6/255)
    black_floor=0.40,     # fraction of mid-tone amplitude kept at pure black
    white_floor=0.30,     # fraction kept at pure white
    fine_sigma=0.60,      # px, fine grain clump size (1080x1920)
    coarse_sigma=1.35,    # px, coarse grain clump size
    shadow_coarse=0.75,   # weight of the coarse field at black (falls to coarse_mid at mid-grey)
    coarse_mid=0.30,
    chroma=0.22,          # chroma noise amplitude relative to luma grain
    chroma_sigma=1.6,
    seed=3505,
)

def probe(path):
    out = subprocess.run(["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=width,height,r_frame_rate",
                          "-of","csv=p=0",path],capture_output=True,text=True,check=True).stdout.strip().split(",")
    return int(out[0]), int(out[1]), out[2]

def field(rng, H, W, sigma):
    n = rng.standard_normal((H, W)).astype(np.float32)
    n = cv2.GaussianBlur(n, (0, 0), sigma)
    return n / (n.std() + 1e-8)

def grain_frame(img, idx, p):
    """img float32 HxWx3 in 0..1 display space -> grained float32."""
    H, W, _ = img.shape
    rng = np.random.default_rng(p["seed"] * 100003 + idx)
    L = img @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    # luma-weighted amplitude: parabola peaking at L=0.5, with floors at the ends
    mid = 4 * L * (1 - L)
    floor = np.where(L < 0.5, p["black_floor"], p["white_floor"])
    a = p["amp"] * (floor + (1 - floor) * mid)
    # fine/coarse mix: coarser in shadows
    wc = p["coarse_mid"] + (p["shadow_coarse"] - p["coarse_mid"]) * np.clip(1 - 2 * L, 0, 1)
    g = (1 - wc) * field(rng, H, W, p["fine_sigma"]) + wc * field(rng, H, W, p["coarse_sigma"])
    g /= np.sqrt((1 - wc) ** 2 + wc ** 2)
    out = img + (a * g)[..., None]
    if p["chroma"] > 0:
        c = np.stack([field(rng, H, W, p["chroma_sigma"]) for _ in range(3)], -1)
        c -= c.mean(-1, keepdims=True)          # zero-luma-ish colour noise
        out += c * (a * p["chroma"])[..., None]
    return np.clip(out, 0, 1)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("inp"); ap.add_argument("out")
    ap.add_argument("--codec", default="h264", choices=["h264", "prores"])
    ap.add_argument("--params"); ap.add_argument("--audio", action="store_true", help="copy audio stream unchanged")
    a = ap.parse_args()
    p = dict(DEFAULT)
    if a.params: p.update(json.load(open(a.params)))
    W, H, fps = probe(a.inp)
    dec = subprocess.Popen(["ffmpeg","-loglevel","error","-i",a.inp,"-f","rawvideo","-pix_fmt","rgb48le","-"],stdout=subprocess.PIPE)
    enc_args = ["ffmpeg","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgb48le","-s",f"{W}x{H}","-r",fps,"-i","-"]
    if a.audio: enc_args += ["-i", a.inp, "-map", "0:v", "-map", "1:a?", "-c:a", "copy"]
    if a.codec == "prores":
        enc_args += ["-c:v","prores_ks","-profile:v","3","-pix_fmt","yuv422p10le","-vendor","apl0"]
    else:
        enc_args += ["-c:v","libx264","-preset","slow","-crf","14","-tune","grain","-pix_fmt","yuv420p","-movflags","+faststart"]
    enc = subprocess.Popen(enc_args + [a.out], stdin=subprocess.PIPE)
    n = W * H * 3 * 2; i = 0
    while True:
        buf = dec.stdout.read(n)
        if len(buf) < n: break
        img = np.frombuffer(buf, np.uint16).reshape(H, W, 3).astype(np.float32) / 65535
        enc.stdin.write((grain_frame(img, i, p) * 65535 + 0.5).astype(np.uint16).tobytes()); i += 1
    enc.stdin.close(); enc.wait(); dec.wait()
    json.dump(dict(params=p, frames=i, input=a.inp, output=a.out), open(a.out + ".grain_params.json", "w"), indent=1)
    print(f"grained {i} frames -> {a.out}")

if __name__ == "__main__":
    main()
