"""Assemble the P&L 'Ledger' cut on the song clock.

Split shots: top and bottom halves each change from image 1 to image 2 on a beat near the
middle of the shot; the bottom changes one beat after the top (alternating cuts).
Full-frame shots use the 9:16 clips. Output: 1080x1920, 24 fps, with the song.
"""
import json, os, subprocess, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
A = os.path.join(ROOT, "anim")
SEG = os.path.join(ROOT, "segments")
os.makedirs(SEG, exist_ok=True)

shots = json.load(open(os.path.join(ROOT, "shots_timing.json")))
beats = [b["t"] for b in json.load(open(os.path.join(ROOT, "an", "analysis.json")))["beat_map_json"]]
FPS = 24
HALF = "scale=1080:1080,crop=1080:960:0:60,setsar=1,fps=24"


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stderr[-2000:])


def snap(t, lo, hi):
    cands = [b for b in beats if lo <= b <= hi]
    return min(cands, key=lambda b: abs(b - t)) if cands else t


def ensure_b2(name):
    """A half with no second image plays its first clip reversed, so motion continues."""
    p = os.path.join(A, name + "_b2.mp4")
    if not os.path.exists(p):
        run(["ffmpeg", "-y", "-v", "error", "-i", os.path.join(A, name + ".mp4"), "-vf", "reverse", "-an",
             "-c:v", "libx264", "-crf", "18", p])
    return p


def half_chain(idx1, idx2, d1, d2, label):
    # each part: trim to length, pad by cloning the last frame if the clip is short
    return (f"[{idx1}:v]{HALF},trim=0:{d1:.4f},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=2,trim=0:{d1:.4f}[{label}a];"
            f"[{idx2}:v]{HALF},trim=0:{d2:.4f},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=2,trim=0:{d2:.4f}[{label}b];"
            f"[{label}a][{label}b]concat=n=2:v=1[{label}]")


segs = []
for s in shots:
    k, t0, t1, layout = s["spec_key"], s["timestamp_start"], s["timestamp_end"], s["layout"]
    nf = round(t1 * FPS) - round(t0 * FPS)  # frame-exact on the song clock, so cuts never drift
    D = nf / FPS
    out = os.path.join(SEG, k + ".mp4")
    segs.append(out)
    if layout == "full":
        if k == "c031":
            tc = snap(t0 + D / 2, t0 + 1.0, t1 - 1.0) - t0
            fc = (f"[0:v]scale=1080:1920,setsar=1,fps=24,trim=0:{tc:.4f},setpts=PTS-STARTPTS[a];"
                  f"[1:v]scale=1080:1920,setsar=1,fps=24,trim=0:{D - tc:.4f},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=2,trim=0:{D - tc:.4f}[b];"
                  f"[a][b]concat=n=2:v=1[v]")
            ins = ["-i", os.path.join(A, "c031a_full_9x16.mp4"), "-i", os.path.join(A, "c031b_full_9x16.mp4")]
        else:
            src = os.path.join(A, f"{k}_full_9x16.mp4")
            dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src]))
            stretch = max(1.0, D / dur)  # slow a short clip to fill its window (c034: 6 s over 8.2 s)
            fc = (f"[0:v]setpts={stretch:.4f}*PTS,scale=1080:1920,setsar=1,fps=24,trim=0:{D:.4f},setpts=PTS-STARTPTS,"
                  f"tpad=stop_mode=clone:stop_duration=2,trim=0:{D:.4f}[v]")
            ins = ["-i", src]
    else:
        tt = snap(t0 + D / 2, t0 + 0.6, t1 - 0.6)
        nxt = [b for b in beats if b > tt + 0.3]
        tb = nxt[0] if nxt and nxt[0] <= t1 - 0.6 else max([b for b in beats if b < tt - 0.3] or [tt])
        dt, db = tt - t0, tb - t0
        ins = []
        for n in (f"{k}_top", f"{k}_bottom"):
            ins += ["-i", os.path.join(A, n + ".mp4"), "-i", ensure_b2(n)]
        fc = (half_chain(0, 1, dt, D - dt, "t") + ";" + half_chain(2, 3, db, D - db, "b") + ";"
              "[t][b]vstack,drawbox=x=0:y=958:w=1080:h=4:color=white@0.9:t=fill[v]")
        s["cuts"] = {"top": round(tt, 3), "bottom": round(tb, 3)}
    run(["ffmpeg", "-y", "-v", "error", *ins, "-filter_complex", fc, "-map", "[v]", "-r", "24",
         "-frames:v", str(nf), "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", out])
    print(k, layout, f"{D:.2f}s", s.get("cuts", ""), flush=True)

lst = os.path.join(SEG, "list.txt")
open(lst, "w").write("".join(f"file '{p}'\n" for p in segs))
silent = os.path.join(SEG, "_silent.mp4")
run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", silent])
final = sys.argv[1]
run(["ffmpeg", "-y", "-v", "error", "-i", silent, "-i", os.path.join(ROOT, "ly", "song.wav"), "-map", "0:v", "-map", "1:a",
     "-c:v", "libx264", "-crf", "20", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "256k", "-shortest", final])
json.dump(shots, open(os.path.join(ROOT, "cut_plan.json"), "w"), indent=1)
print("done", final)
