#!/bin/zsh
# Step 4, the free part: sun B's light on HIS OWN pixels, frames 1-120 (the 5 s that have Beeble passes), over c11's scene.
# A declared test: c11 (untouched) stays beside it.
set -e
N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; cd $N/relight_sunB
$PY -I relight_sun.py $W/beeble_test/relight/model.npz $W/beeble_test/passes_5s $W/him/take_pillow 1 120 0.166,0.766,-0.621 $N/relight_sunB/rel 1.97
$PY -I $W/beeble_test/apply_ratio.py $N/relight_sunB/rel $N/him/fg4k_foot $W/him/alpha_pillow $N/him/fg4k_foot_sunB 120
cd $N/him; ./finish_terrace_crane_sun.sh c11r $N/him/env4k_sunB 4 depth4k_s1 $N/him/fg4k_foot_sunB 120 1,2,3,4,4.8 > finish_c11r.log 2>&1; tail -6 finish_c11r.log | cut -c1-250
