import numpy as np
from scipy.signal import stft
sr=11025;hop=32
def env(x):
    f,t,Z=stft(x,sr,nperseg=512,noverlap=512-hop)
    S=np.log1p(np.abs(Z)*100); fl=np.maximum(np.diff(S,axis=1),0).sum(0)
    return fl-np.convolve(fl,np.ones(301)/301,'same')
a=np.fromfile('take.f32',np.float32); b=np.fromfile('song.f32',np.float32)
ea=env(a); eb=env(b); fr=sr/hop
for lo,hi,off0 in [(40,148,71.30),(100,140,71.30),(214,338,-116.20),(285,330,-116.20)]:
    seg=ea[int(lo*fr):int(hi*fr)]
    res=[]
    for d in np.arange(-0.1,0.1,1/fr):
        s0=int(round((lo+off0+d)*fr)); r=np.corrcoef(seg,eb[s0:s0+len(seg)])[0,1]; res.append((r,d))
    r,d=max(res); print(f"file {lo}-{hi}: offset {off0+d:+.4f} s r={r:.3f}")
