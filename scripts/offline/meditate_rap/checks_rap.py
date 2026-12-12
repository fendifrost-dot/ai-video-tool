"""Rap checks, $0: lips against the take on 2x head crops, face sheet from the same crops.

The crops are the 6547 framing. face_check runs only when face_refs is given (the standing rule of 7 Dec 2026:
no face sheet is posted for his real footage). usage: checks_rap.py --shot S
"""
import csv

import numpy as np

import _common


def column(path, key):
    with open(path) as handle:
        rows = list(csv.DictReader(handle))
    return np.array([float(x[key]) if x.get(key) not in (None, "", "nan") else np.nan for x in rows])


def lip_line(tag, comp_csv, take_csv, nf):
    a, b, fw = column(take_csv, "gap"), column(comp_csv, "gap"), column(comp_csv, "face_w")
    n = min(len(a), len(b), nf)
    text = ("LIPS %s (2x head crops, %d frames): face found on %d (comp) and %d (take); face width in the scan %.0f px; "
            "gap range take %.3f-%.3f, comp %.3f-%.3f; " % (tag, n, (~np.isnan(b[:n])).sum(), (~np.isnan(a[:n])).sum(),
            np.nanmedian(fw), np.nanmin(a[:n]), np.nanmax(a[:n]), np.nanmin(b[:n]), np.nanmax(b[:n])))
    for lag in (-1, 0, 1):
        x = a[max(0, lag):n + min(0, lag)]
        y = b[max(0, -lag):n - max(0, lag)]
        m = ~(np.isnan(x) | np.isnan(y))
        text += "lag %+d: %.3f  " % (lag, np.corrcoef(x[m], y[m])[0, 1])
    return text


def main():
    shot, _ = _common.load(("rap_6547",))
    m = shot.method["checks"]
    n = _common.frames(shot)
    d = shot.path("shot_dir")
    tag = shot.free["shot_tag"]
    ff = _common.settings.ffmpeg()
    comp, take = d / "head2x_d1.mp4", d / "head2x_take.mp4"
    for out, src, crop in ((comp, d / f"{tag}_terrace_d1.mp4", m["crop_comp"]),
                           (take, d / "take_ref.mp4", m["crop_take"])):
        _common.run([ff, "-n", "-v", "error", "-i", src, "-vf", f"crop={crop},scale=1520:1600:flags=lanczos",
                     "-c:v", "libx264", "-crf", 12, "-pix_fmt", "yuv420p", _common.fresh(out)])
    env = _common.models_env(shot)
    csvs = d / "mouth_head2x_d1.csv", d / "mouth_head2x_take.csv"
    for video, out in zip((comp, take), csvs):
        _common.python(_common.EDIT / "mouth_scan.py", video, _common.fresh(out), 24, env=env,
                       log=d / "log" / "mouth_head2x.log")
    print(lip_line(tag, csvs[0], csvs[1], n))
    if "face_refs" in shot.free:
        faces = [x for f in shot.free["face_refs"] for x in ("--face", shot.work / f)]
        _common.python(_common.EDIT / "face_check.py", "--generated", comp, "--reference", take, *faces, "--out",
                       _common.fresh(d / "face_sheet_head2x_d1.jpg"), "--seconds",
                       shot.free["face_sheet_seconds"], "--zoom", 1.6, env=env)


if __name__ == "__main__":
    main()
