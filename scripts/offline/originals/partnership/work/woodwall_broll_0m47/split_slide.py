"""Split screen that slides to full frame, $0. The outgoing shot A plays full, the incoming shot B slides in from the right to
take the right half (A re-centres in the left half), they hold as a split with a 4 px black line, then B slides left to
fill the frame, landing full exactly at B's own slot. 24 fps, 1920x1080.
usage: split_slide.py A.mp4 a_start B.mp4 b_start out.mp4 --a-full N --in N --hold N --out N --full N [--a-cx X] [--b-cx X]
  frames: A alone, slide-in, split hold, slide to full, B full. a-cx / b-cx: the column of each picture kept centred in its half."""
import argparse, subprocess, numpy as np, cv2
ap = argparse.ArgumentParser()
for k in ("a", "a_start", "b", "b_start", "outp"): ap.add_argument(k)
for k in ("a-full", "in", "hold", "out", "full"): ap.add_argument("--" + k, type=int, required=True)
ap.add_argument("--a-cx", type=float, default=960); ap.add_argument("--b-cx", type=float, default=960)
A = ap.parse_args(); W, H, FPS = 1920, 1080, 24
n = A.a_full + getattr(A, "in") + A.hold + A.out + A.full
def read(p, ss, k):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", str(ss), "-i", p, "-vf",
        f"fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1", "-frames:v", str(k), "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
        capture_output=True).stdout
    f = np.frombuffer(raw, np.uint8).reshape((-1, H, W, 3))
    assert len(f) >= k - 2, (p, len(f), k)
    return f if len(f) == k else np.concatenate([f] + [f[-1:]] * (k - len(f)))
na = A.a_full + getattr(A, "in") + A.hold + A.out
fa = read(A.a, float(A.a_start), na); nb = n - A.a_full; fb = read(A.b, float(A.b_start), nb)
ease = lambda t: t * t * (3 - 2 * t)
w = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
    "-c:v", "libx264", "-crf", "14", "-preset", "slow", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", A.outp], stdin=subprocess.PIPE)
def shift(img, dx):
    M = np.array([[1, 0, dx], [0, 1, 0]], np.float32); return cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
for i in range(n):
    # edge = screen column where B begins: W (no B) -> W/2 (split) -> 0 (B full)
    if i < A.a_full: e = 1.0
    elif i < A.a_full + getattr(A, "in"): e = 1.0 - 0.5 * ease((i - A.a_full + 1) / getattr(A, "in"))
    elif i < A.a_full + getattr(A, "in") + A.hold: e = 0.5
    elif i < na: e = 0.5 * (1 - ease((i - A.a_full - getattr(A, "in") - A.hold + 1) / A.out))
    else: e = 0.0
    edge = int(round(e * W))
    out = np.zeros((H, W, 3), np.uint8)
    if edge > 0:
        k = (1.0 - e) / 0.5 if e >= 0.5 else 1.0                  # 0 = A full, 1 = A centred in the left half
        out[:, :edge] = shift(fa[min(i, na - 1)], k * (W / 4 - (A.a_cx - W / 2)) - (W / 2 - 0) * 0 + k * (-W / 2) + k * (W / 2 - W / 4) * 0)[:, :edge] if False else shift(fa[min(i, na - 1)], k * (W / 4 - A.a_cx))[:, :edge]
    if edge < W:
        j = i - A.a_full
        kb = min(1.0, e / 0.5)                                    # 1 = B centred in the right half, 0 = B full
        out[:, edge:] = shift(fb[j], kb * (3 * W / 4 - A.b_cx))[:, edge:]
        if 0 < edge < W: out[:, max(0, edge - 2):edge + 2] = 0
    w.stdin.write(out.tobytes())
w.stdin.close(); w.wait(); print("wrote", A.outp, "frames", n)
