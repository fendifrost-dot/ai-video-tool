"""The bear-head wall for the TUXEDO b-roll (Fendi, 22 Nov 2026: "scratch the cathedral altogether and put me in front of the material bare head wall").
bear_wall/giant_wall_take2.py with: K 1.5 (the wall about 15 ft: bear head 3.6 m wide, top 3.4 m), camera 6.5 m from the wall, he 4.5 m from the
camera and 3.0 m right of the wall's centre, the frame cut at his shins (principal row 700); room lights scaled and a daylight key from camera left so
the scene matches HIS light (--room, --key, --kt). usage: Blender -b --factory-startup -P tux_wall_take.py -- <bear_wall dir> --cam "" --save 0 --out <out> [--card 1] [--samples 128] [--pct 100] --room R --key W --kt K"""
import math
import sys

exec(open(sys.argv[sys.argv.index("--") + 1] + "/bear_wall_build.py").read(), globals())

K = float(opt.get("k", "1.5"))
F_PX, W_PX, H_PX = 1536.0, 1920, 1080
HFOV = math.degrees(2 * math.atan(W_PX / 2 / F_PX))
TRUE = {"x": 1.855, "dist_wall": 6.5, "height": 1.49, "tilt_down": 0.0, "him_dist": 4.5, "him_x": 3.0}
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

# ---- Fendi, 22 Nov 2026: "Change the lighting of the scene to match me": the room's own lights scaled by --room, and a soft daylight
# key from camera LEFT (his take's window side) aimed at where he stands, --key W at --kt K; set by the card pass until a white card
# at his place reads as his take's white (sRGB 163,161,157), so nothing is done to his footage.
_room = float(opt.get("room", "1.0")); _key = float(opt.get("key", "0")); _kt = float(opt.get("kt", "6300"))
for _l in bpy.data.lights: _l.energy *= _room
if _key > 0:
    _d = bpy.data.lights.new("match_key", "AREA"); _d.energy = _key; _d.shape = "RECTANGLE"; _d.size = 4.0 / K; _d.size_y = 3.0 / K
    try: _d.use_temperature = True; _d.temperature = _kt
    except Exception: pass
    _o = bpy.data.objects.new("match_key", _d); scene.collection.objects.link(_o)
    _cam = (TRUE["x"] / K, -(FRONT + TRUE["dist_wall"] / K), TRUE["height"] / K)
    _him = (TRUE["him_x"] / K, -(FRONT + (TRUE["dist_wall"] - TRUE["him_dist"]) / K), 1.2 / K)
    _o.location = (_cam[0] - 4.0 / K, _cam[1] + 1.0 / K, 4.6 / K)
    from mathutils import Vector as _V
    _o.rotation_euler = (_V(_him) - _V(_o.location)).to_track_quat("-Z", "Y").to_euler()
scene.render.filepath = f"{opt['out']}/{tag}.png"
bpy.ops.render.render(write_still=True)
json.dump({"k": K, "true": TRUE, "f_px": F_PX, "hfov": HFOV, "principal_row": PRINCIPAL_ROW, "shift_y": cam.shift_y,
           "cam_build": list(o.location), "frame": [W_PX, H_PX]},
          open(f"{opt['out']}/giant_take2_cam.json", "w"), indent=1)
print("wrote", scene.render.filepath)
