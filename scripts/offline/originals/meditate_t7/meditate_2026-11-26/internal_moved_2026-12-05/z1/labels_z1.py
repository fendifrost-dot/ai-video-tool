"""Z1 (the freeze): one label per man of the ring still, from Gemini's flat-colour picture of the same still. $0. 4 Dec 2026.
usage: labels_z1.py <ring still> <flat-colour picture, registered> <out dir> <sheet.jpg>
Writes men.png (all men), front_labels.npy (1..8), prints each man's size. A pixel is a man's where the colour picture
is one of the eight flat colours AND differs from the photograph there (so white cloud and white wall are not the white man)."""
import cv2, sys, os, numpy as np
R = cv2.imread(sys.argv[1]); I = cv2.imread(sys.argv[2]); out, sheet = sys.argv[3], sys.argv[4]; PH, PW = R.shape[:2]
COL = {"red": (0, 0, 255), "green": (0, 255, 0), "blue": (255, 0, 0), "yellow": (0, 255, 255), "cyan": (255, 255, 0), "magenta": (255, 0, 255), "orange": (0, 150, 255), "white": (255, 255, 255)}
If = cv2.medianBlur(I, 5).astype(np.int32); dR = np.abs(I.astype(np.int32) - R.astype(np.int32)).max(2)
dist = np.stack([np.abs(If - np.array(c)[None, None]).max(2) for c in COL.values()], 0); best = dist.argmin(0); dmin = dist.min(0)
lab = np.zeros((PH, PW), np.uint8); el = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
for i, nm in enumerate(COL):
    m = (best == i) & (dmin < (40 if nm == "white" else 80)) & (dR > 30)
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, el(3)); n, cc, st, _ = cv2.connectedComponentsWithStats(m, 8)
    big = st[1:, cv2.CC_STAT_AREA].max() if n > 1 else 0; keep = np.zeros_like(m)
    for j in range(1, n):
        if st[j, cv2.CC_STAT_AREA] >= max(400, 0.02 * big): keep[cc == j] = 1
    lab[(keep > 0) & (lab == 0)] = i + 1; print(f"{i + 1} {nm}: {int(keep.sum())} px, columns {np.where(keep.any(0))[0].min()} to {np.where(keep.any(0))[0].max()}, rows {np.where(keep.any(1))[0].min()} to {np.where(keep.any(1))[0].max()}", flush=True)
# the fringe between a man and the photograph (anti-aliased colour): the nearest man within 3 px takes it; holes inside the union closed
men = lab > 0; grown = cv2.dilate(men.astype(np.uint8), el(3)) > 0; _, idx = cv2.distanceTransformWithLabels((~men).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
ys, xs = np.where(men); lut = np.zeros(idx.max() + 1, np.uint8); lut[idx[ys, xs]] = lab[ys, xs]; near_lab = lut[idx]; lab = np.where(grown & ~men, near_lab, lab)
men = lab > 0; filled = cv2.morphologyEx(men.astype(np.uint8), cv2.MORPH_CLOSE, el(4)) > 0; lab = np.where(filled & ~men, near_lab, lab); men = lab > 0
os.makedirs(out, exist_ok=True); cv2.imwrite(os.path.join(out, "men.png"), men.astype(np.uint8) * 255); np.save(os.path.join(out, "front_labels.npy"), lab)
print("men cover %.2f %% of the still" % (100 * men.mean()))
ov = R.copy(); pal = np.array([(0, 0, 0)] + list(COL.values()), np.uint8); ov[men] = (0.45 * R[men] + 0.55 * pal[lab][men]).astype(np.uint8); edge = cv2.morphologyEx(men.astype(np.uint8), cv2.MORPH_GRADIENT, el(1)) > 0; o2 = R.copy(); o2[edge] = (0, 255, 0)
y0, y1 = 1150, 2752; cv2.imwrite(sheet, cv2.resize(np.hstack([ov[y0:y1], o2[y0:y1]]), None, fx=0.6, fy=0.6, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 88])
