from audit_lib import *
import pickle
REG=pickle.load(open('E4_reg.pkl','rb'))
raw=subprocess.run(['ffmpeg','-v','error','-i',N+'/renders_reseq_2026-12-05/fix_v2/seg/seg_040.mp4','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE).stdout; V=np.frombuffer(raw,np.uint8).reshape(-1,1280,720,3)
tiles=[]
for j in (2,22,42):
    bs,bc,W2,pre=REG[j]; cam=cv2.imread(f'{N}/rap/E4/take_raw/k_{2673+j}.png'); ide=cv2.imread(f'frames/E4_ideal720/f_{j+1:04d}.png')
    x,y,w,h=[int(v) for v in bs]; c=lambda im: cv2.resize(im[y-40:y+h+40,x-40:x+w+40],None,fx=3,fy=3,interpolation=cv2.INTER_NEAREST)
    r,_=measure(V[j],cam,bs,bc); print(j,r['ecc'],r['ssim'],r['psnr'])
    tiles.append(cv2.resize(np.hstack([c(V[j]),c(ide)]),(1200,600)))
cv2.imwrite('view/dbg_reg.jpg',np.vstack(tiles))
t2=[]
for j in (2,42):
    bs,bc,W2,pre=REG[j]; cam=cv2.imread(f'{N}/rap/E4/take_raw/k_{2673+j}.png')
    r,ide=measure(V[j],cam,bs,bc); x,y,w,h=[int(v) for v in bs]
    c=lambda im: cv2.resize(im[y-40:y+h+40,x-40:x+w+40],(400,int(400*(h+80)/(w+80))),interpolation=cv2.INTER_NEAREST)
    t2.append(np.hstack([c(V[j]),c(ide),c(cv2.addWeighted(V[j],0.5,ide,0.5,0))]))
cv2.imwrite('view/dbg_reg2.jpg',np.vstack(t2))
