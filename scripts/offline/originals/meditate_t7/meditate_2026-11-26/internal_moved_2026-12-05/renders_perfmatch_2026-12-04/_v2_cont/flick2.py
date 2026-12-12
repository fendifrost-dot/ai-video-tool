import sys; sys.path.insert(0,'.')
import cv2,numpy as np, json
import render_ending_v3b as R3, render_move as RM
from render_ending_v2 import load_vid
OUT=RM.OUT; Y=f'{RM.BASE}/y2'
cmp_=load_vid(f'{Y}/comp_d3.mp4',size=(720,1280))
sky=R3.stable_sky([R3.sky_raw(f) for f in cmp_[:36]],static=True)[0][...,0]>0.95
v4=load_vid(f'{OUT}/ending_graded_v4_zoomout_continuous.mp4')[471:]; v3=load_vid(f'{OUT}/ending_graded_v3b_continuous.mp4')[471:]
r={}
r['final_5_wide_frames_v4_(frames56-60)']=R3.flicker(v4[55:],sky); r['v3b_last_5_frames_(32-36)']=R3.flicker(v3[31:],sky)
r['v4_hold_frames_57-60_vs_v3b_frames_33-36']=[R3.flicker(v4[56:],sky),R3.flicker(v3[32:],sky)]
# whole decoded files, all sky frames at static: v4 pre-move wide render vs v3b first 36 using the decoded files
r['note']='format: mean|d1|, mean|d2|, std of regional mean'
# moving: compensated, only frames where >=60% of the sky matte is visible
S=np.load(f'{RM.HERE}/shot_v4_grained.npy'); P=RM.path()
def back(img,k):
    cx,cy,cw=P[k][:3]; f=cw/720; ch=cw*16/9; x0=cx-cw/2; y0=cy-ch/2; a=f/3.0
    M=np.array([[a,0,(x0+0.5*f)/3-0.5],[0,a,(y0+0.5*f)/3-0.5]],np.float32)
    return cv2.warpAffine(img.astype(np.float32),M,(720,1280),flags=cv2.INTER_CUBIC),cv2.warpAffine(np.ones((1280,720),np.float32),M,(720,1280))>0.999
bk=[back(S[k],k) for k in range(60)]
gs=[cv2.GaussianBlur(cv2.cvtColor(np.clip(b[0],0,255).astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32),(0,0),1.5) for b in bk]
vis=[float((sky&b[1]).sum()/sky.sum()) for b in bk]
r['sky_visible_fraction_by_frame']=[round(v,2) for v in vis[::5]]
d1=[];d2=[]
for k in range(1,59):
    m=sky&bk[k-1][1]&bk[k][1]&bk[k+1][1]
    if m.sum()/sky.sum()>0.6:
        d1.append(np.abs(gs[k][m]-gs[k-1][m]).mean()); d2.append(np.abs(gs[k+1][m]-2*gs[k][m]+gs[k-1][m]).mean())
r['moving_compensated_frames_with_>=60pct_sky']=dict(n=len(d1),mean_d1=float(np.mean(d1)),mean_d2=float(np.mean(d2)),max_d2=float(np.max(d2)),per_frame_d2=[round(float(x),3) for x in d2])
print(json.dumps(r,indent=1))
json.dump(r,open('report_v4_flicker2.json','w'),indent=1)
