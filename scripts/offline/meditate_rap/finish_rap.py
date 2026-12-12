"""Rap finish, $0: scene at his exposure, inputs, repo compositor with no grain, one moving film grain, song, checks.

Calls scripts/edit/blender/{setup_comp_inputs,comp_scene}.py (AVT_COMP_GRAIN=0) and
workers/blender/film_grain.py. usage: finish_rap.py --shot S
(shot_dir, shot_tag, k0, k1, shadow_dir, face_refs, face_sheet_seconds; env4k_d1/depth4k_d1/fg4k_d1 rendered)
"""
import json
import shutil

import cv2
import numpy as np

import _common


def lin(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def srgb(v):
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)


def scene_at_his_exposure(env, out, n, gain_bgr):
    gain = np.array(gain_bgr, np.float32)
    out.mkdir(exist_ok=True)
    for i in range(1, n + 1):
        dst = out / ("f_%04d.png" % i)
        if dst.exists():
            continue
        e = cv2.imread(str(env / ("f_%04d.png" % i))).astype(np.float32) / 255
        cv2.imwrite(str(dst), (np.clip(srgb(lin(e) * gain), 0, 1) * 65535).round().astype(np.uint16),
                    [cv2.IMWRITE_PNG_COMPRESSION, 1])


def move_placement(placement, track, n):
    if len(track["his_depth_per_frame"]) < n:
        raise SystemExit("track shorter than the shot")
    return {**placement, "depth_m_per_frame": track["his_depth_per_frame"][:n],
            "feet_row_per_frame": placement["feet_row_per_frame"][:n]}


def edit_params(passes, m, track):
    p = passes / "params.json"
    P = json.loads(p.read_text())
    P["light"]["top_light_stops"] = [0.0, 0.0]
    P["lens"].update({"f_stop": m["f_stop"], "performer_softness_px": m["softness_px"], "wrap": m["wrap"],
                      "edge_tween_px": m["edge_tween_px"],
                      "edge_colour_from_inside_px": m["edge_colour_from_inside_px"]})
    P["source"]["roll_deg"] = 0.0
    P["_meditate"] = ("INTEGRATION PASS: his pass relit to the plate, wrap %s, softening %s, compositor grain 0, "
                      "one film grain %s afterwards" % (m["wrap"], m["softness_px"], m["grain"]))
    p.write_text(json.dumps(P, indent=1))
    s = passes / "scene_static.json"
    J = json.loads(s.read_text())
    J["card_corners_px_per_frame"] = [[[2 * a, 2 * b] for a, b in fr] for fr in track["per_frame"]]
    J["texture_scale"] = 1.0
    s.write_text(json.dumps(J))


def distance_passes(depth, out, focus):
    out.mkdir(exist_ok=True)
    for i, zf in enumerate(focus, 1):
        z = cv2.imread(str(depth / ("f_%04d.png" % i)), cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535 * 50.0
        z = np.maximum(z, zf)
        cv2.imwrite(str(out / ("f_%04d.png" % i)), (np.clip(z / 50.0, 0, 1) * 65535).round().astype(np.uint16),
                    [cv2.IMWRITE_PNG_COMPRESSION, 1])


def main():
    shot, _ = _common.load(("rap_6547",))
    m = shot.method["finish"]
    n = _common.frames(shot)
    d = shot.path("shot_dir").resolve()
    tag = shot.free["shot_tag"]
    env, depth, fg = d / "env4k_d1", d / "depth4k_d1", d / "fg4k_d1"
    last = "f_%04d.png" % n
    if not (env / last).is_file():
        raise SystemExit(f"the scene frames are missing: {env}")
    if not ((fg / last).is_file() and (fg / "track.json").is_file()):
        raise SystemExit(f"his pass is not complete: {fg}")
    passes = _common.fresh(d / "passes_d1")
    comp = _common.fresh(d / "comp_d1.mp4")
    terrace = _common.fresh(d / f"{tag}_terrace_d1.mp4")
    phone = _common.fresh(d / f"{tag}_terrace_d1_song_phone.mp4")
    pm = _common.fresh(d / "placement_move4k_d1.json")

    env_m = d / "env4k_d1_m"
    scene_at_his_exposure(env, env_m, n, m["scene_gain_bgr"])
    track = json.loads((fg / "track.json").read_text())
    PL = move_placement(json.loads((d / "placed4k" / "placement.json").read_text()), track, n)
    pm.write_text(json.dumps(PL, indent=1))
    print("his distance through the move: %.3f to %.3f m" % (min(PL["depth_m_per_frame"]),
                                                            max(PL["depth_m_per_frame"])))
    _common.python(_common.EDIT_BLENDER / "setup_comp_inputs.py", "--fg", fg, "--placement", pm, "--room", env_m,
                   "--shadow", shot.path("shadow_dir"), "--out", passes, "--white-plate", m["white"],
                   "--white-source", m["white"], "--ppm", m["ppm"], "--eye", m["eye"], "--exposure", m["exposure"],
                   "--wall-depth", m["wall_depth"])
    edit_params(passes, m, track)
    distance_passes(depth, passes / "static_depth", PL["depth_m_per_frame"])
    _common.python(_common.EDIT_BLENDER / "comp_scene.py", passes / "params.json", passes, "static",
                   passes / "plate_light.npy", comp, env={"AVT_COMP_GRAIN": "0"})
    _common.python(_common.WORKERS_BLENDER / "film_grain.py", comp, terrace, "--strength", m["grain"],
                   "--vignette", m["vignette"])
    ff = _common.settings.ffmpeg()
    e = m["phone"]
    _common.run([ff, "-n", "-v", "error", "-i", terrace, "-i", d / "song.wav", "-map", "0:v", "-map", "1:a",
                 "-c:v", "libx264", "-b:v", e["b"], "-maxrate", e["maxrate"], "-bufsize", e["bufsize"], "-preset",
                 "slow", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest",
                 "-movflags", "+faststart", phone])
    env_models = _common.models_env(shot)
    try:
        _common.python(_common.EDIT / "mouth_scan.py", terrace, d / "mouth_d1.csv", 12, env=env_models,
                       log=d / "log" / "mouth_d1.log")
    except SystemExit:
        print("mouth_scan did not run")
    if "face_refs" in shot.free:
        faces = [x for f in shot.free["face_refs"] for x in ("--face", shot.work / f)]
        _common.python(_common.EDIT / "face_check.py", "--generated", terrace, "--reference", d / "take_ref.mp4",
                       *faces, "--out", d / "face_sheet_d1.jpg", "--seconds", shot.free["face_sheet_seconds"],
                       "--zoom", 1.6, env=env_models)
    _common.run([shutil.which("ffprobe") or _common.settings.ffmpeg("ffprobe"), "-v", "error", "-select_streams",
                 "v:0", "-count_frames", "-show_entries", "stream=width,height,nb_read_frames", "-of", "csv=p=0",
                 terrace])
    print("FINISHED d1")


if __name__ == "__main__":
    main()
