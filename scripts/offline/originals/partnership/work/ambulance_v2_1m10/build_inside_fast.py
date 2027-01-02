"""The resuscitation cut at 1.5x speed (Fendi, 22 Nov 2026: "we should do normal spread or .5 faster on the resuscitation clip and keep
the rest slow-mo"): 44 frames at 24 fps, each the nearest ORIGINAL frame of the inside clip from frame 15 (step 1.875), the patient's
head tracked and blurred. usage: build_inside_fast.py <dir> <out.mp4> [speed=1.5]"""
import sys, os, subprocess
import cv2, numpy as np
D, outp = sys.argv[1], sys.argv[2]; SP = float(sys.argv[3]) if len(sys.argv) > 3 else 1.5; out = D
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "build_montage.py")).read().split("tracks = {}")[0].split("D, out = sys.argv[1], sys.argv[2]")[1].split("\n", 1)[1].replace('for k in ("street", "inside", "hall")', 'for k in ("inside",)'))
last = int(round(15 + 43 * 1.25 * SP)); pts = track(CL["inside"], 15, last, (1180, 340), 95); os.makedirs(D + "/fast", exist_ok=True); rng = np.random.default_rng(5)
for j in range(44):
    k = int(round(15 + j * 1.25 * SP)); f = blur(CL["inside"][k], pts[k], 95); f = cv2.resize(f, (1937, 1080), interpolation=cv2.INTER_LANCZOS4)[:, 8:1928]
    f = np.clip(f.astype(np.float32) + rng.normal(0, 2.2, f.shape[:2] + (1,)).astype(np.float32), 0, 255).astype(np.uint8); cv2.imwrite(f"{D}/fast/f_{j:04d}.png", f)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-framerate", "24", "-i", f"{D}/fast/f_%04d.png", "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p", outp], check=True); print("inside cut at", SP, "x: source frames 15 -", last)
