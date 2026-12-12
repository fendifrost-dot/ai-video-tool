# Port of originals/hyenas/.../full_v3/work/motion.py
# Maths unchanged. Locked numbers: method_settings/; per-shot values: --shot (see README.md).
# v2 middle-panel motion: long eased cosine push cycles (wide ~1.01x -> tight ~1.55-1.70x -> wide), heavily smoothed face centre,
# per-frame velocity caps, face kept fully in frame; slow 0.3-0.5 Hz sway.
import numpy as np, math
ZMIN=1.01; ZMAX=1.70; VZ=0.034; VC=2.5; MARG=4
rng=np.random.default_rng(7); PH=rng.uniform(0,2*math.pi,9)
def shake(t):
    dx=1.1*math.sin(2*math.pi*0.31*t+PH[0])+0.6*math.sin(2*math.pi*0.47*t+PH[1])
    dy=0.9*math.sin(2*math.pi*0.37*t+PH[3])+0.5*math.sin(2*math.pi*0.50*t+PH[4])
    th=0.05*math.sin(2*math.pi*0.33*t+PH[6])+0.025*math.sin(2*math.pi*0.45*t+PH[7])
    return dx,dy,th
def gs(x,s):
    r=int(3*s)+1; k=np.exp(-0.5*(np.arange(-r,r+1)/s)**2); k/=k.sum(); return np.convolve(np.pad(np.asarray(x,float),(r,r),mode='edge'),k,'valid')
def pattern(N):
    if N<40:  return 0.5,'in only (half cycle)'        # S2 0.9 s
    if N>=110: return 2.0,'two in/out cycles'
    return 1.0,'one in/out cycle'
def plan_motion(a,b,face_of_p,base_y0):
    """face_of_p(p) -> raw face box [x,y,w,h] (close-up source px). returns {p:(Z,cx,cy)}, info"""
    P=list(range(a,b+1)); N=len(P); k,desc=pattern(N)
    A=min(ZMAX-ZMIN, VZ*(N-1)/(math.pi*k)*(2 if k==0.5 else 1)*0.97)
    u=np.arange(N)/(N-1); Z=ZMIN+A*(0.5-0.5*np.cos(2*math.pi*k*u)) if k!=0.5 else ZMIN+A*(0.5-0.5*np.cos(math.pi*u))
    F=np.array([face_of_p(p) for p in P],float); fcx=F[:,0]+F[:,2]/2; fcy=F[:,1]+0.55*F[:,3]
    sx=gs(fcx,30); sy=gs(fcy,30)                                    # 1 s Gaussian on the face centre
    bx,by=540.0,base_y0+320.0
    for it in range(3):
        w=np.clip((Z-ZMIN)/max(ZMAX-ZMIN,1e-6),0,1); w=w*w*(3-2*w)
        cx=bx+(sx-bx)*w; cy=by+(sy-by)*w
        # face (+12 %) must stay inside the window: cap zoom smoothly where needed
        x0=F[:,0]-0.12*F[:,2]; x1=F[:,0]+1.12*F[:,2]; y0=F[:,1]-0.12*F[:,3]; y1=F[:,1]+1.12*F[:,3]
        zf=np.minimum(540/np.maximum(np.maximum(np.abs(x0-cx),np.abs(x1-cx)),1), 320/np.maximum(np.maximum(np.abs(y0-cy),np.abs(y1-cy)),1))
        zcap=np.array([zf[max(0,i-15):i+16].min() for i in range(N)]); zcap=gs(zcap,8)-0.01
        Z=np.maximum(np.minimum(Z,zcap),ZMIN)
    Z=gs(Z,3); cx=gs(cx,3); cy=gs(cy,3)
    hw=540/Z; hh=320/Z; cx=np.clip(cx,hw+MARG,1080-hw-MARG); cy=np.clip(cy,hh+MARG,1920-hh-MARG); cx=gs(cx,6); cy=gs(cy,6)
    for i in range(1,N):
        Z[i]=Z[i-1]+np.clip(Z[i]-Z[i-1],-VZ,VZ); cx[i]=cx[i-1]+np.clip(cx[i]-cx[i-1],-VC,VC); cy[i]=cy[i-1]+np.clip(cy[i]-cy[i-1],-VC,VC)
    hw=540/Z; hh=320/Z
    for _ in range(4): cx=gs(np.clip(cx,hw+MARG,1080-hw-MARG),3); cy=gs(np.clip(cy,hh+MARG,1920-hh-MARG),3)
    cx=np.clip(cx,hw+MARG,1080-hw-MARG); cy=np.clip(cy,hh+MARG,1920-hh-MARG)
    x0=F[:,0]-0.1*F[:,2]; x1=F[:,0]+1.1*F[:,2]; y0=F[:,1]-0.1*F[:,3]; y1=F[:,1]+1.1*F[:,3]
    inside=(x0>=cx-hw)&(x1<=cx+hw)&(y0>=cy-hh)&(y1<=cy+hh)
    info=dict(pattern=desc,amp=round(A,3),Zmin=round(float(Z.min()),4),Zmax=round(float(Z.max()),4),max_dZ_per_frame=round(float(np.abs(np.diff(Z)).max()),4),
              max_dcenter_px_per_frame=round(float(np.hypot(np.diff(cx),np.diff(cy)).max()),3),face_box_inside_window=f'{int(inside.sum())}/{N}',max_center_accel_px=round(float(np.hypot(np.diff(cx,2),np.diff(cy,2)).max()),3),max_dZ_accel=round(float(np.abs(np.diff(Z,2)).max()),5))
    return {p:(float(Z[i]),float(cx[i]),float(cy[i])) for i,p in enumerate(P)},info
def configure(cfg):
    """Set the locked numbers from method_settings."""
    global ZMIN,ZMAX,VZ,VC,MARG,rng,PH
    ZMIN,ZMAX,VZ,VC,MARG=cfg['zmin'],cfg['zmax'],cfg['max_zoom_step'],cfg['max_centre_step_px'],cfg['margin_px']
    rng=np.random.default_rng(cfg['shake_seed']); PH=rng.uniform(0,2*math.pi,9)
