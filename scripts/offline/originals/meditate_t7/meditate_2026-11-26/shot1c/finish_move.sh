#!/bin/zsh
# Shot 1 through a MOVING camera (28 Nov): passes made by lane/reproject_room.py. usage: finish_move.sh <passes dir> <move> <tag> [dust]
set -e
export PATH=/opt/homebrew/bin:$PATH; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"
W=/Volumes/T7/_avt_work/meditate_2026-11-26; S=$W/shot1c; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; B=$R/blender; L=$W/lane; PY=~/.avt-venv/bin/python
P=$1; M=$2; T=$3; DUST=${4:-0.55}; cd $S
mkdir -p $P/${M}_refl $P/${M}_depth
[ -f $P/${M}_refl/f_0192.png ] || cp passes_r2/static_refl/f_*.png $P/${M}_refl/
cp passes_r2/static_depth/f_0001.png $P/${M}_depth/f_0001.png
find $S/$P -name '._*' -delete
$PY -I $B/comp_scene.py $P/params.json $P $M $P/plate_light.npy comp_$T.mp4 | tail -1
$PY -I $L/front_layer_over.py comp_$T.mp4 front1080/6547 comp_${T}_front.mp4 --strength $DUST | tail -1
$PY -I $R/lens_look.py --src comp_${T}_front.mp4 --out shot1_$T.mp4 --lens handheld_24 2>&1 | tail -1
ffmpeg -y -v error -i shot1_$T.mp4 -i ../shot1b/song_16.886-24.886.wav -map 0:v -map 1:a -c:v libx264 -crf 22 -preset slow -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart shot1_${T}_song_phone.mp4
$PY -I $R/mouth_scan.py shot1_$T.mp4 mouth_$T.csv 12 >/dev/null 2>&1 || echo "mouth_scan did not run"
$PY -I $R/face_check.py --generated shot1_$T.mp4 --reference ../shot1/take_6547_f35-43.mp4 --face ../../alter_test_2026-11-26/faces/neutral.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_left.jpg --face ../../alter_test_2026-11-26/faces/three_quarter_right.jpg --out face_sheet_$T.jpg --seconds 1,2.5,4,5.5,7 --zoom 1.6 2>&1 | tail -1
ffmpeg -y -v error -i shot1_$T.mp4 -vf "select='not(mod(n\,24))',scale=360:-2,tile=8x1" -frames:v 1 -q:v 3 shot1_${T}_sheet.jpg
ls -la shot1_${T}_song_phone.mp4 | awk '{print $5}'
echo FINISHED $T
