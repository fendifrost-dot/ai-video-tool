"""His cushion decorated in place on every 6550 take frame, $0: the 6547 Decorator with this camera's own
registered edit and its own fixed outline (where the edit differs from frame k0 by more than the threshold,
largest part, filled, grown).

usage: decorate_6550.py --shot S  (shot_dir with take_raw, k0, k1, pillow_registered)
Writes shot_dir/take_pillow, shot_dir/gate_6550.png and three check pictures.
"""
import cv2
import numpy as np

import _common
from decorate_and_matte import Decorator, bl


def fixed_outline(m, first, edit):
    x0, y0, x1, y1 = m["crop"]
    d = np.abs(edit.astype(np.int16) - first.astype(np.int16)).max(2)[y0:y1, x0:x1]
    g = (cv2.GaussianBlur((d > m["edit_threshold"]).astype(np.float32), (0, 0), 2) > 0.5).astype(np.uint8)
    g = cv2.morphologyEx(g, cv2.MORPH_CLOSE, np.ones((m["close_px"],) * 2, np.uint8))
    _n, lab, st, _ = cv2.connectedComponentsWithStats(g)
    g = (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
    cs, _ = cv2.findContours(g, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    g = cv2.dilate(cv2.drawContours(np.zeros_like(g), cs, -1, 1, -1), np.ones((m["grow_px"],) * 2, np.uint8))
    return bl(g.astype(np.float32), m["edge_blur"])


def main():
    shot, _ = _common.load(("rap_6550",))
    m = shot.method["decorate"]
    x0, y0, x1, y1 = m["crop"]
    k0, k1 = int(shot.free["k0"]), int(shot.free["k1"])
    d = shot.path("shot_dir")
    raw = d / "take_raw"
    out = _common.fresh_dir(d / "take_pillow")
    gate_png = _common.fresh(d / "gate_6550.png")
    first = cv2.imread(str(raw / ("k_%04d.png" % k0)))
    edit = cv2.imread(str(shot.path("pillow_registered")))
    gate = fixed_outline(m, first, edit)
    cv2.imwrite(str(gate_png), (gate * 255).astype(np.uint8))
    dec = Decorator(edit[y0:y1, x0:x1], gate, m["v_lo"], m["v_hi"])
    dec.apply(first[y0:y1, x0:x1].astype(np.float32), np.zeros((y1 - y0, x1 - x0), np.float32))
    outside = np.ones(first.shape[:2], bool)
    outside[y0:y1, x0:x1] = gate == 0
    changed = 0
    for k in range(k0, k1 + 1):
        fr = cv2.imread(str(raw / ("k_%04d.png" % k)))
        o, _w = dec.apply(fr[y0:y1, x0:x1].astype(np.float32), None)
        f2 = fr.copy()
        f2[y0:y1, x0:x1] = np.clip(o, 0, 255).round().astype(np.uint8)
        changed += int((f2[outside] != fr[outside]).sum())
        cv2.imwrite(str(out / ("f_%04d.png" % (k - k0 + 1))), f2, [cv2.IMWRITE_PNG_COMPRESSION, 1])
        if k in (k0, (k0 + k1) // 2, k1):
            cv2.imwrite(str(_common.fresh(d / ("dec_check_k%04d.jpg" % k))), cv2.resize(
                np.vstack([fr[y0 - 300:y1, x0:x1], f2[y0 - 300:y1, x0:x1]]), None, fx=0.5, fy=0.5), [1, 88])
    print("%d frames; pixels changed outside the cushion's fixed outline: %d" % (k1 - k0 + 1, changed))


if __name__ == "__main__":
    main()
