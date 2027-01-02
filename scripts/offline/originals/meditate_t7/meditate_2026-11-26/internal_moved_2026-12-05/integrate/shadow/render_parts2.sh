#!/bin/zsh
# Integration pass (Fendi, 1 Dec 2026): his shadow from sun B again, three changes from shadow_sunB/render_parts.sh:
#   1. the caster is his FOLDED card (terrace_layout2.py --caster-fold, the set's own geometry), not one flat card;
#   2. he and his pillow are 0.9 x about the floor point under the pillow's centre (the same as his card in the shot);
#   3. the sun's apparent size is 1.5 deg (the plate's own shadows are hard: 1-3 px edges), not 8.
# sky_base.png (no caster) is shadow_sunB's, unchanged. Sky and sun apart, linear, as before.
N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; D=$N/integrate/shadow; cd $D
COMMON=(--cam 6547 --racks $W/terrace/weapon_racks.json --monks 1 --skygrad 0 --pct 100 --samples 160 --linear 1)
SKY=(--sky 0.4); SUN=(--sky 0 --sun -0.166,-0.621,0.766,1.0,1.5)
CAST=(--caster-s 2.53 --caster-fold $N/integrate/fold_dump.npy --caster-scale 0.9,-0.0158,0.0886,0 --caster-box 0.5913,0.4712,0.108,-0.0158,0.0886,-0.1833,0.027)
echo sky_base kept
echo sun_base kept
for F in 0001 0096 0192; do
  "$B" -b --factory-startup -P $N/terrace/terrace_layout2.py -- $D/sky_with_$F.png $COMMON $SKY --caster $N/integrate/shadow/caster_f_$F.png $CAST > sky_with_$F.log 2>&1; echo sky_with $F done
  "$B" -b --factory-startup -P $N/terrace/terrace_layout2.py -- $D/sun_with_$F.png $COMMON $SUN --caster $N/integrate/shadow/caster_f_$F.png $CAST > sun_with_$F.log 2>&1; echo sun_with $F done
done
ls $D/*.png | wc -l; echo PARTS2 DONE
