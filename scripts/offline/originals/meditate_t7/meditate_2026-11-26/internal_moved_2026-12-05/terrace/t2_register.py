"""T2 (monks rise and run out) step 1: register the Seedance plate T2 to the T3 plate frames (T1's frames, monks painted out; 2160x3870).
Reference of T2 = the median of its last 20 frames (the empty terrace). Prints the fit, writes T7 terrace/t2/reg.json and check pictures.
usage: t2_register.py"""
import cv2, numpy as np, json
N = '/Users/workhard/avt_work/meditate_2026-11-26/terrace/'; W = '/Volumes/T7/_avt_work/meditate_2026-11-26/terrace/t2/'
cap = cv2.VideoCapture(W + 'T2_14703a27.mp4'); fr = []
while True:
    ok, f = cap.read()
    if not ok: break
    fr.append(f)
print('T2 frames', len(fr), fr[0].shape)
ref = np.median(np.stack(fr[-20:]), 0).astype(np.uint8); cv2.imwrite(W + 't2_empty_ref.png', ref)
P = cv2.imread(N + 'layers_6547_t3/plate/p_0192.jpg'); PH, PW = P.shape[:2]
g1 = cv2.cvtColor(P, cv2.COLOR_BGR2GRAY); g2 = cv2.cvtColor(cv2.resize(ref, (2160, 3840), interpolation=cv2.INTER_CUBIC), cv2.COLOR_BGR2GRAY)
sift = cv2.SIFT_create(12000); k1, d1 = sift.detectAndCompute(g1, None); k2, d2 = sift.detectAndCompute(g2, None)
m = cv2.BFMatcher().knnMatch(d2, d1, k=2); good = [a for a, b in m if a.distance < 0.7 * b.distance]
src = np.float32([k2[a.queryIdx].pt for a in good]) / 2.0; dst = np.float32([k1[a.trainIdx].pt for a in good])      # src in T2's own 1080x1920 pixels
M, inl = cv2.estimateAffine2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=3.0); inl = inl.ravel() > 0
r = (src[inl] @ M[:, :2].T + M[:, 2]) - dst[inl]; e = np.hypot(*r.T)
print('matches %d inliers %d; x scale %.4f y scale %.4f shear %.5f %.5f shift %.1f %.1f; residual px (4K): median %.2f p95 %.2f' % (len(good), inl.sum(), M[0, 0], M[1, 1], M[0, 1], M[1, 0], M[0, 2], M[1, 2], np.median(e), np.percentile(e, 95)))
for name, sel in (('floor (y>2300)', dst[inl][:, 1] > 2300), ('back strip (1500<y<2300)', (dst[inl][:, 1] > 1500) & (dst[inl][:, 1] <= 2300)), ('above (y<1500)', dst[inl][:, 1] <= 1500)):
    if sel.sum() > 5: print('  %s: n %d median %.2f mean shift %.2f %.2f' % (name, sel.sum(), np.median(e[sel]), r[sel][:, 0].mean(), r[sel][:, 1].mean()))
R = cv2.warpAffine(ref, M, (PW, PH), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0)); cov = cv2.warpAffine(np.full(ref.shape[:2], 255, np.uint8), M, (PW, PH)) > 250
print('T2 covers %.1f%% of the plate frame; uncovered columns left %d right %d, rows top %d bottom %d' % (100 * cov.mean(), (~cov[PH // 2]).argmin(), (~cov[PH // 2][::-1]).argmin(), (~cov[:, PW // 2]).argmin(), (~cov[:, PW // 2][::-1]).argmin()))
# tone: per channel gain on pixels that agree in structure (floor and wall), linear light
a = (P[cov].astype(np.float32) / 255) ** 2.2; b = (R[cov].astype(np.float32) / 255) ** 2.2; ok = np.abs(P[cov].astype(np.int32) - R[cov]).max(1) < 45
g = [float(np.median(a[ok][:, c]) / np.median(b[ok][:, c])) for c in range(3)]; print('gain B G R (linear): %.3f %.3f %.3f on %.0f%% of pixels' % (*g, 100 * ok.mean()))
json.dump({'M': M.tolist(), 'gain_bgr_linear': g}, open(W + 'reg.json', 'w'))
Rg = np.clip(255 * ((R.astype(np.float32) / 255) ** 2.2 * np.array(g, np.float32)) ** (1 / 2.2), 0, 255).astype(np.uint8)
S = '/private/tmp/claude-501/s/968765134068/scratchpad/t2/'
c = (slice(1500, 2500), slice(0, 2160)); cv2.imwrite(S + 'reg_pair.jpg', cv2.resize(np.vstack([P[c], Rg[c], np.clip(cv2.absdiff(P[c], Rg[c]).astype(np.int32) * 3, 0, 255).astype(np.uint8)]), None, fx=0.5, fy=0.5), [cv2.IMWRITE_JPEG_QUALITY, 88])
