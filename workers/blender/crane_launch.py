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

LOG_FRAMES = (40, 60, 100, 192)
# 6547's plate camera, in the 2160×3840 plate the lock point is measured on.
# F 1564.45 and prow 926 are the base 1080×1920 numbers. They double at this plate.
BASE_W = 1080
BASE_H = 1920
DEFAULT_F_BASE = 1564.45
DEFAULT_PROW = 926.0
CHECK_METRES = 0.01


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


def plate_uv(col, row, width=PLATE_W, height=PLATE_H):
    """UV on the card. u is from the left, v is Blender's (0 at the bottom)."""
    return (float(col) / float(width), 1.0 - float(row) / float(height))


def barycentric(uvs, points, u, v):
    """The point inside one UV triangle, or None. points are local (x, y, z)."""
    (a, b, c) = uvs
    (pa, pb, pc) = points
    v0 = (c[0] - a[0], c[1] - a[1])
    v1 = (b[0] - a[0], b[1] - a[1])
    v2 = (u - a[0], v - a[1])
    dot00 = v0[0] * v0[0] + v0[1] * v0[1]
    dot01 = v0[0] * v1[0] + v0[1] * v1[1]
    dot02 = v0[0] * v2[0] + v0[1] * v2[1]
    dot11 = v1[0] * v1[0] + v1[1] * v1[1]
    dot12 = v1[0] * v2[0] + v1[1] * v2[1]
    den = dot00 * dot11 - dot01 * dot01
    if abs(den) < 1e-12:
        return None
    wc = (dot11 * dot02 - dot01 * dot12) / den
    wb = (dot00 * dot12 - dot01 * dot02) / den
    wa = 1.0 - wb - wc
    if min(wa, wb, wc) < -1e-4:
        return None
    return tuple(wa * pa[i] + wb * pb[i] + wc * pc[i] for i in range(3))


def point_on_card(triangles, u, v):
    """Local point on the card mesh for this UV. triangles are ((uv, uv, uv), (p, p, p))."""
    for uvs, points in triangles:
        hit = barycentric(uvs, points, u, v)
        if hit is not None:
            return hit
    return None


def view_line(frame, x, y):
    """x from the left, y from the top, as world_to_camera_view measured them."""
    return f"LOCK_VIEW frame {int(frame)} x {float(x):.4f} y {float(y):.4f}"


def peek_option(argv, name):
    if name not in argv:
        return None
    at = argv.index(name)
    if at + 1 >= len(argv):
        return None
    return argv[at + 1]


def plate_focal(raw):
    """Focal length in 2160-wide plate pixels. A base focal (the 1080-wide one) is doubled."""
    if raw is None or raw == "":
        return DEFAULT_F_BASE * (PLATE_W / BASE_W)
    focal = float(raw)
    if focal < 2500:
        return focal * (PLATE_W / BASE_W)
    return focal


def plate_cy(prow):
    """Principal row in plate pixels. prow 926 on the base frame is row 1852 here."""
    if prow is None or prow == "":
        prow = DEFAULT_PROW
    row = float(prow)
    if row <= BASE_H:
        return row * (PLATE_H / BASE_H)
    return row


def face_local(col, row, distance, focal, cx, cy):
    """The plate pixel on the card, in plate_cam local space.

    plate_cam looks down local -Z. X is to the right of the picture, Y is up.
    `distance` is the card's distance along that axis (horizontal when the plate camera is level).
    """
    span = float(distance)
    fl = float(focal)
    return (
        (float(col) - float(cx)) / fl * span,
        (float(cy) - float(row)) / fl * span,
        -span,
    )


def apply_fg_scale(local, raw):
    """`--fg-scale scale,px,py,pz` shrinks the card about that floor point, in plate_cam local space."""
    if raw is None or raw == "":
        return local
    parts = [float(part) for part in str(raw).split(",") if part.strip() != ""]
    if len(parts) < 4:
        raise ValueError("fg-scale needs a scale and the floor point x,y,z")
    scale, px, py, pz = parts[:4]
    pivot = (px, py, pz)
    return tuple(pivot[i] + scale * (local[i] - pivot[i]) for i in range(3))


def transform_point(rotation, translation, local):
    """rotation is 3 rows of 3. translation is the plate_cam origin."""
    return tuple(
        rotation[i][0] * local[0] + rotation[i][1] * local[1] + rotation[i][2] * local[2] + translation[i]
        for i in range(3)
    )


def face_world_point(col, row, distance, focal, cx, cy, rotation, translation, scale=None):
    """One world point. The pass does not enter this, so env and fg cannot disagree."""
    local = apply_fg_scale(face_local(col, row, distance, focal, cx, cy), scale)
    return transform_point(rotation, translation, local)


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


def mesh_triangles(obj):
    """UV triangles and their local points. Empty when the mesh has no UV."""
    mesh = obj.data
    uv_layer = mesh.uv_layers.active if getattr(mesh, "uv_layers", None) else None
    if uv_layer is None:
        return []
    triangles = []
    for poly in mesh.polygons:
        loops = list(poly.loop_indices)
        uvs = [tuple(uv_layer.data[index].uv) for index in loops]
        points = [tuple(mesh.vertices[mesh.loops[index].vertex_index].co) for index in loops]
        for index in range(1, len(loops) - 1):
            triangles.append(((uvs[0], uvs[index], uvs[index + 1]), (points[0], points[index], points[index + 1])))
    return triangles


def lock_fail(message):
    print(f"LOCK_FAIL {message}", flush=True)
    raise SystemExit(message)


def plate_cam_of(scene):
    found = scene.objects.get("plate_cam") if hasattr(scene.objects, "get") else None
    if found is not None:
        return found
    for obj in scene.objects:
        if obj.name == "plate_cam":
            return obj
    return None


def him_surface(scene, col, row):
    """World point of this plate pixel on the mesh named him, or None when this pass has no card."""
    him = scene.objects.get("him") if hasattr(scene.objects, "get") else None
    if him is None:
        for obj in scene.objects:
            if obj.name == "him":
                him = obj
                break
    if him is None or him.type != "MESH":
        return None
    local = point_on_card(mesh_triangles(him), *plate_uv(col, row))
    if local is None:
        lock_fail("the him mesh has no face at that UV, so the lock cannot check its point")
    from mathutils import Vector
    return him.matrix_world @ Vector(local)


def build_world_point(scene, lock):
    """The face, once, from plate_cam. The moving camera is not used."""
    plate = plate_cam_of(scene)
    if plate is None:
        lock_fail("plate_cam is not in this scene, so the lock has no world point")
    if "row" not in lock or "col" not in lock or "distance" not in lock:
        lock_fail("the lock has no plate pixel or no card distance")
    if lock.get("fg_fold"):
        lock_fail("the card fold is set, and this lock will not guess that bend")
    focal = plate_focal(lock.get("focal"))
    cy = plate_cy(lock.get("prow"))
    cx = PLATE_W / 2.0
    try:
        local = apply_fg_scale(face_local(lock["col"], lock["row"], lock["distance"], focal, cx, cy), lock.get("fg_scale"))
    except ValueError as error:
        lock_fail(str(error))
    world = plate.matrix_world @ __import__("mathutils").Vector(local)
    him = him_surface(scene, lock["col"], lock["row"])
    if him is not None:
        gap = (him - world).length
        print(f"LOCK_CHECK him {gap:.4f} m", flush=True)
        if gap > CHECK_METRES:
            lock_fail(f"the lock point is {gap:.4f} m from the him mesh, which is over {CHECK_METRES:.2f} m")
    print(
        f"LOCK_POINT {world.x:.4f} {world.y:.4f} {world.z:.4f} focal {focal:.2f} cy {cy:.1f}",
        flush=True,
    )
    return world.copy()


def install(wanted, lock):
    import bpy

    original = bpy.ops.render.render
    skip_dir = os.path.join(bpy.app.tempdir or "/tmp", "crane_skip")
    os.makedirs(skip_dir, exist_ok=True)
    state = {"world": None, "prev": None, "prior": None, "logged": set()}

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
        if state["world"] is None:
            state["world"] = build_world_point(scene, lock)
        world = state["world"]
        from bpy_extras.object_utils import world_to_camera_view
        # The move's own aim this frame, with the lock's shift taken off.
        saved = (cam.data.shift_x, cam.data.shift_y)
        cam.data.shift_x = 0.0
        cam.data.shift_y = 0.0
        seen = world_to_camera_view(scene, cam, world)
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
        solve_shift(cam, scene, world, goal)
        placed = world_to_camera_view(scene, cam, world)
        frame = scene.frame_current
        if frame in LOG_FRAMES and frame not in state["logged"]:
            state["logged"].add(frame)
            print(view_line(frame, placed.x, 1.0 - placed.y), flush=True)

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
    if lock is not None:
        lock["focal"] = peek_option(rest, "--F")
        lock["prow"] = peek_option(rest, "--prow")
        lock["fg_scale"] = peek_option(rest, "--fg-scale")
        lock["fg_fold"] = peek_option(rest, "--fg-fold")
    sys.argv = ["blender", "--", *rest]
    if wanted or lock:
        install(wanted, lock)
    runpy.run_path(script, run_name="__main__")


if __name__ == "__main__":
    main()
