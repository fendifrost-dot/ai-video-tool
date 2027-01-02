#!/bin/zsh
# C11, C13, C15, C18, D3 on the empty terrace (T3, the T1 frames with the monks painted out, $0) and C6 on T1. Waits for chain_T1 and for each shot stage B.
cd /Users/workhard/avt_work/meditate_2026-11-26/rap; export PATH=/opt/homebrew/bin:$PATH; PY=~/.avt-venv/bin/python
one() { TAG=$1; n=$2; z0=$3; z1=$4; p0=$5; st=$6; secs=$7; stat=$8
  ./render_rap.sh $TAG $n $z0 $z1 $p0 $st $secs 2>&1 | tail -4
  $PY -I perfmatch_rap.py $PWD/$TAG d1 $n $stat 2>&1 | tail -3
  ./checks_rap.sh $TAG $n $secs 2>&1 | tail -2
  ffmpeg -y -v error -framerate 24 -i $TAG/graded_d1/f_%04d.png -i $TAG/song.wav -map 0:v -map 1:a -c:v libx264 -crf 14 -preset slow -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac -b:a 192k -shortest -movflags +faststart $TAG/${TAG}_graded_d1_song_720.mp4
  echo "DONE $TAG $(ls $TAG/graded_d1 | wc -l) graded frames"; }
K0=(C6 1259 C11 1625 C13 1730 C15 1887 C18 1992 D3 2201); typeset -A KZ; KZ=($K0)
while pgrep -f chain_T1.sh > /dev/null; do /bin/sleep 30; done
T3=/Users/workhard/avt_work/meditate_2026-11-26/terrace/layers_6547_t3; BARE=/Volumes/T7/_avt_work/meditate_2026-11-26/terrace/t3/racks_bare_rgba.png
run() { until [ -f $1/.stageb_ok ]; do /bin/sleep 30; done; [ -f $1/song.wav ] && [ -f $1/take_ref.mp4 ] || ./refs.sh $1 $KZ[$1] $2 < /dev/null; one "$@" < /dev/null; [ $(ls $1/graded_d1 | wc -l) -eq $2 ] && (cd $1 && rm -rf env4k_d1 env4k_d1_m depth4k_d1 passes_d1 rel perf4k); df -h /Users/workhard | awk 'NR==2{print "free",$4}'; }
export PLATE_LAYERS=$T3
run C11 53 1.04 1.04 1 1 0.3,1,1.7,2 1
run C13 105 1.08 1.0 60 1 0.5,1.5,2.5,3.5,4.2 0
run C15 26 1.06 1.06 165 1 0.2,0.5,0.8,1 1
run C18 52 1.03 1.03 192 -1 0.3,1,1.7,2 1
export RACKS=$BARE
run D3 53 1.0 1.0 20 1 0.3,1,1.7,2 1
unset RACKS
unset PLATE_LAYERS
run C6 105 1.0 1.03 30 1 0.5,1.5,2.5,3.5,4.2 0
echo ALL_T3_DONE
