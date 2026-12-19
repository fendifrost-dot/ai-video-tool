import sys,os,json; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import cv2,numpy as np
from render_ending_v2 import load_vid,END
from render_move import *
import render_move as RM
import render_ending_v3b as R3
HERE=RM.HERE; Y=f'{BASE}/y2'
G=np.load(f'{HERE}/graded4k_d3.npy',mmap_mode='r'); S=np.load(f'{HERE}/shot_v4_grained.npy'); U=np.load(f'{HERE}/shot_v4_ungrained.npy'); P=RM.path()
rep={}
# ---- camera / judder (commanded path)
cx=np.array([p[0] for p in P]); cy=np.array([p[1] for p in P]); cw=np.array([p[2] for p in P]); z=W4/cw
HX,HY=RM.HEAD_CX,RM.HEAD_CY
sx=(HX-cx)*z; sy=(HY-cy)*z      # head screen offset from centre, output px at z (source px * z)... in 4K-scale
hx_out=(HX-(cx-cw/2))/cw*OW; hy_out=(HY-(cy-cw*16/9/2))/(cw*16/9)*OH
d2=lambda a: np.abs(a[2:]-2*a[1:-1]+a[:-2])
rep['camera']=dict(zoom_start=float(z[0]),zoom_end=float(z[-1]),move_frames=RM.MOVE_N,move_seconds=RM.MOVE_N/24,easing='smootherstep (6u^5-15u^4+10u^3) on log-zoom, head anchored on a straight screen line',
  max_d2_logzoom=float(d2(np.log(z)).max()),max_d2_head_out_px_x=float(d2(hx_out).max()),max_d2_head_out_px_y=float(d2(hy_out).max()),max_head_speed_out_px_per_frame=float(np.hypot(np.diff(hx_out),np.diff(hy_out)).max()))
# ---- measured motion between output frames (tracked background features, ungrained output)
g=[cv2.cvtColor(u,cv2.COLOR_BGR2GRAY) for u in U]
A=[cv2.imread(f'{Y}/fg4k_d3/f_{k+1:04d}.png',cv2.IMREAD_UNCHANGED)[...,3] for k in (0,)]
tr=[]
for k in range(RM.MOVE_N+3):
    p0=cv2.goodFeaturesToTrack(g[k],600,0.01,8)
    if p0 is None: tr.append((np.nan,)*3); continue
    p1,st,_=cv2.calcOpticalFlowPyrLK(g[k],g[k+1],p0,None,winSize=(21,21),maxLevel=3)
    ok=st[:,0]==1
    # background only: drop points on his big motion region by robust fitting
    M,inl=cv2.estimateAffinePartial2D(p0[ok],p1[ok],method=cv2.RANSAC,ransacReprojThreshold=0.7)
    s=np.hypot(M[0,0],M[1,0]); tr.append((M[0,2],M[1,2],s,int(inl.sum())))
tr=np.array(tr); rep['measured_motion']=dict(scale_per_frame=tr[:,2].round(5).tolist()[:RM.MOVE_N],inliers_min=int(tr[:RM.MOVE_N,3].min()))
ls=np.log(tr[:RM.MOVE_N,2]); rep['measured_motion'].update(max_abs_d2_logscale=float(d2(ls).max()),max_abs_jump_logscale_residual_vs_smooth=float(np.abs(ls-np.convolve(ls,np.ones(5)/5,'same'))[3:-3].max()))
# ---- tightest frame: edge quality, sharpness
def ring_out(img,a8):
    b=(a8>127).astype(np.uint8); dist=cv2.distanceTransform(1-b,cv2.DIST_L2,3); gy=cv2.cvtColor(img,cv2.COLOR_BGR2GRAY).astype(np.float32)
    keep=np.ones(gy.shape,bool); keep[:8]=False; keep[-8:]=False; keep[:,:8]=False; keep[:,-8:]=False
    near=(dist>2)&(dist<=5)&keep; far=(dist>10)&(dist<=16)&keep
    return float(gy[near].mean()/gy[far].mean()),int(near.sum())
cmp_=load_vid(f'{Y}/comp_d3.mp4')           # ungrained comp 4K for source reference
cx0,cy0,cw0=P[0][:3]
src0=np.clip(np.round(RM.render_frame(cmp_[0],cx0,cy0,cw0)),0,255).astype(np.uint8)
a4=cv2.imread(f'{Y}/fg4k_d3/f_0001.png',cv2.IMREAD_UNCHANGED)[...,3]; a8=(a4/257.0).round().astype(np.uint8)
a_o=np.clip(np.round(RM.render_frame(a8.astype(np.float32),cx0,cy0,cw0)),0,255).astype(np.uint8)
rg,n1=ring_out(U[0],a_o); rs,_=ring_out(src0,a_o)
rep['halo_tightest_frame']=dict(ring_ratio_graded=rg,ring_ratio_source_comp_same_crop=rs,ring_px=n1,note='near band 2-5 px vs far band 10-16 px from the real alpha edge at output pixels; 1.00 = no ring; the source comp itself is the reference')
# edge crops 5x
def crop5(img,x,y,w=120,h=120): return cv2.resize(img[y:y+h,x:x+w],None,fx=5,fy=5,interpolation=cv2.INTER_NEAREST)
hx,hy=int(hx_out[0]),int(hy_out[0])
tiles=[]
for (x,y,lab) in [(hx-110,hy-60,'head left edge'),(hx+40,hy-90,'head right edge/ear'),(10,760,'robe left edge low')]:
    x=max(0,min(x,OW-120)); y=max(0,min(y,OH-120))
    a=crop5(S[0],x,y); b=crop5(src0,x,y)
    cv2.putText(a,'v4 graded+grain',(8,24),0,0.7,(0,255,255),2); cv2.putText(b,'source comp (no grade)',(8,24),0,0.7,(0,255,255),2); cv2.putText(a,lab,(8,590),0,0.7,(255,255,0),2)
    tiles.append(np.hstack([a,b]))
cv2.imwrite(f'{OUT}/y2_v4_start_frame_edge_crop_5x.jpg',np.vstack(tiles[:2]),[cv2.IMWRITE_JPEG_QUALITY,92])
cv2.imwrite(f'{HERE}/edge_crop3.jpg',tiles[2],[cv2.IMWRITE_JPEG_QUALITY,92])
# sharpness: start frame face region vs the generated close-up (ending frame 60)
end=load_vid(END)
def sharp(img,box):
    x0,y0,x1,y1=box; gy=cv2.cvtColor(img[y0:y1,x0:x1],cv2.COLOR_BGR2GRAY).astype(np.float32)
    gx_=cv2.Sobel(gy,cv2.CV_32F,1,0); gy_=cv2.Sobel(gy,cv2.CV_32F,0,1); e=np.hypot(gx_,gy_)
    lap=cv2.Laplacian(gy,cv2.CV_32F)
    F=np.abs(np.fft.fftshift(np.fft.fft2(gy-gy.mean()))); h,w=F.shape; yy,xx=np.indices(F.shape); r=np.hypot((yy-h/2)/h,(xx-w/2)/w)
    hf=float(F[(r>0.25)&(r<0.5)].sum()/F[r<0.5].sum())
    return dict(sobel_mean=float(e.mean()),laplacian_var=float(lap.var()),hf_energy_frac=hf)
box=(250,240,460,500)
rep['sharpness_face_box']=dict(v4_start_frame=sharp(S[0],box),generated_closeup_ending_frame61=sharp(end[60],box),generated_closeup_ending_frame11=sharp(end[10],box),v3b_wide_him=None)
cv2.imwrite(f'{HERE}/sharp_compare.jpg',np.hstack([S[0][240:500,250:460],end[60][240:500,250:460],end[10][240:500,250:460]]))
# ---- wide-frame equivalence with v3b: same pipeline at z=1 on G[35] vs v3b frame 471+35
v3b=load_vid(f'{OUT}/ending_graded_v3b_continuous.mp4')[471:]
for k in (0,35):
    w=RM.render_frame(G[k],W4/2,H4/2,W4); w=finish_ungrained(w,seed=1000+k,amp=AMP)
    dd=w.astype(np.float32)-v3b[k].astype(np.float32); ar=cv2.resize(np.ascontiguousarray(G[k]),(OW,OH),interpolation=cv2.INTER_AREA)
    rep[f'wide_equiv_frame{k+1}']=dict(mean_abs_vs_v3b_file=float(np.abs(dd).mean()),signed_BGR=dd.mean((0,1)).round(2).tolist(),note='v3b file has the known ~2 level encode/decode shift; expected from the encode path',
      lap_var_ours=float(cv2.Laplacian(cv2.cvtColor(w,cv2.COLOR_BGR2GRAY),cv2.CV_32F).var()),lap_var_v3b=float(cv2.Laplacian(cv2.cvtColor(v3b[k],cv2.COLOR_BGR2GRAY),cv2.CV_32F).var()),
      vs_area_down_mean_abs=float(np.abs(RM.render_frame(G[k],W4/2,H4/2,W4)-ar.astype(np.float32)).mean()))
# ---- sky flicker: static (pre-move) and compensated moving
sky720=R3.stable_sky([R3.sky_raw(cv2.resize(f,(720,1280),interpolation=cv2.INTER_AREA)) for f in cmp_[:36]],static=True)[0][...,0]>0.95
wide=[finish_ungrained(RM.render_frame(G[k],W4/2,H4/2,W4),seed=1000+k,amp=AMP) for k in range(N)]
rep['sky_flicker_static_graded_wide']=dict(frames1_36=R3.flicker(wide[:36],sky720),frames1_60=R3.flicker(wide,sky720),v3b_reference_d1_d2_std=[0.0244,0.0467,0.0255])
# compensated: warp each moving output frame back to wide coords, compare in the common visible sky
def back(img,k):
    cxk,cyk,cwk=P[k][:3]; f=cwk/OW; ch=cwk*16/9; x0=cxk-cwk/2; y0=cyk-ch/2
    a=f/3.0; bx=(x0+0.5*f)/3-0.5; by=(y0+0.5*f)/3-0.5      # output px -> wide 720 px
    Mf=np.array([[a,0,bx],[0,a,by]],np.float32)
    # forward map src(out)->dst(wide) = inverse of dst->src given; use WARP_INVERSE_MAP with the wide->out mapping
    Mi=Mf
    out=cv2.warpAffine(img.astype(np.float32),Mi,(720,1280),flags=cv2.INTER_CUBIC); msk=cv2.warpAffine(np.ones((OH,OW),np.float32),Mi,(720,1280),flags=cv2.INTER_LINEAR)
    return out,msk>0.999
comp=[];msks=[]
for k in range(N):
    o,m=back(S[k],k); comp.append(o); msks.append(m)
def flick_comp(lo,hi):
    d1=[];d2_=[]
    gs=[cv2.GaussianBlur(cv2.cvtColor(np.clip(c,0,255).astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32),(0,0),1.5) for c in comp]
    for k in range(lo+1,hi):
        m=sky720&msks[k]&msks[k-1]; d1.append(np.abs(gs[k][m]-gs[k-1][m]).mean() if m.sum()>2000 else np.nan)
        if k+1<hi:
            m=sky720&msks[k-1]&msks[k]&msks[k+1]; d2_.append(np.abs(gs[k+1][m]-2*gs[k][m]+gs[k-1][m]).mean() if m.sum()>2000 else np.nan)
    return float(np.nanmean(d1)),float(np.nanmean(d2_)),float(np.nanmax(d2_)),float(np.nanmin([msks[k][sky720].mean() for k in range(lo,hi)]))
rep['sky_flicker_moving_shot_compensated_by_warping_back']=dict(move_frames=flick_comp(0,RM.MOVE_N),all60=flick_comp(0,60),format='mean|d1|, mean|d2|, max|d2|, min fraction of the sky matte visible')
# direct (uncompensated) in the sky visible in the moving frames - shows what a viewer sees incl. the real motion of the sky gradient
# ---- first 471 frames vs v3b
v4=load_vid(f'{OUT}/ending_graded_v4_zoomout_continuous.mp4'); v3=load_vid(f'{OUT}/ending_graded_v3b_continuous.mp4')
rep['frames']=dict(v4_total=len(v4),v3b_total=len(v3),duration_s=len(v4)/24)
dm=[float(np.abs(v4[i].astype(np.float32)-v3[i].astype(np.float32)).mean()) for i in range(471)]
rep['frames']['first471_vs_v3b_mean_abs_max']=max(dm); rep['frames']['first471_vs_v3b_identical_count']=int(sum(1 for x in dm if x==0)); rep['frames']['first471_last_nonzero_index']=int(max(i for i,x in enumerate(dm) if x>0)) if any(x>0 for x in dm) else -1
cut=[float(np.abs(v4[i].astype(np.float32)-v3[i].astype(np.float32)).mean()) for i in range(466,476)]
rep['frames']['cut_region_diff_466_475_vs_v3b']=cut
# the cut at 472 (index 471): v4 frame 472 is the new shot's first frame; check frame 471 (last ending frame) == v3b's
rep['frames']['frame471_identical_to_v3b']=bool(np.array_equal(v4[470],v3[470]))
json.dump(rep,open(f'{HERE}/report_v4.json','w'),indent=1,default=float); print(json.dumps(rep,indent=1,default=float))
