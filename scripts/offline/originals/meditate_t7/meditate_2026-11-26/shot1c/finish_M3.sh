#!/bin/zsh
# Shot 1 the Hyenas way (28 Nov): HIS PIXELS UNTOUCHED over the Blender hall lit to his light. Nothing added: no
# softening, no grade, no rim, no wrap, no dust layer over him, no lens look. usage: finish_h.sh <tag>
# The one thing the verified compositor adds by itself: +-3.5 levels of grain on the whole frame (comp_scene.py has
# no switch for it). His outline's own soft edge takes the colour just inside it (edge settings, PROBLEM_INDEX).
set -e
export PATH=/opt/homebrew/bin:$PATH; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"
W=/Volumes/T7/_avt_work/meditate_2026-11-26; S=$W/shot1c; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; B=$R/blender; L=$W/lane; PY=~/.avt-venv/bin/python
T=$1; cd $S
find $S/env_M3c $S/shadow_M $S/placed_h -name '._*' -delete
$PY -I $B/setup_comp_inputs.py --fg placed_h/static_fg --placement placed_h/placement.json --room env_M3c --shadow shadow_M --out passes_$T --white-plate 163,161,157 --white-source 163,161,157 --ppm 595 --eye 0.8 --exposure 0 --wall-depth 12 | tail -1
$PY -I -c "
import json
p='passes_$T/params.json'; P=json.load(open(p)); P['light']['top_light_stops']=[0.0,0.0]; P['lens']['f_stop']=16.0; P['lens']['performer_softness_px']=0; P['lens']['wrap']=0.0
P['_meditate']='the Hyenas way: his pixels untouched (gain 1, no top light, no softening, no wrap); the scene is the Blender hall lit to his light (light_v8_measured.args: HIS lights at the positions MEASURED from his lighting clip, aims and strengths solved on the wall of the take and on his head, hall build v8)'
json.dump(P,open(p,'w'),indent=1)"
$PY -I $L/make_verify_scene.py ../shot1b/cam/vps_6547_solved.json ../shot1b/placed/placement.json ../scene6547/perf/p_0001.png passes_$T --plate 1080,1920,1564.45,540,926 --x 505 --src 1080x1920 | tail -1
find $S/passes_$T -name '._*' -delete
$PY -I $B/comp_scene.py passes_$T/params.json passes_$T static passes_$T/plate_light.npy shot1_$T.mp4 | tail -1
$PY -I $B/verify_scene.py ../shot1/take_6547_f35-43.mp4 shot1_$T.mp4 passes_$T/scene_static.json passes_$T/params.json "$AVT_MODELS/face_landmarker.task" verify_$T.json --every 4 2>/dev/null | tr -d '\n' | sed 's/  */ /g'; echo
ffmpeg -y -v error -i shot1_$T.mp4 -i ../shot1b/song_16.886-24.886.wav -map 0:v -map 1:a -c:v libx264 -crf 18 -preset slow -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart shot1_${T}_song_phone.mp4
$PY -I $R/mouth_scan.py shot1_$T.mp4 mouth_$T.csv 12 >/dev/null 2>&1 || echo "mouth_scan did not run"
$PY -I $R/face_check.py --generated shot1_$T.mp4 --reference ../shot1/take_6547_f35-43.mp4 --face ../../alter_test_2026-11-26/faces/neutral.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_left.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_right.jpg --out face_sheet_$T.jpg --seconds 1,2.5,4,5.5,7 --zoom 1.6 2>&1 | tail -1
ffmpeg -y -v error -i shot1_$T.mp4 -vf "select='not(mod(n\,24))',scale=360:-2,tile=8x1" -frames:v 1 -q:v 3 shot1_${T}_sheet.jpg
echo FINISHED $T
