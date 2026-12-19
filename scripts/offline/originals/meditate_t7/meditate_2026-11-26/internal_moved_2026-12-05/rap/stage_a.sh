#!/bin/zsh
# Rap shot stage A ($0): take frames K0..K1 of IMG_6547 -> decorated pillow -> the Beeble upload file(s), each under 9.5 MB.
# usage: stage_a.sh <TAG> <K0> <K1>
set -e
export PATH=/opt/homebrew/bin:$PATH; N=/Users/workhard/avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; T="/Volumes/T7/MEDITATE AVT /PERFORMANCE SHOTS/IMG_6547.MOV"
TAG=$1; K0=$2; K1=$3; D=$N/rap/$TAG; mkdir -p $D/take_raw $D/beeble $D/log; cd $D
[ -f take_raw/k_$(printf %04d $K1).png ] || ffmpeg -v error -y -i "$T" -vf "select='between(n\,$K0\,$K1)'" -fps_mode passthrough -start_number $K0 take_raw/k_%04d.png
echo "take frames: $(ls take_raw | wc -l)"
$PY -I $N/rap/decorate_rap.py $D/take_raw $D/take_pillow $K0 $K1 2>&1 | tail -4
n=$((K1-K0+1)); part=84; a=1; i=1
while [ $a -le $n ]; do b=$((a+part-1)); [ $b -gt $n ] && b=$n; [ $((n-b)) -lt 12 ] && b=$n
  o=beeble/take_6547_k$(printf %04d $((K0+a-1)))_$(printf %04d $((K0+b-1)))_native_crop_crf13.mp4
  ffmpeg -v error -y -framerate 24 -start_number $a -i take_pillow/f_%04d.png -frames:v $((b-a+1)) -vf crop=1152:2048:436:1400 -c:v libx264 -preset slow -crf 13 -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 $o
  echo "$o $(stat -f %z $o) bytes, frames $a-$b"; a=$((b+1)); i=$((i+1)); done
