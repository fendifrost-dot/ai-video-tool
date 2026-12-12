"""fight_edit.py: cut the Gemini T4 renders into a fight edit ($0, local).
Each shot: source render, segments (src_from, src_to, speed), crop zoom + centre (source px, 720x1280),
optional impact frames (output index inside the shot) that get a short camera jolt.
Speed < 1 = slow motion, made with optical-flow in-betweens (DIS); speed > 1 = frames skipped.
Usage: fight_edit.py OUT.mp4 [--song WAV --song-start S]"""
import cv2, numpy as np, sys, subprocess, json, os
G = "/Volumes/T7/_avt_work/meditate_2026-11-26/terrace/t4_gemini"
W, H = 720, 1280
# cut points (output frames) sit on the song's beats from song 21.4 s: 18 35 53 71 90 99 109 126 143 160 178 196 213 249
EDL = [
  # (source, [(from, to, speed)...], zoom, cx, cy, [impact out-frames])
  ("r4", [(17, 44, 1.5)],                      1.25, 400, 690, []),       # 0-18   wide: the lines meet
  ("r2", [(27, 53, 1.5)],                      1.04, 360, 700, [12]),     # 18-35  close clash, staffs cross
  ("r4", [(57, 65, 2.0), (65, 72, 0.5)],       1.40, 355, 700, [5]),      # 35-53  guard's staff drives the man in black off his feet (slow)
  ("r4", [(74, 92, 1.0)],                      1.55, 430, 760, []),       # 53-71  he hits the stone
  ("r5", [(55, 62, 1.5), (62, 70, 0.75), (70, 76, 1.0)], 1.40, 300, 720, [6]), # 71-90 another throw, other side
  ("r2", [(55, 64, 1.0)],                      1.20, 330, 725, [4]),      # 90-99  overhead strike, splinters
  ("r6", [(60, 72, 1.25)],                     1.35, 330, 720, [5]),      # 99-109 low strike
  ("r6", [(97, 121, 1.4)],                    1.30, 300, 740, [9]),      # 109-126 man in black lunges with the staff (r2 79-91 cut: the thrown guard melts into a white blob)
  ("r6", [(121, 145, 1.4)],                    1.60, 330, 700, [8]),      # 126-143 overhead swing, front kick
  ("r4", [(105, 131, 1.5)],                    1.30, 400, 720, []),       # 143-160 wide: duel along the rail
  ("r5", [(133, 151, 1.0)],                    1.50, 280, 760, [6]),      # 160-178 man in black on one knee, struck
  ("r2", [(103, 125, 1.25)],                   1.10, 430, 780, []),       # 178-196 guard's sweep raises dust
  ("r6", [(69, 87, 1.0)],                      1.40, 257, 780, [3]),      # 196-213 a man in black slams into the rail
  ("r2", [(153, 161, 2.0), (161, 173, 0.5), (173, 185, 1.0)], 1.10, 330, 720, [4]), # 213-249 the kick that sends him flying
]
CUTS = [0, 18, 35, 53, 71, 90, 99, 109, 126, 143, 160, 178, 196, 213, 249]
LENS = [b - a for a, b in zip(CUTS, CUTS[1:])]
def load(n):
    cap = cv2.VideoCapture(f"{G}/T4g_{n}.mp4"); fr = []
    while True:
        ok, f = cap.read()
        if not ok: break
        fr.append(f)
    return fr
CACHE = {}
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
def at(fr, t):
    """frame at source time t (1-based frame numbers); in-between made from flow both ways"""
    i = int(np.floor(t)); a = t - i
    A = fr[i - 1]
    if a < 1e-3: return A
    B = fr[i]
    ga, gb = cv2.cvtColor(A, cv2.COLOR_BGR2GRAY), cv2.cvtColor(B, cv2.COLOR_BGR2GRAY)
    fab = dis.calc(ga, gb, None); fba = dis.calc(gb, ga, None)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    wa = cv2.remap(A, xx + fba[..., 0] * a, yy + fba[..., 1] * a, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    wb = cv2.remap(B, xx + fab[..., 0] * (1 - a), yy + fab[..., 1] * (1 - a), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    return cv2.addWeighted(wa, 1 - a, wb, a, 0)
def crop(f, z, cx, cy, dx=0, dy=0):
    cw, ch = W / z, H / z
    x0 = np.clip(cx + dx - cw / 2, 0, W - cw); y0 = np.clip(cy + dy - ch / 2, 0, H - ch)
    M = np.float32([[z, 0, -x0 * z], [0, z, -y0 * z]])
    return cv2.warpAffine(f, M, (W, H), flags=cv2.INTER_LANCZOS4)
def main():
    out = sys.argv[1]; song = None; s0 = 0
    if "--song" in sys.argv: song = sys.argv[sys.argv.index("--song") + 1]; s0 = float(sys.argv[sys.argv.index("--song-start") + 1])
    tmp = out + ".v.mp4"
    p = subprocess.Popen(["/opt/homebrew/bin/ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "24", "-i", "-",
                          "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p", tmp], stdin=subprocess.PIPE)
    log = []; n = 0
    for src, segs, z, cx, cy, hits in EDL:
        fr = CACHE.setdefault(src, load(src)); k = 0; start = n
        times = []
        for a, b, sp in segs:
            t = a
            while t < b - 1e-6: times.append(t); t += sp
        L = LENS[len(log)]  # the shot fills its beats exactly: trimmed, or carried on at its last speed
        while len(times) < L: times.append(min(times[-1] + segs[-1][2], len(fr)))
        times = times[:L]
        for t in times:
            dx = dy = 0.0
            for h in hits:
                d = k - h
                if 0 <= d < 7: amp = 9 * (0.55 ** d) / max(z, 1); dx += amp * (1 if d % 2 == 0 else -1); dy += amp * 0.7 * (-1 if d % 2 == 0 else 1)
            img = crop(at(fr, t), max(z, 1.04 if hits else z), cx, cy, dx, dy)
            p.stdin.write(img.tobytes()); k += 1; n += 1
        log.append({"src": src, "out": [start, n - 1], "src_times": [round(times[0], 2), round(times[-1], 2)], "zoom": z, "segs": segs})
    p.stdin.close(); p.wait()
    if song:
        subprocess.run(["/opt/homebrew/bin/ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-ss", str(s0), "-t", str(n / 24), "-i", song,
                        "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-shortest", out], check=True)
        os.remove(tmp)
    else: os.replace(tmp, out)
    json.dump(log, open(out + ".edl.json", "w"), indent=1)
    for l in log: print(l)
    print("frames", n, "seconds", n / 24)
main()
