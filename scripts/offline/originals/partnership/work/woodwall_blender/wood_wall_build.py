"""The wood-and-stone wall with his four bear emblems, BUILT as a room in Blender (Cycles), $0, deterministic.
Fendi, 20 Nov 2026: "I thought you were building that scene in blender from the image I provided of the wall";
21 Nov: "I thought we built that wall out in blender. I asked for that".

Method = the proven showroom lane's (scripts/edit/blender/build_scene.py): the room's surfaces are real geometry and the
picture he sent rides on the wall's own plane, so a camera move has real parallax and the built floor really reflects
the wall and the car. Built here: the wall plane at his picture's measured size (2.29 mm per pixel: emblems 1.6 m
tall), walnut slabs continuing the wall to both sides, the stone skirting, a bulkhead with a lit cove above, a polished
stone tile floor, the ceiling, the room's lights. The grey Benz is the car's own pixels from the scene still, standing as a
card 2.6 m in front of the wall with a blocker under it for its shadow (the showroom lane's car layer). No person.
Camera: his room take's MEASURED camera (lens 1.30 m up, tilted up 7 deg, 62 deg across), 9 m from the wall.
Move: a real dolly-in; the lens widens by 1/(1+p) per frame so the composite's whole-frame push p restores it: the
wall then grows as a wall 9 m away does while he (2.5 m away) grows by 1+p.

usage: Blender -b --factory-startup -P wood_wall_build.py -- <woodwall_blender dir> [--frames 85] [--push 0.04] [--samples 64]
       [--pct 100] [--only FRAME] [--car 1] [--camx 1.2] [--dist 9.0]"""
import json, math, os, sys
import bpy, numpy as np
from mathutils import Vector
argv = sys.argv[sys.argv.index("--") + 1:]; D = argv[0]
opt = {"frames": "85", "push": "0.04", "samples": "64", "pct": "100", "only": "-1", "car": "1", "camx": "0.72", "dist": "9.0", "out": D + "/out"}
for i in range(1, len(argv), 2): opt[argv[i].lstrip("-")] = argv[i + 1]
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
exec(open(D + "/../night_20nov/bear_wall/matlib.py").read(), globals())
L = json.load(open(D + "/layers/layers.json"))
S = 0.0029; PW, PH = L["tall_size"]; FLOOR_ROW = 1255 + L["tall_extra_rows"]; SK = 0.08   # 2.9 mm per pixel: emblems 2.05 m tall
WW, WH = PW * S, FLOOR_ROW * S; TOP = SK + WH; CEIL = TOP + 0.5

def tex_plane(name, img_path, x0, x1, z0, z1, y, uv, alpha=False, strength=1.0):
    me = bpy.data.meshes.new(name); me.from_pydata([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], [], [(0, 1, 2, 3)])
    u0, v0, u1, v1 = uv; uvl = me.uv_layers.new(name="uv")
    for li, c in zip(range(4), [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]): uvl.data[li].uv = c
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); em = nt.nodes.new("ShaderNodeEmission"); tx = nt.nodes.new("ShaderNodeTexImage")
    tx.image = bpy.data.images.load(img_path); tx.extension = "EXTEND"; em.inputs["Strength"].default_value = strength
    nt.links.new(tx.outputs["Color"], em.inputs["Color"])
    if alpha:
        tr = nt.nodes.new("ShaderNodeBsdfTransparent"); mx = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(tx.outputs["Alpha"], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], out.inputs["Surface"]); m.blend_method = "BLEND" if hasattr(m, "blend_method") else None
    else:
        nt.links.new(em.outputs[0], out.inputs["Surface"])
    me.materials.append(m); return o

# ---- the wall: his picture on its own plane, walnut slabs beyond it, skirting, bulkhead with a cove
tex_plane("his_wall", D + "/ref/his_wall_picture_tall.png", -WW / 2, WW / 2, SK, TOP, -0.02, (0.0, 1.0 - FLOOR_ROW / PH, 1.0, 1.0))
walnut = mat_wood("walnut", lin("#3E2A1E"), lin("#1E130D"), gloss=False, scale=0.8)
for side in (-1, 1):
    x = WW / 2
    while x < 9.2:
        w = 0.78
        slab(f"walnut_{side}_{x:.2f}", (side * x if side > 0 else -(x + w), SK, side * (x + w) if side > 0 else -x, TOP), 0.02, 0.002, 2, walnut, 0.006, 0.0)
        x += w
stone = mat_plain("skirting", lin("#1D1A18"), 0.25)
slab("skirting", (-9.6, 0.0, 9.6, SK), 0.035, 0.002, 2, stone, 0.0, 0.0)
dark = mat_plain("bulkhead", lin("#0F0C0A"), 0.85)
slab("bulkhead", (-9.6, TOP, 9.6, CEIL), 0.30, 0.004, 2, dark, 0.0, 0.0)
def plane(name, size, loc, rot, mat):
    bpy.ops.mesh.primitive_plane_add(size=1.0); o = bpy.context.active_object; o.name = name
    o.scale = (size[0], size[1], 1); o.location = loc; o.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.data.materials.append(mat); return o
plane("ceiling", (20, 16), (0, -7.5, CEIL), (math.radians(180), 0, 0), dark)
plane("backing", (20, CEIL), (0, 0.0, CEIL / 2), (math.radians(90), 0, 0), dark)

# ---- polished stone tile floor
fm = M("floor"); bk = fm.n.new("ShaderNodeTexBrick"); bk.offset = 0.0; bk.squash = 1.0
fm.l.new(fm.p, bk.inputs["Vector"])
for k, v in {"Scale": 1.0, "Mortar Size": 0.004, "Mortar Smooth": 0.3, "Bias": 0.0, "Brick Width": 1.2, "Row Height": 1.2}.items(): bk.inputs[k].default_value = v
bk.inputs["Color1"].default_value = (1, 1, 1, 1); bk.inputs["Color2"].default_value = (0.9, 0.9, 0.9, 1); bk.inputs["Mortar"].default_value = (0, 0, 0, 1)
cloud = fm.noise(fm.mapping((1, 1, 1)), 1.3, 6, 0.6, 0.6); vein = fm.noise(fm.mapping((1, 1, 1)), 7.0, 8, 0.7, 2.0)
base = fm.mix(cloud, lin("#1A1715"), lin("#2C2825")); base = fm.mix(fm.math("MULTIPLY", fm.math("POWER", vein, 6.0), 0.5, clamp=True), base, lin("#4A433D"))
tile = fm.n.new("ShaderNodeMixRGB"); tile.blend_type = "MULTIPLY"; tile.inputs[0].default_value = 1.0
fm.l.new(base, tile.inputs[1]); fm.l.new(bk.outputs["Color"], tile.inputs[2]); fm.link(tile.outputs[0], "Base Color")
fm.link(fm.math("ADD", 0.07, fm.math("MULTIPLY", cloud, 0.10)), "Roughness"); fm.link(fm.bump(bk.outputs["Fac"], -0.25, 0.0015), "Normal")
plane("floor", (20, 16), (0, -7.5, 0), (0, 0, 0), fm.mat)

# ---- the Benz: its own pixels as a card, and a blocker for its shadow and the floor's reflection of it
if opt["car"] == "1":
    cx0, cy0, cx1, cy1 = L["car"]; CS = 1.35 / 418.0                         # 1.35 m roof = 418 px in the scene still
    cw, ch = (cx1 - cx0) * CS, (cy1 - cy0) * CS; CX, CY = -0.6, -2.6
    tex_plane("benz", D + "/layers/car.png", CX - cw / 2, CX + cw / 2, -0.03, ch - 0.03, CY, (0, 0, 1, 1), alpha=True, strength=1.25)
    bpy.ops.mesh.primitive_cube_add(size=1.0); b = bpy.context.active_object; b.name = "benz_blocker"
    b.scale = (cw * 0.86, 1.7, 0.55); b.location = (CX + 0.1, CY + 0.95, 0.40); b.visible_camera = False; b.visible_glossy = False
    b.data.materials.append(mat_plain("blocker", (0.02, 0.02, 0.02), 0.9))

# ---- the room's light
def klight(name, kind, loc, target, energy, kelvin, size=(1, 1), spot=None):
    d = bpy.data.lights.new(name, kind); d.energy = energy
    try: d.use_temperature = True; d.temperature = kelvin
    except Exception: t = kelvin / 6500.0; d.color = (min(1.0, 1.0 / t), 1.0, min(1.0, t))
    if kind == "AREA": d.shape = "RECTANGLE"; d.size = size[0]; d.size_y = size[1]
    if kind == "SPOT" and spot: d.spot_size = math.radians(spot); d.spot_blend = 0.7; d.shadow_soft_size = 0.06
    o = bpy.data.objects.new(name, d); scene.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); return o
klight("cove", "AREA", (0.0, -0.36, TOP - 0.02), (0.0, -0.10, 0.0), 340, 3900, (19.0, 0.06))
for x in (-8.0, -6.4, -4.8, 4.8, 6.4, 8.0): klight(f"wash_{x}", "SPOT", (x, -1.5, CEIL - 0.05), (x, -0.02, 1.8), 300, 3900, spot=50)
klight("room", "AREA", (0.5, -6.0, CEIL - 0.05), (0.5, -6.0, 0.0), 420, 4300, (9.0, 5.0))
w = bpy.data.worlds.new("world"); scene.world = w; w.use_nodes = True
next(n for n in w.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.012, 0.010, 0.009, 1)

# ---- his take's camera, with the dolly
if opt.get("mode", "dolly") == "dolly":
    HF = 62.0; F0 = 18.0 / math.tan(math.radians(HF) / 2); NF = int(opt["frames"]); P = float(opt["push"]); DIST = float(opt["dist"])
    cam = bpy.data.cameras.new("take"); cam.sensor_fit = "HORIZONTAL"; cam.sensor_width = 36.0
    co = bpy.data.objects.new("take", cam); scene.collection.objects.link(co); scene.camera = co
    co.rotation_euler = (math.radians(90 + 7.0), 0, 0)
    def pose(i):
        p = P * (i / max(1, NF - 1)); d = 2.5 * p / (1 + p)
        co.location = (float(opt["camx"]), -(DIST - d), 1.30); cam.lens = F0 / (1 + p)
    scene.render.engine = "CYCLES"
    try:
        pr = bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type = "METAL"; pr.get_devices()
        for dv in pr.devices: dv.use = True
        scene.cycles.device = "GPU"
    except Exception as e: print("GPU not set:", e)
    scene.cycles.samples = int(opt["samples"]); scene.cycles.use_adaptive_sampling = True; scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True; scene.cycles.max_bounces = 6; scene.cycles.transparent_max_bounces = 8
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1080; scene.render.resolution_percentage = int(opt["pct"])
    scene.render.image_settings.file_format = "PNG"; scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "Standard"; scene.view_settings.exposure = 0.0
    os.makedirs(opt["out"], exist_ok=True)
    frames = range(NF) if opt["only"] == "-1" else [int(opt["only"])]
    for i in frames:
        pose(i); scene.render.filepath = f"{opt['out']}/f_{i:04d}.png"; bpy.ops.render.render(write_still=True); print("rendered", i)
