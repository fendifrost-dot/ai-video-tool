#!/bin/zsh
# c11's scene: c9/c10's layers with HIS SHADOW FROM SUN B baked into the stone in place of shadow4 (the soft sky shadow),
# then the same scene pass as env4k_s2. Both commands were first run on c9's own inputs: layers and scene frames 1 and 192
# came out equal to c9's (difference 0). Everything written to the Studio.
set -e
N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python
cd $N/him
$PY -I $N/him/layers_from_plate.py $W/him/room_T1b/reg_h1 $N/terrace/layers_6547_sunB 192 --shadow-dir $N/shadow_sunB/match --shadow-floor 0.20
"/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b --factory-startup -P $N/terrace/terrace_set2.py -- $W/terrace/weapons_6547c/plate_weapons.jpg $W/terrace/weapons_6547c/clean_weapons.jpg $N/him/env4k_sunB --layers $N/terrace/layers_6547_sunB --H 1.0 --tilt-cam 0 --prow 926 --cards $W/terrace/weapons_6547c/racks_rgba.png:6.03 --frames 192 --rise 0.30 --push 0.22 --side 0.05 --tilt -6 --pan 0.6 --pct 200 --interp Cubic > $N/him/env4k_sunB.log 2>&1
ls $N/him/env4k_sunB | wc -l; echo ENV DONE
