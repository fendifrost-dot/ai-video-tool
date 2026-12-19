#!/bin/zsh
# 6 Dec 2026, $0. Fendi: "Anytime you zoom in with a lens things go softer in the background". A REAL zoom lens: focal length x zoom at the same
# f-number; thin-lens blur grows with the square of the focal length, so blur x 2.15^2 = 4.62 against the unzoomed f/11 = f_stop 11/4.62 = 2.38 in
# the compositor's model (lens_mm kept, CoC ~ f^2/N). Physical, from the zoom; not a look number. Even scalp gain (his option 1) on top.
set -e; export PATH=/opt/homebrew/bin:$PATH; PY=~/.avt-venv/bin/python; R=/Users/workhard/avt_work/meditate_2026-11-26/rap; Q=/Volumes/T7/_avt_work/meditate_2026-11-26/quality_test_2026-12-05; S=/Volumes/T7/_avt_work/meditate_2026-11-26/him; Z=$R/E6fz
D=$R/E6fzL; mkdir -p $D/passes_d1; for f in $Z/passes_d1/*; do [ $(basename $f) = params.json ] || ln -sf $f $D/passes_d1/; done; [ -e $D/fg4k_d1 ] || ln -s $Z/fg4k_d1 $D/fg4k_d1
$PY -I -c "import json;P=json.load(open('$Z/passes_d1/params.json'));P['lens']['f_stop']=round(11/2.15**2,3);json.dump(P,open('$D/passes_d1/params.json','w'),indent=1)"
cd $D; AVT_COMP_GRAIN=0 $PY -I $S/comp_scene_grain_test.py passes_d1/params.json passes_d1 static passes_d1/plate_light.npy comp_d1.mp4 | tail -1
(cd $R && FG_GAIN=1.18,1.18,1.18 $PY -I $Q/perfmatch_rap_gain.py $D d1 53 1 2>&1 | tail -1)
ffmpeg -y -v error -framerate 24 -i $D/graded_d1/f_%04d.png -i $Z/song.wav -map 0:v -map 1:a -c:v libx264 -crf 14 -preset slow -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac -b:a 192k -shortest -movflags +faststart $D/E6fzL_graded_d1_song_720.mp4; echo LENS_DONE
