"""Luxury close-ups of the bear-head wall for the outfit/wall b-roll montage (Fendi, 20 Nov 2026: "create a b role shot
getting montage close ups of the outfit similar to how the car montage shots are extremely luxury driven capturing close
ups of the wall as well"). Builds the room with bear_wall_build.py (no render), then renders slow macro moves with a
shallow depth of field. $0. Points are on the 1000-px reference grid of bear_maps.py.

usage: Blender -b --factory-startup -P wall_macros.py -- <bear_wall dir> --cam "" --save 0 --out <out>
       [--frames 48] [--samples 48] [--pct 100] [--shots W1,W2,W3,W4] [--hair 1]
"""
import math
import sys

exec(open(sys.argv[sys.argv.index("--") + 1] + "/bear_wall_build.py").read(), globals())

GRID_PX = 2.42 / 1000  # metres per reference-grid pixel (bear_maps WIDTH_M / GW)


def wall_pt(gx, gy, off):
    """world point in front of the bear at grid (gx, gy), off metres out from the wall face"""
    return Vector((X0 + gx * GRID_PX, -(FRONT + 0.06 + off), Z0 - gy * GRID_PX))


# name: (from grid point, to grid point, camera distance from the surface, lens hfov, f-stop, sideways look in deg)
SHOTS = {
    "W1": ((290, 612), (520, 606), 0.30, 30.0, 2.0, -12.0),   # gold piping along the lower-lip seam, slide right
    "W2": ((150, 120), (300, 190), 0.34, 32.0, 2.2, 10.0),    # burgundy into cognac leather over a gold seam
    "W3": ((700, 470), (880, 560), 0.40, 34.0, 2.4, -8.0),    # fur over the walnut slab
    "W4": ((400, 470), (400, 470), 0.70, 36.0, 2.8, 0.0),     # nose and the domed muzzle, slow push-in
}
n = int(opt.get("frames", "48"))
scene.frame_start, scene.frame_end = 1, n
scene.render.fps = 24
scene.render.image_settings.color_depth = "8"
for name in [s for s in opt.get("shots", "W1,W2,W3,W4").split(",") if s]:
    a, b, dist, hfov, fstop, yaw = SHOTS[name]
    cam = bpy.data.cameras.new(name); cam.sensor_fit = "HORIZONTAL"; cam.sensor_width = 36.0
    cam.lens = 18.0 / math.tan(math.radians(hfov) / 2)
    cam.dof.use_dof = True; cam.dof.aperture_fstop = fstop
    o = bpy.data.objects.new(name, cam); scene.collection.objects.link(o)
    scene.camera = o
    o.rotation_euler = (math.radians(90), 0, math.radians(yaw))
    if a == b:  # push in
        p0, p1 = wall_pt(*a, dist), wall_pt(*a, dist * 0.6)
    else:
        p0, p1 = wall_pt(*a, dist), wall_pt(*b, dist)
    cam.dof.focus_distance = dist + 0.04
    o.location = p0; o.keyframe_insert("location", frame=1)
    o.location = p1; o.keyframe_insert("location", frame=n)
    if a == b:
        cam.dof.focus_distance = dist + 0.04; cam.dof.keyframe_insert("focus_distance", frame=1)
        cam.dof.focus_distance = dist * 0.6 + 0.04; cam.dof.keyframe_insert("focus_distance", frame=n)
    scene.render.filepath = f"{opt['out']}/{name}_####"
    bpy.ops.render.render(animation=True)
    print("wrote", name)
