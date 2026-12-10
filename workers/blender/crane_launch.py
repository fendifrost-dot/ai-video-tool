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

The lock reads the shot's own still camera off the set's arguments: --F, --prow
and --tilt-cam, and his size from --fg-scale. A flag that is not there takes the
set's own default (terrace_set2.py: 1564.45, 960, 0), so the lock and the set
always describe one camera. The plate camera's height (--H) is in plate_cam's
own position, which the lock reads from the scene.

A keyframed move writes the lens shift as curves. Blender reads a curve again
when the frame renders, so a shift set by hand was thrown away and the picture
came out unlocked while the log said the aim was held (Meditate T1 and B1,
10 Dec 2026). With a lock on, the shift's curves are sampled once and removed.
Before a frame renders the move's own shift goes on the camera, the unlocked
aim is measured there, and the lock's shift replaces it. The rendered frame
keeps that shift until the frame number changes.
"""
import json
import math
import os
import runpy
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from subject_lock import PLATE_H, PLATE_W, plate_to_ndc, sample_lock

LOG_FRAMES = (40, 60, 100, 192)
# The lock point is measured on the 2160×3840 plate. The set's flags are base 1080×1920 numbers. They double at this plate.
# These two are terrace_set2.py's own defaults for a flag that is not sent, not camera 6547's numbers: until 10 Dec 2026
# the row here was 926 (6547's) while the set rendered a shot with no --prow at 960, so that shot's lock aimed 34 base
# rows off the point it was given.
BASE_W = 1080
BASE_H = 1920
DEFAULT_F_BASE = 1564.45
DEFAULT_PROW = 960.0
# A flat-plane stand-in this close to the card barely moves the picture. Farther than this, with no mesh hit, the job stops.
WARN_METRES = 0.10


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
    """Focal length in 2160-wide plate pixels, from the set's --F.

    --F is always the base (1080-wide) focal, so it is always doubled. It used to be read as plate pixels when it
    was 2500 or more, which a long lens on another camera is.
    """
    if raw is None or raw == "":
        return DEFAULT_F_BASE * (PLATE_W / BASE_W)
    return float(raw) * (PLATE_W / BASE_W)


def plate_cy(prow):
    """Principal row in plate pixels, from the set's --prow (a base row). prow 926 is row 1852 here."""
    if prow is None or prow == "":
        prow = DEFAULT_PROW
    return float(prow) * (PLATE_H / BASE_H)


def camera_tilt(raw):
    """Degrees the still camera's lens axis dips, from the set's --tilt-cam. 0 when the flag is not sent."""
    if raw is None or raw == "":
        return 0.0
    return float(raw)


def face_local(col, row, distance, focal, cx, cy, tilt_deg=0.0):
    """The plate pixel on the flat card before any scale, in plate_cam local space.

    plate_cam looks down local -Z. X is to the right of the picture, Y is up.
    `distance` is how far the upright card stands from the lens, measured level (terrace_set2.py --fg-s). On a
    level still camera that is the depth along the lens axis. On one that tilts, the depth of a point changes
    with its row: d = distance / (cos t - y sin t), y down the picture, as the set builds the card.
    """
    fl = float(focal)
    y = (float(row) - float(cy)) / fl
    tilt = math.radians(float(tilt_deg))
    span = float(distance) / max(math.cos(tilt) - y * math.sin(tilt), 0.05)
    return (
        (float(col) - float(cx)) / fl * span,
        -y * span,
        -span,
    )


def read_fg_scale(raw):
    """(scale, pivot) from `--fg-scale scale,px,py,pz`, or None when his card is not scaled."""
    if raw is None or raw == "":
        return None
    parts = [float(part) for part in str(raw).split(",") if part.strip() != ""]
    if len(parts) < 4:
        raise ValueError("fg-scale needs a scale and the floor point x,y,z")
    return parts[0], (parts[1], parts[2], parts[3])


def apply_fg_scale(local, raw):
    """`--fg-scale scale,px,py,pz` shrinks the card about that floor point, in plate_cam local space."""
    read = read_fg_scale(raw)
    if read is None:
        return local
    scale, pivot = read
    return tuple(pivot[i] + scale * (local[i] - pivot[i]) for i in range(3))


def lock_ray(col, row, distance, focal, cx, cy, tilt_deg=0.0, scale=None):
    """The ray that meets him at the plate pixel's own point of his picture, in plate_cam local space.

    Returns (origin, direction). With no scale it is the still camera's ray through the pixel: the set keeps
    every point of his card, flat or relief, on its own ray. A scaled card is the unscaled one made `scale`
    times the size about the floor point, so the pixel's point of him is where that same ray, moved the same
    way, meets the scaled card: it starts at the lens's own scaled position, (1 - scale) x the floor point,
    and keeps its direction. The ray through the pixel from the lens itself would meet a scaled card at
    another part of him.
    """
    direction = face_local(col, row, distance, focal, cx, cy, tilt_deg)
    read = read_fg_scale(scale)
    if read is None:
        return (0.0, 0.0, 0.0), direction
    amount, pivot = read
    return tuple((1.0 - amount) * pivot[i] for i in range(3)), direction


def transform_point(rotation, translation, local):
    """rotation is 3 rows of 3. translation is the plate_cam origin."""
    return tuple(
        rotation[i][0] * local[0] + rotation[i][1] * local[1] + rotation[i][2] * local[2] + translation[i]
        for i in range(3)
    )


def face_world_point(col, row, distance, focal, cx, cy, rotation, translation, scale=None, tilt_deg=0.0):
    """The flat card point. The pass does not enter this."""
    local = apply_fg_scale(face_local(col, row, distance, focal, cx, cy, tilt_deg), scale)
    return transform_point(rotation, translation, local)


def choose_lock_point(plane, hit, gap):
    """Prefer the ray hit on him. The flat plane is only a stand-in, and only a large miss stops the job.

    Returns (point, log line, fatal).
    """
    if hit is not None:
        shown = 0.0 if gap is None else float(gap)
        return hit, f"LOCK_CHECK him {shown:.4f} m", False
    if gap is not None and float(gap) >= WARN_METRES:
        return plane, f"LOCK_CHECK plane {float(gap):.4f} m", True
    if gap is not None:
        return plane, f"LOCK_CHECK plane {float(gap):.4f} m", False
    return plane, "LOCK_CHECK plane no him mesh", False


def point_sidecar(out_dir):
    if not out_dir:
        return None
    parent = os.path.dirname(os.path.abspath(out_dir))
    return os.path.join(parent, "crane_lock_point.json")


def write_sidecar(path, point, gap):
    with open(path, "w", encoding="utf-8") as handle:
        json.dump({"x": point[0], "y": point[1], "z": point[2], "gap": gap}, handle)


def read_sidecar(path):
    if not path or not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8") as handle:
        data = json.load(handle)
    return (float(data["x"]), float(data["y"]), float(data["z"])), data.get("gap")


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


def find_him(scene):
    found = scene.objects.get("him") if hasattr(scene.objects, "get") else None
    if found is not None and found.type == "MESH":
        return found
    for obj in scene.objects:
        if obj.name == "him" and obj.type == "MESH":
            return obj
    return None


def ray_hit_him(scene, plate, local_origin, local_direction):
    """Where a ray given in plate_cam local space (lock_ray) meets the evaluated him mesh."""
    him = find_him(scene)
    if him is None:
        return None
    from mathutils import Vector

    direction = (plate.matrix_world.to_3x3() @ Vector(local_direction))
    if direction.length < 1e-8:
        return None
    direction.normalize()
    origin = plate.matrix_world @ Vector(local_origin)
    depsgraph = None
    try:
        depsgraph = scene.view_layers[0].depsgraph
    except Exception:
        depsgraph = None
    inv = him.matrix_world.inverted()
    local_origin = inv @ origin
    local_direction = inv.to_3x3() @ direction
    if local_direction.length < 1e-8:
        return None
    local_direction.normalize()
    try:
        hit, location, _normal, _index = him.ray_cast(local_origin, local_direction, depsgraph=depsgraph)
    except TypeError:
        hit, location, _normal, _index = him.ray_cast(local_origin, local_direction)
    if not hit:
        return None
    return him.matrix_world @ location


def lock_point_line(world, focal, cy, tilt=0.0, scale=None):
    """The job log's line: the point held, and the camera it was read with. A tilt or a scale is named when set."""
    line = f"LOCK_POINT {world[0]:.4f} {world[1]:.4f} {world[2]:.4f} focal {focal:.2f} cy {cy:.1f}"
    if tilt:
        line += f" tilt {tilt:g}"
    if scale:
        line += f" his size {str(scale).split(',')[0]}"
    return line


def build_world_point(scene, lock):
    """The face, once, from plate_cam. The moving camera is not used."""
    plate = plate_cam_of(scene)
    if plate is None:
        lock_fail("plate_cam is not in this scene, so the lock has no world point")
    if "row" not in lock or "col" not in lock or "distance" not in lock:
        lock_fail("the lock has no plate pixel or no card distance")
    focal = plate_focal(lock.get("focal"))
    cy = plate_cy(lock.get("prow"))
    cx = PLATE_W / 2.0
    tilt = camera_tilt(lock.get("tilt_cam"))
    try:
        local = apply_fg_scale(face_local(lock["col"], lock["row"], lock["distance"], focal, cx, cy, tilt), lock.get("fg_scale"))
        ray_origin, ray_direction = lock_ray(lock["col"], lock["row"], lock["distance"], focal, cx, cy, tilt, lock.get("fg_scale"))
    except ValueError as error:
        lock_fail(str(error))
    from mathutils import Vector

    plane = plate.matrix_world @ Vector(local)
    sidecar = point_sidecar(lock.get("out"))
    saved = read_sidecar(sidecar)
    if saved is not None:
        point, gap = saved
        shown = 0.0 if gap is None else float(gap)
        print(f"LOCK_CHECK sidecar {shown:.4f} m", flush=True)
        world = Vector(point)
    else:
        hit = ray_hit_him(scene, plate, ray_origin, ray_direction)
        gap = None if hit is None else (hit - plane).length
        chosen, note, fatal = choose_lock_point(tuple(plane), None if hit is None else tuple(hit), gap)
        print(note, flush=True)
        if fatal:
            lock_fail(note)
        if hit is not None and sidecar:
            write_sidecar(sidecar, chosen, gap)
        world = Vector(chosen)
    print(lock_point_line(world, focal, cy, tilt, lock.get("fg_scale")), flush=True)
    return world.copy()


SHIFT_PATHS = ("shift_x", "shift_y")


def shift_curves(data):
    """The curves that animate this camera's lens shift, each with the list that owns it.

    Blender 5 keeps curves in the action's layers. Older builds keep them on the action.
    """
    anim = getattr(data, "animation_data", None)
    action = getattr(anim, "action", None) if anim is not None else None
    if action is None:
        return []
    owners = []
    layers = getattr(action, "layers", None) or []
    slot = getattr(anim, "action_slot", None)
    for layer in layers:
        for strip in getattr(layer, "strips", None) or []:
            bag = strip.channelbag(slot) if slot is not None else None
            if bag is not None:
                owners.append(bag.fcurves)
    # A build with both lists holds the same curves in each: read one.
    legacy = getattr(action, "fcurves", None)
    if not layers and legacy is not None:
        owners.append(legacy)
    found = []
    for owner in owners:
        for curve in list(owner):
            if curve.data_path in SHIFT_PATHS:
                found.append((owner, curve))
    return found


def take_over_shift(data, first, last):
    """Sample the keyed lens shift on every frame from first to last, then remove its curves.

    Returns {frame: (shift_x, shift_y)}, or None when the shift is not keyed. A shift that is
    not keyed keeps the value it has now.
    """
    found = shift_curves(data)
    if not found:
        return None
    missing = [path for path in SHIFT_PATHS if path not in {curve.data_path for _, curve in found}]
    if missing:
        raise ValueError(f"the lens shift is keyed on one axis only ({', '.join(missing)} has no curve)")
    held = {"shift_x": float(data.shift_x), "shift_y": float(data.shift_y)}
    lo, hi = int(first), int(last)
    for _, curve in found:
        for point in curve.keyframe_points:
            lo = min(lo, int(point.co[0]))
            hi = max(hi, int(point.co[0]))
    table = {}
    # Every frame is sampled before a curve is removed, so a failed removal leaves a whole table.
    for frame in range(lo, hi + 1):
        now = dict(held)
        for _, curve in found:
            now[curve.data_path] = float(curve.evaluate(frame))
        table[frame] = (now["shift_x"], now["shift_y"])
    for owner, curve in found:
        owner.remove(curve)
    return table


def own_shift(state, frame, current):
    """The move's own lens shift on this frame, with any lock shift from an earlier frame taken off.

    Keyed move: the sampled table. Other moves: the set script's value. The script either never
    writes the shift again (so what is on the camera is the last lock's, and the move's own is the
    one remembered) or writes it fresh each frame (so what is on the camera is the move's own).
    """
    if state.get("shift") is not None:
        return shift_at(state["shift"], frame)
    if state.get("left") is not None and tuple(current) == tuple(state["left"]):
        return state["own"]
    return tuple(current)


def last_lock_frame(lock):
    """The last frame the lock is in effect on, or None when it has no end."""
    keys = lock.get("keys") or []
    if keys:
        return max(int(key["frame"]) for key in keys)
    return lock.get("to")


def shift_at(table, frame):
    """The move's own shift on this frame. A frame outside the table takes the nearest end."""
    if frame in table:
        return table[frame]
    keys = sorted(table)
    return table[keys[0]] if frame < keys[0] else table[keys[-1]]


def hold_shift_by_hand(scene, state):
    """With a lock on, take the lens shift off its curves so a solved shift survives the render.

    The move's own shift is put back when the frame number changes outside a render, as the
    curves did. The frame just rendered keeps the shift it was rendered with.
    Returns a line for the job log, or None when the shift was not keyed.
    """
    import bpy

    cam = scene.camera
    table = take_over_shift(cam.data, scene.frame_start, scene.frame_end)
    state["shift"] = table
    if table is None:
        return None

    def frame_changed(sc, *_):
        if state.get("rendering") or sc.camera is None or state.get("shift") is None:
            return
        # The frame that was just rendered keeps the shift it was rendered with, so what the set
        # script measures after the render is the picture. A new frame gets the move's own shift.
        if state.get("held") == sc.frame_current:
            return
        sc.camera.data.shift_x, sc.camera.data.shift_y = shift_at(state["shift"], sc.frame_current)

    def render_done(*_):
        state["rendering"] = False

    bpy.app.handlers.frame_change_post.append(frame_changed)
    bpy.app.handlers.render_post.append(render_done)
    bpy.app.handlers.render_cancel.append(render_done)
    return f"LOCK_CHECK keyed lens shift taken over on {len(table)} frames, so the aim lock holds in the picture"


def install(wanted, lock):
    import bpy

    original = bpy.ops.render.render
    skip_dir = os.path.join(bpy.app.tempdir or "/tmp", "crane_skip")
    os.makedirs(skip_dir, exist_ok=True)
    state = {"world": None, "prev": None, "prior": None, "logged": set(), "own": None, "left": None, "held": None}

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
        if "shift" not in state:
            try:
                note = hold_shift_by_hand(scene, state)
            except Exception as error:
                lock_fail(f"the keyed lens shift could not be taken over, so the aim lock would not reach the picture: {error}")
            if note:
                print(note, flush=True)
            elif lock.get("keyed"):
                lock_fail("the move has keyframes and no keyed lens shift was found, so the aim lock would not reach the picture")
        if state["shift"] is not None:
            state["rendering"] = True
        if state["world"] is None:
            state["world"] = build_world_point(scene, lock)
        world = state["world"]
        from bpy_extras.object_utils import world_to_camera_view
        # The move's own aim this frame: its own lens shift, with no lock shift on it.
        own = own_shift(state, scene.frame_current, (cam.data.shift_x, cam.data.shift_y))
        state["own"] = own
        state["left"] = None
        state["held"] = None
        cam.data.shift_x, cam.data.shift_y = own
        seen = world_to_camera_view(scene, cam, world)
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
        state["left"] = (cam.data.shift_x, cam.data.shift_y)
        state["held"] = scene.frame_current
        placed = world_to_camera_view(scene, cam, world)
        frame = scene.frame_current
        if (frame in LOG_FRAMES or frame == last_lock_frame(lock)) and frame not in state["logged"]:
            state["logged"].add(frame)
            print(view_line(frame, placed.x, 1.0 - placed.y), flush=True)

    bpy.app.handlers.render_pre.append(render_pre)


def read_set_arguments(lock, rest):
    """What the lock needs from the set's own arguments: the shot's still camera, his size, and the pass folder.

    `rest` is what terrace_set2.py is about to read, so the lock and the set cannot describe two cameras.
    """
    lock["focal"] = peek_option(rest, "--F")
    lock["prow"] = peek_option(rest, "--prow")
    lock["tilt_cam"] = peek_option(rest, "--tilt-cam")
    lock["fg_scale"] = peek_option(rest, "--fg-scale")
    lock["fg_fold"] = peek_option(rest, "--fg-fold")
    lock["keyed"] = "--keys" in rest
    if len(rest) >= 3:
        lock["out"] = rest[2]
    return lock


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
        read_set_arguments(lock, rest)
    sys.argv = ["blender", "--", *rest]
    if wanted or lock:
        install(wanted, lock)
    runpy.run_path(script, run_name="__main__")


if __name__ == "__main__":
    main()
