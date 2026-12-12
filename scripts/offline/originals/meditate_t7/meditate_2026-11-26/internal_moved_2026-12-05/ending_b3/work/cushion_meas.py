import cv2, numpy as np, sys
W='/Users/workhard/avt_work/meditate_2026-11-26'
def load(p):
    cap=cv2.VideoCapture(p); R=[]
    while True:
        ok,f=cap.read()
        if not ok: break
        R.append(f)
    return R
def key(f, ylo=0.45):
    h=cv2.cvtColor(f,cv2.COLOR_BGR2HSV); H,S,V=h[...,0],h[...,1],h[...,2]
    m=(((H<=14)|(H>=160))&(S>95)&(V>45)).astype(np.uint8); m[:int(f.shape[0]*ylo)]=0
    m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    n,lab,st,_=cv2.connectedComponentsWithStats(m)
    if n<2: return np.zeros_like(m)
    k=1+np.argmax(st[1:,cv2.CC_STAT_AREA]); return (lab==k).astype(np.uint8)
def stat(f,m):
    if m.sum()<200: return None
    L=cv2.cvtColor(f,cv2.COLOR_BGR2Lab).astype(np.float32); px=L[m>0]; hs=cv2.cvtColor(f,cv2.COLOR_BGR2HSV)[m>0]
    return [int(m.sum())]+[round(float(x),1) for x in np.median(px,0)]+[round(float(np.median(hs[:,0].astype(int)+ (hs[:,0]<90)*180)-180),1), int(np.median(hs[:,1])), int(np.median(hs[:,2]))]
if __name__=='__main__':
    ZF=load(W+'/zf/dl_reroll1/ZF_reroll1_6463ab97.mp4'); H1=load(W+'/fight_gen/h1/dl_try2/H1_try2_2e23ad4d.mp4'); Y=np.load(W+'/renders_perfmatch_2026-12-04/_v2_cont/shot_v4_grained.npy',mmap_mode='r')
    print('area, Lab L a b (8-bit), hue(deg/2, signed), S, V')
    for i in (0,12,24,36,47): print('ZF',i,stat(ZF[i],key(ZF[i])))
    for i in range(28,60,3): print('H1',i,stat(H1[i],key(H1[i])))
    for i in (40,59): f=np.ascontiguousarray(Y[i]); print('Y2',i,stat(f,key(f)))
    cells=[]
    for nm,f in (('ZF24',ZF[24]),('H1_28',H1[28]),('H1_44',H1[44]),('H1_56',H1[56]),('Y2',np.ascontiguousarray(Y[59]))):
        m=key(f); o=f.copy(); o[m>0]=(0.5*o[m>0]+np.array([0,255,0])*0.5).astype(np.uint8); cells.append(cv2.resize(np.hstack([f,o]),(480,427)))
    cv2.imwrite('work/cushion_keys.jpg',np.vstack(cells),[cv2.IMWRITE_JPEG_QUALITY,85])
