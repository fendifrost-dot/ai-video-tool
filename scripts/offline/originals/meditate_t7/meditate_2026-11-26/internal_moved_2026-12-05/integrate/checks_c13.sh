#!/bin/zsh
# Every check on a finished integration render, in one go. usage: checks_c13.sh <tag> <before tag>
N=/Users/workhard/avt_work/meditate_2026-11-26; W=/Volumes/T7/_avt_work/meditate_2026-11-26; PY=~/.avt-venv/bin/python; R=/Users/workhard/Projects/ai-video-tool/scripts/edit; export AVT_MODELS="/Volumes/T7/Hyenas AVT edit/_avt_work/models"; export PATH=/opt/homebrew/bin:$PATH
T=$1; B=$2; cd $N/him
for f in 1 60 120; do ffmpeg -y -v error -i shot1_terrace_$T.mp4 -vf "select=eq(n\,$((f-1)))" -vframes 1 ${T}_f$(printf %03d $f).png; done
ffmpeg -y -v error -i shot1_terrace_$T.mp4 -vf "crop=760:800:700:1900,scale=1520:1600:flags=lanczos" -c:v libx264 -crf 12 -pix_fmt yuv420p $N/integrate/${T}_head2x.mp4
$PY -I $R/mouth_scan.py $N/integrate/${T}_head2x.mp4 $N/him/mouth_${T}_head2x_24.csv 24 > /dev/null 2>&1
$PY -I - <<PYEOF
import numpy as np, csv
def col(p,k):
    r=list(csv.DictReader(open(p))); return np.array([float(x[k]) if x.get(k) not in (None,'','nan') else np.nan for x in r])
a=col('$W/him/mouth_take4k_24.csv','gap'); b=col('$N/him/mouth_${T}_head2x_24.csv','gap'); n=min(len(a),len(b),120); ok=~np.isnan(b[:n]); print('LIPS (2x head crop): face on %d of %d frames;'%(ok.sum(),n),end=' ')
for lag in (-1,0,1):
    x=a[max(0,lag):n+min(0,lag)]; y=b[max(0,-lag):n-max(0,lag)]; m=~(np.isnan(x)|np.isnan(y)); print('lag %+d: %.3f'%(lag,np.corrcoef(x[m],y[m])[0,1]),end='  ')
print()
PYEOF
$PY -I $R/face_check.py --generated $N/integrate/${T}_head2x.mp4 --reference $W/shot1/take_6547_f35-43.mp4 --face $W/../alter_test_2026-11-26/faces/neutral.jpg --face $W/../alter_test_2026-11-26/faces/three_quarter_left.jpg --face $W/../alter_test_2026-11-26/faces/three_quarter_right.jpg --out $N/him/face_sheet_$T.jpg --seconds 1,2,3,4,4.8 --zoom 1.6 2>&1 | tail -1
$PY -I $N/integrate/foot_lock.py $N/him/fg4k_$T shot1_terrace_$T.mp4 pillow_foot_s09.npy 120 2>&1 | grep "largest"
$PY -I $N/integrate/stone_follow.py $N/him/env4k_$T 120 2>&1 | grep "pillow's foot\|largest"  | cut -c1-200
$PY -I - <<PYEOF
import cv2, numpy as np
N='$N'; W='$W'
g=lambda p: cv2.GaussianBlur(cv2.cvtColor((cv2.imread(p,-1)[1900:2300,860:1260,:3]>>8).astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32),(0,0),3)
for nm,d in (('as shot',W+'/him/placed4k/static_fg'),('relit',N+'/him/static_fg_$T')):
    fr=[g(d+'/f_%04d.png'%n) for n in range(1,121)]; dd=[np.abs(fr[i+1]-fr[i]).mean() for i in range(119)]; print('FLICKER his head, placed frames, no grain, %-8s frame-to-frame: median %.3f, max %.3f levels'%(nm,np.median(dd),max(dd)))
def clip(p):
    c=cv2.VideoCapture(p); fr=[]
    while True:
        ok,im=c.read()
        if not ok: break
        fr.append(im)
    return fr
A=clip('shot1_terrace_$B.mp4'); Bv=clip('shot1_terrace_$T.mp4'); print('frames',len(A),len(Bv))
gg=lambda im: cv2.GaussianBlur(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(np.float32),(0,0),2)
for box,name in (((380,1020,900,1180),'cloud'),((40,1280,300,1480),'mountain')):
    x0,y0,x1,y1=box; t=gg(Bv[0])[y0:y1,x0:x1]; win=gg(Bv[119])[max(y0-330,0):y1+60,x0-60:x1+60]; r=cv2.matchTemplate(win,t,cv2.TM_CCOEFF_NORMED); _,mx,_,loc=cv2.minMaxLoc(r); print('%-9s frame 1 -> 120 moved %+d px sideways (match %.2f)'%(name,loc[0]-60,mx))
lin=lambda v: np.where(v<=0.04045, v/12.92, ((v+0.055)/1.055)**2.4)
a=lin(cv2.GaussianBlur(Bv[0],(0,0),3).astype(np.float32)/255)@np.array([0.0722,0.7152,0.2126]); b=lin(cv2.GaussianBlur(cv2.imread('c11_f001.png'),(0,0),3).astype(np.float32)/255)@np.array([0.0722,0.7152,0.2126]); c10=lin(cv2.GaussianBlur(cv2.imread('c12_f001.png'),(0,0),3).astype(np.float32)/255)@np.array([0.0722,0.7152,0.2126])
print('SHADOW 30-60 px under the cushion, against the same stone in c12 (0.15-0.18 of lit): x %s'%' '.join('%.2f'%(np.median(a[3260:3290,x:x+100])/np.median(c10[3260:3290,x:x+100])) for x in (650,750,850)))
h=lambda fr,n,box: cv2.resize(fr[n][box[1]:box[3],box[0]:box[2]],(480,600),interpolation=cv2.INTER_CUBIC)
def lab(im,t): im=im.copy(); cv2.rectangle(im,(0,0),(im.shape[1],44),(0,0,0),-1); cv2.putText(im,t,(12,31),cv2.FONT_HERSHEY_SIMPLEX,0.8,(255,255,255),2,cv2.LINE_AA); return im
bx=lambda n:(880,2010+int(70*n/119),1200,2410+int(70*n/119))
cv2.imwrite('${T}_vs_${B}_heads.jpg',np.vstack([lab(np.hstack([h(A,n,bx(n)) for n in (0,59,119)]),'BEFORE ($B): frames 1, 60, 120'),lab(np.hstack([h(Bv,n,bx(n)) for n in (0,59,119)]),'AFTER ($T): the same frames')]),[cv2.IMWRITE_JPEG_QUALITY,92])
f=cv2.imread(N+'/him/fg4k_$T/f_0060.png',-1)[...,3]; ys,xs=np.nonzero(f>32768); yb=ys.max()
def con(fr): return np.vstack([cv2.resize(fr[59][yb-150:yb+90,x:x+360],None,fx=2,fy=2,interpolation=cv2.INTER_CUBIC) for x in (xs.min()-40,(xs.min()+xs.max())//2-180,xs.max()-320)])
cv2.imwrite('${T}_vs_${B}_contact_2x.jpg',np.hstack([lab(con(A),'BEFORE ($B), frame 60, 2x'),lab(con(Bv),'AFTER ($T)')]),[cv2.IMWRITE_JPEG_QUALITY,92])
cv2.imwrite('$N/integrate/${T}_strip.jpg',np.hstack([cv2.resize(Bv[n],(540,960),interpolation=cv2.INTER_AREA) for n in (0,24,48,72,96,119)]),[cv2.IMWRITE_JPEG_QUALITY,85])
PYEOF
$PY -I $N/integrate/before_after.py shot1_terrace_$B.mp4 shot1_terrace_$T.mp4 $W/shot1b/song_16.886-24.886.wav $N/him/${T}_before_after.mp4 "BEFORE  $B" "AFTER  $T"
ls -la shot1_terrace_${T}_song_phone.mp4 ${T}_before_after.mp4 | awk '{print $5, $9}'; echo CHECKS DONE
