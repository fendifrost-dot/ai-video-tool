"""One shot's guide clip, rendered from a built set's plan (method "shot-guide"; README.md, "A shot guide").

Run by the worker and by nothing else:

  blender -b --factory-startup -P shot_guide.py -- --plan plan.json --guide guide.json --out <job folder>
          [--cards cards.json] [--samples 16] [--no-render]

A guide is a GUIDE: where things are, where the people are, how the camera moves. The final picture is
generated from it later, by a paid step this script has no part in. So nothing here is made to look real:
the set is drawn as its plan lays it out with every pbr material as its flat colour (no texture file is
read), and no material, sky or look option is added.

What it does, in order:

  1. builds the set from the plan through set_build.build_set (the same builder a set build uses). When the
     guide names top-level objects of the plan to leave out (set.leave_out), the set is built without them,
     for this render only: the picture, the void count and the camera-inside-an-object check all see the
     set without them. A name the plan does not have stops the job. Nothing is left out unless the guide asks;
  2. puts the people in: a stand_in is a plain figure of closed solids, a take_card is the performer's
     own take frames on an upright flat card; and the props: each a plain solid (a box or a cylinder) in a
     flat colour, standing still or keyed in Blender along its path (location and rotation_euler, linear or
     a bezier whose handles make the same smooth curve guide_geometry.prop_track draws);
  3. renders every frame through a camera that follows the guide's keys: the picture, then the same frame
     with the world left out and the people hidden, which is counted for void exactly as a set build
     counts it, then (when there is a card) the cards alone with everything else held out;
  4. lays the cards over the picture. A card is not lit by the set and not developed by the set's look:
     it is rendered as emission under the Standard view, so the take's pixels reach the guide through one
     resampling and nothing else. No depth of field and no motion blur are on in this scene;
  5. writes report.json: the camera as the scene held it on every frame, every person's place, the void,
     the frames the camera stood inside something, every prop's place and turn as the scene held it
     (when the guide has props), for a card the take frame shown on each guide
     frame, the angle the camera saw it from and the width of the face in pixels, and, when the guide left
     objects out, their names and how many drawn objects that removed.

--cards is the record the worker wrote: a take_card's name to the folder of this job the worker decoded
its frames into (f_####.png, straight RGBA, each named for its take frame). The worker makes them from
two assets of the project, the take and its matte, which AVT hands it (shotGuideJob.mjs): this script is
given no asset id and no link, and reads no folder but that one. --no-render builds and reports with no
picture, for tests.

Everything a frame number means is at 24 frames a second, counted from 1.
"""
import argparse
import json
import math
import os
import shutil
import sys
import time
import traceback

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import guide_geometry as GG  # noqa: E402
import set_build as S  # noqa: E402
import set_geometry as G  # noqa: E402

REPORT_VERSION = 1
FRAME_PATTERN = "f_%04d.png"
TAKE_PATTERN = "f_%04d.png"           # a decoded take frame, named for its take frame (allowlist.mjs takeDecodeCommand)
STILLS = ("first", "middle", "last")
STAND_IN_COLOUR = (0.55, 0.55, 0.55)
OUTLINE_ROWS = 480                    # a take frame's matte is read at about this many rows for the head's outline


def say(progress, words):
    S.say(progress, words)


def round_list(values, places=5):
    return [round(float(v), places) for v in values]


# ---- the set, drawn flat --------------------------------------------------------------------

def flat_plan(plan):
    """The plan with every texture file taken off its materials: a pbr material is drawn as its flat colour.
    Returns (the plan to build, the names of the materials that lost their files)."""
    out = dict(plan)
    materials, left_out = {}, []
    for name, spec in plan["materials"].items():
        if isinstance(spec, dict) and any(spec.get(field) is not None for field in S.TEXTURE_FIELDS):
            spec = {k: v for k, v in spec.items() if k not in S.TEXTURE_FIELDS}
            left_out.append(name)
        elif isinstance(spec, dict) and spec.get("kind") == "image":
            spec = {k: v for k, v in spec.items() if k not in ("asset_id", "mapping", "offset", "rotation", "roughness_asset_id", "normal_from_image")}
            spec["kind"] = "plain"
            left_out.append(name)
        materials[name] = spec
    out["materials"] = materials
    # a guide draws no projected picture: the piece keeps its own material
    def strip_project(nodes):
        cleaned = []
        for node in nodes or []:
            if not isinstance(node, dict):
                cleaned.append(node)
                continue
            node = dict(node)
            node.pop("project", None)
            if node.get("kind") == "group":
                node["children"] = strip_project(node.get("children"))
            elif node.get("kind") == "repeat" and isinstance(node.get("child"), dict):
                node["child"] = strip_project([node["child"]])[0]
            cleaned.append(node)
        return cleaned
    out["objects"] = strip_project(plan.get("objects"))
    return out, sorted(left_out)


def resolve_marks(guide, plan):
    """Fill a person's at and heading from a named mark of the set plan, when the person names one."""
    marks = {m["name"]: m for m in (plan.get("marks") or []) if isinstance(m, dict) and isinstance(m.get("name"), str)}
    people = []
    for person in guide.get("people") or []:
        if not isinstance(person, dict) or not person.get("mark"):
            people.append(person)
            continue
        mark = marks.get(person["mark"])
        if mark is None:
            raise ValueError(f'{person.get("name")}: mark "{person["mark"]}" is not a mark of this set\'s plan')
        filled = dict(person)
        if filled.get("at") is None and filled.get("path") is None:
            filled["at"] = list(mark["at"])
        if filled.get("heading") is None:
            filled["heading"] = float(mark["facing"])
        people.append(filled)
    out = dict(guide)
    out["people"] = people
    return out


# ---- people ---------------------------------------------------------------------------------

def new_collection(name):
    collection = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(collection)
    return collection


def flat_material(name, colour):
    mat = bpy.data.materials.new(name)
    n = S.use_nodes(mat)
    out = n.new("ShaderNodeOutputMaterial")
    bsdf = n.new("ShaderNodeBsdfPrincipled")
    n.tree.links.new(bsdf.outputs[0], out.inputs["Surface"])
    shade = S.lin(colour)
    bsdf.inputs["Base Color"].default_value = shade
    bsdf.inputs["Roughness"].default_value = 0.9
    mat.diffuse_color = shade
    return mat


def place_matrix(place):
    x, y, z, heading = place
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(heading), 4, "Z")


def build_stand_in(person, track, collection):
    """A plain figure: one object a part, under one empty that carries its place and heading."""
    name = person["name"]
    parts = GG.stand_in_parts(person.get("pose", "standing"), person.get("height", 1.7))
    material = flat_material(f"person_{name}", person.get("colour") or STAND_IN_COLOUR)
    root = bpy.data.objects.new(f"person_{name}", None)
    root["guide_person"] = name
    collection.objects.link(root)
    root.matrix_world = place_matrix(track[0])
    objects = []
    for part, verts, faces in parts:
        obj = bpy.data.objects.new(f"person_{name}.{part}", S.new_mesh(f"person_{name}.{part}", verts, faces, material, smooth=part not in ("nose", "torso") and not part.startswith("foot")))
        obj["guide_person"] = name
        obj.parent = root
        collection.objects.link(obj)
        objects.append(obj)
    return {"name": name, "kind": "stand_in", "root": root, "objects": objects, "parts": parts, "track": track, "moves": len(set(track)) > 1}


def prop_curves(obj):
    """The curves that animate an object, read from the action's layers (Blender 5) or the action (older)."""
    anim = obj.animation_data
    action = anim.action if anim is not None else None
    if action is None:
        return []
    curves = []
    slot = getattr(anim, "action_slot", None)
    layers = getattr(action, "layers", None) or []
    for layer in layers:
        for strip in getattr(layer, "strips", None) or []:
            bag = strip.channelbag(slot) if slot is not None else None
            if bag is not None:
                curves.extend(bag.fcurves)
    if not layers and getattr(action, "fcurves", None) is not None:
        curves.extend(action.fcurves)
    return curves


def build_prop(prop, frames, collection):
    """A prop: one plain solid with a flat colour, standing on the centre of its bottom face. One that stands still
    is placed once; one on a path is keyed in Blender at each of its keys, location and rotation_euler, and each
    curve is set to the path's interpolation: LINEAR, or BEZIER with free handles where prop_keys puts them, which is
    the curve prop_track draws. Held before the first key and after the last (constant extrapolation)."""
    name = prop["name"]
    verts, faces = GG.prop_mesh(prop)
    material = flat_material(f"prop_{name}", prop.get("colour") or GG.PROP_COLOUR)
    obj = bpy.data.objects.new(f"prop_{name}", S.new_mesh(f"prop_{name}", verts, faces, material, smooth=prop["kind"] == "cylinder"))
    obj["guide_prop"] = name
    obj.rotation_mode = "XYZ"
    collection.objects.link(obj)
    keyed = GG.prop_keys(prop, frames)
    moves = prop.get("path") is not None
    if not moves:
        value = keyed["keys"][0]["value"]
        obj.location = value[:3]
        obj.rotation_euler = [math.radians(v) for v in value[3:]]
        return {"name": name, "kind": prop["kind"], "object": obj, "moves": False, "interpolation": None, "keys": 1}
    for key in keyed["keys"]:
        value = key["value"]
        obj.location = value[:3]
        obj.rotation_euler = [math.radians(v) for v in value[3:]]
        obj.keyframe_insert("location", frame=key["frame"])
        obj.keyframe_insert("rotation_euler", frame=key["frame"])
    for curve in prop_curves(obj):
        channel = {"location": 0, "rotation_euler": 3}.get(curve.data_path)
        if channel is None:
            continue
        channel += curve.array_index
        to_scene = math.radians if channel >= 3 else float
        curve.extrapolation = "CONSTANT"
        points = list(curve.keyframe_points)
        if len(points) != len(keyed["keys"]):
            raise ValueError(f"{name}: Blender holds {len(points)} keys on {curve.data_path}[{curve.array_index}] and the path has {len(keyed['keys'])}")
        for point, key in zip(points, keyed["keys"]):
            if not keyed["smooth"]:
                point.interpolation = "LINEAR"
                continue
            point.interpolation = "BEZIER"
            point.handle_left_type = point.handle_right_type = "FREE"
            lf, lv = key["left"][channel]
            rf, rv = key["right"][channel]
            point.handle_left = (lf, to_scene(lv))
            point.handle_right = (rf, to_scene(rv))
        curve.update()
    return {"name": name, "kind": prop["kind"], "object": obj, "moves": True, "interpolation": prop.get("interpolation", "linear"), "keys": len(keyed["keys"])}


def prop_as_held(prop):
    """Where the scene holds a prop now: (x, y, z, rx, ry, rz), the turns in degrees as the object's own XYZ euler."""
    obj = prop["object"]
    return tuple(float(v) for v in obj.matrix_world.to_translation()) + tuple(math.degrees(float(v)) for v in obj.rotation_euler)


def prop_solids(props):
    return [{"object": p["object"], "top": f'prop {p["name"]}', "lo": lo, "hi": hi, "kind": "box"} for p in props for lo, hi in [S.world_box(p["object"])]]


def card_material(name):
    """The take, shown as it is: emission, and the take's own alpha. Nothing lights it and nothing shades it.
    The same nodes terrace_set2.py --fg-dir draws his card with, read with linear interpolation."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    out = tree.nodes.new("ShaderNodeOutputMaterial")
    light = tree.nodes.new("ShaderNodeEmission")
    picture = tree.nodes.new("ShaderNodeTexImage")
    picture.extension = "CLIP"
    picture.interpolation = "Linear"
    clear = tree.nodes.new("ShaderNodeBsdfTransparent")
    mix = tree.nodes.new("ShaderNodeMixShader")
    tree.links.new(picture.outputs["Color"], light.inputs["Color"])
    tree.links.new(picture.outputs["Alpha"], mix.inputs[0])
    tree.links.new(clear.outputs[0], mix.inputs[1])
    tree.links.new(light.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], out.inputs["Surface"])
    mat.surface_render_method = "BLENDED"     # no try: a card that cannot blend would render as its whole rectangle
    mat.use_backface_culling = False
    return mat, picture


def take_file(folder, number):
    return os.path.join(folder, TAKE_PATTERN % number)


def load_take(path):
    try:
        image = bpy.data.images.load(path, check_existing=False)
    except RuntimeError as e:
        raise ValueError(f"a take frame could not be read: {os.path.basename(path)} ({str(e)[:120]})") from e
    image.alpha_mode = "STRAIGHT"
    # Blender gives every picture four channels once it is loaded; the file's own depth says whether it had a matte
    if image.size[0] < 2 or image.size[1] < 2 or image.depth not in (32, 64):
        size, depth = tuple(image.size), image.depth
        bpy.data.images.remove(image)
        raise ValueError(f"a take frame is not a picture with a matte: {os.path.basename(path)} is {size[0]} by {size[1]} at {depth} bits a pixel, and a card needs RGBA")
    return image


def matte_of(image):
    """A loaded take frame's matte, top row first, thinned to about OUTLINE_ROWS rows."""
    import numpy as np

    width, height = image.size
    buffer = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(buffer)
    step = max(1, height // OUTLINE_ROWS)
    return buffer.reshape(height, width, 4)[::-1, :, 3][::step, ::step]


def build_card(person, track, folder, frames, collection):
    name = person["name"]
    if not folder:
        raise ValueError(f"{name}: no folder of take frames was handed to this render")
    start, count = int(person["start_frame"]), int(person["count"])
    take_frames = [min(start + n, start + count - 1) for n in range(frames)]
    for number in sorted(set(take_frames)):
        if not os.path.isfile(take_file(folder, number)):
            raise ValueError(f"{name}: take frame {number} is not in its folder ({TAKE_PATTERN % number})")
    first = load_take(take_file(folder, take_frames[0]))
    width, height = first.size
    bpy.data.images.remove(first)
    x, y, z, heading = track[0]
    anchor = tuple(float(v) for v in person.get("anchor") or (0.5, 1.0))
    card = GG.card_corners((x, y, z), heading, float(person["height"]), width / height, anchor)
    mesh = bpy.data.meshes.new(f"card_{name}")
    mesh.from_pydata([tuple(c) for c in card["corners"]], [], [(0, 1, 2, 3)])
    mesh.update()
    uv = mesh.uv_layers.new(name="UVMap")
    for i, corner in enumerate(((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
        uv.data[i].uv = corner
    material, node = card_material(f"card_{name}")
    mesh.materials.append(material)
    obj = bpy.data.objects.new(f"card_{name}", mesh)
    obj["guide_person"] = name
    collection.objects.link(obj)
    return {"name": name, "kind": "take_card", "object": obj, "node": node, "card": card, "folder": folder, "take_frames": take_frames, "start": start, "count": count,
            "picture": (width, height), "track": track, "moves": False, "image": None, "boxes": {}, "stated_face": person.get("face_width")}


def show_take(card, frame):
    """Put this guide frame's take frame on the card. Returns the head's outline in it (or None)."""
    number = card["take_frames"][frame - 1]
    image = load_take(take_file(card["folder"], number))
    if tuple(image.size) != card["picture"]:
        size = tuple(image.size)
        bpy.data.images.remove(image)
        raise ValueError(f'{card["name"]}: take frame {number} is {size[0]} by {size[1]} and the first one is {card["picture"][0]} by {card["picture"][1]}')
    previous = card["image"]
    card["node"].image = image
    card["image"] = image
    if previous is not None:
        bpy.data.images.remove(previous)
    if number not in card["boxes"]:
        card["boxes"][number] = outline_of(matte_of(image))
    return card["boxes"][number]


def outline_of(matte):
    """The matte's own box and the head's box in it, as shares of the frame; None for an empty matte."""
    import numpy as np

    mask = np.asarray(matte) >= 0.5
    if not mask.any():
        return None
    rows, cols = np.flatnonzero(mask.any(axis=1)), np.flatnonzero(mask.any(axis=0))
    height, width = mask.shape
    return {"box": (cols[0] / width, (cols[-1] + 1) / width, rows[0] / height, (rows[-1] + 1) / height), "head": GG.head_box(matte)}


# ---- the camera -----------------------------------------------------------------------------

def make_camera(plan):
    data = bpy.data.cameras.new("cam_guide")
    data.sensor_fit = "VERTICAL"
    data.sensor_height = GG.SENSOR
    data.clip_start = S.NEAR
    data.clip_end = max(1000.0, 2.5 * float(plan["ground"]["radius"]))
    obj = bpy.data.objects.new("cam_guide", data)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.scene.camera = obj
    return obj


def set_camera(obj, row):
    obj.matrix_world = S.camera_matrix(row["rotation"], row["at"])
    obj.data.lens = row["focal"]


def camera_as_held(obj):
    """Where the scene itself holds the camera: its place, the way it looks, its axes and its lens."""
    m = obj.matrix_world
    rotation = tuple(tuple(float(m[i][k]) for i in range(3)) for k in range(3))
    return {"at": tuple(float(v) for v in m.translation), "aim": tuple(-v for v in rotation[2]), "rotation": rotation, "focal": float(obj.data.lens)}


def angle_between(a, b):
    dot = sum(x * y for x, y in zip(a, b)) / max(1e-12, math.sqrt(sum(x * x for x in a)) * math.sqrt(sum(y * y for y in b)))
    return math.degrees(math.acos(max(-1.0, min(1.0, dot))))


# ---- the frames -----------------------------------------------------------------------------

def read_picture(path):
    """A rendered PNG as numbers from 0 to 1, top row first, four channels."""
    import numpy as np

    image = bpy.data.images.load(path, check_existing=False)
    try:
        width, height = image.size
        buffer = np.empty(width * height * 4, dtype=np.float32)
        image.pixels.foreach_get(buffer)
    finally:
        bpy.data.images.remove(image)
    return buffer.reshape(height, width, 4)[::-1]


class Frames:
    """Writes one finished frame: the set's picture with the cards laid over it."""

    def __init__(self, width, height):
        self.width, self.height = width, height
        self.image = bpy.data.images.new("guide_frame", width, height, alpha=False)
        self.image.file_format = "PNG"

    def write(self, picture, cards, path):
        import numpy as np

        base = read_picture(picture)
        over = read_picture(cards)
        if base.shape != (self.height, self.width, 4) or over.shape != base.shape:
            raise ValueError(f"a frame came back {base.shape[1]} by {base.shape[0]} and not {self.width} by {self.height}")
        alpha = over[..., 3:4]
        out = np.ones((self.height, self.width, 4), dtype=np.float32)
        out[..., :3] = over[..., :3] * alpha + base[..., :3] * (1.0 - alpha)
        self.image.pixels.foreach_set(out[::-1].ravel())
        self.image.filepath_raw = path
        self.image.save()


def card_pass(scene, layers, cards_collection, path, samples):
    """The cards alone: everything else is held out, so what stands in front of a card still hides it.
    The view is Standard with no look and no exposure, so a take's pixels are not developed."""
    render, view = scene.render, scene.view_settings
    was = (view.view_transform, view.look, view.exposure, view.gamma)
    held = [layer for layer in layers if layer is not None]
    cards_collection.hide_render = False
    for layer in held:
        layer.holdout = True
    view.view_transform, view.look, view.exposure, view.gamma = "Standard", "None", 0.0, 1.0
    render.film_transparent = True
    render.image_settings.color_mode = "RGBA"
    scene.eevee.taa_render_samples = samples
    render.filepath = path
    try:
        bpy.ops.render.render(write_still=True)
    finally:
        for layer in held:
            layer.holdout = False
        cards_collection.hide_render = True
        view.view_transform, view.look = was[0], was[1]
        view.exposure, view.gamma = was[2], was[3]
        render.film_transparent = False
        render.image_settings.color_mode = "RGB"


def person_solids(person):
    return [{"object": obj, "top": f'person {person["name"]}', "lo": lo, "hi": hi, "kind": "box"} for obj in person["objects"] for lo, hi in [S.world_box(obj)]]


def ranges_of(frames):
    return [list(r) for r in G.frame_ranges(frames)]


# ---- the job --------------------------------------------------------------------------------

def read_json(path, what):
    try:
        with open(path) as fh:
            return json.load(fh)
    except (OSError, ValueError) as e:
        raise ValueError(f"{what} could not be read ({type(e).__name__})") from e


def run(args):
    started = time.time()
    plan = read_json(args.plan, "the plan")
    guide = read_json(args.guide, "the guide")
    folders = read_json(args.cards, "the list of take folders") if args.cards else {}
    if not isinstance(folders, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in folders.items()):
        raise ValueError("the list of take folders is not a record of name to folder")
    nodes, instances = S.check_whole_plan(plan)
    frames, _count = GG.check_guide(guide)
    guide = resolve_marks(guide, plan)
    # the set as this guide draws it: the plan, less the top-level objects the guide leaves out (none unless it asks)
    set_plan, left_objects = GG.plan_without(plan, GG.leave_out_of(guide))
    width, height = GG.size_of(guide)
    if not 1 <= args.samples <= 64:
        raise ValueError("--samples must be between 1 and 64")
    track = GG.camera_track(guide)
    people_specs = guide.get("people") or []
    tracks = [GG.person_track(person, frames) for person in people_specs]
    prop_specs = guide.get("props") or []
    for prop in prop_specs:
        GG.prop_track(prop, frames)
    os.makedirs(args.out, exist_ok=True)
    frames_dir = os.path.join(args.out, "frames")
    os.makedirs(frames_dir, exist_ok=True)

    # the numbers said are of the set this render builds: with a leave_out, the plan's count less what the names lay out
    built_nodes, built = G.count_nodes(set_plan["objects"]) if left_objects else (nodes, instances)
    say(0.01, f"building {built} objects from {built_nodes} in the plan"
        + (f", without the {instances - built} that the {len(left_objects['names'])} named in the guide's leave_out lay out" if left_objects else ""))
    drawn, left_out = flat_plan(set_plan)
    builder, _hazed = S.build_set(drawn, S.Pictures({}), args.out, lambda share, words: say(0.01 + share, words))
    scene = bpy.context.scene
    people_collection, cards_collection = new_collection("Guide people"), new_collection("Guide cards")
    people, stand_ins, cards = [], [], []
    for person, person_track in zip(people_specs, tracks):
        if person["kind"] == "stand_in":
            built = build_stand_in(person, person_track, people_collection)
            stand_ins.append(built)
        else:
            built = build_card(person, person_track, folders.get(person["name"]), frames, cards_collection)
            cards.append(built)
        people.append(built)
    cards_collection.hide_render = True
    props_collection = new_collection("Guide props")
    props = [build_prop(prop, frames, props_collection) for prop in prop_specs]
    prop_rows = {prop["name"]: [] for prop in props}
    camera = make_camera(plan)
    scene.frame_start, scene.frame_end = 1, frames
    scene.render.fps = GG.FPS
    scene.render.use_motion_blur = False
    camera.data.dof.use_dof = False
    engine, look = S.render_setup(args.samples, plan.get("look"))
    scene.render.resolution_x, scene.render.resolution_y = width, height
    system = bpy.context.preferences.system
    if hasattr(system, "anisotropic_filter"):
        try:
            system.anisotropic_filter = "FILTER_16"
        except TypeError:
            pass
    bpy.context.view_layer.update()

    record, set_solids = S.scene_record(plan)
    if not record["objects"]:
        raise ValueError("the plan builds no object: everything in it is skipped or lays out nothing")
    ground_level = float(plan["ground"]["level"])
    focal_px = [GG.focal_pixels(row["focal"], height) for row in track]
    still_solids = [solid for person in stand_ins if not person["moves"] for solid in person_solids(person)]
    still_solids += prop_solids([prop for prop in props if not prop["moves"]])
    layers = {child.name: child for child in bpy.context.view_layer.layer_collection.children}
    held_out = [layers.get(builder.collection.name), layers.get(people_collection.name), layers.get(props_collection.name)]
    built_seconds = time.time() - started
    say(0.16, f"the set is built and {len(people)} people are in it" + (f", with {len(props)} prop{'' if len(props) == 1 else 's'}" if props else ""))

    scratch = os.path.join(args.out, "tmp_coverage.png")
    picture_file, card_file = os.path.join(args.out, "tmp_set.png"), os.path.join(args.out, "tmp_cards.png")
    writer = Frames(width, height) if cards and not args.no_render else None
    if not args.no_render:
        S.check_measurement(record, plan, scratch, args.samples)
    held, inside_frames, under_ground, void_frames, void_pixels = [], [], [], [], 0
    card_rows = {card["name"]: {"angle": [], "face": [], "share": None, "source": None, "outline": None} for card in cards}
    render_started = time.time()
    for n in range(1, frames + 1):
        row = track[n - 1]
        scene.frame_set(n)
        set_camera(camera, row)
        for person in stand_ins:
            if person["moves"]:
                person["root"].matrix_world = place_matrix(person["track"][n - 1])
        bpy.context.view_layer.update()
        seen = camera_as_held(camera)
        held.append(seen)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        cam = {"width": width, "height": height, "focal_px": focal_px[n - 1], "row": None}
        moving = [solid for person in stand_ins if person["moves"] for solid in person_solids(person)]
        moving += prop_solids([prop for prop in props if prop["moves"]])
        for prop in props:
            prop_rows[prop["name"]].append(prop_as_held(prop))
        hit = S.inside_of(S.near_points(cam, seen["at"], seen["rotation"]), set_solids + still_solids + moving, depsgraph)
        if hit:
            inside_frames.append({"frame": n, "object": hit})
        if seen["at"][2] < ground_level:
            under_ground.append(n)
        for card in cards:
            outline = show_take(card, n)
            rows = card_rows[card["name"]]
            rows["angle"].append(GG.card_angle(seen["at"], card["card"]))
            face = None
            if outline is not None and outline["head"] is not None:
                share, source = GG.face_share(outline["head"], card["stated_face"])
                rows["source"] = source
                face = GG.face_width_px(card["card"], outline["head"], share, seen["at"], seen["rotation"], focal_px[n - 1], width, height)
            if outline is not None:
                box = outline["box"]
                was = rows["outline"]
                rows["outline"] = box if was is None else (min(was[0], box[0]), max(was[1], box[1]), min(was[2], box[2]), max(was[3], box[3]))
            rows["face"].append(face)
        if not args.no_render:
            final = os.path.join(frames_dir, FRAME_PATTERN % n)
            scene.render.film_transparent = False
            scene.render.image_settings.color_mode = "RGB"
            scene.eevee.taa_render_samples = args.samples
            scene.render.filepath = picture_file if cards else final
            bpy.ops.render.render(write_still=True)
            # the void is the set's own: the people and the props are out of the frame that is counted
            people_collection.hide_render = props_collection.hide_render = True
            try:
                alpha = S.coverage_pass(scratch, args.samples)
            finally:
                people_collection.hide_render = props_collection.hide_render = False
            if alpha.shape != (height, width):
                raise ValueError(f"a frame came back {alpha.shape[1]} by {alpha.shape[0]} and not {width} by {height}")
            G.check_coverage(alpha, f"frame {n}")
            stats = G.void_stats(alpha, seen["rotation"], focal_px[n - 1], None)
            if stats["void"] > 0:
                void_frames.append({"frame": n, "void": stats["void"], "void_share": round(stats["void_share"], 6)})
                void_pixels += stats["void"]
            if cards:
                card_pass(scene, held_out, cards_collection, card_file, args.samples)
                writer.write(picture_file, card_file, final)
        say(0.16 + 0.82 * n / frames, f"frame {n} of {frames}")
    render_seconds = time.time() - render_started
    for name in (scratch, picture_file, card_file, os.path.join(args.out, "tmp_sky.exr")):
        if os.path.exists(name):
            os.remove(name)

    stills = []
    if not args.no_render:
        for label, n in zip(STILLS, (1, (frames + 1) // 2, frames)):
            file = f"still_{label}.png"
            shutil.copyfile(os.path.join(frames_dir, FRAME_PATTERN % n), os.path.join(args.out, file))
            stills.append({"label": label, "frame": n, "file": file})

    # ---- the report: what the scene held, not what the guide asked for
    keys = guide["camera"]["keys"]
    key_rows, worst = [], {"at": 0.0, "aim": 0.0, "focal": 0.0}
    for key in keys:
        n = key["frame"]
        asked, seen = track[n - 1], held[n - 1]
        error = {"at": math.dist(asked["at"], seen["at"]), "aim": angle_between(asked["aim"], seen["aim"]), "focal": abs(asked["focal"] - seen["focal"])}
        for field in worst:
            worst[field] = max(worst[field], error[field])
        key_rows.append({"frame": n, "at": round_list(seen["at"]), "aim": round_list(seen["aim"], 6), "focal": round(seen["focal"], 4),
                         "at_error": round(error["at"], 6), "aim_error": round(error["aim"], 6), "focal_error": round(error["focal"], 6)})
    warnings = []
    people_rows = []
    for person in people:
        x, y, z, heading = person["track"][0]
        row = {"name": person["name"], "kind": person["kind"], "at": round_list((x, y, z)), "heading": round(heading, 4), "moves": person["moves"]}
        if person["kind"] == "stand_in":
            spec = next(p for p in people_specs if p["name"] == person["name"])
            if person["moves"]:
                person["root"].matrix_world = place_matrix(person["track"][0])
                bpy.context.view_layer.update()
            boxes = [S.world_box(obj) for obj in person["objects"]]
            lo = [min(b[0][i] for b in boxes) for i in range(3)]
            hi = [max(b[1][i] for b in boxes) for i in range(3)]
            row.update({"pose": spec.get("pose", "standing"), "height": float(spec.get("height", 1.7)), "parts": len(person["objects"]),
                        "box": {"min": round_list(lo), "max": round_list(hi)}, "limbs": "fixed: the figure does not animate"})
            # A spec that gives a path is held to a track on every frame by AVT (acceptShotGuide), even when every key
            # is the same place and the figure does not move (Meditate D5, 12 Dec 2026: the guide failed with "him: the
            # report does not give their place on every frame"). So the track follows the spec, not the motion.
            if person["moves"] or spec.get("path") is not None:
                row["track"] = [round_list(place, 4) for place in person["track"]]
        else:
            rows = card_rows[person["name"]]
            card = person["card"]
            corners = [tuple(person["object"].matrix_world @ v.co) for v in person["object"].data.vertices]
            angle_frames = [n + 1 for n, a in enumerate(rows["angle"]) if GG.CARD_WARN_DEGREES < a <= 90.0]
            behind = [n + 1 for n, a in enumerate(rows["angle"]) if a > 90.0]
            under = [n + 1 for n, px in enumerate(rows["face"]) if px is not None and px < GG.FACE_MIN_PX]
            unmeasured = [n + 1 for n, px in enumerate(rows["face"]) if px is None]
            measured = [px for px in rows["face"] if px is not None]
            held_take = [n + 1 for n in range(frames) if n >= person["count"]]
            outline = rows["outline"]
            row.update({
                "limit": "one flat view of the take: it reads only while the camera stays near the card's front",
                "take": {"start_frame": person["start"], "count": person["count"], "frames": person["take_frames"], "held_frames": ranges_of(held_take),
                         "picture": {"width": person["picture"][0], "height": person["picture"][1]}, "pattern": TAKE_PATTERN},
                "card": {"width": round(card["width"], 5), "height": round(card["height"], 5), "corners": [round_list(c) for c in corners], "faces": round_list(card["normal"], 6),
                         "centre": round_list(card["centre"]), "lit": False, "drawn": "emission under the Standard view, laid over the picture"},
                "outline": None if outline is None else {"left": round(outline[0], 4), "right": round(outline[1], 4), "top": round(outline[2], 4), "bottom": round(outline[3], 4),
                                                         "width_m": round((outline[1] - outline[0]) * card["width"], 4), "height_m": round((outline[3] - outline[2]) * card["height"], 4)},
                "angle": {"degrees": [round(a, 3) for a in rows["angle"]], "warn_past": GG.CARD_WARN_DEGREES, "warn_frames": ranges_of(angle_frames), "behind_frames": ranges_of(behind),
                          "most": round(max(rows["angle"]), 3)},
                "face": {"px": [None if px is None else round(px, 2) for px in rows["face"]], "from": rows["source"], "limit": GG.FACE_MIN_PX, "under_frames": ranges_of(under),
                         "under_count": len(under), "unmeasured_frames": ranges_of(unmeasured), "least": None if not measured else round(min(measured), 2),
                         "most": None if not measured else round(max(measured), 2)},
            })
            if angle_frames or behind:
                warnings.append(f'{person["name"]}: the camera is more than {GG.CARD_WARN_DEGREES:g} degrees off the front of the card on {len(angle_frames) + len(behind)} of {frames} frames'
                                + (f", and behind it on {len(behind)}" if behind else "") + ". A card is one flat view: from the side it thins, and from behind it is mirrored.")
            if under:
                warnings.append(f'{person["name"]}: the face is under {GG.FACE_MIN_PX} pixels wide on {len(under)} of {frames} frames (least {min(measured):.0f}). A mouth check on a redraw of this guide is not valid there.')
            if held_take:
                warnings.append(f'{person["name"]}: the take has {person["count"]} frames and the guide {frames}: its last frame is held for {len(held_take)} frames.')
        people_rows.append(row)
    prop_report = []
    for prop, spec in zip(props, prop_specs):
        held_rows = prop_rows[prop["name"]]
        asked = GG.prop_track(spec, frames)
        off = max((math.dist(a[:3], h[:3]) for a, h in zip(asked, held_rows)), default=0.0)
        row = {"name": prop["name"], "kind": prop["kind"], "moves": prop["moves"], "at": round_list(held_rows[0][:3]), "rotate": round_list(held_rows[0][3:], 4),
               "drawn": "a plain solid in a flat colour: layout only", "worst_at_error": round(off, 6)}
        if prop["moves"]:
            row.update({"interpolation": prop["interpolation"], "keys": prop["keys"], "track": [round_list(r, 4) for r in held_rows]})
        prop_report.append(row)
    if inside_frames:
        warnings.append(f"the camera stands inside an object, or cuts into one, on {len(inside_frames)} of {frames} frames.")
    if under_ground:
        warnings.append(f"the camera is under the ground on {len(under_ground)} of {frames} frames.")
    if void_frames:
        warnings.append(f"{len(void_frames)} of {frames} frames show void: the set has nothing there.")
    shake = guide["camera"].get("shake")
    seconds = time.time() - started
    report = {
        "version": REPORT_VERSION,
        "guide_name": str(guide.get("name", ""))[:80],
        "plan_name": str(plan.get("name", ""))[:80],
        "rendered": not args.no_render,
        "frames": frames,
        "fps": GG.FPS,
        "size": guide.get("size", GG.DEFAULT_SIZE),
        "width": width,
        "height": height,
        "samples": args.samples,
        "engine": engine,
        "look": look,
        "blender": bpy.app.version_string,
        # read back from the scene, not repeated from this script: what was on when the frames were rendered
        "scene": {"motion_blur": bool(scene.render.use_motion_blur), "depth_of_field": bool(camera.data.dof.use_dof), "fps": scene.render.fps},
        "set": {"planned": {"objects": nodes, "instances": instances}, "objects": record["objects"], "bounds": record["bounds"], "ground_level": record["ground_level"],
                "skipped": builder.skipped, "flat_materials": [m["name"] for m in builder.flat_materials], "textures_left_out": left_out,
                "drawn": "from the plan, every pbr material as its flat colour: a guide reads no texture file",
                # only when the guide left objects out: a guide that leaves nothing out writes the report it always wrote
                **({"left_out": dict(left_objects, words=GG.left_out_words(left_objects))} if left_objects else {})},
        "camera": {
            "interpolation": guide["camera"].get("interpolation", "linear"),
            "sensor": GG.SENSOR,
            "keys": key_rows,
            "worst_key_error": {"at": round(worst["at"], 6), "aim": round(worst["aim"], 6), "focal": round(worst["focal"], 6)},
            "at": [round_list(seen["at"]) for seen in held],
            "aim": [round_list(seen["aim"], 6) for seen in held],
            "focal": [round(seen["focal"], 4) for seen in held],
            "shake": None if not shake else {"amplitude": float(shake["amplitude"]), "seed": int(shake.get("seed", 0)), "turns": [round_list(row["shake"], 4) for row in track]},
        },
        "people": people_rows,
        # only when the guide has props: a guide with none writes the report it always wrote
        **({"props": prop_report} if prop_report else {}),
        "void": {"counted": "the set alone, the people out of the frame, as a set build counts it", "pixels": width * height, "frames": void_frames, "void_pixels": void_pixels,
                 "worst": max(void_frames, key=lambda f: f["void"]) if void_frames else None},
        "inside_frames": inside_frames,
        "under_ground_frames": ranges_of(under_ground),
        "stills": stills,
        "clip": {"dir": "frames", "pattern": FRAME_PATTERN, "start": 1, "frames": frames if not args.no_render else 0},
        "warnings": warnings,
        "timings": {"build": round(built_seconds, 1), "render": round(render_seconds, 1), "a_frame": round(render_seconds / frames, 3), "seconds": round(seconds, 1)},
    }
    with open(os.path.join(args.out, "report.json"), "w") as fh:
        json.dump(report, fh, separators=(",", ":"))
        fh.write("\n")
    say(1.0, "done")
    print(json.dumps({"ok": True, "report": "report.json", "clip": report["clip"], "stills": [s["file"] for s in stills]}), flush=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="shot_guide.py")
    parser.add_argument("--plan", required=True)
    parser.add_argument("--guide", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--cards", default="")
    parser.add_argument("--samples", type=int, default=16)
    parser.add_argument("--no-render", action="store_true")
    args = parser.parse_args(argv)
    try:
        run(args)
    except ValueError as e:
        print(f"The guide was not rendered: {e}. Change the guide, save it and queue it again.", file=sys.stderr, flush=True)
        sys.exit(1)
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        print(f"The guide was not rendered: Blender stopped on {type(e).__name__} ({str(e)[:200]}). Read the worker's log on the Studio, then queue it again.", file=sys.stderr, flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
