"""The terrace LAYOUT for the performance set (Fendi's reference, 28 Nov 2026), Cycles CPU, $0.
usage: blender -b --factory-startup -P terrace_layout.py -- <out.png> [--probe 1] [--canopy 0.35] [--sky 1.0]
        [--wallx -2.6] [--racks weapon_racks.json] [--cam 6547] [--pct 50] [--samples 64] [--pillow 1]
Hall axes: he sits at the origin facing +Y; camera 6547 at (-0.056, 2.63, 1.0), level, focal 1564.45 px at 1080 wide,
horizon row 926. A stone terrace, a carved railing behind him, the whitewashed monastery on frame right, a white
ceremonial canopy overhead (cloth that lets --canopy of the sky through), bright veiled sky as the only light.
--probe 1: a grey ball at his head (0, 0, 0.98), radius 0.11, to read left/right and top/forehead as on his take."""
import bpy, sys, math
a = sys.argv[sys.argv.index("--") + 1:]; out = a[0]; opt = {a[i]: a[i + 1] for i in range(1, len(a) - 1, 2)}
g = lambda k, d: float(opt.get(k, d)); sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = int(g("--samples", 64)); sc.cycles.use_denoising = True; sc.cycles.max_bounces = 8; sc.cycles.diffuse_bounces = 6
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1080, 1920, int(g("--pct", 50)); sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"
def mat(nm, rgb, rough=0.85, trans=0.0):
    m = bpy.data.materials.new(nm); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = rough
    if trans > 0:
        t = nt.nodes.new("ShaderNodeBsdfTranslucent"); t.inputs["Color"].default_value = (*rgb, 1); mx = nt.nodes.new("ShaderNodeMixShader"); mx.inputs[0].default_value = trans
        nt.links.new(b.outputs[0], mx.inputs[1]); nt.links.new(t.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    return m
def box(nm, size, loc, m, rot=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.name = nm; o.scale = size; o.location = loc; o.rotation_euler = (0, 0, rot); o.data.materials.append(m); return o
STONE, WHITE, WOOD, MAROON = mat("stone", (0.46, 0.43, 0.39)), mat("whitewash", (0.80, 0.78, 0.74)), mat("wood", (0.22, 0.13, 0.07)), mat("maroon", (0.30, 0.04, 0.05))
box("terrace", (30, 14, 0.4), (0, -1.0, -0.2), STONE)
box("valley", (400, 400, 0.2), (0, -200, -40), mat("valley", (0.35, 0.33, 0.30)))
for x in range(-7, 8):                                                     # the carved railing behind him
    box(f"post_{x}", (0.12, 0.12, 0.95), (x * 1.0, -6.2, 0.47), WOOD)
box("rail", (15, 0.1, 0.1), (0, -6.2, 0.95), WOOD); box("rail2", (15, 0.08, 0.08), (0, -6.2, 0.5), WOOD)
wx = g("--wallx", -2.6)
box("monastery", (5.0, 9.0, 6.0), (wx - 2.5, -1.0, 3.0), WHITE); box("monastery_band", (5.05, 9.05, 0.7), (wx - 2.5, -1.0, 5.7), mat("band", (0.25, 0.08, 0.05)))
box("door", (0.06, 1.1, 2.0), (wx + 0.02, -2.2, 1.0), WOOD); box("window", (0.06, 0.9, 1.1), (wx + 0.02, 0.6, 2.2), WOOD)
import random; random.seed(3)
for i, (x, y) in enumerate(((-1.9, -1.6), (-1.2, -2.9), (0.3, -3.4), (1.6, -2.8), (2.2, -1.5), (2.3, 0.2))):     # seated monks, stand-ins
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.42); b = bpy.context.object; b.scale = (1.0, 0.85, 0.75); b.location = (x, y, 0.36); b.data.materials.append(MAROON)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.11); h = bpy.context.object; h.location = (x, y, 0.86); h.data.materials.append(mat(f"skin{i}", (0.45, 0.30, 0.22)))
if opt.get("--racks"):                                                      # the weapon racks (28 Nov 2026): terrace/weapon_racks.json, one truth for every camera
    import json
    for R in json.load(open(opt["--racks"]))["racks"]:
        x0, x1, y = R["x"] - R["w"] / 2, R["x"] + R["w"] / 2, R["y"]
        for xx in (x0, x1): box(R["name"] + "_post", (0.09, 0.09, 1.0), (xx, y, 0.5), WOOD); box(R["name"] + "_foot", (0.10, 0.55, 0.08), (xx, y + 0.12, 0.04), WOOD)
        for z in (0.12, 1.0): box(R["name"] + "_rail", (R["w"], 0.07, 0.07), (R["x"], y, z), WOOD)
        for off, h, kind in R["weapons"]: box(R["name"] + "_" + kind, (0.035, 0.035, h), (R["x"] + off * R["w"], y, h / 2), WOOD if kind == "staff" else mat("steel_" + kind, (0.35, 0.35, 0.36), 0.5))
if g("--pillow", 1) > 0: box("his_pillow", (0.66, 0.66, 0.12), (0.0, 0.0, 0.06), mat("pillow", (0.8, 0.8, 0.8)))
ct = g("--canopy", 0.35); cz = g("--canz", 2.75)
if ct >= 0:
    cv = box("canopy", (g("--canw", 5.0), g("--cand", 5.0), 0.01), (g("--canx", 0.0), g("--cany", 0.6), cz), mat("canopy_cloth", (0.85, 0.84, 0.80), 0.9, ct))
    for px, py in ((-2.5, -1.9), (2.5, -1.9), (-2.5, 3.1), (2.5, 3.1)): box("pole", (0.07, 0.07, cz), (px + g("--canx", 0.0), py + g("--cany", 0.6) - 0.6, cz / 2), WOOD)
if opt.get("--probe") == "1":
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.11, segments=64, ring_count=32); p = bpy.context.object; p.name = "probe_head"; p.location = (0, 0, 0.98); p.data.materials.append(mat("grey", (0.5, 0.5, 0.5))); bpy.ops.object.shade_smooth()
w = bpy.data.worlds.new("sky"); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes["Background"]
# a bright veiled sky: brighter toward the sun's side (behind the camera, high), never a hard sun
tc = nt.nodes.new("ShaderNodeTexCoord"); sep = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs["Generated"], sep.inputs[0])
mth = nt.nodes.new("ShaderNodeMath"); mth.operation = "MULTIPLY_ADD"; mth.inputs[1].default_value = g("--skygrad", 0.5); mth.inputs[2].default_value = 1.0; nt.links.new(sep.outputs["Y"], mth.inputs[0])
bg.inputs["Color"].default_value = (0.93, 0.96, 1.0, 1); mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = g("--sky", 1.0); nt.links.new(mth.outputs[0], mul.inputs[0]); nt.links.new(mul.outputs[0], bg.inputs["Strength"])
cd = bpy.data.cameras.new("cam"); co = bpy.data.objects.new("cam", cd); sc.collection.objects.link(co); sc.camera = co; cd.sensor_fit = "VERTICAL"; cd.sensor_height = 36.0; cd.lens = 1564.45 * 36.0 / 1920.0; cd.shift_y = (926.0 - 960.0) / 1920.0
co.location = (-0.056, 2.63, 1.0); co.rotation_euler = (math.radians(90), 0, math.radians(180)); cd.clip_end = 2000
sc.render.filepath = out; sc.render.image_settings.file_format = "PNG"; bpy.ops.render.render(write_still=True)
