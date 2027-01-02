#!/bin/zsh
# render_rap.sh with $EXTRA appended to both camera option sets (e.g. --keys for a zoom centred on his face). Rap shot stage C ($0): the moving plate laid out for this shot -> his card, the scene, the distance (lens zoom Z0 -> Z1) -> finish.
# usage: render_rap.sh <TAG> <n frames> <zoom0> <zoom1> <first plate frame of the locked shot's 192> <step +1 or -1> <face sheet seconds>
set -e
export PATH=/opt/homebrew/bin:$PATH; N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"
TAG=$1; F=$2; Z0=$3; Z1=$4; P0=$5; ST=$6; SECS=$7; D=$N/rap/$TAG; L=$N/terrace/layers_rap_$TAG; C=${PLATE_LAYERS:-$N/terrace/layers_6547_c16}; T=d1; mkdir -p $D/log
if [ ! -d $L ]; then mkdir -p $L/plate $L/far; for f in near.png stand.png front.png foot_row.npy; do ln -s $C/$f $L/$f; done
  for j in $(seq 1 $F); do k=$((P0 + ST*(j-1))); [ $k -ge 1 ] && [ $k -le ${PLATE_N:-192} ] || { echo "plate frame $k is outside 1-${PLATE_N:-192}"; exit 1; }
    ln -s $C/plate/p_$(printf %04d $k).jpg $L/plate/p_$(printf %04d $j).jpg; ln -s $C/far/c_$(printf %04d $k).jpg $L/far/c_$(printf %04d $j).jpg; done; fi
A=($W/terrace/weapons_6547c/plate_weapons.jpg $W/terrace/weapons_6547c/clean_weapons.jpg); O=(--layers $L --H 1.0 --tilt-cam 0 --prow 926 --frames $F --zoom0 $Z0 --zoom1 $Z1 ${=EXTRA} --pct 200 --interp Cubic)
[ -f $D/fg4k_$T/track.json ] && [ -s $D/fg4k_$T/f_$(printf %04d $F).png ] || "$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $D/fg4k_$T --layers $W/terrace/layers_6547_h1s2 --H 1.0 --tilt-cam 0 --prow 926 --frames $F --zoom0 $Z0 --zoom1 $Z1 ${=EXTRA} --pct 200 --interp Cubic --pass fg --fg-dir $D/static_fg_d1 --fg-s 2.2461 --fg-fold 2.53,1572,1455 --fg-foot $N/him/pillow_foot.npy --fg-scale 0.9,-0.0402,-1.0,-2.5414 --track "5.682,1965.31;1098.3,1897.182;966.192,-18.721;-98.046,45.901" > $D/log/fg_$T.log 2>&1; echo CARD $(ls $D/fg4k_$T | wc -l)
# the weapon racks are a card at 6.03 m in the SCENE pass too (as the locked shot 1: him/make_env_sunB.sh); a pass that stopped part way resumes with the frames it lacks
miss() { local m=(); for j in $(seq 1 $F); do [ -s $1/f_$(printf %04d $j).png ] || m+=($j); done; echo ${(j:+:)m}; }
RK=(--cards ${RACKS:-$W/terrace/weapons_6547c/racks_rgba.png}:6.03)
M=$(miss $D/env4k_$T); [ -z "$M" ] || "$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $D/env4k_$T $O --step 1 $RK --only $M > $D/log/env_$T.log 2>&1; echo SCENE $(ls $D/env4k_$T | wc -l)
M=$(miss $D/depth4k_$T); [ -z "$M" ] || "$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $D/depth4k_$T $O --step 1 $RK --pass depth --only $M > $D/log/depth_$T.log 2>&1; echo DISTANCE $(ls $D/depth4k_$T | wc -l)
cd $D; TAGDIR=$TAG $N/rap/finish_rap.sh $T $D/env4k_$T 11 $D/depth4k_$T $D/fg4k_$T $F $SECS 0.15 0 1.7 > $D/log/finish_$T.log 2>&1; tail -6 $D/log/finish_$T.log
