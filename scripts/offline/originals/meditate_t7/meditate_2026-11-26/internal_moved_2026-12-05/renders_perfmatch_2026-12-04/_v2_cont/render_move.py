"""Stage 2: virtual-camera zoom-out on the finished 4K graded comp (graded4k_d3.npy), grain last at 720p, encode, assemble. All local, $0."""
import sys,os,json,subprocess; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import cv2,numpy as np
from render_ending_v2 import load_vid, finish_ungrained, END, WORK, FPS, Y2_START, N_END
BASE='/Users/workhard/avt_work/meditate_2026-11-26'; OUT=f'{BASE}/renders_perfmatch_2026-12-04'; HERE=os.path.dirname(os.path.abspath(__file__))
H4,W4=3840,2160; OW,OH=720,1280; N=60; MOVE_N=56   # camera eases over frames 0..55, then holds the wide frame for 4 frames
Z0=3.0; AMP=0.18
HEAD_CX,HEAD_CY=float(os.environ.get('HEAD_CX','978')),2203.0   # his head centre in the 4K comp (frame 1 alpha)
START_HEAD_FRAC=float(os.environ.get('START_HEAD_FRAC','0.27'))  # head centre this far down the frame at the start
def ease(u): u=np.clip(u,0,1); return u*u*u*(u*(6*u-15)+10)
def path():
    """returns per-frame (cx,cy,cw): crop centre and width in 4K pixels. Zoom is eased in log space; the head follows a straight screen-space line."""
    P=np.array([HEAD_CX,HEAD_CY]); cw0=W4/Z0; ch0=cw0*16/9
    c0=np.array([HEAD_CX,HEAD_CY-(START_HEAD_FRAC-0.5)*ch0])
    s0=(P-c0)*Z0                                  # head offset from the frame centre, in output-scale pixels
    cE=np.array([W4/2,H4/2]); s1=(P-cE)*1.0
    out=[]
    for k in range(N):
        e=float(ease(k/(MOVE_N-1)))
        z=np.exp(np.log(Z0)*(1-e)); s=s0+(s1-s0)*e
        c=P-s/z; cw=W4/z
        out.append((c[0],c[1],cw,e,z))
    return out
def render_frame(G,cx,cy,cw):
    f=cw/OW; ch=cw*16/9; x0=cx-cw/2; y0=cy-ch/2
    assert x0>=-1e-6 and y0>=-1e-6 and x0+cw<=W4+1e-6 and y0+ch<=H4+1e-6,(x0,y0,cw,ch)
    s2=2*OW/cw                                       # to a 2x supersample (1440x2560), then exact 2x area down
    fs=cw/(2*OW); sig=0.30*fs if fs>1 else 0.0
    m=int(np.ceil(4*sig))+6; xa=max(0,int(np.floor(x0))-m); ya=max(0,int(np.floor(y0))-m); xb=min(W4,int(np.ceil(x0+cw))+m); yb=min(H4,int(np.ceil(y0+ch))+m)
    win=np.ascontiguousarray(G[ya:yb,xa:xb]).astype(np.float32)
    if sig>0: win=cv2.GaussianBlur(win,(0,0),sig)
    # dst = s2*(src-x0-0.5/s2+0.5)  with src in window coords (+xa)
    M=np.array([[s2,0,-s2*(x0-xa)-0.5+0.5*s2],[0,s2,-s2*(y0-ya)-0.5+0.5*s2]],np.float32)
    big=cv2.warpAffine(win,M,(2*OW,2*OH),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
    return cv2.resize(big,(OW,OH),interpolation=cv2.INTER_AREA)
def enc(frames,vout,audio=None,t=None):
    pr=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{OW}x{OH}','-r',str(FPS),'-i','-']+(['-i',audio,'-map','0:v','-map','1:a','-c:a','copy'] if audio else [])+['-c:v','libx264','-crf','16','-preset','slow','-pix_fmt','yuv420p','-r',str(FPS),'-movflags','+faststart']+(['-t',str(t)] if t else [])+[vout],stdin=subprocess.PIPE)
    for f in frames: pr.stdin.write(np.ascontiguousarray(f).tobytes())
    pr.stdin.close(); assert pr.wait()==0
if __name__=='__main__':
    G=np.load(f'{HERE}/graded4k_d3.npy',mmap_mode='r'); P=path()
    json.dump([dict(k=k,cx=c[0],cy=c[1],cw=c[2],e=c[3],z=c[4]) for k,c in enumerate(P)],open(f'{HERE}/camera_path_v4.json','w'),indent=1)
    ungr=[]; shot=[]
    for k,(cx,cy,cw,e,z) in enumerate(P):
        o=render_frame(G[k],cx,cy,cw); ungr.append(np.clip(np.round(o),0,255).astype(np.uint8))
        shot.append(finish_ungrained(o,seed=1000+k,amp=AMP))      # the single grain pass, last, at output size
    np.save(f'{HERE}/shot_v4_ungrained.npy',np.stack(ungr)); np.save(f'{HERE}/shot_v4_grained.npy',np.stack(shot))
    print('rendered',len(shot),flush=True)
