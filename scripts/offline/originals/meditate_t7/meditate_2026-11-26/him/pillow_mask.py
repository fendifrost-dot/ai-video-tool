"""His REAL pillow in the take, as a mask per frame (4K), $0. 28 Nov 2026.
usage: pillow_mask.py <take frame bgr> -> function pillow(frame) used by decorate_and_matte.py; run alone it writes a check sheet.
The pillow does not move in the take (frames 1 and 192 agree), so its OUTLINE is traced by eye once on the 2160x3840
grid (POLY); inside that outline a pixel is pillow when it is cloth-coloured (grey-white, low saturation) and not his
trousers or the wood floor. His own matte is added on top by the caller, so what his legs hide does not matter."""
import sys, numpy as np, cv2
POLY = np.array([(575, 2985), (640, 2965), (760, 2980), (1300, 2990), (1420, 2900), (1452, 2820), (1478, 2950), (1474, 3100), (1442, 3218), (1330, 3254), (1150, 3248), (900, 3204), (640, 3144), (566, 3100)], np.int32)
def pillow(fr):
    H, W = fr.shape[:2]; pm = np.zeros((H, W), np.uint8); cv2.fillPoly(pm, [POLY], 1); pm = cv2.dilate(pm, np.ones((25, 25), np.uint8))
    hsv = cv2.cvtColor(fr, cv2.COLOR_BGR2HSV); cloth = ((hsv[..., 1] < 48) & (hsv[..., 2] > 72)).astype(np.uint8) & pm
    cloth = cv2.morphologyEx(cloth, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)); cloth = cv2.morphologyEx(cloth, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(cloth); keep = [k for k in range(1, n) if st[k, 4] > 500]; return np.isin(lab, keep).astype(np.uint8)
if __name__ == "__main__":
    fr = cv2.imread(sys.argv[1]); al = cv2.imread(sys.argv[2], 0); m = pillow(fr); c = fr[2650:3350, 450:1550].copy(); mm = m[2650:3350, 450:1550]; aa = al[2650:3350, 450:1550] > 127
    ov = c.copy(); ov[(mm > 0) & ~aa] = (ov[(mm > 0) & ~aa] * 0.4 + np.array([255, 0, 255]) * 0.6).astype(np.uint8); cv2.polylines(ov, [POLY - (450, 2650)], True, (0, 255, 0), 2)
    grey = c.copy(); grey[aa] = 128; cv2.imwrite(sys.argv[3], np.hstack([ov, grey])); cv2.imwrite(sys.argv[4], grey); print("pillow px", int(m.sum()), "of which not under his matte", int(((m > 0) & ~(al > 127)).sum()))
