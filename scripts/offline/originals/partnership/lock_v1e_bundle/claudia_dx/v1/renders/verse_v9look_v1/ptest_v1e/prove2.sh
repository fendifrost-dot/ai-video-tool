#!/bin/bash
# Phase 2: ProRes-region exactness (seek start == PF0 open) + 2-worker concurrent timing (verse worker + ProRes worker), RD_THREADS=1, with a RAM guard.
cd /workspace/partnership/second_half/claudia_dx/v1
T=renders/verse_v9look_v1/ptest_v1e; PY=/workspace/venv_comp/bin/python; P=render_verse_v9look_v1e_p.py
export S07_TAL=$PWD/renders/verse_v9look_v1/s07fix/trench_alpha_S07rt_1280_full.npy BODYPLACE=$PWD/renders/verse_v9look_v1/s07fix/probe_need.json ENC_LOSSLESS=1 ENC_NOAUDIO=1
log(){ echo "$(date '+%F %T') $*" | tee -a $T/prove.log; }
until grep -q PROVE_DONE $T/prove.log 2>/dev/null; do grep -q FAILED $T/prove.log && exit 1; sleep 20; done
mkdir -p $T/p2; rm -f $T/mem2.stop; $PY $T/memsamp.py $T/mem2.jsonl $T/mem2.stop & trap 'touch $T/mem2.stop' EXIT
run(){ local n=$1; shift; [ -f $T/$n.done ] && { log "skip $n"; return 0; }
  log "start $n"; local s=$(date +%s); "$@" > $T/p2/$n.log 2>&1; local rc=$?; local e=$(( $(date +%s)-s ))
  log "end $n rc=$rc wall=${e}s"; [ $rc = 0 ] && echo $e > $T/$n.done || { log "FAILED $n"; exit 1; }; }
run pre2 $PY $P --state_only --sf0 3780 --nf 520 --state_load $T/states_pre/state_3780.npz --state_at 4224,4300 --state_dir $T/states_pre --out $T/p2/unused.mp4
run pr_single $PY $P --sf0 4224 --nf 100 --state_load $T/states_pre/state_4224.npz --md5log $T/p2/pr_single.md5 --out $T/p2/pr_single.mp4
if [ ! -f $T/timing2.done ]; then
  log "start timing2 (2 workers: verse 3540+120, prores 4300+120; RD_THREADS=1)"; s0=$(date +%s)
  RD_THREADS=1 setsid $PY $P --sf0 3540 --nf 120 --state_load $T/states_pre/state_3540.npz --md5log $T/p2/wA.md5 --out $T/p2/wA.mp4 > $T/p2/wA.log 2>&1 & A=$!
  sleep 45
  RD_THREADS=1 setsid $PY $P --sf0 4300 --nf 120 --state_load $T/states_pre/state_4300.npz --md5log $T/p2/wB.md5 --out $T/p2/wB.mp4 > $T/p2/wB.log 2>&1 & B=$!
  minav=99999; guard=0
  while kill -0 $A 2>/dev/null || kill -0 $B 2>/dev/null; do
    av=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); [ $av -lt $minav ] && minav=$av
    if [ $av -lt 2500 ] && kill -0 $B 2>/dev/null; then log "RAM GUARD: avail ${av}MB -> stopping worker B"; kill -TERM -$B; guard=1; fi
    sleep 1; done
  wait $A; ra=$?; wait $B; rb=$?; e=$(( $(date +%s)-s0 ))
  log "end timing2 rcA=$ra rcB=$rb guard=$guard wall=${e}s min_avail=${minav}MB"; [ $ra = 0 ] && [ $rb = 0 ] && echo "$e $minav" > $T/timing2.done
fi
$PY - <<'PY' | tee -a $T/prove.log
T='renders/verse_v9look_v1/ptest_v1e'
m=lambda f: dict(l.split() for l in open(f))
ref=m(f'{T}/ref_md5.txt'); a=m(f'{T}/p2/wA.md5'); ps=m(f'{T}/p2/pr_single.md5'); b=m(f'{T}/p2/wB.md5')
print('P2 workerA(RD_THREADS=1, concurrent) vs single-pass ref:', len(a), 'frames, mismatch', [k for k in a if ref.get(k)!=a[k]])
ov=[k for k in b if k in ps]; print('P2 workerB (ProRes seek start 4300) vs run opened at PF0 4224:', len(ov), 'overlap frames, mismatch', [k for k in ov if ps[k]!=b[k]])
PY
log PROVE2_DONE
