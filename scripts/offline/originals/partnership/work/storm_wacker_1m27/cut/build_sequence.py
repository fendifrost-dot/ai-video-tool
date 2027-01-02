"""Storm on Upper Wacker interchanged with the tuxedo angles, song 1:26.66-1:49.97 (c052-c064), cut on the board's slots.
usage: build_sequence.py <spec.json> <out.mp4>
spec: {"start": song seconds, "parts": [{"slot": "c052", "end": song seconds, "src": path, "first": frame index, "step": 1.0, "slow": false}]}
Every part is cut by FRAME INDEX from its source (the source's own frames, one per output frame at 24 fps: a 30 fps Wan clip
therefore plays at 0.8x, as on the approved car clips). "slow": true = that part is slowed with minterpolate (per cut, never across a cut):
"take" source frames are stretched to the slot's frame count. Output 1920x1080, 24 fps, x264 crf 14, no audio. $0."""
import json, os, subprocess, sys, tempfile
spec = json.load(open(sys.argv[1])); out = sys.argv[2]; t0 = spec["start"]; fps = 24
tmp = tempfile.mkdtemp(dir=os.path.dirname(os.path.abspath(out))); files = []; prev = 0; rows = []
for i, p in enumerate(spec["parts"]):
    end = round((p["end"] - t0) * fps); n = end - prev
    f = os.path.join(tmp, f"p{i:02d}.mp4"); first = p["first"]
    fit = "scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080,setsar=1"
    if p.get("grade"): fit = p["grade"] + "," + fit
    if p.get("slow"):
        take = p["take"]; ratio = (n - 1) / (take - 1)
        vf = (f"select='between(n,{first},{first + take - 1})',setpts=N/{fps}/TB,fps={fps},"
              f"setpts={ratio:.6f}*PTS,minterpolate=fps={fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,tpad=stop_mode=clone:stop_duration=1,{fit}")
    else:
        vf = f"select='between(n,{first},{first + n - 1})',setpts=N/{fps}/TB,{fit}"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", p["src"], "-vf", vf, "-frames:v", str(n), "-r", str(fps), "-an",
                    "-c:v", "libx264", "-crf", "12", "-preset", "medium", "-pix_fmt", "yuv420p", f], check=True)
    got = int(subprocess.check_output(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", f]).decode().strip())
    assert got == n, (p["slot"], got, n)
    rows.append({"slot": p["slot"], "in": round(prev / fps, 4), "out": round(end / fps, 4), "frames": n, "src": os.path.basename(p["src"]), "first": first, "slow": bool(p.get("slow"))})
    files.append(f); prev = end
lst = os.path.join(tmp, "list.txt"); open(lst, "w").write("".join(f"file '{f}'\n" for f in files))
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c:v", "libx264", "-crf", "14", "-preset", "medium", "-pix_fmt", "yuv420p", "-r", str(fps), "-an", out], check=True)
json.dump({"frames": prev, "duration": prev / fps, "parts": rows}, open(out.replace(".mp4", "_map.json"), "w"), indent=1)
for r in rows: print(r)
print("frames", prev)
