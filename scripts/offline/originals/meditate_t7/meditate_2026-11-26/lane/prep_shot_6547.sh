#!/bin/zsh
# A front-camera (IMG_6547) shot up to the point where the fight is needed: his cut-out prepared, levelled and placed
# with the measured camera, and his shadow pass in the hall. $0.
# usage: prep_shot_6547.sh <key e.g. c008> <take.mp4> <alpha.mp4> <frames>
set -e
export PATH=/opt/homebrew/bin:$PATH
W=/Volumes/T7/_avt_work/meditate_2026-11-26; B=/Users/workhard/Projects/ai-video-tool/scripts/edit/blender; PY=~/.avt-venv/bin/python; BL="/Applications/Blender 5.3.app/Contents/MacOS/Blender"; H=$W/hall
K=$1; TAKE=$2; ALPHA=$3; N=$4; S=$W/shots/$K; mkdir -p $S; cd $S
[ -d perf ] || $PY -I $B/prep_performer.py $TAKE $ALPHA perf --roll 0 --scale 1 --size 1080x1920 | tail -1
find $S/perf -name '._*' -delete
[ -f placed/placement.json ] || $PY -I $B/level_and_place.py perf $W/shot1b/cam/vps_6547_solved.json placed --plate 1080,1920,1564.45,540,926 --depth 2.33 --x 505 --lens-height 1.0 --src 1080x1920 | tail -1
find $S/placed -name '._*' -delete
LIGHT=$(cat $W/shot1b/light_final.args)
[ -f shadow/s_$(printf %04d $N).png ] || "$BL" -b --factory-startup -P $H/meditate_hall_build_v3.py -- $H/tex $S/shadow --cam 6547 --level 1 --frames $N --pct 50 --samples 32 --pre 96 --pass shadow --fg $S/placed/static_fg --him 2.33 --step 4 ${=LIGHT} > shadow.log 2>&1
find $S/shadow -name '._*' -delete
$PY -I $W/lane/fill_shadow_steps.py shadow $N | tail -1
echo PREPPED $K
