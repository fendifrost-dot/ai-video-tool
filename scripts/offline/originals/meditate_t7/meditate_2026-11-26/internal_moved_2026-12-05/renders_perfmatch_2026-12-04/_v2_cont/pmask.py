import cv2,numpy as np
H,W=1280,720
def person_mask(img):
    hsv=cv2.cvtColor(img,cv2.COLOR_BGR2HSV); h,s,v=hsv[...,0].astype(np.int32),hsv[...,1].astype(np.int32),hsv[...,2].astype(np.int32)
    teal=((h>=80)&(h<=100)&(s>70)&(v>40)).astype(np.uint8)
    teal=cv2.morphologyEx(teal,cv2.MORPH_CLOSE,np.ones((9,9),np.uint8))
    n,lab,st,cen=cv2.connectedComponentsWithStats(teal,8)
    if n<2: return np.zeros((H,W),np.float32),None
    k=1+np.argmax(st[1:,4]); robe=(lab==k)
    ys,xs=np.where(robe); y0,y1,x0,x1=ys.min(),ys.max(),xs.min(),xs.max(); bw=x1-x0
    top=ys<y0+0.12*(y1-y0); cx=xs[top].mean()
    m=np.zeros((H,W),np.uint8)
    gold0=((h>=18)&(h<=40)&(s>90)&(v>90))
    body=(robe|(gold0&(np.arange(H)[:,None]>y0)&(np.arange(W)[None]>x0-10)&(np.arange(W)[None]<x1+10))).astype(np.uint8)
    cnts,_=cv2.findContours(body,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    allp=np.vstack(cnts); hull=cv2.convexHull(allp); cv2.fillConvexPoly(m,hull,1)
    cv2.ellipse(m,(int(cx),int(y0-0.17*bw)),(int(0.15*bw),int(0.21*bw)),0,0,360,1,-1)
    ylim=int(min(H-1,y1+0.45*bw)); xa=int(max(0,x0-0.06*bw)); xb=int(min(W-1,x1+0.06*bw))
    zone=np.zeros((H,W),bool); zone[int(y0+0.45*(y1-y0)):ylim,xa:xb]=True
    red=(((h<10)|(h>165))&(s>100)&(v>45)); dark=(v<52)
    low=zone&(red|dark)
    low=cv2.morphologyEx(low.astype(np.uint8),cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    m[low>0]=1
    m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((11,11),np.uint8))
    n,lab,st,_=cv2.connectedComponentsWithStats(m,8); k=1+np.argmax(st[1:,4]); m=(lab==k).astype(np.uint8)
    m=cv2.dilate(m,np.ones((5,5),np.uint8))
    return m.astype(np.float32),(x0,y0,x1,y1,cx)
