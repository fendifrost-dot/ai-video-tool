#!/bin/zsh
# E8, E10, E12 again on the T4 layers rebuilt with --seat 1 (5 Dec: the pale ring under his cushion). Same settings as chain_T6.sh.
#
#
cd /Users/workhard/avt_work/meditate_2026-11-26/rap; export PATH=/opt/homebrew/bin:$PATH; PY=~/.avt-venv/bin/python; T=/Volumes/T7/_avt_work/meditate_2026-11-26/terrace
one() { TAG=$1; n=$2; z0=$3; z1=$4; p0=$5; st=$6; secs=$7; stat=$8
  ./render_rap.sh $TAG $n $z0 $z1 $p0 $st $secs 2>&1 | tail -4
  $PY -I perfmatch_rap.py $PWD/$TAG d1 $n $stat 2>&1 | tail -3
  ./checks_rap.sh $TAG $n $secs 2>&1 | tail -2
  ffmpeg -y -v error -framerate 24 -i $TAG/graded_d1/f_%04d.png -i $TAG/song.wav -map 0:v -map 1:a -c:v libx264 -crf 14 -preset slow -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac -b:a 192k -shortest -movflags +faststart $TAG/${TAG}_graded_d1_song_720.mp4
  echo "DONE $TAG $(ls $TAG/graded_d1 | wc -l) graded frames"; }
K0=(C19 2044 C21 2123 E1 2516 E3 2620 E4 2673 E6 2777 E8 2882 E10 2961 E12 3039); typeset -A KZ; KZ=($K0)
run() { [ -f $1/song.wav ] && [ -f $1/take_ref.mp4 ] || ./refs.sh $1 $KZ[$1] $2 < /dev/null
  mkdir -p $W/racks_$1; for j in $(seq 1 $2); do ln -sf $W/racks_seq/c_$(printf %04d $(($5 + $6*(j-1)))).png $W/racks_$1/c_$(printf %04d $j).png; done; export RACKS=$W/racks_$1
  one "$@" < /dev/null; [ $(ls $1/graded_d1 | wc -l) -eq $2 ] && (cd $1 && rm -rf env4k_d1 env4k_d1_m depth4k_d1 passes_d1 rel perf4k); df -h /Users/workhard | awk 'NR==2{print "free",$4}'; }
until grep -q 'TPEOPLE_DONE t4' $T/t4/tpeople_seat.log 2>/dev/null; do /bin/sleep 20; done
W=$T/t4; export PLATE_LAYERS=/Users/workhard/avt_work/meditate_2026-11-26/terrace/layers_6547_t4; export PLATE_N=361
mkdir -p E8/before_seat; for f in comp_d1.mp4 E8_graded_d1_song_720.mp4 E8_face_sheet_head2x_d1.jpg graded_d1_report.json; do [ -f E8/$f ] && mv E8/$f E8/before_seat/; done; rm -rf E8/graded_d1
run E8 53 1.0 1.03 211 1 0.3,1,1.7,2 0
run E10 52 1.04 1.04 264 1 0.3,1,1.7,2 1
run E12 53 1.0 1.0 309 1 0.3,1,1.7,2 1
echo ALL_T4_DONE
