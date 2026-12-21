#!/usr/bin/env python3
"""Pace / tempo review of a local film. $0. Report only. Does not recut."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from guard import GuardError, local_file, studio_scripts

sys.path.insert(0, str(studio_scripts()))
import tempo  # noqa: E402


def review(src: str | Path, *, tail: float = 1.2, window: float = 1.4) -> dict:
    path = local_file(src, "clip")
    report = tempo.analyze(path, tail=tail, window=window)
    report["tool"] = "cinetic.pace"
    report["note"] = "A cue to look is not a quality score. Quiet passages stay unless the edit asks to tighten them."
    report["recut"] = False
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--src", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--tail", type=float, default=1.2)
    parser.add_argument("--window", type=float, default=1.4)
    args = parser.parse_args()
    try:
        report = review(args.src, tail=args.tail, window=args.window)
    except (GuardError, ValueError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
    out = Path(args.out)
    if out.exists() or out.suffix.lower() != ".json":
        print("--out must be a new .json file", file=sys.stderr)
        sys.exit(1)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(out)


if __name__ == "__main__":
    main()
