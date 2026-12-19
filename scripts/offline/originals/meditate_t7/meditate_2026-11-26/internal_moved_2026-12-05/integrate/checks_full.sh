#!/bin/zsh
# Every check on a finished integration render of any length. usage: checks_full.sh <tag> <frames> <frozen-sky clip to compare clouds with> <relit placed dir> [<scene pass dir>]
N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"; export PATH=/opt/homebrew/bin:$PATH
T=$1; NF=$2; FROZEN=$3; RELIT=$4; ENVD=${5:-$N/him/env4k_c13}; cd $N/him
for f in 1 60 96 97 120 121 156 192; do [ $f -le $NF ] && ffmpeg -y -v error -i shot1_terrace_$T.mp4 -vf "select=eq(n\,$((f-1)))" -vframes 1 ${T}_f$(printf %03d $f).png; done
ffmpeg -y -v error -i shot1_terrace_$T.mp4 -vf "crop=760:800:700:1900,scale=1520:1600:flags=lanczos" -c:v libx264 -crf 12 -pix_fmt yuv420p $N/integrate/${T}_head2x.mp4
$PY -I $R/mouth_scan.py $N/integrate/${T}_head2x.mp4 $N/him/mouth_${T}_head2x_24.csv 24 > /dev/null 2>&1
$PY -I - <<PYEOF
import numpy as np, csv
def col(p,k):
    r=list(csv.DictReader(open(p))); return np.array([float(x[k]) if x.get(k) not in (None,'','nan') else np.nan for x in r])
a=col('$W/him/mouth_take4k_24.csv','gap'); b=col('$N/him/mouth_${T}_head2x_24.csv','gap'); n=min(len(a),len(b),$NF)
for lo,hi,nm in ((0,n,'all %d frames'%n),(0,min(120,n),'frames 1-120'),(min(120,n),n,'frames 121-%d'%n)):
    if hi-lo<10: continue
    ok=~np.isnan(b[lo:hi]); print('LIPS (2x head crop) %-16s face on %d of %d;'%(nm,ok.sum(),hi-lo),end=' ')
    for lag in (-1,0,1):
        x=a[lo+max(0,lag):hi+min(0,lag)]; y=b[lo+max(0,-lag):hi-max(0,lag)]; m=~(np.isnan(x)|np.isnan(y)); print('lag %+d: %.3f'%(lag,np.corrcoef(x[m],y[m])[0,1]),end='  ')
    print()
PYEOF
SECS=$($PY -I -c "n=$NF; print(','.join('%g'%s for s in ([1,2,3,4,5,6,7,7.8] if n>=190 else [1,2,3,4,4.8])))")
$PY -I $R/face_check.py --generated $N/integrate/${T}_head2x.mp4 --reference $W/shot1/take_6547_f35-43.mp4 --face $W/../alter_test_2026-11-26/faces/neutral.jpg --face $W/../alter_test_2026-11-26/faces/three_quarter_left.jpg --face $W/../alter_test_2026-11-26/faces/three_quarter_right.jpg --out $N/him/face_sheet_$T.jpg --seconds $SECS --zoom 1.6 2>&1 | tail -1
$PY -I $N/integrate/foot_lock.py $N/him/fg4k_$T shot1_terrace_$T.mp4 pillow_foot_s09.npy $NF 2>&1 | grep "largest"
$PY -I $N/integrate/stone_follow.py $ENVD $NF 2>&1 | grep "pillow's foot\|largest"  | cut -c1-200
$PY -I - <<PYEOF
import cv2, numpy as np
N='$N'; W='$W'; NF=$NF
g=lambda p: cv2.GaussianBlur(cv2.cvtColor((cv2.imread(p,-1)[1900:2300,860:1260,:3]>>8).astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32),(0,0),3)
res={}
for nm,d in (('as shot',W+'/him/placed4k/static_fg'),('relit','$RELIT')):
    fr=[g(d+'/f_%04d.png'%n) for n in range(1,NF+1)]; dd=np.array([np.abs(fr[i+1]-fr[i]).mean() for i in range(NF-1)]); res[nm]=dd
    print('FLICKER his head, placed frames, no grain, %-8s frame-to-frame: median %.3f, max %.3f levels (at frame %d->%d)'%(nm,np.median(dd),dd.max(),dd.argmax()+1,dd.argmax()+2))
ex=res['relit']-res['as shot']
for a in (96,120):
    if a<NF: print('  the join at frame %d->%d: relit %.3f, as shot %.3f (extra %.3f; over all frames the extra is median %.3f, 99 %% %.3f)'%(a,a+1,res['relit'][a-1],res['as shot'][a-1],ex[a-1],np.median(ex),np.percentile(ex,99)))
def clip(p):
    c=cv2.VideoCapture(p); fr=[]
    while True:
        ok,im=c.read()
        if not ok: break
        fr.append(im)
    return fr
A=clip('$FROZEN'); Bv=clip('shot1_terrace_$T.mp4'); print('frames: frozen-sky clip',len(A),', this clip',len(Bv))
gg=lambda im: cv2.GaussianBlur(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(np.float32),(0,0),2)
k=min(len(A),len(Bv))-1
def hp(im):
    g_=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(np.float32); return cv2.GaussianBlur(g_,(0,0),3)-cv2.GaussianBlur(g_,(0,0),40)
for kk in sorted(set([min(119,k),k])):
    out=[]
    for box in ((150,600,850,1000),(500,450,1300,900)):
        x0,y0,x1,y1=box; t=hp(A[kk])[y0:y1,x0:x1]; win=hp(Bv[kk])[y0-12:y1+12,max(x0-80,0):x1+80]; r=cv2.matchTemplate(win,t,cv2.TM_CCOEFF_NORMED); _,mx,_,loc=cv2.minMaxLoc(r); out.append('%+d px sideways (match %.2f)'%(loc[0]-min(80,x0),mx))
    print('CLOUDS at frame %d against the frozen-sky clip: '%(kk+1)+' | '.join(out))
x0,y0,x1,y1=(100,1150,500,1400); t=gg(A[k])[y0:y1,x0:x1]; win=gg(Bv[k])[y0-40:y1+40,x0-60:x1+60]; r=cv2.matchTemplate(win,t,cv2.TM_CCOEFF_NORMED); _,mx,_,loc=cv2.minMaxLoc(r); print('RIDGE at frame %d against the frozen-sky clip: %+d px sideways, %+d up/down (match %.2f)'%(k+1,loc[0]-60,loc[1]-40,mx))
PYEOF
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=width,height,nb_read_frames,r_frame_rate -of csv=p=0 shot1_terrace_$T.mp4
ffprobe -v error -show_entries stream=codec_type,duration -of csv=p=0 shot1_terrace_${T}_song_phone.mp4
echo CHECKS DONE $T
