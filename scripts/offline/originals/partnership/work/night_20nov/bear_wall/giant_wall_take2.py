"""The bear-head wall at monumental scale for the full-length wall take (Fendi, 20-21 Nov 2026: "the scale of the wall
proportioned to me has to be humongous. I should be standing to the right of the wall ... bear head should be more in
view"; the sweater over his yellow button-up, white cap). Renders the room pass for comp_scene.py.

Scale as big_wall.py: the room stays as built and the camera (and his card, later) shrink by 1/K, which is the
picture of a room K times larger. K = 2.5: bear head 6.05 m wide x 4.28 m tall, its top 5.7 m up.

His take's camera, MEASURED on frame 12 of the 40-44 s window (1920x1080): a standard 2.03 m door (top row 318,
floor row 815) and him (1.93 m with the cap, rows 305..1055) give the horizon at row 415, so the lens is 1.63 m up and
tilted DOWN 4.65 deg at f = 1536 px (64 deg across, ESTIMATE for the phone's main lens in 4K video). The plate camera
keeps that height and tilt (his perspective stays true) and raises the frame with a vertical lens shift (no tilt),
so the whole bear head fits: wall 9 m away, he stands 8 m away (his picture at 0.49 of the take's size).

usage: Blender -b --factory-startup -P giant_wall_take2.py -- <bear_wall dir> --cam "" --save 0 --out <out>
       [--k 2.5] [--samples 128] [--pct 100] [--card 0|1]
"""
import math
import sys

exec(open(sys.argv[sys.argv.index("--") + 1] + "/bear_wall_build.py").read(), globals())

K = float(opt.get("k", "2.5"))
F_PX, W_PX, H_PX = 1536.0, 1920, 1080
HFOV = math.degrees(2 * math.atan(W_PX / 2 / F_PX))
TRUE = {"x": 1.855, "dist_wall": 10.0, "height": 1.49, "tilt_down": 0.0, "him_dist": 7.3, "him_x": 4.62}
PRINCIPAL_ROW = 700.0   # 21 Nov: MEASURED take camera (ultra-wide, levelled by level_and_place.py): lens 1.49 m, level                        # bear top at row ~30, his feet at row ~1066 (see the doc string)
cam = bpy.data.cameras.new("take2"); cam.sensor_fit = "HORIZONTAL"; cam.sensor_width = 36.0
cam.lens = 18.0 / math.tan(math.radians(HFOV) / 2)
cam.shift_y = (PRINCIPAL_ROW - H_PX / 2) / W_PX
o = bpy.data.objects.new("take2", cam); scene.collection.objects.link(o)
o.location = (TRUE["x"] / K, -(FRONT + TRUE["dist_wall"] / K), TRUE["height"] / K)
o.rotation_euler = (math.radians(90 - TRUE["tilt_down"]), 0, 0)
scene.camera = o
if opt.get("ottoman", "0") == "1":
    co = o
    exec(open(sys.argv[sys.argv.index("--") + 1] + "/ottoman.py").read(), globals())
tag = "env"
if opt.get("card", "0") == "1":
    # the room's white where he stands: a white diffuse card (paint, albedo 0.85) facing the camera at his place
    import bmesh
    me = bpy.data.meshes.new("whitecard"); bm = bmesh.new()
    s = 0.25 / K
    for v in ((-s, 0, -s), (s, 0, -s), (s, 0, s), (-s, 0, s)): bm.verts.new(v)
    bm.faces.new(bm.verts); bm.to_mesh(me)
    wc = bpy.data.objects.new("whitecard", me); scene.collection.objects.link(wc)
    wc.location = (TRUE["him_x"] / K, -(FRONT + (TRUE["dist_wall"] - TRUE["him_dist"]) / K), 1.3 / K)
    m = bpy.data.materials.new("white"); m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.85, 0.85, 0.85, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    me.materials.append(m)
    tag = "card"
if opt.get("mask", "0") == "1":   # the ottoman alone over transparency: its coverage, for the comp's depth
    for ob in list(scene.objects):
        if ob.type == "MESH" and not ob.name.startswith("ottoman"): ob.hide_render = True
    scene.render.film_transparent = True; scene.render.image_settings.color_mode = "RGBA"; tag = "ottoman_mask"
scene.render.filepath = f"{opt['out']}/giant_take2_k{K:g}_{tag}.png"
bpy.ops.render.render(write_still=True)
json.dump({"k": K, "true": TRUE, "f_px": F_PX, "hfov": HFOV, "principal_row": PRINCIPAL_ROW, "shift_y": cam.shift_y,
           "cam_build": list(o.location), "frame": [W_PX, H_PX]},
          open(f"{opt['out']}/giant_take2_cam.json", "w"), indent=1)
print("wrote", scene.render.filepath)
