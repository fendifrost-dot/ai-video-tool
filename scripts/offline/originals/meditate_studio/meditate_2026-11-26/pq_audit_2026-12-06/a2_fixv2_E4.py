from audit_lib import *
import pickle
R=N; W=R+'/renders_reseq_2026-12-05'; X=W+'/fix_v2'; s='E4'; C=f'{R}/rap/{s}'; Nn=52; k=0; f0=2238
zs,zr,ze,A,D=1.76,2.2,2.2,10,84
Z=lambda n: (zs+(zr-zs)*(1-(1-n/A)**3)) if (A and n<A) else zr+(ze-zr)*((n-A) if A else n)/max(1,Nn-A)
E=lambda n: (1-min(n/A,1))**3 if A else 0.0
warp=None; fit=None; os.makedirs('frames/E4i720',exist_ok=True); os.makedirs('frames/E4i1080',exist_ok=True); os.makedirs('frames/E4fit720',exist_ok=True)
boxes=[]; MF=[]
for j in range(k+1,k+Nn+1):
    ri=cv2.imread(f'{C}/take_pillow/f_{j:04d}.png',-1); raw=ri[:,:,:3].astype(np.float32)/(65535. if ri.dtype==np.uint16 else 255.)
    ar=cv2.imread(f'{C}/alpha_pillow/f_{j:04d}.png',-1).astype(np.float32)/255.; af=cv2.imread(f'{C}/fg4k_d1/f_{j:04d}.png',-1)[:,:,3].astype(np.float32)/65535.
    sc4=0.25; a0=cv2.resize(ar,None,fx=sc4,fy=sc4,interpolation=cv2.INTER_AREA); a1=cv2.resize(af,None,fx=sc4,fy=sc4,interpolation=cv2.INTER_AREA)
    if warp is None: warp=np.array([[1/0.9,0,-30.4/0.9*sc4],[0,1/0.9,-326/0.9*sc4]],np.float32)
    cc,warp=cv2.findTransformECC(a1,a0,warp,cv2.MOTION_AFFINE,(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,200,1e-6),None,5)
    W_=warp.copy(); W_[:,2]/=sc4; M=cv2.invertAffineTransform(W_)
    if fit is None:
        g7=cv2.imread(f'{C}/graded_d1/f_{j:04d}.png').astype(np.float32)/255.
        M7p=(np.diag([1/3,1/3,1])@np.vstack([M,[0,0,1]])@np.diag([3,3,1]))[:2]
        pre=cv2.resize(raw,None,fx=1/3,fy=1/3,interpolation=cv2.INTER_AREA); apre=cv2.resize(ar,None,fx=1/3,fy=1/3,interpolation=cv2.INTER_AREA)
        rw=cv2.warpAffine(pre,M7p,(720,1280)); aw=cv2.warpAffine(apre,M7p,(720,1280))
        m=cv2.erode((aw>0.98).astype(np.uint8),np.ones((5,5)))>0; Xh=np.c_[rw[m],np.ones(m.sum())]; fit,_,_,_=np.linalg.lstsq(Xh,g7[m],rcond=None)
    n=j-k-1; z=Z(n); cw,ch=2160/z,3840/z
    x0=float(np.clip(0.46*2160-0.5*cw+D*E(n)*cw/720,0,2160-cw)); y0=float(np.clip(0.577*3840-0.36*ch,0,3840-ch)); kk=720/cw
    Sc=np.array([[kk,0,-x0*kk],[0,kk,-y0*kk],[0,0,1]]); Mf=Sc@np.vstack([M,[0,0,1]]); MF.append(Mf)
    for S_,tag in ((1.0,'720'),(1.5,'1080')):
        Mx=np.diag([S_,S_,1])@Mf; sc=float(np.sqrt(abs(np.linalg.det(Mx[:2,:2])))); pre=sc/0.9 if sc<0.8 else 1.0
        rp=cv2.resize(raw,None,fx=pre,fy=pre,interpolation=cv2.INTER_AREA) if pre<1 else raw; Mp=Mx@np.diag([1/pre,1/pre,1])
        him=cv2.warpAffine(rp,Mp[:2],(int(720*S_),int(1280*S_)),flags=cv2.INTER_LANCZOS4)
        cv2.imwrite(f'frames/E4i{tag}/f_{n+1:04d}.png',(np.clip(him,0,1)*255+0.5).astype(np.uint8))
        if tag=='720':
            hf=np.clip(np.c_[him.reshape(-1,3),np.ones(720*1280)]@fit,0,1).reshape(1280,720,3); cv2.imwrite(f'frames/E4fit720/f_{n+1:04d}.png',(hf*255+0.5).astype(np.uint8))
pickle.dump(dict(MF=MF,fit=fit),open('E4_geom.pkl','wb')); print('geometry rebuilt, scale',np.sqrt(abs(np.linalg.det(MF[-1][:2,:2]))))
