"""Bear-head wall piece: hand-traced pieces from Fendi's reference (20 Nov 2026) -> label + height maps for Blender.
Coordinates are on the 1000-px-wide grid of the reference crop (grid.jpg). Only SHAPES come from the reference;
every surface in the render is a computed material. Output: bear_label.png (material index), bear_height.npy (metres).
usage: python -I bear_maps.py <out_dir>"""
import json
import sys

import cv2
import numpy as np

OUT = sys.argv[1]
GW, GH = 1000, 708
S = 2  # supersample for clean edges
WIDTH_M = 2.42  # the 1000-px grid is 2.42 m: the head (785 px) is about 1.9 m wide

SUEDE, BURG, COGNAC, MARBLE, PEBBLE, CARBON, GOLD, FUR, WALNUT = 1, 2, 3, 4, 5, 6, 7, 8, 9
P = {
    "burg": [(0, 0), (1000, 0), (1000, 120), (790, 118), (740, 98), (690, 88), (655, 98), (600, 145), (565, 112),
             (530, 95), (450, 84), (350, 88), (268, 98), (230, 152), (160, 118), (110, 100), (60, 106), (15, 125),
             (0, 125)],
    "cog_l": [(0, 125), (15, 125), (60, 106), (110, 100), (160, 118), (230, 152), (285, 195), (322, 245), (345, 295),
              (362, 340), (372, 372), (300, 400), (265, 410), (230, 370), (160, 330), (105, 312), (75, 340), (0, 340)],
    "cog_r": [(600, 147), (655, 98), (700, 88), (790, 118), (1000, 118), (1000, 345), (745, 330), (700, 300),
              (670, 285), (655, 262), (640, 240), (625, 205), (605, 170)],
    "mar_l": [(75, 340), (105, 312), (160, 330), (230, 370), (265, 410), (265, 470), (240, 530), (205, 555),
              (160, 540), (110, 480), (80, 420)],
    "mar_ear": [(585, 185), (612, 168), (660, 163), (715, 172), (745, 178), (700, 192), (680, 203), (668, 228),
                (660, 270), (642, 248), (630, 215), (608, 195)],
    "mar_r": [(540, 410), (575, 370), (610, 348), (660, 322), (700, 300), (745, 330), (752, 400), (738, 450),
              (690, 500), (640, 535), (600, 545), (560, 530), (548, 470)],
    "mar_eye": [(415, 335), (440, 322), (500, 318), (560, 316), (595, 318), (580, 330), (555, 335), (540, 350),
                (530, 368), (505, 358), (480, 350), (440, 340)],
    "chin": [(205, 555), (240, 530), (262, 600), (300, 650), (380, 680), (450, 680), (520, 650), (548, 600),
             (560, 530), (600, 545), (580, 620), (530, 680), (450, 702), (330, 702), (250, 650)],
    "nose": [(310, 455), (340, 440), (420, 440), (465, 455), (475, 470), (445, 490), (420, 505), (400, 525),
             (370, 510), (330, 490), (312, 475)],
    "fur": [(800, 262), (860, 262), (930, 290), (980, 345), (1000, 420), (990, 500), (950, 570), (900, 610),
            (830, 640), (740, 650), (660, 640), (610, 600), (605, 560), (640, 520), (700, 480), (745, 420),
            (760, 360), (790, 300)],
    "walnut": [(852, 304), (965, 375), (800, 615), (680, 600)],
}
LINES = [  # extra gold piping: the mouth and the lower-lip seam
    [(400, 525), (400, 562)],
    [(355, 590), (380, 572), (400, 562), (420, 572), (447, 590)],
    [(300, 612), (350, 640), (400, 652), (455, 640), (515, 610)],
]


def poly(name):
    m = np.zeros((GH * S, GW * S), np.uint8)
    cv2.fillPoly(m, [(np.array(P[name], np.float32) * S).astype(np.int32)], 1)
    return m > 0


# head outline: the reference silhouette (grabcut, saved as silhouette.png) minus the fur piece
sil = cv2.imread(OUT + "/silhouette.png", 0)
x0, y0, x1, y1 = 257, 167, 1585, 1108
sil = cv2.resize(sil[y0:y1, x0:x1], (GW * S, GH * S), interpolation=cv2.INTER_NEAREST)
_ff = sil.copy(); _m = np.zeros((sil.shape[0] + 2, sil.shape[1] + 2), np.uint8)
cv2.floodFill(_ff, _m, (0, 0), 255)
sil = (sil > 0) | (_ff == 0)  # fill holes (the dark nose was cut out as background)
fur = poly("fur") | (sil & (np.indices(sil.shape)[1] > 760 * S) & (np.indices(sil.shape)[0] > 250 * S) & ~poly("cog_r"))
head = sil & ~fur
lab = np.zeros(sil.shape, np.uint8)
lab[head] = SUEDE
for n, k in [("burg", BURG), ("cog_l", COGNAC), ("cog_r", COGNAC), ("mar_l", MARBLE), ("mar_ear", MARBLE),
             ("mar_r", MARBLE), ("mar_eye", MARBLE), ("chin", PEBBLE)]:
    lab[head & poly(n)] = k
muz = np.zeros(sil.shape, np.uint8)
cv2.ellipse(muz, (402 * S, 515 * S), (142 * S, 148 * S), 0, 0, 360, 1, -1)
lab[head & (muz > 0)] = PEBBLE
lab[head & poly("nose")] = CARBON
lab[fur] = FUR
lab[fur & poly("walnut")] = WALNUT

# piece ids for cushions: connected components per label (muzzle and chin are one piece by colour, split by the ring)
pieces = np.zeros(sil.shape, np.int32)
nid = 0
for k in range(1, 10):
    n, cc = cv2.connectedComponents(np.uint8(lab == k), connectivity=4)
    for i in range(1, n):
        nid += 1
        pieces[cc == i] = nid
ring = np.zeros(sil.shape, np.uint8)
cv2.ellipse(ring, (402 * S, 515 * S), (142 * S, 148 * S), 0, 0, 360, 1, 3 * S)

px = WIDTH_M / (GW * S)  # metres per pixel
# borders between pieces -> gold piping (head only)
edge = np.zeros(sil.shape, bool)
edge[:, 1:] |= pieces[:, 1:] != pieces[:, :-1]
edge[1:, :] |= pieces[1:, :] != pieces[:-1, :]
edge &= head
edge |= (ring > 0) & head
for L in LINES:
    m = np.zeros(sil.shape, np.uint8)
    cv2.polylines(m, [(np.array(L, np.float32) * S).astype(np.int32)], False, 1, 2 * S)
    edge |= (m > 0) & head
pipe = cv2.dilate(np.uint8(edge), np.ones((3 * S, 3 * S), np.uint8)) > 0
pipe &= head & ~(lab == CARBON)

# height: a backing board under the head (rounded rim), a cushion per piece, the muzzle domed, piping as a tube
dist_out = cv2.distanceTransform(np.uint8(head), cv2.DIST_L2, 5) * px
board = 0.035 * np.clip(dist_out / 0.03, 0, 1) ** 0.5
h = np.zeros(sil.shape, np.float32)
h[head] = board[head]
cut = np.uint8(~edge & head)
d_piece = cv2.distanceTransform(cut, cv2.DIST_L2, 5) * px
puff = {SUEDE: 0.016, BURG: 0.022, COGNAC: 0.020, MARBLE: 0.004, PEBBLE: 0.018, CARBON: 0.010}
for k, a in puff.items():
    m = (lab == k) & head
    h[m] += a * (1 - np.exp(-d_piece[m] / (0.006 if k == MARBLE else 0.035)))
# muzzle dome: extra height toward its centre
yy, xx = np.indices(sil.shape)
r = np.sqrt(((xx - 402 * S) / (142 * S)) ** 2 + ((yy - 515 * S) / (148 * S)) ** 2)
dome = (muz > 0) & head
h[dome] += 0.035 * np.clip(1 - r[dome] ** 2, 0, 1) ** 0.7
# nose sits proud of the muzzle
nose = lab == CARBON
h[nose] += 0.018
# piping tube: 7 mm round on top of the local surface (taken from a small max filter so it rides the seam)
hmax = cv2.dilate(h, np.ones((5 * S, 5 * S), np.uint8))
dp = cv2.distanceTransform(np.uint8(~pipe), cv2.DIST_L2, 5)
tube = cv2.distanceTransform(np.uint8(pipe), cv2.DIST_L2, 5) * px
h[pipe] = np.minimum(hmax[pipe], h[pipe] + 0.03) + np.sqrt(np.clip(0.0045 ** 2 - (0.0045 - tube[pipe]) ** 2, 0, None))
lab[pipe] = GOLD
# fur: a soft pad the hair grows from; walnut slab: a flat 3 cm board with a bevel
dfur = cv2.distanceTransform(np.uint8(fur), cv2.DIST_L2, 5) * px
rngf = np.random.default_rng(7)
clumps = cv2.GaussianBlur(rngf.random(sil.shape).astype(np.float32), (0, 0), 6 * S)
clumps = (clumps - clumps.min()) / (clumps.max() - clumps.min() + 1e-6)
tufts = cv2.GaussianBlur(rngf.random(sil.shape).astype(np.float32), (0, 0), 1.5 * S)
tufts = (tufts - tufts.min()) / (tufts.max() - tufts.min() + 1e-6)
h[fur] = (0.035 + 0.03 * clumps[fur] + 0.008 * tufts[fur]) * np.clip(dfur[fur] / 0.05, 0, 1) ** 0.6
wal = lab == WALNUT
dw = cv2.distanceTransform(np.uint8(wal), cv2.DIST_L2, 5) * px
h[wal] = 0.045 + 0.012 * np.clip(dw[wal] / 0.012, 0, 1)

h = cv2.GaussianBlur(h, (0, 0), 0.8 * S)
lab_s = cv2.resize(lab, (GW, GH), interpolation=cv2.INTER_NEAREST)
h_s = cv2.resize(h, (GW, GH), interpolation=cv2.INTER_AREA)
cv2.imwrite(OUT + "/bear_label.png", lab_s)
np.save(OUT + "/bear_height.npy", h_s.astype(np.float32))
json.dump({"grid": [GW, GH], "width_m": WIDTH_M, "height_m": WIDTH_M * GH / GW,
           "labels": {"suede": SUEDE, "burgundy_leather": BURG, "cognac_leather": COGNAC, "marble": MARBLE,
                      "pebbled_leather": PEBBLE, "carbon": CARBON, "gold": GOLD, "fur": FUR, "walnut": WALNUT}},
          open(OUT + "/bear_maps.json", "w"), indent=1)
pal = {0: (45, 55, 70), SUEDE: (45, 85, 140), BURG: (60, 30, 110), COGNAC: (40, 100, 200), MARBLE: (225, 230, 235),
       PEBBLE: (30, 80, 170), CARBON: (15, 15, 15), GOLD: (60, 190, 230), FUR: (30, 40, 60), WALNUT: (40, 70, 110)}
vis = np.zeros((GH, GW, 3), np.uint8)
for k, c in pal.items():
    vis[lab_s == k] = c
hv = np.uint8(255 * h_s / max(h_s.max(), 1e-6))
cv2.imwrite(OUT + "/bear_maps_check.jpg", np.hstack([vis, cv2.cvtColor(hv, cv2.COLOR_GRAY2BGR)]))
print("max height m", float(h_s.max()), "head px", int(head.sum() / S / S))
