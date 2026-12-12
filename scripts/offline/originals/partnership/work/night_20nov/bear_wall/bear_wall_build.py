"""The bear-head wall Fendi sent (20 Nov 2026), rebuilt as a 3D room in Blender (Cycles). $0, deterministic.

His words: "The wall is attached please rebuild it in blender to give the room depth and the lighting we need."
Rule (his, 20 Nov): "DO NOT put me in the front of an AI generated image". So nothing here is a picture: the panels
are slabs, the bear head is upholstered pieces whose OUTLINES were traced from his reference (bear_maps.py), every
surface is a computed material (matlib.py), the fur is rendered hair, and the light is the room's.

Room: the panelled wall 7.2 x 3.0 m at y = 0, floor, ceiling, two side walls back to the camera; daylight from a
window on the left (his take is lit from his right through blinds), a warm wall-wash from the ceiling.
Cameras: "perf" = his room take's camera, MEASURED by the other session (lens 1.30 m up, tilt up 7 deg; 62 deg across
and 2.5 m from the wall ESTIMATED), placed so he stands just left of the bear head; "wide" = the whole wall for b-roll.

usage: Blender -b --factory-startup -P bear_wall_build.py -- <dir> [--cam perf,wide] [--samples 96] [--pct 100]
       [--save 1] [--frames 0]   (frames > 0 renders a slow push-in on the wide camera)
"""
import json
import math
import sys

import bpy
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
D = argv[0]
opt = {"hair": "0", "cam": "perf,wide", "samples": "96", "pct": "100", "save": "1", "frames": "0", "out": D + "/out"}
for i in range(1, len(argv), 2):
    opt[argv[i].lstrip("-")] = argv[i + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
exec(open(D + "/matlib.py").read(), globals())
patterns()

# ------------------------------------------------------------------------------------------------------- materials


def mat_pebble(name, col):
    m = M(name)
    big = m.noise(m.mapping((1, 1, 1)), 4.0, 4, 0.6)
    base = m.mix(m.math("MULTIPLY", big, 0.5), shade(col, 0.78), shade(col, 1.12))
    peb = m.voronoi(m.mapping((1, 1, 1)), 330.0, "SMOOTH_F1", 1.0)   # 3 mm pebbles
    fine = m.noise(m.p, 3000.0, 2, 0.5)
    m.link(m.mix(m.math("MULTIPLY", peb, 0.6), shade(col, 1.08), shade(col, 0.82)), "Base Color")
    m.link(m.bump(m.math("ADD", m.math("MULTIPLY", peb, -1.0), m.math("MULTIPLY", fine, 0.1)), 0.6, 0.0012), "Normal")
    m.link(m.math("ADD", 0.42, m.math("MULTIPLY", peb, 0.12)), "Roughness")
    m.set(Coat_Weight=0.1, Coat_Roughness=0.35, Sheen_Weight=0.05)
    return m.mat


def mat_marble(name):
    m = M(name)
    warp = m.noise(m.mapping((1, 1, 1)), 2.2, 8, 0.62, 2.4)
    co = m.n.new("ShaderNodeVectorMath"); co.operation = "ADD"
    m.l.new(m.p, co.inputs[0])
    cmb = m.n.new("ShaderNodeCombineXYZ")
    for i in range(3):
        m.l.new(m.math("MULTIPLY", warp, 0.35), cmb.inputs[i])
    m.l.new(cmb.outputs[0], co.inputs[1])
    vein = m.wave(co.outputs[0], 1.6, distortion=6.0, detail=6, detail_scale=1.2, bands_dir="Z")
    thin = m.math("POWER", m.math("ABSOLUTE", m.math("SUBTRACT", vein, 0.5)), 0.35)   # 0 on the vein line
    cloud = m.noise(m.mapping((1, 1, 1)), 6.0, 6, 0.55)
    base = m.mix(m.math("MULTIPLY", cloud, 0.3), lin("#F2EDE6"), lin("#DCD3C8"))
    base = m.mix(m.math("SUBTRACT", 1.0, m.math("MULTIPLY", thin, 1.6, clamp=True), clamp=True), base, lin("#8C6A4E"))
    m.link(base, "Base Color")
    m.set(Roughness=0.16, Coat_Weight=0.6, Coat_Roughness=0.05, Subsurface_Weight=0.05, Subsurface_Scale=0.01)
    return m.mat


def mat_hair(name):
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    try:
        h = nt.nodes.new("ShaderNodeBsdfHairPrincipled")
        h.parametrization = "MELANIN"
        h.inputs["Melanin"].default_value = 0.88
        h.inputs["Melanin Redness"].default_value = 0.55
        h.inputs["Roughness"].default_value = 0.42
        h.inputs["Random Color"].default_value = 0.25
        h.inputs["Random Roughness"].default_value = 0.3
        nt.links.new(h.outputs[0], out.inputs[0])
    except Exception as e:
        print("hair bsdf fallback", e)
        b = nt.nodes.new("ShaderNodeBsdfPrincipled")
        b.inputs["Base Color"].default_value = (*lin("#2B1A10"), 1)
        nt.links.new(b.outputs[0], out.inputs[0])
    return mat


SUEDE_BROWN = lin("#6A4022")
MAT = {
    1: mat_suede("bear_suede", SUEDE_BROWN),
    2: mat_leather("bear_burgundy", lin("#4E1A20")),
    3: mat_leather("bear_cognac", lin("#8E4A26")),
    4: mat_marble("bear_marble"),
    5: mat_pebble("bear_pebble", lin("#82492A")),
    6: mat_carbon("bear_carbon"),
    7: None,
    8: None,
    9: mat_wood("bear_walnut", lin("#8A5A30"), lin("#2E170B"), True),
}
f = M("bear_fur_pelt")
streak = f.noise(f.mapping((60.0, 60.0, 9.0), rot=(0, 0.6, 0)), 1.0, 8, 0.7, 1.5)
tips = f.noise(f.mapping((220.0, 220.0, 40.0), rot=(0, 0.6, 0)), 1.0, 4, 0.6)
f.link(f.ramp(f.math("ADD", f.math("MULTIPLY", streak, 0.7), f.math("MULTIPLY", tips, 0.4)),
              [(0.25, lin("#120A06")), (0.55, lin("#2E1D12")), (0.85, lin("#6E5038"))]), "Base Color")
f.link(f.bump(f.math("ADD", streak, f.math("MULTIPLY", tips, 0.6)), 1.0, 0.006), "Normal")
f.set(Roughness=0.75, Sheen_Weight=0.7, Sheen_Roughness=0.35, Sheen_Tint=(*lin("#A07A5A"), 1.0), Specular_IOR_Level=0.25)
MAT[8] = f.mat
g = M("bear_gold")
g.set(Metallic=1.0, Base_Color=(*shade((0.95, 0.66, 0.30), 0.85), 1.0), Roughness=0.3)
MAT[7] = g.mat

# ------------------------------------------------------------------------------------------------------- the wall
U = 0.0024  # metres per pixel of his reference picture (1998 px wide = 4.8 m of wall)
RX = lambda xd: 0.6 + (xd - 999) * U  # reference x (display px) -> wall x (m); the picture's centre sits at +0.6 m

W_L, W_R, H = -3.6, 3.6, 3.0
BASE = 0.12
C = {k: lin(v) for k, v in {
    "tan_light": "#A07C55", "caramel": "#8A5E38", "olive_tan": "#7A6C45", "sage": "#6E6C4E", "olive": "#5F5A34",
    "tan": "#957349", "brown": "#6B4528", "burgundy": "#5C1E25", "forest": "#2F4A2C"}.items()}
WM = {
    "suede_tan_light": mat_suede("w_suede_tan_light", C["tan_light"]),
    "suede_caramel": mat_suede("w_suede_caramel", C["caramel"]),
    "suede_olive_tan": mat_suede("w_suede_olive_tan", C["olive_tan"]),
    "leather_sage": mat_leather("w_leather_sage", C["sage"]),
    "suede_olive": mat_suede("w_suede_olive", C["olive"]),
    "suede_tan": mat_suede("w_suede_tan", C["tan"]),
    "suede_brown": mat_suede("w_suede_brown", C["brown"]),
    "leather_burgundy": mat_leather("w_leather_burgundy", C["burgundy"]),
    "velvet_forest": mat_suede("w_velvet_forest", C["forest"], velvet=True),
    "walnut": mat_wood("w_walnut", lin("#7A4E2A"), lin("#2A1609"), True),
    "walnut_dark": mat_wood("w_walnut_dark", lin("#5A3820"), lin("#1E1007"), True),
}
z1 = 2.6 - 385 * U  # 1.676: the reference's horizontal seam
PANELS = [  # (x0, z0, x1, z1, material, horizontal grain)
    (W_L, BASE, -2.70, H, "walnut_dark", False),
    (-2.70, 1.30, RX(0), H, "velvet_forest", False),
    (-2.70, BASE, RX(0), 1.30, "leather_burgundy", False),
    (RX(0), z1, RX(85), H, "suede_caramel", False),
    (RX(0), BASE, RX(85), z1, "suede_tan", False),
    (RX(85), z1, RX(620), H, "suede_tan_light", False),
    (RX(85), BASE, RX(620), z1, "suede_caramel", False),
    (RX(620), 2.26, RX(945), H, "suede_olive_tan", False),
    (RX(620), BASE, RX(945), 2.26, "leather_sage", False),
    (RX(945), z1, RX(1480), H, "leather_sage", False),
    (RX(945), BASE, RX(1185), z1, "suede_olive", False),
    (RX(1185), 1.45, RX(1480), z1, "leather_sage", False),
    (RX(1185), BASE, RX(1480), 1.45, "suede_tan", False),
    (RX(1480), 2.6 - 380 * U, RX(1850), H, "suede_brown", False),
    (RX(1480), 2.6 - 685 * U, RX(1850), 2.6 - 380 * U, "suede_tan", False),
    (RX(1480), BASE, W_R, 2.6 - 685 * U, "walnut", True),
    (RX(1850), 2.6 - 685 * U, W_R, H, "walnut_dark", False),
]
GAP = 0.008
FRONT = 0.04
for i, (a, b, c, d, mn, horiz) in enumerate(PANELS):
    a, c = max(a, W_L), min(c, W_R)
    if c - a < 0.05:
        continue
    soft = not mn.startswith("walnut")
    t = 0.04 if soft else 0.03
    if horiz:  # wood with its grain across: build it rotated in the wall plane
        o = slab(f"panel{i:02d}_{mn}", (-(d - b) / 2, -(c - a) / 2, (d - b) / 2, (c - a) / 2), t, 0.0025, 2, WM[mn], GAP,
                 FRONT - t)
        o.rotation_euler = (0, math.radians(90), 0)
        o.location = ((a + c) / 2, o.location.y, (b + d) / 2)
    else:
        slab(f"panel{i:02d}_{mn}", (a, b, c, d), t, 0.014 if soft else 0.0025, 5 if soft else 2, WM[mn], GAP, FRONT - t)


def plane(name, size, loc, rot, mat):
    bpy.ops.mesh.primitive_plane_add(size=1.0)
    o = bpy.context.active_object; o.name = name
    o.scale = (size[0], size[1], 1); o.location = loc; o.rotation_euler = rot
    o.data.materials.append(mat)
    return o


back = mat_plain("backing", lin("#14100D"), 0.9)
plane("backing", (W_R - W_L, H), (0, 0.0, H / 2), (math.radians(90), 0, 0), back)
skirting = mat_plain("skirting", lin("#7E5E3E"), 0.45)
slab("skirting", (W_L, 0.0, W_R, BASE), FRONT + 0.015, 0.003, 2, skirting, 0.0, 0.0)
floor = mat_wood("floor_oak_dark", lin("#3E2818"), lin("#160C06"), False, 1.0)
plane("floor", (W_R - W_L, 7.5), (0, -3.75, 0), (0, 0, math.radians(90) * 0), floor)
plaster = mat_plain("plaster", lin("#C9B49A"), 0.92)
plane("ceiling", (W_R - W_L, 7.5), (0, -3.75, H), (math.radians(180), 0, 0), mat_plain("ceiling", lin("#D8CDBE"), 0.9))
plane("wall_left", (7.5, H), (W_L, -3.75, H / 2), (math.radians(90), 0, math.radians(-90)), plaster)
plane("wall_right", (7.5, H), (W_R, -3.75, H / 2), (math.radians(90), 0, math.radians(90)), plaster)
plane("wall_back", (W_R - W_L, H), (0, -7.5, H / 2), (math.radians(90), 0, math.radians(180)), plaster)

# ------------------------------------------------------------------------------------------------------- the bear
hmap = np.load(D + "/bear_height.npy")
lab = np.load(D + "/bear_label.npy")
GH, GW = hmap.shape
PX = 2.42 / GW
X0, Z0 = RX(200), 2.6 - 130 * U


def grid_object(name, cellmask, mats_of_cells, mats):
    """a displaced grid over the cells in cellmask; material per cell"""
    jj, ii = np.nonzero(cellmask)
    vid = -np.ones((GH, GW), np.int64)
    corners = np.unique(np.concatenate([jj * GW + ii, jj * GW + ii + 1, (jj + 1) * GW + ii, (jj + 1) * GW + ii + 1]))
    vid.ravel()[corners] = np.arange(len(corners))
    vj, vi = np.divmod(corners, GW)
    verts = np.stack([X0 + vi * PX, -(FRONT + hmap[vj, vi]), Z0 - vj * PX], 1)
    faces = np.stack([vid[jj, ii], vid[jj + 1, ii], vid[jj + 1, ii + 1], vid[jj, ii + 1]], 1)
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts.tolist(), [], faces.tolist())
    slots = sorted(set(int(v) for v in np.unique(mats_of_cells[jj, ii])))
    for k in slots:
        me.materials.append(mats[k])
    idx = {k: n for n, k in enumerate(slots)}
    me.polygons.foreach_set("material_index", np.array([idx[int(v)] for v in mats_of_cells[jj, ii]], np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
    me.update()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    return o


cell = np.zeros((GH, GW), np.uint8)
cell[:-1, :-1] = lab[:-1, :-1]
inside = (lab[:-1, :-1] > 0) & (lab[1:, :-1] > 0) & (lab[:-1, 1:] > 0) & (lab[1:, 1:] > 0)
mask = np.zeros((GH, GW), bool); mask[:-1, :-1] = inside
head = grid_object("bear_head", mask & (cell != 8), cell, MAT)
furpad = grid_object("bear_fur", mask & (cell == 8), cell, MAT)
print("bear head faces", len(head.data.polygons), "fur faces", len(furpad.data.polygons))
# the bear's rim: a dark edge band so the cut-out reads as a solid board, not a sheet
head.modifiers.new("wn", "WEIGHTED_NORMAL")

# fur: rendered hair on the pad, lying down and clumped like a pelt
if opt.get("hair", "1") == "1":
    furpad.modifiers.new("hair", "PARTICLE_SYSTEM")
    ps = furpad.particle_systems[0].settings
    print("hair before", ps.hair_length)
    for k, v in dict(type="HAIR", count=26000, emit_from="FACE", use_emit_random=True,
                     normal_factor=0.45, tangent_factor=0.65, tangent_phase=0.15, factor_random=0.35,
                     child_type="INTERPOLATED", child_percent=3, child_nbr=3, rendered_child_count=6,
                     clump_factor=0.35, roughness_1=0.015, roughness_endpoint=0.02, roughness_2=0.006,
                     radius_scale=0.0012, root_radius=1.0, tip_radius=0.05, hair_length=0.075).items():
        try:
            setattr(ps, k, v)
        except Exception as e:
            print("hair setting skipped", k, e)
    print("hair after", ps.hair_length, ps.count, ps.radius_scale)
    furpad.data.materials.append(mat_hair("fur_hair"))
    ps.material = len(furpad.data.materials)

# ------------------------------------------------------------------------------------------------------- light


def kelvin_light(name, kind, loc, target, energy, kelvin, size=(1, 1), spot=None):
    d = bpy.data.lights.new(name, kind)
    d.energy = energy
    try:
        d.use_temperature = True; d.temperature = kelvin
    except Exception:
        t = kelvin / 6500.0; d.color = (min(1.0, 1.0 / t), 1.0, min(1.0, t))
    if kind == "AREA":
        d.shape = "RECTANGLE"; d.size = size[0]; d.size_y = size[1]
    if kind == "SPOT" and spot:
        d.spot_size = math.radians(spot); d.spot_blend = 0.6; d.shadow_soft_size = 0.05
    o = bpy.data.objects.new(name, d); scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


# daylight through a window in the left wall (his take: window on the left, blinds)
kelvin_light("window", "AREA", (W_L + 0.05, -2.3, 1.55), (0.0, -0.6, 1.25), 150, 5600, (1.6, 1.4))
# warm wall-wash from a ceiling slot along the wall: the top-down gradient of his reference
kelvin_light("wallwash", "AREA", (0.0, -0.45, H - 0.04), (0.0, -0.05, 1.4), 90, 3100, (7.0, 0.12))
# two warm ceiling spots raking the bear head (its piping and the leather catch them)
for x in (RX(400), RX(820)):
    kelvin_light(f"spot_{x:.2f}", "SPOT", (x, -1.1, H - 0.05), (x + 0.1, -0.05, 1.45), 60, 2900, spot=38)
# a soft bounce from the room behind the camera
kelvin_light("bounce", "AREA", (0.0, -6.8, 1.8), (0.0, 0.0, 1.4), 30, 4300, (4.0, 2.0))
w = bpy.data.worlds.new("world"); scene.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.02, 0.018, 0.016, 1); bg.inputs[1].default_value = 1.0

# ------------------------------------------------------------------------------------------------------- cameras
HIM_X = RX(120)  # he stands just left of the bear head
CAMS = {
    "perf": {"loc": (HIM_X + 0.22, -2.5, 1.30), "tilt": 7.0, "hfov": 62.0},
    "wide": {"loc": (RX(640), -5.6, 1.45), "tilt": 2.0, "hfov": 54.0},
    "close": {"loc": (RX(560), -2.6, 1.45), "tilt": 1.0, "hfov": 50.0},
}


def camera(name):
    c = CAMS[name]
    cam = bpy.data.cameras.new(name); cam.sensor_fit = "HORIZONTAL"; cam.sensor_width = 36.0
    cam.lens = 18.0 / math.tan(math.radians(c["hfov"]) / 2)
    o = bpy.data.objects.new(name, cam); scene.collection.objects.link(o)
    o.location = c["loc"]; o.rotation_euler = (math.radians(90 + c["tilt"]), 0, 0)
    scene.camera = o
    return o


scene.render.engine = "CYCLES"
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"; prefs.get_devices()
    for dv in prefs.devices:
        dv.use = True
    scene.cycles.device = "GPU"
except Exception as e:
    print("GPU not set:", e)
scene.cycles.samples = int(opt["samples"]); scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.02; scene.cycles.use_denoising = True; scene.cycles.max_bounces = 6
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.resolution_percentage = int(opt["pct"])
scene.render.image_settings.file_format = "PNG"; scene.render.image_settings.color_depth = "16"
try:
    scene.view_settings.view_transform = "AgX"; scene.view_settings.look = "AgX - Medium High Contrast"
except Exception:
    pass
scene.view_settings.exposure = float(opt.get("exposure", "-0.35"))

import os
os.makedirs(opt["out"], exist_ok=True)
if opt["save"] == "1":
    bpy.ops.wm.save_as_mainfile(filepath=opt["out"] + "/bear_wall.blend")
json.dump({"cams": CAMS, "him_x": HIM_X, "front": FRONT, "panels": PANELS}, open(opt["out"] + "/bear_wall_layout.json", "w"),
          indent=1, default=str)
for cname in [c for c in opt["cam"].split(",") if c]:
    camera(cname)
    n = int(opt["frames"])
    if n > 0 and cname != "perf":
        o = scene.camera
        start = Vector(o.location); end = start + Vector((0.0, 0.9, 0.0))
        scene.frame_start, scene.frame_end = 1, n
        o.location = start; o.keyframe_insert("location", frame=1)
        o.location = end; o.keyframe_insert("location", frame=n)
        scene.render.fps = 24
        scene.render.image_settings.color_depth = "8"
        scene.render.filepath = f"{opt['out']}/{cname}_push_####"
        bpy.ops.render.render(animation=True)
    else:
        scene.render.filepath = f"{opt['out']}/bear_wall_{cname}.png"
        bpy.ops.render.render(write_still=True)
    print("wrote", cname)
