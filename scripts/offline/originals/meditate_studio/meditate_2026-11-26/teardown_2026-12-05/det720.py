import cv2,numpy as np,mediapipe as mp,json
from mediapipe.tasks.python import vision, BaseOptions
det=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path='/Volumes/T7/Hyenas AVT edit/_avt_work/models/face_landmarker.task'),num_faces=4,min_face_detection_confidence=0.2))
def detect(i,roi=None):
    x0,y0,x1,y1=roi or (0,0,i.shape[1],i.shape[0]); c=i[y0:y1,x0:x1]
    for s in (1,2,3,4):
        j=cv2.resize(c,None,fx=s,fy=s,interpolation=cv2.INTER_CUBIC) if s>1 else c
        r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(cv2.cvtColor(j,cv2.COLOR_BGR2RGB))))
        if r.face_landmarks:
            out=[]
            for lm in r.face_landmarks:
                xs=np.array([p.x for p in lm])*(x1-x0)+x0; ys=np.array([p.y for p in lm])*(y1-y0)+y0; out.append([int(xs.min()),int(ys.min()),int(np.ptp(xs)),int(np.ptp(ys))])
            return out
    return []
res={}
for p,roi in [('s6_previz.png',(200,300,500,650)),('s8_demo_native.png',None),('s7_previz_raw6548_E.png',None),('b1_H1_hisfight.png',(200,150,600,600)),('b3_ending_X1.png',(200,150,600,600)),('s5_graded720.png',(250,600,420,850))]:
    i=cv2.imread(p); res[p]=detect(i,roi); print('FACE',p,res[p],flush=True)
json.dump(res,open('faces720.json','w'))
