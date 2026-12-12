#!/bin/zsh
# Shot 1 on the terrace over the VIDEO PLATE (30 Nov 2026, docs/PERFORMANCE_SHOT_ORDER.md step 5): the lane of
# finish_terrace_4k.sh with ONE thing changed: the room is the Seedance video of the place (registered to the still by
# lane/prep_room.py, his shadow and the scene's exposure by him/room_from_plate.py), not the still on layers. Camera
# locked, as the plate is. HE is his 4K take at scale 1.0, gain 1, no top light, no softening, no wrap.
# usage: finish_terrace_video.sh <tag> <room dir> [lens preset]
set -e
export PATH=/opt/homebrew/bin:$PATH; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"
W=/Volumes/T7/_avt_work/meditate_2026-11-26; S=$W/him; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; B=$R/blender; L=$W/lane; PY=~/.avt-venv/bin/python
T=$1; ROOM=$2; LENS=${3:-clean_50}; cd $S
find $S/$ROOM $S/placed4k -name '._*' -delete
$PY -I -c "
import cv2, numpy as np, os
os.makedirs('shadow_ones',exist_ok=True); one=np.full((8,8,3),200,np.uint8)
for i in range(0,193): cv2.imwrite('shadow_ones/s_%04d.png'%i,one)"
rm -rf passes_$T
$PY -I $B/setup_comp_inputs.py --fg placed4k/static_fg --placement placed4k/placement.json --room $ROOM --shadow shadow_ones --out passes_$T --white-plate 163,161,157 --white-source 163,161,157 --ppm 1190 --eye 0.8 --exposure 0 --wall-depth 12 | tail -1
$PY -I - <<PYEOF
import json
p='passes_$T/params.json'; P=json.load(open(p)); P['light']['top_light_stops']=[0.0,0.0]; P['lens'].update({'f_stop':16.0,'performer_softness_px':0,'wrap':0.0,'edge_tween_px':6,'edge_colour_from_inside_px':3.0}); P['source']['roll_deg']=0.0
P['_meditate']='terrace shot over the VIDEO plate T1 (job 5a9a8684), camera locked: his pixels untouched at scale 1.0; edge settings = the PROBLEM_INDEX ones doubled for the 4K frame'
json.dump(P,open(p,'w'),indent=1)
PYEOF
$PY -I $L/make_verify_scene.py ../shot1b/cam/vps_6547_solved.json placed4k/placement.json perf4k/p_0001.png passes_$T --plate 2160,3840,3128.9,1080,1852 --x 1010 --src 2160x3840 | tail -1
find $S/passes_$T -name '._*' -delete
$PY -I $B/comp_scene.py passes_$T/params.json passes_$T static passes_$T/plate_light.npy comp_$T.mp4 | tail -1
$PY -I $R/lens_look.py --src comp_$T.mp4 --out shot1_terrace_$T.mp4 --lens $LENS 2>&1 | tail -1
$PY -I $B/verify_scene.py ../shot1/take_6547_f35-43.mp4 comp_$T.mp4 passes_$T/scene_static.json passes_$T/params.json "$AVT_MODELS/face_landmarker.task" verify_$T.json --every 4 2>/dev/null | tr -d '\n' | sed 's/  */ /g'; echo
ffmpeg -y -v error -i shot1_terrace_$T.mp4 -i ../shot1b/song_16.886-24.886.wav -map 0:v -map 1:a -c:v libx264 -crf 18 -preset slow -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart shot1_terrace_${T}_song_phone.mp4
$PY -I $R/mouth_scan.py shot1_terrace_$T.mp4 mouth_$T.csv 12 >/dev/null 2>&1 || echo "mouth_scan did not run"
$PY -I $R/face_check.py --generated shot1_terrace_$T.mp4 --reference ../shot1/take_6547_f35-43.mp4 --face ../../alter_test_2026-11-26/faces/neutral.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_left.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_right.jpg --out face_sheet_$T.jpg --seconds 1,2.5,4,5.5,7 --zoom 1.6 2>&1 | tail -1
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=width,height,nb_read_frames -of csv=p=0 shot1_terrace_$T.mp4
echo FINISHED $T
