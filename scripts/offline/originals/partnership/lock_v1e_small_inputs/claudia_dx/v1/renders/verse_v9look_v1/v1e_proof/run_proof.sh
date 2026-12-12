#!/bin/bash
# detached + resumable: v1e proof stills (and v1d at the frontal frame for the side-by-side); watchdog kills a run if RAM gets low
cd /workspace/partnership/second_half/claudia_dx/v1; D=renders/verse_v9look_v1/v1e_proof
export S07_TAL=$PWD/renders/verse_v9look_v1/s07fix/trench_alpha_S07rt_1280_full.npy BODYPLACE=$PWD/renders/verse_v9look_v1/s07fix/probe_need.json
( while true; do a=$(free -m | awk '/Mem:/{print $7}'); if [ "$a" -lt 600 ]; then echo "WATCHDOG $(date +%T) avail $a" >> $D/run_proof.log; pkill -f "render_verse_v9look_v1[de].py"; fi; sleep 2; done ) & MON=$!
for J in v1e:3290:3300 v1e:4235:4245 v1e:3512:3522 v1d:3512:3522; do v=${J%%:*}; r=${J#*:}; a=${r%%:*}; st=${r##*:}
  [ -f $D/${v}_sf$st.done ] && continue
  mkdir -p $D/_$v
  /workspace/venv_comp/bin/python render_verse_v9look_$v.py --sf0 $a --nf 11 --out $D/_$v/${v}_sf$st.mp4 --stills $st --stilldir $D/_$v > $D/${v}_sf$st.log 2>&1 && touch $D/${v}_sf$st.done
  echo "$J rc $? $(date +%T)" >> $D/run_proof.log
done
kill $MON; echo ALLDONE >> $D/run_proof.log
