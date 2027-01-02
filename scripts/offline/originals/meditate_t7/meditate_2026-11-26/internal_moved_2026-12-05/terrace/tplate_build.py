"""A Seedance terrace plate with people at the racks (T6, T4, T5) as the layered plate of the rap shots, $0.
The rap camera is a lens zoom (no slide between near and far), so the BACK of the picture is the plate video itself, whole: its own racks, people,
shadows and who stands in front of what. The racks card is then switched off (RACKS = a clear card). From the locked look come only:
  - the FRONT floor (below row LINE at 4K, feathered) from the T3 plate frames: the stone he sits on with his baked shadow;
  - the thin borders the video does not cover.
People who step below the line come across too (video against its own median, grown). The video is registered to the plate (SIFT, affine) on its
steadiest frame and brought to the plate's tone (one linear gain per channel, measured where both agree). plate and far are the same picture.
usage: tplate_build.py <tag> <video> [--line 2620] [--first a --last b]  -> T7 terrace/<tag>/layers/{plate,far}; Studio terrace/layers_6547_<tag> links to it"""
import cv2, numpy as np, os, sys, json
tag, vid = sys.argv[1], sys.argv[2]; opt = dict(zip(sys.argv[3::2], sys.argv[4::2])); LINE = int(opt.get('--line', 2620))
N = '/Users/workhard/avt_work/meditate_2026-11-26/terrace/'; W = '/Volumes/T7/_avt_work/meditate_2026-11-26/terrace/%s/' % tag; OUT = W + 'layers/'; PW, PH = 2160, 3870
for d in ('plate', 'far'): os.makedirs(OUT + d, exist_ok=True)
for f in ('near.png', 'stand.png', 'front.png', 'foot_row.npy'):
    if not os.path.lexists(OUT + f): os.symlink(N + 'layers_6547_c16/' + f, OUT + f)
if not os.path.lexists(N + 'layers_6547_' + tag): os.symlink(OUT.rstrip('/'), N + 'layers_6547_' + tag)
cap = cv2.VideoCapture(vid); fr = []
while True:
    ok, f = cap.read()
    if not ok: break
    fr.append(f)
n = len(fr); print(tag, 'frames', n, fr[0].shape, flush=True)
med = np.median(np.stack(fr[::max(1, n // 40)]), 0).astype(np.uint8); cv2.imwrite(W + 'median.png', med)
P = cv2.imread(N + 'layers_6547_t3/plate/p_0096.jpg')
if not os.path.exists(W + 'reg.json'):
    g1 = cv2.cvtColor(P, cv2.COLOR_BGR2GRAY); g2 = cv2.cvtColor(cv2.resize(med, (2160, 3840), interpolation=cv2.INTER_CUBIC), cv2.COLOR_BGR2GRAY)
    sift = cv2.SIFT_create(12000); k1, d1 = sift.detectAndCompute(g1, None); k2, d2 = sift.detectAndCompute(g2, None)
    m = cv2.BFMatcher().knnMatch(d2, d1, k=2); good = [a for a, b in m if a.distance < 0.7 * b.distance]
    src = np.float32([k2[a.queryIdx].pt for a in good]) / 2.0; dst = np.float32([k1[a.trainIdx].pt for a in good])
    M, inl = cv2.estimateAffine2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=3.0); inl = inl.ravel() > 0; r = (src[inl] @ M[:, :2].T + M[:, 2]) - dst[inl]; e = np.hypot(*r.T)
    R = cv2.warpAffine(med, M, (PW, PH), flags=cv2.INTER_CUBIC); cov = cv2.warpAffine(np.full(med.shape[:2], 255, np.uint8), M, (PW, PH)) > 250; cov[:LINE] = False   # tone measured on the front floor, which both have
    a = (P[cov].astype(np.float32) / 255) ** 2.2; b = (R[cov].astype(np.float32) / 255) ** 2.2; ok = np.abs(P[cov].astype(np.int32) - R[cov]).max(1) < 45
    g = [float(np.median(a[ok][:, c]) / np.median(b[ok][:, c])) for c in range(3)]
    print('registration: matches %d inliers %d; scale %.4f %.4f shift %.1f %.1f; residual px (4K) median %.2f p95 %.2f; gain B G R %.3f %.3f %.3f (on %.0f%% of the front floor)' % (len(good), inl.sum(), M[0, 0], M[1, 1], M[0, 2], M[1, 2], np.median(e), np.percentile(e, 95), *g, 100 * ok.mean()), flush=True)
    json.dump({'M': M.tolist(), 'gain_bgr_linear': g, 'inliers': int(inl.sum()), 'residual_median_px': float(np.median(e))}, open(W + 'reg.json', 'w'))
J = json.load(open(W + 'reg.json')); M = np.float32(J['M']); g = np.float32(J['gain_bgr_linear'])
cov = cv2.erode((cv2.warpAffine(np.full(med.shape[:2], 255, np.uint8), M, (PW, PH)) > 250).astype(np.uint8), np.ones((9, 9), np.uint8)); covf = cv2.GaussianBlur(cov.astype(np.float32), (0, 0), 3.0)
yy = np.arange(PH, dtype=np.float32)[:, None]; t = np.clip((yy - (LINE - 60)) / 120.0, 0, 1); zone = (1 - t * t * (3 - 2 * t)) * np.ones((1, PW), np.float32)        # 1 above the line (video), 0 below (plate)
a0, a1 = int(opt.get('--first', 1)), int(opt.get('--last', n)); k3 = np.ones((3, 3), np.uint8); e9 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)); medi = med.astype(np.int16)
for k in range(a0, a1 + 1):
    f = fr[k - 1]; d = cv2.GaussianBlur(np.abs(f.astype(np.int16) - medi).max(2).astype(np.float32), (0, 0), 1.0); m = cv2.morphologyEx(cv2.morphologyEx((d > 30).astype(np.uint8), cv2.MORPH_OPEN, k3), cv2.MORPH_CLOSE, e9)
    nl, lab, st, _ = cv2.connectedComponentsWithStats(m); keep = np.zeros_like(m)
    for i in range(1, nl):
        if st[i, cv2.CC_STAT_AREA] >= 300: keep[lab == i] = 1
    al = cv2.GaussianBlur(cv2.dilate(keep, e9).astype(np.float32), (0, 0), 1.5); A = np.maximum(cv2.warpAffine(al, M, (PW, PH), flags=cv2.INTER_LINEAR), zone) * covf
    F = cv2.warpAffine(f, M, (PW, PH), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32); F = 255 * np.clip((F / 255) ** 2.2 * g, 0, 1) ** (1 / 2.2)
    j = (k - 1) % 382; j = j + 1 if j < 192 else 383 - j                                         # the plate's own frames 1..192, there and back
    p = cv2.imread(N + 'layers_6547_t3/plate/p_%04d.jpg' % j).astype(np.float32); A3 = A[..., None]
    cv2.imwrite(OUT + 'plate/p_%04d.jpg' % k, np.clip(np.round(p * (1 - A3) + F * A3), 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 95])
    if not os.path.lexists(OUT + 'far/c_%04d.jpg' % k): os.symlink(OUT + 'plate/p_%04d.jpg' % k, OUT + 'far/c_%04d.jpg' % k)
    if k % 24 == 0: print('frame', k, 'people px (1080p)', int(keep.sum()), flush=True)
clear = np.zeros((2752, 1536, 4), np.uint8); cv2.imwrite(W + 'racks_clear.png', clear); print('TPLATE_DONE', tag, a0, a1, flush=True)
