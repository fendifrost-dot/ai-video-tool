"""The terrace SET in Blender from one photoreal still (the Hyenas / showroom way), $0. 28 Nov 2026.
usage: blender -b --factory-startup -P terrace_set.py -- <plate.jpg> <depth.jpg> <clean_far.jpg> <out_dir>
        [--frames 96] [--pct 100] [--rise 0.45] [--push 0.5] [--side 0.2] [--tilt -3.0] [--only N]
What is geometry and what is a picture:
  terrace   a RELIEF mesh: every pixel of the still that the depth picture marks as near (floor, railing, stupas,
            monks, monastery wall, prayer flags) sits at its own distance from the camera that took the still
            (camera 6547 levelled: 1.0 m high, focal 1564.45 px at 1080 wide, horizon row 926)
  floor     the stone floor again as a flat plane from the clean still, under the relief: what a moving camera
            sees behind a monk is floor, not sky
  far       the clean still (valley, mountains, sky) on a card 300 m away
  camera    starts where the still was taken and makes one slow crane move (rise, push, side, tilt), eased
Depth: the grey picture is turned into metres with the floor itself as the ruler (a floor pixel's distance is known
from the camera's height). Mesh faces that span a jump in distance are left out (no rubber sheet)."""
# Ported from originals/meditate_t7/meditate_2026-11-26/terrace/terrace_set.py
# Usage: blender -b --factory-startup -P terrace_set.py -- --shot examples/terrace_set.json [--work DIR]
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import settings
shot, _args = settings.load("meditate_plate", "terrace_set", argv=sys.argv[sys.argv.index("--") + 1:])
MS, S = shot.method, shot.free
import bpy, sys, math, numpy as np
MV = S["move"]; plate_p, depth_p, clean_p, out = str(shot.path("plate")), str(shot.path("depth")), str(shot.path("clean_far")), str(shot.out("out_dir"))
opt = {"--frames": S.get("frames", 96), "--pct": S.get("pct", 100), "--rise": MV["rise"], "--push": MV["push"], "--side": MV["side"], "--tilt": MV["tilt"], "--pan": MV.get("pan", 0.0), "--card-d": S.get("card_distance_m", 6.03), "--noseq": "1" if S.get("noseq") else "0"}
for key_, flag_ in (("layers_dir", "--layers"), ("card", "--card")):
    if S.get(key_): opt[flag_] = str(shot.path(key_))
if S.get("only_frame"): opt["--only"] = S["only_frame"]
if S.get("debug_npy"): opt["--debug"] = str(shot.out("debug_npy"))
g = lambda k, d=None: float(opt[k])
F, CX, CY, H = (S["camera"][k] for k in ("f", "cx", "cy", "h")); CAMPOS = S["camera_position"]; sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
def load(p, cs="sRGB"): im = bpy.data.images.load(p); im.colorspace_settings.name = cs; return im
pl = load(plate_p); dp = load(depth_p, "Non-Color"); cl = load(clean_p); PW, PH = pl.size
D8 = np.array(dp.pixels[:], np.float32).reshape(dp.size[1], dp.size[0], 4)[::-1, :, 0] * 255.0            # top row first
P8 = np.array(pl.pixels[:], np.float32).reshape(PH, PW, 4)[::-1, :, :3]
if D8.shape != (PH, PW): raise SystemExit("depth picture and plate differ in size")
k = 1080.0 / PW; vv, uu = np.mgrid[0:PH, 0:PW].astype(np.float32); x = (uu * k + 0.5 * k - CX) / F; y = (vv * k + 0.5 * k - CY) / F
# grey -> metres, from the floor: middle columns, lower rows, where the floor is certain
cols = slice(int(0.36 * PW), int(0.64 * PW)); rows = np.arange(int(0.66 * PH), PH - 8); gf = np.median(D8[rows][:, cols], axis=1); df = H / y[rows, PW // 2]
o = np.argsort(gf); gs, ds = gf[o], df[o]; gs_u, idx = np.unique(np.round(gs), return_index=True); ds_u = np.array([np.median(ds[np.round(gs) == v]) for v in gs_u])
ds_u = np.minimum.accumulate(ds_u[::-1])[::-1] if False else np.maximum.accumulate(ds_u[::-1])[::-1]       # farther as grey falls
lg = np.log(ds_u); sl = (lg[0] - lg[min(8, len(lg) - 1)]) / (gs_u[0] - gs_u[min(8, len(lg) - 1)])           # carry the trend below the floor's last grey
def metres(gv): return np.exp(np.where(gv < gs_u[0], lg[0] + (gv - gs_u[0]) * sl, np.interp(gv, gs_u, lg)))
near = D8 > MS["near_grey"]; Dg = np.clip(metres(D8), 1.2, 80.0)
# FLOOR pixels take the floor plane's own distance (exact); everything STANDING on the floor takes, column by column,
# the distance of the floor at its own foot (a monk, the railing, a stupa, the monastery wall each stand as upright
# sheets where they touch the stone). The grey picture only says which pixel is floor, which is standing, which is far.
plane = np.where(y > 0.01, H / np.maximum(y, 1e-3), 80.0); floor = near & (y > 0.02) & (np.abs(Dg / plane - 1.0) < MS["floor_tolerance"])
import numpy as _n
def _open(m, r):                                                  # tiny binary opening without OpenCV: drop specks
    k = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1): k &= _n.roll(_n.roll(m, dy, 0), dx, 1)
    o = k.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1): o |= _n.roll(_n.roll(k, dy, 0), dx, 1)
    return o
floor = _open(floor, 2); obj = near & ~floor
LAY = opt.get("--layers")
if LAY:                                                            # terrace_layers.py: outlines snapped to the still by GrabCut and checked on its sheet
    nm_ = load(LAY + "/near.png", "Non-Color"); st_ = load(LAY + "/stand.png", "Non-Color")
    near = _n.array(nm_.pixels[:], _n.float32).reshape(PH, PW, 4)[::-1, :, 0] > 0.5; obj = _n.array(st_.pixels[:], _n.float32).reshape(PH, PW, 4)[::-1, :, 0] > 0.5; obj &= near; floor = near & ~obj
Dm = _n.where(floor, plane, 80.0).astype(_n.float32)
foot = _n.full((PH, PW), _n.nan, _n.float32)
for xx in range(PW):
    col_o = obj[:, xx]; col_f = floor[:, xx]; cur = _n.nan
    for r in range(PH - 1, -1, -1):
        if col_f[r]: cur = plane[r, xx]                         # the last floor seen below, going up
        elif col_o[r]: foot[r, xx] = cur if cur == cur else plane[PH - 1, xx]
# smooth the feet along each row so a sheet does not ripple (median over 25 columns, objects only)
fo = _n.where(obj, foot, _n.nan); pad = 12; fp = _n.pad(fo, ((0, 0), (pad, pad)), constant_values=_n.nan); st = _n.stack([fp[:, d:d + PW] for d in range(2 * pad + 1)], 0); sm = _n.nanmedian(st, 0); Dm = _n.where(obj, _n.where(sm == sm, sm, foot), Dm)
# (no wrap-around above: np.roll had put the left edge's feet on the right edge = the seam on the monastery wall)
import os as _os
if LAY and _os.path.exists(LAY + "/front.png"):
    # 28 Nov 2026, the thin line on the monastery wall: a wall or railing seen ABOVE a seated monk had taken the monk's
    # distance (the last floor below it in its column is the monk's), so it stood ~3 m too near and a crack opened at
    # the monk's edge. Now: whatever stands on the traced foot line takes the floor's distance AT THE LINE in its
    # column; only the monks who sit in front of the line (front.png) keep the distance of the floor under them.
    fr_ = _n.array(load(LAY + "/front.png", "Non-Color").pixels[:], _n.float32).reshape(PH, PW, 4)[::-1, :, 0] > 0.5; fr_ &= obj; frow = _n.clip(_n.round(_n.load(LAY + "/foot_row.npy")).astype(int), 0, PH - 1)
    line_d = plane[frow, _n.arange(PW)]; fo2 = _n.where(fr_, foot, _n.nan); fp2 = _n.pad(fo2, ((0, 0), (pad, pad)), constant_values=_n.nan); sm2 = _n.nanmedian(_n.stack([fp2[:, d:d + PW] for d in range(2 * pad + 1)], 0), 0)
    Dm = _n.where(obj & ~fr_, _n.broadcast_to(line_d[None, :], (PH, PW)), Dm); Dm = _n.where(fr_, _n.where(sm2 == sm2, sm2, foot), Dm); print(f"standing on the traced line {(obj & ~fr_).mean() * 100:.1f} %, sitting in front of it {fr_.mean() * 100:.1f} %", flush=True)
Dm = _n.clip(_n.nan_to_num(Dm, nan=80.0), 1.2, 80.0); print(f"floor pixels {floor.mean() * 100:.1f} %, standing {obj.mean() * 100:.1f} %", flush=True)
# thin bright-coloured things in front of the far view (prayer flags): keep them, at the distance of what is under them
mx, mn = P8.max(2), P8.min(2); sat = (mx - mn) / np.maximum(mx, 1e-3); flag = (~near) & (sat > 0.45) & (mx > 0.35) & (vv > 0.35 * PH) & (vv < 0.62 * PH)
first = np.argmax(near, axis=0); has = near.any(axis=0); under = np.where(has, Dm[first, np.arange(PW)], 80.0)
if LAY: flag = np.zeros_like(near); keep = near
else: Dm = np.where(flag, under[None, :], Dm); keep = near | flag
print(f"grey->metres from {len(gs_u)} floor greys ({gs_u[0]:.0f} = {ds_u[0]:.1f} m ... {gs_u[-1]:.0f} = {ds_u[-1]:.2f} m); near pixels {keep.mean() * 100:.1f} %, of which flags {flag.sum() / max(keep.sum(), 1) * 100:.2f} %", flush=True)
def emis(nm, img, alpha=False):
    m = bpy.data.materials.new(nm); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o_ = nt.nodes.new("ShaderNodeOutputMaterial"); e = nt.nodes.new("ShaderNodeEmission"); t = nt.nodes.new("ShaderNodeTexImage"); t.image = img; t.extension = "EXTEND"
    if img.source == "SEQUENCE": t.image_user.frame_duration = int(g("--frames", 96)); t.image_user.frame_start = 1; t.image_user.frame_offset = 0; t.image_user.use_auto_refresh = True
    nt.links.new(t.outputs["Color"], e.inputs["Color"]); nt.links.new(e.outputs[0], o_.inputs["Surface"]); return m
def grid_mesh(nm, step, depth, mask, mat, jump=MS["depth_jump"]):
    ys = np.arange(0, PH, step); xs = np.arange(0, PW, step); gy, gx = np.meshgrid(ys, xs, indexing="ij"); d = depth[gy, gx]; mk = mask[gy, gx]
    X = x[gy, gx] * d; Y = -y[gy, gx] * d; Z = -d; verts = np.stack([X, Y, Z], -1).reshape(-1, 3); ny, nx = gy.shape; ii = np.arange(ny * nx).reshape(ny, nx)
    q = np.stack([ii[:-1, :-1], ii[1:, :-1], ii[1:, 1:], ii[:-1, 1:]], -1).reshape(-1, 4); dq = d.reshape(-1)[q]; mq = mk.reshape(-1)[q]; ok = mq.all(1) & (dq.max(1) / dq.min(1) < jump); q = q[ok]
    me = bpy.data.meshes.new(nm); me.from_pydata(verts.tolist(), [], q.tolist()); uv = me.uv_layers.new(name="uv"); li = np.array([l.vertex_index for l in me.loops]); u_ = (gx.reshape(-1)[li] + 0.5) / PW; v_ = 1.0 - (gy.reshape(-1)[li] + 0.5) / PH
    uv.data.foreach_set("uv", np.stack([u_, v_], -1).reshape(-1).astype(np.float32)); me.materials.append(mat); ob = bpy.data.objects.new(nm, me); sc.collection.objects.link(ob); print(nm, "faces", len(q), "of", ok.size, flush=True); return ob
cam0 = bpy.data.objects.new("plate_cam", None); sc.collection.objects.link(cam0); cam0.location = tuple(CAMPOS); cam0.rotation_euler = (math.radians(90), 0, math.radians(180))
if LAY:
    pl_seq = load(LAY + "/plate/p_0001.jpg"); pl_seq.source = "SEQUENCE"; far_seq = load(LAY + "/far/c_0001.jpg"); far_seq.source = "SEQUENCE"
else: pl_seq, far_seq = pl, cl
if opt.get("--noseq") == "1": pl_seq, far_seq = pl, cl
if opt.get("--debug"): np.save(opt["--debug"], np.stack([Dm[::4, ::4], keep[::4, ::4].astype(np.float32), obj[::4, ::4].astype(np.float32)]))
relief = grid_mesh("terrace_relief", MS["relief_step_px"], Dm, keep, emis("plate", pl_seq)); relief.parent = cam0
floor_d = np.where(y > 0.02, H / np.maximum(y, 1e-3), 80.0); fl_mask = (y > 0.045) & (floor_d < 12.0)
fl = grid_mesh("floor_clean", MS["floor_step_px"], floor_d * 1.004, fl_mask, emis("clean_floor", cl), jump=9.9); fl.parent = cam0
FAR = MS["far_m"]; s_ = 1.6; hw = FAR * 540.0 / F * s_; top = FAR * (CY) / F; bot = FAR * (1920 - CY) / F; cyc = (top - bot) / 2
me = bpy.data.meshes.new("far"); hh = (top + bot) / 2 * s_; me.from_pydata([(-hw, cyc - hh, -FAR), (hw, cyc - hh, -FAR), (hw, cyc + hh, -FAR), (-hw, cyc + hh, -FAR)], [], [(0, 1, 2, 3)]); uvl = me.uv_layers.new(name="uv"); e_ = (s_ - 1) / 2
for lp, t in zip(me.polygons[0].loop_indices, ((-e_, -e_), (1 + e_, -e_), (1 + e_, 1 + e_), (-e_, 1 + e_))): uvl.data[lp].uv = t
me.materials.append(emis("clean_far", far_seq)); far = bpy.data.objects.new("far", me); sc.collection.objects.link(far); far.parent = cam0
if opt.get("--card"):
    # things added to the set as cut-outs (weapon racks, 28 Nov 2026): a straight-alpha picture on the still's own pixel
    # grid, on an upright card at the distance of the floor under their feet (--card-d metres from the still's camera).
    # Whatever of the relief is nearer (a monk sitting in front) hides it; what is behind it stays the approved still's.
    ci = load(opt["--card"]); ci.alpha_mode = "STRAIGHT"; dC = g("--card-d", 6.03); mC = bpy.data.materials.new("card"); mC.use_nodes = True; nt = mC.node_tree; nt.nodes.clear()
    oC = nt.nodes.new("ShaderNodeOutputMaterial"); eC = nt.nodes.new("ShaderNodeEmission"); tC = nt.nodes.new("ShaderNodeTexImage"); tC.image = ci; tC.extension = "CLIP"; trC = nt.nodes.new("ShaderNodeBsdfTransparent"); mxC = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(tC.outputs["Color"], eC.inputs["Color"]); nt.links.new(tC.outputs["Alpha"], mxC.inputs[0]); nt.links.new(trC.outputs[0], mxC.inputs[1]); nt.links.new(eC.outputs[0], mxC.inputs[2]); nt.links.new(mxC.outputs[0], oC.inputs["Surface"])
    try: mC.surface_render_method = "BLENDED"
    except Exception as e_: print("render method not set:", e_)
    xl, xr, yt, yb = (0 - CX) / F * dC, (1080.0 - CX) / F * dC, (0 - CY) / F * dC, (PH * k - CY) / F * dC
    meC = bpy.data.meshes.new("card"); meC.from_pydata([(xl, -yb, -dC), (xr, -yb, -dC), (xr, -yt, -dC), (xl, -yt, -dC)], [], [(0, 1, 2, 3)]); uvC = meC.uv_layers.new(name="uv")
    for lp, t in zip(meC.polygons[0].loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))): uvC.data[lp].uv = t
    meC.materials.append(mC); card = bpy.data.objects.new("card", meC); sc.collection.objects.link(card); card.parent = cam0; print(f"card at {dC} m: {ci.size[0]}x{ci.size[1]}", flush=True)
cd = bpy.data.cameras.new("cam"); co = bpy.data.objects.new("cam", cd); sc.collection.objects.link(co); sc.camera = co; cd.sensor_fit = "VERTICAL"; cd.sensor_height = 36.0; cd.lens = F * 36.0 / 1920.0; cd.shift_y = (CY - 960.0) / 1920.0; cd.clip_start = 0.05; cd.clip_end = 2000
N = int(g("--frames", 96)); sc.frame_start, sc.frame_end = 1, N
for f in (1, N):
    t = 0.0 if f == 1 else 1.0; co.location = (CAMPOS[0] - g("--side", 0.10) * t, CAMPOS[1] - g("--push", 0.35) * t, CAMPOS[2] + g("--rise", 0.30) * t); co.rotation_euler = (math.radians(90 + g("--tilt", -2.0) * t), 0, math.radians(180 + g("--pan", 0.0) * t))
    co.keyframe_insert("location", frame=f); co.keyframe_insert("rotation_euler", frame=f)
for fc in co.animation_data.action.fcurves if hasattr(co.animation_data.action, "fcurves") else []:
    for kp in fc.keyframe_points: kp.interpolation = "SINE"; kp.easing = "EASE_IN_OUT"
for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
    try: sc.render.engine = eng; break
    except Exception: pass
sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"; sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1080, 1920, int(g("--pct", 100))
sc.world = bpy.data.worlds.new("w"); sc.render.image_settings.file_format = "PNG"; sc.render.film_transparent = False
try: sc.eevee.taa_render_samples = MS["eevee_samples"]
except Exception: pass
frames = [int(opt["--only"])] if "--only" in opt else range(1, N + 1)
for f in frames:
    sc.frame_set(f); sc.render.filepath = f"{out}/f_{f:04d}.png"; bpy.ops.render.render(write_still=True)
print("rendered", len(list(frames)), "frames")
