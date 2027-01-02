#!/bin/bash
# Church b-roll, pass 2: the quilt out of the matte by the swap-changed rule (alpha_clean2), the church lit to match HIS take
# (daylight key from camera left, card white 165,159,160 vs his 163,161,157), no gain and no top-light on him.
set -e
A="/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/work"; C="$A/church_1m16"; B="$C/blender"; E=/Users/gocrazyglobal/Projects/ai-video-tool-storm/scripts/edit; S=$E/blender; PY=~/.avt-venv/bin/python
BL="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; N=75; L="--key 880 --kt 6300 --warm 0 --dist 12 --camx 0 --hor 560"; cd "$C"
ffmpeg -y -v error -i alpha_clean2.mp4 -vf "select='between(n\,9\,83)',setpts=N/24/TB,scale=3840:2160:flags=bicubic" -r 24 -c:v libx264 -crf 4 -pix_fmt yuv420p alpha_4k_75.mp4
rm -rf prep placed passes shadow refl room2
nice -n 5 $PY -I $S/prep_performer.py dressed_4k_75.mp4 alpha_4k_75.mp4 prep --roll 0 --scale 1 --size 3840x2160 | tail -1; find prep -name '._*' -delete
nice -n 5 $PY -I $S/level_and_place.py prep ../night_20nov/wall_take2/vp_take40_solved.json placed --plate 1920,1080,1536,960,560 --depth 4.7 --x 900 --lens-height 1.49 --src 3840x2160 | tail -1; find placed -name '._*' -delete
$PY -I $S/feet_from_placed.py placed/static_fg placed/placement.json placed/feet.json --cx 960 | tail -1
"$BL" -b --factory-startup -P "$B/church_full.py" -- "$B" --pass env --out "$C/room2" --samples 128 --pct 100 $L 2>&1 | grep -E "rendered|Error|Traceback" || true
"$BL" -b --factory-startup -P "$B/church_full.py" -- "$B" --pass front --out "$C/room2" --samples 96 --pct 100 $L 2>&1 | grep -E "rendered|Error|Traceback" || true
"$BL" -b --factory-startup -P "$B/church_full.py" -- "$B" --pass card --out "$C/room2" --samples 64 --pct 100 $L --him 4.7 --himx -0.18 2>&1 | grep -E "rendered|Error|Traceback" || true
"$BL" -b --factory-startup -P "$B/church_full.py" -- "$B" --pass shadow --out "$C/shadow" --samples 40 --pct 50 $L --him 4.7 --fg "$C/placed/static_fg" --placement "$C/placed/placement.json" --feet "$C/placed/feet.json" --frames $N 2>&1 | grep -E "rendered s_00(00|38|75)|Error|Traceback" || true
"$BL" -b --factory-startup -P "$B/church_full.py" -- "$B" --pass refl --out "$C/refl" --samples 32 --pct 50 $L --him 4.7 --fg "$C/placed/static_fg" --placement "$C/placed/placement.json" --frames $N 2>&1 | grep -E "rendered f_00(01|75)|Error|Traceback" || true
find shadow refl placed room2 -name '._*' -delete
$PY -I card_white.py room2/env.png room2/card.png
nice -n 5 $PY -I $S/setup_comp_inputs.py --fg placed/static_fg --placement placed/placement.json --room room2/env.png --shadow shadow --out passes --white-plate 163,161,157 --white-source 163,161,157 --ppm 652 --exposure 0 --wall-depth 12 | tail -1
$PY -I - <<'PYEOF'
import cv2, os, json
p = json.load(open("passes/params.json")); p["light"]["top_light_stops"] = [0.0, 0.0]; p["light"]["exposure_stops"] = 0.0; p["light"]["flash_follow"] = 0.0
p["light"]["_note"] = "Fendi, 22 Nov 2026: 'Change the lighting of the scene to match me': no gain, no top light on him; the room is lit to his take"
json.dump(p, open("passes/params.json", "w"), indent=1); print("light on him:", p["light"]["white_plate_srgb"], p["light"]["white_source_srgb"], p["light"]["top_light_stops"])
os.makedirs("passes/static_refl", exist_ok=True)
for i in range(1, 76):
    q = f"passes/static_refl/f_{i:04d}.png"
    if os.path.islink(q) or os.path.exists(q): os.remove(q)
    cv2.imwrite(q, cv2.resize(cv2.imread(f"refl/f_{i:04d}.png", cv2.IMREAD_UNCHANGED)[..., :3], (1920, 1080), interpolation=cv2.INTER_CUBIC))
PYEOF
find passes -name '._*' -delete
nice -n 5 $PY -I $S/comp_scene.py passes/params.json passes static passes/plate_light.npy church_v2_no_pew.mp4 | tail -1
ffmpeg -y -v error -i church_v2_no_pew.mp4 -i room2/front.png -filter_complex "[0][1]overlay=0:0:format=auto" -c:v libx264 -crf 12 -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 church_v2.mp4
ffmpeg -y -v error -i church_v2.mp4 -vf "select='eq(n\,0)+eq(n\,24)+eq(n\,48)+eq(n\,74)',scale=960:-2,tile=2x2" -frames:v 1 church_v2_4.jpg
echo CHURCH2 DONE
