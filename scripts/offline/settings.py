"""Settings loader for the offline methods ported from the Studio and the T7.

Two layers, never mixed:

  method_settings  LOCKED. ``<group>/method_settings/<method>.json`` in the repo. The numbers the approved
                   result was made with. A shot cannot override them; its sha256 is pinned in LOCKS.json.
  free_settings    PER SHOT. A JSON file given with ``--shot``: frame ranges, paths, camera move, labels.

Paths in a shot file may be relative to ``--work`` (or ``$AVT_WORK``). No script holds a shot path.
Outputs are never overwritten: :func:`out` refuses a path that exists.

A shot file looks like ``{"method": "<id>", "free_settings": {...}}``.
"""
import argparse
import hashlib
import json
import os
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LOCKS = ROOT / "LOCKS.json"


class SettingsError(SystemExit):
    pass


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def method_path(group, method):
    return ROOT / group / "method_settings" / f"{method}.json"


def load_method(group, method):
    path = method_path(group, method)
    pinned = json.loads(LOCKS.read_text()).get(path.relative_to(ROOT).as_posix())
    if pinned != sha256(path):
        raise SettingsError(f"{path.name}: does not match the sha256 pinned in LOCKS.json (locked method settings)")
    return json.loads(path.read_text())


class Shot:
    def __init__(self, method_id, method, free, work):
        self.method_id, self.method, self.free, self.work = method_id, method, free, work

    def path(self, key, must_exist=True):
        """A path named in free_settings, resolved against the work root."""
        if key not in self.free:
            raise SettingsError(f"{self.method_id}: free_settings.{key} is required")
        value = Path(os.path.expanduser(str(self.free[key])))
        full = value if value.is_absolute() else self.work / value
        if must_exist and not full.exists():
            raise SettingsError(f"{self.method_id}: free_settings.{key} not found: {full}")
        return full

    def out(self, key):
        """An output path. It must not exist yet: nothing is overwritten."""
        full = self.path(key, must_exist=False)
        if full.exists() and (full.is_file() or any(full.iterdir())):
            raise SettingsError(f"{self.method_id}: output exists, not overwriting: {full}")
        full.parent.mkdir(parents=True, exist_ok=True)
        return full


def load(group, method, argv=None, parser=None):
    """Parse ``--shot``/``--work`` and return (Shot, args)."""
    parser = parser or argparse.ArgumentParser()
    parser.add_argument("--shot", required=True, help="free_settings JSON for this shot")
    parser.add_argument("--work", default=os.environ.get("AVT_WORK"), help="root for relative paths")
    args = parser.parse_args(argv)
    doc = json.loads(Path(args.shot).read_text())
    if doc.get("method") != method:
        raise SettingsError(f"{args.shot}: method is {doc.get('method')!r}, this script runs {method!r}")
    if set(doc) - {"method", "free_settings", "note"}:
        raise SettingsError(f"{args.shot}: only method, free_settings and note are allowed")
    locked = load_method(group, method)
    free = doc.get("free_settings", {})
    clash = sorted(set(free) & set(locked))
    if clash:
        raise SettingsError(f"{args.shot}: {', '.join(clash)} are locked method settings")
    work = Path(os.path.expanduser(args.work or str(Path(args.shot).resolve().parent)))
    return Shot(method, locked, free, work), args


def ffmpeg(name="ffmpeg"):
    found = os.environ.get(f"AVT_{name.upper()}") or shutil.which(name) or f"/opt/homebrew/bin/{name}"
    return found


def blender():
    return os.environ.get("AVT_BLENDER") or shutil.which("blender") or "/Applications/Blender 5.3.app/Contents/MacOS/Blender"


def lock(paths=None):
    """Re-pin method settings. A change here is a change to an approved method and is reviewed as one."""
    files = paths or sorted(ROOT.glob("*/method_settings/*.json"))
    LOCKS.write_text(json.dumps({Path(p).resolve().relative_to(ROOT).as_posix(): sha256(p) for p in files},
                                indent=2) + "\n")


if __name__ == "__main__":
    lock()
