"""BLENDER PREVIZ for the regenerate route (Fendi, 29 Nov 2026: "sending the Blender movement pattern to [Seedance] so it
gets it correct every time ... we can animate the characters, we can create the dust ... within Blender and then run it
straight through"). $0.
usage: blender -b --factory-startup --enable-autoexec -P crane_previz.py -- <addon parent dir> <passes dir (Source =
        his take's crop, decorated pillow)> <terrace_layout2.py> <weapon_racks.json> <out dir> <first frame 0-based>
        <last frame> [samples 16] [arc deg 30] [end distance m 1.6] [rise m 0.5] [check 0|1]
THE SCENE is the terrace LAYOUT in metres (terrace_layout2.py, the approved still's geometry: floor, railings, stupas,
monastery, racks where WE put them, six monks), complete in 3D, so the camera can really travel round him.
HE is Beeble's depth relief (the add-on's own import; the Blender 5.3 depth repair as addon_light.py), placed exactly
as addon_light.py places him, showing HIS OWN PIXELS (the material's render_to_original = 1: unlit footage on the
relief). The relief still casts his shadow on the stone.
THE CAMERA starts as camera 6547 and makes one crane move: an arc to its right round him while it pushes in and
rises, tilting down to keep him in frame.
MOVEMENT built here: monks breathe and sway, two bring their hands together (two already pray), a string of prayer
flags flaps, dust puffs and dry leaves blow across the stone and off the cliff-side railing, clouds drift, spindrift
blows off the ridges. All crude on purpose: this is the pattern the video model follows, not the final picture."""
import bpy, sys, os, math, json, importlib, random
from mathutils import Matrix, Vector
A = sys.argv[sys.argv.index("--") + 1:]; addon, passes, layout, racks, out, f0, f1 = A[0], A[1], A[2], A[3], A[4], int(A[5]), int(A[6])
samples = int(A[7]) if len(A) > 7 else 16; ARC = float(A[8]) if len(A) > 8 else 30.0; REND = float(A[9]) if len(A) > 9 else 1.6; RISE = float(A[10]) if len(A) > 10 else 0.5; check = len(A) > 11 and A[11] == "1"
os.makedirs(out, exist_ok=True); NF = 120
src = open(layout).read().rstrip("\n").split("\n"); assert src[-1].startswith("sc.render.filepath = out"), src[-1][:60]
keep = list(sys.argv); sys.argv = ["blender", "--", os.path.join(out, "layout_p.png"), "--cam", "6547", "--racks", racks, "--monks", "1", "--skygrad", "1.7"]
ns = {"__name__": "terrace_layout2"}; exec(compile("\n".join(src[:-1]), layout, "exec"), ns); sys.argv = keep
sc = bpy.context.scene; co = ns["co"]; sc.frame_start, sc.frame_end = 0, NF - 1
bodies = [o for o in bpy.data.objects if o.type == "MESH" and o.data.materials and o.data.materials[0].name.startswith("maroon")]
heads = [o for o in bpy.data.objects if o.type == "MESH" and o.data.materials and o.data.materials[0].name.startswith("skin")]
snow = [o for o in bpy.data.objects if o.type == "MESH" and o.data.materials and o.data.materials[0].name.startswith("snow")]
assert len(bodies) == 6 and len(heads) == 6, (len(bodies), len(heads))
# him
sys.path.insert(0, addon); m = importlib.import_module("beeble-addon"); m.register()
sc.render.fps = 24; sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1152, 2048, 100
r = bpy.ops.beeble.import_shot(shot_path=passes); cam = sc.camera; assert cam and cam.name.startswith("BeebleCam"), (r, cam)
root = next(o for o in bpy.data.objects if o.name.startswith("BeebleAnchor")); foot = next(o for o in bpy.data.objects if o.name.startswith("BeebleFootage."))
md = foot.modifiers["VertexDisplacement_IMAGE"]; dep = next(i for i in bpy.data.images if i.name.startswith("INPUT_DEPTH_map"))
if md.properties.inputs.Socket_2.value is None: md.properties.inputs.Socket_2.value = dep; print("REPAIR: depth image connected to the relief (Blender 5.3)")
foot.active_material["render_to_original"] = 1.0; foot.active_material.update_tag()
if len(A) > 12:                                                          # his take's crop WITH THE DECORATED PILLOW in place of Beeble's Source pass (same crop, same file names)
    for im in bpy.data.images:
        bn = os.path.basename(bpy.path.abspath(im.filepath))
        if bn.startswith("Source_"): im.filepath = os.path.join(A[12], bn); im.reload(); print("SOURCE ->", im.filepath)
if len(A) > 13:                                                          # his depth with the wall behind him filled from his own outline (depth_fill.py): no streaks at his edge from the side
    for im in bpy.data.images:
        bn = os.path.basename(bpy.path.abspath(im.filepath))
        if bn.startswith("Depth_"): im.filepath = os.path.join(A[13], bn); im.reload(); print("DEPTH ->", im.filepath)
for mo in foot.modifiers:
    if mo.type == "SUBSURF": mo.levels = min(mo.levels, 6); mo.render_levels = min(mo.render_levels, 6)
bpy.context.view_layer.update()
CAMPOS, F, PP = Vector((-0.056, 2.63, 1.0)), 3128.9, (1080.0, 1852.0); th = math.radians(3.518); c, s = math.cos(th), math.sin(th); tt = (214.89868, -63.607952)
ux, uy = 436 + 576 - tt[0], 1400 + 1024 - tt[1]; sx, sy = c * ux + s * uy, -s * ux + c * uy - 1.0
fwd = Vector((sx - PP[0], -(sy - PP[1]), -F)).normalized(); z = -fwd; x = Vector((0, 1, 0)).cross(z).normalized(); y = z.cross(x); look = Matrix((x, y, z)).transposed().to_4x4()
Rcam = (Matrix.Rotation(math.radians(180), 4, "Z") @ Matrix.Rotation(math.radians(90), 4, "X")); roll = Matrix.Rotation(th, 4, "Z")
depth_b = abs(json.load(open(os.path.join(passes, "Camera.json")))["frames"][0]["position_median"][2]); k = (2.2461 / max(1e-6, -fwd.z)) / depth_b
T = Matrix.Translation(CAMPOS) @ Rcam @ look @ roll @ Matrix.Scale(k, 4) @ cam.matrix_world.inverted(); root.matrix_world = T @ root.matrix_world; bpy.context.view_layer.update()
root.matrix_world = Matrix.Translation((0, 0, 0.04)) @ root.matrix_world; bpy.context.view_layer.update()   # 4 cm up: the relief's lowest pillow pixels sat under the stone
sc.camera = co; HIM = CAMPOS + (Rcam.to_3x3() @ fwd) * (2.2461 / max(1e-6, -fwd.z)); print("HIM (crop centre) at", tuple(round(v, 3) for v in HIM))
# the crane move
ease = lambda t: 0.5 * (t + t * t * (3 - 2 * t)); P = Vector((HIM.x, HIM.y)); C0 = Vector((CAMPOS.x, CAMPOS.y)); r0 = (C0 - P).length; ph0 = math.atan2(-(C0.x - P.x), C0.y - P.y)
ZT = 0.55; tilt_end = math.degrees(math.atan2(1.0 + RISE - ZT, REND))
for f in range(NF):
    t = ease(f / (NF - 1.0)); ph = ph0 + math.radians(ARC) * t; rr = r0 + (REND - r0) * t; pos = P + rr * Vector((-math.sin(ph), math.cos(ph))); h = P - pos
    rz_look = math.atan2(-h.x, h.y); d = (rz_look - math.pi + math.pi) % (2 * math.pi) - math.pi; w = min(1.0, t / 0.12); rz = math.pi + w * d
    co.location = (pos.x, pos.y, 1.0 + RISE * t); co.rotation_euler = (math.radians(90.0 - tilt_end * t), 0, rz); co.keyframe_insert("location", frame=f); co.keyframe_insert("rotation_euler", frame=f)
print(f"MOVE: arc {ARC} deg to the camera's right, distance {r0:.2f} -> {REND:.2f} m, height 1.00 -> {1.0 + RISE:.2f} m, tilt 0 -> {tilt_end:.1f} deg down")
def mat(nm, rgb, rough=0.8):
    mm = bpy.data.materials.new(nm); mm.use_nodes = True; b = mm.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = rough; return mm
def soft(nm, rgb, alpha):                                                # a soft-edged puff: see-through toward its outline
    mm = bpy.data.materials.new(nm); mm.use_nodes = True; nt = mm.node_tree; nt.nodes.clear(); o_ = nt.nodes.new("ShaderNodeOutputMaterial"); lw = nt.nodes.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.35
    inv = nt.nodes.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1.0; nt.links.new(lw.outputs["Facing"], inv.inputs[1]); pw = nt.nodes.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = 2.2; nt.links.new(inv.outputs[0], pw.inputs[0])
    ml = nt.nodes.new("ShaderNodeMath"); ml.operation = "MULTIPLY"; ml.inputs[1].default_value = alpha; nt.links.new(pw.outputs[0], ml.inputs[0]); tr = nt.nodes.new("ShaderNodeBsdfTransparent"); df = nt.nodes.new("ShaderNodeBsdfDiffuse"); df.inputs["Color"].default_value = (*rgb, 1)
    mx = nt.nodes.new("ShaderNodeMixShader"); nt.links.new(ml.outputs[0], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(df.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o_.inputs["Surface"]); return mm
def ball(nm, rad, loc, scale, mm, shadow=True):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=rad, segments=24, ring_count=12); o = bpy.context.object; o.name = nm; o.location = loc; o.scale = scale; o.data.materials.append(mm); bpy.ops.object.shade_smooth(); o.visible_shadow = shadow; return o
def key(o, f, **kw):
    for kk, v in kw.items(): setattr(o, kk, v); o.keyframe_insert(kk, frame=f)
random.seed(11); SKIN = mat("hand_skin", (0.45, 0.30, 0.22))
# monks: breath, sway, hands
order = sorted(range(6), key=lambda i: (round(bodies[i].location.y, 2), -bodies[i].location.x)); pray = {order[1]: "already", order[4]: "already", order[0]: "goes", order[3]: "goes"}
for i, (b, hd) in enumerate(zip(bodies, heads)):
    mpos = Vector((b.location.x, b.location.y)); face = (Vector((0.0, 0.3)) - mpos); face = face.normalized() if face.length > 1e-3 else Vector((0, 1)); lat = Vector((-face.y, face.x)); ph_ = random.uniform(0, 6.28); per = random.uniform(70, 95); bz = b.scale.z; hz = hd.location.z; hx, hy = hd.location.x, hd.location.y
    for f in range(0, NF, 6):
        q = math.sin(2 * math.pi * f / per + ph_); key(b, f, scale=(b.scale.x, b.scale.y, bz * (1 + 0.03 * q))); key(hd, f, location=(hx + 0.012 * math.sin(2 * math.pi * f / (per * 1.7) + ph_) * lat.x, hy + 0.012 * math.sin(2 * math.pi * f / (per * 1.7) + ph_) * lat.y, hz + 0.012 * q))
    mode = pray.get(i, "rest"); knee = lambda sg: (mpos.x + face.x * 0.30 + lat.x * 0.24 * sg, mpos.y + face.y * 0.30 + lat.y * 0.24 * sg, 0.30); chest = lambda sg: (mpos.x + face.x * 0.30 + lat.x * 0.035 * sg, mpos.y + face.y * 0.30 + lat.y * 0.035 * sg, 0.58); lap = lambda sg: (mpos.x + face.x * 0.36 + lat.x * 0.06 * sg, mpos.y + face.y * 0.36 + lat.y * 0.06 * sg, 0.30)
    for sg in (-1, 1):
        hnd = ball(f"monk{i}_hand{sg}", 0.065, knee(sg), (1, 1, 1.5), SKIN)
        if mode == "already": hnd.location = chest(sg)
        elif mode == "rest": hnd.location = lap(sg)
        else:
            st = 20 + 25 * (i % 2); key(hnd, 0, location=knee(sg)); key(hnd, st, location=knee(sg)); key(hnd, st + 40, location=chest(sg))
# prayer flags along the back railing
LXr, BYr = 1.08, -5.34
for j in range(14):
    fx = LXr - 0.15 - j * 0.24; bpy.ops.mesh.primitive_plane_add(size=1); fl = bpy.context.object; fl.name = f"flag_{j}"; fl.scale = (0.10, 0.13, 1); fl.location = (fx, BYr + 0.1, 1.75 - 0.25 * math.sin(math.pi * j / 13.0))
    fl.data.materials.append(mat(f"flagc{j}", ((0.75, 0.1, 0.1), (0.85, 0.7, 0.1), (0.1, 0.45, 0.2), (0.15, 0.3, 0.7), (0.9, 0.9, 0.9))[j % 5])); p0 = random.uniform(0, 6.28)
    for f in range(0, NF, 3): key(fl, f, rotation_euler=(math.radians(90 + 22 * math.sin(2 * math.pi * f / 17.0 + p0)), math.radians(14 * math.sin(2 * math.pi * f / 11.0 + p0)), math.radians(18 * math.sin(2 * math.pi * f / 23.0 + p0))))
# dust and leaves: wind from the monastery side (-X) across the stone and off the cliff-side railing (+X)
DUST = soft("dust", (0.80, 0.74, 0.66), 0.22)
nd = 0
while nd < 9:
    x0, y0 = random.uniform(-2.8, -0.2), random.uniform(-4.6, 0.8); dx = random.uniform(1.6, 2.6)
    if min(abs(y0 - HIM.y), 9) < 1.0: continue                          # nothing blows through his seat
    rad = random.uniform(0.10, 0.20); o = ball(f"dust_{nd}", rad, (x0, y0, 0.06), (1.8, 1.0, 0.35), DUST, shadow=False); nd += 1
    key(o, 0, location=(x0, y0, 0.05 + rad * 0.2)); key(o, NF - 1, location=(x0 + dx, y0 + random.uniform(-0.2, 0.2), 0.10 + rad * 0.4)); key(o, 0, scale=(1.8, 1.0, 0.35)); key(o, NF - 1, scale=(2.6, 1.3, 0.5))
LEAF = mat("leaf", (0.30, 0.20, 0.08))
for j in range(26):
    x0, y0 = random.uniform(-2.8, 0.6), random.uniform(-4.8, 1.4); bpy.ops.mesh.primitive_plane_add(size=1); lf = bpy.context.object; lf.name = f"leaf_{j}"; lf.scale = (0.035, 0.022, 1); lf.data.materials.append(LEAF); sp = random.uniform(1.6, 3.6); p0 = random.uniform(0, 6.28)
    for f in range(0, NF, 4):
        tq = f / (NF - 1.0); key(lf, f, location=(x0 + sp * tq, y0 + 0.15 * math.sin(6 * tq + p0), 0.03 + 0.05 * abs(math.sin(9 * tq + p0)))); key(lf, f, rotation_euler=(3 * tq * 6.28 + p0, 2 * tq * 6.28, 5 * tq * 6.28))
# clouds and spindrift off the ridges, far away (toward -Y, where the camera looks)
CLOUD = soft("cloud", (0.97, 0.97, 0.98), 0.45)
for j in range(7):
    an = math.radians(random.uniform(205, 335)); dist = random.uniform(7000, 12000); zc = random.uniform(3600, 5200); rad = random.uniform(700, 1300); o = ball(f"cloud_{j}", rad, (dist * math.cos(an), dist * math.sin(an), zc), (2.4, 1.3, 0.45), CLOUD, shadow=False)
    key(o, 0, location=tuple(o.location)); key(o, NF - 1, location=(o.location.x + random.uniform(160, 260), o.location.y, o.location.z))
front = sorted([o for o in snow if o.location.y < -0.3 * o.location.length], key=lambda o: o.location.length)[:6]
for j, pk in enumerate(front):
    top = pk.location.z + pk.dimensions.z / 2; o = ball(f"spindrift_{j}", 420, (pk.location.x + 380, pk.location.y, top + 40), (2.6, 0.8, 0.35), CLOUD, shadow=False)
    key(o, 0, location=tuple(o.location)); key(o, NF - 1, location=(o.location.x + 330, o.location.y, o.location.z + 60)); key(o, 0, scale=(2.6, 0.8, 0.35)); key(o, NF - 1, scale=(3.6, 1.0, 0.5))
for ob in bpy.data.objects:                                              # every key eases straight through (no stop-start between keys)
    ad = ob.animation_data
    if ad and ad.action and ob is not co:
        try:
            for fc in ad.action.fcurves:
                for kp in fc.keyframe_points: kp.interpolation = "BEZIER"
        except Exception: pass
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.transparent_max_bounces = 24; sc.render.film_transparent = False
RW = int(A[14]) if len(A) > 14 else 720; sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = RW, RW * 16 // 9, 100
sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"; sc.view_settings.exposure = 0; sc.view_settings.gamma = 1
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGB"; sc.render.image_settings.color_depth = "8"; sc.render.image_settings.compression = 15
if check: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "crane_previz.blend"))
for f in range(f0, f1 + 1):
    p = os.path.join(out, "c_%04d.png" % (f + 1))
    if os.path.exists(p): continue
    sc.frame_set(f); sc.render.filepath = p; bpy.ops.render.render(write_still=True)
print("DONE", f0, f1)
