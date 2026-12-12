#!/bin/zsh
# Step 4, the free part, done on his PLACED frames (apply_ratio_placed.py): sun B's light on his own pixels, frames 1-120,
# then his card pass rendered from them exactly as c10's (terrace_set2.py --fg-foot), then c11's finish. c11 stays beside it.
set -e
N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; cd $N/relight_sunB
$PY -I apply_ratio_placed.py $N/relight_sunB/rel $W/him/placed4k/static_fg $N/relight_sunB/take_to_placed_H.npy $N/him/static_fg_sunB 1 120
rm -rf $N/him/fg4k_foot_sunB
ONLY=$(seq -s+ 1 120); ONLY=${ONLY%+}
"/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b --factory-startup -P $N/terrace/terrace_set2.py -- $W/terrace/weapons_6547c/plate_weapons.jpg $W/terrace/weapons_6547c/clean_weapons.jpg $N/him/fg4k_foot_sunB --layers $W/terrace/layers_6547_h1s2 --H 1.0 --tilt-cam 0 --prow 926 --rise 0.30 --push 0.22 --side 0.05 --tilt -6 --pan 0.6 --frames 192 --pct 200 --interp Cubic --pass fg --fg-dir $N/him/static_fg_sunB --fg-s 2.2461 --fg-fold 2.53,1572,1455 --fg-foot $N/him/pillow_foot.npy --track "5.682,1965.31;1098.3,1897.182;966.192,-18.721;-98.046,45.901" --only $ONLY > $N/him/fg4k_foot_sunB.log 2>&1
$PY -I - <<PYEOF
import cv2, json, numpy as np
a="$N/him/fg4k_foot/"; b="$N/him/fg4k_foot_sunB/"
for n in (1,60,120):
    x=cv2.imread(a+"f_%04d.png"%n,-1); y=cv2.imread(b+"f_%04d.png"%n,-1); m=(x[...,3]>>8)>127
    print("card frame %d: alpha equal to c10's card: %s; colour moved by mean %.2f, 99 %% %.1f levels"%(n, bool((x[...,3]==y[...,3]).all()), (np.abs(x[...,:3].astype(float)-y[...,:3])[m]/257).mean(), np.percentile(np.abs(x[...,:3].astype(float)-y[...,:3])[m]/257,99)))
ta=json.load(open(a+"track.json")); tb=json.load(open(b+"track.json")); print("track frames", len(tb["per_frame"]), "max difference from c10's track on those frames", float(np.abs(np.array(ta["per_frame"][:len(tb["per_frame"])])-np.array(tb["per_frame"])).max()))
PYEOF
cp $N/him/fg4k_foot/track.json $N/him/fg4k_foot_sunB/track.json
cd $N/him; ./finish_terrace_crane_sun.sh c11r $N/him/env4k_sunB 4 depth4k_s1 $N/him/fg4k_foot_sunB 120 1,2,3,4,4.8 > finish_c11r.log 2>&1; tail -6 finish_c11r.log | cut -c1-250
