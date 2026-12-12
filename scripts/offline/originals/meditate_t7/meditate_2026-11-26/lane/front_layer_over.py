"""Lay the Blender foreground pass (what is nearer the camera than him: leaves, kicked-up dust) over a clip, $0.
usage: front_layer_over.py <in.mp4> <front_dir> <out.mp4> [--strength 1.0] [--white R,G,B] [--sheet s.jpg]
front_dir holds fa_####.png (the pass over a white card) and fb_####.png (over a black one), one pair per frame
(meditate_hall_build_v3.py --pass front). In linear light: what the layer lets through = white - black, its own
light = black. out = in * (1 - alpha * strength) + own light * strength. --white scales the layer's own light so the
pass's white card (Standard view) reads like the plate's white (the hall's exposure, not his: he is not touched
except where the layer is in front of him)."""
import argparse, json, os, subprocess
import numpy as np, cv2
ap = argparse.ArgumentParser(); ap.add_argument("src"); ap.add_argument("front"); ap.add_argument("out")
ap.add_argument("--strength", type=float, default=1.0); ap.add_argument("--gain", type=float, default=1.0); ap.add_argument("--sheet", default="")
A = ap.parse_args()
s = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries", "stream=width,height,r_frame_rate,nb_read_frames", "-of", "json", A.src], capture_output=True, text=True).stdout)["streams"][0]
W, H, RATE, N = int(s["width"]), int(s["height"]), s["r_frame_rate"], int(s["nb_read_frames"])
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)
rd = lambda p: cv2.cvtColor(cv2.imread(p, cv2.IMREAD_UNCHANGED)[..., :3], cv2.COLOR_BGR2RGB).astype(np.float32) / 65535
pr = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", A.src, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
vw = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", RATE, "-i", "-", "-c:v", "libx264", "-crf", "14",
                       "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-movflags", "+faststart", A.out], stdin=subprocess.PIPE)
keep = []; cover = []
for i in range(1, N + 1):
    b = pr.stdout.read(W * H * 3)
    if len(b) < W * H * 3: break
    f = lin(np.frombuffer(b, np.uint8).reshape(H, W, 3).astype(np.float32) / 255)
    pa, pb = os.path.join(A.front, f"fa_{i:04d}.png"), os.path.join(A.front, f"fb_{i:04d}.png")
    if os.path.exists(pa) and os.path.exists(pb):
        Aw, Bk = lin(rd(pa)), lin(rd(pb))
        al = 1 - np.clip((Aw - Bk).mean(2), 0, 1); al[al < 0.004] = 0
        al = cv2.resize(al, (W, H), interpolation=cv2.INTER_LINEAR)[..., None] * A.strength
        own = cv2.resize(Bk, (W, H), interpolation=cv2.INTER_LINEAR) * A.gain * A.strength
        f = f * (1 - al) + own; cover.append(float(al.mean()))
    o = (srgb(np.clip(f, 0, 1)) * 255).round().astype(np.uint8); vw.stdin.write(o.tobytes())
    if A.sheet and i in (1, N // 4, N // 2, 3 * N // 4, N): keep.append(cv2.resize(o, (W // 3, H // 3), interpolation=cv2.INTER_AREA))
vw.stdin.close(); vw.wait()
if A.sheet and keep: cv2.imwrite(A.sheet, cv2.cvtColor(np.hstack(keep), cv2.COLOR_RGB2BGR))
print(f"wrote {A.out}: {N} frames, layer on {len(cover)}; mean cover {np.mean(cover):.4f}, most on one frame {np.max(cover):.4f}")
