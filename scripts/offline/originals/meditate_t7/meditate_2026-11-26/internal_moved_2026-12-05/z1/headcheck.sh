#!/bin/zsh
# Z1 / Z2: the face sheet and mouth scan read on a crop of HIS head, enlarged 2x (in the whole frame face_check.py picked the
# near masked man, and his own face is too small for the mouth number). usage: headcheck.sh <finished clip> <crop w:h:x:y> <reference take clip> <ref crop w:h:x:y> <seconds a,b,c,d> <out prefix>
set -e
export PATH=/opt/homebrew/bin:$PATH; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; PY=~/.avt-venv/bin/python; F=/Volumes/T7/_avt_work/alter_test_2026-11-26/faces
ffmpeg -v error -y -i $1 -vf "crop=$2,scale=iw*2:ih*2:flags=lanczos" -c:v libx264 -crf 10 -pix_fmt yuv420p $6_head.mp4
ffmpeg -v error -y -i $3 -vf "crop=$4,scale=iw*2:ih*2:flags=lanczos" -c:v libx264 -crf 10 -pix_fmt yuv420p $6_head_ref.mp4
$PY -I $R/mouth_scan.py $6_head.mp4 $6_mouth.csv 12 2>&1 | tail -3
$PY -I $R/mouth_scan.py $6_head_ref.mp4 $6_mouth_ref.csv 12 2>&1 | tail -3
$PY -I $R/face_check.py --generated $6_head.mp4 --reference $6_head_ref.mp4 --face $F/neutral.jpg --face $F/three_quarter_left.jpg --face $F/three_quarter_right.jpg --out $6_face_sheet.jpg --seconds $5 --zoom 1.6 2>&1 | tail -1
