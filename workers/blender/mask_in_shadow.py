"""His shadow, as a factor, through a shot guide's camera (method "mask-in", the shadow pass; README.md, "Mask him in over a plate").

Run by the worker and by nothing else, and only when a mask-in's finish asks for a shadow (shadow over 0):

  blender -b --factory-startup -P mask_in_shadow.py -- --guide guide.json --cards cards.json --out <job folder>/shadow
          --sun-elevation <degrees> --sun-azimuth <degrees> --soft <degrees> [--samples 32] [--no-render]

What it makes: on every guide frame one single-channel picture, f_####.png (16-bit grey, the guide's size),
the SHADOW FACTOR: 1 where nothing of him stands between the sun and the ground the camera sees, lower where
he does. Nothing else is in it: the composite (mask_in_comp.py) uses this factor and nothing else, and
multiplies the PLATE by it.

How it is made, in order:

  1. the guide's set is NOT built, and its stand-in people are not drawn. The scene holds three things: one
     sun lamp, one flat ground plane and his caster. The sun stands where the set's plan puts its own sun
     (sky.sun.elevation and sky.sun.azimuth, handed in as two numbers, set_build.sun_direction), its angular
     width --soft degrees. The world is black;
  2. the ground is ONE flat horizontal plane at the height of his contact: the world height, on his card, of
     the bottom of the lowest solid row of his matte (alpha 0.5 and up), the median over the take frames the
     shot shows, taken once for the shot. It is not an assumed height of 0: a card's anchor can stand below the
     floor. The plane is a square centred under his pivot, big enough to hold his whole shadow at the sun's
     elevation (the elevation is taken as at least LOW_SUN for this size: under it the record says so, and the
     far end of a very long shadow can end where the plane ends). It is plain white and only receives: nothing
     but his caster casts. So his shadow starts at his base and has no lines or holes from the guide's set (the
     set's slabs, steps and blocks do not match the plate, and a block under his card stands in for something his
     card already holds);
  3. the caster is a copy of his take card with his take's MATTE as its shape (alpha 0.5 and up is solid),
     frame by frame, the same take frame the card pass shows on that guide frame. It is unseen by the camera
     and casts a shadow only. A card is one flat view: a sun from the side would cast it as a sliver, so the
     copy is turned square to the sun's direction across the ground. Of the two headings that are square to
     it, the one nearer the card's own heading is used, so the turn is never more than 90 degrees and his left
     stays his left (the copy is a two-sided silhouette: turned further it would be mirrored). It is turned
     about the upright line through his PIVOT: the horizontal middle of the lowest band of his matte (the
     lowest PIVOT_BAND of the matte's height), the median over the take frames the shot shows, taken once for
     the shot, so his contact point stays where it is and does not move from frame to frame. That is his
     front outline turned to face the sun: an approximation of his shape from the sun's side, not his true
     side outline;
  4. on every frame, with the camera where the guide's keys put it, two renders (EEVEE, linear light, no view
     transform, SAMPLES samples and SHADOW_RAYS shadow rays: below that the soft edge is stippled and shimmers
     when the camera moves): the ground lit by the sun WITH the caster, and WITHOUT it. The factor is the first
     over the second, clamped to 0..1, and 1 where the second has no light: off the plane (the sky, past the
     horizon, past its edge) and its underside. The factor is not blurred.

Limits, said in shadow.json and carried into the report: LIMITS below (where it falls, the caster, the plate's
own light, what is not in the pass, what does not cast onto him, a test).

Writes into --out: f_####.png (the factor, 16-bit grey) and shadow.json. --no-render checks and builds with no
picture, for tests.
"""
import argparse
import json
import math
import os
import struct
import sys
import time
import traceback
import zlib

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import guide_geometry as GG  # noqa: E402
import set_build as S  # noqa: E402
import shot_guide as SG  # noqa: E402

REPORT_VERSION = 2
FRAME_PATTERN = "f_%04d.png"
SOFT_MOST = 12.0              # degrees: the widest sun this pass takes (maskIn.mjs MASK_IN_BOUNDS.shadow_soft)
SUN_ELEVATION = (0.5, 90.0)   # degrees: the bounds a set plan's sky.sun.elevation has (setPlan.mjs)
SUN_AZIMUTH = (-360.0, 720.0) # degrees: the bounds a set plan's sky.sun.azimuth has (setPlan.mjs)
LOW_SUN = 5.0                 # degrees: the ground plane is sized for a sun at least this high
WHITE = 0.8                   # the ground's one diffuse colour
SUN_STRENGTH = 1.0            # the one sun, in Blender's units: the factor is a ratio, so this only has to stay under white
DARK = 1e-4                   # under this much light without the caster, a pixel takes no shadow: factor 1 (off the plane, its underside)
SHAPE_ALPHA = 0.5             # the matte counts as his shape from this alpha up
SAMPLES = 32                  # EEVEE samples a render: measured, the soft edge's pixel noise at a 4 degree sun is 0.003 (mean) here against 0.035 at 8
SHADOW_RAYS = 4               # EEVEE shadow rays a sample (Blender's default is 1): with SAMPLES, what made the soft edge smooth
PIVOT_BAND = 0.05             # the lowest share of his matte's height whose horizontal middle is the pivot of the turn
CASTER_ROWS = 96              # strips up the caster: each row of his picture is turned by its own share of the turn
PIVOT_FRAMES = 24             # the most take frames the pivot and his contact are measured on (evenly through the shot), median taken
CASTER_WORDS = "his front outline turned to face the sun: an approximation of his shape from the sun's side, not his true side outline"
GROUND_WORDS = ("one flat ground plane at the height of his contact, seen through the guide's camera, plain white, lit by the plan's sun alone. "
                "It only receives: nothing but his caster casts. The guide's set and its stand-in people are not in this pass")
CONTACT_WORDS = (f"the bottom of the lowest solid row of his matte (alpha {SHAPE_ALPHA:g} and up) on his card, the median over the take frames the shot shows, "
                 "taken once for the shot, as a height in the world through his card's own place, height and anchor")
PIVOT_WORDS = (f"the upright line through the horizontal middle of the lowest {PIVOT_BAND * 100:g}% of his matte's height, the median over the take frames the shot shows, "
               "taken once for the shot: his contact point stays where it is")
TWIST_WORDS = ("the turn grows with height: the row of his contact keeps his card's own heading, so his base stays on his card's own line "
               "along its whole width and his shadow starts at his base; the turn reaches all of turn_degrees at the top of his outline")
FACTOR_WORDS = ("lit with the caster over lit without it, clamped to 0..1, and 1 where there is no light to take away (off the plane: the sky, past the horizon, "
                "past its edge). Nothing but his caster casts, so there are no lines or holes in it from anything else")
# The same six sentences as maskIn.mjs MASK_IN_SHADOW_LIMITS and mask_in_comp.py SHADOW_LIMITS (maskIn.test.ts holds them together).
LIMITS = [
    "it falls on one flat ground plane at the height of his contact, seen through the guide's camera. It does not climb a wall, a step or anything else, and it does not know what the plate drew on its floor. The plate followed the guide's camera only approximately, so it can sit slightly off the plate's floor.",
    "the caster is " + CASTER_WORDS + ", turned at most 90 degrees so that his left stays his left.",
    "the plate's own light is whatever the generator drew and can disagree with the set plan's sun, so his shadow can point another way than the plate's own shadows: look at it.",
    "the guide's set and its stand-in people are not in this pass: nothing of them receives his shadow or casts one. So under a roof or inside a hall, where the plan's sun would not reach, his shadow is still drawn: leave the shadow off for a shot there.",
    "nothing else of the plate casts onto him, and he takes no light from it.",
    "it is a draft step: a test until the owner judges it.",
]


def say(progress, words):
    S.say(progress, words)


def write_grey16(path, values):
    """A picture of numbers from 0 to 1 (rows top first) as a 16-bit grey PNG. Written here, byte for byte, so
    nothing of Blender's colour management touches it."""
    import numpy as np

    height, width = values.shape
    words = (np.clip(values, 0.0, 1.0) * 65535.0).round().astype(">u2")
    raw = b"".join(b"\x00" + words[row].tobytes() for row in range(height))

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    with open(path, "wb") as fh:
        fh.write(b"\x89PNG\r\n\x1a\n")
        fh.write(chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 16, 0, 0, 0, 0)))
        fh.write(chunk(b"IDAT", zlib.compress(raw, 6)))
        fh.write(chunk(b"IEND", b""))


def read_light(path):
    """A rendered EXR's light, top row first: the mean of its three channels, linear."""
    import numpy as np

    image = bpy.data.images.load(path, check_existing=False)
    try:
        width, height = image.size
        buffer = np.empty(width * height * 4, dtype=np.float32)
        image.pixels.foreach_get(buffer)
    finally:
        bpy.data.images.remove(image)
    return buffer.reshape(height, width, 4)[::-1, :, :3].mean(axis=2)


def shadow_factor(lit_with, lit_without):
    """Lit with the caster over lit without it, clamped to 0..1; 1 where there is no light to take away."""
    import numpy as np

    factor = np.ones(lit_with.shape, dtype=np.float32)
    lit = lit_without > DARK
    factor[lit] = np.clip(lit_with[lit] / lit_without[lit], 0.0, 1.0)
    return factor


def the_sun(elevation, azimuth):
    """The plan's own sun, handed in as two numbers: (elevation, azimuth) in degrees, inside a plan's bounds."""
    for what, value, (low, high) in (("--sun-elevation", elevation, SUN_ELEVATION), ("--sun-azimuth", azimuth, SUN_AZIMUTH)):
        if value is None:
            raise ValueError("no sun was handed to the shadow pass (the set plan's sky.sun), so there is no direction to cast his shadow from. Give the plan its sun, or queue the mask-in with shadow 0")
        if not (isinstance(value, float) and math.isfinite(value) and low <= value <= high):
            raise ValueError(f"{what} must be a number of degrees from {low:g} to {high:g}")
    return float(elevation), float(azimuth)


def ground_reach(card_height, card_width, elevation):
    """Half the side of the ground plane, in metres: his card's whole size cast at the sun's elevation (taken as at
    least LOW_SUN), and as much again round it. Returns (reach, whether the sun is under LOW_SUN)."""
    low = elevation < LOW_SUN
    size = float(card_height) + float(card_width)
    return size / math.tan(math.radians(max(elevation, LOW_SUN))) + size, low


def heading_to_face(direction):
    """The heading (degrees about Z, 0 faces -Y, positive toward +X) whose facing points along `direction` across the ground."""
    x, y = float(direction[0]), float(direction[1])
    if math.hypot(x, y) < 1e-9:
        return None
    heading = math.degrees(math.atan2(x, -y))
    facing = GG.facing_of(heading)
    if facing[0] * x + facing[1] * y < 0:
        heading += 180.0
    return heading % 360.0


def signed_turn(frm, to):
    """The turn from heading `frm` to heading `to`, in degrees from -180 to 180."""
    return (float(to) - float(frm) + 180.0) % 360.0 - 180.0


def caster_heading(direction, card_heading):
    """The heading square to the sun's direction across the ground that is nearer the card's own heading.

    The caster is a two-sided silhouette: its picture seen from behind is mirrored. Of the two headings square to
    the sun (facing it, and facing away), the one reached by a turn of at most 90 degrees keeps his left on his
    left, as his real card stands. Returns (heading, turn in degrees), or (card heading, 0) for a sun straight up.
    """
    toward = heading_to_face(direction)
    if toward is None:
        return float(card_heading) % 360.0, 0.0
    turn = signed_turn(card_heading, toward)
    if turn > 90.0:
        turn -= 180.0
    elif turn <= -90.0:
        turn += 180.0
    return (float(card_heading) + turn) % 360.0, turn


def base_of(alphas):
    """His base on the card, measured once for the shot: (pivot, contact, top), each the median over the mattes given
    (top row first). The pivot is a share of the picture's width from its left: for each matte the median column of
    its solid pixels in the lowest PIVOT_BAND of its solid rows. The contact is a share of the picture's height from
    its top: for each matte the bottom edge of its lowest solid row. The top is the same share for the top edge of
    its highest solid row. None when no matte has a solid pixel."""
    import numpy as np

    middles, bottoms, tops = [], [], []
    for alpha in alphas:
        solid = np.asarray(alpha) >= SHAPE_ALPHA
        rows = np.flatnonzero(solid.any(axis=1))
        if rows.size == 0:
            continue
        top, bottom = int(rows[0]), int(rows[-1])
        band = max(1, int(round(PIVOT_BAND * (bottom - top + 1))))
        _ys, xs = np.nonzero(solid[bottom - band + 1: bottom + 1])
        middles.append((float(np.median(xs)) + 0.5) / solid.shape[1])
        bottoms.append((bottom + 1.0) / solid.shape[0])
        tops.append(float(top) / solid.shape[0])
    if not middles:
        return None
    return float(np.median(middles)), float(np.median(bottoms)), float(np.median(tops))


def take_alphas(card):
    """His matte, full size, top row first, on up to PIVOT_FRAMES take frames evenly through the shot."""
    import numpy as np

    numbers = sorted(set(card["take_frames"]))
    if len(numbers) > PIVOT_FRAMES:
        numbers = [numbers[round(i * (len(numbers) - 1) / (PIVOT_FRAMES - 1))] for i in range(PIVOT_FRAMES)]
    for number in numbers:
        image = SG.load_take(SG.take_file(card["folder"], number))
        try:
            width, height = image.size
            buffer = np.empty(width * height * 4, dtype=np.float32)
            image.pixels.foreach_get(buffer)
        finally:
            bpy.data.images.remove(image)
        yield buffer.reshape(height, width, 4)[::-1, :, 3]


def dark_world():
    """The world black: the sun lamp is the only light."""
    world = bpy.data.worlds.new("Shadow pass dark")
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background") or world.node_tree.nodes.new("ShaderNodeBackground")
    background.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
    background.inputs["Strength"].default_value = 0.0
    bpy.context.scene.world = world


def build_ground(centre, z, reach, collection):
    """One flat square at height `z`, `reach` metres each way from `centre` (x, y), facing up, plain white. It
    receives and casts nothing."""
    x, y = float(centre[0]), float(centre[1])
    mesh = bpy.data.meshes.new("mask_in_ground")
    mesh.from_pydata([(x - reach, y - reach, z), (x + reach, y - reach, z), (x + reach, y + reach, z), (x - reach, y + reach, z)], [], [(0, 1, 2, 3)])
    mesh.update()
    mat = bpy.data.materials.new("mask_in_ground")
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    out = tree.nodes.new("ShaderNodeOutputMaterial")
    bsdf = tree.nodes.new("ShaderNodeBsdfDiffuse")
    bsdf.inputs["Color"].default_value = (WHITE, WHITE, WHITE, 1.0)
    tree.links.new(bsdf.outputs[0], out.inputs["Surface"])
    mat.diffuse_color = (WHITE, WHITE, WHITE, 1.0)
    mat.use_backface_culling = True
    mesh.materials.append(mat)
    obj = bpy.data.objects.new("mask_in_ground", mesh)
    obj.visible_shadow = False
    collection.objects.link(obj)
    return obj


def make_camera(far):
    """The guide's camera as the guide's own render makes it (shot_guide.make_camera), its far plane `far`."""
    data = bpy.data.cameras.new("cam_guide")
    data.sensor_fit = "VERTICAL"
    data.sensor_height = GG.SENSOR
    data.clip_start = S.NEAR
    data.clip_end = far
    obj = bpy.data.objects.new("cam_guide", data)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.scene.camera = obj
    return obj


def caster_material():
    """His matte as a shape that casts: alpha 0.5 and up is solid, the rest is clear. Seen by no camera."""
    mat = bpy.data.materials.new("mask_in_caster")
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    out = tree.nodes.new("ShaderNodeOutputMaterial")
    picture = tree.nodes.new("ShaderNodeTexImage")
    picture.extension = "CLIP"
    picture.interpolation = "Linear"
    cut = tree.nodes.new("ShaderNodeMath")
    cut.operation = "GREATER_THAN"
    cut.inputs[1].default_value = SHAPE_ALPHA - 1e-6
    clear = tree.nodes.new("ShaderNodeBsdfTransparent")
    solid = tree.nodes.new("ShaderNodeBsdfDiffuse")
    mix = tree.nodes.new("ShaderNodeMixShader")
    tree.links.new(picture.outputs["Alpha"], cut.inputs[0])
    tree.links.new(cut.outputs[0], mix.inputs[0])
    tree.links.new(clear.outputs[0], mix.inputs[1])
    tree.links.new(solid.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], out.inputs["Surface"])
    mat.surface_render_method = "DITHERED"
    mat.use_transparent_shadow = True
    mat.use_backface_culling = False
    mat.use_backface_culling_shadow = False
    return mat, picture


def twist_share(v, contact_v, top_v):
    """How much of the turn a row of his picture takes: none at his contact and below it, all of it at the top of
    his outline and above it, in a straight line between. `v` is a share of the picture's height from its top."""
    span = contact_v - top_v
    if span <= 1e-9:
        return 1.0 if v < contact_v else 0.0
    return max(0.0, min(1.0, (contact_v - v) / span))


def build_caster(card, heading, pivot_u, contact_v, top_v, collection):
    """A copy of his card, the same size, whose rows turn toward `heading` about the upright line through his pivot
    (the point of the card `pivot_u` across its picture): the row of his contact keeps the card's own heading, so
    his base stays on his card's own line along its whole width, and the turn grows in a straight line with height
    to all of it at the top of his outline. Returns the caster, its picture node, the corners of the fully turned
    card and the pivot in the world."""
    x, y, z, card_heading = card["track"][0]
    width, height = card["picture"]
    anchor = tuple(float(v) for v in card.get("anchor") or (0.5, 1.0))
    standing = GG.card_corners((x, y, z), card_heading, card["card"]["height"], width / height, anchor)
    pivot = standing["point"](pivot_u, anchor[1])
    geometry = GG.card_corners(pivot, heading, card["card"]["height"], width / height, (pivot_u, anchor[1]))
    turn = signed_turn(card_heading, heading)
    points, faces, uvs = [], [], []
    for i in range(CASTER_ROWS + 1):
        v = i / CASTER_ROWS
        row = GG.card_corners(pivot, card_heading + turn * twist_share(v, contact_v, top_v), card["card"]["height"], width / height, (pivot_u, anchor[1]))
        points.append(tuple(row["point"](0.0, v)))
        points.append(tuple(row["point"](1.0, v)))
    for i in range(CASTER_ROWS):
        upper, lower = i / CASTER_ROWS, (i + 1) / CASTER_ROWS
        faces.append((2 * i + 2, 2 * i + 3, 2 * i + 1, 2 * i))          # bottom left, bottom right, top right, top left
        uvs.extend(((0.0, 1.0 - lower), (1.0, 1.0 - lower), (1.0, 1.0 - upper), (0.0, 1.0 - upper)))
    mesh = bpy.data.meshes.new("mask_in_caster")
    mesh.from_pydata(points, [], faces)
    mesh.update()
    uv = mesh.uv_layers.new(name="UVMap")
    for i, corner in enumerate(uvs):
        uv.data[i].uv = corner
    material, node = caster_material()
    mesh.materials.append(material)
    obj = bpy.data.objects.new("mask_in_caster", mesh)
    obj.visible_camera = False
    obj.visible_shadow = True
    collection.objects.link(obj)
    return obj, node, geometry, pivot


def run(args):
    started = time.time()
    guide = SG.read_json(args.guide, "the guide")
    folders = SG.read_json(args.cards, "the list of take folders")
    if not isinstance(folders, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in folders.items()):
        raise ValueError("the list of take folders is not a record of name to folder")
    if not (isinstance(args.soft, float) and math.isfinite(args.soft) and 0.0 <= args.soft <= SOFT_MOST):
        raise ValueError(f"--soft must be a number of degrees from 0 to {SOFT_MOST:g}")
    if not 1 <= args.samples <= 64:
        raise ValueError("--samples must be between 1 and 64")
    elevation, azimuth = the_sun(args.sun_elevation, args.sun_azimuth)
    frames, _count = GG.check_guide(guide)
    width, height = GG.size_of(guide)
    track = GG.camera_track(guide)
    cards = [p for p in guide.get("people") or [] if p.get("kind") == "take_card"]
    if len(cards) != 1:
        raise ValueError(f"a mask-in lays one take card over a plate, and this guide has {len(cards)}")
    person = cards[0]
    os.makedirs(args.out, exist_ok=True)

    say(0.01, "the sun, one ground plane and his caster: the guide's set is not built for his shadow")
    S.clear_scene()
    dark_world()
    scene = bpy.context.scene
    to_sun = S.sun_direction({"elevation": elevation, "azimuth": azimuth})
    lamp = bpy.data.lights.new("Shadow pass sun", "SUN")
    lamp.energy = SUN_STRENGTH
    lamp.angle = math.radians(args.soft)
    lamp.use_shadow = True
    sun = bpy.data.objects.new("Shadow pass sun", lamp)
    sun.rotation_euler = to_sun.to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(sun)

    hidden = SG.new_collection("Mask-in card, not drawn")
    card = SG.build_card(person, GG.person_track(person, frames), folders.get(person["name"]), frames, hidden)
    card["anchor"] = person.get("anchor")
    card["object"].hide_render = True
    turned, turn = caster_heading(to_sun, card["track"][0][3])
    say(0.05, "measuring his base: the middle of the lowest band of his matte and its lowest solid row")
    base = base_of(take_alphas(card))
    if base is None:
        raise ValueError("his matte has no solid pixel on the take frames this shot shows, so his shadow has no shape to cast")
    pivot_u, contact_v, top_v = base
    caster_collection = SG.new_collection("Mask-in shadow caster")
    caster, caster_node, caster_geometry, pivot = build_caster(card, turned, pivot_u, contact_v, top_v, caster_collection)
    x, y, z, card_heading = card["track"][0]
    anchor = tuple(float(v) for v in card.get("anchor") or (0.5, 1.0))
    standing = GG.card_corners((x, y, z), card_heading, card["card"]["height"], card["picture"][0] / card["picture"][1], anchor)
    ground_z = float(standing["point"](pivot_u, contact_v)[2])
    reach, low_sun = ground_reach(standing["height"], standing["width"], elevation)
    build_ground(pivot, ground_z, reach, SG.new_collection("Mask-in shadow ground"))

    furthest = max(math.dist(row["at"], (pivot[0], pivot[1], ground_z)) for row in track)
    camera = make_camera(max(1000.0, 2.0 * (furthest + reach)))
    scene.frame_start, scene.frame_end = 1, frames
    scene.render.fps = GG.FPS
    scene.render.use_motion_blur = False
    camera.data.dof.use_dof = False
    engine, _look = S.render_setup(args.samples, None)
    scene.eevee.shadow_ray_count = SHADOW_RAYS
    scene.render.resolution_x, scene.render.resolution_y = width, height
    view = scene.view_settings
    view.view_transform, view.look, view.exposure, view.gamma = "Raw", "None", 0.0, 1.0
    scene.render.film_transparent = False
    settings = scene.render.image_settings
    settings.file_format = "OPEN_EXR"
    settings.color_mode = "RGB"
    settings.color_depth = "16"
    bpy.context.view_layer.update()
    built = time.time() - started

    lit_with_file, lit_without_file = os.path.join(args.out, "tmp_with.exr"), os.path.join(args.out, "tmp_without.exr")
    render_started = time.time()
    for n in range(1, frames + 1):
        scene.frame_set(n)
        SG.set_camera(camera, track[n - 1])
        SG.show_take(card, n)
        caster_node.image = card["image"]
        bpy.context.view_layer.update()
        if not args.no_render:
            caster.hide_render = False
            scene.render.filepath = lit_with_file
            bpy.ops.render.render(write_still=True)
            caster.hide_render = True
            scene.render.filepath = lit_without_file
            bpy.ops.render.render(write_still=True)
            factor = shadow_factor(read_light(lit_with_file), read_light(lit_without_file))
            if factor.shape != (height, width):
                raise ValueError(f"the shadow pass came back {factor.shape[1]} by {factor.shape[0]} and not {width} by {height}")
            write_grey16(os.path.join(args.out, FRAME_PATTERN % n), factor)
        say(0.06 + 0.93 * n / frames, f"his shadow, frame {n} of {frames}")
    render_seconds = time.time() - render_started
    for path in (lit_with_file, lit_without_file):
        if os.path.exists(path):
            os.remove(path)

    report = {
        "version": REPORT_VERSION,
        "pass": "shadow",
        "rendered": not args.no_render,
        "frames": frames,
        "width": width,
        "height": height,
        "samples": args.samples,
        "shadow_rays": SHADOW_RAYS,
        "smoothing": "none: the factor is written as rendered, not blurred",
        "engine": engine,
        "blender": bpy.app.version_string,
        "sun": {"elevation": elevation, "azimuth": azimuth, "direction": SG.round_list(to_sun, 6), "soft_degrees": args.soft,
                "from": "the guide's built set: its plan's sky.sun (elevation and azimuth), the sun the set itself is lit by"},
        "ground": {"what": GROUND_WORDS, "z": round(ground_z, 4), "how": CONTACT_WORDS, "contact_share_down": round(contact_v, 4),
                   "reach": round(reach, 3), "low_sun": low_sun,
                   **({"low_sun_words": f"the sun is lower than {LOW_SUN:g} degrees: the ground plane is sized for a {LOW_SUN:g} degree sun, so the far end of his shadow can end where the plane ends"} if low_sun else {})},
        "set_in_pass": False,
        "caster": {"what": CASTER_WORDS, "at": SG.round_list((x, y, z)), "card_heading": round(float(card_heading), 4), "turned_to": round(float(turned), 4),
                   "turn_degrees": round(float(turn), 4),
                   "pivot": {"what": PIVOT_WORDS, "share_across": round(float(pivot_u), 4), "at": SG.round_list(pivot)},
                   "shape": f"the take's matte, alpha {SHAPE_ALPHA:g} and up solid, the take frame the card pass shows on each guide frame",
                   "corners": [SG.round_list(c) for c in caster_geometry["corners"]], "seen_by_camera": False,
                   "twist": {"what": TWIST_WORDS, "none_at_share_down": round(float(contact_v), 4), "all_at_share_down": round(float(top_v), 4), "rows": CASTER_ROWS}},
        "factor": FACTOR_WORDS,
        "clip": {"dir": ".", "pattern": FRAME_PATTERN, "start": 1, "frames": frames if not args.no_render else 0, "channels": "grey, 16 bits"},
        "limits": LIMITS,
        "timings": {"build": round(built, 1), "render": round(render_seconds, 1), "a_frame": round(render_seconds / frames, 3), "seconds": round(time.time() - started, 1)},
    }
    with open(os.path.join(args.out, "shadow.json"), "w") as fh:
        json.dump(report, fh, separators=(",", ":"))
        fh.write("\n")
    say(1.0, "his shadow is rendered")
    print(json.dumps({"ok": True, "report": "shadow.json", "clip": report["clip"]}), flush=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="mask_in_shadow.py")
    parser.add_argument("--guide", required=True)
    parser.add_argument("--cards", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--sun-elevation", type=float, default=None)
    parser.add_argument("--sun-azimuth", type=float, default=None)
    parser.add_argument("--soft", type=float, required=True)
    parser.add_argument("--samples", type=int, default=SAMPLES)
    parser.add_argument("--no-render", action="store_true")
    args = parser.parse_args(argv)
    try:
        run(args)
    except ValueError as e:
        print(f"He was not masked in: {e}. Queue the mask-in again when that is put right.", file=sys.stderr, flush=True)
        sys.exit(1)
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        print(f"He was not masked in: Blender stopped on {type(e).__name__} ({str(e)[:200]}) in the shadow pass. Read the worker's log on the Studio, then queue the mask-in again.", file=sys.stderr, flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
