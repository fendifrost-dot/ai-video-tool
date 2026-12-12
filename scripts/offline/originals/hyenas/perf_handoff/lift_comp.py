import cv2,numpy as np,subprocess
def load(p,gray=False):
    c=cv2.VideoCapture(p);F=[]
    while True:
        ok,f=c.read()
        if not ok:break
        F.append(f[...,0] if gray else f)
    return F
R=load('putback720r/c033_body_only_swap.mp4');A=load('lift_alpha_720.mp4',True);n=len(R);H,W=R[0].shape[:2]
k=np.ones((13,13),np.uint8)
for i in range(n):
    a=A[i].astype(np.float32)/255;b=cv2.morphologyEx((a>0.5).astype(np.uint8),cv2.MORPH_CLOSE,k).astype(np.float32);b[:680]=0
    A[i]=np.maximum(a,cv2.GaussianBlur(b,(0,0),1.2))
# steady edges: (1) a 3-frame median of the matte takes out one-frame pops without lag, (2) the edge is pulled in about a
# pixel so the bright room never rides on it, (3) edge pixels take the colour of the nearest solid pixel of him, so no
# room-white is mixed into the rim (that mix changing frame to frame is the flicker against a dark set)
A0=[a.copy() for a in A]
for i in range(n):
    A[i]=np.median(np.stack([A0[max(0,i-1)],A0[i],A0[min(n-1,i+1)]]),0)
for i in range(n):
    a=cv2.GaussianBlur(A[i],(0,0),0.8);a=np.clip((a-0.42)/0.5,0,1);A[i]=a
    core=cv2.erode((a>0.97).astype(np.uint8),np.ones((3,3),np.uint8))
    dist,lab=cv2.distanceTransformWithLabels(1-core,cv2.DIST_L2,3,labelType=cv2.DIST_LABEL_PIXEL)
    lut=np.zeros(lab.max()+1,np.int64);ys,xs=np.nonzero(core);lut[lab[ys,xs]]=ys*W+xs
    near=R[i].reshape(-1,3)[lut[lab]];band=(core==0)&(dist<7)
    R[i]=R[i].copy();R[i][band]=near[band]
# deliverables: straight fill + matte, and ProRes 4444 with alpha
def enc(name,frames,pix,args):
    p=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt',pix,'-s',f'{frames[0].shape[1]}x{frames[0].shape[0]}','-r','24','-i','-']+args+[name],stdin=subprocess.PIPE)
    for f in frames:p.stdin.write(f.tobytes())
    p.stdin.close();p.wait()
enc('lift_matte_720.mp4',[(a*255).astype(np.uint8) for a in A],'gray',['-c:v','libx264','-crf','8','-pix_fmt','yuv420p'])
enc('lift_fill_720_clean_edges.mp4',R,'bgr24',['-c:v','libx264','-crf','12','-pix_fmt','yuv420p'])
#enc('x.mov',[np.dstack([R[i],(A[i]*255).astype(np.uint8)]) for i in range(n)],'bgra',['-c:v','prores_ks','-profile:v','4444','-pix_fmt','yuva444p10le'])
# motion test in the night set: true scale, off-centre, soft ground shadow thrown away from the camera-left light
P=cv2.resize(cv2.imread('plate_clean.png'),(1080,1920)).astype(np.float32);SC=0.817*1.5;X,Y=418,348
gain=np.array([0.86,0.88,0.93],np.float32);rng=np.random.default_rng(1)
feet=int(np.median([np.where(a.max(1)>0.5)[0].max() for a in A]))
M=np.float32([[SC,0,X],[0,SC,Y]]);fy=Y+SC*feet
S=np.float32([[SC,-0.34*SC,X+0.34*SC*feet],[0,0.30*SC,fy-0.30*SC*feet]])   # the matte laid on the ground behind them, away from the camera-left light
out=[]
for i in range(n):
    a=cv2.warpAffine(A[i],M,(1080,1920),flags=cv2.INTER_LANCZOS4);a=np.clip(a,0,1)[...,None]
    f=cv2.warpAffine(R[i],M,(1080,1920),flags=cv2.INTER_LANCZOS4).astype(np.float32)
    f=np.clip((f*gain-25)*1.10+25,0,255)
    sh=cv2.GaussianBlur(cv2.warpAffine(A[i],S,(1080,1920)),(0,0),9)[...,None]
    bg=P*(1-0.62*np.clip(sh,0,1))
    o=f*a+bg*(1-a)+rng.normal(0,3.5,(1920,1080,1)).astype(np.float32)
    out.append(np.clip(o,0,255).astype(np.uint8))
enc('lift_v1.mp4',out,'bgr24',['-c:v','libx264','-crf','15','-pix_fmt','yuv420p'])
cv2.imwrite('lift_v1_f48.jpg',out[48]);print('feet row',feet)
