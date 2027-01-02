"""The built wood-wall room seen by the full-body wall take's LEVELLED camera, and his shadow in it, $0.
The giant bear wall's lane (bear_wall/giant_wall_take2.py + giant_shadow_pass.py), on the wood-wall room, no car:
the plate camera is level at the take's measured lens height (1.49 m), focal 1536 px at 1920 wide, horizon row HOR.
passes:  env    the room alone -> <out>/env.png
         card   a white card where he stands -> <out>/card.png (his white balance)
         shadow <out>/s_0000.png (no him) and s_0001.. with his placed cut-out standing at his measured depth, seen by
                the lights only, plus shoe blocks at his measured foot contacts
usage: Blender -b --factory-startup -P wood_wall_full.py -- <woodwall_blender dir> --pass env|card|shadow --out DIR
       [--dist 7.5] [--camx 1.0] [--hor 480] [--him 4.7] [--himx 0.0] [--fg static_fg] [--placement p.json] [--feet f.json]
       [--frames N] [--samples 96] [--pct 100]"""
import sys, os, json, math
D = sys.argv[sys.argv.index("--") + 1]
if "--mode" not in sys.argv: sys.argv += ["--mode", "full"]
if "--car" not in sys.argv: sys.argv += ["--car", "0"]
exec(open(D + "/wood_wall_build.py").read(), globals())
import bmesh
F_PX, W_PX, H_PX = 1536.0, 1920, 1080; HOR = float(opt.get("hor", "480")); LENS_H = 1.49
DIST = float(opt.get("dist", "7.5")); CAMX = float(opt.get("camx", "1.0")); HIM = float(opt.get("him", "4.7")); HIMX = float(opt.get("himx", "0.0"))
cam = bpy.data.cameras.new("full"); cam.sensor_fit = "HORIZONTAL"; cam.sensor_width = 36.0
cam.lens = F_PX * 36.0 / W_PX; cam.shift_y = (HOR - H_PX / 2) / W_PX
co = bpy.data.objects.new("full", cam); scene.collection.objects.link(co); scene.camera = co
co.location = (CAMX, -DIST, LENS_H); co.rotation_euler = (math.radians(90), 0, 0)
scene.render.engine = "CYCLES"
try:
    pr = bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type = "METAL"; pr.get_devices()
    for dv in pr.devices: dv.use = True
    scene.cycles.device = "GPU"
except Exception as e: print("GPU not set:", e)
scene.cycles.samples = int(opt.get("samples", "96")); scene.cycles.use_adaptive_sampling = True; scene.cycles.adaptive_threshold = 0.02
scene.cycles.use_denoising = True; scene.cycles.max_bounces = 6; scene.cycles.transparent_max_bounces = 8; scene.cycles.seed = 0
scene.render.resolution_x, scene.render.resolution_y = W_PX, H_PX; scene.render.resolution_percentage = int(opt.get("pct", "100"))
scene.render.image_settings.file_format = "PNG"; scene.render.image_settings.color_depth = "16"
scene.view_settings.view_transform = "Standard"; scene.view_settings.exposure = 0.0
os.makedirs(opt["out"], exist_ok=True); PASS = opt.get("pass", "env")
def render(name):
    scene.render.filepath = os.path.join(opt["out"], name); bpy.ops.render.render(write_still=True); print("rendered", name, flush=True)
if PASS == "env": render("env.png")
elif PASS == "card":
    m = bpy.data.materials.new("white"); m.use_nodes = True
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (0.8, 0.8, 0.8, 1)
    bpy.ops.mesh.primitive_plane_add(size=0.5); c = bpy.context.object; c.rotation_euler = (math.radians(90), 0, 0)
    c.location = (CAMX + HIMX, -DIST + HIM, 1.35); c.data.materials.append(m); render("card.png")
elif PASS == "refl":
    # his reflection in the polished floor: the room dark, only his card (his own pixels, emitting) seen by glossy rays
    for o in bpy.data.objects:
        if o.type == "LIGHT": o.hide_render = True
    for mt in bpy.data.materials:
        if mt.use_nodes:
            for nd in mt.node_tree.nodes:
                if nd.type == "EMISSION": nd.inputs["Strength"].default_value = 0.0
    next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND").inputs[1].default_value = 0.0
    z = HIM; hw = z * (W_PX / 2) / F_PX; hh = z * (H_PX / 2) / F_PX; cy = z * (HOR - H_PX / 2) / F_PX
    me = bpy.data.meshes.new("him_card"); bm = bmesh.new()
    vs = [bm.verts.new(v) for v in ((-hw, cy - hh, -z), (hw, cy - hh, -z), (hw, cy + hh, -z), (-hw, cy + hh, -z))]
    f = bm.faces.new(vs); uv = bm.loops.layers.uv.new()
    for lp, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lp[uv].uv = t
    bm.to_mesh(me); card = bpy.data.objects.new("him_card", me); scene.collection.objects.link(card); card.parent = co
    for k in ("visible_camera", "visible_diffuse", "visible_transmission", "visible_volume_scatter", "visible_shadow"): setattr(card, k, False)
    card.visible_glossy = True
    N = int(opt.get("frames", "72")); img = bpy.data.images.load(os.path.join(opt["fg"], "f_0001.png")); img.source = "SEQUENCE"
    m = bpy.data.materials.new("him_refl"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = img; tx.image_user.frame_duration = N; tx.image_user.frame_start = 1; tx.image_user.use_auto_refresh = True
    em = nt.nodes.new("ShaderNodeEmission"); tr = nt.nodes.new("ShaderNodeBsdfTransparent"); mx = nt.nodes.new("ShaderNodeMixShader"); out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tx.outputs["Color"], em.inputs["Color"]); nt.links.new(tx.outputs["Alpha"], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs["Surface"]); me.materials.append(m)
    PL = json.load(open(opt["placement"]))
    for i in range(1, N + 1):
        scene.frame_set(i); r = PL["depth_m_per_frame"][i - 1] / HIM; card.scale = (r, r, r); render(f"f_{i:04d}.png")
else:
    render("s_0000.png")
    z = HIM; hw = z * (W_PX / 2) / F_PX; hh = z * (H_PX / 2) / F_PX; cy = z * (HOR - H_PX / 2) / F_PX
    me = bpy.data.meshes.new("him_card"); bm = bmesh.new()
    vs = [bm.verts.new(v) for v in ((-hw, cy - hh, -z), (hw, cy - hh, -z), (hw, cy + hh, -z), (-hw, cy + hh, -z))]
    f = bm.faces.new(vs); uv = bm.loops.layers.uv.new()
    for lp, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lp[uv].uv = t
    bm.to_mesh(me); card = bpy.data.objects.new("him_card", me); scene.collection.objects.link(card); card.parent = co
    for k in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter"): setattr(card, k, False)
    card.visible_shadow = True
    N = int(opt.get("frames", "72")); img = bpy.data.images.load(os.path.join(opt["fg"], "f_0001.png")); img.source = "SEQUENCE"; img.colorspace_settings.name = "Non-Color"
    m = bpy.data.materials.new("him_card"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = img; tx.image_user.frame_duration = N; tx.image_user.frame_start = 1; tx.image_user.use_auto_refresh = True
    df = nt.nodes.new("ShaderNodeBsdfDiffuse"); tr = nt.nodes.new("ShaderNodeBsdfTransparent"); mx = nt.nodes.new("ShaderNodeMixShader"); out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tx.outputs["Alpha"], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(df.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs["Surface"])
    me.materials.append(m)
    PL = json.load(open(opt["placement"])); FEET = json.load(open(opt["feet"]))["feet_per_frame"] if "feet" in opt else None
    shoes = []
    if FEET:
        for n in range(2):
            bpy.ops.mesh.primitive_cube_add(size=1); s_ = bpy.context.object; s_.scale = (0.10, 0.27, 0.06)
            for k_ in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter"): setattr(s_, k_, False)
            shoes.append(s_)
    for i in range(1, N + 1):
        scene.frame_set(i); r = PL["depth_m_per_frame"][i - 1] / HIM; card.scale = (r, r, r)
        if FEET:
            for s_, ft in zip(shoes, FEET[i - 1]): s_.location = (co.location.x + ft["x_m"], co.location.y + ft["depth_m"], 0.035)
        render(f"s_{i:04d}.png")
