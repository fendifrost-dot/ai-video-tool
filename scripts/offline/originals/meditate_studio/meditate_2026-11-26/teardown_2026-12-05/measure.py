import cv2, numpy as np, json, glob, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
M='/Volumes/T7/Hyenas AVT edit/_avt_work/models/face_landmarker.task'
det=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=M),num_faces=3,min_face_detection_confidence=0.3))
def load(p):
    i=cv2.imread(p,-1); a=None
    if i.dtype==np.uint16: i=(i/257).astype(np.uint8)
    if i.ndim==3 and i.shape[2]==4: a=i[:,:,3]; i=np.ascontiguousarray(i[:,:,:3])
    return i,a
def face(i):
    H,W=i.shape[:2]; best=None
    # detect on tiles at 2 scales so small faces in 4K are found
    for s in (1.0,):
        tiles=[(0,0,W,H)]
        if H>1500: tiles+=[(x,y,min(W,x+W//2+W//4),min(H,y+H//3+H//6)) for y in range(0,H,H//4) for x in (0,W//4,W//2)]
        for x0,y0,x1,y1 in tiles:
            c=np.ascontiguousarray(cv2.cvtColor(i[y0:y1,x0:x1],cv2.COLOR_BGR2RGB))
            r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=c))
            for lm in r.face_landmarks:
                xs=np.array([p.x for p in lm])*(x1-x0)+x0; ys=np.array([p.y for p in lm])*(y1-y0)+y0
                b=(xs.min(),ys.min(),xs.max()-xs.min(),ys.max()-ys.min())
                if best is None or b[2]>best[2]: best=b
            if best is not None and (x1-x0)<W: break
        if best is not None: break
    return None if best is None else [int(v) for v in best]
raw,_=load('s0_raw4k.png'); rf=face(raw); print('raw face',rf)
out={}
for p in sorted(glob.glob('s*.png'))+sorted(glob.glob('b*.png')):
    i,a=load(p); f=face(i); H,W=i.shape[:2]; r={'size':f'{W}x{H}'}
    if a is not None:
        ys=np.where(a.max(1)>128)[0]; r['figure_h_pct']=round(100*(ys.max()-ys.min())/H,1) if len(ys) else None
    if f is not None:
        x,y,w,h=f; r['face_box']=f; r['face_w_px']=w; r['face_h_pct_of_frame']=round(100*h/H,2)
        c=cv2.cvtColor(i[y:y+h,x:x+w],cv2.COLOR_BGR2GRAY).astype(np.float32)
        lv=cv2.Laplacian(c,cv2.CV_32F).var(); r['lapvar_face']=round(float(lv),1)
        X,Y,Wd,Hd=rf; rc=cv2.cvtColor(raw[Y:Y+Hd,X:X+Wd],cv2.COLOR_BGR2GRAY).astype(np.float32)
        rs=cv2.resize(rc,(w,h),interpolation=cv2.INTER_AREA); rl=cv2.Laplacian(rs,cv2.CV_32F).var()
        r['detail_vs_raw_at_same_size']=round(float(lv/rl),2)
        r['noise_face']=round(float((c-cv2.GaussianBlur(c,(0,0),1.2)).std()),2)
    out[p]=r; print(p,r,flush=True)
json.dump(out,open('measure.json','w'),indent=1)
