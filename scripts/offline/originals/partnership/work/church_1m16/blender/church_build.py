"""The stained-glass church, BUILT as a room in Blender (Cycles), $0, deterministic.
Fendi, 21 Nov 2026: "Switch to stained glass church scene (amazing church and rebuild in blender)".
Method = the wood-wall room's (wood_wall_build.py): the room's surfaces are real geometry and the wall's picture rides on
the wall's own plane at its measured size. The picture is a straight-on elevation of the side wall of St. James Chapel,
Chicago (Gemini still aa758fc0, asked for by name; 2752x1536 = 18.0 x 10.05 m, ESTIMATE from the blind arcade: 2.2 m).
Built here: the wall plane (its glass also LIGHTS the room: non-camera rays see the glass 6x brighter), a polished
limestone tile floor that reflects the glass, a dark timber ceiling, one oak pew back across the foreground (the camera
stands behind the last pew; named front_*, so it can be rendered alone and laid over him), warm pendant light over
the aisle. No person.
usage (through church_full.py): Blender -b --factory-startup -P church_full.py -- <blender dir> --pass env|card|shadow|refl|front --out DIR ..."""
import json, math, os, sys
import bpy, numpy as np
from mathutils import Vector
argv = sys.argv[sys.argv.index("--") + 1:]; D = argv[0]
opt = {"samples": "96", "pct": "100", "out": D + "/out", "dist": "12.0", "camx": "0.0", "pew": "2.2", "glass": "6.0", "warm": "1.0"}
for i in range(1, len(argv), 2): opt[argv[i].lstrip("-")] = argv[i + 1]
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
exec(open(D + "/../../night_20nov/bear_wall/matlib.py").read(), globals())
WW = 18.0; WH = WW * 1536 / 2752; CEIL = 11.0; DIST = float(opt["dist"])

# ---- the wall: the elevation on its own plane; the glass is the room's light
me = bpy.data.meshes.new("church_wall"); me.from_pydata([(-WW / 2, 0, 0), (WW / 2, 0, 0), (WW / 2, 0, WH), (-WW / 2, 0, WH)], [], [(0, 1, 2, 3)])
uvl = me.uv_layers.new(name="uv")
for li, c in zip(range(4), [(0, 0), (1, 0), (1, 1), (0, 1)]): uvl.data[li].uv = c
wall = bpy.data.objects.new("church_wall", me); scene.collection.objects.link(wall)
m = bpy.data.materials.new("church_wall"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
out = nt.nodes.new("ShaderNodeOutputMaterial"); em = nt.nodes.new("ShaderNodeEmission"); tx = nt.nodes.new("ShaderNodeTexImage")
tx.image = bpy.data.images.load(D + "/ref/church_wall_elevation.jpg"); tx.extension = "EXTEND"
hsv = nt.nodes.new("ShaderNodeSeparateColor"); hsv.mode = "HSV"; nt.links.new(tx.outputs["Color"], hsv.inputs[0])
ramp = nt.nodes.new("ShaderNodeMapRange"); ramp.inputs["From Min"].default_value = 0.40; ramp.inputs["From Max"].default_value = 0.65
nt.links.new(hsv.outputs[1], ramp.inputs["Value"])                                  # saturation: the glass
lp = nt.nodes.new("ShaderNodeLightPath")
k = nt.nodes.new("ShaderNodeMath"); k.operation = "MULTIPLY"; k.inputs[1].default_value = float(opt["glass"]) - 1.0; nt.links.new(ramp.outputs[0], k.inputs[0])
a1 = nt.nodes.new("ShaderNodeMath"); a1.operation = "ADD"; a1.inputs[1].default_value = 1.0; nt.links.new(k.outputs[0], a1.inputs[0])   # 1 .. glass
mixs = nt.nodes.new("ShaderNodeMix"); mixs.data_type = "FLOAT"
nt.links.new(lp.outputs["Is Camera Ray"], mixs.inputs[0]); nt.links.new(a1.outputs[0], mixs.inputs[2]); mixs.inputs[3].default_value = 1.0
nt.links.new(mixs.outputs[0], em.inputs["Strength"]); nt.links.new(tx.outputs["Color"], em.inputs["Color"]); nt.links.new(em.outputs[0], out.inputs["Surface"])
me.materials.append(m)

def plane(name, size, loc, rot, mat):
    bpy.ops.mesh.primitive_plane_add(size=1.0); o = bpy.context.active_object; o.name = name
    o.scale = (size[0], size[1], 1); o.location = loc; o.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.data.materials.append(mat); return o
def box(name, lo, hi, mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0); o = bpy.context.active_object; o.name = name
    o.scale = tuple(h - l for l, h in zip(lo, hi)); o.location = tuple((l + h) / 2 for l, h in zip(lo, hi))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.data.materials.append(mat); return o
dark = mat_plain("timber_dark", lin("#120D0A"), 0.8)
plane("ceiling", (30, 30), (0, -10, CEIL), (math.radians(180), 0, 0), dark)
stone_side = mat_plain("stone_side", lin("#6E675E"), 0.85)
for sx in (-1, 1): plane(f"side_{sx}", (30, CEIL), (sx * 14.0, -10, CEIL / 2), (math.radians(90), 0, math.radians(90)), stone_side)
plane("back", (30, CEIL), (0, -24, CEIL / 2), (math.radians(90), 0, 0), dark)

# ---- polished limestone tile floor, 0.6 m tiles laid square, a darker border course every fifth
fm = M("floor"); bk = fm.n.new("ShaderNodeTexBrick"); bk.offset = 0.0; bk.squash = 1.0
fm.l.new(fm.p, bk.inputs["Vector"])
for kk, v in {"Scale": 1.0, "Mortar Size": 0.004, "Mortar Smooth": 0.3, "Bias": 0.0, "Brick Width": 0.6, "Row Height": 0.6}.items(): bk.inputs[kk].default_value = v
bk.inputs["Color1"].default_value = (1, 1, 1, 1); bk.inputs["Color2"].default_value = (0.82, 0.82, 0.82, 1); bk.inputs["Mortar"].default_value = (0.05, 0.05, 0.05, 1)
cloud = fm.noise(fm.mapping((1, 1, 1)), 1.6, 6, 0.6, 0.6); vein = fm.noise(fm.mapping((1, 1, 1)), 9.0, 8, 0.7, 2.0)
base = fm.mix(cloud, lin("#5E5C59"), lin("#85827D")); base = fm.mix(fm.math("MULTIPLY", fm.math("POWER", vein, 6.0), 0.5, clamp=True), base, lin("#3A3836"))
tile = fm.n.new("ShaderNodeMixRGB"); tile.blend_type = "MULTIPLY"; tile.inputs[0].default_value = 1.0
fm.l.new(base, tile.inputs[1]); fm.l.new(bk.outputs["Color"], tile.inputs[2]); fm.link(tile.outputs[0], "Base Color")
fm.link(fm.math("ADD", 0.05, fm.math("MULTIPLY", cloud, 0.09)), "Roughness"); fm.link(fm.bump(bk.outputs["Fac"], -0.25, 0.0012), "Normal")
plane("floor", (30, 30), (0, -10, 0), (0, 0, 0), fm.mat)

# ---- one oak pew back across the foreground, PEW metres in front of the lens (front_* = the layer laid over him)
oak = mat_wood("oak", lin("#5A3A22"), lin("#2B1A0E"), gloss=False, scale=1.2)
py = -DIST + float(opt["pew"]); PH = 0.95
for n, (x0, x1) in enumerate(((-9.0, 9.0),)):                                    # one long pew right across the frame (the camera stands behind it)
    box(f"front_back_{n}", (x0, py - 0.02, 0.12), (x1, py + 0.02, PH - 0.05), oak)
    box(f"front_rail_{n}", (x0 - 0.01, py - 0.045, PH - 0.05), (x1 + 0.01, py + 0.045, PH), oak)
    box(f"front_ledge_{n}", (x0, py - 0.14, PH - 0.30), (x1, py - 0.02, PH - 0.27), oak)
    box(f"front_lip_{n}", (x0, py - 0.15, PH - 0.30), (x1, py - 0.14, PH - 0.20), oak)
    x = x0 + 0.45
    while x < x1 - 0.2:
        box(f"front_stile_{n}_{x:.2f}", (x - 0.035, py - 0.03, 0.12), (x + 0.035, py - 0.02, PH - 0.05), oak); x += 0.9
rng = np.random.default_rng(7)
for k_, bx in enumerate((-2.6, -2.45, -1.2, 0.35, 0.5, 1.9, 3.1, 3.25)):         # hymnals standing in the rack
    col = (lin("#5B1414"), lin("#101826"), lin("#1E1A17"))[k_ % 3]; h_ = 0.19 + 0.02 * rng.random()
    box(f"front_book_{k_}", (bx, py - 0.135, PH - 0.27), (bx + 0.035 + 0.01 * rng.random(), py - 0.03, PH - 0.27 + h_), mat_plain(f"book_{k_}", col, 0.6))

# ---- light: the glass itself (above), warm pendants over the aisle, a little bounce
def klight(name, kind, loc, target, energy, kelvin, size=(1, 1), spot=None):
    d = bpy.data.lights.new(name, kind); d.energy = energy
    try: d.use_temperature = True; d.temperature = kelvin
    except Exception: t = kelvin / 6500.0; d.color = (min(1.0, 1.0 / t), 1.0, min(1.0, t))
    if kind == "AREA": d.shape = "RECTANGLE"; d.size = size[0]; d.size_y = size[1]
    if kind == "SPOT" and spot: d.spot_size = math.radians(spot); d.spot_blend = 0.8; d.shadow_soft_size = 0.12
    o = bpy.data.objects.new(name, d); scene.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); return o
WK = float(opt["warm"]); KEY = float(opt.get("key", "900")); KT = float(opt.get("kt", "6800"))
# Fendi, 22 Nov 2026: "Change the lighting of the scene to match me": his wall take is lit by soft daylight from a window on
# camera LEFT (white 163,161,157), so the church gets a big soft daylight key from camera left and a daylight fill from above,
# set so a white card where he stands reads as his take's white; the warm pendants are only a trace.
klight("day_key", "AREA", (-7.5, -DIST + 2.5, 5.5), (-0.2, -DIST + 4.7, 1.2), KEY, KT, (5.0, 4.0))
klight("day_fill", "AREA", (1.0, -DIST + 3.0, 8.5), (0.0, -DIST + 5.0, 0.0), KEY * 0.45, KT, (12.0, 6.0))
for x in (-6.0, -2.0, 2.0, 6.0): klight(f"pendant_{x}", "SPOT", (x, -DIST + 5.2, 6.5), (x, -DIST + 5.0, 0.0), 120 * WK, 3400, spot=70)
w = bpy.data.worlds.new("world"); scene.world = w; w.use_nodes = True
next(n for n in w.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.010, 0.010, 0.014, 1)
