"""One Blender process for a crane pass.

The worker runs:
  blender -b -P crane_launch.py -- <terrace_set2.py> <plate> <clean> <out> [flags]

--frames-list is removed before terrace_set2.py reads its arguments. A render
of the whole animation is replaced with one still per listed frame. Frames
outside the list are not written into the pass folder.

--subject-row, --subject-col, --lock-distance and --lock-json are also
removed. On each rendered frame the subject point (the plate pixel, placed
at his card distance) is projected with
bpy_extras.object_utils.world_to_camera_view. The camera shift is solved so
that point follows the shot's aim lock. The lock is off unless the shot set
one. It does not change the move.
"""
import json
import os
import runpy
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from subject_lock import PLATE_H, PLATE_W, plate_to_ndc, sample_lock


def take_option(argv, name):
    if name not in argv:
        return argv, None
    at = argv.index(name)
    value = argv[at + 1] if at + 1 < len(argv) else ""
    return argv[:at] + argv[at + 2 :], value


def take_frames_list(argv):
    argv, raw = take_option(argv, "--frames-list")
    if raw is None:
        return argv, None
    wanted = {int(part) for part in raw.split(",") if part.strip()}
    return argv, wanted or None


def take_lock(argv):
    argv, raw = take_option(argv, "--lock-json")
    argv, row = take_option(argv, "--subject-row")
    argv, col = take_option(argv, "--subject-col")
    argv, distance = take_option(argv, "--lock-distance")
    if not raw:
        return argv, None
    try:
        spec = json.loads(raw)
    except json.JSONDecodeError:
        return argv, None
    if not isinstance(spec, dict):
        return argv, None
    if row is not None and col is not None:
        spec["row"] = float(row)
        spec["col"] = float(col)
    if distance is not None:
        spec["distance"] = float(distance)
    return argv, spec


def call_render(original, scene, wanted, args, kwargs):
    """Render the listed frames. One animation call must not paint every frame."""
    if not wanted:
        return original(*args, **kwargs)
    if kwargs.get("animation"):
        still = dict(kwargs)
        still["animation"] = False
        still["write_still"] = True
        for frame in sorted(wanted):
            scene.frame_set(frame)
            original(**still)
        return {"FINISHED"}
    if scene.frame_current not in wanted:
        return {"CANCELLED"}
    return original(*args, **kwargs)


def unproject(cam, scene, col, row, distance):
    """The plate pixel, on a card `distance` metres in front of the camera."""
    from mathutils import Vector

    nx, ny = plate_to_ndc(col, row, PLATE_W, PLATE_H)
    frame = list(cam.data.view_frame(scene=scene))
    width = max(v.x for v in frame) - min(v.x for v in frame)
    height = max(v.y for v in frame) - min(v.y for v in frame)
    plane = abs(sum(v.z for v in frame) / len(frame)) or 1.0
    scale = distance / plane
    local = Vector(((nx - 0.5) * width * scale, (ny - 0.5) * height * scale, -distance))
    return cam.matrix_world @ local


def solve_shift(cam, scene, world, goal):
    """Move shift_x/shift_y until world_to_camera_view lands on goal. Sign is measured, not assumed."""
    from bpy_extras.object_utils import world_to_camera_view

    def ndc():
        point = world_to_camera_view(scene, cam, world)
        return point.x, point.y

    x0, y0 = ndc()
    probe = 0.02
    cam.data.shift_x += probe
    x1, _ = ndc()
    cam.data.shift_x -= probe
    cam.data.shift_y += probe
    _, y1 = ndc()
    cam.data.shift_y -= probe
    dx = (x1 - x0) / probe
    dy = (y1 - y0) / probe
    if abs(dx) > 1e-6:
        cam.data.shift_x += (goal[0] - x0) / dx
    if abs(dy) > 1e-6:
        cam.data.shift_y += (goal[1] - y0) / dy
    x2, y2 = ndc()
    if abs(dx) > 1e-6:
        cam.data.shift_x += (goal[0] - x2) / dx
    if abs(dy) > 1e-6:
        cam.data.shift_y += (goal[1] - y2) / dy


def install(wanted, lock):
    import bpy

    original = bpy.ops.render.render
    skip_dir = os.path.join(bpy.app.tempdir or "/tmp", "crane_skip")
    os.makedirs(skip_dir, exist_ok=True)
    state = {"point": None, "prev": None, "prior": None}

    def render(*args, **kwargs):
        return call_render(original, bpy.context.scene, wanted, args, kwargs)

    try:
        bpy.ops.render.render = render
    except Exception as error:
        print("RENDER_GATE", error, flush=True)

    def render_pre(scene):
        if wanted and scene.frame_current not in wanted:
            scene.render.filepath = os.path.join(skip_dir, "skip")
            return
        cam = scene.camera
        if cam is None or lock is None:
            return
        if "row" not in lock or "col" not in lock or "distance" not in lock:
            return
        if state["point"] is None:
            state["point"] = unproject(cam, scene, lock["col"], lock["row"], lock["distance"])
        from bpy_extras.object_utils import world_to_camera_view
        # The move's own aim this frame, with the lock's shift taken off.
        # Reusing frame 1 here pulled every later frame back toward the opening.
        saved = (cam.data.shift_x, cam.data.shift_y)
        cam.data.shift_x = 0.0
        cam.data.shift_y = 0.0
        seen = world_to_camera_view(scene, cam, state["point"])
        cam.data.shift_x, cam.data.shift_y = saved
        unlocked = (seen.x, seen.y)
        # A second render_pre on the same frame must use the same previous frame.
        if state["prev"] and state["prev"]["frame"] == scene.frame_current:
            prior = state["prior"]
        else:
            prior = state["prev"]
        goal = sample_lock(scene.frame_current, lock, unlocked, prior)
        applied = unlocked if goal is None else goal
        state["prior"] = prior
        state["prev"] = {"frame": scene.frame_current, "unlocked": unlocked, "applied": applied}
        if goal is None:
            return
        solve_shift(cam, scene, state["point"], goal)

    bpy.app.handlers.render_pre.append(render_pre)


def main():
    if "--" not in sys.argv:
        raise SystemExit("crane_launch.py needs the terrace script after --")
    split = sys.argv.index("--")
    tail = sys.argv[split + 1 :]
    if not tail:
        raise SystemExit("crane_launch.py needs the terrace script path")
    script, rest = tail[0], tail[1:]
    rest, wanted = take_frames_list(rest)
    rest, lock = take_lock(rest)
    sys.argv = ["blender", "--", *rest]
    if wanted or lock:
        install(wanted, lock)
    runpy.run_path(script, run_name="__main__")


if __name__ == "__main__":
    main()
