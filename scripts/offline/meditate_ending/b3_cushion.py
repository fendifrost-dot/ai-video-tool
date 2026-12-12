# Ported from originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/ending_b3/work/cushion.py
"""The cushion only: a strict crimson key (never skin: his skin sits at hue +5..+12, the cushion at -14..+2) and a hue turn."""
import cv2, numpy as np
from b3_colour import applyT
def disp(f): return np.clip(applyT(np.ascontiguousarray(f),1),0,255).astype(np.uint8)
def ckey2(d, ytop, smin=85, vmin=22, minarea=400):
    """Every crimson region below row ytop (for a shot where nothing else red is down there): sunlit and shaded cushion alike."""
    h=cv2.cvtColor(d,cv2.COLOR_BGR2HSV); H,S,V=h[...,0],h[...,1],h[...,2]
    m=(((H>=160)|(H<=2))&(S>smin)&(V>vmin)).astype(np.uint8); m[:ytop]=0
    m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    n,lab,st,_=cv2.connectedComponentsWithStats(m); keep=np.zeros_like(m)
    for k in range(1,n):
        if st[k,cv2.CC_STAT_AREA]>=minarea: keep[lab==k]=1
    return cv2.morphologyEx(keep,cv2.MORPH_CLOSE,np.ones((7,7),np.uint8))
def ckey(d, ylo=0.40, smin=120):
    """d = display-colour BGR uint8. Largest crimson blob in the lower part of the frame."""
    h=cv2.cvtColor(d,cv2.COLOR_BGR2HSV); H,S,V=h[...,0],h[...,1],h[...,2]
    m=(((H>=163)|(H<=1))&(S>smin)&(V>40)).astype(np.uint8); m[:int(d.shape[0]*ylo)]=0
    m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    n,lab,st,_=cv2.connectedComponentsWithStats(m)
    if n<2: return np.zeros_like(m)
    k=1+np.argmax(st[1:,cv2.CC_STAT_AREA]); m=(lab==k).astype(np.uint8)
    return cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((9,9),np.uint8))
def cstat(d,m):
    if m.sum()<300: return None
    L=cv2.cvtColor(d,cv2.COLOR_BGR2Lab).astype(np.float32)[m>0]; a,b=np.median(L[:,1])-128,np.median(L[:,2])-128
    return {'area':int(m.sum()),'L':round(float(np.median(L[:,0])),1),'a':round(float(a),1),'b':round(float(b),1),
            'hue_deg':round(float(np.degrees(np.arctan2(b,a))),1),'chroma':round(float(np.hypot(a,b)),1)}
def turn(f, m, deg, gain, lgain=1.0):
    """f = working-domain BGR uint8, m = key. Turn the cushion's Lab hue by deg, scale its chroma by gain and its lightness by lgain.
    Only crimson pixels move: a pixel whose own Lab hue is past 40 deg (gold piping, a gold flower, stone) fades out by 60 deg."""
    w=cv2.GaussianBlur(cv2.erode(m,np.ones((3,3),np.uint8)).astype(np.float32),(0,0),2.0)*cv2.dilate(m,np.ones((5,5),np.uint8))
    d=np.clip(applyT(f,1),0,255).astype(np.float32)/255.0
    L=cv2.cvtColor(d,cv2.COLOR_BGR2Lab)                      # float Lab: L 0..100, a b signed
    a,b=L[...,1].copy(),L[...,2].copy()
    ang=np.degrees(np.arctan2(b,np.maximum(a,1e-3)))
    gate=np.clip((60.0-ang)/20.0,0,1)*np.clip((a-4.0)/6.0,0,1)
    w=(np.clip(w,0,1)*gate)[...,None]
    t=np.radians(deg)
    L[...,1]=gain*(a*np.cos(t)-b*np.sin(t)); L[...,2]=gain*(a*np.sin(t)+b*np.cos(t)); L[...,0]*=lgain
    g=cv2.cvtColor(L,cv2.COLOR_Lab2BGR)*255.0
    back=applyT(g,-1)                                         # to the working domain
    out=f.astype(np.float32)*(1-w)+back*w
    return np.where(w>0.002,np.clip(np.rint(out),0,255),f).astype(np.uint8)
