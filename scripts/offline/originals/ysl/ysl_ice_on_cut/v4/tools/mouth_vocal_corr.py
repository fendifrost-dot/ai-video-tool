"""Per-spot mouth/vocal check, original Seedance vs v4 Pro, over the frames actually on screen (HIM range inside the v1 in/out).
Mouth patch = bounding box of where the v4 composite differs from the original (the re-driven mouth/jaw), padded, same box for both.
Mouth signal = 1st principal component of the grey patch over time (mouth open/close dominates it); also mouth motion energy.
Vocal signal = RMS of the Demucs vocal stem per 1/24 s at that frame's song time (song = (tl_frame+331)/24).
r0 = |Pearson r| at lag 0; best = max |r| over lags -3..+3 frames (+ = mouth lags the voice). Short spots (11-40 fr) are noisy; read
the orig-vs-pro difference, not the absolute value."""
import json,sys,cv2,numpy as np,soundfile as sf
sys.path.insert(0,'/workspace/ysl_ice_on_cut/v4/tools'); from composite_v4 import read
V4='/workspace/ysl_ice_on_cut/v4'; ROOT='/workspace/ysl_ice_on_cut'; FPS=24; T0=331
R=json.load(open(V4+'/work/edl_v4_resolved.json')); voc,sr=sf.read('/workspace/ysl_lipsync_test/vocals_full.wav')
if voc.ndim>1: voc=voc.mean(1)
def env(t): a=int(t*sr); return float(np.sqrt(np.mean(voc[a:a+sr//FPS]**2)))
def lagcorr(x,y,L=3):
    best=(0,0)
    for l in range(-L,L+1):
        a,b=(x[l:],y[:len(y)-l]) if l>=0 else (x[:l],y[-l:])
        if len(a)<6 or a.std()<1e-9 or b.std()<1e-9: continue
        r=abs(np.corrcoef(a,b)[0,1]); best=max(best,(r,l))
    return best
def r0(x,y): return abs(np.corrcoef(x,y)[0,1]) if x.std()>1e-9 and y.std()>1e-9 else 0.0
def pc1(P):
    X=P.reshape(len(P),-1); X=X-X.mean(0); u,s,vt=np.linalg.svd(X,full_matrices=False); return u[:,0]*s[0]
rows=[]
for s in R['segs']:
    if s['kind']!='pro': continue
    o=read(f"{ROOT}/media/{s['orig']}"); p=read(f"{V4}/media/{s['file']}")
    a=max(s['him'][0],s['src_in']); b=min(s['him'][1],s['src_out'])
    D=sum(cv2.GaussianBlur(np.abs(o[i].astype(np.float32)-p[i].astype(np.float32)).mean(2),(0,0),3) for i in range(a,b))
    ys,xs=np.nonzero(D>0.25*D.max()); y0,y1,x0,x1=ys.min(),ys.max()+1,xs.min(),xs.max()+1
    py,px=max(4,(y1-y0)//4),max(4,(x1-x0)//4); y0,y1,x0,x1=max(0,y0-py),min(1280,y1+py),max(0,x0-px),min(720,x1+px)
    e=np.array([env((s['start']+n-s['src_in']+T0)/FPS) for n in range(a,b)])
    de=np.abs(np.diff(e))
    out=dict(tag=s['tag'],frames=b-a,box=[int(x0),int(y0),int(x1-x0),int(y1-y0)])
    for nm,V in (('orig',o),('pro',p)):
        P=np.array([cv2.resize(cv2.cvtColor(V[i][y0:y1,x0:x1],cv2.COLOR_BGR2GRAY),(24,24)).astype(np.float32) for i in range(a,b)])
        sig=pc1(P); mot=np.abs(np.diff(P,axis=0)).mean((1,2))
        rb,lb=lagcorr(sig,e)
        out[nm]=dict(r0=round(r0(sig,e),2),best=round(rb,2),lag=lb,motion_r=round(r0(mot,de),2),motion=round(float(mot.mean()),2))
    rows.append(out)
json.dump(rows,open(V4+'/work/mouth_vocal_corr.json','w'),indent=1)
print('| spot | on-screen fr | orig r0 | Pro r0 | orig best (lag) | Pro best (lag) | orig motion r | Pro motion r | mouth motion orig->Pro |')
print('|---|---|---|---|---|---|---|---|---|')
for x in rows:
    o,p=x['orig'],x['pro']
    print(f"| {x['tag']} | {x['frames']} | {o['r0']:.2f} | {p['r0']:.2f} | {o['best']:.2f} ({o['lag']:+d}) | {p['best']:.2f} ({p['lag']:+d}) | {o['motion_r']:.2f} | {p['motion_r']:.2f} | {o['motion']:.2f} -> {p['motion']:.2f} |")
