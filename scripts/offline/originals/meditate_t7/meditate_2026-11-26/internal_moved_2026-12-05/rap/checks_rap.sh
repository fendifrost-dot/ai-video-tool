#!/bin/zsh
# Rap shot checks ($0): lips against the take on 2x head crops (the full-frame face is too small for the scan), face sheet from the same crops.
# usage: checks_rap.sh <TAG> <frames> <face sheet seconds>     reads <TAG>/<TAG>_terrace_d1.mp4 (4K, grained) and <TAG>/take_ref.mp4
N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"; export PATH=/opt/homebrew/bin:$PATH
TAG=$1; NF=$2; SECS=$3; D=$N/rap/$TAG; cd $D
ffmpeg -y -v error -i ${TAG}_terrace_d1.mp4 -vf "crop=760:800:700:1900,scale=1520:1600:flags=lanczos" -c:v libx264 -crf 12 -pix_fmt yuv420p head2x_d1.mp4
ffmpeg -y -v error -i take_ref.mp4 -vf "crop=760:800:780:1760,scale=1520:1600:flags=lanczos" -c:v libx264 -crf 12 -pix_fmt yuv420p head2x_take.mp4
$PY -I $R/mouth_scan.py head2x_d1.mp4 mouth_head2x_d1.csv 24 > /dev/null 2>&1; $PY -I $R/mouth_scan.py head2x_take.mp4 mouth_head2x_take.csv 24 > /dev/null 2>&1
$PY -I - <<PYEOF
import numpy as np, csv
def col(p,k):
    r=list(csv.DictReader(open(p))); return np.array([float(x[k]) if x.get(k) not in (None,'','nan') else np.nan for x in r])
a=col('mouth_head2x_take.csv','gap'); b=col('mouth_head2x_d1.csv','gap'); fw=col('mouth_head2x_d1.csv','face_w'); n=min(len(a),len(b),$NF)
print('LIPS $TAG (2x head crops, %d frames): face found on %d (comp) and %d (take); face width in the scan %.0f px; gap range take %.3f-%.3f, comp %.3f-%.3f;'%(n,(~np.isnan(b[:n])).sum(),(~np.isnan(a[:n])).sum(),np.nanmedian(fw),np.nanmin(a[:n]),np.nanmax(a[:n]),np.nanmin(b[:n]),np.nanmax(b[:n])),end=' ')
for lag in (-1,0,1):
    x=a[max(0,lag):n+min(0,lag)]; y=b[max(0,-lag):n-max(0,lag)]; m=~(np.isnan(x)|np.isnan(y)); print('lag %+d: %.3f'%(lag,np.corrcoef(x[m],y[m])[0,1]),end='  ')
print()
PYEOF
$PY -I $R/face_check.py --generated head2x_d1.mp4 --reference head2x_take.mp4 --face $W/../alter_test_2026-11-26/faces/neutral.jpg --face $W/../alter_test_2026-11-26/faces/three_quarter_left.jpg --face $W/../alter_test_2026-11-26/faces/three_quarter_right.jpg --out face_sheet_head2x_d1.jpg --seconds $SECS --zoom 1.6 2>&1 | tail -1
