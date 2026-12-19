#!/bin/zsh
# Shot 1 on the TERRACE (28 Nov 2026): HIS PIXELS UNTOUCHED (gain 1, no top light, no softening, no wrap) on HIS OWN
# pillow (decorated in place), over the terrace set rendered through one crane move. The SCENE is brought to him:
# its exposure and white are scaled so the terrace's whitewash reads like his white pillow did in the take.
# usage: finish_terrace.sh <tag> [lens preset, default clean_50]
# needs: him/env (terrace_set2.py env pass, his shadow baked into the plate), him/fg (terrace_set2.py --pass fg, with
# track.json), him/placed4k/placement.json.
set -e
export PATH=/opt/homebrew/bin:$PATH; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"
W=/Volumes/T7/_avt_work/meditate_2026-11-26; S=$W/him; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; B=$R/blender; PY=~/.avt-venv/bin/python
T=$1; LENS=${2:-clean_50}; cd $S
find $S/env $S/fg -name '._*' -delete
# 1. the scene at his exposure: linear gain per channel R,G,B = his white pillow (lit part, sRGB 184,181,171) over the
#    terrace's whitewash (stupas and wall, lit part). Measured, not chosen: -0.51 / -0.47 / -0.56 stop.
$PY -I - <<'EOF'
import cv2, numpy as np, os, json
S="/Volumes/T7/_avt_work/meditate_2026-11-26/him/"; os.makedirs(S+"env_m",exist_ok=True); os.makedirs(S+"shadow_ones",exist_ok=True)
lin=lambda v: np.where(v<=0.04045, v/12.92, ((v+0.055)/1.055)**2.4); srgb=lambda v: np.where(v<=0.0031308, v*12.92, 1.055*np.power(np.clip(v,0,None),1/2.4)-0.055)
G=np.array([0.679,0.724,0.701],np.float32)     # B, G, R
for i in range(1,193):
    e=cv2.imread(S+"env/f_%04d.png"%i).astype(np.float32)/255; cv2.imwrite(S+"env_m/f_%04d.png"%i,(np.clip(srgb(lin(e)*G),0,1)*65535).round().astype(np.uint16))
one=np.full((8,8,3),200,np.uint8)
for i in range(0,193): cv2.imwrite(S+"shadow_ones/s_%04d.png"%i,one)        # his shadow is already in the plate (baked on the stone in the still camera's frame)
PL=json.load(open(S+"placed4k/placement.json")); tr=json.load(open(S+"fg/track.json"))
PL.update({"plate_focal_px":1564.45,"plate_horizon_row":926.0,"scale":PL["scale"]*0.5,"feet_row_per_frame":[v/2 for v in PL["feet_row_per_frame"]],"depth_m_per_frame":tr["his_depth_per_frame"],"_note":"placed at 2160x3840 (scale 1.0 of the take); these numbers are for the 1080x1920 passes; his depth per frame is along the moving camera's lens"})
json.dump(PL,open(S+"placement_move.json","w"),indent=1); print("scene at his exposure: 192 frames; his depth",round(tr["his_depth_per_frame"][0],3),"->",round(tr["his_depth_per_frame"][-1],3),"m")
EOF
rm -rf passes_$T
$PY -I $B/setup_comp_inputs.py --fg fg --placement placement_move.json --room env_m --shadow shadow_ones --out passes_$T --white-plate 163,161,157 --white-source 163,161,157 --ppm 595 --eye 0.8 --exposure 0 --wall-depth 12 | tail -1
$PY -I - <<EOF
import json
p='passes_$T/params.json'; P=json.load(open(p)); P['light']['top_light_stops']=[0.0,0.0]; P['lens']['f_stop']=16.0; P['lens']['performer_softness_px']=0; P['lens']['wrap']=0.0; P['source']['roll_deg']=0.0
P['_meditate']='the Hyenas way on the terrace: his pixels untouched (gain 1, no top light, no softening, no wrap) on his own pillow decorated in place; the scene is the terrace set (terrace_set2.py, one crane move), its exposure and white scaled to his (his white pillow over the whitewash), his shadow from the terrace light model baked on the stone'
json.dump(P,open(p,'w'),indent=1)
s='passes_$T/scene_static.json'; J=json.load(open(s)); tr=json.load(open('fg/track.json')); J['card_corners_px_per_frame']=tr['per_frame']; J['texture_scale']=1.0; json.dump(J,open(s,'w'))
print('card corners frame 1', [[round(a,1) for a in c] for c in tr['per_frame'][0]])
EOF
find $S/passes_$T -name '._*' -delete
$PY -I $B/comp_scene.py passes_$T/params.json passes_$T static passes_$T/plate_light.npy comp_$T.mp4 | tail -1
$PY -I $R/lens_look.py --src comp_$T.mp4 --out shot1_terrace_$T.mp4 --lens $LENS 2>&1 | tail -1
$PY -I $B/verify_scene.py ../shot1/take_6547_f35-43.mp4 comp_$T.mp4 passes_$T/scene_static.json passes_$T/params.json "$AVT_MODELS/face_landmarker.task" verify_$T.json --every 4 2>/dev/null | tr -d '\n' | sed 's/  */ /g'; echo
ffmpeg -y -v error -i shot1_terrace_$T.mp4 -i ../shot1b/song_16.886-24.886.wav -map 0:v -map 1:a -c:v libx264 -crf 18 -preset slow -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart shot1_terrace_${T}_song_phone.mp4
$PY -I $R/mouth_scan.py shot1_terrace_$T.mp4 mouth_$T.csv 12 >/dev/null 2>&1 || echo "mouth_scan did not run"
$PY -I $R/face_check.py --generated shot1_terrace_$T.mp4 --reference ../shot1/take_6547_f35-43.mp4 --face ../../alter_test_2026-11-26/faces/neutral.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_left.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_right.jpg --out face_sheet_$T.jpg --seconds 1,2.5,4,5.5,7 --zoom 1.6 2>&1 | tail -1
ffmpeg -y -v error -i shot1_terrace_$T.mp4 -vf "select='not(mod(n\,24))',scale=360:-2,tile=8x1" -frames:v 1 -q:v 3 shot1_terrace_${T}_sheet.jpg
echo FINISHED $T
