"""Sit matted subjects into a back-lit night plate, $0 (grade and relight only; no generative pass).
Steps 1-3 of the comp notes: (1) match values and colour to the plate, (2) light from behind: camera-facing sides
fall dark, cool rim + light wrap, coloured rim only on the edges facing the fog side, (3) ground them: contact
shadows, long soft shadows toward camera from the lamps, a lamp spill pool on the ground.
General: the lamps, black floor and subject bases are measured from the frame; every strength is an argument.
"""
import argparse, json, subprocess, numpy as np, cv2
from rembg import new_session, remove
from PIL import Image
ap=argparse.ArgumentParser()
ap.add_argument("src"); ap.add_argument("out")
ap.add_argument("--person-stops",type=float,default=-0.75); ap.add_argument("--animal-stops",type=float,default=-1.5)
ap.add_argument("--animal-desat",type=float,default=0.45); ap.add_argument("--animal-cool",type=float,default=0.10)
ap.add_argument("--white-ceiling",type=float,default=0.42,help="subject highlights are rolled off to this")
ap.add_argument("--front-fall",type=float,default=0.45,help="how far camera-facing interiors fall toward dark")
ap.add_argument("--rim",type=float,default=0.75); ap.add_argument("--rim-color",default="0.86,0.93,1.0")
ap.add_argument("--wrap-px",type=float,default=9); ap.add_argument("--wrap",type=float,default=0.35)
ap.add_argument("--fog-side",default="left",choices=["left","right"]); ap.add_argument("--fog-color",default="1.0,0.10,0.08")
ap.add_argument("--fog-rim",type=float,default=0.6)
ap.add_argument("--contact",type=float,default=0.9); ap.add_argument("--cast",type=float,default=0.8); ap.add_argument("--cast-length",type=float,default=0.9)
ap.add_argument("--pool",type=float,default=0.5)
ap.add_argument("--frames",default=""); ap.add_argument("--still",default=""); ap.add_argument("--report",default="")
a=ap.parse_args()
col=lambda s: np.array([float(x) for x in s.split(",")],np.float32)
RIM,FOG=col(a.rim_color),col(a.fog_color)
from ultralytics import YOLO
yolo=YOLO("yolo11m-seg.pt"); gs=new_session("isnet-general-use")
def person_mask(bgr):
    r=yolo(bgr,verbose=False,classes=[0],retina_masks=True)[0]
    if r.masks is None: return np.zeros(bgr.shape[:2],np.float32)
    return np.clip(r.masks.data.cpu().numpy().max(0),0,1).astype(np.float32)
cap=cv2.VideoCapture(a.src); W,H=int(cap.get(3)),int(cap.get(4)); fps=cap.get(5)
pick=set(int(x) for x in a.frames.split(",")) if a.frames else None
ff=None
if not a.still:
    ff=subprocess.Popen(["ffmpeg","-v","error","-y","-f","rawvideo","-pix_fmt","bgr24","-s",f"{W}x{H}","-r",str(fps),"-i","-","-c:v","libx264","-crf","16","-pix_fmt","yuv420p",a.out],stdin=subprocess.PIPE)
LW=np.array([0.2126,0.7152,0.0722],np.float32); lum=lambda x:(x*LW).sum(2)
xs=np.arange(W,dtype=np.float32)[None,:]; ys=np.arange(H,dtype=np.float32)[:,None]
def matte(f,s):
    m=np.array(remove(Image.fromarray((f*255).astype(np.uint8)),session=s,only_mask=True)).astype(np.float32)/255
    return np.clip((m-0.35)/0.5,0,1)
def values(sub,m,stops,plate_black,ceiling):
    L=lum(sub); inside=m>0.6
    if inside.sum()<50: return sub
    sb=np.percentile(L[inside],4)                         # the subject's own black
    out=np.clip(sub-(sb-plate_black),0,1)                 # blacks to the plate's black floor
    out=out*(2.0**stops)
    L2=lum(out)[...,None]; over=np.clip(L2-ceiling*0.6,0,None)
    newL=np.where(L2>ceiling*0.6, ceiling*0.6+(ceiling*0.4)*(1-np.exp(-over/(ceiling*0.4+1e-6))), L2)   # roll off whites
    return out*(newL/np.maximum(L2,1e-4))
def relight(sub,m,far_w,lampfall):
    # camera-facing interior falls toward dark; edges catch the back light
    d=cv2.distanceTransform((m>0.5).astype(np.uint8),cv2.DIST_L2,5)
    inner=np.clip(d/28,0,1)[...,None]
    out=sub*(1-a.front_fall*inner)
    edge=np.clip(1-d/3.2,0,1)*(m>0.5)*lampfall
    out=out+RIM*a.rim*np.clip(edge,0,1)[...,None]*far_w[...,None]
    return out,edge
rep=[]; n=0; stills=[]
while True:
    ok,bgr=cap.read()
    if not ok: break
    if pick is not None and n not in pick: n+=1; continue
    f=bgr[:,:,::-1].astype(np.float32)/255
    mg=matte(f,gs); mh=np.minimum(person_mask(bgr),mg)
    mp=np.clip(cv2.GaussianBlur(mh,(0,0),1.0),0,1)                       # person
    ma=np.clip(mg-cv2.dilate(mh,np.ones((5,5),np.uint8)),0,1)              # animal = everything else that is a subject
    ma=cv2.morphologyEx(ma,cv2.MORPH_OPEN,np.ones((7,7),np.uint8))
    mall=np.clip(np.maximum(mp,ma),0,1)
    L=lum(f); bgmask=mall<0.05
    plate_black=float(np.percentile(L[bgmask],3))
    # the lamps: bright compact blobs in the plate
    hot=((L>0.88)&bgmask).astype(np.uint8); hot=cv2.morphologyEx(hot,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
    k,lab,st,cen=cv2.connectedComponentsWithStats(hot); lamps=[(cen[i][0],cen[i][1],st[i,4]) for i in range(1,k) if st[i,4]>120]
    lamps=sorted(lamps,key=lambda t:-t[2])[:2] or [(W*0.6,H*0.4,1)]
    lx=float(np.mean([l[0] for l in lamps])); ly=float(np.mean([l[1] for l in lamps]))
    # 1. values and colour
    P=values(f,mp,a.person_stops,plate_black,a.white_ceiling)
    A=values(f,ma,a.animal_stops,plate_black,a.white_ceiling*0.9)
    AL=lum(A)[...,None]; A=A*(1-a.animal_desat)+AL*a.animal_desat; A=A*np.array([1-a.animal_cool,1.0,1+a.animal_cool],np.float32)
    # 2. light from behind: rim strongest toward the lamps, coloured rim on the fog side only
    def far(m):
        cols=np.where(m.max(0)>0.5)[0]
        if not len(cols): return np.ones((H,W),np.float32)
        cx=cols.mean(); return 0.55+0.45*np.clip(((xs-cx)*np.sign(lx-cx))/max(np.ptp(cols),1)*2+0.5,0,1)+0*ys
    lampfall=np.clip(1-np.sqrt((xs-lx)**2+(ys-ly)**2)/(0.6*H),0.12,1)
    P2,eP=relight(P,mp,far(mp),lampfall); A2,eA=relight(A,ma,far(ma),lampfall)
    side=(1-xs/W) if a.fog_side=="left" else xs/W
    def fogrim(m):
        g=cv2.Sobel(cv2.GaussianBlur(m,(0,0),5),cv2.CV_32F,1,0,ksize=3); g=g if a.fog_side=="left" else -g
        return (np.clip(g*3.0,0,1)*np.clip(side*1.6-0.25,0,1))[...,None]
    P2=P2+FOG*a.fog_rim*fogrim(mp)*(0.25+lum(f)[...,None]); A2=A2+FOG*a.fog_rim*fogrim(ma)*(0.25+lum(f)[...,None])
    # 3. ground: lamp spill pool, cast shadows toward camera, contact shadows
    bg=f.copy(); dark=np.zeros((H,W),np.float32); contact=np.zeros((H,W),np.float32); bases=[]
    for m in (mp,ma):
        rows=np.where(m.max(1)>0.5)[0]
        if not len(rows): continue
        base=float(rows.max()); cols=np.where(m[max(int(base)-25,0):int(base)+1].max(0)>0.5)[0]; cx=float(cols.mean()) if len(cols) else W/2
        bases.append((cx,base))
        k=(cx-lx)/max(base-ly,1.0)                                         # shadows run away from the lamp, toward camera
        M=np.float32([[1,-k*a.cast_length,k*a.cast_length*base],[0,-a.cast_length,base*(1+a.cast_length)]])
        sh=cv2.warpAffine(m,M,(W,H),flags=cv2.INTER_LINEAR)
        fall=np.clip(1-(ys-base)/(H*0.55),0,1)                              # fades with distance from the feet
        sh=cv2.GaussianBlur(sh,(0,0),5)*0.6+cv2.GaussianBlur(sh,(0,0),16)*0.4
        dark=np.maximum(dark,sh*fall)
        low=m*np.clip((ys-(base-0.07*H))/(0.03*H),0,1)                      # shoes / paws only
        c=cv2.GaussianBlur(cv2.warpAffine(low,np.float32([[1,0,0],[0,1,5]]),(W,H)),(0,0),3.5)
        c=np.maximum(c,cv2.GaussianBlur(cv2.dilate(low,np.ones((5,17),np.uint8)),(0,0),6)*0.8)
        contact=np.maximum(contact,c)
    if bases:
        by=max(b[1] for b in bases); py=ly+(by-ly)*0.62; rx=W*0.34; ry=max((by-ly)*0.30,20)
        pool=np.exp(-(((xs-lx)/rx)**2+((ys-py)/ry)**2))
        bg=bg+RIM[None,None,:]*a.pool*pool[...,None]*(0.35+lum(f)[...,None]*2)
    bg=bg*(1-np.clip(dark*a.cast,0,0.9)[...,None]); bg=bg*(1-np.clip(contact*a.contact,0,0.95)[...,None])
    # edges: choke 1 px, soften a touch; light wrap from the plate
    def choke(m): return cv2.GaussianBlur(cv2.erode(m,np.ones((3,3),np.uint8)),(0,0),1.1)[...,None]
    cP,cA=choke(mp),choke(ma)
    wrapsrc=cv2.GaussianBlur(f*(1-mall[...,None]),(0,0),a.wrap_px*1.6)/np.maximum(cv2.GaussianBlur(1-mall,(0,0),a.wrap_px*1.6)[...,None],0.05)
    def wrapw(m): return np.clip(m-cv2.GaussianBlur(m,(0,0),a.wrap_px*0.55),0,1)[...,None]*2.0
    P2=P2+wrapsrc*wrapw(mp)*a.wrap; A2=A2+wrapsrc*wrapw(ma)*a.wrap
    c=bg*(1-cA)+np.clip(A2,0,1)*cA; c=c*(1-cP)+np.clip(P2,0,1)*cP
    o=(np.clip(c,0,1)*255).astype(np.uint8)[:,:,::-1]
    # the squint check: value ranges, before and after, against the plate
    def med(img,mask): 
        v=lum(img)[mask]; return [round(float(np.percentile(v,p)),3) for p in (10,50,90)] if mask.sum()>50 else None
    grd=bgmask&(ys>H*0.78)&(xs>W*0.45)
    rep.append({"frame":n,"plate_black":round(plate_black,3),"lamps":[[round(l[0]),round(l[1])] for l in lamps],
      "ground_p10_50_90":med(f,grd),"person_before":med(f,mp>0.7),"person_after":med(c,mp>0.7),"animal_before":med(f,ma>0.7),"animal_after":med(c,ma>0.7)})
    if ff: ff.stdin.write(o.tobytes())
    else: stills.append(np.hstack([bgr,o]))
    n+=1
if ff: ff.stdin.close(); ff.wait()
else: cv2.imwrite(a.still,np.hstack(stills))
if a.report: json.dump(rep,open(a.report,"w"),indent=1)
print(json.dumps(rep[:2])); print("frames",n)
