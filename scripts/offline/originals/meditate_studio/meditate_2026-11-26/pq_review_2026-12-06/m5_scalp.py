import sys; sys.path.insert(0,'/Users/workhard/avt_work/meditate_2026-11-26/renders_perfmatch_2026-12-04/_v2_cont')
from common import *
from pgrade2 import V2, grade_pre, toLin, toSrgb, H, W, stable_alpha
FG=(1.18,1.19,1.03); BP=8.0
def face_matte(img,A):
    a=A[...,0]>0.5; ys=np.where(a.any(1))[0]; y0,y1=ys.min(),ys.max(); hp=y1-y0
    head=np.zeros((H,W),bool); head[y0:y0+int(0.22*hp)]=True
    hsv=cv2.cvtColor(img,cv2.COLOR_BGR2HSV); h=hsv[...,0].astype(np.float32); s=hsv[...,1].astype(np.float32); v=hsv[...,2].astype(np.float32)
    skin=(((h<=24)|(h>=168))&(s>36)&(s<215)&(v>28)).astype(np.uint8)
    m=skin&head&(cv2.erode(a.astype(np.uint8),np.ones((3,3),np.uint8))>0); m=cv2.morphologyEx(m.astype(np.uint8),cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    return cv2.GaussianBlur(m.astype(np.float32),(0,0),1.0)[...,None]
def landmarks(img,cx,cy,half,ups):
    h,w=img.shape[:2]; x0=int(max(cx-half,0)); y0=int(max(cy-half,0)); c=img[y0:int(cy+half),x0:int(cx+half)]
    for s in ups:
        j=cv2.resize(c,None,fx=s,fy=s,interpolation=cv2.INTER_CUBIC) if s>1 else c
        r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(cv2.cvtColor(j,cv2.COLOR_BGR2RGB))))
        if r.face_landmarks: lm=r.face_landmarks[0]; return np.array([[p.x*j.shape[1]/s+x0,p.y*j.shape[0]/s+y0] for p in lm])
def lab(img_f): return cv2.cvtColor(np.clip(img_f,0,255).astype(np.float32)/255.,cv2.COLOR_BGR2Lab)
def regions(lm,alpha,shape):
    fw=lm[:,0].max()-lm[:,0].min(); fh=lm[:,1].max()-lm[:,1].min(); cx=lm[:,0].mean(); y10=lm[10,1]
    yy,xx=np.mgrid[:shape[0],:shape[1]]
    scalp=(alpha>0.5)&(yy<y10-0.02*fh)&(abs(xx-cx)<0.35*fw)&(yy>y10-0.55*fh)
    def patch(i,r): m=np.zeros(shape,bool); m[int(lm[i,1]-r):int(lm[i,1]+r),int(lm[i,0]-r):int(lm[i,0]+r)]=True; return m
    r=max(fw*0.03,2)
    return dict(scalp=scalp,forehead=patch(151,r),cheekL=patch(50,r*1.3),cheekR=patch(280,r*1.3))
def stat(L,m,rgb):
    a=L[...,1][m].mean(); b=L[...,2][m].mean(); return dict(L=round(float(L[...,0][m].mean()),1),a=round(float(a),1),b=round(float(b),1),hue=round(float(np.degrees(np.arctan2(b,a))),1),chroma=round(float(np.hypot(a,b)),1),rgb=[round(float(v),1) for v in rgb[m].mean(0)[::-1]],n=int(m.sum()))
def variants(U,A,FM):
    pre=grade_pre(U,A,np.zeros((H,W,1),np.float32),face_gain=0.95,plate=U)
    out={}
    out['s0_comp']=U.astype(np.float32)
    out['s1_pre_no_facegain']=grade_pre(U,A,np.zeros((H,W,1),np.float32),face_gain=1.0,plate=U)
    out['s2_pre_facegain']=pre
    out['s3_current']=pre*(1+(np.array(FG[::-1],np.float32)-1)*FM)         # v3 on the head matte (what ships)
    Y=cv2.cvtColor(np.clip(pre,0,255).astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32)/255.
    # candidates
    hl=np.clip((Y-0.40)/0.40,0,1)[...,None]; hl=hl*hl*(3-2*hl)
    out['A_highlight_rolloff']=pre*(1+(np.array(FG[::-1],np.float32)-1)*FM*(1-0.85*hl))
    out['B_neutral_gain']=pre*(1+(np.array((1.18,1.18,1.18))-1)*FM) 
    # scalp qualifier: halve the gain above the forehead line and neutralise its hue
    ys=np.where(A[...,0]>0.5)[0]; y0=ys.min(); hp=ys.max()-y0
    return out
res={}; keep={}
A_dir=lambda i: cv2.resize(cv2.imread(f'{N}/rap/E6fz/fg4k_d1/f_{i:04d}.png',-1)[:,:,3],(720,1280),interpolation=cv2.INTER_AREA)
Uall=subprocess.run(['ffmpeg','-v','error','-i',f'{N}/rap/E6fz/comp_d1.mp4','-vf','scale=720:1280:flags=area+accurate_rnd+full_chroma_int','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE).stdout
Uall=np.frombuffer(Uall,np.uint8).reshape(-1,1280,720,3)
for i in (1,27,53):
    a=A_dir(i); a=(a/257.0).round().astype(np.uint8) if a.dtype==np.uint16 else a; A=stable_alpha([None],real=[a])[0]
    U=Uall[i-1].copy(); FM=face_matte(U,A); V=variants(U,A,FM)
    # landmarks on the shipped graded frame -> regions (same pixels for all variants)
    g=cv2.imread(f'{N}/rap/E6fz/graded_d1/f_{i:04d}.png'); lm=landmarks(g,360,500,300,(2,3)) if False else None
    bb=find_face(g); lm=landmarks(g,bb[0]+bb[2]/2,bb[1]+bb[3]/2,bb[2]*1.6,(3,4)); R=regions(lm,A[...,0],(H,W))
    rows={}
    for k,v in V.items():
        L=lab(v); rows[k]={r:stat(L,m,v) for r,m in R.items() if m.sum()>3}
    # fraction of the scalp covered by the head matte, and the matte weight
    rows['matte_cover_scalp']=round(float((FM[...,0][R['scalp']]>0.5).mean()),3); rows['matte_cover_cheek']=round(float((FM[...,0][R['cheekL']]>0.5).mean()),3)
    # camera
    c=cam(i); clm=landmarks(c,1080,2080,420,(1,2)); ca=cv2.imread(f'{N}/rap/E6/alpha_pillow/f_{i:04d}.png',-1); ca=ca[...,-1] if ca.ndim==3 else ca
    ca=(ca>(32768 if ca.dtype==np.uint16 else 128)); CR=regions(clm,ca,c.shape[:2]); CL=lab(c.astype(np.float32)); rows['camera']={r:stat(CL,m,c.astype(np.float32)) for r,m in CR.items() if m.sum()>3}
    res[i]=rows; keep[i]=(V,lm)
    print('frame',i,'matte on scalp',rows['matte_cover_scalp'],'on cheek',rows['matte_cover_cheek'])
    for k in rows:
        if isinstance(rows[k],dict): print(' ',k,{r:(s['hue'],s['chroma'],s['L'],s['rgb']) for r,s in rows[k].items()})
json.dump(res,open(P+'/m5_scalp.json','w'),indent=1)
import pickle; pickle.dump({i:(V,lm) for i,(V,lm) in keep.items()},open(P+'/m5_keep.pkl','wb'))
