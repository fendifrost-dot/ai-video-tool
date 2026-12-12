import cv2,numpy as np,subprocess,json
src='/Volumes/T7/_avt_work/meditate_2026-11-26/gate/g3/G3_fb56356a.mp4'
w,h=360,640
a=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',src,'-vf',f'scale={w}:{h}','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True).stdout,np.uint8).reshape(-1,h,w)
dis=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
fl=np.array([dis.calc(a[i],a[i+1],None) for i in range(len(a)-1)])
med=np.median(fl.reshape(len(fl),-1,2),axis=1); loc=fl-med[:,None,None,:]
np.save('g3_locflow_vy.npy',loc[...,1].astype(np.float16)); np.save('g3_mag.npy',np.linalg.norm(loc,axis=3).astype(np.float16))
def unison(t0,n,crop=(0,0,1,1)):
    x0,y0,x1,y1=[int(v) for v in (crop[0]*w,crop[1]*h,crop[2]*w,crop[3]*h)]
    L=loc[t0:t0+n-1,y0:y1,x0:x1]; H,W=L.shape[1:3]; gh,gw=12,6; cells=[]
    for i in range(gh):
        for j in range(gw):
            c=L[:,i*H//gh:(i+1)*H//gh,j*W//gw:(j+1)*W//gw]; cells.append((np.linalg.norm(c,axis=3).mean(),c[...,1].mean(axis=(1,2))))
    thr=np.percentile([c[0] for c in cells],75); act=[c[1] for c in cells if c[0]>=thr and c[0]>0.3]
    if len(act)<3: return None
    S=np.array(act); S=S-S.mean(1,keepdims=True); S/=S.std(1,keepdims=True)+1e-6; C=S@S.T/S.shape[1]; iu=np.triu_indices(len(S),1); return float(C[iu].mean())
crops={'full':(0,0,1,1),'left60':(0,0,.6,1),'right60':(.4,0,1,1),'top60':(0,0,1,.6),'bottom60':(0,.4,1,1),'centre70':(.15,.15,.85,.85)}
out={}
for name,rng,n in [('C2',(0,29),67),('B2',(0,70),26),('C4',(90,138),53),('C8',(180,184),105)]:
    res=[]
    for t0 in range(rng[0],rng[1]+1,3 if n<100 else 1):
        for cn,c in crops.items():
            u=unison(t0,n,c)
            if u is not None: res.append((round(u,3),t0,cn))
    res.sort(); out[name]=res[:6]+[('current',)]
    print(name,'best',res[:6])
cur={'C2':12,'C4':130,'C8':184,'B2':80}
for k,t in cur.items(): print('current',k,t,unison(t,{'C2':67,'C4':53,'C8':105,'B2':26}[k]))
json.dump(out,open('g3win.json','w'))
