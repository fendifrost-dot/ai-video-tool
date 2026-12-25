#!/bin/bash
# Tuxedo b-roll at the bear-head wall (Fendi, 22 Nov 2026: "scratch the cathedral altogether and put me in front of the material bare head wall").
# The full-body lane (giant bear wall's scripts, K 1.5), his head and cap from the take on every frame, the room lit to HIS take, no gain on him.
set -e
A="/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/work"; C="$A/church_1m16"; X="$A/tux_bearwall_1m16"; BW="$A/night_20nov/bear_wall"; E=/Users/gocrazyglobal/Projects/ai-video-tool-storm/scripts/edit; S=$E/blender; PY=~/.avt-venv/bin/python
BL="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; N=75; L="--room 0.3 --key 470 --kt 9500"; cd "$X"
$PY -I $E/dressed_4k.py "$C/w_original_4k.mp4" "$C/w_original.mp4" "$C/putback_headfix.mp4" dressed_4k_hf.mp4 | tail -1
ffmpeg -y -v error -i "$C/alpha_hf_final.mp4" -vf "select='between(n\,9\,83)',setpts=N/24/TB,scale=3840:2160:flags=bicubic" -r 24 -c:v libx264 -crf 4 -pix_fmt yuv420p alpha_4k_75.mp4
ffmpeg -y -v error -i dressed_4k_hf.mp4 -vf "select='between(n\,9\,83)',setpts=N/24/TB" -r 24 -c:v libx264 -crf 8 -pix_fmt yuv420p dressed_4k_75.mp4
rm -rf prep placed passes shadow room
nice -n 5 $PY -I $S/prep_performer.py dressed_4k_75.mp4 alpha_4k_75.mp4 prep --roll 0 --scale 1 --size 3840x2160 | tail -1; find prep -name '._*' -delete
nice -n 5 $PY -I $S/level_and_place.py prep "$A/night_20nov/wall_take2/vp_take40_solved.json" placed --plate 1920,1080,1536,960,700 --depth 4.5 --x 1350 --lens-height 1.49 --src 3840x2160 | tail -1; find placed -name '._*' -delete
$PY -I $S/feet_from_placed.py placed/static_fg placed/placement.json placed/feet.json --cx 960 | tail -1
"$BL" -b --factory-startup -P "$X/tux_wall_take.py" -- "$BW" --cam "" --save 0 --out "$X/room" --samples 128 --pct 100 $L 2>&1 | grep -E "wrote|Error|Traceback" || true
"$BL" -b --factory-startup -P "$X/tux_wall_take.py" -- "$BW" --cam "" --save 0 --out "$X/room" --samples 64 --pct 100 $L --card 1 2>&1 | grep -E "wrote|Error|Traceback" || true
"$BL" -b --factory-startup -P "$X/tux_wall_take.py" -- "$BW" --cam "" --save 0 --out "$X/shadow0" --samples 40 --pct 50 $L 2>&1 | grep -E "wrote|Error|Traceback" || true
"$BL" -b --factory-startup -P "$X/tux_shadow_pass.py" -- "$BW" --cam "" --save 0 --out "$X/shadow" --fg "$X/placed/static_fg" --placement "$X/placed/placement.json" --feet "$X/placed/feet.json" --frames $N --samples 40 --pct 50 $L 2>&1 | grep -E "shadow frame (1|38|75)$|Error|Traceback" || true
cp shadow0/env.png shadow/s_0000.png; find shadow placed room -name '._*' -delete
$PY -I "$C/card_white.py" room/env.png room/card.png
nice -n 5 $PY -I $S/setup_comp_inputs.py --fg placed/static_fg --placement placed/placement.json --room room/env.png --shadow shadow --out passes --white-plate 163,161,157 --white-source 163,161,157 --ppm 652 --exposure 0 --wall-depth 6.5 | tail -1
$PY -I - <<'PYEOF'
import json
p = json.load(open("passes/params.json")); p["light"]["top_light_stops"] = [0.0, 0.0]; p["light"]["exposure_stops"] = 0.0; p["light"]["flash_follow"] = 0.0
p["light"]["_note"] = "Fendi, 22 Nov 2026: 'Change the lighting of the scene to match me': no gain, no top light on him; the room is lit to his take"
json.dump(p, open("passes/params.json", "w"), indent=1); print("light on him:", p["light"]["white_plate_srgb"], p["light"]["top_light_stops"])
PYEOF
find passes -name '._*' -delete
nice -n 5 $PY -I $S/comp_scene.py passes/params.json passes static passes/plate_light.npy tux_wall_v1.mp4 | tail -1
ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 tux_wall_v1.mp4
ffmpeg -y -v error -i tux_wall_v1.mp4 -vf "select='eq(n\,0)+eq(n\,24)+eq(n\,48)+eq(n\,74)',scale=960:-2,tile=2x2" -frames:v 1 tux_wall_v1_4.jpg
echo TUXWALL DONE
