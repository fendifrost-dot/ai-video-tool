"""His shadow on the gallery wall and floor (plate 348d1c96, Allen's portrait in the gilt frame), per frame, $0.
Same idea as bear_wall/giant_shadow_pass.py and the Hyenas set: his placed cut-out stands in the set at his depth
and the set's light throws its shadow. The set is a proxy of the photograph: the wall (a plane) and the floor.

Camera, from the plate (MEASURED on the 1920x1080 wide plate): frontal (the wall's top and floor lines are level),
floor-wall line at row 935, eye level (horizon) at row 470, i.e. above centre: a vertical shift. Lens 1.6 m up
(ESTIMATE: the gilt frame is then 1.55 m tall and the art hangs at 1.6 m), 55 deg across (ESTIMATE), so the wall is
6.35 m away and he stands 0.4 m in front of it (5.95 m). Light: a sun from the window side (left, a little in front,
about 35 deg up), soft (6 deg): the shadow box and the gilt frame throw their shadows to the right in the photo.

usage: Blender -b --factory-startup -P gallery_shadow_pass.py -- <static_fg dir> <out dir> [frames] [pct] [samples]
       frame 0 = the set without him (the reference the shadows are divided by)
"""
import math, os, sys
import bpy, bmesh

argv = sys.argv[sys.argv.index("--") + 1:]
fgdir, out = argv[0], argv[1]
N = int(argv[2]) if len(argv) > 2 else 96; PCT = int(argv[3]) if len(argv) > 3 else 50; SAMP = int(argv[4]) if len(argv) > 4 else 64
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
W, H, HFOV = 1920, 1080, 55.0
F = W / 2 / math.tan(math.radians(HFOV / 2)); HOR = 470.0; CAMH = 1.6
D_WALL = CAMH * F / (935 - HOR); D_HIM = D_WALL - 0.4

def plane(name, verts):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); vs = [bm.verts.new(v) for v in verts]; bm.faces.new(vs); bm.to_mesh(me)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    m = bpy.data.materials.new(name); m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.7, 0.7, 0.7, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    me.materials.append(m); return o
plane("wall", ((-20, D_WALL, 0), (20, D_WALL, 0), (20, D_WALL, 12), (-20, D_WALL, 12)))
plane("floor", ((-20, -2, 0), (20, -2, 0), (20, D_WALL, 0), (-20, D_WALL, 0)))
cam = bpy.data.cameras.new("cam"); cam.sensor_fit = "HORIZONTAL"; cam.sensor_width = 36.0
cam.lens = 18.0 / math.tan(math.radians(HFOV) / 2); cam.shift_y = -(H / 2 - HOR) / W
co = bpy.data.objects.new("cam", cam); sc.collection.objects.link(co); co.location = (0, 0, CAMH); co.rotation_euler = (math.radians(90), 0, 0)
sc.camera = co
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 4.0; sun.angle = math.radians(6)
so = bpy.data.objects.new("sun", sun); sc.collection.objects.link(so)
so.rotation_euler = (math.radians(55), math.radians(0), math.radians(-70))     # from the left, a little in front, ~35 deg up
wd = bpy.data.worlds.new("w"); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes["Background"].inputs[1].default_value = 0.35

# his card at D_HIM along the camera axis, covering the frame (the placed cut-out is in output pixels)
z = D_HIM; hw = z * (W / 2) / F; hh = z * (H / 2) / F; cy = z * (H / 2 - HOR) / F
me = bpy.data.meshes.new("card"); bm = bmesh.new()
vs = [bm.verts.new(v) for v in ((-hw, cy - hh, -z), (hw, cy - hh, -z), (hw, cy + hh, -z), (-hw, cy + hh, -z))]
f = bm.faces.new(vs); uv = bm.loops.layers.uv.new()
for lp, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lp[uv].uv = t
bm.to_mesh(me)
card = bpy.data.objects.new("card", me); sc.collection.objects.link(card); card.parent = co
for k in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter"): setattr(card, k, False)
img = bpy.data.images.load(os.path.join(fgdir, "f_0001.png")); img.source = "SEQUENCE"; img.colorspace_settings.name = "Non-Color"
m = bpy.data.materials.new("card"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = img; tx.image_user.frame_duration = N; tx.image_user.frame_start = 1; tx.image_user.use_auto_refresh = True
df = nt.nodes.new("ShaderNodeBsdfDiffuse"); tr = nt.nodes.new("ShaderNodeBsdfTransparent"); mx = nt.nodes.new("ShaderNodeMixShader"); ou = nt.nodes.new("ShaderNodeOutputMaterial")
nt.links.new(tx.outputs["Alpha"], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(df.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], ou.inputs["Surface"])
me.materials.append(m)
sc.render.engine = "CYCLES"; sc.cycles.samples = SAMP; sc.cycles.use_denoising = True; sc.cycles.seed = 0
try:
    p = bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type = "METAL"; p.get_devices()
    for dv in p.devices: dv.use = True
    sc.cycles.device = "GPU"
except Exception as e: print("GPU not set", e)
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, PCT
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_depth = "16"; sc.render.image_settings.color_mode = "RGB"
sc.view_settings.view_transform = "Standard"
os.makedirs(out, exist_ok=True)
card.hide_render = True; sc.frame_set(1); sc.render.filepath = os.path.join(out, "s_0000.png"); bpy.ops.render.render(write_still=True)
card.hide_render = False
for i in range(1, N + 1):
    sc.frame_set(i); sc.render.filepath = os.path.join(out, f"s_{i:04d}.png"); bpy.ops.render.render(write_still=True); print("shadow frame", i, flush=True)
print("D_WALL", round(D_WALL, 3), "D_HIM", round(D_HIM, 3), "F", round(F, 1))
