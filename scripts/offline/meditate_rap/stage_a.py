"""Rap stage A, $0: take frames k0..k1 -> decorated pillow -> the Beeble upload file(s).

usage: stage_a.py --shot S  (shot_dir, take, k0, k1, plus what decorate_rap.py needs)
"""
import glob
import os

import _common


def parts(n, size, min_tail):
    """[(first, last)] shot frame numbers of each upload part."""
    out, a = [], 1
    while a <= n:
        b = min(a + size - 1, n)
        if n - b < min_tail:
            b = n
        out.append((a, b))
        a = b + 1
    return out


def main():
    shot, args = _common.load(("rap_6547",))
    m = shot.method["upload"]
    X, Y, CW, CH = shot.method["beeble_crop"]
    k0, k1 = int(shot.free["k0"]), int(shot.free["k1"])
    n = _common.frames(shot)
    d = shot.path("shot_dir", must_exist=False)
    ff = _common.settings.ffmpeg()
    raw = _common.fresh_dir(d / "take_raw")
    (d / "beeble").mkdir(exist_ok=True)
    _common.run([ff, "-v", "error", "-n", "-i", shot.path("take"), "-vf", rf"select='between(n\,{k0}\,{k1})'",
                 "-fps_mode", "passthrough", "-start_number", k0, raw / "k_%04d.png"])
    print("take frames:", len(glob.glob(str(raw / "k_*.png"))))
    _common.stage(args, "decorate_rap")
    for a, b in parts(n, m["part_frames"], m["min_tail_frames"]):
        out = _common.fresh(d / "beeble" / (f"take_{shot.method['camera']}_k{k0 + a - 1:04d}_{k0 + b - 1:04d}"
                                           f"_native_crop_crf{m['crf']}.mp4"))
        _common.run([ff, "-v", "error", "-n", "-framerate", shot.method["fps"], "-start_number", a, "-i",
                     d / "take_pillow" / "f_%04d.png", "-frames:v", b - a + 1, "-vf", f"crop={CW}:{CH}:{X}:{Y}",
                     "-c:v", "libx264", "-preset", "slow", "-crf", m["crf"], "-pix_fmt", "yuv420p",
                     "-color_primaries", "bt709", "-color_trc", "bt709", out])
        print(f"{out} {os.stat(out).st_size} bytes, frames {a}-{b}")


if __name__ == "__main__":
    main()
