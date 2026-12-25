"""A title card (RGBA 720x1280 sequence) laid over a shot's graded frames, straight alpha, $0.

usage: title_over.py --shot S  (shot_dir with graded_d1, k0, k1, card_dir)
"""
import cv2
import numpy as np

import _common


def over(picture, card):
    a = card[..., 3:4] / 255.0
    return np.clip(card[..., :3] * a + picture * (1 - a) + 0.5, 0, 255).astype(np.uint8)


def main():
    shot, _ = _common.load(("rap_6550",))
    n = _common.frames(shot)
    d, cards = shot.path("shot_dir"), shot.path("card_dir")
    out = _common.fresh_dir(d / "graded_titled_d1")
    for j in range(1, n + 1):
        g = cv2.imread(str(d / "graded_d1" / ("f_%04d.png" % j))).astype(np.float32)
        c = cv2.imread(str(cards / ("c_%04d.png" % j)), cv2.IMREAD_UNCHANGED).astype(np.float32)
        cv2.imwrite(str(out / ("f_%04d.png" % j)), over(g, c), [cv2.IMWRITE_PNG_COMPRESSION, 3])
    print("title over %d frames" % n)


if __name__ == "__main__":
    main()
