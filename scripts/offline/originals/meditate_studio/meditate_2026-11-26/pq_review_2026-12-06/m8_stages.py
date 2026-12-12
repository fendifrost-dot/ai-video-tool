from common import *
d=json.load(open(P+'/m1_detail.json')); CB=d['cam_boxes']
def hfrel(g):
    a=cv2.GaussianBlur(g,(0,0),0.7)-cv2.GaussianBlur(g,(0,0),1.6); return float(a.std()/(cv2.GaussianBlur(g,(0,0),2.5).std()+1e-6))
def load(p):
    i=cv2.imread(p,-1)
    if i.dtype==np.uint16: i=(i/257.0).astype(np.uint8)
    if i.ndim==3 and i.shape[2]==4:
        a=i[:,:,3:4]/255.0; i=np.ascontiguousarray((i[:,:,:3]*a+128*(1-a)).astype(np.uint8))
    return i
def scan(im):
    for cy in range(1400,3000,250):
        for cx in range(700,1700,250):
            b=detect_crop(im,cx,cy,420,(1,2))
            if b and b[2]>60: return b
stages=[('camera png',lambda i:f'{N}/rap/E6/take_raw/k_{2776+i}.png'),
 ('placed (one Lanczos warp)',lambda i:f'{N}/rap/E6fz/placed4k/static_fg/f_{i:04d}.png'),
 ('relit (Beeble ratio)',lambda i:f'{N}/rap/E6fz/rel/f_{i:04d}.png'),
 ('graded (robe/skin step)',lambda i:f'{N}/rap/E6fz/static_fg_d1/f_{i:04d}.png'),
 ('Blender card (Closest, 0.3)',lambda i:f'{N}/rap/E6fz/fg4k_d1/f_{i:04d}.png'),
 ('as-delivered chain: Blender card (Cubic, 1.0)',lambda i:f'{N}/rap/E6/fg4k_d1/f_{i:04d}.png'),
 ('as-delivered chain: placed (2x bilinear)',lambda i:f'{N}/rap/E6/placed4k/static_fg/f_{i:04d}.png' )]
out={}
for name,fn in stages:
    r=[]
    for i in (1,27,53):
        p=fn(i)
        if not os.path.exists(p): r=None; break
        im=load(p); b=scan(im)
        if b is None: r=None; break
        g=grey(im,inset(b)); cb=CB[i-1]; gc=grey(cam(i),inset(cb)); gs=cv2.resize(g,(gc.shape[1],gc.shape[0]),interpolation=cv2.INTER_AREA)
        r.append((round(hfrel(gs)/hfrel(gc),3),round(lapn(gs,0.8)/lapn(gc,0.8),3),round(b[2])))
    out[name]=r; print(name,r,flush=True)
json.dump(out,open(P+'/m8_stages.json','w'))
