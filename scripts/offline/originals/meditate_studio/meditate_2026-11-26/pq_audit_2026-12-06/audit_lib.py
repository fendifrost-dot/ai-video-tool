from common import *
def ssim(a,b,data_range=255):
    C1=(0.01*data_range)**2; C2=(0.03*data_range)**2; g=lambda x: cv2.GaussianBlur(x,(0,0),1.5)
    ma,mb=g(a),g(b); va=g(a*a)-ma*ma; vb=g(b*b)-mb*mb; cov=g(a*b)-ma*mb
    return float((((2*ma*mb+C1)*(2*cov+C2))/((ma*ma+mb*mb+C1)*(va+vb+C2))).mean())
def hfrel(g):
    a=cv2.GaussianBlur(g,(0,0),0.7)-cv2.GaussianBlur(g,(0,0),1.6); return float(a.std()/(cv2.GaussianBlur(g,(0,0),2.5).std()+1e-6))
def lapb(g): return lapn(g,0.8)
def face_box(img,hint=None):
    if hint is not None:
        b=detect_crop(img,hint[0],hint[1],hint[2],(1,2,3))
        if b: return b
    h,w=img.shape[:2]
    if w>=2000:
        b=detect_crop(img,1080,2080,500,(1,2))
        if b: return b
        for cy in range(800,3600,300):
            for cx in range(500,1800,300):
                b=detect_crop(img,cx,cy,450,(1,2))
                if b and b[2]>60: return b
    return find_face(img)
def register(stage,cam,bs,bc):
    """affine mapping stage px -> camera px, ECC on grey face area"""
    s=bs[2]/bc[2]; csx,csy=bs[0]+bs[2]/2,bs[1]+bs[3]/2; ccx,ccy=bc[0]+bc[2]/2,bc[1]+bc[3]/2
    Wm=np.array([[1/s,0,ccx-csx/s],[0,1/s,ccy-csy/s]],np.float32)
    gs=cv2.cvtColor(stage,cv2.COLOR_BGR2GRAY).astype(np.float32); gc=cv2.cvtColor(cam,cv2.COLOR_BGR2GRAY).astype(np.float32)
    # pre-shrink camera to stage scale to make ECC well-posed
    pre=min(1.0,s*1.0); gcs=cv2.resize(gc,None,fx=pre,fy=pre,interpolation=cv2.INTER_AREA) if pre<1 else gc
    W2=Wm.copy(); W2[:, :]*=pre  # maps stage->shrunk cam
    r=int(bs[2]*0.9); x0=int(max(csx-r,0)); y0=int(max(csy-r,0)); x1=int(min(csx+r,gs.shape[1])); y1=int(min(csy+r,gs.shape[0]))
    tpl=gs[y0:y1,x0:x1]; W3=W2.copy(); W3[:,2]+=W3[:,:2]@np.array([x0,y0],np.float32)
    mask=np.ones_like(tpl,np.uint8)
    try: cc,W3=cv2.findTransformECC(cv2.GaussianBlur(tpl,(0,0),1),cv2.GaussianBlur(gcs,(0,0),1),W3,cv2.MOTION_AFFINE,(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,200,1e-6),None,5)
    except cv2.error as e: print("ECCERR",str(e)[-200:]); cc=-1
    W2=W3.copy(); W2[:,2]-=W2[:,:2]@np.array([x0,y0],np.float32)
    return W2,pre,cc
def ideal_of(cam,W2,pre,shape):
    c=cv2.resize(cam,None,fx=pre,fy=pre,interpolation=cv2.INTER_AREA) if pre<1 else cam
    return cv2.warpAffine(c,W2,(shape[1],shape[0]),flags=cv2.INTER_LANCZOS4|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REFLECT)
def colour_fit(src,dst,m):
    X=np.c_[src[m].reshape(-1,3).astype(np.float64),np.ones(m.sum())]; Y=dst[m].reshape(-1,3).astype(np.float64); A,_,_,_=np.linalg.lstsq(X,Y,rcond=None)
    out=np.c_[src.reshape(-1,3).astype(np.float64),np.ones(src.shape[0]*src.shape[1])]@A; return np.clip(out,0,255).reshape(src.shape).astype(np.float32)
def labstat(img,m):
    L=cv2.cvtColor(np.clip(img,0,255).astype(np.float32)/255.,cv2.COLOR_BGR2Lab); a=L[...,1][m].mean(); b=L[...,2][m].mean()
    return dict(L=round(float(L[...,0][m].mean()),1),hue=round(float(np.degrees(np.arctan2(b,a))),1),C=round(float(np.hypot(a,b)),1),Lstd=round(float(L[...,0][m].std()),2),L5=round(float(np.percentile(L[...,0][m],5)),1))
def measure(stage,cam,bs=None,bc=None):
    bs=bs or face_box(stage); bc=bc or face_box(cam)
    W2,pre,cc=register(stage,cam,bs,bc); ide=ideal_of(cam,W2,pre,stage.shape)
    ib=inset(bs); x,y,w,h=ib; m=np.zeros(stage.shape[:2],bool); m[y:y+h,x:x+w]=True
    gs=grey(stage,ib); gi=grey(ide,ib)
    fit=colour_fit(ide.astype(np.float32),stage.astype(np.float32),m)   # ideal with the stage's colour -> pure structure compare
    gf=cv2.cvtColor(np.clip(fit,0,255).astype(np.uint8),cv2.COLOR_BGR2GRAY)[y:y+h,x:x+w].astype(np.float32)
    ss=ssim(gs,gf,data_range=255); psnr=10*np.log10(255**2/(((gs-gf)**2).mean()+1e-6))
    noise=lambda g: float((g-cv2.GaussianBlur(g,(0,0),1.0)).std())
    return dict(face_w=round(bs[2],1),ecc=round(float(cc),3),mid=round(hfrel(gs)/hfrel(gi),3),fine=round(lapb(gs)/lapb(gi),3),ssim=round(float(ss),4),psnr=round(float(psnr),2),noise=round(noise(gs),2),noise_ideal=round(noise(gi),2),col=labstat(stage.astype(np.float32),m),col_ideal=labstat(ide.astype(np.float32),m)),ide
def measure_vs(stage,ide,ib):
    """stage and ideal already in the same geometry; ib = face box in stage px"""
    x,y,w,h=[int(v) for v in ib]; m=np.zeros(stage.shape[:2],bool); m[y:y+h,x:x+w]=True
    gs=grey(stage,(x,y,w,h)); gi=grey(ide,(x,y,w,h))
    fit=colour_fit(ide.astype(np.float32),stage.astype(np.float32),m)
    gf=cv2.cvtColor(np.clip(fit,0,255).astype(np.uint8),cv2.COLOR_BGR2GRAY)[y:y+h,x:x+w].astype(np.float32)
    ss=ssim(gs,gf); psnr=10*np.log10(255**2/(((gs-gf)**2).mean()+1e-6))
    noise=lambda g: float((g-cv2.GaussianBlur(g,(0,0),1.0)).std())
    return dict(mid=hfrel(gs)/hfrel(gi),fine=lapb(gs)/lapb(gi),ssim=ss,psnr=psnr,noise=noise(gs),noise_ideal=noise(gi),col=labstat(stage.astype(np.float32),m),col_ideal=labstat(ide.astype(np.float32),m))
def agg(rows):
    a={k:round(float(np.mean([r[k] for r in rows])),3) for k in ('mid','fine','ssim','psnr','noise','noise_ideal')}
    for c in ('col','col_ideal'): a[c]={k:round(float(np.mean([r[c][k] for r in rows])),1) for k in rows[0][c]}
    return a
def vframes(p,a,b,w,h):
    raw=subprocess.run(['ffmpeg','-v','error','-i',p,'-vf',f"select='between(n\\,{a}\\,{b})'",'-fps_mode','passthrough','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE,check=True).stdout
    return np.frombuffer(raw,np.uint8).reshape(-1,h,w,3)
