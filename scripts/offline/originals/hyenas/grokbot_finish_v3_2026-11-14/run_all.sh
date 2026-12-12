#!/bin/bash
cd /workspace/hyenas_finish
for s in v35.72 v41.53 v30.13 v01.40 v06.62 v11.10 v18.73 v26.13; do
  [ -s deliver_v3/$s/${s}_face_stats_v3.json ] && continue
  echo "=== $s $(date)"
  venv/bin/python deliver_v3/lightpass_v3.py $s render > deliver_v3/tmp/render_$s.log 2>&1 || { echo FAIL $s; continue; }
  grep -E "calib|FACE SUMMARY" deliver_v3/tmp/render_$s.log
  for f in deliver_v3/$s/hyenas_perf_${s}_lit_v3_*; do ln -f "$f" deliver_v3/; done
done
echo ALLDONE $(date)
