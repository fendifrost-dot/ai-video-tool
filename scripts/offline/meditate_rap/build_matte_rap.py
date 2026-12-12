"""The 6547 matte for one rap shot, $0 beyond the Beeble run.

Beeble's Alpha (native crop) blurred, the earring's matte patch put back at its tracked place, joined with the
pillow's fixed outline; below the foot row the locked shot's frame-1 matte. Frame n+1 = the locked shot's own
frame 1 (picture and matte), only so level_and_place.py can be fed it first.
usage: build_matte_rap.py --shot S  (shot_dir, k0, k1, pillow_static, earring_add, locked_take_dir,
       locked_alpha_dir, optional passes [default shot_dir/beeble/passes])
"""
import cv2
import numpy as np

import _common


def main():
    shot, _ = _common.load(("rap_6547",))
    m = shot.method["matte"]
    W, H = shot.method["frame"]
    X, Y, CW, CH = shot.method["beeble_crop"]
    R = m["earring_radius"]
    n = _common.frames(shot)
    d = shot.path("shot_dir", must_exist=False)
    passes = shot.path("passes") if "passes" in shot.free else d / "beeble" / "passes"
    out = _common.fresh_dir(d / "alpha_pillow")
    _common.fresh(d / "earring_track.npy")
    locked_take = shot.path("locked_take_dir") / "f_0001.png"
    locked_alpha = shot.path("locked_alpha_dir") / "f_0001.png"
    st = cv2.imread(str(shot.path("pillow_static")), 0)
    add = cv2.imread(str(shot.path("earring_add")), 0)
    lock = cv2.imread(str(locked_alpha), 0).astype(np.float32)
    wl = np.clip((np.arange(H, dtype=np.float32)[:, None] - m["foot_row"]) / m["foot_ramp"], 0, 1)
    t1 = cv2.imread(str(locked_take))
    ex, ey = m["earring_at"]
    tpl = t1[ey - R:ey + R, ex - R:ex + R]

    def find(fr, pos, wn):
        x0, y0 = pos
        reg = fr[y0 - R - wn:y0 + R + wn, x0 - R - wn:x0 + R + wn]
        _, mx, _, ml = cv2.minMaxLoc(cv2.matchTemplate(reg, tpl, cv2.TM_CCOEFF_NORMED))
        return (x0 - wn + ml[0], y0 - wn + ml[1]), mx

    p, track = (ex, ey), []
    for j in range(1, n + 1):
        fr = cv2.imread(str(d / "take_pillow" / ("f_%04d.png" % j)))
        p, sc = find(fr, p, m["search_first"] if j == 1 else m["search"])
        track.append((p[0], p[1], sc))
        b = cv2.GaussianBlur(cv2.imread(str(passes / "Alpha" / ("Alpha_%06d.png" % j)), 0), (0, 0), m["blur"])
        full = np.zeros((H, W), np.uint8)
        full[Y:Y + CH, X:X + CW] = b
        x, y = p
        if sc >= m["earring_min_score"]:
            full[y - R:y + R, x - R:x + R] = np.maximum(full[y - R:y + R, x - R:x + R], add)
        a = np.maximum(full, st).astype(np.float32)
        a = a * (1 - wl) + lock * wl
        cv2.imwrite(str(out / ("f_%04d.png" % j)), np.clip(a, 0, 255).round().astype(np.uint8),
                    [cv2.IMWRITE_PNG_COMPRESSION, 1])
    tr = np.array(track)
    np.save(d / "earring_track.npy", tr)
    step = max(np.abs(np.diff(tr[:, 0])).max(), np.abs(np.diff(tr[:, 1])).max()) if n > 1 else 0
    print("matte: %d frames built; earring track score min %.3f median %.3f (patch added on %d frames); x %d to %d, "
          "y %d to %d; largest step %d px" % (n, tr[:, 2].min(), np.median(tr[:, 2]),
          int((tr[:, 2] >= m["earring_min_score"]).sum()), tr[:, 0].min(), tr[:, 0].max(), tr[:, 1].min(),
          tr[:, 1].max(), step))
    _common.link(locked_alpha, out / ("f_%04d.png" % (n + 1)))
    _common.link(locked_take, d / "take_pillow" / ("f_%04d.png" % (n + 1)))


if __name__ == "__main__":
    main()
