#!/bin/zsh
# Z2 draft: the frozen ring of Z1 (terrace/layers_z1), punched in 2x on his seated figure (lens zoom about plate row $ZR, column
# $ZC), the camera carrying Z1's drift on at the same speed (t 1.0 -> 1.51 of Z1's 52-frame move). His 27 eyes-open frames.
# usage: [ONLY="1+27"] [SKIPFG=1] ./render_z2.sh <tag> <zoom> <zoom row> <zoom col>
set -e
export PATH=/opt/homebrew/bin:$PATH; N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; T=$1; F=27; L=$N/terrace/layers_z1; LB=$N/terrace/layers_z1_blade
X=(); [ -n "$ONLY" ] && X=(--only $ONLY)
A=($N/z1/ring_r1_registered.jpg $L/clean_z1.jpg); O=(--H 1.0 --tilt-cam 0 --prow 926 --frames $F --pct 200 --interp Cubic --push 0.08 --side 0.025 --rise 0 --ease linear --t0 1.0 --t1 1.51 --zoom0 $2 --zoom1 $2 --zoom-row $3 --zoom-col $4 $X)
mkdir -p $N/z2/log
[ -n "$SKIPFG" ] || "$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $N/z2/fgraw4k_$T --layers $W/terrace/layers_6547_h1s2 $O --pass fg --fg-dir $N/z2/static_fg_d1 --fg-s 2.2461 --fg-fold 2.53,1572,1455 --fg-foot $N/him/pillow_foot.npy --fg-scale 0.9,-0.0402,-1.0,-2.5414 --track "5.682,1965.31;1098.3,1897.182;966.192,-18.721;-98.046,45.901" > $N/z2/log/fg_$T.log 2>&1; echo CARD $(ls $N/z2/fgraw4k_$T | wc -l)
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $N/z2/env4k_$T --layers $L $O --step 1 > $N/z2/log/env_$T.log 2>&1; echo SCENE $(ls $N/z2/env4k_$T | wc -l)
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $N/z1/ring_r1_registered.jpg $LB/clean_black.jpg $N/z2/blade4k_$T --layers $LB $O --step 1 > $N/z2/log/blade_$T.log 2>&1; echo BLADE $(ls $N/z2/blade4k_$T | wc -l)
[ -n "$ONLY" ] && exit 0
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $N/z2/depth4k_$T --layers $L $O --step 1 --pass depth > $N/z2/log/depth_$T.log 2>&1; echo DISTANCE $(ls $N/z2/depth4k_$T | wc -l)
