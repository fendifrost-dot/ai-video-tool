"""Stage 1: v3b grade at native 4K on the 60-frame Y2 comp (comp_d3.mp4). Writes uint8 graded 4K frames (ungrained) to graded4k_d3.npy."""
import sys,os,json,subprocess; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import cv2,numpy as np
from multiprocessing import Pool
import pg4k as P
import pgrade2 as P7
Y=os.environ.get('Y2DIR','/Users/workhard/avt_work/meditate_2026-11-26/y2'); OUTD=os.environ.get('OUTD')
COMP=f'{Y}/comp_d3.mp4'; FG=f'{Y}/fg4k_d3'; N=60; FACE=0.95
FG_GAIN_RGB=(1.18,1.19,1.03); BELOW=(0.95,0.96,0.94); BP=8.0
H,W=3840,2160
def load(p):
    cap=cv2.VideoCapture(p); o=[]
    while True:
        ok,f=cap.read()
        if not ok: break
        o.append(f)
    return o
def face_matte4k(img,A):
    a=A[...,0]>0.5
    ys=np.where(a.any(1))[0]; y0,y1=ys.min(),ys.max(); hp=y1-y0
    head=np.zeros((H,W),bool); head[y0:y0+int(0.22*hp)]=True
    hsv=cv2.cvtColor(img,cv2.COLOR_BGR2HSV); h=hsv[...,0].astype(np.float32); s=hsv[...,1].astype(np.float32); v=hsv[...,2].astype(np.float32)
    skin=(((h<=24)|(h>=168))&(s>36)&(s<215)&(v>28)).astype(np.uint8)
    m=skin&head&(cv2.erode(a.astype(np.uint8),np.ones((7,7),np.uint8))>0)
    m=cv2.morphologyEx(m.astype(np.uint8),cv2.MORPH_OPEN,np.ones((9,9),np.uint8))
    return cv2.GaussianBlur(m.astype(np.float32),(0,0),3.0)[...,None]
def v3(pre,fm,sky):
    g=np.array([FG_GAIN_RGB[2],FG_GAIN_RGB[1],FG_GAIN_RGB[0]],np.float32)
    out=pre*(1+(g-1)*fm)
    x=np.clip((out-BP)*255.0/(255.0-BP),0,None)*np.array([BELOW[2],BELOW[1],BELOW[0]],np.float32)
    m=(1-sky)*(1-fm)
    return out*(1-m)+x*m
COMPF=None; ALPHA=None; SKY=None; BL=None
def plate_for(i,half=3,tau=7.0):
    n=len(COMPF); acc=COMPF[i].astype(np.float32); wsum=np.ones((H,W,1),np.float32); bi=BL[i].astype(np.float32)
    for j in range(max(0,i-half),min(n,i+half+1)):
        if j==i: continue
        d=np.abs(BL[j].astype(np.float32)-bi).max(2,keepdims=True); w=np.exp(-(d/tau)**2)
        acc+=COMPF[j].astype(np.float32)*w; wsum+=w
    return acc/wsum
def work(i):
    A=ALPHA[i]; sky=SKY[i]
    pre=P.grade_pre(COMPF[i],A,sky,face_gain=FACE,plate=plate_for(i))
    fm=face_matte4k(COMPF[i],A)
    out=v3(pre,fm,sky)
    return i,np.clip(np.round(out),0,255).astype(np.uint8)
if __name__=='__main__':
    COMPF=load(COMP); assert len(COMPF)==N,len(COMPF)
    # sky matte: identical to v3b (720p, static median over the first 36 frames), then up to 4K
    f720=[cv2.resize(f,(720,1280),interpolation=cv2.INTER_AREA) for f in COMPF[:36]]
    sk720=P7.stable_sky([P7.sky_raw(f) for f in f720],static=True)
    sk=sk720[0][...,0]; SKY=[cv2.resize(sk,(W,H),interpolation=cv2.INTER_CUBIC)[...,None].clip(0,1)]*N
    ALPHA=[]
    for i in range(1,N+1):
        fg=cv2.imread(f'{FG}/f_{i:04d}.png',cv2.IMREAD_UNCHANGED); ALPHA.append(fg[...,3])
    real=[(a/257.0).round().astype(np.uint8) for a in ALPHA]
    ALPHA=P.stable_alpha([None]*N,real=real)
    BL=[cv2.GaussianBlur(f.astype(np.float32),(0,0),9.0).astype(np.float16) for f in COMPF]   # sigma 3.0 at 720p x3
    print('ready',flush=True)
    sel=[int(x) for x in sys.argv[1].split(',')] if len(sys.argv)>1 else list(range(N))
    outp=os.environ['GOUT']
    mode='r+' if os.path.exists(outp) else 'w+'
    arr=np.lib.format.open_memmap(outp,mode=mode,dtype=np.uint8,shape=(N,H,W,3)) if mode=='w+' else np.load(outp,mmap_mode='r+')
    import time
    for i in sel:
        t=time.time(); _,o=work(i); arr[i]=o; arr.flush(); print('graded',i,round(time.time()-t,1),flush=True)
    print('done')
