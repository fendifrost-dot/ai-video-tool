"""The terrace SET in Blender from one photoreal still, for ANY of his cameras (the Hyenas / showroom way), $0.
28 Nov 2026. terrace_set.py generalised: the still's camera may stand at any height and TILT (cameras 6548, 6549,
6550); 6547 keeps terrace_set.py, which this reproduces when --H 1.0 --tilt-cam 0 --prow 926.
usage: blender -b --factory-startup -P terrace_set2.py -- <plate.jpg> <clean.jpg> <out_dir> --layers DIR
        --F 1564.45 --H 0.68 --tilt-cam 13.9 [--prow 960] [--cards a.png:2.76,b.png:4.6] [--frames 192] [--only N]
        [--rise 0.1] [--push 0.14] [--side 0.08] [--tilt -1.0] [--pan 0] [--pct 100] [--noseq 1] [--zoom0 1.12 --zoom1 1.07]
        [--fg-dir DIR --fg-s 2.246] [--fg-relief relief.npy --fg-relief-gain 1.0 --fg-relief-keys "1:0,96:1"]
        [--soft-edge 1.0]   (the set's outline drawn soft, in still pixels; 0 or absent = the hard cut)
Geometry (camera axes: x right, y DOWN in the picture, depth d along the lens axis; the lens axis dips --tilt-cam):
  a floor pixel   d = H / (y cos t + sin t)                      (the floor is the plane H below the lens)
  a standing one  stands upright at the HORIZONTAL distance s of the floor under it: d = s / (cos t - y sin t)
                  s is read at the traced foot line in its column (layers/foot_row.npy); a monk who sits in front
                  of that line (layers/front.png) takes the floor under himself instead
  a card          --cards picture:s : a straight-alpha picture on the still's grid, upright at horizontal distance s
  far             the clean still on a card 300 m away; the clean still again as a floor plane under the relief
The camera starts where the still was taken and makes one eased crane move: rise (up), push (forward, level), side
(to its right), tilt (degrees, negative = down more), pan."""
import bpy, sys, math, os, numpy as np
a = sys.argv[sys.argv.index("--") + 1:]; plate_p, clean_p, out = a[:3]; opt = {a[i]: a[i + 1] for i in range(3, len(a) - 1, 2)}; g = lambda k, d: float(opt.get(k, d))
F, CX, CY, H, T = g("--F", 1564.45), 540.0, g("--prow", 960.0), g("--H", 1.0), math.radians(g("--tilt-cam", 0.0)); cT, sT = math.cos(T), math.sin(T); LAY = opt["--layers"]; sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
def load(p, cs="sRGB"): im = bpy.data.images.load(p); im.colorspace_settings.name = cs; return im
def mask(p): im = load(p, "Non-Color"); return np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)[::-1, :, 0] > 0.5
def tilted_card(nm, s_, hgt):
    # (10 Dec 2026, the crane's per-shot camera) An upright card on a still camera that TILTS is seen at an angle, and Blender lays a
    # picture across a face evenly in space, so four corners bend it: 16 rows of 1920 at camera 6550's -0.681 degrees, 168 at 13.9
    # (upright_card.py, measured in upright_card_test.py). There the card is a grid of small faces, every point on its own ray from
    # the still camera, so frame 1 is the still camera's picture. A LEVEL camera never comes here: it keeps its four corners below.
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import upright_card as _uc
    vs_, fc_, uv_ = _uc.card_points(F, CX, CY, cT, sT, s_, 1080.0, hgt, *_uc.TILTED_GRID); me_ = bpy.data.meshes.new(nm); me_.from_pydata(vs_, [], fc_); ul_ = me_.uv_layers.new(name="uv")
    li_ = np.zeros(len(me_.loops), dtype=np.int32); me_.loops.foreach_get("vertex_index", li_); ul_.data.foreach_set("uv", np.array(uv_, np.float32)[li_].ravel())
    print(f"{nm}: the still camera tilts, so this card is {len(fc_)} faces on their own rays, not four corners", flush=True); return me_
pl = load(plate_p); cl = load(clean_p); PW, PH = pl.size; k = 1080.0 / PW
vv, uu = np.mgrid[0:PH, 0:PW].astype(np.float32); x = (uu * k + 0.5 * k - CX) / F; y = (vv * k + 0.5 * k - CY) / F
den = y * cT + sT; plane = np.where(den > 0.004, H / np.maximum(den, 1e-4), 400.0).astype(np.float32); hf = np.maximum(cT - y * sT, 0.05).astype(np.float32); S_floor = plane * hf       # horizontal distance of the floor seen at each pixel
near = mask(LAY + "/near.png"); obj = mask(LAY + "/stand.png") & near; front = mask(LAY + "/front.png") & obj; floor = near & ~obj; frow = np.clip(np.round(np.load(LAY + "/foot_row.npy")).astype(int), 0, PH - 1)
line_s = S_floor[frow, np.arange(PW)]; Dm = np.where(floor, plane, 400.0).astype(np.float32)
Dm = np.where(obj & ~front, np.broadcast_to(line_s[None, :], (PH, PW)) / hf, Dm)
foot = np.full((PH, PW), np.nan, np.float32)                       # a monk in front of the line: the last floor seen below him, going up his column
for xx in range(PW):
    cf = floor[:, xx]; co_ = front[:, xx]
    if not co_.any(): continue
    cur = np.nan
    for r in range(PH - 1, -1, -1):
        if cf[r]: cur = S_floor[r, xx]
        elif co_[r]: foot[r, xx] = cur if cur == cur else S_floor[PH - 1, xx]
if front.any():
    pad = 12; fp = np.pad(np.where(front, foot, np.nan), ((0, 0), (pad, pad)), constant_values=np.nan)
    import warnings
    with warnings.catch_warnings(): warnings.simplefilter("ignore"); sm = np.nanmedian(np.stack([fp[:, d:d + PW] for d in range(2 * pad + 1)], 0), 0)
    Dm = np.where(front, np.where(sm == sm, sm, foot) / hf, Dm)
    if os.path.exists(LAY + "/front_labels.npy"):                 # 28 Nov: a monk whose columns took different floors cracked along a column; each monk now stands at his own nearest foot
        lab = np.load(LAY + "/front_labels.npy")
        for i_ in range(1, int(lab.max()) + 1):
            m_ = (lab == i_) & front
            if m_.sum() < 200: continue
            v_ = foot[m_]; v_ = v_[v_ == v_]
            # his NEAREST floor contact (a seated man reaches toward the camera): nothing of him sinks under the floor
            # layers/front_s.json {"label": metres} (4 Dec 2026, Meditate Z1): a man whose columns end on ANOTHER man took that man's floor
            # (the man behind the swordsman stood at the swordsman's 2.6 m); his own distance, read under his own feet, is given here.
            if len(v_) and os.path.exists(LAY + "/front_s.json"):
                import json as _j; v_ = np.array([_j.load(open(LAY + "/front_s.json")).get(str(i_), float(np.percentile(v_, 4)))], np.float32)
            if len(v_): s_i = float(np.percentile(v_, 4)); Dm = np.where(m_, s_i / hf, Dm); print(f"monk {i_}: upright {s_i:.2f} m away ({int(m_.sum())} px)", flush=True)
Dm = np.clip(np.nan_to_num(Dm, nan=400.0), 0.12, 400.0); keep = near
print(f"floor {floor.mean() * 100:.1f} %, standing on the line {(obj & ~front).mean() * 100:.1f} %, in front of it {front.mean() * 100:.1f} %; the line stands {line_s.min():.2f} to {line_s.max():.2f} m away", flush=True)
def emis(nm, img, ext="EXTEND"):
    m = bpy.data.materials.new(nm); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o_ = nt.nodes.new("ShaderNodeOutputMaterial"); e = nt.nodes.new("ShaderNodeEmission"); t = nt.nodes.new("ShaderNodeTexImage"); t.image = img; t.extension = ext; t.interpolation = opt.get("--interp", "Linear")
    if img.source == "SEQUENCE": t.image_user.frame_duration = int(g("--frames", 192)); t.image_user.frame_start = 1; t.image_user.frame_offset = 0; t.image_user.use_auto_refresh = True
    nt.links.new(t.outputs["Color"], e.inputs["Color"]); nt.links.new(e.outputs[0], o_.inputs["Surface"]); return m
def grid_mesh(nm, step, depth, msk, mat, jump=1.10, skirt=False, leave=None):
    ys = np.arange(0, PH, step); xs = np.arange(0, PW, step); gy, gx = np.meshgrid(ys, xs, indexing="ij"); d = depth[gy, gx]; mk = msk[gy, gx]
    verts = np.stack([x[gy, gx] * d, -y[gy, gx] * d, -d], -1).reshape(-1, 3); ny, nx = gy.shape; ii = np.arange(ny * nx).reshape(ny, nx)
    q = np.stack([ii[:-1, :-1], ii[1:, :-1], ii[1:, 1:], ii[:-1, 1:]], -1).reshape(-1, 4); dq = d.reshape(-1)[q]; inm = mk.reshape(-1)[q].all(1)
    if leave is not None: inm &= ~leave[gy, gx].reshape(-1)[q].all(1)          # cells wholly inside `leave` are drawn by another mesh
    ok = inm & (dq.max(1) / dq.min(1) < jump)
    if skirt and (inm & ~ok).any():
        # 28 Nov: where a near thing (a monk) meets a farther one inside the layer, the cell between them was left out and a
        # 2 px bright line of whatever lies behind showed round him. Those cells are now drawn as a skirt of the NEARER thing:
        # all four corners at the cell's nearest distance, each on its own ray, so frame 1 is unchanged.
        qs = q[inm & ~ok]; dmin = d.reshape(-1)[qs].min(1); xs_ = x[gy, gx].reshape(-1)[qs]; ys_ = y[gy, gx].reshape(-1)[qs]; vs = np.stack([xs_ * dmin[:, None], -ys_ * dmin[:, None], -np.repeat(dmin[:, None], 4, 1)], -1).reshape(-1, 3)
        ms = bpy.data.meshes.new(nm + "_skirt"); ms.from_pydata(vs.tolist(), [], np.arange(len(vs)).reshape(-1, 4).tolist()); uvs = ms.uv_layers.new(name="uv"); gi = qs.reshape(-1)
        uvs.data.foreach_set("uv", np.stack([(gx.reshape(-1)[gi] + 0.5) / PW, 1.0 - (gy.reshape(-1)[gi] + 0.5) / PH], -1).reshape(-1).astype(np.float32)); ms.materials.append(mat); so = bpy.data.objects.new(nm + "_skirt", ms); sc.collection.objects.link(so); so.parent = cam0; print(nm, "skirt cells", len(qs), flush=True)
    q = q[ok]; gxf, gyf = gx.reshape(-1), gy.reshape(-1)
    if leave is not None:          # a thin band: keep only the points its cells use, not the whole grid
        used, inv = np.unique(q, return_inverse=True); verts = verts[used]; gxf, gyf = gxf[used], gyf[used]; q = inv.reshape(-1, 4)
    me = bpy.data.meshes.new(nm); me.from_pydata(verts.tolist(), [], q.tolist()); uv = me.uv_layers.new(name="uv"); li = np.array([l.vertex_index for l in me.loops])
    uv.data.foreach_set("uv", np.stack([(gxf[li] + 0.5) / PW, 1.0 - (gyf[li] + 0.5) / PH], -1).reshape(-1).astype(np.float32)); me.materials.append(mat); ob = bpy.data.objects.new(nm, me); sc.collection.objects.link(ob); print(nm, "faces", len(q), "of", ok.size, flush=True); return ob
cam0 = bpy.data.objects.new("plate_cam", None); sc.collection.objects.link(cam0); cam0.location = (0, 0, H); cam0.rotation_euler = (math.radians(90) - T, 0, math.radians(180))
if opt.get("--noseq") == "1": pl_seq, far_seq = pl, cl
else: pl_seq = load(LAY + "/plate/p_0001.jpg"); pl_seq.source = "SEQUENCE"; far_seq = load(LAY + "/far/c_0001.jpg"); far_seq.source = "SEQUENCE"
# --soft-edge S (9 Dec 2026, Meditate T1, Fendi on a 2x lens zoom: "pixelation above my head"): the set's outline against the far
# card is a hard on/off cut on the still's own grid (1536 px wide), so at a 2x zoom in 4K every step of it is about 3 px tall.
# With S > 0 the outline is drawn soft: the cut-out mask is blurred by S still pixels (soft_edge.py), the cells that are
# wholly inside stay the same opaque relief, and a thin band round the outline is drawn with the blurred mask as its alpha,
# standing at the distance of the nearest thing inside. Default 0 = the hard cut, the same meshes as before.
SOFT = g("--soft-edge", 0.0)
if SOFT > 0:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import soft_edge as _se
    from mathutils import Matrix
    st_ = int(g("--step", 2)); al_, solid_, reach_, De_ = _se.plan(keep, Dm, SOFT, st_)
    grid_mesh("terrace_relief", st_, Dm, solid_, emis("plate", pl_seq), skirt=True).parent = cam0
    ai_ = bpy.data.images.new("soft_edge", PW, PH, alpha=False, float_buffer=True); ai_.colorspace_settings.name = "Non-Color"
    px_ = np.repeat(al_[::-1, :, None], 4, 2).astype(np.float32); px_[..., 3] = 1.0          # Blender's first row is the bottom one; the mask is the picture's COLOUR, its own alpha stays 1
    ai_.pixels.foreach_set(px_.ravel()); ai_.update()
    mE = emis("plate_edge", pl_seq); nt = mE.node_tree; eE = [n_ for n_ in nt.nodes if n_.type == "EMISSION"][0]; oE = [n_ for n_ in nt.nodes if n_.type == "OUTPUT_MATERIAL"][0]
    for l_ in list(oE.inputs["Surface"].links): nt.links.remove(l_)
    tA = nt.nodes.new("ShaderNodeTexImage"); tA.image = ai_; tA.extension = "EXTEND"; tA.interpolation = "Cubic"; trE = nt.nodes.new("ShaderNodeBsdfTransparent"); mxE = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(tA.outputs["Color"], mxE.inputs[0]); nt.links.new(trE.outputs[0], mxE.inputs[1]); nt.links.new(eE.outputs[0], mxE.inputs[2]); nt.links.new(mxE.outputs[0], oE.inputs["Surface"])
    mE.surface_render_method = "BLENDED"          # no try: a band that cannot blend would render as a wider hard cut, so the job stops here
    grid_mesh("terrace_edge", st_, De_, reach_, mE, skirt=True, leave=solid_).parent = cam0
    # Blended surfaces are drawn far to near by their object's origin, and write no depth. The band's origin is put 250 m
    # down the lens so it is drawn before the racks card and his card; its points do not move. That is right wherever a
    # card stands in front of the outline. Where a part of the terrace is NEARER than a card behind it, the card is drawn
    # over the band's strip there and that stretch of outline stays hard (a few pixels; README, limits).
    for ob_ in [o_ for o_ in sc.objects if o_.name in ("terrace_edge", "terrace_edge_skirt")]: ob_.data.transform(Matrix.Translation((0.0, 0.0, 250.0))); ob_.location = (0.0, 0.0, -250.0)
    print(f"SOFT_EDGE {SOFT} px: the band is {int((reach_ & ~solid_).sum())} still pixels of {PW * PH}", flush=True)
else:
    grid_mesh("terrace_relief", int(g("--step", 2)), Dm, keep, emis("plate", pl_seq), skirt=True).parent = cam0          # 2 px: at 3 px a monk's outline was stair-stepped
if os.path.exists(LAY + "/behind.png"):                          # the sheet behind the monks who sit in front of the line: railing above the line, floor below it
    bh = mask(LAY + "/behind.png"); Db = np.where(vv >= frow[None, :], plane, np.broadcast_to(line_s[None, :], (PH, PW)) / hf).astype(np.float32) * 1.004
    grid_mesh("behind_front", int(g("--step", 2)), np.clip(Db, 0.12, 400.0), bh, emis("plate_behind", load(LAY + "/plate_behind.jpg")), jump=9.9).parent = cam0
grid_mesh("floor_clean", 6, plane * 1.004, (den > 0.03) & (plane < 14.0), emis("clean_floor", cl), jump=9.9).parent = cam0
for ci, spec in enumerate([s_ for s_ in opt.get("--cards", "").split(",") if s_]):
    path, s_c = spec.rsplit(":", 1); s_c = float(s_c); seqC = os.path.isdir(path); im = load(os.path.join(path, "c_0001.png") if seqC else path); im.alpha_mode = "STRAIGHT"   # 30 Nov: a FOLDER c_####.png = one card picture per frame (the racks with the bowing monk cut out of them)
    if seqC: im.source = "SEQUENCE"
    mC = bpy.data.materials.new(f"card{ci}"); mC.use_nodes = True; nt = mC.node_tree; nt.nodes.clear()
    oC = nt.nodes.new("ShaderNodeOutputMaterial"); eC = nt.nodes.new("ShaderNodeEmission"); tC = nt.nodes.new("ShaderNodeTexImage"); tC.image = im; tC.extension = "CLIP"; trC = nt.nodes.new("ShaderNodeBsdfTransparent")
    if seqC: tC.image_user.frame_duration = int(g("--frames", 192)); tC.image_user.frame_start = 1; tC.image_user.frame_offset = 0; tC.image_user.use_auto_refresh = True
    mxC = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(tC.outputs["Color"], eC.inputs["Color"]); nt.links.new(tC.outputs["Alpha"], mxC.inputs[0]); nt.links.new(trC.outputs[0], mxC.inputs[1]); nt.links.new(eC.outputs[0], mxC.inputs[2]); nt.links.new(mxC.outputs[0], oC.inputs["Surface"])
    try: mC.surface_render_method = "BLENDED"
    except Exception as e_: print("render method not set:", e_)
    if abs(sT) < 1e-9:
        xl, xr, yt, yb = (0 - CX) / F, (1080.0 - CX) / F, (0 - CY) / F, (PH * k - CY) / F; dt, db = s_c / max(cT - yt * sT, 0.05), s_c / max(cT - yb * sT, 0.05)
        me = bpy.data.meshes.new(f"card{ci}"); me.from_pydata([(xl * db, -yb * db, -db), (xr * db, -yb * db, -db), (xr * dt, -yt * dt, -dt), (xl * dt, -yt * dt, -dt)], [], [(0, 1, 2, 3)]); uvC = me.uv_layers.new(name="uv")
        for lp, t in zip(me.polygons[0].loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))): uvC.data[lp].uv = t
    else: me = tilted_card(f"card{ci}", s_c, PH * k)
    me.materials.append(mC); card = bpy.data.objects.new(f"card{ci}", me); sc.collection.objects.link(card); card.parent = cam0; print(f"card {os.path.basename(path)} upright {s_c} m away", flush=True)
FG = opt.get("--fg-dir")
if FG:
    # HIM: his placed cut-out (level_and_place.py frames f_####.png, straight RGBA, any size, the still camera's own
    # 1080x1920 frame) on an upright card --fg-s metres away: the foot of his pillow. --pass fg renders the card ALONE
    # (transparent film, 16-bit RGBA) through the same moving camera; his pixels are resampled once, never redrawn.
    fs = g("--fg-s", 2.246); fi = load(os.path.join(FG, "f_0001.png")); fi.source = "SEQUENCE"; fi.alpha_mode = "STRAIGHT"; mF = bpy.data.materials.new("him"); mF.use_nodes = True; nt = mF.node_tree; nt.nodes.clear()
    oF = nt.nodes.new("ShaderNodeOutputMaterial"); eF = nt.nodes.new("ShaderNodeEmission"); tF = nt.nodes.new("ShaderNodeTexImage"); tF.image = fi; tF.extension = "CLIP"; tF.interpolation = opt.get("--fg-interp", "Cubic")   # --fg-interp (5 Dec 2026): Blender's Cubic is a smoothing B-spline; Linear/Closest keep his detail. Default unchanged
    tF.image_user.frame_duration = int(g("--frames", 192)); tF.image_user.frame_start = 1; tF.image_user.frame_offset = 0; tF.image_user.use_auto_refresh = True
    trF = nt.nodes.new("ShaderNodeBsdfTransparent"); mxF = nt.nodes.new("ShaderNodeMixShader"); nt.links.new(tF.outputs["Color"], eF.inputs["Color"]); nt.links.new(tF.outputs["Alpha"], mxF.inputs[0]); nt.links.new(trF.outputs[0], mxF.inputs[1]); nt.links.new(eF.outputs[0], mxF.inputs[2]); nt.links.new(mxF.outputs[0], oF.inputs["Surface"])
    try: mF.surface_render_method = "BLENDED"
    except Exception as e_: print("render method not set:", e_)
    # --fg-fold "zt,rtop,rjunc" (30 Nov 2026, level camera only): his card is no longer ONE upright sheet at the pillow's
    # foot. It is folded where he is: upright at --fg-s below the pillow's front-top edge (row rtop, 1080 frame), upright
    # at zt (the front of his chest and face) above the row where his legs meet his body (rjunc), and one sloping
    # sheet between them (his legs on the pillow). Every point stays on its own ray from the still camera, so frame 1 is
    # the same picture; only what the MOVING camera sees changes. His face lies on one flat upright sheet as before.
    FOLD = opt.get("--fg-fold")
    if FOLD:
        assert abs(sT) < 1e-9, "--fg-fold is written for a level still camera"
        zt_, rtop_, rjun_ = [float(v) for v in FOLD.split(",")]; yy0, yy1 = (rtop_ - CY) / F, (rjun_ - CY) / F; h0_, h1_ = H - yy0 * fs, H - yy1 * zt_; m_ = (h1_ - h0_) / (zt_ - fs)
        rows_ = np.unique(np.concatenate([np.arange(0, rjun_ - 40, 16.0), np.arange(rjun_ - 40, rtop_ + 40, 1.0), np.arange(rtop_ + 40, 1920.0, 16.0), [1920.0]])); yr_ = (rows_ - CY) / F
        dr_ = np.where(rows_ >= rtop_, fs, np.where(rows_ <= rjun_, zt_, (H - h0_ + m_ * fs) / (yr_ + m_)))
        fine_ = np.arange(0, 1921.0); df_ = np.interp(fine_, rows_, dr_); kk_ = np.exp(-0.5 * (np.arange(-18, 19) / 6.0) ** 2); kk_ /= kk_.sum(); df_ = np.convolve(np.pad(df_, 18, mode="edge"), kk_, mode="valid"); dr_ = np.interp(rows_, fine_, df_)   # the two creases rounded over about 12 rows
        fold_d = lambda v_: float(np.interp(v_, fine_, df_)); cols_ = np.linspace(0.0, 1080.0, 17); vs_, fc_ = [], []
        for r_, d_r in zip(rows_, dr_):
            for c_ in cols_: vs_.append(((c_ - CX) / F * d_r, -((r_ - CY) / F) * d_r, -d_r))
        nc_ = len(cols_)
        for a_ in range(len(rows_) - 1):
            for b_ in range(nc_ - 1): fc_.append((a_ * nc_ + b_, a_ * nc_ + b_ + 1, (a_ + 1) * nc_ + b_ + 1, (a_ + 1) * nc_ + b_))
        meF = bpy.data.meshes.new("him"); meF.from_pydata(vs_, [], fc_); uvF = meF.uv_layers.new(name="uv")
        for pl_ in meF.polygons:
            for lp, vi in zip(pl_.loop_indices, pl_.vertices): uvF.data[lp].uv = (cols_[vi % nc_] / 1080.0, 1.0 - rows_[vi // nc_] / 1920.0)
        print(f"his card folded: pillow front {fs} m up to row {rtop_} (height {h0_:.3f} m), legs sloping to row {rjun_} (height {h1_:.3f} m), body upright at {zt_} m; {len(vs_)} points", flush=True)
        FOOT = opt.get("--fg-foot")
        if FOOT:
            # --fg-foot <npy from him/pillow_foot_line.py> (1 Dec 2026). Fendi on c9: "The pillow absolutely is moving
            # throughout the shot it creeps forward". The folded card stood the WHOLE pillow at --fg-s (its lowest foot);
            # the real front edge is turned (2.365 m at its left end, 2.249 m at its right) and the right side face goes
            # back, so only one point stood on the stone: the left corner hung 5 cm above it and slid 30 px (4K) by the
            # end of the move. Now every COLUMN of the pillow stands upright on the stone under its own traced foot
            # (as every standing thing of the set does, layers/foot_row.npy); the top edge is the same height
            # (h0_) at each column's own distance; legs and body as before (sloping sheet to zt, upright at zt).
            # Left of the traced line: its first value. Right of it (his knee past the pillow): zt. Every point stays
            # on its own ray, so frame 1 is the same picture. fold_d (the take's corners, his focus distance) unchanged.
            fcl_, frw_ = np.load(FOOT); sC_ = H * F / (frw_ - CY); cols_ = np.arange(0.0, 1080.1, 2.0); s_col = np.interp(cols_, fcl_, sC_, left=float(sC_[0]), right=zt_)
            kc_ = np.exp(-0.5 * (np.arange(-3, 4) / 1.0) ** 2); kc_ /= kc_.sum(); s_col = np.convolve(np.pad(s_col, 3, mode="edge"), kc_, mode="valid")
            Dc_ = np.empty((len(fine_), len(cols_)), np.float64); yF_ = (fine_ - CY) / F
            for j_, s_j in enumerate(s_col):
                rt_j = CY + F * (H - h0_) / s_j
                if s_j < zt_ - 0.03 and rt_j > rjun_ + 2: mj_ = (h1_ - h0_) / (zt_ - s_j); mid_ = (H - h0_ + mj_ * s_j) / (yF_ + mj_)
                else: mid_ = s_j + (zt_ - s_j) * np.clip((rt_j - fine_) / max(rt_j - rjun_, 1.0), 0, 1)
                col_d = np.where(fine_ >= rt_j, s_j, np.where(fine_ <= rjun_, zt_, mid_)); Dc_[:, j_] = np.convolve(np.pad(col_d, 18, mode="edge"), kk_, mode="valid")
            rows_ = np.unique(np.concatenate([np.arange(0, 1400.0, 16.0), np.arange(1400.0, 1660.0, 1.0), np.arange(1660.0, 1920.0, 16.0), [1920.0]])); ri_ = rows_.astype(int); vs_, fc_ = [], []
            for r_ in ri_:
                for j_, c_ in enumerate(cols_): d_ = float(Dc_[r_, j_]); vs_.append(((c_ - CX) / F * d_, -((r_ - CY) / F) * d_, -d_))
            nc_ = len(cols_)
            for a_ in range(len(rows_) - 1):
                for b_ in range(nc_ - 1): fc_.append((a_ * nc_ + b_, a_ * nc_ + b_ + 1, (a_ + 1) * nc_ + b_ + 1, (a_ + 1) * nc_ + b_))
            bpy.data.meshes.remove(meF); meF = bpy.data.meshes.new("him"); meF.from_pydata(vs_, [], fc_); uvF = meF.uv_layers.new(name="uv"); li_ = np.array([l.vertex_index for l in meF.loops])
            uvF.data.foreach_set("uv", np.stack([cols_[li_ % nc_] / 1080.0, 1.0 - rows_[li_ // nc_] / 1920.0], -1).reshape(-1).astype(np.float32))
            print(f"pillow seated on its own foot line: columns {fcl_[0]:.0f} to {fcl_[-1]:.0f} (1080 frame), the stone under it {sC_.min():.3f} to {sC_.max():.3f} m away; {len(vs_)} points", flush=True)
            if opt.get("--fg-foot-dump"): np.save(opt["--fg-foot-dump"], np.stack([np.broadcast_to(cols_[None], (len(ri_), nc_)), np.broadcast_to(rows_[:, None], (len(ri_), nc_)), Dc_[ri_]]).astype(np.float32))
    else:
        fold_d = lambda v_: fs
        if abs(sT) < 1e-9:
            xl, xr, yt, yb = (0 - CX) / F, (1080.0 - CX) / F, (0 - CY) / F, (1920.0 - CY) / F; dt, db = fs / max(cT - yt * sT, 0.05), fs / max(cT - yb * sT, 0.05)
            meF = bpy.data.meshes.new("him"); meF.from_pydata([(xl * db, -yb * db, -db), (xr * db, -yb * db, -db), (xr * dt, -yt * dt, -dt), (xl * dt, -yt * dt, -dt)], [], [(0, 1, 2, 3)]); uvF = meF.uv_layers.new(name="uv")
            for lp, t in zip(meF.polygons[0].loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))): uvF.data[lp].uv = t
        else: meF = tilted_card("him", fs, 1920.0)
    # --fg-relief <file.npy> (9 Dec 2026): his card is no longer a sheet. The file is one depth per point of a grid laid
    # over the still camera's whole 1080x1920 frame, in metres from the card: 0 is the card, a negative number is
    # behind it (workers/blender/subject3d.py, measured from his own front and side takes). Every point stays on its
    # own ray from the still camera, so frame 1 is the same picture as the flat card; only the MOVING camera sees his
    # depth. --fg-relief-gain scales it (0 = the flat card, 1 = as measured). --fg-relief-keys "frame:gain,..." keys
    # the gain. It replaces --fg-fold when both are given. The mesh is still named "him", so the aim lock hits it.
    REL = opt.get("--fg-relief"); rel_full = None
    if REL:
        zr_ = np.load(REL).astype(np.float64); Rr_, Cr_ = zr_.shape
        colr_ = np.linspace(0.0, 1080.0, Cr_); rowr_ = np.linspace(0.0, 1920.0, Rr_); xg_ = (colr_[None, :] - CX) / F; yg_ = (rowr_[:, None] - CY) / F; den_ = np.maximum(cT - yg_ * sT, 0.05)
        def rel_grid(gain_):
            d_ = np.maximum(fs - gain_ * zr_, 0.05) / den_; return np.stack([xg_ * d_, -yg_ * d_, -d_], axis=-1).reshape(-1, 3)
        ix_ = np.arange(Rr_ * Cr_).reshape(Rr_, Cr_); fc_ = np.stack([ix_[1:, :-1], ix_[1:, 1:], ix_[:-1, 1:], ix_[:-1, :-1]], axis=-1).reshape(-1, 4)
        # His material is the flat card's own, unchanged (blended, no depth written), so his soft edge is drawn the same
        # way. A blended mesh draws its faces in the order they are stored, so they are stored FAR to NEAR: where a
        # moved camera sees a nearer part of him over a further one (his lap over his chest), the nearer is drawn last.
        fc_ = fc_[np.argsort(-np.linalg.norm(rel_grid(1.0), axis=1)[fc_].mean(axis=1), kind="stable")]
        bpy.data.meshes.remove(meF); meF = bpy.data.meshes.new("him"); meF.from_pydata(rel_grid(0.0).tolist(), [], fc_.tolist()); uvF = meF.uv_layers.new(name="uv")
        uvr_ = np.stack([np.broadcast_to(colr_[None, :] / 1080.0, (Rr_, Cr_)), np.broadcast_to(1.0 - rowr_[:, None] / 1920.0, (Rr_, Cr_))], axis=-1).reshape(-1, 2)
        lpr_ = np.zeros(len(meF.loops), dtype=np.int32); meF.loops.foreach_get("vertex_index", lpr_); uvF.data.foreach_set("uv", uvr_[lpr_].ravel().astype(np.float32))
        for pl_ in meF.polygons: pl_.use_smooth = True
        rel_full = rel_grid(1.0); fold_d = lambda v_: fs
        print(f"his card is a relief: {Rr_} x {Cr_} points, {float(zr_.min()):.3f} to {float(zr_.max()):.3f} m from the card", flush=True)
    # --fg-scale "s,px,py,pz" (1 Dec 2026, Fendi: "try me at 0.9x and sit me slightly lower"): his whole card (him AND his
    # pillow) made s times the size about ONE point of the floor under his pillow (still-camera axes: x right, y up,
    # z toward the camera, metres). The floor point does not move, so he stays on the same stone.
    FGS = [float(v) for v in opt["--fg-scale"].split(",")] if opt.get("--fg-scale") else None
    if FGS:
        from mathutils import Vector
        pv_ = Vector(FGS[1:4])
        for v_ in meF.vertices: v_.co = pv_ + FGS[0] * (v_.co - pv_)
        if rel_full is not None: rel_full = np.array(pv_)[None, :] + FGS[0] * (rel_full - np.array(pv_)[None, :])
        print(f"his card scaled {FGS[0]} about the floor point {tuple(pv_)}", flush=True)
    meF.materials.append(mF); him = bpy.data.objects.new("him", meF); sc.collection.objects.link(him); him.parent = cam0
    if rel_full is not None:
        him.shape_key_add(name="card"); kb_ = him.shape_key_add(name="relief"); kb_.slider_min, kb_.slider_max = -4.0, 4.0; kb_.data.foreach_set("co", rel_full.ravel().astype(np.float32)); kb_.value = g("--fg-relief-gain", 1.0)
        if opt.get("--fg-relief-keys"):
            for pair_ in opt["--fg-relief-keys"].split(","):
                fr_, gv_ = pair_.split(":"); kb_.value = float(gv_); kb_.keyframe_insert("value", frame=int(float(fr_)))
FAR = 300.0; s_ = 1.6; hw = FAR * 540.0 / F * s_; top = FAR * CY / F; bot = FAR * (PH * k - CY) / F; cyc = (top - bot) / 2; hh = (top + bot) / 2 * s_; e_ = (s_ - 1) / 2
me = bpy.data.meshes.new("far"); me.from_pydata([(-hw, cyc - hh, -FAR), (hw, cyc - hh, -FAR), (hw, cyc + hh, -FAR), (-hw, cyc + hh, -FAR)], [], [(0, 1, 2, 3)]); uvl = me.uv_layers.new(name="uv")
for lp, t in zip(me.polygons[0].loop_indices, ((-e_, -e_), (1 + e_, -e_), (1 + e_, 1 + e_), (-e_, 1 + e_))): uvl.data[lp].uv = t
me.materials.append(emis("clean_far", far_seq, "MIRROR")); far = bpy.data.objects.new("far", me); sc.collection.objects.link(far); far.parent = cam0
cd = bpy.data.cameras.new("cam"); co = bpy.data.objects.new("cam", cd); sc.collection.objects.link(co); sc.camera = co; cd.sensor_fit = "VERTICAL"; cd.sensor_height = 36.0; cd.lens = F * 36.0 / 1920.0; cd.shift_y = (CY - 960.0) / 1920.0; cd.clip_start = 0.02; cd.clip_end = 2000
N = int(g("--frames", 192)); sc.frame_start, sc.frame_end = 1, N
for f in (1, N):
    t = 0.0 if f == 1 else 1.0; co.location = (-g("--side", 0.0) * t, -g("--push", 0.0) * t, H + g("--rise", 0.0) * t); co.rotation_euler = (math.radians(90) - T + math.radians(g("--tilt", 0.0)) * t, 0, math.radians(180 + g("--pan", 0.0) * t))
    co.keyframe_insert("location", frame=f); co.keyframe_insert("rotation_euler", frame=f)
for fc in co.animation_data.action.fcurves if hasattr(co.animation_data.action, "fcurves") else []:
    for kp in fc.keyframe_points: kp.interpolation = "SINE"; kp.easing = "EASE_IN_OUT"
for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
    try: sc.render.engine = eng; break
    except Exception: pass
sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"; sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1080, 1920, int(g("--pct", 100))
sc.world = bpy.data.worlds.new("w"); sc.render.image_settings.file_format = "PNG"; sc.render.film_transparent = False
try: sc.eevee.taa_render_samples = 16
except Exception: pass
PASS = opt.get("--pass", "env"); track = None
if PASS == "fg":
    for ob in sc.objects:
        if ob.type == "MESH" and ob.name != "him": ob.hide_render = True
    sc.render.film_transparent = True; sc.render.image_settings.color_mode = "RGBA"; sc.render.image_settings.color_depth = "16"; sc.render.filter_size = g("--filter", 1.0)   # --filter (5 Dec 2026): the pixel filter width; 1.0 blurs his card, ~0.3 keeps it. Default unchanged
    if opt.get("--track"):                                           # plate pixels (1080 frame) to follow on his card, for verify_scene.py: "x,y;x,y;..."
        from bpy_extras.object_utils import world_to_camera_view; from mathutils import Vector
        pts = [tuple(float(v) for v in q.split(",")) for q in opt["--track"].split(";")]; track = {"points": pts, "per_frame": [], "his_depth_per_frame": [], "zoom_per_frame": [], "focal_px": F, "camera_height_m": H, "tilt_deg": math.degrees(T), "centre_row": CY}   # the last five (9 Dec 2026) are for crane_finish.py: the lens the finish needs
elif FG and PASS != "previz": him.hide_render = True          # --pass previz (5 Dec 2026): the set AND his card in one picture, for a camera-move previz only
if PASS == "depth":
    # 30 Nov 2026: the DISTANCE of everything the moving camera sees (metres along its lens axis / 50, 16-bit grey, Raw),
    # for comp_scene.py's depth of field (<passes>/static_depth/f_####.png). Every material keeps its alpha and emits
    # the distance instead of its picture. He is not in it.
    for m_ in bpy.data.materials:
        if not m_.use_nodes: continue
        nt_ = m_.node_tree
        for e_ in [n_ for n_ in nt_.nodes if n_.type == "EMISSION"]:
            for l_ in list(e_.inputs["Color"].links): nt_.links.remove(l_)
            cdn = nt_.nodes.new("ShaderNodeCameraData"); mth = nt_.nodes.new("ShaderNodeMath"); mth.operation = "DIVIDE"; mth.inputs[1].default_value = 50.0; mth.use_clamp = True
            nt_.links.new(cdn.outputs["View Z Depth"], mth.inputs[0]); nt_.links.new(mth.outputs[0], e_.inputs["Color"])
    sc.view_settings.view_transform = "Raw"; sc.render.image_settings.color_mode = "BW"; sc.render.image_settings.color_depth = "16"; sc.render.dither_intensity = 0.0
    try: sc.render.image_settings.color_management = "FOLLOW_SCENE"
    except Exception: pass
frames = [int(v) for v in opt["--only"].split("+")] if "--only" in opt else range(1, N + 1)
# --zoom0 a --zoom1 b (3 Dec 2026, Meditate S05, the camera map's CAM18-SlowZoomOut "base 1.12, push -0.05"): a LENS zoom,
# the focal length a times the still camera's at frame 1, b times at the last frame, eased (sine, at rest at both ends).
# The principal point does not move (shift is a share of the sensor), so it is the map's crop about the lens axis,
# drawn straight from the set's pictures (one resample, not a blown-up render). Default 1, 1 = no zoom (unchanged).
Z0, Z1 = g("--zoom0", 1.0), g("--zoom1", 1.0); LENS0 = cd.lens
# --ease linear (4 Dec 2026, Meditate Z1, the freeze: "the camera drifts through the stopped scene"): the crane move at ONE
# steady speed from frame 1 to the last, for a shot that is cut into and out of while the camera is already moving.
# Default (no flag): the eased move as before, unchanged.
# --zoom-row R --zoom-col C (4 Dec 2026, Meditate Z2, "tighter on him (his real footage, punched in)"): the lens zoom is taken
# about plate row R, column C (1080 x 1920 frame) instead of the lens axis, by lens SHIFT: exactly a crop of the still
# camera's picture round that point (a punch-in), no change of perspective. Default (no flag): about the lens axis, unchanged.
ZR, ZC = (g("--zoom-row", 0.0) if "--zoom-row" in opt else None), g("--zoom-col", 540.0)
LINEAR = opt.get("--ease") == "linear"
if LINEAR: co.animation_data_clear(); print("camera move at one steady speed (--ease linear)", flush=True)
# --keys (5 Dec 2026, Meditate previz, Fendi: "the most dynamic movement that builds off of the intensity of the fight"): a camera
# PATH through any number of keys instead of one move. "f:side,push,rise,tilt,pan,zoom[,zrow,zcol][:ease];f:..." (metres, degrees,
# lens zoom x the still camera's, zoom centre row/col on the 1080x1920 still frame, as --zoom-row; no zrow = the lens axis). ease is
# how the segment ENDING at that key runs: e = in-out (default), o = out (arrives fast and settles: carries a cut's speed in),
# i = in (starts slow, speeds up), l = linear. Every frame is keyed (linear between frames) so motion blur sees the true speed.
# --mblur S: motion blur, shutter S (0.5 = 180 degrees). --samples N: render samples (a previz uses few). Default: unchanged.
if opt.get("--samples"):
    try: sc.eevee.taa_render_samples = int(opt["--samples"])
    except Exception: pass
KEYS = opt.get("--keys")
if KEYS:
    ks = []
    for item in KEYS.split(";"):
        parts = item.split(":"); fk = float(parts[0]); v = [float(t) for t in parts[1].split(",")]; ez = parts[2] if len(parts) > 2 else "e"
        while len(v) < 6: v.append(1.0 if len(v) == 5 else 0.0)
        if len(v) < 8: v = v[:6] + [960.0, 540.0]          # no centre given = the frame centre (at zoom 1 exactly the still camera framing), so the path is continuous
        ks.append((fk, v, ez))
    ks.sort(key=lambda t: t[0]); EZ = {"e": lambda u: 0.5 - 0.5 * math.cos(math.pi * u), "o": lambda u: 1 - (1 - u) ** 3, "i": lambda u: u ** 3, "l": lambda u: u}
    def keyval(f):
        if f <= ks[0][0]: return ks[0][1]
        if f >= ks[-1][0]: return ks[-1][1]
        for (f0, v0, _), (f1, v1, ez) in zip(ks[:-1], ks[1:]):
            if f0 <= f <= f1:
                u = EZ.get(ez, EZ["e"])((f - f0) / max(f1 - f0, 1e-6))
                return [a + (b - a) * u if (a == a and b == b) else (a if a == a else b) for a, b in zip(v0, v1)]
    co.animation_data_clear(); cd.animation_data_clear()
    for f in range(1, N + 1):
        sd, ps, rs, tl, pn, zm, zr, zc = keyval(f)
        co.location = (-sd, -ps, H + rs); co.rotation_euler = (math.radians(90) - T + math.radians(tl), 0, math.radians(180 + pn)); cd.lens = LENS0 * zm
        if zr == zr: cd.shift_y = -zm * (zr - CY) / 1920.0; cd.shift_x = zm * (zc - 540.0) / 1920.0
        else: cd.shift_y = (CY - 960.0) / 1920.0; cd.shift_x = 0.0
        for path_, ob_ in (("location", co), ("rotation_euler", co), ("lens", cd), ("shift_x", cd), ("shift_y", cd)): ob_.keyframe_insert(path_, frame=f)
    for ad_ in (co.animation_data, cd.animation_data):
        act_ = ad_.action if ad_ else None
        for fc in (act_.fcurves if act_ is not None and hasattr(act_, "fcurves") else []):
            for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
    print("camera path through", len(ks), "keys", flush=True)
if opt.get("--mblur"):
    sc.render.use_motion_blur = True; sc.render.motion_blur_shutter = float(opt["--mblur"])
    try: sc.render.motion_blur_position = "START"      # the shutter opens ON the frame: frame 1 never samples frame 0 (no picture there: magenta)
    except Exception: pass
    try: sc.eevee.motion_blur_steps = 4
    except Exception: pass
for f in frames:
    sc.frame_set(f); tz = 0.0 if N < 2 else (f - 1) / (N - 1.0)
    # (7 Dec 2026, Meditate A1 super close zooming out) a keyed path now writes his card track too; before, it skipped it
    if KEYS:
        sc.render.filepath = f"{out}/f_{f:04d}.png"; bpy.ops.render.render(write_still=True)
    else:
        # --t0 a --t1 b (with --ease linear): this shot runs the move from a to b times its length instead of 0 to 1, so a second
        # shot can carry the same drift on at the same speed (Z2 after Z1: --t0 1.0 --t1 1.51). Default 0, 1 = unchanged.
        tm = g("--t0", 0.0) + (g("--t1", 1.0) - g("--t0", 0.0)) * tz
        if LINEAR: co.location = (-g("--side", 0.0) * tm, -g("--push", 0.0) * tm, H + g("--rise", 0.0) * tm); co.rotation_euler = (math.radians(90) - T + math.radians(g("--tilt", 0.0)) * tm, 0, math.radians(180 + g("--pan", 0.0) * tm)); bpy.context.view_layer.update()
        Zt = Z0 + (Z1 - Z0) * (0.5 - 0.5 * math.cos(math.pi * tz)); cd.lens = LENS0 * Zt
        if ZR is not None: cd.shift_y = -Zt * (ZR - CY) / 1920.0; cd.shift_x = Zt * (ZC - 540.0) / 1920.0
        sc.render.filepath = f"{out}/f_{f:04d}.png"; bpy.ops.render.render(write_still=True)
    if track is not None:
        # (10 Dec 2026) his distance below is taken ON his upright card when the still camera tilts (/ (cT - y sT), as the tracked
        # points are). On a level camera that is / 1.0: the same number as before.
        row = []
        for (u, v) in track["points"]:
            xx_, yy_ = (u - CX) / F, (v - CY) / F; d_ = (fold_d(min(max(v, 0.0), 1920.0)) if FOLD else fs) / max(cT - yy_ * sT, 0.05); lp_ = Vector((xx_ * d_, -yy_ * d_, -d_)); lp_ = (Vector(FGS[1:4]) + FGS[0] * (lp_ - Vector(FGS[1:4]))) if (FG and FGS) else lp_; wp = cam0.matrix_world @ lp_; c_ = world_to_camera_view(sc, co, wp); row.append([c_.x * 1080.0, (1.0 - c_.y) * 1920.0])
        track["per_frame"].append(row); dh_ = (fold_d(1300.0) if FOLD else fs) / max(cT - ((1300.0 - CY) / F) * sT, 0.05); lc_ = Vector((0.0, -((1300.0 - CY) / F) * dh_, -dh_)); lc_ = (Vector(FGS[1:4]) + FGS[0] * (lc_ - Vector(FGS[1:4]))) if (FG and FGS) else lc_; cw = cam0.matrix_world @ lc_; track["his_depth_per_frame"].append(float((co.matrix_world.inverted() @ cw).z * -1.0)); track["zoom_per_frame"].append(float(cd.lens / LENS0))
if track is not None:
    import json; json.dump(track, open(os.path.join(out, "track.json"), "w"))
print("rendered", len(list(frames)), "frames")
