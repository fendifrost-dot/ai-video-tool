"""Join Beeble pass folders (one per uploaded part, in order) into one folder, continuous numbering, by links.

usage: merge_passes.py --shot S  (passes_parts: list of {"dir", "first"?, "last"?}, merged_passes)
A part's first/last (its own frame numbers) select a stretch, as chain_NM2.sh did by hand.
"""
import os
import re
from pathlib import Path

import _common

NAME = re.compile(r"(.*_)(\d{6})(\.\w+)$")


def merge(out, parts):
    n0 = 0
    for part in parts:
        src, first, last = Path(part["dir"]), part.get("first", 1), part.get("last")
        count = 0
        for sub in sorted(os.listdir(src)):
            folder = src / sub
            if not folder.is_dir():
                continue
            (out / sub).mkdir(parents=True, exist_ok=True)
            used = 0
            for f in sorted(x for x in os.listdir(folder) if not x.startswith("._")):
                m = NAME.match(f)
                k = int(m[2])
                if k < first or (last is not None and k > last):
                    continue
                _common.link(folder / f, out / sub / ("%s%06d%s" % (m[1], k - first + 1 + n0, m[3])))
                used += 1
            count = max(count, used)
        n0 += count
    return n0


def main():
    shot, _ = _common.load()
    out = _common.fresh_dir(shot.out("merged_passes"))
    parts = [{**p, "dir": str(shot.work / os.path.expanduser(p["dir"]))} for p in shot.free["passes_parts"]]
    print("merged", merge(out, parts), "frames from", len(parts), "parts")


if __name__ == "__main__":
    main()
