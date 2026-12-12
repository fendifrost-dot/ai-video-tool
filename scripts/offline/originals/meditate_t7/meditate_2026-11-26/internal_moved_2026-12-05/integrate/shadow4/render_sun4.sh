#!/bin/zsh
# Director's pass, 1 Dec evening: "The cast shadow is too black and hard ... lighter and softer". The SUN parts again with
# the sun 4 deg wide (c12: 1.5; this morning's c11: 8). Sky parts are integrate/shadow's (the sky does not change).
N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; D=$N/integrate/shadow4; cd $D
COMMON=(--cam 6547 --racks $W/terrace/weapon_racks.json --monks 1 --skygrad 0 --pct 100 --samples 160 --linear 1); SUN=(--sky 0 --sun -0.166,-0.621,0.766,1.0,4)
CAST=(--caster-s 2.53 --caster-fold $N/integrate/fold_dump.npy --caster-scale 0.9,-0.0158,0.0886,0 --caster-box 0.5913,0.4712,0.108,-0.0158,0.0886,-0.1833,0.027)
"$B" -b --factory-startup -P $N/terrace/terrace_layout2.py -- $D/sun_base.png $COMMON $SUN > sun_base.log 2>&1
for F in 0001 0096 0192; do "$B" -b --factory-startup -P $N/terrace/terrace_layout2.py -- $D/sun_with_$F.png $COMMON $SUN --caster $N/integrate/shadow/caster_f_$F.png $CAST > sun_with_$F.log 2>&1; done
echo SUN4 DONE
