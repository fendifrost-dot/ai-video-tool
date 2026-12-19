"""Compile the first-half board (0:00-0:47) in song order under the song. Local ffmpeg only."""
import json, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import avt
from PIL import Image, ImageDraw, ImageFont

OUT = "/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/work/compile_2026-11-21"
SONG = "/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/PARTNERSHIP - CEASE & DESIST MASTER  - 11.15.26.wav"
VAR = "fa7f6b85-b161-4d9c-85ed-726892b53f62"
FPS = 24
os.makedirs(OUT + "/src", exist_ok=True); os.makedirs(OUT + "/seg", exist_ok=True)
slots = [s for s in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "board_first_half.json"))) if s["key"] <= "c025"]
prim = avt.sel("shot_asset_assignments", select="shot_id,asset_id,source_in_seconds,source_out_seconds",
               variation_id=f"eq.{VAR}", is_primary="eq.true", limit="500")
by_shot = {p["shot_id"]: p for p in prim}
ids = sorted({p["asset_id"] for p in prim if p["shot_id"] in {s["id"] for s in slots}})
assets = {a["id"]: a for a in avt.sel("project_assets", select="id,file_url,metadata_json", id=f"in.({','.join(ids)})")}
def mmss(t): t = round(t); return f"{t//60}:{t%60:02d}"
def run(cmd): subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
def vf(src=None):
    m = "bt709"
    if src:
        cs = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_space", "-of", "csv=p=0", src],
                            capture_output=True, text=True).stdout.strip()
        if cs in ("smpte170m", "bt470bg"): m = "bt601"
    return (f"fps={FPS},scale=1920:1080:force_original_aspect_ratio=decrease:in_color_matrix={m}:out_color_matrix=bt709:in_range=tv:out_range=tv,"
            "pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=3")
ENC = ["-an", "-c:v", "libx264", "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p", "-r", str(FPS),
       "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"]
font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 64); small = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 40)
segs, report = [], []
for s in slots:
    n = round(s["t1"] * FPS) - round(s["t0"] * FPS)
    seg = f"{OUT}/seg/{s['key']}.mp4"
    p = by_shot.get(s["id"])
    if p:
        a = assets[p["asset_id"]]
        src = f"{OUT}/src/{a['id'][:8]}.mp4"
        if not os.path.exists(src):
            avt.down((a["metadata_json"] or {}).get("bucket", "project-clips"), a["file_url"], src)
        sin = p["source_in_seconds"] or 0
        run(["ffmpeg", "-y", "-noautorotate", "-i", src, "-ss", f"{sin}", "-vf", vf(src), "-frames:v", str(n)] + ENC + [seg])
        report.append((s["key"], mmss(s["t0"]), a["id"][:8], sin, n))
    else:
        card = f"{OUT}/seg/{s['key']}.png"
        im = Image.new("RGB", (1920, 1080), (14, 14, 18)); d = ImageDraw.Draw(im)
        t1 = f"{mmss(s['t0'])} - {mmss(s['t1'])}"; t2 = "open: no shot yet"
        d.text(((1920 - d.textlength(t1, font=font)) / 2, 460), t1, font=font, fill=(235, 235, 235))
        d.text(((1920 - d.textlength(t2, font=small)) / 2, 560), t2, font=small, fill=(140, 140, 150))
        im.save(card)
        run(["ffmpeg", "-y", "-loop", "1", "-framerate", str(FPS), "-i", card, "-vf", vf(), "-frames:v", str(n)] + ENC + [seg])
        report.append((s["key"], mmss(s["t0"]), "OPEN", 0, n))
    segs.append(seg)
lst = f"{OUT}/list.txt"
open(lst, "w").write("".join(f"file '{x}'\n" for x in segs))
total = slots[-1]["t1"]
out = f"{OUT}/partnership_first_half_compile_0m00_0m47_2026-11-21.mp4"
run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-i", SONG, "-map", "0:v", "-map", "1:a", "-vf", "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv", "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "-r", "24", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
     "-c:a", "aac", "-b:a", "256k", "-t", f"{total}", "-movflags", "+faststart", out])
for r in report: print(*r)
print(out)
