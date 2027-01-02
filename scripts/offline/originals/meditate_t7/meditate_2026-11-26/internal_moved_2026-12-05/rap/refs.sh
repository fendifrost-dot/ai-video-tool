#!/bin/zsh
# The shot's slice of the song and a small copy of the take frames (the face sheet's reference). usage: refs.sh <TAG> <K0> <n>
set -e; export PATH=/opt/homebrew/bin:$PATH; N=/Users/workhard/avt_work/meditate_2026-11-26; D=$N/rap/$1; K0=$2; n=$3
S=$(~/.avt-venv/bin/python -c "print('%.6f'%(($K0-435)/24))"); T=$(~/.avt-venv/bin/python -c "print('%.6f'%($n/24))")
ffmpeg -y -v error -ss $S -t $T -i "/Volumes/T7/_avt_work/meditate_2026-11-26/MEDITATE_cut_0-158.00.wav" -c:a pcm_s16le $D/song.wav
ffmpeg -y -v error -framerate 24 -start_number $K0 -i $D/take_raw/k_%04d.png -frames:v $n -c:v libx264 -preset fast -crf 14 -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 $D/take_ref.mp4
echo "song from $S s for $T s; take_ref $(ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames -of csv=p=0 $D/take_ref.mp4) frames"
