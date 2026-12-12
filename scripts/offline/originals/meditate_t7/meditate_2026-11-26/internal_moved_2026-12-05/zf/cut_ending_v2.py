# Meditate ending, song frames 3285-3791, with Z1 and Z2 from the GENERATED freeze clip ZF (4 Dec 2026). 720x1280, 24 fps.
# The 97-frame render is stretched evenly to its 100-frame source length by frame repeat (no interpolation):
#   S[j] = R[round(0.97*j)], j = 0..99.   Z1 = 52 stretched frames from scene 1, Z2 = 27 stretched frames from scene 2.
# usage: cut_ending_v2.py <ZF render> <Z1 first stretched index | spread:A:B> <Z2 first stretched index> <fight cut mp4> <Y2 mp4> <song wav> <out mp4>
import sys, subprocess, json, cv2
zf, z1a, z2a, fight, y2, wav, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4], sys.argv[5], sys.argv[6], sys.argv[7]
def load(p, n=None):
    cap = cv2.VideoCapture(p); R = []
    while True:
        ok, f = cap.read()
        if not ok: break
        if f.shape[:2] != (1280, 720): f = cv2.resize(f, (720, 1280), interpolation=cv2.INTER_AREA)
        R.append(f)
    assert n is None or len(R) == n, (p, len(R), n)
    return R
def sidx(j): return min(96, int(round(0.97*j)))
R = load(zf, 97)
# Z1 as "spread:A:B" = render frames A..B spread evenly over the 52 frames (when scene 1 came back shorter than 52 stretched frames)
if z1a.startswith("spread:"):
    A, B = [int(x) for x in z1a.split(":")[1:]]; Z1 = [int(round(A + j*(B-A)/51.0)) for j in range(52)]
else: Z1 = [sidx(j) for j in range(int(z1a), int(z1a)+52)]
Z2 = [sidx(j) for j in range(z2a, z2a+27)]
F = load(fight, 392); Y = load(y2, 36)
frames = [R[i] for i in Z1] + [R[i] for i in Z2] + F + Y
n = len(frames); assert n == 3792-3285, n
t0 = 3285/24.0
ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", "720x1280", "-r", "24", "-i", "-",
     "-ss", f"{t0:.6f}", "-t", f"{n/24.0:.6f}", "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p",
     "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
for f in frames: ff.stdin.write(f.tobytes())
ff.stdin.close(); assert ff.wait() == 0
json.dump({"Z1": {"song_frames": [3285, 3336], "render_frames": Z1}, "Z2": {"song_frames": [3337, 3363], "render_frames": Z2},
           "fight": {"song_frames": [3364, 3755], "file": fight}, "Y2": {"song_frames": [3756, 3791], "file": y2}, "zf": zf},
          open(out.replace(".mp4", "_frames.json"), "w"))
print("frames", n, "seconds", n/24.0, "audio from", t0, "Z1 render frames", Z1[0], "-", Z1[-1], "Z2 render frames", Z2[0], "-", Z2[-1])
