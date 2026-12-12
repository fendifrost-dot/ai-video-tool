"""The grey Benz cut out of the scene still as an RGBA layer: an outline traced by eye (points read off the picture),
snapped to the car by GrabCut (sure inside = the outline shrunk, sure outside = beyond the outline grown), $0."""
import cv2, numpy as np, json
im = cv2.imread("ref/gemini_wall_benz_7fc34514.jpg"); H, W = im.shape[:2]; k = W / 2576.0
P = [(790, 1012), (752, 930), (752, 880), (775, 838), (860, 785), (1000, 725), (1085, 688), (1165, 628), (1300, 608), (1470, 612),
     (1590, 650), (1700, 705), (1785, 770), (1812, 830), (1818, 920), (1800, 985), (1745, 1005), (1640, 1012), (1560, 1030),
     (1470, 1045), (1330, 1050), (1250, 1035), (1100, 1020), (950, 1022)]
poly = (np.array(P, np.float32) * k).astype(np.int32)
inside = np.zeros((H, W), np.uint8); cv2.fillPoly(inside, [poly], 1)
sure = cv2.erode(inside, np.ones((41, 41), np.uint8)); far = cv2.dilate(inside, np.ones((45, 45), np.uint8))
m = np.full((H, W), cv2.GC_BGD, np.uint8); m[far == 1] = cv2.GC_PR_BGD; m[inside == 1] = cv2.GC_PR_FGD; m[sure == 1] = cv2.GC_FGD
bg = np.zeros((1, 65), np.float64); fg = np.zeros((1, 65), np.float64)
cv2.grabCut(im, m, None, bg, fg, 8, cv2.GC_INIT_WITH_MASK)
a = ((m == 1) | (m == 3)).astype(np.uint8)
n, lab, st, _ = cv2.connectedComponentsWithStats(a, 8); a = (lab == (1 + np.argmax(st[1:, cv2.CC_STAT_AREA]))).astype(np.uint8)
a = cv2.morphologyEx(a, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)); a = cv2.morphologyEx(a, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
al = cv2.GaussianBlur(a.astype(np.float32), (0, 0), 1.2)
ys, xs = np.nonzero(a); bx = [int(xs.min()) - 8, int(ys.min()) - 8, int(xs.max()) + 8, int(ys.max()) + 8]
cv2.imwrite("layers/car.png", np.dstack([im, (al * 255).astype(np.uint8)])[bx[1]:bx[3], bx[0]:bx[2]])
J = json.load(open("layers/layers.json")); J["car"] = bx; json.dump(J, open("layers/layers.json", "w"), indent=1)
L = cv2.imread("layers/car.png", cv2.IMREAD_UNCHANGED); A = L[..., 3:4] / 255.0
cv2.imwrite("layers/car_check.jpg", cv2.resize((L[..., :3] * A + np.array([255, 0, 255]) * (1 - A)).astype(np.uint8), None, fx=0.9, fy=0.9)); print(bx)
