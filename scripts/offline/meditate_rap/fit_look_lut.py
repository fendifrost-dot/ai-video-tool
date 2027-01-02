"""The look a 6547 shot gave him (relight + grade) read off as a 3D colour table from its own frames, $0.

usage: fit_look_lut.py --shot S  (look_source_dir with placed4k/static_fg and static_fg_d1, look_lut)
"""
import cv2
import numpy as np
from scipy.ndimage import gaussian_filter

import _common


def main():
    shot, _ = _common.load(("rap_6550",))
    m = shot.method["lut_fit"]
    d, out, N = shot.path("look_source_dir"), shot.out("look_lut"), m["size"]
    S = np.zeros((N, N, N, 3))
    C = np.zeros((N, N, N))
    for i in range(*m["frames"]):
        a = cv2.imread(str(d / "placed4k" / "static_fg" / f"f_{i:04d}.png"), cv2.IMREAD_UNCHANGED)
        b = cv2.imread(str(d / "static_fg_d1" / f"f_{i:04d}.png"), cv2.IMREAD_UNCHANGED)
        a, b = a.astype(np.float32) / 65535, b.astype(np.float32) / 65535
        mask = (cv2.erode((a[..., 3] > 0.99).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) & (b[..., 3] > 0.99)
        x, y = a[..., :3][mask], b[..., :3][mask]
        idx = np.clip(np.round(x * (N - 1)).astype(int), 0, N - 1)
        np.add.at(S, (idx[:, 0], idx[:, 1], idx[:, 2]), y)
        np.add.at(C, (idx[:, 0], idx[:, 1], idx[:, 2]), 1)
    print("pixels used:", int(C.sum()), "cells filled:", int((C > 0).sum()), "of", N ** 3)
    # empty cells take the OFFSET of filled cells carried outward (a gain blew up where a channel is near 0)
    g = np.stack(np.meshgrid(*[np.linspace(0, 1, N)] * 3, indexing="ij"), -1)
    mean = np.where(C[..., None] > 0, S / np.maximum(C, 1)[..., None], 0)
    off = np.where(C[..., None] > 0, mean - g, 0)
    w = C.astype(np.float64) ** 0.5
    sig = m["spread_sigma"]
    num = np.stack([gaussian_filter(off[..., k] * w, sig) for k in range(3)], -1)
    den = gaussian_filter(w, sig)[..., None]
    O = num / np.maximum(den, 1e-6)
    og = (S.sum((0, 1, 2)) - (g * C[..., None]).sum((0, 1, 2))) / C.sum()
    k = np.clip(den / m["confidence"], 0, 1)
    with open(out, "wb") as handle:
        np.save(handle, np.clip(g + O * k + og * (1 - k), 0, 1).astype(np.float32))
    print("mean offset B,G,R %.4f %.4f %.4f" % tuple(og))


if __name__ == "__main__":
    main()
