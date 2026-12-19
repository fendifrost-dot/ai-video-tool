"""[v6: HIS LIGHTS copied from his lighting clip + v5 weapons, 28 Nov 2026] Meditate: the cliffside kung fu hall, built in Blender and rendered EMPTY from Fendi's four take cameras. $0.
usage (Blender 5.3, headless):
  Blender -b --factory-startup -P meditate_hall_build.py -- <tex_dir> <out_dir>
      [--cam 6547|6548|6549|6550] [--frames 72] [--pre 96] [--pct 50] [--samples 32] [--still 0|1] [--save 0|1]
Writes <out_dir>/<cam>/f_0001.png ... (the --still 1 run writes one frame, after the pre-roll).

Place (Fendi, 26 Nov 2026): the cliff hall of choice still dojo_A_cliff with the waterfall garden's autumn colours.
Him: seated at the origin on a low platform, facing +Y. His LEFT is -X (the side cameras 6548 and 6549 stand there and
look toward +X), so the open cliff side is at +X: from the side cameras the mountains are behind him.
Cameras: docs/sync/meditate.cameras.json (ESTIMATES, to be locked by laying each take over its render). The take's
heights are from the floor under his cushion; the cushion sits on the platform, so each camera is raised by PLAT_H.
What is geometry and what is a picture:
  floor, columns, beams, ceiling, walls, railing, platform, lanterns, drum, racks, burners   real geometry, textured
       with Gemini photographs of the real materials (tex_dir), lit by Blender's lights
  mountains and clouds   one Gemini photograph on a far card (emission), 90 m out
  moving   lanterns sway on their cords (fixed-seed curves), their flames flicker; incense smoke rises (volumes);
           maple leaves blow in from the cliff side (particles, wind + turbulence); haze in the sunlight (world volume)
Deterministic: every random draw is seeded.

v3 (27 Nov 2026, Mac Studio): the take's MEASURED camera, levelled, for the full-body Blender lane
(scripts/edit/blender/level_and_place.py puts his cut-out in a level camera at the same lens height).
  --level 1 [--focal-px 1564.45] [--hor 926] [--dist 2.63] [--lens-h 1.0] [--camx -0.056]   (pixels at 1080x1920)
  --pass env (default) | shadow --fg <placed/static_fg> [--him 2.33] [--samples 48]   (shadow: Cycles, s_0000 = no him)
       | front (what stands or flies nearer the camera than him, RGBA)
A cushion is built on the platform where his own cushion lay (he sits on something built in the scene)."""
import math, os, random, sys
import bpy
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index("--") + 1:]
TEX, OUT = argv[:2]
opt = dict(zip(argv[2::2], argv[3::2]))
CAM = opt.get("--cam", "6547"); NF = int(opt.get("--frames", "72")); PRE = int(opt.get("--pre", "96"))
PCT = int(opt.get("--pct", "50")); SAMPLES = int(opt.get("--samples", "32"))
STILL = opt.get("--still", "0") == "1"; SAVE = opt.get("--save", "0") == "1"
rng = random.Random(26112026)
PLAT_H = 0.22

# ---------------------------------------------------------------- scene
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
    try:
        sc.render.engine = eng; break
    except TypeError:
        pass
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 2160, 3840, PCT
try: sc.eevee.shadow_pool_size = "1024"
except Exception as e: print("shadow pool not set:", e)
sc.render.fps = 24
sc.view_settings.view_transform = "AgX"
ee = sc.eevee
for k, v in (("taa_render_samples", SAMPLES), ("use_volumetric_shadows", True), ("volumetric_tile_size", "4"),
             ("volumetric_end", 60.0), ("use_shadows", True), ("use_raytracing", True)):
    try: setattr(ee, k, v)
    except Exception: pass

def img(name):
    p = os.path.join(TEX, name)
    return bpy.data.images.load(p, check_existing=True)

def mat_tex(name, image, scale=(1, 1, 1), rough=0.6, tint=None, bump=0.15, emission=0.0, proj="BOX", spec=0.5):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N = nt.nodes; L = nt.links
    bsdf = N["Principled BSDF"]
    tc = N.new("ShaderNodeTexCoord"); mp = N.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = scale
    tx = N.new("ShaderNodeTexImage"); tx.image = img(image); tx.projection = proj; tx.projection_blend = 0.25
    L.new(tc.outputs["Object"], mp.inputs["Vector"]); L.new(mp.outputs["Vector"], tx.inputs["Vector"])
    col = tx.outputs["Color"]
    if tint:
        mix = N.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"
        ins = {i.identifier: i for i in mix.inputs}; outs = {o.identifier: o for o in mix.outputs}
        ins["Factor_Float"].default_value = 1.0; ins["B_Color"].default_value = (*tint, 1)
        L.new(col, ins["A_Color"]); col = outs["Result_Color"]
    L.new(col, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    try: bsdf.inputs["Specular IOR Level"].default_value = spec
    except Exception: pass
    if bump:
        bw = N.new("ShaderNodeRGBToBW"); bp = N.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump
        bp.inputs["Distance"].default_value = 0.01
        L.new(tx.outputs["Color"], bw.inputs["Color"]); L.new(bw.outputs["Val"], bp.inputs["Height"])
        L.new(bp.outputs["Normal"], bsdf.inputs["Normal"])
    if emission:
        L.new(col, bsdf.inputs["Emission Color"]); bsdf.inputs["Emission Strength"].default_value = emission
    return m

def mat_flat(name, rgb, rough=0.5, metal=0.0, emit=None, emit_s=0.0, alpha=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit: b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = emit_s
    return m

def box(name, size, loc, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True); o.data.materials.append(mat); return o

def cyl(name, r, h, loc, mat, rot=(0, 0, 0), verts=32):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.object; o.name = name; o.data.materials.append(mat)
    bpy.ops.object.shade_smooth(); return o

# ---------------------------------------------------------------- materials (his photographs of real surfaces)
M_FLOOR = mat_tex("floor", "floor.jpeg", scale=(1 / 3.0, 1 / 3.0, 1 / 3.0), rough=0.32, bump=0.25, spec=0.6)
M_COL = mat_tex("column", "column.jpeg", scale=(0.55, 0.55, 0.3), rough=0.45, bump=0.2)
M_BEAM = mat_tex("beam", "beam.jpeg", scale=(0.35, 0.35, 0.6), rough=0.7, bump=0.3)
M_CEIL = mat_tex("ceiling", "beam.jpeg", scale=(0.25, 0.25, 0.25), rough=0.8, tint=(0.16, 0.13, 0.11), bump=0.3)
M_DOOR = mat_tex("door", "lattice_door.jpeg", scale=(1, 1, 1), rough=0.6, bump=0.2, emission=0.25, proj="FLAT")
M_PLASTER = mat_flat("plaster", (0.62, 0.57, 0.5), rough=0.9)
M_WOOD = mat_flat("darkwood", (0.045, 0.026, 0.018), rough=0.38)
M_BRONZE = mat_flat("bronze", (0.35, 0.22, 0.12), rough=0.35, metal=1.0)
M_GOLD = mat_flat("gold", (0.8, 0.55, 0.2), rough=0.3, metal=1.0)
M_SKIN = mat_flat("drumskin", (0.75, 0.66, 0.5), rough=0.7)
M_LANTERN = mat_flat("lantern", (0.3, 0.006, 0.004), rough=0.55, emit=(0.9, 0.035, 0.008), emit_s=0.45)
M_CORD = mat_flat("cord", (0.05, 0.03, 0.02), rough=0.8)
M_STEEL = mat_flat("steel", (0.6, 0.6, 0.62), rough=0.25, metal=1.0)

# ---------------------------------------------------------------- the hall
X0, X1, Y0, Y1, HGT = -9.3, 3.6, -24.0, 9.0, 6.6
fl = box("floor", (X1 - X0 + 1.6, Y1 - Y0, 0.3), ((X0 + X1 + 1.6) / 2, (Y0 + Y1) / 2, -0.15), M_FLOOR)
box("ceiling", (X1 - X0 + 1.6, Y1 - Y0, 0.2), ((X0 + X1 + 1.6) / 2, (Y0 + Y1) / 2, HGT + 1.0), M_CEIL)
ys = [10.0 - 4.0 * i for i in range(9)]                         # column rows every 4 m, y 10 .. -22: he sits between two (y +-2)
for x in (-8.6, -4.2, 2.5):
    for y in ys:
        cyl(f"col_{x}_{y}", 0.34, HGT, (x, y, HGT / 2), M_COL)
        cyl(f"base_{x}_{y}", 0.48, 0.22, (x, y, 0.11), M_PLASTER)
    box(f"beam_long_{x}", (0.45, Y1 - Y0, 0.7), (x, (Y0 + Y1) / 2, HGT + 0.35), M_BEAM)
for y in ys:
    box(f"beam_cross_{y}", (X1 - X0 + 1.2, 0.4, 0.55), ((X0 + X1 + 1.2) / 2, y, HGT + 0.72), M_BEAM)
# left wall (his left, -X): lattice doors with plaster above; far end and the wall behind the front camera the same
def door_mat(axis):
    m = bpy.data.materials.new("door_" + axis); m.use_nodes = True; N = m.node_tree.nodes; Lk = m.node_tree.links
    b = N["Principled BSDF"]; tc = N.new("ShaderNodeTexCoord"); sp = N.new("ShaderNodeSeparateXYZ"); cb = N.new("ShaderNodeCombineXYZ")
    tx = N.new("ShaderNodeTexImage"); tx.image = img("lattice_door.jpeg"); tx.extension = "EXTEND"
    Lk.new(tc.outputs["Generated"], sp.inputs["Vector"])
    Lk.new(sp.outputs["Y" if axis == "y" else "X"], cb.inputs["X"]); Lk.new(sp.outputs["Z"], cb.inputs["Y"])
    Lk.new(cb.outputs["Vector"], tx.inputs["Vector"]); Lk.new(tx.outputs["Color"], b.inputs["Base Color"])
    Lk.new(tx.outputs["Color"], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = 0.35
    b.inputs["Roughness"].default_value = 0.6; return m
M_DOOR_Y, M_DOOR_X = door_mat("y"), door_mat("x")
def door_wall(axis, fixed, a0, a1, face):
    n = int((a1 - a0) / 1.25)
    for i in range(n):
        c = a0 + 0.625 + 1.25 * i
        if axis == "y":
            o = box(f"door_{axis}_{i}_{fixed}", (0.08, 1.2, 3.4), (fixed, c, 1.7), M_DOOR_Y)
        else:
            o = box(f"door_{axis}_{i}_{fixed}", (1.2, 0.08, 3.4), (c, fixed, 1.7), M_DOOR_X)
    if axis == "y":
        box(f"wall_{fixed}", (0.2, a1 - a0, HGT - 3.4 + 1), (fixed - 0.1 * face, (a0 + a1) / 2, 3.4 + (HGT - 3.4 + 1) / 2), M_PLASTER)
    else:
        box(f"wall_{fixed}", (a1 - a0, 0.2, HGT - 3.4 + 1), ((a0 + a1) / 2, fixed - 0.1 * face, 3.4 + (HGT - 3.4 + 1) / 2), M_PLASTER)
door_wall("y", X0 - 0.3, Y0, Y1, -1)
door_wall("x", Y0 + 0.1, X0, X1 + 1.0, -1)
door_wall("x", Y1 - 0.1, X0, X1 + 1.0, 1)
# railing on the open cliff side (+X), between the outer columns
RX = 3.75
for i in range(int(Y1 - Y0) + 1):
    box(f"rpost_{i}", (0.09, 0.09, 1.0), (RX, Y0 + i, 0.5), M_WOOD)
box("rail_top", (0.14, Y1 - Y0, 0.08), (RX, (Y0 + Y1) / 2, 1.0), M_WOOD)
box("rail_low", (0.08, Y1 - Y0, 0.06), (RX, (Y0 + Y1) / 2, 0.35), M_WOOD)
box("ledge", (1.2, Y1 - Y0, 0.3), (RX + 0.4, (Y0 + Y1) / 2, -0.15), M_FLOOR)
# his platform
def mat_wood(name):
    """worn dark lacquered planks: wave grain + noise, plank seams from a brick texture"""
    m = bpy.data.materials.new(name); m.use_nodes = True; N = m.node_tree.nodes; Lk = m.node_tree.links; b = N["Principled BSDF"]
    tc = N.new("ShaderNodeTexCoord"); mp = N.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1.0, 9.0, 9.0)
    nz = N.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 6.0; nz.inputs["Detail"].default_value = 9.0; nz.inputs["Roughness"].default_value = 0.65
    nz2 = N.new("ShaderNodeTexNoise"); nz2.inputs["Scale"].default_value = 70.0; nz2.inputs["Detail"].default_value = 4.0
    br = N.new("ShaderNodeTexBrick"); br.inputs["Scale"].default_value = 1.0; br.inputs["Mortar Size"].default_value = 0.006
    br.inputs["Brick Width"].default_value = 1.9; br.inputs["Row Height"].default_value = 0.2; br.offset = 0.37
    br.inputs["Color1"].default_value = (0.9, 0.9, 0.9, 1); br.inputs["Color2"].default_value = (0.7, 0.7, 0.7, 1); br.inputs["Mortar"].default_value = (0.05, 0.05, 0.05, 1)
    ramp = N.new("ShaderNodeValToRGB"); e = ramp.color_ramp.elements
    e[0].position = 0.3; e[0].color = (0.035, 0.016, 0.009, 1); e[1].position = 0.75; e[1].color = (0.16, 0.075, 0.035, 1)
    mul = N.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"
    ins = {i.identifier: i for i in mul.inputs}; outs = {o.identifier: o for o in mul.outputs}; ins["Factor_Float"].default_value = 1.0
    Lk.new(tc.outputs["Object"], mp.inputs["Vector"]); Lk.new(mp.outputs["Vector"], nz.inputs["Vector"]); Lk.new(tc.outputs["Object"], nz2.inputs["Vector"])
    Lk.new(tc.outputs["Object"], br.inputs["Vector"]); Lk.new(nz.outputs["Fac"], ramp.inputs["Fac"])
    Lk.new(ramp.outputs["Color"], ins["A_Color"]); Lk.new(br.outputs["Color"], ins["B_Color"]); Lk.new(outs["Result_Color"], b.inputs["Base Color"])
    rr = N.new("ShaderNodeMapRange"); rr.inputs["To Min"].default_value = 0.28; rr.inputs["To Max"].default_value = 0.62
    Lk.new(nz2.outputs["Fac"], rr.inputs["Value"]); Lk.new(rr.outputs["Result"], b.inputs["Roughness"])
    add = N.new("ShaderNodeMath"); add.operation = "ADD"; bw = N.new("ShaderNodeRGBToBW"); Lk.new(br.outputs["Color"], bw.inputs["Color"])
    Lk.new(bw.outputs["Val"], add.inputs[0]); Lk.new(nz.outputs["Fac"], add.inputs[1])
    bp = N.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.35; bp.inputs["Distance"].default_value = 0.004
    Lk.new(add.outputs["Value"], bp.inputs["Height"]); Lk.new(bp.outputs["Normal"], b.inputs["Normal"]); return m
M_DAIS = mat_wood("dais_wood")
box("platform", (1.6, 1.6, PLAT_H), (0, 0, PLAT_H / 2), M_DAIS)
# the cushion he sits on (v3): where his own cushion lay in the take (front edge 6 cm nearer the camera than his front
# foot, 0.74 m wide), undyed linen. His take's cushion is outside his matte; this one is the scene's.
def mat_linen():
    m = bpy.data.materials.new("linen"); m.use_nodes = True; N = m.node_tree.nodes; Lk = m.node_tree.links; b = N["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.58, 0.53, 0.44, 1); b.inputs["Roughness"].default_value = 0.92
    tc = N.new("ShaderNodeTexCoord"); nz = N.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 420.0; nz.inputs["Detail"].default_value = 2.0
    nz2 = N.new("ShaderNodeTexNoise"); nz2.inputs["Scale"].default_value = 9.0; nz2.inputs["Detail"].default_value = 3.0
    add = N.new("ShaderNodeMath"); add.operation = "ADD"; Lk.new(tc.outputs["Object"], nz.inputs["Vector"]); Lk.new(tc.outputs["Object"], nz2.inputs["Vector"])
    Lk.new(nz.outputs["Fac"], add.inputs[0]); Lk.new(nz2.outputs["Fac"], add.inputs[1])
    bp = N.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.25; bp.inputs["Distance"].default_value = 0.004
    Lk.new(add.outputs["Value"], bp.inputs["Height"]); Lk.new(bp.outputs["Normal"], b.inputs["Normal"]); return m
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.04, PLAT_H + 0.05)); cu = bpy.context.object; cu.name = "cushion"
cu.scale = (0.74, 0.64, 0.10); bpy.ops.object.transform_apply(scale=True)
bv = cu.modifiers.new("bevel", "BEVEL"); bv.width = 0.045; bv.segments = 8
ss = cu.modifiers.new("sub", "SUBSURF"); ss.levels = 2; ss.render_levels = 2
dn = bpy.data.textures.new("cushion_sag", "CLOUDS"); dn.noise_scale = 0.35
dp = cu.modifiers.new("sag", "DISPLACE"); dp.texture = dn; dp.strength = 0.03; dp.mid_level = 0.5
bpy.ops.object.shade_smooth(); cu.data.materials.append(mat_linen())
for sx in (-0.7, 0.7):
    for sy in (-0.7, 0.7):
        box(f"pfoot_{sx}_{sy}", (0.14, 0.14, 0.04), (sx, sy, 0.02), M_WOOD)
# the war drum at the far end, weapon racks along his left, bronze burners
dr = cyl("drum", 0.85, 0.9, (-2.6, -15.5, 1.45), M_LANTERN, rot=(math.pi / 2, 0, 0.25))
dr.data.materials.clear(); dr.data.materials.append(mat_flat("drumbody", (0.45, 0.05, 0.03), rough=0.5))
cyl("drumskin_f", 0.8, 0.02, (-2.6 + 0.46 * math.sin(0.25), -15.5 + 0.46 * math.cos(0.25), 1.45), M_SKIN, rot=(math.pi / 2, 0, 0.25))
for dx in (-0.6, 0.6):
    box(f"drumstand_{dx}", (0.12, 0.12, 1.2), (-2.6 + dx, -15.5, 0.6), M_WOOD)
for ry in (-5.0, -11.0):
    box(f"rack_{ry}", (0.25, 2.0, 0.12), (-8.9, ry, 1.6), M_WOOD); box(f"rackb_{ry}", (0.25, 2.0, 0.12), (-8.9, ry, 0.3), M_WOOD)
    for j in range(8):
        cyl(f"staff_{ry}_{j}", 0.025, 2.3, (-8.85, ry - 0.85 + 0.24 * j, 1.15), M_WOOD, rot=(0.06 * (j % 3 - 1), 0, 0), verts=8)
        if ry < -8: cyl(f"tip_{ry}_{j}", 0.04, 0.3, (-8.85, ry - 0.85 + 0.24 * j, 2.45), M_STEEL, verts=6)   # v5: y -5 plain staffs, y -11 spears
# ---------------------------------------------------------------- v5 (28 Nov 2026): the weapons of the hall, at fixed places
# Fendi: "Strategically place other weapons too". Every weapon stands in the room before anyone uses it, at the same
# place from every camera. Hall coordinates (him at the origin facing +Y; the front camera looks -Y; -X is his left).
M_PALEWOOD = mat_flat("palewood", (0.42, 0.30, 0.17), rough=0.55)
M_REDCORD = mat_flat("redcord", (0.35, 0.02, 0.02), rough=0.7)
WEAPONS = {}
def sabre(name, x, y, z, lean=0.0):
    # a sheathless broad sabre hanging point down from a rail: grip up, blade down
    cyl(name + "_grip", 0.018, 0.2, (x, y, z + 0.1), M_REDCORD, verts=8)
    cyl(name + "_guard", 0.06, 0.012, (x, y, z), M_BRONZE, verts=12)
    box(name + "_blade", (0.012, 0.075, 0.78), (x, y, z - 0.40), M_STEEL, rot=(lean, 0, 0))
# A. sabre stand, free-standing in the aisle about 11 m behind him: frame right of the front camera, its rail across
#    the frame so the five sabres read side by side
SX, SY = 0.1, -11.2
for dx in (-0.75, 0.75): box(f"sabrestand_post_{dx}", (0.1, 0.1, 1.75), (SX + dx, SY, 0.875), M_WOOD)
box("sabrestand_rail", (1.7, 0.1, 0.1), (SX, SY, 1.7), M_WOOD); box("sabrestand_foot", (1.7, 0.5, 0.08), (SX, SY, 0.04), M_WOOD)
for j in range(5):
    x_ = SX - 0.56 + 0.28 * j
    cyl(f"sabre_{j}_grip", 0.018, 0.2, (x_, SY, 1.6), M_REDCORD, verts=8); cyl(f"sabre_{j}_guard", 0.06, 0.012, (x_, SY, 1.5), M_BRONZE, verts=12)
    box(f"sabre_{j}_blade", (0.075, 0.012, 0.78), (x_, SY, 1.10), M_STEEL, rot=(0, 0.04 * (j % 2), 0))
WEAPONS["sabre stand (5 broad sabres), aisle, 11 m behind him"] = (SX, SY)
# B. two halberds (long poles with a broad blade) in floor blocks, flanking the war drum at the far end
for i, hx in enumerate((-4.5, -0.7)):
    box(f"halberd_block_{i}", (0.35, 0.35, 0.3), (hx, -15.3, 0.15), M_WOOD)
    cyl(f"halberd_pole_{i}", 0.022, 2.5, (hx, -15.3, 1.4), M_WOOD, verts=8)
    box(f"halberd_blade_{i}", (0.014, 0.16, 0.55), (hx, -15.3 + 0.05, 2.75), M_STEEL)
    cyl(f"halberd_tassel_{i}", 0.05, 0.14, (hx, -15.3, 2.42), M_REDCORD, verts=8)
WEAPONS["two halberds by the drum"] = (-2.6, -15.3)
# C. a bundle of plain staffs leaning in a frame against the cliff-side column row: frame left of the front camera
CX_, CY_ = 2.05, -6.7
box("staffframe_top", (0.1, 1.1, 0.08), (CX_, CY_, 1.35), M_WOOD); box("staffframe_low", (0.1, 1.1, 0.08), (CX_, CY_, 0.25), M_WOOD)
for dy in (-0.55, 0.55): box(f"staffframe_post_{dy}", (0.1, 0.1, 1.45), (CX_, CY_ + dy, 0.72), M_WOOD)
for j in range(5): cyl(f"staff_c_{j}", 0.024, 2.2, (CX_ + 0.06, CY_ - 0.4 + 0.2 * j, 1.1), M_PALEWOOD, rot=(0.05 * (j % 3 - 1), 0.06, 0), verts=8)
WEAPONS["staff frame on the cliff side (5 staffs)"] = (CX_, CY_)
# D. a low table about 5 m behind him, frame right of the front camera: two nunchaku and a clay jar on it
def nunchaku(name, x, y, z, flat=True, yaw=0.0):
    # two short hardwood sticks joined by a short chain
    if flat:
        cyl(name + "_a", 0.016, 0.3, (x - 0.19, y, z), M_PALEWOOD, rot=(math.pi / 2, 0, math.pi / 2 + yaw), verts=8)
        cyl(name + "_b", 0.016, 0.3, (x + 0.19, y + 0.05, z), M_PALEWOOD, rot=(math.pi / 2, 0, math.pi / 2 + yaw + 0.3), verts=8)
        cyl(name + "_chain", 0.006, 0.1, (x, y + 0.02, z), M_STEEL, rot=(math.pi / 2, 0, math.pi / 2 + yaw), verts=6)
    else:                                                        # hanging over a rail: the two sticks down, the chain over the top
        cyl(name + "_a", 0.016, 0.3, (x, y - 0.04, z - 0.2), M_PALEWOOD, verts=8); cyl(name + "_b", 0.016, 0.3, (x, y + 0.04, z - 0.2), M_PALEWOOD, verts=8)
        cyl(name + "_chain", 0.006, 0.1, (x, y, z - 0.03), M_STEEL, rot=(math.pi / 2, 0, 0), verts=6)
TX, TY = -0.3, -4.9
box("lowtable_top", (1.3, 0.7, 0.06), (TX, TY, 0.42), M_WOOD)
for dx in (-0.55, 0.55):
    for dy in (-0.28, 0.28): box(f"lowtable_leg_{dx}_{dy}", (0.07, 0.07, 0.4), (TX + dx, TY + dy, 0.2), M_WOOD)
nunchaku("nunchaku_t0", TX - 0.25, TY - 0.05, 0.47); nunchaku("nunchaku_t1", TX + 0.05, TY + 0.15, 0.47, yaw=0.5)
cyl("clayjar", 0.13, 0.3, (TX + 0.48, TY, 0.6), mat_flat("clay", (0.22, 0.12, 0.07), rough=0.8), verts=16)
WEAPONS["low table: two nunchaku, a clay jar, 5 m behind him"] = (TX, TY)
# E. a long bench along the railing on the cliff side (something to swing or to be thrown over)
box("bench_top", (0.36, 2.2, 0.06), (3.05, -2.6, 0.46), M_WOOD)
for dy in (-0.95, 0.95): box(f"bench_leg_{dy}", (0.3, 0.08, 0.44), (3.05, -2.6 + dy, 0.22), M_WOOD)
WEAPONS["long bench by the railing"] = (3.05, -2.6)
# F. the drum's two mallets, hung on its stand
for i, dx in enumerate((-0.75, 0.75)):
    cyl(f"mallet_shaft_{i}", 0.016, 0.5, (-2.6 + dx, -15.42, 0.95), M_PALEWOOD, verts=8); cyl(f"mallet_head_{i}", 0.05, 0.1, (-2.6 + dx, -15.42, 1.22), M_REDCORD, verts=12)
WEAPONS["the drum's two mallets"] = (-2.6, -15.4)
# G. two nunchaku hung over the cliff-side staff frame's top rail (frame left of the front camera)
nunchaku("nunchaku_f0", CX_, CY_ - 0.5, 1.39, flat=False); nunchaku("nunchaku_f1", CX_, CY_ + 0.5, 1.39, flat=False)
WEAPONS["two nunchaku on the cliff-side staff frame"] = (CX_, CY_)
# H. a straight sword in its scabbard standing UPRIGHT in a small stand ON THE PLATFORM at his left hand (frame right
#    of the cushion, clear of his outline). Named platform_*: the platform does not turn with the hall.
HX, HY = -0.62, 0.12
box("platform_swordstand_base", (0.22, 0.22, 0.08), (HX, HY, PLAT_H + 0.04), M_WOOD)
box("platform_swordstand_collar", (0.1, 0.1, 0.16), (HX, HY, PLAT_H + 0.16), M_WOOD)
cyl("platform_sword_scabbard", 0.022, 0.78, (HX, HY, PLAT_H + 0.08 + 0.39), mat_flat("scabbard", (0.03, 0.02, 0.02), rough=0.3), verts=12)
cyl("platform_sword_guard", 0.05, 0.02, (HX, HY, PLAT_H + 0.87), M_BRONZE, verts=12)
cyl("platform_sword_grip", 0.019, 0.19, (HX, HY, PLAT_H + 0.975), M_REDCORD, verts=10)
cyl("platform_sword_pommel", 0.028, 0.03, (HX, HY, PLAT_H + 1.085), M_BRONZE, verts=12)
WEAPONS["HIS straight sword in its scabbard, upright in a stand on the platform at his left hand (his coordinates)"] = (HX, HY)
WEAPONS["staff rack, left wall (8 plain staffs): the pickup beat"] = (-8.9, -5.0)
WEAPONS["spear rack, left wall (8 spears)"] = (-8.9, -11.0)
print("WEAPONS", WEAPONS)
BURNERS = [(1.5, -6.5), (-3.2, -9.5), (-5.6, -2.0)]
for i, (bx, by) in enumerate(BURNERS):
    cyl(f"burner_{i}", 0.32, 0.55, (bx, by, 0.5), M_BRONZE); cyl(f"burnerlid_{i}", 0.22, 0.12, (bx, by, 0.84), M_GOLD)
    for k in range(3):
        a = 2 * math.pi * k / 3
        cyl(f"bleg_{i}_{k}", 0.04, 0.3, (bx + 0.24 * math.cos(a), by + 0.24 * math.sin(a), 0.15), M_BRONZE, verts=8)

# ---------------------------------------------------------------- the view: mountains and clouds (one photograph)
# a curved backdrop: an arc of radius 130 m round him, centred toward the cliff (+X, a little toward -Y), so every
# camera that looks out through the open side sees the photograph; the photo's horizon (40 % from its top) sits at z 1
R_BD, A0, A1, ZT, ZB, NSEG, ZSKY = 130.0, math.radians(-83), math.radians(43), 61.0, -89.0, 64, 200.0
vs, fs, uvs = [], [], []
for i in range(NSEG + 1):
    a = A0 + (A1 - A0) * i / NSEG
    vs += [(R_BD * math.cos(a), R_BD * math.sin(a), ZB), (R_BD * math.cos(a), R_BD * math.sin(a), ZSKY)]   # above ZT: the photo's top row of sky, extended
for i in range(NSEG):
    fs.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
me = bpy.data.meshes.new("backdrop"); me.from_pydata(vs, [], fs); me.update()
uvl = me.uv_layers.new(name="UVMap")
for poly in me.polygons:
    for li in poly.loop_indices:
        vi = me.loops[li].vertex_index; seg = vi // 2
        uvl.data[li].uv = (1.0 - seg / NSEG, (ZSKY - ZB) / (ZT - ZB) if vi % 2 else 0.0)
bd = bpy.data.objects.new("backdrop", me); sc.collection.objects.link(bd)
m = bpy.data.materials.new("backdrop"); m.use_nodes = True; N = m.node_tree.nodes; Lk = m.node_tree.links
for n in list(N): N.remove(n)
o = N.new("ShaderNodeOutputMaterial"); e = N.new("ShaderNodeEmission"); t = N.new("ShaderNodeTexImage")
t.image = img("backdrop.jpeg"); t.extension = "EXTEND"; e.inputs["Strength"].default_value = float(opt.get("--bd", "1.15"))
Lk.new(t.outputs["Color"], e.inputs["Color"]); Lk.new(e.outputs["Emission"], o.inputs["Surface"])
bd.data.materials.append(m)
try: bd.visible_shadow = False
except Exception: pass

# ---------------------------------------------------------------- lanterns: sway on cords, flames flicker
LANT = []
for x in (-6.4, -1.2):
    for y in (6.0, 2.0, -2.0, -6.0, -10.0, -14.0, -18.0):
        pv = bpy.data.objects.new(f"lpivot_{x}_{y}", None); sc.collection.objects.link(pv); pv.location = (x, y, HGT)
        L_len = 1.4 + 0.3 * rng.random()
        cord = cyl(f"cord_{x}_{y}", 0.008, L_len, (0, 0, -L_len / 2), M_CORD, verts=6); cord.parent = pv
        body = cyl(f"lant_{x}_{y}", 0.3, 0.55, (0, 0, -L_len - 0.3), M_LANTERN, verts=24); body.parent = pv
        bpy.ops.object.modifier_add(type="BEVEL"); body.modifiers[-1].width = 0.12; body.modifiers[-1].segments = 6
        for dz in (-0.03, -0.58):
            cap = cyl(f"lcap_{x}_{y}_{dz}", 0.17, 0.05, (0, 0, -L_len + dz), M_GOLD, verts=16); cap.parent = pv
        ld = bpy.data.lights.new(f"lflame_{x}_{y}", "POINT"); ld.color = (1.0, 0.42, 0.15); ld.energy = float(opt.get("--lant", "60")); ld.shadow_soft_size = 0.25
        lo = bpy.data.objects.new(ld.name, ld); sc.collection.objects.link(lo); lo.parent = pv; lo.location = (0, 0, -L_len - 0.3)
        LANT.append((pv, ld))

# ---------------------------------------------------------------- incense smoke: a rising volume over each burner
def smoke(i, bx, by):
    bpy.ops.mesh.primitive_cylinder_add(radius=0.45, depth=4.0, location=(bx, by, 0.9 + 2.0), vertices=16)
    o = bpy.context.object; o.name = f"smoke_{i}"
    m = bpy.data.materials.new(f"smoke_{i}"); m.use_nodes = True; N = m.node_tree.nodes; Lk = m.node_tree.links
    for n in list(N): N.remove(n)
    out = N.new("ShaderNodeOutputMaterial"); vol = N.new("ShaderNodeVolumePrincipled")
    tc = N.new("ShaderNodeTexCoord"); mp = N.new("ShaderNodeMapping"); nz = N.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = 2.2; nz.inputs["Detail"].default_value = 6.0
    ramp = N.new("ShaderNodeValToRGB"); ramp.color_ramp.elements[0].position = 0.52; ramp.color_ramp.elements[1].position = 0.75
    grad = N.new("ShaderNodeTexGradient"); grad.gradient_type = "SPHERICAL"
    mpg = N.new("ShaderNodeMapping"); mpg.inputs["Scale"].default_value = (2.6, 2.6, 0.32)
    mul = N.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul2 = N.new("ShaderNodeMath"); mul2.operation = "MULTIPLY"
    mul2.inputs[1].default_value = 0.9
    Lk.new(tc.outputs["Object"], mp.inputs["Vector"]); Lk.new(mp.outputs["Vector"], nz.inputs["Vector"])
    Lk.new(nz.outputs["Fac"], ramp.inputs["Fac"])
    Lk.new(tc.outputs["Object"], mpg.inputs["Vector"]); Lk.new(mpg.outputs["Vector"], grad.inputs["Vector"])
    Lk.new(ramp.outputs["Color"], mul.inputs[0]); Lk.new(grad.outputs["Fac"], mul.inputs[1])
    Lk.new(mul.outputs["Value"], mul2.inputs[0]); Lk.new(mul2.outputs["Value"], vol.inputs["Density"])
    vol.inputs["Color"].default_value = (0.85, 0.82, 0.78, 1)
    Lk.new(vol.outputs["Volume"], out.inputs["Volume"]); o.data.materials.append(m)
    # the smoke rises: the noise field moves down through the column (0.25 m/s) and drifts with the wind
    total = PRE + NF + 2
    prefs = bpy.context.preferences.edit; prev = prefs.keyframe_new_interpolation_type
    prefs.keyframe_new_interpolation_type = "LINEAR"
    for f, z in ((1, 0.0), (total, -0.25 * total / 24)):
        mp.inputs["Location"].default_value = (0.02 * f / 24, 0.0, z)
        mp.inputs["Location"].keyframe_insert("default_value", frame=f)
    prefs.keyframe_new_interpolation_type = prev
for i, (bx, by) in enumerate(BURNERS): smoke(i, bx, by)

# ---------------------------------------------------------------- maple leaves blowing in from the cliff
def leaf_mesh(name, col):
    pts = []
    for k in range(10):
        a = math.pi / 2 + 2 * math.pi * k / 10
        r = 0.05 if k % 2 == 0 else 0.022
        pts.append((r * math.cos(a), r * math.sin(a), 0))
    me = bpy.data.meshes.new(name); me.from_pydata([(0, 0, 0)] + pts, [], [(0, 1 + k, 1 + (k + 1) % 10) for k in range(10)])
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); ob.location = (0, 0, -50)
    ob.data.materials.append(mat_flat(name, col, rough=0.6)); return ob
leaf_col = bpy.data.collections.new("leaves"); sc.collection.children.link(leaf_col)
for i, c in enumerate([(0.62, 0.06, 0.03), (0.75, 0.22, 0.04), (0.55, 0.1, 0.05), (0.8, 0.38, 0.06)]):
    lf = leaf_mesh(f"leaf_{i}", c); sc.collection.objects.unlink(lf); leaf_col.objects.link(lf)
bpy.ops.mesh.primitive_plane_add(size=1, location=(6.5, -6.0, 4.0), rotation=(0, math.pi / 2, 0))
em = bpy.context.object; em.name = "leaf_emitter"; em.scale = (4.0, 30.0, 1)
try: em.hide_render = True
except Exception: pass
ps = em.modifiers.new("leaves", "PARTICLE_SYSTEM").particle_system; pt = ps.settings
pt.count = 900; pt.frame_start = 1; pt.frame_end = PRE + NF; pt.lifetime = 260; pt.emit_from = "FACE"
pt.normal_factor = -1.3; pt.object_align_factor = (0, 0, 0); pt.factor_random = 0.5   # the plane faces +X: -normal blows the leaves into the hall
pt.render_type = "COLLECTION"; pt.instance_collection = leaf_col; pt.use_collection_pick_random = True
pt.particle_size = 1.0; pt.size_random = 0.5
pt.use_rotations = True; pt.rotation_mode = "NONE"; pt.rotation_factor_random = 1.0; pt.phase_factor_random = 2.0
pt.angular_velocity_mode = "RAND"; pt.angular_velocity_factor = 4.0
pt.effector_weights.gravity = 0.12; pt.drag_factor = 0.2; pt.damping = 0.02
ps.seed = 7; em.show_instancer_for_render = False
bpy.ops.object.effector_add(type="WIND", location=(8, -6, 3), rotation=(0, -math.pi / 2, 0)); wd = bpy.context.object
wd.field.strength = 1.6; wd.field.noise = 1.2; wd.field.seed = 3
bpy.ops.object.effector_add(type="TURBULENCE", location=(-1, -6, 3)); tb = bpy.context.object
tb.field.strength = 1.4; tb.field.size = 2.5; tb.field.seed = 5

# ---------------------------------------------------------------- light: late sun from the cliff side, soft key on him
# v2 (27 Nov): lit to match HIS take (light the scene to match him): 6547 is frontal, flat and soft, neutral white
# (his wall 163,161,157). The key is a big soft panel beside the front camera; the sun stays for the cliff and the
# shafts behind him but is softer and less warm. Energies are options so the white card can be tuned to his white.
SUN_E = float(opt.get("--sun", "4.0")); KEY_E = float(opt.get("--key", "700")); FILL_E = float(opt.get("--fill", "500"))
sun = bpy.data.lights.new("sun", "SUN"); sun.color = (1.0, 0.86, 0.72); sun.energy = SUN_E; sun.angle = math.radians(6)
so = bpy.data.objects.new("sun", sun); sc.collection.objects.link(so)
SUNV = Vector([float(v) for v in opt.get("--sunvec", "-1.0,-0.55,-0.2").split(",")])   # v3: the way the light travels; a high sun from the cliff lights only the open strip, he sits in open shade
so.rotation_euler = SUNV.to_track_quat("-Z", "Y").to_euler()   # low, from the cliff (+X), shafts fall back across the floor behind him
key = bpy.data.lights.new("key_soft", "AREA"); key.shape = "RECTANGLE"; key.size = float(opt.get("--keyw", "3.0")); key.size_y = float(opt.get("--keyh", "2.0"))
key.color = (1.0, 0.97, 0.93); key.energy = KEY_E
# v3: --keyy/--keyz move it; a wide, tall panel far behind the camera is the hall's open front (daylight falling in), so
# the floor and columns near him take the same soft frontal light he has, falling off into the hall
ko = bpy.data.objects.new("key_soft", key); sc.collection.objects.link(ko); ko.location = (float(opt.get("--keyx", "0.2")), float(opt.get("--keyy", "3.6")), float(opt.get("--keyz", "1.9")))   # v5: --keyx slides the soft key sideways (frame right is -X) to match the side-to-side balance of his own light
ko.rotation_euler = (Vector((0, 0, 0.9)) - ko.location).to_track_quat("-Z", "Y").to_euler()
fill = bpy.data.lights.new("cliff_bounce", "AREA"); fill.size = 8; fill.color = (1.0, 0.9, 0.8); fill.energy = FILL_E
fo = bpy.data.objects.new("cliff_bounce", fill); sc.collection.objects.link(fo); fo.location = (5.0, -6, 2.5)
fo.rotation_euler = (math.radians(90), 0, math.radians(90))
wo = bpy.data.worlds.new("world"); sc.world = wo; wo.use_nodes = True; WN = wo.node_tree.nodes; WL = wo.node_tree.links
WN["Background"].inputs["Color"].default_value = tuple(float(v) for v in opt.get("--worldcol", "0.5,0.56,0.68").split(",")) + (1,)      # v9: --worldcol, the sky's own colour as a light (overcast = near white); WN["Background"].inputs["Strength"].default_value = float(opt.get("--world", "0.35"))
wv = WN.new("ShaderNodeVolumePrincipled"); wv.inputs["Density"].default_value = float(opt.get("--haze", "0.012")); wv.inputs["Anisotropy"].default_value = 0.55
WL.new(wv.outputs["Volume"], WN["World Output"].inputs["Volume"])

# lantern sway and flicker: fixed-seed sums of slow sines
total = PRE + NF + 2
for i, (pv, ld) in enumerate(LANT):
    ph = [rng.random() * 6.28 for _ in range(4)]; amp = 0.05 + 0.03 * rng.random()
    for f in range(1, total + 1, 3):
        t = f / 24
        pv.rotation_euler = (amp * math.sin(2 * math.pi * t / 3.1 + ph[0]) + 0.3 * amp * math.sin(2 * math.pi * t / 1.3 + ph[1]),
                             amp * 0.8 * math.sin(2 * math.pi * t / 3.7 + ph[2]), 0)
        pv.keyframe_insert("rotation_euler", frame=f)
        ld.energy = 60 * (1 + 0.12 * math.sin(2 * math.pi * t / 0.7 + ph[3]) + 0.06 * math.sin(2 * math.pi * t / 0.23 + ph[0]))
        ld.keyframe_insert("energy", frame=f)

# ---------------------------------------------------------------- the hall turned 14 deg about him, so the cliff
# opening crosses the back of the front camera's frame (camera 6547 looks -Y; its left is +X, the cliff side)
HALL_TURN = math.radians(float(opt.get("--turn", "-14")))
root = bpy.data.objects.new("hall_root", None); sc.collection.objects.link(root)
for ob in list(sc.objects):
    if ob is root or ob.parent is not None or ob.type == "CAMERA" or ob.name.startswith(("platform", "pfoot", "cushion")): continue
    ob.parent = root
root.rotation_euler = (0, 0, HALL_TURN)

# ---------------------------------------------------------------- his four cameras (relative to him at the origin)
CAMS = {   # (x, y, height above the floor under his cushion, yaw target, pitch deg, roll deg, vertical FOV deg)
    "6547": (0.0, 2.3, 1.00, (0, 0), 4.0, 3.0, 71.9),
    "6548": (-1.3 * math.sin(math.radians(60)), 1.3 * math.cos(math.radians(60)), 0.20, (0, 0), 0.0, 0.0, 71.9),
    "6549": (-1.05, 0.0, 0.40, (0, 0), 0.0, 0.0, 71.9),
    "6550": (1.1 * math.sin(math.radians(25)), 1.1 * math.cos(math.radians(25)), 0.25, (0, 0), 0.0, 0.0, 110.8),
}
x, y, h, tgt, pitch, roll, vfov = CAMS[CAM]
cd = bpy.data.cameras.new(CAM); cd.sensor_fit = "VERTICAL"; cd.angle_y = math.radians(vfov); cd.clip_end = 400
co = bpy.data.objects.new("cam_" + CAM, cd); sc.collection.objects.link(co); sc.camera = co
co.location = (x, y, h + PLAT_H)
yaw = math.atan2(tgt[1] - y, tgt[0] - x)
d = Vector((math.cos(yaw) * math.cos(math.radians(pitch)), math.sin(yaw) * math.cos(math.radians(pitch)), math.sin(math.radians(pitch))))
q = d.to_track_quat("-Z", "Y"); e = q.to_euler(); co.rotation_euler = e
co.rotation_euler.rotate_axis("Z", math.radians(roll))
if opt.get("--pose"):
    # v4: any camera in the hall, for a fight-only leg's start still: --pose=x,y,z,tx,ty,tz,vfov_deg (metres, him at the
    # origin facing +Y, z from the floor; the camera looks at the target point, level horizon)
    px, py, pz, tx_, ty_, tz_, vf_ = (float(v) for v in opt["--pose"].split(","))
    co.location = (px, py, pz); cd.angle_y = math.radians(vf_)
    co.rotation_euler = (Vector((tx_, ty_, tz_)) - Vector((px, py, pz))).to_track_quat("-Z", "Y").to_euler()

LEVEL = opt.get("--level", "0") == "1"
if LEVEL:
    # v3: the take's measured camera, levelled. Pixels are at 1080x1920. He sits at the origin (hips); his front foot,
    # the lowest row of his matte, is 0.30 m nearer the camera, on the platform top; the lens is --lens-h above that.
    F_PX = float(opt.get("--focal-px", "1564.45")); HOR = float(opt.get("--hor", "926")); DIST = float(opt.get("--dist", "2.63"))
    LENS_H = float(opt.get("--lens-h", "1.0")); CAMX = float(opt.get("--camx", "-0.056"))
    cd.sensor_fit = "VERTICAL"; cd.sensor_height = 36.0; cd.lens = F_PX * 36.0 / 1920.0; cd.shift_y = (HOR - 960.0) / 1920.0
    co.location = (CAMX, DIST, PLAT_H + LENS_H); co.rotation_euler = (math.radians(90), 0, math.radians(180))
    sc.render.resolution_x, sc.render.resolution_y = 1080, 1920
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    for nm, pt in (("horizon (far point at lens height)", Vector((CAMX, -3000.0, PLAT_H + LENS_H))), ("his front foot on the platform", Vector((0, 0.30, PLAT_H))),
                   ("platform front edge", Vector((0, 0.8, PLAT_H))), ("his hips, 0.9 m up", Vector((0, 0, PLAT_H + 0.9)))):
        v = world_to_camera_view(sc, co, pt); print(f"CHECK {nm}: column {v.x * 1080:.1f}, row {(1 - v.y) * 1920:.1f}")
# ---------------------------------------------------------------- white card where he sits (setup_comp_inputs.py --card)
if opt.get("--card", "0") == "1":
    cm = mat_flat("white_card", (0.8, 0.8, 0.8), rough=0.9)
    cc = box("white_card", (0.4, 0.01, 0.4), (0, 0.15, PLAT_H + 0.6), cm)
    cc.rotation_euler = (0, 0, math.atan2(co.location.x, co.location.y) * -1)
# ---------------------------------------------------------------- v6 (28 Nov 2026): HIS LIGHTS, copied from his room
# Handoff step 4: "lights that copy his lights". Read off his own clip for this build ("MEDITATE LIGHTING POSITIONS
# FOR BLENDER.MOV", a walk-round of the room): an LED panel on top of the wardrobe beside his seat, the window, an LED
# panel on a low stand by the window, a round bulb low on the floor behind the camera, an LED panel over the lit vanity
# mirror on the desk, and the white room's own bounce from the ceiling. Positions are in HIS coordinates (he sits at
# the origin facing +Y, the camera; +X is frame left; z from the floor under his cushion = the platform top) and are
# v8 (28 Nov 2026): where each lamp POINTS, and the vanity's height, fitted to the wall and door of the take's empty first second (lane/wall_fit_aims.py)
# v7 (28 Nov 2026): positions MEASURED from his lighting clip (T7 lights/measure/, lane/clip_*.py); the energies are SOLVED so that probes at his seat read as he does in his take
# (lane/solve_his_lights.py). --hislights "a,w,f,r,v,c" (watts); --hall-key 0 switches the old soft key and bounce off.
HIS_LIGHTS = {}
if opt.get("--hislights"):
    # v8: his lamps stand in the hall's open front, where the leaves fall: a leaf crossing a lamp threw a one-frame shadow
    # over half the floor (shot1_M1: jumps of 0.7-1.3 levels on 6 frames). A falling leaf casts no shadow from now on.
    for ob in bpy.data.objects:
        if ob.name.startswith("leaf"):
            try: ob.visible_shadow = False
            except Exception as e: print("leaf shadow not switched off:", e)
# v8: "Shadow buffer full (5619 / 4096)" on every frame of shot1_M1: EEVEE ran out of shadow memory and dropped shadows at
# random, which is the one-frame brightness jumps measured there. The pool is raised to its largest; a lamp at zero
# strength is hidden; the lantern flames (small, warm, far) cast no shadow.
try: sc.eevee.shadow_pool_size = "1024"
except Exception as e: print("shadow pool not raised:", e)
for ob in bpy.data.objects:
    if ob.type == "LIGHT":
        if ob.data.energy <= 0.0: ob.hide_render = True
        if ob.name.startswith("lflame"): ob.data.use_shadow = False
try: sc.eevee.light_threshold = 0.0001      # v8: EEVEE drops a lamp's light where it falls under this; at the default 0.01 a small lamp 3 m away lit nothing
except Exception as e: print("light threshold not set:", e)
if opt.get("--hislights"):
    eA, eW, eF, eR, eV, eC = (float(v) for v in opt["--hislights"].split(","))
    def his_area(name, loc, aim, size, energy, color=(1.0, 0.98, 0.96), size_y=None):
        ld_ = bpy.data.lights.new("platform_light_" + name, "AREA"); ld_.size = size; ld_.energy = energy; ld_.color = color
        if size_y: ld_.shape = "RECTANGLE"; ld_.size_y = size_y
        lo_ = bpy.data.objects.new("platform_light_" + name, ld_); sc.collection.objects.link(lo_)
        lo_.location = (loc[0], loc[1], PLAT_H + loc[2]); lo_.rotation_euler = (Vector((aim[0], aim[1], PLAT_H + aim[2])) - lo_.location).to_track_quat("-Z", "Y").to_euler()
        HIS_LIGHTS[name] = lo_; return lo_
    his_area("A_wardrobe_led", (0.870, 0.560, 1.740), (-1.540, 1.201, 1.559), 0.10, eA, size_y=0.08)      # MEASURED 28 Nov, +-5 cm (two standpoints 40 deg apart)
    his_area("W_window", (1.10, 2.30, 1.30), (0.0, 0.0, 0.85), 1.2, eW, color=(1.0, 0.97, 0.93), size_y=1.1)      # behind the floor light, +-25 cm (blinds: glass not measured)
    his_area("F_floor_led", (0.830, 2.180, 0.430), (1.962, 0.647, -1.188), 0.12, eF, size_y=0.10)      # MEASURED, +-5 cm (stand feet on the floor, legs 0.31/0.32/0.32 m)
    his_area("V_vanity_led", (-0.220, 3.000, 1.850), (-2.045, 1.320, 2.162), 0.30, eV, size_y=0.45)      # LED panel + lit mirror behind the camera, +-20 cm along the view
    his_area("C_room_bounce", (0.30, 1.50, 2.55), (0.30, 1.50, 0.0), 3.4, eC, size_y=3.4)
    rb = bpy.data.lights.new("platform_light_R_round_bulb", "POINT"); rb.energy = eR; rb.color = (1.0, 0.96, 0.9); rb.shadow_soft_size = 0.06
    ro = bpy.data.objects.new("platform_light_R_round_bulb", rb); sc.collection.objects.link(ro); ro.location = (-0.800, 1.500, PLAT_H + 0.52)      # height MEASURED (0.52 m, 10 cm globe); place +-35 cm (three methods disagree); HIS_LIGHTS["R_round_bulb"] = ro
if opt.get("--probe-room") == "1":
    # v7: HIS ROOM as a white-box stand-in for solving his lights: the back wall and the door wall where the front
    # take measures them (lights/measure/room_from_take.json), a dark floor, the grey balls. Everything of the hall
    # is hidden. Standard view (no film curve) so that light adds up in the picture.
    from mathutils import Vector as _V
    for ob in sc.objects:
        if ob.type == "MESH" and not ob.name.startswith("platform_probe"): ob.hide_render = True
        if ob.type == "LIGHT" and not ob.name.startswith("platform_light_"): ob.hide_render = True      # lanterns, braziers, the hall's fills: none of them is in his room
    def _mat(nm, v):
        m = bpy.data.materials.new(nm); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (v, v, v, 1); b.inputs["Roughness"].default_value = 0.9
        try: b.inputs["Specular IOR Level"].default_value = 0.0
        except Exception: pass
        return m
    def _quad(nm, a, b, z0, z1, mat):
        me = bpy.data.meshes.new(nm); me.from_pydata([(a[0], a[1], PLAT_H + z0), (b[0], b[1], PLAT_H + z0), (b[0], b[1], PLAT_H + z1), (a[0], a[1], PLAT_H + z1)], [], [(0, 1, 2, 3)]); me.materials.append(mat)
        o = bpy.data.objects.new("platform_room_" + nm, me); sc.collection.objects.link(o); return o
    wm = _mat("room_wall", 0.80)
    _quad("back_wall", (2.01, 0.825), (-0.559, -0.873), 0.0, 2.7, wm); _quad("door_wall", (-0.559, -0.873), (-1.215, 0.583), 0.0, 2.7, wm)
    fm = _mat("room_floor", 0.12); me = bpy.data.meshes.new("room_floor"); me.from_pydata([(-3, -2, PLAT_H), (3.5, -2, PLAT_H), (3.5, 5, PLAT_H), (-3, 5, PLAT_H)], [], [(0, 1, 2, 3)]); me.materials.append(fm)
    sc.collection.objects.link(bpy.data.objects.new("platform_room_floor", me))
    sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"; sc.view_settings.exposure = 0.0; sc.view_settings.gamma = 1.0
    if opt.get("--cell") == "1":
        # v9: the white box dressed as a temple cell LAYOUT (the photoreal plate is drawn from this picture): a hanging
        # scroll where his grey panel is, a dark timber door on the door wall, a low altar table with a censer by the
        # back wall, a dark timber skirting, his cushion's place. Sizes and places are his room's.
        def _col(nm, rgb, rough=0.7):
            m = bpy.data.materials.new(nm); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = rough; return m
        def _poly(nm, pts, mat):
            me = bpy.data.meshes.new(nm); me.from_pydata([(p[0], p[1], PLAT_H + p[2]) for p in pts], [], [tuple(range(len(pts)))]); me.materials.append(mat); o = bpy.data.objects.new("platform_room_" + nm, me); sc.collection.objects.link(o); return o
        import numpy as _np
        A0_ = _np.array([0.675, -0.057]); u_ = _np.array([-0.834, -0.551]); u_ /= _np.linalg.norm(u_); n_ = _np.array([-u_[1], u_[0]]); n_ = n_ if n_[1] > 0 else -n_
        def bw(s_, z, off=0.012): p = A0_ + s_ * u_ + off * n_; return (p[0], p[1], z)
        _poly("scroll", [bw(0.62, 0.55), bw(1.10, 0.55), bw(1.10, 1.95), bw(0.62, 1.95)], _col("scroll_paper", (0.78, 0.72, 0.58)))
        _poly("scroll_rod_top", [bw(0.58, 1.95, 0.02), bw(1.14, 1.95, 0.02), bw(1.14, 2.0, 0.02), bw(0.58, 2.0, 0.02)], _col("dark_wood", (0.10, 0.06, 0.04)))
        _poly("scroll_rod_bot", [bw(0.58, 0.50, 0.02), bw(1.14, 0.50, 0.02), bw(1.14, 0.55, 0.02), bw(0.58, 0.55, 0.02)], bpy.data.materials["dark_wood"])
        _poly("skirting", [bw(-1.6, 0.0), bw(1.45, 0.0), bw(1.45, 0.14), bw(-1.6, 0.14)], bpy.data.materials["dark_wood"])
        d0 = _np.array([-0.559, -0.873]); dv = _np.array([-0.656, 1.456]); dv /= _np.linalg.norm(dv); dn = _np.array([dv[1], -dv[0]]); dn = dn if dn[0] > 0 else -dn
        def dw(s_, z, off=0.012): p = d0 + s_ * dv + off * dn; return (p[0], p[1], z)
        _poly("door", [dw(0.18, 0.0), dw(1.02, 0.0), dw(1.02, 2.03), dw(0.18, 2.03)], _col("door_wood", (0.20, 0.10, 0.06)))
        _poly("door_skirting", [dw(1.02, 0.0), dw(1.6, 0.0), dw(1.6, 0.14), dw(1.02, 0.14)], bpy.data.materials["dark_wood"])
        bpy.ops.mesh.primitive_cube_add(size=1); tb = bpy.context.object; tb.name = "platform_room_table"; tb.scale = (0.46, 0.26, 0.28); c_ = A0_ - 0.62 * u_ + 0.20 * n_; tb.location = (c_[0], c_[1], PLAT_H + 0.14); tb.rotation_euler = (0, 0, math.atan2(u_[1], u_[0])); tb.data.materials.append(bpy.data.materials["dark_wood"])
        bpy.ops.mesh.primitive_cylinder_add(radius=0.07, depth=0.12); ce = bpy.context.object; ce.name = "platform_room_censer"; ce.location = (c_[0], c_[1], PLAT_H + 0.34); ce.data.materials.append(_col("bronze", (0.25, 0.17, 0.08), 0.4))
        _poly("ceiling", [(-3, -2, 2.7), (3.5, -2, 2.7), (3.5, 5, 2.7), (-3, 5, 2.7)], bpy.data.materials["room_wall"])
        bpy.ops.mesh.primitive_cube_add(size=1); cu = bpy.context.object; cu.name = "platform_room_cushion"; cu.scale = (0.78, 0.74, 0.10); cu.location = (0.02, 0.02, PLAT_H + 0.05); cu.data.materials.append(_col("cushion", (0.45, 0.05, 0.06)))
        bpy.data.materials["room_floor"].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.16, 0.11, 0.08, 1)
if opt.get("--hall-key", "1") == "0":
    key.energy = 0.0; fill.energy = 0.0
# The hall's own depth, lit so that NOTHING of it reaches his seat: three wide soft lights high over the aisle BEHIND
# him, each facing down and away from him (an area light only shines forward). --hall-depth E (watts each).
if float(opt.get("--hall-depth", "0")) > 0:
    ca, sa = math.cos(HALL_TURN), math.sin(HALL_TURN)
    for j, hy in enumerate((-6.0, -11.5, -17.0)):
        ld_ = bpy.data.lights.new(f"platform_halldepth_{j}", "AREA"); ld_.size = 7.0; ld_.energy = float(opt["--hall-depth"]); ld_.color = (1.0, 0.97, 0.93)
        lo_ = bpy.data.objects.new(f"platform_halldepth_{j}", ld_); sc.collection.objects.link(lo_)
        px_, py_ = -2.5 * ca - hy * sa, -2.5 * sa + hy * ca; tx_, ty_ = -2.5 * ca - (hy - 5.0) * sa, -2.5 * sa + (hy - 5.0) * ca
        lo_.location = (px_, py_, 5.6); lo_.rotation_euler = (Vector((tx_, ty_, 0.0)) - lo_.location).to_track_quat("-Z", "Y").to_euler()
if opt.get("--cushion-hide", "0") == "1":      # the decorated cushion is laid in from its photograph; the built one still takes his shadow in the shadow pass
    for ob in sc.objects:
        if ob.name.startswith("cushion"): ob.visible_camera = False
# ---------------------------------------------------------------- v5 light probe: what light falls where he sits
if opt.get("--probe", "0") == "1":
    # two matte grey balls where his head and his chest are (his own coordinates): the scene's light ON HIM, readable
    # as left/right and top/bottom brightness, to hold against the same readings on his take
    pm = mat_flat("probe_grey", (0.5, 0.5, 0.5), rough=1.0)
    for nm, zz, rr in (("platform_probe_head", 0.98, 0.11), ("platform_probe_chest", 0.55, 0.20)):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=rr, segments=48, ring_count=24, location=(0, 0.05, PLAT_H + zz)); ob_ = bpy.context.object; ob_.name = nm
        bpy.ops.object.shade_smooth(); ob_.data.materials.append(pm)
if opt.get("--engine") == "cycles":
    # v9 (28 Nov 2026): the hall under its OWN daylight, traced: the sky is the only source, it comes in through the
    # open front and the open cliff side, the roof and walls block it, the floor and walls bounce it. The painted
    # backdrop is seen by the camera but neither blocks nor makes light. Haze off (it would need far more samples).
    sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = int(opt.get("--samples", "64")); sc.cycles.use_adaptive_sampling = False; sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 8; sc.cycles.diffuse_bounces = 6; sc.cycles.seed = 0
    for lk in list(WL):
        if lk.to_socket.name == "Volume": WL.remove(lk)
    for nm in ("visible_diffuse", "visible_glossy", "visible_transmission", "visible_shadow", "visible_volume_scatter"):
        try: setattr(bd, nm, False)
        except Exception as e: print("backdrop flag", nm, e)
# ---------------------------------------------------------------- run: pre-roll the leaves, then render
os.makedirs(os.path.join(OUT, CAM), exist_ok=True)
sc.frame_start, sc.frame_end = 1, total
if SAVE: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"meditate_hall_{CAM}.blend"))
for f in range(1, PRE + 1):
    sc.frame_set(f)
if opt.get("--debug") == "1":
    dg = bpy.context.evaluated_depsgraph_get(); pse = em.evaluated_get(dg).particle_systems[0]
    alive = [q.location for q in pse.particles if q.alive_state == "ALIVE"]
    inside = [v for v in alive if -9 < v.x < 3.8 and -24 < v.y < 9 and 0 < v.z < 6.6]
    print("DEBUG alive", len(alive), "inside hall", len(inside), "sample", [tuple(round(c, 1) for c in v) for v in alive[:6]]); sys.exit(0)
PASS = opt.get("--pass", "env")
if PASS == "shadow":
    # his shadow in the hall (the church_full.py method): the hall WITHOUT him (s_0000), then with his cut-out as a
    # card at his depth that only throws shadow, same camera, samples and seed. Cycles; the air (haze, smoke), the
    # leaves and the lantern sway are taken out so the only difference between the frames is him.
    import bmesh
    sc.frame_set(PRE + 1)
    for ob in sc.objects:
        if ob.animation_data: ob.animation_data_clear()
        if ob.type == "LIGHT" and ob.data.animation_data: ob.data.animation_data_clear()
        if ob.name.startswith("smoke_") or ob.name == "leaf_emitter": ob.hide_render = True
    for lk in list(WL):
        if lk.to_socket.name == "Volume": WL.remove(lk)
    sc.render.engine = "CYCLES"
    # Mac Studio, macOS 14.2.1, Blender 5.3.0 (27 Nov 2026): Cycles on Metal waits for ever for its kernels
    # (ShaderCache::get_best_pipeline, the compiler service idle), so the pass runs on the CPU unless --device gpu.
    if opt.get("--device", "cpu") == "gpu":
        try:
            pr = bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type = "METAL"; pr.get_devices()
            for dv in pr.devices: dv.use = True
            sc.cycles.device = "GPU"
        except Exception as e: print("GPU not set:", e)
    else: sc.cycles.device = "CPU"
    sc.cycles.samples = SAMPLES; sc.cycles.use_adaptive_sampling = False; sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4; sc.cycles.transparent_max_bounces = 8; sc.cycles.seed = 0
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_depth = "16"
    sc.view_settings.view_transform = "Standard"; sc.view_settings.exposure = 0.0
    def render(name):
        sc.render.filepath = os.path.join(OUT, name); bpy.ops.render.render(write_still=True); print("rendered", name, flush=True)
    os.makedirs(OUT, exist_ok=True)
    if not os.path.exists(os.path.join(OUT, "s_0000.png")): render("s_0000.png")
    HIM = float(opt.get("--him", "2.33")); z = HIM; hw = z * 540.0 / F_PX; hh = z * 960.0 / F_PX; cy = z * (HOR - 960.0) / F_PX
    me = bpy.data.meshes.new("him_card"); bm = bmesh.new()
    vs = [bm.verts.new(v) for v in ((-hw, cy - hh, -z), (hw, cy - hh, -z), (hw, cy + hh, -z), (-hw, cy + hh, -z))]
    fc = bm.faces.new(vs); uv = bm.loops.layers.uv.new()
    for lp, t in zip(fc.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lp[uv].uv = t
    bm.to_mesh(me); card = bpy.data.objects.new("him_card", me); sc.collection.objects.link(card); card.parent = co
    for k in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter"): setattr(card, k, False)
    card.visible_shadow = True
    im_ = bpy.data.images.load(os.path.join(opt["--fg"], "f_0001.png")); im_.source = "SEQUENCE"; im_.colorspace_settings.name = "Non-Color"
    m = bpy.data.materials.new("him_card"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = im_; tx.image_user.frame_duration = NF; tx.image_user.frame_start = 1; tx.image_user.use_auto_refresh = True
    df = nt.nodes.new("ShaderNodeBsdfDiffuse"); tr = nt.nodes.new("ShaderNodeBsdfTransparent"); mx = nt.nodes.new("ShaderNodeMixShader"); out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tx.outputs["Alpha"], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(df.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs["Surface"])
    me.materials.append(m)
    # he is seated: his crossed legs and hips have depth the flat card does not. An unseen block the size of his lap
    # (shadow only), in place of the standing lane's two shoe blocks, gives the cushion its contact shade.
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.02, PLAT_H + 0.10 + 0.11)); lap = bpy.context.object; lap.scale = (0.86, 0.56, 0.22)
    bv_ = lap.modifiers.new("b", "BEVEL"); bv_.width = 0.08; bv_.segments = 4
    for k in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter"): setattr(lap, k, False)
    # --step K renders every K-th frame (and always the last): he sits almost still, so his soft shadow between two
    # rendered frames is their blend (lane/fill_shadow_steps.py). --start skips frames already rendered.
    step = int(opt.get("--step", "1")); start = int(opt.get("--start", "1"))
    todo = sorted(set(list(range(start, NF + 1, step)) + [NF]))
    for i in todo:
        sc.frame_set(i); render(f"s_{i:04d}.png")
    sys.exit(0)
if PASS == "depth":
    # v4 (28 Nov 2026): the hall's DEPTH from a camera path, for re-projecting a locked-off fight plate through a
    # moving camera (lane/reproject_room.py). --campath <json>: {"frames":[{"dx","dy","dz","pitch","yaw","lens"}]}
    # in the level camera's own axes (dx right, dy up, dz forward, metres; pitch up / yaw left in radians; lens = a
    # focal factor). Frame 0 = the level camera itself (d_0000.png), then d_0001.. along the path. The static hall
    # only: no air, no leaves, lanterns at rest. --anchor <mask.png> adds a card at --him + 0.03 m carrying the size
    # anchor's outline, so the model's copy of him moves with his real cut-out and stays hidden behind it.
    # PNG 16-bit, metres / 50 (build_scene.py's depth pass), one sample, no filter: a depth is never averaged.
    import json, bmesh
    from mathutils import Matrix
    sc.frame_set(PRE + 1)
    for ob in sc.objects:
        if ob.animation_data: ob.animation_data_clear()
        if ob.name.startswith("smoke_") or ob.name == "leaf_emitter" or ob.name.startswith("leaf_"): ob.hide_render = True
    for lk in list(WL):
        if lk.to_socket.name == "Volume": WL.remove(lk)
    dm = bpy.data.materials.new("depth"); dm.use_nodes = True; nt = dm.node_tree; nt.nodes.clear()
    cdn = nt.nodes.new("ShaderNodeCameraData"); mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = 1.0 / 50.0
    em_ = nt.nodes.new("ShaderNodeEmission"); o_ = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(cdn.outputs["View Z Depth"], mul.inputs[0]); nt.links.new(mul.outputs[0], em_.inputs["Color"]); nt.links.new(em_.outputs[0], o_.inputs["Surface"])
    for ob in sc.objects:
        if ob.type == "MESH" and not ob.hide_render:
            if not ob.data.materials: ob.data.materials.append(dm)
            for i_ in range(len(ob.material_slots)): ob.material_slots[i_].material = dm
    HIM = float(opt.get("--him", "2.33"))
    if opt.get("--anchor"):
        z = HIM + 0.03; hw = z * 540.0 / F_PX; hh = z * 960.0 / F_PX; cy = z * (HOR - 960.0) / F_PX
        me = bpy.data.meshes.new("anchor_card"); bm = bmesh.new()
        vs = [bm.verts.new(v) for v in ((-hw, cy - hh, -z), (hw, cy - hh, -z), (hw, cy + hh, -z), (-hw, cy + hh, -z))]
        fc = bm.faces.new(vs); uv = bm.loops.layers.uv.new()
        for lp, t in zip(fc.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lp[uv].uv = t
        bm.to_mesh(me); card = bpy.data.objects.new("anchor_card", me); sc.collection.objects.link(card)
        card.matrix_world = co.matrix_world.copy()          # fixed where the level camera stands, not on the moving one
        am = bpy.data.materials.new("anchor_depth"); am.use_nodes = True; an = am.node_tree; an.nodes.clear()
        im_ = bpy.data.images.load(opt["--anchor"]); im_.colorspace_settings.name = "Non-Color"
        tx = an.nodes.new("ShaderNodeTexImage"); tx.image = im_; tx.interpolation = "Closest"
        c2 = an.nodes.new("ShaderNodeCameraData"); m2_ = an.nodes.new("ShaderNodeMath"); m2_.operation = "MULTIPLY"; m2_.inputs[1].default_value = 1.0 / 50.0
        e2_ = an.nodes.new("ShaderNodeEmission"); tr_ = an.nodes.new("ShaderNodeBsdfTransparent"); mx_ = an.nodes.new("ShaderNodeMixShader"); o2 = an.nodes.new("ShaderNodeOutputMaterial")
        gt = an.nodes.new("ShaderNodeMath"); gt.operation = "GREATER_THAN"; gt.inputs[1].default_value = 0.5
        an.links.new(tx.outputs["Color"], gt.inputs[0]); an.links.new(c2.outputs["View Z Depth"], m2_.inputs[0]); an.links.new(m2_.outputs[0], e2_.inputs["Color"])
        an.links.new(gt.outputs[0], mx_.inputs[0]); an.links.new(tr_.outputs[0], mx_.inputs[1]); an.links.new(e2_.outputs[0], mx_.inputs[2]); an.links.new(mx_.outputs[0], o2.inputs["Surface"])
        try: am.surface_render_method = "DITHERED"
        except Exception as e: print("render method not set:", e)
        me.materials.append(am)
    for n_ in wo.node_tree.nodes:
        if n_.type == "BACKGROUND": n_.inputs[1].default_value = 0.0
    sc.view_settings.view_transform = "Raw"; sc.view_settings.look = "None"; sc.view_settings.exposure = 0.0; sc.view_settings.gamma = 1.0
    try: sc.eevee.taa_render_samples = 1
    except Exception as e: print("samples not set:", e)
    sc.render.filter_size = 0.01
    for k_ in ("use_raytracing", "use_volumetric_shadows", "use_shadows"):
        try: setattr(sc.eevee, k_, False)
        except Exception: pass
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1080, 1920, PCT
    st = sc.render.image_settings; st.file_format = "PNG"; st.color_depth = "16"; st.color_mode = "BW"; st.compression = 15
    path = json.load(open(opt["--campath"]))["frames"]; base = co.matrix_world.copy(); lens0 = cd.lens; shy0 = cd.shift_y
    os.makedirs(OUT, exist_ok=True)
    todo = [(0, {"dx": 0, "dy": 0, "dz": 0, "pitch": 0, "yaw": 0, "lens": 1.0})] + list(enumerate(path, 1))
    if opt.get("--only"): keep = {int(v) for v in opt["--only"].split(",")}; todo = [t for t in todo if t[0] in keep]
    for i_, q_ in todo:
        # camera axes: +X right, +Y up, -Z forward. Yaw about its up axis, then pitch about its right axis.
        local = Matrix.Translation((q_["dx"], q_["dy"], -q_["dz"])) @ Matrix.Rotation(q_.get("yaw", 0.0), 4, "Y") @ Matrix.Rotation(q_.get("pitch", 0.0), 4, "X")
        co.matrix_world = base @ local; cd.lens = lens0 * q_.get("lens", 1.0); cd.shift_y = shy0      # the shift is a share of the frame: the optical axis keeps its row
        bpy.context.view_layer.update()
        sc.render.filepath = os.path.join(OUT, f"d_{i_:04d}.png"); bpy.ops.render.render(write_still=True)
        if i_ % 24 == 0: print("depth", i_, flush=True)
    sys.exit(0)
if PASS == "front":
    # What is NEARER the camera than him, alone, on a transparent film (laid over him in the comp): leaves blown
    # across the foreground and the dust the near fight kicks up off the floor. Lit by the hall's own lights.
    # --dust f0,f1 : the frames (of the shot) between which the near fighters cross; the dust rises behind them.
    HIM = float(opt.get("--him", "2.33")); cd.clip_end = HIM - 0.03
    for ob in sc.objects:
        if ob.type == "MESH" and not ob.name.startswith("leaf_"): ob.visible_camera = False
        if ob.name.startswith("smoke_"): ob.hide_render = True
    for lk in list(WL):
        if lk.to_socket.name == "Volume": WL.remove(lk)
    # EEVEE's transparent film leaves a volume out of the alpha (seen 27 Nov: alpha 0 with the dust in view), so the
    # pass is rendered twice, against a white card and against a black one just beyond his depth: the difference is
    # what the layer lets through (alpha = 1 - (white - black)), the black one is its own light (premultiplied).
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_depth = "16"; sc.view_settings.view_transform = "Standard"
    bpy.ops.mesh.primitive_plane_add(size=1); bk = bpy.context.object; bk.name = "front_backing"; bk.parent = co
    bk.location = (0, 0, -(HIM - 0.04)); bk.scale = (8, 8, 1)
    bm_ = bpy.data.materials.new("front_backing"); bm_.use_nodes = True; BN = bm_.node_tree.nodes
    for n in list(BN): BN.remove(n)
    bo = BN.new("ShaderNodeOutputMaterial"); be = BN.new("ShaderNodeEmission"); bm_.node_tree.links.new(be.outputs[0], bo.inputs["Surface"])
    bk.data.materials.append(bm_); bk.visible_shadow = False; BACK_E = be
    try: sc.render.use_motion_blur = True; sc.render.motion_blur_shutter = 0.5
    except Exception as e: print("motion blur not set:", e)
    # a second, small leaf source just off the cliff side of the foreground: a few leaves cross in front of him
    bpy.ops.mesh.primitive_plane_add(size=1, location=(CAMX + 2.6, DIST - 1.3, PLAT_H + 1.2), rotation=(0, math.pi / 2, 0))
    e2 = bpy.context.object; e2.name = "leaf_emitter_near"; e2.scale = (2.2, 1.6, 1); e2.hide_render = False; e2.visible_camera = False
    p2 = e2.modifiers.new("leaves_near", "PARTICLE_SYSTEM").particle_system; q = p2.settings
    q.count = int(opt.get("--near-leaves", "26")); q.frame_start = PRE - 30; q.frame_end = PRE + NF; q.lifetime = 140; q.emit_from = "FACE"
    q.normal_factor = -2.2; q.factor_random = 0.9; q.render_type = "COLLECTION"; q.instance_collection = leaf_col; q.use_collection_pick_random = True
    q.particle_size = 0.8; q.size_random = 0.5; q.use_rotations = True; q.rotation_mode = "NONE"; q.rotation_factor_random = 1.0; q.phase_factor_random = 2.0
    q.angular_velocity_mode = "RAND"; q.angular_velocity_factor = 5.0; q.effector_weights.gravity = 0.10; q.drag_factor = 0.15
    p2.seed = 11; e2.show_instancer_for_render = False
    # the kicked-up dust: a low cloud between the camera and the platform that swells as the near fighters cross,
    # drifts the way they went (toward the cliff side is +X; they cross toward camera-left, +X) and thins out
    d0, d1 = (int(v) for v in opt.get("--dust", "100,165").split(","))
    bpy.ops.mesh.primitive_cube_add(size=1, location=(CAMX, DIST - 1.25, PLAT_H + 0.35)); du = bpy.context.object; du.name = "dust"
    du.scale = (3.4, 1.5, 1.5); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); du.visible_camera = True
    m = bpy.data.materials.new("dust"); m.use_nodes = True; N = m.node_tree.nodes; Lk = m.node_tree.links
    for n in list(N): N.remove(n)
    out = N.new("ShaderNodeOutputMaterial"); vol = N.new("ShaderNodeVolumePrincipled"); tc = N.new("ShaderNodeTexCoord"); mp = N.new("ShaderNodeMapping")
    nz = N.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 1.7; nz.inputs["Detail"].default_value = 7.0; nz.inputs["Roughness"].default_value = 0.62
    ramp = N.new("ShaderNodeValToRGB"); ramp.color_ramp.elements[0].position = 0.46; ramp.color_ramp.elements[1].position = 0.78
    gr = N.new("ShaderNodeTexGradient"); gr.gradient_type = "SPHERICAL"; mg = N.new("ShaderNodeMapping"); mg.inputs["Scale"].default_value = (0.62, 1.4, 0.95)
    mg.inputs["Location"].default_value = (0, 0, 0.45)      # densest low, fading upward and to the sides
    m1 = N.new("ShaderNodeMath"); m1.operation = "MULTIPLY"; m2 = N.new("ShaderNodeMath"); m2.operation = "MULTIPLY"; m2.name = "dust_amount"
    Lk.new(tc.outputs["Object"], mp.inputs["Vector"]); Lk.new(mp.outputs["Vector"], nz.inputs["Vector"]); Lk.new(nz.outputs["Fac"], ramp.inputs["Fac"])
    Lk.new(tc.outputs["Object"], mg.inputs["Vector"]); Lk.new(mg.outputs["Vector"], gr.inputs["Vector"])
    Lk.new(ramp.outputs["Color"], m1.inputs[0]); Lk.new(gr.outputs["Fac"], m1.inputs[1]); Lk.new(m1.outputs["Value"], m2.inputs[0]); Lk.new(m2.outputs["Value"], vol.inputs["Density"])
    vol.inputs["Color"].default_value = (0.62, 0.58, 0.52, 1); vol.inputs["Anisotropy"].default_value = 0.3
    Lk.new(vol.outputs["Volume"], out.inputs["Volume"]); du.data.materials.append(m)
    peak = float(opt.get("--dust-peak", "0.9")); prefs = bpy.context.preferences.edit; prev = prefs.keyframe_new_interpolation_type
    prefs.keyframe_new_interpolation_type = "BEZIER"
    for f, v in ((PRE + 1, 0.0), (PRE + d0, 0.0), (PRE + (d0 + d1) // 2, peak * 0.7), (PRE + d1 + 6, peak), (PRE + min(NF, d1 + 40), peak * 0.45), (PRE + NF + 30, peak * 0.2)):
        m2.inputs[1].default_value = v; m2.inputs[1].keyframe_insert("default_value", frame=f)
    prefs.keyframe_new_interpolation_type = "LINEAR"
    for f, x in ((PRE + 1, 0.0), (PRE + NF + 2, -0.55)):          # the noise slides: the cloud drifts and rolls
        mp.inputs["Location"].default_value = (x, 0.1 * x, 0.35 * x); mp.inputs["Location"].keyframe_insert("default_value", frame=f)
    prefs.keyframe_new_interpolation_type = prev
frames = [PRE + 1] if STILL else range(PRE + 1, PRE + NF + 1)
if opt.get("--only"): frames = [PRE + int(v) for v in opt["--only"].split(",")]
for i, f in enumerate(frames, 1):
    if opt.get("--only"): i = f - PRE
    if PASS == "front":
        sc.frame_set(f)
        if opt.get("--debug-dust") == "1":
            dg = bpy.context.evaluated_depsgraph_get(); mm = bpy.data.materials["dust"].evaluated_get(dg)
            print("DEBUG dust amount at", i, mm.node_tree.nodes["dust_amount"].inputs[1].default_value, "dust visible", du.visible_camera, du.hide_render, tuple(du.dimensions), tuple(du.location))
        for tag, v in (("fa", 1.0), ("fb", 0.0)):
            BACK_E.inputs["Color"].default_value = (v, v, v, 1); BACK_E.inputs["Strength"].default_value = 1.0
            sc.render.filepath = os.path.join(OUT, CAM, f"{tag}_{i:04d}.png"); bpy.ops.render.render(write_still=True)
        print("rendered", CAM, i, flush=True); continue
    sc.frame_set(f)
    sc.render.filepath = os.path.join(OUT, CAM, f"f_{i:04d}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", CAM, i, flush=True)
