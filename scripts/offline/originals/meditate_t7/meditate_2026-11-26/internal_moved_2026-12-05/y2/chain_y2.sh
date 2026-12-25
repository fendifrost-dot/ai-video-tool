#!/bin/zsh
# Y2: relight -> grade -> his card (locked camera, no zoom), as S05 (y2/S05_COMMANDS_FOR_REFERENCE.txt), frames 1-62.
set -e
export PATH=/opt/homebrew/bin:$PATH; N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; mkdir -p $N/y2/log
cd $N/integrate
$PY -I relight_plate.py $W/beeble_test/relight/model.npz $N/y2/beeble/passes_k4191_4252 $N/y2/take_pillow $N/y2/placed4k/static_fg $N/relight_sunB/take_to_placed_H.npy $N/integrate/fold_dump.npy 1 62 $N/y2/rel --rim-dir 0.5,0.77 --sun-colour 0.85,1.0,1.14 > $N/y2/log/rel.log 2>&1
echo RELIT; tail -3 $N/y2/log/rel.log
$PY -I apply_grade_placed.py $N/y2/rel $N/y2/placed4k/static_fg $N/relight_sunB/take_to_placed_H.npy $N/y2/static_fg_d1 1 62 --sat 0.8 --pillow-soft 2.0 --pillow-sat 0.85 > $N/y2/log/grade.log 2>&1
echo GRADED; tail -3 $N/y2/log/grade.log
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $W/terrace/weapons_6547c/plate_weapons.jpg $W/terrace/weapons_6547c/clean_weapons.jpg $N/y2/fg4k_d1 --layers $W/terrace/layers_6547_h1s2 --H 1.0 --tilt-cam 0 --prow 926 --frames 62 --pct 200 --interp Cubic --pass fg --fg-dir $N/y2/static_fg_d1 --fg-s 2.2461 --fg-fold 2.53,1572,1455 --fg-foot $N/him/pillow_foot.npy --fg-scale 0.9,-0.0402,-1.0,-2.5414 --track "5.682,1965.31;1098.3,1897.182;966.192,-18.721;-98.046,45.901" > $N/y2/log/fg.log 2>&1
echo CARD; tail -2 $N/y2/log/fg.log; ls $N/y2/fg4k_d1 | wc -l
