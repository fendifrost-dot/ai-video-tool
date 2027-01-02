from common import *
exec(open('m2_shimmer.py').read().split("# camera windows")[0].split("V={k")[0].replace("d=json.load(open(P+'/m1_detail.json')); CB=d['cam_boxes']; BX=d['boxes']","")) if False else None
d=json.load(open(P+'/m1_detail.json')); CB=d['cam_boxes']
def dog(g): return cv2.GaussianBlur(g,(0,0),1.4)-cv2.GaussianBlur(g,(0,0),3.3)
def hfrel(g):
    a=cv2.GaussianBlur(g,(0,0),0.7)-cv2.GaussianBlur(g,(0,0),1.6); return float(a.std()/(cv2.GaussianBlur(g,(0,0),2.5).std()+1e-6))
def lapstd(g): return float(cv2.Laplacian(g,cv2.CV_32F).var()/(g.var()+1e-6))
def load(p):
    i=cv2.imread(p,-1)
    if i.dtype==np.uint16: i=(i/257.0).astype(np.uint8)
    a=i[:,:,3:4]/255.0; return np.ascontiguousarray((i[:,:,:3]*a+128*(1-a)).astype(np.uint8))
def seq_metric(wins):
    out=[]
    for t in range(len(wins)-1):
        a,b=wins[t],wins[t+1]; s=min(a.shape+b.shape); a=a[:s,:s]; b=b[:s,:s]
        fl=cv2.calcOpticalFlowFarneback(cv2.GaussianBlur(a,(0,0),1.5).astype(np.uint8),cv2.GaussianBlur(b,(0,0),1.5).astype(np.uint8),None,0.5,4,25,3,5,1.1,0)
        gx,gy=np.meshgrid(np.arange(s,dtype=np.float32),np.arange(s,dtype=np.float32)); wb=cv2.remap(b,gx+fl[...,0],gy+fl[...,1],cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
        ha,hb=dog(a),dog(wb); m=s//4; sl=(slice(m,s-m),slice(m,s-m)); out.append(float(np.sqrt(((ha-hb)[sl]**2).mean())/(np.sqrt((ha[sl]**2).mean())+1e-6)))
    return np.array(out)
res={}
for tag in ('E6','E6fx','E6fz'):
    ims=[];bx=[];last=None
    for i in range(1,54):
        im=load(f'{N}/rap/{tag}/fg4k_d1/f_{i:04d}.png')
        if last is None:
            # find face by scanning
            b=None
            for cy in range(1400,2800,300):
                for cx in range(700,1600,300):
                    b=detect_crop(im,cx,cy,420,(1,2))
                    if b: break
                if b: break
        else: b=detect_crop(im,last[0]+last[2]/2,last[1]+last[3]/2,max(last[2]*2,150),(1,2))
        if b is None: b=last
        bx.append(b); last=b; ims.append(im)
    print(tag,'4k card face w',round(np.mean([b[2] for b in bx]),1),flush=True)
    # detail at camera-native size per frame
    ratios=[]; H1=[]; H2=[]; wins_i=[];wins_c=[]
    for i in range(53):
        g=grey(ims[i],inset(bx[i])); cb=inset(CB[i]); gc=grey(cam(i+1),cb); gs=cv2.resize(g,(gc.shape[1],gc.shape[0]),interpolation=cv2.INTER_AREA)
        ratios.append(lapn(gs)/lapn(gc)); H1.append(hfrel(gs)/hfrel(gc)); H2.append(lapstd(gs)/lapstd(gc))
        b=bx[i]; cx=b[0]+b[2]/2; cy=b[1]+b[3]/2; hw=int(b[2]*1.5); w=cv2.cvtColor(ims[i][int(cy-hw):int(cy+hw),int(cx-hw):int(cx+hw)],cv2.COLOR_BGR2GRAY).astype(np.float32); wins_i.append(w)
        c=cam(i+1); cbx=CB[i]; ccx=cbx[0]+cbx[2]/2; ccy=cbx[1]+cbx[3]/2; chw=int(cbx[2]*1.5); wc=cv2.cvtColor(c[int(ccy-chw):int(ccy+chw),int(ccx-chw):int(ccx+chw)],cv2.COLOR_BGR2GRAY).astype(np.float32)
        s=int(round(wc.shape[0]*b[2]/cbx[2])); wins_c.append(cv2.resize(wc,(s,s),interpolation=cv2.INTER_LANCZOS4))
    mi=seq_metric(wins_i); mc=seq_metric(wins_c); r=mi/mc
    z=(mi-np.median(mi))/(1.4826*np.median(abs(mi-np.median(mi)))+1e-6)
    res[tag]=dict(face_w4k=float(np.mean([b[2] for b in bx])),detail_at_cam_native=round(float(np.mean(ratios)),3),detail_f1=round(ratios[0],3),hfrel_mean=round(float(np.mean(H1)),3),hfrel_f1=round(H1[0],3),lapstd_mean=round(float(np.mean(H2)),3),lapstd_f1=round(H2[0],3),resid_ratio_vs_ideal_mean=round(float(r.mean()),3),resid_ratio_max=round(float(r.max()),3),max_pair=int(r.argmax()+1),zflag=[int(i+1) for i in range(len(z)) if z[i]>3],series=[round(float(v),3) for v in r])
    print(tag,{a:b for a,b in res[tag].items() if a!='series'},flush=True)
json.dump(res,open(P+'/m3_card4k.json','w'))
