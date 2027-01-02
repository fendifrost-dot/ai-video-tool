#!/bin/zsh
# TEST T3 (29 Nov 2026): the terrace shot at 4K with HIS CARD PASS taken from another folder (his light changed by
# beeble_test/relight.py + apply_ratio.py). Everything else is finish_terrace_4k.sh unchanged: same scene frames
# (env4k_m, already made), same placement, same compositor settings, same lens look. ONE change: his card's colour.
# usage: finish_relight_test.sh <tag> <frames N> <fg dir (in him/)> [lens preset]
set -e
export PATH=/opt/homebrew/bin:$PATH; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"
W=/Volumes/T7/_avt_work/meditate_2026-11-26; S=$W/him; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; B=$R/blender; PY=~/.avt-venv/bin/python
T=$1; N=$2; FG=$3; LENS=${4:-clean_50}; cd $S
find $S/$FG -name '._*' -delete
$PY -I - <<EOF
import json
S="$S/"; N=$N
PL=json.load(open(S+"placed4k/placement.json")); tr=json.load(open(S+"$FG/track.json"))
PL.update({"depth_m_per_frame":tr["his_depth_per_frame"][:N],"feet_row_per_frame":PL["feet_row_per_frame"][:N]}); json.dump(PL,open(S+"placement_move4k_$T.json","w"),indent=1)
EOF
rm -rf passes_$T
$PY -I $B/setup_comp_inputs.py --fg $FG --placement placement_move4k_$T.json --room env4k_m --shadow shadow_ones --out passes_$T --white-plate 163,161,157 --white-source 163,161,157 --ppm 1190 --eye 0.8 --exposure 0 --wall-depth 12 | tail -1
$PY -I - <<EOF
import json
p='passes_$T/params.json'; P=json.load(open(p)); P['light']['top_light_stops']=[0.0,0.0]; P['lens'].update({'f_stop':16.0,'performer_softness_px':0,'wrap':0.0,'edge_tween_px':6,'edge_colour_from_inside_px':3.0}); P['source']['roll_deg']=0.0
P['_meditate']='TEST T3: the terrace shot at 4K, his card pass from $FG (the scene light on his surface from Beeble passes); all else as t4k2'
json.dump(P,open(p,'w'),indent=1)
s='passes_$T/scene_static.json'; J=json.load(open(s)); tr=json.load(open('$FG/track.json')); J['card_corners_px_per_frame']=[[[2*a,2*b] for a,b in fr] for fr in tr['per_frame']]; J['texture_scale']=1.0; json.dump(J,open(s,'w'))
EOF
find $S/passes_$T -name '._*' -delete
$PY -I $B/comp_scene.py passes_$T/params.json passes_$T static passes_$T/plate_light.npy comp_$T.mp4 | tail -1
$PY -I $R/lens_look.py --src comp_$T.mp4 --out shot1_terrace_$T.mp4 --lens $LENS 2>&1 | tail -1
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=width,height,nb_read_frames -of csv=p=0 shot1_terrace_$T.mp4
ffmpeg -y -v error -i shot1_terrace_$T.mp4 -i ../shot1b/song_16.886-24.886.wav -map 0:v -map 1:a -c:v libx264 -crf 18 -preset slow -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart shot1_terrace_${T}_song_phone.mp4
echo FINISHED $T
