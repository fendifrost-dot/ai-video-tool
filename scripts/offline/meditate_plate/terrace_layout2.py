"""The terrace LAYOUT, second version (28 Nov 2026): the APPROVED STILL put into metres, seen from any of his four
cameras. Cycles CPU, the sky the only light, $0.
usage: blender -b --factory-startup -P terrace_layout2.py -- <out.png> --cam 6548 --cams cams_solved.json
        [--racks weapon_racks.json] [--probe 1] [--pillow 1] [--monks 1] [--skygrad 1.15] [--pct 50] [--samples 64]
Where things stand comes from camera 6547's still by its own floor (camera 1.0 m high, focal 1564.45 at 1080 wide,
horizon row 926): left railing along X +1.08, back railing along Y -5.34 from X +1.10 to -2.23, the monastery's foot
from (-2.23, -5.34) to (-1.48, -1.49) and on toward the camera, stupas at the back corners, three monks in a row at
Y -4.26, one at the left railing, two at the monastery's foot. Cameras: terrace/cams_solved.json (solve_cams.py),
roll taken out (his footage is un-rolled when it is placed), TRUE tilt kept; 6547 stays the levelled camera the
approved still was made for. Writes <out>.json: where the head ball falls in the frame (for read_ball2.py)."""
# Ported from originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/terrace/terrace_layout2.py
# Usage: blender -b --factory-startup -P terrace_layout2.py -- --shot examples/terrace_layout2.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_plate", "terrace_layout2", argv=sys.argv[sys.argv.index("--") + 1:])
MS, S = shot.method, shot.free
import bpy, sys, math, json
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
out = str(shot.out("out_png"))
if not out.lower().endswith(".png"): raise SystemExit("out_png must end in .png")
opt = {"--%s" % k: str(v) for k, v in S.get("options", {}).items()}
for key_, flag_ in (("cams_json", "--cams"), ("racks_json", "--racks"), ("caster", "--caster"), ("caster_fold", "--caster-fold")):
    if S.get(key_): opt[flag_] = str(shot.path(key_))
if S.get("cam"): opt["--cam"] = S["cam"]
g = lambda k, d: float(opt.get(k, d)); sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = int(g("--samples", MS["samples"])); sc.cycles.use_denoising = True; sc.cycles.max_bounces = 8; sc.cycles.diffuse_bounces = 6
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1080, 1920, int(g("--pct", 50)); sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"
def mat(nm, rgb, rough=0.85):
    m = bpy.data.materials.new(nm); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = rough; return m
def box(nm, size, loc, m, rot=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.name = nm; o.scale = size; o.location = loc; o.rotation_euler = (0, 0, rot); o.data.materials.append(m); return o
STONE, WHITE, WOOD, MAROON, STEEL = mat("stone", (0.46, 0.43, 0.39)), mat("whitewash", (0.80, 0.78, 0.74)), mat("wood", (0.22, 0.13, 0.07)), mat("maroon", (0.30, 0.04, 0.05)), mat("steel", (0.35, 0.35, 0.36), 0.5)
LX, BY = MS["left_rail_x"], MS["back_rail_y"]                                                    # left railing's X, back railing's Y
box("terrace", (LX + 12.0, 16.0, 0.4), ((LX - 12.0) / 2, BY + 8.0, -0.2), STONE); pass
for i in range(0, 7):                                                   # back railing
    box(f"bpost_{i}", (0.12, 0.12, 0.95), (LX - i * 0.55, BY, 0.47), WOOD)
box("brail", (3.4, 0.1, 0.1), (LX - 1.7, BY, 0.95), WOOD); box("brail2", (3.4, 0.08, 0.08), (LX - 1.7, BY, 0.5), WOOD)
for i in range(0, 20):                                                  # left railing, on toward the camera and past it
    box(f"lpost_{i}", (0.12, 0.12, 0.95), (LX, BY + i * 0.6, 0.47), WOOD)
box("lrail", (0.1, 11.5, 0.1), (LX, BY + 5.7, 0.95), WOOD); box("lrail2", (0.08, 11.5, 0.08), (LX, BY + 5.7, 0.5), WOOD)
if g("--detail", 1) > 0:
    # 28 Nov: a literal railing (balusters, finials) and far mountains, so the image model only has to turn the render
    # into a photograph and has no composition left to invent (its own framing of camera 6549 put the railing at half size)
    def cyl(nm, r, h, loc, m): bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=10); o = bpy.context.object; o.name = nm; o.location = loc; o.data.materials.append(m); return o
    for i in range(0, 20):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.085, segments=12, ring_count=8); f = bpy.context.object; f.location = (LX, BY + i * 0.6, 1.02); f.data.materials.append(WOOD)
        for j in range(1, 4): cyl(f"lbal_{i}_{j}", 0.03, 0.72, (LX, BY + i * 0.6 + j * 0.15, 0.50), WOOD)
    box("lfoot", (0.14, 11.5, 0.12), (LX, BY + 5.7, 0.06), WOOD)
    for i in range(0, 7):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.085, segments=12, ring_count=8); f = bpy.context.object; f.location = (LX - i * 0.55, BY, 1.02); f.data.materials.append(WOOD)
        if i < 6:
            for j in range(1, 4): cyl(f"bbal_{i}_{j}", 0.03, 0.72, (LX - i * 0.55 - j * 0.1375, BY, 0.50), WOOD)
    box("bfoot", (3.4, 0.14, 0.12), (LX - 1.7, BY, 0.06), WOOD)
    import random; random.seed(7); MTN = mat("mountain", (0.42, 0.44, 0.50)); SNOW = mat("snow", (0.85, 0.87, 0.90))
    for k_ in range(70):
        an = random.uniform(0, 2 * math.pi); dist = random.uniform(9000, 16000); hgt = random.uniform(1500, 3200); rad = random.uniform(2500, 4500)
        if abs(math.sin(an)) > 0.25 and math.cos(an) * 0 + math.sin(an) > 0.25: continue            # nothing tall behind camera 6547 (+Y): his light comes from that open side
        bpy.ops.mesh.primitive_cone_add(radius1=rad, depth=hgt + 900, vertices=7); o = bpy.context.object; o.location = (dist * math.cos(an), dist * math.sin(an), (hgt + 900) / 2 - 900); o.data.materials.append(MTN); o.visible_shadow = False
        bpy.ops.mesh.primitive_cone_add(radius1=rad * 0.38, depth=(hgt + 900) * 0.38, vertices=7); o2 = bpy.context.object; o2.location = (dist * math.cos(an), dist * math.sin(an), hgt - (hgt + 900) * 0.19 + 2); o2.data.materials.append(SNOW); o2.visible_shadow = False
    box("valley_floor", (60000, 60000, 1.0), (0, 0, -900), mat("valley2", (0.50, 0.47, 0.42)))
for nm, (x, y) in (("stupa_L", (0.90, -5.0)), ("stupa_R", (-1.89, -5.0))):
    for k_, (w_, h_) in enumerate(((0.75, 0.45), (0.55, 0.45), (0.35, 0.4), (0.12, 0.35))): box(f"{nm}_{k_}", (w_, w_, h_), (x, y, sum(v[1] for v in ((0.75, 0.45), (0.55, 0.45), (0.35, 0.4), (0.12, 0.35))[:k_]) + h_ / 2), WHITE)
A, B = Vector((-2.23, -5.34)), Vector((-1.48, -1.49)); d = (B - A).normalized(); n = Vector((-d.y, d.x)); ang = math.atan2(d.y, d.x) - math.pi / 2          # the monastery's face runs A -> B and on
mid = A + d * 6.0 + n * 2.5; box("monastery", (5.0, 24.0, 7.0), (mid.x, mid.y, 3.5), WHITE, ang); box("monastery_band", (5.05, 24.05, 0.8), (mid.x, mid.y, 6.6), mat("band", (0.25, 0.08, 0.05)), ang)
dr = A + d * 3.4 + n * 0.0; box("door", (0.08, 1.1, 2.0), (dr.x + 0.02, dr.y, 1.0), WOOD, ang)
if g("--monks", 1) > 0:
    for i, (x, y) in enumerate(((0.19, -4.26), (-0.43, -4.26), (-1.04, -4.26), (0.92, -1.55), (-1.25, -1.32), (-1.35, -1.05))):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.40); b = bpy.context.object; b.scale = (1.0, 0.85, 0.75); b.location = (x, y, 0.34); b.data.materials.append(MAROON)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.11); h = bpy.context.object; h.location = (x, y, 0.82); h.data.materials.append(mat(f"skin{i}", (0.45, 0.30, 0.22)))
if opt.get("--racks"):
    for R in json.load(open(opt["--racks"]))["racks"]:
        along = R.get("along", "x"); w = R["w"]; top = R.get("frame_h", 1.0)
        P = (lambda t, z, th=0.0: (R["x"] + t, R["y"] + th, z)) if along == "x" else (lambda t, z, th=0.0: (R["x"] + th, R["y"] + t, z)); S = (lambda s_: (s_, 0.07, 0.07)) if along == "x" else (lambda s_: (0.07, s_, 0.07))
        for t in (-w / 2, w / 2): box(R["name"] + "_post", (0.09, 0.09, top), P(t, top / 2), WOOD)
        for z in (0.12, top): box(R["name"] + "_rail", S(w), P(0, z), WOOD)
        for off, h, kind in R["weapons"]: box(R["name"] + "_" + kind, (0.035, 0.035, h), P(off * w, h / 2), WOOD if kind == "staff" else STEEL)
if opt.get("--caster"):
    # HIS shadow on the stone (28 Nov): his placed cut-out (the alpha of a 1080x1920 RGBA frame in camera 6547's frame)
    # stands as an upright card --caster-s metres from that camera and takes light; the camera does not see it. A box
    # the size of his pillow sits under him the same way. The render with it over the render without it = his shadow.
    cs = g("--caster-s", 2.45); (CAMX, CAMY, CAMZ), F47, CY47 = MS['cam_6547_pos'], MS['cam_6547_f'], MS['cam_6547_cy']; im = bpy.data.images.load(opt["--caster"])
    cm = bpy.data.materials.new("caster"); cm.use_nodes = True; nt = cm.node_tree; nt.nodes.clear(); o_ = nt.nodes.new("ShaderNodeOutputMaterial"); tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = im; tx.extension = "CLIP"
    tr = nt.nodes.new("ShaderNodeBsdfTransparent"); df = nt.nodes.new("ShaderNodeBsdfDiffuse"); df.inputs["Color"].default_value = (0.25, 0.22, 0.2, 1); mx = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(tx.outputs["Alpha"], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(df.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o_.inputs["Surface"])
    X = lambda u: CAMX - (u - 540.0) / F47 * cs; Z = lambda v: CAMZ - (v - CY47) / F47 * cs; yy = CAMY - cs
    me = bpy.data.meshes.new("caster"); me.from_pydata([(X(0), yy, Z(1920)), (X(1080), yy, Z(1920)), (X(1080), yy, Z(0)), (X(0), yy, Z(0))], [], [(0, 1, 2, 3)]); uv = me.uv_layers.new(name="uv")
    for lp, t_ in zip(me.polygons[0].loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))): uv.data[lp].uv = t_
    # --caster-fold <npy from terrace_set2.py --fg-foot-dump> (1 Dec 2026): the caster is no longer ONE flat card at
    # --caster-s. It is his card as the shot's set stands it: every column of the pillow upright on its own foot line,
    # his legs a sloping sheet, his body upright at 2.53 m. With a hard sun the flat card left a gap of light between
    # itself and the pillow box (the "hooked" shadow of 1 Dec). --caster-scale "s,x,y,z": the same scale about the same
    # floor point as terrace_set2.py --fg-scale (here in the terrace's metres).
    if opt.get("--caster-fold"):
        import numpy as np
        cc_, rr_, dd_ = np.load(opt["--caster-fold"]); nr_, nc_ = cc_.shape
        vs_ = [(CAMX - (float(cc_[a, b]) - 540.0) / F47 * float(dd_[a, b]), CAMY - float(dd_[a, b]), max(CAMZ - (float(rr_[a, b]) - CY47) / F47 * float(dd_[a, b]), 0.0)) for a in range(nr_) for b in range(nc_)]
        fc_ = [(a * nc_ + b, a * nc_ + b + 1, (a + 1) * nc_ + b + 1, (a + 1) * nc_ + b) for a in range(nr_ - 1) for b in range(nc_ - 1)]
        me = bpy.data.meshes.new("caster_fold"); me.from_pydata(vs_, [], fc_); uv = me.uv_layers.new(name="uv"); li_ = np.array([l.vertex_index for l in me.loops])
        uv.data.foreach_set("uv", np.stack([cc_.reshape(-1)[li_] / 1080.0, 1.0 - rr_.reshape(-1)[li_] / 1920.0], -1).reshape(-1).astype(np.float32)); print("caster: his folded card,", len(vs_), "points", flush=True)
    if opt.get("--caster-scale"):
        from mathutils import Vector as V_
        q_ = [float(v) for v in opt["--caster-scale"].split(",")]; pv_ = V_(q_[1:4])
        for v_ in me.vertices: v_.co = pv_ + q_[0] * (v_.co - pv_)
        print("caster scaled", q_[0], "about", tuple(pv_), flush=True)
    me.materials.append(cm); cob = bpy.data.objects.new("caster", me); sc.collection.objects.link(cob); cob.visible_camera = False
    # --caster-box "sx,sy,sz,cx,cy,rot" (1 Dec): the pillow's TRUE footprint, read off his cut-out's foot line. The default
    # box (0.54 x 0.46, front 5 cm behind the pillow's foot, 5 cm short each side) kept its whole shadow under the pillow
    # in the picture: c6, Fendi: "it doesn't have any shadow ... it looks like it's floating almost".
    cb = [float(v) for v in opt["--caster-box"].split(",")] if opt.get("--caster-box") else [0.54, 0.46, 0.11, 0.02, 0.10, 0.0]
    pb = box("his_pillow_caster", (cb[0], cb[1], cb[2]), (cb[3], cb[4], cb[2] / 2), mat("pillowc", (0.3, 0.05, 0.08)), cb[5]); pb.visible_camera = False
    if len(cb) > 6 and cb[6] > 0:      # 7th number: the cushion's edges ROUNDED by this radius (m). A square box meets the stone in a line; a cushion bulges over it and the stone under the bulge is the dark contact line
        bpy.context.view_layer.objects.active = pb; pb.select_set(True); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); bv = pb.modifiers.new("round", "BEVEL"); bv.width = cb[6]; bv.segments = 8; bv.limit_method = "NONE"
if g("--pillow", 0) > 0: box("his_pillow", (0.66, 0.66, 0.12), (0.0, 0.0, 0.06), mat("pillow", (0.8, 0.8, 0.8)))
ball = None
if opt.get("--probe") == "1":
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.11, segments=64, ring_count=32); ball = bpy.context.object; ball.name = "probe_head"; ball.location = (g("--bx", 0.0), g("--by", 0.0), 0.98); ball.data.materials.append(mat("grey", (0.5, 0.5, 0.5))); bpy.ops.object.shade_smooth()
if opt.get("--sun"):
    # --sun "x,y,z,strength,angle_deg" (1 Dec 2026, Studio copy; step 2 of the order Fendi approved: "the shadow needs to
    # be added", choose the scene's sun). x,y,z = the direction TO the sun in the terrace's metres (camera 6547 looks
    # toward -Y, frame right = -X, up = +Z). A sun lamp shines along its own -Z, so its +Z is pointed at the sun.
    # strength = irradiance on a surface facing it (an even sky of 1 gives pi on the stone); angle = its apparent size
    # (a veiled sun is wide: soft shadow edges). Without the flag nothing changes.
    sx_, sy_, sz_, ss_, sa_ = [float(v) for v in opt["--sun"].split(",")]; ld = bpy.data.lights.new("sun", "SUN"); ld.energy = ss_; ld.angle = math.radians(sa_); lo = bpy.data.objects.new("sun", ld); sc.collection.objects.link(lo)
    lo.rotation_euler = Vector((sx_, sy_, sz_)).normalized().to_track_quat("Z", "Y").to_euler(); print("sun toward", (sx_, sy_, sz_), "strength", ss_, "angle", sa_, flush=True)
w = bpy.data.worlds.new("sky"); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes["Background"]
tc = nt.nodes.new("ShaderNodeTexCoord"); sep = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs["Generated"], sep.inputs[0])
mth0 = nt.nodes.new("ShaderNodeMath"); mth0.operation = "MULTIPLY_ADD"; mth0.inputs[1].default_value = g("--skygrad", 1.15); mth0.inputs[2].default_value = 1.0; nt.links.new(sep.outputs["Y"], mth0.inputs[0])
mth1 = nt.nodes.new("ShaderNodeMath"); mth1.operation = "MULTIPLY_ADD"; mth1.inputs[1].default_value = g("--skyx", 0.0); nt.links.new(sep.outputs["X"], mth1.inputs[0]); nt.links.new(mth0.outputs[0], mth1.inputs[2])      # brighter toward +X (frame left of camera 6547) when > 0
mth = nt.nodes.new("ShaderNodeMath"); mth.operation = "MAXIMUM"; mth.inputs[1].default_value = 0.0; nt.links.new(mth1.outputs[0], mth.inputs[0])
bg.inputs["Color"].default_value = (0.93, 0.96, 1.0, 1); mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = g("--sky", 1.0); fil = nt.nodes.new("ShaderNodeMath"); fil.operation = "ADD"; fil.inputs[1].default_value = g("--skyfill", 0.0); nt.links.new(mth.outputs[0], fil.inputs[0])   # --skyfill c (1 Dec): an even sky ALL ROUND on top of the graded one. The graded sky alone (fitted to his face in a room) is BLACK behind him, so nothing shades the stone at his pillow's front; a terrace under thin cloud has sky on every side. Stone irradiance: graded 0.520, even sky of 1: 0.499; c 1.04 = half the light from the even sky.
nt.links.new(fil.outputs[0], mul.inputs[0]); nt.links.new(mul.outputs[0], bg.inputs["Strength"])
if g("--detail", 1) > 0:
    lp = nt.nodes.new("ShaderNodeLightPath"); bg2 = nt.nodes.new("ShaderNodeBackground"); bg2.inputs["Color"].default_value = (0.55, 0.72, 0.95, 1); bg2.inputs["Strength"].default_value = 1.0; mx = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], mx.inputs[0]); nt.links.new(bg.outputs[0], mx.inputs[1]); nt.links.new(bg2.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], nt.nodes["World Output"].inputs["Surface"])
cd = bpy.data.cameras.new("cam"); co = bpy.data.objects.new("cam", cd); sc.collection.objects.link(co); sc.camera = co; cd.sensor_fit = "VERTICAL"; cd.sensor_height = 36.0; cd.clip_start = 0.45; cd.clip_end = 60000
name = opt.get("--cam", "6547")
if name == "6547": F, pos, hd, tilt, cyrow = MS['cam_6547_f'], tuple(MS['cam_6547_pos']), 0.0, 0.0, MS['cam_6547_cy']
else:
    C = json.load(open(opt["--cams"]))[name]; F = C["focal_px"] / 2.0; pos = tuple(C["pos_hall"]); hd = C["heading_deg"]; tilt = C["tilt_down_deg"]; cyrow = 960.0
side = n.x * (pos[0] - A.x) + n.y * (pos[1] - A.y)                      # > 0: inside the building's volume
if side > -0.3:                                                         # cameras 6548 / 6549 stand where the still's monastery is: it is behind them, never in their frame
    for o in bpy.data.objects:
        if o.name.startswith(("monastery", "door")): o.hide_render = True
    print("monastery hidden for this camera (it stands", round(side, 2), "m inside its face)")
cd.clip_start = 0.05; cd.lens = F * 36.0 / 1920.0; cd.shift_y = (cyrow - 960.0) / 1920.0; co.location = pos; co.rotation_euler = (math.radians(90.0 - tilt), 0, math.radians(180.0 + hd))
bpy.context.view_layer.update(); info = {"cam": name, "focal_px_1080": F, "pos": list(pos), "heading_deg": hd, "tilt_down_deg": tilt, "cy_row": cyrow, "horizon_row": cyrow - F * math.tan(math.radians(tilt))}
if ball is not None:
    c = world_to_camera_view(sc, co, Vector(ball.location)); e = world_to_camera_view(sc, co, Vector(ball.location) + co.matrix_world.to_3x3() @ Vector((0.11, 0, 0))); info["ball"] = {"cx": c.x * 1080, "cy": (1 - c.y) * 1920, "r": abs(e.x - c.x) * 1080}
json.dump(info, open(out[:-4] + ".json", "w"), indent=1); print("LAYOUT", json.dumps(info))
# --linear 1 (1 Dec 2026, Studio copy): the picture saved with the STANDARD view (plain sRGB, light adds up) at 16 bit.
# Without it Blender's default view is AgX, a film-look curve: the ratio of two such pictures is NOT the ratio of the
# light (the sun B preview read its shadow at 0.30 of lit where the light itself was at 0.45). Without the flag nothing changes.
if g("--linear", 0) > 0: sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"; sc.render.image_settings.color_depth = "16"; print("view Standard, 16 bit", flush=True)
sc.render.filepath = out; sc.render.image_settings.file_format = "PNG"; bpy.ops.render.render(write_still=True)
