#!/bin/zsh
# Step 3: HIS shadow from sun B (Fendi, 1 Dec 2026: "Let's do Sun B"), the light model's pictures in LINEAR light
# (--linear 1) and the sky and the sun rendered APART, so the ratio of the two lights (how dark his shadow is) is set
# afterwards without a new render:  light on the stone = sky part + k x sun part.
#   sky  = the even sky of the preview (--skygrad 0 --sky 0.4), no sun
#   sun  = sun B alone (direction to it -0.166,-0.621,0.766 in the terrace's metres, apparent size 8 deg, strength 1), sky 0
# each WITHOUT him (base) and WITH his cut-out card and pillow box (frames 1, 96, 192: the c9 casters, him/shadow/caster_####.png).
N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; D=$N/shadow_sunB; cd $D
COMMON=(--cam 6547 --racks $W/terrace/weapon_racks.json --monks 1 --skygrad 0 --pct 100 --samples 160 --linear 1)
SKY=(--sky 0.4); SUN=(--sky 0 --sun -0.166,-0.621,0.766,1.0,8)
BOX=(--caster-s 2.53 --caster-box 0.657,0.5236,0.12,-0.0158,0.0886,-0.1833,0.03)
"$B" -b --factory-startup -P $N/terrace/terrace_layout2.py -- $D/sky_base.png $COMMON $SKY > sky_base.log 2>&1; echo sky_base done
"$B" -b --factory-startup -P $N/terrace/terrace_layout2.py -- $D/sun_base.png $COMMON $SUN > sun_base.log 2>&1; echo sun_base done
for F in 0001 0096 0192; do
  "$B" -b --factory-startup -P $N/terrace/terrace_layout2.py -- $D/sky_with_$F.png $COMMON $SKY --caster $W/him/shadow/caster_$F.png $BOX > sky_with_$F.log 2>&1; echo sky_with $F done
  "$B" -b --factory-startup -P $N/terrace/terrace_layout2.py -- $D/sun_with_$F.png $COMMON $SUN --caster $W/him/shadow/caster_$F.png $BOX > sun_with_$F.log 2>&1; echo sun_with $F done
done
ls -la $D/*.png; echo PARTS DONE
