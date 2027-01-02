#!/bin/zsh
# Shot 1 from a prepared room directory on: usage finish_from_room.sh <room_dir> <tag> [dust strength]
set -e
export PATH=/opt/homebrew/bin:$PATH; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"
W=/Volumes/T7/_avt_work/meditate_2026-11-26; S=$W/shot1b; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; B=$R/blender; L=$W/lane; PY=~/.avt-venv/bin/python
ROOM=$1; T=$2; DUST=${3:-0.55}; cd $S
find $S/$ROOM -name '._*' -delete
$PY -I $B/setup_comp_inputs.py --fg placed/static_fg --placement placed/placement.json --room $ROOM --shadow shadow --out passes_$T --white-plate 163,161,157 --white-source 163,161,157 --ppm 595 --eye 0.8 --exposure 0 --wall-depth 12 | tail -1
$PY -I -c "
import json
p='passes_$T/params.json'; P=json.load(open(p)); P['light']['top_light_stops']=[0.0,0.0]; P['lens']['f_stop']=16.0
P['_meditate']='top light off (his own soft frontal light is in the take; gain 1.0); f/16: his iPhone take is deep focus, so the hall is too'
json.dump(P,open(p,'w'),indent=1)"
$PY -I $L/make_verify_scene.py cam/vps_6547_solved.json placed/placement.json ../scene6547/perf/p_0001.png passes_$T --plate 1080,1920,1564.45,540,926 --x 505 --src 1080x1920 | tail -1
find $S/passes_$T -name '._*' -delete
$PY -I $B/comp_scene.py passes_$T/params.json passes_$T static passes_$T/plate_light.npy comp_$T.mp4 | tail -1
$PY -I $L/front_layer_over.py comp_$T.mp4 front/6547 comp_${T}_front.mp4 --strength $DUST | tail -1
$PY -I $B/verify_scene.py ../shot1/take_6547_f35-43.mp4 comp_$T.mp4 passes_$T/scene_static.json passes_$T/params.json "$AVT_MODELS/face_landmarker.task" verify_$T.json --every 4 2>/dev/null | tr -d '\n' | sed 's/  */ /g'; echo
$PY -I $R/lens_look.py --src comp_${T}_front.mp4 --out shot1_$T.mp4 --lens handheld_24 2>&1 | tail -1
ffmpeg -y -v error -i shot1_$T.mp4 -i song_16.886-24.886.wav -map 0:v -map 1:a -c:v libx264 -crf 24 -preset slow -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart shot1_${T}_song_phone.mp4
ffmpeg -y -v error -i shot1_$T.mp4 -vf "select='eq(n\,0)+eq(n\,38)+eq(n\,76)+eq(n\,114)+eq(n\,152)+eq(n\,190)',scale=360:-2,tile=6x1" -frames:v 1 -q:v 2 shot1_${T}_sheet.jpg
$PY -I $R/mouth_scan.py shot1_$T.mp4 mouth_$T.csv 12 >/dev/null 2>&1
$PY -I $R/face_check.py --generated shot1_$T.mp4 --reference ../shot1/take_6547_f35-43.mp4 --face ../../alter_test_2026-11-26/faces/neutral.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_left.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_right.jpg --out face_sheet_$T.jpg --seconds 1,2.5,4,5.5,7 --zoom 1.6 2>&1 | tail -1
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=width,height,nb_read_frames -of csv=p=0 shot1_$T.mp4; ls -la shot1_${T}_song_phone.mp4 | awk '{print $5}'
echo FINISHED $T
