if PASS == "depth":
    # v4 (28 Nov 2026): the hall's DEPTH from a camera path, for re-projecting a locked-off fight plate through a
    # moving camera (lane/reproject_room.py). --campath <json>: {"frames":[{"dx","dy","dz","pitch","yaw","lens"}]}
    # in the level camera's own axes (dx right, dy up, dz forward, metres; pitch up / yaw left in radians; lens = a
    # focal factor). Frame 0 = the level camera itself (d_0000.png), then d_0001.. along the path. The static hall
    # only: no air, no leaves, lanterns at rest. --anchor <mask.png> adds a card at --him + 0.03 m carrying the size
    # anchor's outline, so the model's copy of him moves with his real cut-out and stays hidden behind it.
    # PNG 16-bit, metres / 50 (build_scene.py's depth pass), one sample, no filter: a depth is never averaged.
    import json, bmesh
    from mathutils import Matrix
    sc.frame_set(PRE + 1)
    for ob in sc.objects:
        if ob.animation_data: ob.animation_data_clear()
        if ob.name.startswith("smoke_") or ob.name == "leaf_emitter" or ob.name.startswith("leaf_"): ob.hide_render = True
    for lk in list(WL):
        if lk.to_socket.name == "Volume": WL.remove(lk)
    dm = bpy.data.materials.new("depth"); dm.use_nodes = True; nt = dm.node_tree; nt.nodes.clear()
    cdn = nt.nodes.new("ShaderNodeCameraData"); mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = 1.0 / 50.0
    em_ = nt.nodes.new("ShaderNodeEmission"); o_ = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(cdn.outputs["View Z Depth"], mul.inputs[0]); nt.links.new(mul.outputs[0], em_.inputs["Color"]); nt.links.new(em_.outputs[0], o_.inputs["Surface"])
    for ob in sc.objects:
        if ob.type == "MESH" and not ob.hide_render:
            if not ob.data.materials: ob.data.materials.append(dm)
            for i_ in range(len(ob.material_slots)): ob.material_slots[i_].material = dm
    HIM = float(opt.get("--him", "2.33"))
    if opt.get("--anchor"):
        z = HIM + 0.03; hw = z * 540.0 / F_PX; hh = z * 960.0 / F_PX; cy = z * (HOR - 960.0) / F_PX
        me = bpy.data.meshes.new("anchor_card"); bm = bmesh.new()
        vs = [bm.verts.new(v) for v in ((-hw, cy - hh, -z), (hw, cy - hh, -z), (hw, cy + hh, -z), (-hw, cy + hh, -z))]
        fc = bm.faces.new(vs); uv = bm.loops.layers.uv.new()
        for lp, t in zip(fc.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lp[uv].uv = t
        bm.to_mesh(me); card = bpy.data.objects.new("anchor_card", me); sc.collection.objects.link(card)
        card.matrix_world = co.matrix_world.copy()          # fixed where the level camera stands, not on the moving one
        am = bpy.data.materials.new("anchor_depth"); am.use_nodes = True; an = am.node_tree; an.nodes.clear()
        im_ = bpy.data.images.load(opt["--anchor"]); im_.colorspace_settings.name = "Non-Color"
        tx = an.nodes.new("ShaderNodeTexImage"); tx.image = im_; tx.interpolation = "Closest"
        c2 = an.nodes.new("ShaderNodeCameraData"); m2_ = an.nodes.new("ShaderNodeMath"); m2_.operation = "MULTIPLY"; m2_.inputs[1].default_value = 1.0 / 50.0
        e2_ = an.nodes.new("ShaderNodeEmission"); tr_ = an.nodes.new("ShaderNodeBsdfTransparent"); mx_ = an.nodes.new("ShaderNodeMixShader"); o2 = an.nodes.new("ShaderNodeOutputMaterial")
        gt = an.nodes.new("ShaderNodeMath"); gt.operation = "GREATER_THAN"; gt.inputs[1].default_value = 0.5
        an.links.new(tx.outputs["Color"], gt.inputs[0]); an.links.new(c2.outputs["View Z Depth"], m2_.inputs[0]); an.links.new(m2_.outputs[0], e2_.inputs["Color"])
        an.links.new(gt.outputs[0], mx_.inputs[0]); an.links.new(tr_.outputs[0], mx_.inputs[1]); an.links.new(e2_.outputs[0], mx_.inputs[2]); an.links.new(mx_.outputs[0], o2.inputs["Surface"])
        try: am.surface_render_method = "DITHERED"
        except Exception as e: print("render method not set:", e)
        me.materials.append(am)
    for n_ in wo.node_tree.nodes:
        if n_.type == "BACKGROUND": n_.inputs[1].default_value = 0.0
    sc.view_settings.view_transform = "Raw"; sc.view_settings.look = "None"; sc.view_settings.exposure = 0.0; sc.view_settings.gamma = 1.0
    try: sc.eevee.taa_render_samples = 1
    except Exception as e: print("samples not set:", e)
    sc.render.filter_size = 0.01
    for k_ in ("use_raytracing", "use_volumetric_shadows", "use_shadows"):
        try: setattr(sc.eevee, k_, False)
        except Exception: pass
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1080, 1920, PCT
    st = sc.render.image_settings; st.file_format = "PNG"; st.color_depth = "16"; st.color_mode = "BW"; st.compression = 15
    path = json.load(open(opt["--campath"]))["frames"]; base = co.matrix_world.copy(); lens0 = cd.lens; shy0 = cd.shift_y
    os.makedirs(OUT, exist_ok=True)
    todo = [(0, {"dx": 0, "dy": 0, "dz": 0, "pitch": 0, "yaw": 0, "lens": 1.0})] + list(enumerate(path, 1))
    if opt.get("--only"): keep = {int(v) for v in opt["--only"].split(",")}; todo = [t for t in todo if t[0] in keep]
    for i_, q_ in todo:
        # camera axes: +X right, +Y up, -Z forward. Yaw about its up axis, then pitch about its right axis.
        local = Matrix.Translation((q_["dx"], q_["dy"], -q_["dz"])) @ Matrix.Rotation(q_.get("yaw", 0.0), 4, "Y") @ Matrix.Rotation(q_.get("pitch", 0.0), 4, "X")
        co.matrix_world = base @ local; cd.lens = lens0 * q_.get("lens", 1.0); cd.shift_y = shy0      # the shift is a share of the frame: the optical axis keeps its row
        bpy.context.view_layer.update()
        sc.render.filepath = os.path.join(OUT, f"d_{i_:04d}.png"); bpy.ops.render.render(write_still=True)
        if i_ % 24 == 0: print("depth", i_, flush=True)
    sys.exit(0)
