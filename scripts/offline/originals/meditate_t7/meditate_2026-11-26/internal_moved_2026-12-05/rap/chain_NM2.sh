#!/bin/zsh
# E4x ($0): E4 extended back to 96 frames (take k2629-2724, plate T4 frames 62-157, zoom 1.0) as the 4 s window of near miss 2 (the Seedance edit
# needs 4 s; E4 itself is 52 frames = this shot's last 52). Beeble passes: E3's frames 10-53 (k2629-2672) then E4's 1-52, by links.
# Same settings as E4 in chain_T6.sh. This script deletes nothing: the large intermediates stay until they are cleared by hand.
cd /Users/workhard/avt_work/meditate_2026-11-26/rap; export PATH=/opt/homebrew/bin:$PATH; PY=~/.avt-venv/bin/python; T=/Volumes/T7/_avt_work/meditate_2026-11-26/terrace
TAG=E4x; n=96; K0=2629; T7R=/Volumes/T7/_avt_work/meditate_2026-11-26/rap
mkdir -p $T7R/$TAG; [ -e $TAG ] || ln -s $T7R/$TAG $TAG
./stage_a.sh $TAG 2629 2724 < /dev/null 2>&1 | tail -3
P=$T7R/$TAG/beeble/passes
if [ ! -d $P/Alpha ]; then
  for sub in Alpha BaseColor Depth Metallic Normal Roughness Source Specular; do mkdir -p $P/$sub
    for f in $(ls $T7R/E3/beeble/passes/$sub | grep -v '^\._'); do b=${f:r}; k=$((10#${b[-6,-1]})); [ $k -ge 10 ] && ln -s $T7R/E3/beeble/passes/$sub/$f $P/$sub/${b[1,-7]}$(printf %06d $((k-9))).${f:e}; done
    for f in $(ls $T7R/E4/beeble/passes/$sub | grep -v '^\._'); do b=${f:r}; k=$((10#${b[-6,-1]})); ln -s $T7R/E4/beeble/passes/$sub/$f $P/$sub/${b[1,-7]}$(printf %06d $((k+44))).${f:e}; done; done
fi
echo "passes: $(ls $P/Alpha | wc -l) Alpha, $(ls $P/Depth | wc -l) Depth; first $(ls $P/Alpha | head -1) last $(ls $P/Alpha | tail -1)"
[ $(ls $P/Alpha | wc -l) -eq 96 ] || { echo PASSES_WRONG; exit 1; }
./stage_b.sh $TAG $n < /dev/null > $TAG/stage_b.log 2>&1 && touch $TAG/.stageb_ok
grep -E "max difference|scale " $TAG/stage_b.log | tr '\n' ' '; echo "STAGEB $TAG $(ls $TAG/static_fg_d1 2>/dev/null | wc -l | tr -d ' ') graded fg frames"
[ -f $TAG/.stageb_ok ] || { echo STAGEB_FAILED; exit 1; }
W=$T/t4; export PLATE_LAYERS=/Users/workhard/avt_work/meditate_2026-11-26/terrace/layers_6547_t4; export PLATE_N=361
./refs.sh $TAG $K0 $n < /dev/null
mkdir -p $W/racks_$TAG; for j in $(seq 1 $n); do ln -sf $W/racks_seq/c_$(printf %04d $((62 + j - 1))).png $W/racks_$TAG/c_$(printf %04d $j).png; done; export RACKS=$W/racks_$TAG
SECS=0.3,1.5,2.7,3.8
./render_rap.sh $TAG $n 1.0 1.0 62 1 $SECS < /dev/null 2>&1 | tail -4
$PY -I perfmatch_rap.py $PWD/$TAG d1 $n 1 < /dev/null 2>&1 | tail -3
./checks_rap.sh $TAG $n $SECS < /dev/null 2>&1 | tail -2
ffmpeg -y -v error -framerate 24 -i $TAG/graded_d1/f_%04d.png -i $TAG/song.wav -map 0:v -map 1:a -c:v libx264 -crf 14 -preset slow -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac -b:a 192k -shortest -movflags +faststart $TAG/${TAG}_graded_d1_song_720.mp4 < /dev/null
echo "DONE $TAG $(ls $TAG/graded_d1 | wc -l) graded frames"
echo ALL_NM2_DONE
