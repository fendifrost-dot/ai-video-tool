"""His matte for a 6550 shot, $0: Beeble's Alpha (native crop) blurred, joined with the cushion's fixed outline.

No earring patch (6547's is placed by 6547's template). usage: build_matte_6550.py --shot S
(shot_dir, k0, k1, optional passes; shot_dir/gate_6550.png from decorate_6550.py)
"""
import cv2
import numpy as np

import _common


def main():
    shot, _ = _common.load(("rap_6550",))
    m = shot.method["matte"]
    W, H = shot.method["frame"]
    X, Y, CW, CH = shot.method["beeble_crop"]
    gx0, gy0, gx1, gy1 = m["gate_box"]
    n = _common.frames(shot)
    d = shot.path("shot_dir")
    passes = shot.path("passes") if "passes" in shot.free else d / "beeble" / "passes"
    out = _common.fresh_dir(d / "alpha_pillow")
    st = np.zeros((H, W), np.uint8)
    st[gy0:gy1, gx0:gx1] = cv2.imread(str(d / "gate_6550.png"), 0)
    prev, steps = None, []
    for j in range(1, n + 1):
        b = cv2.GaussianBlur(cv2.imread(str(passes / "Alpha" / ("Alpha_%06d.png" % j)), 0), (0, 0), m["blur"])
        full = np.zeros((H, W), np.uint8)
        full[Y:Y + CH, X:X + CW] = b
        a = np.maximum(full, st)
        cv2.imwrite(str(out / ("f_%04d.png" % j)), a, [cv2.IMWRITE_PNG_COMPRESSION, 1])
        if prev is not None:
            steps.append(np.abs(a.astype(np.int16) - prev).mean())
        prev = a.astype(np.int16)
    print("matte: %d frames; mean change frame to frame %.3f, max %.3f levels"
          % (n, np.mean(steps or [0]), np.max(steps or [0])))


if __name__ == "__main__":
    main()
