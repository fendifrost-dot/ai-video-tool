import json, subprocess, numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
R='/Users/workhard/avt_work/meditate_2026-11-26'; W=R+'/renders_reseq_2026-12-05'; X=W+'/plate4k_v1'
pl=json.load(open(W+'/bundle/plan.json')); P=pl['pieces']; FACE=json.load(open(W+'/fix_v2/build_report.json'))['faces']
M=X+'/meditate_reseq_plate4k_v1_2160_prores422hq_master.mov'
st={}; f=0
for q in P: st[q['id']]=f; f+=q['n']
def mframe(i): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',M,'-vf',f"select='eq(n\\,{i})'",'-fps_mode','passthrough','-frames:v','1','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE).stdout,np.uint8).reshape(3840,2160,3)
TW,TH=400,480; rows=[]; labs=[]
for sid in ('002','022','034','040','050'):
    q=[p for p in P if p['id']==sid][0]; n=q['n']//2; j=q['k']+1+n
    cam=cv2.imread(f"{R}/rap/{q['slot']}/take_pillow/f_{j:04d}.png"); Mf=np.load(f"{X}/geom/M_{sid}_{n:03d}.npy"); o=mframe(st[sid]+n)
    bx,by,bw,bh=FACE[q['slot']]; cx,cy=bx+bw/2,by+bh*0.55; hw,hh=bw*1.1,bw*1.1*TH/TW
    cc=cam[int(cy-hh):int(cy+hh),int(cx-hw):int(cx+hw)]
    # same region in the master: map the window corners
    p=np.array([[cx-hw,cy-hh,1],[cx+hw,cy+hh,1]])@Mf.T; oc=o[int(p[0,1]):int(p[1,1]),int(p[0,0]):int(p[1,0])]
    sc=float(np.sqrt(abs(np.linalg.det(Mf[:2,:2]))))
    rows.append(np.hstack([cv2.resize(cc,(TW,TH),interpolation=cv2.INTER_AREA if cc.shape[1]>TW else cv2.INTER_LANCZOS4),cv2.resize(oc,(TW,TH),interpolation=cv2.INTER_AREA)]))
    labs.append(f"{q['slot']}  frame {st[sid]+n}  his scale in 4K master {sc:.2f}x of camera")
G=np.vstack([np.vstack([np.zeros((30,2*TW,3),np.uint8),r]) for r in rows]); G=np.vstack([np.zeros((34,2*TW,3),np.uint8),G])
im=Image.fromarray(cv2.cvtColor(G,cv2.COLOR_BGR2RGB)); d=ImageDraw.Draw(im); F=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',16)
d.text((8,8),'LEFT: camera 4K (native pixels)      RIGHT: new 4K master (same region)',font=F,fill=(255,255,0))
for k,t in enumerate(labs): d.text((8,34+k*(TH+30)+6),t,font=F,fill=(255,255,255))
im.save(X+'/meditate_plate4k_v1_face_sheet_camera_vs_master.jpg',quality=90); print('sheet ok')
