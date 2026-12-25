"""Meditate: the cliffside kung fu hall, built in Blender and rendered EMPTY from Fendi's four take cameras. $0.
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
Deterministic: every random draw is seeded."""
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
box("platform", (1.6, 1.6, PLAT_H), (0, 0, PLAT_H / 2), M_WOOD)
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
        if j % 2: cyl(f"tip_{ry}_{j}", 0.04, 0.3, (-8.85, ry - 0.85 + 0.24 * j, 2.45), M_STEEL, verts=6)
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
t.image = img("backdrop.jpeg"); t.extension = "EXTEND"; e.inputs["Strength"].default_value = 1.15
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
        ld = bpy.data.lights.new(f"lflame_{x}_{y}", "POINT"); ld.color = (1.0, 0.42, 0.15); ld.energy = 60; ld.shadow_soft_size = 0.25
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
so.rotation_euler = Vector((-1.0, -0.55, -0.2)).to_track_quat("-Z", "Y").to_euler()   # low, from the cliff (+X), shafts fall back across the floor behind him
key = bpy.data.lights.new("key_soft", "AREA"); key.shape = "RECTANGLE"; key.size = 3.0; key.size_y = 2.0
key.color = (1.0, 0.97, 0.93); key.energy = KEY_E
ko = bpy.data.objects.new("key_soft", key); sc.collection.objects.link(ko); ko.location = (0.2, 3.6, 1.9)
ko.rotation_euler = (Vector((0, 0, 0.9)) - ko.location).to_track_quat("-Z", "Y").to_euler()
fill = bpy.data.lights.new("cliff_bounce", "AREA"); fill.size = 8; fill.color = (1.0, 0.9, 0.8); fill.energy = FILL_E
fo = bpy.data.objects.new("cliff_bounce", fill); sc.collection.objects.link(fo); fo.location = (5.0, -6, 2.5)
fo.rotation_euler = (math.radians(90), 0, math.radians(90))
wo = bpy.data.worlds.new("world"); sc.world = wo; wo.use_nodes = True; WN = wo.node_tree.nodes; WL = wo.node_tree.links
WN["Background"].inputs["Color"].default_value = (0.5, 0.56, 0.68, 1); WN["Background"].inputs["Strength"].default_value = 0.35
wv = WN.new("ShaderNodeVolumePrincipled"); wv.inputs["Density"].default_value = 0.012; wv.inputs["Anisotropy"].default_value = 0.55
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
    if ob is root or ob.parent is not None or ob.type == "CAMERA" or ob.name.startswith(("platform", "pfoot")): continue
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

# ---------------------------------------------------------------- white card where he sits (setup_comp_inputs.py --card)
if opt.get("--card", "0") == "1":
    cm = mat_flat("white_card", (0.8, 0.8, 0.8), rough=0.9)
    cc = box("white_card", (0.4, 0.01, 0.4), (0, 0.15, PLAT_H + 0.55), cm)
    cc.rotation_euler = (0, 0, math.atan2(co.location.x, co.location.y) * -1)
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
frames = [PRE + 1] if STILL else range(PRE + 1, PRE + NF + 1)
for i, f in enumerate(frames, 1):
    sc.frame_set(f)
    sc.render.filepath = os.path.join(OUT, CAM, f"f_{i:04d}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", CAM, i, flush=True)
