import cv2, numpy as np, sys, json
w=sys.argv[1]; rows=[]
prev=None
for f in range(4224,5004):
    a=cv2.imread(f'alpha16_{w}/alpha_{f:05d}.png',cv2.IMREAD_UNCHANGED)
    s=cv2.resize(a,(480,270),interpolation=cv2.INTER_AREA).astype(np.float32)/65535
    area=float(s.mean()); semi=float(((s>0.1)&(s<0.9)).mean())
    ys,xs=np.nonzero(s>0.5)
    bbox=[int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())] if len(xs) else None
    # blobs
    n,lab,st,_=cv2.connectedComponentsWithStats((s>0.5).astype(np.uint8))
    big=sorted(st[1:,4])[::-1]; blobs=int(sum(1 for b in big if b>30))
    d=float(np.abs(s-prev).mean()) if prev is not None else 0
    prev=s
    rows.append(dict(f=f,song=round(f/24,3),area=round(area,4),semi=round(semi,4),diff=round(d,4),bbox=bbox,blobs=blobs))
json.dump(rows,open(f'qa/alpha_stats_{w}.json','w'))
A=np.array([r['area'] for r in rows]); D=np.array([r['diff'] for r in rows]); S=np.array([r['semi'] for r in rows])
print(w,'area min/med/max',A.min(),np.median(A),A.max(),'diff p99',np.percentile(D,99),'max',D.max(),'semi med',np.median(S),'max',S.max())
for r in rows:
    if r['diff']>max(0.01,np.percentile(D,99.5)) or r['blobs']>1 or r['semi']>3*np.median(S): print(' flag',r)
