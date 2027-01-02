# Port of originals/hyenas/.../full_v3/work/lasers.py
# Maths unchanged. Locked numbers: method_settings/; per-shot values: --shot (see README.md).
# procedural laser rig behind him (close-up source space 1080x1920), $0. Cool/white only, slow motion, continuous in global time.
import numpy as np, cv2, math
_yy,_xx=np.mgrid[0:1920,0:1080].astype(np.float32)
COLS=[np.float32([0.62,0.88,1.00]),np.float32([1.0,1.0,1.0]),np.float32([0.72,0.76,1.00])]   # cyan, white, ice-violet (no red)
#           origin x, origin y, base angle (deg from vertical, + = right), sway deg, sway Hz, phase, colour
RIG=[(470,1330,-62,7,0.050,0.3,0),(470,1330,-38,6,0.061,1.9,2),(470,1330,-14,5,0.043,4.1,1),
     (610,1330,14,5,0.047,2.6,1),(610,1330,38,6,0.057,5.0,2),(610,1330,62,7,0.052,0.9,0),
     (540,1360,-50,9,0.036,3.3,1),(540,1360,50,9,0.039,1.2,1)]
def beams(t,haze=None):
    acc=np.zeros((1920,1080,3),np.float32)
    for (ox,oy,b,sw,hz,ph,ci) in RIG:
        th=math.radians(b+sw*math.sin(2*math.pi*hz*t+ph)); dx,dy=math.sin(th),-math.cos(th)
        X=_xx-ox; Y=_yy-oy; al=X*dx+Y*dy; pe=np.abs(X*dy-Y*dx)
        fall=np.where(al>0,np.exp(-al/2600.0),0).astype(np.float32)*np.clip(al/60.0,0,1)
        core=np.exp(-(pe/1.1)**2); glow=np.exp(-(pe/9.0)**2); wide=np.exp(-(pe/38.0)**2)
        v=fall*(0.70*core+0.20*glow+0.06*wide*(haze if haze is not None else 1.0))
        acc+=v[...,None]*COLS[ci]
    return acc
def protect_mask(matte_u8,face):
    """1 where beams may go: outside him (dilated + feathered matte) and outside an enlarged face box"""
    m=(matte_u8>20).astype(np.uint8)
    m=cv2.dilate(m,np.ones((17,17),np.uint8)).astype(np.float32); m=np.clip(cv2.GaussianBlur(m,(0,0),3)*1.6,0,1)
    fx,fy,fw,fh=face[:4]; cx,cy=fx+fw/2,fy+fh/2
    # zero inside the face-check box (face +/-10 %, padded to 1.3x) then a soft 90 px fade outward: beams dissolve into haze near his head
    hx,hy=0.65*fw*1.3,0.65*fh*1.3
    d=np.maximum(np.abs(_xx-cx)-hx,0)**2/1.0+np.maximum(np.abs(_yy-cy)-hy,0)**2; d=np.sqrt(d)
    fb=1-np.clip(d/90.0,0,1); fb=fb*fb*(3-2*fb)
    keep=(1-m)*(1-fb); keep[m>0.0]=0
    return keep
def configure(cfg):
    """Set the locked rig from method_settings."""
    global COLS,RIG,GAIN
    COLS=[np.float32(c) for c in cfg["colours_rgb"]]; RIG=[tuple(r) for r in cfg["rig"]]; GAIN=cfg["gain"]
GAIN=0.85
def add_lasers(src_u8,matte_u8,face,t,smoke=None,gain=None):
    b=beams(t,smoke)*(GAIN if gain is None else gain)*protect_mask(matte_u8,face)[...,None]
    s=src_u8.astype(np.float32)/255; o=1-(1-s)*(1-np.clip(b,0,1))     # screen blend into the plate
    return np.clip(np.round(o*255),0,255).astype(np.uint8), b
