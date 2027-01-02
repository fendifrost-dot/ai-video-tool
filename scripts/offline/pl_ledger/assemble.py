# Port of originals/pl_ledger/assemble.py
# Maths unchanged. Locked numbers: method_settings/; per-shot values: --shot (see README.md).
"""Assemble the P&L 'Ledger' cut on the song clock.

Split shots: top and bottom halves each change from image 1 to image 2 on a beat near the
middle of the shot; the bottom changes one beat after the top (alternating cuts).
Full-frame shots use the 9:16 clips. Output: 1080x1920, 24 fps, with the song.
"""
import json, os, subprocess
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings

SH, _ = settings.load("pl_ledger", "assemble_split_cut"); C = SH.method; FF = settings.ffmpeg()
A = str(SH.path("anim_dir"))
WORK = SH.out("work_dir"); SEG = str(WORK / "segments"); B2 = str(WORK / "reversed")
os.makedirs(SEG, exist_ok=True); os.makedirs(B2, exist_ok=True)
FINAL = str(SH.out("output"))

shots = json.load(open(SH.path("shots_timing")))
beats = [b["t"] for b in json.load(open(SH.path("analysis")))["beat_map_json"]]
TWO = SH.free.get("full_two_clips", {})   # full-frame shots that change clip on a beat: {key: [first.mp4, second.mp4]}
FPS = C["fps"]
HALF = C["half_filter"]


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stderr[-2000:])


def snap(t, lo, hi):
    cands = [b for b in beats if lo <= b <= hi]
    return min(cands, key=lambda b: abs(b - t)) if cands else t


def ensure_b2(name):
    """A half with no second image plays its first clip reversed, so motion continues."""
    p = os.path.join(A, name + "_b2.mp4")
    if os.path.exists(p):
        return p
    p = os.path.join(B2, name + "_b2.mp4")
    run([FF, "-n", "-v", "error", "-i", os.path.join(A, name + ".mp4"), "-vf", "reverse", "-an",
         "-c:v", "libx264", "-crf", str(C["reverse_crf"]), p])
    return p


def half_chain(idx1, idx2, d1, d2, label):
    # each part: trim to length, pad by cloning the last frame if the clip is short
    return (f"[{idx1}:v]{HALF},trim=0:{d1:.4f},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={C['pad_clone_s']},trim=0:{d1:.4f}[{label}a];"
            f"[{idx2}:v]{HALF},trim=0:{d2:.4f},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={C['pad_clone_s']},trim=0:{d2:.4f}[{label}b];"
            f"[{label}a][{label}b]concat=n=2:v=1[{label}]")


segs = []
for s in shots:
    k, t0, t1, layout = s["spec_key"], s["timestamp_start"], s["timestamp_end"], s["layout"]
    nf = round(t1 * FPS) - round(t0 * FPS)  # frame-exact on the song clock, so cuts never drift
    D = nf / FPS
    out = os.path.join(SEG, k + ".mp4")
    segs.append(out)
    if layout == "full":
        if k in TWO:
            tc = snap(t0 + D / 2, t0 + C["full_snap_margin_s"], t1 - C["full_snap_margin_s"]) - t0
            fc = (f"[0:v]scale={C['full_size']},setsar=1,fps={FPS},trim=0:{tc:.4f},setpts=PTS-STARTPTS[a];"
                  f"[1:v]scale={C['full_size']},setsar=1,fps={FPS},trim=0:{D - tc:.4f},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={C['pad_clone_s']},trim=0:{D - tc:.4f}[b];"
                  f"[a][b]concat=n=2:v=1[v]")
            ins = ["-i", os.path.join(A, TWO[k][0]), "-i", os.path.join(A, TWO[k][1])]
        else:
            src = os.path.join(A, f"{k}_full_9x16.mp4")
            dur = float(subprocess.check_output([settings.ffmpeg("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src]))
            stretch = max(1.0, D / dur)  # slow a short clip to fill its window
            fc = (f"[0:v]setpts={stretch:.4f}*PTS,scale={C['full_size']},setsar=1,fps={FPS},trim=0:{D:.4f},setpts=PTS-STARTPTS,"
                  f"tpad=stop_mode=clone:stop_duration={C['pad_clone_s']},trim=0:{D:.4f}[v]")
            ins = ["-i", src]
    else:
        M = C["top_snap_margin_s"]; G = C["bottom_after_top_s"]
        tt = snap(t0 + D / 2, t0 + M, t1 - M)
        nxt = [b for b in beats if b > tt + G]
        tb = nxt[0] if nxt and nxt[0] <= t1 - M else max([b for b in beats if b < tt - G] or [tt])
        dt, db = tt - t0, tb - t0
        ins = []
        for n in (f"{k}_top", f"{k}_bottom"):
            ins += ["-i", os.path.join(A, n + ".mp4"), "-i", ensure_b2(n)]
        fc = (half_chain(0, 1, dt, D - dt, "t") + ";" + half_chain(2, 3, db, D - db, "b") + ";"
              f"[t][b]vstack,{C['line_filter']}[v]")
        s["cuts"] = {"top": round(tt, 3), "bottom": round(tb, 3)}
    run([FF, "-n", "-v", "error", *ins, "-filter_complex", fc, "-map", "[v]", "-r", str(FPS),
         "-frames:v", str(nf), "-c:v", "libx264", "-crf", str(C["segment_crf"]), "-pix_fmt", "yuv420p", out])
    print(k, layout, f"{D:.2f}s", s.get("cuts", ""), flush=True)

lst = os.path.join(SEG, "list.txt")
open(lst, "w").write("".join(f"file '{p}'\n" for p in segs))
silent = os.path.join(SEG, "_silent.mp4")
run([FF, "-n", "-v", "error", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", silent])
run([FF, "-n", "-v", "error", "-i", silent, "-i", str(SH.path("song")), "-map", "0:v", "-map", "1:a",
     "-c:v", "libx264", "-crf", str(C["final_crf"]), "-preset", C["final_preset"], "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", C["audio_bitrate"], "-shortest", FINAL])
json.dump(shots, open(WORK / "cut_plan.json", "w"), indent=1)
print("done", FINAL)
