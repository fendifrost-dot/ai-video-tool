"""His cushion decorated on take frames k0..k1 exactly as on the locked shot, $0.

The Decorator takes its reference from the first frame it sees: the locked shot's first frame with his matte
is fed first (output discarded), then check frames are compared with the locked shot's own decorated frames.
usage: decorate_rap.py --shot S  (shot_dir, k0, k1, pillow_static, pillow_decorated, ref_take_video,
       ref_alpha_video, optional check_raw_dir + locked_take_dir for the check)
"""
import cv2
import numpy as np

import _common
from decorate_and_matte import Decorator, outline, read_video


def main():
    shot, _ = _common.load(("rap_6547",))
    m = shot.method["decorate"]
    W, H = shot.method["frame"]
    x0, y0, x1, y1 = m["crop"]
    k0, k1 = int(shot.free["k0"]), int(shot.free["k1"])
    d = shot.path("shot_dir", must_exist=False)
    raw = d / "take_raw"
    out = _common.fresh_dir(d / "take_pillow")
    gate = outline(shot.path("pillow_static"))[0][y0:y1, x0:x1]
    dec = Decorator(cv2.imread(str(shot.path("pillow_decorated"))), gate, m["v_lo"], m["v_hi"])
    t1 = next(read_video(shot.path("ref_take_video"), W, H))
    a1 = next(read_video(shot.path("ref_alpha_video"), W, H, True))
    dec.apply(t1[y0:y1, x0:x1].astype(np.float32), a1[y0:y1, x0:x1].astype(np.float32) / 255)
    outside = np.ones((H, W), bool)
    outside[y0:y1, x0:x1] = gate == 0

    def one(path):
        fr = cv2.imread(str(path))
        o, _w = dec.apply(fr[y0:y1, x0:x1].astype(np.float32), None)
        f2 = fr.copy()
        f2[y0:y1, x0:x1] = np.clip(o, 0, 255).round().astype(np.uint8)
        return fr, f2

    if "check_raw_dir" in shot.free:
        for k, f in m["check_frames"]:
            _fr, f2 = one(shot.path("check_raw_dir") / f"k_{k:04d}.png")
            ref = cv2.imread(str(shot.path("locked_take_dir") / f"f_{f:04d}.png")).astype(np.int16)
            diff = np.abs(f2.astype(np.int16) - ref)[y0:y1, x0:x1][gate > 0]
            print("CHECK frame %d decorated here vs take_pillow f_%04d, inside the pillow: mean %.2f, 99 %% %.0f, "
                  "max %d" % (k, f, diff.mean(), np.percentile(diff, 99), diff.max()))
    changed = 0
    for k in range(k0, k1 + 1):
        fr, f2 = one(raw / ("k_%04d.png" % k))
        changed += int((f2[outside] != fr[outside]).sum())
        cv2.imwrite(str(out / ("f_%04d.png" % (k - k0 + 1))), f2, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    print("%d frames written; pixels changed outside the pillow's fixed outline: %d" % (k1 - k0 + 1, changed))


if __name__ == "__main__":
    main()
