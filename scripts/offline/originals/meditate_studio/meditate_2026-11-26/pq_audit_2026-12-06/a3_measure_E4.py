from audit_lib import *
W=N+'/renders_reseq_2026-12-05'; X=W+'/fix_v2'; n=52; f0=2238
ID=[cv2.imread(f'frames/E4i720/f_{j+1:04d}.png') for j in range(n)]; ID15=[cv2.imread(f'frames/E4i1080/f_{j+1:04d}.png') for j in range(n)]
FIT=[cv2.imread(f'frames/E4fit720/f_{j+1:04d}.png') for j in range(n)]
SAMP=list(range(2,n,4)); B={}; last=None
for j in SAMP:
    b=face_box(ID[j]); B[j]=b
print('face width @720',np.mean([B[j][2] for j in SAMP]))
GR="noise=c0s=5:c0f=t+u:c1s=2:c1f=t+u:c2s=2:c2f=t+u"
def enc(src,name,args,vf=None,fr=True):
    o=f'enc/{name}'; c=['ffmpeg','-v','error','-y']+(['-framerate','24'] if fr else [])+['-i',src]+(['-vf',vf] if vf else [])+args+[o]; subprocess.run(c,check=True); return o
x264=lambda crf,pre='medium': ['-c:v','libx264','-preset',pre,'-crf',str(crf),'-pix_fmt','yuv420p']
I7='frames/E4i720/f_%04d.png'; I10='frames/E4i1080/f_%04d.png'
c={}
c['A cam->720 crf16 once']=enc(I7,'c16.mp4',x264(16,'fast'))
c['B cam->720 crf22 once']=enc(I7,'c22.mp4',x264(22))
g1=enc(I7,'g16.mp4',x264(16,'fast'),GR); g2=enc(g1,'g16b.mp4',x264(16),fr=False)
c['C cam+grain->crf16->crf16->crf22 (review chain)']=enc(g2,'g22.mp4',x264(22),fr=False)
c['D cam->1080 crf14']=enc(I10,'h14.mp4',x264(14,'slow'))
c['E cam->1080 crf18']=enc(I10,'h18.mp4',x264(18,'slow'))
c['F cam->720 ProRes422HQ']=enc(I7,'p7.mov',['-c:v','prores_ks','-profile:v','3','-pix_fmt','yuv422p10le'])
br={k:round(int(subprocess.run(['ffprobe','-v','error','-show_entries','format=bit_rate','-of','csv=p=0',p],capture_output=True,text=True).stdout)/1e6,2) for k,p in c.items()}
ST={'1 fix v2 lossless (1 Lanczos + 3x4 grade fit)':np.array(FIT),
    '2 seg_040 (crf16 gen1)':vframes(X+'/seg/seg_040.mp4',0,n-1,720,1280),
    '3 video_nolabel (grain + crf16 gen2)':vframes(X+'/video_nolabel.mp4',f0,f0+n-1,720,1280),
    '4 master mov (crf16 gen3)':vframes(W+'/meditate_reseq_fixv2_720p_pcm_master.mov',f0,f0+n-1,720,1280),
    '5 REVIEW mp4 (crf22 gen4)':vframes(W+'/meditate_reseq_fixv2_720p.mp4',f0,f0+n-1,720,1280)}
for k,p in c.items():
    if '1080' in k: continue
    ST[k]=vframes(p,0,n-1,720,1280)
res={}
for k,V in ST.items():
    res[k]=agg([measure_vs(V[j],ID[j],inset(B[j])) for j in SAMP]); print(k,br.get(k,''),res[k],flush=True)
B15={j:[v*1.5 for v in B[j]] for j in SAMP}
for k in ('D cam->1080 crf14','E cam->1080 crf18'):
    V=vframes(c[k],0,n-1,1080,1920); res[k]=agg([measure_vs(V[j],ID15[j],inset(B15[j])) for j in SAMP]); print(k,br[k],res[k],flush=True)
# resolution budget: detail of the ideal720 face vs ideal1080 face (both from same camera), measured at 1080 (720 upsampled Lanczos)
rows=[]
for j in SAMP:
    up=cv2.resize(ID[j],(1080,1920),interpolation=cv2.INTER_LANCZOS4); rows.append(measure_vs(up,ID15[j],inset(B15[j])))
res['G ideal 720 shown on a 1080 screen vs ideal 1080']=agg(rows); print('G',res['G ideal 720 shown on a 1080 screen vs ideal 1080'])
json.dump(dict(res=res,bitrates=br),open('a3_E4.json','w'),indent=1)
