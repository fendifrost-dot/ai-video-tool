"""His take card laid over the plate, the proof printed, his outline finished (method "mask-in", second half).

Run by the worker and by nothing else, with the worker's Python (numpy, OpenCV), after mask_in.py:

  python -I mask_in_comp.py --card <card pass> --plate <plate frames> --conform conform.json
         --settings '<json>' --out <job folder> [--inputs inputs.json] [--ffmpeg ffmpeg]

  --card     mask_in.py's folder: f_####.png (16-bit RGBA, straight alpha, one a guide frame) and card.json
  --plate    the plate's frames at the guide's size, f_####.png, each named for its PLATE frame (the worker
             decoded them with one ffmpeg command, allowlist.mjs plateDecodeCommand)
  --conform  which plate frame each guide frame shows, and what was done to the plate to get there
             (maskIn.mjs plateConform): this script follows it and decides nothing about time itself
  --settings the outline finish, every number given (maskIn.mjs MASK_IN_FINISH), matte_floor and matte_ceiling,
             scene_gain_r/g/b, shadow, shadow_soft and shadow_base, and sky_r/g/b, sky_amount and sky_reach among them
  --shadow   only when the finish asks for a shadow (shadow over 0): mask_in_shadow.py's folder, f_####.png (the
             shadow factor, 16-bit grey, one a guide frame) and shadow.json
  --shapes   only when the job gave matte shapes (options.matte_shapes): mask_in_shapes.py's record. The shapes
             were laid on his take's matte before the card pass, so the card pass's alpha already is that
             matte; this script reads nothing else of them and puts the record in the report (matte.shapes)

What it is: his real take, on one flat card, over a plate. No model touches him and nothing of him is
generated. It reads only
while the camera stays near the card's front; it is not a 3D figure.

What it does on every guide frame, in order:

  S. ONLY WHEN ASKED (sky_amount over 0; it is 0 unless the job gave a sky colour), to the PLATE and never to
     his pixels, before the gain, before his shadow and before he is laid over it: the plate's SKY is brought
     toward a given colour (sky_r, sky_g, sky_b, sRGB 0 to 1).
     a. ONCE for the render, the plate's own sky colour is measured: on a few plate frames (the first, the
        middle and the last among them), the smooth part of the top 30% of the frame, the middle value of its
        lightness and of its two colour numbers (CIE Lab). If that smooth part is under 2% of the pixels
        looked at, the plate has no sky to read: NOTHING is changed, the report says so in words, and the job
        goes on;
     b. on every plate frame a soft colour key: how far each pixel's colour is from the measured sky colour
        (lightness counts a quarter), fully in within 0.4 of the reach, falling smoothly to nothing at the
        reach (sky_reach), then blurred about 1.5 px at 1080 wide. It is a key on colour alone, the same rule
        on every frame: it is not an outline found frame by frame. The key does have an edge, in colour:
        where the plate's colour passes out of the reach (the sky grading toward a horizon, a cloud), the shift
        stops, and a band can show there (SKY_LIMITS; the report warns when the shift is large);
     c. keyed pixels move by key x sky_amount x (the target colour - the measured sky colour). The same
        measured colour and the same target on every frame.
     It shifts colour. It does not draw clouds and it does not know what is sky: anything in the plate of the
     sky's colour moves with it. A pixel the key does not reach is the very value that was decoded. With
     sky_amount 0 this step is not run and the frames are the frames this script wrote before it existed;
  P. ONLY WHEN ASKED, to the PLATE and never to his pixels, in linear light, before anything is laid on it:
     a. the scene to his white (scene_gain_r, scene_gain_g, scene_gain_b; each off at 1): each plate channel is
        multiplied by its gain, crane_finish.py scene_to_his_white's step moved onto the plate. The chain's own
        numbers (0.701, 0.724, 0.679) were read off the Blender terrace plate, not off a generated plate: no
        number is a rule, and the step is off unless asked;
     b. his shadow (shadow over 0): the plate is multiplied by 1 - shadow x (1 - factor), the factor being the
        shadow pass's (mask_in_shadow.py: one flat ground plane at the height of his contact, lit by the set
        plan's sun, with his matte as the caster; the guide's set is not in that pass). ONLY WHEN ASKED
        (shadow_base over 0), the factor is first carried up to his base: that plane stands at the lowest row
        of his matte, so where his base is not level in his take (a wide seat seen in perspective) lit floor
        shows between part of his base and his shadow. In each column of his base, where his shadow starts
        within shadow_base x his shown width of rows under it (the width of his whole matte on that frame, arms
        included), the rows between the two are given the darkest level his shadow reaches under it before it
        next lightens, and the first rows of his shadow lighter than that are darkened to it too (base_fill,
        BASE_LIMITS). Only rows under the lowest pixel of his matte (0.5 and up) in a column are changed, and
        nothing is made lighter. With shadow_base 0 the factor is used as read.
     The plate is kept in floating point from its decode until the frame is written. With all three gains at 1
     and the shadow at 0 the plate is the very array that was read and the frames are the frames this script
     wrote before these numbers existed;
  0. ONLY WHEN ASKED (matte_floor over 0 or matte_ceiling under 1; both are off when left out): the soft edge of
     his matte is firmed, alpha' = clamp((alpha - floor) / (ceiling - floor), 0, 1), on the card pass's alpha, on
     that frame by itself. Matte values at or under the floor become clear and values at or over the ceiling
     become solid. Every step below then reads the firmed matte: the composite, the edge colour, the wrap and
     the proof's core. That is NOT the matte as it came, and the report says so in words, with how many pixels
     at his head went from part-clear to solid and from part-clear to clear. It is a test until the owner judges
     it (docs/PROBLEM_INDEX.md: a matte fix only as a test shown to him). With 0 and 1 the matte is used exactly
     as it came and the frames are the frames this script wrote before the two numbers existed;
  1. composite: card over plate, straight alpha from his matte (out = plate x (1 - a) + card x a);
  2. the outline finish, the chain's own (scripts/edit/blender/comp_scene.py, docs/videos/meditate/build/
     08_FINISH.md): his outline takes the colour of his body just inside it (edge colour from inside), then
     a light wrap of the blurred plate on his edge band. Each is off at 0. The frame is written as an 8-bit
     PNG (frames/f_####.png);
  3. THE PROOF, taken on what was written. Every written frame is read back from disk and compared with the
     card pass's frame, rounded to 8 bits, on the DEEP CORE of his matte: alpha exactly 1, eroded past the
     reach of the outline finish on that frame (proof_erode_px: worked out from the wrap and from his size on
     screen, and written down). The most the two differ has to be 0 of 255 levels; any other number stops the
     job, no report is written and nothing is filed. WHICH ALPHA: the matte the composite used. With the
     matte as it came that is the card pass's own alpha, as before. With the matte firmed it is the firmed
     alpha, whose solid part holds every pixel that was solid in the matte as it came, so every pixel the
     proof checked before is still checked, and more; the deep core of the matte as it came is counted beside
     it (proof.pixels_as_it_came) and has to be there, as before. What that says, and no more: past the finish's reach,
     the written pre-grain frame holds the card pass's pixels. It says nothing of the card pass itself, which
     resamples his take once (card.json card_resample), nor of the grain and the one encode that follow;
  4. what the finish did nearer his outline is measured apart from the proof (finish.core_change): inside
     the plain core (alpha exactly 1, eroded CORE_ERODE_PX pixels) the most a written pixel differs from
     the card's, on how many pixels, and how deep inside his outline. Any change is a warning line;
  5. after every frame is written: ONE film grain, last, over the whole frame (film_grain.py, unchanged),
     with the vignette when one is asked for. Off at 0.

NOTHING HERE WORKS ON THE MATTE ACROSS TIME, and nothing medians, holds, freezes or re-keys it
(docs/PROBLEM_INDEX.md, "Never"). The matte is used as it came UNLESS the job asked for its soft edge to be
firmed (step 0), which is off when left out. A floor over 0 cuts the faintest part of his soft edge, which is
what a choke does to that part: the report names it for what it is. `edge_tween` is taken and reported and
applies nothing: the chain's outline blend works across a HELD picture toward the next one, and a card shows
a new take frame on every guide frame, so there is no hold to blend across. The report says so.

No model, no upscaler. The plate was resampled once by the worker's decode (the conform says with which
filter); this script resamples nothing.

TWO KINDS OF LENGTH, each said in the report with the number used here beside the number given:

  - a length on HIM (edge_colour) is in pixels of his take, since the soft edge of a matte is so many
    pixels of the take wide. The chain ran at 4K with his take near its own size, so its 3.0 was about 3
    pixels of his take. On each frame it is multiplied by how many pixels of this frame one pixel of his
    take covers (take_px_scale), so the remedy keeps its reach on him when the camera pushes in. The edge
    band of the wrap follows his size on screen the same way, as comp_scene.py's does;
  - a length on THE FRAME (the grain's clump size, the blur of the plate that wraps onto his edge) is in
    pixels of a frame 3840 high, as the chain measured it, and is scaled by this frame's height over 3840.

Writes into --out: frames/f_####.png (8-bit RGB, after the outline finish, before the grain), the three
stills and still_head_closest.png (the same pictures: before the grain and before any encode),
still_head_closest_outline_touched.png (that head crop again with every pixel the outline step touched
marked, so a person can see what the finish touched at his ear), finished.mp4 when a grain or a vignette is on (the
frames with the grain, silent), and report.json.
"""
import argparse
import json
import math
import os
import shutil
import subprocess
import sys
import time

import cv2
import numpy as np

# sRGB to linear light and back, as crane_finish.py writes them (scene_to_his_white)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.clip(v, 0, None), 1 / 2.4) - 0.055)

HERE = os.path.dirname(os.path.abspath(__file__))
GRAIN = os.path.join(HERE, "film_grain.py")
REPORT_VERSION = 1
FPS = 24
FRAME_PATTERN = "f_%04d.png"
FULL_HEIGHT = 3840.0         # the chain's pixel lengths are measured on a frame this high
CORE_ERODE_PX = 3            # the plain core: alpha exactly 1, eroded this many pixels of this frame
PROOF_MARGIN_PX = 1          # the deep core stands this far past the finish's reach
FINE_BLUR = 0.6              # comp_scene.py: the last, fine blur of the edge band
SOFT = 0.05                  # his matte counts as there from this alpha up
NEAR_BLACK = 10.0 / 255.0    # a take colour this dark or darker, on every channel, is near black
CUT_TO_BLACK_WARN = 0.25     # past this share of his soft edge near black beside a lit body, the report warns
INSIDE_TAKE_PX = 6.0         # a touched pixel more than this many take pixels inside his matte is not his outer edge
MARK = (255, 0, 255)         # R, G, B of a touched pixel in the marked head still
BODY = 0.98                  # comp_scene.py's own line between his body and his soft edge
WIDE_BLUR_PX = 30.0          # comp_scene.py: the plate blurred this wide (at 3840 high) is what wraps onto his edge
NOT_SOLID_WARN = 0.02        # past this share of his body under alpha 1, the report warns
MATTE_SPAN_MIN = 0.1         # matte_ceiling stands at least this far above matte_floor: the two bounds give it
EDGE_SOLID = 0.95            # the width of his soft edge is measured from SOFT up to this alpha
LARGER_THAN_TAKE = 1.001     # past this many frame pixels to one take pixel, his take is shown larger than its own size
FIRST_RUN = 'docs/recipes/GUIDE_TO_SEEDANCE.md, "The first run"'
CROP_MARGIN = 0.5            # the head crop: this share of the head's box added on every side
CROP_MIN = 64
STILLS = ("first", "middle", "last")
HEAD_STILL = "still_head_closest.png"
HEAD_STILL_TOUCHED = "still_head_closest_outline_touched.png"
SETTINGS = {                 # name: (least, most). The chain's numbers are maskIn.mjs MASK_IN_FINISH; none is a default here
    "edge_colour": (0.0, 12.0),
    "edge_tween": (0.0, 24.0),
    "wrap": (0.0, 0.15),
    "grain": (0.0, 8.0),
    "grain_size": (0.3, 3.0),
    "vignette": (0.0, 0.6),
    # the soft edge of his matte, firmed. Off at 0 and 1: the matte is then used as it came
    "matte_floor": (0.0, 0.4),
    "matte_ceiling": (0.5, 1.0),
    # the scene to his white, on the plate only. Off at 1
    "scene_gain_r": (0.2, 2.0),
    "scene_gain_g": (0.2, 2.0),
    "scene_gain_b": (0.2, 2.0),
    # his shadow on the plate: the share of the sun's light taken at its darkest (off at 0), and the sun's width in degrees
    "shadow": (0.0, 0.9),
    "shadow_soft": (0.0, 12.0),
    # the plate's sky brought to a given colour (sRGB 0..1), on the plate only. Off at sky_amount 0: the three colour
    # numbers then say nothing. sky_reach is how far from the plate's own sky colour the key reaches
    "sky_r": (0.0, 1.0),
    "sky_g": (0.0, 1.0),
    "sky_b": (0.0, 1.0),
    "sky_amount": (0.0, 1.0),
    "sky_reach": (8.0, 60.0),
    # a contact shadow on the plate directly under his lower outline: the share of the plate's light taken at the outline. Off at 0
    "contact": (0.0, 1.0),
    # his shadow carried up to his base where his base is not level in his take: the most rows it is carried, as a
    # share of his shown width. Off at 0: his shadow is then laid as the pass drew it
    "shadow_base": (0.0, 0.25),
}
CHAIN_SCENE_GAIN = (0.701, 0.724, 0.679)   # crane finish scene_gain_rgb, read off the Blender terrace plate: said, never used
SHADOW_IN = 0.5               # a pixel is in his shadow where the factor is under this: more than half the sun's light taken
SHADOW_PATTERN = "f_%04d.png"
SHADOW_CASTER = "his front outline turned to face the sun: an approximation of his shape from the sun's side, not his true side outline"
# The same six sentences as mask_in_shadow.py LIMITS and maskIn.mjs MASK_IN_SHADOW_LIMITS (maskIn.test.ts holds them together).
SHADOW_LIMITS = [
    "it falls on one flat ground plane at the height of his contact, seen through the guide's camera. It does not climb a wall, a step or anything else, and it does not know what the plate drew on its floor. The plate followed the guide's camera only approximately, so it can sit slightly off the plate's floor.",
    "the caster is " + SHADOW_CASTER + ", turned at most 90 degrees so that his left stays his left.",
    "the plate's own light is whatever the generator drew and can disagree with the set plan's sun, so his shadow can point another way than the plate's own shadows: look at it.",
    "the guide's set and its stand-in people are not in this pass: nothing of them receives his shadow or casts one. So under a roof or inside a hall, where the plan's sun would not reach, his shadow is still drawn: leave the shadow off for a shot there.",
    "nothing else of the plate casts onto him, and he takes no light from it.",
    "it is a draft step: a test until the owner judges it.",
]
# The plate's sky (maskIn.mjs MASK_IN_SKY holds the same numbers; maskIn.test.ts reads this file and holds the two together)
SKY_TOP = 0.3                 # the sky's own colour is read in this share of the frame, from the top
SKY_LEAST = 0.02              # under this share of the pixels looked at being smooth, the plate has no sky to read
SKY_SMOOTH = 0.5              # smooth: lightness changes by less than this from one pixel to the next, at 1080 wide
SKY_SMOOTH_BLUR = 2.0         # px at 1080 wide: the lightness is blurred this much before its change is measured
SKY_SMOOTH_ERODE = 3.0        # px at 1080 wide: the smooth part is taken in by this much, so specks do not count
SKY_FRAMES = 5                # how many plate frames the sky's colour is read on: the first, the middle and the last among them
SKY_INNER = 0.4               # the key is fully in within this share of the reach
SKY_LIGHTNESS = 0.25          # how much a difference in lightness counts in the key, beside a difference in colour
SKY_BLUR = 1.5                # px at 1080 wide: the key is blurred this much
SKY_TOUCHED = 0.01            # a pixel counts as touched by the key from this weight up: it moved by a hundredth of the shift or more
SKY_FULL = 0.999              # a pixel is fully keyed from this weight up
SKY_STEEPEST = 1.5            # the steepest the key's smooth falloff gets, as a share of its width per unit of colour distance
# The same seven sentences as maskIn.mjs MASK_IN_SKY_LIMITS (maskIn.test.ts holds them together).
SKY_LIMITS = [
    "it shifts colour. It does not draw clouds, and it does not change the shape of the sky or of anything in it.",
    "the sky is found by its colour, not by its shape: anything else in the plate whose colour is within the reach of the sky's own (water, a reflection, pale blue cloth or paint) is shifted with it, and a wider reach takes in more of the plate. With a pale or grey sky, pale stone, white cloth and cloud are within the reach and move with it. Look at the stills.",
    "parts of the sky further than the reach from its middle colour are not moved: a sky that grades from a deep colour to a pale horizon is shifted near its middle colour and left as it is beyond the reach. Where the sky grades out of the reach a band can show, and with a large shift its tones can reverse there. Look at the sky from top to horizon.",
    "the plate's own sky colour is read once, from the smooth part of the top 30% of the plate on a few of its frames. A plate with no sky there but a smooth wall or ceiling would have that read as its sky: leave this off for a shot with no sky.",
    "the same measured colour and the same target are used on every frame: a sky that changes through the shot is shifted as if it did not.",
    "only what the key reaches moves. The ground, the walls and the light on them stay as the plate has them, so the light on the place can disagree with the new sky: look at it.",
    "it is a draft step: a test until the owner judges it.",
]
# The contact shadow (maskIn.mjs MASK_IN_CONTACT holds the same numbers; maskIn.test.ts reads this file and holds the two together)
CONTACT_LOW = 0.12            # his lower outline counts where it lies in this share of his matte's height, from the bottom
CONTACT_REACH = 0.06          # the band is gone this share of his shown width under the outline
CONTACT_LEAST = 2             # and never nearer than this many pixels
CONTACT_NONE = 0.004          # under this the band is nothing: the pixel is the plate's own value
# The same four sentences as maskIn.mjs MASK_IN_CONTACT_LIMITS (maskIn.test.ts holds them together).
CONTACT_LIMITS = [
    "it is an outline rule: a soft dark band on the plate directly under the lower outline of his matte, where that outline lies in the lowest 12% of his matte's height. It does not know where the ground is, what the plate drew there, or where the light comes from.",
    "it does not know whether his lower outline is where he meets the ground or where the take's frame cut him off: leave it off for a take that cuts him at the waist or the knees.",
    "anything of him that hangs into that lowest band without touching the ground (a sleeve, a hand, the hem of a robe) gets the band under it too.",
    "the band follows his matte on each frame by itself: a hem or an outline that flickers in the matte flickers the band.",
    "it is a draft step: a test until the owner judges it.",
]
# His shadow carried up to his base (maskIn.mjs MASK_IN_SHADOW_BASE holds the same numbers; maskIn.test.ts reads this file and holds the two together)
BASE_START = 0.5              # in a column his shadow starts on the first row under his base where it takes this share of the frame's darkest
BASE_FELL = 0.05              # and it has reached its own level where it next falls by this share of the frame's darkest
BASE_STEEP = 1.0              # his lower outline is his base where it is nearer level than upright: no more than this many rows a column
BASE_SIDE = 0.0625            # what is added is eased in at its sides over this share of the most rows it may be carried
BASE_SIDE_LEAST = 0.75        # and never over less than this many pixels
BASE_TOUCHED = 0.01           # a pixel counts as changed where this much more of the sun's light is taken
# What a column of his base is given (maskIn.mjs MASK_IN_SHADOW_BASE_GIVEN): the level `reached` in base_fill.
BASE_GIVEN = "the darkest level his shadow reaches under it before it next lightens (looked for within twice the most rows and two more under his base)"
# Whose width the most rows are a share of (maskIn.mjs MASK_IN_SHADOW_BASE_WIDTH).
BASE_WIDTH = "the width of his whole matte on that frame, arms included"
# Where the factor is never changed (maskIn.mjs MASK_IN_SHADOW_BASE_NOT_HIM): true of the factor, not of the written
# picture, where his soft edge and the wrap band mix in the darker plate (PLATE_EDGE says that part).
BASE_NOT_HIM = "the factor is changed at no pixel where his matte is 0.5 or more"
# The same five sentences as maskIn.mjs MASK_IN_SHADOW_BASE_LIMITS (maskIn.test.ts holds them together). Written out in
# full: the first two hold BASE_GIVEN and BASE_WIDTH word for word (mask_in_comp_test.py).
BASE_LIMITS = [
    "it is a rule in the picture, on the plate, column by column: where his base ends above the row his shadow starts on, the floor between the two is given the darkest level his shadow reaches under it before it next lightens (looked for within twice the most rows and two more under his base), and the first rows of his shadow that are lighter than that level are darkened to it too. It does not move the ground plane or his shadow, and it does not know why his base is not level in his take: a wide seat seen in perspective, or a thing that really is off the floor.",
    "his base is taken from his matte alone: where its lower outline is nearer level than upright and ends within the most rows above the lowest row of his matte. The most rows are a share of the width of his whole matte on that frame, arms included, so the number is sized for the frame on which his matte is least wide. A part of his lower outline that ends higher than that is not taken for his base; it is counted where his shadow starts under it, and so is an arm held out over his shadow. A hand, a sleeve or a hem that hangs within the most rows of his lowest row counts as his base, and has the floor under it darkened up to it too, where his shadow starts under it.",
    "nothing above his base is changed in any column: light between an arm and his body, and light under an elbow held higher than the most rows, stays as the pass drew it. Where his shadow does not start within the most rows under his base (the sun in front of him, or a base further off the plane than that), nothing is changed. His shadow starts where it takes half of the frame's darkest: under a part of his base where it stays weaker than that (the pale far end of a soft shadow), nothing is changed and nothing is counted.",
    "it follows his matte on each frame by itself: a lower outline that flickers in the matte flickers what is added, and a solid patch of matte under him on a frame becomes his lowest row there and switches it off for that frame. It does not darken the plate under the part of his soft edge that is 0.5 or more (the contact shadow does that); under the part below 0.5, at the bottom of his base, it does.",
    "it is a draft step: a test until the owner judges it.",
]
# Match to the scene (maskIn.mjs MASK_IN_MATCH, MASK_IN_FROM): how far the plate's sky may be from the scene's and be left alone
MATCH_SKY_APART = 12.0
MATCH_GAIN_LEAST = 0.6       # a matched render's computed scene gain is kept between these two:
MATCH_GAIN_MOST = 1.0        # a plate is dimmed toward the scene's sky, never brightened
FROM_COMPUTED = "computed from the plate's sky and the scene's"
FROM_RECORD = "the set's light record"
FROM_PLATE = "measured on the plate"
# What a relight leaves this job saying about his take's light (maskIn.mjs MASK_IN_RELIT_LINE, MASK_IN_NOT_RELIT_LINE)
def relit_line(saturation=1.0):
    """What a relight did to his take, in one sentence. A saturation other than 1 mixes his channels, so it is said
    (maskIn.mjs maskInRelitLine; mask_in_relight.py saturation_words)."""
    scaled = "" if float(saturation) == 1.0 else f", and his colour's strength was scaled by {float(saturation):.10g} about each pixel's own brightness (saturation)"
    return (f"his own pixels were multiplied by a smooth light ratio measured from his take and the scene's sun, in linear light{scaled}, before the card pass: "
            "nothing of him was generated and nothing was drawn. A test until the owner judges it")


RELIT_LINE = relit_line(1.0)
NOT_RELIT_LINE = "a relight was asked for and was not run: his head held too few usable pixels to read his room's light from. His take is laid with the light it was filmed in"
# What the plate numbers do to him, said exactly (maskIn.mjs MASK_IN_PLATE_EDGE): the proof covers the deep core only.
PLATE_EDGE = ("It changes the plate. Nothing is done to his take's pixels inside the core of his matte (the proof); at his soft edge and in the wrap band "
              "the picture is a mix of him and the plate as finished, as it always is.")
# The same when a relight ran in this job: the core of his matte then holds the relit take, so "nothing is done to his
# take's pixels" would not be true of the job (maskIn.mjs MASK_IN_PLATE_EDGE_RELIT).
PLATE_EDGE_RELIT = ("It changes the plate. This step does nothing to his pixels; the relight did, before the card pass. At his soft edge and in the wrap band "
                    "the picture is a mix of him and the plate as finished, as it always is.")


def plate_edge(relit):
    """What a plate step does to him, said for this job: `relit` is whether a relight ran in it."""
    return PLATE_EDGE_RELIT if relit else PLATE_EDGE


def saturated(relight):
    """Whether a relight that ran also scaled his colour's strength (a saturation other than 1)."""
    return bool(relight and relight.get("applied") and float((relight.get("look") or {}).get("saturation", 1)) != 1.0)
MATTE_AS_IT_CAME = "as it came with the take: no temporal step, no choke, median, hold, freeze or re-key"
# what the matte shapes are not (maskIn.mjs MASK_IN_SHAPES_NOT_TRACKED; mask_in_shapes.py NOT_TRACKED)
SHAPES_NOT_TRACKED = ("the shapes are not tracked: each is the same polygon, in pixels of his take's own picture, on every frame it names. It suits a thing that does not move in the take, "
                      "such as a cushion or a floor line; a thing that moves, such as his ear, needs tracking, which this does not have")
FIRM_RULE = ("alpha' = clamp((alpha - floor) / (ceiling - floor), 0, 1), on the card pass's alpha, on every frame by itself, "
             "before the composite, the edge colour, the wrap and the proof's core. Nothing across time.")
FIRM_RISK = "a firmed matte can bring out a fringe of the room he was filmed in along his outline: the head still is the check"
NOT_RELIT_LIMIT = "his take is laid as its asset holds it: this job does not relight or grade him to the plate."
RELIT_LIMIT = ("his take's light was brought to the scene's by a smooth ratio on his own pixels (relight), from a model of the scene's light and not from the plate: "
               "it is not graded to the plate, and which side the plate is lit from is still checked by eye.")
LIMITS = [
    "one flat view of the take: it reads only while the camera stays near the card's front. It is not a 3D figure.",
    "nothing of the set is drawn in front of him: where the plate has something in front of where his card stands, he is laid over it.",
    NOT_RELIT_LIMIT,
    "his take is sized and positioned to follow the camera, so its pixels are resampled once (card_resample), and the picture is the guide's size and no larger. The proof says the written pre-grain frames hold the card pass's pixels deep inside his matte; it does not say they are his take's untouched pixels.",
]


def say(progress, words):
    print(f"PROGRESS {max(0.0, min(1.0, progress)):.3f} {words}", flush=True)


def blur(x, sigma):
    return cv2.GaussianBlur(x, (0, 0), sigma) if sigma > 0.05 else x


def to8(x):
    """A picture of numbers from 0 to 1 as the 8-bit picture that is written."""
    return (np.clip(x, 0.0, 1.0) * 255.0).round().astype(np.uint8)


def px_here(px_at_full, height):
    """A length measured on a frame 3840 pixels high, as pixels of a frame `height` high."""
    return float(px_at_full) * float(height) / FULL_HEIGHT


def read_settings(text):
    try:
        s = json.loads(text)
    except ValueError as e:
        raise ValueError("the finish settings are not JSON") from e
    if not isinstance(s, dict):
        raise ValueError("the finish settings are not a record")
    unknown = sorted(k for k in s if k not in SETTINGS)
    if unknown:
        raise ValueError("the finish has no setting called " + ", ".join(unknown))
    missing = [k for k in SETTINGS if k not in s]
    if missing:
        raise ValueError("the finish is missing: " + ", ".join(missing))
    for name, (low, high) in SETTINGS.items():
        v = s[name]
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not np.isfinite(v) or v < low or v > high:
            raise ValueError(f"{name} must be a number from {low:g} to {high:g}")
    if float(s["matte_ceiling"]) - float(s["matte_floor"]) < MATTE_SPAN_MIN - 1e-9:
        raise ValueError(f"matte_ceiling must be at least {MATTE_SPAN_MIN:g} above matte_floor")
    return {k: float(s[k]) for k in SETTINGS}


def short(value):
    """A setting as it is written in a sentence: three places at the most, no trailing zeros."""
    return f"{round(float(value), 3):g}"


def gain_of(settings):
    return (settings["scene_gain_r"], settings["scene_gain_g"], settings["scene_gain_b"])


def gain_on(settings):
    """Whether this render brings the plate to his white: any of the three gains off 1."""
    return any(g != 1.0 for g in gain_of(settings))


def shadow_on(settings):
    """Whether this render lays his shadow on the plate: shadow over 0."""
    return settings["shadow"] > 0.0


def sky_on(settings):
    """Whether this render asks for the plate's sky to be brought to a colour: sky_amount over 0."""
    return settings["sky_amount"] > 0.0


def contact_on(settings):
    """Whether this render lays a contact shadow under him: contact over 0."""
    return settings["contact"] > 0.0


def contact_band(alpha):
    """The contact shadow's shape on one frame, 0..1, and how far it reaches in pixels: (band, reach), or
    (None, 0) when there is none on this frame.

    An outline rule on his matte as it is used, and nothing else. In every column, the lowest pixel of his matte
    (alpha 0.5 and up) is his lower outline there. It counts where it lies in the lowest CONTACT_LOW of his matte's
    height and not on the frame's last row (there he leaves the picture: he does not meet the ground in it). Under
    each such pixel the band is whole at the outline and falls smoothly to nothing `reach` pixels below it, where
    reach is CONTACT_REACH of his matte's width on this frame (CONTACT_LEAST pixels at the least). It is also whole
    for `reach` pixels above the outline, under him, where his soft edge lets the plate through. The band is then
    blurred a little, so that it follows a slanted outline without steps and has soft ends. It knows nothing
    of the ground, of the plate or of the light (CONTACT_LIMITS)."""
    inside = alpha >= 0.5
    box = box_of(inside)
    if box is None:
        return None, 0
    height, width = alpha.shape
    reach = max(CONTACT_LEAST, int(round(CONTACT_REACH * (box[2] - box[0]))))
    lowest = (height - 1) - np.argmax(inside[::-1], axis=0)              # the last row of his matte in each column
    counts = inside.any(axis=0) & (lowest >= box[3] - 1 - CONTACT_LOW * (box[3] - box[1])) & (lowest < height - 1)
    if not counts.any():
        return None, reach
    below = np.arange(height, dtype=np.float32)[:, None] - lowest[None, :].astype(np.float32)
    t = np.clip(1.0 - (below - 1.0) / reach, 0.0, 1.0)
    # whole from `reach` pixels above his outline (under him, where his soft edge lets the plate through) down to it
    band = np.where((below > -reach) & counts[None, :], t * t * (3.0 - 2.0 * t), 0.0).astype(np.float32)
    band = np.clip(blur(band, max(0.6, reach / 6.0)), 0.0, 1.0)
    band[band < CONTACT_NONE] = 0.0
    return band, reach


def contact_darken(plate, band, strength):
    """The plate with the contact shadow laid on it, in linear light: lin(plate) x (1 - strength x band), back to
    sRGB. A pixel the band does not reach is the very value that was given. Nothing here reads or writes his pixels:
    he is laid over the result."""
    reached = band > 0
    out = plate.copy()
    out[reached] = np.clip(srgb(lin(plate[reached].astype(np.float32)) * (1.0 - np.float32(strength) * band[reached])[:, None]), 0.0, 1.0)
    return out


def shadow_base_on(settings):
    """Whether this render asks for his shadow to be carried up to his base: shadow_base over 0."""
    return settings["shadow_base"] > 0.0


def base_line(settings):
    """His shadow carried up to his base, in one phrase, from the settings alone (maskIn.mjs maskInShadowBaseWords
    says the same). Said only when the render asks for it, lays a shadow, and carried it on at least one frame."""
    return f"his shadow was carried up to his base where his base is not level in his take (shadow_base {short(settings['shadow_base'])}), a test until the owner judges it"


def base_fill(factor, alpha, share):
    """His shadow carried up to his base on one frame: (factor, rows, pixels, most, beyond, higher).

    The shadow pass lays his shadow on ONE flat plane at the height of the lowest row of his matte. Where his base
    is not level in his take (a wide seat seen in perspective), part of it ends above that row, and in the picture
    lit floor shows between that part of his base and his shadow. This closes that strip, in the picture, on the
    factor, and nowhere else:

      - `most` is the most rows it carries: `share` of his matte's width on this frame (one pixel at the least).
        That is the width of his WHOLE matte, arms included, so it moves with his arms.
      - A column counts where the lowest pixel of his matte (alpha 0.5 and up) lies within `most` rows of the
        lowest row of his whole matte, and not on the frame's last row, and where his lower outline there is
        nearer level than upright: toward at least one side it rises or falls by no more than BASE_STEEP rows a
        column (measured over as many columns as the sides are eased over). That is his base. An arm held out,
        anything else that ends higher, and his own side where it comes down to the floor, are not.
      - In such a column his shadow starts on the first row under his base, with at the most `most` rows
        between the two, where the darkening (1 - factor) is BASE_START of the frame's darkest or more. With no such row nothing is changed
        in that column (the sun in front of him, or no shadow there). Where it starts on the very first row,
        nothing is changed either: his shadow already meets his base.
      - Otherwise the rows from the first under his base down to where his shadow has reached its own level
        (where the darkening next falls by BASE_FELL of the frame's darkest) are given that level, where they
        are lighter than it. Nothing is made lighter and nothing is made darker than his shadow is there.
      - What is added is eased in at its sides. From the end of his base: over BASE_SIDE of `most` columns
        (BASE_SIDE_LEAST px at the least). From a column of his base where his shadow does not start within
        `most` rows: over as many columns as the rows carried in the column itself. So it has no hard upright
        side, and it reaches no column outside his base.

    Only rows under the lowest pixel of his matte in a column are changed: a hole above his base (light between
    an arm and his body) is never reached. `rows` is the most rows between his base and where his shadow starts
    in one column that was filled; `pixels` is how many pixels of the frame take BASE_TOUCHED or more of the sun's
    light than before; `beyond` is in how many columns of his base his shadow starts further under it than
    `most` rows (a strip of lit floor is left there: a larger share carries further). `higher` is in how many
    columns his lower outline, nearer level than upright, ends MORE than `most` rows above his lowest row (so it
    was not taken for his base) with his shadow starting under it, looked for down to as far under his lowest row
    as a column of his base is: if that is his base, lit floor is left there too, and a larger share takes it. An
    arm held out over his shadow is counted there as well; the rule cannot tell the two apart. With nothing to
    do it returns the very array it was given. His pixels are not read."""
    inside = alpha >= 0.5
    box = box_of(inside)
    if box is None:
        return factor, 0, 0, 0, 0, 0
    height, width = alpha.shape
    most = max(1, int(round(float(share) * (box[2] - box[0]))))
    lowest = (height - 1) - np.argmax(inside[::-1], axis=0)              # the last row of his matte in each column
    has = inside.any(axis=0)
    side = max(BASE_SIDE_LEAST, BASE_SIDE * most)
    # nearer level than upright: the lower outline against itself `span` columns to the left and to the right
    span = max(2, int(round(side)))
    low = lowest.astype(np.float32)
    level = np.zeros(width, bool)
    for shift in (span, -span):
        there = np.roll(has, shift)
        there[:span] &= shift < 0
        there[width - span:] &= shift > 0
        level |= has & there & (np.abs(low - np.roll(low, shift)) <= BASE_STEEP * span)
    outline = has & level & (lowest < height - 1)
    near = lowest >= box[3] - 1 - most                                    # within `most` rows of the lowest row of his whole matte
    cols = np.flatnonzero(outline & near)
    dark = 1.0 - factor
    full = float(dark.max())
    if full <= 0.0:
        return factor, 0, 0, most, 0, 0
    deep = 2 * most + 2                                                   # room under the start for his shadow to reach its level
    # his lower outline where it ends higher than that: not his base by this number. Counted where his shadow
    # starts under it, from the row under it down to `deep` rows under his lowest row.
    apart = np.flatnonzero(outline & ~near)
    higher = 0
    if apart.size:
        row = np.arange(height)[:, None]
        higher = int(((dark[:, apart] >= BASE_START * full) & (row > lowest[apart][None, :]) & (row < box[3] + deep)).any(axis=0).sum())
    if cols.size == 0:
        return factor, 0, 0, most, 0, higher
    step = np.arange(deep)[:, None]
    rows = lowest[cols][None, :] + 1 + step
    under = rows < height
    seen = np.where(under, dark[np.minimum(rows, height - 1), cols[None, :]], 0.0)
    past = seen >= BASE_START * full
    starts = past & (step <= most)                                        # at the most `most` rows of floor between the two
    first = np.argmax(starts, axis=0)
    met = starts.any(axis=0)
    carried = met & (first > 0)
    beyond = int((past.any(axis=0) & ~met).sum())
    if not carried.any():
        return factor, 0, 0, most, beyond, higher
    so_far = np.maximum.accumulate(seen, axis=0)
    fell = (seen < so_far - BASE_FELL * full) & (step > first[None, :])
    end = np.where(fell.any(axis=0), np.argmax(fell, axis=0), deep)
    reached = so_far[end - 1, np.arange(cols.size)]
    # eased in at its sides. From the end of his base (the nearest column that is not his base): over `side`
    # columns. From a column of his base where his shadow does not start within `most` rows: over as many columns
    # as the rows carried in the column itself, so that side is a slope and not a wall. The frame's edge is neither.
    def columns_to(there):
        apart = np.flatnonzero(there)
        if apart.size == 0:
            return np.full(cols.size, float(width), np.float32)
        at = np.searchsorted(apart, cols)
        left = np.where(at > 0, cols - apart[np.maximum(at - 1, 0)], width)
        right = np.where(at < apart.size, apart[np.minimum(at, apart.size - 1)] - cols, width)
        return np.minimum(left, right).astype(np.float32)

    based = np.zeros(width, bool)
    based[cols] = True
    unmet = np.zeros(width, bool)
    unmet[cols[~met]] = True
    t = np.clip(np.minimum(columns_to(~based) / side, columns_to(unmet) / np.maximum(side, first)), 0.0, 1.0)
    ease = (t * t * (3.0 - 2.0 * t)).astype(np.float32)
    add = np.where((step < end[None, :]) & carried[None, :] & under, np.maximum(reached[None, :] - seen, 0.0) * ease[None, :], 0.0).astype(np.float32)
    more = np.zeros(dark.shape, np.float32)
    more[rows[under], np.broadcast_to(cols[None, :], rows.shape)[under]] = add[under]
    return np.clip(factor - more, 0.0, 1.0).astype(np.float32), int(first[carried].max()), int((more >= BASE_TOUCHED).sum()), most, beyond, higher


def sky_apart(a, b):
    """How far two sky colours are apart, in the key's own measure: sqrt(da^2 + db^2 + SKY_LIGHTNESS x dL^2), CIE Lab."""
    return float(np.sqrt((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 + SKY_LIGHTNESS * (a[0] - b[0]) ** 2))


def match_sky(measured, target, reach):
    """Whether a matched render shifts the plate's sky to the scene's (maskIn.mjs maskInMatchSky says the same).
    Shifted only when BOTH hold: the plate's measured sky is further than MATCH_SKY_APART from the scene's, and
    the measured sky is strong enough in colour to key (its chroma, sqrt(a^2 + b^2), is at least the reach). A
    pale sky keys in pale stone and white cloth with it, so it is left as the plate has it.
    Returns {"apart", "chroma", "shift", "left", "words"}; left is None, "within" or "pale"."""
    apart, chroma = sky_apart(measured, target), float(np.hypot(measured[1], measured[2]))
    if apart <= MATCH_SKY_APART:
        return {"apart": apart, "chroma": chroma, "shift": False, "left": "within",
                "words": f"the plate's sky is within {MATCH_SKY_APART:g} of the scene's ({apart:.1f} apart, in the sky key's measure): left as it is"}
    if chroma < reach:
        return {"apart": apart, "chroma": chroma, "shift": False, "left": "pale",
                "words": ("the plate's sky is pale, so a shift would also move pale stone and white cloth: left as it is; if it must move, give the sky numbers on the render "
                          f"(it is {apart:.1f} from the scene's, where {MATCH_SKY_APART:g} is the most that counts as the same; its strength of colour is {chroma:.1f} and the key's reach is {short(reach)})")}
    return {"apart": apart, "chroma": chroma, "shift": True, "left": None,
            "words": f"this plate's sky was not the scene's ({apart:.1f} apart, where {MATCH_SKY_APART:g} is the most that counts as the same); it has been shifted; its light may still disagree: look at it"}


def sky_y(lightness):
    """The brightness (CIE Y, 0 to 1, linear light) of a colour of CIE Lab lightness L."""
    f = (float(lightness) + 16.0) / 116.0
    return f ** 3 if f > 6.0 / 29.0 else 3.0 * (6.0 / 29.0) ** 2 * (f - 4.0 / 29.0)


def match_gain(plate_lab, target_rgb):
    """The scene gain a matched render works out for one plate (maskIn.mjs maskInMatchGain says the same): one
    number for all three channels, the brightness of the scene's sky as it should read in the finished frame
    (`target_rgb`, the light record's sky_rgb) over the brightness of the plate's own sky (`plate_lab`, the sky
    step's measure, after any sky shift), in linear light, kept between MATCH_GAIN_LEAST and MATCH_GAIN_MOST: a
    plate is never brightened. Returns {"plate_y", "target_y", "raw", "gain", "clamped", "words"}; clamped is
    None, "low" or "high"."""
    target_lab = [float(v) for v in rgb_to_lab(np.array(target_rgb, np.float32))]
    plate_y, target_y = sky_y(plate_lab[0]), sky_y(target_lab[0])
    raw = target_y / plate_y if plate_y > 1e-6 else MATCH_GAIN_MOST
    gain = round(min(MATCH_GAIN_MOST, max(MATCH_GAIN_LEAST, raw)), 3)
    clamped = "high" if raw > MATCH_GAIN_MOST + 5e-4 else "low" if raw < MATCH_GAIN_LEAST - 5e-4 else None
    read = f"the plate's sky reads lightness {short(round(plate_lab[0], 1))} of 100 and the scene's {short(round(target_lab[0], 1))} in the finished frame"
    if clamped == "high":
        words = f"{read}: the plate is already darker than the scene (the ratio is {raw:.3f}), and a plate is never brightened, so its gain is {short(gain)} and its sky stays darker than the scene's: look at it"
    elif clamped == "low":
        words = f"{read}: the ratio is {raw:.3f}, under the least a plate is dimmed to, so its gain is {short(gain)} and its sky stays lighter than the scene's: look at it"
    else:
        words = f"{read}: the plate is multiplied by {short(gain)} on all three channels, in linear light (the brightness of the scene's sky over the plate's)"
    return {"plate_y": round(plate_y, 4), "target_y": round(target_y, 4), "raw": round(raw, 4), "gain": gain, "clamped": clamped, "words": words}


# sRGB (D65) to CIE XYZ, and the white those rows add up to, so that a grey has no colour in Lab
_XYZ = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]], np.float64)
_RGB = np.linalg.inv(_XYZ)
_WHITE = _XYZ.sum(axis=1)
_LAB_E, _LAB_K = (6.0 / 29.0) ** 3, 3.0 * (6.0 / 29.0) ** 2


def rgb_to_lab(rgb):
    """A picture of sRGB 0..1 as CIE Lab (D65): lightness 0..100, then green to red and blue to yellow."""
    xyz = (lin(np.asarray(rgb, np.float32)) @ (_XYZ.T / _WHITE).astype(np.float32)).astype(np.float32)
    f = np.where(xyz > _LAB_E, np.cbrt(np.maximum(xyz, 0.0)), xyz / _LAB_K + 4.0 / 29.0).astype(np.float32)
    return np.stack([116.0 * f[..., 1] - 16.0, 500.0 * (f[..., 0] - f[..., 1]), 200.0 * (f[..., 1] - f[..., 2])], axis=-1).astype(np.float32)


def lab_to_rgb(lab):
    """CIE Lab (D65) back to sRGB. Not clamped: a colour outside what sRGB holds comes back outside 0..1."""
    lab = np.asarray(lab, np.float32)
    fy = (lab[..., 0] + 16.0) / 116.0
    f = np.stack([fy + lab[..., 1] / 500.0, fy, fy - lab[..., 2] / 200.0], axis=-1)
    xyz = np.where(f > 6.0 / 29.0, f ** 3, _LAB_K * (f - 4.0 / 29.0)) * _WHITE.astype(np.float32)
    return srgb((xyz @ _RGB.T.astype(np.float32)).astype(np.float32)).astype(np.float32)


def sky_sample_frames(frames):
    """The guide frames the plate's sky colour is read on: SKY_FRAMES of them spread evenly, the first, the middle
    (the frame the middle still is taken at) and the last among them. A short shot gives fewer."""
    return sorted({1 + (frames - 1) * k // (SKY_FRAMES - 1) for k in range(SKY_FRAMES)})


def sky_smooth_top(lab):
    """The smooth part of the top SKY_TOP of a plate frame, as a boolean picture of that band: where the
    lightness, blurred a little, changes by less than SKY_SMOOTH from one pixel to the next (measured as at
    1080 on the short side, so the same picture gives the same answer at any size and either shape), taken in by a few pixels so that a speck
    of flat colour inside a texture does not count."""
    height, width = lab.shape[:2]
    at = min(width, height) / 1080.0
    top = max(1, int(round(height * SKY_TOP)))
    light = blur(np.ascontiguousarray(lab[..., 0]), SKY_SMOOTH_BLUR * at)
    change = np.hypot(cv2.Sobel(light, cv2.CV_32F, 1, 0, ksize=3, scale=0.125), cv2.Sobel(light, cv2.CV_32F, 0, 1, ksize=3, scale=0.125)) * at
    r = max(1, int(round(SKY_SMOOTH_ERODE * at)))
    smooth = cv2.erode((change < SKY_SMOOTH).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)), borderType=cv2.BORDER_CONSTANT, borderValue=1) > 0
    return smooth[:top]


def measure_sky(plate_dir, shown, width, height):
    """The plate's own sky colour, measured ONCE for the render: on a few plate frames, the middle value (in
    CIE Lab, each number by itself) of the smooth part of the top SKY_TOP of the frame. Returns the record the
    report keeps. `found` is False when that smooth part is under SKY_LEAST of the pixels looked at: the plate
    has no sky to read, and nothing is to be changed. It reads the plate's frames and nothing else."""
    frames = len(shown)
    guide_frames = sky_sample_frames(frames)
    plate_frames, kept, looked = [], [], 0
    for n in guide_frames:
        number = shown[n - 1]
        if number in plate_frames:
            continue
        plate_frames.append(number)
        lab = rgb_to_lab(read_plate(os.path.join(plate_dir, FRAME_PATTERN % number), width, height))
        smooth = sky_smooth_top(lab)
        looked += smooth.size
        kept.append(lab[:smooth.shape[0]][smooth])
    values = np.concatenate(kept) if kept else np.zeros((0, 3), np.float32)
    # the share as the report gives it (5 places), and "found" decided on that very number: the edge function reads
    # the report's share and must come to the same answer at the line
    share = round(float(len(values)) / looked, 5) if looked else 0.0
    found = share >= SKY_LEAST
    measured = [round(float(v), 2) for v in np.median(values, axis=0)] if found else None
    return {
        "found": found,
        "measured_lab": measured,
        "measured_rgb": None if measured is None else [round(float(v), 3) for v in np.clip(lab_to_rgb(np.array(measured, np.float32)), 0.0, 1.0)],
        "smooth_share": share,
        "least_share": SKY_LEAST,
        "top_share": SKY_TOP,
        "sampled_frames": guide_frames,
        "sampled_plate_frames": plate_frames,
        "how": (f"once for the render: on {len(plate_frames)} plate frame{'' if len(plate_frames) == 1 else 's'} (the first, the middle and the last among them), the smooth part of the top {SKY_TOP * 100:g}% of the frame, "
                "the middle value of its lightness and of its two colour numbers (CIE Lab)"),
    }


def sky_key(lab, measured, reach, width):
    """The soft colour key of one plate frame, 0..1: how near each pixel's colour is to the measured sky colour.
    Distance = sqrt(da^2 + db^2 + SKY_LIGHTNESS x dL^2); 1 within SKY_INNER of the reach, falling smoothly to 0
    at the reach; then blurred SKY_BLUR px (at 1080 on the short side: `width` is the frame's short side). Colour alone, the same rule on every frame."""
    far = np.sqrt((lab[..., 1] - measured[1]) ** 2 + (lab[..., 2] - measured[2]) ** 2 + SKY_LIGHTNESS * (lab[..., 0] - measured[0]) ** 2)
    t = np.clip((reach - far) / (reach * (1.0 - SKY_INNER)), 0.0, 1.0)
    return np.clip(blur((t * t * (3.0 - 2.0 * t)).astype(np.float32), SKY_BLUR * width / 1080.0), 0.0, 1.0)


def sky_shift(plate, sky):
    """One plate frame with its sky brought toward the target colour: keyed pixels move, in CIE Lab, by
    key x amount x (target - measured sky). `sky` is {"measured": Lab, "target": Lab, "amount", "reach"} or
    None. Returns (plate, key): with None the very array it was given, and no key. A pixel the key does not
    reach (key 0) is the very value that was decoded. Nothing here reads or writes his pixels: he is laid over
    the result."""
    if sky is None:
        return plate, None
    lab = rgb_to_lab(plate)
    key = sky_key(lab, sky["measured"], sky["reach"], min(plate.shape[0], plate.shape[1]))
    move = (np.asarray(sky["target"], np.float32) - np.asarray(sky["measured"], np.float32)) * np.float32(sky["amount"])
    reached = key > 0
    out = plate.copy()
    out[reached] = np.clip(lab_to_rgb(lab[reached] + key[reached][:, None] * move), 0.0, 1.0)
    return out, key


def plate_finish(plate, gain, shadow, factor):
    """The plate brought to his white and darkened by his shadow, in linear light: lin(plate) x gain x
    (1 - shadow x (1 - factor)), back to sRGB, clamped to 0..1, kept in floating point. `gain` is (r, g, b) or
    None; `factor` is the shadow pass's frame (1 lit, 0 in full shadow) or None. With neither it returns the very
    array it was given. Nothing here reads or writes his pixels: he is laid over the result."""
    if gain is None and factor is None:
        return plate
    light = lin(plate.astype(np.float32))
    if gain is not None:
        light = light * np.asarray(gain, np.float32)
    if factor is not None:
        light = light * (1.0 - np.float32(shadow) * (1.0 - factor))[..., None]
    return np.clip(srgb(light), 0.0, 1.0).astype(np.float32)


def read_factor(path, width, height):
    """One frame of the shadow pass: the factor, 0..1, from a 16-bit grey PNG."""
    image = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if image is None or image.ndim != 2 or image.dtype != np.uint16:
        raise ValueError(f"the shadow pass's frame {os.path.basename(path)} is not a 16-bit grey picture")
    if image.shape != (height, width):
        raise ValueError(f"the shadow pass's frame {os.path.basename(path)} is {image.shape[1]} by {image.shape[0]} and the guide is {width} by {height}")
    return image.astype(np.float32) / 65535.0


def matte_firmed(settings):
    """Whether this render firms the soft edge of his matte: either number off its resting value (0 and 1)."""
    return settings["matte_floor"] > 0.0 or settings["matte_ceiling"] < 1.0


def firm_matte(alpha, solid, floor, ceiling):
    """The soft edge of his matte, firmed: alpha' = clamp((alpha - floor) / (ceiling - floor), 0, 1). Matte
    values at or under `floor` become clear and values at or over `ceiling` become solid, on this frame by
    itself. Returns (alpha, solid) as the composite uses them. With floor 0 and ceiling 1 it returns the very
    arrays it was given: the matte as it came. It never divides by less than MATTE_SPAN_MIN."""
    floor, ceiling = float(floor), float(ceiling)
    if floor <= 0.0 and ceiling >= 1.0:
        return alpha, solid
    span = ceiling - floor
    if not span >= MATTE_SPAN_MIN - 1e-9:
        raise ValueError(f"matte_ceiling must be at least {MATTE_SPAN_MIN:g} above matte_floor")
    low, high = np.float32(floor), np.float32(ceiling)
    firmed = np.clip((alpha - low) / np.float32(span), 0.0, 1.0).astype(np.float32)
    firmed[alpha >= high] = 1.0
    firmed[alpha <= low] = 0.0
    return firmed, firmed >= 1.0


def firm_counts(came, solid_came, used, where=None):
    """What firming did to the part-clear pixels of his matte (alpha over 0 and under 1 as it came), inside
    `where` (a pair of slices) or on the whole frame: how many there were, how many became solid, how many
    became clear, how many are still part-clear."""
    part = (came > 0) & ~solid_came
    solid, clear = part & (used >= 1.0), part & (used <= 0.0)
    if where is not None:
        part, solid, clear = part[where], solid[where], clear[where]
    total, to_solid, to_clear = int(part.sum()), int(solid.sum()), int(clear.sum())
    return {"part_clear": total, "to_solid": to_solid, "to_clear": to_clear, "still_part_clear": total - to_solid - to_clear}


def soft_edge_width(alpha, scale, where=None):
    """How wide the soft edge of his matte is on one frame, in pixels of his take: from each clear pixel that
    touches his soft edge (alpha at or under SOFT), the distance to the nearest nearly solid pixel (alpha at or
    over EDGE_SOLID), less the one pixel a hard edge gives; the middle one, over `scale`. It is measured from
    outside him, so a soft part inside him (an ear, an earring) does not count as edge. `where` is a pair of
    slices to measure inside. None when there is nothing to measure."""
    if scale is None or not float(scale) > 0:
        return None
    there, nearly = alpha > SOFT, alpha >= EDGE_SOLID
    if not there.any() or not nearly.any():
        return None
    rim = (cv2.dilate(there.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & ~there
    far = cv2.distanceTransform((~nearly).astype(np.uint8), cv2.DIST_L2, 5)
    if where is not None:
        rim, far = rim[where], far[where]
    if not rim.any():
        return None
    return round(max(0.0, float(np.median(far[rim])) - 1.0) / float(scale), 2)


def band_px(take_px, most):
    """His soft edge at the most he is enlarged, in whole pixels of the frame (halves go up, as maskIn.mjs rounds)."""
    return int(math.floor(float(take_px) * float(most) + 0.5))


def read_card(path):
    """One card frame: (colour 0..1, alpha 0..1, solid) with solid true where the alpha is exactly 1."""
    image = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if image is None or image.ndim != 3 or image.shape[2] != 4 or image.dtype not in (np.uint8, np.uint16):
        raise ValueError(f"his card's frame {os.path.basename(path)} is not an RGBA picture")
    top = 65535 if image.dtype == np.uint16 else 255
    alpha = image[..., 3]
    return image[..., 2::-1].astype(np.float32) / top, alpha.astype(np.float32) / top, alpha == top


def read_plate(path, width, height):
    image = cv2.imread(path, cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError(f"the plate's frame {os.path.basename(path)} could not be read")
    if image.shape[:2] != (height, width):
        raise ValueError(f"the plate's frame {os.path.basename(path)} is {image.shape[1]} by {image.shape[0]} and the guide is {width} by {height}")
    return image[..., ::-1].astype(np.float32) / 255.0


def over(colour, alpha, plate):
    """Straight alpha: the card's colour over the plate."""
    a = alpha[..., None]
    return plate * (1.0 - a) + colour * a


def core_of(solid, erode_px=CORE_ERODE_PX, square=False):
    """The solid core of his matte: alpha exactly 1, eroded `erode_px` pixels. A boolean picture. `square`
    erodes with a square, so every pixel within `erode_px` rows and columns of a core pixel is alpha 1: that
    is the shape a blur reads, and the deep core of the proof is taken with it."""
    if erode_px <= 0:
        return solid.copy()
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT if square else cv2.MORPH_ELLIPSE, (2 * erode_px + 1, 2 * erode_px + 1))
    return cv2.erode(solid.astype(np.uint8), kernel, borderType=cv2.BORDER_CONSTANT, borderValue=0) > 0


def finish_reach(settings, scale):
    """How far inside the last pixel that is not alpha 1 the outline finish can change a pixel on a frame where
    one pixel of his take covers `scale` pixels of the frame. In pixels of the frame, never under the truth:

      - edge colour changes only pixels at or under BODY alpha (they take the colour of his own neighbouring
        pixels), so it reaches no pixel that is alpha 1: 0;
      - the wrap goes on the edge band (edge_band): alpha less a blurred, eroded alpha, blurred once more. The
        erosion reads max(1, round(4 x scale)) pixels, each blur reads 4 sigma to either side and one pixel
        for rounding. Each is taken upward here.

    maskIn.mjs maskInProofErode works the same number out from the same two inputs, and AVT holds a report to it."""
    if settings["wrap"] <= 0 or scale is None:
        return {"edge_colour": 0, "wrap": 0}
    scale = float(scale)
    wrap = max(1, math.ceil(4 * scale)) + (math.ceil(4 * max(FINE_BLUR, 5 * scale)) + 1) + (math.ceil(4 * FINE_BLUR) + 1)
    return {"edge_colour": 0, "wrap": int(wrap)}


def proof_erode(settings, scale):
    """How far the deep core of the proof is eroded on a frame: past the finish's reach, and never less than the plain core."""
    return max(CORE_ERODE_PX, max(finish_reach(settings, scale).values()) + PROOF_MARGIN_PX)


def depth_inside(solid):
    """For every pixel, how many pixels it is from the nearest pixel that is not alpha 1 (outside the frame counts as not)."""
    padded = cv2.copyMakeBorder(solid.astype(np.uint8), 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=0)
    return cv2.distanceTransform(padded, cv2.DIST_L2, 5)[1:-1, 1:-1]


def cut_to_black(colour, alpha, scale):
    """A take that is black outside a hard cut, under a matte that is soft: (soft edge pixels that are near
    black beside a body that is not, soft edge pixels beside a body that is not). The soft edge is alpha from
    SOFT up to BODY; "beside" is within max(2, round(3 x scale)) pixels of body that is not near black."""
    soft = (alpha > SOFT) & (alpha <= BODY)
    lit_body = ((alpha > BODY) & (colour.max(axis=2) > 2 * NEAR_BLACK)).astype(np.uint8)
    r = max(2, int(round(3 * (scale or 1.0))))
    beside = cv2.dilate(lit_body, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))) > 0
    edge = soft & beside
    return int((edge & (colour.max(axis=2) <= NEAR_BLACK)).sum()), int(edge.sum())


def most_apart(a, b, where):
    """The most two pictures of 0..1 differ where `where` is true, in 8-bit levels of the written picture."""
    if not where.any():
        return 0
    return int(np.abs(to8(a)[where].astype(np.int16) - to8(b)[where].astype(np.int16)).max())


def edge_colour(colour, alpha, sigma):
    """comp_scene.py's edge colour from inside: his soft edge takes the colour of his body just inside it.
    The take's own background is left in the soft edge of a matte; this keeps the edge's shape (its alpha)
    and not that colour. Only pixels at or under BODY alpha change, and only next to his body."""
    if sigma <= 0.05:
        return colour, 0
    body = (alpha > BODY).astype(np.float32)
    near = blur(body, sigma)
    fill = blur(colour * body[..., None], sigma) / np.maximum(near, 1e-4)[..., None]
    use = (alpha <= BODY) & (near > 1e-3)
    return np.where(use[..., None], fill, colour).astype(np.float32), int((use & (alpha > 0)).sum())


def repainted_by_edge_colour(alpha, sigma):
    """The pixels edge_colour gives the colour of his own neighbouring pixels, that show at all (alpha over 0): the same rule, as a boolean picture."""
    if sigma <= 0.05:
        return np.zeros(alpha.shape, bool)
    near = blur((alpha > BODY).astype(np.float32), sigma)
    return (alpha <= BODY) & (near > 1e-3) & (alpha > 0)


def edge_band(alpha, scale):
    """comp_scene.py's edge band: where the wrap goes. `scale` is his size on screen, pixels of this frame
    to one pixel of the take, so the band keeps its width on him at any framing."""
    r = max(1, int(round(4 * scale)))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    inner = blur(cv2.erode(alpha, kernel), max(FINE_BLUR, 5 * scale))
    return blur(np.clip(alpha - inner, 0, 1), FINE_BLUR) * alpha


def wrap_onto(picture, him, plate, band, share, wide_sigma):
    """comp_scene.py's light wrap: `share` of the blurred plate screened onto his colour, on the edge band."""
    wide = blur(plate, wide_sigma)
    wrapped = him * (1 - share) + (1 - (1 - him) * (1 - wide)) * share
    return picture * (1 - band[..., None]) + wrapped * band[..., None]


def box_of(mask):
    """[x0, y0, x1, y1] of a boolean picture, x1 and y1 one past the last pixel; None when it is empty."""
    rows, cols = np.flatnonzero(mask.any(axis=1)), np.flatnonzero(mask.any(axis=0))
    if len(rows) == 0:
        return None
    return [int(cols[0]), int(rows[0]), int(cols[-1]) + 1, int(rows[-1]) + 1]


def ranges_of(frames):
    out = []
    for f in frames:
        if out and f == out[-1][1] + 1:
            out[-1][1] = f
        else:
            out.append([f, f])
    return out


def range_words(ranges, most=4):
    """Stretches of frames as words: [[3, 5], [9, 9]] is "3 to 5, 9" (maskIn.mjs maskInRangeWords)."""
    words = [f"{a}" if a == b else f"{a} to {b}" for a, b in ranges[:most]]
    return ", ".join(words) + (f", and {len(ranges) - most} more" if len(ranges) > most else "")


def base_gaps(px):
    """The frames on which nothing was carried up to his base, between frames on which it was (numbered from 1).
    `px` is the pixels changed on every frame."""
    on = [n for n, v in enumerate(px, start=1) if v > 0]
    return [n for n in range(on[0], on[-1]) if px[n - 1] == 0] if on else []


def base_left(record):
    """What carrying his shadow up to his base left undone on this render, in sentences, from its record; "" when
    nothing (maskIn.mjs maskInShadowBaseLeft writes the same sentences; maskIn.test.ts holds the two together)."""
    said = []
    beyond, higher, gaps = record.get("beyond") or {}, record.get("higher") or {}, record.get("gaps") or {}
    count = lambda n: f"{n} frame{'' if n == 1 else 's'}"
    if beyond.get("frames"):
        said.append(f"On {count(beyond['frames'])} his shadow starts further under part of his base than the most rows (in up to {beyond['columns_most']} columns): lit floor is left there, and a larger shadow_base carries further.")
    if higher.get("frames"):
        said.append(f"On {count(higher['frames'])} part of his lower outline ends more than the most rows above his lowest row with his shadow starting under it (in up to {higher['columns_most']} columns): it was not taken for his base. "
                    f"If it is his base, lit floor is left there and a larger shadow_base takes it; an arm held out over his shadow is counted here too. The most rows are a share of {BASE_WIDTH}.")
    if gaps.get("frames"):
        said.append(f"On {count(gaps['frames'])} ({range_words(gaps['frames_list'])}) nothing was carried, between frames on which it was: look at them. A solid patch of matte under him on a frame becomes his lowest row there and switches it off for that frame.")
    return " ".join(said)


def crop_box(head, matte_box, width, height):
    """The head crop's box in the frame: the head's own box with CROP_MARGIN of it on every side. With no
    head measured it is the top third of his matte's box. Returns ([x0, y0, x1, y1], where it came from)."""
    if head is not None:
        x0, y0, x1, y1 = head
        source = "the head's box from the take's matte, put through the camera"
    else:
        x0, y0, x1, y1 = matte_box[0], matte_box[1], matte_box[2], matte_box[1] + (matte_box[3] - matte_box[1]) / 3.0
        source = "the top third of his matte's box: no head was measured on that frame"
    mx, my = max(CROP_MIN / 2.0, CROP_MARGIN * (x1 - x0)), max(CROP_MIN / 2.0, CROP_MARGIN * (y1 - y0))
    box = [int(max(0, np.floor(x0 - mx))), int(max(0, np.floor(y0 - my))), int(min(width, np.ceil(x1 + mx))), int(min(height, np.ceil(y1 + my)))]
    if box[2] - box[0] < 2 or box[3] - box[1] < 2:
        box = [0, 0, width, height]
        source = "the whole frame: the head's box is outside it"
    return box, source


def closest_frame(faces, scales, present):
    """The guide frame where he is largest: his face widest, or with no face measured the take's pixels
    largest. Only frames where his matte is in the picture count. Returns (frame, why)."""
    best, why = None, None
    for values, words in ((faces, "his face is widest"), (scales, "the take's pixels are largest: no face was measured")):
        rows = [(v, -n) for n, v in enumerate(values, start=1) if v is not None and n in present]
        if rows:
            best, why = -max(rows)[1], words
            break
    if best is None:
        best, why = min(present), "the first frame he is in: nothing was measured"
    return best, why


def read_json(path, what):
    try:
        with open(path) as fh:
            return json.load(fh)
    except (OSError, ValueError) as e:
        raise ValueError(f"{what} could not be read ({type(e).__name__})") from e


def count_pictures(path):
    cap = cv2.VideoCapture(path)
    n = 0
    while cap.grab():
        n += 1
    cap.release()
    return n


OCCLUDER_WARNING = ("an object of the plate was drawn in front of him through an occluder matte (options.occluder). That matte was made by a model (the take-matte job) from the plate, not from him: "
                    "where it is wrong, the plate covers a part of him that should show, or he shows through the object. Its edge is a dilate and a feather, the same on every frame. It is a test until the owner judges it.")


def read_occluder_settings(text):
    """The occluder's two numbers, as the worker wrote them (allowlist.mjs maskInCompCommand): feather 0 to 8, dilate 0 to 6 whole."""
    try:
        record = json.loads(text)
    except ValueError:
        raise ValueError("the occluder's settings are not JSON")
    feather, dilate = record.get("feather") if isinstance(record, dict) else None, record.get("dilate") if isinstance(record, dict) else None
    if not isinstance(feather, (int, float)) or isinstance(feather, bool) or not math.isfinite(feather) or feather < 0 or feather > 8:
        raise ValueError("the occluder's feather is not a number from 0 to 8")
    if not isinstance(dilate, int) or isinstance(dilate, bool) or dilate < 0 or dilate > 6:
        raise ValueError("the occluder's dilate is not a whole number from 0 to 6")
    return {"feather": float(feather), "dilate": dilate}


def occluder_alpha(path, width, height, feather, dilate):
    """One frame of the occluder matte of the plate, as the alpha the finished plate is laid back over him with:
    its grey 0..1 (white where the plate's object stands in front of him), grown `dilate` whole pixels (a max
    filter with a disc), then feathered (a Gaussian, sigma `feather` pixels). Same size as the guide's frame."""
    image = cv2.imread(path, cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError(f"the occluder matte's frame {os.path.basename(path)} could not be read")
    if image.shape[:2] != (height, width):
        raise ValueError(f"the occluder matte's frame {os.path.basename(path)} is {image.shape[1]} by {image.shape[0]} and the guide is {width} by {height}")
    grey = image.astype(np.float32).max(axis=2) / 255.0
    if dilate > 0:
        grey = cv2.dilate(grey, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * dilate + 1, 2 * dilate + 1)))
    if feather > 0:
        grey = cv2.GaussianBlur(grey, (0, 0), feather, borderType=cv2.BORDER_REPLICATE)
    return np.clip(grey, 0.0, 1.0)


def occlude(picture, plate, alpha):
    """The finished plate laid back over the finished frame through the occluder's alpha. Where alpha is 0 the
    frame is returned untouched (the same float values), so the proof there is the proof without an occluder."""
    if alpha is None:
        return picture
    a = alpha[..., None]
    out = picture * (1.0 - a) + plate * a
    return np.where(a > 0, out, picture)


def prove_written(card_dir, frames_dir, frames, erode_px, floor=0.0, ceiling=1.0, occluded_at=None):
    """THE PROOF, on what was written. Every written frame is read back from disk and compared with the card
    pass's frame, rounded to 8 bits, on the deep core of his matte (alpha exactly 1, eroded erode_px[n] pixels
    with a square, past the finish's reach). Any difference stops the job with a sentence.

    WHICH ALPHA: the matte the composite used. With `floor` 0 and `ceiling` 1 that is the matte as it came,
    as before. With the matte firmed it is the firmed alpha. Firming only ever makes a solid pixel stay solid,
    so the firmed matte's solid part holds every pixel that was solid as it came, and its deep core holds the
    whole deep core of the matte as it came: every pixel the proof checked before is still checked, and more.
    That is held here on every frame (the job stops if it were ever not so), and the deep core and the plain
    core of the matte as it came are counted beside the proof (pixels_as_it_came, plain_core_px_as_it_came).

    Beside it, and apart from it: what the finish changed inside the PLAIN core (eroded CORE_ERODE_PX), where
    the wrap's band does reach. Returns (proof, deep core pixels a frame, plain core pixels a frame, change).

    OCCLUDER: when `occluded_at` is given (a function of the guide frame), the pixels where the occluder's alpha
    is over 0 are taken out of the deep core, out of the deep core as it came, and out of the plain core whose
    change is measured: there the written picture is the plate's object, laid on purpose. Everywhere else the
    proof is the same proof."""
    proof = {"levels": 0, "frame": None, "pixels": 0, "pixels_as_it_came": 0, "plain_core_px_as_it_came": 0}
    change = {"levels": 0, "frame": None, "pixels": 0, "core_px": 0, "pixels_most": 0, "pixels_most_frame": None, "depth_px": 0.0, "depth_frame": None, "frames": 0, "pixels_all": 0}
    deep_px, core_px = [], []
    for n in range(1, frames + 1):
        colour, alpha_came, solid_came = read_card(os.path.join(card_dir, FRAME_PATTERN % n))
        _alpha, solid = firm_matte(alpha_came, solid_came, floor, ceiling)
        written = cv2.imread(os.path.join(frames_dir, FRAME_PATTERN % n), cv2.IMREAD_COLOR)
        if written is None or written.dtype != np.uint8 or written.shape[:2] != solid.shape:
            raise ValueError(f"the written frame {n} could not be read back to take the proof on")
        apart = np.abs(written[..., ::-1].astype(np.int16) - to8(colour).astype(np.int16)).max(axis=2)
        clear = None if occluded_at is None else ~occluded_at(n)
        deep = core_of(solid, erode_px[n - 1], square=True)
        if clear is not None:
            deep &= clear
        count = int(deep.sum())
        deep_px.append(count)
        proof["pixels"] += count
        if solid is solid_came:
            proof["pixels_as_it_came"] += count
        else:
            deep_came = core_of(solid_came, erode_px[n - 1], square=True)
            if clear is not None:
                deep_came &= clear
            if (deep_came & ~deep).any():
                raise ValueError(f"on frame {n} the deep core of his matte as it came is not inside the deep core of the firmed matte, so the proof would check less than it did before. No report was written and nothing is filed")
            proof["pixels_as_it_came"] += int(deep_came.sum())
        if count:
            most = int(apart[deep].max())
            if most != 0:
                raise ValueError(f"on frame {n} the written picture differs from the card pass's frame by {most} of 255 levels on {int((apart[deep] > 0).sum())} pixels of the deep core of his matte "
                                 f"(alpha 1, eroded {erode_px[n - 1]} px, past the reach of the outline finish). It has to be 0 there. No report was written and nothing is filed")
        core = core_of(solid)
        core_px.append(int(core.sum()))
        proof["plain_core_px_as_it_came"] += core_px[-1] if solid is solid_came else int(core_of(solid_came).sum())
        moved = core & (apart > 0) if clear is None else core & clear & (apart > 0)
        pixels = int(moved.sum())
        if pixels:
            levels = int(apart[moved].max())
            depth = float(depth_inside(solid)[moved].max())
            change["frames"] += 1
            change["pixels_all"] += pixels
            if levels > change["levels"]:
                change.update(levels=levels, frame=n, pixels=pixels, core_px=core_px[-1])
            if pixels > change["pixels_most"]:
                change.update(pixels_most=pixels, pixels_most_frame=n)
            if depth > change["depth_px"]:
                change.update(depth_px=round(depth, 1), depth_frame=n)
    return proof, deep_px, core_px, change


def shapes_line(shapes):
    """His matte's hand-given shapes in one phrase (maskIn.mjs maskInShapesWords line)."""
    cuts = sum(1 for s in shapes if s["op"] == "cut")
    adds = len(shapes) - cuts
    counted = " and ".join(w for w in (f"{cuts} cut{'' if cuts == 1 else 's'}" if cuts else "", f"{adds} add{'' if adds == 1 else 's'}" if adds else "") if w)
    return counted, (f"his matte was changed by {len(shapes)} hand-given shape{'' if len(shapes) == 1 else 's'} ({counted}) before he was laid over the plate: they are not tracked, "
                     "his take's colour pixels are not changed, and it is a test until the owner judges it")


def shape_frames_words(shape):
    """A shape's frames as words (maskIn.mjs shapeFramesWords)."""
    a, b = shape["frames"]
    if shape.get("whole_shot"):
        return "the whole shot"
    return f"guide frame {a}" if a == b else f"guide frames {a} to {b}"


def matte_used(firm_on, firm_words, shapes):
    """Which matte the composite used, in one sentence (maskIn.mjs maskInMatteUsed)."""
    firm = (f"FIRMED, not as it came: the soft edge of his matte was remapped on every frame by itself ({firm_words}) before he was laid over the plate. No temporal step, no median, hold, freeze or re-key. A test until the owner judges it"
            if firm_on else MATTE_AS_IT_CAME)
    if not shapes:
        return firm
    counted = shapes_line(shapes)[0]
    return (f"CHANGED, not as it came: {len(shapes)} hand-given shape{' was' if len(shapes) == 1 else 's were'} ({counted}) laid on his take's matte before the card pass; they are not tracked. "
            + (f"Then {firm}" if firm_on else "No temporal step, no choke, median, hold, freeze or re-key. A test until the owner judges it."))


def read_shapes(path, inputs):
    """mask_in_shapes.py's record, held to the shapes the job gave (inputs.json options.matte_shapes)."""
    asked = ((inputs or {}).get("options") or {}).get("matte_shapes") if inputs else None
    if not path:
        if asked:
            raise ValueError("the job gave matte shapes and no record of laying them was handed to the composite")
        return None
    record = read_json(path, "the record of his matte's shapes")
    said = record.get("shapes") if isinstance(record, dict) else None
    if record.get("applied") is not True or not isinstance(said, list) or not said:
        raise ValueError("the record of his matte's shapes does not say they were laid")
    if inputs is not None:
        if not asked or len(asked) != len(said):
            raise ValueError("the record of his matte's shapes is not of the shapes the job gave")
        for want, got in zip(asked, said):
            if want["op"] != got["op"] or want["polygon"] != got["polygon"] or abs(float(want["feather"]) - float(got["feather"])) > 1e-9:
                raise ValueError("the record of his matte's shapes is not of the shapes the job gave")
    return record


def read_relight(path, inputs):
    """mask_in_relight.py's record, held to the relight the job asked for (inputs.json options.relight): the two
    passes, the crop's corner, the lens and the camera frame. Returns {"asked": False, "applied": False} when the
    job asked for none."""
    asked = ((inputs or {}).get("options") or {}).get("relight") if inputs else None
    if not path:
        if asked:
            raise ValueError("the job asked for his take's light to be brought to the scene's and no record of that step was handed to the composite")
        return {"asked": False, "applied": False}
    record = read_json(path, "the record of his take's relight")
    if not isinstance(record, dict) or record.get("asked") is not True or not isinstance(record.get("applied"), bool):
        raise ValueError("the record of his take's relight does not say whether it was run")
    if inputs is not None:
        if not asked:
            raise ValueError("a record of a relight was given and the job asked for none")
        passes, crop = record.get("passes") or {}, record.get("crop") or []
        same = ((passes.get("normal") or {}).get("asset_id") == asked.get("normal_asset_id") and (passes.get("base_colour") or {}).get("asset_id") == asked.get("base_colour_asset_id")
                and list(crop[:2]) == [asked.get("crop_x"), asked.get("crop_y")] and record.get("camera_frame") == asked.get("camera_frame", 1)
                and abs(float(record.get("take_focal_px", -1)) - float(asked.get("take_focal_px", -2))) < 1e-9)
        if not same:
            raise ValueError("the record of his take's relight is not of the relight the job asked for")
    if record["applied"]:
        proof = record.get("proof") or {}
        if proof.get("written_levels") != 0 or not isinstance(proof.get("multiply_levels"), int) or proof["multiply_levels"] > 1 or not proof.get("pixels"):
            raise ValueError("the record of his take's relight does not carry its proof: the relit frames as written, and his take times the ratio")
    return record


def read_match(path, inputs):
    """What AVT worked out for a render matched to the scene (the claim's record: where each number came from),
    or None. Held to the job's own options: a match record with no match asked, or the other way, is refused."""
    asked = bool(((inputs or {}).get("options") or {}).get("match")) if inputs else None
    if not path:
        if asked:
            raise ValueError("the job asked to match the scene and no match record was handed to the composite")
        return None
    record = read_json(path, "the match record")
    if not isinstance(record, dict) or record.get("asked") is not True or not isinstance(record.get("numbers"), list) or not isinstance(record.get("sky"), dict):
        raise ValueError("the match record does not say what was matched")
    if asked is False:
        raise ValueError("a match record was given and the job did not ask to match the scene")
    return record


def lab_words(lab):
    """A colour as its three CIE Lab numbers, in words a person can read."""
    return f"lightness {lab[0]:g} of 100, green-to-red {lab[1]:+g}, blue-to-yellow {lab[2]:+g}"


def sky_record(settings, measure, sky, touched_px, full_px, frames, width, height, left=None, relit=False):
    """What the report keeps of the plate's sky: whether it was asked, whether the plate had a sky to read, the
    colour measured, the target, the reach and the amount, and how much of the plate the key touched. `left` is
    match_sky's answer when a matched render left the plate's sky as it is: the record then says why, in numbers."""
    if not sky_on(settings):
        return {"asked": False, "applied": False}
    target_rgb = [settings["sky_r"], settings["sky_g"], settings["sky_b"]]
    said = {"asked": True, "applied": sky is not None, "target_rgb": target_rgb, "amount": settings["sky_amount"], "reach": settings["sky_reach"], **measure}
    asked_words = f"red {short(target_rgb[0])}, green {short(target_rgb[1])}, blue {short(target_rgb[2])}"
    if left is not None:
        said.update({"left": left["left"], "apart": round(left["apart"], 2), "chroma": round(left["chroma"], 2), "apart_most": MATCH_SKY_APART, "target_lab": left["target"],
                     "what": f"matched to the scene, the plate's sky was not shifted: {left['words']}. Nothing of the plate was changed for it."})
        return said
    if sky is None:
        said["what"] = (f"a sky colour was asked for ({asked_words}) and the plate has no sky to read: only {measure['smooth_share'] * 100:.1f}% of the pixels looked at "
                        f"(the top {SKY_TOP * 100:g}% of {len(measure['sampled_plate_frames'])} plate frame{'' if len(measure['sampled_plate_frames']) == 1 else 's'}) are smooth, and {SKY_LEAST * 100:g}% is the least. "
                        "Nothing of the plate was changed for it, and the job went on.")
        return said
    pixels = float(width * height)
    share = [round(v / pixels, 5) for v in touched_px]
    middle = (frames + 1) // 2
    said.update({
        "target_lab": sky["target"],
        "shift_lab": [round((t - m) * settings["sky_amount"], 2) for t, m in zip(sky["target"], sky["measured"])],
        "key": {"distance": f"sqrt(da^2 + db^2 + {SKY_LIGHTNESS:g} x dL^2) from the measured sky colour, in CIE Lab", "full_within": round(SKY_INNER * settings["sky_reach"], 3), "none_at": settings["sky_reach"],
                "blur_px": round(SKY_BLUR * min(width, height) / 1080.0, 3), "what": "a key on colour alone, the same rule on every frame: not a shape found frame by frame"},
        "touched": {"what": f"the share of the plate's pixels the key touched on every guide frame (a key of {SKY_TOUCHED:g} or more: the pixel moved by a hundredth of the shift or more), and the share it took fully (a key of 1)",
                    "share": share, "share_full": [round(v / pixels, 5) for v in full_px],
                    "share_at": {"first": share[0], "middle": share[middle - 1], "last": share[-1]}, "share_least": min(share), "share_most": max(share)},
        "what": (f"the plate's sky was brought toward the colour asked ({asked_words}; amount {short(settings['sky_amount'])}, reach {short(settings['sky_reach'])}): keyed pixels moved by key x amount x (target - measured sky colour), "
                 f"before anything else was done to the plate and before he was laid over it. {plate_edge(relit)}"),
        "limits": SKY_LIMITS,
    })
    return said


def sky_band(shift_lab, reach):
    """How steep the sky's shift is beside the key's falloff, from the report's own numbers: (far, width, ratio).
    `far` is the shift in the key's own colour distance (the amount included), `width` the distance over which the
    key falls from whole to nothing, and ratio = SKY_STEEPEST x far / width. Over 1, a colour a little further
    from the sky's middle colour can end up on the other side of one a little nearer: tones reverse where the sky
    grades out of the reach, and a band shows. maskIn.mjs maskInSkyBand does the same arithmetic in the same order."""
    far = math.sqrt(shift_lab[1] * shift_lab[1] + shift_lab[2] * shift_lab[2] + SKY_LIGHTNESS * (shift_lab[0] * shift_lab[0]))
    width = reach * (1.0 - SKY_INNER)
    return far, width, SKY_STEEPEST * far / width


def sky_chroma(lab):
    """How far a CIE Lab colour is from grey: sqrt(a^2 + b^2). maskIn.mjs maskInSkyChroma."""
    return math.sqrt(lab[1] * lab[1] + lab[2] * lab[2])


def sky_cautions(sky_said):
    """Two things to know about a sky shift, each said only when its numbers call for it, and neither stops the
    job. (1) The shift is large beside the key's falloff: a band, with its tones reversed, can show where the sky
    grades out of the reach. (2) The plate's own sky is pale: its colour is nearer grey than the reach, so pale
    stone, white cloth and cloud of about its lightness are within the reach. Worked out from the report's own
    numbers (shift_lab, measured_lab, reach), so maskIn.mjs maskInSkyCautions says the same from the report.
    Each is (the short line for the job's log, the whole sentence for the report)."""
    if not sky_said.get("applied"):
        return []
    said = []
    far, width, ratio = sky_band(sky_said["shift_lab"], sky_said["reach"])
    if ratio > 1.0:
        said.append((f"the sky's shift is large beside the key's falloff ({ratio:.1f} times the most that keeps the sky's tones in order): a band can show where the sky grades out of the reach. Look at the sky from top to horizon",
                     f"the sky's shift is large beside the key's falloff: the keyed colour moves {far:.1f} (in the key's own colour distance, the amount included) while the key falls from whole to nothing over {width:.1f}, "
                    f"{ratio:.1f} times the most that keeps the sky's tones in order. Where the sky grades out of the reach, toward a horizon or a cloud, its tones can reverse and a band can show: look at the sky from top to horizon. "
                    "A smaller sky_amount makes it gentler; so does a wider sky_reach, which takes in more of the plate."))
    chroma = sky_chroma(sky_said["measured_lab"])
    if chroma < sky_said["reach"]:
        said.append((f"the plate's sky is pale ({chroma:.1f} from grey, reach {short(sky_said['reach'])}): stone, white cloth and cloud of about its lightness are within the reach and were shifted with it",
                     f"the plate's sky is pale (its colour is {chroma:.1f} from grey, and the reach is {short(sky_said['reach'])}): stone, white cloth and cloud of about its lightness are within the reach and were shifted with it. Look at the stills."))
    return said


def sky_line(settings, sky_said):
    """The plate's sky in one phrase (maskIn.mjs maskInSkyLine says the same from the report)."""
    if not sky_on(settings):
        return "the plate's sky is left as it is"
    if sky_said and sky_said.get("left") == "pale":
        return "the plate's sky is left as it is: it is not the scene's, and it is pale, so a shift would also move pale stone and white cloth"
    if sky_said and sky_said.get("left") == "within":
        return f"the plate's sky is left as it is: it is within {MATCH_SKY_APART:g} of the scene's"
    if not sky_said or not sky_said.get("applied"):
        return "a sky colour was asked for and the plate has no sky to read: its sky is left as it is"
    return (f"the plate's sky was brought toward the colour asked (red {short(settings['sky_r'])}, green {short(settings['sky_g'])}, blue {short(settings['sky_b'])}; "
            f"amount {short(settings['sky_amount'])}, reach {short(settings['sky_reach'])}), a colour shift on the plate and a test until the owner judges it")


def his_pixels(settings, change, grain_on, shapes=None, sky_said=None, relight=None, carried=False):
    """What this job does to his pixels, said once. maskIn.mjs maskInHisPixels says the same from the report."""
    if change["levels"]:
        band = (f"the outline step changed his pixels by up to {change['levels']} of 255 levels in a band reaching {change['depth_px']:g} px inside his outline "
                f"({change['pixels']} of {change['core_px']} pixels of the 3 px solid core on frame {change['frame']}); deeper than that the written frames hold the card pass's pixels to the level (the proof)")
    else:
        band = "the outline step changed no pixel inside the 3 px solid core of his matte; there the written frames hold the card pass's pixels to the level (the proof)"
    outline = []
    if settings["edge_colour"] > 0:
        outline.append("edge pixels take the colour of his own neighbouring pixels")
    if settings["wrap"] > 0:
        outline.append("a light wrap of the blurred plate goes on his edge band")
    relit = relight if relight and relight.get("asked") else None
    contact_line = [f"a contact shadow was laid on the plate under his lower outline (contact {short(settings['contact'])}), a test until the owner judges it"] if contact_on(settings) else []
    return {
        "model": ("no model runs in this job and nothing of him is generated; the relight read two passes a separate tool made from his take before the job" if relit and relit.get("applied")
                  else "no model touches him and nothing of him is generated"),
        **({"light": relit_line((relit.get("look") or {}).get("saturation", 1)) if relit.get("applied") else NOT_RELIT_LINE} if relit else {}),
        "resampled_times": 1,
        "resampled_by": "the card pass: his take is sized and positioned to follow the camera, once (card_resample)",
        "matte": "; ".join(([shapes_line(shapes)[1]] if shapes else []) + [
            (f"the soft edge of his matte was firmed (matte floor {short(settings['matte_floor'])}, ceiling {short(settings['matte_ceiling'])}) before he was laid over the plate: this is not the matte as it came, and it is a test until the owner judges it"
             if matte_firmed(settings) else ("his matte is otherwise used as the shapes leave it" if shapes else "his matte is used as it came"))]),
        "plate": "; ".join(([sky_line(settings, sky_said)] if sky_on(settings) else []) + [
            (f"the plate was brought to his white (red {short(settings['scene_gain_r'])}, green {short(settings['scene_gain_g'])}, blue {short(settings['scene_gain_b'])}, in linear light)" if gain_on(settings) else "the plate is laid as it was decoded: no gain"),
            (f"his shadow was laid on the plate (shadow {short(settings['shadow'])}, the sun {short(settings['shadow_soft'])} degrees wide), a test until the owner judges it" if shadow_on(settings) else "no shadow of him is laid on the plate"),
        ] + ([base_line(settings)] if carried and shadow_on(settings) and shadow_base_on(settings) else []) + contact_line) + (". " + plate_edge(bool(relit and relit.get("applied"))) if gain_on(settings) or shadow_on(settings) or contact_on(settings) or bool(sky_said and sky_said.get("applied")) else ""),
        "outline": "; ".join(outline) if outline else "the outline step is off",
        "changed_by_the_finish": band,
        "then": ("one film grain over the whole frame, then one encode" if grain_on else "one encode, with no grain") + ". The encode stores colour at half resolution (4:2:0), as a delivery file does.",
        "before": "his take's file is decoded to RGB once, at its own size",
    }


def grain_pass(frames_dir, out_dir, frames, settings, height, ffmpeg):
    """ONE grain, last, over the whole frame: film_grain.py as it is. The frames reach it through a file that
    loses nothing (FFV1), so the grained file is the only encode his pixels meet. Returns what was run."""
    lossless, done = os.path.join(out_dir, "comp.mkv"), os.path.join(out_dir, "finished.mp4")
    size = px_here(settings["grain_size"], height)
    env = dict(os.environ)
    if os.path.isabs(ffmpeg):
        env["PATH"] = os.path.dirname(ffmpeg) + os.pathsep + env.get("PATH", "")
    quiet = [ffmpeg, "-hide_banner", "-nostdin", "-v", "error", "-y"]
    subprocess.run(quiet + ["-framerate", str(FPS), "-start_number", "1", "-i", os.path.join(frames_dir, FRAME_PATTERN), "-an", "-c:v", "ffv1", "-pix_fmt", "bgr0", lossless], check=True, env=env)
    ran = subprocess.run([sys.executable, "-I", GRAIN, lossless, done, "--strength", f"{settings['grain']:g}", "--size", f"{size:.4f}", "--vignette", f"{settings['vignette']:g}"],
                         check=True, env=env, capture_output=True, text=True)
    os.remove(lossless)
    if not os.path.exists(done) or os.path.getsize(done) < 1000:
        raise ValueError("the grain step wrote no file")
    got = count_pictures(done)
    if got != frames:
        raise ValueError(f"the grained file has {got} pictures and the guide has {frames}")
    return {"file": "finished.mp4", "by": "film_grain.py, unchanged: a new random field on every frame, strongest in the mid-tones, over the whole frame",
            "strength": settings["grain"], "size_px_at_3840": settings["grain_size"], "size_px_here": round(size, 4), "vignette": settings["vignette"],
            "through": "a lossless FFV1 file, so the grained file is the one encode", "said": (ran.stdout or "").strip().splitlines()[:1]}


def run(args):
    started = time.time()
    settings = read_settings(args.settings)
    card_report = read_json(os.path.join(args.card, "card.json"), "the card pass's record")
    conform = read_json(args.conform, "the plate's conform")
    inputs = read_json(args.inputs, "the record of the inputs") if args.inputs else None
    shapes_record = read_shapes(args.shapes, inputs)
    shape_list = shapes_record["shapes"] if shapes_record else []
    relight = read_relight(getattr(args, "relight", ""), inputs)
    edge_words = plate_edge(relight.get("applied") is True)      # what a plate step does to him, said for this job
    match = read_match(getattr(args, "match", ""), inputs)
    occ_dir = getattr(args, "occluder", "") or ""
    occ_settings = read_occluder_settings(args.occluder_settings) if occ_dir else None
    if bool(occ_dir) != bool(getattr(args, "occluder_settings", "") or ""):
        raise ValueError("the occluder needs both its decoded frames and its settings")
    occ_input = (inputs or {}).get("occluder") if isinstance(inputs, dict) else None
    if occ_dir and not isinstance(occ_input, dict):
        raise ValueError("an occluder was given and the record of the inputs does not name it")
    if card_report.get("rendered") is not True or card_report.get("pass") != "card":
        raise ValueError("the card pass was not rendered")
    frames, width, height = int(card_report["frames"]), int(card_report["width"]), int(card_report["height"])
    person = card_report["person"]
    shown = conform.get("frames")
    if not isinstance(shown, list) or len(shown) != frames or not all(isinstance(v, int) and not isinstance(v, bool) and v >= 1 for v in shown):
        raise ValueError(f"the plate's conform does not give a plate frame for each of the guide's {frames} frames")
    if conform.get("width") != width or conform.get("height") != height:
        raise ValueError("the plate's conform is for another frame size than the card pass")
    for n in range(1, frames + 1):
        if not os.path.isfile(os.path.join(args.card, FRAME_PATTERN % n)):
            raise ValueError(f"his card's frame {n} is missing")
    for number in sorted(set(shown)):
        if not os.path.isfile(os.path.join(args.plate, FRAME_PATTERN % number)):
            raise ValueError(f"the plate's frame {number} was not decoded")
        if occ_dir and not os.path.isfile(os.path.join(occ_dir, FRAME_PATTERN % number)):
            raise ValueError(f"the occluder matte's frame {number} (the plate's frame {number}) was not decoded")
    # the occluder's alpha on a guide frame: the matte's frame for the plate frame that guide frame shows (the plate's own pairing)
    occluder_at = None
    if occ_dir:
        def occluder_at(n):
            return occluder_alpha(os.path.join(occ_dir, FRAME_PATTERN % shown[n - 1]), width, height, occ_settings["feather"], occ_settings["dilate"])
    shadow_report = None
    if shadow_on(settings):
        if not args.shadow:
            raise ValueError("the finish asks for his shadow and the shadow pass was not run")
        shadow_report = read_json(os.path.join(args.shadow, "shadow.json"), "the shadow pass's record")
        if shadow_report.get("rendered") is not True or shadow_report.get("pass") != "shadow" or shadow_report.get("frames") != frames or shadow_report.get("width") != width or shadow_report.get("height") != height:
            raise ValueError("the shadow pass is not of this guide's frames at this guide's size")
        if abs(float((shadow_report.get("sun") or {}).get("soft_degrees", -1)) - settings["shadow_soft"]) > 1e-6:
            raise ValueError("the shadow pass was rendered with another width of sun than the finish asks for")
        for n in range(1, frames + 1):
            if not os.path.isfile(os.path.join(args.shadow, SHADOW_PATTERN % n)):
                raise ValueError(f"the shadow pass's frame {n} is missing")
    elif args.shadow:
        raise ValueError("a shadow pass was given and the finish asks for no shadow")
    # S: only when asked, the plate's own sky colour, measured once for the render, before any frame is laid
    sky, sky_measure, sky_px, sky_full, sky_left, sky_rule = None, None, [], [], None, None
    if sky_on(settings):
        say(0.0, "reading the plate's own sky colour")
        sky_measure = measure_sky(args.plate, shown, width, height)
        if sky_measure["found"]:
            target = [round(float(v), 2) for v in rgb_to_lab(np.array([settings["sky_r"], settings["sky_g"], settings["sky_b"]], np.float32))]
            sky = {"measured": sky_measure["measured_lab"], "target": target, "amount": settings["sky_amount"], "reach": settings["sky_reach"]}
            # matched to the scene, a sky colour that came from the set's light record is applied by the rule: only a
            # plate sky that is far from the scene's AND strong enough in colour to key is shifted. A sky colour given
            # on the render is applied as asked.
            if match is not None and (match.get("sky") or {}).get("from") == FROM_RECORD:
                sky_rule = {**match_sky(sky["measured"], target, settings["sky_reach"]), "target": target}
                if not sky_rule["shift"]:
                    sky, sky_left = None, sky_rule
    # matched to the scene with no scene gain given on the render: the gain is worked out for THIS plate, from its
    # own sky (after any sky shift) and the scene's sky as it should read in the finished frame. One number on all
    # three channels, never over 1. A plate with no sky to read keeps the numbers the claim handed (the record's
    # three gains, or none).
    gain_rule = (match or {}).get("gain") if isinstance((match or {}).get("gain"), dict) else None
    gain_said = None
    if gain_rule is not None and gain_rule.get("rule") == "computed":
        if sky_measure is None:
            say(0.0, "reading the plate's own sky colour")
            sky_measure = measure_sky(args.plate, shown, width, height)
        if sky_measure["found"]:
            before = [float(v) for v in sky_measure["measured_lab"]]
            after = before if sky is None else [round(b + sky["amount"] * (t - b), 2) for b, t in zip(before, sky["target"])]
            gain_said = {"found": True, "plate_sky_lab": before, "plate_sky_after_lab": after, "shifted": sky is not None, **match_gain(after, gain_rule["target_rgb"])}
            settings = {**settings, "scene_gain_r": gain_said["gain"], "scene_gain_g": gain_said["gain"], "scene_gain_b": gain_said["gain"]}
        else:
            fallback = gain_rule.get("fallback") or {}
            used = "the gains of the set's light record were used" if fallback.get("from") == FROM_RECORD else "no gain was applied (the record gives none)"
            gain_said = {"found": False, "used": list(gain_of(settings)), "from": fallback.get("from"), "words": f"the plate has no sky to read, so its gain could not be worked out: {used}"}
    gain = gain_of(settings) if gain_on(settings) else None
    frames_dir = os.path.join(args.out, "frames")
    os.makedirs(frames_dir, exist_ok=True)

    wide_here = px_here(WIDE_BLUR_PX, height)
    ec_px = []
    scales, faces = person["take_px_scale"], person["face"]["px"]
    boxes, solid_share, edge_px, erode_px, reach_px, cut_px = [], [], [], [], [], []
    body_apart = {"levels": 0, "frame": None}
    shadow_px, shadow_dark = [], []
    base_rows, base_px, base_most, base_beyond, base_higher = [], [], [], [], []
    contact_px, contact_reach = [], []
    occ_covered, occ_px = [], []
    floor, ceiling, firm_on = settings["matte_floor"], settings["matte_ceiling"], matte_firmed(settings)
    firm_words = f"matte floor {short(floor)}, ceiling {short(ceiling)}"
    for n in range(1, frames + 1):
        colour, alpha, solid = read_card(os.path.join(args.card, FRAME_PATTERN % n))
        if alpha.shape != (height, width):
            raise ValueError(f"his card's frame {n} is {alpha.shape[1]} by {alpha.shape[0]} and the guide is {width} by {height}")
        # 0: only when asked, the soft edge of his matte firmed. Every step below reads the matte as it is used.
        # With the floor at 0 and the ceiling at 1 these are the very arrays the card pass gave: the matte as it came.
        alpha, solid = firm_matte(alpha, solid, floor, ceiling)
        plate = read_plate(os.path.join(args.plate, FRAME_PATTERN % shown[n - 1]), width, height)
        # S: only when asked and only when the plate has a sky to read, its sky brought toward the colour asked. His pixels are not read here
        if sky is not None:
            plate, key = sky_shift(plate, sky)
            sky_px.append(int((key >= SKY_TOUCHED).sum()))
            sky_full.append(int((key >= SKY_FULL).sum()))
        # P: only when asked, the plate brought to his white and his shadow laid on it, in linear light. His pixels are not read here
        factor = read_factor(os.path.join(args.shadow, SHADOW_PATTERN % n), width, height) if shadow_report else None
        if factor is not None:
            # B: only when asked, his shadow carried up to his base where his base is not level in his take: on the
            # factor, under the lowest pixel of his matte in a column. His pixels are not read here
            if shadow_base_on(settings):
                factor, carried_rows, carried_px, most_rows, beyond, higher = base_fill(factor, alpha, settings["shadow_base"])
                base_rows.append(carried_rows)
                base_px.append(carried_px)
                base_most.append(most_rows)
                base_beyond.append(beyond)
                base_higher.append(higher)
            shadow_px.append(int((factor < SHADOW_IN).sum()))
            shadow_dark.append(round(float(settings["shadow"] * (1.0 - float(factor.min()))), 4))
        plate = plate_finish(plate, gain, settings["shadow"], factor)
        # C: only when asked, a contact shadow on the plate directly under his lower outline. His pixels are not read here
        if contact_on(settings):
            band, reach = contact_band(alpha)
            contact_px.append(0 if band is None else int((band > 0.01).sum()))
            contact_reach.append(reach)
            if band is not None:
                plate = contact_darken(plate, band, settings["contact"])
        body = alpha >= BODY
        # 1: the plain composite. Where his matte is 0.98 to 1 the plate shows through him: how much is measured
        through = most_apart(over(colour, alpha, plate), colour, body)
        if through > body_apart["levels"]:
            body_apart["levels"], body_apart["frame"] = through, n
        # 2: the outline finish, and the frame written
        scale = scales[n - 1]
        ec_here = 0.0 if scale is None else settings["edge_colour"] * float(scale)
        ec_px.append(round(ec_here, 4))
        him, changed = edge_colour(colour, alpha, ec_here)
        picture = over(him, alpha, plate)
        if settings["wrap"] > 0 and scale is not None:
            picture = wrap_onto(picture, him, plate, edge_band(alpha, float(scale)), settings["wrap"], wide_here)
        # O: only when asked, the finished plate laid back over the finished frame through the occluder matte (the
        # plate's object in front of him). After the edge colour and the wrap, before the frame is written and the proof
        if occluder_at is not None:
            occ = occluder_at(n)
            picture = occlude(picture, plate, occ)
            occ_covered.append(int((core_of(solid) & (occ > 0)).sum()))
            occ_px.append(int((occ > 0).sum()))
        if not cv2.imwrite(os.path.join(frames_dir, FRAME_PATTERN % n), cv2.cvtColor(to8(picture), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_PNG_COMPRESSION, 3]):
            raise ValueError(f"frame {n} could not be written")
        boxes.append(box_of(alpha >= 0.5))
        body_count = int(body.sum())
        solid_share.append(None if body_count == 0 else round(float(solid.sum()) / body_count, 5))
        edge_px.append(changed)
        reach_px.append(max(finish_reach(settings, scale).values()))
        erode_px.append(proof_erode(settings, scale))
        cut_px.append(cut_to_black(colour, alpha, scale))
        say(0.8 * n / frames, f"him over the plate, frame {n} of {frames}")

    present = [n for n in range(1, frames + 1) if boxes[n - 1] is not None]
    if not present:
        raise ValueError(f"his card is in the picture on none of the guide's {frames} frames: there is nobody to mask in. Check where the guide's camera looks and where the card stands")
    # 3 and 4: the proof, on the frames as they were written, and what the finish did nearer his outline
    say(0.82, "reading the written frames back for the proof")
    proof, deep_px, core_px, change = prove_written(args.card, frames_dir, frames, erode_px, floor, ceiling, None if occluder_at is None else (lambda n: occluder_at(n) > 0))
    # the two stops are taken on the matte AS IT CAME, firmed or not: firming a matte does not stand in for a
    # matte with a solid body. With the matte as it came these are the same two counts as before.
    firmed_too = ". Firming the matte does not stand in for a solid matte: the proof still needs the matte as it came to be solid that deep" if firm_on else ""
    if proof["plain_core_px_as_it_came"] == 0:
        raise ValueError("his matte is solid nowhere (no pixel of it is alpha 1 with 3 pixels of alpha 1 round it), so there is no core to prove his pixels on. Check the matte asset is the take's matte, white where he is" + firmed_too)
    if proof["pixels_as_it_came"] == 0:
        raise ValueError(f"the solid part of his matte is too thin to take the proof on: with a wrap of {settings['wrap']:g} the outline finish reaches up to {max(reach_px)} pixels inside his outline, and no pixel of him is that deep on any frame. "
                         "Queue it with the wrap at 0, or frame him closer" + firmed_too)
    no_core = [n for n in range(1, frames + 1) if boxes[n - 1] is not None and deep_px[n - 1] == 0]
    print(f"MASKIN proof: the written pre-grain frames, read back from disk, differ from the card pass's frames by at most {proof['levels']} of 255 levels on the deep core of his matte "
          f"(alpha 1, eroded {min(erode_px)} to {max(erode_px)} px, past the reach of the outline finish): {proof['pixels']} pixels checked on {sum(1 for v in deep_px if v > 0)} of {frames} frames"
          + (f". The core is the firmed matte's; it holds the whole deep core of the matte as it came ({proof['pixels_as_it_came']} pixels)" if firm_on else ""), flush=True)
    if change["levels"]:
        print(f"MASKIN finish: nearer his outline the outline finish changed his card's pixels by up to {change['levels']} of 255 levels: {change['pixels']} of {change['core_px']} pixels of the 3 px core on frame {change['frame']}, "
              f"reaching {change['depth_px']:g} px inside his outline", flush=True)

    # the stills: the frames as written, before the grain and before any encode
    stills = []
    for label, n in zip(STILLS, (1, (frames + 1) // 2, frames)):
        name = f"still_{label}.png"
        shutil.copyfile(os.path.join(frames_dir, FRAME_PATTERN % n), os.path.join(args.out, name))
        stills.append({"label": label, "frame": n, "file": name})
    # his head at the closest frame, cut out as it is (no resize), so the ear and the edge can be judged on the plate
    near, why = closest_frame(faces, scales, set(present))
    box, box_from = crop_box(person["head_px"][near - 1], boxes[near - 1], width, height)
    frame = cv2.imread(os.path.join(frames_dir, FRAME_PATTERN % near), cv2.IMREAD_COLOR)
    if not cv2.imwrite(os.path.join(args.out, HEAD_STILL), frame[box[1]:box[3], box[0]:box[2]]):
        raise ValueError("the head still could not be written")
    head_still = {"file": HEAD_STILL, "frame": near, "why_this_frame": why, "box_px": box, "box_from": box_from, "width": box[2] - box[0], "height": box[3] - box[1],
                  "face_px": faces[near - 1], "take_px_scale": scales[near - 1], "resized": False}
    # the same crop with every pixel the outline step touched marked: what the finish touched at his ear
    _colour, came_alpha, came_solid = read_card(os.path.join(args.card, FRAME_PATTERN % near))
    near_alpha, _solid = firm_matte(came_alpha, came_solid, floor, ceiling)
    repainted = repainted_by_edge_colour(near_alpha, ec_px[near - 1])
    inside_after = max(2.0, INSIDE_TAKE_PX * float(scales[near - 1] or 1.0))
    inside = repainted & (depth_inside(near_alpha >= SOFT) > inside_after)
    marked = frame.copy()
    marked[repainted] = MARK[::-1]
    if not cv2.imwrite(os.path.join(args.out, HEAD_STILL_TOUCHED), marked[box[1]:box[3], box[0]:box[2]]):
        raise ValueError("the marked head still could not be written")
    crop = (slice(box[1], box[3]), slice(box[0], box[2]))
    head_still["outline_touched"] = {
        "file": HEAD_STILL_TOUCHED,
        "what": "the same crop with every pixel the outline step touched marked magenta. There, edge pixels take the colour of his own neighbouring pixels: every pixel at or under alpha 0.98 next to his body, which is his outer edge and any part inside him his matte holds under 0.98 (an ear, an earring, glasses)",
        "marked_rgb": list(MARK), "edge_colour_px_here": ec_px[near - 1],
        "pixels": int(repainted[crop].sum()), "pixels_inside": int(inside[crop].sum()), "inside_after_px": round(inside_after, 2),
        "inside_means": f"more than {INSIDE_TAKE_PX:g} take pixels ({inside_after:.1f} px here) from the outside of his matte: not his outer edge",
        "pixels_inside_whole_frame": int(inside.sum()),
    }
    # how wide his soft edge is at his head on that frame, in pixels of his take, on the matte as it was used
    most_scale = max((v for v in scales if v is not None), default=None)
    edge_take_px = soft_edge_width(near_alpha, scales[near - 1], crop)
    edge_from = "the head crop of the closest frame"
    if edge_take_px is None:
        edge_take_px, edge_from = soft_edge_width(near_alpha, scales[near - 1]), "the whole of the closest frame: the head crop holds no clear pixel beside his edge"
    soft_edge = {
        "what": f"how wide the soft edge of his matte is (alpha {SOFT:g} to {EDGE_SOLID:g}), in pixels of his take, on the matte as it was used: the middle distance from a clear pixel that touches his soft edge to the nearest nearly solid pixel, less one. Measured from outside him, so a soft part inside him does not count",
        "take_px": edge_take_px, "frame": near, "from": edge_from if edge_take_px is not None else "not measured: nothing to measure on the closest frame",
        "px_at_most": None if edge_take_px is None or most_scale is None else band_px(edge_take_px, most_scale),
    }
    # what firming did to his matte at his head on that frame: counted on the matte as it came against the matte as it was used
    if firm_on:
        mid = (floor + ceiling) / 2.0
        moves = "outward" if mid < 0.5 - 1e-9 else "inward" if mid > 0.5 + 1e-9 else "nowhere"
        at_head, whole_frame = firm_counts(came_alpha, came_solid, near_alpha, crop), firm_counts(came_alpha, came_solid, near_alpha)
        firmed = {
            "applied": True, "floor": floor, "ceiling": ceiling, "rule": FIRM_RULE,
            "what": f"the soft edge of his matte was firmed ({firm_words}): matte values at or under {short(floor)} are clear and values at or over {short(ceiling)} are solid. This is NOT the matte as it came. It is a test until the owner judges it.",
            "edge_line_at": round(mid, 4), "edge_moves": moves,
            "edge_moves_words": (f"the half-way line of his edge now sits where the matte as it came was {short(mid)}: "
                                 + {"outward": "his outline is a little larger than the matte as it came draws it", "inward": "his outline is a little smaller than the matte as it came draws it, which is what a choke does",
                                    "nowhere": "his outline sits where the matte as it came draws it"}[moves]),
            "floor_cuts": "a floor over 0 makes the faintest part of his soft edge clear, which is what a choke does to that part" if floor > 0 else "the floor is 0: nothing of his soft edge was made clear",
            "risk": FIRM_RISK,
            "head_still": {"frame": near, "box_px": box, **at_head,
                           "what": "in the head crop of the closest frame: pixels of his matte that were part-clear as it came (alpha over 0 and under 1), how many of them firming made solid, how many it made clear, and how many are still part-clear"},
            "closest_frame": {"frame": near, **whole_frame},
        }
        print(f"MASKIN matte: the soft edge of his matte was firmed ({firm_words}). This is not the matte as it came. In the head crop on frame {near}, {at_head['to_solid']} pixels went from part-clear to solid and {at_head['to_clear']} from part-clear to clear, "
              f"of {at_head['part_clear']} part-clear pixels. A test until the owner judges it", flush=True)
    else:
        firmed = {"applied": False, "floor": floor, "ceiling": ceiling, "what": "matte_floor 0 and matte_ceiling 1: the matte is used as it came"}

    # the plate's sky, said as numbers and in words: asked or not, found or not, and what the key touched
    sky_said = sky_record(settings, sky_measure, sky, sky_px, sky_full, frames, width, height, sky_left, relight.get("applied") is True)
    if sky_said["applied"]:
        at = sky_said["touched"]["share_at"]
        print(f"MASKIN sky: the plate's sky brought toward red {short(settings['sky_r'])}, green {short(settings['sky_g'])}, blue {short(settings['sky_b'])} (amount {short(settings['sky_amount'])}, reach {short(settings['sky_reach'])}). "
              f"Its own sky measured as {lab_words(sky_said['measured_lab'])}. The key touched {at['first'] * 100:.1f}%, {at['middle'] * 100:.1f}% and {at['last'] * 100:.1f}% of the plate on the first, middle and last frame. "
              "A colour shift on the plate only, no clouds drawn. A test until the owner judges it", flush=True)
        for brief, _whole in sky_cautions(sky_said):
            print(f"MASKIN sky: {brief}", flush=True)
    elif sky_said.get("left"):
        print(f"MASKIN sky: matched to the scene, the plate's sky was not shifted: {sky_left['words']}", flush=True)
    elif sky_said["asked"]:
        print(f"MASKIN sky: a sky colour was asked for and the plate has no sky to read ({sky_said['smooth_share'] * 100:.1f}% of the top of the plate is smooth; {SKY_LEAST * 100:g}% is the least). Nothing of the plate was changed for it", flush=True)

    # what was done to the plate, said as numbers and in words
    scene_gain = {"applied": gain is not None, "rgb": list(gain_of(settings))}
    if gain is not None:
        gw = f"red {short(gain[0])}, green {short(gain[1])}, blue {short(gain[2])}"
        scene_gain.update({
            "what": f"the plate was brought to his white: each of its channels multiplied in linear light ({gw}), before {'his shadow and before ' if shadow_report else ''}he was laid over it. {edge_words}",
            "chain": f"the chain's step 1 of the finish (the scene to his white), moved onto the plate. The chain's own numbers ({', '.join(f'{v:g}' for v in CHAIN_SCENE_GAIN)}) were read off the Blender terrace plate, not off this plate: no number is a rule, and the step is off unless a render asks for it.",
            "chain_numbers": list(CHAIN_SCENE_GAIN),
            "transfer": "sRGB to linear light, times the gain, back to sRGB, as crane_finish.py scene_to_his_white; kept in floating point until the frame is written",
        })
        print(f"MASKIN plate: brought to his white ({gw}), in linear light, on the plate only. A test until the owner judges it", flush=True)
    if shadow_report:
        sun = shadow_report.get("sun") or {}
        present_shadow = [n for n, v in enumerate(shadow_px, start=1) if v > 0]
        middle = (frames + 1) // 2
        shadow = {
            "applied": True, "strength": settings["shadow"], "soft_degrees": settings["shadow_soft"],
            "what": f"his shadow was laid on the plate (shadow {short(settings['shadow'])}, the sun {short(settings['shadow_soft'])} degrees wide): the plate multiplied in linear light by 1 - shadow x (1 - factor), before he was laid over it. {edge_words}",
            "sun": {"elevation": sun.get("elevation"), "azimuth": sun.get("azimuth"), "direction": sun.get("direction"), "from": sun.get("from")},
            "ground": shadow_report.get("ground"),
            "set_in_pass": shadow_report.get("set_in_pass"),
            "caster": {"what": SHADOW_CASTER, **{k: (shadow_report.get("caster") or {}).get(k) for k in ("at", "card_heading", "turned_to", "turn_degrees", "pivot", "shape")}},
            "factor": shadow_report.get("factor"),
            "in_shadow": {"what": f"pixels of the frame where the factor is under {SHADOW_IN:g}: his outline takes more than half the sun's light there", "px": shadow_px, "frames": len(present_shadow),
                          "frames_list": ranges_of(present_shadow), "px_at": {"first": shadow_px[0], "middle": shadow_px[middle - 1], "last": shadow_px[-1]}, "darkest": shadow_dark},
            "seconds": (shadow_report.get("timings") or {}).get("seconds"),
            "pass": {k: shadow_report.get(k) for k in ("engine", "blender", "samples", "shadow_rays", "smoothing")},
            "limits": SHADOW_LIMITS,
        }
        print(f"MASKIN shadow: his shadow laid on the plate (shadow {short(settings['shadow'])}, sun {short(settings['shadow_soft'])} degrees wide, elevation {sun.get('elevation')}, azimuth {sun.get('azimuth')}, from the guide's set plan): "
              f"in the picture on {len(present_shadow)} of {frames} frames; {shadow_px[0]}, {shadow_px[middle - 1]} and {shadow_px[-1]} pixels on the first, middle and last. A test until the owner judges it", flush=True)
        # his shadow carried up to his base, said as numbers: only when asked
        if shadow_base_on(settings):
            share = settings["shadow_base"]
            on = [n for n, v in enumerate(base_px, start=1) if v > 0]
            short_of = [n for n, v in enumerate(base_beyond, start=1) if v > 0]
            above = [n for n, v in enumerate(base_higher, start=1) if v > 0]
            between = base_gaps(base_px)
            rows_most = max(base_rows)
            rows_frame = base_rows.index(rows_most) + 1
            shadow["base"] = {
                "asked": True, "applied": bool(on), "share": share,
                "what": (f"his shadow was carried up to his base (shadow_base {short(share)}): in each column of his base where his shadow starts under it, the floor between the two was given {BASE_GIVEN}, and the first rows of his shadow lighter than that were darkened to it. "
                         f"At the most {rows_most} rows in one column (on frame {rows_frame}, where the most allowed was {base_most[rows_frame - 1]} rows: {short(share * 100)}% of his shown width, {BASE_WIDTH}) and {max(base_px)} pixels of one frame. "
                         f"It changes his shadow's factor before the plate is multiplied by it, and only under the lowest pixel of his matte in a column: {BASE_NOT_HIM}. {edge_words}"
                         if on else f"his shadow was asked to be carried up to his base (shadow_base {short(share)}) and on no frame does it start under his base, within the most rows, without already meeting it. Nothing was changed for it."),
                "rule": {"start_share": BASE_START, "fell_share": BASE_FELL, "steep_rows_a_column": BASE_STEEP, "side_share": BASE_SIDE, "side_least_px": BASE_SIDE_LEAST, "touched": BASE_TOUCHED,
                         "what": "in every column of his base (the lowest pixel of his matte, alpha 0.5 and up, within the most rows of the lowest row of his whole matte, where his lower outline is nearer level than upright and not on the frame's last row): "
                                 "from the first row under it down to where his shadow has reached its own level, the factor is lowered to that level, when his shadow starts within the most rows and not on the very first"},
                "frames": len(on), "frames_list": ranges_of(on),
                "rows": base_rows, "rows_most": rows_most, "rows_most_frame": rows_frame, "rows_allowed_there": base_most[rows_frame - 1],
                "rows_allowed": {"what": f"the most rows it may carry on a frame: shadow_base x {BASE_WIDTH}, one at the least", "least": min(base_most), "most": max(base_most)},
                "px": base_px, "px_most": max(base_px), "px_at": {"first": base_px[0], "middle": base_px[middle - 1], "last": base_px[-1]},
                "beyond": {"what": "on every frame, in how many columns of his base his shadow starts further under it than the most rows: lit floor is left there", "columns": base_beyond, "frames": len(short_of), "frames_list": ranges_of(short_of), "columns_most": max(base_beyond)},
                "higher": {"what": "on every frame, in how many columns his lower outline ends more than the most rows above his lowest row, and so was not taken for his base, with his shadow starting under it: lit floor is left there if that is his base; an arm held out over his shadow is counted too",
                           "columns": base_higher, "frames": len(above), "frames_list": ranges_of(above), "columns_most": max(base_higher)},
                "gaps": {"what": "the frames on which nothing was carried, between frames on which it was", "frames": len(between), "frames_list": ranges_of(between)},
                "limits": BASE_LIMITS,
            }
            print(f"MASKIN shadow base: his shadow carried up to his base (shadow_base {short(share)}) on {len(on)} of {frames} frames: at the most {rows_most} rows in one column and {max(base_px)} pixels of one frame. "
                  "On his shadow's factor, under his matte's lowest pixel in a column only. A test until the owner judges it", flush=True)
    else:
        shadow = {"applied": False, "strength": 0.0, "soft_degrees": settings["shadow_soft"]}
        if shadow_base_on(settings):
            shadow["base"] = {"asked": True, "applied": False, "share": settings["shadow_base"],
                              "what": f"his shadow was asked to be carried up to his base (shadow_base {short(settings['shadow_base'])}) and no shadow is laid on the plate (shadow 0). Nothing was changed for it."}

    # the contact shadow, said as numbers
    if contact_on(settings):
        on = [n for n, v in enumerate(contact_px, start=1) if v > 0]
        middle = (frames + 1) // 2
        contact = {
            "applied": bool(on), "asked": True, "strength": settings["contact"],
            "what": (f"a contact shadow was laid on the plate under him (contact {short(settings['contact'])}): a soft dark band directly under the lower outline of his matte, whole at the outline and gone within "
                     f"{CONTACT_REACH * 100:g}% of his shown width. The plate is multiplied in linear light by 1 - contact x band, after his shadow and before he is laid over it. {edge_words}"
                     if on else f"a contact shadow was asked for (contact {short(settings['contact'])}) and his lower outline is on no frame: it leaves the picture at the bottom, or he is not in it. Nothing of the plate was changed for it."),
            "rule": {"low_share": CONTACT_LOW, "reach_share": CONTACT_REACH, "least_px": CONTACT_LEAST,
                     "what": "in every column the lowest pixel of his matte (alpha 0.5 and up), where it lies in the lowest 12% of his matte's height and not on the frame's last row"},
            "frames": len(on), "frames_list": ranges_of(on),
            "px": contact_px, "px_at": {"first": contact_px[0], "middle": contact_px[middle - 1], "last": contact_px[-1]},
            "reach_px": {"least": min(contact_reach), "most": max(contact_reach)},
            "limits": CONTACT_LIMITS,
        }
        print(f"MASKIN contact: a contact shadow under his lower outline (contact {short(settings['contact'])}) on {len(on)} of {frames} frames, gone within {min(contact_reach)} to {max(contact_reach)} px. An outline rule on the plate only. A test until the owner judges it", flush=True)
    else:
        contact = {"asked": False, "applied": False, "strength": 0.0}

    # matched to the scene: AVT's record of where each number came from, with what was measured on the plate added
    if match is not None:
        match_said = {**match, "numbers": list(match["numbers"]), "warnings": [w for w in match.get("warnings") or [] if isinstance(w, str)]}
        sky_from = dict(match.get("sky") or {})
        if gain_said is not None:
            match_said["gain"] = {**gain_rule, **gain_said}
            if gain_said["found"]:
                match_said["numbers"] = [({**n, "value": gain_said["gain"], "from": FROM_COMPUTED} if isinstance(n, dict) and n.get("name") in ("scene_gain_r", "scene_gain_g", "scene_gain_b") else n) for n in match_said["numbers"]]
                if gain_said["clamped"]:
                    match_said["warnings"].append(gain_said["words"][0].upper() + gain_said["words"][1:] + ".")
            else:
                match_said["warnings"].append(gain_said["words"][0].upper() + gain_said["words"][1:] + ".")
            print(f"MASKIN match: the scene gain: {gain_said['words']}", flush=True)
        if sky_measure is not None and sky_measure.get("found"):
            match_said["numbers"].append({"name": "plate_sky_lab", "value": sky_measure["measured_lab"], "from": FROM_PLATE})
        if sky_rule is not None:
            sky_from["decision"] = {"shifted": sky_rule["shift"], "left": sky_rule["left"], "apart": round(sky_rule["apart"], 2), "chroma": round(sky_rule["chroma"], 2), "apart_most": MATCH_SKY_APART,
                                    "reach": settings["sky_reach"], "words": sky_rule["words"]}
            if sky_rule["left"] != "within":
                match_said["warnings"].append(sky_rule["words"][0].upper() + sky_rule["words"][1:] + ".")
        elif sky_on(settings) and sky_measure is not None and not sky_measure.get("found"):
            match_said["warnings"].append("The plate had no sky to read, so its sky could not be compared with the scene's and nothing of it was changed.")
        match_said["sky"] = sky_from
        if relight.get("asked") and not relight.get("applied"):
            match_said["warnings"].append("A relight was asked for and his head box held too few usable pixels to read his room's light from: his take is laid with the light it was filmed in.")
        if isinstance(match.get("sun"), dict) and relight.get("applied"):
            match_said["sun"] = {**match["sun"], "words": (relight.get("sun") or {}).get("words")}
        print(f"MASKIN match: matched to the scene: {sum(1 for v in match_said['numbers'] if v.get('from') == FROM_RECORD)} numbers from the set's light record, "
              f"{len(match_said['warnings'])} thing{'' if len(match_said['warnings']) == 1 else 's'} to know. Which side the plate is lit from is not measured: look at it", flush=True)
    else:
        match_said = {"asked": False}

    # 4: one grain, last
    grain = None
    if settings["grain"] > 0 or settings["vignette"] > 0:
        say(0.92, "the film grain, once, over the whole frame")
        grain = grain_pass(frames_dir, args.out, frames, settings, height, args.ffmpeg)
        print(f"MASKIN grain: film_grain.py once, last: strength {settings['grain']:g}, clump size {grain['size_px_here']:g} px here ({settings['grain_size']:g} at 3840 high), vignette {settings['vignette']:g}", flush=True)

    measured = [v for v in solid_share if v is not None]
    thin = [n for n, v in enumerate(solid_share, start=1) if v is not None and 1.0 - v > NOT_SOLID_WARN]
    angles = person["angle"]["degrees"]
    warn_past = float(person["angle"]["warn_past"])
    side = [n for n, a in enumerate(angles, start=1) if warn_past < a <= 90.0]
    behind = [n for n, a in enumerate(angles, start=1) if a > 90.0]
    absent = [n for n in range(1, frames + 1) if boxes[n - 1] is None]
    held = person["take"].get("held_frames") or []
    warnings = []
    if side or behind:
        warnings.append(f"the camera is more than {warn_past:g} degrees off the front of his card on {len(side) + len(behind)} of {frames} frames (most {max(angles):.1f})"
                        + (f", and behind it on {len(behind)}" if behind else "") + ". A card is one flat view of the take: from the side it thins, and from behind it is mirrored.")
    if absent:
        warnings.append(f"his card is not in the picture on {len(absent)} of {frames} frames.")
    occluder_said = {"asked": False, "applied": False}
    if occluder_at is not None:
        middle = (frames + 1) // 2
        most_n = max(range(1, frames + 1), key=lambda k: (occ_covered[k - 1], -k))
        at = lambda k: {"frame": k, "pixels": occ_covered[k - 1]}
        occluder_said = {
            "asked": True,
            "applied": True,
            "asset_id": occ_input.get("asset_id"),
            "frames": occ_input.get("frames"),
            "feather": occ_settings["feather"],
            "dilate": occ_settings["dilate"],
            "what": "the finished plate laid back over the finished frame through the occluder matte (dilated, then feathered), after the edge colour and the wrap, before the frame was written and the proof taken",
            "core_px_covered": occ_covered,
            "occluder_px": occ_px,
            "covered": {"first": at(1), "middle": at(middle), "last": at(frames), "most": at(most_n)},
            "covered_what": f"pixels of the plain core of his matte (alpha exactly 1, eroded {CORE_ERODE_PX} px) where the occluder's alpha is over 0, a frame",
            "proof": "the proof's core leaves out every pixel where the occluder's alpha is over 0: there the picture is the plate's object on purpose",
            "warning": OCCLUDER_WARNING,
        }
        warnings.append(OCCLUDER_WARNING)
    if thin:
        warnings.append(f"his matte is not fully solid inside him on {len(thin)} of {frames} frames (at the least {min(measured) * 100:.1f}% of his body is alpha 1). The plate shows through his body there by up to "
                        f"{body_apart['levels']} of 255 levels. "
                        + (f"That is measured on the firmed matte ({firm_words}): beyond that remap nothing was filled or re-keyed." if firm_on else "The matte was used as it came: nothing was choked, filled or re-keyed."))
    if firm_on:
        at_head = firmed["head_still"]
        warnings.append(f"the soft edge of his matte was firmed ({firm_words}): matte values at or under {short(floor)} are clear and values at or over {short(ceiling)} are solid. This is not the matte as it came. "
                        f"In the head crop on frame {near}, {at_head['to_solid']} pixels went from part-clear to solid and {at_head['to_clear']} from part-clear to clear, of {at_head['part_clear']} part-clear pixels ({at_head['still_part_clear']} are still part-clear). "
                        f"{firmed['edge_moves_words'][0].upper()}{firmed['edge_moves_words'][1:]}. A firmed matte can bring out a fringe of the room he was filmed in along his outline: look at {HEAD_STILL}. It is a test until the owner judges it.")
    if shape_list:
        warnings.append(f"his matte was changed by {len(shape_list)} hand-given shape{'' if len(shape_list) == 1 else 's'} ({shapes_line(shape_list)[0]}), in the order given, before the card pass: every step after it reads the matte as the shapes leave it. "
                        + " ".join(f"Shape {i}: {'a cut' if sh['op'] == 'cut' else 'an add'} of {len(sh['polygon'])} points, feather {short(sh['feather'])} px, on {shape_frames_words(sh)}; pixels over alpha 0.5, "
                                   f"{sh['at']['first']['over_half_before']} before and {sh['at']['first']['over_half_after']} after on the first, {sh['at']['middle']['over_half_before']} and {sh['at']['middle']['over_half_after']} on the middle, "
                                   f"{sh['at']['last']['over_half_before']} and {sh['at']['last']['over_half_after']} on the last; at most {sh['changed_most']['px']} matte pixels changed (guide frame {sh['changed_most']['frame']})."
                                   for i, sh in enumerate(shape_list, start=1))
                        + f" {SHAPES_NOT_TRACKED[:1].upper()}{SHAPES_NOT_TRACKED[1:]}. His take's colour pixels are not changed, only its matte; an add shows what the take has there, which can be his room, and where this report says the matte as it came it means the matte as the shapes left it. It is a test until the owner judges it.")
        for i, sh in enumerate(shape_list, start=1):
            if sh.get("none_changed"):
                warnings.append(f"shape {i} changed no pixel of his matte on any frame it names. Check that its points lie on his take's picture, in its own pixels (x right, y down).")
    if sky_said["applied"]:
        at = sky_said["touched"]["share_at"]
        warnings.append(f"the plate's sky was brought toward the colour asked (red {short(settings['sky_r'])}, green {short(settings['sky_g'])}, blue {short(settings['sky_b'])}; amount {short(settings['sky_amount'])}, reach {short(settings['sky_reach'])}), before anything else was done to the plate. "
                        f"The plate's own sky measured as {lab_words(sky_said['measured_lab'])}, read {sky_said['how']} ({sky_said['smooth_share'] * 100:.1f}% of the pixels looked at were smooth); the target is {lab_words(sky_said['target_lab'])}. "
                        f"The key touched {at['first'] * 100:.1f}% of the plate's pixels on the first frame, {at['middle'] * 100:.1f}% on the middle and {at['last'] * 100:.1f}% on the last (from {sky_said['touched']['share_least'] * 100:.1f}% to {sky_said['touched']['share_most'] * 100:.1f}% over the shot). {edge_words} "
                        "Its limits: " + " ".join(f"({i + 1}) {l}" for i, l in enumerate(SKY_LIMITS)))
        warnings.extend(whole for _short, whole in sky_cautions(sky_said))
    elif sky_said["asked"]:
        warnings.append(sky_said["what"][0].upper() + sky_said["what"][1:])
    if contact["applied"]:
        warnings.append(f"a contact shadow was laid on the plate under him (contact {short(settings['contact'])}), on {contact['frames']} of {frames} frames, gone within {contact['reach_px']['least']} to {contact['reach_px']['most']} pixels of his lower outline. {edge_words} "
                        "Its limits: " + " ".join(f"({i + 1}) {l}" for i, l in enumerate(CONTACT_LIMITS)))
    elif contact["asked"]:
        warnings.append(contact["what"])
    if relight.get("asked"):
        warnings.append(str(relight.get("what") or ""))
        beyond = relight.get("outside_crop") or {}
        if relight.get("applied") and beyond.get("most_px"):
            warnings.append(f"part of him lies outside the passes' crop and keeps the take's light: up to {beyond['most_px']} pixels of his matte on take frame {beyond.get('most_take_frame')}. Make the passes from a crop that holds all of him.")
        if relight.get("applied"):
            warnings.extend(str(line) for line in (relight.get("warnings") or []))
    if match is not None:
        warnings.extend(match_said["warnings"])
    if gain is not None:
        warnings.append(f"the plate was brought to his white ({scene_gain['rgb'][0]:g}, {scene_gain['rgb'][1]:g}, {scene_gain['rgb'][2]:g} on red, green and blue, in linear light) before he was laid over it. {edge_words} "
                        f"That is {scene_gain['chain']} It is a test until the owner judges it.")
    if shadow_report:
        ground = shadow_report.get("ground") or {}
        low = str(ground.get("low_sun_words") or "")
        warnings.append(f"his shadow was laid on the plate (shadow {short(settings['shadow'])}, the sun {short(settings['shadow_soft'])} degrees wide), cast from the sun at elevation {shadow['sun']['elevation']} and azimuth {shadow['sun']['azimuth']} degrees, read from {shadow['sun']['from']}. "
                        f"It is in the picture on {shadow['in_shadow']['frames']} of {frames} frames ({shadow['in_shadow']['px_at']['first']}, {shadow['in_shadow']['px_at']['middle']} and {shadow['in_shadow']['px_at']['last']} pixels on the first, middle and last frame). "
                        f"It falls on one flat ground plane at {float(ground.get('z') or 0):.3f} m, the height of his contact (the lowest solid row of his matte on his card). "
                        + (f"{low[:1].upper()}{low[1:]}. " if ground.get("low_sun") and low else "")
                        + f"His caster was turned {abs(float((shadow_report.get('caster') or {}).get('turn_degrees') or 0)):.1f} degrees at the top of his outline, about the upright line through the middle of the lowest band of his matte; the turn grows with height and his base is not turned. {edge_words} "
                        "Its limits: " + " ".join(f"({i + 1}) {l}" for i, l in enumerate(SHADOW_LIMITS)))
    carried = shadow.get("base")
    left = base_left(carried) if carried else ""
    if carried and carried["applied"]:
        warnings.append(f"his shadow was carried up to his base (shadow_base {short(settings['shadow_base'])}), on {carried['frames']} of {frames} frames: at the most {carried['rows_most']} rows in one column (frame {carried['rows_most_frame']}) and {carried['px_most']} pixels of one frame. "
                        + (left + " " if left else "")
                        + f"{edge_words} Its limits: " + " ".join(f"({i + 1}) {l}" for i, l in enumerate(BASE_LIMITS)))
    elif carried:
        warnings.append(carried["what"][0].upper() + carried["what"][1:] + (" " + left if left else ""))
    if most_scale is not None and most_scale > LARGER_THAN_TAKE and settings["edge_colour"] > 0:
        band = (f"a band about {soft_edge['px_at_most']} pixels wide round his outline (his soft edge is about {soft_edge['take_px']:g} take pixels wide at his head on frame {near})" if soft_edge["px_at_most"] is not None
                else "the whole soft edge of his matte")
        warnings.append(f"his take is shown larger than its own size (up to {most_scale:.2f} frame pixels to one pixel of his take). The chain's edge colour number was set with him smaller than that. "
                        f"At this enlargement edge colour {short(settings['edge_colour'])} lays one flat colour over {band}. On Meditate B1 the band was gone with edge colour 0 and wrap 0 (seen on the draft, not judged by the owner: {FIRST_RUN}).")
    if no_core:
        warnings.append(f"on {len(no_core)} of {frames} frames no part of his matte is solid past the reach of the outline finish, so the proof had nothing to check on those frames.")
    if change["levels"]:
        warnings.append(f"the outline finish changed his card's pixels inside the 3 px solid core of his matte by up to {change['levels']} of 255 levels: {change['pixels']} of {change['core_px']} core pixels on frame {change['frame']} "
                        f"(at the most {change['pixels_most']} pixels, on frame {change['pixels_most_frame']}), reaching {change['depth_px']:g} px inside his outline. That is the light wrap's band. The proof is taken deeper than that. With the wrap at 0 nothing inside the core changes.")
    worst_cut = max(((dark / edge if edge else 0.0, dark, edge, n) for n, (dark, edge) in enumerate(cut_px, start=1)), default=(0.0, 0, 0, None))
    if worst_cut[0] > CUT_TO_BLACK_WARN:
        warnings.append(f"his take looks cut to black outside a hard outline while its matte is soft: on frame {worst_cut[3]}, {worst_cut[1]} of {worst_cut[2]} pixels of his soft edge beside his body are near black where the body next to them is not"
                        + (". With edge colour from inside on, those edge pixels take the colour of his own neighbouring pixels. With edge_colour at 0 they show as a dark rim round him." if settings["edge_colour"] > 0 else ". edge_colour is 0, so they show as a dark rim round him."))
    paint = head_still["outline_touched"]
    if paint["pixels_inside"]:
        warnings.append(f"the outline step touched {paint['pixels_inside']} pixels inside him in the head crop (of {paint['pixels']} touched there): parts of his matte under alpha 0.98 that are not his outer edge, such as an ear, an earring or glasses, took the colour of his own neighbouring pixels. "
                        f"Look at {HEAD_STILL_TOUCHED}, where they are marked.")
    if held:
        warnings.append(f"the take has {person['take']['count']} frames and the guide {frames}: its last frame is held for {sum(b - a + 1 for a, b in held)} frames.")
    if card_report.get("left_out"):
        warnings.append(f"the guide's other people are not drawn by a mask-in: {', '.join(card_report['left_out'][:6])}.")
    take_fps = ((inputs or {}).get("take") or {}).get("fps")
    if isinstance(take_fps, (int, float)) and not isinstance(take_fps, bool) and take_fps > 0 and abs(take_fps - FPS) > 0.05:
        warnings.append(f"the take is {take_fps:g} frames a second and a guide is {FPS}. The job said to pair it by frame number (take_frame_map \"index\"): the card shows one take frame on each guide frame, so the take plays at {FPS / take_fps:.2f} of its own speed.")
    for what, tags in (("the take", ((inputs or {}).get("take") or {}).get("colour")), ("the plate", conform.get("colour"))):
        if isinstance(tags, dict) and tags.get("tagged") is False:
            warnings.append(f"{what}'s file does not say which colour matrix it was written with. "
                            + (f"It was decoded as BT.709 because it is {tags.get('height')} pixels high (720 or more), the way a browser reads such a file." if tags.get("assumed") == "bt709"
                               else "It is under 720 pixels high, so ffmpeg's own reading of an untagged file (BT.601) was used, the way a browser reads such a file.")
                            + " If its colour is off beside the asset as it plays, export it tagged.")
    speed = conform.get("speed")
    if conform.get("map") == "nearest":
        warnings.append(f"the plate was paired by the nearest frame in time: {conform.get('dropped_count', 0)} plate frames dropped, {conform.get('repeated_count', 0)} guide frames repeat the frame before.")
    elif isinstance(speed, (int, float)) and not isinstance(speed, bool) and abs(speed - 1.0) > 1e-9:
        warnings.append(f"the plate was paired by frame number and plays at {speed:.2f} of its own speed.")
    # his face at its widest over the whole move (the first such frame), whether or not his matte is in the picture there
    widest = max(((v, -n) for n, v in enumerate(faces, start=1) if v is not None), default=None)
    widest = (None, None) if widest is None else (widest[0], -widest[1])
    report = {
        "version": REPORT_VERSION,
        "kind": "mask-in",
        "what_it_is": ("his real take on one flat card, laid over a plate through the guide's camera, with his own pixels multiplied by a smooth light ratio first (relight). No model runs in this job and nothing of him is generated."
                       if relight.get("applied") else "his real take on one flat card, laid over a plate through the guide's camera. No model touches him and nothing of him is generated."),
        "his_pixels": his_pixels(settings, change, bool(grain), shape_list, sky_said, relight, bool((shadow.get("base") or {}).get("applied"))),
        "limits": [RELIT_LIMIT if (limit == NOT_RELIT_LIMIT and relight.get("applied")) else limit for limit in LIMITS],
        "rendered": True,
        "guide_name": card_report.get("guide_name", ""),
        "frames": frames,
        "fps": FPS,
        "width": width,
        "height": height,
        "inputs": inputs,
        "plate": conform,
        "card_pass": {k: card_report.get(k) for k in ("samples", "engine", "blender", "scene", "timings")},
        # how his take was resampled onto the frame by the card pass, and at what size it is shown
        "card_resample": {
            **(card_report.get("card_resample") or {}),
            "shown_px_per_take_px": {"first": scales[0], "last": scales[-1], "at_widest_face": None if widest[1] is None else scales[widest[1] - 1], "widest_face_frame": widest[1],
                                     "least": min((v for v in scales if v is not None), default=None), "most": max((v for v in scales if v is not None), default=None)},
        },
        "camera": card_report["camera"],
        "person": {
            **{k: person[k] for k in ("name", "kind", "limit", "at", "heading", "take", "card", "quad_px", "head_px", "take_px_scale")},
            "matte_box_px": boxes,
            "angle": {"degrees": angles, "warn_past": warn_past, "warn_frames": ranges_of(side), "behind_frames": ranges_of(behind), "most": max(angles)},
            "face": {"px": faces, "from": person["face"].get("from"), "first": faces[0], "last": faces[-1], "widest": widest[0], "widest_frame": widest[1]},
            "absent_frames": ranges_of(absent),
        },
        # what was done to the PLATE before he was laid over it: its sky to a colour, the scene to his white and his shadow, each only when asked
        "sky": sky_said,
        "scene_gain": scene_gain,
        "shadow": shadow,
        "contact": contact,
        # only when asked: his take's light brought to the scene's on his own pixels, before the card pass (mask_in_relight.py's record)
        "relight": relight,
        # only when asked: where each look number of this render came from (the set's light record, the render, the plate, the tool)
        "match": match_said,
        # only when asked: a plate object drawn in front of him through a matte of the plate (options.occluder)
        "occluder": occluder_said,
        "matte": {
            # which matte the composite used: as it came, or with its soft edge firmed. Every count below is of the matte as it was used
            "used": matte_used(firm_on, firm_words, shape_list),
            "firmed": firmed,
            # hand-given shapes laid on his take's matte before the card pass (mask_in_shapes.py), or none
            "shapes": {**shapes_record, "line": shapes_line(shape_list)[1]} if shapes_record else {"applied": False},
            "soft_edge": soft_edge,
            "solid_share": solid_share,
            "least_solid_share": None if not measured else min(measured),
            "not_solid_frames": ranges_of(thin),
            "core_px": core_px,
            "core": f"alpha exactly 1, eroded {CORE_ERODE_PX} px",
            "proof_core_px": deep_px,
            "no_core_frames": ranges_of(no_core),
            # a take cut to black under a soft matte: [near-black soft-edge pixels beside a lit body, soft-edge pixels beside a lit body] a frame
            "cut_to_black": {"px": [list(v) for v in cut_px], "worst_share": round(worst_cut[0], 4), "worst_frame": worst_cut[3], "warn_past": CUT_TO_BLACK_WARN,
                             "what": "pixels of his soft edge (alpha 0.05 to 0.98) that are near black beside a body that is not"},
        },
        "proof": {
            "what": "the most the written pre-grain frames, read back from disk, differ from the card pass's frames rounded to 8 bits, on the deep core of his matte (alpha exactly 1, eroded past the reach of the outline finish), in 8-bit levels",
            "levels": proof["levels"],
            "has_to_be": 0,
            "pixels": proof["pixels"],
            # which alpha the proof's core is cut from, and how much of it is the deep core of the matte as it came
            "core_alpha": "firmed" if firm_on else "as it came",
            "core_alpha_words": (f"the FIRMED matte ({firm_words}), which is the matte the composite used and is not the matte as it came. Its solid part holds every pixel that was solid in the matte as it came, "
                                 "so the proof checked every pixel it would have checked on the matte as it came (pixels_as_it_came), and more. The matte as it came still has to be solid that deep, as before"
                                 if firm_on else "the matte as it came: this render did not firm it (matte_floor 0, matte_ceiling 1)"),
            "pixels_as_it_came": proof["pixels_as_it_came"],
            "frames": frames,
            "core_erode_px": CORE_ERODE_PX,
            "erode_px": erode_px,
            "erode_px_least": min(erode_px),
            "erode_px_most": max(erode_px),
            "erode_rule": f"the reach of the outline finish inside his outline on that frame, taken upward, and {PROOF_MARGIN_PX} px more; never under {CORE_ERODE_PX}. Edge colour reaches no pixel that is alpha 1. The wrap's band reaches the erosion of the edge band and its two blurs, at his size on screen.",
            "finish_reach_px": reach_px,
            "compared": "the written frame (frames/f_####.png, 8-bit, after the outline finish, before the grain) with the card pass's frame (16-bit, rounded to 8)",
            "does_not_cover": ["the card pass itself, which resamples his take once (card_resample)", "the band nearer his outline, which the outline finish changes (finish.core_change)", "the film grain and the one encode, which follow"],
            # the rest of his body, where the matte is 0.98 to 1: the plate shows through by this much
            "body": {"what": "the same, over all of his body (alpha 0.98 and up): where the matte is under 1 the plate shows through", "levels": body_apart["levels"], "frame": body_apart["frame"]},
        },
        "finish": {
            "settings": settings,
            "order": ([f"his matte changed by {len(shape_list)} hand-given shape{'' if len(shape_list) == 1 else 's'} ({shapes_line(shape_list)[0]}), on his take's frames before the card pass"] if shape_list else [])
                     + (["his take's light brought to the scene's: his own pixels multiplied by a smooth ratio, on his take's frames before the card pass"] if relight.get("applied") else [])
                     + ([f"the plate's sky brought toward red {short(settings['sky_r'])}, green {short(settings['sky_g'])}, blue {short(settings['sky_b'])} (amount {short(settings['sky_amount'])}, reach {short(settings['sky_reach'])}), a colour key on the plate"] if sky_said["applied"] else [])
                     + ([f"the plate brought to his white (red {short(settings['scene_gain_r'])}, green {short(settings['scene_gain_g'])}, blue {short(settings['scene_gain_b'])}), in linear light"] if gain is not None else [])
                     + ([f"his shadow carried up to his base (shadow_base {short(settings['shadow_base'])}), on its factor"] if (shadow.get("base") or {}).get("applied") else [])
                     + ([f"his shadow laid on the plate (shadow {short(settings['shadow'])}, the sun {short(settings['shadow_soft'])} degrees wide), in linear light"] if shadow_report else [])
                     + ([f"a contact shadow under his lower outline (contact {short(settings['contact'])}), on the plate"] if contact["applied"] else [])
                     + ([f"the soft edge of his matte firmed ({firm_words}), on every frame by itself"] if firm_on else []) + ["card over plate (straight alpha)", "edge colour from inside", "light wrap on the edge band"]
                     + ([f"the finished plate laid back over him through the occluder matte (dilate {occ_settings['dilate']} px, feather {short(occ_settings['feather'])} px)"] if occluder_at is not None else [])
                     + ["the frame written", "the proof, on the written frames", "film grain, once, last"],
            "scale_rule": {"on_him": "a length on him is in pixels of his take, multiplied on each frame by how many pixels of this frame one pixel of his take covers (take_px_scale)",
                           "on_the_frame": f"a length on the frame is in pixels of a frame {FULL_HEIGHT:g} high, scaled by this frame's height ({height}) over it"},
            "edge_colour": {"px_of_take": settings["edge_colour"], "px_here": ec_px, "px_here_least": min(ec_px), "px_here_most": max(ec_px), "px_here_at_head_still": ec_px[near - 1],
                            "applied": max(ec_px) > 0.05,
                            "changes": "only pixels at or under alpha 0.98 next to his body: never the core", "pixels_most": max(edge_px) if edge_px else 0},
            "edge_tween": {"px_at_3840": settings["edge_tween"], "applied": False, "frames": 0,
                           "why": "the chain's outline blend works across a held picture toward the next one. A card shows a new take frame on every guide frame, and a held last frame has no next picture, so there is nothing to blend across. Nothing temporal is done to the matte."},
            "wrap": {"share": settings["wrap"], "applied": settings["wrap"] > 0, "plate_blur_px_at_3840": WIDE_BLUR_PX, "plate_blur_px_here": round(wide_here, 3),
                     "band": "comp_scene.py's edge band, at his size on screen (take_px_scale)"},
            "core_change": {"what": "what the outline finish changed inside the plain core of his matte (alpha exactly 1, eroded 3 px), on the written pre-grain frames against the card pass's: the most in 8-bit levels, on how many pixels, and how deep inside his outline",
                            "levels": change["levels"], "frame": change["frame"], "pixels": change["pixels"], "core_px": change["core_px"],
                            "pixels_most": change["pixels_most"], "pixels_most_frame": change["pixels_most_frame"], "depth_px": change["depth_px"], "depth_frame": change["depth_frame"],
                            "frames": change["frames"], "pixels_all": change["pixels_all"]},
            "grain": grain if grain else {"applied": False},
            "not_done": (["an erosion, a median, a hold, a freeze or a re-key of the matte (its soft edge WAS firmed by a remap of its alpha: matte.firmed says which way his outline moved)"] if firm_on
                         else ["a choke of the matte", "a firming of the soft edge of his matte (matte_floor 0, matte_ceiling 1: the matte is used as it came)"]) + (([] if saturated(relight) else ["a grade of him to the plate (his take's light WAS brought to the scene's by a ratio on his own pixels: relight)"]) if relight.get("applied") else ["a relight or a grade of him"]) + ["the scene's lens blur (the plate is a picture with its own lens)", "any step across time"],
        },
        "left_out": card_report.get("left_out") or [],
        "stills": stills,
        "head_still": head_still,
        "stills_are": "the frames after the outline finish, before the grain and before any encode",
        "clip": {"dir": "frames", "pattern": FRAME_PATTERN, "start": 1, "frames": frames, "finished": grain["file"] if grain else None},
        "warnings": warnings,
        "timings": {"seconds": round(time.time() - started, 1), "a_frame": round((time.time() - started) / frames, 3)},
    }
    with open(os.path.join(args.out, "report.json"), "w") as fh:
        json.dump(report, fh, separators=(",", ":"))
        fh.write("\n")
    say(1.0, "done")
    print(json.dumps({"ok": True, "report": "report.json", "proof": proof["levels"], "clip": report["clip"], "stills": [s["file"] for s in stills] + [HEAD_STILL, HEAD_STILL_TOUCHED]}), flush=True)


def main():
    parser = argparse.ArgumentParser(prog="mask_in_comp.py")
    for name in ("card", "plate", "conform", "settings", "out"):
        parser.add_argument("--" + name, required=True)
    parser.add_argument("--inputs", default="")
    parser.add_argument("--ffmpeg", default="ffmpeg")
    parser.add_argument("--shadow", default="")
    parser.add_argument("--shapes", default="")
    parser.add_argument("--relight", default="")
    parser.add_argument("--match", default="")
    parser.add_argument("--occluder", default="")
    parser.add_argument("--occluder-settings", dest="occluder_settings", default="")
    args = parser.parse_args()
    try:
        run(args)
    except ValueError as e:
        print(f"He was not masked in: {e}. Queue the mask-in again when that is put right.", file=sys.stderr, flush=True)
        sys.exit(1)
    except subprocess.CalledProcessError as e:
        tail = ((e.stderr or "") if isinstance(e.stderr, str) else "").strip().splitlines()[-1:] or [""]
        print(f"He was not masked in: {os.path.basename(str(e.cmd[0]))} stopped with exit {e.returncode} ({tail[0][:200]}). Check AVT_FFMPEG on the Studio worker, then queue the mask-in again.", file=sys.stderr, flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
