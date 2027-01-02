exec(open('m5_scalp.py').read().split("res={}; keep={}")[0])
def patches(lm,shape):
    fw=lm[:,0].max()-lm[:,0].min(); fh=lm[:,1].max()-lm[:,1].min(); cx=lm[:,0].mean(); y10=lm[10,1]; m=np.zeros(shape,bool)
    m[int(y10-0.20*fh):int(y10-0.05*fh),int(cx-0.2*fw):int(cx+0.2*fw)]=True
    ch=np.zeros(shape,bool); 
    for k in (50,280): ch[int(lm[k,1]-0.02*fh):int(lm[k,1]+0.02*fh),int(lm[k,0]-0.03*fw):int(lm[k,0]+0.03*fw)]=True
    return m,ch
rows={}
def meas(name,img):
    bb=find_face(img); lm=landmarks(img,bb[0]+bb[2]/2,bb[1]+bb[3]/2,bb[2]*1.6,(3,4)); s,c=patches(lm,img.shape[:2]); L=lab(img.astype(np.float32))
    a=stat(L,s,img.astype(np.float32)); b=stat(L,c,img.astype(np.float32)); print(name,'scalp hue',a['hue'],'C',a['chroma'],'L',a['L'],'| cheek hue',b['hue'],'C',b['chroma'],'L',b['L'])
for f in ('C9_1106','C13_1331','E4_2258','E4_2274','E8_2457','E12_2614','E1_2117'): meas('fixv2 '+f,cv2.imread(f'v2fr/{f}.png'))
for i in (14,27,40): meas(f'E6fz graded f{i}',cv2.imread(f'{N}/rap/E6fz/graded_d1/f_{i:04d}.png'))
for i in (14,27): meas(f'E6 delivered graded f{i}',cv2.imread(f'{N}/rap/E6/graded_d1/f_{i:04d}.png'))
