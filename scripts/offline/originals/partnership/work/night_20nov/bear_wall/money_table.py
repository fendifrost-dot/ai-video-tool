"""The money table scene in the Blender bear-wall room (Fendi, 20 Nov 2026: "I thought you were building that scene in
blender from the image I provided of the wall"). Builds the room with bear_wall_build.py (no render), then adds a table of
banded hundred-dollar bundles, a white bowl of salad, a fork, a linen napkin and a dark wooden chair, and renders a slow
pull-back from the table top to the whole wall. Every surface is computed; the bill face is drawn here with OpenCV.

usage: Blender -b --factory-startup -P money_table.py -- <bear_wall dir> --cam "" --save 0 --out <out>
       [--frames 36] [--samples 32] [--pct 100] [--still 0|1]   (still 1: first and last frame only)
"""
import math
import random
import sys

exec(open(sys.argv[sys.argv.index("--") + 1] + "/bear_wall_build.py").read(), globals())

random.seed(11)
TX, TY = -0.30, -1.95  # table centre (wall at y = 0, camera side is -y); under the bear's muzzle
TW, TD, TH = 0.94, 0.80, 0.76


BILL = bpy.data.images.load(D + "/bill_face.png")  # drawn by bill_face.py


def mat_bundle():
    """unit cube bundle: bill face on top/bottom, paper-edge stripes on the sides, a mustard $10,000 strap across"""
    mat = bpy.data.materials.new("money_bundle"); mat.use_nodes = True
    nt = mat.node_tree; N = nt.nodes; L = nt.links
    for n in list(N):
        N.remove(n)
    out = N.new("ShaderNodeOutputMaterial"); bsdf = N.new("ShaderNodeBsdfPrincipled")
    L.new(bsdf.outputs[0], out.inputs[0])
    tc = N.new("ShaderNodeTexCoord"); geo = N.new("ShaderNodeNewGeometry")
    sep = N.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Object"], sep.inputs[0])

    def m(op, a, b=None, clamp=False):
        n = N.new("ShaderNodeMath"); n.operation = op; n.use_clamp = clamp
        for i, v in enumerate([a, b] if b is not None else [a]):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                L.new(v, n.inputs[i])
        return n.outputs[0]

    fx = m("FRACT", m("ADD", sep.outputs[0], 0.5)); fy = m("FRACT", m("ADD", sep.outputs[1], 0.5))
    cmb = N.new("ShaderNodeCombineXYZ"); L.new(fx, cmb.inputs[0]); L.new(fy, cmb.inputs[1])
    img = N.new("ShaderNodeTexImage"); img.image = BILL; img.extension = "REPEAT"
    L.new(cmb.outputs[0], img.inputs[0])
    # paper edges: fine light/dark lines along z
    wave = N.new("ShaderNodeTexWave"); wave.wave_type = "BANDS"; wave.bands_direction = "Z"
    wave.inputs["Scale"].default_value = 60.0; wave.inputs["Distortion"].default_value = 1.5
    L.new(tc.outputs["Object"], wave.inputs[0])
    edge = N.new("ShaderNodeMix"); edge.data_type = "RGBA"
    L.new(wave.outputs["Fac"], edge.inputs["Factor"])
    edge.inputs["A"].default_value = (0.40, 0.44, 0.38, 1); edge.inputs["B"].default_value = (0.58, 0.60, 0.52, 1)
    # top vs side by the normal
    nsep = N.new("ShaderNodeSeparateXYZ"); L.new(geo.outputs["Normal"], nsep.inputs[0])
    obj_n = N.new("ShaderNodeVectorTransform"); obj_n.vector_type = "NORMAL"
    obj_n.convert_from = "WORLD"; obj_n.convert_to = "OBJECT"
    top = m("GREATER_THAN", m("ABSOLUTE", nsep.outputs[2]), 0.7)
    face = N.new("ShaderNodeMix"); face.data_type = "RGBA"
    L.new(top, face.inputs["Factor"]); L.new(edge.outputs[2], face.inputs["A"]); L.new(img.outputs[0], face.inputs["B"])
    # the strap: a band across the middle of the long side (local x within +-0.07)
    strap = m("LESS_THAN", m("ABSOLUTE", m("SUBTRACT", fx, 0.5)), 0.05)
    col = N.new("ShaderNodeMix"); col.data_type = "RGBA"
    L.new(strap, col.inputs["Factor"]); L.new(face.outputs[2], col.inputs["A"])
    col.inputs["B"].default_value = (*lin("#C8A048"), 1)
    L.new(col.outputs[2], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.72
    return mat


MB = mat_bundle()
BW, BD, BH = 0.156, 0.066, 0.011  # a strap of 100 notes


def bundle_block(name, loc, nx, ny, nz, rot=0.0, jitter=0.0):
    """nx x ny x nz bundles from one cube with array modifiers (scale stays unapplied: object coords = one bill)"""
    bpy.ops.mesh.primitive_cube_add(size=1.0)
    o = bpy.context.active_object; o.name = name
    o.scale = (BW, BD, BH)
    bv = o.modifiers.new("bevel", "BEVEL"); bv.width = 0.06; bv.segments = 2
    for ax, n in ((0, nx), (1, ny), (2, nz)):
        if n > 1:
            a = o.modifiers.new(f"arr{ax}", "ARRAY"); a.count = n
            off = [0.0, 0.0, 0.0]; off[ax] = 1.0 + (0.02 if ax < 2 else 0.0)
            a.relative_offset_displace = off
    o.location = loc; o.rotation_euler = (0, 0, rot + random.uniform(-jitter, jitter))
    o.data.materials.append(MB)
    return o


# table top: two layers of bundles, 6 across x 12 deep, laid crosswise in the second layer
x0, y0 = TX - TW / 2 + BW / 2, TY - TD / 2 + BD / 2
bundle_block("top_a", (x0, y0, TH - 2 * BH + BH / 2), 6, 12, 2)
# legs: columns of bundles, alternating direction every layer is too many objects; two stacked columns per leg
LEG_N = int((TH - 2 * BH) / BH)
for i, (sx, sy) in enumerate([(-1, -1), (1, -1), (-1, 1), (1, 1)]):
    lx = TX + sx * (TW / 2 - BW / 2 - 0.01); ly = TY + sy * (TD / 2 - BD - 0.01)
    bundle_block(f"leg{i}", (lx, ly - BD / 2, BH / 2), 1, 2, LEG_N, jitter=0.02)

# bowl: a half sphere shell, white glazed ceramic
bowl_z = TH + 0.002
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.15, segments=64, ring_count=32, location=(TX - 0.08, TY + 0.02, bowl_z + 0.085))
b = bpy.context.active_object; b.name = "bowl"
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="DESELECT"); bpy.ops.object.mode_set(mode="OBJECT")
for v in b.data.vertices:
    v.select = v.co.z > 0.0
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.delete(type="VERT"); bpy.ops.object.mode_set(mode="OBJECT")
b.scale = (1, 1, 0.58)
b.modifiers.new("solid", "SOLIDIFY").thickness = 0.008
b.modifiers.new("sub", "SUBSURF").levels = 1
for p in b.data.polygons:
    p.use_smooth = True
b.data.materials.append(mat_plain("ceramic", lin("#F3F1EC"), 0.12))
# salad: leaves (flattened, curled discs) and cherry tomatoes in a mound
greens = [mat_plain(f"leaf{i}", lin(c), 0.6) for i, c in enumerate(["#3E7A2A", "#5A9636", "#2C5E1F", "#9DBF5A", "#6E8F2E", "#24461A", "#B7CC6E"])]
cuc = mat_plain("cucumber", lin("#B9D08A"), 0.4)
tom = mat_plain("tomato", lin("#B0201A"), 0.18)
bc = Vector((TX - 0.08, TY + 0.02, bowl_z + 0.085))
for i in range(320):
    r = 0.115 * math.sqrt(random.random()); a = random.uniform(0, 2 * math.pi)
    z = bc.z - 0.02 + 0.05 * (1 - (r / 0.12) ** 2) + random.uniform(-0.01, 0.012)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, segments=12, ring_count=6,
                                         location=(bc.x + r * math.cos(a), bc.y + r * math.sin(a), z))
    lf = bpy.context.active_object; lf.name = f"leaf{i}"
    lf.scale = (random.uniform(0.014, 0.032), random.uniform(0.009, 0.02), 0.0018)
    lf.rotation_euler = (random.uniform(-0.9, 0.9), random.uniform(-0.9, 0.9), random.uniform(0, 6.3))
    sd = lf.modifiers.new("bend", "SIMPLE_DEFORM"); sd.deform_method = "BEND"; sd.angle = random.uniform(0.4, 1.4)
    tw = lf.modifiers.new("twist", "SIMPLE_DEFORM"); tw.deform_method = "TWIST"; tw.angle = random.uniform(-0.8, 0.8)
    lf.data.materials.append(greens[i % len(greens)])
    for p in lf.data.polygons:
        p.use_smooth = True
for i in range(9):
    r = 0.09 * math.sqrt(random.random()); a = random.uniform(0, 2 * math.pi)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.014, location=(bc.x + r * math.cos(a), bc.y + r * math.sin(a), bc.z + 0.03))
    t = bpy.context.active_object; t.data.materials.append(tom)
    for p in t.data.polygons:
        p.use_smooth = True
for i in range(7):
    r = 0.09 * math.sqrt(random.random()); a = random.uniform(0, 2 * math.pi)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.016, depth=0.005, location=(bc.x + r * math.cos(a), bc.y + r * math.sin(a), bc.z + 0.028),
                                        rotation=(random.uniform(-0.6, 0.6), random.uniform(-0.6, 0.6), 0))
    bpy.context.active_object.data.materials.append(cuc)
# fork resting on the bowl rim, handle toward the camera-right
steel = mat_plain("steel", lin("#C9CBCF"), 0.18, 1.0)
bpy.ops.mesh.primitive_cube_add(size=1.0, location=(TX + 0.13, TY - 0.06, TH + 0.035))
fk = bpy.context.active_object; fk.name = "fork"; fk.scale = (0.19, 0.012, 0.003)
fk.scale = (0.15, 0.011, 0.003); fk.rotation_euler = (0, math.radians(-14), math.radians(25)); fk.data.materials.append(steel)
for t in range(4):
    bpy.ops.mesh.primitive_cube_add(size=1.0)
    tn = bpy.context.active_object; tn.scale = (0.05, 0.003, 0.002); tn.parent = fk
    tn.matrix_parent_inverse.identity(); tn.location = (-0.62, (t - 1.5) * 0.55, 0.0); tn.scale = (0.35, 0.22, 0.8)
    tn.data.materials.append(steel)
# napkin: a soft folded slab of linen
nap = mat_plain("linen", lin("#D9D0C0"), 0.95)
bpy.ops.mesh.primitive_plane_add(size=1.0, location=(TX + 0.27, TY + 0.16, TH + 0.008), rotation=(0, 0, math.radians(8)))
nk = bpy.context.active_object; nk.name = "napkin"; nk.scale = (0.26, 0.20, 1)
nk.modifiers.new("sub", "SUBSURF").levels = 4; nk.modifiers["sub"].subdivision_type = "SIMPLE"
tx = bpy.data.textures.new("folds", "CLOUDS"); tx.noise_scale = 0.08
dp = nk.modifiers.new("disp", "DISPLACE"); dp.texture = tx; dp.strength = 0.022; dp.texture_coords = "GLOBAL"
nk.modifiers.new("solid", "SOLIDIFY").thickness = 0.003; nk.data.materials.append(nap)
for p in nk.data.polygons:
    p.use_smooth = True

# chair: dark stained wood, behind the table facing the camera
cw = mat_wood("chair_walnut", lin("#4A2C1A"), lin("#1E110A"), True, 2.0)


def box(name, size, loc, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.scale = size
    bv = o.modifiers.new("bevel", "BEVEL"); bv.width = 0.004; bv.segments = 2
    o.data.materials.append(mat)
    return o


CX, CY = TX + 0.05, TY + TD / 2 + 0.28
SW, SD, SH = 0.46, 0.44, 0.46
box("seat", (SW, SD, 0.035), (CX, CY, SH), cw)
for i, (sx, sy) in enumerate([(-1, -1), (1, -1), (-1, 1), (1, 1)]):
    hgt = SH if sy < 0 else 0.98
    box(f"chairleg{i}", (0.038, 0.038, hgt), (CX + sx * (SW / 2 - 0.02), CY + sy * (SD / 2 - 0.02), hgt / 2), cw)
for k, z in enumerate((0.70, 0.88)):
    box(f"slat{k}", (SW - 0.04, 0.02, 0.07), (CX, CY + SD / 2 - 0.02, z), cw)
box("rail", (SW - 0.04, 0.02, 0.03), (CX, CY - SD / 2 + 0.02, 0.18), cw)

# a warm practical over the table so it reads as the subject of the room
kelvin_light("table_key", "AREA", (TX, TY - 0.2, 2.6), (TX, TY, TH), 55, 3000, (0.8, 0.8))

# ------------------------------------------------------------------------------------- the camera: pull-back
cam = bpy.data.cameras.new("pull"); cam.sensor_fit = "HORIZONTAL"; cam.sensor_width = 36.0
co = bpy.data.objects.new("pull", cam); scene.collection.objects.link(co); scene.camera = co
cam.dof.use_dof = True; cam.dof.aperture_fstop = 4.0
A = {"loc": Vector((TX + 0.02, TY - 1.45, 1.22)), "tilt": -17.0, "hfov": 50.0, "focus": 1.5}
B = {"loc": Vector((TX + 0.05, -6.9, 1.42)), "tilt": -4.0, "hfov": 56.0, "focus": 5.1}
n = int(opt.get("frames", "36"))
scene.frame_start, scene.frame_end = 1, n
scene.render.fps = 24
for f, s in ((1, A), (n, B)):
    co.location = s["loc"]; co.rotation_euler = (math.radians(90 + s["tilt"]), 0, 0)
    cam.lens = 18.0 / math.tan(math.radians(s["hfov"]) / 2); cam.dof.focus_distance = s["focus"]
    co.keyframe_insert("location", frame=f); co.keyframe_insert("rotation_euler", frame=f)
    cam.keyframe_insert("lens", frame=f); cam.dof.keyframe_insert("focus_distance", frame=f)
try:  # ease in and out like a dolly
    for fc in list(co.animation_data.action.fcurves) + list(cam.animation_data.action.fcurves):
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"; kp.easing = "AUTO"
except Exception as e:
    print("easing default:", e)
scene.render.image_settings.color_depth = "8"
if opt.get("still", "0") == "1":
    for f in (1, n):
        scene.frame_set(f)
        scene.render.filepath = f"{opt['out']}/money_table_f{f:03d}.png"
        bpy.ops.render.render(write_still=True)
else:
    scene.render.filepath = f"{opt['out']}/money_table_pull_####"
    bpy.ops.render.render(animation=True)
bpy.ops.wm.save_as_mainfile(filepath=opt["out"] + "/money_table.blend")
print("done")
