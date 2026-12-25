import json, subprocess, wave, hashlib, glob, numpy as np, cv2, onnxruntime as ort
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
R='/Users/workhard/avt_work/meditate_2026-11-26'; W=R+'/renders_reseq_2026-12-05'; X=W+'/plate4k_v1'
pl=json.load(open(W+'/bundle/plan.json')); P=pl['pieces']; FACE=json.load(open(W+'/fix_v2/build_report.json'))['faces']
M=X+'/meditate_reseq_plate4k_v1_2160_prores422hq_master.mov'; PH=X+'/meditate_reseq_plate4k_v1_1080_phone.mp4'; RV=X+'/meditate_reseq_plate4k_v1_1080_review.mp4'
OUT={}
def probe(p): return json.loads(subprocess.run(['ffprobe','-v','error','-count_packets','-show_entries','stream=codec_name,profile,width,height,pix_fmt,nb_read_packets,sample_rate,channels:format=duration,size,bit_rate','-of','json',p],capture_output=True,text=True).stdout)
for p in (M,PH,RV): OUT['probe_'+p.split('_')[-1]]=probe(p)
# audio
w=wave.open(pl['song']); ref=w.readframes(w.getnframes()); sr=w.getframerate()
pcm=subprocess.run(['ffmpeg','-v','error','-i',M,'-map','0:a','-f','s16le','-'],stdout=subprocess.PIPE).stdout
OUT['audio_master']=dict(song_bytes=len(ref),master_bytes=len(pcm),song_part_identical=pcm[:len(ref)]==ref,tail_all_zero=not any(pcm[len(ref):]),md5_song=hashlib.md5(ref).hexdigest(),md5_master_head=hashlib.md5(pcm[:len(ref)]).hexdigest())
r=np.frombuffer(ref,np.int16).reshape(-1,2).mean(1)
for nm,p in (('phone',PH),('review',RV)):
    a=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',p,'-map','0:a','-f','s16le','-ac','2','-ar','48000','-'],stdout=subprocess.PIPE).stdout,np.int16).reshape(-1,2).mean(1)
    lags={}
    for t in (10,60,120):
        s=int(t*sr); seg=r[s:s+sr*2]; best=max(range(-200,201),key=lambda L: float(np.dot(seg,a[s+L:s+L+len(seg)])))
        lags[t]=best
    OUT['audio_'+nm+'_lag_samples']=lags
# cuts / frames: thumbnails of master vs fix v2 (same frames, same framing)
def thumbs(p,vf='scale=72:128'):
    return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',p,'-map','0:v','-vf',vf+',format=gray','-f','rawvideo','-'],stdout=subprocess.PIPE).stdout,np.uint8).reshape(-1,128,72).astype(np.float32)
tm=thumbs(M); tf=thumbs(W+'/fix_v2/video_nolabel.mp4')
OUT['frames']=dict(master=len(tm),fixv2=len(tf),plan=sum(q['n'] for q in P)+531)
cor=np.array([np.corrcoef(a.ravel(),b.ravel())[0,1] for a,b in zip(tm,tf)])
pieces=[]; f=0
for q in P+[dict(id='end',slot='end',t='ending',n=531)]:
    c=cor[f:f+q['n']]; pieces.append((q['id'],q['slot'],q['t'],round(float(c.min()),3),round(float(c.mean()),3))); f+=q['n']
OUT['corr_vs_fixv2_per_piece']=pieces
dm=np.abs(np.diff(tm,axis=0)).mean((1,2)); df=np.abs(np.diff(tf,axis=0)).mean((1,2))
bounds=np.cumsum([q['n'] for q in P])
OUT['cut_check']=dict(n_bounds=len(bounds),master_cutdiff_at_bounds_median=round(float(np.median(dm[bounds-1])),2),fixv2_cutdiff_at_bounds_median=round(float(np.median(df[bounds-1])),2),master_within_median=round(float(np.median(dm)),2))
json.dump(OUT,open(X+'/checks_a.json','w'),indent=1,default=str); print('part A done',flush=True)
# identity (ArcFace) + SSIM vs camera
det=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path='/Volumes/T7/Hyenas AVT edit/_avt_work/models/face_landmarker.task'),num_faces=1,min_face_detection_confidence=0.3))
arc=ort.InferenceSession('/Volumes/T7/Hyenas AVT edit/_avt_work/models/arcface_w600k_r50.onnx'); iname=arc.get_inputs()[0].name
TPL=np.array([[38.2946,51.6963],[73.5318,51.5014],[56.0252,71.7366],[41.5493,92.3655],[70.7299,92.2041]],np.float32)
def lm5(img,box):
    x,y,w,h=box; m=int(w*0.8); x0=max(0,int(x-m)); y0=max(0,int(y-m)); c=img[y0:int(y+h+m),x0:int(x+w+m)]
    sc=512/max(c.shape[:2]) if max(c.shape[:2])<512 else 1.0; c2=cv2.resize(c,None,fx=sc,fy=sc,interpolation=cv2.INTER_CUBIC) if sc!=1 else c
    r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(cv2.cvtColor(c2,cv2.COLOR_BGR2RGB))))
    if not r.face_landmarks: return None
    L=r.face_landmarks[0]; pt=lambda i: np.array([L[i].x*c2.shape[1]/sc+x0,L[i].y*c2.shape[0]/sc+y0])
    return np.array([(pt(33)+pt(133))/2,(pt(362)+pt(263))/2,pt(1),pt(61),pt(291)],np.float32)
def emb(img,box):
    p=lm5(img,box)
    if p is None: return None
    A,_=cv2.estimateAffinePartial2D(p,TPL); f=cv2.warpAffine(img,A,(112,112),flags=cv2.INTER_AREA)
    x=((cv2.cvtColor(f,cv2.COLOR_BGR2RGB).astype(np.float32)-127.5)/127.5).transpose(2,0,1)[None]; e=arc.run(None,{iname:x})[0][0]; return e/np.linalg.norm(e)
def mframe(i):
    return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',M,'-vf',f"select='eq(n\\,{i})'",'-fps_mode','passthrough','-frames:v','1','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE).stdout,np.uint8).reshape(3840,2160,3)
def ssim(a,b):
    C1=(0.01*255)**2; C2=(0.03*255)**2; g=lambda x: cv2.GaussianBlur(x,(0,0),1.5); ma,mb=g(a),g(b); va=g(a*a)-ma*ma; vb=g(b*b)-mb*mb; cv=g(a*b)-ma*mb
    return float((((2*ma*mb+C1)*(2*cv+C2))/((ma*ma+mb*mb+C1)*(va+vb+C2))).mean())
ids=[]; starts={}; f=0
for q in P: starts[q['id']]=f; f+=q['n']
for q in P:
    if not (q['t']=='cam' and q['cam']=='built' and q['slot'] in ('B1','C9','C13','D3','E4','E12')): continue
    rows=[]
    for n in (2,q['n']//2,q['n']-3):
        j=q['k']+1+n; cam=cv2.imread(f"{R}/rap/{q['slot']}/take_pillow/f_{j:04d}.png"); Mf=np.load(f"{X}/geom/M_{q['id']}_{n:03d}.npy"); o=mframe(starts[q['id']]+n)
        bx,by,bw,bh=FACE[q['slot']]; pts=np.array([[bx,by,1],[bx+bw,by+bh,1]])@Mf.T; ob=[pts[0,0],pts[0,1],pts[1,0]-pts[0,0],pts[1,1]-pts[0,1]]
        ec=emb(cam,FACE[q['slot']]); eo=emb(o,ob)
        # structure vs camera warped with the same transform (one Lanczos), colour-fitted
        ide=cv2.warpAffine(cam,Mf[:2],(2160,3840),flags=cv2.INTER_LANCZOS4)
        x,y,w,h=[int(v) for v in ob]; x,y,w,h=x+w//6,y+h//6,w*2//3,h*2//3
        a=o[y:y+h,x:x+w].reshape(-1,3).astype(np.float64); b=ide[y:y+h,x:x+w].reshape(-1,3).astype(np.float64)
        A_,_,_,_=np.linalg.lstsq(np.c_[b,np.ones(len(b))],a,rcond=None); bf=np.clip(np.c_[b,np.ones(len(b))]@A_,0,255).reshape(h,w,3).astype(np.uint8)
        gs=cv2.cvtColor(o[y:y+h,x:x+w],cv2.COLOR_BGR2GRAY).astype(np.float32); gi=cv2.cvtColor(bf,cv2.COLOR_BGR2GRAY).astype(np.float32)
        rows.append(dict(n=n,arcface_cos=None if ec is None or eo is None else round(float(ec@eo),4),ssim_face=round(ssim(gs,gi),4),psnr=round(float(10*np.log10(255**2/((gs-gi)**2).mean())),2),scale=round(float(np.sqrt(abs(np.linalg.det(Mf[:2,:2])))),3)))
    OUT.setdefault('identity_built',{})[q['slot']]=rows; print(q['slot'],rows,flush=True)
# non-pushed slot: A1 (raw 6547, zoom 1.0) vs the camera decode, whole frame + face
q=P[0]; cams=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-ss',f"{q['ss']:.5f}",'-i',q['src'],'-frames:v','30','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE).stdout,np.uint8).reshape(-1,3840,2160,3)
rows=[]
for n in (3,15,27):
    o=mframe(n); c=cams[n]; b=FACE['E4']; ec=emb(c,b); eo=emb(o,b)
    x,y,w,h=b; g1=cv2.cvtColor(o[y:y+h,x:x+w],cv2.COLOR_BGR2GRAY).astype(np.float32); g2=cv2.cvtColor(c[y:y+h,x:x+w],cv2.COLOR_BGR2GRAY).astype(np.float32)
    G1=cv2.cvtColor(cv2.resize(o,(540,960),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY).astype(np.float32); G2=cv2.cvtColor(cv2.resize(c,(540,960),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY).astype(np.float32)
    rows.append(dict(n=n,ssim_face_native=round(ssim(g1,g2),4),psnr_face=round(float(10*np.log10(255**2/((g1-g2)**2).mean())),2),ssim_full_frame=round(ssim(cv2.cvtColor(o,cv2.COLOR_BGR2GRAY).astype(np.float32),cv2.cvtColor(c,cv2.COLOR_BGR2GRAY).astype(np.float32)),4),arcface_cos=None if ec is None or eo is None else round(float(ec@eo),4)))
OUT['A1_nonpushed_vs_camera']=rows; print('A1',rows)
rep=[]; [rep.extend(json.load(open(p))) for p in glob.glob(X+'/built_report_*.json')]
OUT['built_mouth']={r['slot']+'_'+r['id']:(r['mouth_best_lag'],r['mouth_corr'],r['his_scale_4k'],r['zoom']) for r in rep}
json.dump(OUT,open(X+'/checks.json','w'),indent=1,default=str); print('ALL CHECKS DONE')
