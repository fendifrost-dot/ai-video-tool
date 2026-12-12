#!/bin/zsh
# Shot 1 on the terrace: the CRANE MOVE over the VIDEO PLATE (30 Nov 2026). Fendi on shot1_terrace_v1 (video plate,
# camera locked): "Where's the crane camera movement?" This is finish_terrace_4k.sh (the crane lane he saw as t4k2) with
# ONE thing changed: the scene frames come from the set textured with the Seedance plate's frames
# (him/layers_from_plate.py -> terrace_set2.py, same move: rise 0.30, push 0.22, side 0.05, tilt -6, pan 0.6), not from
# the still. HE is the same pass as t4k2 (him/fg4k_fold: his 4K take on his card through the same camera), gain 1.
# 30 Nov 2026, ONE change from finish_terrace_crane_video.sh: his pass is him/fg4k_fold (terrace_set2.py --fg-fold 2.53,1572,1455: his card folded at the pillow edge and at his lap, body upright at 2.53 m), not the flat card him/fg4k.
# finish_terrace_crane_dof.sh: ONE more change: the scene is softened by DISTANCE (comp_scene.py's own depth of field, unchanged), focus on him.
# The distances are the set's own (terrace_set2.py --pass depth -> him/depth4k_vid2); nothing is allowed nearer than he is
# (comp_scene.py would lay it over him), so the stone in front of him stays sharp. He is not touched.
# usage: finish_terrace_crane_dof.sh <tag> <env dir> <f-stop> <depth dir>   (was: <tag> <env dir> [lens preset]
set -e
export PATH=/opt/homebrew/bin:$PATH; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"
W=/Volumes/T7/_avt_work/meditate_2026-11-26; S=$W/him; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; B=$R/blender; PY=~/.avt-venv/bin/python
T=$1; ENV=$2; FSTOP=$3; DEPTH=$4; LENS=clean_50; N=192; cd $S
find $S/$ENV $S/fg4k_fold -name '._*' -delete
$PY -I - <<PYEOF
import cv2, numpy as np, os, json
S="$S/"; N=$N; E="$ENV"; os.makedirs(S+E+"_m",exist_ok=True); os.makedirs(S+"shadow_ones",exist_ok=True)
lin=lambda v: np.where(v<=0.04045, v/12.92, ((v+0.055)/1.055)**2.4); srgb=lambda v: np.where(v<=0.0031308, v*12.92, 1.055*np.power(np.clip(v,0,None),1/2.4)-0.055)
G=np.array([0.679,0.724,0.701],np.float32)     # B, G, R: the scene's white brought to his white pillow (finish_terrace.sh)
for i in range(1,N+1):
    e=cv2.imread(S+E+"/f_%04d.png"%i).astype(np.float32)/255; cv2.imwrite(S+E+"_m/f_%04d.png"%i,(np.clip(srgb(lin(e)*G),0,1)*65535).round().astype(np.uint16),[cv2.IMWRITE_PNG_COMPRESSION,1])
one=np.full((8,8,3),200,np.uint8)
for i in range(0,N+1): cv2.imwrite(S+"shadow_ones/s_%04d.png"%i,one)
PL=json.load(open(S+"placed4k/placement.json")); tr=json.load(open(S+"fg4k_fold/track.json"))
PL.update({"depth_m_per_frame":tr["his_depth_per_frame"][:N],"feet_row_per_frame":PL["feet_row_per_frame"][:N]}); json.dump(PL,open(S+"placement_move4k.json","w"),indent=1); print("scene at his exposure:",N,"frames at 4K")
PYEOF
rm -rf passes_$T
$PY -I $B/setup_comp_inputs.py --fg fg4k_fold --placement placement_move4k.json --room ${ENV}_m --shadow shadow_ones --out passes_$T --white-plate 163,161,157 --white-source 163,161,157 --ppm 1190 --eye 0.8 --exposure 0 --wall-depth 12 | tail -1
$PY -I - <<PYEOF
import json
p='passes_$T/params.json'; P=json.load(open(p)); P['light']['top_light_stops']=[0.0,0.0]; P['lens'].update({'f_stop':$FSTOP,'performer_softness_px':0,'wrap':0.0,'edge_tween_px':6,'edge_colour_from_inside_px':3.0}); P['source']['roll_deg']=0.0
P['_meditate']='terrace shot, crane move over the VIDEO plate T1 (job 5a9a8684): his pixels untouched at scale 1.0; edge settings = the PROBLEM_INDEX ones doubled for the 4K frame'
json.dump(P,open(p,'w'),indent=1)
s='passes_$T/scene_static.json'; J=json.load(open(s)); tr=json.load(open('fg4k_fold/track.json')); J['card_corners_px_per_frame']=[[[2*a,2*b] for a,b in fr] for fr in tr['per_frame']]; J['texture_scale']=1.0; json.dump(J,open(s,'w'))
PYEOF
$PY -I - <<PYEOF
import cv2, numpy as np, json
zf=json.load(open('placement_move4k.json'))['depth_m_per_frame']; mx=0
for i in range(1,$N+1):
    z=cv2.imread('$DEPTH/f_%04d.png'%i,cv2.IMREAD_UNCHANGED).astype(np.float32)/65535*50.0; z=np.maximum(z,zf[i-1]); cv2.imwrite('passes_$T/static_depth/f_%04d.png'%i,(np.clip(z/50.0,0,1)*65535).round().astype(np.uint16),[cv2.IMWRITE_PNG_COMPRESSION,1])
print('distance frames for the depth of field:',$N,'; focus on him at %.2f to %.2f m, f/$FSTOP'%(min(zf),max(zf)))
PYEOF
find $S/passes_$T -name '._*' -delete
$PY -I $B/comp_scene.py passes_$T/params.json passes_$T static passes_$T/plate_light.npy comp_$T.mp4 | tail -1
$PY -I $R/lens_look.py --src comp_$T.mp4 --out shot1_terrace_$T.mp4 --lens $LENS 2>&1 | tail -1
ffmpeg -y -v error -i shot1_terrace_$T.mp4 -i ../shot1b/song_16.886-24.886.wav -map 0:v -map 1:a -c:v libx264 -b:v 25M -maxrate 27M -bufsize 50M -preset slow -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart shot1_terrace_${T}_song_phone.mp4
$PY -I $R/mouth_scan.py shot1_terrace_$T.mp4 mouth_$T.csv 12 >/dev/null 2>&1 || echo "mouth_scan did not run"
$PY -I $R/face_check.py --generated shot1_terrace_$T.mp4 --reference ../shot1/take_6547_f35-43.mp4 --face ../../alter_test_2026-11-26/faces/neutral.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_left.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_right.jpg --out face_sheet_$T.jpg --seconds 1,2.5,4,5.5,7 --zoom 1.6 2>&1 | tail -1
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=width,height,nb_read_frames -of csv=p=0 shot1_terrace_$T.mp4
echo FINISHED $T
