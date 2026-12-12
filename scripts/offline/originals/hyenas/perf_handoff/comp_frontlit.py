"""comp_frontlit.py him.mp4 plate.mp4 out.mp4 --seconds S  — his real take over a locked/moving plate lit from the camera side:
RVM matte, placement (--scale --x --y), a ground shadow projected from a measured camera (--focal --horizon --cam-h, feet row
--feet-src) along a light direction (--light x,y,z), a grade, a coloured edge spill, a patch that removes a strip of the plate
(--patch x0,y0,x1,y1,dy), grain. Nothing generative touches him."""
import argparse,subprocess,numpy as np,cv2,onnxruntime as ort,os
ap=argparse.ArgumentParser();ap.add_argument("him");ap.add_argument("plate");ap.add_argument("out")
ap.add_argument("--seconds",type=float,default=4);ap.add_argument("--fps",type=int,default=24);ap.add_argument("--scale",type=float,default=0.95)
ap.add_argument("--x",type=float,default=384);ap.add_argument("--y",type=float,default=316);ap.add_argument("--feet-src",type=float,default=1246)
ap.add_argument("--focal",type=float,default=1170);ap.add_argument("--horizon",type=float,default=765);ap.add_argument("--cam-h",type=float,default=1.3)
ap.add_argument("--light",default="0.75,0.55,-0.36");ap.add_argument("--shadow",type=float,default=0.72)
ap.add_argument("--gain",default="0.93,0.88,0.86");ap.add_argument("--contrast",type=float,default=1.10)
ap.add_argument("--spill",type=float,default=0.22);ap.add_argument("--spill-color",default="255,30,30");ap.add_argument("--patch",default=None);ap.add_argument("--grain",type=float,default=3.5)
a=ap.parse_args();W,H=1080,1920;n=int(round(a.seconds*a.fps))
gain=np.array([float(v) for v in a.gain.split(",")],np.float32)[::-1];L=np.array([float(v) for v in a.light.split(",")]);sc=np.array([float(v) for v in a.spill_color.split(",")],np.float32)[::-1]
def probe(p,k): return int(subprocess.run(["ffprobe","-v","error","-select_streams","v","-show_entries",f"stream={k}","-of","csv=p=0",p],capture_output=True,text=True).stdout.strip())
hw,hh=probe(a.him,"width"),probe(a.him,"height")
rd=subprocess.Popen(["ffmpeg","-loglevel","error","-i",a.him,"-vf",f"fps={a.fps}","-frames:v",str(n),"-f","rawvideo","-pix_fmt","rgb24","-"],stdout=subprocess.PIPE)
prd=subprocess.Popen(["ffmpeg","-loglevel","error","-i",a.plate,"-vf",f"fps={a.fps},scale={W}:{H}:flags=lanczos","-frames:v",str(n),"-f","rawvideo","-pix_fmt","bgr24","-"],stdout=subprocess.PIPE)
wr=subprocess.Popen(["ffmpeg","-loglevel","error","-y","-f","rawvideo","-pix_fmt","bgr24","-s",f"{W}x{H}","-r",str(a.fps),"-i","-","-c:v","libx264","-preset","medium","-crf","15","-pix_fmt","yuv420p",a.out],stdin=subprocess.PIPE)
sess=ort.InferenceSession(os.path.expanduser("~/.cache/avt/rvm_mobilenetv3_fp32.onnx"),providers=["CPUExecutionProvider"]);rec=[np.zeros([1,1,1,1],np.float32)]*4;dsr=np.array([0.25],np.float32)
sw,sh=int(round(hw*a.scale)),int(round(hh*a.scale));F=a.focal;feet=a.y+a.scale*a.feet_src;pxm=(feet-a.horizon)/a.cam_h;d=F/pxm
def shadow_pt(px,py):
    X=(px-W/2)/pxm;Z=a.cam_h-(py-a.horizon)/pxm;t=max(Z,0)/-L[2];gx,gy=X+L[0]*t,d+L[1]*t
    return [W/2+F*gx/gy,a.horizon+F*a.cam_h/gy]
src=np.float32([[a.x,a.y],[a.x+sw,a.y],[a.x+sw,feet],[a.x,feet]]);Hm=cv2.getPerspectiveTransform(src,np.float32([shadow_pt(*p) for p in src]))
rng=np.random.default_rng(7);k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(21,21));i=0
while True:
    b=rd.stdout.read(hw*hh*3);pb=prd.stdout.read(W*H*3)
    if len(b)<hw*hh*3 or len(pb)<W*H*3: break
    s=np.frombuffer(b,np.uint8).reshape(hh,hw,3).astype(np.float32)/255;plate=np.frombuffer(pb,np.uint8).reshape(H,W,3).astype(np.float32)
    fgr,pha,*rec=sess.run(None,{"src":s.transpose(2,0,1)[None],"r1i":rec[0],"r2i":rec[1],"r3i":rec[2],"r4i":rec[3],"downsample_ratio":dsr})
    fg=cv2.resize((fgr[0].transpose(1,2,0)*255)[:,:,::-1],(sw,sh),interpolation=cv2.INTER_AREA);al=cv2.resize(cv2.GaussianBlur(np.clip((pha[0,0]-0.05)/0.9,0,1),(0,0),0.8),(sw,sh))
    fg=((fg*gain-25)*a.contrast+25).clip(0,255)
    if a.spill>0:
        e=np.clip(al-cv2.erode(al,k),0,1);xx=np.linspace(0,1,sw)[None,:];e=cv2.GaussianBlur(e*(xx>0.55),(0,0),7);fg=np.clip(fg+a.spill*e[...,None]*sc,0,255)
    if a.patch:
        x0,y0,x1,y1,dy=[int(v) for v in a.patch.split(",")];srcp=plate[y0-dy:y1-dy,x0:x1];dst=plate[y0:y1,x0:x1]
        f=np.zeros((y1-y0,x1-x0),np.float32);f[12:-12,12:]=1;f=cv2.GaussianBlur(f,(0,0),8)[...,None];tone=dst.mean((0,1))/np.maximum(srcp.mean((0,1)),1)
        plate[y0:y1,x0:x1]=dst*(1-f)+np.clip(srcp*tone,0,255)*f
    full=np.zeros((H,W),np.float32);x0=int(round(a.x));y0=int(round(a.y));ys1=min(H,y0+sh);xs1=min(W,x0+sw);full[y0:ys1,x0:xs1]=al[:ys1-y0,:xs1-x0]
    body=full.copy();body[int(feet):]=0;shd=cv2.GaussianBlur(cv2.warpPerspective(body,Hm,(W,H)),(0,0),3)
    plate=plate*(1-a.shadow*shd[...,None]*(1-full[...,None]))
    lay=np.zeros((H,W,3),np.float32);lay[y0:ys1,x0:xs1]=fg[:ys1-y0,:xs1-x0]
    out=plate*(1-full[...,None])+lay*full[...,None]
    if a.grain>0: out=out+rng.normal(0,a.grain,out.shape)
    wr.stdin.write(out.clip(0,255).astype(np.uint8).tobytes());i+=1
wr.stdin.close();wr.wait();print("frames",i,"px/m",round(pxm,1),"distance m",round(d,2))
