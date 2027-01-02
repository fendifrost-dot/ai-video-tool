#!/bin/zsh
# Shot 1, resolution pass (handoff v2, 27 Nov): 4K cut-out + native matte, 1080p shadow and dust passes, his
# softness matched to the 720p plate. usage: finish_c.sh <placed dir> <tag> <softness px> [dust]
set -e
export PATH=/opt/homebrew/bin:$PATH; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"
W=/Volumes/T7/_avt_work/meditate_2026-11-26; S=$W/shot1c; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; B=$R/blender; L=$W/lane; PY=~/.avt-venv/bin/python
FG=$1; T=$2; SOFT=$3; DUST=${4:-0.55}; cd $S
$PY -I $B/setup_comp_inputs.py --fg $FG/static_fg --placement $FG/placement.json --room ../shot1b/room_t4 --shadow shadow1080 --out passes_$T --white-plate 163,161,157 --white-source 163,161,157 --ppm 595 --eye 0.8 --exposure 0 --wall-depth 12 | tail -1
$PY -I -c "
import json
p='passes_$T/params.json'; P=json.load(open(p)); P['light']['top_light_stops']=[0.0,0.0]; P['lens']['f_stop']=16.0; P['lens']['performer_softness_px']=$SOFT
P['_meditate']='top light off; f/16 (his iPhone take is deep focus); softness $SOFT px: his 4K detail matched to the 720p plate'
json.dump(P,open(p,'w'),indent=1)"
$PY -I $L/make_verify_scene.py ../shot1b/cam/vps_6547_solved.json ../shot1b/placed/placement.json ../scene6547/perf/p_0001.png passes_$T --plate 1080,1920,1564.45,540,926 --x 505 --src 1080x1920 | tail -1
find $S/passes_$T -name '._*' -delete
$PY -I $B/comp_scene.py passes_$T/params.json passes_$T static passes_$T/plate_light.npy comp_$T.mp4 | tail -1
$PY -I $L/front_layer_over.py comp_$T.mp4 front1080/6547 comp_${T}_front.mp4 --strength $DUST | tail -1
$PY -I $B/verify_scene.py ../shot1/take_6547_f35-43.mp4 comp_$T.mp4 passes_$T/scene_static.json passes_$T/params.json "$AVT_MODELS/face_landmarker.task" verify_$T.json --every 4 2>/dev/null | tr -d '\n' | sed 's/  */ /g'; echo
$PY -I $R/lens_look.py --src comp_${T}_front.mp4 --out shot1_$T.mp4 --lens handheld_24 2>&1 | tail -1
ffmpeg -y -v error -i shot1_$T.mp4 -i ../shot1b/song_16.886-24.886.wav -map 0:v -map 1:a -c:v libx264 -crf 24 -preset slow -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart shot1_${T}_song_phone.mp4
$PY -I $R/mouth_scan.py shot1_$T.mp4 mouth_$T.csv 12 >/dev/null 2>&1
$PY -I $R/face_check.py --generated shot1_$T.mp4 --reference ../shot1/take_6547_f35-43.mp4 --face ../../alter_test_2026-11-26/faces/neutral.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_left.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_right.jpg --out face_sheet_$T.jpg --seconds 1,2.5,4,5.5,7 --zoom 1.6 2>&1 | tail -1
ls -la shot1_${T}_song_phone.mp4 | awk '{print $5}'
echo FINISHED $T
