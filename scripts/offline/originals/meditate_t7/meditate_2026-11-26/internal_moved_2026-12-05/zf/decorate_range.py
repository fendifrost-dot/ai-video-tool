"""Z2 (4 Dec 2026): his pillow decorated on take frames 446-472 (eyes open into the lens, mouth closed, prayer hands; 376-402 had his hands moving) exactly as on the locked shot's frames. $0.
= s05/decorate_new.py with the frame range changed. The Decorator takes its reference from the FIRST frame it sees: the
locked shot's first frame with his matte is fed first (output discarded), then MOV frames 840/851/863 (s05/take_raw) as
a CHECK against him/take_pillow, then 4191-4252 for real.
usage: decorate_y2.py <out dir>   -> f_0001..f_0027 (k 446..472)"""
import sys, os, numpy as np, cv2
W = "/Volumes/T7/_avt_work/meditate_2026-11-26/"; N = "/Users/workhard/avt_work/meditate_2026-11-26/"; sys.path.insert(0, W + "him"); import decorate_and_matte as dm
out = sys.argv[1]; os.makedirs(out, exist_ok=True); X0, Y0, X1, Y1 = dm.X0, dm.Y0, dm.X1, dm.Y1
first = lambda p, gray=False: next(dm.rd(p, gray))
t1 = first(W + "shot1c/take4k_6547_f35-43.mp4"); a1 = first(W + "shot1c/alpha4k_e_holes.mp4", True)
dec = dm.Decorator(W + "him/pillow_decorated_reg.png"); dec.apply(t1[Y0:Y1, X0:X1].astype(np.float32), a1[Y0:Y1, X0:X1].astype(np.float32) / 255)
outside = np.ones((dm.H_, dm.W_), bool); outside[Y0:Y1, X0:X1] = dm.GATE == 0
def run(p):
    fr = cv2.imread(p); o, w = dec.apply(fr[Y0:Y1, X0:X1].astype(np.float32), None); f2 = fr.copy(); f2[Y0:Y1, X0:X1] = np.clip(o, 0, 255).round().astype(np.uint8); return fr, f2
for k in (840, 851, 863):
    fr, f2 = run(N + "s05/take_raw/k_%04d.png" % k); ref = cv2.imread(W + "him/take_pillow/f_%04d.png" % (k - 839)).astype(np.int16); d = np.abs(f2.astype(np.int16) - ref)[Y0:Y1, X0:X1][dm.GATE > 0]
    print("CHECK frame %d decorated here vs take_pillow f_%04d, inside the pillow: mean %.2f, 99 %% %.0f, max %d" % (k, k - 839, d.mean(), np.percentile(d, 99), d.max()))
ch = 0
K0, K1 = int(sys.argv[2]), int(sys.argv[3])
for k in range(K0, K1 + 1):
    fr, f2 = run(N + "z2/take_raw/k_%04d.png" % k); ch += int((f2[outside] != fr[outside]).sum()); cv2.imwrite(os.path.join(out, "f_%04d.png" % (k - K0 + 1)), f2, [cv2.IMWRITE_PNG_COMPRESSION, 1])
print("frames written; pixels changed outside the pillow's fixed outline: %d" % ch)
