#!/bin/zsh
# 6 Dec 2026, $0: the two looks Grok's reply (PR #567) leaves to Fendi, each ONE change on E6fz, nothing else touched.
#  S = scalp: perfmatch face gain (1.18,1.18,1.18) instead of (1.18,1.19,1.03)       (Grok option 1)
#  D = background: the compositor's lens blur scaled for the punch-in. E6fz is a 2.05-2.25x crop-equivalent zoom of the
#      camera his take came from (phone, f/11 in this model); a crop enlarges the lens blur by the zoom, so blur x2.15 (mean
#      zoom) = f_stop 11/2.15 = 5.12 in the thin-lens model (CoC ~ 1/N). Derived from the zoom, not a look number. Shipped gain.
#  SD = both.
set -e; export PATH=/opt/homebrew/bin:$PATH; PY=~/.avt-venv/bin/python; R=/Users/workhard/avt_work/meditate_2026-11-26/rap; Q=/Volumes/T7/_avt_work/meditate_2026-11-26/quality_test_2026-12-05; S=/Volumes/T7/_avt_work/meditate_2026-11-26/him; Z=$R/E6fz
enc() { ffmpeg -y -v error -framerate 24 -i $1/graded_d1/f_%04d.png -i $Z/song.wav -map 0:v -map 1:a -c:v libx264 -crf 14 -preset slow -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac -b:a 192k -shortest -movflags +faststart $1/$2_graded_d1_song_720.mp4; }
# S
D=$R/E6fzS; mkdir -p $D; ln -sf $Z/comp_d1.mp4 $D/comp_d1.mp4; [ -e $D/fg4k_d1 ] || ln -s $Z/fg4k_d1 $D/fg4k_d1
(cd $R && FG_GAIN=1.18,1.18,1.18 $PY -I $Q/perfmatch_rap_gain.py $D d1 53 1 2>&1 | tail -1); enc $D E6fzS; echo S_DONE
# D
D=$R/E6fzD; mkdir -p $D/passes_d1; for f in $Z/passes_d1/*; do [ $(basename $f) = params.json ] || ln -sf $f $D/passes_d1/; done
$PY -I -c "import json;P=json.load(open('$Z/passes_d1/params.json'));P['lens']['f_stop']=round(11/2.15,3);P['_dof_test']='6 Dec: f/11 x crop zoom 2.15 (blur scales with a crop)';json.dump(P,open('$D/passes_d1/params.json','w'),indent=1)"
[ -e $D/fg4k_d1 ] || ln -s $Z/fg4k_d1 $D/fg4k_d1
cd $D; AVT_COMP_GRAIN=0 $PY -I $S/comp_scene_grain_test.py passes_d1/params.json passes_d1 static passes_d1/plate_light.npy comp_d1.mp4 | tail -1     # perfmatch reads the UNGRAINED comp and adds its own grain (as E6fz)
(cd $R && $PY -I perfmatch_rap.py $D d1 53 1 2>&1 | tail -1); enc $D E6fzD; echo D_DONE
# SD
D2=$R/E6fzSD; mkdir -p $D2; ln -sf $D/comp_d1.mp4 $D2/comp_d1.mp4; [ -e $D2/fg4k_d1 ] || ln -s $Z/fg4k_d1 $D2/fg4k_d1
(cd $R && FG_GAIN=1.18,1.18,1.18 $PY -I $Q/perfmatch_rap_gain.py $D2 d1 53 1 2>&1 | tail -1); enc $D2 E6fzSD; echo ALL_DONE
