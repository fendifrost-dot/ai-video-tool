exec(open('m5_scalp.py').read().split("res={}; keep={}")[0])
import pickle
sys.path.insert(0,N+'/rap'); 
AMP=0.18
def grain(img_f,seed):
    out=img_f.astype(np.float32); rng=np.random.default_rng(seed); gg=cv2.GaussianBlur(rng.normal(0,1,(H,W)).astype(np.float32),(0,0),0.6); gg/=(gg.std()+1e-8)
    Y=cv2.cvtColor(np.clip(out,0,255).astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32)/255.0
    return np.clip(np.round(out+(gg*AMP*(0.6+0.8*Y*(1-Y)*2))[...,None]),0,255).astype(np.uint8)
Uall=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f'{N}/rap/E6fz/comp_d1.mp4','-vf','scale=720:1280:flags=area+accurate_rnd+full_chroma_int','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE).stdout,np.uint8).reshape(-1,1280,720,3)
tgt=np.array([[[36,56,77]]],np.uint8); tl=cv2.cvtColor(tgt.astype(np.float32)/255.,cv2.COLOR_BGR2Lab)[0,0]; print('Y2 target face rgb 77,56,36 -> hue',round(float(np.degrees(np.arctan2(tl[2],tl[1]))),1),'chroma',round(float(np.hypot(tl[1],tl[2])),1),'L',round(float(tl[0]),1))
tab={}; sheet={}
for i in (1,27,53):
    a=cv2.resize(cv2.imread(f'{N}/rap/E6fz/fg4k_d1/f_{i:04d}.png',-1)[:,:,3],(720,1280),interpolation=cv2.INTER_AREA); a=(a/257.0).round().astype(np.uint8) if a.dtype==np.uint16 else a
    A=stable_alpha([None],real=[a])[0]; U=Uall[i-1].copy(); FM=face_matte(U,A)
    pre=grade_pre(U,A,np.zeros((H,W,1),np.float32),face_gain=0.95,plate=U)
    g=cv2.imread(f'{N}/rap/E6fz/graded_d1/f_{i:04d}.png'); bb=find_face(g); lm=landmarks(g,bb[0]+bb[2]/2,bb[1]+bb[3]/2,bb[2]*1.6,(3,4)); R=regions(lm,A[...,0],(H,W))
    fh=lm[:,1].max()-lm[:,1].min(); y10=lm[10,1]; yy=np.arange(H,dtype=np.float32)[:,None]*np.ones((1,W),np.float32)
    z=np.clip((y10+0.06*fh-yy)/(0.10*fh),0,1); z=cv2.GaussianBlur(z,(0,0),3)[...,None]     # 1 above the forehead line, feathered
    def gain(rgb): return np.array(rgb[::-1],np.float32)
    cur=gain((1.18,1.19,1.03)); neu=gain((1.18,1.18,1.18))
    V={'current (1.18,1.19,1.03)':pre*(1+(cur-1)*FM),
       'opt1 uniform gain (1.18,1.18,1.18)':pre*(1+(neu-1)*FM),
       'opt2 scalp-only neutral':pre*(1+((cur*(1-z)+neu*z)-1)*FM),
       'opt3 half-way (1.18,1.185,1.10)':pre*(1+(gain((1.18,1.185,1.10))-1)*FM),
       'opt4 no head gain':pre}
    tab[i]={}
    for k,v in V.items():
        L=lab(v); tab[i][k]={r:stat(L,m,v) for r,m in R.items()}
        s=tab[i][k]; print(i,k,'scalp hue',s['scalp']['hue'],'C',s['scalp']['chroma'],'L',s['scalp']['L'],'| cheekL hue',s['cheekL']['hue'],'C',s['cheekL']['chroma'],'L',s['cheekL']['L'],'| scalp-cheek hue diff',round(s['scalp']['hue']-(s['cheekL']['hue']+s['cheekR']['hue'])/2,1))
    sheet[i]=(V,lm,A,FM)
    if i==27:
        for k,v in V.items():
            g2=grain(np.clip(v,0,255)* 1.0,1000+i-1)   # grain pass as perfmatch_rap (non-head parts of the frame are 'pre' here; only the head is shown)
            cv2.imwrite(f'{P}/view/f27_{k.split(" ")[0]}.png',g2)
        cv2.imwrite(f'{P}/view/f27_shipped.png',g)
json.dump(tab,open(P+'/m5b_scalp_opts.json','w'),indent=1)
