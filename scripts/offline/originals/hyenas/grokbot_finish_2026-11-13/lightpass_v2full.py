# Hyenas light pass v1 (EM / Grokbot). Grade/light only. Face: smooth fields only.
import subprocess, numpy as np, cv2, json, sys, os
shot=sys.argv[1]; W,H=1080,1920
IN="/workspace/hyenas_finish/in"; OUT="/workspace/hyenas_finish/out"; WK="/workspace/hyenas_finish/work"
def load(p,fmt,c):
    raw=subprocess.run(["ffmpeg","-loglevel","error","-i",p,"-f","rawvideo","-pix_fmt",fmt,"-"],capture_output=True,check=True).stdout
    a=np.frombuffer(raw,np.uint8); return a.reshape(-1,H,W,c) if c>1 else a.reshape(-1,H,W)
F8=load(f"{IN}/hyenas_perf_{shot}_final.mp4","rgb24",3)
P8=load(f"{IN}/hyenas_perf_{shot}_plate.mp4","rgb24",3)
M8=load(f"{IN}/hyenas_perf_{shot}_matte.mp4","gray",1)
N=len(F8); assert len(P8)==N==len(M8)
lin=lambda a: np.power(np.clip(a,0,None),2.2); enc=lambda a: np.power(np.clip(a,0,1),1/2.2)
LUM=np.array([0.2126,0.7152,0.0722],np.float32)
yy,xx=np.mgrid[0:H,0:W].astype(np.float32)

# --- face boxes from matte head (top of matte) ---
faces=[]
for i in range(N):
    m=M8[i]>128; rows=np.where(m.any(1))[0]; y0=rows[0]
    cols=np.where(m[y0:y0+110].any(0))[0]
    faces.append((int(cols[0]),int(cols[-1]),int(y0)))
def face_mask(i,pad=0,feather=12):
    c0,c1,y0=faces[i]; cx=(c0+c1)/2; ax=(c1-c0)/2+25+pad; cy=y0+95; ay=125+pad
    e=(((xx-cx)/ax)**2+((yy-cy)/ay)**2<=1).astype(np.float32)
    return cv2.GaussianBlur(e,(0,0),feather)
# --- flare flicker from plate (glow luminance around each flare, r=60) ---
SC=json.load(open("/workspace/hyenas_finish/shots_cfg.json")) if os.path.exists("/workspace/hyenas_finish/shots_cfg.json") else {}
cfg=SC.get(shot) or ({"flares_px":[[177.4,1125.1],[953.0,1053.4]]} if shot=="v35.72" else None)
flL,flR=(177,1125),(953,1053)
if cfg: flL,flR=[tuple(map(int,p)) for p in cfg["flares_px"]]
def glow(P,x,y,r=60): w=P[:,y-r:y+r,max(x-r,0):x+r].astype(np.float32)/255; return (lin(w)*LUM).sum(3).mean((1,2))
gL,gR=glow(P8,*flL),glow(P8,*flR); fL,fR=gL/gL.mean(),gR/gR.mean()
fcol=lin(P8[:,flR[1]-80:flR[1]+80,flR[0]-80:flR[0]+80].reshape(-1,3).astype(np.float32)/255).mean(0); fcol=fcol/fcol.max()
# --- shot-level stats for black/contrast/sat match (median over frames) ---
st=[]
k15=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(61,61))
for i in range(0,N,4):
    m=M8[i]>200; ring=(cv2.dilate(m.astype(np.uint8),k15)>0)&~(M8[i]>20)
    F=lin(F8[i].astype(np.float32)/255); P=lin(P8[i].astype(np.float32)/255)
    lS=(F*LUM).sum(2)[m]; lP=(P*LUM).sum(2)[ring]
    satS=(F[m].max(1)-F[m].min(1)).mean()/max(lS.mean(),1e-4); satP=(P[ring].max(1)-P[ring].min(1)).mean()/max(lP.mean(),1e-4)
    st.append([np.percentile(lS,2),np.percentile(lS,50),np.percentile(lS,98),np.percentile(lP,2),np.percentile(lP,50),np.percentile(lP,98),satS,satP,*(P[ring].mean(0)/max(lP.mean(),1e-4))])
st=np.median(np.array(st),0)
bS,mS,hS,bP,mP,hP,satS,satP=st[:8]; amb=st[8:]
print("stats subj b/m/h %.4f %.4f %.4f  ring b/m/h %.4f %.4f %.4f sat %.2f/%.2f amb %s"%(bS,mS,hS,bP,mP,hP,satS,satP,np.round(amb,3)))
# global grade params (blend 60% toward set)
blk_target=bS+0.6*(bP-bS)
sat_gain=float(np.clip(1+0.6*(satP/satS-1),0.85,1.06))
tint=1+0.05*(amb/amb.mean()-1)     # pull subject toward set ambient colour
P_=dict(blk_target=float(blk_target),sat_gain=sat_gain,tint=tint.tolist(),key=0.10,rim_add=0.012,rim_mul=2.0,rim_wide=0.0,wrap=0.08,flick_amp=3.0,face_red=0.05,
        bloom_thr=0.55,expo=0.80,blk_off=0.00028,shoulder=0.36,bloom=[(6,0.35),(24,0.30),(80,0.22)],bloom_col=[1.0,0.42,0.22])

def grade(F):
    S=(F-bS)*( (1-blk_target) / (1-bS) )+blk_target   # black match (global)
    l=(S*LUM).sum(2,keepdims=True); S=l+(S-l)*sat_gain  # saturation (global)
    return np.clip(S*tint,0,None)

if shot!="v35.72":
    # re-measure: same v2 targets (subject black at/just below ring black, highlights just below ring p95, median below ring median)
    sub=[];rg=[]
    for i in range(0,N,4):
        m=M8[i]>230; ring=(cv2.dilate((M8[i]>10).astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(81,81)))>0)&(M8[i]<10)
        S0=grade(lin(F8[i].astype(np.float32)/255)); sub.append((S0*LUM).sum(2)[m]); rg.append((lin(P8[i].astype(np.float32)/255)*LUM).sum(2)[ring])
    sub=np.concatenate(sub); rg=np.concatenate(rg)
    s5,s50,s95=np.percentile(sub,[5,50,95]); r5,r50,r95=np.percentile(rg,[5,50,95])
    expo=float(min(0.80,0.85*r50/max(s50,1e-6)))
    blk=float(np.clip(s5-0.9*r5/expo,0,0.002))
    x=(s95-blk)*expo; t=0.97*r95
    shoulder=float(np.clip(x*t/(x-t),0.05,5.0)) if x>t else 5.0
    P_.update(expo=expo,blk_off=blk,shoulder=shoulder,solve=dict(subj_p5_p50_p95=[float(s5),float(s50),float(s95)],ring_p5_p50_p95=[float(r5),float(r50),float(r95)]))
    print("autosolve",P_["expo"],P_["blk_off"],P_["shoulder"])
json.dump(dict(params=P_,flickerL=fL.tolist(),flickerR=fR.tolist(),flare_col=fcol.tolist(),faces=faces),open(f"{WK}/{shot}_lightpass_v2_params.json","w"),indent=1)

def process(i):
    F=lin(F8[i].astype(np.float32)/255); P=lin(P8[i].astype(np.float32)/255); M=M8[i].astype(np.float32)/255
    fm=face_mask(i); fmb=face_mask(i,pad=40,feather=30)
    S=grade(F)
    # v2 night exposure: global tone on subject luminance (black offset, exposure, highlight shoulder), hue kept
    l0=(S*LUM).sum(2,keepdims=True)
    l1=np.maximum(l0-P_["blk_off"],0)*P_["expo"]; l1=l1/(1+l1/P_["shoulder"])
    S=S*(l1/np.maximum(l0,1e-6))
    # key light: smooth ramp from camera-left/above over subject bbox (smooth field -> ok on face)
    ys,xs=np.where(M>0.5); bx0,bx1,by0,by1=xs.min(),xs.max(),ys.min(),ys.max()
    ramp=0.6*np.clip(1-(xx-bx0)/(bx1-bx0),0,1)+0.4*np.clip(1-(yy-by0)/(by1-by0),0,1)
    K=1+P_["key"]*cv2.GaussianBlur(ramp,(0,0),40)
    S=S*K[...,None]*np.array([0.98,1.0,1.04],np.float32)
    # red flare backlight rims (directional edge masks), flicker from plate
    d=5
    Msh_r=np.zeros_like(M); Msh_r[:,d:]=M[:,:-d]   # value at x-d
    Msh_l=np.zeros_like(M); Msh_l[:,:-d]=M[:,d:]   # value at x+d
    Mu=np.zeros_like(M); Mu[d:,:]=M[:-d,:]          # value above (top rim from behind)
    rimL=cv2.GaussianBlur(M*(1-Msh_r),(0,0),2); rimR=cv2.GaussianBlur(M*(1-Msh_l),(0,0),2); rimT=cv2.GaussianBlur(M*(1-Mu),(0,0),2)
    inner=np.clip(M-cv2.GaussianBlur(M,(0,0),10),0,1)*2
    hgt=lambda fy: 0.35+0.65*np.exp(-((yy-fy)/600)**2)
    aL=1+P_["flick_amp"]*(fL[i]-1); aR=1+P_["flick_amp"]*(fR[i]-1)
    rim=(rimL*hgt(flL[1])*aL+rimR*hgt(flR[1])*aR+0.35*rimT*(aL+aR)/2)[...,None]*fcol
    wide=(inner*(0.5*aL+0.5*aR))[...,None]*fcol
    # face: sharp rim replaced by its heavy blur (smooth field)
    sm=lambda a: cv2.GaussianBlur(a,(0,0),60)
    rim=rim*(1-fmb[...,None])+sm(rim)*fmb[...,None]; wide=wide*(1-fmb[...,None])+sm(wide)*fmb[...,None]
    S=S*(1+P_["rim_mul"]*rim)+P_["rim_add"]*rim+P_["rim_wide"]*wide
    redgain=1+P_["face_red"]*((aL+aR)/2)*fcol   # global per-frame (flicker) colour gain
    S=S*redgain
    # light wrap from plate (not on face)
    bP=cv2.GaussianBlur(P,(0,0),6)
    wm=(np.clip(M-cv2.GaussianBlur(M,(0,0),2.5),0,1)*2.0*(1-fmb))[...,None]*P_["wrap"]
    S=S+wm*bP
    lit=F*(1-M[...,None])+S*M[...,None]
    # halation / bloom on highlights (flares, headlights, chrome), face masked out
    l=(lit*LUM).sum(2); br=np.clip(l-P_["bloom_thr"],0,None)[...,None]*np.clip(lit/np.maximum(l[...,None],1e-4),0,3)
    hal=sum(a*cv2.GaussianBlur(br,(0,0),s) for s,a in P_["bloom"])*np.array(P_["bloom_col"],np.float32)
    hal=hal*(1-fmb[...,None])
    final=lit+hal
    return F,lit,hal,final,M,fm

def u16(a): return (np.clip(enc(a),0,1)*65535+0.5).astype(np.uint16)
def u8(a): return (np.clip(enc(a),0,1)*255+0.5).astype(np.uint8)
def pipe(args): return subprocess.Popen(["ffmpeg","-loglevel","error","-y"]+args,stdin=subprocess.PIPE)
if len(sys.argv)>2 and sys.argv[2]=="preview":
    for i in map(int,sys.argv[3:]):
        F,lit,hal,final,M,fm=process(i); o8=u8(final) if False else (np.clip(enc(final),0,1)*255+0.5).astype(np.uint8)
        cv2.imwrite(f"{WK}/prev_{i}.png",cv2.cvtColor(np.hstack([F8[i],o8]),cv2.COLOR_RGB2BGR))
    sys.exit(0)
base=f"{OUT}/hyenas_perf_{shot}_lit_v2"
raw16=["-f","rawvideo","-pix_fmt","rgb48le","-s",f"{W}x{H}","-r","24","-i","-"]
p_hq=pipe(raw16+["-c:v","prores_ks","-profile:v","3","-pix_fmt","yuv422p10le","-vendor","apl0",f"{base}_final_prores422hq.mov"])
p_ph=pipe(["-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r","24","-i","-","-c:v","libx264","-preset","slow","-crf","14","-pix_fmt","yuv420p","-movflags","+faststart",f"{base}_final_phone.mp4"])
p_gr=pipe(["-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r","24","-i","-","-c:v","libx264","-preset","slow","-crf","16","-pix_fmt","yuv420p","-movflags","+faststart",f"{base}_final_GRAINED_REVIEW_ONLY.mp4"])
p_rgba=pipe(["-f","rawvideo","-pix_fmt","rgba64le","-s",f"{W}x{H}","-r","24","-i","-","-c:v","prores_ks","-profile:v","4","-pix_fmt","yuva444p10le","-alpha_bits","16","-vendor","apl0",f"{base}_subject_rgba_prores4444.mov"])
p_hal=pipe(raw16+["-c:v","prores_ks","-profile:v","3","-pix_fmt","yuv422p10le","-vendor","apl0",f"{base}_halation_add_prores422hq.mov"])
rng=np.random.default_rng(7)
stats=[]; before=[]; after=[]; fbefore=[]; fafter=[]
for i in range(N):
    F,lit,hal,final,M,fm=process(i)
    o8=u8(final)
    p_hq.stdin.write(u16(final).tobytes()); p_ph.stdin.write(o8.tobytes())
    g=cv2.GaussianBlur(rng.normal(0,1,(H,W)).astype(np.float32),(0,0),0.7)*9.0
    gr=np.clip(o8.astype(np.float32)+g[...,None]*(1-np.abs(o8/255.0-0.45)*1.1),0,255).astype(np.uint8)
    p_gr.stdin.write(gr.tobytes())
    rgba=np.dstack([u16(lit),(M*65535+0.5).astype(np.uint16)]); p_rgba.stdin.write(rgba.tobytes())
    p_hal.stdin.write(u16(hal).tobytes())
    # face metrics: 8-bit out vs 8-bit in, inside core face mask & matte
    core=(fm>0.95)&(M>0.98)
    a=F8[i].astype(np.float32); b=o8.astype(np.float32); d=np.abs(b-a)[core]
    # detail check: high-pass of output face vs high-pass of input face, after removing one global 3x3 colour matrix
    al=lin(a/255); bl=lin(b/255)
    hpA=(al-cv2.GaussianBlur(al,(0,0),2))[core]; hpB=(bl-cv2.GaussianBlur(bl,(0,0),2))[core]
    Am,_,_,_=np.linalg.lstsq(hpA,hpB,rcond=None); r=hpB-hpA@Am
    unexpl=float(np.sqrt((r**2).sum()/max((hpB**2).sum(),1e-12)))
    res=np.abs(r)*255
    stats.append((i,int(core.sum()),float(d.max()),float(d.mean()),unexpl,float(res.mean()),float(np.percentile(res,99.9))))
    if i%4==0: before.append(F8[i]); after.append(o8)
    if i%2==0:
        c0,c1,y0=faces[i]; cx=(c0+c1)//2; x0=int(np.clip(cx-110,0,W-220)); ys=max(y0-20,0)
        fbefore.append(F8[i][ys:ys+260,x0:x0+220]); fafter.append(o8[ys:ys+260,x0:x0+220])
    if i==20: cv2.imwrite(f"{OUT}/hyenas_perf_{shot}_lit_v2_ref_f0020.png",cv2.cvtColor(o8,cv2.COLOR_RGB2BGR))
    print("frame",i,"face max %.0f mean %.2f | detail unexplained by global colour matrix %.3f | hp resid mean %.4f p99.9 %.3f (lin*255)"%stats[-1][2:],flush=True)
for p in (p_hq,p_ph,p_gr,p_rgba,p_hal): p.stdin.close(); p.wait()
json.dump(stats,open(f"{WK}/{shot}_face_stats_v2.json","w"))
# strips
def lab(img,t):
    img=img.copy(); cv2.putText(img,t,(8,30),cv2.FONT_HERSHEY_SIMPLEX,0.9,(255,255,0),2); return img
sm=lambda a: cv2.resize(a,(270,480),interpolation=cv2.INTER_AREA)
row1=np.hstack([lab(sm(x),("BEFORE f0" if k==0 else f"f{4*k}")) for k,x in enumerate(before)]); row2=np.hstack([sm(x) for x in after])
cv2.imwrite(f"/workspace/hyenas_finish/strips/{shot}_v2_before_after_6fps.png",cv2.cvtColor(np.vstack([row1,lab(row2,"AFTER")]),cv2.COLOR_RGB2BGR))
up=lambda a: cv2.resize(a,(440,520),interpolation=cv2.INTER_NEAREST)
half=len(fbefore)//2+len(fbefore)%2
rows=[]
for part in (slice(0,half),slice(half,None)):
    rb=[lab(up(x),f"f{2*(k+part.start)}") for k,x in enumerate(fbefore[part])]; ra=[up(x) for x in fafter[part]]
    while len(rb)<half: rb.append(np.zeros_like(rb[0])); ra.append(np.zeros_like(rb[0]))
    rows+= [np.hstack(rb),np.hstack(ra),np.full((12,rb[0].shape[1]*half,3),255,np.uint8)]
cv2.imwrite(f"/workspace/hyenas_finish/strips/{shot}_v2_face_12fps_before_over_after.png",cv2.cvtColor(np.vstack(rows),cv2.COLOR_RGB2BGR))
s=np.array([x[2:] for x in stats]); print("FACE SUMMARY max|diff| %.0f  mean|diff| %.2f  unexplained-detail max %.3f mean %.3f"%(s[:,0].max(),s[:,1].mean(),s[:,2].max(),s[:,2].mean()))
