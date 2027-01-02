#!/bin/zsh
# C19 and C21 on the terrace plate T6 re-roll 1 (the guards strip the racks; Seedance job 6157b9c6): layers terrace/layers_6547_t6 (tpeople_build.py: the
# locked sharp plate with only the moving people of the video laid in), the racks card one picture per frame (weapons leave it as the video shows them gone,
# cut where a guard stands in front). Then E1 to E12 on T4 (job b1f495d8) the same way. Waits for C7/C9 and the layers.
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
until grep -q ALL_T2_DONE chain_T2.log 2>/dev/null && grep -q "TPEOPLE_DONE t6" $T/t6/tpeople.log 2>/dev/null; do /bin/sleep 20; done
W=$T/t6; export PLATE_LAYERS=/Users/workhard/avt_work/meditate_2026-11-26/terrace/layers_6547_t6; export PLATE_N=145
run C19 53 1.0 1.0 20 1 0.3,1,1.7,2 1
run C21 26 1.04 1.04 120 1 0.2,0.5,0.8,1 1
echo ALL_T6_DONE
until grep -q "TPEOPLE_DONE t4" $T/t4/tpeople.log 2>/dev/null; do /bin/sleep 20; done
W=$T/t4; export PLATE_LAYERS=/Users/workhard/avt_work/meditate_2026-11-26/terrace/layers_6547_t4; export PLATE_N=361
run E1 52 1.0 1.0 1 1 0.3,1,1.7,2 1
run E3 53 1.04 1.04 53 1 0.3,1,1.7,2 1
run E4 52 1.0 1.0 106 1 0.3,1,1.7,2 1
run E6 53 1.06 1.06 158 1 0.3,1,1.7,2 1
run E8 53 1.0 1.03 211 1 0.3,1,1.7,2 0
run E10 52 1.04 1.04 264 1 0.3,1,1.7,2 1
run E12 53 1.0 1.0 309 1 0.3,1,1.7,2 1
echo ALL_T4_DONE
