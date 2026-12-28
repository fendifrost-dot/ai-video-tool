"""The native vfx effect "fire_sim": fire and smoke as a real gas simulation over a clip. $0, no provider.

Called by scripts/jobs/native_dispatch.py for a vfx job with effect "fire_sim". The shot's params are the effect
(camera, emitters, quality, ...; see workers/blender/vfx_spec.py); the clip's own size, rate and length are read
here, never taken from the job. Two Blender runs, each a fixed script that ships with AVT:
  1. workers/blender/vfx_fire.py  bakes the gas (Mantaflow) and renders it through the given camera, with the floor
     as a shadow catcher (the fire's light, the smoke's shadow)
  2. workers/blender/vfx_comp.py  lays it over the clip in linear light, grain sized from the clip, his pixels kept
     where a matte is given
Then the clip's audio is copied on, as every native vfx effect does (no seek, no stretch).
"""
from __future__ import annotations

import glob
import json
import os
import shutil
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BLENDER_DIR = os.path.join(ROOT, "workers", "blender")
sys.path.insert(0, BLENDER_DIR)

import vfx_spec  # noqa: E402

# what the shot may set; the clip decides width, height, fps and frames
PARAM_FIELDS = {"camera", "floor_z", "emitters", "wind", "quality", "light", "seed", "height_m", "frames", "grain", "matte"}


class FireSimError(RuntimeError):
    pass


def find_blender() -> str:
    """AVT_BLENDER, else the bot box's install, else the highest /Applications/Blender*.app, else `blender`."""
    named = os.environ.get("AVT_BLENDER")
    if named and os.path.exists(named):
        return named
    for path in ("/workspace/tools/blender/current/blender",):
        if os.path.exists(path):
            return path
    apps = sorted(glob.glob("/Applications/Blender*.app/Contents/MacOS/Blender"))
    if apps:
        return apps[-1]
    found = shutil.which("blender")
    if found:
        return found
    raise FireSimError("no Blender on this worker (set AVT_BLENDER)")


def probe(path: str) -> tuple[int, int, int, int]:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries",
                        "stream=width,height,r_frame_rate,nb_read_packets", "-of", "json", path],
                       capture_output=True, text=True, check=True)
    s = json.loads(r.stdout)["streams"][0]
    num, den = str(s.get("r_frame_rate") or "24/1").split("/")
    fps = round(float(num) / float(den)) if float(den) else 24
    return int(s["width"]), int(s["height"]), int(fps), int(s["nb_read_packets"])


def build_spec(params: dict, width: int, height: int, fps: int, clip_frames: int) -> dict:
    extra = set(params) - PARAM_FIELDS
    if extra:
        raise FireSimError(f"fire_sim does not take: {', '.join(sorted(extra))}")
    frames = params.get("frames", clip_frames)
    if not isinstance(frames, int) or isinstance(frames, bool) or frames < 2 or frames > clip_frames:
        raise FireSimError(f"fire_sim frames must be a whole number from 2 to the clip's {clip_frames}")
    spec = {k: v for k, v in params.items() if k not in ("grain", "frames", "matte")}
    spec.update({"version": 1, "width": width, "height": height, "fps": fps, "frames": frames})
    try:
        return vfx_spec.check(spec)
    except vfx_spec.SpecError as exc:
        raise FireSimError(f"fire_sim: {exc}") from exc


def _run(argv: list[str], marker: str, log) -> None:
    p = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, cwd=ROOT)
    tail: list[str] = []
    assert p.stdout is not None
    for line in p.stdout:
        line = line.rstrip()
        if line.startswith("Fra:") or not line:
            continue
        tail = (tail + [line])[-20:]
        if marker in line or "Error" in line or "Bake" in line:
            log(line[:300])
    if p.wait() != 0 or not any(f"{marker}_DONE" in t for t in tail):
        why = next((t for t in reversed(tail) if f"{marker}_FAILED" in t), tail[-1] if tail else "no output")
        raise FireSimError(f"{marker.lower()} failed: {why[:400]}")


def run(settings: dict, inputs: dict, out: str, work: str, log=lambda line: print(line, flush=True)) -> dict:
    params = settings.get("params") if isinstance(settings.get("params"), dict) else {}
    clip = inputs.get("clip")
    if not clip:
        raise FireSimError("fire_sim needs the clip")
    width, height, fps, clip_frames = probe(clip)
    spec = build_spec(params, width, height, fps, clip_frames)
    grain = params.get("grain", "auto")
    if grain != "auto" and not (isinstance(grain, (int, float)) and not isinstance(grain, bool) and 0 <= grain <= 1):
        raise FireSimError("fire_sim grain must be auto or a number from 0 to 1")
    spec_path = os.path.join(work, "fire_spec.json")
    with open(spec_path, "w", encoding="utf-8") as fh:
        json.dump(spec, fh)
    blender = find_blender()
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise FireSimError("no ffmpeg on this worker")
    sim_dir = os.path.join(work, "fire_sim")
    comp_dir = os.path.join(work, "fire_comp")
    log(f"fire_sim: {spec['quality']} quality, {spec['frames']} frames at {width}x{height}, "
        f"{len(spec['emitters'])} emitter(s); baking the gas")
    _run([blender, "-b", "--factory-startup", "--python", os.path.join(BLENDER_DIR, "vfx_fire.py"), "--",
          "--spec", spec_path, "--out", sim_dir], "VFX_FIRE", log)
    comp_argv = [blender, "-b", "--factory-startup", "--python", os.path.join(BLENDER_DIR, "vfx_comp.py"), "--",
                 "--spec", spec_path, "--passes", os.path.join(sim_dir, "passes"), "--plate", clip,
                 "--out", comp_dir, "--ffmpeg", ffmpeg, "--grain", str(grain)]
    if params.get("matte") is True:
        if not inputs.get("matte"):
            raise FireSimError("fire_sim was asked to keep a matte in front and was handed none")
        comp_argv += ["--matte", inputs["matte"]]
    _run(comp_argv, "VFX_COMP", log)
    picture = os.path.join(comp_dir, "review.mp4")
    # the clip's own audio on the picture: copy, no seek, no stretch (the same step every native vfx effect takes),
    # ended with the picture (-t, not -shortest: -shortest on a stream copy dropped the last frames)
    done = subprocess.run([ffmpeg, "-y", "-v", "error", "-i", picture, "-i", clip, "-map", "0:v:0", "-map", "1:a?",
                           "-c:v", "copy", "-c:a", "copy", "-t", f"{spec['frames'] / fps:.6f}",
                           "-movflags", "+faststart", out],
                          capture_output=True, text=True)
    if done.returncode != 0:
        raise FireSimError(f"the audio could not be copied on: {done.stderr.strip()[-300:]}")
    with open(os.path.join(sim_dir, "report.json"), encoding="utf-8") as fh:
        sim = json.load(fh)
    with open(os.path.join(comp_dir, "comp_report.json"), encoding="utf-8") as fh:
        comp = json.load(fh)
    return {
        "effect": "fire_sim",
        "audio": "copied",
        "grain_passes": 0,
        "frames": spec["frames"],
        "fire_sim": {
            "quality": sim["quality"], "bake_seconds": sim["bake_seconds"], "render_seconds": sim["render_seconds"],
            "emitters": [{"kind": e["kind"], "at": [round(v, 3) for v in e["at"]], "placed_from_px": e["placed_from_px"]}
                         for e in sim["emitters"]],
            "slide_tracked": sim["slide"]["tracked"],
            "effect_in_frame": comp["effect_in_frame"],
            "grain_sigma_srgb": comp["grain_sigma_srgb"],
            "matte": comp["matte"],
            "not_done": comp["not_done"],
        },
    }
