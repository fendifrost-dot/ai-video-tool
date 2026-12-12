import cv2, numpy as np, json, subprocess, mediapipe as mp, os
from mediapipe.tasks.python import vision, BaseOptions
N='/Users/workhard/avt_work/meditate_2026-11-26'; P=N+'/pq_review_2026-12-06'; IN=P+'/in'
M='/Volumes/T7/Hyenas AVT edit/_avt_work/models/face_landmarker.task'
det=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=M),num_faces=2,min_face_detection_confidence=0.3))
CLIPS={'delivered':IN+'/E6_as_delivered_720.mp4','fx':IN+'/E6fx_fixed_same_framing_720.mp4','fz':IN+'/E6fz_fixed_pushed_in_720.mp4'}
def frames(p):
    r=subprocess.run(['ffmpeg','-v','error','-i',p,'-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE,check=True).stdout
    return np.frombuffer(r,np.uint8).reshape(-1,1280,720,3)
def cam(i): return cv2.imread(f'{N}/rap/E6/take_raw/k_{2776+i}.png')   # i=1..53
def detect(img,sc=1.0):
    h,w=img.shape[:2]; res=None
    for s in ([sc] if sc!=1.0 else [1,3]):
        j=cv2.resize(img,None,fx=s,fy=s,interpolation=cv2.INTER_CUBIC if s>1 else cv2.INTER_AREA) if s!=1 else img
        r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(cv2.cvtColor(j,cv2.COLOR_BGR2RGB))))
        if r.face_landmarks:
            lm=r.face_landmarks[0]; xs=np.array([p.x for p in lm])*w; ys=np.array([p.y for p in lm])*h
            return [float(xs.min()),float(ys.min()),float(xs.max()-xs.min()),float(ys.max()-ys.min())]
    return None
def inset(b,f=0.15):
    x,y,w,h=b; return [int(round(x+f*w)),int(round(y+f*h)),max(int(round(w*(1-2*f))),8),max(int(round(h*(1-2*f))),8)]
def grey(img,b): x,y,w,h=b; return cv2.cvtColor(img[max(y,0):y+h,max(x,0):x+w],cv2.COLOR_BGR2GRAY).astype(np.float32)
def lapn(g,blur=0):
    if blur: g=cv2.GaussianBlur(g,(0,0),blur)
    m=g.mean()+1e-6; return float(cv2.Laplacian(g,cv2.CV_32F).var()/(m*m))
def detect_crop(img,cx,cy,half,ups=(1,2)):
    h,w=img.shape[:2]; x0=int(max(cx-half,0)); y0=int(max(cy-half,0)); x1=int(min(cx+half,w)); y1=int(min(cy+half,h)); c=img[y0:y1,x0:x1]
    for s in ups:
        j=cv2.resize(c,None,fx=s,fy=s,interpolation=cv2.INTER_CUBIC) if s>1 else c
        r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(cv2.cvtColor(j,cv2.COLOR_BGR2RGB))))
        if r.face_landmarks:
            lm=r.face_landmarks[0]; xs=np.array([p.x for p in lm])*j.shape[1]/s+x0; ys=np.array([p.y for p in lm])*j.shape[0]/s+y0
            return [float(xs.min()),float(ys.min()),float(xs.max()-xs.min()),float(ys.max()-ys.min())]
    return None
def find_face(img):
    h,w=img.shape[:2]
    for cy in range(200,h-100,150):
        for cx in (200,360,520):
            b=detect_crop(img,cx,cy,170,(3,4))
            if b is not None and 25<b[2]<400: return b
    return None
