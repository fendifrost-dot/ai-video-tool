import numpy as np
from scipy.signal import stft
sr=11025
def env(x):
    f,t,Z=stft(x,sr,nperseg=1024,noverlap=1024-256)
    S=np.log1p(np.abs(Z)*100)
    fl=np.maximum(np.diff(S,axis=1),0).sum(0)
    fl=(fl-np.convolve(fl,np.ones(43)/43,'same'))
    return fl, sr/256
a=np.fromfile('take.f32',np.float32); b=np.fromfile('song.f32',np.float32)
ea,fr=env(a); eb,_=env(b)
print('song len',len(b)/sr,'take len',len(a)/sr)
W=int(8*fr)
for ts in range(4,345,6):
    i=int(ts*fr); seg=ea[i:i+W]
    if len(seg)<W: break
    seg=(seg-seg.mean())/(seg.std()+1e-9)
    best=[]
    for j in range(0,len(eb)-W,1):
        pass
    # vectorized correlation
    from numpy.lib.stride_tricks import sliding_window_view
    V=sliding_window_view(eb,W)
    m=V.mean(1); s=V.std(1)+1e-9
    c=(V@seg)/W
    c=(c-m*seg.sum()/W)/s
    order=np.argsort(c)[::-1]
    picks=[]
    for o in order:
        if all(abs(o-p)>fr*2 for p in picks): picks.append(o)
        if len(picks)==3: break
    print(f"file {ts:5.1f}: "+"  ".join(f"off {p/fr-ts:+7.2f} r={c[p]:.2f}" for p in picks))
