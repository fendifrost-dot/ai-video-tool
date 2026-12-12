"""Shared helpers for the Meditate rap chain. No shot values here."""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

GROUP_DIR = Path(__file__).resolve().parent
OFFLINE = GROUP_DIR.parent
REPO = OFFLINE.parents[1]
sys.path.insert(0, str(OFFLINE))
import settings  # noqa: E402

GROUP = GROUP_DIR.name
EDIT = REPO / "scripts" / "edit"
EDIT_BLENDER = EDIT / "blender"
WORKERS_BLENDER = REPO / "workers" / "blender"
PLATE = OFFLINE / "meditate_plate"
METHODS = ("rap_6547", "rap_6550")


def load(methods=METHODS, parser=None, argv=None):
    """Load the shot file for one of the camera methods this script runs."""
    argv = sys.argv[1:] if argv is None else list(argv)
    parser = parser or argparse.ArgumentParser()
    pre = argparse.ArgumentParser(add_help=False)
    pre.add_argument("--shot")
    shot_file = pre.parse_known_args(argv)[0].shot
    method = methods[0]
    if shot_file:
        named = json.loads(Path(shot_file).read_text()).get("method")
        method = named if named in methods else methods[0]
    return settings.load(GROUP, method, argv=argv, parser=parser)


def fresh(path):
    """An output file or folder that must not hold anything yet."""
    path = Path(path)
    if path.is_file() or (path.is_dir() and any(path.iterdir())):
        raise settings.SettingsError(f"output exists, not overwriting: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def fresh_dir(path):
    path = fresh(path)
    path.mkdir(exist_ok=True)
    return path


def link(source, target):
    """A symlink that is never re-pointed."""
    if not os.path.lexists(target):
        os.symlink(source, target)
    elif os.path.realpath(target) != os.path.realpath(source):
        raise settings.SettingsError(f"link exists and points elsewhere: {target}")


def run(cmd, log=None, env=None, cwd=None):
    """Run a tool; with ``log`` its output goes to a new log file."""
    cmd = [str(c) for c in cmd]
    env = {**os.environ, **env} if env else None
    if log is None:
        subprocess.run(cmd, check=True, env=env, cwd=cwd)
        return
    Path(log).parent.mkdir(parents=True, exist_ok=True)
    with open(log, "a") as handle:
        result = subprocess.run(cmd, stdout=handle, stderr=subprocess.STDOUT, env=env, cwd=cwd)
    if result.returncode:
        raise SystemExit(f"{Path(cmd[1] if len(cmd) > 1 else cmd[0]).name} failed, see {log}")


def python(script, *args, **kw):
    run([sys.executable, "-I", script, *args], **kw)


def stage(shot_args, name, **kw):
    """Another script of this chain on the same shot file."""
    extra = ["--work", shot_args.work] if shot_args.work else []
    python(GROUP_DIR / f"{name}.py", "--shot", shot_args.shot, *extra, **kw)


def frames(shot):
    """Number of take frames in the shot (k0..k1 of the camera's MOV)."""
    return int(shot.free["k1"]) - int(shot.free["k0"]) + 1


def models_env(shot):
    return {"AVT_MODELS": str(shot.path("models"))} if "models" in shot.free else {}
