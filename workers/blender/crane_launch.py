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


def find_card(scene, cam, distance):
    """The foreground card: a mesh about `distance` metres from the camera, by name when it has one."""
    meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    if not meshes or cam is None:
        return None
    named = [obj for obj in meshes if any(word in obj.name.lower() for word in ("fg", "card", "him", "billboard", "figure"))]
    pool = named or meshes

    def gap(obj):
        delta = obj.matrix_world.translation - cam.matrix_world.translation
        return abs(delta.length - float(distance))

    near = [obj for obj in pool if gap(obj) < max(0.75, float(distance) * 0.35)]
    if not near:
        return None
    return min(near, key=gap)


def attach_face_point(scene, card, local):
    """An empty on the card, so the face point follows the card every frame."""
    import bpy
    from mathutils import Vector

    empty = bpy.data.objects.new("crane_face_point", None)
    scene.collection.objects.link(empty)
    empty.parent = card
    empty.location = Vector(local)
    empty.empty_display_size = 0.02
    return empty


def face_world(scene, empty):
    try:
        depsgraph = scene.view_layers[0].depsgraph
        return empty.evaluated_get(depsgraph).matrix_world.translation.copy()
    except Exception:
        return empty.matrix_world.translation.copy()


def install(wanted, lock):
    import bpy

    original = bpy.ops.render.render
    skip_dir = os.path.join(bpy.app.tempdir or "/tmp", "crane_skip")
    os.makedirs(skip_dir, exist_ok=True)
    state = {"empty": None, "mode": None, "prev": None, "prior": None, "logged": set()}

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
        if state["mode"] is None:
            card = find_card(scene, cam, lock["distance"])
            local = point_on_card(mesh_triangles(card), *plate_uv(lock["col"], lock["row"])) if card is not None else None
            if card is not None and local is not None:
                state["empty"] = attach_face_point(scene, card, local)
                state["mode"] = "card"
                print(f"LOCK_CARD {card.name} local {local[0]:.4f} {local[1]:.4f} {local[2]:.4f}", flush=True)
            else:
                state["mode"] = "camera"
                print("LOCK_CARD none, the point stays a card-distance in front of this frame's camera", flush=True)
        if state["empty"] is not None:
            world = face_world(scene, state["empty"])
        else:
            # This frame's camera, not frame 1. A parented card moves with the crane.
            world = unproject(cam, scene, lock["col"], lock["row"], lock["distance"])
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
    sys.argv = ["blender", "--", *rest]
    if wanted or lock:
        install(wanted, lock)
    runpy.run_path(script, run_name="__main__")


if __name__ == "__main__":
    main()
