#!/usr/bin/env python3
"""Meditate reseq preview, free fixes v2 (5 Dec 2026). One pass. $0, no generation.
Same order, cut points, move timing/shape as the approved reseq (bundle/plan.json).
 1) 6547 terrace pieces rebuilt from his native 4K take (take_pillow = the same frames as the built shot), ONE Lanczos resample to 720p,
    placement solved per frame from the mattes (ECC), approved v3b grade as global 3x4 colour fits (him, scene) to graded_d1; the set =
    the existing Blender set comp (_terrace_d1) whose old him sits exactly under the new him; no Beeble relight in his pixels.
 2) framing tighter (ladder, cap 2.2x of the comp frame), move timing/shape kept.  3) raw 6548/6549/6550 pieces unchanged, labelled.
 5) generated plates G5 / P_pickup / H_crane only: 180-degree shutter motion blur (minterpolate x4 + 2-frame mix), contrast/saturation
    matched to the G5+H1 reference, subtle handheld shake. G3 storming slots untouched (Claude regenerates them).
 Grain: one global pass at the end on everything except the locked B6, C1 and v4 ending. Labels go on after the grain."""
import json, subprocess, os, sys, numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
R='/Users/workhard/avt_work/meditate_2026-11-26'; W=R+'/renders_reseq_2026-12-05'; X=W+'/fix_v2'; S=X+'/seg'; LB=X+'/lab'
pl=json.load(open(W+'/bundle/plan.json')); P=pl['pieces']
ENC=['-an','-c:v','libx264','-preset','fast','-crf','16','-pix_fmt','yuv420p','-r','24','-g','48','-video_track_timescale','24000']
def run(c):
    r=subprocess.run(c,capture_output=True,text=True)
    if r.returncode: print('FAIL',' '.join(c)[:300],r.stderr[-600:]); sys.exit(1)
def nfr(f): return int(subprocess.run(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=nb_read_frames','-of','csv=p=0',f],capture_output=True,text=True).stdout.strip())
NEWZ={'B1':1.25,'B3':1.40,'C3':1.70,'C5':1.76,'C6':1.82,'C7':1.88,'C9':1.94,'C13':2.20,'C18':2.05,'C19':2.10,'D3':2.20,'E1':2.20,'E4':2.20,'E8':2.20,'E12':2.20}
REP={'built':[]}; mouth=[]
# ---------- 1+2: rebuilt 6547 terrace pieces
def built(q):
    s=q['slot']; C=f'{R}/rap/{s}'; N=q['n']; k=q['k']; f=NEWZ[s]/q['zr']
    zs,zr,ze=[min(2.2,v*f) for v in (q['zs'],q['zr'],q['ze'])]; A,D=q['A'],q['D']
    Z=lambda n: (zs+(zr-zs)*(1-(1-n/A)**3)) if (A and n<A) else zr+(ze-zr)*((n-A) if A else n)/max(1,N-A)
    E=lambda n: (1-min(n/A,1))**3 if A else 0.0
    dec=subprocess.Popen(['ffmpeg','-v','error','-ss',f'{max(0,(k-0.25)/24):.5f}','-i',f'{C}/{s}_terrace_d1.mp4','-frames:v',str(N),'-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE)
    out=f"{S}/seg_{q['id']}.mp4"
    enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','720x1280','-r','24','-i','-']+ENC+[out],stdin=subprocess.PIPE)
    warp=None; fit=None; Dr=[]; Do=[]; prev_r=prev_o=None; ccs=[]
    for j in range(k+1,k+N+1):
        bg=np.frombuffer(dec.stdout.read(2160*3840*3),np.uint8).reshape(3840,2160,3)
        ri=cv2.imread(f'{C}/take_pillow/f_{j:04d}.png',-1); raw=ri[:,:,:3].astype(np.float32)/(65535. if ri.dtype==np.uint16 else 255.)
        ar=cv2.imread(f'{C}/alpha_pillow/f_{j:04d}.png',-1).astype(np.float32)/255.
        af=cv2.imread(f'{C}/fg4k_d1/f_{j:04d}.png',-1)[:,:,3].astype(np.float32)/65535.
        sc4=0.25; a0=cv2.resize(ar,None,fx=sc4,fy=sc4,interpolation=cv2.INTER_AREA); a1=cv2.resize(af,None,fx=sc4,fy=sc4,interpolation=cv2.INTER_AREA)
        if warp is None: warp=np.array([[1/0.9,0,-30.4/0.9*sc4],[0,1/0.9,-326/0.9*sc4]],np.float32)
        cc,warp=cv2.findTransformECC(a1,a0,warp,cv2.MOTION_AFFINE,(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,200,1e-6),None,5); ccs.append(cc)
        W_=warp.copy(); W_[:,2]/=sc4; M=cv2.invertAffineTransform(W_)
        if fit is None:
            g7=cv2.imread(f'{C}/graded_d1/f_{j:04d}.png').astype(np.float32)/255.
            M7p=(np.diag([1/3,1/3,1])@np.vstack([M,[0,0,1]])@np.diag([3,3,1]))[:2]
            pre=cv2.resize(raw,None,fx=1/3,fy=1/3,interpolation=cv2.INTER_AREA); apre=cv2.resize(ar,None,fx=1/3,fy=1/3,interpolation=cv2.INTER_AREA)
            rw=cv2.warpAffine(pre,M7p,(720,1280)); aw=cv2.warpAffine(apre,M7p,(720,1280))
            m=cv2.erode((aw>0.98).astype(np.uint8),np.ones((5,5)))>0; Xh=np.c_[rw[m],np.ones(m.sum())]
            fit,_,_,_=np.linalg.lstsq(Xh,g7[m],rcond=None); res=float(np.abs(Xh@fit-g7[m]).mean()*255)
            b7=cv2.resize(bg,(720,1280),interpolation=cv2.INTER_AREA).astype(np.float32)/255.; mb=cv2.dilate((aw>0.02).astype(np.uint8),np.ones((15,15)))==0
            Xb=np.c_[b7[mb],np.ones(mb.sum())]; fitb,_,_,_=np.linalg.lstsq(Xb[::3],g7[mb][::3],rcond=None); resb=float(np.abs(Xb@fitb-g7[mb]).mean()*255)
            # his face box in the raw take (for the mouth check): mouth = lower 40% of the face; face found once on frame 1
            fb=REP.setdefault('faces',{}).get(s)
        n=j-k-1; z=Z(n); cw,ch=2160/z,3840/z
        x0=float(np.clip(0.46*2160-0.5*cw+D*E(n)*cw/720,0,2160-cw)); y0=float(np.clip(0.577*3840-0.36*ch,0,3840-ch)); kk=720/cw
        Sc=np.array([[kk,0,-x0*kk],[0,kk,-y0*kk],[0,0,1]])
        ob=cv2.warpAffine(cv2.GaussianBlur(bg,(0,0),0.25/kk) if kk<0.8 else bg,Sc[:2],(720,1280),flags=cv2.INTER_LINEAR).astype(np.float32)/255.
        ob=np.clip(np.c_[ob.reshape(-1,3),np.ones(720*1280)]@fitb,0,1).reshape(1280,720,3)
        Mf=Sc@np.vstack([M,[0,0,1]]); sc=float(np.sqrt(abs(np.linalg.det(Mf[:2,:2]))))
        pre=sc/0.9 if sc<0.8 else 1.0
        rp=cv2.resize(raw,None,fx=pre,fy=pre,interpolation=cv2.INTER_AREA) if pre<1 else raw; apr=cv2.resize(ar,None,fx=pre,fy=pre,interpolation=cv2.INTER_AREA) if pre<1 else ar
        Mp=Mf@np.diag([1/pre,1/pre,1])
        him=cv2.warpAffine(rp,Mp[:2],(720,1280),flags=cv2.INTER_LANCZOS4); ah=cv2.warpAffine(apr,Mp[:2],(720,1280))[...,None]
        him=np.clip(np.c_[him.reshape(-1,3),np.ones(720*1280)]@fit,0,1).reshape(1280,720,3)
        o=(np.clip(him*ah+ob*(1-ah),0,1)*255+0.5).astype(np.uint8); enc.stdin.write(o.tobytes())
        # mouth signal: raw mouth box vs the same box mapped through Mf in the output
        bx,by,bw,bh=FACE[s]; mr=raw[by+int(bh*.6):by+bh,bx+int(bw*.2):bx+int(bw*.8)].mean(2)
        pts=np.array([[bx+bw*.2,by+bh*.6,1],[bx+bw*.8,by+bh,1]])@Mf.T; (u0,v0),(u1,v1)=pts[0,:2],pts[1,:2]
        mo=cv2.cvtColor(o,cv2.COLOR_BGR2GRAY)[int(v0):int(v1)+1,int(u0):int(u1)+1].astype(np.float32)/255.
        mo=cv2.resize(mo,(48,24),interpolation=cv2.INTER_AREA); mr=cv2.resize(mr,(48,24),interpolation=cv2.INTER_AREA)
        if prev_r is not None: Dr.append(float(np.abs(mr-prev_r).mean())); Do.append(float(np.abs(mo-prev_o).mean()))
        prev_r,prev_o=mr,mo
        if n==N//2: cv2.imwrite(f"{X}/mid_{q['id']}_{s}.jpg",o)
    enc.stdin.close(); enc.wait(); dec.stdout.close(); dec.wait()
    a=np.array(Dr); b=np.array(Do); best=None
    for lag in range(-2,3):
        x=a[max(0,lag):len(a)+min(0,lag)]; y=b[max(0,-lag):len(b)+min(0,-lag)]
        c=float(np.corrcoef(x,y)[0,1]) if len(x)>4 and x.std()>0 and y.std()>0 else float('nan')
        if best is None or (c==c and c>best[1]): best=(lag,c)
    r=dict(id=q['id'],slot=s,frames=N,zoom=[round(zs,3),round(zr,3),round(ze,3)],was=[q['zs'],q['zr'],q['ze']],ecc_min=round(min(ccs),4),fit_him=round(res,2),fit_scene=round(resb,2),mouth_best_lag=best[0],mouth_corr=round(best[1],3),his_scale_720=round(sc,3))
    REP['built'].append(r); print(json.dumps(r),flush=True)
    assert nfr(out)==N
# raw face boxes from frame 1 of each slot (mediapipe; fallback = the C3 box)
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
det=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path='/Volumes/T7/Hyenas AVT edit/_avt_work/models/face_landmarker.task'),num_faces=1,min_face_detection_confidence=0.3))
FACE={}
for s in NEWZ:
    i=cv2.imread(f'{R}/rap/{s}/take_pillow/f_0001.png'); x0,y0=600,1500; c=np.ascontiguousarray(cv2.cvtColor(i[y0:y0+1200,x0:x0+1000],cv2.COLOR_BGR2RGB))
    r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=c))
    if r.face_landmarks:
        lm=r.face_landmarks[0]; xs=np.array([p.x for p in lm])*1000+x0; ys=np.array([p.y for p in lm])*1200+y0; FACE[s]=[int(xs.min()),int(ys.min()),int(np.ptp(xs)),int(np.ptp(ys))]
    else: FACE[s]=[991,2014,186,241]
REP['faces']=FACE; print('faces',FACE,flush=True)
# ---------- 5: plate statistics (reference = G5 + H1)
def stats(src,ss,n):
    a=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-ss',str(ss),'-i',src,'-frames:v',str(n),'-vf','scale=360:640,select=not(mod(n\\,4))','-fps_mode','passthrough','-f','rawvideo','-pix_fmt','bgr24','-'],capture_output=True).stdout,np.uint8).reshape(-1,640,360,3)
    hsv=np.array([cv2.cvtColor(f,cv2.COLOR_BGR2HSV) for f in a]); y=np.array([cv2.cvtColor(f,cv2.COLOR_BGR2GRAY) for f in a]).astype(np.float32)
    return dict(mean=float(y.mean()),std=float(y.std(axis=(1,2)).mean()),sat=float(hsv[...,1].mean()))
G5='/Volumes/T7/_avt_work/meditate_2026-11-26/gate/g5/G5_1e633222.mp4'; H1=R+'/fight_gen/h1/dl_try2/H1_try2_2e23ad4d.mp4'
ref=[stats(G5,0,240),stats(H1,0,96)]; REF={k:(ref[0][k]+ref[1][k])/2 for k in ref[0]}
PL={}
for src in {q['src'] for q in P if q['t']=='clip' and 'G3_' not in q['src']}:
    st=stats(src,0,240); c=float(np.clip(REF['std']/st['std'],0.85,1.25)); sa=float(np.clip(REF['sat']/st['sat'],0.8,1.3))
    b=float(np.clip((REF['mean']-((st['mean']-128)*c+128))/255,-0.08,0.08)); PL[src]=dict(stats=st,contrast=round(c,3),saturation=round(sa,3),brightness=round(b,3))
REP['plate_ref']=REF; REP['plates']=PL; print('plates',json.dumps(PL),flush=True)
SHAKE="crop=720:1280:x='(in_w-720)/2+5*sin(2*PI*t*0.73+0.4)+2.5*sin(2*PI*t*1.9+1.3)+1.2*sin(2*PI*t*4.1)':y='(in_h-1280)/2+4*sin(2*PI*t*0.61+2.1)+2*sin(2*PI*t*2.3+0.2)+1*sin(2*PI*t*3.7+1)'"
pad='fps=24,tpad=stop_mode=clone:stop_duration=3'
for q in P:
    out=f"{S}/seg_{q['id']}.mp4"; N=q['n']
    if q['t']=='cam' and q['cam']=='built': built(q); continue
    if q['t']=='cam':
        zs,zr,ze,A=q['zs'],q['zr'],q['ze'],q['A']; f='(t*24)'
        Zx=f"if(lt({f},{A}),{zs}+({zr}-{zs})*(1-pow(1-{f}/{A},3)),{zr}+({ze}-{zr})*({f}-{A})/{max(1,N-A)})" if A else f"{zr}+({ze}-{zr})*{f}/{N}"
        Xx=f"clip({q['fx']}*in_w-{q['hx']}*720+({q['D']})*pow(1-min({f}/{max(A,1)},1),3),0,in_w-720)"; Yx=f"clip({q['fy']}*in_h-0.36*1280,0,in_h-1280)"
        vf=f"scale=w='2*trunc(360*({Zx})+0.5)':h='2*trunc(640*({Zx})+0.5)':eval=frame:flags=bicubic,crop=720:1280:x='{Xx}':y='{Yx}',setsar=1,{pad}"
        run(['ffmpeg','-v','error','-y','-hwaccel','videotoolbox','-ss',f"{q['ss']:.5f}",'-i',q['src'],'-vf',vf,'-frames:v',str(N)]+ENC+[out])
    elif q['t']=='locked' or (q['t']=='clip' and 'G3_' in q['src']):
        run(['ffmpeg','-v','error','-y','-ss',f"{q.get('ss',0):.5f}",'-i',q['src'],'-vf',f'scale=720:1280:flags=bicubic,setsar=1,{pad}','-frames:v',str(N)]+ENC+[out])
    elif q['t']=='clip':
        p=PL[q['src']]
        vf=(f"scale=720:1280:flags=bicubic,setsar=1,fps=24,minterpolate=fps=96:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,tmix=frames=2,fps=24,"
            f"eq=contrast={p['contrast']}:saturation={p['saturation']}:brightness={p['brightness']},scale=752:1336:flags=bicubic,{SHAKE},setsar=1,tpad=stop_mode=clone:stop_duration=3")
        run(['ffmpeg','-v','error','-y','-ss',f"{q['ss']:.5f}",'-i',q['src'],'-vf',vf,'-frames:v',str(N)]+ENC+[out])
    else:
        run(['ffmpeg','-v','error','-y','-loop','1','-r','24','-i',f"{W}/bundle/png/card_{q['id']}.png",'-vf','scale=720:1280,setsar=1,format=yuv420p','-frames:v',str(N)]+ENC+[out])
    assert nfr(out)==N,(q['id'],nfr(out),N); print(q['id'],q['slot'],q['t'],'ok',flush=True)
end=f'{S}/seg_end.mp4'; run(['ffmpeg','-v','error','-y','-i',pl['ending'],'-vf','setsar=1,fps=24','-frames:v','531']+ENC+[end])
segs=[f"{S}/seg_{q['id']}.mp4" for q in P]+[end]
open(X+'/list.txt','w').write(''.join(f"file '{s}'\n" for s in segs))
run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',X+'/list.txt','-c','copy',X+'/video_nolabel.mp4'])
# ---------- labels (after the grain), transparent on locked shots and the ending
F=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',19)
lsegs=[]
for q in P:
    if q['t']=='locked': txt=None
    elif q['t']=='cam' and q['cam']=='built':
        b=[r for r in REP['built'] if r['id']==q['id']][0]; txt=f"{q['slot']}  cam 6547 terrace, native 4K rebuild  |  zoom {b['zoom'][1]:.2f}x  |  {q['move']}"
    elif q['t']=='cam': txt=q['label']
    elif q['t']=='clip' and 'G3_' in q['src']: txt=q['label']+'  (to regenerate: Claude)'
    elif q['t']=='clip': txt=q['label']+'  + plate match'
    else: txt=q['label']
    im=Image.new('RGBA',(720,1280),(0,0,0,0))
    if txt: d=ImageDraw.Draw(im); d.rectangle((0,0,720,34),fill=(0,0,0,150)); d.text((8,6),txt[:80],font=F,fill=(255,255,255,235))
    p=f"{LB}/l_{q['id']}.png"; im.save(p); o=f"{LB}/l_{q['id']}.mov"
    run(['ffmpeg','-v','error','-y','-loop','1','-r','24','-i',p,'-frames:v',str(q['n']),'-c:v','qtrle','-pix_fmt','argb',o]); lsegs.append(o)
Image.new('RGBA',(720,1280),(0,0,0,0)).save(LB+'/l_end.png'); run(['ffmpeg','-v','error','-y','-loop','1','-r','24','-i',LB+'/l_end.png','-frames:v','531','-c:v','qtrle','-pix_fmt','argb',LB+'/l_end.mov']); lsegs.append(LB+'/l_end.mov')
open(X+'/labels.txt','w').write(''.join(f"file '{s}'\n" for s in lsegs))
run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',X+'/labels.txt','-c','copy',X+'/labels.mov'])
# ---------- one global grain pass, then labels, then song
GR="noise=c0s=5:c0f=t+u:c1s=2:c1f=t+u:c2s=2:c2f=t+u:enable='not(between(n\\,345\\,546)+gte(n\\,3285))'"
FC=f"[0:v]{GR}[g];[g][1:v]overlay=0:0:format=auto,format=yuv420p[v];[2:a]apad=whole_dur=159[a]"
REV=W+'/meditate_reseq_fixv2_720p.mp4'; MOV=W+'/meditate_reseq_fixv2_720p_pcm_master.mov'
run(['ffmpeg','-v','error','-y','-i',X+'/video_nolabel.mp4','-i',X+'/labels.mov','-i',pl['song'],'-filter_complex',FC,'-map','[v]','-map','[a]','-c:v','libx264','-crf','16','-preset','medium','-c:a','pcm_s16le','-t','159',MOV])
run(['ffmpeg','-v','error','-y','-i',MOV,'-map','0:v','-map','0:a','-c:v','libx264','-crf','22','-preset','medium','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart',REV])
json.dump(REP,open(X+'/build_report.json','w'),indent=1); print('DONE',nfr(MOV),nfr(REV))
