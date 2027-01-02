"""T2 step 3: the racks card, one picture per plate frame, with the LEFT monk cut out of the LEFT rack: in the Seedance plate T2 he sits, stands and
walks in front of that rack (the three back monks and he himself later pass BEHIND the right rack, where the card stays whole). Same idea as
him/card_minus_monk.py (30 Nov). card alpha = alpha x (1 - monk alpha) in the columns of the left rack only.
usage: t2_card_seq.py [first last] -> T7 terrace/t2/racks_seq/c_####.png (1536x2752, straight alpha)"""
import cv2, numpy as np, os, sys
W = '/Volumes/T7/_avt_work/meditate_2026-11-26/terrace/'; C = cv2.imread(W + 'weapons_6547c/racks_rgba.png', -1); a = C[..., 3]; os.makedirs(W + 't2/racks_seq', exist_ok=True)
cols = np.where((a > 0).any(0))[0]; gap = np.where(np.diff(cols) > 40)[0]; xr = int(cols[gap[0]]) + 6; print('left rack: columns %d-%d of the still grid; cut applied up to column %d' % (cols[0], cols[gap[0]], xr))
a0, a1 = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (1, 192)
for k in range(a0, a1 + 1):
    m = cv2.imread(W + 't2/monk_alpha/a_%04d.png' % k, 0).astype(np.float32) / 255; m[:, xr:] = 0; o = C.copy(); o[..., 3] = np.clip(np.round(a * (1 - m)), 0, 255).astype(np.uint8)
    cv2.imwrite(W + 't2/racks_seq/c_%04d.png' % k, o, [cv2.IMWRITE_PNG_COMPRESSION, 3])
    if k % 24 == 0: print('card', k, 'alpha removed px', int((a > 0).sum() - (o[..., 3] > 0).sum()), flush=True)
