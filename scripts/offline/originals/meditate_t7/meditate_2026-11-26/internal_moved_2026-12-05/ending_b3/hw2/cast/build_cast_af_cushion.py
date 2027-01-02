"""Cast still for the walk-back re-roll (HW2, 4 Dec 2026). $0, no generation.
= the aftermath plate still of the locked last shot (y2/af_r1_registered.jpg: the men where Y2 has them)
+ the crimson cushion and its contact shadow from the freeze cast still (zf/cast, pixels of the first fight cast still),
  moved up so it sits where the cushion sits in Y2 (measured on y2_terrace_d1.mp4 frame 1: x 606-1380, y 2883-3240 at 2160 wide)."""
import cv2, numpy as np
W='/Users/workhard/avt_work/meditate_2026-11-26'
zf=cv2.imread(W+'/zf/cast/scene_terrace_6547_freeze_ring_cushion_v1.jpg').astype(np.float32)
ring=cv2.imread(W+'/z1/ring_r1_registered.jpg').astype(np.float32)
af=cv2.imread(W+'/y2/af_r1_registered.jpg').astype(np.float32)
assert zf.shape==ring.shape==af.shape==(2752,1536,3)
d=np.abs(zf-ring).max(2); m=(d>14).astype(np.uint8)
m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((15,15),np.uint8)); n,lab,st,_=cv2.connectedComponentsWithStats(m)
k=1+np.argmax(st[1:,cv2.CC_STAT_AREA]); m=(lab==k).astype(np.uint8)
x,y,w,h=[int(st[k,i]) for i in (0,1,2,3)]; print('cushion+shadow in the freeze cast: x',x,x+w,'y',y,y+h)
# ratio shadow: darkening of the ring floor by the paste (keeps the AF floor's own texture under the shadow)
h8=cv2.cvtColor(zf.astype(np.uint8),cv2.COLOR_BGR2HSV); red=(((h8[...,0]<10)|(h8[...,0]>165))&(h8[...,1]>90)).astype(np.uint8)&m
red=cv2.morphologyEx(red,cv2.MORPH_CLOSE,np.ones((9,9),np.uint8)); red=cv2.erode(red,np.ones((3,3),np.uint8))
ys,xs=np.where(red>0); print('red cushion only: x',xs.min(),xs.max(),'y',ys.min(),ys.max())
# target: Y2 cushion in still coordinates
s=1536/2160.; tx0,tx1,ty0,ty1=606*s,1380*s,2883*s,3240*s
dy=int(round((ty0+ty1)/2-(ys.min()+ys.max())/2)); dx=int(round((tx0+tx1)/2-(xs.min()+xs.max())/2)); print('shift dx',dx,'dy',dy,'target x %.0f-%.0f y %.0f-%.0f'%(tx0,tx1,ty0,ty1))
M=np.float32([[1,0,dx],[0,1,dy]]); sh=lambda a: cv2.warpAffine(a,M,(1536,2752))
a_red=cv2.GaussianBlur(sh(red.astype(np.float32)),(0,0),1.2)[...,None]
ratio=np.clip((zf+1)/(ring+1),0,1); shadow=(m>0)&(red==0); ratio[~shadow]=1; ratio=cv2.GaussianBlur(sh(ratio),(0,0),2.0)
out=af*ratio; out=out*(1-a_red)+sh(zf)*a_red
out=np.clip(out,0,255).astype(np.uint8)
cv2.imwrite(W+'/ending_b3/hw2/cast/scene_terrace_6547_aftermath_cushion_v1.jpg',out,[cv2.IMWRITE_JPEG_QUALITY,95])
cv2.imwrite(W+'/ending_b3/hw2/cast/check_small.jpg',cv2.resize(out,(768,1376),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_JPEG_QUALITY,88])
cv2.imwrite(W+'/ending_b3/hw2/cast/check_crop.jpg',out[1900:2500,250:1250],[cv2.IMWRITE_JPEG_QUALITY,90])
