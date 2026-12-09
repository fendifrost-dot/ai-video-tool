"""One Blender process for a crane pass.

The worker runs:
  blender -b -P crane_launch.py -- <terrace_set2.py> <plate> <clean> <out> [flags] [--frames-list 1,5,9]

--frames-list is removed before terrace_set2.py reads its arguments. Render calls
whose scene frame is not in that list are skipped, so one launch paints the
sampled frames instead of starting Blender once per frame.
"""
import runpy
import sys


def take_frames_list(argv):
    if "--frames-list" not in argv:
        return argv, None
    at = argv.index("--frames-list")
    raw = argv[at + 1] if at + 1 < len(argv) else ""
    wanted = {int(part) for part in raw.split(",") if part.strip()}
    return argv[:at] + argv[at + 2 :], wanted


def main():
    if "--" not in sys.argv:
        raise SystemExit("crane_launch.py needs the terrace script after --")
    split = sys.argv.index("--")
    tail = sys.argv[split + 1 :]
    if not tail:
        raise SystemExit("crane_launch.py needs the terrace script path")
    script, rest = tail[0], tail[1:]
    rest, wanted = take_frames_list(rest)
    sys.argv = ["blender", "--", *rest]
    if wanted:
        import bpy

        original = bpy.ops.render.render

        def render(*args, **kwargs):
            if bpy.context.scene.frame_current not in wanted:
                return {"CANCELLED"}
            return original(*args, **kwargs)

        bpy.ops.render.render = render
    runpy.run_path(script, run_name="__main__")


if __name__ == "__main__":
    main()
