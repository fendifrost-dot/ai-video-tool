"""D3 'bare racks' card at $0: Gemini's edit of the racks card on flat green (weapons removed) -> registered to the card, green keyed out,
spill removed -> t3/racks_bare_rgba.png (straight alpha, the card's own grid). usage: t3_racks_bare.py"""
import cv2, numpy as np
W = '/Volumes/T7/_avt_work/meditate_2026-11-26/terrace/'; C = cv2.imread(W + 'weapons_6547c/racks_rgba.png', cv2.IMREAD_UNCHANGED); E = cv2.imread(W + 't3/racks_bare_gemini.jpeg'); h, w = C.shape[:2]
if E.shape[:2] != (h, w): E = cv2.resize(E, (w, h), interpolation=cv2.INTER_LANCZOS4)
ca = C[..., 3].astype(np.float32) / 255; ref = (C[..., :3].astype(np.float32) * ca[..., None] + np.array([0, 255, 0], np.float32) * (1 - ca[..., None])).astype(np.uint8)
g1 = cv2.cvtColor(ref, cv2.COLOR_BGR2GRAY); g2 = cv2.cvtColor(E, cv2.COLOR_BGR2GRAY); sift = cv2.SIFT_create(6000); k1, d1 = sift.detectAndCompute(g1, None); k2, d2 = sift.detectAndCompute(g2, None)
m = cv2.BFMatcher().knnMatch(d2, d1, k=2); good = [a for a, b in m if a.distance < 0.75 * b.distance]; src = np.float32([k2[a.queryIdx].pt for a in good]); dst = np.float32([k1[a.trainIdx].pt for a in good])
M, inl = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=2.0); inl = inl.ravel() > 0; r = (src[inl] @ M[:, :2].T + M[:, 2]) - dst[inl]
print('matches %d inliers %d scale %.5f shift %.2f %.2f residual median %.2f px' % (len(good), inl.sum(), np.hypot(M[0, 0], M[0, 1]), M[0, 2], M[1, 2], np.median(np.hypot(*r.T))))
R = cv2.warpAffine(E, M, (w, h), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 255, 0)).astype(np.float32); b, g, r_ = R[..., 0], R[..., 1], R[..., 2]
key = g - np.maximum(r_, b); a = 1 - np.clip((key - 25) / 60.0, 0, 1); a = cv2.GaussianBlur(a, (0, 0), 0.6); a[a < 0.04] = 0
g2_ = np.minimum(g, 0.88 * r_ + 0.5 * np.maximum(b - 0.7 * r_, 0))   # green spill off the thin bars: wood is r > g > b; out = np.dstack([b, g2_, r_, a * 255]); cv2.imwrite(W + 't3/racks_bare_rgba.png', np.clip(np.round(out), 0, 255).astype(np.uint8))
ys, xs = np.where(a > 0.5); ys0, xs0 = np.where(ca > 0.5); print('bare card: %d px, x %d-%d y %d-%d; card with weapons: %d px, x %d-%d y %d-%d' % (len(ys), xs.min(), xs.max(), ys.min(), ys.max(), len(ys0), xs0.min(), xs0.max(), ys0.min(), ys0.max()))
print('bare pixels outside the old card (grown 6 px): %d' % int(((a > 0.5) & (cv2.dilate((ca > 0.3).astype(np.uint8), np.ones((13, 13), np.uint8)) == 0)).sum()))
