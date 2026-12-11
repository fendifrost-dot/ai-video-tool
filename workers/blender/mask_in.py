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
    track = GG.camera_track(guide)
    os.makedirs(args.out, exist_ok=True)

    S.say(0.01, "putting the take card in an empty scene")
    S.clear_scene()
    scene = bpy.context.scene
    cards_collection = SG.new_collection("Mask-in card")
    card = SG.build_card(person, GG.person_track(person, frames), folders.get(person["name"]), frames, cards_collection)
    cards_collection.hide_render = True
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
    held, quads, heads, scales, angles, faces = [], [], [], [], [], []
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
        if not args.no_render:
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
