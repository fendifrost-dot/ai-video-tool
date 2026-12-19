"""Blend a subject into a lit scene, $0: matte the subject(s) in each frame, then re-light them from the scene's own
light directions (a coloured key from one side, a rim from the other), wrap background light round their edges, and
lay shared haze and grain over the whole frame. General: every look value is an argument; nothing knows a song or shot.
  python3 relight_subject.py in.mp4 out.mp4 --key-side left --key-color 1.0,0.10,0.08 --rim-color 0.85,0.92,1.0
"""
import argparse, subprocess, numpy as np, cv2
from rembg import new_session, remove
from PIL import Image
ap=argparse.ArgumentParser()
ap.add_argument("src"); ap.add_argument("out")
ap.add_argument("--model",default="isnet-general-use")
ap.add_argument("--key-side",default="left",choices=["left","right"])
ap.add_argument("--key-color",default="1.0,0.10,0.08"); ap.add_argument("--key",type=float,default=0.9)
ap.add_argument("--rim-color",default="0.85,0.92,1.0"); ap.add_argument("--rim",type=float,default=0.5)
ap.add_argument("--exposure",type=float,default=0.72); ap.add_argument("--ambient",default="1.0,0.80,0.80")
ap.add_argument("--wrap",type=float,default=0.5); ap.add_argument("--haze",type=float,default=0.08)
ap.add_argument("--grain",type=float,default=0.035); ap.add_argument("--frames",default="")
ap.add_argument("--still",default="")
a=ap.parse_args()
col=lambda s: np.array([float(x) for x in s.split(",")],np.float32)
KEY,RIM,AMB=col(a.key_color),col(a.rim_color),col(a.ambient)
sess=new_session(a.model); cap=cv2.VideoCapture(a.src)
W,H=int(cap.get(3)),int(cap.get(4)); fps=cap.get(5)
pick=set(int(x) for x in a.frames.split(",")) if a.frames else None
ff=None
if not a.still:
    ff=subprocess.Popen(["ffmpeg","-v","error","-y","-f","rawvideo","-pix_fmt","bgr24","-s",f"{W}x{H}","-r",str(fps),"-i","-","-c:v","libx264","-crf","16","-pix_fmt","yuv420p",a.out],stdin=subprocess.PIPE)
rng=np.random.default_rng(7); n=0; stills=[]
sgn = 1.0 if a.key_side=="left" else -1.0
xs=np.linspace(0,1,W,dtype=np.float32)[None,:,None]
ramp = (1-xs) if a.key_side=="left" else xs
while True:
    ok,bgr=cap.read()
    if not ok: break
    if pick is not None and n not in pick: n+=1; continue
    f=bgr[:,:,::-1].astype(np.float32)/255
    m=np.array(remove(Image.fromarray((f*255).astype(np.uint8)),session=sess,only_mask=True)).astype(np.float32)/255
    m=np.clip((m-0.35)/0.5,0,1); m=cv2.GaussianBlur(m,(0,0),1.6)
    luma=(f*np.array([0.299,0.587,0.114],np.float32)).sum(2,keepdims=True)
    g=f*a.exposure; g=np.clip(g,0,1)**1.12                      # darker, a little more contrast
    g=luma*0.12*a.exposure+g*0.88; g=g*AMB                      # slight desaturation, scene ambient
    wide=cv2.GaussianBlur(m,(0,0),28); gx=cv2.Sobel(wide,cv2.CV_32F,1,0,ksize=5)
    keyw=np.clip(sgn*gx*9,0,1)[...,None]                        # surfaces that face the key side
    keyw=np.clip(keyw*0.85+0.18,0,1)                            # plus a little everywhere
    g=g*(1-0.45*keyw)+luma*KEY*a.key*1.5*keyw
    tight=cv2.GaussianBlur(m,(0,0),5); gx2=cv2.Sobel(tight,cv2.CV_32F,1,0,ksize=3); gy2=cv2.Sobel(tight,cv2.CV_32F,0,1,ksize=3)
    rimw=np.clip(-sgn*gx2*2.2,0,1)+0.5*np.clip(gy2*2.2,0,1)     # far side and top edges
    g=g+RIM*a.rim*np.clip(rimw,0,1)[...,None]*(0.35+luma)
    bgb=cv2.GaussianBlur(f,(0,0),22); edge=np.clip(m-cv2.GaussianBlur(m,(0,0),7),0,1)[...,None]*2.2
    g=g+bgb*edge*a.wrap                                          # light wrap from the scene
    mm=m[...,None]; c=f*(1-mm)+np.clip(g,0,1)*mm
    c=c*(1-a.haze*ramp)+KEY*0.55*a.haze*ramp                     # shared haze toward the key side
    c=c+rng.normal(0,a.grain,(H,W,1)).astype(np.float32)*(0.4+0.6*(1-c.mean(2,keepdims=True)))
    o=(np.clip(c,0,1)*255).astype(np.uint8)[:,:,::-1]
    if ff: ff.stdin.write(o.tobytes())
    else: stills.append(np.hstack([bgr,o]))
    n+=1
if ff: ff.stdin.close(); ff.wait()
else: cv2.imwrite(a.still,np.vstack(stills) if len(stills)<3 else np.hstack(stills))
print("frames",n)
