"""The dashboard edge in front of the passenger, one mask per frame of the take.

Test 1 found it fresh on every frame by a fixed colour rule; when the street light flared the rule failed and the
edge blinked. Here the edge is (1) tracked as one shape from the first frame, which says roughly where it is on every
frame, then (2) cut exactly on each frame by GrabCut seeded from that track (sure dashboard = well inside the track,
sure not = well outside), so the colour model is learned from that frame's own light.

usage: dash_occluder.py  -> dash/d_%04d.png (255 = dashboard), prints frame-to-frame steadiness
"""
import glob, os, sys
sys.path.insert(0, "diag")
import cv2, numpy as np
from dash_seg import dash_mask

takes = sorted(glob.glob("take/t_*.png")); H, W = 720, 1280
As = np.load("diag/dash_track.npy")
m0, _ = dash_mask(cv2.imread(takes[0]))
Y0 = 470
os.makedirs("dash", exist_ok=True)
k_in = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (51, 51)); k_out = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (91, 91))
masks = []
for k, f in enumerate(takes):
    img = cv2.imread(f)
    P = cv2.warpAffine(m0, As[k], (W, H), flags=cv2.INTER_NEAREST)
    P[:, 940:] = np.maximum(P[:, 940:], (np.arange(H)[:, None] >= P[:, 900:940].argmax(0).mean()).astype(np.uint8) * 255)   # the track stops at his face; carry the edge on
    gm = np.full((H, W), cv2.GC_PR_BGD, np.uint8)
    gm[P > 0] = cv2.GC_PR_FGD
    gm[cv2.erode(P, k_in, borderValue=255) > 0] = cv2.GC_FGD
    gm[cv2.dilate(P, k_out) == 0] = cv2.GC_BGD
    crop, g = img[Y0:, :700].copy(), gm[Y0:, :700].copy()
    cv2.grabCut(cv2.GaussianBlur(crop, (0, 0), 1.0), g, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK)
    m = np.zeros((H, W), np.uint8)
    m[Y0:, :700] = ((g == cv2.GC_FGD) | (g == cv2.GC_PR_FGD)).astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    if n > 1:
        m = (lab == 1 + st[1:, cv2.CC_STAT_AREA].argmax()).astype(np.uint8) * 255
    cols = m.any(0); top = np.where(cols, m.argmax(0), H)
    m = (np.arange(H)[:, None] >= top[None, :]).astype(np.uint8) * 255       # solid below its top edge
    masks.append(m); cv2.imwrite("dash/d_%04d.png" % (k + 1), m)
masks = np.array(masks) > 0
left = np.array([m[700, :700].argmax() for m in masks]); top450 = np.array([m[:, 450].argmax() if m[:, 450].any() else H for m in masks])
rel = left - (left[0] + As[:, 0, 2])
print("left end x per frame:", left.tolist())
print("left end, frame-to-frame step: median %.1f px, worst %d px (frames %s)" % (np.median(np.abs(np.diff(left))), np.abs(np.diff(left)).max(), np.argsort(-np.abs(np.diff(left)))[:4].tolist()))
print("left end vs the rigid track: %.0f..%.0f px" % (rel.min(), rel.max()))
print("top edge at x=450, step: median %.1f, worst %d" % (np.median(np.abs(np.diff(top450))), np.abs(np.diff(top450)).max()))
tiles = []
for k in (0, 7, 9, 12, 16, 20, 30, 50, 70, 88):
    img = cv2.imread(takes[k]); c, _ = cv2.findContours(masks[k].astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cv2.drawContours(img, c, -1, (0, 255, 0), 2); cv2.putText(img, str(k), (20, 520), 0, 1.5, (255, 255, 255), 3)
    tiles.append(img[470:, :700])
cv2.imwrite("diag/dash_grabcut.jpg", np.vstack([np.hstack(tiles[:5]), np.hstack(tiles[5:])]), [cv2.IMWRITE_JPEG_QUALITY, 85])
