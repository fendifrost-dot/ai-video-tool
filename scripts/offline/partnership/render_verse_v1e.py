"""Run the locked v1e verse compositor (LOCK_v1e.json) without editing it.

The locked file is read, its sha256 is checked, and only its one ``ROOT = '/workspace/...'`` line is replaced in
memory with the tree given in the shot file. It writes caches inside that tree, so point it at a COPY of the tree.
"""
import hashlib
import os
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings

ROOT_LINE = "ROOT = '/workspace/partnership/second_half'"
LOCKED = Path(__file__).resolve().parents[1] / "originals/partnership/lock_v1e_small_inputs/claudia_dx/v1/render_verse_v9look_v1e.py"

shot, _ = settings.load("partnership", "verse_v1e")
m = shot.method
source = LOCKED.read_bytes()
if hashlib.sha256(source).hexdigest() != m["script_sha256"]:
    raise SystemExit(f"{LOCKED.name} is not the locked file")
text = source.decode()
if text.count(ROOT_LINE) != 1:
    raise SystemExit("ROOT line not found exactly once")
root = shot.path("second_half_root")
out = shot.out("output")
stills = shot.out("stills_dir"); stills.mkdir(exist_ok=True)
here = root / "claudia_dx/v1"
os.environ["S07_TAL"] = str(here / "renders/verse_v9look_v1/s07fix/trench_alpha_S07rt_1280_full.npy")
os.environ["BODYPLACE"] = str(here / "renders/verse_v9look_v1/s07fix/probe_need.json")
os.environ["ENC_LOSSLESS"] = m["enc_lossless"]
for name in ("V1E_LMK", "PROBE", "V9DBG"):
    os.environ.pop(name, None)
sys.argv = [str(LOCKED), "--sf0", str(m["sf0"]), "--nf", str(m["frames"]), "--out", str(out),
            "--stills", m["stills"], "--stilldir", str(stills)]
os.chdir(here)
exec(compile(text.replace(ROOT_LINE, f"ROOT = {str(root)!r}"), str(LOCKED), "exec"), {"__name__": "__main__", "__file__": str(LOCKED)})
