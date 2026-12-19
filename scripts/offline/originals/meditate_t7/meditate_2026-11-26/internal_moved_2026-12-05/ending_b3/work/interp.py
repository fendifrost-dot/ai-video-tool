"""Optical-flow in-between frames with ffmpeg minterpolate, the repo's proven setting (scripts/edit/swap_rate.py)."""
import subprocess, numpy as np
FF='/opt/homebrew/bin/ffmpeg'
SWS=['-sws_flags','accurate_rnd+full_chroma_int+bicubic']   # without these each colour conversion darkens the picture by about 0.7 level
MI='minterpolate=fps={fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1'
def decode(path, pix='bgr24', w=720, h=1280):
    """All frames of a clip as ffmpeg decodes them (BT.601 for these untagged files): the domain the encode keeps."""
    o=subprocess.run([FF,'-v','error','-i',path]+SWS+['-f','rawvideo','-pix_fmt',pix,'-'],capture_output=True,check=True).stdout
    return np.frombuffer(o,np.uint8).reshape(-1,h,w,3)
def retime(frames, n_out, pad=3, head=0):
    """frames (n,h,w,3 uint8) -> n_out frames spanning first..last evenly. Output j sits at source position j*(n-1)/(n_out-1)."""
    n=len(frames); h,w=frames[0].shape[:2]
    src=[frames[0]]*head+list(frames)+[frames[-1]]*pad   # head must make head*(n_out-1)/(n-1) a whole number
    rate_in=(n-1); rate_out=(n_out-1)                       # per unit of time: n-1 source steps, n_out-1 output steps
    cmd=[FF,'-v','error','-f','rawvideo','-pix_fmt','bgr24','-s',f'{w}x{h}','-r',str(rate_in),'-i','-',
         '-vf','scale=flags=accurate_rnd+full_chroma_int+bicubic,format=yuv444p,'+MI.format(fps=rate_out)]+SWS+['-f','rawvideo','-pix_fmt','bgr24','-']
    o=subprocess.run(cmd,input=b''.join(f.tobytes() for f in src),capture_output=True,check=True).stdout
    out=np.frombuffer(o,np.uint8).reshape(-1,h,w,3)
    # source frame k sits at time (pad+k)/rate_in -> output index (pad+k)*rate_out/rate_in (+ a filter delay found by matching)
    base=head*rate_out/rate_in; assert abs(base-round(base))<1e-9, base
    best=None
    for off in range(0,4):
        i0=int(round(base))+off; i1=i0+n_out-1
        if i0<0 or i1>=len(out): continue
        d=float(np.abs(out[i0].astype(np.int16)-frames[0]).mean()+np.abs(out[i1].astype(np.int16)-frames[-1]).mean())
        if best is None or d<best[0]: best=(d,i0)
    d,i0=best
    return out[i0:i0+n_out].copy(), {'offset':i0,'end_match_error':round(d,3),'n_filter_out':len(out)}
def mids(a, b, before=None, after=None, k=1):
    """k evenly spaced in-betweens of a and b (context frames help the motion search)."""
    seq=[before if before is not None else a, a, b, after if after is not None else b]
    out,info=retime(seq, 3*(k+1)+1, pad=2, head=0)
    return [out[(k+1)+i] for i in range(1,k+1)], info
