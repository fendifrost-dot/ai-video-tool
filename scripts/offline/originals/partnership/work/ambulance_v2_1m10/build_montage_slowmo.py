"""Ambulance and hospital montage v3: SLOW MOTION (Fendi, 22 Nov 2026: "The ambulance shot should be slow motion. I'm assuming
you'll have to cut parts out and that's fine"). Four cuts at half speed. The patient's head is tracked and blurred on the SOURCE
frames (his word: "blur his face even though you can't see it"), then each cut is slowed with ffmpeg minterpolate (the wrestlers
shot's setting) to 24 fps.
usage: build_montage_slowmo.py <dir with street/inside/hall _wan3_raw.mp4> <out dir>"""
import sys, os, json, subprocess
import cv2, numpy as np
D, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "build_montage.py")).read().split("tracks = {}")[0].split("D, out = sys.argv[1], sys.argv[2]")[1].split("\n", 1)[1])   # rd, CL, track, blur
# cut: clip, first and last source frame, output frames at 24 fps, head point at the first frame, blur radius
CUTS = [("street", 9, 37, 43, (1336, 596), 34), ("inside", 15, 43, 44, (1180, 340), 95), ("hall", 78, 106, 43, (954, 570), 46), ("hall", 116, 135, 28, None, 46)]
hall = track(CL["hall"], 78, 140, (954, 570), 46); parts = []
for ci, (clip, a, b, m, p, R) in enumerate(CUTS):
    pts = hall if clip == "hall" else track(CL[clip], a, b, p, R)
    d = f"{out}/cut{ci + 1}"; os.makedirs(d, exist_ok=True)
    for k in range(a, b + 1): cv2.imwrite(f"{d}/s_{k - a:04d}.png", blur(CL[clip][k], pts[k], R))
    mp = f"{out}/cut{ci + 1}.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-framerate", "30", "-i", f"{d}/s_%04d.png", "-vf",
        f"setpts=2.5*PTS,minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,scale=-2:1080:flags=lanczos,crop=1920:1080,setsar=1,trim=end_frame={m},noise=alls=5:allf=t",
        "-r", "24", "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p", mp], check=True)
    n = int(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=nb_frames", "-of", "csv=p=0", mp], capture_output=True, text=True).stdout.strip())
    print("cut", ci + 1, clip, a, b, "->", n, "frames"); parts.append(mp)
open(f"{out}/list.txt", "w").write("".join(f"file '{p}'\n" for p in parts))
