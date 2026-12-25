"""What each fix does, on frame 1, him at native size (crop of the 4K frame). $0. 1 Dec 2026. Panels A-D are plain
lay-overs of his card on the scene frame (no depth of field, no grain); E is frame 1 of the finished file.
usage: ladder.py <out.jpg> [final frame png]"""
import cv2, numpy as np, sys
N='/Users/workhard/avt_work/meditate_2026-11-26'; out=sys.argv[1]; fin=sys.argv[2] if len(sys.argv)>2 else None
lin=lambda v: np.where(v<=0.04045, v/12.92, ((v+0.055)/1.055)**2.4); srgb=lambda v: np.where(v<=0.0031308, v*12.92, 1.055*np.power(np.clip(v,0,None),1/2.4)-0.055)
G=np.array([0.679,0.724,0.701],np.float32)
eA=cv2.imread(N+'/him/env4k_sunB_m/f_0001.png',-1).astype(np.float32)/65535
eB=srgb(lin(cv2.imread(N+'/him/env4k_c12/f_0001.png').astype(np.float32)/255)*G)
def over(p,e):
    f=cv2.imread(p,-1).astype(np.float32)/65535; a=f[...,3:]; return f[...,:3]*a+e*(1-a)
P=[('A  before: as shot, soft shadow', over(N+'/him/fg4k_foot/f_0001.png',eA)),
   ('B  + 0.9 size, shadow as dark and hard as the monks\'', over(N+'/integrate/chk_scale/fg09/f_0001.png',eB)),
   ('C  + relit to the plate\'s sun', over(N+'/integrate/chk_scale/fg09_relit/f_0001.png',eB)),
   ('D  + robe and pillow colour -20 %', over(N+'/him/fg4k_c12/f_0001.png',eB))]
if fin: P.append(('E  finished: + light wrap, depth of field, one grain', cv2.imread(fin).astype(np.float32)/255))
y0,y1,x0,x1=1850,3620,230,1730; tiles=[]
for t,im in P:
    c=(np.clip(im[y0:y1,x0:x1],0,1)*255).round().astype(np.uint8); c=cv2.copyMakeBorder(c,70,0,0,6,cv2.BORDER_CONSTANT,value=(0,0,0)); cv2.putText(c,t,(14,48),cv2.FONT_HERSHEY_SIMPLEX,1.25,(255,255,255),2,cv2.LINE_AA); tiles.append(c)
full=np.hstack(tiles); cv2.imwrite(out,full,[cv2.IMWRITE_JPEG_QUALITY,90]); cv2.imwrite(out.replace('.jpg','_small.jpg'),cv2.resize(full,None,fx=0.3,fy=0.3,interpolation=cv2.INTER_AREA),[cv2.IMWRITE_JPEG_QUALITY,88]); print(full.shape)
