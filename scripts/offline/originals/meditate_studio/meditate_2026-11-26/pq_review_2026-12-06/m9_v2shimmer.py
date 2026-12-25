from common import *
src=open('m2_shimmer.py').read(); exec(src.split("V={k:frames")[0].split("d=json.load")[0]); exec("def smooth"+src.split("def smooth")[1].split("# camera windows")[0])
pl=json.load(open(N+'/renders_reseq_2026-12-05/bundle/plan.json')); VID=N+'/renders_reseq_2026-12-05/fix_v2/video_nolabel.mp4'
res={}
for slot in ('E4','E12','C13'):
    q=[p for p in pl['pieces'] if p['slot']==slot][0]; f0,n=q['f0'],min(q['n'],53)
    raw=subprocess.run(['ffmpeg','-v','error','-i',VID,'-vf',f"select='between(n\\,{f0}\\,{f0+n-1})'",'-fps_mode','passthrough','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE).stdout
    F=np.frombuffer(raw,np.uint8).reshape(-1,1280,720,3); assert len(F)==n,(len(F),n)
    bs=[];last=None
    for i in range(n):
        b=find_face(F[i]) if last is None else detect_crop(F[i],last[0]+last[2]/2,last[1]+last[3]/2,max(last[2]*2.2,60),(2,3,5))
        if b is None: b=last
        bs.append(b); last=b
    cbs=[]
    for i in range(n):
        c=cv2.imread(f'{N}/rap/{slot}/take_raw/k_{f0+i+435}.png'); cbs.append(detect_crop(c,1080,2080,420,(1,2)))
    B=smooth(bs); CBs=smooth(cbs); wc=[];wv=[]
    for i in range(n):
        c=cv2.imread(f'{N}/rap/{slot}/take_raw/k_{f0+i+435}.png'); w=window(c,CBs[i]); r=B[i][2]/CBs[i][2]; s=int(round(w.shape[0]*r)); wc.append(cv2.resize(w,(s,s),interpolation=cv2.INTER_AREA)); wv.append(window(F[i],B[i]))
    mc=seq_metric(wc); mv=seq_metric(wv); ratio=mv/mc; z=(mv-np.median(mv))/(1.4826*np.median(abs(mv-np.median(mv)))+1e-6)
    res[slot]=dict(frames=n,f0=f0,ratio_mean=round(float(ratio.mean()),3),ratio_max=round(float(ratio.max()),3),max_pair_song_frame=int(f0+ratio.argmax()),zflag=[int(f0+i) for i in range(len(z)) if z[i]>3],face_w=round(float(np.mean([b[2] for b in bs])),1))
    print(slot,res[slot],flush=True)
json.dump(res,open(P+'/m9_v2shimmer.json','w'))
