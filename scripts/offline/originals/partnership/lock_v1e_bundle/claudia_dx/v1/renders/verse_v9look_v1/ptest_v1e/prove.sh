#!/bin/bash
# Job B identity/timing proof for chunked v1e render. Resumable: each stage writes .done markers. Run detached from v1 base.
cd /workspace/partnership/second_half/claudia_dx/v1
T=renders/verse_v9look_v1/ptest_v1e; PY=/workspace/venv_comp/bin/python
export S07_TAL=$PWD/renders/verse_v9look_v1/s07fix/trench_alpha_S07rt_1280_full.npy BODYPLACE=$PWD/renders/verse_v9look_v1/s07fix/probe_need.json ENC_LOSSLESS=1
P=render_verse_v9look_v1e_p.py; SA=3540,3620,3637,3653,3660,3700,3780
log(){ echo "$(date '+%F %T') $*" | tee -a $T/prove.log; }
mkdir -p $T/look/v1e_st $T/states_pre $T/states_ref $T/chunks $T/timing
rm -f $T/mem.stop; $PY $T/memsamp.py $T/mem.jsonl $T/mem.stop & MS=$!
trap 'touch $T/mem.stop' EXIT
run(){ # name cmd...
  local n=$1; shift; [ -f $T/$n.done ] && { log "skip $n"; return 0; }
  log "start $n"; local s=$(date +%s); "$@" > $T/$n.log 2>&1; local rc=$?; local e=$(( $(date +%s)-s ))
  log "end $n rc=$rc wall=${e}s"; [ $rc = 0 ] && echo $e > $T/$n.done || { log "FAILED $n"; exit 1; }
}
ST=$(seq -s, 3290 3301)
run look_v1e $PY render_verse_v9look_v1e.py --sf0 3290 --nf 12 --out $T/look/v1e.mp4 --stills $ST --stilldir $T/look/v1e_st
run look_p env ENC_NOAUDIO=1 $PY $P --sf0 3290 --nf 12 --out $T/look/p.mp4 --md5log $T/look/p_md5.txt
run pre $PY $P --state_only --sf0 3070 --nf 710 --state_at $SA --state_dir $T/states_pre --out $T/states_pre/unused.mp4
run ref env ENC_NOAUDIO=1 $PY $P --sf0 3070 --nf 710 --state_at $SA --state_dir $T/states_ref --md5log $T/ref_md5.txt --out $T/ref.mp4
for c in 3540:97 3637:16 3653:47 3700:80; do s=${c%:*}; n=${c#*:}
  run chunk_$s env ENC_NOAUDIO=1 $PY $P --sf0 $s --nf $n --state_load $T/states_pre/state_$s.npz --md5log $T/chunks/c$s.md5 --out $T/chunks/c$s.mp4
done
run cmp $PY $T/cmp.py
# timing: parallel workers from snapshots over the same 240-frame span; N chosen from measured per-worker peak
N=$($PY - <<'PY'
import json; p=json.load(open('renders/verse_v9look_v1/ptest_v1e/mem_peak.json'))
w=max(v['total'] for k,v in p.items() if k.startswith('c3') and isinstance(v,dict))
a=int([l for l in open('/proc/meminfo') if l.startswith('MemAvailable')][0].split()[1])//1024
print(max(1,min(3,(a-3000)//int(w*1.1))))
PY
)
log "timing workers N=$N (from per-worker peak)"
if [ $N -ge 3 ]; then SPANS="3540:80 3620:80 3700:80"; elif [ $N = 2 ]; then SPANS="3540:120 3660:120"; else SPANS=""; fi
if [ -n "$SPANS" ] && [ ! -f $T/timing_N$N.done ]; then
  log "start timing_N$N"; s0=$(date +%s); pids=""
  for c in $SPANS; do s=${c%:*}; n=${c#*:}
    ENC_NOAUDIO=1 $PY $P --sf0 $s --nf $n --state_load $T/states_pre/state_$s.npz --md5log $T/timing/t$s.md5 --out $T/timing/t$s.mp4 > $T/timing/t$s.log 2>&1 & pids="$pids $!"
  done
  rc=0; for p in $pids; do wait $p || rc=1; done; e=$(( $(date +%s)-s0 ))
  log "end timing_N$N rc=$rc wall=${e}s"; [ $rc = 0 ] && echo "$N $e" > $T/timing_N$N.done
  $PY $T/cmp.py timing >> $T/prove.log 2>&1
fi
log PROVE_DONE
