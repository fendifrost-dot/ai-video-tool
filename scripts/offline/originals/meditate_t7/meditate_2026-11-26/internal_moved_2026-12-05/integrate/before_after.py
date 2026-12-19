"""BEFORE | AFTER, side by side, each half 1080x1920 (the whole frame), with the song. $0. 1 Dec 2026.
usage: before_after.py <before.mp4> <after.mp4> <song.wav> <out.mp4> <label before> <label after>"""
import sys, subprocess, cv2, numpy as np
b, a, wav, out, lb, la = sys.argv[1:7]; cb, ca = cv2.VideoCapture(b), cv2.VideoCapture(a)
wr = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", "2160x1920", "-r", "24", "-i", "-", "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-crf", "17", "-preset", "slow", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
n = 0
while True:
    ok1, f1 = cb.read(); ok2, f2 = ca.read()
    if not (ok1 and ok2): break
    h1 = cv2.resize(f1, (1080, 1920), interpolation=cv2.INTER_AREA); h2 = cv2.resize(f2, (1080, 1920), interpolation=cv2.INTER_AREA)
    for im, t in ((h1, lb), (h2, la)):
        cv2.rectangle(im, (0, 0), (1080, 64), (0, 0, 0), -1); cv2.putText(im, t, (20, 44), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2, cv2.LINE_AA)
    fr = np.hstack([h1, h2]); fr[:, 1079:1081] = 255; wr.stdin.write(fr.tobytes()); n += 1
wr.stdin.close(); wr.wait(); print("frames", n)
