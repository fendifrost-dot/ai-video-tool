"""The rap chain for one shot, in order. Replaces chain_NM2.sh and chain_T1.sh: the shot's numbers are its file.

Deletes nothing (the originals cleared large intermediates by hand or with rm; do that yourself).
usage: chain.py --shot S [--from STAGE] [--to STAGE] [--dry-run]
"""
import argparse

import _common

STAGES = ["stage_a", "merge_passes", "stage_b", "refs", "render_rap", "perfmatch_rap", "checks_rap"]
# render_rap ends by running finish_rap.


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--from", dest="first", default="stage_a", choices=STAGES)
    parser.add_argument("--to", dest="last", default="checks_rap", choices=STAGES)
    parser.add_argument("--dry-run", action="store_true")
    shot, args = _common.load(("rap_6547",), parser=parser)
    run = STAGES[STAGES.index(args.first):STAGES.index(args.last) + 1]
    if "passes_parts" not in shot.free:
        run = [s for s in run if s != "merge_passes"]
    for name in run:
        print("==", name, flush=True)
        if args.dry_run:
            continue
        if name == "stage_b":
            passes = shot.path("passes") if "passes" in shot.free else shot.path("shot_dir") / "beeble" / "passes"
            got = len([p for p in (passes / "Alpha").glob("Alpha_*.png")]) if passes.is_dir() else 0
            if got != _common.frames(shot):
                raise SystemExit(f"Beeble passes: {got} Alpha frames in {passes}, need {_common.frames(shot)}")
        _common.stage(args, name)
    if args.last != "checks_rap" or args.dry_run:
        return
    d = shot.path("shot_dir")
    out = _common.fresh(d / f"{shot.free['shot_tag']}_graded_d1_song_720.mp4")
    _common.run([_common.settings.ffmpeg(), "-n", "-v", "error", "-framerate", shot.method["fps"], "-i",
                 d / "graded_d1" / "f_%04d.png", "-i", d / "song.wav", "-map", "0:v", "-map", "1:a", "-c:v",
                 "libx264", "-crf", 14, "-preset", "slow", "-pix_fmt", "yuv420p", "-color_primaries", "bt709",
                 "-color_trc", "bt709", "-colorspace", "bt709", "-c:a", "aac", "-b:a", "192k", "-shortest",
                 "-movflags", "+faststart", out])
    print("DONE", out)


if __name__ == "__main__":
    main()
