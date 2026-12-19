"""A Seedance terrace plate with people at the racks (T6, T4, T5) as the layered plate of the rap shots, $0. Replaces tplate_build.py (5 Dec):
the plate video enlarged to 4K is far softer than the locked plate (floor fine detail 42 against 1220), so the video is NOT used whole.
Base = the locked look: the T3 plate frames and the locked shot's far frames (1..192, there and back), with the racks as the sharp card.
From the video come ONLY the things that move: per frame, where it differs from its own empty terrace (the median of --empty frames; with --bare
also from the median of the frames where the racks stand bare, so weapons standing in the rack and their shadows are never 'people'). The video's
own static rack shadows are in its empties and so stay out, as on the locked plate.
The racks card is written per frame (racks_seq/c_####.png): each weapon stays on the card until the video shows it gone (it never comes back), and
where a person stands IN FRONT of the rack (the video's pixel is not the bar's colour) the card is cut so the person shows.
 [--seat 1 = inside the base's seat shadow the video only darkens]
  -> T7 terrace/<tag>/layersP/{plate,far}, racks_seq/, people_alpha/; Studio terrace/layers_6547_<tag> points at layersP"""
import cv2, numpy as np, os, sys, json
tag, vid = sys.argv[1], sys.argv[2]; opt = dict(zip(sys.argv[3::2], sys.argv[4::2]))
N = '/Users/workhard/avt_work/meditate_2026-11-26/terrace/'; T = '/Volumes/T7/_avt_work/meditate_2026-11-26/terrace/'; W = T + tag + '/'; OUT = W + 'layersP/'; PW, PH = 2160, 3870; SW, SH = 1536, 2752
for d in (OUT + 'plate', OUT + 'far', W + 'racks_seq', W + 'people_alpha'): os.makedirs(d, exist_ok=True)
for f in ('near.png', 'stand.png', 'front.png', 'foot_row.npy'):
    if not os.path.lexists(OUT + f): os.symlink(N + 'layers_6547_c16/' + f, OUT + f)
L = N + 'layers_6547_' + tag
if os.path.islink(L): os.remove(L)
os.symlink(OUT.rstrip('/'), L)
cap = cv2.VideoCapture(vid); fr = []
while True:
    ok, f = cap.read()
    if not ok: break
    fr.append(f)
n = len(fr); H, Wd = fr[0].shape[:2]; print(tag, 'frames', n, fr[0].shape, flush=True)
e0, e1 = map(int, opt['--empty'].split('-')); E1 = np.median(np.stack(fr[e0 - 1:e1]), 0).astype(np.uint8); cv2.imwrite(W + 'empty1.png', E1)
P = cv2.imread(N + 'layers_6547_t3/plate/p_0096.jpg')
if not os.path.exists(W + 'regP.json'):
    g1 = cv2.cvtColor(P, cv2.COLOR_BGR2GRAY); g2 = cv2.cvtColor(cv2.resize(E1, (2160, 3840), interpolation=cv2.INTER_CUBIC), cv2.COLOR_BGR2GRAY)
    sift = cv2.SIFT_create(12000); k1, d1 = sift.detectAndCompute(g1, None); k2, d2 = sift.detectAndCompute(g2, None)
    m = cv2.BFMatcher().knnMatch(d2, d1, k=2); good = [a for a, b in m if a.distance < 0.7 * b.distance]
    src = np.float32([k2[a.queryIdx].pt for a in good]) / 2.0; dst = np.float32([k1[a.trainIdx].pt for a in good])
    M, inl = cv2.estimateAffine2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=3.0); inl = inl.ravel() > 0; r = (src[inl] @ M[:, :2].T + M[:, 2]) - dst[inl]; e = np.hypot(*r.T)
    R = cv2.warpAffine(E1, M, (PW, PH), flags=cv2.INTER_CUBIC); cov = cv2.warpAffine(np.full((H, Wd), 255, np.uint8), M, (PW, PH)) > 250; cov[:2620] = False   # tone on the front floor, which both have
    a = (P[cov].astype(np.float32) / 255) ** 2.2; b = (R[cov].astype(np.float32) / 255) ** 2.2; ok = np.abs(P[cov].astype(np.int32) - R[cov]).max(1) < 45
    g = [float(np.median(a[ok][:, c]) / np.median(b[ok][:, c])) for c in range(3)]
    print('registration (the empty terrace of the video to the plate): matches %d inliers %d; scale %.4f %.4f shift %.1f %.1f; residual px (4K) median %.2f p95 %.2f; gain B G R %.3f %.3f %.3f (on %.0f%% of the front floor)' % (len(good), inl.sum(), M[0, 0], M[1, 1], M[0, 2], M[1, 2], np.median(e), np.percentile(e, 95), *g, 100 * ok.mean()), flush=True)
    json.dump({'M': M.tolist(), 'gain_bgr_linear': g, 'inliers': int(inl.sum()), 'residual_median_px': float(np.median(e))}, open(W + 'regP.json', 'w'))
J = json.load(open(W + 'regP.json')); M = np.float32(J['M']); g = np.float32(J['gain_bgr_linear']); iM = cv2.invertAffineTransform(M); S2V = (np.vstack([iM, [0, 0, 1]]) @ np.diag([PW / SW, PH / SH, 1.0]))[:2].astype(np.float32)   # still grid -> video grid
tone = lambda x: 255 * np.clip((x.astype(np.float32) / 255) ** 2.2 * g, 0, 1) ** (1 / 2.2)
CF = cv2.imread(T + 'weapons_6547c/racks_rgba.png', cv2.IMREAD_UNCHANGED); CB = cv2.imread(T + 't3/racks_bare_rgba.png', cv2.IMREAD_UNCHANGED); af = CF[..., 3].astype(np.float32) / 255; ab = CB[..., 3].astype(np.float32) / 255
k3 = np.ones((3, 3), np.uint8); e9 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)); e5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)); e31 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))
# the weapons: what the full card has and the bare card has not, one label per weapon, on the still's grid and on the video's
Wp = cv2.morphologyEx(((af - ab) > 0.3).astype(np.uint8), cv2.MORPH_OPEN, k3); nw, labS, stS, _ = cv2.connectedComponentsWithStats(Wp); wid = [i for i in range(1, nw) if stS[i, cv2.CC_STAT_AREA] >= 150]
labV = cv2.warpAffine(labS.astype(np.float32), S2V, (Wd, H), flags=cv2.INTER_NEAREST).astype(np.int32); wzone = cv2.dilate((labV > 0).astype(np.uint8), e31)
E2 = None
if '--bare' in opt:
    b0, b1 = map(int, opt['--bare'].split('-')); E2 = np.median(np.stack(fr[b0 - 1:b1]), 0).astype(np.uint8)
    allow = wzone.copy(); allow[1150:1420, :900] = 1                                                       # the weapons themselves and where their shadows fell: the only places the bare terrace may differ from the full one
    ch = np.abs(E2.astype(np.int16) - E1).max(2) > 22; E2[(allow == 0)] = E1[(allow == 0)]; cv2.imwrite(W + 'empty2.png', E2)
    print('bare terrace: differs from the full one on %.2f%% of the frame inside the allowed zone, %.2f%% outside it was put back to the full one' % (100 * (ch & (allow > 0)).mean(), 100 * (ch & (allow == 0)).mean()))
st = np.std(np.stack([cv2.cvtColor(x, cv2.COLOR_BGR2GRAY) for x in fr[e0 - 1:e1]]).astype(np.float32), 0); flut = cv2.dilate((st > 14).astype(np.uint8), k3); print('flutter zone (moves while the terrace is empty: flags): %.2f%% of the frame' % (100 * flut.mean()))   # 5 Dec: was st > 6 grown by 9, which took in the whole back band and dropped guards standing behind the right rack
cardV = cv2.warpAffine(CB[..., :3], S2V, (Wd, H), flags=cv2.INTER_AREA).astype(np.float32); cardFV = cv2.warpAffine(CF[..., :3], S2V, (Wd, H), flags=cv2.INTER_AREA).astype(np.float32)
abV = cv2.warpAffine(ab, S2V, (Wd, H), flags=cv2.INTER_AREA); afV = cv2.warpAffine(af, S2V, (Wd, H), flags=cv2.INTER_AREA)
E1i = E1.astype(np.int16); E2i = E2.astype(np.int16) if E2 is not None else None; E1f = E1.astype(np.float32) + 1
present = {i: opt.get('--card', 'bare') == 'full' for i in wid}; gone = {i: 0 for i in wid}; usm = float(opt.get('--usm', 0)); a0, a1 = int(opt.get('--first', 1)), int(opt.get('--last', n)); log = []
fd = lambda x: float(np.abs(x - cv2.GaussianBlur(x, (0, 0), 1.5)).mean())
for k in range(1, a1 + 1):
    f = fr[k - 1]; r = np.median((f[1620:1900, 100:980].astype(np.float32) + 1) / E1f[1620:1900, 100:980], (0, 1)); fn = np.clip(f.astype(np.float32) / r, 0, 255).astype(np.int16)   # the front floor nobody walks on: the frame's own exposure drift is taken out before it is compared
    d1 = cv2.GaussianBlur(np.abs(fn - E1i).max(2).astype(np.float32), (0, 0), 1.0); d = d1
    if E2i is not None: d2 = cv2.GaussianBlur(np.abs(fn - E2i).max(2).astype(np.float32), (0, 0), 1.0); d = np.minimum(d1, d2)
    m = cv2.morphologyEx(cv2.morphologyEx((d > 26).astype(np.uint8), cv2.MORPH_OPEN, k3), cv2.MORPH_CLOSE, e9); nl, lab, stt, _ = cv2.connectedComponentsWithStats(m); keep = np.zeros_like(m)
    for i in range(1, nl):
        if stt[i, cv2.CC_STAT_AREA] >= 500 and flut[lab == i].mean() < 0.5: keep[lab == i] = 1
    lo = cv2.morphologyEx((d > 14).astype(np.uint8), cv2.MORPH_OPEN, k3); nl2, lab2 = cv2.connectedComponents(lo); touch = np.unique(lab2[keep > 0]); touch = touch[touch > 0]
    keep = cv2.dilate(keep | (np.isin(lab2, touch).astype(np.uint8) & cv2.dilate(keep, e31)), e5)
    if E2i is not None:                                                                                    # which weapons still stand in the rack
        for i in wid:
            px = (labV == i) & (keep == 0)
            if px.sum() >= 0.15 * (labV == i).sum():
                gone[i] = gone[i] + 1 if (d1[px] <= d2[px]).mean() < 0.5 else 0
                if gone[i] >= 2: present[i] = False
    if k < a0: continue
    al = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 1.2); A = cv2.warpAffine(al, M, (PW, PH), flags=cv2.INTER_LINEAR)[..., None]
    F = tone(cv2.warpAffine(f, M, (PW, PH), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE))
    if usm > 0: F0 = F; F = np.clip(F + usm * (F - cv2.GaussianBlur(F, (0, 0), 2.0)), 0, 255)
    j = (k - 1) % 382; j = j + 1 if j < 192 else 383 - j                                                    # the locked frames 1..192, there and back
    p = cv2.imread(N + 'layers_6547_t3/plate/p_%04d.jpg' % j).astype(np.float32); q = cv2.imread(N + 'layers_6547_c16/far/c_%04d.jpg' % j).astype(np.float32)
    if opt.get('--seat', '0') == '1':                                                                       # 5 Dec (E8): inside the base's own seat shadow the video may only darken, never lighten. A guard's shadow from the video is paler
        lp = cv2.GaussianBlur(cv2.cvtColor(p.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 4)   # than the locked plate's seat shadow; pasted over it, it left a pale ring and a grey blob under his cushion
        lF = cv2.GaussianBlur(cv2.cvtColor(np.clip(F, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 4)
        S = np.zeros((PH, PW), np.float32); S[2800:, 200:1900] = lp[2800:, 200:1900] < 150; S = np.clip(cv2.GaussianBlur(cv2.dilate(S, e9), (0, 0), 3), 0, 1)
        cut = np.clip((lF - lp - 4) / 10, 0, 1) * S; seat_cut = float((A[..., 0] * cut).sum()); A = A * (1 - cut[..., None])
    cv2.imwrite(OUT + 'plate/p_%04d.jpg' % k, np.clip(np.round(p * (1 - A) + F * A), 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 96])
    cv2.imwrite(OUT + 'far/c_%04d.jpg' % k, np.clip(np.round(q * (1 - A) + F * A), 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 96])
    # the card of this frame: bare racks plus the weapons still standing; cut where a person is in front of it
    C = CB.copy(); selV = np.zeros((H, Wd), np.uint8)
    for i in wid:
        if present[i]: s = cv2.dilate((labS == i).astype(np.uint8), k3) > 0; C[s] = CF[s]; selV[labV == i] = 1
    cv_ = np.where(selV[..., None] > 0, cardFV, cardV); ca = np.where(selV > 0, afV, abV); ft = tone(f)
    front = ((np.abs(ft - cv_).max(2) > 35) & (ca > 0.3) & (al > 0.3)).astype(np.uint8); front = cv2.GaussianBlur(cv2.dilate(front, k3).astype(np.float32), (0, 0), 1.0) * al
    cutS = cv2.warpAffine(front, S2V, (SW, SH), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP); C[..., 3] = np.clip(np.round(C[..., 3].astype(np.float32) * (1 - np.clip(cutS, 0, 1))), 0, 255).astype(np.uint8)
    cv2.imwrite(W + 'racks_seq/c_%04d.png' % k, C); cv2.imwrite(W + 'people_alpha/a_%04d.png' % k, np.clip(np.round(255 * al), 0, 255).astype(np.uint8))
    log.append((k, int(keep.sum()), sum(present.values())))
    if k % 24 == 0 or k == a1:
        msg = 'frame %d: people px (1080p) %d; weapons on the card %d of %d; exposure drift B G R %.3f %.3f %.3f' % (k, keep.sum(), sum(present.values()), len(wid), *r)
        if opt.get('--seat', '0') == '1': msg += '; kept the base seat shadow on %d px (4K)' % seat_cut
        if usm > 0 and keep.sum() > 4000:
            mk = A[..., 0] > 0.9; g0 = cv2.cvtColor(F0.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32); g1_ = cv2.cvtColor(F.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
            b0_ = np.abs(g0 - cv2.GaussianBlur(g0, (0, 0), 1.5)); b1_ = np.abs(g1_ - cv2.GaussianBlur(g1_, (0, 0), 1.5)); msg += '; fine detail on the people %.2f -> %.2f' % (b0_[mk].mean(), b1_[mk].mean())
        print(msg, flush=True)
json.dump(log, open(W + 'people_log.json', 'w')); print('TPEOPLE_DONE', tag, a0, a1, flush=True)
