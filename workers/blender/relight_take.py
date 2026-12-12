"""His take relit to the scene's light, on his own pixels (the maths only; no files are read or written here).

What it is: every pixel of his filmed take is multiplied, in linear light, by one smooth number per pixel and
channel:

    (the scene's light on his surface) / (his room's light on his surface)

Nothing of him is generated or redrawn and no model runs. The detail, the folds, his mouth and his outline are
the take's own; only the smooth, direction-dependent part of the light moves. It is not a 3D relight: there is
no shape of him in depth here, only which way each pixel of his surface faces.

It needs two more pictures per frame, made from his take by a separate tool (Beeble):

  - a NORMAL pass: which way each pixel of his surface faces;
  - a BASE COLOUR pass: his colours with the light taken out (used only to read his room's light).

Where it comes from: the relight step of the chain that made Meditate shot 1 (relight_plate.py and relight.py
in that build's working folder; docs/videos/meditate/build/04_LIGHTING_HIM.md, step 1). That step was written
for one camera: a fixed crop, a fixed take roll, one shot's folded card. This is the same maths with nothing of
one camera in it. Two things differ, on purpose:

  1. the white hold (kA) and the exposure (g) are worked out ONCE FOR THE CLIP (clip_constants: the median over
     a few sampled frames) and handed in. The source worked them out again on every frame, so his brightness
     could pump from frame to frame;
  2. HIS OWN SHADE IS AN OUTLINE RULE HERE, NOT GEOMETRY (self_shade_mask, SELF_SHADE_LIMIT). The source put his
     lap, hands and forearms in the shadow of his own body with that shot's folded card. This step has no shape
     of him in depth. With RelightParams.self_shade over 0 a pixel loses the sun when his matte goes on toward
     the sun across the screen; with it at 0 he does not shade himself at all (KNOWN_LIMIT).

No result of this port has been judged by the owner. The default numbers (RelightParams) are the source's: they
were read off one plate, the Meditate terrace. No number here is a rule for another scene.

CONVENTIONS

  - Pictures are numpy arrays, B,G,R as OpenCV reads them, float32. Light is worked in linear values
    (srgb_to_linear, linear_to_srgb).
  - Normals are in THE TAKE CAMERA'S VIEW SPACE: x to the right of the frame, y up the frame, z toward the
    camera (decode_normals reads the 8-bit pass).
  - `up` and `sun` are unit vectors in that same space: the world's up as the take camera sees it, and the
    direction TO the sun. The camera is not assumed to be level.
  - `alpha` is his matte, 0 to 1 (matte_to_unit turns an 8-bit or 16-bit matte into that).
  - A head box is (x0, y0, x1, y1) in pixels of the picture, x right, y down, x1 and y1 not included.
  - Every length in pixels is given at 1152 pixels of frame width (REFERENCE_WIDTH) and scaled with the
    picture's own width, so the same numbers mean the same thing on a larger or a smaller picture.

THE ORDER, for a clip (the caller reads and writes the files):

  0. up, sun = view_vectors(...)                              the world's up and the sun as the passes see them
  1. room = fit_room_light(a few frames, head box).room      his room's light, once for the take
  2. constants = clip_constants(a few frames, room, ...)     the white hold and the exposure, once for the clip
  3. on every frame:
       ratio = relight_ratio(normals, alpha, room, up, sun, constants, params)
       extended = extend_ratio(ratio, alpha)
       out = apply_relight(take, extended.ratio, saturation, extended.weight)
  4. relight_stats(...) on the sampled frames, for the report.

Tested by relight_take_test.py on rendered spheres. No footage of anybody is read by the tests.
"""
from dataclasses import dataclass
from typing import NamedTuple, Optional, Tuple

import cv2
import numpy as np

REFERENCE_WIDTH = 1152.0
LUMA_BGR = np.array([0.0722, 0.7152, 0.2126], np.float32)
KNEE_HIGH = 1.6
KNEE_LOW = 0.55
KNEE_LOW_SOFT = 0.15
SUN_REACHES = 0.02
FACE_MIN_PX = 500
ROOM_MIN_PX = 2000
ROOM_LIGHT_FLOOR = 0.02
CHANNELS = ("blue", "green", "red")

ROOM_CLIPPED = 0.95
SHADE_GAP_PX = 8.0
SHADE_RUN_PX = 40.0
SHADE_REACH_PX = 400.0
SHADE_REACH_SCALE = (0.35, 3.0)
HEAD_SHARE = 0.2

KNOWN_LIMIT = (
    "He does not shade himself: a hand or a lap that his own body would put in shadow still takes the sun, "
    "because that needs his shape in depth, which this step does not have."
)
SELF_SHADE_LIMIT = (
    "His own shade is an outline rule, not geometry: a pixel of him loses the sun when his matte goes on toward "
    "the sun across the screen. It does not know how far in front of his body a hand or a knee is, so a part "
    "of him that the sun would reach past his body can be left in shade, and a part his body would shade from "
    "the side can keep the sun. Look at his lap, his hands and his shoulders."
)


@dataclass(frozen=True)
class RelightParams:
    """The scene's light and the look, every number the source's own default.

    ratio          sunlit ground over sky-lit ground (how much stronger the sun is than the open sky)
    bounce         how much of the ground's light comes back up onto him
    sky_colour, sun_colour, bounce_colour   the three lights' colours, B,G,R
    face_level     where the ratio's median sits on his face in shade (the exposure)
    low            scales the soft floor of the ratio (0.55 down to 0.40, times this)
    rim            strength of the edge light along his outline; 0 switches it off
    rim_px         how deep inside his outline the edge light reaches, in pixels at 1152 of frame width
    rim_direction  the screen direction (x right, y up) the edge light faces. Left out: the sun's own x and y,
                   at their own length (a sun far behind him gives a weaker edge). Given: used at length 1, as
                   the source's --rim-dir was.
    self_shade     how much of the sun his own shade takes where self_shade_mask finds it, 0 to 1. 0: he does
                   not shade himself (KNOWN_LIMIT). It is an outline rule, not geometry (SELF_SHADE_LIMIT).
    """

    ratio: float = 6.7
    bounce: float = 0.20
    sky_colour: Tuple[float, float, float] = (1.10, 1.00, 0.95)
    sun_colour: Tuple[float, float, float] = (0.985, 1.00, 1.007)
    bounce_colour: Tuple[float, float, float] = (0.81, 1.00, 1.10)
    face_level: float = 0.85
    low: float = 1.0
    rim: float = 1.0
    rim_px: float = 5.0
    rim_direction: Optional[Tuple[float, float]] = None
    self_shade: float = 0.0


class TooFewPixels(ValueError):
    """His head holds too few usable pixels to read his room's light from. A caller may go on without the
    relight and say so; any other ValueError here is a thing to put right."""


class RoomFit(NamedTuple):
    """fit_room_light's answer. `room` is 3 rows (B,G,R) of 4 numbers: a level, then how the light changes
    toward x, y and z. `explained` is the share of the shading's variance those 4 numbers explain, per channel;
    `kept` is how many pixels each channel's fit stands on."""

    room: np.ndarray
    explained: np.ndarray
    kept: np.ndarray


class SceneLight(NamedTuple):
    """scene_light's answer: the white total (height x width), the coloured total (height x width x 3, B,G,R),
    the sun's part of the white total, and the sun's full strength on a surface that faces it."""

    white: np.ndarray
    coloured: np.ndarray
    sun_term: np.ndarray
    sun_full: float


class ClipConstants(NamedTuple):
    """The two numbers held for the whole clip. `white` (kA; B,G,R) holds his mean colour under white light;
    `exposure` (g) puts his face in shade at the face level. `frames` says what each sampled frame would have
    used by itself; `notes` are sentences for the report, the known limit among them."""

    white: np.ndarray
    exposure: float
    frames: list
    notes: list


class ExtendedRatio(NamedTuple):
    """extend_ratio's answer: the ratio for the whole picture, and the fall-off it was faded with (1 on him,
    0 where the ratio is exactly 1)."""

    ratio: np.ndarray
    weight: np.ndarray


def srgb_to_linear(value):
    """sRGB values (0 to 1) as linear light."""
    value = np.asarray(value, np.float32)
    return np.where(value <= 0.04045, value / 12.92, ((value + 0.055) / 1.055) ** 2.4).astype(np.float32)


def linear_to_srgb(value):
    """Linear light (0 to 1) as sRGB values."""
    value = np.clip(np.asarray(value, np.float32), 0, None)
    return np.where(value <= 0.0031308, value * 12.92, 1.055 * np.power(value, 1 / 2.4) - 0.055).astype(np.float32)


def luminance(bgr):
    """Brightness of B,G,R values (weights 0.0722, 0.7152, 0.2126)."""
    return np.asarray(bgr, np.float32) @ LUMA_BGR


def matte_to_unit(matte):
    """An 8-bit or 16-bit matte as 0 to 1. A float matte is taken as already 0 to 1."""
    if matte.dtype == np.uint8:
        return matte.astype(np.float32) / 255
    if matte.dtype == np.uint16:
        return matte.astype(np.float32) / 65535
    return matte.astype(np.float32)


def _scale(width):
    return float(width) / REFERENCE_WIDTH


def _odd(size):
    size = max(1, int(round(size)))
    return size if size % 2 else size + 1


def _smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def _unit(vector, name):
    vector = np.asarray(vector, np.float64).reshape(-1)
    if vector.shape != (3,) or not np.all(np.isfinite(vector)):
        raise ValueError(f"the {name} direction has to be three numbers (x right, y up, z toward the camera).")
    length = float(np.linalg.norm(vector))
    if abs(length - 1) > 0.01:
        raise ValueError(f"the {name} direction has to be a unit vector; its length is {length:.4f}.")
    return (vector / length).astype(np.float32)


def _boxes(head_box, count):
    """One box for every sample, or one box a sample: always a list of `count` boxes of whole numbers."""
    boxes = np.asarray(head_box, np.float64)
    if boxes.shape == (4,):
        boxes = np.tile(boxes, (count, 1))
    if boxes.shape != (count, 4):
        raise ValueError(f"the head box has to be x0, y0, x1, y1, once or once for each of the {count} sampled frames.")
    return [tuple(int(round(v)) for v in box) for box in boxes]


def _in_box(shape, box):
    """A picture-sized mask that is true inside the box (clipped to the picture)."""
    height, width = shape[:2]
    x0, y0, x1, y1 = box
    mask = np.zeros((height, width), bool)
    mask[max(0, y0):max(0, min(height, y1)), max(0, x0):max(0, min(width, x1))] = True
    return mask


def decode_normals(picture):
    """The 8-bit normal pass as unit vectors (height x width x 3; x right, y up, z toward the camera).

    Read as B,G,R, reversed to R,G,B it is x,y,z = value / 255 x 2 - 1. It is blurred a little (sigma 1.5
    pixels at 1152 of frame width) and brought back to length 1.
    """
    normals = picture[..., 2::-1].astype(np.float32) / 255 * 2 - 1
    normals = cv2.GaussianBlur(normals, (0, 0), 1.5 * _scale(picture.shape[1]))
    return normals / np.maximum(np.linalg.norm(normals, axis=-1, keepdims=True), 1e-4)


def solid_core(alpha):
    """Where he is solid and away from his outline: matte over 250 of 255, eroded 9 x 9 pixels at 1152 of
    frame width (the square is scaled with the width and kept odd)."""
    size = _odd(9 * _scale(alpha.shape[1]))
    return cv2.erode((alpha > 250 / 255).astype(np.uint8), np.ones((size, size), np.uint8)) > 0


def fit_room_light(samples, head_box, sigma=2.5, min_base=0.02, min_pixels=ROOM_MIN_PX, max_take=ROOM_CLIPPED):
    """His room's light by direction, read off his head. Returns a RoomFit.

    samples   a few frames, each (take_linear, base_colour_linear, normals, solid)
    head_box  x0, y0, x1, y1 around his head: one box, or one for each sample. His head only: it is rounded
              and nothing of him shades it; his lap and sleeves sit in his own shade and would be read as a
              direction of the light.

    On the solid pixels inside the box, the shading is take / base colour, per channel (a pixel whose base
    colour is under `min_base` in a channel is left out of that channel). A pixel whose take is at or over
    `max_take` in any channel (0.95 of linear light: a clipped highlight, where the camera did not record how
    bright he was) is left out of every channel; None keeps them. Each channel's shading is fitted by
    least squares on [1, nx, ny, nz], all samples pooled. Then ONE pass against outliers: pixels further than
    `sigma` standard deviations from the fit are dropped and the fit is made again.

    Stops with a sentence when fewer than `min_pixels` pixels are left in any channel.
    """
    if not samples:
        raise ValueError("his room's light cannot be read: no frames were given.")
    normals_rows, shading_rows, usable_rows = [], [], []
    for (take, base, normals, solid), box in zip(samples, _boxes(head_box, len(samples))):
        head = np.asarray(solid, bool) & _in_box(solid.shape, box)
        base_here = base[head].astype(np.float64)
        normals_rows.append(normals[head].astype(np.float64))
        shading_rows.append(take[head].astype(np.float64) / np.maximum(base_here, min_base))
        unclipped = np.ones(len(base_here), bool) if max_take is None else take[head].max(axis=-1) < max_take
        usable_rows.append((base_here >= min_base) & unclipped[:, None])
    directions, shading, usable = np.concatenate(normals_rows), np.concatenate(shading_rows), np.concatenate(usable_rows)
    basis = np.concatenate([np.ones((len(directions), 1)), directions], axis=1)

    def too_few(count, channel):
        return TooFewPixels(
            f"his room's light cannot be read: only {count:,} usable pixels of his head are left in the {CHANNELS[channel]} "
            f"channel, and {min_pixels:,} are needed. Check that the head box lies on his head, that his matte is solid "
            "there, that the base colour pass is not black there and that his head is not clipped to white in the take."
        )

    room, explained, kept = np.zeros((3, 4)), np.zeros(3), np.zeros(3, np.int64)
    for channel in range(3):
        rows, values = basis[usable[:, channel]], shading[usable[:, channel], channel]
        if len(values) < min_pixels:
            raise too_few(len(values), channel)
        first = np.linalg.lstsq(rows, values, rcond=None)[0]
        residual = values - rows @ first
        keep = np.abs(residual) <= sigma * residual.std()
        if int(keep.sum()) < min_pixels:
            raise too_few(int(keep.sum()), channel)
        room[channel] = np.linalg.lstsq(rows[keep], values[keep], rcond=None)[0]
        left = values[keep] - rows[keep] @ room[channel]
        spread = values[keep].var()
        explained[channel] = 1 - left.var() / spread if spread > 0 else 1.0
        kept[channel] = int(keep.sum())
    return RoomFit(room, explained, kept)


def room_light(normals, room):
    """His room's light on every pixel's surface (height x width x 3, B,G,R): [1, n] @ room.T, never under 0.02."""
    room = np.asarray(room, np.float32)
    return np.clip(room[:, 0] + normals @ room[:, 1:].T, ROOM_LIGHT_FLOOR, None)


def scene_light(normals, up, sun, rim=0.0, params=RelightParams(), shade=None):
    """The scene's light on every pixel's surface: an open sky, one sun, and the lit ground's bounce.

    normals  height x width x 3 (or any shape ending in 3)
    up, sun  unit vectors in the normals' space: the world's up, and the direction to the sun
    rim      the least the sun's cosine may be on a pixel (edge_light's picture), or 0
    shade    the share of the sun taken off each pixel, 0 to 1 (self_shade_mask times its strength), or None.
             It acts on the sun's part only: the sky and the bounce are not shaded.

    With u = n . up:
      sky     = pi (1 + u) / 2
      sun     = SUN x max(clip(n . sun, 0), rim),  SUN = ratio x pi / (sun . up)
      bounce  = bounce x (pi + ratio x pi) x (1 - u) / 2
    Returns a SceneLight: the white total, the coloured total (each light times its colour), the sun's part,
    and SUN.
    """
    up, sun = _unit(up, "up"), _unit(sun, "sun")
    height_of_sun = float(sun @ up)
    if height_of_sun <= 0:
        raise ValueError(f"the sun is at or under the horizon as the take camera sees it (sun . up = {height_of_sun:.3f}); this light model needs it above.")
    normals = np.asarray(normals, np.float32)
    u = normals @ up
    sun_on_ground = params.ratio * np.pi
    sun_full = sun_on_ground / height_of_sun
    ground = np.pi + sun_on_ground
    sky = (np.pi * (1 + u) / 2).astype(np.float32)
    bounce = (params.bounce * ground * (1 - u) / 2).astype(np.float32)
    sun_term = (sun_full * np.maximum(np.clip(normals @ sun, 0, None), rim)).astype(np.float32)
    if shade is not None:
        sun_term = sun_term * (1 - np.clip(np.asarray(shade, np.float32), 0, 1))
    white = sky + bounce + sun_term
    coloured = (
        sky[..., None] * np.asarray(params.sky_colour, np.float32)
        + bounce[..., None] * np.asarray(params.bounce_colour, np.float32)
        + sun_term[..., None] * np.asarray(params.sun_colour, np.float32)
    )
    return SceneLight(white, coloured, sun_term, float(sun_full))


def edge_light(alpha, sun_screen, rim=1.0, rim_px=5.0):
    """The least the sun's cosine may be along his outline (height x width), for scene_light's `rim`.

    Beeble's normals do not turn all the way at his outline, so the surface there never comes to face a sun
    that is behind him. Along his outline, where the outline's own outward direction on screen faces the
    sun's direction on screen, the value is

        rim x clip(outward . sun_screen, 0) x exp(-max(depth inside - 1, 0) / rim_px)

    and 0 deeper than 6 x rim_px inside him, and 0 where there is no outline at all.

    sun_screen  the sun's x and y in view space (x right, y up). It is NOT brought to length 1: its length
                scales the edge light, as in the source.
    rim_px      in pixels at 1152 of frame width (scaled with the picture's width, as the blur is)
    outward is minus the gradient of the matte blurred by sigma 3; depth inside is the distance from the
    matte's half-way line (alpha over 0.5).
    """
    scale = _scale(alpha.shape[1])
    reach = rim_px * scale
    soft = cv2.GaussianBlur(alpha.astype(np.float32), (0, 0), 3.0 * scale)
    across = cv2.Sobel(soft, cv2.CV_32F, 1, 0, ksize=3)
    down = cv2.Sobel(soft, cv2.CV_32F, 0, 1, ksize=3)
    steep = np.maximum(np.hypot(across, down), 1e-5)
    outward_x, outward_y = -across / steep, down / steep
    depth = cv2.distanceTransform((alpha > 0.5).astype(np.uint8), cv2.DIST_L2, 5)
    facing = np.clip(outward_x * float(sun_screen[0]) + outward_y * float(sun_screen[1]), 0, None)
    light = rim * facing * np.exp(-np.maximum(depth - 1, 0) / reach)
    return (light * (depth < 6 * reach) * (steep > 1e-3 / scale)).astype(np.float32)


def _rim(alpha, sun, params):
    """edge_light with the params' strength, reach and direction; 0 when the edge light is off."""
    if params.rim <= 0:
        return 0.0
    if params.rim_direction is None:
        direction = _unit(sun, "sun")[:2]
    else:
        direction = np.asarray(params.rim_direction, np.float32)
        direction = direction / max(float(np.linalg.norm(direction)), 1e-6)
    return edge_light(alpha, direction, params.rim, params.rim_px)


def self_shade_mask(alpha, up, sun, gap_px=SHADE_GAP_PX, run_px=SHADE_RUN_PX, reach_px=SHADE_REACH_PX):
    """Where he is in his own shade, by his outline alone (height x width, 0 to 1). An outline rule, not geometry.

    From each pixel, step across the screen toward the sun (the sun's x and y in view space). The pixel is in
    his own shade when his matte (alpha over 0.5) goes on in that direction: past a short gap (`gap_px`, so the
    band just inside his sun-facing outline keeps the sun), there are at least `run_px` pixels of him within
    the reach. Fewer than that shade it in part: the value is smooth from 0 (none of him that way) to 1 (a full
    run), and the picture is blurred a little, so the shade has a soft edge. It is 0 off him.

    The lengths are in pixels at 1152 of frame width. The reach is `reach_px` for a sun 45 degrees up and is
    scaled by 1 / tan(the sun's height above the horizon as the passes see it), kept between 0.35 and 3 times:
    a higher sun reaches less far. A sun with no direction across the screen (straight behind him or straight
    at him, its x and y together under 0.05) shades nothing here.

    What it cannot know is in SELF_SHADE_LIMIT.
    """
    alpha = np.asarray(alpha, np.float32)
    up, sun = _unit(up, "up"), _unit(sun, "sun")
    across = float(np.hypot(sun[0], sun[1]))
    inside = alpha > 0.5
    if across < 0.05 or not inside.any():
        return np.zeros(alpha.shape, np.float32)
    height_of_sun = float(np.clip(sun @ up, 1e-3, 0.999))
    scale = _scale(alpha.shape[1])
    reach_scale = float(np.clip(np.sqrt(1 - height_of_sun ** 2) / height_of_sun, *SHADE_REACH_SCALE))
    gap = max(1, int(round(gap_px * scale)))
    run = max(1.0, run_px * scale)
    reach = max(gap + 1, int(round(reach_px * scale * reach_scale)))
    # turn the picture so that the sun's direction across the screen points up the rows, count along columns, turn back
    dx, dy = float(sun[0]) / across, -float(sun[1]) / across            # picture coordinates: x right, y DOWN
    rows, columns = alpha.shape
    side = int(np.ceil(np.hypot(rows, columns))) + 4
    turn = np.array([[-dy, dx], [-dx, -dy]], np.float64)                 # takes (dx, dy) to (0, -1)
    middle = np.array([(columns - 1) / 2.0, (rows - 1) / 2.0])
    there = np.hstack([turn, ((side - 1) / 2.0 - turn @ middle).reshape(2, 1)])
    turned = cv2.warpAffine(inside.astype(np.float32), there, (side, side), flags=cv2.INTER_LINEAR, borderValue=0)
    summed = np.vstack([np.zeros((1, side), np.float32), np.cumsum(turned, axis=0, dtype=np.float64).astype(np.float32)])
    row = np.arange(side)
    near = np.clip(row - gap + 1, 0, side)                               # the window ends `gap` rows toward the sun
    far = np.clip(row - gap - reach + 1, 0, side)
    of_him = summed[near] - summed[far]
    shade = cv2.warpAffine(_smooth(of_him / run).astype(np.float32), there, (columns, rows), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderValue=0)
    shade = cv2.GaussianBlur(shade, (0, 0), max(3.0 * scale, 0.5))
    return (np.clip(shade, 0, 1) * inside).astype(np.float32)


def _shade(alpha, up, sun, params):
    """self_shade_mask times the params' strength; None when his own shade is off."""
    if params.self_shade <= 0:
        return None
    return self_shade_mask(alpha, up, sun) * np.float32(min(float(params.self_shade), 1.0))


def head_box_from_matte(alpha):
    """A head box read off his matte, for when none is given: (x0, y0, x1, y1).

    The rows his matte holds (alpha over 0.5) are found; the box is the top fifth of that height, and the
    columns his matte holds in those rows. It is an estimate: a hand raised above his head is read as his
    head, and a wide hat widens it. A box given by a person is better and wins.
    """
    inside = np.asarray(alpha) > 0.5
    rows = np.flatnonzero(inside.any(axis=1))
    if not len(rows):
        raise ValueError("a head box cannot be read off his matte: it holds no pixel of him.")
    y0 = int(rows[0])
    y1 = min(inside.shape[0], y0 + max(1, int(np.ceil(HEAD_SHARE * (int(rows[-1]) - y0 + 1)))))
    columns = np.flatnonzero(inside[y0:y1].any(axis=0))
    return int(columns[0]), y0, int(columns[-1]) + 1, y1


def crop_turn(crop_centre, frame_size, focal_px):
    """The turn from the take camera's view to the view through the middle of a crop of its frame: a 3 x 3
    matrix whose rows are the crop view's right, up and back axes, written in the take camera's own axes.

    A normal pass made from a crop of the take is measured from the view through the crop's middle, not through
    the frame's. The frame's middle is taken as the lens's axis. The turn is the smallest one that takes the
    lens's axis to the ray through the crop's middle (no roll is added).

    crop_centre  the crop's middle in pixels of the take's frame (x right, y down)
    frame_size   the take frame's (width, height)
    focal_px     the take lens's focal length in pixels of the take's frame
    """
    x = float(crop_centre[0]) - float(frame_size[0]) / 2.0
    y = float(crop_centre[1]) - float(frame_size[1]) / 2.0
    if not (np.isfinite(focal_px) and float(focal_px) > 0):
        raise ValueError("the take's focal length has to be a number of pixels over 0.")
    ray = np.array([x, -y, -float(focal_px)], np.float64)
    ray /= np.linalg.norm(ray)
    axis = np.array([0.0, 0.0, -1.0])
    spin = np.cross(axis, ray)
    sine, cosine = float(np.linalg.norm(spin)), float(axis @ ray)
    if sine < 1e-12:
        return np.eye(3)
    k = spin / sine
    cross = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    turned = np.eye(3) + sine * cross + (1 - cosine) * (cross @ cross)   # takes the lens's axes to the crop view's
    return turned.T


def view_vectors(camera_rotation, sun_world, crop_centre, frame_size, focal_px, world_up=(0.0, 0.0, 1.0)):
    """The world's up and the direction to the sun, as the normal pass sees them. Returns (up, sun), unit vectors
    in the normals' space (x right, y up, z toward the camera).

    camera_rotation  the take camera's three axes in the world, as rows: its right, its up and its back (the
                     way from the scene to the camera). A guide's camera gives exactly this (guide_geometry
                     camera_track: "rotation").
    sun_world        the unit direction TO the sun in the world (z up)
    crop_centre, frame_size, focal_px   as crop_turn takes them
    Nothing here is typed by a person: the two vectors are computed from the camera, the sun and the crop.
    """
    rotation = np.asarray(camera_rotation, np.float64)
    if rotation.shape != (3, 3) or not np.allclose(rotation @ rotation.T, np.eye(3), atol=1e-4):
        raise ValueError("the camera's rotation has to be its right, up and back axes as three unit rows at right angles.")
    to_view = crop_turn(crop_centre, frame_size, focal_px) @ rotation
    up = to_view @ np.asarray(world_up, np.float64)
    sun = to_view @ np.asarray(sun_world, np.float64)
    return (up / np.linalg.norm(up)).astype(np.float32), (sun / np.linalg.norm(sun)).astype(np.float32)


def sun_words(up, sun):
    """Where the sun is, in plain words relative to the take's view: in front of him or behind him, how high,
    and to which side of the screen. For the report. `up` and `sun` are view_vectors' two."""
    up, sun = _unit(up, "up").astype(np.float64), _unit(sun, "sun").astype(np.float64)
    high = float(np.degrees(np.arcsin(np.clip(sun @ up, -1, 1))))
    level = sun - (sun @ up) * up                       # the sun's direction along the ground
    back = np.array([0.0, 0.0, 1.0]) - up[2] * up       # toward the camera, along the ground
    right = np.cross(up, back)
    if np.linalg.norm(level) < 1e-3 or np.linalg.norm(back) < 1e-3:
        return f"from straight overhead, {high:.0f} degrees up"
    level, back, right = level / np.linalg.norm(level), back / np.linalg.norm(back), right / np.linalg.norm(right)
    toward_camera, to_right = float(level @ back), float(level @ right)
    side_angle = float(np.degrees(np.arctan2(abs(to_right), abs(toward_camera))))
    side = "right" if to_right > 0 else "left"
    if side_angle > 70:
        where = f"from screen {side}"
    else:
        where = "from behind him" if toward_camera < 0 else "from in front of him (the camera's side)"
        if side_angle > 20:
            where += f", to screen {side}"
        elif side_angle > 3:
            where += f", a little to screen {side}"
    return where.replace(", ", f", {high:.0f} degrees up, ", 1) if ", " in where else f"{where}, {high:.0f} degrees up"


def soft_knee(ratio, low=1.0):
    """The ratio rolled off softly at both ends: above 1.6 it bends toward 2.6; below 0.55 x low it bends
    toward 0.40 x low. Between the two it is untouched."""
    floor, soft = KNEE_LOW * low, KNEE_LOW_SOFT * low
    ratio = np.where(ratio > KNEE_HIGH, KNEE_HIGH + np.tanh(ratio - KNEE_HIGH), ratio)
    return np.where(ratio < floor, floor + soft * np.tanh((ratio - floor) / soft), ratio).astype(np.float32)


def face_in_shade(solid, normals, head_box, scene):
    """His face in shade: where the exposure is set and read. Returns (mask, used_fallback).

    Solid pixels inside the head box, under the top 20 % of the box (his hat or hairline, where the sun
    lands), facing the camera (nz over 0.6), that the sun does not reach (its part under 2 % of its full
    strength). When fewer than 500 such pixels exist, every solid pixel of the head box the sun does not
    reach is used instead, and used_fallback is True.
    """
    _, y0, _, y1 = head_box
    in_head = np.asarray(solid, bool) & _in_box(solid.shape, head_box) & (scene.sun_term < SUN_REACHES * scene.sun_full)
    under_the_top = np.arange(solid.shape[0])[:, None] >= y0 + 0.2 * (y1 - y0)
    face = in_head & under_the_top & (normals[..., 2] > 0.6)
    if int(face.sum()) >= FACE_MIN_PX:
        return face, False
    return in_head, True


def _uncorrected(normals, alpha, room, up, sun, params):
    """The scene's white light over his room's light, before any hold, colour, exposure or knee; and the scene."""
    scene = scene_light(normals, up, sun, _rim(alpha, sun, params), params, _shade(alpha, up, sun, params))
    return scene.white[..., None] / room_light(normals, room), scene


def clip_constants(samples, room, up, sun, head_box, params=RelightParams()):
    """The white hold (kA) and the exposure (g), ONCE FOR THE CLIP. Returns a ClipConstants.

    samples   a few frames across the clip, each (take_linear, normals, alpha)
    head_box  x0, y0, x1, y1 around his head: one box, or one for each sample

    On each sampled frame, on his solid core:
      kA = mean(take) / mean(take x ratio), per channel: under white light his mean colour stays what it was
           (his room's colour is already in the room light).
    The clip's kA is the median of those. Then, with the clip's kA and the scene's colours in:
      g = face_level / the median brightness of the ratio on his face in shade (face_in_shade).
    The clip's g is the median of those. Every frame is then multiplied by the same two numbers: the white
    hold and the exposure are set once for the clip. The ratio itself still follows the passes on each frame.
    """
    if not samples:
        raise ValueError("the clip's white hold and exposure cannot be set: no frames were given.")
    boxes = _boxes(head_box, len(samples))
    worked = []
    for number, (take, normals, alpha) in enumerate(samples, start=1):
        ratio, scene = _uncorrected(normals, alpha, room, up, sun, params)
        solid = solid_core(alpha)
        if not solid.any():
            raise ValueError(f"sampled frame {number} has no solid pixels of him: his matte is empty or only a soft edge there.")
        mean_take = take[solid].astype(np.float64).mean(0)
        hold = mean_take / np.maximum((take[solid].astype(np.float64) * ratio[solid]).mean(0), 1e-6)
        worked.append((ratio, scene, solid, normals, hold))
    white = np.median(np.stack([w[4] for w in worked]), axis=0).astype(np.float32)

    frames, notes, exposures = [], [SELF_SHADE_LIMIT if params.self_shade > 0 else KNOWN_LIMIT], []
    for number, ((ratio, scene, solid, normals, hold), box) in enumerate(zip(worked, boxes), start=1):
        face, fallback = face_in_shade(solid, normals, box, scene)
        count = int(face.sum())
        if count == 0:
            raise ValueError(
                f"the exposure cannot be set on sampled frame {number}: no solid pixel of his head box is out of the sun. "
                "Check that the head box lies on his head and that the sun's direction is right."
            )
        if fallback:
            notes.append(
                f"On sampled frame {number} fewer than {FACE_MIN_PX} pixels of his face in shade were found, so the exposure "
                f"was set on all {count:,} solid pixels of his head box that the sun does not reach."
            )
        coloured = ratio * white * (scene.coloured / scene.white[..., None])
        exposure = params.face_level / float(np.median(luminance(coloured[face])))
        exposures.append(exposure)
        frames.append({
            "white": [round(float(v), 6) for v in hold],
            "exposure": round(exposure, 6),
            "face_px": count,
            "face_from": "his head box out of the sun" if fallback else "his face in shade",
        })
    return ClipConstants(white, float(np.median(exposures)), frames, notes)


def relight_ratio(normals, alpha, room, up, sun, constants, params=RelightParams()):
    """The number each of his pixels is multiplied by, per channel (height x width x 3, B,G,R).

    In order: the scene's white light over his room's light; times the clip's white hold (constants.white);
    times the scene's colours (coloured total over white total); times the clip's exposure
    (constants.exposure); then the soft knee. The take itself is not read: the two numbers that came from it
    are the clip's, handed in.

    It is only meaningful on him. extend_ratio makes it safe for his soft edge and for the rest of the picture.
    """
    ratio, scene = _uncorrected(normals, alpha, room, up, sun, params)
    ratio = ratio * np.asarray(constants.white, np.float32) * (scene.coloured / scene.white[..., None]) * np.float32(constants.exposure)
    return soft_knee(ratio, params.low)


def extend_ratio(ratio, alpha, near_px=12.0, far_px=24.0):
    """The ratio carried out past his outline, so his soft edge gets no hairline and no halo. Returns an
    ExtendedRatio (the ratio and the fall-off).

    The ratio means something only on him, and his matte has a soft edge whose pixels are part him.
      - On him (alpha over 0.5) the ratio is untouched.
      - Outside, every pixel takes the ratio of the nearest pixel on him, so a soft-edge pixel is multiplied by
        the same number as the pixel just inside it. What the ratio held outside is never read.
      - The outside band is then blurred lightly (sigma 2 pixels at 1152 of frame width), with no blur at the
        boundary itself and the full blur from about 5 pixels out, so the lines where two "nearest" pixels
        meet do not show.
      - From `near_px` to `far_px` outside (12 and 24 pixels at 1152 of frame width) it fades smoothly to 1,
        and further out it is exactly 1: the rest of the picture is not touched.
    """
    alpha = np.asarray(alpha, np.float32)
    ratio = np.asarray(ratio, np.float32)
    inside = alpha > 0.5
    if not inside.any():
        return ExtendedRatio(np.ones_like(ratio), np.zeros(alpha.shape, np.float32))
    if inside.all():
        return ExtendedRatio(ratio.copy(), np.ones(alpha.shape, np.float32))
    scale = _scale(alpha.shape[1])
    distance, labels = cv2.distanceTransformWithLabels((~inside).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    nearest = np.zeros(int(labels.max()) + 1, np.int64)
    nearest[labels[inside]] = np.flatnonzero(inside)
    filled = ratio.reshape(-1, ratio.shape[-1])[nearest[labels]]
    blurred = cv2.GaussianBlur(filled, (0, 0), max(2.0 * scale, 0.5))
    blur_share = _smooth((distance - 1) / max(4.0 * scale, 1.0))
    carried = filled + (blurred - filled) * blur_share[..., None]
    weight = np.where(inside, 1.0, 1 - _smooth((distance - near_px * scale) / max((far_px - near_px) * scale, 1e-6))).astype(np.float32)
    weight[~inside & (distance >= far_px * scale)] = 0.0
    out = np.where((weight == 1)[..., None], carried, 1 + (carried - 1) * weight[..., None])
    out = np.where(inside[..., None], ratio, out)
    out[weight == 0] = 1.0
    return ExtendedRatio(out.astype(np.float32), weight)


def apply_relight(take, ratio, saturation=1.0, weight=None):
    """His take times the ratio, in linear light. Returns a picture of the same type and shape as `take`.

    take        8-bit or 16-bit sRGB, B,G,R (a fourth channel, a matte, is passed through untouched)
    ratio       extend_ratio's ratio, height x width x 3
    saturation  1 leaves his colours as the ratio made them. Any other number moves each colour toward or away
                from its own brightness, in linear light: out = brightness + saturation x (colour - brightness).
    weight      where the saturation acts, 0 to 1: extend_ratio's fall-off. Left out, it acts wherever the
                ratio is not 1.

    A pixel whose ratio is exactly 1 and that the saturation does not act on is the take's own value, bit for
    bit. So with a ratio of 1 everywhere and a saturation of 1 the picture that comes back is the take.
    """
    if take.dtype == np.uint8:
        top = 255.0
    elif take.dtype == np.uint16:
        top = 65535.0
    else:
        raise ValueError(f"the take has to be an 8-bit or a 16-bit picture; this one is {take.dtype}.")
    colour = take[..., :3]
    ratio = np.asarray(ratio, np.float32)
    if ratio.shape != colour.shape:
        raise ValueError(f"the ratio's shape {ratio.shape} is not the take's {colour.shape}.")
    changed = (ratio != 1).any(-1)
    light = srgb_to_linear(colour.astype(np.float32) / top) * ratio
    if saturation != 1.0:
        share = changed.astype(np.float32) if weight is None else np.asarray(weight, np.float32)
        brightness = luminance(light)[..., None]
        light = brightness + (1 + (saturation - 1) * share)[..., None] * (light - brightness)
        changed = changed | (share > 0)
    relit = np.round(np.clip(linear_to_srgb(np.clip(light, 0, 1)), 0, 1) * top).astype(take.dtype)
    out = take.copy()
    out[..., :3] = np.where(changed[..., None], relit, colour)
    return out


def relight_stats(take_linear, normals, alpha, ratio, up, sun, head_box, params=RelightParams()):
    """One sampled frame's numbers for the report, as a dict of plain numbers.

    ratio  relight_ratio's (or extend_ratio's: on his solid core they are the same)

    face_ratio                the ratio's median brightness on his face in shade (the face level, when it held)
    face_px, face_from        how many pixels that was read on, and which pixels
    ratio_p01 ... ratio_p99   the 1, 10, 50, 90 and 99 % points of the ratio's brightness on his solid core
    sun_reaches               the share of his solid pixels the sun reaches
    rolled_high, rolled_low   the shares of his solid pixels past the knee at the top and at the bottom
    mean_before, mean_after   his mean brightness on the solid core, in linear light, before and after
    """
    scene = scene_light(normals, up, sun, _rim(alpha, sun, params), params, _shade(alpha, up, sun, params))
    solid = solid_core(alpha)
    if not solid.any():
        raise ValueError("this frame has no solid pixels of him: his matte is empty or only a soft edge.")
    box = _boxes(head_box, 1)[0]
    face, fallback = face_in_shade(solid, normals, box, scene)
    on_core = luminance(ratio[solid])
    points = np.percentile(on_core, [1, 10, 50, 90, 99])
    take_core = take_linear[solid].astype(np.float64)
    return {
        "face_ratio": float(np.median(luminance(ratio[face]))) if face.any() else None,
        "face_px": int(face.sum()),
        "face_from": "his head box out of the sun" if fallback else "his face in shade",
        "ratio_p01": float(points[0]),
        "ratio_p10": float(points[1]),
        "ratio_p50": float(points[2]),
        "ratio_p90": float(points[3]),
        "ratio_p99": float(points[4]),
        "sun_reaches": float((scene.sun_term[solid] > SUN_REACHES * scene.sun_full).mean()),
        "rolled_high": float((on_core > KNEE_HIGH).mean()),
        "rolled_low": float((on_core < KNEE_LOW * params.low).mean()),
        "mean_before": float(luminance(take_core.mean(0))),
        "mean_after": float(luminance((take_core * ratio[solid]).mean(0))),
    }
