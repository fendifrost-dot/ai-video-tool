"""T3 (empty terrace) at $0, step 2: the T1 plate frames (layers_6547_c16/plate, 192 frames) with the monks painted out by the registered
Gemini edit (t3/empty_reg.png). The matte = the monks in the still (still vs edit) joined with where each plate frame differs from the
edit near them (they bow), grown and feathered; the edit is gain-matched per frame to the plate around each monk. Everything outside the
matte is the T1 plate untouched (flags, cloud, stone, his baked shadow). usage: t3_build.py [first last]"""
import cv2, numpy as np, os, sys
N = '/Users/workhard/avt_work/meditate_2026-11-26/terrace/'; W = '/Volumes/T7/_avt_work/meditate_2026-11-26/terrace/'; OUT = N + 'layers_6547_t3/'; os.makedirs(OUT + 'plate', exist_ok=True)
S = cv2.imread(W + 'weapons_6547c/plate_weapons.jpg'); E = cv2.imread(W + 't3/empty_reg.png'); p1 = cv2.imread(N + 'layers_6547_c16/plate/p_0001.jpg'); PH, PW = p1.shape[:2]
d = cv2.GaussianBlur(cv2.absdiff(E, S).max(2).astype(np.float32), (0, 0), 1.5); m = (d > 62).astype(np.uint8); m = cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)), cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8))
nl, lab, st, cen = cv2.connectedComponentsWithStats(m); keep = np.zeros_like(m)
for i in range(1, nl):
    if st[i, cv2.CC_STAT_AREA] > 2500 and 1250 < cen[i][1] < 2000: keep[lab == i] = 1; print('monk region: area %d centre %.0f,%.0f box x %d-%d y %d-%d' % (st[i, 4], cen[i][0], cen[i][1], st[i, 0], st[i, 0] + st[i, 2], st[i, 1], st[i, 1] + st[i, 3]))
M0 = cv2.resize(cv2.dilate(keep, np.ones((9, 9), np.uint8)), (PW, PH), interpolation=cv2.INTER_NEAREST); Eu = cv2.resize(E, (PW, PH), interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
zone = cv2.dilate(M0, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (81, 81)))
def gains(p, M):
    ring = (cv2.dilate(M, np.ones((61, 61), np.uint8)) > 0) & (cv2.dilate(M, np.ones((17, 17), np.uint8)) == 0)
    nl, lab = cv2.connectedComponents(cv2.dilate(M, np.ones((61, 61), np.uint8))); G = np.ones((PH, PW, 3), np.float32)
    for i in range(1, nl):
        r = ring & (lab == i); a = p[r].astype(np.float32); b = Eu[r]; ok = np.abs(a - b).max(1) < 40
        if ok.sum() > 500: G[lab == i] = np.clip(np.median(a[ok], 0) / np.maximum(np.median(b[ok], 0), 1), 0.8, 1.25)
    return G
files = sorted(os.listdir(N + 'layers_6547_c16/plate')); a0, a1 = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (1, len(files))
# pass 1: the union of where the monks are over all frames (they bow), every 2nd frame
if not os.path.exists(W + 't3/monk_union.png'):
    U = M0.copy()
    for k in range(0, len(files), 2):
        p = cv2.imread(N + 'layers_6547_c16/plate/' + files[k]); G = gains(p, M0); dk = cv2.GaussianBlur(np.abs(p.astype(np.float32) - Eu * G).max(2), (0, 0), 3.0)
        c = ((dk > 55) & (zone > 0)).astype(np.uint8); c = cv2.morphologyEx(c, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
        nl, lab, st, _ = cv2.connectedComponentsWithStats(c | M0)                    # keep only what touches a monk of the still
        for i in range(1, nl):
            if (M0[lab == i]).any(): U[lab == i] = 1
    U = cv2.morphologyEx(U, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))); ff = np.zeros((PH + 2, PW + 2), np.uint8); inv = (1 - U).astype(np.uint8); cv2.floodFill(inv, ff, (0, 0), 2); U[inv == 1] = 1   # holes inside a monk filled
    U = cv2.dilate(U, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))); cv2.imwrite(W + 't3/monk_union.png', U * 255); print('union matte: %.2f%% of the frame (still monks alone %.2f%%)' % (100 * U.mean(), 100 * M0.mean()))
U = (cv2.imread(W + 't3/monk_union.png', 0) > 127).astype(np.uint8); Mf = cv2.GaussianBlur(U.astype(np.float32), (0, 0), 4.0)[..., None]
for k in range(a0 - 1, a1):
    p = cv2.imread(N + 'layers_6547_c16/plate/' + files[k]); G = gains(p, U); o = p.astype(np.float32) * (1 - Mf) + Eu * G * Mf
    cv2.imwrite(OUT + 'plate/' + files[k], np.clip(np.round(o), 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 96])
print('wrote frames', a0, 'to', a1, '->', OUT + 'plate')
