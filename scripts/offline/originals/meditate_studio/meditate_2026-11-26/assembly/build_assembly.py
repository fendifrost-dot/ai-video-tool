#!/usr/bin/env python3
"""Whole-song assembly of Meditate at preview size (540x960, 24 fps, 3792 frames, with the song).
Each shot of shot map v4 is filled with, in this order: its locked or approved file; kept footage from 28 Nov;
his raw take in sync as a stand-in; a grey card. Every frame carries a small label saying which.
Decode and encode are ffmpeg; OpenCV only draws the label. Usage: build_assembly.py out.mp4 [overrides.json]"""
import json, subprocess, sys, numpy as np, cv2, textwrap, os
W,H,FPS=540,960,24
R='/Users/workhard/avt_work/meditate_2026-11-26'
K=R+'/kept_footage'
TAKE='/Volumes/T7/MEDITATE AVT /PERFORMANCE SHOTS/IMG_6547.MOV'
SONG='/Volumes/T7/_avt_work/meditate_2026-11-26/MEDITATE_cut_0-158.00.wav'
OFF=18.114
rows=json.load(open(K+'/map_v4_rows.json'))
DAY="eq=gamma=1.28:saturation=0.92,colorbalance=rm=0.07:bm=-0.09:rh=0.04:bh=-0.07"
CROP2="crop=486:864:117:0"
# shot -> (source, start second in source, extra filter, label)
FOUND={
 'B2':(K+'/I_invasion_9f577ca5.mp4',13.9,DAY,'FOUND 28 Nov: storming, the crowd'),
 'B4':(K+'/P_pickup_8264e7db.mp4',1.0,None,'FOUND 28 Nov: staff pickup'),
 'B5':(K+'/H_crane_ceb2051f.mp4',6.2,None,'FOUND 28 Nov: hall crane'),
 'C2':(K+'/I_invasion_9f577ca5.mp4',8.4,DAY,'FOUND 28 Nov: storming, the climb'),
 'C4':(K+'/I_invasion_9f577ca5.mp4',11.2,DAY,'FOUND 28 Nov: storming, over the rail'),
 'C8':(K+'/I_invasion_9f577ca5.mp4',3.9,DAY,'FOUND 28 Nov: storming, the doors'),
 'C12':(K+'/fight_try2_134e82e8.mp4',0.0,CROP2,'FOUND 27 Nov: bare-handed fight'),
 'C14':(K+'/fight_try2_134e82e8.mp4',2.5,CROP2,'FOUND 27 Nov: bare-handed fight'),
 'C17':(K+'/fight_try2_134e82e8.mp4',5.5,CROP2,'FOUND 27 Nov: bare-handed fight'),
 'C20':(K+'/P_pickup_8264e7db.mp4',2.2,None,'FOUND 28 Nov: staff pickup'),
 'D1':(K+'/H_crane_ceb2051f.mp4',3.4,None,'FOUND 28 Nov: hall crane'),
 'D2':(K+'/H_crane_ceb2051f.mp4',4.6,None,'FOUND 28 Nov: hall crane'),
 'D4':(K+'/H_crane_ceb2051f.mp4',8.45,None,'STAND-IN (hall crane), the real D4 not made'),
 'E5':(K+'/H_crane_ceb2051f.mp4',6.3,None,'FOUND 28 Nov: hall crane'),
 'E11':(K+'/H_crane_ceb2051f.mp4',8.0,None,'FOUND 28 Nov: hall crane'),
 'C16':(R+'/fight_gen/h1/dl_try2/H1_try2_2e23ad4d.mp4',1.5,None,'FROM HIT 1 RENDER (tease)'),
}
if len(sys.argv)>2: FOUND.update({k:tuple(v) for k,v in json.load(open(sys.argv[2])).items()})
LOCKED={'B6':(R+'/locked_s05_2026-12-03/s05_terrace_d2.mp4',0.0,None,'LOCKED'),
        'C1':(R+'/review_c16_2026-12-03/shot1_terrace_c16.mp4',0.0,None,'LOCKED')}
END=(R+'/ending_b3/out/ending_b3_d2.mp4',0.0,None,'LOCKED ending')
def grab(src,ss,n,vf):
    f=(vf+',' if vf else '')+f'scale={W}:{H}:flags=bicubic,setsar=1'
    p=subprocess.run(['ffmpeg','-v','error','-ss',f'{ss:.4f}','-i',src,'-frames:v',str(n),'-vf',f,'-r','24','-f','rawvideo','-pix_fmt','bgr24','-'],capture_output=True)
    a=np.frombuffer(p.stdout,np.uint8); k=len(a)//(W*H*3)
    assert k>0,(src,ss,p.stderr[-300:])
    fr=[a[i*W*H*3:(i+1)*W*H*3].reshape(H,W,3).copy() for i in range(min(k,n))]
    while len(fr)<n: fr.append(fr[-1].copy())
    return fr
def label(f,txt,col=(255,255,255)):
    cv2.rectangle(f,(0,0),(W,26),(0,0,0),-1); cv2.putText(f,txt[:60],(6,18),cv2.FONT_HERSHEY_SIMPLEX,0.45,col,1,cv2.LINE_AA); return f
def card(shot,what,n):
    f=np.full((H,W,3),58,np.uint8)
    cv2.putText(f,shot,(30,380),cv2.FONT_HERSHEY_SIMPLEX,2.2,(230,230,230),4,cv2.LINE_AA)
    cv2.putText(f,'NOT MADE YET',(30,430),cv2.FONT_HERSHEY_SIMPLEX,0.8,(120,170,255),2,cv2.LINE_AA)
    for i,l in enumerate(textwrap.wrap(what,46)[:9]): cv2.putText(f,l,(30,480+i*26),cv2.FONT_HERSHEY_SIMPLEX,0.5,(200,200,200),1,cv2.LINE_AA)
    return [f.copy() for _ in range(n)]
out=sys.argv[1]
enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r','24','-i','-','-i',SONG,
  '-c:v','libx264','-crf','20','-preset','medium','-pix_fmt','yuv420p','-sws_flags','accurate_rnd+full_chroma_int+bicubic',
  '-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart',out],stdin=subprocess.PIPE)
log=[]; total=0
for r in rows:
    f0,f1=round(r['s']*24),round(r['e']*24); n=f1-f0; sh=r['shot']
    if f0>=3285: continue
    if sh in LOCKED: src,ss,vf,lab=LOCKED[sh]; fr=grab(src,ss,n,vf); col=(120,255,120); kind='locked'
    elif sh in FOUND: src,ss,vf,lab=FOUND[sh]; fr=grab(src,ss,n,vf); built=lab.startswith('BUILT'); made=lab.startswith('MADE'); col=(160,255,200) if (built or made) else (120,220,255); kind='built' if built else 'made' if made else 'found'
    elif r['who'].startswith('him') and 'generated, fighting' not in r['who']:
        fr=grab(TAKE,r['s']+OFF,n,None); lab='RAW TAKE stand-in, not built'; col=(200,200,255); kind='raw_take'
    else: fr=card(sh,r['what'],n); lab='NOT MADE YET'; col=(120,170,255); kind='card'
    for f in fr: enc.stdin.write(label(f,f'{sh}  {lab}',col).tobytes())
    total+=n; log.append((sh,f0,n,kind))
fr=grab(END[0],0.0,507,None)
for f in fr: enc.stdin.write(label(f,'Z1-Y2  LOCKED ending',(120,255,120)).tobytes())
total+=507; enc.stdin.close(); enc.wait()
json.dump(log,open(os.path.splitext(out)[0]+'_log.json','w'))
import collections
c=collections.Counter(); 
for sh,f0,n,k in log: c[k]+=n
c['locked']+=507
print('frames',total,{k:round(v/24,1) for k,v in c.items()})
