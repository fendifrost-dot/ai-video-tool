"""COARSE PREVIZ WITHOUT HIM for the reference route (test T-B, 29 Nov 2026). $0.
usage: blender -b --factory-startup -P crane_previz_grey.py -- <terrace_layout2.py> <weapon_racks.json> <out dir>
        <first frame 0-based> <last frame> [samples 16] [arc deg 30] [end distance m 1.6] [rise m 0.5] [width 1080] [crop]
What the practised Blender-to-Seedance route sends (notes section 49 item 2): crude stand-ins, a camera move, nothing
else. The terrace LAYOUT in metres (terrace_layout2.py) and the SAME crane move as crane_previz.py. HE is a WHITE
unlimbed stand-in (cushion, crossed legs as one rounded mass, torso, head) where his relief stood; no pixel of him.
No dust, leaves, clouds, hands or flapping: atmosphere and limb action go in the prompt."""
import bpy, sys, os, math
from mathutils import Matrix, Vector
A = sys.argv[sys.argv.index("--") + 1:]; layout, racks, out, f0, f1 = A[0], A[1], A[2], int(A[3]), int(A[4])
samples = int(A[5]) if len(A) > 5 else 16; ARC = float(A[6]) if len(A) > 6 else 30.0; REND = float(A[7]) if len(A) > 7 else 1.6; RISE = float(A[8]) if len(A) > 8 else 0.5; RW = int(A[9]) if len(A) > 9 else 1080
os.makedirs(out, exist_ok=True); NF = 120
src = open(layout).read().rstrip("\n").split("\n"); assert src[-1].startswith("sc.render.filepath = out"), src[-1][:60]
keep = list(sys.argv); sys.argv = ["blender", "--", os.path.join(out, "layout_p.png"), "--cam", "6547", "--racks", racks, "--monks", "1", "--skygrad", "1.7"]
ns = {"__name__": "terrace_layout2"}; exec(compile("\n".join(src[:-1]), layout, "exec"), ns); sys.argv = keep
sc = bpy.context.scene; co = ns["co"]; sc.frame_start, sc.frame_end = 0, NF - 1; sc.render.fps = 24; sc.camera = co
CAMPOS, F, PP = Vector((-0.056, 2.63, 1.0)), 3128.9, (1080.0, 1852.0); th = math.radians(3.518); c, s = math.cos(th), math.sin(th); tt = (214.89868, -63.607952)
ux, uy = 436 + 576 - tt[0], 1400 + 1024 - tt[1]; sx, sy = c * ux + s * uy, -s * ux + c * uy - 1.0
fwd = Vector((sx - PP[0], -(sy - PP[1]), -F)).normalized(); Rcam = (Matrix.Rotation(math.radians(180), 4, "Z") @ Matrix.Rotation(math.radians(90), 4, "X"))
HIM = CAMPOS + (Rcam.to_3x3() @ fwd) * (2.2461 / max(1e-6, -fwd.z)); print("HIM (crop centre) at", tuple(round(v, 3) for v in HIM))
def mat(nm, rgb, rough=0.8):
    mm = bpy.data.materials.new(nm); mm.use_nodes = True; b = mm.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = rough; return mm
def ball(nm, loc, scale, mm):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, segments=32, ring_count=16); o = bpy.context.object; o.name = nm; o.location = loc; o.scale = scale; o.data.materials.append(mm); bpy.ops.object.shade_smooth(); return o
WHITE = mat("standin_white", (0.9, 0.9, 0.9)); RED = mat("standin_cushion", (0.45, 0.04, 0.07)); BX, BY = 0.02, 0.30
bpy.ops.mesh.primitive_cube_add(size=1); cu = bpy.context.object; cu.name = "him_cushion"; cu.scale = (0.72, 0.60, 0.14); cu.location = (BX, BY, 0.07); cu.data.materials.append(RED)
ball("him_legs", (BX, BY + 0.03, 0.25), (0.40, 0.27, 0.115), WHITE); ball("him_torso", (BX, BY - 0.03, 0.53), (0.20, 0.13, 0.27), WHITE); ball("him_head", (BX, BY - 0.02, 0.90), (0.092, 0.105, 0.105), WHITE)
ease = lambda t: 0.5 * (t + t * t * (3 - 2 * t)); P = Vector((HIM.x, HIM.y)); C0 = Vector((CAMPOS.x, CAMPOS.y)); r0 = (C0 - P).length; ph0 = math.atan2(-(C0.x - P.x), C0.y - P.y)
ZT = 0.55; tilt_end = math.degrees(math.atan2(1.0 + RISE - ZT, REND))
for f in range(NF):
    t = ease(f / (NF - 1.0)); ph = ph0 + math.radians(ARC) * t; rr = r0 + (REND - r0) * t; pos = P + rr * Vector((-math.sin(ph), math.cos(ph))); h = P - pos
    rz_look = math.atan2(-h.x, h.y); d = (rz_look - math.pi + math.pi) % (2 * math.pi) - math.pi; w = min(1.0, t / 0.12); rz = math.pi + w * d
    co.location = (pos.x, pos.y, 1.0 + RISE * t); co.rotation_euler = (math.radians(90.0 - tilt_end * t), 0, rz); co.keyframe_insert("location", frame=f); co.keyframe_insert("rotation_euler", frame=f)
print(f"MOVE: arc {ARC} deg to the camera's right, distance {r0:.2f} -> {REND:.2f} m, height 1.00 -> {1.0 + RISE:.2f} m, tilt 0 -> {tilt_end:.1f} deg down")
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.render.film_transparent = False
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = RW, RW * 16 // 9, 100
if len(A) > 10 and A[10] == "crop":                                    # render only the take window (720:1280:115:500 of 1080x1920), written as 720x1280
    sc.render.use_border = True; sc.render.use_crop_to_border = True; sc.render.border_min_x, sc.render.border_max_x = 115 / 1080, 835 / 1080; sc.render.border_min_y, sc.render.border_max_y = (1920 - 1780) / 1920, (1920 - 500) / 1920
sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"; sc.view_settings.exposure = 0; sc.view_settings.gamma = 1
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGB"; sc.render.image_settings.color_depth = "8"; sc.render.image_settings.compression = 15
for f in range(f0, f1 + 1):
    p = os.path.join(out, "c_%04d.png" % (f + 1))
    if os.path.exists(p): continue
    sc.frame_set(f); sc.render.filepath = p; bpy.ops.render.render(write_still=True)
print("DONE", f0, f1)
