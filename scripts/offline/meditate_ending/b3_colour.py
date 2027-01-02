# Ported from originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/ending_b3/work/colour.py
import cv2, numpy as np
def _enc(kr,kb):
    kg=1-kr-kb
    return np.array([[kr,kg,kb],[-kr/(2*(1-kb)),-kg/(2*(1-kb)),0.5],[0.5,-kg/(2*(1-kr)),-kb/(2*(1-kr))]])
T_RGB=np.linalg.inv(_enc(0.2126,0.0722))@_enc(0.299,0.114)   # what one ffmpeg re-encode + a 709 player does to RGB
def applyT(bgr,k):
    """bgr uint8/float -> float32 bgr, the re-encode colour shift applied k times (k<0: undone)."""
    M=np.linalg.matrix_power(T_RGB if k>=0 else np.linalg.inv(T_RGB),abs(k))
    Mb=M[::-1,::-1].copy()            # same matrix in BGR order
    return cv2.transform(bgr.astype(np.float32),Mb.astype(np.float32))
def frames(p, want):
    cap=cv2.VideoCapture(p); F={}; i=0
    while True:
        ok,f=cap.read()
        if not ok: break
        i+=1
        if i in want: F[i]=f
    cap.release(); return F
