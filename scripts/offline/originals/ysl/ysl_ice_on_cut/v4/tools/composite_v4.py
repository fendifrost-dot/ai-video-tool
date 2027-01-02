"""Mouth/jaw-only composite: paste the Sync lipsync-2-pro result onto the ORIGINAL Seedance frames, only where the model
changed the picture. Mask per frame = |pro - hosted input| (what the model saw; so codec noise is the only other difference),
blurred, thresholded, kept to the blobs near the strongest change, dilated, held over +-2 frames and feathered. Outside the
mask every pixel is the original clip. Writes a full-length (97 fr) media clip so the XML in/out points stay on the source clock."""
import json,sys,cv2,numpy as np,subprocess,os
V4='/workspace/ysl_ice_on_cut/v4'; ROOT='/workspace/ysl_ice_on_cut'
def read(p):
    c=cv2.VideoCapture(p);o=[]
    while True:
        k,f=c.read()
        if not k:break
        o.append(f)
    return o
def masks(pro,host):
    raw=[]
    for a,b in zip(pro,host):
        d=cv2.GaussianBlur(np.abs(a.astype(np.float32)-b.astype(np.float32)).mean(2),(0,0),3)
        raw.append(d)
    # temporally consistent ROI: the mouth is where the model changed the picture most over the whole range
    # (codec noise / stray reflections are scattered and don't accumulate). Per-frame blobs are kept only inside it.
    E=cv2.GaussianBlur(np.sum(raw,axis=0),(0,0),6); em=(E>0.35*E.max()).astype(np.uint8)
    n,lab,st,_=cv2.connectedComponentsWithStats(em); cy,cx=np.unravel_index(np.argmax(E),E.shape)
    x,y,w,h,_=st[lab[cy,cx]]; pad=int(0.6*max(w,h))+12
    ROI=(max(0,x-pad),max(0,y-pad),min(E.shape[1],x+w+pad),min(E.shape[0],y+h+pad))
    if (ROI[2]-ROI[0])*(ROI[3]-ROI[1])>0.2*E.size:   # weak/diffuse change (small or soft face): fixed window on the hotspot
        ROI=(max(0,cx-60),max(0,cy-60),min(E.shape[1],cx+60),min(E.shape[0],cy+60))
    roi=np.zeros(E.shape,np.float32); roi[ROI[1]:ROI[3],ROI[0]:ROI[2]]=1
    masks.roi=ROI
    raw=[r*roi for r in raw]
    peak=np.max([r.max() for r in raw])
    out=[];areas=[];boxes=[]
    for d in raw:
        m=(d>max(6.0,0.18*peak)).astype(np.uint8)
        n,lab,st,cen=cv2.connectedComponentsWithStats(m)
        if n>1:
            big=1+int(np.argmax(st[1:,cv2.CC_STAT_AREA])); bx,by,bw,bh,_=st[big]
            keep=np.zeros_like(m)
            for j in range(1,n):   # blobs within 1.5x the main blob's size of it (lip corners, chin)
                x,y,w,h,ar=st[j]
                if abs((x+w/2)-(bx+bw/2))<1.5*max(bw,24) and abs((y+h/2)-(by+bh/2))<1.5*max(bh,24) and ar>=8: keep[lab==j]=1
            m=keep; boxes.append((int(bx),int(by),int(bw),int(bh)))
        else: m=np.zeros_like(m); boxes.append(None)
        out.append(m); areas.append(int(m.sum()))
    sz=np.median([b[2] for b in boxes if b] or [20]); k=int(max(5,sz*0.35))|1
    out=[cv2.dilate(m,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(k,k))) for m in out]
    held=[np.max(out[max(0,i-2):i+3],axis=0) for i in range(len(out))]
    fk=int(max(5,sz*0.5))|1
    return [cv2.GaussianBlur(h.astype(np.float32),(fk*2+1,fk*2+1),0)[...,None] for h in held],areas,boxes,float(peak)
if __name__=='__main__':
    plan={p['tag']:p for p in json.load(open(V4+'/work/plan.json'))}
    tags=sys.argv[1:] or list(plan)
    rep=json.load(open(V4+'/work/composite_report.json')) if os.path.exists(V4+'/work/composite_report.json') else {}
    for t in tags:
        p=plan[t]; pf=f'{V4}/work/pro/{t}.mp4'
        if not os.path.exists(pf): print(t,'no result yet'); continue
        src=read(ROOT+'/media/'+p['file']); pro=read(pf); host=read(f'{V4}/work/hosted/{t}.mp4')
        n=min(len(pro),len(host)); want=p['send_b']-p['send_a']
        M,areas,boxes,peak=masks(pro[:n],host[:n])
        out=[f.copy() for f in src]
        for j in range(n):
            i=p['send_a']+j
            out[i]=(pro[j].astype(np.float32)*M[j]+src[i].astype(np.float32)*(1-M[j])).clip(0,255).astype(np.uint8)
        fn=f"v4_pro_{t}_{p['file'].split('_')[1][:8]}.mp4"; p['media']=fn
        pr=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','720x1280','-r','24','-i','-','-c:v','libx264','-crf','14','-preset','slow','-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',f'{V4}/media/{fn}'],stdin=subprocess.PIPE)
        for f in out: pr.stdin.write(f.tobytes())
        pr.stdin.close(); pr.wait()
        shown=[areas[i-p['send_a']] for i in range(p['him_a'],p['him_b']) if 0<=i-p['send_a']<n]
        rep[t]=dict(roi=[int(v) for v in masks.roi],media=fn,pro_frames=len(pro),sent_frames=want,frames_changed=sum(a>30 for a in shown),frames_shown=p['him_b']-p['him_a'],
                    median_mask_px=int(np.median(shown)) if shown else 0,peak_diff=round(peak,1),box=next((b for b in boxes if b),None))
        print(t,rep[t])
        # mask preview for review
        j=n//2; vis=np.hstack([src[p['send_a']+j],pro[j],(M[j][...,0]*255).astype(np.uint8)[...,None].repeat(3,2)])
        cv2.imwrite(f'{V4}/work/mask_{t}.jpg',cv2.resize(vis,(1080,640)))
    json.dump(rep,open(V4+'/work/composite_report.json','w'),indent=1)
