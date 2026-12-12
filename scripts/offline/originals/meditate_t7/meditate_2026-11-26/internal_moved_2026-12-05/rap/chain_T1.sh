#!/bin/zsh
# B3, C3, C5 on plate T1: render -> performance-match grade -> checks -> preview with the song -> clear the large intermediates.
cd /Users/workhard/avt_work/meditate_2026-11-26/rap; export PATH=/opt/homebrew/bin:$PATH; PY=~/.avt-venv/bin/python
one() { TAG=$1; n=$2; z0=$3; z1=$4; p0=$5; st=$6; secs=$7; stat=$8
  ./render_rap.sh $TAG $n $z0 $z1 $p0 $st $secs 2>&1 | tail -4
  $PY -I perfmatch_rap.py $PWD/$TAG d1 $n $stat 2>&1 | tail -3
  ./checks_rap.sh $TAG $n $secs 2>&1 | tail -2
  ffmpeg -y -v error -framerate 24 -i $TAG/graded_d1/f_%04d.png -i $TAG/song.wav -map 0:v -map 1:a -c:v libx264 -crf 14 -preset slow -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac -b:a 192k -shortest -movflags +faststart $TAG/${TAG}_graded_d1_song_720.mp4
  echo "DONE $TAG $(ls $TAG/graded_d1 | wc -l) graded frames"; }
one B3 78 1.08 1.08 192 -1 0.5,1.5,2.5,3 1
rm -rf /Users/workhard/avt_work/meditate_2026-11-26/rap/B3/env4k_d1 /Users/workhard/avt_work/meditate_2026-11-26/rap/B3/env4k_d1_m /Users/workhard/avt_work/meditate_2026-11-26/rap/B3/depth4k_d1 /Users/workhard/avt_work/meditate_2026-11-26/rap/B3/passes_d1 /Users/workhard/avt_work/meditate_2026-11-26/rap/B3/rel /Users/workhard/avt_work/meditate_2026-11-26/rap/B3/perf4k /Users/workhard/avt_work/meditate_2026-11-26/rap/B3/take_raw
one C3 105 1.0 1.06 60 1 0.5,1.5,2.5,3.5,4.2 0
rm -rf /Users/workhard/avt_work/meditate_2026-11-26/rap/C3/env4k_d1 /Users/workhard/avt_work/meditate_2026-11-26/rap/C3/env4k_d1_m /Users/workhard/avt_work/meditate_2026-11-26/rap/C3/depth4k_d1 /Users/workhard/avt_work/meditate_2026-11-26/rap/C3/passes_d1 /Users/workhard/avt_work/meditate_2026-11-26/rap/C3/rel /Users/workhard/avt_work/meditate_2026-11-26/rap/C3/perf4k /Users/workhard/avt_work/meditate_2026-11-26/rap/C3/take_raw
one C5 52 1.06 1.06 140 1 0.3,1,1.7,2 1
rm -rf /Users/workhard/avt_work/meditate_2026-11-26/rap/C5/env4k_d1 /Users/workhard/avt_work/meditate_2026-11-26/rap/C5/env4k_d1_m /Users/workhard/avt_work/meditate_2026-11-26/rap/C5/depth4k_d1 /Users/workhard/avt_work/meditate_2026-11-26/rap/C5/passes_d1 /Users/workhard/avt_work/meditate_2026-11-26/rap/C5/rel /Users/workhard/avt_work/meditate_2026-11-26/rap/C5/perf4k /Users/workhard/avt_work/meditate_2026-11-26/rap/C5/take_raw
df -h /Users/workhard | awk 'NR==2{print "free",$4}'
