#!/bin/zsh
# Y2 draft: cloud drift on the far card -> his card, the scene, the distance (locked camera, static lens zoom $Z) -> finish.
set -e
export PATH=/opt/homebrew/bin:$PATH; N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; T=$1; Z=$2; F=36; L=$N/terrace/layers_y2
if [ ! -d $L/far_nodrift ]; then mv $L/far $L/far_nodrift; $PY -I $N/integrate/cloud_drift.py $L/far_nodrift $L/far $F 20 1220 40; fi
A=($W/terrace/weapons_6547c/plate_weapons.jpg $W/terrace/weapons_6547c/clean_weapons.jpg); O=(--layers $L --H 1.0 --tilt-cam 0 --prow 926 --frames $F --zoom0 $Z --zoom1 $Z --pct 200 --interp Cubic)
[ -n "$SKIPFG" ] || "$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $N/y2/fg4k_$T --layers $W/terrace/layers_6547_h1s2 --H 1.0 --tilt-cam 0 --prow 926 --frames $F --zoom0 $Z --zoom1 $Z --pct 200 --interp Cubic --pass fg --fg-dir $N/y2/static_fg_d1 --fg-s 2.2461 --fg-fold 2.53,1572,1455 --fg-foot $N/him/pillow_foot.npy --fg-scale 0.9,-0.0402,-1.0,-2.5414 --track "5.682,1965.31;1098.3,1897.182;966.192,-18.721;-98.046,45.901" > $N/y2/log/fg_$T.log 2>&1; echo CARD $(ls $N/y2/fg4k_$T | wc -l)
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $N/y2/env4k_$T $O --step 1 > $N/y2/log/env_$T.log 2>&1; echo SCENE $(ls $N/y2/env4k_$T | wc -l)
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $N/y2/depth4k_$T $O --step 1 --cards $W/terrace/weapons_6547c/racks_rgba.png:6.03 --pass depth > $N/y2/log/depth_$T.log 2>&1; echo DISTANCE $(ls $N/y2/depth4k_$T | wc -l)
cd $N/y2; ./finish_y2.sh $T $N/y2/env4k_$T 11 $N/y2/depth4k_$T $N/y2/fg4k_$T $F 0.2,0.6,1.0,1.35 0.15 0 1.7 > $N/y2/log/finish_$T.log 2>&1; tail -6 $N/y2/log/finish_$T.log
