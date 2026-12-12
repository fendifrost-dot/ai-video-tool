from common import *
d=json.load(open(P+'/m1_detail.json')); CB=d['cam_boxes']; BX=d['boxes']
V={k:frames(p) for k,p in CLIPS.items()}
def smooth(bs):
    a=np.array(bs,float); k=np.ones(5)/5; out=a.copy()
    for j in range(4): out[:,j]=np.convolve(np.pad(a[:,j],2,mode='edge'),k,'valid')
    return out
def dog(g): return cv2.GaussianBlur(g,(0,0),0.9)-cv2.GaussianBlur(g,(0,0),2.2)
def window(img,b,sc=1.0,halfw=1.5):
    cx=b[0]+b[2]/2; cy=b[1]+b[3]/2; hw=int(round(b[2]*halfw)); x0=int(round(cx-hw)); y0=int(round(cy-hw))
    c=img[max(y0,0):y0+2*hw,max(x0,0):x0+2*hw]; c=cv2.cvtColor(c,cv2.COLOR_BGR2GRAY).astype(np.float32)
    return c
def seq_metric(wins):
    out=[]
    for t in range(len(wins)-1):
        a,b=wins[t],wins[t+1]; s=min(a.shape[0],b.shape[0],a.shape[1],b.shape[1]); a=a[:s,:s]; b=b[:s,:s]
        fl=cv2.calcOpticalFlowFarneback(cv2.GaussianBlur(a,(0,0),1.0).astype(np.uint8),cv2.GaussianBlur(b,(0,0),1.0).astype(np.uint8),None,0.5,3,13,3,5,1.1,0)
        gx,gy=np.meshgrid(np.arange(s,dtype=np.float32),np.arange(s,dtype=np.float32)); wb=cv2.remap(b,gx+fl[...,0],gy+fl[...,1],cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
        ha,hb=dog(a),dog(wb); m=s//4; sl=(slice(m,s-m),slice(m,s-m))
        out.append(float(np.sqrt(((ha-hb)[sl]**2).mean())/(np.sqrt((ha[sl]**2).mean())+1e-6)))
    return np.array(out)
# camera windows resampled to each clip's face size
CBs=smooth(CB); res={}
for k in V:
    B=smooth(BX[k]); wc=[];wv=[]
    for i in range(53):
        c=cam(i+1); w=window(c,CBs[i]); r=B[i][2]/CBs[i][2]; s=int(round(w.shape[0]*r)); wc.append(cv2.resize(w,(s,s),interpolation=cv2.INTER_AREA))
        wv.append(window(V[k][i],B[i]))
    mc=seq_metric(wc); mv=seq_metric(wv)
    ratio=mv/mc; z=(mv-np.median(mv))/(1.4826*np.median(abs(mv-np.median(mv)))+1e-6)
    flag=[int(i+1) for i in range(len(mv)) if z[i]>3 and ratio[i]>1.15]
    # box jitter (px at 720) residual from cubic fit
    jit={}
    for j,nm in ((0,'x'),(1,'y'),(2,'w')):
        a=np.array([b[j] for b in BX[k]]); t=np.arange(53); fit=np.polyval(np.polyfit(t,a,3),t); jit[nm]=round(float(np.std(a-fit)),2)
    res[k]=dict(clip_resid_mean=round(float(mv.mean()),3),cam_resid_mean=round(float(mc.mean()),3),ratio_mean=round(float(ratio.mean()),3),ratio_max=round(float(ratio.max()),3),ratio_max_pair=int(ratio.argmax()+1),flag_pairs=flag,box_jitter_px=jit,series=[round(float(v),3) for v in mv],cam_series=[round(float(v),3) for v in mc])
    print(k,{a:b for a,b in res[k].items() if 'series' not in a},flush=True)
json.dump(res,open(P+'/m2_shimmer.json','w'))
