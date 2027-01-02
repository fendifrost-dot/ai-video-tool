"""T2 (monks rise and run out) step 2: the layered plate for the rap shots C7 and C9, $0.
Base = the T3 plate frames (T1's frames with the monks painted out: every baked fix of the locked shot stays) and the locked shot's far frames.
Into both go ONLY the monks of the Seedance plate T2 and their shadows: per frame, where T2 differs from its own empty end (t2_empty_ref.png),
kept only for regions that hold robe colour (the flags, which also move, are dropped), grown 2 px and feathered; T2 is registered (reg.json) and
brought to the plate's tone (linear gain). The monk goes into the far frame too, so a monk who stands taller than the still's near outline is
not cut at the railing (the rap camera is a lens zoom: far and near do not slide against each other).
The racks' shadows on the floor drift in T2 and are not in the locked plate (the racks are a card there): where T2's empty end is darker than the
plate (zone Z, grown), only robe or skin coloured pixels are taken, so none of T2's own rack shadow comes across.
usage: t2_build.py [first last]   -> terrace/layers_6547_t2/{plate,far}, masks linked to layers_6547_c16; prints the monk area per frame"""
import cv2, numpy as np, os, sys, json
N = '/Users/workhard/avt_work/meditate_2026-11-26/terrace/'; W = '/Volumes/T7/_avt_work/meditate_2026-11-26/terrace/t2/'; OUT = N + 'layers_6547_t2/'
for d in ('plate', 'far'): os.makedirs(OUT + d, exist_ok=True)
os.makedirs(W + 'monk_alpha', exist_ok=True)
for f in ('near.png', 'stand.png', 'front.png', 'foot_row.npy'):
    if not os.path.lexists(OUT + f): os.symlink(N + 'layers_6547_c16/' + f, OUT + f)
J = json.load(open(W + 'reg.json')); M = np.float32(J['M']); g = np.float32(J['gain_bgr_linear']); ref = cv2.imread(W + 't2_empty_ref.png').astype(np.int16)
cap = cv2.VideoCapture(W + 'T2_14703a27.mp4'); fr = []
while True:
    ok, f = cap.read()
    if not ok: break
    fr.append(f)
P192 = cv2.imread(N + 'layers_6547_t3/plate/p_0192.jpg'); Pi = cv2.warpAffine(P192, cv2.invertAffineTransform(M), (1080, 1920), flags=cv2.INTER_AREA).astype(np.float32)
Rg = 255 * np.clip((ref.astype(np.float32) / 255) ** 2.2 * g, 0, 1) ** (1 / 2.2); Z = (cv2.GaussianBlur(Pi.mean(2) - Rg.mean(2), (0, 0), 2.0) > 22).astype(np.uint8)
Z[:1105] = 0; Z[1300:] = 0; Z = cv2.dilate(cv2.morphologyEx(Z, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))); print('zone Z (T2 darker than the plate, floor by the racks): %.2f%% of the frame' % (100 * Z.mean()))
cv2.imwrite(W + 'zone_Z.png', Z * 255)
a0, a1 = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (1, 192); PW, PH = 2160, 3870; areas = []
k3 = np.ones((3, 3), np.uint8); e9 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)); e5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
for k in range(a0, a1 + 1):
    f = fr[k - 1]; d = cv2.GaussianBlur(np.abs(f.astype(np.int16) - ref).max(2).astype(np.float32), (0, 0), 1.0)
    m = (d > 26).astype(np.uint8); m = cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_OPEN, k3), cv2.MORPH_CLOSE, e9)
    b, gg, r = [f[..., c].astype(np.float32) for c in range(3)]; robe = ((r > 1.35 * gg) & (r > 1.35 * b) & (r > 45)) | ((r > 150) & (gg > 80) & (b < 0.6 * gg))   # maroon, or the orange shirt
    skin = (r > 95) & (r > gg + 12) & (gg > b + 5) & (r - b > 35); body = cv2.dilate((robe | skin).astype(np.uint8), np.ones((7, 7), np.uint8)); m[(Z > 0) & (body == 0) & (d < 48)] = 0
    nl, lab, st, _ = cv2.connectedComponentsWithStats(m); keep = np.zeros_like(m)
    for i in range(1, nl):
        if st[i, cv2.CC_STAT_AREA] >= 350 and (robe[lab == i]).mean() > 0.12: keep[lab == i] = 1
    # the soft part of a monk's shadow and thin limbs next to a kept region: lower threshold, only where it touches
    lo = cv2.morphologyEx((d > 14).astype(np.uint8), cv2.MORPH_OPEN, k3); nl2, lab2 = cv2.connectedComponents(lo); touch = np.unique(lab2[keep > 0]); touch = touch[touch > 0]
    grow = np.isin(lab2, touch).astype(np.uint8) & cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))) & (1 - Z); keep = cv2.dilate(keep | grow, e5)
    areas.append(int(keep.sum())); al = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 1.2)
    A = cv2.warpAffine(al, M, (PW, PH), flags=cv2.INTER_LINEAR)[..., None]; F = cv2.warpAffine(f, M, (PW, PH), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    F = 255 * np.clip((F / 255) ** 2.2 * g, 0, 1) ** (1 / 2.2); n = 'p_%04d.jpg' % k; c = 'c_%04d.jpg' % k
    p = cv2.imread(N + 'layers_6547_t3/plate/' + n).astype(np.float32); q = cv2.imread(N + 'layers_6547_c16/far/' + c).astype(np.float32)
    cv2.imwrite(OUT + 'plate/' + n, np.clip(np.round(p * (1 - A) + F * A), 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 96])
    cv2.imwrite(OUT + 'far/' + c, np.clip(np.round(q * (1 - A) + F * A), 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 96])
    cv2.imwrite(W + 'monk_alpha/a_%04d.png' % k, np.clip(np.round(255 * cv2.resize(A[..., 0], (1536, 2752), interpolation=cv2.INTER_AREA)), 0, 255).astype(np.uint8))   # on the still's grid, for the racks card (t2_card_seq.py)
    if k % 24 == 0: print('frame', k, 'monk px (1080p)', areas[-1], flush=True)
np.save(W + 'monk_area_%d_%d.npy' % (a0, a1), np.array(areas)); print('monk area by frame (every 8th):', areas[::8])
