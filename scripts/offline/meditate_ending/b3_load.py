# Ported from load() in originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/ending_b3/work/rsheet.py
import cv2

def load(p):
    cap=cv2.VideoCapture(p); R=[]
    while True:
        ok,f=cap.read()
        if not ok: break
        R.append(f)
    cap.release(); return R
