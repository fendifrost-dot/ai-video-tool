"""Band-passed (150-4000 Hz) audio cross-correlation between the camera's own audio (room bleed of the song)
and the album master. Convention: song_t = cam_t + off."""
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt
SR=16000
def load(p):
    sr,x=wavfile.read(p); assert sr==SR
    x=x.astype(np.float64); x/=(np.abs(x).max()+1e-9)
    return sosfiltfilt(butter(4,[150,4000],btype='band',fs=SR,output='sos'),x)
def global_offset(cam,song):
    n=1<<int(np.ceil(np.log2(len(cam)+len(song))))
    r=np.fft.irfft(np.fft.rfft(song,n)*np.conj(np.fft.rfft(cam,n)),n)
    lags=np.arange(n); lags[lags>n//2]-=n; k=int(np.argmax(r))
    return lags[k]/SR, r[k]/np.sqrt((cam**2).sum()*(song**2).sum())
def local_offset(cam,song,cam_t0,cam_t1,center=0.852,search=0.5):
    seg=cam[int(cam_t0*SR):int(cam_t1*SR)]
    lo=max(0,int((cam_t0+center-search)*SR)); hi=int((cam_t1+center+search)*SR)
    ref=song[lo:hi]; L=len(seg)
    n=1<<int(np.ceil(np.log2(len(ref)+L)))
    r=np.fft.irfft(np.fft.rfft(ref,n)*np.conj(np.fft.rfft(seg,n)),n)[:len(ref)-L+1]
    cs=np.concatenate([[0],np.cumsum(ref*ref)]); en=np.sqrt(cs[L:]-cs[:-L])*np.sqrt((seg*seg).sum())+1e-12
    rn=r/en; k=int(np.argmax(rn))
    return (lo+k)/SR-cam_t0, float(rn[k])
if __name__=='__main__':
    import sys
    cam=load(sys.argv[1]); song=load(sys.argv[2])
    o,r=global_offset(cam,song); print('global: song_t = cam_t + %.4f s (norm r=%.3f)'%(o,r))
    for t in range(10,185,15):
        print(' local cam %3d-%3d s: off %.4f r=%.3f'%((t,t+8)+local_offset(cam,song,t,t+8)))
