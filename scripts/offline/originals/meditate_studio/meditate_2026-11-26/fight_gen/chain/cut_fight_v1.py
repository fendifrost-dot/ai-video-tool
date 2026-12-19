# Meditate fight X1-X7 + Y1 cut to the song, v1 (4 Dec 2026). 720x1280, 24 fps, song frames 3364-3755.
# Each 97-frame render is stretched evenly to its 100-frame source length by frame repeat (no interpolation):
#   S[j] = R[round(0.97*j)], j = 0..99.  Slots end on the impact frame shown 4 times (1 + a 3 frame hold).
import sys, subprocess, json, cv2
G = "/Users/workhard/avt_work/meditate_2026-11-26/fight_gen"
CLIPS = {"H1": G+"/h1/dl_try2/H1_try2_2e23ad4d.mp4", "H2": G+"/h2/dl_chain1/H2_chain1_2404713f.mp4",
         "H3": G+"/h3/dl_chain2/H3_chain2_d149dcbc.mp4", "H4": G+"/h4/dl_chain1/H4_chain1_6c8a302c.mp4",
         "H5": G+"/h5/dl_chain1/H5_chain1_745ce17e.mp4", "H6": G+"/h6/dl_chain1/H6_chain1_694dcc36.mp4",
         "H7": G+"/h7/dl_chain1/H7_chain1_5bbe3f1e.mp4", "HW": G+"/hw/dl_try1/HW_try1_9ac71f37.mp4"}
def load(p):
    cap = cv2.VideoCapture(p); R = []
    while True:
        ok, f = cap.read()
        if not ok: break
        R.append(f)
    assert len(R) == 97, (p, len(R))
    return R
def sidx(j): return min(96, int(round(0.97*j)))
# (slot, song frame in, song frame out, parts); part = (clip, first stretched index, last stretched index exclusive) or (clip, "hold", stretched index, times)
def impact(clip, r_imp, n):
    s = int(round(r_imp/0.97)); assert sidx(s) == r_imp, (clip, s, sidx(s))
    return [(clip, s-(n-4), s), (clip, "hold", s, 4)]
SLOTS = [
 ("X1", 3364, 3396, impact("H1", 56, 32)),
 ("X2", 3396, 3449, impact("H2", 70, 53)),
 ("X3", 3449, 3501, impact("H3", 63, 52)),
 ("X4", 3501, 3553, impact("H4", 56, 52)),
 ("X5", 3553, 3606, impact("H5", 73, 53)),
 ("X6", 3606, 3658, [("H6", 4, 36), ("H6", 54, 70), ("H6", "hold", 70, 4)]),
 ("X7", 3658, 3710, impact("H7", 62, 52)),
 ("Y1", 3710, 3756, [("H7", 65, 83), ("HW", 37, 52), ("HW", 64, 77)]),
]
out = sys.argv[1]; wav = sys.argv[2]
frames = []; log = []
cache = {}
for slot, a, b, parts in SLOTS:
    got = []
    for p in parts:
        R = cache.setdefault(p[0], load(CLIPS[p[0]]))
        if p[1] == "hold": idx = [sidx(p[2])]*p[3]
        else: idx = [sidx(j) for j in range(p[1], p[2])]
        assert min(idx) >= 0
        got += [(p[0], i) for i in idx]
    assert len(got) == b-a, (slot, len(got), b-a)
    log.append({"slot": slot, "song_frames": [a, b-1], "render_frames": [f"{c}:{i}" for c, i in got]})
    frames += [cache[c][i] for c, i in got]
n = len(frames); assert n == 3756-3364
t0 = 3364/24.0
ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", "720x1280", "-r", "24", "-i", "-",
     "-ss", f"{t0:.6f}", "-t", f"{n/24.0:.6f}", "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p",
     "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
for f in frames:
    assert f.shape == (1280, 720, 3), f.shape
    ff.stdin.write(f.tobytes())
ff.stdin.close(); assert ff.wait() == 0
json.dump(log, open(out.replace(".mp4", "_frames.json"), "w"))
print("frames", n, "seconds", n/24.0, "audio from", t0)
