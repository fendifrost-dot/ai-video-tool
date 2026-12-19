from common import *
d=json.load(open(P+'/m1_detail.json')); BX=d['boxes']
def hfr(g):   # energy in 0.15-0.35 cyc/px over 0.02-0.08 cyc/px, Hann-windowed 2D FFT
    s=min(g.shape); g=g[:s,:s]-g[:s,:s].mean(); w=np.hanning(s)[:,None]*np.hanning(s)[None,:]; F=np.abs(np.fft.fftshift(np.fft.fft2(g*w)))**2
    fy,fx=np.meshgrid(np.fft.fftshift(np.fft.fftfreq(s)),np.fft.fftshift(np.fft.fftfreq(s)),indexing='ij'); r=np.hypot(fx,fy)
    hi=F[(r>=0.15)&(r<0.35)].mean(); lo=F[(r>=0.02)&(r<0.08)].mean(); return float(hi/(lo+1e-9)), float(lo)
out={}
for tag,clip in (('E6','delivered'),('E6fx','fx'),('E6fz','fz')):
    G=[cv2.imread(f'{N}/rap/{tag}/graded_d1/f_{i:04d}.png') for i in (1,14,27,40,53)]; rows=[]; frs=[]
    for k,i in enumerate((1,14,27,40,53)):
        g=cv2.cvtColor(G[k],cv2.COLOR_BGR2GRAY).astype(np.float32); a=cv2.resize(cv2.imread(f'{N}/rap/{tag}/fg4k_d1/f_{i:04d}.png',-1)[:,:,3],(720,1280),interpolation=cv2.INTER_AREA); a=(a/257.0 if a.dtype==np.uint16 else a)>128
        far=cv2.dilate(a.astype(np.uint8),np.ones((41,41),np.uint8))==0
        # face tile: inset box, take a centred square
        b=inset(BX[clip][i-1],0.1); cx=b[0]+b[2]//2; cy=b[1]+b[3]//2; s=int(min(b[2],b[3])); fc=g[cy-s//2:cy+s//2,cx-s//2:cx+s//2]
        T=int(round(max(s,32)))  # same tile size for bg
        vals=[]
        for y in range(int(0.20*1280),1280-T,T//2):
            for x in range(0,720-T,T//2):
                if not far[y:y+T,x:x+T].all(): continue
                t=g[y:y+T,x:x+T]; v,lo=hfr(t)
                if t.std()>14 and lo>0: vals.append((v,float(t.std())))   # tiles with real structure
        v=np.array(vals); face,_=hfr(fc)
        rows.append(dict(f=i,tile=T,face=face,bg_median=float(np.median(v[:,0])),bg_p90=float(np.percentile(v[:,0],90)),n_tiles=len(v)))
    out[tag]=rows; print(tag,[(r['f'],r['tile'],round(r['face'],4),round(r['bg_median'],4),round(r['bg_p90'],4),r['n_tiles']) for r in rows],flush=True)
# plate source resolution (radial spectrum cutoff) on the 4K plate and on the 4K scene render
def cutoff(im):
    g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(np.float32); h,w=g.shape; c=g[int(h*0.35):int(h*0.35)+1024,200:200+1024]
    c=c-c.mean(); wdw=np.hanning(1024)[:,None]*np.hanning(1024)[None,:]; F=np.abs(np.fft.fftshift(np.fft.fft2(c*wdw)))**2
    fy,fx=np.meshgrid(np.fft.fftshift(np.fft.fftfreq(1024)),np.fft.fftshift(np.fft.fftfreq(1024)),indexing='ij'); r=np.hypot(fx,fy); bins=np.linspace(0,0.5,26)
    prof=[F[(r>=bins[i])&(r<bins[i+1])].mean() for i in range(25)]; return [float(p) for p in prof],bins
pl=cv2.imread(f'{N}/terrace/layers_6547_t4/plate/p_0158.jpg'); prof,bins=cutoff(pl)
pr=np.array(prof); lp=np.log10(pr); print('plate radial log10 power per band (0..0.5):',[round(float(v),2) for v in lp])
# drop vs the floor
json.dump(dict(out=out,plate_prof=[float(x) for x in lp]),open(P+'/m4_plate.json','w'))
