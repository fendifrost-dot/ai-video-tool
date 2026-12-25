from common import *
pl=json.load(open(N+'/renders_reseq_2026-12-05/bundle/plan.json')); VID=N+'/renders_reseq_2026-12-05/fix_v2/video_nolabel.mp4'
def hfrel(g):
    a=cv2.GaussianBlur(g,(0,0),0.7)-cv2.GaussianBlur(g,(0,0),1.6); return float(a.std()/(cv2.GaussianBlur(g,(0,0),2.5).std()+1e-6))
rows=[]
for slot in ('C5','C9','C13','E1','E4','E8','E12'):
    q=[p for p in pl['pieces'] if p['slot']==slot and p['t']!='cam' and p.get('cam') in (None,'6547')][0] if False else [p for p in pl['pieces'] if p['slot']==slot][0]
    n=q['n']; f0=q['f0']; idx=[f0+int(n*t) for t in (0.1,0.4,0.7,0.95)]
    for fr in idx:
        out=f'v2fr/{slot}_{fr}.png'; subprocess.run(['ffmpeg','-v','error','-y','-i',VID,'-vf',f'select=eq(n\\,{fr})','-frames:v','1',out],check=True)
        v=cv2.imread(out); b=find_face(v)
        c=cv2.imread(f'{N}/rap/{slot}/take_raw/k_{fr+435}.png')
        if b is None or c is None: print(slot,fr,'miss',b is None,c is None); continue
        cb=detect_crop(c,1080,2080,420,(1,2)); vi=inset(b); gv=grey(v,vi); gc=grey(c,inset(cb)); gcs=cv2.resize(gc,(gv.shape[1],gv.shape[0]),interpolation=cv2.INTER_AREA)
        rows.append(dict(slot=slot,frame=fr,face_w=round(b[2],1),cam_w=round(cb[2],1),common=round(lapn(gv)/lapn(gcs),3),common_blur=round(lapn(gv,0.8)/lapn(gcs,0.8),3),hfrel=round(hfrel(gv)/hfrel(gcs),3)))
        print(rows[-1],flush=True)
import statistics as st
for m in ('common','common_blur','hfrel'): print(m,'mean',round(st.mean(r[m] for r in rows),3))
json.dump(rows,open(P+'/m7_fixv2.json','w'))
