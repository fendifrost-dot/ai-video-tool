"""Mouth opening via MediaPipe FaceLandmarker on an upscaled crop around the re-synced mouth (full frames are too small/dark for it).
openness = inner-lip gap (lmk 13-14) / mouth width (61-291). Correlated with the vocal-stem RMS envelope at each frame's song time."""
import json,sys,cv2,numpy as np,soundfile as sf,mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
sys.path.insert(0,'/workspace/ysl_ice_on_cut/v4/tools'); from composite_v4 import read
V4='/workspace/ysl_ice_on_cut/v4'; ROOT='/workspace/ysl_ice_on_cut'; FPS=24; T0=331
R=json.load(open(V4+'/work/edl_v4_resolved.json')); rep=json.load(open(V4+'/work/composite_report.json'))
voc,sr=sf.read('/workspace/ysl_lipsync_test/vocals_full.wav'); voc=voc.mean(1) if voc.ndim>1 else voc
env=lambda t: float(np.sqrt(np.mean(voc[int(t*sr):int(t*sr)+sr//FPS]**2)))
det=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path='/workspace/ysl_lipsync_slip/models/face_landmarker.task'),
    num_faces=1,min_face_detection_confidence=0.2,min_face_presence_confidence=0.2,min_tracking_confidence=0.2))
def openness(img,box,half):
    x0,y0,x1,y1=box; cx,cy=(x0+x1)//2,(y0+y1)//2-half//3
    a,b=max(0,cx-half),max(0,cy-half); c=img[b:b+2*half,a:a+2*half]
    c=cv2.resize(c,(768,768),interpolation=cv2.INTER_CUBIC)
    lab=cv2.cvtColor(c,cv2.COLOR_BGR2LAB); lab[...,0]=cv2.createCLAHE(2.0,(8,8)).apply(lab[...,0]); c=cv2.cvtColor(lab,cv2.COLOR_LAB2BGR)
    r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(c,cv2.COLOR_BGR2RGB)))
    if not r.face_landmarks: return np.nan
    L=r.face_landmarks[0]; d=lambda i,j: np.hypot(L[i].x-L[j].x,L[i].y-L[j].y)
    return d(13,14)/max(d(61,291),1e-6)
def corr(x,e,L=3):
    ok=~np.isnan(x); best=(np.nan,0); r0=np.nan
    for l in range(-L,L+1):
        xs=np.roll(x,-l); m=ok&np.roll(ok,-l); idx=np.arange(len(x)); m&=(idx+l>=0)&(idx+l<len(x))
        if m.sum()<6 or np.nanstd(xs[m])<1e-6: continue
        r=np.corrcoef(xs[m],e[m])[0,1]
        if l==0: r0=r
        if np.isnan(best[0]) or r>best[0]: best=(r,l)
    return r0,best
rows=[]
for s in R['segs']:
    if s['kind']!='pro': continue
    t=s['tag']; o=read(f"{ROOT}/media/{s['orig']}"); p=read(f"{V4}/media/{s['file']}"); box=rep[t]['roi']
    a=max(s['him'][0],s['src_in']); b=min(s['him'][1],s['src_out'])
    e=np.array([env((s['start']+n-s['src_in']+T0)/FPS) for n in range(a,b)])
    res=dict(tag=t,frames=b-a)
    for half in (90,130,180):
        so=np.array([openness(o[i],box,half) for i in range(a,b)]); sp=np.array([openness(p[i],box,half) for i in range(a,b)])
        if (~np.isnan(sp)).mean()>=0.6: break
    res['crop']=half; res['det_orig']=round(float((~np.isnan(so)).mean()),2); res['det_pro']=round(float((~np.isnan(sp)).mean()),2)
    for nm,x in (('orig',so),('pro',sp)):
        r0,(rb,lb)=corr(x,e); res[nm]=dict(r0=None if np.isnan(r0) else round(float(r0),2),best=None if np.isnan(rb) else round(float(rb),2),lag=int(lb),
                                         open_sd=None if np.isnan(x).all() else round(float(np.nanstd(x)),3))
    rows.append(res); print(res,flush=True)
json.dump(rows,open(V4+'/work/mouth_vocal_lmk.json','w'),indent=1)
