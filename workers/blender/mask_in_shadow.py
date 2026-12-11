"""His shadow, as a factor, through a shot guide's camera (method "mask-in", the shadow pass; README.md, "Mask him in over a plate").

Run by the worker and by nothing else, and only when a mask-in's finish asks for a shadow (shadow over 0):

  blender -b --factory-startup -P mask_in_shadow.py -- --plan plan.json --guide guide.json --cards cards.json
          --out <job folder>/shadow --soft <degrees> [--samples 32] [--no-render]

What it makes: on every guide frame one single-channel picture, f_####.png (16-bit grey, the guide's size),
the SHADOW FACTOR: 1 where nothing of him stands between the sun and the surface the camera sees, lower where
he does. Nothing of the set's picture is written: the composite (mask_in_comp.py) uses this factor and nothing
else, and multiplies the PLATE by it (never his pixels).

How it is made, in order:

  1. the set is built from its plan the way a shot guide builds it (set_build.build_set, every texture left
     out), then every material of the set is made one plain white diffuse surface: no texture, no colour, no
     emission. The plan's sky is put out (black) and its lamps taken away. The one light is a sun lamp
     standing where the plan's own sun stands (sky.sun.elevation and sky.sun.azimuth, set_build.sun_direction),
     its angular width --soft degrees. If the plan has no sun this pass stops, in words: no direction is made up;
  2. every object of the set RECEIVES light and shadow and CASTS NONE (its shadow visibility is off): only his
     caster casts. So a post or a wall of the set does not cut a hole in his shadow, which a generated plate
     would not have, and every surface that faces the sun is lit;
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
     when the camera moves): the set lit by the sun WITH the caster, and WITHOUT it. The factor is not blurred. The factor is the first over the
     second, clamped to 0..1, and 1 where the second has no light: the sky, and a surface turned away from the
     sun (no sun there, so no shadow to add). The set's own shading does not print onto the plate: only what
     his outline takes away is in the factor. Every surface of the set receives (the ground, the floors, a
     step, a wall), because his shadow falls on whatever the guide's set has there.

Limits, said in shadow.json and carried into the report: LIMITS below (where it falls, the caster, the plate's
own light, what receives it, what does not cast onto him, a test).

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

REPORT_VERSION = 1
FRAME_PATTERN = "f_%04d.png"
SOFT_MOST = 12.0              # degrees: the widest sun this pass takes (maskIn.mjs MASK_IN_BOUNDS.shadow_soft)
WHITE = 0.8                   # the one diffuse colour every surface of the set is drawn with
SUN_STRENGTH = 1.0            # the one sun, in Blender's units: the factor is a ratio, so this only has to stay under white
DARK = 1e-4                   # under this much light without the caster, a pixel takes no shadow: factor 1 (sky, a face turned from the sun)
SHAPE_ALPHA = 0.5             # the matte counts as his shape from this alpha up
SAMPLES = 32                  # EEVEE samples a render: measured, the soft edge's pixel noise at a 4 degree sun is 0.003 (mean) here against 0.035 at 8
SHADOW_RAYS = 4               # EEVEE shadow rays a sample (Blender's default is 1): with SAMPLES, what made the soft edge smooth
PIVOT_BAND = 0.05             # the lowest share of his matte's height whose horizontal middle is the pivot of the turn
PIVOT_FRAMES = 24             # the most take frames the pivot is measured on (evenly through the shot), median taken
CASTER_WORDS = "his front outline turned to face the sun: an approximation of his shape from the sun's side, not his true side outline"
RECEIVER_WORDS = ("every surface of the guide's plain set as its plan builds it (not the plate's floor), drawn one plain white and lit by the plan's sun alone. "
                  "The set's surfaces receive his shadow and cast none of their own: his shadow is whole where a post or a wall of the set would have shaded the ground, "
                  "and a surface turned away from the sun takes none. The guide's stand-in people are not in this pass: they cast nothing and receive nothing")
PIVOT_WORDS = (f"the upright line through the horizontal middle of the lowest {PIVOT_BAND * 100:g}% of his matte's height, the median over the take frames the shot shows, "
               "taken once for the shot: his contact point stays where it is")
FACTOR_WORDS = ("lit with the caster over lit without it, clamped to 0..1, and 1 where there is no light to take away (the sky, a surface turned away from the sun). "
                "The set's surfaces cast nothing, so neither the set's shading nor shadows of its own are in it")
# The same six sentences as maskIn.mjs MASK_IN_SHADOW_LIMITS and mask_in_comp.py SHADOW_LIMITS (maskIn.test.ts holds them together).
LIMITS = [
    "it falls where the guide's set is, not on the plate's own floor. The plate is a generated picture that followed the guide's camera only approximately, so the shadow can sit slightly off the plate's floor, and it does not bend over anything the plate drew that the guide's set does not have.",
    "the caster is " + CASTER_WORDS + ", turned at most 90 degrees so that his left stays his left.",
    "the plate's own light is whatever the generator drew and can disagree with the set plan's sun, so his shadow can point another way than the plate's own shadows: look at it.",
    "it is received by every surface of the guide's plain set, and those surfaces cast no shadows of their own: his shadow is whole where a post or a wall of the set would have shaded the ground, and a surface turned away from the sun takes none. So under a roof or inside a hall, where the plan's sun does not reach, his shadow is still drawn: leave the shadow off for a shot there. The guide's stand-in people cast nothing and receive nothing.",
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


def the_sun(plan):
    """The plan's own sun: (elevation, azimuth) in degrees. A plan with none stops the pass in words."""
    sun = (plan.get("sky") or {}).get("sun") if isinstance(plan.get("sky"), dict) else None
    if not isinstance(sun, dict) or not all(isinstance(sun.get(k), (int, float)) and not isinstance(sun.get(k), bool) for k in ("elevation", "azimuth")):
        raise ValueError("the set's plan gives no sun (sky.sun with an elevation and an azimuth), so there is no direction to cast his shadow from. Give the plan its sun, or queue the mask-in with shadow 0")
    return float(sun["elevation"]), float(sun["azimuth"])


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


def pivot_share(alphas):
    """The pivot of the turn, as a share of the picture's width from its left: for each matte (top row first),
    the median column of its solid pixels in the lowest PIVOT_BAND of its solid rows; then the median of those.
    None when no matte has a solid pixel."""
    import numpy as np

    middles = []
    for alpha in alphas:
        solid = np.asarray(alpha) >= SHAPE_ALPHA
        rows = np.flatnonzero(solid.any(axis=1))
        if rows.size == 0:
            continue
        top, bottom = int(rows[0]), int(rows[-1])
        band = max(1, int(round(PIVOT_BAND * (bottom - top + 1))))
        _ys, xs = np.nonzero(solid[bottom - band + 1: bottom + 1])
        middles.append((float(np.median(xs)) + 0.5) / solid.shape[1])
    return float(np.median(middles)) if middles else None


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


def receive_only():
    """Every object of the set receives light and shadow and casts none: only his caster, added after, casts."""
    for obj in bpy.data.objects:
        if obj.type in ("MESH", "CURVE", "SURFACE", "META", "FONT", "CURVES", "POINTCLOUD", "VOLUME"):
            obj.visible_shadow = False


def white_set():
    """Every material of the set made one plain white diffuse surface, the sky put out and its lamps taken away."""
    for mat in list(bpy.data.materials):
        mat.use_nodes = True
        tree = mat.node_tree
        tree.nodes.clear()
        out = tree.nodes.new("ShaderNodeOutputMaterial")
        bsdf = tree.nodes.new("ShaderNodeBsdfDiffuse")
        bsdf.inputs["Color"].default_value = (WHITE, WHITE, WHITE, 1.0)
        tree.links.new(bsdf.outputs[0], out.inputs["Surface"])
        mat.diffuse_color = (WHITE, WHITE, WHITE, 1.0)
        mat.surface_render_method = "DITHERED"
    for obj in [o for o in bpy.data.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(obj, do_unlink=True)
    world = bpy.data.worlds.new("Shadow pass dark")
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background") or world.node_tree.nodes.new("ShaderNodeBackground")
    background.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
    background.inputs["Strength"].default_value = 0.0
    bpy.context.scene.world = world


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


def build_caster(card, heading, pivot_u, collection):
    """A copy of his card, the same size, turned to `heading` about the upright line through his pivot: the point
    of the card `pivot_u` across its picture at the card's own anchor height. Returns the caster, its picture node,
    its corners and the pivot in the world."""
    x, y, z, card_heading = card["track"][0]
    width, height = card["picture"]
    anchor = tuple(float(v) for v in card.get("anchor") or (0.5, 1.0))
    standing = GG.card_corners((x, y, z), card_heading, card["card"]["height"], width / height, anchor)
    pivot = standing["point"](pivot_u, anchor[1])
    geometry = GG.card_corners(pivot, heading, card["card"]["height"], width / height, (pivot_u, anchor[1]))
    mesh = bpy.data.meshes.new("mask_in_caster")
    mesh.from_pydata([tuple(c) for c in geometry["corners"]], [], [(0, 1, 2, 3)])
    mesh.update()
    uv = mesh.uv_layers.new(name="UVMap")
    for i, corner in enumerate(((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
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
    plan = SG.read_json(args.plan, "the plan")
    guide = SG.read_json(args.guide, "the guide")
    folders = SG.read_json(args.cards, "the list of take folders")
    if not isinstance(folders, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in folders.items()):
        raise ValueError("the list of take folders is not a record of name to folder")
    if not (isinstance(args.soft, float) and math.isfinite(args.soft) and 0.0 <= args.soft <= SOFT_MOST):
        raise ValueError(f"--soft must be a number of degrees from 0 to {SOFT_MOST:g}")
    if not 1 <= args.samples <= 64:
        raise ValueError("--samples must be between 1 and 64")
    elevation, azimuth = the_sun(plan)
    S.check_whole_plan(plan)
    frames, _count = GG.check_guide(guide)
    width, height = GG.size_of(guide)
    track = GG.camera_track(guide)
    cards = [p for p in guide.get("people") or [] if p.get("kind") == "take_card"]
    if len(cards) != 1:
        raise ValueError(f"a mask-in lays one take card over a plate, and this guide has {len(cards)}")
    person = cards[0]
    os.makedirs(args.out, exist_ok=True)

    say(0.01, "building the guide's set, every surface plain white, for his shadow")
    drawn, _left_out = SG.flat_plan(plan)
    S.build_set(drawn, S.Pictures({}), args.out, lambda share, words: say(0.01 + 0.1 * share, words))
    white_set()
    receive_only()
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
    say(0.11, "measuring his pivot: the middle of the lowest band of his matte")
    pivot_u = pivot_share(take_alphas(card))
    if pivot_u is None:
        raise ValueError("his matte has no solid pixel on the take frames this shot shows, so his shadow has no shape to cast")
    caster_collection = SG.new_collection("Mask-in shadow caster")
    caster, caster_node, caster_geometry, pivot = build_caster(card, turned, pivot_u, caster_collection)

    camera = SG.make_camera(plan)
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
        say(0.12 + 0.87 * n / frames, f"his shadow, frame {n} of {frames}")
    render_seconds = time.time() - render_started
    for path in (lit_with_file, lit_without_file):
        if os.path.exists(path):
            os.remove(path)

    x, y, z, heading = card["track"][0]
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
        "receiver": RECEIVER_WORDS,
        "set_casts": False,
        "caster": {"what": CASTER_WORDS, "at": SG.round_list((x, y, z)), "card_heading": round(float(heading), 4), "turned_to": round(float(turned), 4),
                   "turn_degrees": round(float(turn), 4),
                   "pivot": {"what": PIVOT_WORDS, "share_across": round(float(pivot_u), 4), "at": SG.round_list(pivot)},
                   "shape": f"the take's matte, alpha {SHAPE_ALPHA:g} and up solid, the take frame the card pass shows on each guide frame",
                   "corners": [SG.round_list(c) for c in caster_geometry["corners"]], "seen_by_camera": False},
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
    parser.add_argument("--plan", required=True)
    parser.add_argument("--guide", required=True)
    parser.add_argument("--cards", required=True)
    parser.add_argument("--out", required=True)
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
