"""A2 on camera 6550 (7 Dec 2026): the look A1 gave him (relight to the plate + grade, A1s static_fg_d1) read off as a
3D colour table from A1's own frames: his placed take pixels (placed4k/static_fg) -> the same pixels relit and graded
(static_fg_d1), where his matte is solid. Applied to the 6550 take it gives him A1's colour and level across the cut.
It is one number per colour (no spatial light): the 6550 take gets its own edge light afterwards.
usage: fit_look_lut.py <A1 shot dir> <out.npy>     (33^3 table, 16-bit in, 16-bit out)"""
import sys, cv2, numpy as np
D, out = sys.argv[1], sys.argv[2]; N = 33; S = np.zeros((N, N, N, 3)); C = np.zeros((N, N, N))
for i in range(1, 39, 2):
    a = cv2.imread(f"{D}/placed4k/static_fg/f_{i:04d}.png", cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
    b = cv2.imread(f"{D}/static_fg_d1/f_{i:04d}.png", cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
    m = (cv2.erode((a[..., 3] > 0.99).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) & (b[..., 3] > 0.99)
    x = a[..., :3][m]; y = b[..., :3][m]; idx = np.clip(np.round(x * (N - 1)).astype(int), 0, N - 1)
    np.add.at(S, (idx[:, 0], idx[:, 1], idx[:, 2]), y); np.add.at(C, (idx[:, 0], idx[:, 1], idx[:, 2]), 1)
print("pixels used:", int(C.sum()), "cells filled:", int((C > 0).sum()), "of", N ** 3)
# empty cells: the OFFSET (graded - input) of filled cells carried outward (weighted blur in the table); a gain blew up
# where a channel is near 0 (his teal robe has R ~ 0: first try turned it red, 7 Dec)
g = np.stack(np.meshgrid(*[np.linspace(0, 1, N)] * 3, indexing="ij"), -1)
mean = np.where(C[..., None] > 0, S / np.maximum(C, 1)[..., None], 0); off = np.where(C[..., None] > 0, mean - g, 0)
from scipy.ndimage import gaussian_filter
w = C.astype(np.float64) ** 0.5; num = np.stack([gaussian_filter(off[..., k] * w, 1.5) for k in range(3)], -1); den = gaussian_filter(w, 1.5)[..., None]
O = num / np.maximum(den, 1e-6); og = (S.sum((0, 1, 2)) - (g * C[..., None]).sum((0, 1, 2))) / C.sum()
k = np.clip(den / 1e-2, 0, 1); G = O * k + og * (1 - k); gl = og
L = np.clip(g + G, 0, 1).astype(np.float32); np.save(out, L)
print("mean offset B,G,R %.4f %.4f %.4f" % tuple(gl))
