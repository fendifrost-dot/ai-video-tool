#!/usr/bin/env python3
"""CLI for the Cinetic finishing module. $0. Local files only."""
from __future__ import annotations

import argparse
import sys

import lyric_film
import pace


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)
    titles = sub.add_parser("titles")
    titles.add_argument("--brief", required=True)
    titles.add_argument("--out", required=True)
    titles.add_argument("--song")
    titles.add_argument("--work")
    pace_p = sub.add_parser("pace")
    pace_p.add_argument("--src", required=True)
    pace_p.add_argument("--out", required=True)
    pace_p.add_argument("--tail", type=float, default=1.2)
    args = parser.parse_args()
    if args.cmd == "titles":
        sys.argv = ["lyric_film.py", "--brief", args.brief, "--out", args.out] + (
            ["--song", args.song] if args.song else []
        ) + (["--work", args.work] if args.work else [])
        lyric_film.main()
        return
    sys.argv = ["pace.py", "--src", args.src, "--out", args.out, "--tail", str(args.tail)]
    pace.main()


if __name__ == "__main__":
    main()
