"""Lay the fighters who are NEARER the camera than him back over the finished composite, $0.
(Meditate handoff 27 Nov 2026, shot 1 row 3: "Fighters in front of him: their own matte laid over him".)
usage: front_people_over.py <comp.mp4> <fight.mp4> <people_alpha.mp4> <out.mp4> --front-row R [--grain 7] [--frames N]
         [--sheet sheet.jpg] [--mask-out front_alpha.mp4]

comp.mp4          comp_scene.py's output: him over the fight plate (the frame size of the output)
fight.mp4         the fight plate itself (any size, scaled to the comp's frame), frame for frame with the comp
people_alpha.mp4  a matte of every person in the fight plate (white = person), frame for frame
Which people are in front is decided per frame by where a figure meets the ground, not by a model: the camera is
level, so a figure whose lowest row is BELOW --front-row stands nearer than him (his own lowest row is the plate's
row for his depth; the floor beside his platform at his depth is lower still). A figure whose legs end higher is
behind him and stays behind. Per frame, nothing carried between frames, the matte used as delivered (soft edges
kept); only whole figures are chosen or not. The laid-back pixels are the fight plate's own, with the same grain
comp_scene.py put on the rest of the frame."""
import argparse, json, subprocess
import numpy as np, cv2
ap = argparse.ArgumentParser()
for a in ("comp", "fight", "alpha", "out"): ap.add_argument(a)
ap.add_argument("--front-row", type=float, required=True); ap.add_argument("--grain", type=float, default=7.0)
ap.add_argument("--frames", type=int, default=0); ap.add_argument("--sheet", default=""); ap.add_argument("--mask-out", default="")
ap.add_argument("--min-area", type=int, default=1500, help="ignore matte specks smaller than this (px at the comp's size)")
A = ap.parse_args()
def probe(p):
    s = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries",
        "stream=width,height,r_frame_rate,nb_read_frames", "-of", "json", p], capture_output=True, text=True).stdout)["streams"][0]
    return int(s["width"]), int(s["height"]), s["r_frame_rate"], int(s["nb_read_frames"])
W, H, RATE, NC = probe(A.comp); _, _, _, NF = probe(A.fight); _, _, _, NA = probe(A.alpha)
N = min(NC, NF, NA) if not A.frames else min(A.frames, NC, NF, NA)
print(f"frames: comp {NC}, fight {NF}, matte {NA}; using {N}")
def reader(p, gray=False):
    pr = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", p, "-vf", f"scale={W}:{H}:flags=bicubic", "-f", "rawvideo",
                           "-pix_fmt", "gray" if gray else "rgb24", "-"], stdout=subprocess.PIPE)
    n = W * H * (1 if gray else 3)
    while len(b := pr.stdout.read(n)) == n: yield np.frombuffer(b, np.uint8).reshape((H, W) if gray else (H, W, 3))
def writer(p, gray=False):
    return subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray" if gray else "rgb24", "-s", f"{W}x{H}",
                             "-r", RATE, "-i", "-", "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p", "-color_primaries", "bt709",
                             "-color_trc", "bt709", "-colorspace", "bt709", "-movflags", "+faststart", p], stdin=subprocess.PIPE)
vw = writer(A.out); mw = writer(A.mask_out, gray=True) if A.mask_out else None
rng = np.random.default_rng(34); ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)); stats = []; keep = []
for i, (c, f, a8) in enumerate(zip(reader(A.comp), reader(A.fight), reader(A.alpha, gray=True))):
    if i >= N: break
    a = a8.astype(np.float32) / 255
    n, lab, st, _ = cv2.connectedComponentsWithStats((a > 0.5).astype(np.uint8))
    front = np.zeros((H, W), np.uint8); nf = 0
    for q in range(1, n):
        if st[q, cv2.CC_STAT_AREA] < A.min_area: continue
        if st[q, cv2.CC_STAT_TOP] + st[q, cv2.CC_STAT_HEIGHT] - 1 >= A.front_row: front[lab == q] = 1; nf += 1
    fa = a * (cv2.dilate(front, ker) > 0)                       # the chosen figures with their own soft edges
    # a soft edge that belongs to a figure behind him but lies inside the dilation of a front one is dropped again
    back = np.zeros((H, W), np.uint8)
    for q in range(1, n):
        if st[q, cv2.CC_STAT_AREA] >= A.min_area and st[q, cv2.CC_STAT_TOP] + st[q, cv2.CC_STAT_HEIGHT] - 1 < A.front_row: back[lab == q] = 1
    fa[back > 0] = 0
    g = (rng.random((H, W, 1), dtype=np.float32) - 0.5) * A.grain
    over = np.clip(f.astype(np.float32) + g, 0, 255)
    out = c.astype(np.float32) * (1 - fa[..., None]) + over * fa[..., None]
    o8 = out.round().astype(np.uint8); vw.stdin.write(o8.tobytes())
    if mw: mw.stdin.write((fa * 255).round().astype(np.uint8).tobytes())
    stats.append((nf, float(fa.sum())))
    if A.sheet and i in (0, N // 5, 2 * N // 5, 3 * N // 5, 4 * N // 5, N - 1): keep.append(cv2.resize(o8, (W // 3, H // 3), interpolation=cv2.INTER_AREA))
vw.stdin.close(); vw.wait()
if mw: mw.stdin.close(); mw.wait()
if A.sheet and keep: cv2.imwrite(A.sheet, cv2.cvtColor(np.hstack(keep), cv2.COLOR_RGB2BGR))
fr = [k for k, s in enumerate(stats) if s[0] > 0]
print(f"wrote {A.out}: {len(stats)} frames; a figure in front on {len(fr)} of them" + (f" (frames {fr[0] + 1}-{fr[-1] + 1})" if fr else ""))
