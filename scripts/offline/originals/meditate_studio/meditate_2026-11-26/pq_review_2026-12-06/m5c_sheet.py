exec(open('m5b_scalp_opts.py').read().split("tab={}; sheet={}")[0])
i=27
a=cv2.resize(cv2.imread(f'{N}/rap/E6fz/fg4k_d1/f_{i:04d}.png',-1)[:,:,3],(720,1280),interpolation=cv2.INTER_AREA); a=(a/257.0).round().astype(np.uint8) if a.dtype==np.uint16 else a
A=stable_alpha([None],real=[a])[0]; U=Uall[i-1].copy(); FM=face_matte(U,A)
pre=grade_pre(U,A,np.zeros((H,W,1),np.float32),face_gain=0.95,plate=U)
g=cv2.imread(f'{N}/rap/E6fz/graded_d1/f_{i:04d}.png'); bb=find_face(g); lm=landmarks(g,bb[0]+bb[2]/2,bb[1]+bb[3]/2,bb[2]*1.6,(3,4)); R=regions(lm,A[...,0],(H,W))
fh=lm[:,1].max()-lm[:,1].min(); y10=lm[10,1]; yy=np.arange(H,dtype=np.float32)[:,None]*np.ones((1,W),np.float32)
z=cv2.GaussianBlur(np.clip((y10+0.06*fh-yy)/(0.10*fh),0,1),(0,0),3)[...,None]
gain=lambda rgb: np.array(rgb[::-1],np.float32); cur=gain((1.18,1.19,1.03)); neu=gain((1.18,1.18,1.18))
def chroma_pull(img,zone,f):
    L=lab(img); L[...,1:3]*=(1-(1-f)*zone); return np.clip(cv2.cvtColor(L,cv2.COLOR_Lab2BGR),0,1)*255
curv=pre*(1+(cur-1)*FM)
V=[('camera, not graded',None),('shipped now',curv),('opt1 equal gain',pre*(1+(neu-1)*FM)),('opt3 half-way',pre*(1+(gain((1.18,1.185,1.10))-1)*FM)),('opt5 scalp chroma x0.8',chroma_pull(curv,z*FM,0.80))]
t=chroma_pull(curv,z*FM,0.80); L=lab(t); print('opt5 scalp',stat(L,R['scalp'],t)['hue'],stat(L,R['scalp'],t)['chroma'],'cheek',stat(L,R['cheekL'],t)['hue'])
cx=int(lm[:,0].mean()); cy=int(lm[:,1].mean())-10; tiles=[]
c=cam(i); clm=landmarks(c,1080,2080,420,(1,2)); r=(lm[:,0].max()-lm[:,0].min())/(clm[:,0].max()-clm[:,0].min()); ccx=int(clm[:,0].mean()); ccy=int(clm[:,1].mean())-10/r
for name,v in V:
    if v is None:
        w=int(150/r); t=c[int(ccy-1.25*w):int(ccy+1.25*w),ccx-w:ccx+w]; t=cv2.resize(t,(300,375),interpolation=cv2.INTER_AREA)
    else:
        v8=np.clip(g.astype(np.float32)+(v-curv),0,255).astype(np.uint8); t=v8[cy-188:cy+187,cx-150:cx+150]
    t=cv2.resize(t,None,fx=2,fy=2,interpolation=cv2.INTER_LANCZOS4); cv2.rectangle(t,(0,0),(t.shape[1],44),(0,0,0),-1); cv2.putText(t,name,(10,31),cv2.FONT_HERSHEY_SIMPLEX,0.85,(255,255,255),2,cv2.LINE_AA); tiles.append(t)
tiles.append(np.zeros_like(tiles[0]))
sheetimg=np.vstack([np.hstack(tiles[:3]),np.hstack(tiles[3:6])]); cv2.imwrite(P+'/view/scalp_options_sheet_f27.jpg',sheetimg,[cv2.IMWRITE_JPEG_QUALITY,90]); print(sheetimg.shape); cv2.imwrite(P+'/view/scalp_small.jpg',cv2.resize(sheetimg,None,fx=0.6,fy=0.6,interpolation=cv2.INTER_AREA),[cv2.IMWRITE_JPEG_QUALITY,88])
