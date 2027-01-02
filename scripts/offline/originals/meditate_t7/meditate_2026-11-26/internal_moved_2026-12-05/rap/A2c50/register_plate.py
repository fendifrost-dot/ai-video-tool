"""A2 (7 Dec 2026): register plate T6550 (Seedance, 1080x1920) to the 6550 set frame (set_6550_v1/f_0001.png = the still
on his camera's own grid), one affine for the whole clip (camera locked), fitted by SIFT on frame 1 against the still.
Per frame: the drift against frame 1 measured on the wall and the far railing (ECC translation), printed.
usage: register_plate.py <frames dir f_####.png> <reference png> <out dir> <first> <count>"""
import sys, os, cv2, numpy as np
src, ref, out, k0, n = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]); os.makedirs(out, exist_ok=True)
R = cv2.imread(ref); F1 = cv2.imread(os.path.join(src, "f_%04d.png" % k0)); s = cv2.SIFT_create(8000)
g = lambda x: cv2.cvtColor(x, cv2.COLOR_BGR2GRAY)
k1, d1 = s.detectAndCompute(g(F1), None); k2, d2 = s.detectAndCompute(g(R), None)
m = [a for a, b in cv2.BFMatcher().knnMatch(d1, d2, k=2) if a.distance < 0.7 * b.distance]
p1 = np.float32([k1[x.queryIdx].pt for x in m]); p2 = np.float32([k2[x.trainIdx].pt for x in m])
A, inl = cv2.estimateAffine2D(p1, p2, method=cv2.RANSAC, ransacReprojThreshold=2.5); inl = inl.ravel() > 0
res = np.linalg.norm(cv2.transform(p1[inl][None], A)[0] - p2[inl], axis=1)
print("matches %d inliers %d; x scale %.4f y scale %.4f shift %.1f %.1f; residual median %.2f px" % (len(m), inl.sum(), A[0, 0], A[1, 1], A[0, 2], A[1, 2], np.median(res)))
W1 = cv2.warpAffine(F1, A, (R.shape[1], R.shape[0]), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
gain = np.median(R.reshape(-1, 3).astype(np.float32), 0) / np.median(W1.reshape(-1, 3).astype(np.float32), 0); print("level vs still (B,G,R) %.3f %.3f %.3f (not applied: the grade sets the look)" % tuple(gain))
f1g = g(W1).astype(np.float32); drift = []
for j in range(n):
    f = cv2.imread(os.path.join(src, "f_%04d.png" % (k0 + j))); w = cv2.warpAffine(f, A, (R.shape[1], R.shape[0]), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    M = np.eye(2, 3, dtype=np.float32)
    try: _, M = cv2.findTransformECC(f1g[300:1100, 600:1080], g(w).astype(np.float32)[300:1100, 600:1080], M, cv2.MOTION_TRANSLATION, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 50, 1e-5))
    except cv2.error: pass
    drift.append((M[0, 2], M[1, 2])); cv2.imwrite(os.path.join(out, "p_%04d.png" % (j + 1)), w, [cv2.IMWRITE_PNG_COMPRESSION, 1])
d = np.array(drift); print("drift against frame 1 (wall, railing): x %.2f..%.2f y %.2f..%.2f px" % (d[:, 0].min(), d[:, 0].max(), d[:, 1].min(), d[:, 1].max()))
cv2.imwrite(os.path.join(out, "..", "plate_reg_check.jpg"), cv2.resize(np.hstack([R, W1, cv2.addWeighted(R, 0.5, W1, 0.5, 0)]), None, fx=0.4, fy=0.4), [1, 85])
