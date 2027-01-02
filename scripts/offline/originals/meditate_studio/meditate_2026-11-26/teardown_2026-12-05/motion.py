import cv2, numpy as np, subprocess, json, sys
def frames(src,ss,n,w=360,h=640):
    p=subprocess.run(['ffmpeg','-v','error','-ss',str(ss),'-i',src,'-frames:v',str(n),'-vf',f'scale={w}:{h}','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True).stdout
    a=np.frombuffer(p,np.uint8); k=len(a)//(w*h); return a[:k*w*h].reshape(k,h,w)
def analyse(name,src,ss,n):
    F=frames(src,ss,n); dis=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    fl=[dis.calc(F[i],F[i+1],None) for i in range(len(F)-1)]; fl=np.array(fl)  # t,h,w,2
    # global camera motion removed: subtract per-frame median flow
    med=np.median(fl.reshape(len(fl),-1,2),axis=1); loc=fl-med[:,None,None,:]
    mag=np.linalg.norm(loc,axis=3)
    gh,gw=16,9; H,W=F.shape[1:]; cells=[]
    for i in range(gh):
        for j in range(gw):
            c=loc[:,i*H//gh:(i+1)*H//gh,j*W//gw:(j+1)*W//gw]
            cells.append((np.linalg.norm(c,axis=3).mean(), c[...,1].mean(axis=(1,2)), c[...,0].mean(axis=(1,2))))
    act=[c for c in cells if c[0]>np.percentile([c[0] for c in cells],75) and c[0]>0.3]
    def mc(series):
        S=np.array(series); S=S-S.mean(1,keepdims=True); S=S/(S.std(1,keepdims=True)+1e-6); C=S@S.T/S.shape[1]; iu=np.triu_indices(len(S),1); return float(C[iu].mean()) if len(S)>1 else None
    unison_vy=mc([c[1] for c in act]); unison_mag=None
    # cadence: per-frame local motion energy; smoothness = lag-1 autocorr of the energy series
    e=mag.mean(axis=(1,2)); ee=e-e.mean(); ac1=float((ee[1:]*ee[:-1]).sum()/((ee*ee).sum()+1e-9))
    # motion blur: sharpness in moving vs still pixels
    lap=np.array([np.abs(cv2.Laplacian(F[i].astype(np.float32),cv2.CV_32F)) for i in range(len(fl))])
    mv=mag>2.0; st=mag<0.3
    blur_ratio=float(lap[mv].mean()/lap[st].mean()) if mv.sum()>1000 and st.sum()>1000 else None
    # grain: temporal noise in still pixels (frame diff std where flow ~0)
    d=np.abs(np.diff(F.astype(np.float32),axis=0)); grain=float(np.median(d[st])) if st.sum()>1000 else None
    r=dict(clip=name,frames=len(F),active_cells=len(act),unison_corr_vertical=round(unison_vy,3) if unison_vy is not None else None,
           motion_energy_lag1_autocorr=round(ac1,3),sharpness_moving_vs_still=round(blur_ratio,2) if blur_ratio else None,temporal_noise_still=round(grain,2) if grain is not None else None,mean_local_motion_px=round(float(mag.mean()),2))
    print(json.dumps(r),flush=True); return r
G3='/Volumes/T7/_avt_work/meditate_2026-11-26/gate/g3/G3_fb56356a.mp4'; G5='/Volumes/T7/_avt_work/meditate_2026-11-26/gate/g5/G5_1e633222.mp4'
R='/Users/workhard/avt_work/meditate_2026-11-26'
res=[analyse('G3 climb (C2) 0.5-3.3s',G3,0.5,67),analyse('G3 gate (C4)',G3,5.42,53),analyse('G3 pour through (C8)',G3,7.67,105),
 analyse('I_invasion 28 Nov storming',R+'/kept_footage/I_invasion_9f577ca5.mp4',3.9,120),
 analyse('G5 courtyard fight',G5,2.33,110),analyse('H1 his fight (hit 1)',R+'/fight_gen/h1/dl_try2/H1_try2_2e23ad4d.mp4',0,96),
 analyse('H_crane hall war 28 Nov',R+'/kept_footage/H_crane_ceb2051f.mp4',3.4,140),
 analyse('his real take 6547 (room)','/Volumes/T7/MEDITATE AVT /PERFORMANCE SHOTS/IMG_6547.MOV',50,96)]
json.dump(res,open('motion.json','w'),indent=1)
