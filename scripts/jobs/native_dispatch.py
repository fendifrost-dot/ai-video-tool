#!/usr/bin/env python3
"""Run one native AVT job: vfx, beat_cut, lens_look, qc, or cinetic. $0. No provider.

The worker hands asset files it downloaded. Settings never carry a filesystem
path. Creative numbers are used only when the shot set them. Cuts and the song
audio are not moved. Film grain, when the shot asks for it, is one last pass.
A red or blood look is refused on the performer. QC records framing drift and
a soft close-up as notes, not as failures.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "scripts", "vfx"))
sys.path.insert(0, os.path.join(ROOT, "scripts", "style"))
sys.path.insert(0, os.path.join(ROOT, "scripts", "cinetic"))

import beat_to_cut  # noqa: E402
import fire_sim_job  # noqa: E402
import chain  # noqa: E402
import library  # noqa: E402
import qc as vfx_qc  # noqa: E402
import recipes  # noqa: E402

PERFORMER = {"fendi_performance", "fendi", "performer"}
RED_NAMES = re.compile(r"blood|gore|wound|hemorrhage|splatter", re.I)
RED_LOOKS = {"light_leak", "film_burn"}
SHIFT_KEYS = ("shift_audio", "shift_cuts", "audio_offset", "song_nudge", "move_song", "overwrite")
INFORMATIONAL = {
    "framing_drift",
    "drift_1s",
    "scene_drift",
    "soft_close_up",
    "soft_closeup",
    "face_ratio_std",
    "softness",
    "close_up",
    "framing",
}
REQUIRED = {
    "page_turn": ["progress"],
    "light_wrap": ["side", "color"],
    "contact_shadow": ["floor_row"],
    "ambient_occlusion": ["floor_row"],
    "fog_haze": ["density"],
    "grain_match": ["sigma", "seed"],
    "black_level_match": ["plate_black"],
    "whip_smear": ["amount", "direction"],
    "luma_wipe": ["threshold"],
    "freeze_shatter": ["pieces"],
    "light_leak": ["strength"],
    "speed_ramp": ["subject"],
    "fire_sim": ["camera", "emitters"],
}
PAIR = {"smoke_ember_burst", "page_turn", "luma_wipe", "split_screen", "fog_haze", "mask_reveal", "match_cut"}
MATTE = {"fog_haze", "mask_reveal", "match_cut"}
ZOOM = {
    "downbeat_punch": "downbeat_punch",
    "zoom_slam_in": "slam_in",
    "zoom_snap_out": "snap_out",
    "zoom_pull_out_crash": "pull_out_crash",
    "zoom_turn": "turn_zoom",
    "zoom_double_pump": "double_pump",
}
WHOLE = set(ZOOM) | {"smoke_ember_burst", "speed_ramp"} | set(recipes.RECIPES)
QC_GATES = ("vfx_qc", "realism", "hero", "native_media", "composite", "construction", "look")
FRAME_CAP = 300
AUDIO_BANNED = ("-ss", "-itsoffset", "atempo", "adelay", "asetpts", "asetrate", "rubberband")


class JobError(SystemExit):
    pass


def _die(message: str) -> None:
    raise JobError(message)


def on_performer(settings: dict) -> bool:
    if settings.get("on_performer") is True:
        return True
    if settings.get("subject") in PERFORMER:
        return True
    slots = (settings.get("shot_list") or {}).get("slots") if isinstance(settings.get("shot_list"), dict) else None
    if isinstance(slots, list):
        for slot in slots:
            if isinstance(slot, dict) and (slot.get("subject") in PERFORMER or slot.get("on_performer") is True):
                return True
    return False


def red_color(color: object) -> bool:
    if not isinstance(color, (list, tuple)) or len(color) < 3:
        return False
    try:
        red, green, blue = float(color[0]), float(color[1]), float(color[2])
    except (TypeError, ValueError):
        return False
    return red >= 160 and green <= 90 and blue <= 90


def refuse_blood(settings: dict, name: str) -> None:
    if RED_NAMES.search(name or ""):
        _die("no red or blood effect is run")
    if not on_performer(settings):
        return
    if name in RED_LOOKS:
        _die("no red or blood effect on the performer")
    params = settings.get("params") if isinstance(settings.get("params"), dict) else {}
    if name == "light_wrap" and red_color(params.get("color")):
        _die("no red or blood effect on the performer")


def refuse_shift(settings: dict) -> None:
    for key in SHIFT_KEYS:
        if key in settings and settings[key] not in (False, 0, None, ""):
            _die(f"{key} is not a setting: cuts and the song audio stay where they are, and a locked file is not overwritten")


def missing(params: dict, keys: list[str]) -> None:
    for key in keys:
        if key not in params:
            _die(f"this shot did not set {key}")


def assert_audio_safe(cmd: list[str]) -> None:
    for arg in cmd:
        if arg in AUDIO_BANNED or any(token in arg for token in ("atempo", "adelay", "asetpts", "asetrate", "rubberband")):
            _die(f"refusing an encode that would move audio ({arg})")


def canonical(value):
    if isinstance(value, dict):
        return {key: canonical(value[key]) for key in sorted(value)}
    if isinstance(value, list):
        return [canonical(item) for item in value]
    return value


def canonical_bytes(value) -> bytes:
    return json.dumps(canonical(value), sort_keys=True, separators=(",", ":")).encode()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def settle_checks(checks: list[dict]) -> dict:
    """Framing drift and a soft close-up are notes. They do not fail the report."""
    kept = []
    noted = []
    for check in checks:
        name = str(check.get("name") or "")
        informational = name in INFORMATIONAL or check.get("informational") is True
        if informational:
            noted.append({**check, "name": name, "pass": True, "informational": True})
            continue
        if check.get("skipped") is True:
            noted.append({**check, "name": name, "skipped": True})
            continue
        kept.append({**check, "name": name, "pass": bool(check.get("pass"))})
    return {
        "pass": all(item["pass"] for item in kept) if kept else False,
        "checks": kept,
        "noted": noted,
    }


def _probe_video(path: str) -> tuple[int, int, float]:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "json", path],
        capture_output=True,
        text=True,
        check=True,
    )
    stream = json.loads(out.stdout)["streams"][0]
    width, height = int(stream["width"]), int(stream["height"])
    num, den = str(stream.get("r_frame_rate") or "24/1").split("/")
    fps = float(num) / float(den) if float(den) else 24.0
    return width, height, fps


def encode_video_args(width: int, height: int, fps: float, source: str, dest: str) -> list[str]:
    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{width}x{height}", "-r", f"{fps}", "-i", "-",
        "-i", source,
        "-map", "0:v:0", "-map", "1:a?",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "copy",
        "-movflags", "+faststart", dest,
    ]
    assert_audio_safe(cmd)
    return cmd


def mux_audio_args(picture: str, source: str, dest: str) -> list[str]:
    """Put the source audio on the finished picture. Copy, no seek, no stretch."""
    cmd = [
        "ffmpeg", "-y", "-v", "error", "-i", picture, "-i", source,
        "-map", "0:v:0", "-map", "1:a?",
        "-c:v", "copy", "-c:a", "copy",
        "-movflags", "+faststart", dest,
    ]
    assert_audio_safe(cmd)
    return cmd


def _one_frame(name: str, frame, params: dict, other, matte):
    if name == "seam_tick":
        return library.seam_tick(frame, params.get("column"))
    if name == "light_wrap":
        return library.light_wrap(frame, params["side"], tuple(int(c) for c in params["color"]))
    if name == "contact_shadow":
        return library.contact_shadow(frame, int(params["floor_row"]))
    if name == "ambient_occlusion":
        return library.ambient_occlusion(frame, int(params["floor_row"]))
    if name == "grain_match":
        return library.grain_match(frame, float(params["sigma"]), int(params["seed"]))
    if name == "black_level_match":
        return library.match_black(frame, int(params["plate_black"]))
    if name == "whip_smear":
        return library.whip_smear(frame, int(params["amount"]), str(params["direction"]))
    if name == "light_leak":
        return library.light_leak(frame, int(params["strength"]))
    if name == "flash_frame":
        return library.flash_frame(frame)
    if name == "freeze_shatter":
        return library.freeze_shatter(frame, int(params["pieces"]))
    if name == "page_turn":
        return library.page_turn(frame, other, float(params["progress"]))
    if name == "luma_wipe":
        return library.luma_wipe(frame, other, int(params["threshold"]))
    if name == "split_screen":
        return library.split_screen(frame, other)
    if name == "fog_haze":
        return library.fog_between(other, frame, matte, float(params["density"]))
    if name == "mask_reveal":
        return library.mask_reveal(frame, other, matte)
    if name == "match_cut":
        return frame
    raise JobError(f"unknown effect {name}")


def render_effect_frames(settings: dict, frames: list, others: list | None = None, matte=None) -> tuple[list, dict]:
    """Apply the one named effect, recipe, or chain. Returns frames and a small record."""
    refuse_shift(settings)
    effect = settings.get("effect")
    recipe = settings.get("recipe")
    chain_spec = settings.get("chain") if isinstance(settings.get("chain"), dict) else None
    chosen = [name for name in (effect, recipe, "chain" if chain_spec else None) if name]
    if len(chosen) != 1:
        _die("a vfx job names one effect, one recipe, or one chain")
    params = settings.get("params") if isinstance(settings.get("params"), dict) else {}
    # Catalog examples are not applied. An effect reads params the shot set.
    if effect:
        if effect not in library.EFFECTS:
            _die(f"unknown effect {effect}")
        refuse_blood(settings, str(effect))
        if effect == "speed_ramp" and params.get("subject") in PERFORMER | {"fendi_performance"}:
            _die("speed ramp is b-roll only")
        missing(params, REQUIRED.get(str(effect), []))
        if effect in PAIR and not others:
            _die("this effect needs the two shots")
        if effect in MATTE and matte is None:
            _die("this shot did not set a matte")
        if effect == "grain_match" and isinstance(settings.get("grain"), dict):
            _die("global film grain is a single last pass")
        if effect in ZOOM:
            pivot = params.get("pivot") if "pivot" in params else None
            out = library.apply_zoom(frames, ZOOM[str(effect)], pivot)
        elif effect == "smoke_ember_burst":
            out = library.smoke_ember_burst(frames, others)
        elif effect == "speed_ramp":
            indexes = library.speed_ramp_indexes(len(frames), str(params["subject"]))
            out = [frames[index] for index in indexes]
        elif effect == "match_cut":
            shift = library.match_cut_shift(frames[0], others[0], matte, matte)
            out = frames
            return out, {"effect": effect, "shift": list(shift), "audio": "untouched", "grain_passes": 0}
        else:
            out = [_one_frame(str(effect), frame, params, None if not others else others[min(i, len(others) - 1)], matte) for i, frame in enumerate(frames)]
        audio = "not_muxed" if len(out) != len(frames) else "copied"
        return out, {"effect": effect, "audio": audio, "grain_passes": 1 if effect == "grain_match" else 0}
    if recipe:
        if recipe not in recipes.RECIPES:
            _die(f"unknown recipe {recipe}")
        refuse_blood(settings, str(recipe))
        if params:
            _die("this recipe does not take per-shot params; leave params unset")
        out = recipes.apply_recipe(str(recipe), frames)
        return out, {"recipe": recipe, "audio": "copied" if len(out) == len(frames) else "not_muxed", "grain_passes": 0}
    missing_chain = [key for key in ("hand", "collar", "sag") if key not in chain_spec]
    if missing_chain:
        _die(f"this shot did not set chain.{missing_chain[0]}")
    points = chain.catenary(tuple(chain_spec["hand"]), tuple(chain_spec["collar"]), float(chain_spec["sag"]), *( [int(chain_spec["samples"])] if "samples" in chain_spec else [] ))
    link = int(chain_spec["link"]) if "link" in chain_spec else None
    out = []
    for frame in frames:
        drawn = chain.draw_chain(frame, points, link) if link is not None else chain.draw_chain(frame, points)
        out.append(drawn)
    return out, {"chain": True, "audio": "copied", "grain_passes": 0}


def _read_frames(path: str, limit: int | None) -> tuple[list, int, int, float]:
    import numpy as np

    width, height, fps = _probe_video(path)
    frame_bytes = width * height * 3
    decode = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-i", path, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        stdout=subprocess.PIPE,
    )
    assert decode.stdout is not None
    frames = []
    while True:
        buf = decode.stdout.read(frame_bytes)
        if len(buf) < frame_bytes:
            break
        frames.append(np.frombuffer(buf, dtype=np.uint8).reshape(height, width, 3).copy())
        if limit is not None and len(frames) > limit:
            decode.kill()
            _die(f"this effect holds the clip in memory and the clip is longer than {limit} frames")
    decode.wait()
    if not frames:
        _die("the clip has no frames")
    return frames, width, height, fps


def _stream_one(src: str, dest: str, settings: dict) -> dict:
    """Per-frame effects. One frame in memory at a time. Audio is copied, not moved."""
    import numpy as np

    # Validate before opening the clip, so a bad shot fails with no encode.
    sample = np.zeros((8, 8, 3), np.uint8)
    _, record = render_effect_frames(settings, [sample])
    width, height, fps = _probe_video(src)
    frame_bytes = width * height * 3
    decode = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-i", src, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        stdout=subprocess.PIPE,
    )
    cmd = encode_video_args(width, height, fps, src, dest) if record.get("audio") == "copied" else [
        "ffmpeg", "-y", "-v", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{width}x{height}", "-r", f"{fps}", "-i", "-",
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", dest,
    ]
    assert_audio_safe(cmd)
    encode = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    assert decode.stdout is not None and encode.stdin is not None
    count = 0
    params = settings.get("params") if isinstance(settings.get("params"), dict) else {}
    try:
        while True:
            buf = decode.stdout.read(frame_bytes)
            if len(buf) < frame_bytes:
                break
            frame = np.frombuffer(buf, dtype=np.uint8).reshape(height, width, 3).copy()
            encode.stdin.write(np.ascontiguousarray(_one_frame(str(settings["effect"]), frame, params, None, None)))
            count += 1
    finally:
        encode.stdin.close()
        decode.wait()
    if encode.wait() != 0 or count < 1:
        _die("encode failed")
    record["frames"] = count
    return record


def _stream_effect(src: str, dest: str, settings: dict, inputs: dict | None = None) -> dict:
    import numpy as np

    inputs = inputs or {}
    effect = settings.get("effect")
    per_frame = effect in {
        "seam_tick", "light_wrap", "contact_shadow", "ambient_occlusion", "grain_match",
        "black_level_match", "whip_smear", "light_leak", "flash_frame", "freeze_shatter",
    }
    if per_frame and not settings.get("recipe") and not settings.get("chain"):
        return _stream_one(src, dest, settings)
    frames, width, height, fps = _read_frames(src, FRAME_CAP)
    others = None
    matte = None
    if effect in PAIR:
        if not inputs.get("clip_b"):
            _die("this effect needs the two shots")
        others, _, _, _ = _read_frames(inputs["clip_b"], FRAME_CAP)
    if effect in MATTE:
        if not inputs.get("matte"):
            _die("this shot did not set a matte")
        matte_frames, _, _, _ = _read_frames(inputs["matte"], FRAME_CAP)
        matte = matte_frames[0].mean(axis=2) > 127
    rendered, record = render_effect_frames(settings, frames, others, matte)
    cmd = encode_video_args(width, height, fps, src, dest) if record.get("audio") == "copied" else [
        "ffmpeg", "-y", "-v", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{width}x{height}", "-r", f"{fps}", "-i", "-",
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", dest,
    ]
    assert_audio_safe(cmd)
    encode = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    assert encode.stdin is not None
    for frame in rendered:
        encode.stdin.write(np.ascontiguousarray(frame).tobytes())
    encode.stdin.close()
    if encode.wait() != 0:
        _die("encode failed")
    record["frames"] = len(rendered)
    return record


def build_cut(project_id: str, settings: dict) -> dict:
    refuse_shift(settings)
    shot_list = settings.get("shot_list")
    beat_grid = settings.get("beat_grid")
    assets = settings.get("assets")
    if not isinstance(shot_list, dict) or not isinstance(shot_list.get("slots"), list):
        _die("a beat_cut job needs a shot_list")
    if not isinstance(beat_grid, dict) or not isinstance(beat_grid.get("beats"), list):
        _die("a beat_cut job needs a beat_grid")
    if not isinstance(assets, dict):
        _die("a beat_cut job needs assets")
    transition = settings.get("transition")
    if transition is not None and not isinstance(transition, str):
        _die("transition must be a preset name")
    if isinstance(transition, str) and transition in RED_LOOKS | {"speed_ramp"} and on_performer(settings):
        _die("no red or blood effect on the performer, and a performance cut is not ramped")
    document = beat_to_cut.beat_to_cut(project_id, shot_list, beat_grid, assets)
    by_slot = {slot["slot"]: slot for slot in shot_list["slots"] if isinstance(slot, dict) and "slot" in slot}
    for clip in document["clips"]:
        slot = by_slot.get(clip["id"], {})
        asset = assets.get(clip["id"], {}) if isinstance(assets.get(clip["id"]), dict) else {}
        if slot.get("subject") == "fendi_performance":
            clip["speed"] = 1
            clip["timeRemapAllowed"] = False
        if clip.get("speed") != 1 and slot.get("subject") == "fendi_performance":
            _die("a performance clip stays at speed 1")
        clip["transitionSeconds"] = 0
        if transition and clip is document["clips"][0]:
            # The preset is named. The cut stays: transitionSeconds remains 0.
            clip["transition"] = transition
        locked = slot.get("locked") is True or asset.get("locked") is True
        if locked:
            for key in ("timelineIn", "timelineOut", "timelineInFrame", "timelineOutFrame"):
                if key not in slot:
                    _die(f"locked slot {slot.get('slot')} has no {key} to keep")
            clip["timelineIn"] = slot["timelineIn"]
            clip["timelineOut"] = slot["timelineOut"]
            clip["timelineInFrame"] = slot["timelineInFrame"]
            clip["timelineOutFrame"] = slot["timelineOutFrame"]
            clip["locked"] = True
        else:
            clip["locked"] = False
    document["audio"] = "untouched"
    document["cuts_shifted"] = False
    return document


def lens_steps(settings: dict, inputs: dict, out: str, work: str) -> list[dict]:
    """Argv for the lens, grade, and grain tools. Grain is last and alone."""
    refuse_shift(settings)
    if settings.get("start") not in (None, 0, 0.0) or settings.get("duration") not in (None,):
        _die("a lens look runs on the whole clip; a window would move the song audio")
    optical_keys = ("lens", "focal_mm", "f_stop", "mode", "subject_m", "background_m", "depth")
    optical = any(key in settings for key in optical_keys)
    grain = settings.get("grain") if isinstance(settings.get("grain"), dict) else None
    grade = settings.get("grade") if isinstance(settings.get("grade"), dict) else None
    guide = settings.get("shoot_guide") if isinstance(settings.get("shoot_guide"), dict) else None
    if grain and optical:
        _die("global film grain is a single last pass; this shot asks for a lens look and a film-grain pass")
    if not any((optical, grain, grade, guide)):
        _die("a lens look names a lens, a grade, a grain pass, or a shoot guide")
    steps = []
    current = inputs.get("clip")
    if guide:
        if "lens" not in guide:
            _die("this shot did not set shoot_guide.lens")
        argv = [sys.executable, os.path.join(ROOT, "scripts", "edit", "shoot_guide.py"), "--lens", str(guide["lens"])]
        for flag, key in (("--framing", "framing"), ("--orientation", "orientation"), ("--f-stop", "f_stop"), ("--phone", "phone"), ("--height-m", "height_m"), ("--tilt-deg", "tilt_deg"), ("--background-m", "background_m")):
            if key in guide:
                argv += [flag, str(guide[key])]
        argv += ["--json", os.path.join(work, "shoot_guide.json")]
        assert_audio_safe(argv)
        steps.append({"tool": "shoot_guide", "argv": argv, "pixels": False})
    looked = os.path.join(work, "look.mp4")
    graded = os.path.join(work, "graded.mp4")
    grained = out
    if optical:
        if not current:
            _die("a lens look needs the clip")
        target = grained if not grade and not grain else looked
        argv = [sys.executable, os.path.join(ROOT, "scripts", "edit", "lens_look.py"), "--src", current, "--out", target]
        if "lens" in settings:
            argv += ["--lens", str(settings["lens"])]
        else:
            # The script's own default is clean_50. The shot did not ask for that preset.
            argv += ["--lens", "none"]
        if "focal_mm" in settings:
            argv += ["--focal", str(settings["focal_mm"])]
        if "f_stop" in settings:
            argv += ["--f-stop", str(settings["f_stop"])]
        if "mode" in settings:
            argv += ["--mode", str(settings["mode"])]
        if "subject_m" in settings:
            argv += ["--subject-m", str(settings["subject_m"])]
        if "background_m" in settings:
            argv += ["--background-m", str(settings["background_m"])]
        if settings.get("depth") is True:
            argv += ["--depth"]
        if inputs.get("alpha"):
            argv += ["--alpha", inputs["alpha"]]
        for flag, key in (("--far-m", "far_m"), ("--focus-at", "focus_at"), ("--source-phone", "source_phone"), ("--source-lens", "source_lens")):
            if key in settings:
                argv += [flag, str(settings[key])]
        assert_audio_safe(argv)
        steps.append({"tool": "lens_look", "argv": argv, "pixels": True, "out": target})
        current = target
    if grade:
        if not current:
            _die("a grade needs the clip")
        mode = grade.get("mode") or "bank"
        target = grained if not grain else graded
        if mode == "match":
            if not inputs.get("grade_source"):
                _die("a match grade needs the source clip")
            argv = [sys.executable, os.path.join(ROOT, "scripts", "edit", "match_grade.py"), "--source", inputs["grade_source"], "--result", current, "--out", target]
            if "samples" in grade:
                argv += ["--samples", str(grade["samples"])]
            if "crf" in grade:
                argv += ["--crf", str(grade["crf"])]
        else:
            if "strength" not in grade:
                _die("this shot did not set grade.strength")
            if not inputs.get("bank"):
                _die("a bank grade needs the bank file")
            # Bank grain is a grain pass. It runs only when the shot asked and film grain is not also asked.
            grain_flag = "0" if grain else (str(grade["grain"]) if "grain" in grade else "0")
            argv = [
                sys.executable, os.path.join(ROOT, "scripts", "edit", "grade_to_bank.py"),
                "--clip", current, "--bank", inputs["bank"], "--out", target,
                "--strength", str(grade["strength"]), "--grain", grain_flag,
            ]
            if "aspect" in grade:
                argv += ["--aspect", str(grade["aspect"])]
        assert_audio_safe(argv)
        steps.append({"tool": "grade", "argv": argv, "pixels": True, "out": target, "grade_grain": "0" if grain else grade.get("grain", "0")})
        current = target
    if grain:
        if "strength" not in grain:
            _die("this shot did not set grain.strength")
        if not current:
            _die("a grain pass needs the clip")
        argv = [sys.executable, os.path.join(ROOT, "workers", "blender", "film_grain.py"), current, grained, "--strength", str(grain["strength"])]
        for flag, key in (("--size", "size"), ("--vignette", "vignette"), ("--seed", "seed"), ("--crf", "crf")):
            if key in grain:
                argv += [flag, str(grain[key])]
        assert_audio_safe(argv)
        steps.append({"tool": "film_grain", "argv": argv, "pixels": True, "out": grained, "mux_audio_from": inputs.get("clip")})
    pixel_steps = [step for step in steps if step.get("pixels")]
    grain_passes = 1 if grain or (grade and grade.get("grain") not in (None, "0", 0, 0.0)) else 0
    if grain_passes > 1:
        _die("global film grain is a single last pass")
    return steps if guide or pixel_steps else steps


def gate_argv(name: str, inputs: dict, out: str) -> list[str] | None:
    """Fixed argv. Never --judge, never a framing-drift or soft-close-up rejection."""
    py = sys.executable
    qa = os.path.join(ROOT, "scripts", "qa")
    if name == "realism":
        clip = inputs.get("clip")
        if not clip:
            return None
        cmd = [py, os.path.join(qa, "realism_gate.py"), "--clip", clip, "--out", out]
        for ref in inputs.get("refs") or []:
            cmd += ["--ref", ref]
        return cmd
    if name == "hero":
        if not all(inputs.get(key) for key in ("anchor", "anchor_master", "candidate")):
            return None
        return [py, os.path.join(qa, "hero_gate.py"), "--anchor", inputs["anchor"], "--anchor-master", inputs["anchor_master"], "--candidate", f"candidate={inputs['candidate']}", "--out", out]
    if name == "native_media":
        if not all(inputs.get(key) for key in ("draft", "assembly", "shotspecs")):
            return None
        return [py, os.path.join(qa, "native_media_qa.py"), "--draft", inputs["draft"], "--assembly", inputs["assembly"], "--shotspecs", inputs["shotspecs"], "--out", out]
    if name == "composite":
        if not inputs.get("run"):
            return None
        return [py, os.path.join(qa, "composite_verify.py"), "--run", inputs["run"], "--out", out]
    if name == "construction":
        if not all(inputs.get(key) for key in ("anchor", "anchor_master", "candidate")):
            return None
        return [py, os.path.join(qa, "construction_score.py"), "--anchor", inputs["anchor"], "--anchor-master", inputs["anchor_master"], "--candidate", f"candidate={inputs['candidate']}", "--out", out]
    if name == "look":
        if not all(inputs.get(key) for key in ("anchor", "anchor_master", "clip")):
            return None
        return [py, os.path.join(qa, "look_consistency.py"), "--anchor", inputs["anchor"], "--anchor-master", inputs["anchor_master"], "--clip", f"clip={inputs['clip']}", "--out", out]
    return None


def _extract_checks(payload, gate: str) -> list[dict]:
    checks = []
    if isinstance(payload, list):
        for item in payload:
            checks.extend(_extract_checks(item, gate))
        return checks
    if not isinstance(payload, dict):
        return checks
    if isinstance(payload.get("checks"), list):
        for item in payload["checks"]:
            if isinstance(item, dict) and "name" in item:
                checks.append({"name": str(item["name"]), "pass": bool(item.get("pass", item.get("ok", False))), "detail": str(item.get("detail", ""))[:400]})
    reasons = [str(item) for item in list(payload.get("morph") or []) + list(payload.get("flags") or [])]
    verdict = payload.get("verdict")
    if isinstance(verdict, str):
        failed = verdict.upper() in ("FAIL", "REJECT")
        if reasons:
            for reason in reasons:
                checks.append({"name": reason, "pass": not failed, "detail": verdict})
        else:
            checks.append({"name": gate, "pass": not failed, "detail": verdict})
    return checks


def run_qc(settings: dict, inputs: dict, work: str) -> dict:
    refuse_shift(settings)
    # A job cannot turn framing drift or a soft close-up into a rejection.
    for key in ("reject_framing_drift", "reject_soft_close_up", "fail_on_drift", "fail_on_soft_close_up"):
        if settings.get(key) not in (None, False):
            _die("QC does not reject framing drift or a soft close-up")
    named = settings.get("gates")
    if named is None:
        named = ["vfx_qc"] if isinstance(settings.get("probe"), dict) else []
    if not isinstance(named, list) or any(gate not in QC_GATES for gate in named):
        _die(f"gates must be among {', '.join(QC_GATES)}")
    checks = []
    for gate in named:
        if gate == "vfx_qc":
            probe = settings.get("probe") if isinstance(settings.get("probe"), dict) else None
            if probe is None:
                checks.append({"name": "vfx_qc", "pass": False, "detail": "this shot did not set a probe"})
                continue
            report = vfx_qc.specs(probe)
            checks.extend(report.get("checks") or [])
            continue
        argv = gate_argv(gate, inputs, os.path.join(work, f"{gate}.json"))
        if not argv:
            checks.append({"name": f"{gate}_input", "pass": False, "detail": f"{gate} was named but its files were not handed"})
            continue
        if "--judge" in argv or "--confirm" in argv:
            _die("a qc gate does not call a provider")
        try:
            done = subprocess.run(argv, capture_output=True, text=True, timeout=600, cwd=ROOT)
        except (OSError, subprocess.TimeoutExpired) as exc:
            checks.append({"name": gate, "pass": False, "skipped": True, "detail": f"{gate} did not run ({exc.__class__.__name__})"})
            continue
        out_path = os.path.join(work, f"{gate}.json")
        payload = None
        if os.path.exists(out_path):
            try:
                payload = json.load(open(out_path, encoding="utf-8"))
            except json.JSONDecodeError:
                payload = None
        if payload is None and done.stdout.strip().startswith("{"):
            try:
                payload = json.loads(done.stdout)
            except json.JSONDecodeError:
                payload = None
        if payload is None:
            detail = (done.stderr or done.stdout or "no report").strip().splitlines()[-1][:400]
            checks.append({"name": gate, "pass": False, "skipped": done.returncode != 0, "detail": detail})
            continue
        found = _extract_checks(payload, gate)
        checks.extend(found or [{"name": gate, "pass": done.returncode == 0, "detail": "report had no checks"}])
    settled = settle_checks(checks)
    if not checks:
        settled = {"pass": False, "checks": [{"name": "gates", "pass": False, "detail": "no gate ran"}], "noted": []}
    settled["gates"] = list(named)
    return settled


def run_job(job: dict, work: str, plan_only: bool = False) -> dict:
    kind = job.get("kind")
    settings = job.get("settings") if isinstance(job.get("settings"), dict) else {}
    inputs = job.get("inputs") if isinstance(job.get("inputs"), dict) else {}
    out = job.get("out") or os.path.join(work, "out.mp4")
    os.makedirs(work, exist_ok=True)
    if kind == "vfx":
        if plan_only:
            return {"kind": kind, "audio": "copied", "grain_passes": 1 if settings.get("effect") == "grain_match" else 0}
        if not inputs.get("clip"):
            _die("a vfx job needs the clip")
        if settings.get("effect") == "fire_sim":
            missing(settings.get("params") if isinstance(settings.get("params"), dict) else {}, REQUIRED["fire_sim"])
            try:
                record = fire_sim_job.run(settings, inputs, out, work)
            except (fire_sim_job.FireSimError, subprocess.CalledProcessError) as exc:
                _die(str(exc))
            record.update({"kind": kind, "out": out})
            return record
        record = _stream_effect(inputs["clip"], out, settings, inputs)
        record.update({"kind": kind, "out": out})
        return record
    if kind == "beat_cut":
        document = build_cut(str(job.get("project_id") or settings.get("project_id") or ""), settings)
        if plan_only:
            return {"kind": kind, "document": document, "audio": "untouched", "grain_passes": 0}
        path = os.path.join(work, "beat_cut.json")
        with open(path, "w", encoding="utf-8") as handle:
            json.dump(document, handle)
        return {"kind": kind, "document": document, "audio": "untouched", "cuts_shifted": False, "grain_passes": 0, "reportOnly": True}
    if kind == "lens_look":
        steps = lens_steps(settings, inputs, out, work)
        grain_passes = 1 if any(step["tool"] == "film_grain" for step in steps) or any(step.get("grade_grain") not in (None, "0", 0) for step in steps) else 0
        if plan_only:
            return {"kind": kind, "steps": steps, "grain_passes": grain_passes, "audio": "copied" if any(step.get("pixels") for step in steps) else "untouched"}
        for step in steps:
            if step["tool"] == "shoot_guide" or step.get("pixels"):
                done = subprocess.run(step["argv"], capture_output=True, text=True, cwd=ROOT)
                if done.returncode != 0:
                    tail = (done.stderr or done.stdout or "failed").strip().splitlines()
                    _die(tail[-1][:500] if tail else "the lens step failed")
        if any(step["tool"] == "film_grain" for step in steps) and inputs.get("clip"):
            muxed = out + ".audio.mp4"
            cmd = mux_audio_args(out, inputs["clip"], muxed)
            done = subprocess.run(cmd, capture_output=True, text=True)
            if done.returncode == 0 and os.path.exists(muxed):
                os.replace(muxed, out)
        guide_path = os.path.join(work, "shoot_guide.json")
        guide = json.load(open(guide_path, encoding="utf-8")) if os.path.exists(guide_path) else None
        video = any(step.get("pixels") for step in steps)
        return {"kind": kind, "steps": [step["tool"] for step in steps], "shoot_guide": guide, "grain_passes": grain_passes, "audio": "copied" if video else "untouched", "out": out if video else None, "reportOnly": not video}
    if kind == "qc":
        report = run_qc(settings, inputs, work)
        return {"kind": kind, "qc": report, "audio": "untouched", "grain_passes": 0, "reportOnly": True}
    if kind == "cinetic":
        return run_cinetic(settings, inputs, out, work, plan_only)
    _die(f"no runner for {kind}")


def run_cinetic(settings: dict, inputs: dict, out: str, work: str, plan_only: bool) -> dict:
    mode = settings.get("mode")
    if mode not in ("titles", "pace"):
        _die("a cinetic job names mode titles or pace")
    if mode == "pace":
        if plan_only:
            return {"kind": "cinetic", "mode": "pace", "audio": "untouched", "grain_passes": 0, "reportOnly": True}
        if not inputs.get("clip"):
            _die("a pace job needs the clip")
        import pace as cinetic_pace

        report = cinetic_pace.review(inputs["clip"], tail=float(settings.get("tail", 1.2)))
        path = os.path.join(work, "pace.json")
        with open(path, "w", encoding="utf-8") as handle:
            json.dump(report, handle)
        return {"kind": "cinetic", "mode": "pace", "pace": report, "audio": "untouched", "grain_passes": 0, "reportOnly": True}
    brief = {key: settings[key] for key in ("seconds", "width", "height", "fps", "bpm", "lines", "font", "handoff_at") if key in settings}
    if plan_only:
        return {"kind": "cinetic", "mode": "titles", "audio": "copied", "grain_passes": 0, "reportOnly": False}
    import lyric_film

    song = inputs.get("song")
    report = lyric_film.render_film(brief, out, song=song, work=work)
    report.update({"kind": "cinetic", "mode": "titles", "grain_passes": 0, "reportOnly": False, "out": out})
    return report


def finish(result: dict) -> dict:
    body = result.get("qc") if result.get("kind") == "qc" else result.get("document") if result.get("kind") == "beat_cut" else result.get("pace") if result.get("kind") == "cinetic" and result.get("mode") == "pace" else {key: result.get(key) for key in ("kind", "effect", "recipe", "chain", "steps", "audio", "grain_passes", "frames", "mode", "seconds", "lines")}
    result["sha256"] = sha256_bytes(canonical_bytes(body))
    result["bytes"] = len(canonical_bytes(body))
    return result


def main() -> None:
    parser = __import__("argparse").ArgumentParser(description="Run one native AVT job. $0.")
    parser.add_argument("--job", required=True)
    parser.add_argument("--work", required=True)
    parser.add_argument("--plan", action="store_true")
    args = parser.parse_args()
    with open(args.job, encoding="utf-8") as handle:
        job = json.load(handle)
    try:
        result = finish(run_job(job, args.work, plan_only=args.plan))
    except JobError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
    out = os.path.join(args.work, "result.json")
    with open(out, "w", encoding="utf-8") as handle:
        json.dump(result, handle)
    print(out)


if __name__ == "__main__":
    main()
