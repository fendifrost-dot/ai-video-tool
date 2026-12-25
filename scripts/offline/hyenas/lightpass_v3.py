# Port of originals/hyenas/grokbot_finish_v3_2026-11-14/lightpass_v3.py
# Maths unchanged. Locked numbers: method_settings/; per-shot values: --shot (see README.md).
# Hyenas light pass v3 (Grokbot). Grade/light only: global + matte-limited tone/colour curves,
# smooth light fields (key ramp, rims blurred on face), halation with face masked out.
# No sharpening, no generative, no warp, no interpolation. Frames/fps/timing identical to input.
# Modes: v1 = lightpass.py recipe (key .25, no night exposure); v2 = lightpass_v2full.py recipe (saved per-shot params);
#        v3 = v2 layer set (soft key .10, flare rim flicker, halation face-masked) + v1 brightness + set colour match.
import subprocess, numpy as np, cv2, json, os
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
from scipy.interpolate import PchipInterpolator
SH,_ARGS=settings.load("hyenas","lightpass_v3"); CFG=SH.method; FF=settings.ffmpeg()
shot=SH.free["shot"]; MODE=SH.free.get("mode","compare")   # "compare" (uses free_settings.frame) | "render"
W,H=1080,1920
DV=str(SH.out("out_dir")); OD=f"{DV}/{shot}"; os.makedirs(OD,exist_ok=True)
def load(p,fmt,c):
    raw=subprocess.run([FF,"-loglevel","error","-i",p,"-f","rawvideo","-pix_fmt",fmt,"-"],capture_output=True,check=True).stdout
    a=np.frombuffer(raw,np.uint8); return a.reshape(-1,H,W,c) if c>1 else a.reshape(-1,H,W)
F8=load(str(SH.path("in_final")),"rgb24",3)
P8=load(str(SH.path("in_plate")),"rgb24",3)
M8=load(str(SH.path("in_matte")),"gray",1)
N=len(F8); assert len(P8)==N==len(M8)
lin=lambda a: np.power(np.clip(a,0,None),2.2); enc=lambda a: np.power(np.clip(a,0,1),1/2.2)
LUM=np.array([0.2126,0.7152,0.0722],np.float32)
yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
faces=[]
for i in range(N):
    m=M8[i]>128; rows=np.where(m.any(1))[0]; y0=rows[0]
    cols=np.where(m[y0:y0+110].any(0))[0]
    faces.append((int(cols[0]),int(cols[-1]),int(y0)))
def face_mask(i,pad=0,feather=12):
    c0,c1,y0=faces[i]; cx=(c0+c1)/2; ax=(c1-c0)/2+25+pad; cy=y0+95; ay=125+pad
    e=(((xx-cx)/ax)**2+((yy-cy)/ay)**2<=1).astype(np.float32)
    return cv2.GaussianBlur(e,(0,0),feather)
flL,flR=[tuple(map(int,p)) for p in SH.free["flares_px"]]
def glow(P,x,y,r=60): w=P[:,y-r:y+r,max(x-r,0):x+r].astype(np.float32)/255; return (lin(w)*LUM).sum(3).mean((1,2))
gL,gR=glow(P8,*flL),glow(P8,*flR); fL,fR=gL/gL.mean(),gR/gR.mean()
fcol=lin(P8[:,flR[1]-80:flR[1]+80,flR[0]-80:flR[0]+80].reshape(-1,3).astype(np.float32)/255).mean(0); fcol=fcol/fcol.max()
# shot stats (same as v1/v2) + colour stats for v3
st=[]; col=[]
k15=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(61,61))
for i in range(0,N,4):
    m=M8[i]>200; ring=(cv2.dilate(m.astype(np.uint8),k15)>0)&~(M8[i]>20)
    F=lin(F8[i].astype(np.float32)/255); P=lin(P8[i].astype(np.float32)/255)
    lS=(F*LUM).sum(2)[m]; lP=(P*LUM).sum(2)[ring]
    satS=(F[m].max(1)-F[m].min(1)).mean()/max(lS.mean(),1e-4); satP=(P[ring].max(1)-P[ring].min(1)).mean()/max(lP.mean(),1e-4)
    st.append([np.percentile(lS,2),np.percentile(lS,50),np.percentile(lS,98),np.percentile(lP,2),np.percentile(lP,50),np.percentile(lP,98),satS,satP,*(P[ring].mean(0)/max(lP.mean(),1e-4))])
    col.append([*(F[m].mean(0)/max(lS.mean(),1e-4))])
st=np.median(np.array(st),0); cS=np.median(np.array(col),0)
bS,mS,hS,bP,mP,hP,satS,satP=st[:8]; amb=st[8:]
blk_target=bS+0.6*(bP-bS)
sat_gain=float(np.clip(1+0.6*(satP/satS-1),0.85,1.06))
tint=1+0.05*(amb/amb.mean()-1)
BASE=dict(CFG["base"],blk_target=float(blk_target),sat_gain=sat_gain,tint=tint.tolist())
V1=dict(BASE,key=CFG["key_v1"],tone=None)
v2j=json.load(open(SH.path("v2_params")))["params"]
V2=dict(BASE,key=CFG["key"],tone="v2",expo=v2j["expo"],blk_off=v2j["blk_off"],shoulder=v2j["shoulder"])
# ---- v3 colour correction (matte-limited, shot-constant): WB toward set ambient, sat toward set, black to set black
W_WB=CFG["w_wb"]; W_SAT=CFG["w_sat"]; W_WHITE=CFG["w_white"]
wb=(amb/cS)**W_WB; wb=wb/float(LUM@(wb*cS)/(LUM@cS))          # luminance-neutral for the subject's mean colour
sat3=float(np.clip((satP/satS)**W_SAT,1.0,1.35))
V3=dict(BASE,key=CFG["key"],tone="v3",wb=wb.tolist(),sat3=sat3,white_w=W_WHITE,toe=0.0,yb=float(np.log(max(bS,1e-6))),ym=float(np.log(mS*1.2)),yh=float(np.log(hS)+0.8*(np.log(hP)-np.log(hS))))
def grade(F,p):
    S=(F-bS)*((1-p["blk_target"])/(1-bS))+p["blk_target"]
    l=(S*LUM).sum(2,keepdims=True); S=l+(S-l)*p["sat_gain"]
    return np.clip(S*np.array(p["tint"],np.float32),0,None)
def tone3_build(p):
    # monotone luminance curve (PCHIP in log-log) through the subject's own black/mid/white (p2/p50/p98, linear)
    # to calibrated outputs yb/ym/yh (solved in display space against v1 brightness + set black/white levels)
    xb,xm,xh=np.log([max(bS,1e-6),mS,hS]); yb,ym,yh=p["yb"],p["ym"],p["yh"]
    sl_lo=(ym-yb)/(xm-xb); sl_hi=(yh-ym)/(xh-xm)
    return PchipInterpolator([xb-3,xb,xm,xh,xh+3],[yb-3*sl_lo,yb,ym,yh,yh+3*min(sl_hi,0.8)],extrapolate=True)
def tone3(F,p):
    S=F*np.array(p["wb"],np.float32)
    l=(S*LUM).sum(2,keepdims=True); S=l+(S-l)*p["sat3"]; S=np.clip(S,0,None)
    l0=(S*LUM).sum(2,keepdims=True); f=p["_tone"]
    l1=np.exp(f(np.log(np.maximum(l0,1e-7)))).astype(np.float32)
    l1=l1*l1/(l1+p["toe"])          # smooth black toe (set black level match)
    return S*(l1/np.maximum(l0,1e-7))
CACHE={}
def process(i,p,cache=False):
    F=lin(F8[i].astype(np.float32)/255); P=lin(P8[i].astype(np.float32)/255); M=M8[i].astype(np.float32)/255
    fm=face_mask(i); fmb=face_mask(i,pad=40,feather=30)
    if p["tone"]=="v3":
        S=tone3(F,p)
    else:
        S=grade(F,p)
        if p["tone"]=="v2":
            l0=(S*LUM).sum(2,keepdims=True)
            l1=np.maximum(l0-p["blk_off"],0)*p["expo"]; l1=l1/(1+l1/p["shoulder"])
            S=S*(l1/np.maximum(l0,1e-6))
    ys,xs=np.where(M>0.5); bx0,bx1,by0,by1=xs.min(),xs.max(),ys.min(),ys.max()
    ramp=0.6*np.clip(1-(xx-bx0)/(bx1-bx0),0,1)+0.4*np.clip(1-(yy-by0)/(by1-by0),0,1)
    K=1+p["key"]*cv2.GaussianBlur(ramp,(0,0),40)
    Kc=K[...,None]*np.array([0.98,1.0,1.04],np.float32); S=S*Kc
    d=5
    Msh_r=np.zeros_like(M); Msh_r[:,d:]=M[:,:-d]; Msh_l=np.zeros_like(M); Msh_l[:,:-d]=M[:,d:]; Mu=np.zeros_like(M); Mu[d:,:]=M[:-d,:]
    rimL=cv2.GaussianBlur(M*(1-Msh_r),(0,0),2); rimR=cv2.GaussianBlur(M*(1-Msh_l),(0,0),2); rimT=cv2.GaussianBlur(M*(1-Mu),(0,0),2)
    inner=np.clip(M-cv2.GaussianBlur(M,(0,0),10),0,1)*2
    hgt=lambda fy: 0.35+0.65*np.exp(-((yy-fy)/600)**2)
    aL=1+p["flick_amp"]*(fL[i]-1); aR=1+p["flick_amp"]*(fR[i]-1)
    rim=(rimL*hgt(flL[1])*aL+rimR*hgt(flR[1])*aR+0.35*rimT*(aL+aR)/2)[...,None]*fcol
    wide=(inner*(0.5*aL+0.5*aR))[...,None]*fcol
    sm=lambda a: cv2.GaussianBlur(a,(0,0),60)
    rim=rim*(1-fmb[...,None])+sm(rim)*fmb[...,None]; wide=wide*(1-fmb[...,None])+sm(wide)*fmb[...,None]
    S=S*(1+p["rim_mul"]*rim)+p["rim_add"]*rim+p["rim_wide"]*wide
    rg=(1+p["face_red"]*((aL+aR)/2)*fcol); S=S*rg
    bPl=cv2.GaussianBlur(P,(0,0),6)
    wm=(np.clip(M-cv2.GaussianBlur(M,(0,0),2.5),0,1)*2.0*(1-fmb))[...,None]*p["wrap"]
    S=S+wm*bPl
    lit=F*(1-M[...,None])+S*M[...,None]
    l=(lit*LUM).sum(2); br=np.clip(l-p["bloom_thr"],0,None)[...,None]*np.clip(lit/np.maximum(l[...,None],1e-4),0,3)
    hal=sum(a*cv2.GaussianBlur(br,(0,0),s) for s,a in p["bloom"])*np.array(p["bloom_col"],np.float32)
    hal=hal*(1-fmb[...,None])
    if cache: CACHE[i]=dict(F=F,M=M,A=Kc*(1+p["rim_mul"]*rim)*rg,B=(p["rim_add"]*rim+p["rim_wide"]*wide)*rg+wm*bPl,hal=hal)
    return F,lit,hal,lit+hal,M,fm
def fast_final(i,p):   # calibration only: same maths as process() with light fields cached; halation held from the cache frame
    c=CACHE[i]; S=tone3(c["F"],p)*c["A"]+c["B"]; return c["F"]*(1-c["M"][...,None])+S*c["M"][...,None]+c["hal"]
def u16(a): return (np.clip(enc(a),0,1)*65535+0.5).astype(np.uint16)
def u8(a): return (np.clip(enc(a),0,1)*255+0.5).astype(np.uint8)
K81=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(81,81))
def regions(i):
    m=M8[i]>230; ring=(cv2.dilate((M8[i]>10).astype(np.uint8),K81)>0)&(M8[i]<10); return m,ring
def meas(frames_o8,idx):
    su=[];rg=[];cs=[];cr=[]
    for o8,i in zip(frames_o8,idx):
        m,ring=regions(i); Y=o8.astype(np.float32)@LUM; su.append(Y[m]); rg.append(Y[ring]); cs.append(o8[m].astype(np.float32)); cr.append(o8[ring].astype(np.float32))
    su=np.concatenate(su); rg=np.concatenate(rg); cs=np.concatenate(cs); cr=np.concatenate(cr)
    q=lambda v: dict(median=round(float(np.median(v)),1),p95=round(float(np.percentile(v,95)),1),black_p2=round(float(np.percentile(v,2)),1),mean=round(float(v.mean()),1))
    def chroma(c): mu=c.mean(0); return dict(mean_rgb=[round(float(x),1) for x in mu],rgb_over_luma=[round(float(x),3) for x in mu/max(float(mu@LUM),1e-3)],sat=round(float((c.max(1)-c.min(1)).mean()/max(float((c@LUM).mean()),1e-3)),3))
    return dict(subject=dict(q(su),**chroma(cs)),ring=dict(q(rg),**chroma(cr)))
SI=list(range(0,N,max(1,N//8)))
def stats_for(p): return meas([u8(process(i,p)[3]) for i in SI],SI)
V1m=stats_for(V1); target=V1m["subject"]["median"]; tgt_blk=V1m["ring"]["black_p2"]
V3["_tone"]=tone3_build(V3)
for i in SI: process(i,V3,cache=True)
def fstats(): return meas([u8(fast_final(i,V3)) for i in SI],SI)
tgt_p95=round((V1m["subject"]["p95"]+V1m["ring"]["p95"])/2,1); tgt_blk=round(tgt_blk+1.0,1)
hist=[]
for it in range(12):
    V3["_tone"]=tone3_build(V3); r=fstats()["subject"]; hist.append((it,V3["yb"],V3["ym"],V3["yh"],r["black_p2"],r["median"],r["p95"]))
    if abs(r["median"]-target)<0.3 and abs(r["p95"]-tgt_p95)<1.0 and abs(r["black_p2"]-tgt_blk)<0.6: break
    st_=lambda t,m: float(np.clip(2.2*np.log(t/max(m,0.5)),-0.8,0.8))
    V3["ym"]+=st_(target,r["median"]); V3["yh"]+=st_(tgt_p95,r["p95"]); V3["yb"]+=0.7*st_(tgt_blk,r["black_p2"])
    V3["yb"]=min(V3["yb"],V3["ym"]-0.7); V3["yh"]=max(V3["yh"],V3["ym"]+0.7)
V3["_tone"]=tone3_build(V3); e=float(np.exp(V3["ym"])/mS)
V3m=stats_for(V3)
V2m=stats_for(V2) if MODE!="render" else None
print("calib mid gain %.3f | median v1 %.1f -> v3 %.1f | p95 tgt %.1f -> %.1f | black tgt %.1f -> %.1f"%(e,target,V3m["subject"]["median"],tgt_p95,V3m["subject"]["p95"],tgt_blk,V3m["subject"]["black_p2"]),flush=True)
V3["calibration"]=dict(target="display luma on sampled frames: subject median == v1 subject median; subject p95 == midway v1 p95 / set ring p95; subject black p2 == set ring p2 + 1",v1_median_target=target,p95_target=tgt_p95,black_target=tgt_blk,history=hist,mid_gain=e)
V3["colour_stats_linear"]=dict(subject_rgb_over_luma=cS.tolist(),set_ring_rgb_over_luma=amb.tolist(),subj_sat=float(satS),set_sat=float(satP),
    subj_b_m_h=[float(bS),float(mS),float(hS)],set_b_m_h=[float(bP),float(mP),float(hP)],W_WB=W_WB,W_SAT=W_SAT,W_WHITE=W_WHITE)
def dumpp(p): return {k:v for k,v in p.items() if not k.startswith("_")}
lab=lambda img,t,s=1.2: cv2.putText(img.copy(),t,(14,50),cv2.FONT_HERSHEY_SIMPLEX,s,(255,255,0),3)
if MODE=="compare":
    i=int(SH.free["frame"])
    ims=[u8(process(i,p)[3]) for p in (V1,V2,V3)]
    cv2.imwrite(f"{DV}/compare_v1_v2_v3_{shot}.png",cv2.cvtColor(np.hstack([lab(x,f"{t}  {shot} f{i}") for x,t in zip(ims,("v1","v2","v3"))]),cv2.COLOR_RGB2BGR))
    json.dump(dict(shot=shot,frame=i,measure_note="display 8-bit; subject=matte>230, ring=81px dilation outside matte (<10); 10 sampled frames",
                   v1=V1m,v2=V2m,v3=V3m,v3_params=dumpp(V3)),open(f"{DV}/compare_v1_v2_v3_{shot}.json","w"),indent=1)
    print(json.dumps(dict(v1=V1m,v2=V2m,v3=V3m)))
    sys.exit(0)
# ---- render
P_=V3
base=f"{OD}/hyenas_perf_{shot}_lit_v3"
def pipe(args): return subprocess.Popen([FF,"-loglevel","error","-n"]+args,stdin=subprocess.PIPE)
raw16=["-f","rawvideo","-pix_fmt","rgb48le","-s",f"{W}x{H}","-r",str(CFG["fps"]),"-i","-"]
p_hq=pipe(raw16+["-c:v","prores_ks","-profile:v","3","-pix_fmt","yuv422p10le","-vendor","apl0",f"{base}_final_prores422hq.mov"])
p_ph=pipe(["-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(CFG["fps"]),"-i","-","-c:v","libx264","-preset","slow","-crf","14","-pix_fmt","yuv420p","-movflags","+faststart",f"{base}_final_phone.mp4"])
p_rgba=pipe(["-f","rawvideo","-pix_fmt","rgba64le","-s",f"{W}x{H}","-r",str(CFG["fps"]),"-i","-","-c:v","prores_ks","-profile:v","4","-pix_fmt","yuva444p10le","-alpha_bits","16","-vendor","apl0",f"{base}_subject_rgba_prores4444.mov"])
p_hal=pipe(raw16+["-c:v","prores_ks","-profile:v","3","-pix_fmt","yuv422p10le","-vendor","apl0",f"{base}_halation_add_prores422hq.mov"])
stats=[]; before=[]; after=[]; fbefore=[]; fafter=[]; allo=[]; alli=[]
for i in range(N):
    F,lit,hal,final,M,fm=process(i,P_)
    o8=u8(final)
    p_hq.stdin.write(u16(final).tobytes()); p_ph.stdin.write(o8.tobytes())
    p_rgba.stdin.write(np.dstack([u16(lit),(M*65535+0.5).astype(np.uint16)]).tobytes())
    p_hal.stdin.write(u16(hal).tobytes())
    core=(fm>0.95)&(M>0.98)
    a=F8[i].astype(np.float32); b=o8.astype(np.float32); d=np.abs(b-a)[core]
    al=lin(a/255); bl=lin(b/255)
    hpA=(al-cv2.GaussianBlur(al,(0,0),2))[core]; hpB=(bl-cv2.GaussianBlur(bl,(0,0),2))[core]
    Am,_,_,_=np.linalg.lstsq(hpA,hpB,rcond=None); r=hpB-hpA@Am
    unexpl=float(np.sqrt((r**2).sum()/max((hpB**2).sum(),1e-12))); res=np.abs(r)*255
    stats.append((i,int(core.sum()),float(d.max()),float(d.mean()),unexpl,float(res.mean()),float(np.percentile(res,99.9))))
    if i%3==0: allo.append(o8); alli.append(i)
    if i%4==0: before.append(F8[i]); after.append(o8)
    if i%2==0:
        c0,c1,y0=faces[i]; cx=(c0+c1)//2; x0=int(np.clip(cx-110,0,W-220)); ys=max(y0-20,0)
        fbefore.append(F8[i][ys:ys+260,x0:x0+220]); fafter.append(o8[ys:ys+260,x0:x0+220])
    if i==20: cv2.imwrite(f"{base}_ref_f0020.png",cv2.cvtColor(o8,cv2.COLOR_RGB2BGR))
    print("frame",i,"face max %.0f mean %.2f unexpl %.3f"%(stats[-1][2],stats[-1][3],stats[-1][4]),flush=True)
for p in (p_hq,p_ph,p_rgba,p_hal): p.stdin.close(); p.wait()
for k in ("plate","matte"):
    subprocess.run([FF,"-loglevel","error","-n","-i",str(SH.path(f"in_{k}")),"-c:v","prores_ks","-profile:v","3","-pix_fmt","yuv422p10le","-vendor","apl0",f"{base}_{k}_prores422hq.mov"],check=True)
s=np.array([x[2:] for x in stats])
full=meas(allo,alli)
json.dump(dict(shot=shot,frames=N,summary=dict(face_max_abs_diff=float(s[:,0].max()),face_mean_abs_diff=float(s[:,1].mean()),unexplained_detail_max=float(s[:,2].max()),unexplained_detail_mean=float(s[:,2].mean()),
   note="8-bit out vs 8-bit in inside core face mask; 'unexplained detail' = face high-pass not explained by one global 3x3 colour matrix (tone/colour-only changes stay low)"),
   per_frame=[dict(zip(("frame","core_px","max_abs","mean_abs","unexpl","hp_resid_mean","hp_resid_p999"),x)) for x in stats]),open(f"{OD}/{shot}_face_stats_v3.json","w"),indent=1)
json.dump(dict(params=dumpp(P_),measure_every3rd_frame=full,measure_v1_sampled=V1m,flickerL=fL.tolist(),flickerR=fR.tolist(),flare_col=fcol.tolist(),faces=faces),open(f"{OD}/{shot}_lightpass_v3_params.json","w"),indent=1)
sm_=lambda a: cv2.resize(a,(270,480),interpolation=cv2.INTER_AREA)
lb=lambda img,t: cv2.putText(img.copy(),t,(8,30),cv2.FONT_HERSHEY_SIMPLEX,0.9,(255,255,0),2)
row1=np.hstack([lb(sm_(x),("BEFORE f0" if k==0 else f"f{4*k}")) for k,x in enumerate(before)]); row2=np.hstack([sm_(x) for x in after])
cv2.imwrite(f"{OD}/{shot}_v3_before_after_6fps.png",cv2.cvtColor(np.vstack([row1,lb(row2,"AFTER v3")]),cv2.COLOR_RGB2BGR))
up=lambda a: cv2.resize(a,(440,520),interpolation=cv2.INTER_NEAREST)
half=len(fbefore)//2+len(fbefore)%2; rows=[]
for part in (slice(0,half),slice(half,None)):
    rb=[lb(up(x),f"f{2*(k+part.start)}") for k,x in enumerate(fbefore[part])]; ra=[up(x) for x in fafter[part]]
    while len(rb)<half: rb.append(np.zeros_like(rb[0])); ra.append(np.zeros_like(rb[0]))
    rows+=[np.hstack(rb),np.hstack(ra),np.full((12,rb[0].shape[1]*half,3),255,np.uint8)]
cv2.imwrite(f"{OD}/{shot}_v3_face_12fps_before_over_after.png",cv2.cvtColor(np.vstack(rows),cv2.COLOR_RGB2BGR))
print("FACE SUMMARY max|diff| %.0f mean|diff| %.2f unexpl max %.3f mean %.3f"%(s[:,0].max(),s[:,1].mean(),s[:,2].max(),s[:,2].mean()))
print("MEASURE",json.dumps(full))
