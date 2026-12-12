"""A2 on camera 6550 (7 Dec 2026): his real white cushion decorated in place on every take frame, the same method as
camera 6547 (him/decorate_and_matte.py Decorator, unchanged), with this camera's own registered Gemini edit and its own
fixed outline (where the edit differs from frame K341 by more than 30 levels, filled, grown 4 px).
usage: decorate_6550.py <take_raw dir> <decorated reg png> <out dir> <K0> <K1>"""
import sys, os, numpy as np, cv2
sys.path.insert(0, "/Volumes/T7/_avt_work/meditate_2026-11-26/him"); import decorate_and_matte as dm
raw, decp, out, K0, K1 = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]); os.makedirs(out, exist_ok=True)
Y0, Y1, X0, X1 = 2200, 2700, 350, 2000
f1 = cv2.imread(os.path.join(raw, "k_%04d.png" % K0)); D = cv2.imread(decp)
d = np.abs(D.astype(np.int16) - f1.astype(np.int16)).max(2)[Y0:Y1, X0:X1]
m = (cv2.GaussianBlur((d > 30).astype(np.float32), (0, 0), 2) > 0.5).astype(np.uint8)
m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8)); n, lab, st, _ = cv2.connectedComponentsWithStats(m)
m = (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8); cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
m = cv2.dilate(cv2.drawContours(np.zeros_like(m), cs, -1, 1, -1), np.ones((9, 9), np.uint8)).astype(np.float32)
dm.GATE = dm.bl(m, 1.2); cv2.imwrite(os.path.join(out, "..", "gate_6550.png"), (dm.GATE * 255).astype(np.uint8))
dec = dm.Decorator.__new__(dm.Decorator); dec.D = D[Y0:Y1, X0:X1].astype(np.float32); dec.ref = None
dec.apply(f1[Y0:Y1, X0:X1].astype(np.float32), np.zeros((Y1 - Y0, X1 - X0), np.float32))
outside = np.ones(f1.shape[:2], bool); outside[Y0:Y1, X0:X1] = dm.GATE == 0; ch = 0
for k in range(K0, K1 + 1):
    fr = cv2.imread(os.path.join(raw, "k_%04d.png" % k)); o, w = dec.apply(fr[Y0:Y1, X0:X1].astype(np.float32), None)
    f2 = fr.copy(); f2[Y0:Y1, X0:X1] = np.clip(o, 0, 255).round().astype(np.uint8); ch += int((f2[outside] != fr[outside]).sum())
    cv2.imwrite(os.path.join(out, "f_%04d.png" % (k - K0 + 1)), f2, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    if k in (K0, (K0 + K1) // 2, K1): cv2.imwrite(os.path.join(out, "..", "dec_check_k%04d.jpg" % k), cv2.resize(np.vstack([fr[Y0 - 300:Y1, X0:X1], f2[Y0 - 300:Y1, X0:X1]]), None, fx=0.5, fy=0.5), [1, 88])
print("%d frames; pixels changed outside the cushion's fixed outline: %d" % (K1 - K0 + 1, ch))
