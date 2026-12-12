"""Swap one still object of a locked-off fight clip for its picture in a newer still of the same plate, $0.
(Meditate shot 1: the plain cushion for the decorated one; Fendi, 27 Nov 2026: "can we decorate it".)
usage: patch_static.py <room_dir> <new_still.png> <old_still.png> <anchor_plate.png> <anchor_mask.png> <out_dir> --box x0,y0,x1,y1
All pictures at the frame's size and at the plate's exposure. The object's area = where the new still differs from
the old one inside --box (filled, grown 4 px, 2 px feather): one mask for the whole clip, since the camera is locked.
Per frame the new still's pixels go into that area, EXCEPT where something of the fight lies over it: pixels that
differ from the anchor plate by more than 45 levels and are not the size anchor (the model's copy of him, which his
real take covers anyway). Nothing outside the area is touched."""
import argparse, glob, os
import numpy as np, cv2
ap = argparse.ArgumentParser()
for a in ("room", "new", "old", "anchor", "amask", "out"): ap.add_argument(a)
ap.add_argument("--box", required=True); A = ap.parse_args(); os.makedirs(A.out, exist_ok=True)
new, old, anc = cv2.imread(A.new), cv2.imread(A.old), cv2.imread(A.anchor); H, W = new.shape[:2]
x0, y0, x1, y1 = (int(v) for v in A.box.split(","))
d = np.abs(new.astype(np.int16) - old.astype(np.int16)).max(2); m = np.zeros((H, W), np.uint8); m[y0:y1, x0:x1] = (d[y0:y1, x0:x1] > 18)
m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
n, lab, st, _ = cv2.connectedComponentsWithStats(m); big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])); keep = np.zeros_like(m)
for q in range(1, n):
    if st[q, cv2.CC_STAT_AREA] > 150: keep[lab == q] = 1
cnt, _ = cv2.findContours(keep, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE); filled = np.zeros_like(m); cv2.drawContours(filled, cnt, -1, 1, -1)
area = cv2.dilate(filled, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
soft = cv2.GaussianBlur(area.astype(np.float32), (0, 0), 2.0)
am = cv2.dilate((cv2.imread(A.amask, cv2.IMREAD_GRAYSCALE) > 0).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (51, 51))) > 0
cv2.imwrite(os.path.join(A.out, "_patch_area.png"), (soft * 255).astype(np.uint8))
files = sorted(glob.glob(os.path.join(A.room, "f_*.png"))); over = []
for p in files:
    im = cv2.imread(p)
    occ = ((np.abs(im.astype(np.int16) - anc.astype(np.int16)).max(2) > 45) & (area > 0) & ~am).astype(np.uint8)
    occ = cv2.morphologyEx(occ, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    occ = cv2.GaussianBlur(cv2.dilate(occ, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))).astype(np.float32), (0, 0), 1.5)
    a = (soft * (1 - np.clip(occ, 0, 1)))[..., None]
    cv2.imwrite(os.path.join(A.out, os.path.basename(p)), (im * (1 - a) + new * a).round().astype(np.uint8)); over.append(float((occ > 0.5).sum()))
o = np.array(over)
print(f"frames {len(files)}; object area {int(area.sum())} px; something of the fight lies over it on {int((o > 0).sum())} frames (most {int(o.max())} px, frame {int(o.argmax()) + 1})")
