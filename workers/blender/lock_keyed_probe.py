"""Proof, inside Blender, that the aim lock reaches the picture when the lens shift is keyed.

Run by hand on the Studio (it is not part of the worker and makes no picture of the video):
  "/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b --factory-startup -P lock_keyed_probe.py -- <a scratch folder>

A small square sits at the world origin. The camera's lens and lens shift are keyed, as terrace_set2.py keys them on a
move with keyframes. The launcher's own install(), sample_lock() and solve_shift() run; only the world point is given.
Each rendered frame is read back and the square's centre is compared with where the lock should put it. Prints one
PROBE line per check and PROBE PASS or PROBE FAIL at the end.
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crane_launch  # noqa: E402

OUT = sys.argv[sys.argv.index("--") + 1]
SIZE = 200
FRAMES = (1, 3, 5, 8, 10)
TARGET = (0.30, 0.25)
failed = []


def build(keyed):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name in ("render_pre", "render_post", "render_cancel", "frame_change_post"):
        getattr(bpy.app.handlers, name).clear()
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.resolution_x = sc.render.resolution_y = SIZE
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.frame_start, sc.frame_end = 1, 10
    cd = bpy.data.cameras.new("cam")
    co = bpy.data.objects.new("cam", cd)
    sc.collection.objects.link(co)
    sc.camera = co
    co.location = (0, 0, 5)
    me = bpy.data.meshes.new("q")
    me.from_pydata([(-.1, -.1, 0), (.1, -.1, 0), (.1, .1, 0), (-.1, .1, 0)], [], [(0, 1, 2, 3)])
    sc.collection.objects.link(bpy.data.objects.new("q", me))
    cd.shift_x, cd.shift_y, cd.lens = 0.05, -0.02, 50.0
    if keyed:
        for frame, sx, lens in ((1, 0.0, 50.0), (10, 0.1, 80.0)):
            cd.shift_x, cd.shift_y, cd.lens = sx, -0.02, lens
            for path in ("shift_x", "shift_y", "lens"):
                cd.keyframe_insert(path, frame=frame)
            # The set script keys the camera object too; its curves must be left alone.
            co.keyframe_insert("location", frame=frame)
            co.keyframe_insert("rotation_euler", frame=frame)
    return sc, cd


def centre(path):
    image = bpy.data.images.load(path)
    alpha = np.array(image.pixels[:], dtype=np.float32).reshape(SIZE, SIZE, 4)[..., 3]
    bpy.data.images.remove(image)
    rows, cols = np.where(alpha > 0.5)
    return (cols.mean() + 0.5) / SIZE, 1.0 - (rows.mean() + 0.5) / SIZE  # x from the left, y from the top


def run(name, keyed, lock):
    """Render FRAMES. Returns {frame: (centre in the file, shift read straight after the render)}."""
    sc, cd = build(keyed)
    if lock is not None:
        crane_launch.build_world_point = lambda scene, spec: Vector((0, 0, 0))
        crane_launch.install([], dict(lock, keyed=keyed))
    seen = {}
    for frame in FRAMES:
        sc.frame_set(frame)
        path = os.path.join(OUT, f"{name}_{frame:02d}.png")
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        seen[frame] = (centre(path), (cd.shift_x, cd.shift_y))
    return seen


def check(label, got, want, tol=0.006):
    ok = abs(got[0] - want[0]) <= tol and abs(got[1] - want[1]) <= tol
    print(f"PROBE {'ok  ' if ok else 'FAIL'} {label}: {got[0]:.3f}, {got[1]:.3f} (want {want[0]:.3f}, {want[1]:.3f})", flush=True)
    if not ok:
        failed.append(label)


free = run("free_keyed", True, None)
held = run("held_keyed", True, {"x": TARGET[0], "y": TARGET[1], "follow": 100, "from": 1, "to": 10, "blend_in": 0, "blend_out": 0})
for frame in FRAMES:
    check(f"keyed move, lock held, frame {frame}", held[frame][0], TARGET)
eased = run("eased_keyed", True, {"x": TARGET[0], "y": TARGET[1], "follow": 100, "from": 1, "to": 10, "blend_in": 4, "blend_out": 0, "angle_cap": 0})
check("keyed move, blend in, frame 1 is the move's own picture", eased[1][0], free[1][0])
check("keyed move, blend in, frame 8 is on the target", eased[8][0], TARGET)
late = run("late_keyed", True, {"x": TARGET[0], "y": TARGET[1], "follow": 100, "from": 5, "to": 8, "blend_in": 0, "blend_out": 0})
check("keyed move, frame 3 before the lock is the move's own picture", late[3][0], free[3][0])
check("keyed move, frame 5 in the lock is on the target", late[5][0], TARGET)
check("keyed move, frame 10 after the lock is the move's own picture", late[10][0], free[10][0])
moved = [frame for frame in FRAMES if abs(held[frame][1][0] - free[frame][1][0]) < 1e-4]
print(f"PROBE {'ok  ' if not moved else 'FAIL'} the shift read straight after a locked render is the lock's, not the move's (frames still on the move's: {moved})", flush=True)
if moved:
    failed.append("shift after render")
plain_free = run("free_plain", False, None)
plain = run("held_plain", False, {"x": TARGET[0], "y": TARGET[1], "follow": 100, "from": 5, "to": 8, "blend_in": 0, "blend_out": 0})
check("single move, frame 3 before the lock is the move's own picture", plain[3][0], plain_free[3][0])
check("single move, frame 5 in the lock is on the target", plain[5][0], TARGET)
check("single move, frame 10 after the lock is the move's own picture", plain[10][0], plain_free[10][0])
print("PROBE FAIL " + "; ".join(failed) if failed else "PROBE PASS", flush=True)
