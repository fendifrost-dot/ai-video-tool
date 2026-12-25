#!/bin/zsh
# 5 Dec 2026: free the Studio's internal disk (3.4 GB left) by MOVING my Meditate working folders to the T7, a link left at each old
# path so every script and note keeps working. Nothing is deleted except by mv itself (copy, then the source goes only after the copy).
# Biggest first; each line logs file counts and sizes before and after.
SRC=/Users/workhard/avt_work/meditate_2026-11-26; DST=/Volumes/T7/_avt_work/meditate_2026-11-26/internal_moved_2026-12-05
mkdir -p $DST; [ -d /Volumes/T7/_avt_work ] || { echo "T7 missing"; exit 1; }
for d in him rap y2 s05 terrace z1 integrate z2 ending_b3 relight_sunB renders_perfmatch_2026-12-04 beeble zf; do
  [ -L $SRC/$d ] && { echo "SKIP $d (already a link)"; continue; }
  [ -d $SRC/$d ] || { echo "SKIP $d (missing)"; continue; }
  n0=$(find $SRC/$d | wc -l | tr -d ' '); s0=$(du -sk $SRC/$d | cut -f1)
  mv $SRC/$d $DST/$d || { echo "MOVE FAILED $d: stopping, nothing linked"; exit 1; }
  ln -s $DST/$d $SRC/$d
  n1=$(find $DST/$d | wc -l | tr -d ' '); s1=$(du -sk $DST/$d | cut -f1)
  echo "MOVED $d: $n0 -> $n1 entries, $s0 -> $s1 KB; internal free now $(df -h /Users/workhard | awk 'NR==2{print $4}')"
done
echo "ending sha256 after: $(shasum -a 256 $SRC/ending_b3/out/ending_b3_d2.mp4 | cut -d' ' -f1)"
echo ALL_MOVED
