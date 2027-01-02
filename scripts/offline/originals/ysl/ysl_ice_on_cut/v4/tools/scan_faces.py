import json,cv2,numpy as np,mediapipe as mp,sys
from mediapipe.tasks.python import vision, BaseOptions
ROOT='/workspace/ysl_ice_on_cut'
lm=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path='/workspace/ysl_lipsync_slip/models/face_landmarker.task'),num_faces=3,min_face_detection_confidence=0.3,min_face_presence_confidence=0.3,running_mode=vision.RunningMode.IMAGE))
cold=json.load(open(ROOT+'/analysis/edl_v1_resolved.json'))['cold']
out={}
for i,s in enumerate(cold):
  if not s['lipsync']: continue
  c=cv2.VideoCapture(ROOT+'/media/'+s['file']); fr=[];k=0
  while True:
    ok,f=c.read()
    if not ok:break
    fr.append(f)
  rows=[];prev=None
  for n in range(s['src_in'],s['src_out']):
    f=fr[n];g=cv2.resize(cv2.cvtColor(f,cv2.COLOR_BGR2GRAY),(90,160)).astype(float)
    cut=float(np.abs(g-prev).mean()) if prev is not None else 0; prev=g
    r=lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(f,cv2.COLOR_BGR2RGB)))
    faces=[]
    for L in r.face_landmarks:
      P=np.array([[q.x*720,q.y*1280] for q in L]); faces.append([round(float(P[:,0].mean())),round(float(P[:,1].mean())),round(float(np.linalg.norm(P[33]-P[263])))])
    rows.append(dict(n=n,cut=round(cut,1),faces=faces))
  out[f"{i}_{s['key']}"]=rows
  print(i,s['key'],'frames',s['src_in'],s['src_out'],' '.join(f"{r['n']}:{len(r['faces'])}{'|' if r['cut']>18 else ''}" for r in rows))
json.dump(out,open('work/face_scan.json','w'))
