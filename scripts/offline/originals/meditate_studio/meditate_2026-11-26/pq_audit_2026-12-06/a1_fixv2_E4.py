from audit_lib import *
import pickle
R=N+'/renders_reseq_2026-12-05'; X=R+'/fix_v2'; f0=2238; n=52; K=2673
def vframes(p,a,b,w=720,h=1280):
    raw=subprocess.run(['ffmpeg','-v','error','-i',p,'-vf',f"select='between(n\\,{a}\\,{b})'",'-fps_mode','passthrough','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE,check=True).stdout
    return np.frombuffer(raw,np.uint8).reshape(-1,h,w,3)
ST={'seg (720 crf16, pre-grain)':vframes(X+'/seg/seg_040.mp4',0,n-1),
    'nolabel (after global grain, crf16)':vframes(X+'/video_nolabel.mp4',f0,f0+n-1),
    'master mov (crf16, 3rd gen)':vframes(R+'/meditate_reseq_fixv2_720p_pcm_master.mov',f0,f0+n-1),
    'REVIEW mp4 (crf22, 4th gen)':vframes(R+'/meditate_reseq_fixv2_720p.mp4',f0,f0+n-1)}
for k,v in ST.items(): assert len(v)==n,(k,len(v))
cams=[cv2.imread(f'{N}/rap/E4/take_raw/k_{K+j}.png') for j in range(n)]
pill=[cv2.imread(f'{N}/rap/E4/take_pillow/f_{j+1:04d}.png',-1) for j in (0,)]
# registration from the review frames (all 720 stages share geometry)
REG=[];IDE=[]; last=None
for j in range(n):
    v=ST['seg (720 crf16, pre-grain)'][j]; bs=face_box(v,None if last is None else (last[0]+last[2]/2,last[1]+last[3]/2,last[2]*2.2)); last=bs
    bc=face_box(cams[j]); W2,pre,cc=register(v,cams[j],bs,bc); REG.append((bs,bc,W2,pre,cc)); IDE.append(ideal_of(cams[j],W2,pre,v.shape))
os.makedirs('frames/E4_ideal720',exist_ok=True)
for j in range(n): cv2.imwrite(f'frames/E4_ideal720/f_{j+1:04d}.png',IDE[j])
print('ecc min',min(r[4] for r in REG),'face w',np.mean([r[0][2] for r in REG]))
pickle.dump([(r[0],r[1],r[2],r[3]) for r in REG],open('E4_reg.pkl','wb'))
# like-for-like controls: the ideal camera frames through the same encoders
I='frames/E4_ideal720/f_%04d.png'; GR="noise=c0s=5:c0f=t+u:c1s=2:c1f=t+u:c2s=2:c2f=t+u"
def enc(name,args,vf=None):
    o=f'enc/{name}.mp4'; c=['ffmpeg','-v','error','-y','-framerate','24','-i',I]+(['-vf',vf] if vf else [])+args+[o]; subprocess.run(c,check=True); return o
c1=enc('cam_crf16',['-c:v','libx264','-preset','fast','-crf','16','-pix_fmt','yuv420p'])
c2=enc('cam_crf22',['-c:v','libx264','-preset','medium','-crf','22','-pix_fmt','yuv420p'])
c3=enc('cam_grain_crf16',['-c:v','libx264','-preset','fast','-crf','16','-pix_fmt','yuv420p'],GR)
c4=subprocess.run(['ffmpeg','-v','error','-y','-i',c3,'-c:v','libx264','-preset','medium','-crf','16','-pix_fmt','yuv420p','enc/cam_grain_crf16x2.mp4'],check=True); c4='enc/cam_grain_crf16x2.mp4'
subprocess.run(['ffmpeg','-v','error','-y','-i',c4,'-c:v','libx264','-preset','medium','-crf','22','-pix_fmt','yuv420p','enc/cam_grain_chain_crf22.mp4'],check=True); c5='enc/cam_grain_chain_crf22.mp4'
for nm,p in (('CAMERA ideal -> crf16 once',c1),('CAMERA ideal -> crf22 once',c2),('CAMERA ideal + same grain -> crf16',c3),('CAMERA ideal + grain -> crf16 -> crf16 -> crf22 (same chain as review)',c5)):
    ST[nm]=vframes(p,0,n-1)
br={nm:subprocess.run(['ffprobe','-v','error','-show_entries','format=bit_rate','-of','csv=p=0',p],capture_output=True,text=True).stdout.strip() for nm,p in (('cam_crf16',c1),('cam_crf22',c2),('cam_grain_crf16',c3),('cam_grain_chain_crf22',c5))}
print('control bitrates',br)
res={}
for nm,V in ST.items():
    rows=[]
    for j in range(2,n,5):
        bs,bc,W2,pre,cc=REG[j]; r,_=measure(V[j],cams[j],bs,bc); rows.append(r)
    agg={k:round(float(np.mean([r[k] for r in rows])),3) for k in ('mid','fine','ssim','psnr','noise','noise_ideal')}
    agg['col']={k:round(float(np.mean([r['col'][k] for r in rows])),1) for k in rows[0]['col']}; agg['col_ideal']={k:round(float(np.mean([r['col_ideal'][k] for r in rows])),1) for k in rows[0]['col']}
    res[nm]=agg; print(nm,agg,flush=True)
json.dump(dict(res=res,bitrates=br),open('a1_fixv2_E4.json','w'),indent=1)
