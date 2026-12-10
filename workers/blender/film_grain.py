"""ONE moving film grain over the finished frame (him and the scene together), $0. GRAIN TEST, Fendi 28 Nov 2026:
(In AVT since 9 Dec 2026: the Studio's him/film_grain.py. crane_finish.py runs it last. One change from the Studio's
copy, 9 Dec 2026: the file it writes is BT.709 and says so. The Studio's copy wrote BT.601 with no tag at 4K, and a
player that assumes BT.709 for an untagged 4K file showed him with green up and blue down.)
"remove the film grain from the original output ... add a traditional film grain on that is not still and moves like
regular film grain, and ... apply it to the entire video with me in the shot."
usage: film_grain.py <in.mp4> <out.mp4> [--strength 1.7] [--size 0.9] [--vignette 0.15] [--seed 7] [--crf 14] [--frames N]
What it is: a NEW random field on every frame (nothing is held from frame to frame, so it never sticks to a surface or
to the camera move), clumped like grain rather than per-pixel speckle (two sizes: `size` px and 2.5x that, at 4K),
strongest in the mid-tones and falling off toward white and black, mostly brightness with a little colour (15 %).
--strength = its fine-grain reading on a flat mid-grey, in 8-bit levels, the SAME reading taken on his take's flat wall
(std of the picture minus its 2 px blur): his iPhone take reads 1.71 at 4K."""
import sys, subprocess, numpy as np, cv2
a = sys.argv; src, out = a[1], a[2]; g = lambda k, d: float(a[a.index(k) + 1]) if k in a else d
ST, SZ, SEED, CRF, NF = g("--strength", 1.7), g("--size", 0.9), int(g("--seed", 7)), int(g("--crf", 14)), int(g("--frames", 0))
VIG = g("--vignette", 0.0)      # the neutral lens preset's corner darkening (clean_50: 0.15), applied before the grain as lens_look.py does
pr = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "csv=p=0", src], capture_output=True, text=True).stdout.strip().split(","); W, H = int(pr[0]), int(pr[1]); fps = pr[2]
def vignette_map(W, H):          # scripts/edit/lens_look.py vignette_map, the same falloff
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); r = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2); return np.clip((r - 0.55) / 0.9, 0, 1) ** 1.5
vmap = vignette_map(W, H)[..., None] if VIG else None
rng = np.random.default_rng(SEED); hp = lambda x: x - cv2.GaussianBlur(x, (0, 0), 2.0)
def field(ch=1):
    n = rng.standard_normal((H, W, ch)).astype(np.float32); f = cv2.GaussianBlur(n, (0, 0), SZ) ; c = cv2.GaussianBlur(n, (0, 0), SZ * 2.5)
    if ch == 1: f = f[..., None]; c = c[..., None]
    return f / f.std() + 0.45 * c / c.std()
# calibrate: the reading on a flat mid-grey (where the tone curve is 1) must equal --strength
cal = field()[..., 0]; K = ST / float(hp(cal).std()); print(f"grain {W}x{H}: gain {K:.3f} levels per unit for a fine-grain reading of {ST} on mid-grey; clump sizes {SZ} and {SZ * 2.5:.2f} px")
SWS = "accurate_rnd+full_chroma_int+bicubic"     # docs/recipes/RECUT_FROM_RAW_RENDERS.md: the flags that keep colour through a decode and an encode
rd = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", src, "-sws_flags", SWS, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
wr = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", fps, "-i", "-", "-vf", f"scale=out_color_matrix=bt709:out_range=tv:flags={SWS},format=yuv420p", "-c:v", "libx264", "-crf", str(CRF), "-preset", "slow", "-pix_fmt", "yuv420p",
                       "-colorspace", "bt709", "-color_range", "tv", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
n = 0
while len(b := rd.stdout.read(W * H * 3)) == W * H * 3:
    fr = np.frombuffer(b, np.uint8).reshape(H, W, 3).astype(np.float32)
    if VIG: fr = fr * (1 - VIG * vmap)
    L = cv2.cvtColor(fr.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
    tone = (0.35 + 0.65 * np.clip(4 * L * (1 - L), 0, 1) ** 0.6)[..., None]              # 1 in the mid-tones, 0.35 at white and black
    gr = field() * 0.85 + field(3) * 0.15; wr.stdin.write(np.clip(fr + K * tone * gr, 0, 255).round().astype(np.uint8).tobytes()); n += 1
    if NF and n >= NF: break
rd.kill(); wr.stdin.close(); wr.wait(); print("wrote", out, n, "frames")
