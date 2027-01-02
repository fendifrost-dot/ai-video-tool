"""E4 test shot, Hyenas-style 'performer untouched' recipe. $0, no generation.
His pixels: native 4K camera (take_pillow) -> ONE Lanczos warp straight to the delivery size (1080: scale ~0.8-0.99, i.e. ~1:1). No pre-encode, no card, no relight, no per-pixel skin ops.
Colour: approved v3b grade as ONE global 3x4 fit (same as fix v2) [default]; option B = even gain (luma-only fit, keeps camera hue).
Set: existing approved Blender set comp (E4_terrace_d1, 4K 105 Mbps), framed by the same push-in window (all framing on the set side).
Edge: alpha warped with the same transform, no choke; light wrap only in the soft edge band. Grain: none added on him (camera's own noise kept).
Intermediates: none lossy (float in RAM). Delivery: 1080x1920 H.264 crf12 slow + PCM song; 4K ProRes 4444 master."""
import sys, pickle, subprocess, json, numpy as np, cv2
from audit_lib import N, find_face
OPT=sys.argv[1] if len(sys.argv)>1 else 'A'
C=N+'/rap/E4'; g=pickle.load(open('E4_geom.pkl','rb')); MF=g['MF']; fit=g['fit']; n=52; f0=2238
SONG='/Volumes/T7/_avt_work/meditate_2026-11-26/MEDITATE_cut_0-158.00.wav'; T='test_E4'
s0=f0*2000; s1=(f0+n)*2000   # 48 kHz / 24 fps = 2000 samples per frame
if OPT=='B':  # even gain: luma-only fit of the same target -> camera hue/chroma kept
    ri=cv2.imread(f'{C}/take_pillow/f_0001.png').astype(np.float32)/255.; g7=cv2.imread(f'{C}/graded_d1/f_0001.png').astype(np.float32)/255.
    M=np.linalg.inv(np.array([[720/(2160/1.76),0,0],[0,720/(2160/1.76),0],[0,0,1]]))  # unused placeholder
    w=np.array([0.114,0.587,0.299])
    # rebuild the frame-1 him mask/warp exactly as for the 3x4 fit and solve Y_t = a*Y_raw + b
    Xs=np.c_[np.eye(3),np.ones(3)]
    # luminance of the 3x4 fit applied to grey ramps gives the same tonal curve without the hue push
    ramp=np.linspace(0.02,0.6,40); Yin=ramp; Yout=np.array([ (np.r_[v,v,v,1]@fit)@w for v in ramp])
    a,b=np.polyfit(Yin,Yout,1); FIT=np.vstack([np.eye(3)*a,[b,b,b]]); tag='optB_evengain'
else: FIT=fit; tag='A_approved_grade'
# set colour fit as fix v2 (frame 1, outside him)
bg1=subprocess.run(['ffmpeg','-v','error','-i',f'{C}/E4_terrace_d1.mp4','-frames:v','1','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE).stdout
bg1=np.frombuffer(bg1,np.uint8).reshape(3840,2160,3); g7=cv2.imread(f'{C}/graded_d1/f_0001.png').astype(np.float32)/255.
Sc0=np.linalg.inv(np.linalg.inv(MF[0]) @ np.eye(3)) if False else None
def Sc_of(i):
    zs,zr,ze,A,D=1.76,2.2,2.2,10,84; z=(zs+(zr-zs)*(1-(1-i/A)**3)) if i<A else zr; E=(1-min(i/A,1))**3
    cw,ch=2160/z,3840/z; x0=float(np.clip(0.46*2160-0.5*cw+D*E*cw/720,0,2160-cw)); y0=float(np.clip(0.577*3840-0.36*ch,0,3840-ch)); kk=720/cw
    return np.array([[kk,0,-x0*kk],[0,kk,-y0*kk],[0,0,1]])
b7=cv2.resize(bg1,(720,1280),interpolation=cv2.INTER_AREA).astype(np.float32)/255.
a7=cv2.warpAffine(cv2.resize(cv2.imread(f'{C}/alpha_pillow/f_0001.png',-1).astype(np.float32)/255.,None,fx=1/3,fy=1/3,interpolation=cv2.INTER_AREA),(np.diag([1/3,1/3,1])@np.linalg.inv(Sc_of(0))@MF[0]@np.diag([3,3,1]))[:2],(720,1280))
mb=cv2.dilate((a7>0.02).astype(np.uint8),np.ones((15,15)))==0; Xb=np.c_[b7[mb],np.ones(mb.sum())]; fitb,_,_,_=np.linalg.lstsq(Xb[::3],g7[mb][::3],rcond=None)
dec=subprocess.Popen(['ffmpeg','-v','error','-i',f'{C}/E4_terrace_d1.mp4','-frames:v',str(n),'-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE)
audio=['-ss',f'{f0/24:.6f}','-i',SONG]
e10=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','1080x1920','-r','24','-i','-']+audio+['-map','0:v','-map','1:a','-af',f'atrim=end_sample={s1-s0}',
    '-c:v','libx264','-preset','slow','-crf','12','-profile:v','high','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','pcm_s16le','-frames:v',str(n),f'{T}/E4_performer_untouched_{tag}_1080.mov'],stdin=subprocess.PIPE)
e40=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb48le','-s','2160x3840','-r','24','-i','-']+audio+['-map','0:v','-map','1:a','-af',f'atrim=end_sample={s1-s0}',
    '-c:v','prores_ks','-profile:v','4','-pix_fmt','yuv444p10le','-vendor','apl0','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','pcm_s16le','-frames:v',str(n),f'{T}/E4_performer_untouched_{tag}_2160_prores4444.mov'],stdin=subprocess.PIPE)
Dr=[];Do=[];pr=po=None; FB=[993,2025,178,211]
for i in range(n):
    j=i+1; bg=np.frombuffer(dec.stdout.read(2160*3840*3),np.uint8).reshape(3840,2160,3)
    raw=cv2.imread(f'{C}/take_pillow/f_{j:04d}.png').astype(np.float32)/255.; ar=cv2.imread(f'{C}/alpha_pillow/f_{j:04d}.png',-1).astype(np.float32)/255.
    Sc=Sc_of(i)
    for S_,W,H in ((1.5,1080,1920),(3.0,2160,3840)):
        K=np.diag([S_,S_,1]); Mx=K@MF[i]; Sx=K@Sc   # camera->out, set4k->out
        sc=float(np.sqrt(abs(np.linalg.det(Mx[:2,:2]))))
        if sc<0.8: pre=sc/0.9; rp=cv2.resize(raw,None,fx=pre,fy=pre,interpolation=cv2.INTER_AREA); ap=cv2.resize(ar,None,fx=pre,fy=pre,interpolation=cv2.INTER_AREA); Mp=Mx@np.diag([1/pre,1/pre,1])
        else: rp,ap,Mp=raw,ar,Mx
        him=cv2.warpAffine(rp,Mp[:2],(W,H),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_REPLICATE); al=np.clip(cv2.warpAffine(ap,Mp[:2],(W,H),flags=cv2.INTER_LINEAR),0,1)[...,None]
        sb=float(np.sqrt(abs(np.linalg.det(Sx[:2,:2]))))
        ob=cv2.warpAffine(cv2.GaussianBlur(bg,(0,0),0.3/sb) if sb<0.8 else bg,Sx[:2],(W,H),flags=cv2.INTER_LANCZOS4).astype(np.float32)/255.
        ob=np.clip(np.c_[ob.reshape(-1,3),np.ones(W*H)]@fitb,0,1).reshape(H,W,3)
        him=np.clip(np.c_[him.reshape(-1,3),np.ones(W*H)]@FIT,0,1).reshape(H,W,3)
        o=him*al+ob*(1-al)
        eb=np.clip(4*al*(1-al),0,1); wrap=cv2.GaussianBlur(ob,(0,0),6*S_/1.5)
        o=np.clip(o+0.15*eb*(np.maximum(wrap,o)-o),0,1)   # screen-like wrap, edge band only
        if W==1080:
            o8=(o*255+0.5).astype(np.uint8); e10.stdin.write(o8.tobytes())
            bx,by,bw,bh=FB; mr=cv2.resize(raw[by+int(bh*.6):by+bh,bx+int(bw*.2):bx+int(bw*.8)].mean(2),(48,24),interpolation=cv2.INTER_AREA)
            pts=np.array([[bx+bw*.2,by+bh*.6,1],[bx+bw*.8,by+bh,1]])@Mx.T; (u0,v0),(u1,v1)=pts[0,:2],pts[1,:2]
            mo=cv2.resize(cv2.cvtColor(o8,cv2.COLOR_BGR2GRAY)[int(v0):int(v1)+1,int(u0):int(u1)+1].astype(np.float32)/255.,(48,24),interpolation=cv2.INTER_AREA)
            if pr is not None: Dr.append(float(np.abs(mr-pr).mean())); Do.append(float(np.abs(mo-po).mean()))
            pr,po=mr,mo
            if i==26: cv2.imwrite(f'{T}/mid_{tag}_1080.png',o8)
        else:
            e40.stdin.write(cv2.cvtColor((o*65535+0.5).astype(np.uint16),cv2.COLOR_BGR2RGB).tobytes())
    if i%10==0: print('frame',i,'his scale 1080',round(float(np.sqrt(abs(np.linalg.det((np.diag([1.5,1.5,1])@MF[i])[:2,:2])))),3),flush=True)
for e in (e10,e40): e.stdin.close(); e.wait()
a=np.array(Dr); b=np.array(Do); best=None
for lag in range(-2,3):
    x=a[max(0,lag):len(a)+min(0,lag)]; y=b[max(0,-lag):len(b)+min(0,-lag)]; c=float(np.corrcoef(x,y)[0,1])
    if best is None or c>best[1]: best=(lag,c)
json.dump(dict(opt=tag,mouth_best_lag=best[0],mouth_corr=round(best[1],4),fit=FIT.tolist()),open(f'{T}/report_{tag}.json','w'),indent=1); print('mouth',best)
