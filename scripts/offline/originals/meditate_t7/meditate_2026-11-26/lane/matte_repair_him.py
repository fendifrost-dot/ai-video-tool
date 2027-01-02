"""His matte given back what the provider matte dropped of HIM, frame by frame, add-only, $0.
usage: matte_repair_him.py <take.mp4> <alpha.mp4> <out_alpha.mp4> --box x0,y0,x1,y1 [--dark 25,55] [--teal 1]
1. Dark garment (his black trousers and socks): scripts/edit/matte_repair.py key_dark_union, unchanged (the Hyenas
   fix, PROBLEM_INDEX "A dark garment ... stays see-through"), with a tighter key here because the room's wood
   floor is mid-dark: only pixels as dark as the trousers are added.
2. --teal 1, A TEST (not in the problem index): the same add-only rule keyed on the robe's teal instead of darkness:
   teal pixels (hue 80-105, saturation > 90) that touch the solid matte are added. The wall and the cushion are
   white and the floor is brown, so nothing else in the room is teal.
Nothing is carried between frames; outside the box the matte is the provider's, byte for byte; it only adds."""
import argparse, subprocess, sys
import numpy as np, cv2
sys.path.insert(0, "/Users/workhard/Projects/ai-video-tool/scripts/edit")
from matte_repair import key_dark_union
ap = argparse.ArgumentParser(); ap.add_argument("take"); ap.add_argument("alpha"); ap.add_argument("out")
ap.add_argument("--box", required=True); ap.add_argument("--dark", default="25,55"); ap.add_argument("--teal", type=int, default=0)
A = ap.parse_args(); box = tuple(int(v) for v in A.box.split(",")); vlo, vhi = (int(v) for v in A.dark.split(","))
wh = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "csv=p=0", A.take], capture_output=True, text=True).stdout.strip().split(",")
W, H = int(wh[0]), int(wh[1]); fps = wh[2]
pt = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", A.take, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
pa = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", A.alpha, "-f", "rawvideo", "-pix_fmt", "gray", "-"], stdout=subprocess.PIPE)
po = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{W}x{H}", "-r", fps, "-i", "-", "-c:v", "libx264", "-crf", "6", "-preset", "medium", "-pix_fmt", "yuv420p", "-color_range", "pc", A.out], stdin=subprocess.PIPE)
n = 0; dark_px = []; teal_px = []
x0, y0, x1, y1 = box
while True:
    bt = pt.stdout.read(W * H * 3); ba = pa.stdout.read(W * H)
    if len(bt) < W * H * 3 or len(ba) < W * H: break
    t = np.frombuffer(bt, np.uint8).reshape(H, W, 3); a = np.frombuffer(ba, np.uint8).reshape(H, W).astype(np.float32) / 255
    a2, r = key_dark_union(t, a, box, v_lo=vlo, v_hi=vhi, min_touch=200)
    a2 = np.where(a < 0.5, a2, a); r = int((a2 > a + 1e-6).sum()); dark_px.append(r); r2 = 0      # only what the matte DROPPED (under 0.5): its own soft edge is left as it is
    if A.teal:
        hsv = cv2.cvtColor(t[y0:y1, x0:x1], cv2.COLOR_BGR2HSV); sub = a2[y0:y1, x0:x1]
        teal = ((hsv[..., 0] > 80) & (hsv[..., 0] < 105) & (hsv[..., 1] > 90) & (hsv[..., 2] > 25)).astype(np.uint8)
        k, lab = cv2.connectedComponents(teal, connectivity=8)
        touch = np.bincount(lab[(sub > 0.5) & (teal > 0)].ravel(), minlength=k); keep = touch >= 200; keep[0] = False
        key = cv2.GaussianBlur((keep[lab]).astype(np.float32), (0, 0), 1.0)
        new = np.where(sub < 0.5, np.maximum(sub, key * keep[lab]), sub); r2 = int((new > sub + 1e-6).sum()); a2 = a2.copy(); a2[y0:y1, x0:x1] = new
    teal_px.append(r2)
    po.stdin.write((np.clip(a2, 0, 1) * 255).round().astype(np.uint8).tobytes()); n += 1
po.stdin.close(); po.wait()
print(f"frames {n}; dark pixels given back per frame: median {int(np.median(dark_px))}, max {max(dark_px)}; teal: median {int(np.median(teal_px))}, max {max(teal_px)}")
