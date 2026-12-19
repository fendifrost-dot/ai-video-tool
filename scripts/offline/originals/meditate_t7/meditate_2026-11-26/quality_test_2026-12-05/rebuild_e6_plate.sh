#!/bin/zsh
# QUALITY FIX PROOF ($0, 5 Dec 2026; Fendi: "this has to be a skill issue"). E6 rebuilt with the three fixes measured today:
#   1. placement: ONE Lanczos warp (level_and_place_onewarp.py) instead of two linear warps   (face detail 71 % -> 105 %)
#   2. grade: the robe's saturation pull reads saturation in sRGB, so it no longer greys his skin (apply_grade_placed_srgbsat.py)
#   3. Blender: his card's texture "Closest" + pixel filter 0.3 instead of "Cubic" + 1.0        (Blender out 29 % -> 91 %)
# Everything else is stage_b.sh / render_rap.sh / finish_rap.sh unchanged (same relight, same plate, same finish and grain).
# 6 Dec: plate, first plate frame and racks may be set with PLATE_LAYERS, P0, RACKS (T4 re-roll 1). usage: rebuild_e6_fixed.sh <TAG> <zoom0> <zoom1> [zoom row] [zoom col] [TAG whose prepared frames to reuse]
set -e
export PATH=/opt/homebrew/bin:$PATH; N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python
B="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; Q=$W/quality_test_2026-12-05
TAG=$1; Z0=$2; Z1=$3; ZR=${4:-}; ZC=${5:-}; REUSE=${6:-}; n=53; F=53; P0=${P0:-158}; S=$N/rap/E6; D=$N/rap/$TAG; mkdir -p $D/log; cd $D
ln -sf $S/song.wav song.wav; ln -sf $S/take_ref.mp4 take_ref.mp4
ZX=(); [ -n "$ZR" ] && ZX=(--zoom-row $ZR --zoom-col $ZC)
if [ -n "$REUSE" ]; then
  [ -e placed4k ] || ln -s $N/rap/$REUSE/placed4k placed4k; [ -e static_fg_d1 ] || ln -s $N/rap/$REUSE/static_fg_d1 static_fg_d1
else
  if [ ! -s placed4k/static_fg/f_$(printf %04d $((n+1))).png ]; then
    rm -rf perf4k_ref placed4k; mkdir perf4k_ref; P=$Q/e6/perf4k
    ln -s $P/p_$(printf %04d $((n+1))).png perf4k_ref/p_0001.png; for i in $(seq 1 $((n+1))); do ln -s $P/p_$(printf %04d $i).png perf4k_ref/p_$(printf %04d $((i+1))).png; done
    ONEWARP_INTERP=LANCZOS4 $PY -I $Q/level_and_place_onewarp.py perf4k_ref $W/shot1b/cam/vps_6547_solved.json placed4k --plate 2160,3840,3128.9,1080,1852 --depth 2.2461 --x 1010 --lens-height 1.0 --src 2160x3840 2>&1 | tail -1
    $PY -I - $n <<'PYEOF'
import os, sys, json
n=int(sys.argv[1]); d='placed4k/static_fg/'; os.remove(d+'f_0001.png')
for i in range(2,n+3): os.rename(d+'f_%04d.png'%i, d+'f_%04d.png'%(i-1))
P=json.load(open('placed4k/placement.json')); P['feet_row_per_frame']=P['feet_row_per_frame'][1:]; P['depth_m_per_frame']=P['depth_m_per_frame'][1:]; P['_rap']="placed with the locked shot's frame 1 (here frame n+1) as the reference frame; ONE Lanczos warp (quality fix test 5 Dec)"; json.dump(P,open('placed4k/placement.json','w'),indent=1)
print('placed, scale %.7f'%P['scale'])
PYEOF
    rm -rf perf4k_ref; find . -name '._*' -delete
  fi; echo PLACED
  if [ ! -s static_fg_d1/f_$(printf %04d $n).png ]; then
    cd $N/integrate
    $PY -I relight_plate.py $W/beeble_test/relight/model.npz $S/beeble/passes $S/take_pillow $D/placed4k/static_fg $N/relight_sunB/take_to_placed_H.npy $N/integrate/fold_dump.npy 1 $n $D/rel --rim-dir 0.5,0.77 --sun-colour 0.85,1.0,1.14 > $D/log/rel.log 2>&1
    $PY -I $Q/apply_grade_placed_srgbsat.py $D/rel $D/placed4k/static_fg $N/relight_sunB/take_to_placed_H.npy $D/static_fg_d1 1 $n --sat 0.8 --pillow-soft 2.0 --pillow-sat 0.85 > $D/log/grade.log 2>&1
    cd $D
  fi; echo GRADED
fi
L=$N/terrace/layers_rap_$TAG; C=${PLATE_LAYERS:-$N/terrace/layers_6547_t4}     # E6's own plate (chain_T6.sh: T4, PLATE_N 361)
if [ ! -d $L ]; then mkdir -p $L/plate $L/far; for f in near.png stand.png front.png foot_row.npy; do ln -s $C/$f $L/$f; done
  for j in $(seq 1 $F); do k=$((P0 + j - 1)); ln -s $C/plate/p_$(printf %04d $k).jpg $L/plate/p_$(printf %04d $j).jpg; ln -s $C/far/c_$(printf %04d $k).jpg $L/far/c_$(printf %04d $j).jpg; done; fi
A=($W/terrace/weapons_6547c/plate_weapons.jpg $W/terrace/weapons_6547c/clean_weapons.jpg); O=(--layers $L --H 1.0 --tilt-cam 0 --prow 926 --frames $F --zoom0 $Z0 --zoom1 $Z1 $ZX --pct 200 --interp Cubic)
[ -f fg4k_d1/track.json ] || "$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $D/fg4k_d1 --layers $W/terrace/layers_6547_h1s2 --H 1.0 --tilt-cam 0 --prow 926 --frames $F --zoom0 $Z0 --zoom1 $Z1 $ZX --pct 200 --interp Cubic --pass fg --fg-dir $D/static_fg_d1 --fg-s 2.2461 --fg-fold 2.53,1572,1455 --fg-foot $N/him/pillow_foot.npy --fg-scale 0.9,-0.0402,-1.0,-2.5414 --track "5.682,1965.31;1098.3,1897.182;966.192,-18.721;-98.046,45.901" --fg-interp Closest --filter 0.3 > $D/log/fg_d1.log 2>&1; echo CARD $(ls $D/fg4k_d1 | wc -l)
RK=(--cards ${RACKS:-$W/terrace/t4/racks_E6}:6.03)     # E6's own racks sequence, as chain_T6.sh
[ -s env4k_d1/f_$(printf %04d $F).png ] || "$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $D/env4k_d1 $O --step 1 $RK > $D/log/env_d1.log 2>&1; echo SCENE $(ls $D/env4k_d1 | wc -l)
[ -s depth4k_d1/f_$(printf %04d $F).png ] || "$B" -b --factory-startup -P $N/terrace/terrace_set2.py -- $A $D/depth4k_d1 $O --step 1 $RK --pass depth > $D/log/depth_d1.log 2>&1; echo DISTANCE $(ls $D/depth4k_d1 | wc -l)
TAGDIR=$TAG $N/rap/finish_rap.sh d1 $D/env4k_d1 11 $D/depth4k_d1 $D/fg4k_d1 $F 0.3,1,1.7,2 0.15 0 1.7 > $D/log/finish_d1.log 2>&1; tail -4 $D/log/finish_d1.log
cd $N/rap; $PY -I perfmatch_rap.py $D d1 $F 1 2>&1 | tail -2
ffmpeg -y -v error -framerate 24 -i $D/graded_d1/f_%04d.png -i $D/song.wav -map 0:v -map 1:a -c:v libx264 -crf 14 -preset slow -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac -b:a 192k -shortest -movflags +faststart $D/${TAG}_graded_d1_song_720.mp4
echo DONE $TAG
