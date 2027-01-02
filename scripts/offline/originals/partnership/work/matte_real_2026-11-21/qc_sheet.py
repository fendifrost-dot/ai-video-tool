import cv2, numpy as np, subprocess, sys
w=sys.argv[1]; frames=[int(x) for x in sys.argv[2].split(',')]
src=f'deliver/{w}{sys.argv[3] if len(sys.argv)>3 else ""}_song176.000-208.458_4K_prores4444_rgba.mov'
W,H=3840,2160
def get(idx):
    b=subprocess.run(['ffmpeg','-v','error','-i',src,'-vf',f'select=eq(n\\,{idx})','-vsync','0','-frames:v','1','-pix_fmt','rgba64le','-f','rawvideo','-'],capture_output=True).stdout
    return np.frombuffer(b,np.uint16).reshape(H,W,4).astype(np.float32)/65535
def font(img,t,y=40,s=1.2):
    cv2.putText(img,t,(12,y),cv2.FONT_HERSHEY_SIMPLEX,s,(0,0,0),5,cv2.LINE_AA); cv2.putText(img,t,(12,y),cv2.FONT_HERSHEY_SIMPLEX,s,(255,255,0),2,cv2.LINE_AA)
rows=[]
for f in frames:
    x=get(f-4224); rgb=x[...,:3][...,::-1]; a=x[...,3:4]
    bg=np.zeros_like(rgb); bg[...]=(1,0,1)  # magenta BGR
    ck=((np.indices((H,W)).sum(0)//32)%2)[...,None]; bg=bg*(0.55+0.45*ck)
    comp=rgb*a+bg*(1-a)
    edge=cv2.Canny((a[...,0]*255).astype(np.uint8),60,180); ov=rgb.copy(); ov[edge>0]=(0,1,0)
    m=(a[...,0]>0.5).astype(np.uint8); ys,xs=np.nonzero(m)
    pts={'top':(xs[ys.argmin()],ys.min()),'left':(xs.min(),ys[xs.argmin()]),'right':(xs.max(),ys[xs.argmax()])}
    # extra: mid-height right & left edges
    my=int((ys.min()+ys.max())*0.35); row=np.nonzero(m[my])[0]
    if len(row): pts['mid_L']=(row.min(),my); pts['mid_R']=(row.max(),my)
    tiles=[]
    big=cv2.resize(np.hstack([rgb,comp,ov]),(1800,338),interpolation=cv2.INTER_AREA)
    big=(big*255).clip(0,255).astype(np.uint8); font(big,f'{w} song frame {f} = {f/24:.3f}s | RGB | over magenta | alpha edge',30,0.8)
    for k,(px,py) in pts.items():
        S=420; x0=int(np.clip(px-S//2,0,W-S)); y0=int(np.clip(py-S//2,0,H-S))
        t=np.hstack([rgb[y0:y0+S,x0:x0+S],comp[y0:y0+S,x0:x0+S],np.repeat(a[y0:y0+S,x0:x0+S],3,2)])
        t=(cv2.resize(t,(540,180),interpolation=cv2.INTER_AREA)*255).astype(np.uint8); font(t,f'{k} 4K 1:1 crop',22,0.6); tiles.append(t)
    while len(tiles)%3: tiles.append(np.zeros_like(tiles[0]))
    grid=np.vstack([np.hstack(tiles[i:i+3]) for i in range(0,len(tiles),3)])
    grid=cv2.resize(grid,(1800,int(grid.shape[0]*1800/1620)))
    rows.append(np.vstack([big,grid]))
out=np.vstack(rows); cv2.imwrite(f'qa/QC_{w}_matte_edges.jpg',out,[cv2.IMWRITE_JPEG_QUALITY,88]); print(out.shape)
