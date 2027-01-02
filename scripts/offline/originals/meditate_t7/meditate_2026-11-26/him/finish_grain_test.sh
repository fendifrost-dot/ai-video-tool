#!/bin/zsh
# GRAIN TEST (Fendi, 28 Nov 2026): the terrace scene re-made WITHOUT grain (terrace/swap_nograin.py, him/env4k_ng), him
# composited at 4K with NO grain added by the compositor, then ONE moving film grain over the finished frame.
# usage: finish_grain_test.sh <tag> <frames N> <his softening px, 0 = his pixels untouched> [grain strength, default 1.7]
set -e
export PATH=/opt/homebrew/bin:$PATH
W=/Volumes/T7/_avt_work/meditate_2026-11-26; S=$W/him; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; B=$R/blender; PY=~/.avt-venv/bin/python
T=$1; N=$2; SOFT=$3; GR=${4:-1.7}; cd $S
$PY -I - <<PYEOF
import cv2, numpy as np, os, json
S="$S/"; N=$N; os.makedirs(S+"env4k_ng_m",exist_ok=True)
lin=lambda v: np.where(v<=0.04045, v/12.92, ((v+0.055)/1.055)**2.4); srgb=lambda v: np.where(v<=0.0031308, v*12.92, 1.055*np.power(np.clip(v,0,None),1/2.4)-0.055)
G=np.array([0.679,0.724,0.701],np.float32)     # B, G, R: the scene's white brought to his white pillow (unchanged: the grain-free stills were brought back to the old stills' colour)
for i in range(1,N+1):
    if os.path.exists(S+"env4k_ng_m/f_%04d.png"%i): continue
    e=cv2.imread(S+"env4k_ng/f_%04d.png"%i).astype(np.float32)/255; cv2.imwrite(S+"env4k_ng_m/f_%04d.png"%i,(np.clip(srgb(lin(e)*G),0,1)*65535).round().astype(np.uint16),[cv2.IMWRITE_PNG_COMPRESSION,1])
PL=json.load(open(S+"placed4k/placement.json")); tr=json.load(open(S+"fg4k/track.json"))
PL.update({"depth_m_per_frame":tr["his_depth_per_frame"][:N],"feet_row_per_frame":PL["feet_row_per_frame"][:N]}); json.dump(PL,open(S+"placement_move4k_$T.json","w"),indent=1)
PYEOF
rm -rf passes_$T
$PY -I $B/setup_comp_inputs.py --fg fg4k --placement placement_move4k_$T.json --room env4k_ng_m --shadow shadow_ones --out passes_$T --white-plate 163,161,157 --white-source 163,161,157 --ppm 1190 --eye 0.8 --exposure 0 --wall-depth 12 | tail -1
$PY -I - <<PYEOF
import json
p='passes_$T/params.json'; P=json.load(open(p)); P['light']['top_light_stops']=[0.0,0.0]; P['lens'].update({'f_stop':16.0,'performer_softness_px':$SOFT,'wrap':0.0,'edge_tween_px':6,'edge_colour_from_inside_px':3.0}); P['source']['roll_deg']=0.0
P['_meditate']='GRAIN TEST: grain-free scene, compositor grain 0 (comp_scene_grain_test.py, AVT_COMP_GRAIN=0), his softening $SOFT px, one moving film grain afterwards (film_grain.py)'
json.dump(P,open(p,'w'),indent=1)
s='passes_$T/scene_static.json'; J=json.load(open(s)); tr=json.load(open('fg4k/track.json')); J['card_corners_px_per_frame']=[[[2*a,2*b] for a,b in fr] for fr in tr['per_frame']]; J['texture_scale']=1.0; json.dump(J,open(s,'w'))
PYEOF
find $S/passes_$T -name '._*' -delete
AVT_COMP_GRAIN=0 $PY -I comp_scene_grain_test.py passes_$T/params.json passes_$T static passes_$T/plate_light.npy comp_$T.mp4 | tail -1
$PY -I film_grain.py comp_$T.mp4 shot1_terrace_$T.mp4 --strength $GR --vignette 0.15 | tail -2
echo FINISHED $T
