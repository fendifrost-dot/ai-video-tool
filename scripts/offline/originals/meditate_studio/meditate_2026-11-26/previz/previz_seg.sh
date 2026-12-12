#!/bin/zsh
# PREVIZ ONLY ($0, 5 Dec 2026): one camera segment of a shot, rendered small (540x960) in the camera's terrace set with his card in it.
# usage: previz_seg.sh <camera> <card dir> <frames> <keys> <out dir> [first plate frame of the camera's plate sequence, default 1]
# The 6547 card is the shot's placed cut-out (rap/<TAG>/static_fg_d1, folded and scaled as render_rap.sh); the others are previz_card.py cards.
export PATH=/opt/homebrew/bin:$PATH; B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26
CAM=$1; CARD=$2; F=$3; KEYS=$4; OUT=$5; P0=${6:-1}; mkdir -p $OUT
COMMON=(--frames $F --pct 50 --step 4 --samples 8 --mblur 0.5 --pass previz --keys "$KEYS" --fg-dir $CARD)
case $CAM in
  6547) L=${PLATE_LAYERS:-$N/terrace/layers_rap_C13}
        ARGS=($W/terrace/weapons_6547c/plate_weapons.jpg $W/terrace/weapons_6547c/clean_weapons.jpg $OUT --layers $L --H 1.0 --tilt-cam 0 --prow 926 --interp Cubic
              --cards $W/terrace/weapons_6547c/racks_rgba.png:6.03 --fg-s 2.2461 --fg-fold 2.53,1572,1455 --fg-foot $N/him/pillow_foot.npy --fg-scale 0.9,-0.0402,-1.0,-2.5414) ;;
  6548) L=$W/terrace/layers_6548; ARGS=($L/plate_weapons.jpg $L/clean_registered.jpg $OUT --layers $L --F 1564.45 --H 0.2216 --tilt-cam 1.689 --fg-s 1.30) ;;
  6549) L=$W/terrace/layers_6549; ARGS=($L/plate_weapons.jpg $L/clean_registered.jpg $OUT --layers $L --F 1564.45 --H 0.6818 --tilt-cam 13.905 --fg-s 1.45) ;;
  6550) L=$W/terrace/layers_6550; ARGS=($L/plate_weapons.jpg $L/clean_registered.jpg $OUT --layers $L --F 782.225 --H 0.2713 --tilt-cam -0.681 --fg-s 1.00) ;;
esac
# the plate sequence from frame P0: a per-segment layers folder of links (the set builder reads plate/p_0001.. and far/c_0001..)
if [ $P0 -ne 1 ]; then S=$OUT/_layers; mkdir -p $S/plate $S/far; for f in $L/*(.); do ln -sf $f $S/; done
  for j in $(seq 1 $F); do k=$((P0 + j - 1)); ln -sf $L/plate/p_$(printf %04d $k).jpg $S/plate/p_$(printf %04d $j).jpg; ln -sf $L/far/c_$(printf %04d $k).jpg $S/far/c_$(printf %04d $j).jpg; done
  ARGS[4]=--layers; ARGS[5]=$S; fi
"$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $ARGS $COMMON > $OUT/render.log 2>&1
echo "PREVIZ $CAM $(ls $OUT/f_*.png 2>/dev/null | wc -l | tr -d ' ') of $F frames -> $OUT"; grep -iE "error|traceback" $OUT/render.log | head -3
