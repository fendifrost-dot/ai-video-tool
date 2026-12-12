import json,cv2,numpy as np,sys
sys.path.insert(0,'/workspace/ysl_ice_on_cut/v4/tools'); from composite_v4 import read,masks
V4='/workspace/ysl_ice_on_cut/v4'; ROOT='/workspace/ysl_ice_on_cut'
plan={p['tag']:p for p in json.load(open(V4+'/work/plan.json'))}; rep=json.load(open(V4+'/work/composite_report.json'))
rows=[]
for t,p in plan.items():
    src=read(ROOT+'/media/'+p['file']); pro=read(f'{V4}/work/pro/{t}.mp4'); host=read(f'{V4}/work/hosted/{t}.mp4'); comp=read(f"{V4}/media/{rep[t]['media']}")
    M,_,_,_=masks(pro,host)
    j=(p['him_a']+p['him_b'])//2-p['send_a']; i=p['send_a']+j; m=M[j][...,0]
    R=rep[t]['roi']; cx,cy=(R[0]+R[2])//2,(R[1]+R[3])//2
    full=src[i].copy(); cnt,_=cv2.findContours((m>0.3).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE); cv2.drawContours(full,cnt,-1,(0,255,0),3)
    full=cv2.resize(full,(180,320))
    r=max(60,min(150,max(R[2]-R[0],R[3]-R[1])//2)); x0=int(np.clip(cx-r,0,720-2*r)); y0=int(np.clip(cy-r,0,1280-2*r))
    crops=[cv2.resize(f[y0:y0+2*r,x0:x0+2*r],(320,320),interpolation=cv2.INTER_CUBIC) for f in (src[i],comp[i])]
    row=np.hstack([np.pad(full,((0,0),(0,0),(0,0))),cv2.resize(crops[0],(320,320))[:320],crops[1]])
    row=cv2.copyMakeBorder(row,0,0,0,0,cv2.BORDER_CONSTANT)
    row=np.vstack([row]) ; row=cv2.resize(row,(820,320))
    cv2.putText(row,t,(6,24),cv2.FONT_HERSHEY_SIMPLEX,0.8,(0,255,255),2); rows.append(row)
for k in range(0,len(rows),5): cv2.imwrite(f'{V4}/work/review_{k//5}.jpg',np.vstack(rows[k:k+5]))
