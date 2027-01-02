"""Performance match grade v2 (4 Dec 2026). $0, local, no AI redraw. See the addendum in meditate_ending_review_2026-12-04.md."""
import sys; sys.path.insert(0,'/workspace/look_review/perfmatch/tools')
import cv2,numpy as np
H,W=3840,2160
YY=np.arange(H,dtype=np.float32)[:,None]*np.ones((1,W),np.float32)
def toLin(x8): x=x8.astype(np.float32)/255.; return np.where(x<=0.04045,x/12.92,((x+0.055)/1.055)**2.4).astype(np.float32)
def toSrgb(l): l=np.clip(l,0,1); return (np.where(l<=0.0031308,l*12.92,1.055*np.power(l,1/2.4)-0.055)*255.).astype(np.float32)
def robe_key(img):
    hsv=cv2.cvtColor(img,cv2.COLOR_BGR2HSV)
    t=((hsv[...,0]>=80)&(hsv[...,0]<=100)&(hsv[...,1]>70)&(hsv[...,2]>60)).astype(np.uint8)
    n,lab,st,_=cv2.connectedComponentsWithStats(t,8)
    if n<2: return np.zeros((H,W,1),np.float32)
    r=(lab==1+np.argmax(st[1:,4])).astype(np.float32)
    return cv2.GaussianBlur(cv2.dilate(r,np.ones((7,7),np.uint8)),(0,0),3.6)[...,None]
LUMA=np.array([0.0722,0.7152,0.2126],np.float32)
def sm(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
# ---------- v2 levers (replace the v1 values) ----------
V2=dict(plate_gain_BGR=np.array([1.415,1.359,1.441],np.float32)*1.03, sky_gain_BGR=np.array([1.081,1.011,0.961],np.float32),
        robe_chroma=1.30, robe_luma_gain=1.12, red_chroma=1.11, cushion_luma=1.18,
        near_sigma=0.90, far_sigma=0.0, sky_sigma=2.1, nlm_h=2,
        skin_da=-0.8, skin_db=+0.4, skin_contrast=1.06, skin_spec=0.8,
        wrap=0.03, contact=0.30, cast=0.16, grain_amp=0.10)
# ---------- stable mattes ----------
def sky_raw(img):
    hsv=cv2.cvtColor(img,cv2.COLOR_BGR2HSV); h=hsv[...,0].astype(np.float32)*2; s=hsv[...,1].astype(np.float32)
    return (sm(h,180,195)*(1-sm(h,235,250))*sm(s,8,16)*(1-sm(YY,0.26*H,0.34*H))).astype(np.float16)
def stable_sky(raws,static,win=13):
    R=np.stack(raws); n=len(R)
    if static: m=np.broadcast_to(np.median(R,0)[None],R.shape)
    else:
        out=np.empty_like(R); hw=win//2
        for i in range(n):
            idx=np.clip(np.arange(i-hw,i+hw+1),0,n-1); out[i]=np.median(R[idx],0)
        m=out
    res=[]
    cache=None
    for i in range(n):
        x=m[i].astype(np.float32)
        b=(x>0.5).astype(np.uint8); k=cv2.morphologyEx(b,cv2.MORPH_CLOSE,np.ones((15,15),np.uint8))
        nn,lab,st,_=cv2.connectedComponentsWithStats(k)
        if nn>1: keep=(lab==1+np.argmax(st[1:,4])).astype(np.float32); keep=cv2.GaussianBlur(cv2.dilate(keep,np.ones((9,9),np.uint8)),(0,0),3)
        else: keep=np.zeros((H,W),np.float32)
        res.append((cv2.GaussianBlur(x,(0,0),3)*keep)[...,None])
    return res
def pm_raw(img): return person_mask(img)[0]
def stable_alpha(pms,real=None,win=5):
    n=len(pms); out=[]
    for i in range(n):
        if real is not None:
            a=real[i].astype(np.float32)/255.; b=(a>0.5).astype(np.uint8)
        else:
            hw=win//2; idx=np.clip(np.arange(i-hw,i+hw+1),0,n-1)
            b=(np.median(np.stack([(pms[j]>0.5) for j in idx]),0)>0.5).astype(np.uint8)
            b=cv2.erode(b,np.ones((13,13),np.uint8))
        b=cv2.erode(b,np.ones((7,7),np.uint8))
        out.append(cv2.GaussianBlur(b.astype(np.float32),(0,0),3.9)[...,None])
    return out
# ---------- helpers ----------
def lab_scale(img_f,key,f):
    lab=cv2.cvtColor(np.clip(img_f,0,255).astype(np.float32)/255.,cv2.COLOR_BGR2Lab); lab[...,1:3]*=f
    return np.clip(cv2.cvtColor(lab,cv2.COLOR_Lab2BGR),0,1)*255*key+img_f*(1-key)
def lin_gain(img_f,key,g):
    return toSrgb(toLin(np.clip(img_f,0,255).astype(np.uint8))*g)*key+img_f*(1-key)
def person_geom(A):
    ys,xs=np.where(A[...,0]>0.5)
    if len(ys)<200: return None
    return ys.min(),ys.max(),xs.min(),xs.max()
def grade_pre(img,A,sky,L=V2,face_gain=1.0,seed=0,plate=None):
    """img BGR u8 720x1280; A (H,W,1) his alpha (choked, soft); sky (H,W,1) stable sky matte. Returns float32 BGR 0..255 before float and grain."""
    g=toLin(plate if plate is not None else img); geo=person_geom(A)
    # --- PLATE (everything), his alpha comes later
    P=g*np.array(L['plate_gain_BGR'],np.float32)
    P=P*(1-sky)+P*np.array(L['sky_gain_BGR'],np.float32)*sky
    Pimg=toSrgb(P)
    hsv=cv2.cvtColor(np.clip(Pimg,0,255).astype(np.uint8),cv2.COLOR_BGR2HSV); hh=hsv[...,0].astype(np.float32); ss=hsv[...,1].astype(np.float32); vv=hsv[...,2].astype(np.float32)
    redk=((1-sm(np.minimum(hh,180-hh),6,12))*sm(ss,85,115)*sm(vv,40,55))
    if geo is not None: redk[:int(geo[0]+0.26*(geo[1]-geo[0]))]*= (1-A[:int(geo[0]+0.26*(geo[1]-geo[0])),:,0]>0.5)  # never on his head
    redk=cv2.GaussianBlur(redk,(0,0),3.0)[...,None]
    Pimg=lab_scale(Pimg,redk,L['red_chroma'])
    # --- fringe: the 4 px just outside his alpha holds his own edge pixels (graded like plate = bright halo); replace by a smooth background estimate
    ab=(A[...,0]>0.5).astype(np.uint8); dil=cv2.dilate(ab,np.ones((13,13),np.uint8)).astype(np.float32)
    known=(1-dil)[...,None]; est=cv2.GaussianBlur(Pimg*known,(0,0),9)/(cv2.GaussianBlur(known[...,0],(0,0),9)[...,None]+1e-4)
    rs=cv2.GaussianBlur(dil,(0,0),3.0)[...,None]*(1.0 if L.get('fringe',1) else 0.0); Pimg=Pimg*(1-rs)+est*rs
    # --- softening of the NEAR floor only (v2: about a third of v1), plate only
    near_a=np.clip((YY-0.58*H)/(0.40*H),0,1)[...,None]
    if L['near_sigma']>0:
        Pimg=Pimg*(1-near_a)+cv2.GaussianBlur(Pimg,(0,0),L['near_sigma'])*near_a
    if L['sky_sigma']>0: Pimg=Pimg*(1-sky)+cv2.GaussianBlur(Pimg,(0,0),L['sky_sigma'])*sky
    # --- HIM: his own pixels, graded on their own
    Him=img.astype(np.float32)
    rk=robe_key(img)
    if rk.sum()>400:
        Him=lab_scale(Him,rk,L['robe_chroma']); Him=lin_gain(Him,rk,L['robe_luma_gain'])
    hsv0=cv2.cvtColor(img,cv2.COLOR_BGR2HSV); h0=hsv0[...,0].astype(np.float32); s0=hsv0[...,1].astype(np.float32); v0=hsv0[...,2].astype(np.float32)
    red0=((1-sm(np.minimum(h0,180-h0),6,12))*sm(s0,85,115)*sm(v0,40,55))
    if geo is not None: red0[:int(geo[0]+0.26*(geo[1]-geo[0]))]=0
    red0=cv2.GaussianBlur(red0,(0,0),3.0)[...,None]
    Him=lab_scale(Him,red0,L['red_chroma']); Him=lin_gain(Him,red0,L['cushion_luma'])
    # skin: warm and de-magenta toward the generated skin, slight lift, contrast and specular (head, neck, hands; not the cushion)
    if geo is not None:
        y0,y1=geo[0],geo[1]; hp=y1-y0
        zone=np.zeros((H,W),np.float32); zone[y0:int(y1-0.30*hp)]=1
        skin=(sm(np.minimum(h0,180-h0),0,3)*0+((h0<=24)|(h0>=168)).astype(np.float32))*sm(s0,36,52)*(1-sm(s0,200,230))*sm(v0,28,40)
        skin=cv2.GaussianBlur(skin*zone,(0,0),2.4)[...,None]*A
        if skin.sum()>100:
            lab=cv2.cvtColor(np.clip(Him,0,255).astype(np.float32)/255.,cv2.COLOR_BGR2Lab); Lc=lab[...,0]
            sel=skin[...,0]>0.5; Lm=float(np.median(Lc[sel])); Ls=float(Lc[sel].std())+1e-3
            lab2=lab.copy(); lab2[...,1]+=L['skin_da']*skin[...,0]; lab2[...,2]+=L['skin_db']*skin[...,0]
            lab2[...,0]=Lc+skin[...,0]*((Lc-Lm)*(L['skin_contrast']-1)+L['skin_spec']*sm((Lc-Lm)/Ls,0.6,1.6))
            Him=np.clip(cv2.cvtColor(lab2,cv2.COLOR_Lab2BGR),0,1)*255
        # face lift (soft ellipse on the head, linear light)
        if abs(face_gain-1)>0.01:
            hh_=int(0.22*hp); head=A[y0:y0+hh_,:,0]>0.5
            if head.any():
                cx=int(np.where(head)[1].mean()); rx=max(int(np.ptp(np.where(head)[1])*0.55),8)
                mk=np.zeros((H,W),np.float32); cv2.ellipse(mk,(cx,y0+hh_//2),(rx,int(hh_*0.7)),0,0,360,1,-1); mk=cv2.GaussianBlur(mk,(0,0),max(rx*0.25,6))[...,None]
                Him=toSrgb(toLin(np.clip(Him,0,255).astype(np.uint8))*(1+(face_gain-1)*mk))
        # --- contact + cast shadow onto the plate, sun behind-right, so shadows fall forward-left
        a=A[...,0]; w_p=geo[3]-geo[2]
        cm=a*(YY>y1-0.10*hp)
        M=np.float32([[1,0,-0.015*w_p],[0,1,0.025*hp]]); contact=cv2.GaussianBlur(cv2.warpAffine(cm,M,(W,H)),(0,0),0.010*hp+3)
        Mc=np.float32([[1,0.5,-0.5*y1],[0,-0.3,1.3*y1]]); cast=cv2.GaussianBlur(cv2.warpAffine(a*(YY<=y1),Mc,(W,H),flags=cv2.INTER_LINEAR),(0,0),0.02*hp)
        shade=1-(L['contact']*np.clip(contact*1.6,0,1)+L['cast']*cast)*(1-a)
        Pimg=Pimg*np.clip(shade,0.45,1)[...,None]
        # --- light wrap: the background's light onto his edge (inner band 4 px), linear light
        out_m=1-cv2.dilate(a,np.ones((25,25),np.uint8)); wgt=cv2.GaussianBlur(out_m,(0,0),30)+1e-4
        bg=cv2.GaussianBlur(Pimg*out_m[...,None],(0,0),30)/wgt[...,None]
        inner=np.clip(a-cv2.erode(a,np.ones((25,25),np.uint8)),0,1); inner=cv2.GaussianBlur(inner,(0,0),3.6)[...,None]
        Hl=toLin(np.clip(Him,0,255).astype(np.uint8)); Bl=toLin(np.clip(bg,0,255).astype(np.uint8))
        Him=toSrgb(Hl+L['wrap']*Bl*inner)
    out=Pimg*(1-A)+Him*A
    return out.astype(np.float32)
def finish(img_f,xf=None,seed=0,L=V2,grain=True):
    out=img_f
    if xf is not None: out=cv2.warpAffine(out,xf,(W,H),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
    if grain:
        den=cv2.fastNlMeansDenoisingColored(np.clip(out,0,255).astype(np.uint8),None,L['nlm_h'],L['nlm_h'],5,15).astype(np.float32)
        rng=np.random.default_rng(seed); gg=rng.normal(0,1,(H,W)).astype(np.float32); gg=cv2.GaussianBlur(gg,(0,0),0.6); gg/=gg.std()
        Y=cv2.cvtColor(np.clip(den,0,255).astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32)/255.
        out=den+(gg*L['grain_amp']*(0.6+0.8*Y*(1-Y)*2))[...,None]
    return np.clip(np.round(out),0,255).astype(np.uint8)
def push_xf(n,fps=24,push=0.03,rot_deg=0.06):
    """slow, eased push-in with a tiny eased rotation: no drift, no jitter"""
    out=[]
    for i in range(n):
        t=i/max(n-1,1); e=t*t*(3-2*t); s=1.003+push*e; r=np.radians(rot_deg*np.sin(np.pi*e))
        c,sn=np.cos(r)*s,np.sin(r)*s; M=np.array([[c,-sn,0],[sn,c,0]],np.float32); M[:,2]=np.array([W/2,H/2])-M[:,:2]@np.array([W/2,H/2]); out.append(M)
    return out

def temporal_plate(frames,half=3,tau=7.0):
    """Motion-adaptive temporal average for LOCKED-camera shots (background only; his pixels are never taken from this).
    Each neighbour frame contributes per pixel only where it agrees with the centre frame (within tau levels after a 1 px blur), so moving things stay sharp."""
    n=len(frames); bl=[cv2.GaussianBlur(f.astype(np.float32),(0,0),3.0).astype(np.float16) for f in frames]; out=[]
    for i in range(n):
        acc=frames[i].astype(np.float32); wsum=np.ones((H,W,1),np.float32)
        for j in range(max(0,i-half),min(n,i+half+1)):
            if j==i: continue
            d=np.abs(bl[j].astype(np.float32)-bl[i].astype(np.float32)).max(2,keepdims=True); w=np.exp(-(d/tau)**2)
            acc+=frames[j].astype(np.float32)*w; wsum+=w
        out.append(acc/wsum)
    return out
