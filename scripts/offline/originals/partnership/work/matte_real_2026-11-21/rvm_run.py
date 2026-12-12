import sys, os, time, subprocess, numpy as np, torch, cv2
sys.path.insert(0,'rvm_repo')
from model import MattingNetwork
torch.set_num_threads(8)
variant, ckpt = sys.argv[1], sys.argv[2]
src, ss_frame, n, outdir, dr = sys.argv[3], int(sys.argv[4]), int(sys.argv[5]), sys.argv[6], float(sys.argv[7])
name_start = int(sys.argv[8])   # song frame number for first output
warm = int(sys.argv[9]) if len(sys.argv)>9 else 0  # frames to pre-roll for recurrent state
os.makedirs(outdir, exist_ok=True)
m = MattingNetwork(variant).eval(); m.load_state_dict(torch.load(ckpt, map_location='cpu'))
W,H=3840,2160
start=max(0,ss_frame-warm); skip=ss_frame-start
cmd=['ffmpeg','-v','error','-i',src,'-vf',f'select=gte(n\\,{start})','-vsync','0','-frames:v',str(n+skip),'-pix_fmt','rgb48le','-f','rawvideo','-']
p=subprocess.Popen(cmd,stdout=subprocess.PIPE,bufsize=W*H*6)
rec=[None]*4; i=0; t0=time.time()
with torch.no_grad():
    while True:
        b=p.stdout.read(W*H*6)
        if len(b)<W*H*6: break
        img=np.frombuffer(b,np.uint16).reshape(H,W,3)
        x=torch.from_numpy(img.astype(np.float32)/65535.).permute(2,0,1)[None]
        fgr,pha,*rec=m(x,*rec,downsample_ratio=dr)
        if i>=skip:
            a=(pha[0,0].clamp(0,1).numpy()*65535+0.5).astype(np.uint16)
            cv2.imwrite(f'{outdir}/alpha_{name_start+i-skip:05d}.png',a,[cv2.IMWRITE_PNG_COMPRESSION,3])
        i+=1
        if i%24==0: print(i,'frames',round((time.time()-t0)/i,2),'s/f',flush=True)
print('done',i-skip,'frames',time.time()-t0)
