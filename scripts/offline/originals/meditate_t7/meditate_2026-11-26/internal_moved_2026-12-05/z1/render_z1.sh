#!/bin/zsh
# Z1 (the freeze) draft: his card, the scene, the blade matte and the distance through ONE steady camera drift -> the blade cut
# out of his card (it lies in front of him) -> finish. usage: [ONLY="1+52"] ./render_z1.sh <tag> <push m> <side m> <rise m>
set -e
export PATH=/opt/homebrew/bin:$PATH; N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; T=$1; F=52; L=$N/terrace/layers_z1; LB=$N/terrace/layers_z1_blade
MV=(--push $2 --side $3 --rise $4 --ease linear); X=(); [ -n "$ONLY" ] && X=(--only $ONLY)
A=($N/z1/ring_r1_registered.jpg $L/clean_z1.jpg); O=(--H 1.0 --tilt-cam 0 --prow 926 --frames $F --pct 200 --interp Cubic $MV $X)
if [ ! -d $LB ]; then
  mkdir -p $LB/plate $LB/far; for f in near.png stand.png front.png front_labels.npy foot_row.npy behind.png; do ln -s $L/$f $LB/$f; done
  $PY -I -c "
import cv2, numpy as np
m=cv2.imread('$L/blade.png',0); m=cv2.resize(m,(2160,3870),interpolation=cv2.INTER_LINEAR); z=np.zeros((3870,2160,3),np.uint8)
cv2.imwrite('$LB/matte_one.jpg',cv2.merge([m,m,m]),[cv2.IMWRITE_JPEG_QUALITY,100]); cv2.imwrite('$LB/black_one.jpg',z); cv2.imwrite('$LB/plate_behind.jpg',z[:2752,:1536]); cv2.imwrite('$LB/clean_black.jpg',z[:2752,:1536])"
  for i in $(seq 1 $F); do ln -s $LB/matte_one.jpg $LB/plate/p_$(printf %04d $i).jpg; ln -s $LB/black_one.jpg $LB/far/c_$(printf %04d $i).jpg; done
fi
mkdir -p $N/z1/log
[ -n "$SKIPFG" ] || "$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $N/z1/fgraw4k_$T --layers $W/terrace/layers_6547_h1s2 $O --pass fg --fg-dir $N/z1/static_fg --fg-s 2.2461 --fg-fold 2.53,1572,1455 --fg-foot $N/him/pillow_foot.npy --fg-scale 0.9,-0.0402,-1.0,-2.5414 --track "5.682,1965.31;1098.3,1897.182;966.192,-18.721;-98.046,45.901" > $N/z1/log/fg_$T.log 2>&1; echo CARD $(ls $N/z1/fgraw4k_$T | wc -l)
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $N/z1/env4k_$T --layers $L $O --step 1 > $N/z1/log/env_$T.log 2>&1; echo SCENE $(ls $N/z1/env4k_$T | wc -l)
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $N/z1/ring_r1_registered.jpg $LB/clean_black.jpg $N/z1/blade4k_$T --layers $LB $O --step 1 > $N/z1/log/blade_$T.log 2>&1; echo BLADE $(ls $N/z1/blade4k_$T | wc -l)
[ -n "$ONLY" ] && exit 0
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $N/z1/depth4k_$T --layers $L $O --step 1 --pass depth > $N/z1/log/depth_$T.log 2>&1; echo DISTANCE $(ls $N/z1/depth4k_$T | wc -l)
