import cv2, numpy as np, json, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
M='/Volumes/T7/Hyenas AVT edit/_avt_work/models/face_landmarker.task'
det=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=M),num_faces=4,min_face_detection_confidence=0.3))
def load(p):
    i=cv2.imread(p,-1); a=None
    if i.dtype==np.uint16: i=(i/257).astype(np.uint8)
    if i.ndim==3 and i.shape[2]==4:
        a=i[:,:,3]; f=a[...,None]/255.; i=np.ascontiguousarray((i[:,:,:3]*f+128*(1-f)).astype(np.uint8))
    return i,a
def detect(i,up=3):
    H,W=i.shape[:2]; res=[]
    for s in (1,up):
        j=cv2.resize(i,(W*s,H*s),interpolation=cv2.INTER_CUBIC) if s>1 else i
        r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(cv2.cvtColor(j,cv2.COLOR_BGR2RGB))))
        for lm in r.face_landmarks:
            xs=np.array([p.x for p in lm])*W; ys=np.array([p.y for p in lm])*H
            res.append([int(xs.min()),int(ys.min()),int(xs.max()-xs.min()),int(ys.max()-ys.min())])
        if res: break
    return res
raw,_=load('s0_raw4k.png'); RB=[991,2014,186,241]
def gray(i,b): x,y,w,h=b; return cv2.cvtColor(i[y:y+h,x:x+w],cv2.COLOR_BGR2GRAY).astype(np.float32)
def lv(g): return float(cv2.Laplacian(g,cv2.CV_32F).var())
rg=gray(raw,RB)
FIX={'s0_raw4k.png':RB,'s0b_take_pillow.png':RB,'s1_beeble_source.png':[555,614,186,241],'s3_blender_fgcard.png':[919,2123,168,231],'s4a_comp_d1.png':[919,2123,168,231],'s4_terrace4k.png':[919,2123,168,231],'s5_graded720.png':[306,708,56,77]}
names=['s0_raw4k.png','s0b_take_pillow.png','s1_beeble_source.png','s2_placed_graded.png','s3_blender_fgcard.png','s4a_comp_d1.png','s4_terrace4k.png','s5_graded720.png','s6_previz.png','s7_previz_raw6548_E.png','b1_H1_hisfight.png','b2_G5_courtyard.png','b3_ending_X1.png']
out={}
for p in names:
    i,a=load(p); H,W=i.shape[:2]; r={'size':f'{W}x{H}'}
    if a is not None:
        ys=np.where(a.max(1)>128)[0]; r['figure_h_pct']=round(100*(ys.max()-ys.min())/H,1)
    boxes=[FIX[p]] if p in FIX else detect(i)
    r['n_faces']=len(boxes)
    if boxes:
        b=max(boxes,key=lambda b:b[2]); r['face_box']=b; r['face_w_px']=b[2]; r['face_h_pct']=round(100*b[3]/H,2)
        g=gray(i,b); n=min(b[2],RB[2]); m=int(round(n*1.296))
        a1=cv2.resize(g,(n,m),interpolation=cv2.INTER_AREA); a0=cv2.resize(rg,(n,m),interpolation=cv2.INTER_AREA)
        r['lapvar_face_native']=round(lv(g),1); r['detail_vs_raw_at_common_size']=round(lv(a1)/lv(a0),2)
        r['noise_face']=round(float((g-cv2.GaussianBlur(g,(0,0),1.2)).std()),2)
        if len(boxes)>1: r['all_face_w']=sorted([bb[2] for bb in boxes],reverse=True)
    out[p]=r; print(p,r,flush=True)
json.dump(out,open('measure.json','w'),indent=1)
