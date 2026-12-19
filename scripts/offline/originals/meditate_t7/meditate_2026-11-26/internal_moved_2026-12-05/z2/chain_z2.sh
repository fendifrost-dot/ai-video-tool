#!/bin/zsh
# Y2: relight -> grade -> his card (locked camera, no zoom), as S05 (y2/S05_COMMANDS_FOR_REFERENCE.txt), frames 1-62.
set -e
export PATH=/opt/homebrew/bin:$PATH; N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; mkdir -p $N/z2/log
cd $N/integrate
$PY -I relight_plate.py $W/beeble_test/relight/model.npz $N/z2/beeble/passes_k0446_0472 $N/z2/take_pillow $N/z2/placed4k/static_fg $N/relight_sunB/take_to_placed_H.npy $N/integrate/fold_dump.npy 1 27 $N/z2/rel --rim-dir 0.5,0.77 --sun-colour 0.85,1.0,1.14 > $N/z2/log/rel.log 2>&1
echo RELIT; tail -3 $N/z2/log/rel.log
$PY -I apply_grade_placed.py $N/z2/rel $N/z2/placed4k/static_fg $N/relight_sunB/take_to_placed_H.npy $N/z2/static_fg_d1 1 27 --sat 0.8 --pillow-soft 2.0 --pillow-sat 0.85 > $N/z2/log/grade.log 2>&1
echo GRADED; tail -3 $N/z2/log/grade.log
