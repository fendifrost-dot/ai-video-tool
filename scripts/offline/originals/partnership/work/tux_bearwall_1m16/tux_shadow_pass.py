"""His shadow in the giant bear-wall room, per frame, $0 (the Hyenas lane's idea: his picture stands in the set and the
set's own lights throw its shadow; hyenas_set_build.py). Here the picture is the PLACED cut-out the composite uses
(wall_take2/giant_passes/static_fg/f_####.png, output-camera pixels), laid on a plane at his depth (8 m, K-scaled)
square to the camera's axis, so it covers him exactly from the camera. The plane is invisible to the camera, to
diffuse and to gloss, and casts shadow only (its alpha = his matte, transparent shadows). Renders the room with that
shadow: comp step divides by the room without it (giant_take2_k2.5_env.png, same samples, same seed).

usage: Blender -b --factory-startup -P giant_shadow_pass.py -- <bear_wall dir> --cam "" --save 0 --out <out>
       --fg <static_fg dir> [--frames 89] [--samples 160] [--pct 100] [--first 1]
"""
import math
import os
import sys

exec(open(sys.argv[sys.argv.index("--") + 1] + "/bear_wall_build.py").read(), globals())
import bmesh

K = 1.5
F_PX, W_PX, H_PX = 1536.0, 1920, 1080
HFOV = math.degrees(2 * math.atan(W_PX / 2 / F_PX))
TRUE = {"x": 1.855, "dist_wall": 6.5, "height": 1.49, "tilt_down": 0.0, "him_dist": 4.5, "him_x": 3.0}
PRINCIPAL_ROW = 700.0   # 21 Nov: MEASURED take camera (ultra-wide, levelled by level_and_place.py): lens 1.49 m, level
cam = bpy.data.cameras.new("take2"); cam.sensor_fit = "HORIZONTAL"; cam.sensor_width = 36.0
cam.lens = 18.0 / math.tan(math.radians(HFOV) / 2)
cam.shift_y = (PRINCIPAL_ROW - H_PX / 2) / W_PX
co = bpy.data.objects.new("take2", cam); scene.collection.objects.link(co)
co.location = (TRUE["x"] / K, -(FRONT + TRUE["dist_wall"] / K), TRUE["height"] / K)
co.rotation_euler = (math.radians(90 - TRUE["tilt_down"]), 0, 0)
scene.camera = co

# the card: in camera space at depth z (along the axis), covering the whole frame
z = TRUE["him_dist"] / K
hw = z * (W_PX / 2) / F_PX; hh = z * (H_PX / 2) / F_PX; cy = z * (PRINCIPAL_ROW - H_PX / 2) / F_PX   # shift raises the frame
me = bpy.data.meshes.new("him_card"); bm = bmesh.new()
vs = [bm.verts.new(v) for v in ((-hw, cy - hh, -z), (hw, cy - hh, -z), (hw, cy + hh, -z), (-hw, cy + hh, -z))]
f = bm.faces.new(vs); uv = bm.loops.layers.uv.new()
for lp, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lp[uv].uv = t
bm.to_mesh(me)
card = bpy.data.objects.new("him_card", me); scene.collection.objects.link(card); card.parent = co
for k in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter"):
    setattr(card, k, False)
card.visible_shadow = True
fgdir = opt["fg"]; N = int(opt.get("frames", "89")); first = int(opt.get("first", "1"))
img = bpy.data.images.load(os.path.join(fgdir, "f_0001.png")); img.source = "SEQUENCE"; img.colorspace_settings.name = "Non-Color"
m = bpy.data.materials.new("him_card"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = img; tx.interpolation = "Linear"
tx.image_user.frame_duration = N; tx.image_user.frame_start = 1; tx.image_user.use_auto_refresh = True
df = nt.nodes.new("ShaderNodeBsdfDiffuse"); tr = nt.nodes.new("ShaderNodeBsdfTransparent"); mx = nt.nodes.new("ShaderNodeMixShader")
out = nt.nodes.new("ShaderNodeOutputMaterial")
nt.links.new(tx.outputs["Alpha"], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(df.outputs[0], mx.inputs[2])
nt.links.new(mx.outputs[0], out.inputs["Surface"])
me.materials.append(m)
scene.cycles.seed = 0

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
if opt.get("ottoman", "0") == "1":
    exec(open(sys.argv[sys.argv.index("--") + 1] + "/ottoman.py").read(), globals())

# his shoes as shadow-only blocks on the floor, per frame, from feet_from_placed.py (MEASURED contact pixels):
# a flat cut-out cannot occlude the light from above, real shoes do (Fendi, 21 Nov: "so my feet aren't floating")
import json as _jf
FEET = _jf.load(open(opt["feet"]))["feet_per_frame"] if "feet" in opt else None
shoes = []
if FEET:
    for n in range(2):
        bpy.ops.mesh.primitive_cube_add(size=1); s_ = bpy.context.object; s_.name = f"shoe{n}"
        s_.scale = (0.10 / K, 0.27 / K, 0.06 / K)
        for k_ in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter"): setattr(s_, k_, False)
        shoes.append(s_)
def place_shoes(i):
    if not FEET: return
    for s_, ft in zip(shoes, FEET[i - 1]):
        s_.location = (co.location.x + ft["x_m"] / K, co.location.y + ft["depth_m"] / K, 0.035 / K)
os.makedirs(opt["out"], exist_ok=True)
import json as _j
PL = _j.load(open(opt["placement"])) if "placement" in opt else None
for i in range(first, N + 1):
    scene.frame_set(i)
    if PL: r = PL["depth_m_per_frame"][i - 1] / TRUE["him_dist"]; card.scale = (r, r, r)   # his measured depth this frame
    place_shoes(i)
    scene.render.filepath = os.path.join(opt["out"], f"s_{i:04d}.png")
    bpy.ops.render.render(write_still=True)
    print("shadow frame", i, flush=True)
