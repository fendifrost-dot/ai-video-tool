import cv2,numpy as np,sys
sys.path.insert(0,'.')
from pgrade2 import V2, sky_raw, stable_sky, stable_alpha, grade_pre, temporal_plate, H, W
from render_ending_v2 import load_vid, finish_ungrained, COMP, FGDIR, FACE
import render_ending_v3b as R
y2=load_vid(COMP,size=(W,H))
alpha=[]
for i in range(1,37):
    fg=cv2.imread(f"{FGDIR}/f_{i:04d}.png",cv2.IMREAD_UNCHANGED); a=cv2.resize(fg[:,:,3],(W,H),interpolation=cv2.INTER_AREA); alpha.append((a/257.0).round().astype(np.uint8))
SKY=stable_sky([sky_raw(f) for f in y2],static=True); A=stable_alpha([None]*36,real=alpha); PL=temporal_plate(y2)
cap=cv2.VideoCapture('../ending_graded_v3b_continuous.mp4'); cap.set(cv2.CAP_PROP_POS_FRAMES,471); v=[cap.read()[1] for _ in range(36)]
G=np.load('graded4k_test.npy',mmap_mode='r')
for i in [0,35]:
    pre=grade_pre(y2[i],A[i],SKY[i],face_gain=FACE,plate=PL[i]); fm=R.face_matte(y2[i],A[i])[0]
    g720=finish_ungrained(R.v3(pre,fm,SKY[i]),seed=1000+i,amp=0.18)
    d=np.abs(g720.astype(np.float32)-v[i].astype(np.float32)); print(i,'720path vs file',d.mean().round(3),(g720.astype(np.float32)-v[i]).mean((0,1)).round(2))
    mine=cv2.resize(np.ascontiguousarray(G[i]),(W,H),interpolation=cv2.INTER_AREA)
    m2=finish_ungrained(mine.astype(np.float32),seed=1000+i,amp=0.18)
    print('  mine vs 720 path',np.abs(m2.astype(np.float32)-g720).mean().round(3),(m2.astype(np.float32)-g720).mean((0,1)).round(2))
