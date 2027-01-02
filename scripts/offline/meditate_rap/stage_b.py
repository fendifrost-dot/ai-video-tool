"""Rap stage B, $0: matte -> prepared frames -> placed (locked frame 1 fed first) -> relight -> grade.

Calls scripts/edit/blender (prep_performer, level_and_place). Relight and grade are the ports in
../meditate_plate (relight_plate.py, apply_grade_placed.py).
Nothing is deleted: a shot folder that already holds these outputs is refused.
usage: stage_b.py --shot S
"""
import json
import os

import cv2
import numpy as np

import _common


def shift_back(folder, n):
    """Drop the fed-first reference frame: f_(i) -> f_(i-1). Only on frames this run just wrote."""
    os.remove(folder / "f_0001.png")
    for i in range(2, n + 3):
        os.rename(folder / ("f_%04d.png" % i), folder / ("f_%04d.png" % (i - 1)))


def relight_and_grade(shot, static, d, first, last):
    """The two ported plate steps, each run from a shot file written here: locked rap values + this shot's paths."""
    m = shot.method
    passes = shot.path("passes") if "passes" in shot.free else d / "beeble" / "passes"
    H_npy = str(shot.path("take_to_placed_h").resolve())
    steps = (
        ("relight_plate", "rel", dict(model_npz=str(shot.path("relight_model").resolve()), passes_dir=str(passes.resolve()),
                                      take_dir=str(d / "take_pillow"), placed_dir=str(static), take_to_placed_H=H_npy,
                                      fold_dump=str(shot.path("fold_dump").resolve()), out_dir=str(d / "rel"), **m["relight"])),
        ("apply_grade_placed", "static_fg_d1", dict(ratio_dir=str(d / "rel"), placed_dir=str(static), take_to_placed_H=H_npy,
                                                    out_dir=str(d / "static_fg_d1"), no_light=False, **m["grade"])),
    )
    (d / "log").mkdir(parents=True, exist_ok=True)
    for name, out, free in steps:
        free.update(first=first, last=last)
        shot_file = d / "log" / (name + ".shot.json")
        shot_file.write_text(json.dumps({"method": name, "free_settings": free}, indent=1))
        _common.python(_common.PLATE / (name + ".py"), "--shot", shot_file, log=d / "log" / (out + ".log"))
        print("RELIT" if name == "relight_plate" else "GRADE DONE")


def main():
    shot, args = _common.load(("rap_6547",))
    m = shot.method
    n = _common.frames(shot)
    d = shot.path("shot_dir").resolve()
    for name in ("perf4k", "perf4k_ref", "placed4k", "rel", "static_fg_d1"):
        _common.fresh(d / name)
    _common.stage(args, "build_matte_rap")
    W, H = m["frame"]
    _common.python(_common.EDIT_BLENDER / "prep_performer.py", d / "take_pillow" / "f_%04d.png",
                   d / "alpha_pillow" / "f_%04d.png", d / "perf4k", "--roll", 0, "--scale", 1,
                   "--size", f"{W}x{H}")
    ref = _common.fresh_dir(d / "perf4k_ref")
    _common.link(d / "perf4k" / ("p_%04d.png" % (n + 1)), ref / "p_0001.png")
    for i in range(1, n + 2):
        _common.link(d / "perf4k" / ("p_%04d.png" % i), ref / ("p_%04d.png" % (i + 1)))
    p = m["place"]
    _common.python(_common.EDIT_BLENDER / "level_and_place.py", ref, shot.path("vps_solved"), d / "placed4k",
                   "--plate", p["plate"], "--depth", p["depth"], "--x", p["x"], "--lens-height", p["lens_height"],
                   "--src", f"{W}x{H}")
    static = d / "placed4k" / "static_fg"
    shift_back(static, n)
    pj = d / "placed4k" / "placement.json"
    P = json.loads(pj.read_text())
    P["feet_row_per_frame"] = P["feet_row_per_frame"][1:]
    P["depth_m_per_frame"] = P["depth_m_per_frame"][1:]
    P["_rap"] = "placed with the locked shot's frame 1 (here frame n+1) as the reference frame"
    pj.write_text(json.dumps(P, indent=1))
    locked = shot.path("locked_placed_dir")
    Q = json.loads((locked / "placement.json").read_text())
    fr = P["feet_row_per_frame"]
    print("scale %.7f locked %.7f; feet row frames 1-%d: %.2f to %.2f; locked %.2f"
          % (P["scale"], Q["scale"], n, min(fr[:n]), max(fr[:n]), Q["feet_row_per_frame"][0]))
    a = cv2.imread(str(static / ("f_%04d.png" % (n + 1))), cv2.IMREAD_UNCHANGED).astype(np.int32)
    b = cv2.imread(str(locked / "static_fg" / "f_0001.png"), cv2.IMREAD_UNCHANGED).astype(np.int32)
    print("placed frame %d vs the locked shot frame 1: max difference %d of 65535" % (n + 1, np.abs(a - b).max()))
    relight_and_grade(shot, static, d, 1, n)
    print("GRADED")


if __name__ == "__main__":
    main()
