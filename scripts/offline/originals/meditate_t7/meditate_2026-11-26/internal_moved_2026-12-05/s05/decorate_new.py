"""S05 (3 Dec 2026): his pillow decorated on take frames 780-839 exactly as on the locked shot's frames. $0.
The Decorator of him/decorate_and_matte.py takes its reference from the FIRST frame it sees; the locked shot's first
frame was take4k frame 1 (= MOV frame 840) with his matte alpha4k_e_holes frame 1. So that same pair is fed first
(output discarded), then MOV frames 840-863 as a CHECK against him/take_pillow f_0001-0024, then 780-839 for real.
usage: decorate_new.py <out dir>   -> f_0001..f_0060 (k 780..839); f_0061..f_0084 link to take_pillow f_0001..24"""
import sys, os, subprocess, numpy as np, cv2
W = "/Volumes/T7/_avt_work/meditate_2026-11-26/"; sys.path.insert(0, W + "him"); import decorate_and_matte as dm
out = sys.argv[1]; os.makedirs(out, exist_ok=True); X0, Y0, X1, Y1 = dm.X0, dm.Y0, dm.X1, dm.Y1
first = lambda p, gray=False: next(dm.rd(p, gray))
t1 = first(W + "shot1c/take4k_6547_f35-43.mp4"); a1 = first(W + "shot1c/alpha4k_e_holes.mp4", True)
dec = dm.Decorator(W + "him/pillow_decorated_reg.png"); dec.apply(t1[Y0:Y1, X0:X1].astype(np.float32), a1[Y0:Y1, X0:X1].astype(np.float32) / 255)
outside = np.ones((dm.H_, dm.W_), bool); outside[Y0:Y1, X0:X1] = dm.GATE == 0
def run(k):
    fr = cv2.imread("take_raw/k_%04d.png" % k); o, w = dec.apply(fr[Y0:Y1, X0:X1].astype(np.float32), None); f2 = fr.copy(); f2[Y0:Y1, X0:X1] = np.clip(o, 0, 255).round().astype(np.uint8); return fr, f2
worst = 0
for k in (840, 851, 863):
    fr, f2 = run(k); ref = cv2.imread(W + "him/take_pillow/f_%04d.png" % (k - 839)).astype(np.int16); d = np.abs(f2.astype(np.int16) - ref)[Y0:Y1, X0:X1][dm.GATE > 0]
    print("CHECK frame %d decorated here vs take_pillow f_%04d, inside the pillow: mean %.2f, 99 %% %.0f, max %d" % (k, k - 839, d.mean(), np.percentile(d, 99), d.max())); worst = max(worst, d.mean())
ch = 0
for k in range(780, 840):
    fr, f2 = run(k); ch += int((f2[outside] != fr[outside]).sum()); cv2.imwrite(os.path.join(out, "f_%04d.png" % (k - 779)), f2, [cv2.IMWRITE_PNG_COMPRESSION, 1])
for i in range(1, 25):
    d = os.path.join(out, "f_%04d.png" % (60 + i))
    if not os.path.lexists(d): os.symlink(W + "him/take_pillow/f_%04d.png" % i, d)
print("60 frames written; pixels changed outside the pillow's fixed outline: %d; frames 61-84 link to take_pillow 1-24" % ch)
