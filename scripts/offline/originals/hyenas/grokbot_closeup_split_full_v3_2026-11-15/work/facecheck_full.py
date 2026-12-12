import cv2,numpy as np,json,math,sys,subprocess
sys.path.insert(0,'.'); from common import *
MOV=sys.argv[1]; LOGF=sys.argv[2]; OUTJ=sys.argv[3]; STRIP=sys.argv[4]
ACC='accurate_rnd+full_chroma_int+bitexact'; CU='/workspace/hyenas_finish/closeup_v1/src'
def seq(path,fmt,c,dt):
    pr=subprocess.Popen(['ffmpeg','-v','error','-sws_flags',ACC,'-i',path,'-f','rawvideo','-pix_fmt',fmt,'-'],stdout=subprocess.PIPE); n=1080*1920*c*(2 if dt==np.uint16 else 1)
    while True:
        b=pr.stdout.read(n)
        if len(b)<n: break
        yield np.frombuffer(b,dt).reshape(1920,1080,c)
def readall(path):
    return [x.copy() for x in seq(path,'rgb24',3,np.uint8)]
L=json.load(open(LOGF)); GEO={}
for s in SLOTS: GEO[s[0]]={int(k):v for k,v in json.load(open(f'slot_{s[0]}.json'))['cu_geom'].items()}
def lab(t,s): t=t.copy(); cv2.putText(t,s,(4,14),cv2.FONT_HERSHEY_SIMPLEX,0.42,(255,255,255),1,cv2.LINE_AA); return t
res={}; cut=[]; strips={}; cuk=None; cur=None; sift=cv2.SIFT_create()
for r,o16,v6 in zip(L,seq(MOV,'rgb48le',3,np.uint16),seq('/workspace/director/hyenas_hype/review_v4/hyenas_hype_review_v6c_preview.mp4','rgb24',3,np.uint8)):
    o=np.round(o16/257.).astype(np.uint8)
    if r['seg']=='cutaway':
        cut.append(float(np.abs(o16/257.-v6).mean())); continue
    S=r['seg']
    if cur!=S: cuk=readall(f"{CU}/hyenas_{r['cu']}_3ft_realpixels_key85.mp4"); cur=S
    R=res.setdefault(S,dict(frames=0,face_after_mean=[],sift=[],changed_vs_v6c=[]))
    R['frames']+=1; R['changed_vs_v6c'].append(float(np.abs(o16/257.-v6).mean()))
    g=r['cu_f']; d=cuk[g]; m=r['mid']; Mi=np.float64(m['Mi'])
    x0,y0,x1,y1=r['mid_face_box']
    ex=cv2.warpAffine(d,Mi,(1080,640),flags=cv2.INTER_LANCZOS4|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REFLECT)
    R['face_after_mean'].append(float(np.abs(ex[y0-640:y1-640,x0:x1].astype(float)-o[y0:y1,x0:x1]).mean()))
    if r['p']%2==0:
        Z=m['Z']
        try:
            k1,d1=sift.detectAndCompute(cv2.cvtColor(o[y0:y1,x0:x1],cv2.COLOR_RGB2GRAY),None)
            sx0,sy0=int(m['cx']-700/Z),int(m['cy']-500/Z); dd=d[max(sy0,0):sy0+1000,max(sx0,0):sx0+1080]
            k2,d2=sift.detectAndCompute(cv2.cvtColor(dd,cv2.COLOR_RGB2GRAY),None)
            mt=cv2.BFMatcher().knnMatch(d1,d2,k=2); good=[a for a,b in mt if a.distance<0.7*b.distance]
            p1=np.float32([k1[a.queryIdx].pt for a in good])+[x0,y0-640]; p2=np.float32([k2[a.trainIdx].pt for a in good])+[max(sx0,0),max(sy0,0)]
            W,inl=cv2.estimateAffinePartial2D(p1,p2,method=cv2.RANSAC,ransacReprojThreshold=1.0)
            wrp=cv2.warpAffine(d,W,(1080,640),flags=cv2.INTER_LANCZOS4|cv2.WARP_INVERSE_MAP)
            reg=np.abs(wrp[y0-640:y1-640,x0:x1].astype(float)-o[y0:y1,x0:x1].astype(float))
            sc=math.sqrt(abs(np.linalg.det(W[:,:2]))); rot=math.degrees(math.atan2(W[1,0],W[0,0]))
            R['sift'].append(dict(p=r['p'],inl=int(inl.sum()),zerr=abs(1/sc-Z),roterr=abs(rot-m['rot_deg']),terr=float(np.abs(W[:,2]-Mi[:,2]).max()),resid=float(reg.mean())))
        except Exception as e: R['sift'].append(dict(p=r['p'],fail=str(e)[:80]))
    if r['p']%5==0:
        fb=GEO[S][g]['face']; cx,cy=fb[0]+fb[2]/2,fb[1]+fb[3]/2; hs=fb[3]*0.85
        a_=lab(cv2.resize(d[int(cy-hs):int(cy+hs),int(cx-hs/1.2):int(cx+hs/1.2)],(170,204)),f'deliv f{g}')
        fo=[(x0+x1)/2,(y0+y1)/2]; ho=(y1-y0)/1.2*0.85
        b_=lab(cv2.resize(o[max(0,int(fo[1]-ho)):int(fo[1]+ho),max(0,int(fo[0]-ho/1.2)):int(fo[0]+ho/1.2)],(170,204)),f'mine p{r["p"]} Z{m["Z"]:.2f}')
        strips.setdefault(S,[]).append((a_,b_))
out={}
for S,R in res.items():
    ok=[x for x in R['sift'] if 'zerr' in x]
    mx=max(r_['mid_face_maxdiff_vs_warped_delivered'] for r_ in L if r_['seg']==S)
    out[S]=dict(frames=R['frames'],before_encode_face_maxdiff=mx,after_encode_face_vs_exact_rewarp_mean_max=round(max(R['face_after_mean']),3),
                sift_frames=len(R['sift']),sift_ok=len(ok),sift_max_zoom_err=round(max(x['zerr'] for x in ok),4),sift_max_rot_err_deg=round(max(x['roterr'] for x in ok),3),
                sift_max_shift_err_px=round(max(x['terr'] for x in ok),2),sift_resid_mean_max=round(max(x['resid'] for x in ok),3),min_change_vs_v6c=round(min(R['changed_vs_v6c']),2))
out['cutaways']=dict(frames=len(cut),vs_v6c_mean_max=round(max(cut),3),vs_v6c_mean_avg=round(float(np.mean(cut)),3))
rows=[]
for S in sorted(strips):
    a=[x[0] for x in strips[S]][:14]; b=[x[1] for x in strips[S]][:14]
    while len(a)<14: a.append(np.zeros_like(a[0])); b.append(np.zeros_like(a[0]))
    hdr=np.zeros((18,170*14,3),np.uint8); cv2.putText(hdr,S,(4,14),cv2.FONT_HERSHEY_SIMPLEX,0.5,(255,255,0),1)
    rows+=[hdr,np.hstack(a),np.hstack(b)]
cv2.imwrite(STRIP,cv2.cvtColor(np.vstack(rows),cv2.COLOR_RGB2BGR),[cv2.IMWRITE_JPEG_QUALITY,88])
print(json.dumps(out,indent=1)); json.dump(out,open(OUTJ,'w'),indent=1)
