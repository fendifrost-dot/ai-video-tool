# $0. Adapted from repo scripts/edit/matte_minus_green_backdrop.py for 4K 16-bit alpha PNGs. Removes only.
import sys, subprocess, numpy as np, cv2, os
src, n0, n, song0, ind, outd = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5], sys.argv[6]
os.makedirs(outd, exist_ok=True); W,H=3840,2160
p=subprocess.Popen(['ffmpeg','-v','error','-i',src,'-vf',f'select=between(n\\,{n0}\\,{n0+n-1})','-vsync','0','-pix_fmt','bgr24','-f','rawvideo','-'],stdout=subprocess.PIPE,bufsize=W*H*3)
E=lambda k: cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(k,k))
log=[]
for i in range(n):
    fg=np.frombuffer(p.stdout.read(W*H*3),np.uint8).reshape(H,W,3)
    f=song0+i; al=cv2.imread(f'{ind}/alpha_{f:05d}.png',cv2.IMREAD_UNCHANGED).astype(np.float32)
    hsv=cv2.cvtColor(fg,cv2.COLOR_BGR2HSV)
    green=((hsv[...,0]>30)&(hsv[...,0]<88)&(hsv[...,1]>40)&(hsv[...,2]>20)).astype(np.uint8)
    green=cv2.morphologyEx(green,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
    keep=1-cv2.GaussianBlur(cv2.dilate(green,np.ones((5,5),np.uint8)).astype(np.float32),(0,0),2.4)
    a=al*keep; solid=(a>32767).astype(np.uint8)
    ff=solid.copy(); cv2.floodFill(ff,np.zeros((H+2,W+2),np.uint8),(0,0),2); hole=cv2.dilate((ff==0).astype(np.uint8),np.ones((13,13),np.uint8))>0
    a[hole]=al[hole]; solid=(a>32767).astype(np.uint8)
    body=cv2.morphologyEx(solid,cv2.MORPH_OPEN,E(17))
    c,lab,st,_=cv2.connectedComponentsWithStats(body)
    if c>1:
        big=1+int(np.argmax(st[1:,cv2.CC_STAT_AREA]))
        reach=cv2.GaussianBlur(cv2.dilate((lab==big).astype(np.uint8),E(41)).astype(np.float32),(0,0),2.0)
        a=a*reach
    o=np.clip(a,0,65535).astype(np.uint16)
    cv2.imwrite(f'{outd}/alpha_{f:05d}.png',o,[cv2.IMWRITE_PNG_COMPRESSION,3])
    log.append((f,int((al>32767).sum())-int((o>32767).sum()), float((al-o).sum()/65535)))
import json; json.dump(log,open(f'qa/degreen_log_{os.path.basename(src)}.json','w'))
r=np.array([l[1] for l in log]); print(src,'solid px removed median',np.median(r),'max',r.max())
