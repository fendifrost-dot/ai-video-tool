#!/bin/zsh
# Z2 draft: the frozen ring (terrace/layers_z2 = the ring still, men unsoftened), a LENS zoom about plate row $ZR, column $ZC, the camera NOT
# travelling (test t2, 4 Dec: at 2x the drift carried on from Z1 tore the men at their edges; version kept as render_z2_drift_version.sh). His 27 eyes-open frames.
# usage: [ONLY="1+27"] [SKIPFG=1] ./render_z2.sh <tag> <zoom at frame 1> <zoom row> <zoom col> <zoom at the last frame>
set -e
export PATH=/opt/homebrew/bin:$PATH; N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; T=$1; F=27; L=$N/terrace/layers_z2; LB=$N/terrace/layers_z1_blade
X=(); [ -n "$ONLY" ] && X=(--only $ONLY)
A=($N/z1/ring_r1_registered.jpg $L/clean_z1.jpg); O=(--H 1.0 --tilt-cam 0 --prow 926 --frames $F --pct 200 --interp Cubic --push 0 --side 0 --rise 0 --ease linear --zoom0 $2 --zoom1 $5 --zoom-row $3 --zoom-col $4 $X)
mkdir -p $N/z2/log
[ -n "$SKIPFG" ] || "$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $N/z2/fgraw4k_$T --layers $W/terrace/layers_6547_h1s2 $O --pass fg --fg-dir $N/z2/static_fg_d1 --fg-s 2.2461 --fg-fold 2.53,1572,1455 --fg-foot $N/him/pillow_foot.npy --fg-scale 0.9,-0.0402,-1.0,-2.5414 --track "5.682,1965.31;1098.3,1897.182;966.192,-18.721;-98.046,45.901" > $N/z2/log/fg_$T.log 2>&1; echo CARD $(ls $N/z2/fgraw4k_$T | wc -l)
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $N/z2/env4k_$T --layers $L $O --step 1 > $N/z2/log/env_$T.log 2>&1; echo SCENE $(ls $N/z2/env4k_$T | wc -l)
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $N/z1/ring_r1_registered.jpg $LB/clean_black.jpg $N/z2/blade4k_$T --layers $LB $O --step 1 > $N/z2/log/blade_$T.log 2>&1; echo BLADE $(ls $N/z2/blade4k_$T | wc -l)
[ -n "$ONLY" ] && exit 0
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $N/z2/depth4k_$T --layers $L $O --step 1 --pass depth > $N/z2/log/depth_$T.log 2>&1; echo DISTANCE $(ls $N/z2/depth4k_$T | wc -l)
