#!/bin/zsh
# The 4K TEST Fendi asked for (28 Nov 2026): "run a test of the scene upscale and place me back in at 4k so I can see
# the difference". Same shot as finish_terrace.sh, rendered at 2160x3840: HE is his 4K take at scale 1.0 (never
# enlarged); the SCENE's still is 1536 px wide and is enlarged 1.41x by cubic filtering in the render (no model).
# usage: finish_terrace_4k.sh <tag> <frames N> [lens preset]     needs him/env4k and him/fg4k (terrace_set2.py --pct 200)
set -e
export PATH=/opt/homebrew/bin:$PATH
W=/Volumes/T7/_avt_work/meditate_2026-11-26; S=$W/him; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; B=$R/blender; PY=~/.avt-venv/bin/python
T=$1; N=$2; LENS=${3:-clean_50}; cd $S
find $S/env4k $S/fg4k -name '._*' -delete
$PY -I - <<EOF
import cv2, numpy as np, os, json
S="$S/"; N=$N; os.makedirs(S+"env4k_m",exist_ok=True); os.makedirs(S+"shadow_ones",exist_ok=True)
lin=lambda v: np.where(v<=0.04045, v/12.92, ((v+0.055)/1.055)**2.4); srgb=lambda v: np.where(v<=0.0031308, v*12.92, 1.055*np.power(np.clip(v,0,None),1/2.4)-0.055)
G=np.array([0.679,0.724,0.701],np.float32)     # B, G, R: the scene's white brought to his white pillow (finish_terrace.sh)
for i in range(1,N+1):
    e=cv2.imread(S+"env4k/f_%04d.png"%i).astype(np.float32)/255; cv2.imwrite(S+"env4k_m/f_%04d.png"%i,(np.clip(srgb(lin(e)*G),0,1)*65535).round().astype(np.uint16),[cv2.IMWRITE_PNG_COMPRESSION,1])
one=np.full((8,8,3),200,np.uint8)
for i in range(0,N+1): cv2.imwrite(S+"shadow_ones/s_%04d.png"%i,one)
PL=json.load(open(S+"placed4k/placement.json")); tr=json.load(open(S+"fg4k/track.json"))
PL.update({"depth_m_per_frame":tr["his_depth_per_frame"][:N],"feet_row_per_frame":PL["feet_row_per_frame"][:N]}); json.dump(PL,open(S+"placement_move4k.json","w"),indent=1); print("scene at his exposure:",N,"frames at 4K")
EOF
rm -rf passes_$T
$PY -I $B/setup_comp_inputs.py --fg fg4k --placement placement_move4k.json --room env4k_m --shadow shadow_ones --out passes_$T --white-plate 163,161,157 --white-source 163,161,157 --ppm 1190 --eye 0.8 --exposure 0 --wall-depth 12 | tail -1
$PY -I - <<EOF
import json
p='passes_$T/params.json'; P=json.load(open(p)); P['light']['top_light_stops']=[0.0,0.0]; P['lens'].update({'f_stop':16.0,'performer_softness_px':0,'wrap':0.0,'edge_tween_px':6,'edge_colour_from_inside_px':3.0}); P['source']['roll_deg']=0.0
P['_meditate']='4K test of the terrace shot: his pixels untouched at scale 1.0; the edge settings are the PROBLEM_INDEX ones doubled in pixels for the doubled frame'
json.dump(P,open(p,'w'),indent=1)
s='passes_$T/scene_static.json'; J=json.load(open(s)); tr=json.load(open('fg4k/track.json')); J['card_corners_px_per_frame']=[[[2*a,2*b] for a,b in fr] for fr in tr['per_frame']]; J['texture_scale']=1.0; json.dump(J,open(s,'w'))
EOF
find $S/passes_$T -name '._*' -delete
$PY -I $B/comp_scene.py passes_$T/params.json passes_$T static passes_$T/plate_light.npy comp_$T.mp4 | tail -1
$PY -I $R/lens_look.py --src comp_$T.mp4 --out shot1_terrace_$T.mp4 --lens $LENS 2>&1 | tail -1
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=width,height,nb_read_frames -of csv=p=0 shot1_terrace_$T.mp4
echo FINISHED $T
