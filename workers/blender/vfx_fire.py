"""Fire and smoke as a real gas simulation, rendered through the plate's camera (method "vfx-fire").

Run inside Blender, never by hand on a shot (Fendi, 9 Dec 2026: build through AVT):
  blender -b --factory-startup --python vfx_fire.py -- --spec checked.json --out DIR

What it makes, in DIR:
  passes/####.exr  one multilayer EXR a frame: "ViewLayer.Combined" is the effect alone, linear, premultiplied RGBA
                   (film transparent); "ViewLayer.Shadow Catcher" is the smoke's shadow on the floor (a ratio);
                   "FireLight.Combined_fire" is the fire's light alone on a white floor, in units of the plate's
                   own light (the world is a neutral 1)
  report.json      what was built, the bake and render times, and where the effect's base lands on every frame

The physics is Blender's Mantaflow gas solver: the fire rises, curls and burns out because it is simulated, not
drawn. Floors under it take the smoke's shadow (a shadow catcher) and the fire's own light (its emission, alone, on a white
floor), so the plate gets both.
Cycles on the CPU (Cycles on Metal hangs on the Studio). It reads no song, no take and no face.
"""
import json
import math
import os
import sys
import time

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import vfx_geometry as G  # noqa: E402


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {}
    for i in range(0, len(argv), 2):
        out[argv[i].lstrip("-")] = argv[i + 1]
    return out


def clear():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)


def camera(spec, scene):
    cam_data = bpy.data.cameras.new("plate_cam")
    cam_data.sensor_fit = spec["camera"]["sensor_fit"]
    if cam_data.sensor_fit == "VERTICAL":
        cam_data.sensor_height = spec["camera"]["sensor_mm"]
    else:
        cam_data.sensor_width = spec["camera"]["sensor_mm"]
    cam_data.clip_start = 0.05
    cam_data.clip_end = 2000
    cam = bpy.data.objects.new("plate_cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    for f in range(1, spec["frames"] + 1):
        loc, rot, lens = G.camera_at(spec["camera"], f)
        cam.location = loc
        cam.rotation_euler = [math.radians(r) for r in rot]
        cam_data.lens = lens
        if spec["camera"]["kind"] == "static":
            break
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)
        cam_data.keyframe_insert("lens", frame=f)
    if cam.animation_data and cam.animation_data.action:
        for fc in _fcurves(cam.animation_data.action):
            for k in fc.keyframe_points:
                k.interpolation = "LINEAR"
    return cam


def _fcurves(action):
    if hasattr(action, "fcurves"):
        return list(action.fcurves)
    out = []  # layered actions (Blender 4.4+)
    for layer in getattr(action, "layers", []):
        for strip in layer.strips:
            for bag in getattr(strip, "channelbags", []):
                out.extend(bag.fcurves)
    return out


def _floor_mesh(name, z, scene, collection):
    mesh = bpy.data.meshes.new(name)
    s = 400.0
    mesh.from_pydata([(-s, -s, z), (s, -s, z), (s, s, z), (-s, s, z)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new(name, mesh)
    collection.objects.link(ob)
    return ob


def _collection(name, scene):
    col = bpy.data.collections.new(name)
    scene.collection.children.link(col)
    return col


def floor(spec, scene):
    """Two floors at the same height, each seen by one view layer:
    - "plate_floor", a shadow catcher: the smoke's shadow on the plate (Shadow Catcher pass, a ratio <= 1).
    - "firelight_floor", plain white: the fire's light on the plate (the "fire" light group's pass on the FireLight
      layer). A shadow catcher does not record light added by a lamp, only what objects take away, so the fire's
      light needs its own floor."""
    catcher = _floor_mesh("plate_floor", spec["floor_z"], scene, _collection("plate_floor", scene))
    catcher.is_shadow_catcher = True
    grey = bpy.data.materials.new("floor_grey")
    grey.use_nodes = True
    bsdf = grey.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.18, 0.18, 0.18, 1)
    bsdf.inputs["Roughness"].default_value = 0.9
    catcher.data.materials.append(grey)
    lit = _floor_mesh("firelight_floor", spec["floor_z"], scene, _collection("firelight_floor", scene))
    white = bpy.data.materials.new("floor_white")
    white.use_nodes = True
    nt = white.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    diff.inputs["Color"].default_value = (1, 1, 1, 1)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(diff.outputs["BSDF"], out.inputs["Surface"])
    lit.data.materials.append(white)
    return catcher


def box(name, centre, size, scene):
    mesh = bpy.data.meshes.new(name)
    hx, hy, hz = (s / 2 for s in size)
    v = [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
         (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    mesh.from_pydata(v, [], f)
    ob = bpy.data.objects.new(name, mesh)
    ob.location = centre
    scene.collection.objects.link(ob)
    return ob


def sphere(name, at, radius, scene, flat=True):
    mesh = bpy.data.meshes.new(name)
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=radius)
    bm.to_mesh(mesh)
    bm.free()
    ob = bpy.data.objects.new(name, mesh)
    # a flattened bed on the floor, not a ball: the flame rises from a burning area, so its base is not a dome
    if flat:
        ob.scale = (1.0, 1.0, 0.3)
        ob.location = (at[0], at[1], at[2] + radius * 0.3)
    else:  # a burst starts as a ball just off the floor and throws outward from its whole surface
        ob.location = (at[0], at[1], at[2] + radius * 1.1)
    scene.collection.objects.link(ob)
    return ob


FLOW = {"fire": "FIRE", "smoke": "SMOKE", "fire_smoke": "BOTH", "burst": "BOTH"}


def emitters(spec, scene):
    obs = []
    for i, e in enumerate(spec["emitters"]):
        ob = sphere(f"emitter_{i}", e["at"], e["radius"], scene, flat=e["kind"] != "burst")
        # unseen but not hidden from render: Mantaflow drops the fire of a flow hidden from render (Blender #72192)
        for vis in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission",
                    "visible_volume_scatter", "visible_shadow"):
            setattr(ob, vis, False)
        mod = ob.modifiers.new("fluid", "FLUID")
        mod.fluid_type = "FLOW"
        fs = mod.flow_settings
        fs.flow_type = FLOW[e["kind"]]
        fs.flow_behavior = "INFLOW"
        fs.flow_source = "MESH"
        # emit from the sphere's volume, broken up by a moving noise so the flame is ragged, not a ball
        fs.surface_distance = 0.05
        if hasattr(fs, "volume_density"):
            fs.volume_density = 1.0
        tex = bpy.data.textures.new(f"flow_noise_{i}", "CLOUDS")
        tex.noise_scale = max(0.05, e["radius"] * 0.6)
        tex.noise_depth = 3
        fs.use_texture = True
        fs.noise_texture = tex
        fs.texture_map_type = "AUTO"
        fs.texture_size = 0.5
        fs.keyframe_insert("texture_offset", frame=1)
        fs.texture_offset = 0.04 * spec["frames"]
        fs.keyframe_insert("texture_offset", frame=spec["frames"])
        fs.subframes = 2 if e["kind"] == "burst" else 0
        if e["kind"] == "smoke":
            fs.smoke_color = (0.55, 0.55, 0.55)
            fs.temperature = 0.6 * e["strength"]
            fs.density = 1.0 * e["strength"]
        else:
            fs.fuel_amount = 1.0 * e["strength"] * (3.0 if e["kind"] == "burst" else 1.0)
            fs.temperature = 1.2 * e["strength"] * (2.0 if e["kind"] == "burst" else 1.0)
            fs.smoke_color = (0.12, 0.11, 0.10)
            fs.density = 0.6 * e["strength"]
        if e["kind"] == "burst":
            # thrown outward from the ball's surface and up: the blast, then the gas rises and rolls on its own
            fs.use_initial_velocity = True
            fs.velocity_normal = 10.0 * e["strength"]
            fs.velocity_coord = (0.0, 0.0, 3.0 * e["strength"])
            fs.fuel_amount = 2.0 * e["strength"]
            fs.temperature = 3.0 * e["strength"]
        # on only from start to end: the flow's fuel and density are keyed, so it stops feeding after "end"
        on = (fs.fuel_amount, fs.density, fs.temperature)
        ramp = 1 if e["kind"] == "burst" else 6  # a fire catches over a quarter second; a burst is instant
        for frame, scale in ((e["start"] - 1, 0.0), (e["start"], 0.25 if ramp > 1 else 1.0),
                             (e["start"] + ramp, 1.0), (e["end"], 1.0), (e["end"] + 1, 0.0)):
            if frame < 1 or frame > spec["frames"] + 1 or (frame > e["end"] and scale > 0):
                continue
            fs.fuel_amount, fs.density, fs.temperature = (on[0] * scale, on[1] * scale, on[2] * scale)
            for path in ("fuel_amount", "density", "temperature"):
                fs.keyframe_insert(path, frame=frame)
        fs.fuel_amount, fs.density, fs.temperature = on
        obs.append(ob)
    return obs


def domain(spec, scene, cache_dir):
    d = spec["domain"]
    ob = box("gas_domain", d["centre"], d["size"], scene)
    mod = ob.modifiers.new("fluid", "FLUID")
    mod.fluid_type = "DOMAIN"
    ds = mod.domain_settings
    ds.domain_type = "GAS"
    ds.resolution_max = spec["q"]["resolution"]
    ds.cache_directory = cache_dir
    ds.cache_type = "ALL"
    ds.cache_frame_start = 1
    ds.cache_frame_end = spec["frames"]
    ds.cache_data_format = "OPENVDB"
    ds.use_noise = bool(spec["q"]["noise"])
    if ds.use_noise:
        ds.noise_scale = 2
    ds.vorticity = 0.15
    ds.burning_rate = 0.75
    ds.flame_smoke = 1.0
    ds.flame_vorticity = 0.5
    ds.alpha = 1.0
    ds.beta = 1.0
    ds.use_dissolve_smoke = True
    ds.dissolve_speed = 60
    # walls open on the sides and top, closed at the floor
    for side in ("use_collision_border_front", "use_collision_border_back", "use_collision_border_right",
                 "use_collision_border_left", "use_collision_border_top"):
        if hasattr(ds, side):
            setattr(ds, side, False)
    if hasattr(ds, "use_collision_border_bottom"):
        ds.use_collision_border_bottom = True
    ds.time_scale = 1.0
    mat = volume_material(spec)
    ob.data.materials.append(mat)
    # the fire lights the floor by its own emission, frame by frame as the solver burns it (no keyed lamp that
    # could outlive the flame or flicker on its own): it is the one member of the "fire" light group
    ob.lightgroup = "fire"
    return ob, mod


def volume_material(spec):
    """Smoke from the solver's density and colour; fire from its flame field, with the flame driving both how
    bright it burns and how hot (so the core is near white-yellow and the tips orange-red, not one flat colour)."""
    mat = bpy.data.materials.new("fire_volume")
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    dens = nt.nodes.new("ShaderNodeAttribute")
    dens.attribute_name = "density"
    flame = nt.nodes.new("ShaderNodeAttribute")
    flame.attribute_name = "flame"
    col = nt.nodes.new("ShaderNodeAttribute")
    col.attribute_name = "color"
    dmul = nt.nodes.new("ShaderNodeMath")
    dmul.operation = "MULTIPLY"
    dmul.inputs[1].default_value = 8.0
    nt.links.new(dens.outputs["Fac"], dmul.inputs[0])
    nt.links.new(dmul.outputs[0], vol.inputs["Density"])
    nt.links.new(col.outputs["Color"], vol.inputs["Color"])
    # flame 0..1 -> intensity: a gentle curve so thin flame is dim and only the core is strong
    curve = nt.nodes.new("ShaderNodeMath")
    curve.operation = "POWER"
    curve.inputs[1].default_value = 1.6
    nt.links.new(flame.outputs["Fac"], curve.inputs[0])
    imul = nt.nodes.new("ShaderNodeMath")
    imul.operation = "MULTIPLY"
    imul.inputs[1].default_value = 3.0
    nt.links.new(curve.outputs[0], imul.inputs[0])
    # emission through an explicit Blackbody node: its colour is the flame's temperature, nothing else
    bb = nt.nodes.new("ShaderNodeBlackbody")
    nt.links.new(bb.outputs["Color"], vol.inputs["Emission Color"])
    nt.links.new(imul.outputs[0], vol.inputs["Emission Strength"])
    vol.inputs["Blackbody Intensity"].default_value = 0.0
    # flame 0..1 -> temperature: tips at 60% of the colour, core at 115%
    k = sum(e["colour_k"] for e in spec["emitters"]) / len(spec["emitters"])
    temp = nt.nodes.new("ShaderNodeMapRange")
    temp.inputs["From Min"].default_value = 0.0
    temp.inputs["From Max"].default_value = 1.0
    temp.inputs["To Min"].default_value = 0.6 * k
    temp.inputs["To Max"].default_value = 1.15 * k
    nt.links.new(flame.outputs["Fac"], temp.inputs["Value"])
    nt.links.new(temp.outputs["Result"], bb.inputs["Temperature"])
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])
    return mat


def render_setup(spec, scene, out_dir):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = spec["q"]["samples"]
    scene.cycles.use_denoising = True
    scene.cycles.seed = spec["seed"]
    scene.cycles.volume_bounces = 1
    if hasattr(scene.cycles, "volume_step_rate"):
        scene.cycles.volume_step_rate = 1.0 if spec["quality"] == "full" else 2.0
    scene.render.film_transparent = True
    scene.render.resolution_x = spec["width"]
    scene.render.resolution_y = spec["height"]
    scene.render.resolution_percentage = spec["q"]["pct"]
    scene.render.fps = spec["fps"]
    scene.frame_start = 1
    scene.frame_end = spec["frames"]
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = 0.5
    vl = scene.view_layers[0]
    vl.name = "ViewLayer"
    vl.cycles.use_pass_shadow_catcher = True
    vl.layer_collection.children["firelight_floor"].exclude = True
    # the fire's light on a white floor, alone: the "fire" light group's pass, at fewer samples (it is smooth)
    fl = scene.view_layers.new("FireLight")
    fl.layer_collection.children["plate_floor"].exclude = True
    fl.lightgroups.add(name="fire")
    fl.samples = max(8, spec["q"]["samples"] // 3)
    fl.use_pass_combined = True
    ims = scene.render.image_settings
    if "media_type" in ims.bl_rna.properties:  # Blender 5.x
        ims.media_type = "MULTI_LAYER_IMAGE"
        ims.file_format = "OPEN_EXR_MULTILAYER"
    else:
        ims.file_format = "OPEN_EXR_MULTILAYER"
    scene.render.image_settings.color_depth = "16"
    scene.render.image_settings.exr_codec = "ZIP"
    scene.render.filepath = os.path.join(out_dir, "passes", "####")
    world = bpy.data.worlds.new("dark") if not scene.world else scene.world
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        # the plate's own light, as a neutral grey sky: the shadow catcher's ratio is measured against it (a dark
        # world made the fire's light a huge ratio on the floor), and the smoke takes it, so it reads grey, not black
        bg.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        bg.inputs["Strength"].default_value = 1.0


def bake(domain_ob):
    with bpy.context.temp_override(object=domain_ob, active_object=domain_ob, selected_objects=[domain_ob]):
        r = bpy.ops.fluid.bake_all()
    if "FINISHED" not in r:
        raise RuntimeError(f"the gas bake did not finish: {r}")


def main():
    a = args()
    with open(a["spec"]) as fh:
        spec = json.load(fh)
    out_dir = a["out"]
    os.makedirs(os.path.join(out_dir, "passes"), exist_ok=True)
    cache_dir = os.path.join(out_dir, "gas_cache")
    os.makedirs(cache_dir, exist_ok=True)

    scene = bpy.context.scene
    clear()
    camera(spec, scene)
    floor(spec, scene)
    emitters(spec, scene)
    dom, _ = domain(spec, scene, cache_dir)
    render_setup(spec, scene, out_dir)

    t0 = time.time()
    bake(dom)
    t_bake = time.time() - t0
    t0 = time.time()
    bpy.ops.render.render(animation=True)
    t_render = time.time() - t0

    base = spec["emitters"][0]["at"]
    report = {
        "method": "vfx-fire",
        "blender": bpy.app.version_string,
        "quality": spec["quality"],
        "resolution_max": spec["q"]["resolution"],
        "samples": spec["q"]["samples"],
        "render_pct": spec["q"]["pct"],
        "frames": spec["frames"],
        "bake_seconds": round(t_bake, 1),
        "render_seconds": round(t_render, 1),
        "domain": spec["domain"],
        "emitters": spec["emitters"],
        "slide": G.slide_check(spec["camera"], spec["frames"], base, spec["width"], spec["height"]),
        "passes": "passes/####.exr: ViewLayer.Combined (RGBA, premultiplied, linear), ViewLayer.Shadow Catcher (RGB "
                  "ratio), FireLight.Combined_fire (RGB, the fire's light on a white floor)",
    }
    with open(os.path.join(out_dir, "report.json"), "w") as fh:
        json.dump(report, fh, indent=1)
    print("VFX_FIRE_DONE", json.dumps({"bake_seconds": report["bake_seconds"], "render_seconds": report["render_seconds"]}))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # the worker reads this line
        print("VFX_FIRE_FAILED", repr(exc))
        raise
