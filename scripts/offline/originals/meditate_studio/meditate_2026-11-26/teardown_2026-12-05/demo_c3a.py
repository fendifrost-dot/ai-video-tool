"""$0 demo: C3 first piece (song frames 614-665) re-composited from his 4K take with ONE resample to 720p.
Same placement as the built shot (affine raw->comp solved per frame from the mattes), same arrive+settle move shape as the
approved reseq, framing 1.5x tighter. Colour = one global 3x4 fit raw->built pass (no spatial filter, no relight pass, no card render)."""
import cv2, numpy as np, json, subprocess, sys
R='/Users/workhard/avt_work/meditate_2026-11-26'; C=R+'/rap/C3'; O=R+'/teardown_2026-12-05/demo'
pl=json.load(open(R+'/renders_reseq_2026-12-05/bundle/plan.json')); q=[p for p in pl['pieces'] if p['id']=='010'][0]
N=q['n']; TIGHT=1.5; zs,zr,ze,A,D=q['zs']*TIGHT,q['zr']*TIGHT,q['ze']*TIGHT,q['A'],q['D']
def Z(n): return zs+(zr-zs)*(1-(1-n/A)**3) if n<A else zr+(ze-zr)*(n-A)/max(1,N-A)
def E(n): return (1-min(n/A,1))**3
def rd16(p):
    i=cv2.imread(p,-1); return i.astype(np.float32)/(65535. if i.dtype==np.uint16 else 255.)
# comp background frames
dec=subprocess.Popen(['ffmpeg','-v','error','-i',C+'/C3_terrace_d1.mp4','-frames:v',str(N),'-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE)
enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','720x1280','-r','24','-i','-','-an','-c:v','libx264','-preset','fast','-crf','16','-pix_fmt','yuv420p','-r','24','-g','48','-video_track_timescale','24000',O+'/seg_C3a_native.mp4'],stdin=subprocess.PIPE)
warp=None; fit=None; log=[]
for j in range(1,N+1):
    bg=np.frombuffer(dec.stdout.read(2160*3840*3),np.uint8).reshape(3840,2160,3)
    raw=rd16(C+'/take_pillow/f_%04d.png'%j)[:,:,:3]; ar=cv2.imread(C+'/alpha_pillow/f_%04d.png'%j,-1).astype(np.float32)/255.
    fg=cv2.imread(C+'/fg4k_d1/f_%04d.png'%j,-1); af=fg[:,:,3].astype(np.float32)/65535.; fgc=fg[:,:,:3].astype(np.float32)/65535.
    # solve raw->comp affine on the mattes (quarter res), warm-started from the last frame
    s=0.25; a0=cv2.resize(ar,None,fx=s,fy=s,interpolation=cv2.INTER_AREA); a1=cv2.resize(af,None,fx=s,fy=s,interpolation=cv2.INTER_AREA)
    if warp is None: warp=np.array([[1/0.9,0,-30.4/0.9*s],[0,1/0.9,-326/0.9*s]],np.float32)
    cc,warp=cv2.findTransformECC(a1,a0,warp,cv2.MOTION_AFFINE,(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,200,1e-6),None,5)
    W_=warp.copy(); W_[:,2]/=s; M=cv2.invertAffineTransform(W_)  # ECC gives comp->raw; invert to raw->comp
    if fit is None:  # colour targets = the APPROVED perfmatch v3b grade (graded_d1 720p frame 1): him and the scene each get one global 3x4 fit
        g7=cv2.imread(C+'/graded_d1/f_0001.png').astype(np.float32)/255. if __import__('os').path.exists(C+'/graded_d1/f_0001.png') else None
        if g7 is None:
            g7=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',C+'/C3_graded_d1_song_720.mp4','-frames:v','1','-f','rawvideo','-pix_fmt','bgr24','-'],capture_output=True).stdout,np.uint8).reshape(1280,720,3).astype(np.float32)/255.
        S3=np.array([[1/3,0,0],[0,1/3,0],[0,0,1]]); M7=(S3@np.vstack([M,[0,0,1]]))[:2]
        pre=cv2.resize(raw,None,fx=1/3,fy=1/3,interpolation=cv2.INTER_AREA); apre=cv2.resize(ar,None,fx=1/3,fy=1/3,interpolation=cv2.INTER_AREA)
        M7p=M7@np.diag([3,3,1]); rw=cv2.warpAffine(pre,M7p,(720,1280)); aw=cv2.warpAffine(apre,M7p,(720,1280))
        m=cv2.erode((aw>0.98).astype(np.uint8),np.ones((5,5)))>0; X=np.c_[rw[m],np.ones(m.sum())]
        fit,_,_,_=np.linalg.lstsq(X,g7[m],rcond=None); res=np.abs(X@fit-g7[m]).mean()*255
        b7=cv2.resize(bg,(720,1280),interpolation=cv2.INTER_AREA).astype(np.float32)/255.; mb=cv2.dilate((aw>0.02).astype(np.uint8),np.ones((15,15)))==0
        Xb=np.c_[b7[mb],np.ones(mb.sum())]; fitb,_,_,_=np.linalg.lstsq(Xb[::3],g7[mb][::3],rcond=None); resb=np.abs(Xb@fitb-g7[mb]).mean()*255
        log.append(f'colour fit him raw->approved grade on {m.sum()} px, residual {res:.2f}/255; scene comp->approved grade residual {resb:.2f}/255')
    # output crop (the approved move shape, 1.5x tighter), centred on his face as the reseq did
    z=Z(j-1); cw,ch=2160/z,3840/z
    x0=np.clip(0.46*2160-0.5*cw+D*E(j-1)*cw/720,0,2160-cw); y0=np.clip(0.577*3840-0.36*ch,0,3840-ch)
    k=720/cw; Sc=np.array([[k,0,-x0*k],[0,k,-y0*k],[0,0,1]])
    out_bg0=cv2.warpAffine(cv2.GaussianBlur(bg,(0,0),0.5/k*0.5) if k<0.7 else bg,Sc[:2],(720,1280),flags=cv2.INTER_AREA if False else cv2.INTER_LINEAR).astype(np.float32)/255.
    out_bg=np.clip(np.c_[out_bg0.reshape(-1,3),np.ones(720*1280)]@fitb,0,1).reshape(1280,720,3)
    # him: one resample raw 4K -> 720 (area pre-shrink folded into the matrix when strong downscale)
    Mf=Sc@np.vstack([M,[0,0,1]]); sc=np.sqrt(abs(np.linalg.det(Mf[:2,:2])))
    if sc<0.8:
        pre=sc/0.9; rawp=cv2.resize(raw,None,fx=pre,fy=pre,interpolation=cv2.INTER_AREA); arp=cv2.resize(ar,None,fx=pre,fy=pre,interpolation=cv2.INTER_AREA)
        Mf=Mf@np.diag([1/pre,1/pre,1])
    else: rawp,arp=raw,ar
    him=cv2.warpAffine(rawp,Mf[:2],(720,1280),flags=cv2.INTER_LANCZOS4); ah=cv2.warpAffine(arp,Mf[:2],(720,1280),flags=cv2.INTER_LINEAR)[...,None]
    him=np.clip(np.c_[him.reshape(-1,3),np.ones(720*1280)]@fit,0,1).reshape(1280,720,3)
    o=him*ah+out_bg*(1-ah)
    enc.stdin.write((np.clip(o,0,1)*255+0.5).astype(np.uint8).tobytes())
    if j in (1,26,41,52): cv2.imwrite(O+'/demo_f%02d.png'%j,(np.clip(o,0,1)*255+0.5).astype(np.uint8))
    if j in (1,52): log.append(f'frame {j}: ecc {cc:.4f}, raw->comp scale {np.sqrt(abs(np.linalg.det(M[:2,:2]))):.4f}, zoom {z:.3f}, his scale to 720 {sc:.3f}')
enc.stdin.close(); enc.wait(); dec.stdout.close(); dec.wait()
print('\n'.join(log)); json.dump(dict(log=log,fit=fit.tolist(),tight=TIGHT,zoom=[zs,zr,ze]),open(O+'/demo_c3a_log.json','w'),indent=1)
