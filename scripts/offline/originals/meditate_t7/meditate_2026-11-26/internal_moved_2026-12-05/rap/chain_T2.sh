#!/bin/zsh
# C7 and C9 on the terrace plate T2 (the monks rise and run out; Seedance job 14703a27): layers terrace/layers_6547_t2 (t2_build.py), the racks
# card one picture per frame with the left monk cut out of the left rack (t2_card_seq.py). Waits for the layers to be finished.
cd /Users/workhard/avt_work/meditate_2026-11-26/rap; export PATH=/opt/homebrew/bin:$PATH; PY=~/.avt-venv/bin/python; W=/Volumes/T7/_avt_work/meditate_2026-11-26/terrace/t2
one() { TAG=$1; n=$2; z0=$3; z1=$4; p0=$5; st=$6; secs=$7; stat=$8
  ./render_rap.sh $TAG $n $z0 $z1 $p0 $st $secs 2>&1 | tail -4
  $PY -I perfmatch_rap.py $PWD/$TAG d1 $n $stat 2>&1 | tail -3
  ./checks_rap.sh $TAG $n $secs 2>&1 | tail -2
  ffmpeg -y -v error -framerate 24 -i $TAG/graded_d1/f_%04d.png -i $TAG/song.wav -map 0:v -map 1:a -c:v libx264 -crf 14 -preset slow -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac -b:a 192k -shortest -movflags +faststart $TAG/${TAG}_graded_d1_song_720.mp4
  echo "DONE $TAG $(ls $TAG/graded_d1 | wc -l) graded frames"; }
K0=(C7 1364 C9 1521); typeset -A KZ; KZ=($K0)
until grep -q T2_LAYERS_DONE $W/card.log 2>/dev/null; do /bin/sleep 20; done
run() { [ -f $1/song.wav ] && [ -f $1/take_ref.mp4 ] || ./refs.sh $1 $KZ[$1] $2 < /dev/null
  mkdir -p $W/racks_$1; for j in $(seq 1 $2); do ln -sf $W/racks_seq/c_$(printf %04d $(($5 + $6*(j-1)))).png $W/racks_$1/c_$(printf %04d $j).png; done; export RACKS=$W/racks_$1
  one "$@" < /dev/null; [ $(ls $1/graded_d1 | wc -l) -eq $2 ] && (cd $1 && rm -rf env4k_d1 env4k_d1_m depth4k_d1 passes_d1 rel perf4k); df -h /Users/workhard | awk 'NR==2{print "free",$4}'; }
export PLATE_LAYERS=/Users/workhard/avt_work/meditate_2026-11-26/terrace/layers_6547_t2
run C7 52 1.0 1.0 52 1 0.3,1,1.7,2 1
run C9 52 1.03 1.03 108 1 0.3,1,1.7,2 1
echo ALL_T2_DONE
