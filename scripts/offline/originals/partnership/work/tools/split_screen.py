"""Partnership split screen: two clips as 1920x538 strips with a 4 px black line; the TOP strip is turned 180 degrees
(Fendi, 21 Nov 2026: 'The top split screen should be upside down'), the bottom is right side up. Layout of his approved 90f8077a.
usage: split_screen.py <top.mp4> <bottom.mp4> <out_dir> --frames N --top START,Y0a,Y0b[,ZOOM[,CX]] --bottom START,Y0a,Y0b[,ZOOM[,CX]] [--step-top S] [--step-bottom S]
START = first source frame; Y0a/Y0b = top row of the strip in SOURCE pixels at the first/last frame (eased between);
ZOOM > 1 crops in (default 1), CX = strip centre as a fraction of the width (default 0.5); step = source frames per output frame (default 1)."""
import sys, os, argparse
import cv2, numpy as np

ap = argparse.ArgumentParser(); ap.add_argument("top_clip"); ap.add_argument("bottom_clip"); ap.add_argument("out")
ap.add_argument("--frames", type=int, required=True); ap.add_argument("--top", required=True); ap.add_argument("--bottom", required=True)
ap.add_argument("--step-top", type=float, default=1.0); ap.add_argument("--step-bottom", type=float, default=1.0)
a = ap.parse_args(); os.makedirs(a.out + "/f", exist_ok=True)


def strips(path, spec, step, n):
    v = [float(x) for x in spec.split(",")]; start, y0a, y0b = int(v[0]), v[1], v[2]; zoom = v[3] if len(v) > 3 else 1.0; cx = v[4] if len(v) > 4 else 0.5
    c = cv2.VideoCapture(path); W = c.get(cv2.CAP_PROP_FRAME_WIDTH); total = int(c.get(cv2.CAP_PROP_FRAME_COUNT)); out = []
    s = 1920.0 / W * zoom
    for i in range(n):
        fi = int(round(start + i * step)); assert fi < total, f"{path}: frame {fi} of {total}"
        c.set(cv2.CAP_PROP_POS_FRAMES, fi); ok, f = c.read(); assert ok
        u = i / max(n - 1, 1); u = u * u * (3 - 2 * u); y0 = y0a + (y0b - y0a) * u
        x0 = cx * W - 960.0 / s
        M = np.float32([[s, 0, -s * x0], [0, s, -s * y0]])
        out.append(cv2.warpAffine(f, M, (1920, 538), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE))
    return out


T = strips(a.top_clip, a.top, a.step_top, a.frames); B = strips(a.bottom_clip, a.bottom, a.step_bottom, a.frames)
for i in range(a.frames):
    fr = np.zeros((1080, 1920, 3), np.uint8); fr[:538] = cv2.rotate(T[i], cv2.ROTATE_180); fr[542:] = B[i]
    cv2.imwrite(f"{a.out}/f/f_{i:04d}.png", fr)
print("wrote", a.frames, "frames to", a.out + "/f")
