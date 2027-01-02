from common import *
out={'cam_png':[],'cam_mp4':[],'delivered':[],'fx':[],'fz':[]}
cm=frames_cam=None
# camera mp4 reference, 4K, streamed
r=subprocess.Popen(['ffmpeg','-v','error','-i',IN+'/E6_camera_file_reference.mp4','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE)
camp=[]
for i in range(53):
    b=r.stdout.read(2160*3840*3); camp.append(np.frombuffer(b,np.uint8).reshape(3840,2160,3).copy()) if i in (0,26,52) else camp.append(None)
CB=[]
for i in range(1,54):
    c=cam(i); bb=detect_crop(c,1080,2080,420,(1,2)); CB.append(bb)
print('cam face w',np.mean([b[2] for b in CB]))
V={k:frames(p) for k,p in CLIPS.items()}
BX={}
for k,v in V.items():
    bs=[];last=None
    for i in range(53):
        b=find_face(v[i]) if last is None else detect_crop(v[i],last[0]+last[2]/2,last[1]+last[3]/2,max(last[2]*2.2,60),(2,3,5))
        if b is None: b=last
        bs.append(b); last=b
    BX[k]=bs; print(k,'face w',round(np.mean([b[2] for b in bs]),1),'missing',sum(b is None for b in bs))
def hfrel(g):
    a=cv2.GaussianBlur(g,(0,0),0.7)-cv2.GaussianBlur(g,(0,0),1.6); return float(a.std()/(cv2.GaussianBlur(g,(0,0),2.5).std()+1e-6))
res={}
for k in V:
    rows=[]
    for i in range(53):
        c=cam(i+1); cb=inset(CB[i]); vb=inset(BX[k][i]); gv=grey(V[k][i],vb); wv,hv=gv.shape[1],gv.shape[0]
        gc=grey(c,cb); gcs=cv2.resize(gc,(wv,hv),interpolation=cv2.INTER_AREA)
        # Claude's metric: both crops resized to 180 px wide (cubic)
        H180=int(round(180*hv/wv)); gv180=cv2.resize(gv,(180,H180),interpolation=cv2.INTER_CUBIC); gc180=cv2.resize(gc,(180,H180),interpolation=cv2.INTER_AREA)
        rows.append(dict(f=i+1,hfrel=hfrel(gv)/hfrel(gcs),face_w=BX[k][i][2],cam_face_w=CB[i][2],
          common=lapn(gv)/lapn(gcs), common_blur=lapn(gv,0.8)/lapn(gcs,0.8),
          claude180=lapn(gv180)/lapn(cv2.resize(gc,(180,H180),interpolation=cv2.INTER_CUBIC)),
          noise=float((gv-cv2.GaussianBlur(gv,(0,0),1.0)).std()), noise_cam=float((gcs-cv2.GaussianBlur(gcs,(0,0),1.0)).std())))
    res[k]=rows
    for m in ('common','common_blur','hfrel'): print(k,m,round(float(np.mean([r[m] for r in rows])),3),'min',round(min(r[m] for r in rows),3),'max',round(max(r[m] for r in rows),3))
    print(k,'noise',round(float(np.mean([r['noise'] for r in rows])),2),'cam-noise-at-same-size',round(float(np.mean([r['noise_cam'] for r in rows])),2))
cm=[]
for i in (0,26,52):
    a=camp[i]; ba=detect_crop(a,1080,2080,420,(1,2)); ga=grey(a,inset(ba)); gp=grey(cam(i+1),inset(CB[i])); cm.append(lapn(ga)/lapn(gp))
print('camera mp4 ref vs png lapnorm ratio',cm)
json.dump(dict(res=res,cam_boxes=CB,boxes=BX),open(P+'/m1_detail.json','w'))
