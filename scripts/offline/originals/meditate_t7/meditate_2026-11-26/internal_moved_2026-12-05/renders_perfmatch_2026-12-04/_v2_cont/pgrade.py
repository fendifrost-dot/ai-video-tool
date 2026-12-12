import sys; sys.path.insert(0,'/workspace/look_review/perfmatch/tools')
import cv2,numpy as np
from meas import masks,stats,lin
from pmask import person_mask
H,W=1280,720
LUMA=np.array([0.0722,0.7152,0.2126],np.float32)
def toLin(x8): x=x8.astype(np.float32)/255.; return np.where(x<=0.04045,x/12.92,((x+0.055)/1.055)**2.4).astype(np.float32)
def toSrgb(l): l=np.clip(l,0,1); return (np.where(l<=0.0031308,l*12.92,1.055*np.power(l,1/2.4)-0.055)*255.).astype(np.float32)
YY=np.arange(H,dtype=np.float32)[:,None]*np.ones((1,W),np.float32)
# ---- targets: mean of generated wide seated terrace shots A (freeze) and C (walk back), measured 4 Dec
TGT=dict(stone_lin=np.array([0.551,0.638,0.710],np.float32),   # B,G,R linear, lit sunlit stone
         sky_bgr8=np.array([228.6,208.0,193.3],np.float32),    # B,G,R 8-bit, top-left sky
         robe_sat=227.0, robe_luma=0.083, face_luma=0.088,
         floor_lapvar=20.0, near_lapvar=135.0, sky_grain=0.33)
def sky_key(img):
    hsv=cv2.cvtColor(img,cv2.COLOR_BGR2HSV); h=hsv[...,0].astype(np.float32)*2; s=hsv[...,1].astype(np.float32)
    k=((h>190)&(h<240)&(s>12)&(YY<0.28*H)).astype(np.uint8)
    k=cv2.morphologyEx(k,cv2.MORPH_OPEN,np.ones((5,5),np.uint8)); k=cv2.morphologyEx(k,cv2.MORPH_CLOSE,np.ones((15,15),np.uint8))
    n,lab,st,_=cv2.connectedComponentsWithStats(k)
    if n<2: return np.zeros((H,W,1),np.float32)
    k=(lab==1+np.argmax(st[1:,4])).astype(np.float32)
    return cv2.GaussianBlur(k,(0,0),4)[...,None]
def robe_key(img):
    hsv=cv2.cvtColor(img,cv2.COLOR_BGR2HSV)
    t=((hsv[...,0]>=80)&(hsv[...,0]<=100)&(hsv[...,1]>70)&(hsv[...,2]>60)).astype(np.uint8)
    n,lab,st,_=cv2.connectedComponentsWithStats(t,8)
    if n<2: return np.zeros((H,W,1),np.float32)
    r=(lab==1+np.argmax(st[1:,4])).astype(np.float32)
    return cv2.GaussianBlur(cv2.dilate(r,np.ones((3,3),np.uint8)),(0,0),1.2)[...,None]
def fit(img,pm):
    """measure the shot and return the lever values that bring it to TGT"""
    st=stats(img,pm>0.5); P={}
    cur=st['stone_lin_BGR'].astype(np.float32)
    P['plate_gain_BGR']=np.clip(TGT['stone_lin']/cur,0.7,2.0)
    return st,P
def grade(img,levers=None,pm=None,float_xf=None,seed=0,grain=True,verbose=False):
    """img: BGR uint8 720x1280. levers: dict; if None they are fitted to TGT (the measuring mode).
    Returns graded uint8 and the lever dict used."""
    L=levers or {}
    if pm is None: pm,_=person_mask(img)
    per=cv2.GaussianBlur(cv2.dilate(pm,np.ones((5,5),np.uint8)),(0,0),2.5)[...,None]
    lin_img=toLin(img)
    st=stats(img,pm>0.5)
    # 1 PLATE EXPOSURE (linear, per channel to the generated stone colour); him protected
    if 'plate_gain_BGR' not in L: L['plate_gain_BGR']=np.clip(TGT['stone_lin']/st['stone_lin_BGR'].astype(np.float32),0.7,2.0)
    g=np.array(L['plate_gain_BGR'],np.float32)*L.setdefault('plate_trim',1.03)
    plate=lin_img*g; X=plate*(1-per)+lin_img*per
    # 2 SKY key: cool/blue to the generated sky
    sky=sky_key(img)
    if (sky[...,0]>0.5).sum()>20000:
        if 'sky_gain_BGR' not in L:
            cur_sky=toSrgb(np.clip(lin_img*g,0,1))[ (sky[...,0]>0.9) ].mean(0)
            tgt_lin=toLin(TGT['sky_bgr8'][None,None]).reshape(3); cur_lin=toLin(cur_sky[None,None].astype(np.float32)).reshape(3)
            L['sky_gain_BGR']=np.clip(tgt_lin/cur_lin,0.6,1.35)
        X=X*(1-sky)+X*np.array(L['sky_gain_BGR'],np.float32)*sky
    else: L.setdefault('sky_gain_BGR',np.ones(3,np.float32))
    cur8=toSrgb(X).astype(np.uint8)
    # 3 ROBE chroma (Lab) to the generated saturation; luma to the generated robe luma
    rk=robe_key(cur8)
    if rk.sum()>400:
        if 'robe_chroma' not in L:
            f=1.3
            for _ in range(2):
                lab=cv2.cvtColor(cur8.astype(np.float32)/255.,cv2.COLOR_BGR2Lab); lab[...,1:3]*=f
                t=(cv2.cvtColor(np.clip(cv2.cvtColor(lab,cv2.COLOR_Lab2BGR),0,1)*255,0).astype(np.uint8) if False else None)
                rb=np.clip(cv2.cvtColor(lab,cv2.COLOR_Lab2BGR),0,1)*255; hsv=cv2.cvtColor(rb.astype(np.uint8),cv2.COLOR_BGR2HSV)
                m=rk[...,0]>0.9; s=hsv[...,1][m]; v=hsv[...,2][m]; sat=s[v>=np.median(v)].mean()
                f*=TGT['robe_sat']/max(sat,1)
            L['robe_chroma']=float(np.clip(f,1.0,1.9))
        lab=cv2.cvtColor(cur8.astype(np.float32)/255.,cv2.COLOR_BGR2Lab); lab[...,1:3]*=L['robe_chroma']
        rb=np.clip(cv2.cvtColor(lab,cv2.COLOR_Lab2BGR),0,1)*255
        L.setdefault('robe_luma_gain',1.12)
        rb=toSrgb(toLin(np.clip(rb,0,255).astype(np.uint8))*L['robe_luma_gain'])
        cur=cur8.astype(np.float32)*(1-rk)+rb*rk
    else: cur=cur8.astype(np.float32); L.setdefault('robe_chroma',1.0)
    # 3a RED ITEMS (his cushion, the monks' robes): the generated reds are about 1.2x more saturated (cushion sat 187-190 vs 156)
    hsv_c=cv2.cvtColor(cur.astype(np.uint8),cv2.COLOR_BGR2HSV)
    redk=(((hsv_c[...,0]<8)|(hsv_c[...,0]>170))&(hsv_c[...,1]>90)&(hsv_c[...,2]>45)).astype(np.float32)
    ysP,xsP=np.where(pm>0.5)
    if len(ysP): redk[:int(ysP.min()+0.24*(ysP.max()-ysP.min()))+1, :]*= (1-(pm[:int(ysP.min()+0.24*(ysP.max()-ysP.min()))+1,:]>0.5))   # never on his head
    redk=cv2.GaussianBlur(redk,(0,0),1.0)[...,None]
    if redk.sum()>200:
        L.setdefault('red_chroma',1.22)
        labr=cv2.cvtColor(cur.astype(np.float32)/255.,cv2.COLOR_BGR2Lab); labr[...,1:3]*=L['red_chroma']
        rr=np.clip(cv2.cvtColor(labr,cv2.COLOR_Lab2BGR),0,1)*255; cur=cur*(1-redk)+rr*redk
    # 3b HIS FACE luma (skin only, soft ellipse on the head) to the generated skin luma
    if 'face_gain' not in L:
        from measure2 import face_luma
        fl=face_luma(cur.astype(np.uint8)); L['face_gain']=float(np.clip(TGT['face_luma']/fl,0.95,1.40)) if fl==fl and fl>0 else 1.0
    if abs(L['face_gain']-1)>0.01:
        ys,xs=np.where(pm>0.5)
        if len(ys):
            y0=ys.min(); hh=int(0.22*(ys.max()-y0)); cx=int(xs[ys<y0+hh].mean()); rx=max(int(np.ptp(xs[ys<y0+hh])*0.55),8)
            mk=np.zeros((H,W),np.float32); cv2.ellipse(mk,(cx,y0+hh//2),(rx,int(hh*0.7)),0,0,360,1,-1); mk=cv2.GaussianBlur(mk,(0,0),max(rx*0.25,2))[...,None]
            cl=toLin(cur.astype(np.uint8))*(1+(L['face_gain']-1)*mk); cur=toSrgb(cl)
    # 4 DETAIL / FOCUS: the generated shots are soft in the foreground stone and crisp at him and behind him (focus at him,
    #   slight fall-off to the near floor). The performance plates are razor sharp in the near stone. So soften the NEAR floor
    #   progressively (bottom of frame), lightly everywhere else, him always protected. s_hi is fitted to the generated near-floor detail.
    img_f=cur
    near_a=np.clip((YY-0.58*H)/(0.40*H),0,1)[...,None]
    def soften(s_hi):
        b_lo=cv2.GaussianBlur(img_f,(0,0),0.45); b_hi=cv2.GaussianBlur(img_f,(0,0),s_hi)
        soft=b_lo*(1-near_a)+b_hi*near_a
        return soft*(1-per)+img_f*per
    def near_lapvar(im8):
        g=cv2.cvtColor(im8,cv2.COLOR_BGR2GRAY).astype(np.float32); hv=cv2.cvtColor(im8,cv2.COLOR_BGR2HSV)[...,2]
        m=(YY>0.78*H)&(hv>110)&(cv2.dilate(pm,np.ones((15,15),np.uint8))<0.5)
        return float(cv2.Laplacian(g,cv2.CV_32F)[m].var()) if m.sum()>500 else 0.0
    L.setdefault('soft_sigma',0.75)
    out=soften(L['soft_sigma'])
    out=out*(1-sky)+cv2.GaussianBlur(out,(0,0),0.9)*sky
    # 5 CAMERA FLOAT (optional, 3x4 affine from the caller) then GRAIN last (the one global pass)
    if float_xf is not None:
        out=cv2.warpAffine(out,float_xf,(W,H),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
    if grain:
        den=cv2.fastNlMeansDenoisingColored(np.clip(out,0,255).astype(np.uint8),None,3,3,5,15).astype(np.float32)
        rng=np.random.default_rng(seed); gg=rng.normal(0,1,(H,W)).astype(np.float32); gg=cv2.GaussianBlur(gg,(0,0),0.6); gg/=gg.std()
        Y=cv2.cvtColor(np.clip(den,0,255).astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32)/255.
        amp=L.setdefault('grain_amp',0.10)*(0.6+0.8*Y*(1-Y)*2)
        out=den+(gg*amp)[...,None]
    return np.clip(np.round(out),0,255).astype(np.uint8),L
