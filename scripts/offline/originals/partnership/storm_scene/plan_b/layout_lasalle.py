# Plan B layout ($0): the depth of the LaSalle Street scene and where he stands. A GUIDE for the Gemini still, never the picture.
# Metres. Camera at the origin's side of the street looking +Y (south toward the Board of Trade).
import bpy, math
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
def box(name, loc, size, col):
    bpy.ops.mesh.primitive_cube_add(location=loc); o = bpy.context.object; o.name = name; o.scale = (size[0]/2, size[1]/2, size[2]/2)
    m = bpy.data.materials.new(name); m.diffuse_color = (*col, 1); o.data.materials.append(m); return o
box("road", (0, 150, -0.05), (24, 320, 0.1), (0.16, 0.16, 0.17))
box("walk_L", (-11, 150, 0.08), (4, 320, 0.16), (0.3, 0.3, 0.3)); box("walk_R", (11, 150, 0.08), (4, 320, 0.16), (0.3, 0.3, 0.3))
import random; random.seed(3)
y = 0
while y < 300:                                   # the canyon walls: blocks of different heights
    d = random.uniform(28, 45)
    box(f"L{y}", (-13 - 10, y + d/2, random.uniform(45, 150)/2), (20, d - 1, 0), (0.42, 0.42, 0.45)).scale.z = random.uniform(22, 75)
    box(f"R{y}", (13 + 10, y + d/2, random.uniform(45, 150)/2), (20, d - 1, 0), (0.45, 0.44, 0.42)).scale.z = random.uniform(22, 75)
    y += d
for o in bpy.data.objects:
    if o.name[0] in "LR" and o.name[1:].replace(".", "").isdigit() if o.name[1:] else False: o.location.z = o.scale.z
box("board_of_trade", (0, 330, 90), (55, 30, 180), (0.5, 0.5, 0.52)); box("bot_top", (0, 330, 200), (22, 22, 40), (0.5, 0.5, 0.52))
box("car_L", (-7.2, 9, 0.72), (1.9, 4.7, 1.45), (0.05, 0.05, 0.06)); box("car_R", (7.2, 22, 0.72), (1.9, 4.7, 1.45), (0.05, 0.05, 0.06))
# him: 6 ft 3 (1.905 m), 11 m from the lens, 1.3 m right of the centre line: deep in the frame, not at the front
HX, HY = 1.3, 11.0
box("him_legs", (HX, HY, 0.48), (0.42, 0.26, 0.96), (0.02, 0.02, 0.02)); box("him_coat", (HX, HY, 1.02), (0.6, 0.34, 0.95), (0.62, 0.5, 0.33))
box("him_cape", (HX, HY, 1.48), (0.66, 0.38, 0.3), (0.9, 0.75, 0.1)); box("him_head", (HX, HY, 1.76), (0.2, 0.22, 0.25), (0.25, 0.16, 0.1)); box("him_hat", (HX, HY, 1.88), (0.3, 0.3, 0.1), (0.3, 0.2, 0.1))
cam = bpy.data.cameras.new("cam"); co = bpy.data.objects.new("cam", cam); S.collection.objects.link(co); S.camera = co
co.location = (0, 0, 1.45); co.rotation_euler = (math.radians(92), 0, 0); cam.sensor_width = 36; cam.lens = 35
sun = bpy.data.lights.new("sun", "SUN"); so = bpy.data.objects.new("sun", sun); S.collection.objects.link(so); so.rotation_euler = (math.radians(50), 0, math.radians(30)); sun.energy = 2.5
w = bpy.data.worlds.new("w"); S.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.38, 0.43, 1)
S.render.engine = "BLENDER_WORKBENCH"; S.display.shading.light = "STUDIO"; S.display.shading.color_type = "MATERIAL"; S.display.shading.show_shadows = True
S.render.resolution_x, S.render.resolution_y = 1920, 1080
import sys; out = sys.argv[sys.argv.index("--") + 1]
S.render.filepath = out; bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=out.replace(".png", ".blend"))
print("him: height 1.905 m at", HY, "m, x", HX, "; lens 35 mm at 1.45 m; his height on screen about", round(1.905*35/36*1920/HY), "px of 1080")
