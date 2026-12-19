#!/bin/bash
# Church b-roll: the full-body Blender lane (the wood-wall shot's commands) on the church room. Frames 9-83 of the window (75 frames).
set -e
A="/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/work"; C="$A/church_1m16"; B="$C/blender"; E=/Users/gocrazyglobal/Projects/ai-video-tool-storm/scripts/edit; S=$E/blender; PY=~/.avt-venv/bin/python
BL="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; N=75; cd "$C"
$PY -I $E/dressed_4k.py w_original_4k.mp4 w_original.mp4 putback_bs/c033_body_only_swap.mp4 dressed_4k_bs.mp4 | tail -1
ffmpeg -y -v error -i alpha_clean.mp4 -vf "select='between(n\,9\,83)',setpts=N/24/TB,scale=3840:2160:flags=bicubic" -r 24 -c:v libx264 -crf 4 -pix_fmt yuv420p alpha_4k_75.mp4
ffmpeg -y -v error -i dressed_4k_bs.mp4 -vf "select='between(n\,9\,83)',setpts=N/24/TB" -r 24 -c:v libx264 -crf 8 -pix_fmt yuv420p dressed_4k_75.mp4
rm -rf prep placed passes shadow refl
nice -n 5 $PY -I $S/prep_performer.py dressed_4k_75.mp4 alpha_4k_75.mp4 prep --roll 0 --scale 1 --size 3840x2160 | tail -1; find prep -name '._*' -delete
nice -n 5 $PY -I $S/level_and_place.py prep ../night_20nov/wall_take2/vp_take40_solved.json placed --plate 1920,1080,1536,960,560 --depth 4.7 --x 900 --lens-height 1.49 --src 3840x2160 | tail -1; find placed -name '._*' -delete
$PY -I $S/feet_from_placed.py placed/static_fg placed/placement.json placed/feet.json --cx 960 | tail -1
"$BL" -b --factory-startup -P "$B/church_full.py" -- "$B" --pass shadow --out "$C/shadow" --samples 40 --pct 50 --dist 12 --camx 0 --hor 560 --him 4.7 --fg "$C/placed/static_fg" --placement "$C/placed/placement.json" --feet "$C/placed/feet.json" --frames $N 2>&1 | grep -E "rendered s_00(00|01|38|75)|Error|Traceback" || true
"$BL" -b --factory-startup -P "$B/church_full.py" -- "$B" --pass refl --out "$C/refl" --samples 32 --pct 50 --dist 12 --camx 0 --hor 560 --him 4.7 --fg "$C/placed/static_fg" --placement "$C/placed/placement.json" --frames $N 2>&1 | grep -E "rendered f_00(01|38|75)|Error|Traceback" || true
find shadow refl placed -name '._*' -delete
nice -n 5 $PY -I $S/setup_comp_inputs.py --fg placed/static_fg --placement placed/placement.json --room room/env.png --shadow shadow --out passes --card room/card.png --white-source 163,161,157 --ppm 652 --exposure 0 --wall-depth 12 | tail -1
$PY -I - <<'PYEOF'
import cv2, os
for i in range(1, 76):
    p = f"passes/static_refl/f_{i:04d}.png"
    if os.path.islink(p) or os.path.exists(p): os.remove(p)
    os.makedirs("passes/static_refl", exist_ok=True)
    cv2.imwrite(p, cv2.resize(cv2.imread(f"refl/f_{i:04d}.png", cv2.IMREAD_UNCHANGED)[..., :3], (1920, 1080), interpolation=cv2.INTER_CUBIC))
PYEOF
find passes -name '._*' -delete
nice -n 5 $PY -I $S/comp_scene.py passes/params.json passes static passes/plate_light.npy church_v1_no_pew.mp4 | tail -1
ffmpeg -y -v error -i church_v1_no_pew.mp4 -i room/front.png -filter_complex "[0][1]overlay=0:0:format=auto" -c:v libx264 -crf 12 -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 church_v1.mp4
ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 church_v1.mp4
ffmpeg -y -v error -i church_v1.mp4 -vf "select='eq(n\,0)+eq(n\,24)+eq(n\,48)+eq(n\,74)',scale=960:-2,tile=2x2" -frames:v 1 church_v1_4.jpg
echo CHURCH DONE
