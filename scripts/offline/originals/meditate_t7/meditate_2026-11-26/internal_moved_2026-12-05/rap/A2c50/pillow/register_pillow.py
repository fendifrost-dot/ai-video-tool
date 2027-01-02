"""A2 on camera 6550 (7 Dec 2026): register Gemini's decorated-cushion edit of take frame K341 (crop rows 1500:3100,
cols 300:2160 of the 2160x3840 take) back onto the full take frame. Similarity fit by SIFT on everything but the cushion.
usage: register_pillow.py <take k_0341.png> <gemini jpg> <out_reg.png> <out_check.jpg>"""
import sys, cv2, numpy as np
take = cv2.imread(sys.argv[1]); g = cv2.imread(sys.argv[2]); Y0, Y1, X0, X1 = 1500, 3100, 300, 2160
crop = take[Y0:Y1, X0:X1]; gs = cv2.resize(g, (X1 - X0, Y1 - Y0), interpolation=cv2.INTER_AREA)
s = cv2.SIFT_create(6000); ga = cv2.cvtColor(gs, cv2.COLOR_BGR2GRAY); ca = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
# keep matches off the cushion (rows ~ 850-1050 of the crop are the cushion; the man is kept: he should not have moved)
k1, d1 = s.detectAndCompute(ga, None); k2, d2 = s.detectAndCompute(ca, None)
m = [a for a, b in cv2.BFMatcher().knnMatch(d1, d2, k=2) if a.distance < 0.7 * b.distance]
p1 = np.float32([k1[x.queryIdx].pt for x in m]); p2 = np.float32([k2[x.trainIdx].pt for x in m])
A, inl = cv2.estimateAffinePartial2D(p1, p2, method=cv2.RANSAC, ransacReprojThreshold=2.0); inl = inl.ravel() > 0
print("matches %d, inliers %d, scale %.5f, rot %.3f deg, shift %.1f, %.1f; residual median %.2f px" % (len(m), inl.sum(), np.hypot(A[0,0], A[1,0]), np.degrees(np.arctan2(A[1,0], A[0,0])), A[0,2], A[1,2],
      np.median(np.linalg.norm(cv2.transform(p1[inl][None], A)[0] - p2[inl], axis=1))))
reg = cv2.warpAffine(gs, A, (X1 - X0, Y1 - Y0), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
full = take.copy(); full[Y0:Y1, X0:X1] = reg; cv2.imwrite(sys.argv[3], full, [cv2.IMWRITE_PNG_COMPRESSION, 1])
d = np.abs(reg.astype(np.int16) - crop.astype(np.int16)).max(2)
print("after registration, outside rows 820-1080 of the crop: mean difference %.2f levels" % np.r_[d[:820].ravel(), d[1080:].ravel()].mean())
cv2.imwrite(sys.argv[4], cv2.resize(np.hstack([crop, reg, cv2.cvtColor(np.clip(d * 4, 0, 255).astype(np.uint8), cv2.COLOR_GRAY2BGR)]), None, fx=0.35, fy=0.35), [1, 85])
