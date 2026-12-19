"""After a shot's chain: strip and dense crop for the look, frame-step numbers, and the AVT preview copy, $0.

Calls scripts/render/preview/make_preview.py. Writes the asset row to look_dir/row.json; it files nothing.
usage: post_prep.py --shot S  (shot_dir, shot_tag, look_dir, previews_dir, song_frames "a-b", label, plate_id,
       avt_user, avt_project)
"""
import glob
import json
import shutil
import subprocess
import sys

import cv2
import numpy as np

import _common


def frame_steps(folder):
    prev, out = None, []
    for f in sorted(glob.glob(str(folder / "f_*.png"))):
        g = cv2.cvtColor(cv2.imread(f), cv2.COLOR_BGR2GRAY).astype(np.float32)
        if prev is not None:
            out.append(np.abs(g - prev).mean())
        prev = g
    return np.array(out)


def main():
    shot, _ = _common.load()
    d = shot.path("shot_dir")
    tag = shot.free["shot_tag"]
    look = _common.fresh_dir(shot.out("look_dir"))
    ff = _common.settings.ffmpeg()
    video = d / f"{tag}_graded_d1_song_720.mp4"
    n = len(glob.glob(str(d / "graded_d1" / "f_*.png")))
    _common.run([ff, "-v", "error", "-n", "-i", video, "-vf",
                 f"select='not(mod(n,{(n + 6) // 7}))',scale=360:-1,tile=7x1", "-frames:v", 1, look / "strip.jpg"])
    _common.run([ff, "-v", "error", "-n", "-i", video, "-vf",
                 "crop=560:640:80:480,select='not(mod(n,4))',scale=280:-1,tile=9x3", "-frames:v", 1, "-q:v", 3,
                 look / "dense.jpg"])
    if (d / "face_sheet_head2x_d1.jpg").is_file():
        shutil.copyfile(d / "face_sheet_head2x_d1.jpg", look / "face.jpg")
    steps = frame_steps(d / "graded_d1")
    rep = json.loads((d / "graded_d1_report.json").read_text())
    print(tag, n, "frames; frame-to-frame step mean %.2f median %.2f max %.2f at %d"
          % (steps.mean(), np.median(steps), steps.max(), steps.argmax() + 2),
          "| face", rep["samples"][0]["face_rgb"], "sky", rep["samples"][0]["sky_rgb"], "face_luma", rep["face_luma"])
    previews = shot.path("previews_dir", must_exist=False)
    previews.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(
        [sys.executable, "-I", str(_common.REPO / "scripts/render/preview/make_preview.py"), str(video.resolve()),
         "--section", f"rap_{tag.lower()}", "--version", str(shot.free.get("version", 1)), "--song-frames",
         shot.free["song_frames"], "--label", shot.free["label"], "--built-from",
         f"take=IMG_{shot.method['camera']}", "--built-from", f"plate={shot.free['plate_id']}", "--built-from",
         "grade=perfmatch_d1", "--built-from", "size=preview", "--user", shot.free["avt_user"], "--project",
         shot.free["avt_project"], "--out-dir", str(previews)],
        cwd=_common.REPO, check=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True).stdout
    j = json.loads(result[result.index("{"):])
    meta = {**j["row"]["metadata_json"], "sha256": j["sha256"], "file_size_bytes": j["bytes"]}
    row = [{"user_id": shot.free["avt_user"], "project_id": shot.free["avt_project"], "asset_type": "other",
            "source_tool": "manual", "shot_id": None, "approval_status": "pending",
            "file_url": j["row"]["file_url"], "version_number": 1, "notes": j["row"]["notes"], "metadata_json": meta}]
    (look / "row.json").write_text(json.dumps(row, indent=1))
    print(j["frames"], j["sha256"], "->", look / "row.json")


if __name__ == "__main__":
    main()
