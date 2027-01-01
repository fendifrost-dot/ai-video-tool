"""His take card alone, through a shot guide's camera (method "mask-in"; README.md, "Mask him in over a plate").

Run by the worker and by nothing else:

  blender -b --factory-startup -P mask_in.py -- --guide guide.json --cards cards.json --out <job folder>/card
          [--samples 16] [--no-render]

This is the first half of a mask-in. A mask-in lays the performer's real take over a plate (a video of the
place, made elsewhere from the same camera move without him) through a saved shot guide's camera. This
script renders the take card and nothing else: no set is built, no stand-in is drawn, the film is clear.
The second half (mask_in_comp.py, no Blender) lays these frames over the plate.

What it is: his take on ONE FLAT CARD. It reads only while the camera stays near the card's front. It is
not a 3D figure, and nothing here is called one.

What it does, in order:

  1. checks the guide (guide_geometry.check_guide) and that it has exactly one take card;
  2. empties the scene and puts in that card, the way shot_guide.py draws it (the same functions): the
     take's own pixels as emission under the Standard view, the take's matte as the card's alpha, no
     light, no shading, no depth of field, no motion blur;
  3. on every frame, sets the camera where the guide's keys put it, shows the take frame the guide gives
     for that frame, and renders the card over a clear film as a 16-bit RGBA picture, f_####.png;
  4. writes card.json: the camera as the scene held it on every frame, the take frame shown, the card's
     four corners in the frame in pixels, the head's box in pixels, how many pixels of this frame one
     pixel of the take covers, the angle the camera sees the card from and the face's width in pixels.

Nothing of the set stands in front of the card here: a guide's set is not drawn. Where the plate has
something in front of where he sits, this job lays him over it; README.md says so.

--cards is the record the worker wrote: the card's name to the folder of this job the worker decoded its
frames into (f_####.png, straight RGBA, each named for its take frame). --no-render checks, builds and
reports with no picture, for tests. Everything a frame number means is at 24 frames a second, counted
from 1.
"""
import argparse
import json
import os
import sys
import time
import traceback

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import guide_geometry as GG  # noqa: E402
import set_build as S  # noqa: E402
import shot_guide as SG  # noqa: E402

REPORT_VERSION = 1
FRAME_PATTERN = "f_%04d.png"
LIMIT = "one flat view of the take: it reads only while the camera stays near the card's front"
# HOW HIS TAKE IS RESAMPLED ONTO THE FRAME. A card pass draws his take through a camera, so his pixels are
# resampled once here, before anything is laid. These settings are this job's own; a shot guide's card keeps
# its look (shot_guide.py). They were chosen by measurement on synthetic stripes (80 and 180, 1, 2 and 4 take
# pixels wide; RMS contrast kept; 10 Dec 2026, Blender 5.3, EEVEE, 16 samples), and mask_in_test.py holds
# CARD_RESAMPLE_MEASURED to what a render gives:
#
#   - the picture node reads "Linear". "Cubic" was tried and is worse: Blender's cubic is a smoothing
#     B-spline, and at 1:1 with the card's pixels on the frame's it kept 30% of 1 px stripes where Linear kept
#     99.6%. "Closest" is never used;
#   - the render's reconstruction filter (render.filter_size, in pixels of the frame) is FILTER_NARROW where
#     one pixel of his take covers one pixel of the frame or more: nothing is being shrunk there, so nothing can
#     alias, and the default 1.5 px filter kept only 30% of 1 px stripes and 62% of 2 px stripes at 1:1;
#   - where his take is shown SMALLER than it is, a narrow filter lets through detail the frame cannot show, as
#     moire (at 0.75 it kept 51% of stripes too fine to show; at 0.37, 59%). There the filter widens to the
#     guide's own FILTER_WIDE (which let through 11%), by a straight ramp from 1:1 down to FILTER_WIDE_AT, so
#     a move that crosses 1:1 has no step in sharpness.
CARD_INTERPOLATION = "Linear"
FILTER_NARROW = 0.01          # one sample at the pixel's middle
FILTER_WIDE = 1.5             # Blender's own default, and what a shot guide renders with
FILTER_WIDE_AT = 0.75         # shown px per take px at or under which the filter is FILTER_WIDE
# What a render kept, as shares of the stripes' RMS contrast. "on" is the card's pixels falling on the frame's;
# "half_off" is the card half a frame pixel to the side. mask_in_test.py renders these and holds them here.
CARD_RESAMPLE_MEASURED = {
    "how": "RMS contrast kept of stripes of 80 and 180, 1, 2 and 4 take pixels wide, on a synthetic take (mask_in_test.py); 1 is all of it",
    "at_1_to_1": {"on_the_grid": {"1px": 0.99, "2px": 0.99, "4px": 0.99}, "half_a_pixel_off": {"1px": 0.0, "2px": 0.71, "4px": 0.87}},
    "at_0.5": {"on_the_grid": {"2px": 0.38, "4px": 0.66}, "half_a_pixel_off": {"2px": 0.0, "4px": 0.65}},
    "means": "at 1:1 his take's pixels come through as they are only where the card's pixels fall on the frame's. Half a pixel off, two neighbours are averaged: detail 1 pixel wide is lost, 2 pixels wide keeps 71%. Shown smaller than it is, his take is averaged down to the frame."
}


def filter_size_for(scale):
    """The render's reconstruction filter, in pixels of the frame, for a frame where one pixel of his take
    covers `scale` pixels of the frame. None (the card is not in front of the camera) is FILTER_WIDE."""
    if scale is None or scale <= FILTER_WIDE_AT:
        return FILTER_WIDE
    if scale >= 1.0:
        return FILTER_NARROW
    return round(FILTER_NARROW + (FILTER_WIDE - FILTER_NARROW) * (1.0 - scale) / (1.0 - FILTER_WIDE_AT), 4)


def the_card(guide):
    """The one take card a mask-in lays over the plate. None, or more than one, stops it."""
    cards = [p for p in guide.get("people") or [] if p.get("kind") == "take_card"]
    if len(cards) != 1:
        raise ValueError(f"a mask-in lays one take card over a plate, and this guide has {len(cards)}")
    return cards[0]


def pixels_of(points, seen, focal_px, width, height):
    """Points of the world as [column, row] in the frame, or None when one of them is not in front of the camera."""
    out = []
    for point in points:
        col, row, _depth = GG.project(point, seen["at"], seen["rotation"], focal_px, width, height)
        if col is None:
            return None
        out.append([round(col, 2), round(row, 2)])
    return out


def run(args):
    started = time.time()
    guide = SG.read_json(args.guide, "the guide")
    folders = SG.read_json(args.cards, "the list of take folders")
    if not isinstance(folders, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in folders.items()):
        raise ValueError("the list of take folders is not a record of name to folder")
    frames, _count = GG.check_guide(guide)
    width, height = GG.size_of(guide)
    if not 1 <= args.samples <= 64:
        raise ValueError("--samples must be between 1 and 64")
    person = the_card(guide)
    # a card that names a mark takes its place and facing from the set plan the claim handed, when it handed one
    plan = args.plan if getattr(args, "plan", None) else None
    if person.get("mark") and plan:
        guide = SG.resolve_marks(guide, SG.read_json(plan, "the set plan") if isinstance(plan, str) else plan)
        person = the_card(guide)
    elif person.get("mark") and person.get("at") is None:
        raise ValueError(f'{person.get("name")}: it names mark "{person["mark"]}" and the mask-in was handed no set plan to read it from')
    track = GG.camera_track(guide)
    os.makedirs(args.out, exist_ok=True)

    S.say(0.01, "putting the take card in an empty scene")
    S.clear_scene()
    scene = bpy.context.scene
    cards_collection = SG.new_collection("Mask-in card")
    card = SG.build_card(person, GG.person_track(person, frames), folders.get(person["name"]), frames, cards_collection)
    cards_collection.hide_render = True
    card["node"].interpolation = CARD_INTERPOLATION
    # the far plane only has to reach the card: nothing else is in this scene
    camera = SG.make_camera({"ground": {"radius": 400.0}})
    scene.frame_start, scene.frame_end = 1, frames
    scene.render.fps = GG.FPS
    scene.render.use_motion_blur = False
    camera.data.dof.use_dof = False
    engine, _look = S.render_setup(args.samples, None)
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.image_settings.color_depth = "16"
    system = bpy.context.preferences.system
    if hasattr(system, "anisotropic_filter"):
        try:
            system.anisotropic_filter = "FILTER_16"
        except TypeError:
            pass
    bpy.context.view_layer.update()

    focal_px = [GG.focal_pixels(row["focal"], height) for row in track]
    geometry = card["card"]
    take_height = card["picture"][1]
    held, quads, heads, scales, angles, faces, filters = [], [], [], [], [], [], []
    source = None
    render_started = time.time()
    for n in range(1, frames + 1):
        scene.frame_set(n)
        SG.set_camera(camera, track[n - 1])
        bpy.context.view_layer.update()
        seen = SG.camera_as_held(camera)
        held.append(seen)
        outline = SG.show_take(card, n)
        quads.append(pixels_of(geometry["corners"], seen, focal_px[n - 1], width, height))
        _col, _row, depth = GG.project(geometry["centre"], seen["at"], seen["rotation"], focal_px[n - 1], width, height)
        # one pixel of the take, down the card at its middle, in pixels of this frame
        scales.append(None if depth <= 1e-9 else round(focal_px[n - 1] / depth * geometry["height"] / take_height, 5))
        angles.append(round(GG.card_angle(seen["at"], geometry), 3))
        head, face = None, None
        if outline is not None and outline["head"] is not None:
            box = outline["head"]
            corners = [geometry["point"](u, v) for u, v in ((box["u0"], box["v0"]), (box["u1"], box["v0"]), (box["u1"], box["v1"]), (box["u0"], box["v1"]))]
            spots = pixels_of(corners, seen, focal_px[n - 1], width, height)
            if spots is not None:
                head = [min(p[0] for p in spots), min(p[1] for p in spots), max(p[0] for p in spots), max(p[1] for p in spots)]
            share, source = GG.face_share(box, card["stated_face"])
            face = GG.face_width_px(geometry, box, share, seen["at"], seen["rotation"], focal_px[n - 1], width, height)
        heads.append(head)
        faces.append(None if face is None else round(face, 2))
        filters.append(filter_size_for(scales[-1]))
        if not args.no_render:
            scene.render.filter_size = filters[-1]
            SG.card_pass(scene, [], cards_collection, os.path.join(args.out, FRAME_PATTERN % n), args.samples)
        S.say(0.02 + 0.97 * n / frames, f"his card, frame {n} of {frames}")
    render_seconds = time.time() - render_started

    held_take = [n + 1 for n in range(frames) if n >= card["count"]]
    shake = guide["camera"].get("shake")
    others = [str(p.get("name", ""))[:40] for p in guide.get("people") or [] if p is not person]
    x, y, z, heading = card["track"][0]
    report = {
        "version": REPORT_VERSION,
        "pass": "card",
        "guide_name": str(guide.get("name", ""))[:80],
        "rendered": not args.no_render,
        "frames": frames,
        "fps": GG.FPS,
        "width": width,
        "height": height,
        "samples": args.samples,
        "engine": engine,
        "blender": bpy.app.version_string,
        # read back from the scene, not repeated from this script
        "scene": {"motion_blur": bool(scene.render.use_motion_blur), "depth_of_field": bool(camera.data.dof.use_dof), "fps": scene.render.fps,
                  "objects": sorted(obj.name for obj in bpy.data.objects), "depth_bits": int(scene.render.image_settings.color_depth)},
        "camera": {
            "interpolation": guide["camera"].get("interpolation", "linear"),
            "sensor": GG.SENSOR,
            "at": [SG.round_list(seen["at"]) for seen in held],
            "aim": [SG.round_list(seen["aim"], 6) for seen in held],
            "focal": [round(seen["focal"], 4) for seen in held],
            "shake": None if not shake else {"amplitude": float(shake["amplitude"]), "seed": int(shake.get("seed", 0))},
        },
        "person": {
            "name": person["name"],
            "kind": "take_card",
            "limit": LIMIT,
            "at": SG.round_list((x, y, z)),
            "heading": round(heading, 4),
            "take": {"start_frame": card["start"], "count": card["count"], "frames": card["take_frames"], "held_frames": SG.ranges_of(held_take),
                     "picture": {"width": card["picture"][0], "height": card["picture"][1]}, "pattern": SG.TAKE_PATTERN},
            "card": {"width": round(geometry["width"], 5), "height": round(geometry["height"], 5), "corners": [SG.round_list(c) for c in geometry["corners"]],
                     "faces": SG.round_list(geometry["normal"], 6), "centre": SG.round_list(geometry["centre"]), "lit": False,
                     "drawn": "emission under the Standard view, over a clear film"},
            # bottom left, bottom right, top right, top left, as [column, row]; a corner may lie outside the frame
            "quad_px": quads,
            "head_px": heads,
            "take_px_scale": scales,
            "angle": {"degrees": angles, "warn_past": GG.CARD_WARN_DEGREES},
            "face": {"px": faces, "from": source},
        },
        # how his take was resampled onto the frame: read back from the scene where the scene holds it
        "card_resample": {
            "what": "his take is sized and positioned to follow the camera, so its pixels are resampled once, here. The frame is the guide's size and no larger.",
            "interpolation": card["node"].interpolation,
            "mipmaps": "Blender's own, with anisotropic filtering at 16",
            "filter_px": filters,
            "filter_px_least": min(filters),
            "filter_px_most": max(filters),
            "filter_rule": f"{FILTER_NARROW:g} px where one pixel of his take covers one pixel of the frame or more; widening in a straight line to {FILTER_WIDE:g} px at {FILTER_WIDE_AT:g} and under, where a narrow filter would let moire through",
            "output": f"the frame is {width} by {height}, the guide's size: his take is never shown with more pixels than that",
            "measured": CARD_RESAMPLE_MEASURED,
        },
        # the other people of the guide: a mask-in draws none of them
        "left_out": others,
        "clip": {"dir": ".", "pattern": FRAME_PATTERN, "start": 1, "frames": frames if not args.no_render else 0, "channels": "RGBA, straight alpha"},
        "timings": {"render": round(render_seconds, 1), "a_frame": round(render_seconds / frames, 3), "seconds": round(time.time() - started, 1)},
    }
    with open(os.path.join(args.out, "card.json"), "w") as fh:
        json.dump(report, fh, separators=(",", ":"))
        fh.write("\n")
    S.say(1.0, "his card is rendered")
    print(json.dumps({"ok": True, "report": "card.json", "clip": report["clip"]}), flush=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="mask_in.py")
    parser.add_argument("--guide", required=True)
    parser.add_argument("--cards", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--samples", type=int, default=16)
    parser.add_argument("--no-render", action="store_true")
    args = parser.parse_args(argv)
    try:
        run(args)
    except ValueError as e:
        print(f"He was not masked in: {e}. Change the guide, save it and queue the mask-in again.", file=sys.stderr, flush=True)
        sys.exit(1)
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        print(f"He was not masked in: Blender stopped on {type(e).__name__} ({str(e)[:200]}). Read the worker's log on the Studio, then queue the mask-in again.", file=sys.stderr, flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
