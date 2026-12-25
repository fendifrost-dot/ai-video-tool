# Port of originals/hyenas/perf_handoff/lift_comp.py
# Maths unchanged. Locked numbers: method_settings/; per-shot values: --shot (see README.md).
# This is lift_comp.py. "lift_comp_clean.py" was not found anywhere; docs record that scratch compositor as a failed try.
# It takes a temporal median of the matte, which the current rules do not allow as a matte fix. Kept as the record.
import cv2,numpy as np,subprocess
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
SH,_=settings.load("hyenas","lift_comp"); C=SH.method; FF=settings.ffmpeg(); OUT=SH.out("out_dir"); OUT.mkdir(exist_ok=True)
def load(p,gray=False):
    c=cv2.VideoCapture(p);F=[]
    while True:
        ok,f=c.read()
        if not ok:break
        F.append(f[...,0] if gray else f)
    return F
R=load(str(SH.path('putback')));A=load(str(SH.path('alpha')),True);n=len(R);H,W=R[0].shape[:2]
k=np.ones((C['close_kernel'],)*2,np.uint8)
for i in range(n):
    a=A[i].astype(np.float32)/255;b=cv2.morphologyEx((a>0.5).astype(np.uint8),cv2.MORPH_CLOSE,k).astype(np.float32);b[:int(SH.free['close_from_row'])]=0
    A[i]=np.maximum(a,cv2.GaussianBlur(b,(0,0),C['close_blur']))
# steady edges: (1) a 3-frame median of the matte takes out one-frame pops without lag, (2) the edge is pulled in about a
# pixel so the bright room never rides on it, (3) edge pixels take the colour of the nearest solid pixel of him, so no
# room-white is mixed into the rim (that mix changing frame to frame is the flicker against a dark set)
A0=[a.copy() for a in A]
for i in range(n):
    A[i]=np.median(np.stack([A0[max(0,i-1)],A0[i],A0[min(n-1,i+1)]]),0)
for i in range(n):
    a=cv2.GaussianBlur(A[i],(0,0),C['edge_blur']);a=np.clip((a-C['alpha_lo'])/C['alpha_span'],0,1);A[i]=a
    core=cv2.erode((a>C['core_alpha']).astype(np.uint8),np.ones((3,3),np.uint8))
    dist,lab=cv2.distanceTransformWithLabels(1-core,cv2.DIST_L2,3,labelType=cv2.DIST_LABEL_PIXEL)
    lut=np.zeros(lab.max()+1,np.int64);ys,xs=np.nonzero(core);lut[lab[ys,xs]]=ys*W+xs
    near=R[i].reshape(-1,3)[lut[lab]];band=(core==0)&(dist<C['edge_band_px'])
    R[i]=R[i].copy();R[i][band]=near[band]
# deliverables: straight fill + matte, and ProRes 4444 with alpha
def enc(name,frames,pix,args):
    p=subprocess.Popen([FF,'-loglevel','error','-n','-f','rawvideo','-pix_fmt',pix,'-s',f'{frames[0].shape[1]}x{frames[0].shape[0]}','-r',str(C['fps']),'-i','-']+args+[str(OUT/name)],stdin=subprocess.PIPE)
    for f in frames:p.stdin.write(f.tobytes())
    p.stdin.close();p.wait()
enc('lift_matte_720.mp4',[(a*255).astype(np.uint8) for a in A],'gray',['-c:v','libx264','-crf',str(C['matte_crf']),'-pix_fmt','yuv420p'])
enc('lift_fill_720_clean_edges.mp4',R,'bgr24',['-c:v','libx264','-crf',str(C['fill_crf']),'-pix_fmt','yuv420p'])
#enc('x.mov',[np.dstack([R[i],(A[i]*255).astype(np.uint8)]) for i in range(n)],'bgra',['-c:v','prores_ks','-profile:v','4444','-pix_fmt','yuva444p10le'])
# motion test in the night set: true scale, off-centre, soft ground shadow thrown away from the camera-left light
P=cv2.resize(cv2.imread(str(SH.path('plate'))),(1080,1920)).astype(np.float32);SC=float(SH.free['scale']);X,Y=SH.free['offset']
gain=np.array(C['gain_bgr'],np.float32);rng=np.random.default_rng(C['grain_seed'])
feet=int(np.median([np.where(a.max(1)>0.5)[0].max() for a in A]))
M=np.float32([[SC,0,X],[0,SC,Y]]);fy=Y+SC*feet
K,Q=C['shadow_skew'],C['shadow_squash'];S=np.float32([[SC,-K*SC,X+K*SC*feet],[0,Q*SC,fy-Q*SC*feet]])   # the matte laid on the ground behind them, away from the camera-left light
out=[]
for i in range(n):
    a=cv2.warpAffine(A[i],M,(1080,1920),flags=cv2.INTER_LANCZOS4);a=np.clip(a,0,1)[...,None]
    f=cv2.warpAffine(R[i],M,(1080,1920),flags=cv2.INTER_LANCZOS4).astype(np.float32)
    f=np.clip((f*gain-C['black_lift'])*C['contrast']+C['black_lift'],0,255)
    sh=cv2.GaussianBlur(cv2.warpAffine(A[i],S,(1080,1920)),(0,0),C['shadow_blur'])[...,None]
    bg=P*(1-C['shadow_opacity']*np.clip(sh,0,1))
    o=f*a+bg*(1-a)+rng.normal(0,C['grain_sigma'],(1920,1080,1)).astype(np.float32)
    out.append(np.clip(o,0,255).astype(np.uint8))
enc('lift_v1.mp4',out,'bgr24',['-c:v','libx264','-crf',str(C['test_crf']),'-pix_fmt','yuv420p'])
k48=min(int(SH.free.get('still_frame',48)),n-1);cv2.imwrite(str(OUT/'lift_v1_still.jpg'),out[k48]);print('feet row',feet)
