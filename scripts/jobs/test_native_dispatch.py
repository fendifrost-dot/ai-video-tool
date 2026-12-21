#!/usr/bin/env python3
"""Synthetic checks for the native job runners. No paid call and no real footage."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "scripts", "vfx"))

import native_dispatch as job  # noqa: E402
sys.path.insert(0, os.path.join(ROOT, "scripts", "vfx"))
from sync_effect_presets import catalog_rows, rows_to_insert  # noqa: E402


def frame(value: int, h: int = 16, w: int = 16) -> np.ndarray:
    return np.full((h, w, 3), value, np.uint8)


def raises(fn, text: str) -> None:
    try:
        fn()
    except SystemExit as exc:
        if text not in str(exc):
            raise SystemExit(f"expected {text!r} in {exc}")
        return
    raise SystemExit(f"expected a refusal containing {text!r}")


def main() -> None:
    flash, record = job.render_effect_frames({"effect": "flash_frame"}, [frame(10)])
    assert int(flash[0][0, 0, 0]) == 80
    assert record["audio"] == "copied"
    assert record["grain_passes"] == 0

    wrapped, _ = job.render_effect_frames(
        {"effect": "light_wrap", "params": {"side": "left", "color": [10, 20, 30]}},
        [frame(0)],
    )
    assert int(wrapped[0][0, 0, 0]) > 0

    raises(lambda: job.render_effect_frames({"effect": "light_wrap"}, [frame(0)]), "did not set side")
    raises(
        lambda: job.render_effect_frames(
            {"effect": "light_leak", "on_performer": True, "params": {"strength": 10}},
            [frame(0)],
        ),
        "performer",
    )
    raises(
        lambda: job.render_effect_frames(
            {"effect": "light_wrap", "subject": "fendi_performance", "params": {"side": "left", "color": [200, 10, 10]}},
            [frame(0)],
        ),
        "performer",
    )
    # A warm wrap the catalog uses as an example is allowed: the shot set it, and it is not blood.
    warm, _ = job.render_effect_frames(
        {"effect": "light_wrap", "subject": "fendi_performance", "params": {"side": "left", "color": [255, 180, 80]}},
        [frame(40, h=32, w=32)],
    )
    assert warm[0].shape == (32, 32, 3)
    raises(lambda: job.render_effect_frames({"effect": "flash_frame", "shift_audio": 0.2}, [frame(0)]), "song audio")
    raises(lambda: job.render_effect_frames({"effect": "flash_frame", "recipe": "vhs"}, [frame(0)]), "one effect")
    raises(lambda: job.render_effect_frames({"effect": "speed_ramp", "params": {"subject": "fendi_performance"}}, [frame(0)]), "b-roll")

    chain_frames, chain_record = job.render_effect_frames(
        {"chain": {"hand": [1, 2], "collar": [14, 4], "sag": 3}},
        [frame(5)],
    )
    assert chain_record["grain_passes"] == 0
    assert chain_frames[0].shape == (16, 16, 3)

    project = "00000000-0000-4000-8000-000000000001"
    asset = "11111111-1111-4111-8111-111111111111"
    settings = {
        "shot_list": {"slots": [
            {"slot": "a", "length_frames": 12, "subject": "fendi_performance", "locked": True, "timelineIn": 1.5, "timelineOut": 2.0, "timelineInFrame": 36, "timelineOutFrame": 48},
            {"slot": "b", "length_frames": 12, "subject": "no_fendi"},
        ]},
        "beat_grid": {"fps": 24, "beats": [{"frame": 0, "downbeat": True}, {"frame": 24, "downbeat": False}, {"frame": 48, "downbeat": True}]},
        "assets": {"a": {"asset_id": asset, "locked": True}, "b": {"asset_id": asset}},
        "transition": "whip_left",
    }
    document = job.build_cut(project, settings)
    locked = document["clips"][0]
    assert locked["locked"] is True
    assert locked["timelineIn"] == 1.5
    assert locked["timelineOutFrame"] == 48
    assert locked["speed"] == 1
    assert locked["transitionSeconds"] == 0
    assert locked["transition"] == "whip_left"
    assert document["clips"][1]["speed"] == 1
    assert document["audio"] == "untouched"
    assert document["cuts_shifted"] is False
    raises(lambda: job.build_cut(project, {**settings, "shift_cuts": True}), "cuts")
    raises(
        lambda: job.build_cut(project, {**settings, "transition": "film_burn"}),
        "performer",
    )

    encode = job.encode_video_args(16, 16, 24, "in.mp4", "out.mp4")
    assert "-c:a" in encode and "copy" in encode
    assert "-ss" not in encode and "atempo" not in " ".join(encode)
    mux = job.mux_audio_args("picture.mp4", "source.mp4", "done.mp4")
    assert "-ss" not in mux and "atempo" not in " ".join(mux)

    steps = job.lens_steps({"focal_mm": 85, "f_stop": 1.8, "subject_m": 2, "background_m": 6}, {"clip": "take.mp4"}, "out.mp4", "/tmp/work")
    lens = next(step for step in steps if step["tool"] == "lens_look")
    assert "--lens" in lens["argv"] and lens["argv"][lens["argv"].index("--lens") + 1] == "none"
    assert "--focal" in lens["argv"]
    assert "--start" not in lens["argv"] and "--duration" not in lens["argv"]
    assert not any(step["tool"] == "film_grain" for step in steps)
    raises(lambda: job.lens_steps({"lens": "portrait_85", "grain": {"strength": 1.7}}, {"clip": "take.mp4"}, "out.mp4", "/tmp/work"), "single last pass")
    grain_steps = job.lens_steps({"grade": {"mode": "bank", "strength": 0.4, "grain": "bank"}, "grain": {"strength": 1.7}}, {"clip": "take.mp4", "bank": "bank.json"}, "out.mp4", "/tmp/work")
    grade = next(step for step in grain_steps if step["tool"] == "grade")
    assert grade["argv"][grade["argv"].index("--grain") + 1] == "0"
    assert grain_steps[-1]["tool"] == "film_grain"
    assert "--strength" in grain_steps[-1]["argv"]
    guide = job.lens_steps({"shoot_guide": {"lens": "85"}}, {}, "out.mp4", "/tmp/work")
    assert guide[0]["tool"] == "shoot_guide" and guide[0]["pixels"] is False
    assert "--framing" not in guide[0]["argv"]

    realism = job.gate_argv("realism", {"clip": "clip.mp4"}, "out.json")
    assert realism is not None and "--judge" not in realism and "--confirm" not in realism
    assert job.gate_argv("hero", {"anchor": "a"}, "out.json") is None
    settled = job.settle_checks([
        {"name": "drift_1s", "pass": False, "detail": "scene redraw"},
        {"name": "soft_close_up", "pass": False, "detail": "soft"},
        {"name": "face_pixels", "pass": True, "detail": "0"},
    ])
    assert settled["pass"] is True
    assert {item["name"] for item in settled["noted"]} == {"drift_1s", "soft_close_up"}
    failed = job.settle_checks([
        {"name": "drift_1s", "pass": False, "detail": "noted"},
        {"name": "face_pixels", "pass": False, "detail": "diff 4"},
    ])
    assert failed["pass"] is False
    assert failed["checks"][0]["name"] == "face_pixels"
    probe = {"width": 1080, "height": 1920, "sar": "1:1", "fps": 24, "expected_fps": 24, "frame_count": 8, "expected_frames": 8, "audio_md5": "aa", "reference_audio_md5": "aa"}
    report = job.run_qc({"probe": probe}, {}, tempfile.mkdtemp())
    assert report["pass"] is True
    assert "drift_1s" not in {item["name"] for item in report["checks"]}
    raises(lambda: job.run_qc({"probe": probe, "reject_framing_drift": True}, {}, tempfile.mkdtemp()), "does not reject")

    rows = catalog_rows()
    assert any(row["slug"] == "light_wrap" and row["params_defaults"] == {} for row in rows)
    assert any(row["slug"] == "recipe_light_leak" for row in rows)
    assert rows_to_insert([row["slug"] for row in rows], rows) == []
    assert len(rows_to_insert([], rows)) == len(rows)
    # The example colour is a schema key, not a default the job would apply.
    wrap = next(row for row in rows if row["slug"] == "light_wrap")
    assert "color" in wrap["params_schema"]["properties"]
    assert wrap["params_defaults"] == {}

    if shutil.which("ffmpeg"):
        tmp = tempfile.mkdtemp()
        src = os.path.join(tmp, "in.mp4")
        dest = os.path.join(tmp, "out.mp4")
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=16x16:d=0.2", "-f", "lavfi", "-i", "sine=frequency=440:duration=0.2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", src],
            check=True,
        )
        ran = job.run_job({"kind": "vfx", "settings": {"effect": "flash_frame"}, "inputs": {"clip": src}, "out": dest}, tmp)
        assert os.path.exists(dest)
        assert ran["audio"] == "copied"
        probe_out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", dest], capture_output=True, text=True, check=True)
        assert "audio" in probe_out.stdout
        assert "video" in probe_out.stdout

    # fire_sim: the shot's params are checked before Blender is looked for; the clip decides size, rate and length
    import fire_sim_job
    cam = {"kind": "static", "location": [0, -6, 1.6], "rotation_deg": [85, 0, 0], "lens_mm": 30}
    raises(lambda: job.run_job({"kind": "vfx", "settings": {"effect": "fire_sim", "params": {"camera": cam}}, "inputs": {"clip": "x.mp4"}}, tempfile.mkdtemp()), "emitters")
    spec = fire_sim_job.build_spec({"camera": cam, "emitters": [{"kind": "fire", "at_px": [360, 1050]}]}, 720, 1280, 24, 48)
    assert spec["frames"] == 48 and spec["width"] == 720 and spec["quality"] == "preview"
    for bad, words in (
        ({"camera": cam, "emitters": [{"kind": "fire", "at": [0, 0, 0]}], "frames": 49}, "frames"),
        ({"camera": cam, "emitters": [{"kind": "fire", "at": [0, 0, 0]}], "width": 4000}, "does not take"),
        ({"camera": cam, "emitters": [{"kind": "fire", "at": [0, 0, 0]}], "quality": "ultra"}, "quality"),
    ):
        try:
            fire_sim_job.build_spec(bad, 720, 1280, 24, 48)
        except fire_sim_job.FireSimError as exc:
            assert words in str(exc), (words, str(exc))
        else:
            raise AssertionError(f"fire_sim took {bad}")
    assert any(row["slug"] == "fire_sim" for row in catalog_rows())

    print("native dispatch checks passed")


if __name__ == "__main__":
    main()
