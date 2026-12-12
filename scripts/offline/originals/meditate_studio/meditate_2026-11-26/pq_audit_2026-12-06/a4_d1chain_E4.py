from audit_lib import *
import pickle
C=N+'/rap/E4'; g=pickle.load(open('E4_geom.pkl','rb')); n=52
def Sc_of(i):
    zs,zr,ze,A,D=1.76,2.2,2.2,10,84; Z=lambda n_: (zs+(zr-zs)*(1-(1-n_/A)**3)) if n_<A else zr; E=lambda n_:(1-min(n_/A,1))**3
    z=Z(i); cw,ch=2160/z,3840/z; x0=float(np.clip(0.46*2160-0.5*cw+D*E(i)*cw/720,0,2160-cw)); y0=float(np.clip(0.577*3840-0.36*ch,0,3840-ch)); kk=720/cw
    return np.array([[kk,0,-x0*kk],[0,kk,-y0*kk],[0,0,1]])
SAMP=list(range(2,n,6))
comp=vframes(C+'/comp_d1.mp4',0,n-1,2160,3840)[:,:,:,:] if False else None
def vf1(p,j,w,h):
    raw=subprocess.run(['ffmpeg','-v','error','-i',p,'-vf',f"select='eq(n\\,{j})'",'-fps_mode','passthrough','-frames:v','1','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE,check=True).stdout
    return np.frombuffer(raw,np.uint8).reshape(h,w,3)
S720=vframes(C+'/E4_graded_d1_song_720.mp4',0,n-1,720,1280)
rows={}
for i in SAMP:
    j=i+1; M=(np.linalg.inv(Sc_of(i))@g['MF'][i])  # camera px -> comp 4K px
    cam=cv2.imread(f'{C}/take_pillow/f_{j:04d}.png')
    ide4=cv2.warpAffine(cam,M[:2],(2160,3840),flags=cv2.INTER_LANCZOS4)
    M3=np.diag([1/3,1/3,1])@M; sc=np.sqrt(abs(np.linalg.det(M3[:2,:2]))); pre=sc/0.9
    ide7=cv2.warpAffine(cv2.resize(cam,None,fx=pre,fy=pre,interpolation=cv2.INTER_AREA),(M3@np.diag([1/pre,1/pre,1]))[:2],(720,1280),flags=cv2.INTER_LANCZOS4)
    b7=find_face(ide7); b4=[v*3 for v in b7]
    def rgb16(p): a=cv2.imread(p,-1); return (a[:,:,:3].astype(np.float32)/257).clip(0,255).astype(np.uint8)
    st4={'a static_fg_d1 (4K, placed performer)':rgb16(f'{C}/static_fg_d1/f_{j:04d}.png'),
         'b fg4k_d1 (4K, after card/relight/grade-pre)':rgb16(f'{C}/fg4k_d1/f_{j:04d}.png'),
         'c comp_d1.mp4 (4K h264 11.8 Mbps)':vf1(C+'/comp_d1.mp4',i,2160,3840),
         'd E4_terrace_d1.mp4 (4K 105 Mbps)':vf1(C+'/E4_terrace_d1.mp4',i,2160,3840)}
    for k,v in st4.items(): rows.setdefault(k,[]).append(measure_vs(v,ide4,inset(b4)))
    st7={'e graded_d1 PNG (720)':cv2.imread(f'{C}/graded_d1/f_{j:04d}.png'),'f E4_graded_d1_song_720.mp4 (2.8 Mbps)':S720[i]}
    for k,v in st7.items(): rows.setdefault(k,[]).append(measure_vs(v,ide7,inset(b7)))
    if i==SAMP[2]:
        x,y,w,h=[int(v) for v in b4]; cr=lambda im: cv2.resize(im[y-60:y+h+60,x-60:x+w+60],(420,int(420*(h+120)/(w+120))),interpolation=cv2.INTER_AREA)
        cv2.imwrite('view/E4_d1_chain_4k.jpg',np.hstack([cr(ide4)]+[cr(v) for v in st4.values()]))
    print(i,'face4k',b4[2],flush=True)
res={k:agg(v) for k,v in rows.items()}
for k,v in res.items(): print(k,v)
json.dump(res,open('a4_E4_d1.json','w'),indent=1)
