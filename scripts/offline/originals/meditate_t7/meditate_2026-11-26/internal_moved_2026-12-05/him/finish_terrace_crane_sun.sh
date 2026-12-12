#!/bin/zsh
# Shot 1 on the terrace, crane move, depth of field: finish_terrace_crane_seated.sh (c10's) with ONE thing changed: the
# SCENE frames are a parameter with an absolute path (a scene pass rendered on the Studio's disk), and the step that
# brings them to his exposure (the same gain as finish_terrace_crane_dof.sh: 0.679, 0.724, 0.701) runs here into <env>_m.
# For c11 the scene is him/env4k_sunB: c10's scene with HIS SHADOW FROM SUN B baked into the stone in place of the soft
# sky shadow (Fendi, 1 Dec 2026: "Let's do Sun B"). His pass, distances, depth of field, lens look: c10's, unchanged.
# usage: finish_terrace_crane_sun.sh <tag> <scene dir, absolute> <f-stop> <depth dir on the T7> <his pass dir, absolute> [frames, default 192] [face sheet seconds]
# (scene frames already at his exposure in <scene>_m are kept, not made again)
set -e
export PATH=/opt/homebrew/bin:$PATH; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"
W=/Volumes/T7/_avt_work/meditate_2026-11-26; S=$W/him; O=/Users/workhard/avt_work/meditate_2026-11-26/him; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; B=$R/blender; PY=~/.avt-venv/bin/python
T=$1; ENV=$2; FSTOP=$3; DEPTH=$4; FG=$5; LENS=clean_50; N=${6:-192}; SECS=${7:-1,2.5,4,5.5,7}; cd $O
[ -f $ENV/f_$(printf %04d $N).png ] || { echo "the scene frames are missing: $ENV"; exit 1; }
$PY -I - <<PYEOF
import cv2, numpy as np, os
E="$ENV"; N=$N; os.makedirs(E+"_m",exist_ok=True)
lin=lambda v: np.where(v<=0.04045, v/12.92, ((v+0.055)/1.055)**2.4); srgb=lambda v: np.where(v<=0.0031308, v*12.92, 1.055*np.power(np.clip(v,0,None),1/2.4)-0.055)
G=np.array([0.679,0.724,0.701],np.float32)     # B, G, R: the scene's white brought to his white pillow (finish_terrace.sh)
for i in range(1,N+1):
    if os.path.exists(E+"_m/f_%04d.png"%i): continue
    e=cv2.imread(E+"/f_%04d.png"%i).astype(np.float32)/255; cv2.imwrite(E+"_m/f_%04d.png"%i,(np.clip(srgb(lin(e)*G),0,1)*65535).round().astype(np.uint16),[cv2.IMWRITE_PNG_COMPRESSION,1])
print("scene at his exposure:",N,"frames")
PYEOF
[ -f $FG/f_$(printf %04d $N).png ] && [ -f $FG/track.json ] || { echo "his pass is not complete: $FG"; exit 1; }
$PY -I - <<PYEOF
import json
S="$S/"; O="$O/"; N=$N
PL=json.load(open(S+"placed4k/placement.json")); tr=json.load(open("$FG/track.json"))
PL.update({"depth_m_per_frame":tr["his_depth_per_frame"][:N],"feet_row_per_frame":PL["feet_row_per_frame"][:N]}); json.dump(PL,open(O+"placement_move4k_$T.json","w"),indent=1); print("his distance through the move: %.3f to %.3f m" % (min(PL["depth_m_per_frame"]), max(PL["depth_m_per_frame"])))
PYEOF
rm -rf passes_$T
$PY -I $B/setup_comp_inputs.py --fg $FG --placement placement_move4k_$T.json --room ${ENV}_m --shadow $S/shadow_ones --out passes_$T --white-plate 163,161,157 --white-source 163,161,157 --ppm 1190 --eye 0.8 --exposure 0 --wall-depth 12 | tail -1
$PY -I - <<PYEOF
import json
p='passes_$T/params.json'; P=json.load(open(p)); P['light']['top_light_stops']=[0.0,0.0]; P['lens'].update({'f_stop':$FSTOP,'performer_softness_px':0,'wrap':0.0,'edge_tween_px':6,'edge_colour_from_inside_px':3.0}); P['source']['roll_deg']=0.0
P['_meditate']='terrace shot, crane move over the VIDEO plate T1 (job 5a9a8684): his pixels untouched at scale 1.0; edge settings = the PROBLEM_INDEX ones doubled for the 4K frame; his pass $FG'
json.dump(P,open(p,'w'),indent=1)
s='passes_$T/scene_static.json'; J=json.load(open(s)); tr=json.load(open('$FG/track.json')); J['card_corners_px_per_frame']=[[[2*a,2*b] for a,b in fr] for fr in tr['per_frame']]; J['texture_scale']=1.0; json.dump(J,open(s,'w'))
PYEOF
$PY -I - <<PYEOF
import cv2, numpy as np, json
zf=json.load(open('placement_move4k_$T.json'))['depth_m_per_frame']
for i in range(1,$N+1):
    z=cv2.imread('$S/$DEPTH/f_%04d.png'%i,cv2.IMREAD_UNCHANGED).astype(np.float32)/65535*50.0; z=np.maximum(z,zf[i-1]); cv2.imwrite('passes_$T/static_depth/f_%04d.png'%i,(np.clip(z/50.0,0,1)*65535).round().astype(np.uint16),[cv2.IMWRITE_PNG_COMPRESSION,1])
print('distance frames for the depth of field:',$N,'; focus on him at %.2f to %.2f m, f/$FSTOP'%(min(zf),max(zf)))
PYEOF
$PY -I $B/comp_scene.py passes_$T/params.json passes_$T static passes_$T/plate_light.npy comp_$T.mp4 | tail -1
$PY -I $R/lens_look.py --src comp_$T.mp4 --out shot1_terrace_$T.mp4 --lens $LENS 2>&1 | tail -1
ffmpeg -y -v error -i shot1_terrace_$T.mp4 -i $W/shot1b/song_16.886-24.886.wav -map 0:v -map 1:a -c:v libx264 -b:v 25M -maxrate 27M -bufsize 50M -preset slow -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart shot1_terrace_${T}_song_phone.mp4
$PY -I $R/mouth_scan.py shot1_terrace_$T.mp4 mouth_$T.csv 12 >/dev/null 2>&1 || echo "mouth_scan did not run"
$PY -I $R/face_check.py --generated shot1_terrace_$T.mp4 --reference $W/shot1/take_6547_f35-43.mp4 --face $W/../alter_test_2026-11-26/faces/neutral.jpg --face $W/../alter_test_2026-11-26/faces/three_quarter_left.jpg --face $W/../alter_test_2026-11-26/faces/three_quarter_right.jpg --out face_sheet_$T.jpg --seconds $SECS --zoom 1.6 2>&1 | tail -1
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=width,height,nb_read_frames -of csv=p=0 shot1_terrace_$T.mp4
echo FINISHED $T
