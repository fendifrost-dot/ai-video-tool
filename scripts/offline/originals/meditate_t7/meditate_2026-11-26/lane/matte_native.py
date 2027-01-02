"""His matte at the take's own resolution, $0: the provider's 720p matte carried to the 4K picture's real edges.
(Meditate handoff v2, 27 Nov 2026, solution 1: "Rebuild his matte at native resolution from the 4K original".)
usage: matte_native.py <take_native.mp4> <alpha_low.mp4> <alpha_native_out.mp4> [--radius 7] [--eps 4e-4] [--band 9]
Per frame, nothing carried between frames. The low matte is enlarged (bicubic) to the take's size; inside its soft
band only (where the enlarged matte is neither empty nor solid, grown --band px) the edge is re-fitted to the picture
with a guided filter (He et al.: the matte as a local linear function of the picture's brightness), weighted by how
much picture edge there is, so a flat stretch with no visible edge keeps the provider's value. Outside the band the
matte is the provider's, untouched: nothing is added or removed away from his outline (matte_stability.py --baseline
is the check)."""
import argparse, json, subprocess
import numpy as np, cv2
ap = argparse.ArgumentParser(); ap.add_argument("take"); ap.add_argument("alpha"); ap.add_argument("out")
ap.add_argument("--radius", type=int, default=7); ap.add_argument("--eps", type=float, default=4e-4); ap.add_argument("--band", type=int, default=9); ap.add_argument("--reach", type=int, default=3)
A = ap.parse_args()
s = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate:stream_side_data=rotation", "-of", "json", A.take], capture_output=True, text=True).stdout)["streams"][0]
W, H = int(s["width"]), int(s["height"])
rd = lambda p, fmt, n, vf: subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", p] + (["-vf", vf] if vf else []) + ["-f", "rawvideo", "-pix_fmt", fmt, "-"], stdout=subprocess.PIPE)
pt = rd(A.take, "gray", 1, None); pa = rd(A.alpha, "gray", 1, f"scale={W}:{H}:flags=bicubic")
vw = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{W}x{H}", "-r", s["r_frame_rate"], "-i", "-", "-c:v", "libx264", "-crf", "6",
                       "-pix_fmt", "yuv420p", A.out], stdin=subprocess.PIPE)
k = 2 * A.radius + 1; box = lambda x: cv2.blur(x, (k, k)); kb = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * A.band + 1, 2 * A.band + 1))
kr = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * A.reach + 1, 2 * A.reach + 1))
n = 0; ch = []
while True:
    bt = pt.stdout.read(W * H); ba = pa.stdout.read(W * H)
    if len(bt) < W * H or len(ba) < W * H: break
    I = np.frombuffer(bt, np.uint8).reshape(H, W).astype(np.float32) / 255; p = np.frombuffer(ba, np.uint8).reshape(H, W).astype(np.float32) / 255
    mI, mp_ = box(I), box(p); vI = box(I * I) - mI * mI; cov = box(I * p) - mI * mp_
    a = cov / (vI + A.eps); b = mp_ - a * mI; q = np.clip(box(a) * I + box(b), 0, 1)
    conf = np.clip(vI / (vI + 4 * A.eps), 0, 1)
    band = cv2.dilate(((p > 0.03) & (p < 0.97)).astype(np.uint8), kb) > 0
    o = np.where(band, p + conf * (q - p), p)
    # the re-fitted edge may move at most --reach px from the provider's (no whiskers along a shadow or a seam)
    o = np.clip(o, cv2.erode(p, kr), cv2.dilate(p, kr))
    vw.stdin.write((np.clip(o, 0, 1) * 255).round().astype(np.uint8).tobytes()); n += 1
    ch.append((float(band.mean()), float(np.abs(o - p)[band].mean()) if band.any() else 0.0))
vw.stdin.close(); vw.wait(); c = np.array(ch)
print(f"wrote {A.out}: {n} frames {W}x{H}; band {100 * c[:, 0].mean():.2f} % of the frame; mean change inside the band {c[:, 1].mean():.4f}")
