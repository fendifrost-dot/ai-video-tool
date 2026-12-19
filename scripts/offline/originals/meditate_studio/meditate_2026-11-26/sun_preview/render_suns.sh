#!/bin/zsh
# Step 2 preview: his shadow from two suns, frame 1, camera 6547 (still camera). Even sky 0.4 + a sun whose light on the
# stone is 1.22 x the sky's (shadow = 0.45 of lit, the left monk's own shadow in the plate: measured 0.46).
# A = where his key was (his room's light direction from beeble_test/relight/model.npz: 24 deg frame-left of the lens,
#     29 deg up, in front of him).  B = the plate's sun (my estimate from the monks' shadows: behind the scene, 15 deg to
#     frame right, 50 deg up).  Apparent size 8 deg (veiled).
N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; cd $N/sun_preview
COMMON=(--cam 6547 --racks $W/terrace/weapon_racks.json --monks 1 --skygrad 0 --sky 0.4 --pct 100 --samples 160)
CAST=(--caster $N/sun_preview/caster_f0001_1080.png --caster-s 2.53 --caster-box 0.657,0.5236,0.12,-0.0158,0.0886,-0.1833,0.03)
for S in "A:0.358,0.799,0.482,3.181,8" "B:-0.166,-0.621,0.766,2.001,8"; do
  T=${S%%:*}; V=${S#*:}; mkdir -p sun$T
  "$B" -b --factory-startup -P $N/terrace/terrace_layout2.py -- $N/sun_preview/sun$T/base.png $COMMON --sun $V > sun$T/base.log 2>&1
  "$B" -b --factory-startup -P $N/terrace/terrace_layout2.py -- $N/sun_preview/sun$T/with_0001.png $COMMON --sun $V $CAST > sun$T/with.log 2>&1
  grep -h "sun toward" sun$T/with.log; ls sun$T
done
echo SUNS DONE
