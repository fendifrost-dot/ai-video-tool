#!/bin/zsh
# The 26 remaining rap shots ($0): wait for the Beeble ZIPs, unpack each part in its own folder, merge, stage B, clear the large intermediates.
cd /Users/workhard/avt_work/meditate_2026-11-26/rap; export PATH=/opt/homebrew/bin:$PATH; PY=~/.avt-venv/bin/python
Z=/Volumes/T7/_avt_work/meditate_2026-11-26/rap_beeble_zips; setopt null_glob
while read TAG K0 K1; do
  n=$((K1 - K0 + 1)); D=$PWD/$TAG; [ -f $D/static_fg_d1/f_$(printf %04d $n).png ] && [ -f $D/.stageb_ok ] && { echo "SKIP $TAG"; continue; }
  parts=()
  for a in $(seq $K0 $K1); do for z in $Z/take_6547_k$(printf %04d $a)_*_native_crop_crf13_output_zip.zip; do
      b=${${z:t}[17,20]}; [ $b -le $K1 ] || continue
      until [ -f $z ] && ! ls ~/Downloads | grep -q -E "Unconfirmed|crdownload"; do /bin/sleep 20; done
      P=$D/beeble/passes_k$(printf %04d $a)_$b; [ -d $P/Alpha ] || { mkdir -p $P; unzip -q -o $z -d $P < /dev/null; }; parts+=($P); done; done
  cnt=0; for P in $parts; do cnt=$((cnt + $(ls $P/Alpha | grep -c png))); done
  [ $cnt -eq $n ] || { echo "WAIT/MISSING $TAG: $cnt of $n pass frames in ${#parts} parts"; continue; }
  rm -rf $D/beeble/passes; $PY -I merge_passes.py $D/beeble/passes $parts < /dev/null
  ./stage_b.sh $TAG $n < /dev/null > $D/stage_b.log 2>&1 && touch $D/.stageb_ok
  grep -E "max difference|scale " $D/stage_b.log | tr '\n' ' '; echo "STAGEB $TAG n=$n $(ls $D/static_fg_d1 2>/dev/null | wc -l | tr -d ' ') graded fg frames"
  [ -f $D/.stageb_ok ] && rm -rf $D/rel $D/perf4k
done < stage_a_list.txt
echo ALL_STAGEB_DONE; df -h /Volumes/T7 | awk 'NR==2{print "T7 free",$4}'
