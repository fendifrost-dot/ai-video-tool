#!/usr/bin/env python3
"""Lay an edited still's CHANGED region onto a locked-off real take, and nothing else.

For a take whose camera does not move (measure it first) and whose changed objects do not move (parked cars):
  1. clean plate = the mean of the take's frames before anyone walks in (noise averages out);
  2. the edited still (a Gemini edit of one real frame) is aligned to that plate on the UNCHANGED background (ECC),
     and its colour is fitted to the plate on the unchanged pixels round the change;
  3. mask = where the aligned still differs from the plate, inside the boxes given, grown and feathered;
  4. every output frame = the real frame outside the mask; inside it, the still PLUS that frame's own difference from
     the plate (so the take's own grain, flicker and any shadow passing over the area stay alive);
  5. it prints, per frame, how many pixels of anything moving (the real frame differing from the plate) fall inside
     the mask: the usable window ends where that stops being 0. Nothing is carried between frames.

usage: patch_cars_locked_take.py take.mov edited_still.jpg out.mp4 --plate 0,9 --window 8,13.4 \
          --box x0,y0,x1,y1 [--box ...]   (boxes in 1920x1080 pixels)
"""
import argparse
import subprocess
import sys

import cv2
import numpy as np

W, H, FPS = 1920, 1080, 24


def frames(path, start, dur):
    cmd = ["ffmpeg", "-v", "error", "-ss", f"{start}", "-t", f"{dur}", "-i", path, "-vf", f"scale={W}:{H}:flags=lanczos",
           "-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    n = W * H * 3
    while True:
        b = p.stdout.read(n)
        if len(b) < n:
            break
        yield np.frombuffer(b, np.uint8).reshape(H, W, 3)
    p.wait()


ap = argparse.ArgumentParser()
ap.add_argument("take"); ap.add_argument("still"); ap.add_argument("out")
ap.add_argument("--plate", default="0,9"); ap.add_argument("--window", default="8,13.4")
ap.add_argument("--box", action="append", required=True)
ap.add_argument("--thresh", type=float, default=14.0); ap.add_argument("--grow", type=int, default=14)
ap.add_argument("--feather", type=float, default=7.0); ap.add_argument("--moving", type=float, default=28.0)
ap.add_argument("--debug", default="")
ap.add_argument("--still-rect", default="", help="x,y,w,h (1920x1080 px): the still is an edit of THIS crop of the frame, not of the whole frame")
a = ap.parse_args()

p0, p1 = [float(v) for v in a.plate.split(",")]
acc = np.zeros((H, W, 3), np.float64); k = 0
for i, f in enumerate(frames(a.take, p0, p1 - p0)):
    if i % 6 == 0:
        acc += f; k += 1
plate = (acc / k).astype(np.float32)
print(f"plate: mean of {k} frames, {p0}-{p1} s")

still = cv2.imread(a.still).astype(np.float32)
valid = np.ones((H, W), np.uint8)
if a.still_rect:
    rx, ry, rw, rh = [int(v) for v in a.still_rect.split(",")]
    canvas = plate.copy()
    canvas[ry:ry + rh, rx:rx + rw] = cv2.resize(still, (rw, rh), interpolation=cv2.INTER_AREA)
    still = canvas
    valid[:] = 0; valid[ry + 10:ry + rh - 10, rx + 10:rx + rw - 10] = 1
else:
    still = cv2.resize(still, (W, H), interpolation=cv2.INTER_AREA)

boxes = [[int(v) for v in b.split(",")] for b in a.box]
inbox = np.zeros((H, W), np.uint8)
for x0, y0, x1, y1 in boxes:
    inbox[y0:y1, x0:x1] = 1
inbox &= valid

# align on the background only
gp = cv2.cvtColor(plate.astype(np.uint8), cv2.COLOR_BGR2GRAY)
gs = cv2.cvtColor(still.astype(np.uint8), cv2.COLOR_BGR2GRAY)
bg = cv2.erode(((1 - inbox) & valid).astype(np.uint8), np.ones((41, 41), np.uint8))
warp = np.eye(3, dtype=np.float32)
crit = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 300, 1e-7)
cc, warp = cv2.findTransformECC(gp, gs, warp, cv2.MOTION_HOMOGRAPHY, crit, bg * 255, 5)
still = cv2.warpPerspective(still, warp, (W, H), flags=cv2.INTER_LANCZOS4 + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REFLECT)
corners = cv2.perspectiveTransform(np.float32([[[0, 0]], [[W, 0]], [[W, H]], [[0, H]]]), np.linalg.inv(warp))
print(f"align: ECC {cc:.4f}; corner moves (px) {np.abs(corners.reshape(4,2) - np.float32([[0,0],[W,0],[W,H],[0,H]])).max(axis=1).round(2).tolist()}")

# colour fit on the unchanged ring round the boxes
ring = ((cv2.dilate(inbox, np.ones((161, 161), np.uint8)) - cv2.dilate(inbox, np.ones((31, 31), np.uint8))) & valid).astype(bool)
for c in range(3):
    s = still[..., c][ring]; t = plate[..., c][ring]
    g, o = np.polyfit(s, t, 1)
    still[..., c] = still[..., c] * g + o
    print(f"colour ch{c}: gain {g:.3f} offset {o:+.2f}")
bgdiff = np.abs(still - plate).mean(axis=2)
print(f"background agreement after fit: mean |still-plate| on the ring {bgdiff[ring].mean():.2f} of 255")

# mask: what changed, inside the boxes
d = cv2.GaussianBlur(np.abs(still - plate).max(axis=2), (0, 0), 2.0)
m = ((d > a.thresh) & (inbox > 0)).astype(np.uint8)
m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((45, 45), np.uint8))
# fill holes
ff = m.copy(); cv2.floodFill(ff, np.zeros((H + 2, W + 2), np.uint8), (0, 0), 1)
m = m | (1 - ff)
n, lab, stats, _ = cv2.connectedComponentsWithStats(m)
keep = np.zeros_like(m)
for i in range(1, n):
    if stats[i, cv2.CC_STAT_AREA] > 1500:
        keep[lab == i] = 1
m = cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * a.grow + 1, 2 * a.grow + 1)))
m &= cv2.erode(valid, np.ones((2 * int(3 * a.feather) + 1,) * 2, np.uint8))
hard = m.astype(bool)
alpha = cv2.GaussianBlur(m.astype(np.float32), (0, 0), a.feather)[..., None]
print(f"mask: {int(hard.sum())} px = {100 * hard.mean():.1f} % of the frame; the other {100 - 100 * hard.mean():.1f} % is the take's own pixels")
if a.debug:
    cv2.imwrite(a.debug + "_mask.png", (alpha[..., 0] * 255).astype(np.uint8))
    cv2.imwrite(a.debug + "_still_aligned.jpg", np.clip(still, 0, 255).astype(np.uint8))
    cv2.imwrite(a.debug + "_plate.jpg", plate.astype(np.uint8))

w0, w1 = [float(v) for v in a.window.split(",")]
enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                        "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p", "-movflags", "+faststart", a.out], stdin=subprocess.PIPE)
soft = alpha[..., 0] > 0.02
first_hit = None; outside_max = 0.0; count = 0
for i, f in enumerate(frames(a.take, w0, w1 - w0)):
    ff32 = f.astype(np.float32)
    resid = ff32 - plate
    out = ff32 * (1 - alpha) + (still + resid) * alpha
    out8 = np.clip(out + 0.5, 0, 255).astype(np.uint8)
    # anything moving inside the mask?  (the real frame far from the plate, as a blob)
    mv = cv2.GaussianBlur(np.abs(resid).max(axis=2), (0, 0), 3.0) > a.moving
    hit = int((mv & soft).sum())
    if hit and first_hit is None:
        first_hit = i
    untouched = ~soft
    outside_max = max(outside_max, float(np.abs(out8.astype(np.int16) - f.astype(np.int16))[untouched].max()))
    if i % 12 == 0 or hit:
        print(f"frame {i:3d}  {w0 + i / FPS:6.2f} s  moving px in frame {int(mv.sum()):7d}  inside the mask {hit}")
    enc.stdin.write(out8.tobytes()); count += 1
enc.stdin.close(); enc.wait()
print(f"wrote {count} frames to {a.out}")
print(f"max |out - take| outside the mask, all frames: {outside_max:.0f}")
print("first frame with something moving inside the mask:", "none" if first_hit is None else f"{first_hit} ({w0 + first_hit / FPS:.2f} s)")
