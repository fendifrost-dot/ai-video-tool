"""Face track the SDR take excerpt with MediaPipe FaceLandmarker (IMAGE mode on a moving ROI so the small face
is big enough). Writes work/face_track.json: per 24p frame face centre (x,y), face height, mouth opening
(inner-lip gap / face height). Coordinates in 1080x1920 px."""
import cv2, json, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
SRC='work/take_cam12-62_sdr_24p.mp4'
lm=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
    base_options=BaseOptions(model_asset_path='/workspace/ysl_lipsync_slip/models/face_landmarker.task'),num_faces=1,
    min_face_detection_confidence=0.3,min_face_presence_confidence=0.3))
def det(f,x0,y0,S):
    x0=int(np.clip(x0,0,1080-S)); y0=int(np.clip(y0,0,1920-S))
    roi=cv2.resize(f[y0:y0+S,x0:x0+S],(512,512))
    r=lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(roi,cv2.COLOR_BGR2RGB)))
    if not r.face_landmarks: return None
    return np.array([[x0+q.x*S,y0+q.y*S] for q in r.face_landmarks[0]])
cap=cv2.VideoCapture(SRC); out=[]; i=0; prev=None
while True:
    ok,f=cap.read()
    if not ok: break
    p=None
    if prev is not None:
        cx,cy,fh=prev; S=int(np.clip(fh*3.2,300,1080)); p=det(f,cx-S/2,cy-S/2,S)
    if p is None:
        for (x0,y0,S) in ((0,150,1080),(0,500,1080),(0,0,1080),(270,300,540),(0,300,540),(540,300,540)):
            p=det(f,x0,y0,S)
            if p is not None: break
    if p is not None:
        fh=float(np.linalg.norm(p[152]-p[10])); cx,cy=float(p[:,0].mean()),float(p[:,1].mean()); prev=(cx,cy,fh)
        out.append(dict(f=i,x=cx,y=cy,h=fh,mouth=float(np.linalg.norm(p[13]-p[14]))/fh))
    else: prev=None; out.append(dict(f=i,x=None,y=None,h=None,mouth=None))
    i+=1
json.dump(out,open('work/face_track.json','w'))
print('frames',i,'with face',sum(o['x'] is not None for o in out))
