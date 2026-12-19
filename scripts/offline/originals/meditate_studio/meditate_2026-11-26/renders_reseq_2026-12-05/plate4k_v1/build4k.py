#!/usr/bin/env python3
"""Meditate reseq preview, 4K-first 'performer untouched' rebuild (6 Dec 2026). $0, no generation, no AI on him.
Same pieces, cuts, frame counts and move timing/shape as fix v2 (bundle/plan.json + fix v2 geometry, x3).
Built 6547 slots: his native 4K camera pixels (take_pillow) -> ONE Lanczos warp per frame to 2160x3840; approved v3b grade as ONE global
3x4 fit (same as fix v2 / E4 option A); full-size matte (no choke); light wrap only in the soft edge band; no grain; no relight, skin ops or card.
Set = approved Blender set comp (_terrace_d1, 4K) framed by the same push window (Lanczos). Raw 6547/6548/6549/6550: native 4K, one Lanczos
scale+crop, ungraded (as fix v2). Plates: same motion blur/plate match/shake as fix v2, upscaled with Lanczos (no AI: see report).
Segments: ProRes 422 HQ 10-bit (one generation). No grain pass."""
import json, subprocess, os, sys, numpy as np, cv2
R='/Users/workhard/avt_work/meditate_2026-11-26'; W=R+'/renders_reseq_2026-12-05'; X=W+'/plate4k_v1'; S=X+'/seg4k'
pl=json.load(open(W+'/bundle/plan.json')); P=pl['pieces']; FX=json.load(open(W+'/fix_v2/build_report.json'))
FACE=FX['faces']; PL=FX['plates']
ONLY=set(sys.argv[1].split(',')) if len(sys.argv)>1 and sys.argv[1]!='all' else None
KIND=sys.argv[2] if len(sys.argv)>2 else 'any'   # built | other | any
ENC=['-an','-c:v','prores_ks','-profile:v','3','-vendor','apl0','-pix_fmt','yuv422p10le','-r','24','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-video_track_timescale','24000']
def run(c):
    r=subprocess.run(c,capture_output=True,text=True)
    if r.returncode: print('FAIL',' '.join(c)[:300],r.stderr[-800:],flush=True); sys.exit(1)
def nfr(f): return int(subprocess.run(['ffprobe','-v','error','-count_packets','-select_streams','v:0','-show_entries','stream=nb_read_packets','-of','csv=p=0',f],capture_output=True,text=True).stdout.strip())
NEWZ={'B1':1.25,'B3':1.40,'C3':1.70,'C5':1.76,'C6':1.82,'C7':1.88,'C9':1.94,'C13':2.20,'C18':2.05,'C19':2.10,'D3':2.20,'E1':2.20,'E4':2.20,'E8':2.20,'E12':2.20}
REP=[]
def built(q):
    s=q['slot']; C=f'{R}/rap/{s}'; N=q['n']; k=q['k']; f=NEWZ[s]/q['zr']
    zs,zr,ze=[min(2.2,v*f) for v in (q['zs'],q['zr'],q['ze'])]; A,D=q['A'],q['D']   # identical to fix v2 (the cut as approved)
    Z=lambda n: (zs+(zr-zs)*(1-(1-n/A)**3)) if (A and n<A) else zr+(ze-zr)*((n-A) if A else n)/max(1,N-A)
    E=lambda n: (1-min(n/A,1))**3 if A else 0.0
    dec=subprocess.Popen(['ffmpeg','-v','error','-ss',f'{max(0,(k-0.25)/24):.5f}','-i',f'{C}/{s}_terrace_d1.mp4','-frames:v',str(N),'-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE)
    out=f"{S}/seg_{q['id']}.mov"
    enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb48le','-s','2160x3840','-r','24','-i','-']+ENC+[out],stdin=subprocess.PIPE)
    warp=None; fit=None; Dr=[]; Do=[]; prev_r=prev_o=None; ccs=[]; scs=[]
    for j in range(k+1,k+N+1):
        bg=np.frombuffer(dec.stdout.read(2160*3840*3),np.uint8).reshape(3840,2160,3)
        ri=cv2.imread(f'{C}/take_pillow/f_{j:04d}.png',-1); raw=ri[:,:,:3].astype(np.float32)/(65535. if ri.dtype==np.uint16 else 255.)
        ar=cv2.imread(f'{C}/alpha_pillow/f_{j:04d}.png',-1).astype(np.float32)/255.
        af=cv2.imread(f'{C}/fg4k_d1/f_{j:04d}.png',-1)[:,:,3].astype(np.float32)/65535.
        sc4=0.25; a0=cv2.resize(ar,None,fx=sc4,fy=sc4,interpolation=cv2.INTER_AREA); a1=cv2.resize(af,None,fx=sc4,fy=sc4,interpolation=cv2.INTER_AREA)
        if warp is None: warp=np.array([[1/0.9,0,-30.4/0.9*sc4],[0,1/0.9,-326/0.9*sc4]],np.float32)
        cc,warp=cv2.findTransformECC(a1,a0,warp,cv2.MOTION_AFFINE,(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,200,1e-6),None,5); ccs.append(cc)
        W_=warp.copy(); W_[:,2]/=sc4; M=cv2.invertAffineTransform(W_)
        if fit is None:   # approved grade: same global fits as fix v2 (frame 1 of the piece vs graded_d1)
            g7=cv2.imread(f'{C}/graded_d1/f_{j:04d}.png').astype(np.float32)/255.
            M7p=(np.diag([1/3,1/3,1])@np.vstack([M,[0,0,1]])@np.diag([3,3,1]))[:2]
            pre=cv2.resize(raw,None,fx=1/3,fy=1/3,interpolation=cv2.INTER_AREA); apre=cv2.resize(ar,None,fx=1/3,fy=1/3,interpolation=cv2.INTER_AREA)
            rw=cv2.warpAffine(pre,M7p,(720,1280)); aw=cv2.warpAffine(apre,M7p,(720,1280))
            m=cv2.erode((aw>0.98).astype(np.uint8),np.ones((5,5)))>0; Xh=np.c_[rw[m],np.ones(m.sum())]
            fit,_,_,_=np.linalg.lstsq(Xh,g7[m],rcond=None)
            b7=cv2.resize(bg,(720,1280),interpolation=cv2.INTER_AREA).astype(np.float32)/255.; mb=cv2.dilate((aw>0.02).astype(np.uint8),np.ones((15,15)))==0
            Xb=np.c_[b7[mb],np.ones(mb.sum())]; fitb,_,_,_=np.linalg.lstsq(Xb[::3],g7[mb][::3],rcond=None)
        n=j-k-1; z=Z(n); cw,ch=2160/z,3840/z
        x0=float(np.clip(0.46*2160-0.5*cw+D*E(n)*cw/720,0,2160-cw)); y0=float(np.clip(0.577*3840-0.36*ch,0,3840-ch)); kk=2160/cw
        Sc=np.array([[kk,0,-x0*kk],[0,kk,-y0*kk],[0,0,1]])                       # set 4K -> out 4K (x3 of fix v2)
        ob=cv2.warpAffine(bg,Sc[:2],(2160,3840),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_REPLICATE).astype(np.float32)/255.
        ob=np.clip(np.c_[ob.reshape(-1,3),np.ones(2160*3840)]@fitb,0,1).reshape(3840,2160,3)
        Mf=Sc@np.vstack([M,[0,0,1]]); sc=float(np.sqrt(abs(np.linalg.det(Mf[:2,:2])))); scs.append(sc)
        if sc<0.8:
            pre=sc/0.9; rp=cv2.resize(raw,None,fx=pre,fy=pre,interpolation=cv2.INTER_AREA); apr=cv2.resize(ar,None,fx=pre,fy=pre,interpolation=cv2.INTER_AREA); Mp=Mf@np.diag([1/pre,1/pre,1])
        else: rp,apr,Mp=raw,ar,Mf
        him=cv2.warpAffine(rp,Mp[:2],(2160,3840),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_REPLICATE)
        ah=np.clip(cv2.warpAffine(apr,Mp[:2],(2160,3840),flags=cv2.INTER_LINEAR),0,1)[...,None]
        him=np.clip(np.c_[him.reshape(-1,3),np.ones(2160*3840)]@fit,0,1).reshape(3840,2160,3)
        o=him*ah+ob*(1-ah)
        eb=np.clip(4*ah*(1-ah),0,1); wrap=cv2.GaussianBlur(ob,(0,0),12)
        o=np.clip(o+0.15*eb*(np.maximum(wrap,o)-o),0,1)
        enc.stdin.write(cv2.cvtColor((o*65535+0.5).astype(np.uint16),cv2.COLOR_BGR2RGB).tobytes())
        bx,by,bw,bh=FACE[s]; mr=raw[by+int(bh*.6):by+bh,bx+int(bw*.2):bx+int(bw*.8)].mean(2)
        pts=np.array([[bx+bw*.2,by+bh*.6,1],[bx+bw*.8,by+bh,1]])@Mf.T; (u0,v0),(u1,v1)=pts[0,:2],pts[1,:2]
        mo=cv2.cvtColor(o.astype(np.float32),cv2.COLOR_BGR2GRAY)[int(v0):int(v1)+1,int(u0):int(u1)+1]
        mo=cv2.resize(mo,(48,24),interpolation=cv2.INTER_AREA); mr=cv2.resize(mr,(48,24),interpolation=cv2.INTER_AREA)
        if prev_r is not None: Dr.append(float(np.abs(mr-prev_r).mean())); Do.append(float(np.abs(mo-prev_o).mean()))
        prev_r,prev_o=mr,mo
        np.save(f"{X}/geom/M_{q['id']}_{n:03d}.npy",Mf)
    enc.stdin.close(); enc.wait(); dec.stdout.close(); dec.wait()
    a=np.array(Dr); b=np.array(Do); best=None
    for lag in range(-2,3):
        x=a[max(0,lag):len(a)+min(0,lag)]; y=b[max(0,-lag):len(b)+min(0,-lag)]
        c=float(np.corrcoef(x,y)[0,1]) if len(x)>4 and x.std()>0 and y.std()>0 else float('nan')
        if best is None or (c==c and c>best[1]): best=(lag,c)
    r=dict(id=q['id'],slot=s,frames=N,zoom=[round(zs,3),round(zr,3),round(ze,3)],ecc_min=round(min(ccs),4),mouth_best_lag=best[0],mouth_corr=round(best[1],3),his_scale_4k=[round(min(scs),3),round(max(scs),3)])
    REP.append(r); print(json.dumps(r),flush=True)
    assert nfr(out)==N
SHAKE="crop=2160:3840:x='(in_w-2160)/2+15*sin(2*PI*t*0.73+0.4)+7.5*sin(2*PI*t*1.9+1.3)+3.6*sin(2*PI*t*4.1)':y='(in_h-3840)/2+12*sin(2*PI*t*0.61+2.1)+6*sin(2*PI*t*2.3+0.2)+3*sin(2*PI*t*3.7+1)'"
pad='fps=24,tpad=stop_mode=clone:stop_duration=3'
os.makedirs(X+'/geom',exist_ok=True)
for q in P:
    if ONLY and q['id'] not in ONLY: continue
    isb=(q['t']=='cam' and q['cam']=='built')
    if (KIND=='built' and not isb) or (KIND=='other' and isb): continue
    out=f"{S}/seg_{q['id']}.mov"; N=q['n']
    if os.path.exists(out) and nfr(out)==N and not isb: print(q['id'],'exists'); continue
    if isb: built(q); continue
    if q['t']=='cam':
        zs,zr,ze,A=q['zs'],q['zr'],q['ze'],q['A']; f='(t*24)'
        Zx=f"if(lt({f},{A}),{zs}+({zr}-{zs})*(1-pow(1-{f}/{A},3)),{zr}+({ze}-{zr})*({f}-{A})/{max(1,N-A)})" if A else f"{zr}+({ze}-{zr})*{f}/{N}"
        Xx=f"clip({q['fx']}*in_w-{q['hx']}*2160+3*({q['D']})*pow(1-min({f}/{max(A,1)},1),3),0,in_w-2160)"; Yx=f"clip({q['fy']}*in_h-0.36*3840,0,in_h-3840)"
        vf=f"scale=w='2*trunc(1080*({Zx})+0.5)':h='2*trunc(1920*({Zx})+0.5)':eval=frame:flags=lanczos+accurate_rnd+full_chroma_int,crop=2160:3840:x='{Xx}':y='{Yx}',setsar=1,{pad}"
        run(['ffmpeg','-v','error','-y','-ss',f"{q['ss']:.5f}",'-i',q['src'],'-vf',vf,'-frames:v',str(N)]+ENC+[out])
    elif q['t']=='locked' or (q['t']=='clip' and 'G3_' in q['src']):
        run(['ffmpeg','-v','error','-y','-ss',f"{q.get('ss',0):.5f}",'-i',q['src'],'-vf',f'scale=2160:3840:flags=lanczos+accurate_rnd,setsar=1,{pad}','-frames:v',str(N)]+ENC+[out])
    elif q['t']=='clip':
        p=PL[q['src']]
        vf=(f"setsar=1,fps=24,minterpolate=fps=96:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,tmix=frames=2,fps=24,"
            f"eq=contrast={p['contrast']}:saturation={p['saturation']}:brightness={p['brightness']},scale=2256:4008:flags=lanczos+accurate_rnd,{SHAKE},setsar=1,tpad=stop_mode=clone:stop_duration=3")
        run(['ffmpeg','-v','error','-y','-ss',f"{q['ss']:.5f}",'-i',q['src'],'-vf',vf,'-frames:v',str(N)]+ENC+[out])
    else:
        run(['ffmpeg','-v','error','-y','-loop','1','-r','24','-i',f"{W}/bundle/png/card_{q['id']}.png",'-vf','scale=2160:3840:flags=lanczos,setsar=1','-frames:v',str(N)]+ENC+[out])
    assert nfr(out)==N,(q['id'],nfr(out),N); print(q['id'],q['slot'],q['t'],'ok',flush=True)
if KIND in ('other','any') and not ONLY:
    end=f'{S}/seg_end.mov'
    if not (os.path.exists(end) and nfr(end)==531): run(['ffmpeg','-v','error','-y','-i',pl['ending'],'-vf','scale=2160:3840:flags=lanczos+accurate_rnd,setsar=1,fps=24','-frames:v','531']+ENC+[end])
    print('end ok',flush=True)
if REP: json.dump(REP,open(f"{X}/built_report_{os.getpid()}.json",'w'),indent=1)
print('DONE',KIND,flush=True)
