"""T3 (empty terrace) at $0, step 1: register Gemini's monks-removed edit of the terrace still to the still, print the fit, write the
registered picture and the difference. usage: t3_register.py"""
import cv2, numpy as np
W = '/Volumes/T7/_avt_work/meditate_2026-11-26/terrace/'; S = cv2.imread(W + 'weapons_6547c/plate_weapons.jpg'); E = cv2.imread(W + 't3/empty_gemini.jpeg'); print('still', S.shape, 'edit', E.shape)
h, w = S.shape[:2]; E0 = cv2.resize(E, (w, h), interpolation=cv2.INTER_AREA if E.shape[1] > w else cv2.INTER_CUBIC)
g1 = cv2.cvtColor(S, cv2.COLOR_BGR2GRAY); g2 = cv2.cvtColor(E0, cv2.COLOR_BGR2GRAY)
sift = cv2.SIFT_create(8000); k1, d1 = sift.detectAndCompute(g1, None); k2, d2 = sift.detectAndCompute(g2, None)
m = cv2.BFMatcher().knnMatch(d2, d1, k=2); good = [a for a, b in m if a.distance < 0.7 * b.distance]
src = np.float32([k2[a.queryIdx].pt for a in good]); dst = np.float32([k1[a.trainIdx].pt for a in good])
M, inl = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=1.5); inl = inl.ravel() > 0
sc = float(np.hypot(M[0, 0], M[0, 1])); print('matches %d inliers %d scale %.5f rot %.4f deg shift %.2f %.2f' % (len(good), inl.sum(), sc, np.degrees(np.arctan2(M[1, 0], M[0, 0])), M[0, 2], M[1, 2]))
Hm, inl2 = cv2.findHomography(src[inl], dst[inl], cv2.RANSAC, 1.0); r = cv2.perspectiveTransform(src[inl][None], Hm)[0] - dst[inl]; print('homography residual px: median %.2f p95 %.2f' % (np.median(np.hypot(*r.T)), np.percentile(np.hypot(*r.T), 95)))
ra = (src[inl] @ M[:, :2].T + M[:, 2]) - dst[inl]; print('similarity residual px: median %.2f p95 %.2f' % (np.median(np.hypot(*ra.T)), np.percentile(np.hypot(*ra.T), 95)))
# full-resolution warp from the edit's own pixels
k = E.shape[1] / w; A = M.copy(); A[:, :2] /= k; R = cv2.warpAffine(E, A, (w, h), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
cv2.imwrite(W + 't3/empty_reg.png', R); d = cv2.absdiff(R, S).max(2); cv2.imwrite(W + 't3/diff.png', np.clip(d.astype(np.int32) * 3, 0, 255).astype(np.uint8))
print('diff: median %.1f; share over 30: %.3f' % (np.median(d), (d > 30).mean()))
