import cv2, numpy as np, subprocess, sys
w=sys.argv[1]; frames=[int(x) for x in sys.argv[2].split(',')]
src=f'deliver/{w}{sys.argv[3] if len(sys.argv)>3 else ""}_song176.000-208.458_1080p_prores4444_rgba.mov'
tiles=[]
for f in frames:
    b=subprocess.run(['ffmpeg','-v','error','-i',src,'-vf',f'select=eq(n\\,{f-4224}),scale=960:540','-vsync','0','-frames:v','1','-pix_fmt','rgba','-f','rawvideo','-'],capture_output=True).stdout
    x=np.frombuffer(b,np.uint8).reshape(540,960,4).astype(np.float32)/255
    rgb=x[...,:3][...,::-1]; a=x[...,3:]
    comp=rgb*a+np.array([1,0,1])*(1-a)
    t=(np.hstack([rgb,comp])*255).astype(np.uint8)
    cv2.putText(t,f'{f} song {f/24:.3f}',(10,40),cv2.FONT_HERSHEY_SIMPLEX,1.2,(0,255,255),3)
    tiles.append(cv2.resize(t,(960,270)))
if len(tiles)%2: tiles.append(np.zeros_like(tiles[0]))
g=np.vstack([np.hstack(tiles[i:i+2]) for i in range(0,len(tiles),2)])
cv2.imwrite(f'qa/QC_{w}_flagged_frames.jpg',g,[cv2.IMWRITE_JPEG_QUALITY,85])
