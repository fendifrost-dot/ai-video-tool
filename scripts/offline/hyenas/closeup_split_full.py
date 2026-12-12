# Port of originals/hyenas/grokbot_closeup_split_full_v4_2026-11-16/work/build_full.py
# Maths unchanged. Locked numbers: method_settings/; per-shot values: --shot (see README.md).
# Full verse, split screen in the close-up slots (top / him / bottom, 1080x640 each) on a preview timeline.
import cv2, numpy as np, json, math, sys, subprocess, os, time, argparse
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,os.path.dirname(HERE)); sys.path.insert(0,HERE)
import settings
from common import wide_f,cu_f,ss,snap_frame,snap_win,src_of
ap=argparse.ArgumentParser(); ap.add_argument('--only',default=None); ap.add_argument('--range',default=None)
SH,args=settings.load('hyenas','closeup_split_full_v4',parser=ap); CFG=SH.method; FF=settings.ffmpeg()
sys.path.insert(0,str(SH.path('v4lib_dir'))); import v4lib   # per-project helper (smoke texture, face mask, seams); see README
import lasers; lasers.configure(CFG['lasers']); from lasers import add_lasers
SLOTS=[tuple(x) for x in SH.free['slots']]; NCU=SH.free['closeup_frames']; NW=SH.free['wide_frames']
OUT=SH.out('out_dir'); OUT.mkdir(exist_ok=True); OUT_VIDEO=str(OUT/SH.free['video_name'])
ONLY=set(args.only.split(',')) if args.only else None
CDIR=SH.path('cache_dir'); SMOKE=np.load(CDIR/'smoke.npy',mmap_mode='r'); CACHE={k:np.load(CDIR/f'{k}.npy',mmap_mode='r') for k in ('seg17','seg20','seg12','seg18','seg23','iv3','c010')}
W4=json.load(open(SH.path('wide_windows'))); PLAN=json.load(open(SH.path('plan')))
Yc=np.float32([0.2126,0.7152,0.0722]); ACC=CFG['sws_flags']
T4=str(SH.path('wide4k_dir')); D3=str(SH.path('wide1080_dir')); CU=str(SH.path('closeup_dir'))
K4_OVERRIDE=set(SH.free.get('use_4k_wide',[]))   # shots whose wides come from the 4K set
def is4k(s):
    if s in K4_OVERRIDE: return True
    return json.load(open(SH.path('source_select_dir')/f'slot_{next(x[0] for x in SLOTS if x[1]==s)}.json'))['wide_4k']   # source selection frozen by an earlier build
def masks(s): return np.load(SH.free.get('masks_override',{}).get(s) and str(SH.work/SH.free['masks_override'][s]) or f'{T4}/{s}/work/masks720.npz')
def dec(path,w,h,fmt='rgb24',vf=None):
    cmd=[FF,'-v','error','-sws_flags',ACC,'-i',path]+(['-vf',vf] if vf else [])+['-f','rawvideo','-pix_fmt',fmt,'-']
    c={'rgb24':3,'rgb48le':6,'gray':1}[fmt]; return subprocess.Popen(cmd,stdout=subprocess.PIPE,bufsize=w*h*c*2),w*h*c
def readall(path,w,h,fmt='rgb24',vf=None):
    pr,n=dec(path,w,h,fmt,vf); out=[]
    while True:
        b=pr.stdout.read(n)
        if len(b)<n: break
        out.append(np.frombuffer(b,np.uint16 if fmt=='rgb48le' else np.uint8).reshape(h,w,-1 if fmt!='gray' else 1)[...,:] if fmt!='gray' else np.frombuffer(b,np.uint8).reshape(h,w))
    pr.wait(); return out
class Seq:
    def __init__(s,path,w,h,fmt,vf=None): s.pr,s.n=dec(path,w,h,fmt,vf); s.i=-1; s.cur=None; s.w,s.h,s.fmt=w,h,fmt
    def get(s,f):
        while s.i<f:
            b=s.pr.stdout.read(s.n); assert len(b)==s.n,('short read',f)
            s.i+=1; s.cur=np.frombuffer(b,np.uint16 if s.fmt=='rgb48le' else np.uint8).reshape((s.h,s.w,3) if s.fmt!='gray' else (s.h,s.w))
        assert s.i==f; return s.cur
    def close(s): s.pr.kill(); s.pr.wait()
# ------------------------------------------------------------------ grade (test v1-v5 method, per slot)
def grade_params(MB,MP):
    wf=np.float32(MB['wide']['BGR_median'][::-1])/255; wb=np.float32(MB['wide_bg']['BGR_median'][::-1])/255; cb=np.float32(MB['cu_bg']['BGR_median'][::-1])/255
    bal=np.float32([MP['R/G']/(wf[0]/wf[1]),1,MP['B/G']/(wf[2]/wf[1])]); G=(MB['cu']['Y709']/255)/float((wf*bal)@Yc)
    rr=((cb[0]/cb[1])/(wb[0]/wb[1]))**0.5; sbal=np.float32([rr,1,1]); sG=(float(cb@Yc)/float(wb@Yc))**0.5*float(wb@Yc)/float((wb*sbal)@Yc)
    return dict(bal=bal,G=G,sbal=sbal,sG=sG)
def curve(y,G,K=CFG['grade']['knee']):
    x=y*G; return np.where(x<K,x,K+(1-K)*(1-np.exp(-(x-K)/(1-K))))
def grade(w,al,fe,hy,P):
    A=(al*fe*(1-hy))[...,None]; hb=w*P['bal']; y=np.maximum(hb@Yc,1e-5); him=hb*(curve(y,P['G'])/y)[...,None]
    ex=np.maximum(him[...,0]-him[...,1]*1.45,0); him[...,0]-=0.8*ex
    return A*np.clip(him,0,1)+(1-A)*np.clip(w*P['sbal']*P['sG'],0,1)
def inner(b): x,y,w,h=b[:4]; return int(x+0.2*w),int(y+0.15*h),int(x+0.8*w),int(y+0.85*h)
def stats(img,m,box):   # img RGB 0-255
    x0,y0,x1,y1=box; p=img[y0:y1,x0:x1].reshape(-1,3).astype(np.float64); p=p[m[y0:y1,x0:x1].reshape(-1)>0.5]
    Yv=p@[0.2126,0.7152,0.0722]; p=p[(Yv>np.percentile(Yv,20))&(Yv<np.percentile(Yv,95))]; return p.mean(0)
def summ(v):
    med=np.median(np.array(v),0); r,g,b=med
    return {'BGR_median':[round(float(t),2) for t in (b,g,r)],'Y709':round(float(0.0722*b+0.7152*g+0.2126*r),2),'R/G':round(float(r/g),3),'B/G':round(float(b/g),3)}
# ------------------------------------------------------------------ middle: push in/out + handheld, one lanczos warp
YN=cv2.FaceDetectorYN.create(str(SH.path('face_model')),"",(1080,1920),0.5,0.3,5000)
def zoom_keys(D):
    keys=[(0.0,1.04),(0.17,1.04)]; t=0.17; first=True
    while t<D+2:
        cyc=[(0.70,1.30),(0.25,1.32),(0.30,1.08),(0.40,1.15)] if first else [(0.50,1.30),(0.20,1.30),(0.30,1.12),(0.45,1.15)]
        for dt,z in cyc: t+=dt; keys.append((t,z))
        first=False
    return keys
def zoom_at(keys,t):
    for (a,za),(b,zb) in zip(keys,keys[1:]):
        if a<=t<=b: return za+(zb-za)*ss((t-a)/max(b-a,1e-6))
    return keys[-1][1]
rng=np.random.default_rng(7); PH=rng.uniform(0,2*math.pi,9)
def shake(t):   # v2: slow handheld sway 0.3-0.5 Hz only; |dx|<=1.7 px, |dy|<=1.4 px, |rot|<=0.075 deg
    dx=1.1*math.sin(2*math.pi*0.31*t+PH[0])+0.6*math.sin(2*math.pi*0.47*t+PH[1])
    dy=0.9*math.sin(2*math.pi*0.37*t+PH[3])+0.5*math.sin(2*math.pi*0.50*t+PH[4])
    th=0.05*math.sin(2*math.pi*0.33*t+PH[6])+0.025*math.sin(2*math.pi*0.45*t+PH[7])
    return dx,dy,th
Z0,Z1=1.05,1.15; DZ_MAX=0.004; DC_MAX=0.8
def plan_motion(SD):
    """one slow eased push per slot (1.05 -> 1.15, smoothstep over the whole slot), centre = heavily smoothed face, rate-limited"""
    a,b=SD['a'],SD['b']; P=list(range(a,b+1)); N=len(P)
    fc=np.array([SD['FC'][cu_f(SD['T0c'],p,SD['n'])][:2] for p in P])
    def gs(x,s):
        r=int(3*s)+1; k=np.exp(-0.5*(np.arange(-r,r+1)/s)**2); k/=k.sum(); return np.convolve(np.pad(x,(r,r),mode='edge'),k,'valid')
    fx=gs(fc[:,0],30.0); fy=gs(fc[:,1],30.0)          # sigma 30 preview frames = 1 s
    u=np.array([(i)/(max(N-1,1)) for i in range(N)]); e=u*u*(3-2*u); Z=Z0+(Z1-Z0)*e
    bx,by=540.0,SD['base_y0']+320.0; w=0.5*(Z-Z0)/(Z1-Z0)  # centre eases half-way toward the face as the push lands
    cx=bx+(fx-bx)*w; cy=by+(fy-by)*w
    hw=540/Z; hh=320/Z; m=8
    cx=np.clip(cx,hw+m,1080-hw-m); cy=np.clip(cy,hh+m,1920-hh-m)
    for i in range(1,N):   # rate limit (no jumps)
        Z[i]=Z[i-1]+np.clip(Z[i]-Z[i-1],-DZ_MAX,DZ_MAX); cx[i]=cx[i-1]+np.clip(cx[i]-cx[i-1],-DC_MAX,DC_MAX); cy[i]=cy[i-1]+np.clip(cy[i]-cy[i-1],-DC_MAX,DC_MAX)
    return {p:(float(Z[i]),float(cx[i]),float(cy[i])) for i,p in enumerate(P)}
import motion as MOT
MOT.configure(CFG['motion'])
shake=MOT.shake
def mid_matrix(SD,g,p):
    Z,cx,cy=SD['mot'][p]; dx,dy,th=shake(p/30)
    r=math.radians(th); c,s=math.cos(r),math.sin(r)
    Mi=np.float64([[c/Z,-s/Z,0],[s/Z,c/Z,0]]); Mi[:,2]=[cx,cy]-Mi[:,:2]@[540+dx,320+dy]
    corners=np.array([[0,0,1],[1079,0,1],[0,639,1],[1079,639,1]],np.float64)@Mi.T
    assert corners[:,0].min()>=0 and corners[:,0].max()<=1079 and corners[:,1].min()>=0 and corners[:,1].max()<=1919, ('window leaves source',p,corners)
    Mo=cv2.invertAffineTransform(Mi); fb=SD['geo'][g]['face']; p0=Mo@[fb[0],fb[1],1]; p1=Mo@[fb[0]+fb[2],fb[1]+fb[3],1]
    return Mi,dict(Z=round(Z,4),cx=round(cx,2),cy=round(cy,2),dx=round(dx,3),dy=round(dy,3),rot_deg=round(th,4),Mi=[[round(v,8) for v in row] for row in Mi.tolist()],src_rows=[round(corners[:,1].min(),1),round(corners[:,1].max(),1)]),(p0[0],p0[1]+640,p1[0]-p0[0],p1[1]-p0[1])
def smooth_face(geo,n):
    a=np.array([[geo[g]['face'][0]+geo[g]['face'][2]/2,geo[g]['face'][1]+0.55*geo[g]['face'][3],geo[g]['face'][2],geo[g]['face'][3]] for g in range(n)])
    k=np.exp(-0.5*(np.arange(-5,6)/1.5)**2); k/=k.sum(); pad=np.pad(a,((5,5),(0,0)),mode='edge')
    return {g:np.array([np.convolve(pad[:,j],k,'valid')[g] for j in range(4)]) for g in range(n)}
# ------------------------------------------------------------------ panels
def render_win(src,win,S=1,flip=0,director=False):
    """src float32 RGB 0-255 (H,W,3) at S x base coords; win (x,y,w) in base coords; outside the source => blurred-fill pillarbox"""
    x,y,w=[v*S for v in win]; h=w*640/1080; H,W=src.shape[:2]
    if x>=-0.5 and y>=-0.5 and x+w<=W+0.5 and y+h<=H+0.5:
        x=min(max(x,0),W-w); y=min(max(y,0),H-h); xi,yi,wi,hi=int(round(x)),int(round(y)),int(round(w)),int(round(h))
        c=cv2.resize(np.ascontiguousarray(src[yi:yi+hi,xi:xi+wi]),(1080,640),interpolation=cv2.INTER_LANCZOS4 if wi<1080 else cv2.INTER_AREA)
        if director and win[2]<900: bl=cv2.GaussianBlur(c,(0,0),1.1); c=cv2.addWeighted(c,1.25,bl,-0.25,0)
    else:
        sc=1080/w; M=np.float64([[sc,0,-x*sc],[0,sc,-y*sc]])
        fg=cv2.warpAffine(src,M,(1080,640),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT)
        if director and win[2]<900: bl=cv2.GaussianBlur(fg,(0,0),1.1); fg=cv2.addWeighted(fg,1.25,bl,-0.25,0)
        m=cv2.warpAffine(np.ones((H,W),np.float32),M,(1080,640),flags=cv2.INTER_LINEAR); m=cv2.GaussianBlur(cv2.erode(m,np.ones((3,9),np.uint8)),(0,0),5)[...,None]
        bs=max(1080/W,640/H); bg=cv2.resize(src,(int(math.ceil(W*bs)),int(math.ceil(H*bs))),interpolation=cv2.INTER_AREA)
        oy=max(0,int((y+h/2)*bs-320)); oy=min(oy,bg.shape[0]-640); ox=max(0,min(int((x+w/2)*bs-540),bg.shape[1]-1080))
        bg=cv2.GaussianBlur(bg[oy:oy+640,ox:ox+1080],(0,0),22)*0.55
        c=np.clip(fg*m+bg*(1-m),0,255)
    c=np.clip(c,0,255).astype(np.float32)
    return c[:,::-1].copy() if flip else c
OVL=CFG['wipe_overlap_frames']; YY,XX=np.mgrid[0:640,0:1080].astype(np.float32)
def wipe_mask(u,seed):
    d=(XX/1080)*0.75+(YY/640)*0.25; _,sa=v4lib.smoke_tex(SMOKE,seed*7+u*20,(640,1080)); e=d+(sa-0.5)*0.25
    return np.clip((u*1.4-0.2-e)/0.18+0.5,0,1)[...,None]
def box_B(box,S,p,RUNS):
    clean=(box=='bot')   # v3: bottom panel = clean footage (no sharpen, no smoke wipe)
    act=[r for r in RUNS[(box,S)] if p in r['_fr']]
    def one(r):
        fr=r['_fr'][p]; arr=CACHE[r['src']]
        return render_win(np.asarray(arr[fr['f']]).astype(np.float32),fr['win'],1,r['flip'],director=not clean),fr
    if len(act)==1: img,fr=one(act[0]); return img,act[0]['name'],[(act[0],fr)]
    a_,b_=sorted(act,key=lambda r:r['p0'])
    if clean:   # v3: plain cut at the middle of the old 8-frame wipe
        r=a_ if p<b_['p0']+OVL//2 else b_; img,fr=one(r); return img,f"{r['name']} (cut)",[(r,fr)]
    A,fa=one(a_); B,fb=one(b_); u=(p-b_['p0']+1)/OVL; m=wipe_mask(u,b_['p0'])
    return A*(1-m)+B*m, f"{a_['name']} >wipe> {b_['name']}",[(a_,fa),(b_,fb)]
def A_alpha(t,protect):
    H,W=1920,1080; yy,xx=v4lib._yy,v4lib._xx; band=np.zeros((H,W),np.float32)
    for s_ in v4lib.SEAMS: band=np.maximum(band,np.exp(-((yy-s_)/34)**2))
    edge=np.maximum(np.exp(-(xx/46)**2),np.exp(-((W-1-xx)/46)**2)); edge=np.maximum(edge,np.exp(-((H-1-yy)/60)**2))
    srgb,sa=v4lib.smoke_tex(SMOKE,t,(H,W)); a=np.clip(np.maximum(band,edge*0.8)*(0.55+0.9*sa)*0.85,0,1)*(1-protect)
    return a,srgb*255*0.22+np.float32([10,7,7])
V=CFG['strip_speed_px_per_frame']; X0=SH.free['strip_x0']    # strip position: x = X0 + V*p
def carousel(tile_fn,x,direction,v,fx=True):
    xi=int(round(x)); i=xi//1080; off=xi-i*1080
    T0,P0=tile_fn(i); T1,P1=tile_fn(i+1) if off>0 else (None,None)
    out=np.empty((640,1080,3),np.float32); prot=np.zeros((640,1080),np.float32)
    if direction>0:
        out[:,:1080-off]=T0[:,off:]; b=1080-off
        if off>0: out[:,1080-off:]=T1[:,:off]
        if P0 is not None: prot[:,:1080-off]=np.maximum(prot[:,:1080-off],P0[:,off:])
        if P1 is not None and off>0: prot[:,1080-off:]=np.maximum(prot[:,1080-off:],P1[:,:off])
    else:
        out[:,off:]=T0[:,:1080-off]; b=off
        if off>0: out[:,:off]=T1[:,1080-off:]
        if P0 is not None: prot[:,off:]=np.maximum(prot[:,off:],P0[:,:1080-off])
        if P1 is not None and off>0: prot[:,:off]=np.maximum(prot[:,:off],P1[:,1080-off:])
    L=int(round(0.25*v)) if fx else 0
    if L>=3: bl=cv2.blur(out,(L,1)); out=out*prot[...,None]+bl*(1-prot[...,None])
    if 0<off<1080 and fx:
        sh=0.35*np.exp(-((np.arange(1080,dtype=np.float32)-b)/9)**2)[None,:]*(1-prot); out=out*(1-sh[...,None])
    return np.clip(out,0,255),dict(tile=i,type='A' if i%2==0 else 'B',off=off,joint=b if 0<off<1080 else None),prot
def tile_screen_x(i_tile,info,direction):
    """screen x offset of tile i_tile this frame (None if not on screen)"""
    i,off=info['tile'],info['off']
    if i_tile==i: return -off if direction>0 else off
    if i_tile==i+1 and off>0: return 1080-off if direction>0 else off-1080
    return None
# ------------------------------------------------------------------ slot prep
def prep(slot):
    S_,shot,T0,a,b,cu,T0c=slot; t0=time.time(); P=range(a,b+1); k4=is4k(shot)
    cuk=readall(f'{CU}/hyenas_{cu}_3ft_realpixels_key85.mp4',1080,1920); cup=readall(f'{CU}/hyenas_{cu}_3ft_realpixels_placed.mp4',1080,1920)
    cum=readall(f'{CU}/hyenas_{cu}_3ft_matte.mp4',1080,1920,'gray'); n=len(cuk); assert n==NCU[cu]==len(cup)==len(cum),(cu,n)
    geo={}
    for g in range(n):
        _,f=YN.detect(cv2.cvtColor(cuk[g],cv2.COLOR_RGB2BGR)); ys=np.where(cum[g].max(1)>128)[0]
        geo[g]={'top':int(ys.min()) if len(ys) else None,'face':None if f is None else [float(v) for v in f[0][:4]]+[float(f[0][-1])]}
    ok=[g for g in geo if geo[g]['face']]; assert ok,('no face',cu)
    for g in geo:
        if geo[g]['face'] is None:
            j=min(ok,key=lambda q:abs(q-g)); geo[g]['face']=geo[j]['face'][:4]+[0.0]; geo[g]['face_interp']=j
    FC=smooth_face(geo,n)
    yc=float(np.median([geo[g]['face'][1]+0.55*geo[g]['face'][3] for g in range(n)]))
    base_y0=int(round(min(max(yc-BASE_OFF,8),1280-8)))
    zk=zoom_keys((b-a+1)/30)
    # wide sources
    lit1080=f'{T4}/{shot}/hyenas_perf_{shot}_lit_v4_4k_final_prores4444xq.mov' if k4 else f'{D3}/hyenas_perf_{shot}_lit_v4_final_prores4444xq.mov'
    rgba1080=f'{T4}/{shot}/hyenas_perf_{shot}_lit_v4_4k_subject_rgba_prores4444.mov' if k4 else f'{D3}/hyenas_perf_{shot}_lit_v4_subject_rgba_prores4444.mov'
    hires=f'{T4}/{shot}/hyenas_perf_{shot}_lit_v4_4k_2160_final_prores4444xq.mov' if k4 else lit1080
    halpha=f'{T4}/{shot}/work/comp4k_2160_alpha_ffv1.mkv' if k4 else rgba1080
    SC=2 if k4 else 1
    M=masks(shot); WF=sorted({wide_f(T0,p,NW[shot]) for p in P}); W4s=W4[shot]
    # measure (1080 lit file of the same source)
    R={'wide':[],'wide_bg':[],'cu':[],'cu_bg':[],'cup':[]}
    sq=Seq(lit1080,1080,1920,'rgb48le'); sa=Seq(rgba1080,1080,1920,'gray','alphaextract')
    for f in WF[::2]:
        w=sq.get(f).astype(np.float32)/257; al=sa.get(f).astype(np.float32)/255
        fe=cv2.resize(M['fe'][min(f,len(M['fe'])-1)].astype(np.uint8),(1080,1920),interpolation=cv2.INTER_NEAREST)
        R['wide'].append(stats(w,al*fe,inner(W4s[str(f)]['face']))); x,y,ww,hh=W4s[str(f)]['p1']; R['wide_bg'].append(w[y:y+hh,x:x+ww][al[y:y+hh,x:x+ww]<0.1].mean(0))
    sq.close(); sa.close()
    for g in sorted({cu_f(T0c,p,n) for p in P})[::2]:
        cm=cum[g].astype(np.float32)/255; fb=geo[g]['face']
        R['cu'].append(stats(cuk[g].astype(np.float32),cm,inner(fb))); R['cup'].append(stats(cup[g].astype(np.float32),cm,inner(fb)))
        R['cu_bg'].append(cuk[g][base_y0:base_y0+640][cm[base_y0:base_y0+640]<0.1].astype(np.float64).mean(0))
    MS={k:summ(v) for k,v in R.items()}; GP=grade_params(MS,MS['cup'])
    del cup
    CUM=cum
    # wide panels: top (his p1 framing, graded) per wide frame; bottom A (hyena framing plan) per preview frame
    runA=[r for r in PLAN if r['box']=='botA' and r['slot']==S_][0]; byp={fr['p']:fr for fr in runA['frames']}
    topA={}; botA={}; tbA={}
    sq=Seq(hires,1080*SC,1920*SC,'rgb48le'); sa=Seq(halpha,1080*SC,1920*SC,'gray',None if k4 else 'alphaextract')
    for f in WF:
        w=sq.get(f).astype(np.float32)/65535; al=sa.get(f).astype(np.float32)/255; H_,W_=w.shape[:2]
        al=cv2.GaussianBlur(al,(0,0),0.75*SC); fi=min(f,len(M['fe'])-1)
        fe=cv2.resize(M['fe'][fi].astype(np.uint8),(W_,H_),interpolation=cv2.INTER_NEAREST); fe=cv2.GaussianBlur(cv2.dilate(fe,np.ones((10*SC+1,)*2,np.uint8)).astype(np.float32),(0,0),2*SC)
        hy=cv2.resize(M['hy'][fi].astype(np.uint8),(W_,H_),interpolation=cv2.INTER_NEAREST); hy=cv2.GaussianBlur(cv2.dilate(hy,np.ones((3*SC+1,)*2,np.uint8)).astype(np.float32),(0,0),SC)
        g_=grade(w,al,fe,hy,GP)*255; r=W4s[str(f)]
        x,y,ww,hh=[SC*v for v in r['p1']]; topA[f]=cv2.resize(g_[y:y+hh,x:x+ww],(1080,640),interpolation=cv2.INTER_AREA if ww>=1080 else cv2.INTER_LANCZOS4).astype(np.float16)
        fx,fy,fw,fh=r['face']; s=1080/r['p1'][2]; tbA[f]=((fx-r['p1'][0])*s,(fy-r['p1'][1])*s,fw*s,fh*s)
        gb=None
        for p in P:
            if byp[p]['f']==f:
                if gb is None: gb=np.clip(w*GP['sbal']*GP['sG'],0,1)*255   # v3: bottom = plate light match only (no subject-grade branch leaking onto the hyena)
                botA[p]=render_win(gb,byp[p]['win'],SC,0,False).astype(np.float16)
        del gb
        del w,al,g_
    sq.close(); sa.close()
    RUNS={}
    for r in PLAN:
        if r['slot']==S_ and r['box'] in ('topB','botB'):
            r['_fr']={fr['p']:fr for fr in r['frames']}; RUNS.setdefault(('top' if r['box']=='topB' else 'bot',S_),[]).append(r)
    print(f'prep {S_} {shot}/{cu} 4k={k4} wideF={len(WF)} cuN={n} base_y0={base_y0} {time.time()-t0:.0f}s',flush=True)
    mot,MINFO=MOT.plan_motion(a,b,lambda p_:geo[cu_f(T0c,p_,n)]['face'][:4],base_y0)
    return dict(minfo=MINFO,cum=CUM,mot=mot,S=S_,shot=shot,cu=cu,T0=T0,T0c=T0c,a=a,b=b,k4=k4,cuk=cuk,n=n,geo=geo,FC=FC,base_y0=base_y0,zk=zk,MS=MS,GP={k:(v.tolist() if hasattr(v,'tolist') else v) for k,v in GP.items()},
                topA=topA,botA=botA,tbA=tbA,byp=byp,RUNS=RUNS,src_hires=hires,src_alpha=halpha,lit1080=lit1080)
# reference: test v26 framed the close-up at rows 580-1220 => keep the same face placement in every slot
_g=readall(f"{CU}/hyenas_{SH.free['reference_closeup']}_3ft_realpixels_key85.mp4",1080,1920); _y=[]
for im in _g:
    _,f=YN.detect(cv2.cvtColor(im,cv2.COLOR_RGB2BGR))
    if f is not None: _y.append(f[0][1]+0.55*f[0][3])
BASE_OFF=float(np.median(_y))-CFG['base_face_row']; del _g
print('BASE_OFF',round(BASE_OFF,1),flush=True)
# ------------------------------------------------------------------ main stream
def slot_at(p):
    for s in SLOTS:
        if s[3]<=p<=s[4]: return s
    return None
enc=subprocess.Popen([FF,'-v','error','-n','-f','rawvideo','-pix_fmt','rgb48le','-s','1080x1920','-r',str(CFG['fps']),'-i','-','-sws_flags',ACC,*CFG['encoder'],'-r',str(CFG['fps']),OUT_VIDEO],stdin=subprocess.PIPE)
v6=Seq(str(SH.path('base_timeline')),1080,1920,'rgb24')
LOG=[]; SD=None; NP=int(SH.free['n_frames']); PR=range(NP) if not args.range else range(int(args.range.split('-')[0]),int(args.range.split('-')[1])+1); t_start=time.time(); facecrops={}
for p in PR:
    base=v6.get(p); sl=slot_at(p)
    if sl is None or (ONLY and sl[0] not in ONLY):
        enc.stdin.write((base.astype(np.uint16)*257).tobytes()); LOG.append({'p':p,'seg':'cutaway' if sl is None else 'v6c(skipped slot)'}); continue
    if SD is None or SD['S']!=sl[0]:
        SD=None; SD=prep(sl)
    S_=SD['S']; f=wide_f(SD['T0'],p,NW[SD['shot']]); g=cu_f(SD['T0c'],p,SD['n'])
    Wt=SD['topA'][f].astype(np.float32); Wb=SD['botA'][p].astype(np.float32); tb=SD['tbA'][f]
    pt=np.zeros((640,1080),np.float32); fx,fy,fw,fh=tb
    cv2.ellipse(pt,(int(fx+fw/2),int(fy+fh/2)),(int(fw*1.1),int(fh*1.1)),0,0,360,1.0,-1); pt=cv2.GaussianBlur(pt,(0,0),8)
    ptA=v4lib.face_mask(tb,shape=(640,1080),pad=0.6,feather=8)
    Bt,ntop,utop=box_B('top',S_,p,SD['RUNS']); Bb,nbot,ubot=box_B('bot',S_,p,SD['RUNS'])
    x=X0+V*p
    top,ti,_=carousel(lambda i:(Wt,pt) if i%2==0 else (Bt,None),x,+1,V)
    bot,bi,_=carousel(lambda i:(Wb,None) if i%2==0 else (Bb,None),x,-1,V,fx=False)   # v3: no motion blur / joint shadow on the bottom strip
    _,_,fsp=carousel(lambda i:(np.zeros((640,1080,3),np.float32),ptA if i%2==0 else None),x,+1,0)
    src0=SD['cuk'][g]; Mi,info,mfb=mid_matrix(SD,g,p)
    src,lb=add_lasers(src0,SD['cum'][g],SD['geo'][g]['face'],p/30.0)       # v2: laser rig in the plate, behind him (matte-protected)
    las_on_him=float(lb[SD['cum'][g]>20].max()) if (SD['cum'][g]>20).any() else 0.0
    mid=cv2.warpAffine(src,Mi,(1080,640),flags=cv2.INTER_LANCZOS4|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REFLECT).astype(np.float32)
    mid0=cv2.warpAffine(src0,Mi,(1080,640),flags=cv2.INTER_LANCZOS4|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REFLECT).astype(np.float32)   # delivered, no lasers
    can=np.concatenate([top,mid,bot],0)
    prot=v4lib.face_mask(mfb,pad=0.6,feather=8); prot[:640]=np.maximum(prot[:640],fsp)
    al,col=A_alpha(p,prot); al[1280:]=0.0; out=can*(1-al[...,None])+col*al[...,None]
    x0,y0,x1,y1=[int(round(vv)) for vv in (mfb[0]-0.1*mfb[2],mfb[1]-0.1*mfb[3],mfb[0]+1.1*mfb[2],mfb[1]+1.1*mfb[3])]
    x0,y0,x1,y1=max(x0,0),max(y0,640),min(x1,1080),min(y1,1280)
    mx=int(np.abs(np.round(out[y0:y1,x0:x1])-np.round(mid0[y0-640:y1-640,x0:x1])).max())
    o16=np.clip(np.round(out*257),0,65535).astype(np.uint16); enc.stdin.write(o16.tobytes())
    # hyena face on screen this frame (per tile on screen)
    hyv=[]
    for panel,info_,direction,tiles in (('top',ti,+1,{'B':utop}),('bot',bi,-1,{'A':[(None,SD['byp'][p])],'B':ubot})):
        for i_tile in (info_['tile'],info_['tile']+1):
            sx=tile_screen_x(i_tile,info_,direction)
            if sx is None: continue
            typ='A' if i_tile%2==0 else 'B'
            for (r,fr) in tiles.get(typ,[]):
                if r is not None and not r['hyena']: continue
                hb=fr.get('head_tile')
                if hb is None: hyv.append(dict(panel=panel,tile=typ,src=(r['name'] if r else 'wide hyena')[:40],head=None)); continue
                vis=max(0,min(hb[2]+sx,1080)-max(hb[0]+sx,0))/max(hb[2]-hb[0],1e-6)
                hyv.append(dict(panel=panel,tile=typ,src=(r['name'] if r else 'wide hyena')[:40],inside_tile=fr['inside'],vis_frac=round(vis,3),pillar=fr.get('pillar',False)))
    LOG.append({'p':p,'seg':S_,'shot':SD['shot'],'cu':SD['cu'],'wide_f':f,'cu_f':g,'strip_x':round(x,1),'top':ti,'bot':bi,'top_B':ntop,'bot_B':nbot,'mid':info,'mid_face_box':[x0,y0,x1,y1],'mid_face_maxdiff_vs_warped_delivered':mx,'laser_on_him_max':las_on_him,'laser_max':round(float(lb.max()),3),'hyena':hyv})
    if p==SD['b'] or p==PR[-1]:
        json.dump({'slot':S_,'shot':SD['shot'],'cu':SD['cu'],'wide_4k':SD['k4'],'wide_hires':SD['src_hires'],'wide_alpha':SD['src_alpha'],'measure_lit1080':SD['lit1080'],'base_y0':SD['base_y0'],'motion':SD['minfo'],'measure':SD['MS'],'grade':SD['GP'],'cu_geom':SD['geo']},open(OUT/f'slot_{S_}.json','w'),indent=0)
        print(f'{S_} done p{SD["a"]}-{p} max mid face diff {max(r.get("mid_face_maxdiff_vs_warped_delivered",0) for r in LOG if r.get("seg")==S_)} elapsed {time.time()-t_start:.0f}s',flush=True)
        SD=None
enc.stdin.close(); enc.wait(); v6.close()
json.dump(LOG,open(OUT/'build_log_full.json','w'),indent=0)
print('ENCODE RC',enc.returncode,'frames',len(LOG),'max mid face diff',max(r.get('mid_face_maxdiff_vs_warped_delivered',0) for r in LOG),flush=True)
