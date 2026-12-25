"""Rap stage C, $0: the moving plate laid out for this shot -> his card, the scene, the distance -> finish.

Calls workers/blender/terrace_set2.py (the repo's copy). Also covers render_rap_keys.sh: free setting
extra_camera_args (for example ["--keys", "..."]) is added to both camera option sets. A scene or distance
pass that stopped part way resumes with the frames it lacks.
usage: render_rap.py --shot S [--dry-run]
"""
import argparse

import _common


def plate_frames(n, first, step, total):
    ks = [first + step * j for j in range(n)]
    bad = [k for k in ks if not 1 <= k <= total]
    if bad:
        raise SystemExit(f"plate frame {bad[0]} is outside 1-{total}")
    return ks


def missing(folder, n):
    return [j for j in range(1, n + 1)
            if not ((folder / ("f_%04d.png" % j)).is_file() and (folder / ("f_%04d.png" % j)).stat().st_size)]


def commands(shot, d, layers):
    """(card, scene, distance) Blender argument lists, without the --only of a resume."""
    c = shot.method["card"]
    n = _common.frames(shot)
    cam = ["--H", c["H"], "--tilt-cam", c["tilt_cam"], "--prow", c["prow"], "--frames", n,
           "--zoom0", shot.free["zoom0"], "--zoom1", shot.free["zoom1"], *shot.free.get("extra_camera_args", []),
           "--pct", c["pct"], "--interp", c["interp"]]
    head = [_common.settings.blender(), "-b", "--factory-startup", "-P",
            _common.WORKERS_BLENDER / "terrace_set2.py", "--", shot.path("plate_still"), shot.path("clean_still")]
    card = [*head, d / "fg4k_d1", "--layers", shot.path("card_layers"), *cam, "--pass", "fg",
            "--fg-dir", d / "static_fg_d1", "--fg-s", c["fg_s"], "--fg-fold", c["fg_fold"],
            "--fg-foot", shot.path("pillow_foot"), "--fg-scale", c["fg_scale"], "--track", c["track"]]
    racks = ["--cards", f"{shot.path('racks', must_exist=False)}:{c['racks_depth_m']}"]
    scene = [*head, d / "env4k_d1", "--layers", layers, *cam, "--step", 1, *racks]
    depth = [*head, d / "depth4k_d1", "--layers", layers, *cam, "--step", 1, *racks, "--pass", "depth"]
    return card, scene, depth


def lay_plate(shot, layers):
    """The plate frame window of this shot, by links into the moving plate's layers."""
    n = _common.frames(shot)
    ks = plate_frames(n, int(shot.free["plate_first"]), int(shot.free["plate_step"]),
                      int(shot.free["plate_total"]))
    source = shot.path("plate_layers").resolve()
    for sub in ("plate", "far"):
        (layers / sub).mkdir(parents=True, exist_ok=True)
    for f in ("near.png", "stand.png", "front.png", "foot_row.npy"):
        _common.link(source / f, layers / f)
    for j, k in enumerate(ks, 1):
        _common.link(source / "plate" / f"p_{k:04d}.jpg", layers / "plate" / f"p_{j:04d}.jpg")
        _common.link(source / "far" / f"c_{k:04d}.jpg", layers / "far" / f"c_{j:04d}.jpg")
    if "racks_seq" in shot.free:  # a moving racks card (chain_NM2): the same frame window as the plate
        racks, seq = shot.path("racks", must_exist=False), shot.path("racks_seq").resolve()
        racks.mkdir(parents=True, exist_ok=True)
        for j, k in enumerate(ks, 1):
            _common.link(seq / f"c_{k:04d}.png", racks / f"c_{j:04d}.png")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    shot, args = _common.load(("rap_6547",), parser=parser)
    n = _common.frames(shot)
    d = shot.path("shot_dir", must_exist=False).resolve()
    layers = shot.path("shot_layers", must_exist=False)
    card, scene, depth = commands(shot, d, layers)
    if args.dry_run:
        for cmd in (card, scene, depth):
            print(" ".join(str(c) for c in cmd))
        return
    lay_plate(shot, layers)
    if not ((d / "fg4k_d1" / "track.json").is_file() and (d / "fg4k_d1" / ("f_%04d.png" % n)).is_file()):
        _common.fresh(d / "fg4k_d1")
        _common.run(card, log=d / "log" / "fg_d1.log")
    for name, cmd, folder in (("env_d1", scene, d / "env4k_d1"), ("depth_d1", depth, d / "depth4k_d1")):
        only = missing(folder, n)
        if only:
            _common.run([*cmd, "--only", "+".join(map(str, only))], log=d / "log" / f"{name}.log")
    _common.stage(args, "finish_rap")


if __name__ == "__main__":
    main()
