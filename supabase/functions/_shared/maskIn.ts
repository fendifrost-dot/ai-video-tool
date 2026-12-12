// Same rules as workers/blender/maskIn.mjs. maskIn.test.ts holds the two together.
// @ts-nocheck
// A mask-in's options and its plate, checked. Version 1 (workers/blender/README.md, "Mask him in over a plate").
//
// A mask-in lays the performer's real take over a plate through a saved shot guide's camera: the guide gives
// the camera move and where his take card stands, the plate is a video of the place made elsewhere from the same
// move without him. No model touches him and nothing of him is generated. It is his take on ONE FLAT CARD: it reads only while the
// camera stays near the card's front, and nothing here calls it 3D.
//
// This module holds what is decided before a frame is touched: which options a mask-in takes and their bounds,
// that the guide has exactly one take card, and how the plate's frames are paired to the guide's (plateConform).
// It runs in three places and gives the same answer in each: avt-mcp (queue_mask_in), edit-render-worker-api
// (before a job is handed over, and again on the worker's result) and the Studio worker (before a frame is
// decoded). The edge copy is supabase/functions/_shared/maskIn.ts, and maskIn.test.ts holds the two together.
// No network, no file, no Blender, and no import: the two copies are one text.
//
// The plate is paired to the guide BY FRAME NUMBER, never by the clock, and it is never retimed in silence. A
// plate at another frame rate stops the job with the two numbers unless the job says how to pair them
// (frame_map). A plate shorter than the guide stops the job: nothing is held, looped or stretched. A longer one
// gives its first frames and the rest is said to be unused. What was done is written down as numbers and as
// sentences, and the same sentences reach the job's log and the report.
//
// HIS TAKE is held the same way (maskInTakeRate): a card shows one take frame on each guide frame, so a take
// that is not 24 frames a second would play at another speed and his mouth would leave the song. It stops the
// job unless the job says to pair it by frame number as it is (take_frame_map "index").
//
// A FILE THAT DOES NOT SAY ITS COLOUR MATRIX (maskInColourRule) is read the way a browser plays it: as BT.709
// when it is 720 pixels high or more, and with ffmpeg's own reading (BT.601) under that. The assumption is
// written into the report and is a line to know.
//
// THE PROOF (maskInProofErode) is taken on the written pre-grain frames, on the part of his matte that is
// solid PAST THE REACH of the outline finish. The reach is worked out here from the finish and his size on
// screen, the same way mask_in_comp.py works it out, and AVT holds a report to it.
//
// The outline finish's numbers are the chain's own where they apply (docs/videos/meditate/build/01_THE_CHAIN.md
// step 11; 08_FINISH.md). Every one can be set per render and none is a rule: 0 switches a step off.

export const MASK_IN_VERSION = 1;
export const MASK_IN_FPS = 24;
/** How far from the guide's rate a plate's own rate may be and still be paired frame for frame (23.976 is inside it). */
export const PLATE_FPS_TOLERANCE = 0.05;
/** The two ways a job may say a plate at another rate is paired: by frame number, or by the nearest frame in time. */
export const PLATE_FRAME_MAPS = ["index", "nearest"];
/** The one filter a plate of another size is resampled with, once, by ffmpeg's scaler in the decode. No model. */
export const PLATE_FILTER = "bicubic";
/** The one way a job may say a take at another rate is paired: by frame number, as it is. */
export const TAKE_FRAME_MAPS = ["index"];
/** From this height up, a file that names no colour matrix is read as BT.709, the way a browser plays it (worker.mjs REVIEW_COLOUR_FILTER). */
export const UNTAGGED_BT709_HEIGHT = 720;
/** The plain core of his matte: alpha exactly 1, eroded this many pixels (mask_in_comp.py CORE_ERODE_PX). */
export const MASK_IN_CORE_ERODE_PX = 3;
/** The deep core of the proof stands this far past the finish's reach (mask_in_comp.py PROOF_MARGIN_PX). */
export const MASK_IN_PROOF_MARGIN_PX = 1;
/** The last, fine blur of the edge band (mask_in_comp.py FINE_BLUR). */
const FINE_BLUR = 0.6;
/** The marked copy of the head still: every pixel the outline step touched, marked. */
export const MASK_IN_TOUCHED_STILL = "still_head_closest_outline_touched.png";

/**
 * How the card pass resamples his take onto the frame (mask_in.py, which holds the same numbers; maskIn.test.ts
 * reads that file and holds the two together). His take is sized and positioned to follow the camera, so its
 * pixels are resampled once. The picture node reads "Linear"; Blender's "Cubic" was measured and is worse (a
 * smoothing spline: it kept 30% of 1 px stripes at 1:1 where Linear kept 99%); "Closest" is never used. The
 * render's reconstruction filter is `narrow` where one take pixel covers one frame pixel or more, and widens in a
 * straight line to `wide` at `wideAt` and under, where a narrow filter lets moire through. `measured` is what a
 * render kept of the RMS contrast of stripes of 80 and 180 on a synthetic take (mask_in_test.py).
 */
export const MASK_IN_CARD = Object.freeze({
  interpolation: "Linear",
  narrow: 0.01,
  wide: 1.5,
  wideAt: 0.75,
  measured: Object.freeze({
    how: "RMS contrast kept of stripes of 80 and 180, 1, 2 and 4 take pixels wide, on a synthetic take (mask_in_test.py); 1 is all of it",
    "at_1_to_1": { on_the_grid: { "1px": 0.99, "2px": 0.99, "4px": 0.99 }, half_a_pixel_off: { "1px": 0.0, "2px": 0.71, "4px": 0.87 } },
    "at_0.5": { on_the_grid: { "2px": 0.38, "4px": 0.66 }, half_a_pixel_off: { "2px": 0.0, "4px": 0.65 } },
    means:
      "at 1:1 his take's pixels come through as they are only where the card's pixels fall on the frame's. Half a pixel off, two neighbours are averaged: detail 1 pixel wide is lost, 2 pixels wide keeps 71%. Shown smaller than it is, his take is averaged down to the frame.",
  }),
});
/** The card pass in one line, for a tool's description and the panel: what it does to his pixels, with the measured numbers. */
export const MASK_IN_CARD_LINE =
  "His take is sized and positioned to follow the camera, which resamples it once (linear). Measured on stripes at 1:1: on the pixel grid his pixels come through to within 1 of 255 levels (it keeps 99% of detail 1 pixel wide); half a pixel off the grid it keeps 0% of detail 1 pixel wide, 71% of 2 pixels and 87% of 4. Shown between 0.75 and 1 of its own size, detail finer than the frame's pixels can shimmer as the card moves, and sharpness can breathe as a move crosses 1:1. The picture is the guide's size and no larger.";
/** What this job does to his pixels, in one line: the panel's limit line and every description say this. */
export const MASK_IN_HIS_PIXELS_LINE =
  "No model touches him and nothing of him is generated. His take is resampled once by this job (the card pass). The outline step then changes only a band at his outline: edge pixels take the colour of his own neighbouring pixels, and a light wrap of the plate goes on the edge band; the report gives the levels and the depth measured. One grain and one encode follow.";

/**
 * The outline finish as the Meditate chain ran it, where it applies to a card over a plate: edge colour from
 * inside 3.0, edge tween 6, wrap 0.15, one grain of 1.7 (clump size 0.9), last. edge_colour is a length on him, in
 * pixels of his take (the chain ran at 4K with his take near its own size): the render multiplies it by his size
 * on screen on each frame. grain_size is a length on the frame, in pixels of a frame 3840 high: the render scales
 * it to its own frame. The report gives the number used beside the number given (mask_in_comp.py). The
 * vignette is 0: step 11 does not list one, and the plate is a picture with its own lens. The chain's lens blur
 * by distance has no place here: the plate is a picture with its own lens and there is no depth of it. The
 * chain's first finish step, the scene to his white, does have a place: here the plate IS the scene, so the
 * step is offered on the plate (scene_gain_r, scene_gain_g, scene_gain_b, each off at 1). Each plate channel is
 * multiplied in linear light before anything is laid on it: it changes the plate, and so what shows through his
 * soft edge and goes into the wrap band (MASK_IN_PLATE_EDGE). The chain's own numbers (0.701,
 * 0.724, 0.679) were read off the Blender terrace plate, not off a generated plate: none is a rule and the step
 * is off unless a render asks for it. So is his shadow (shadow, off at 0; shadow_soft, the sun's width in
 * degrees): a factor rendered on one flat ground plane at the height of his contact (the guide's set is not in
 * that pass) and the set plan's own sun, with his matte as the caster's shape, multiplies the plate in linear light by
 * 1 - shadow x (1 - factor), before he is laid over it. A result made with either is a test until the owner judges it.
 * So is the plate's sky brought to a given colour (sky_r, sky_g, sky_b, sRGB 0 to 1: all three or none; sky_amount,
 * how much of the shift, 1 when a colour is given and no amount is; sky_reach, how far from the plate's own sky
 * colour the key goes). It is off at sky_amount 0, where the three colour numbers say nothing. The plate's own sky
 * colour is measured once for the render; on every plate frame the pixels near that colour are moved toward the
 * colour asked, before the gain, before his shadow and before he is laid over the plate. It shifts colour: it does
 * not draw clouds (MASK_IN_SKY, MASK_IN_SKY_LIMITS).
 * There is no choke, and the matte is used as it came, unless a render asks for its soft edge to be firmed:
 * matte_floor and matte_ceiling, off at 0 and 1. With either off its resting number the card pass's alpha is
 * remapped on every frame by itself, alpha' = clamp((alpha - floor) / (ceiling - floor), 0, 1), on his WHOLE
 * outline, before the composite, the edge colour, the wrap and the proof. It is not a touch-up of one place and
 * it does nothing across time. A floor over 0 makes the faintest part of his soft edge clear, which is what a
 * choke does to that part; the report says so. A result made with it is a test until the owner judges it
 * (docs/PROBLEM_INDEX.md: "a matte fix only as a test shown to Fendi").
 */
export const MASK_IN_FINISH = Object.freeze({
  edge_colour: 3,
  edge_tween: 6,
  wrap: 0.15,
  grain: 1.7,
  grain_size: 0.9,
  vignette: 0,
  matte_floor: 0,
  matte_ceiling: 1,
  scene_gain_r: 1,
  scene_gain_g: 1,
  scene_gain_b: 1,
  shadow: 0,
  shadow_soft: 4,
  sky_r: 0,
  sky_g: 0,
  sky_b: 0,
  sky_amount: 0,
  sky_reach: 26,
});
/** The same bounds the crane's finish holds (craneMove.mjs BOUNDS.finish_*): the wrap stops at 0.15, the PROBLEM_INDEX limit. */
export const MASK_IN_BOUNDS = Object.freeze({
  edge_colour: [0, 12],
  edge_tween: [0, 24],
  wrap: [0, 0.15],
  grain: [0, 8],
  grain_size: [0.3, 3],
  vignette: [0, 0.6],
  matte_floor: [0, 0.4],
  matte_ceiling: [0.5, 1],
  // the crane's finish_scene_gain bounds (craneMove.mjs BOUNDS.finish_scene_gain)
  scene_gain_r: [0.2, 2],
  scene_gain_g: [0.2, 2],
  scene_gain_b: [0.2, 2],
  // the share of the sun's light his shadow takes off the plate at its darkest; 0.9 leaves a tenth
  shadow: [0, 0.9],
  // the sun's angular width, in degrees: how soft the edge of his shadow is
  shadow_soft: [0, 12],
  // the colour the plate's sky is brought to, sRGB: all three or none
  sky_r: [0, 1],
  sky_g: [0, 1],
  sky_b: [0, 1],
  // how much of the shift is applied; 0 is off
  sky_amount: [0, 1],
  // how far from the plate's own sky colour the key reaches, as a colour distance (CIE Lab)
  sky_reach: [8, 60],
});
/** The chain's own scene-to-his-white numbers (crane finish scene_gain_rgb), read off the Blender terrace plate. Said beside a gain, never used as one. */
export const MASK_IN_CHAIN_SCENE_GAIN = Object.freeze([0.701, 0.724, 0.679]);
/**
 * What the plate numbers do to him, said exactly (mask_in_comp.py PLATE_EDGE). The proof covers his matte's deep core
 * only: at his soft edge (alpha under 1) the plate as finished shows through, and the light wrap blends a blurred copy
 * of it into his edge band.
 */
export const MASK_IN_PLATE_EDGE =
  "It changes the plate. Nothing is done to his take's pixels inside the core of his matte (the proof); at his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is.";
/** Whether a finish brings the plate to his white: any of the three gains off 1. Pure. */
export function maskInGainOn(finish) {
  return ["scene_gain_r", "scene_gain_g", "scene_gain_b"].some((k) => finish?.[k] !== undefined && finish?.[k] !== null && Number(finish[k]) !== 1);
}
/** The three gains as a list, red, green, blue; 1 where a finish leaves one out. Pure. */
export function maskInGainOf(finish) {
  return ["scene_gain_r", "scene_gain_g", "scene_gain_b"].map((k) => (finish?.[k] === undefined || finish?.[k] === null ? 1 : Number(finish[k])));
}
/** What bringing the plate to his white is, in words, from the three numbers alone. Pure. */
export function maskInGainWords(finish) {
  const rgb = maskInGainOf(finish);
  const numbers = `red ${trim(rgb[0], 3)}, green ${trim(rgb[1], 3)}, blue ${trim(rgb[2], 3)}`;
  if (!maskInGainOn(finish)) return { applied: false, rgb: [1, 1, 1], numbers, line: "the plate is laid as it was decoded: no gain" };
  return {
    applied: true,
    rgb,
    numbers,
    what: `the plate was brought to his white: each of its channels multiplied in linear light (${numbers}), before ${maskInShadowOn(finish) ? "his shadow and before " : ""}he was laid over it. ${MASK_IN_PLATE_EDGE}`,
    chain: `the chain's step 1 of the finish (the scene to his white), moved onto the plate. The chain's own numbers (${MASK_IN_CHAIN_SCENE_GAIN.join(", ")}) were read off the Blender terrace plate, not off this plate: no number is a rule, and the step is off unless a render asks for it.`,
    line: `the plate was brought to his white (${numbers}, in linear light)`,
  };
}
/** Whether a finish lays his shadow on the plate: shadow over 0. Pure. */
export function maskInShadowOn(finish) {
  return Number(finish?.shadow) > 0;
}
/** A pixel counts as in his shadow when the factor there is under this: his outline takes more than half the sun's light. */
export const MASK_IN_SHADOW_IN = 0.5;
/** What the caster is (mask_in_shadow.py CASTER_WORDS). */
export const MASK_IN_SHADOW_CASTER = "his front outline turned to face the sun: an approximation of his shape from the sun's side, not his true side outline";
/** What his shadow on the plate is not (mask_in_shadow.py LIMITS). Said with every shadow, in the report, the log and the tool's description. */
export const MASK_IN_SHADOW_LIMITS = Object.freeze([
  "it falls on one flat ground plane at the height of his contact, seen through the guide's camera. It does not climb a wall, a step or anything else, and it does not know what the plate drew on its floor. The plate followed the guide's camera only approximately, so it can sit slightly off the plate's floor.",
  `the caster is ${MASK_IN_SHADOW_CASTER}, turned at most 90 degrees so that his left stays his left.`,
  "the plate's own light is whatever the generator drew and can disagree with the set plan's sun, so his shadow can point another way than the plate's own shadows: look at it.",
  "the guide's set and its stand-in people are not in this pass: nothing of them receives his shadow or casts one. So under a roof or inside a hall, where the plan's sun would not reach, his shadow is still drawn: leave the shadow off for a shot there.",
  "nothing else of the plate casts onto him, and he takes no light from it.",
  "it is a draft step: a test until the owner judges it.",
]);
/** What laying his shadow on the plate is, in words, from the finish alone. Pure. */
export function maskInShadowWords(finish) {
  const strength = Number(finish?.shadow) || 0;
  const soft = finish?.shadow_soft === undefined || finish?.shadow_soft === null ? 4 : Number(finish.shadow_soft);
  if (!(strength > 0)) return { applied: false, strength: 0, soft, line: "no shadow of him is laid on the plate" };
  const numbers = `shadow ${trim(strength, 3)}, the sun ${trim(soft, 3)} degrees wide`;
  return {
    applied: true,
    strength,
    soft,
    numbers,
    what: `his shadow was laid on the plate (${numbers}): where his outline takes all of the sun's light the plate keeps ${trim(1 - strength, 3)} of its light. The plate is multiplied in linear light by 1 - shadow x (1 - factor), before he is laid over it. ${MASK_IN_PLATE_EDGE}`,
    line: `his shadow was laid on the plate (${numbers}), a test until the owner judges it`,
  };
}
/**
 * The plate's sky brought to a given colour, as mask_in_comp.py does it (its SKY_* numbers; maskIn.test.ts holds the
 * two together). `top`: the plate's own sky colour is read in this share of the frame, from the top. `least`: with
 * under this share of the pixels looked at being smooth, the plate has no sky to read and nothing is changed.
 * `inner`: the key is whole within this share of the reach, and falls smoothly to nothing at the reach.
 * `lightness`: how much a difference in lightness counts in the key beside a difference in colour. `blur`: pixels
 * at 1080 wide the key is blurred by. `touched`: a pixel counts as touched from this weight of the key up.
 * `steepest`: the steepest the key's smooth falloff gets, as a share of its width per unit of colour distance.
 */
export const MASK_IN_SKY = Object.freeze({ top: 0.3, least: 0.02, inner: 0.4, lightness: 0.25, blur: 1.5, touched: 0.01, frames: 5, steepest: 1.5 });
/** What bringing the plate's sky to a colour is not (mask_in_comp.py SKY_LIMITS). Said with every sky shift, in the report, the log and the tool's description. */
export const MASK_IN_SKY_LIMITS = Object.freeze([
  "it shifts colour. It does not draw clouds, and it does not change the shape of the sky or of anything in it.",
  "the sky is found by its colour, not by its shape: anything else in the plate whose colour is within the reach of the sky's own (water, a reflection, pale blue cloth or paint) is shifted with it, and a wider reach takes in more of the plate. With a pale or grey sky, pale stone, white cloth and cloud are within the reach and move with it. Look at the stills.",
  "parts of the sky further than the reach from its middle colour are not moved: a sky that grades from a deep colour to a pale horizon is shifted near its middle colour and left as it is beyond the reach. Where the sky grades out of the reach a band can show, and with a large shift its tones can reverse there. Look at the sky from top to horizon.",
  "the plate's own sky colour is read once, from the smooth part of the top 30% of the plate on a few of its frames. A plate with no sky there but a smooth wall or ceiling would have that read as its sky: leave this off for a shot with no sky.",
  "the same measured colour and the same target are used on every frame: a sky that changes through the shot is shifted as if it did not.",
  "only what the key reaches moves. The ground, the walls and the light on them stay as the plate has them, so the light on the place can disagree with the new sky: look at it.",
  "it is a draft step: a test until the owner judges it.",
]);
/** Whether a finish asks for the plate's sky to be brought to a colour: sky_amount over 0. Pure. */
export function maskInSkyOn(finish) {
  return Number(finish?.sky_amount) > 0;
}
/** The sky colour a finish asks for, red, green, blue (sRGB 0 to 1); 0 where a finish leaves one out. Pure. */
export function maskInSkyOf(finish) {
  return ["sky_r", "sky_g", "sky_b"].map((k) => (finish?.[k] === undefined || finish?.[k] === null ? 0 : Number(finish[k])));
}
/**
 * The guide frames the plate's own sky colour is read on (mask_in_comp.py sky_sample_frames): five spread evenly,
 * the first, the middle and the last among them; a short shot gives fewer. Pure.
 */
export function maskInSkyFrames(frames) {
  const out = [];
  for (let k = 0; k < MASK_IN_SKY.frames; k++) {
    const n = 1 + Math.floor(((frames - 1) * k) / (MASK_IN_SKY.frames - 1));
    if (!out.includes(n)) out.push(n);
  }
  return out;
}
/**
 * A colour of sRGB 0 to 1 as CIE Lab (D65): lightness 0 to 100, then green to red and blue to yellow. The same
 * arithmetic as mask_in_comp.py rgb_to_lab, so AVT can hold a report's target to the colour that was asked. Pure.
 */
export function maskInLabOf(rgb) {
  const lin = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const rows = [
    [0.4124564, 0.3575761, 0.1804375],
    [0.2126729, 0.7151522, 0.072175],
    [0.0193339, 0.119192, 0.9503041],
  ];
  const f = rows.map((row) => {
    const t = (row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2]) / (row[0] + row[1] + row[2]);
    return t > (6 / 29) ** 3 ? Math.cbrt(t) : t / (3 * (6 / 29) ** 2) + 4 / 29;
  });
  return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
}
/** A CIE Lab colour in words a person can read (mask_in_comp.py lab_words). Pure. */
export function maskInLabWords(lab) {
  const signed = (v) => `${Number(v) < 0 ? "-" : "+"}${Math.abs(trim(v, 2))}`;
  return `lightness ${trim(lab?.[0], 2)} of 100, green-to-red ${signed(lab?.[1])}, blue-to-yellow ${signed(lab?.[2])}`;
}
/**
 * How steep a sky's shift is beside the key's falloff (mask_in_comp.py sky_band, the same arithmetic in the same
 * order): `far` is the shift in the key's own colour distance (the amount included), `width` the distance over which
 * the key falls from whole to nothing, and ratio = steepest x far / width. Over 1, tones can reverse where the sky
 * grades out of the reach, and a band shows. Pure.
 */
export function maskInSkyBand(shiftLab, reach) {
  const [l, a, b] = [0, 1, 2].map((i) => Number(shiftLab?.[i]));
  const far = Math.sqrt(a * a + b * b + MASK_IN_SKY.lightness * (l * l));
  const width = Number(reach) * (1 - MASK_IN_SKY.inner);
  return { far, width, ratio: (MASK_IN_SKY.steepest * far) / width };
}
/** How far a CIE Lab colour is from grey: sqrt(a^2 + b^2) (mask_in_comp.py sky_chroma). Pure. */
export function maskInSkyChroma(lab) {
  const [a, b] = [Number(lab?.[1]), Number(lab?.[2])];
  return Math.sqrt(a * a + b * b);
}
/**
 * Two things to know about a sky shift a report says was applied, each only when its numbers call for it
 * (mask_in_comp.py sky_cautions; neither stops a job). The shift is large beside the key's falloff: a band, with
 * its tones reversed, can show where the sky grades out of the reach. The plate's own sky is pale: its colour is
 * nearer grey than the reach, so pale stone, white cloth and cloud of about its lightness are within the reach.
 * Worked out from the report's own numbers (shift_lab, measured_lab, reach). Returns sentences. Pure.
 */
export function maskInSkyCautions(sky) {
  if (!isRecord(sky) || sky.applied !== true) return [];
  const out = [];
  const band = maskInSkyBand(sky.shift_lab, sky.reach);
  if (band.ratio > 1) {
    out.push(
      `The sky's shift is large beside the key's falloff: the keyed colour moves ${band.far.toFixed(1)} (in the key's own colour distance, the amount included) while the key falls from whole to nothing over ${band.width.toFixed(1)}, ` +
        `${band.ratio.toFixed(1)} times the most that keeps the sky's tones in order. Where the sky grades out of the reach, toward a horizon or a cloud, its tones can reverse and a band can show: look at the sky from top to horizon. ` +
        "A smaller sky_amount makes it gentler; so does a wider sky_reach, which takes in more of the plate.",
    );
  }
  const chroma = maskInSkyChroma(sky.measured_lab);
  if (chroma < Number(sky.reach)) {
    out.push(`The plate's sky is pale (its colour is ${chroma.toFixed(1)} from grey, and the reach is ${trim(sky.reach, 3)}): stone, white cloth and cloud of about its lightness are within the reach and were shifted with it. Look at the stills.`);
  }
  return out;
}
/** What bringing the plate's sky to a colour is, in words, from the finish alone. Pure. */
export function maskInSkyWords(finish) {
  if (!maskInSkyOn(finish)) return { asked: false, line: "the plate's sky is left as it is" };
  const rgb = maskInSkyOf(finish);
  const amount = Number(finish.sky_amount);
  const reach = finish?.sky_reach === undefined || finish?.sky_reach === null ? MASK_IN_FINISH.sky_reach : Number(finish.sky_reach);
  const colour = `red ${trim(rgb[0], 3)}, green ${trim(rgb[1], 3)}, blue ${trim(rgb[2], 3)}`;
  const numbers = `${colour}; amount ${trim(amount, 3)}, reach ${trim(reach, 3)}`;
  return {
    asked: true,
    rgb,
    amount,
    reach,
    colour,
    numbers,
    what: `the plate's sky was brought toward the colour asked (${numbers}): keyed pixels moved by key x amount x (target - measured sky colour), before anything else was done to the plate and before he was laid over it. ${MASK_IN_PLATE_EDGE}`,
    order: `the plate's sky brought toward ${colour} (amount ${trim(amount, 3)}, reach ${trim(reach, 3)}), a colour key on the plate`,
    line: `the plate's sky was brought toward the colour asked (${numbers}), a colour shift on the plate and a test until the owner judges it`,
    none: "a sky colour was asked for and the plate has no sky to read: its sky is left as it is",
  };
}
/** Past this many frame pixels to one pixel of his take, his take is shown larger than its own size (mask_in_comp.py LARGER_THAN_TAKE). */
export const MASK_IN_LARGER_THAN_TAKE = 1.001;
/** matte_ceiling stands at least this far above matte_floor. The two bounds already give it (0.5 - 0.4); it is held by name too. */
export const MASK_IN_MATTE_SPAN_MIN = 0.1;
/** Whether a finish firms the soft edge of his matte: either number off its resting value (0 and 1). Pure. */
export function maskInMatteFirmed(finish) {
  return Number(finish?.matte_floor) > 0 || Number(finish?.matte_ceiling) < 1;
}
/** What a report says of a matte no render firmed (mask_in_comp.py MATTE_AS_IT_CAME). */
export const MASK_IN_MATTE_AS_IT_CAME = "as it came with the take: no temporal step, no choke, median, hold, freeze or re-key";
/**
 * What firming the soft edge of his matte is, in words, from the two numbers alone: which matte the composite
 * used, where the half-way line of his edge now sits and which way that moves his outline, and what a floor over
 * 0 does. It is a remap of the whole matte on every frame by itself, never a touch-up of one place. Pure.
 */
export function maskInMatteWords(finish) {
  const floor = Number(finish?.matte_floor) || 0;
  const ceiling = finish?.matte_ceiling === undefined || finish?.matte_ceiling === null ? 1 : Number(finish.matte_ceiling);
  if (!maskInMatteFirmed({ matte_floor: floor, matte_ceiling: ceiling })) {
    return { firmed: false, floor: 0, ceiling: 1, used: MASK_IN_MATTE_AS_IT_CAME, line: "his matte is used as it came" };
  }
  const mid = Math.round(((floor + ceiling) / 2) * 10000) / 10000;
  const moves = mid < 0.5 - 1e-9 ? "outward" : mid > 0.5 + 1e-9 ? "inward" : "nowhere";
  const numbers = `matte floor ${trim(floor, 3)}, ceiling ${trim(ceiling, 3)}`;
  return {
    firmed: true,
    floor,
    ceiling,
    numbers,
    used: `FIRMED, not as it came: the soft edge of his matte was remapped on every frame by itself (${numbers}), on his whole outline, before he was laid over the plate. No temporal step, no median, hold, freeze or re-key. A test until the owner judges it.`,
    line: `the soft edge of his matte was firmed (${numbers}) before he was laid over the plate: this is not the matte as it came, and it is a test until the owner judges it`,
    rule: "alpha' = clamp((alpha - floor) / (ceiling - floor), 0, 1), on the card pass's alpha, on every frame by itself, before the composite, the edge colour, the wrap and the proof's core. Nothing across time.",
    edge_line_at: mid,
    edge_moves: moves,
    edge_moves_words:
      `the half-way line of his edge now sits where the matte as it came was ${trim(mid, 3)}: ` +
      (moves === "outward" ? "his outline is a little larger than the matte as it came draws it" : moves === "inward" ? "his outline is a little smaller than the matte as it came draws it, which is what a choke does" : "his outline sits where the matte as it came draws it"),
    floor_cuts: floor > 0 ? "a floor over 0 makes the faintest part of his soft edge clear, which is what a choke does to that part" : "the floor is 0: nothing of his soft edge was made clear",
    risk: "a firmed matte can bring out a fringe of the room he was filmed in along his outline: the head still is the check",
  };
}

export const MASK_IN_LIMITS = Object.freeze({
  // room for eight matte shapes of 64 points each (matte_shapes); the SQL door counts the same
  optionsChars: 16000,
  noteChars: 400,
  // a plate's own size and length, as its file says them
  plateSide: 8192,
  plateFrames: 10_000_000,
  // the most plate frames one job decodes: "nearest" on a fast plate reads more frames than the guide has
  decodeFrames: 1200,
  // how far the plate's shape may be from the guide's (width over height) before the job stops
  shape: 0.01,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const strict = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const whole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const trim = (n, places = 3) => Number(Number(n).toFixed(places));

/**
 * Matte shapes (options.matte_shapes): hand-given polygons that cut from his matte or add to it, in pixels of his
 * take's own picture (x right, y down, 0 0 the top-left corner of its top-left pixel). They change his MATTE only,
 * never a colour pixel of his take. They are applied once, by the worker, to the matte as it came, in the order
 * given, before anything else reads it: the card pass, the outline finish, the proof's core, the stills and the
 * shadow pass all see the matte as the shapes leave it. They are NOT TRACKED: each is the same polygon on every
 * frame it names.
 */
export const MASK_IN_SHAPES = Object.freeze({
  most: 8,
  pointsLeast: 3,
  pointsMost: 64,
  featherMost: 8,
  featherDefault: 1,
  // a guide's most frames (shotGuide.mjs GUIDE_LIMITS.frames; maskIn.test.ts holds the two together)
  framesMost: 480,
  // a take's longest side (allowlist.mjs TAKE_SIDE_MAX). Before the take is read a point may stand one such side
  // outside the picture; the worker and AVT then hold it to one size of the take's own picture.
  sideMost: 3840,
  ops: Object.freeze(["cut", "add"]),
  keys: Object.freeze(["op", "polygon", "feather", "frames"]),
});
/** What the shapes are not, said wherever they are offered (mask_in_shapes.py NOT_TRACKED). */
export const MASK_IN_SHAPES_NOT_TRACKED =
  "the shapes are not tracked: each is the same polygon, in pixels of his take's own picture, on every frame it names. It suits a thing that does not move in the take, such as a cushion or a floor line; a thing that moves, such as his ear, needs tracking, which this does not have";
/** How a shape is drawn and laid on the matte (mask_in_shapes.py). */
export const MASK_IN_SHAPES_RULE =
  "each polygon is filled by the share of every take pixel it covers, then blurred by a Gaussian of sigma feather/2 cut at 2 x feather px; a cut multiplies the matte by (1 - shape), an add takes the larger of the matte and the shape; in the order given, on the matte as it came, on each frame the shape names, before the card pass";

/**
 * The matte shapes of a mask-in's options, checked. Returns { errors, shapes }: `shapes` is null when none were
 * given (or the list is empty), otherwise the list with every feather filled in and `frames` null where the
 * shape is for the whole shot. An unknown field is refused. Pure.
 */
export function maskInShapesOf(raw) {
  const errors = [];
  const fail = (words) => {
    if (errors.length < 30) errors.push(words);
  };
  if (raw === undefined || raw === null) return { errors, shapes: null };
  if (!Array.isArray(raw)) return { errors: ["options.matte_shapes must be a list of shapes"], shapes: null };
  if (raw.length > MASK_IN_SHAPES.most) return { errors: [`options.matte_shapes holds ${raw.length} shapes; ${MASK_IN_SHAPES.most} is the most`], shapes: null };
  const lo = -MASK_IN_SHAPES.sideMost;
  const hi = 2 * MASK_IN_SHAPES.sideMost;
  const shapes = [];
  raw.forEach((shape, i) => {
    const at = `options.matte_shapes[${i}]`;
    if (!isRecord(shape)) {
      fail(`${at} must be a record: op, polygon, feather, frames`);
      return;
    }
    for (const key of Object.keys(shape)) if (!MASK_IN_SHAPES.keys.includes(key)) fail(`${at}.${key} is not a field of a matte shape. The fields are: ${MASK_IN_SHAPES.keys.join(", ")}`);
    if (!MASK_IN_SHAPES.ops.includes(shape.op)) fail(`${at}.op must be "cut" (take the shape out of his matte) or "add" (put it into his matte)`);
    let polygon = null;
    if (!Array.isArray(shape.polygon) || shape.polygon.length < MASK_IN_SHAPES.pointsLeast || shape.polygon.length > MASK_IN_SHAPES.pointsMost) {
      fail(`${at}.polygon must be a list of ${MASK_IN_SHAPES.pointsLeast} to ${MASK_IN_SHAPES.pointsMost} points, each [x, y] in pixels of his take's own picture`);
    } else {
      polygon = [];
      shape.polygon.forEach((point, k) => {
        const x = Array.isArray(point) && point.length === 2 ? strict(point[0]) : null;
        const y = Array.isArray(point) && point.length === 2 ? strict(point[1]) : null;
        if (x === null || y === null) fail(`${at}.polygon[${k}] must be two numbers, [x, y]`);
        else if (x < lo || x > hi || y < lo || y > hi) fail(`${at}.polygon[${k}] is further outside the picture than a take's longest side (${MASK_IN_SHAPES.sideMost} px): x and y run from ${lo} to ${hi}`);
        else polygon.push([x, y]);
      });
    }
    let feather = MASK_IN_SHAPES.featherDefault;
    if (shape.feather !== undefined && shape.feather !== null) {
      const f = strict(shape.feather);
      if (f === null || f < 0 || f > MASK_IN_SHAPES.featherMost) fail(`${at}.feather must be a number from 0 to ${MASK_IN_SHAPES.featherMost} (pixels of his take), or left out for ${MASK_IN_SHAPES.featherDefault}`);
      else feather = f;
    }
    let frames = null;
    if (shape.frames !== undefined && shape.frames !== null) {
      const f = shape.frames;
      if (!Array.isArray(f) || f.length !== 2 || !whole(f[0], 1, MASK_IN_SHAPES.framesMost) || !whole(f[1], 1, MASK_IN_SHAPES.framesMost)) fail(`${at}.frames must be [first, last], two guide frames counted from 1, or left out for the whole shot`);
      else if (f[0] > f[1]) fail(`${at}.frames runs backwards: the first frame (${f[0]}) is after the last (${f[1]})`);
      else frames = [f[0], f[1]];
    }
    shapes.push({ op: shape.op, polygon, feather, frames });
  });
  return { errors, shapes: errors.length || shapes.length === 0 ? null : shapes };
}

/**
 * Whether checked shapes fit this shot and this take: each shape's frames inside the guide's frames, and each
 * point within one size of the take's own picture outside it (x from -width to 2 x width, y from -height to 2 x
 * height). `width` and `height` may be left out where the take has not been read (the SQL door, the queue): the
 * frames are still held. Returns { ok, errors }. Pure.
 */
export function maskInShapesFit(shapes, { frames, width = null, height = null } = {}) {
  const errors = [];
  (Array.isArray(shapes) ? shapes : []).forEach((shape, i) => {
    const at = `options.matte_shapes[${i}]`;
    if (Array.isArray(shape.frames) && Number.isInteger(frames) && shape.frames[1] > frames) errors.push(`${at}.frames ends at guide frame ${shape.frames[1]} and the shot has ${frames} frames`);
    if (Number.isInteger(width) && Number.isInteger(height)) {
      const out = (shape.polygon ?? []).findIndex(([x, y]) => x < -width || x > 2 * width || y < -height || y > 2 * height);
      if (out >= 0) errors.push(`${at}.polygon[${out}] is more than one picture's size outside his take's picture (${width} by ${height}): x runs from ${-width} to ${2 * width} and y from ${-height} to ${2 * height}`);
    }
  });
  return { ok: errors.length === 0, errors };
}

/**
 * Which matte the composite used, in one sentence, with the hand-given shapes first when there were any (mask_in_comp.py
 * matte_used says the same). Pure.
 */
export function maskInMatteUsed(finish, shapes) {
  const firm = maskInMatteWords(finish);
  const list = Array.isArray(shapes) ? shapes : [];
  if (!list.length) return firm.used;
  const words = maskInShapesWords(list);
  return `CHANGED, not as it came: ${list.length} hand-given shape${list.length === 1 ? " was" : "s were"} (${words.counted}) laid on his take's matte before the card pass; they are not tracked. ${firm.firmed ? `Then ${firm.used}` : "No temporal step, no choke, median, hold, freeze or re-key. A test until the owner judges it."}`;
}

/** A shape's frames as words: "guide frames 1 to 131" or "the whole shot". Pure. */
function shapeFramesWords(frames) {
  return Array.isArray(frames) ? (frames[0] === frames[1] ? `guide frame ${frames[0]}` : `guide frames ${frames[0]} to ${frames[1]}`) : "the whole shot";
}

/**
 * The shapes in words, from the shapes alone: one line for the list, what they are not, and one short line a
 * shape. Pure.
 */
export function maskInShapesWords(shapes) {
  const list = Array.isArray(shapes) ? shapes : [];
  if (!list.length) return { applied: false, line: "no hand-given shape changed his matte" };
  const cuts = list.filter((s) => s.op === "cut").length;
  const adds = list.length - cuts;
  const counted = [cuts ? `${cuts} cut${cuts === 1 ? "" : "s"}` : "", adds ? `${adds} add${adds === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
  return {
    applied: true,
    counted,
    line: `his matte was changed by ${list.length} hand-given shape${list.length === 1 ? "" : "s"} (${counted}) before he was laid over the plate: they are not tracked, his take's colour pixels are not changed, and it is a test until the owner judges it`,
    each: list.map((s, i) => `shape ${i + 1}: ${s.op === "cut" ? "a cut" : "an add"} of ${Array.isArray(s.polygon) ? s.polygon.length : "?"} points, feather ${trim(Number(s.feather), 3)} px, on ${shapeFramesWords(s.frames)}`),
    not_tracked: MASK_IN_SHAPES_NOT_TRACKED,
    rule: MASK_IN_SHAPES_RULE,
  };
}

/** An asset's id, as a mask-in names its plate: a uuid and nothing else. Pure. */
export function plateAssetIdOk(id) {
  return typeof id === "string" && UUID.test(id);
}

/**
 * Check a mask-in's options. Returns { ok, errors, options }. `options` is the whole of what a render is given:
 * { frame_map, finish, note } with every finish number filled in (the chain's where none was given), so a
 * stored row and a report say what was run and not what was left out; take_frame_map is there only when the job
 * gave it, and matte_shapes only when the job gave at least one (maskInShapesOf). An unknown field is refused. The note is counted in characters as the SQL door counts them
 * (char_length: code points), so a note the door stored is never refused here. Pure.
 */
export function validateMaskInOptions(raw) {
  const errors = [];
  const fail = (words) => {
    if (errors.length < 30) errors.push(words);
  };
  const finish = { ...MASK_IN_FINISH };
  const done = (frameMap = null, note = null, takeMap = null, shapes = null) => ({ ok: errors.length === 0, errors, options: { frame_map: frameMap, ...(takeMap ? { take_frame_map: takeMap } : {}), finish, ...(shapes ? { matte_shapes: shapes } : {}), ...(note ? { note } : {}) } });
  if (raw === undefined || raw === null) return done();
  if (!isRecord(raw)) {
    fail("The options must be a record.");
    return done();
  }
  let size = 0;
  try {
    size = JSON.stringify(raw).length;
  } catch {
    fail("The options cannot be written as JSON.");
    return done();
  }
  if (size > MASK_IN_LIMITS.optionsChars) {
    fail(`The options are ${size} characters of JSON; ${MASK_IN_LIMITS.optionsChars} is the most.`);
    return done();
  }
  for (const key of Object.keys(raw)) if (!["frame_map", "take_frame_map", "finish", "matte_shapes", "note"].includes(key)) fail(`options.${key} is not an option of a mask-in. The options are: frame_map, take_frame_map, finish, matte_shapes, note`);
  const shaped = maskInShapesOf(raw.matte_shapes);
  for (const words of shaped.errors) fail(words);
  let takeMap = null;
  if (raw.take_frame_map !== undefined && raw.take_frame_map !== null) {
    if (!TAKE_FRAME_MAPS.includes(raw.take_frame_map)) fail(`options.take_frame_map must be "index" (his take paired by frame number as it is), or left out`);
    else takeMap = raw.take_frame_map;
  }
  let frameMap = null;
  if (raw.frame_map !== undefined && raw.frame_map !== null) {
    if (!PLATE_FRAME_MAPS.includes(raw.frame_map)) fail(`options.frame_map must be one of ${PLATE_FRAME_MAPS.join(", ")}, or left out`);
    else frameMap = raw.frame_map;
  }
  let note = null;
  if (raw.note !== undefined && raw.note !== null) {
    if (typeof raw.note !== "string" || [...raw.note].length > MASK_IN_LIMITS.noteChars) fail(`options.note must be text of ${MASK_IN_LIMITS.noteChars} characters or fewer`);
    else note = raw.note;
  }
  if (raw.finish !== undefined && raw.finish !== null) {
    if (!isRecord(raw.finish)) fail("options.finish must be a record of numbers");
    else {
      for (const [key, value] of Object.entries(raw.finish)) {
        if (!Object.hasOwn(MASK_IN_BOUNDS, key)) {
          fail(`options.finish.${key} is not a number of the outline finish. They are: ${Object.keys(MASK_IN_BOUNDS).join(", ")}`);
          continue;
        }
        const [min, max] = MASK_IN_BOUNDS[key];
        const n = strict(value);
        if (n === null) fail(`options.finish.${key} must be a number`);
        else if (n < min || n > max) fail(`options.finish.${key} must be between ${min} and ${max}`);
        else finish[key] = n;
      }
      if (finish.matte_ceiling - finish.matte_floor < MASK_IN_MATTE_SPAN_MIN - 1e-9) fail(`options.finish.matte_ceiling must be at least ${MASK_IN_MATTE_SPAN_MIN} above options.finish.matte_floor`);
      // the plate's sky: a colour is three numbers, all of them or none. An amount with no colour has nothing to
      // bring the sky to. A colour with no amount is the whole shift (1). A finish filled in before (0, 0, 0 at
      // amount 0) reads the same when it is checked again.
      const colour = ["sky_r", "sky_g", "sky_b"].filter((k) => Object.hasOwn(raw.finish, k)).length;
      if (colour !== 0 && colour !== 3) fail("options.finish.sky_r, sky_g and sky_b are one colour (the colour the plate's sky is brought to): give all three, or none");
      else if (colour === 0 && finish.sky_amount > 0) fail("options.finish.sky_amount is given and no sky colour is: give sky_r, sky_g and sky_b (each 0 to 1) with it, or leave it out");
      else if (colour === 3 && !Object.hasOwn(raw.finish, "sky_amount")) finish.sky_amount = 1;
    }
  }
  return done(frameMap, note, takeMap, shaped.shapes);
}

/**
 * The one take card a mask-in lays over the plate, from a checked guide. A guide with none has nobody to lay;
 * one with more than one does not say whom. Returns { ok, person } or { ok: false, error }. Pure.
 */
export function maskInCardOf(guide) {
  const cards = (Array.isArray(guide?.people) ? guide.people : []).filter((p) => isRecord(p) && p.kind === "take_card");
  if (cards.length !== 1) {
    return { ok: false, error: `a mask-in lays one take card over a plate, and this guide has ${cards.length === 0 ? "none" : cards.length}. Save a guide with his take on one take_card (the same camera keys as the guide the plate was made from), then queue the mask-in on it.` };
  }
  return { ok: true, person: cards[0] };
}

/** Frame numbers as the stretches they make: [3, 4, 5, 9] is [[3, 5], [9, 9]]. */
export function maskInRanges(frames) {
  const out = [];
  for (const f of frames) {
    const last = out[out.length - 1];
    if (last && f === last[1] + 1) last[1] = f;
    else out.push([f, f]);
  }
  return out;
}

/** Stretches of frames as words: [[3, 5], [9, 9]] is "3 to 5, 9". */
export function maskInRangeWords(ranges, most = 4) {
  const list = Array.isArray(ranges) ? ranges : [];
  const words = list.slice(0, most).map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`));
  return words.join(", ") + (list.length > most ? `, and ${list.length - most} more` : "");
}

const framesIn = (ranges) => (Array.isArray(ranges) ? ranges : []).reduce((sum, r) => sum + (Array.isArray(r) ? r[1] - r[0] + 1 : 0), 0);

/**
 * How a plate's frames are paired to a guide's, and what is done to the plate to get there. Pure.
 *
 * `plate` is what the worker's probe read of the file: { frames, fps, width, height } (fps null when the file
 * gives no rate that reads). `frames`, `width` and `height` are the guide's. `frameMap` is the job's own word,
 * or null.
 *
 * The rule, in order:
 *   - the shape: a plate whose width over height is more than 1% from the guide's stops the job. Nothing is
 *     cropped, padded or stretched to fit. Inside that, a plate of another size is resampled once to the guide's;
 *   - the clock: with no frame_map, a plate whose rate is not the guide's (24, within 0.05) stops the job with
 *     both numbers. "index" pairs plate frame n to guide frame n whatever the file's rate says. "nearest" shows,
 *     on each guide frame, the plate frame nearest that frame's time, which drops or repeats plate frames;
 *   - the length: the plate has to hold every frame the pairing asks for. A shorter one stops the job.
 *
 * Returns { ok: true, conform } or { ok: false, error }. `conform.frames` is the plate frame (counted from 1)
 * shown on each guide frame; `conform.said` is the same facts as sentences.
 */
export function plateConform({ plate, frames, width, height, frameMap = null } = {}) {
  const no = (error) => ({ ok: false, error });
  if (!whole(frames, 1, 100_000) || !whole(width, 2, MASK_IN_LIMITS.plateSide) || !whole(height, 2, MASK_IN_LIMITS.plateSide)) return no("the guide gives no count of frames or no frame size");
  if (frameMap !== null && !PLATE_FRAME_MAPS.includes(frameMap)) return no(`frame_map must be one of ${PLATE_FRAME_MAPS.join(", ")}, or left out`);
  if (!isRecord(plate) || !whole(plate.frames, 1, MASK_IN_LIMITS.plateFrames) || !whole(plate.width, 2, MASK_IN_LIMITS.plateSide) || !whole(plate.height, 2, MASK_IN_LIMITS.plateSide)) {
    return no("the plate is not a video whose frames and size could be read. A plate is a video asset of this project.");
  }
  const fps = strict(plate.fps) !== null && plate.fps >= 1 && plate.fps <= 1000 ? plate.fps : null;
  const stretch = plate.width / plate.height / (width / height);
  if (Math.abs(stretch - 1) > MASK_IN_LIMITS.shape) {
    return no(`the plate is ${plate.width} by ${plate.height} and the guide is ${width} by ${height}: not the same shape. Nothing was cropped, padded or stretched. A plate is generated from this guide's own camera move, in the guide's shape.`);
  }
  const same = fps !== null && Math.abs(fps - MASK_IN_FPS) <= PLATE_FPS_TOLERANCE;
  if (!same && frameMap === null) {
    const rate = fps === null ? "gives no frame rate that reads" : `is ${trim(fps)} frames a second`;
    const choices =
      fps === null
        ? `queue the mask-in again with frame_map "index" (plate frame n on guide frame n)`
        : `queue the mask-in again with frame_map "index" (plate frame n on guide frame n: the plate then plays at ${trim(MASK_IN_FPS / fps, 2)} of its own speed) or "nearest" (on each guide frame the plate frame nearest its time: plate frames are ${fps > MASK_IN_FPS ? "dropped" : "repeated"})`;
    return no(`the plate ${rate} and the guide is ${MASK_IN_FPS}. A plate is paired to the guide frame by frame and is not retimed in silence. Export the plate at ${MASK_IN_FPS} frames a second, or ${choices}.`);
  }
  if (frameMap === "nearest" && fps === null) return no(`the plate gives no frame rate that reads, so "nearest" has no clock to go by. Use frame_map "index" (plate frame n on guide frame n).`);
  const map = frameMap === "nearest" && !same ? "nearest" : "index";
  const shown = [];
  for (let n = 0; n < frames; n += 1) shown.push(map === "index" ? n + 1 : Math.round((n * fps) / MASK_IN_FPS) + 1);
  const last = shown[frames - 1];
  if (last > plate.frames) {
    return no(`the plate has ${plate.frames} frames and the guide needs plate frames 1 to ${last} (${frames} guide frames${map === "nearest" ? `, the nearest in time at ${trim(fps)} frames a second` : ", one each"}). A mask-in does not hold, loop or stretch a plate. Generate a plate at least as long as the guide, or save the guide with fewer frames.`);
  }
  if (last > MASK_IN_LIMITS.decodeFrames) return no(`pairing this plate reads ${last} of its frames, and ${MASK_IN_LIMITS.decodeFrames} is the most one mask-in decodes. Export the plate at ${MASK_IN_FPS} frames a second, or save the guide with fewer frames.`);
  const used = new Set(shown);
  const dropped = [];
  for (let n = 1; n <= last; n += 1) if (!used.has(n)) dropped.push(n);
  const repeated = [];
  for (let n = 1; n < frames; n += 1) if (shown[n] === shown[n - 1]) repeated.push(n + 1);
  const resized = plate.width !== width || plate.height !== height;
  const speed = map === "index" && fps !== null && !same ? MASK_IN_FPS / fps : 1;
  const tail = plate.frames - last;
  const said = [];
  if (map === "index") said.push(`Plate frames 1 to ${last} are shown on guide frames 1 to ${frames}, one each, by frame number.`);
  else said.push(`Each guide frame shows the plate frame nearest its time (frame_map "nearest"): plate frames 1 to ${last} are read for ${frames} guide frames, ${dropped.length} of them dropped and ${repeated.length} guide frames repeating the frame before.`);
  said.push(fps === null ? "The plate's file gives no frame rate that reads." : `The plate's file says ${trim(fps)} frames a second; the guide is ${MASK_IN_FPS}.`);
  if (speed !== 1) said.push(`Paired by frame number (frame_map "index"), the plate plays at ${trim(speed, 2)} of its own speed. No frame was dropped, repeated or blended.`);
  if (fps === null && map === "index") said.push(`It was paired by frame number because the job said so (frame_map "index").`);
  said.push(tail > 0 ? `The plate has ${plate.frames} frames: the last ${tail} (from frame ${last + 1}) are not used.` : `The plate has ${plate.frames} frames: all of them are ${map === "index" ? "used" : "inside the stretch that was read"}.`);
  said.push(
    resized
      ? `The plate was resized once from ${plate.width} by ${plate.height} to the guide's ${width} by ${height} with ffmpeg's ${PLATE_FILTER} scaler${Math.abs(stretch - 1) > 1e-9 ? `, which changes its shape by ${trim(Math.abs(stretch - 1) * 100, 2)}%` : ""}. No model.`
      : `The plate is the guide's own size, ${width} by ${height}: it was not resized.`,
  );
  return {
    ok: true,
    conform: {
      version: MASK_IN_VERSION,
      map,
      map_from: frameMap === null ? "the plate's own rate is the guide's" : `frame_map "${frameMap}", given with the job`,
      frames: shown,
      first: 1,
      last,
      width,
      height,
      fps: MASK_IN_FPS,
      plate: { frames: plate.frames, fps, width: plate.width, height: plate.height },
      tail_unused: tail,
      dropped: maskInRanges(dropped),
      dropped_count: dropped.length,
      repeated: maskInRanges(repeated),
      repeated_count: repeated.length,
      speed,
      resize: { resized, from: [plate.width, plate.height], to: [width, height], scale: [width / plate.width, height / plate.height], shape_change: stretch - 1, filter: resized ? PLATE_FILTER : null, by: resized ? "ffmpeg's scaler, once, in the decode" : null },
      said,
    },
  };
}

/**
 * Whether his take may be laid one frame on each guide frame. A card shows take frame n on guide frame n: a take
 * that is not the guide's rate (24, within 0.05, so 23.976 counts) would play at another speed, and nothing says
 * so in the picture. So it stops the job, with both numbers, unless the job said to pair it by frame number as it
 * is (take_frame_map "index"). The matte is paired to its take by frame number in the decode, so its own rate
 * moves nothing. Returns { ok: true, fps, same, speed } or { ok: false, error }. Pure.
 */
export function maskInTakeRate({ fps, takeFrameMap = null } = {}) {
  const rate = strict(fps) !== null && fps >= 1 && fps <= 1000 ? fps : null;
  const same = rate !== null && Math.abs(rate - MASK_IN_FPS) <= PLATE_FPS_TOLERANCE;
  if (same) return { ok: true, fps: rate, same: true, speed: 1 };
  if (takeFrameMap === "index") return { ok: true, fps: rate, same: false, speed: rate === null ? null : MASK_IN_FPS / rate };
  const said = rate === null ? "gives no frame rate that reads" : `is ${trim(rate)} frames a second`;
  const would = rate === null ? "" : ` (it would play at ${trim(MASK_IN_FPS / rate, 2)} of its own speed, and his mouth would leave the song)`;
  return {
    ok: false,
    error: `his take ${said} and a guide is ${MASK_IN_FPS}. A card shows one take frame on each guide frame, and a take is not retimed in silence${would}. Export the take at ${MASK_IN_FPS} frames a second, make its matte from that very file, and save the guide with them; or queue the mask-in again with take_frame_map "index" to pair the take by frame number as it is.`,
  };
}

/**
 * How a file's colour is read when it is decoded to RGB. A file that names its colour matrix is read with it.
 * One that names none is read as BT.709 when it is 720 pixels high or more, the way a browser plays such a file
 * (measured, 9 Dec 2026: worker.mjs REVIEW_COLOUR_FILTER), and with ffmpeg's own reading of an untagged file
 * (BT.601) under that. `height` is the file's own, as a player shows it. Returns { space, range, tagged, assumed,
 * height }: `assumed` is "bt709" or null, and is the matrix the decode is told to use. Pure.
 */
export function maskInColourRule({ space = null, range = null, height = null } = {}) {
  const tag = (v) => (typeof v === "string" && /^[a-z0-9_-]{1,24}$/i.test(v) ? v : null);
  const tagged = tag(space) !== null;
  const tall = whole(height, 2, 65_535) ? height : null;
  return { space: tag(space), range: tag(range), tagged, assumed: !tagged && tall !== null && tall >= UNTAGGED_BT709_HEIGHT ? "bt709" : null, height: tall };
}

/**
 * How far inside the last pixel that is not alpha 1 the outline finish can change a pixel, on a frame where one
 * pixel of his take covers `scale` pixels of the frame. In pixels of the frame, never under the truth. Edge
 * colour changes only pixels at or under alpha 0.98, so it reaches no pixel that is alpha 1. The wrap goes on the
 * edge band: an erosion of max(1, round(4 x scale)) pixels, a blur of sigma max(0.6, 5 x scale) and a blur of
 * sigma 0.6, each read 4 sigma to either side; each is taken upward. mask_in_comp.py finish_reach is the same
 * sum, and maskIn.test.ts holds the two to the same numbers. Pure.
 */
export function maskInFinishReach(finish, scale) {
  if (!isRecord(finish) || !(strict(finish.wrap) > 0) || strict(scale) === null) return 0;
  return Math.max(1, Math.ceil(4 * scale)) + (Math.ceil(4 * Math.max(FINE_BLUR, 5 * scale)) + 1) + (Math.ceil(4 * FINE_BLUR) + 1);
}

/** How far the deep core of the proof is eroded on a frame: past the finish's reach, and never less than the plain core. Pure. */
export function maskInProofErode(finish, scale) {
  return Math.max(MASK_IN_CORE_ERODE_PX, maskInFinishReach(finish, scale) + MASK_IN_PROOF_MARGIN_PX);
}

/** The card pass's reconstruction filter, in pixels of the frame, where one take pixel covers `scale` frame pixels (mask_in.py filter_size_for). Pure. */
export function maskInCardFilter(scale) {
  if (strict(scale) === null || scale <= MASK_IN_CARD.wideAt) return MASK_IN_CARD.wide;
  if (scale >= 1) return MASK_IN_CARD.narrow;
  return trim(MASK_IN_CARD.narrow + ((MASK_IN_CARD.wide - MASK_IN_CARD.narrow) * (1 - scale)) / (1 - MASK_IN_CARD.wideAt), 4);
}

/**
 * Whether the film grain ran, from either shape of a report: AVT's kept report says finish.grain.applied; the
 * worker's own report gives the grain's record (its file, its strength) when it ran and { applied: false } when
 * it did not. Pure.
 */
function grainRan(finish) {
  const grain = isRecord(finish?.grain) ? finish.grain : null;
  if (!grain) return false;
  if (typeof grain.applied === "boolean") return grain.applied;
  return typeof grain.file === "string" || strict(grain.strength) > 0;
}

/**
 * The worst frame of a take cut to black under a soft matte, from either shape of a report: AVT's kept report
 * gives the two counts (dark, edge); the worker's own gives a pair for every frame (px) and the worst frame.
 * Returns { dark, edge }, each a whole number or null when the report does not hold it. Pure.
 */
function cutCounts(cut) {
  const count = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
  if (count(cut?.dark) !== null && count(cut?.edge) !== null) return { dark: cut.dark, edge: cut.edge };
  const pair = Array.isArray(cut?.px) && Number.isInteger(cut?.worst_frame) ? cut.px[cut.worst_frame - 1] : null;
  return Array.isArray(pair) ? { dark: count(pair[0]), edge: count(pair[1]) } : { dark: null, edge: null };
}

/**
 * On how many of a report's frames the proof had a pixel to check: the frames whose deep core is not empty
 * (matte.proof_core_px, in both shapes of a report). Returns { checked, frames }; `checked` is null when the
 * report does not hold the count for every frame. Pure.
 */
export function maskInProofFrames(report) {
  const frames = Number.isInteger(report?.frames) && report.frames > 0 ? report.frames : null;
  const deep = report?.matte?.proof_core_px;
  const held = Array.isArray(deep) && deep.length === frames && deep.every((v) => Number.isInteger(v) && v >= 0);
  return { checked: held ? deep.filter((v) => v > 0).length : null, frames };
}

/** His matte in one phrase: the hand-given shapes first when there were any, then the firming or the matte as it came. */
function shapedLine(report, settings) {
  const shapes = isRecord(report?.matte?.shapes) && report.matte.shapes.applied === true && Array.isArray(report.matte.shapes.shapes) ? report.matte.shapes.shapes : [];
  const firm = maskInMatteWords(settings);
  if (!shapes.length) return firm.line;
  return `${maskInShapesWords(shapes).line}; ${firm.firmed ? firm.line : "his matte is otherwise used as the shapes leave it"}`;
}

/**
 * What this job does to his pixels, said once, from a report: no model, how many times his take is resampled (once,
 * by the card pass), what the outline step then changed (a band at his outline, with the levels and the depth
 * measured), and what follows. Pure; reads only the report.
 */
export function maskInHisPixels(report) {
  const finish = isRecord(report?.finish) ? report.finish : {};
  const settings = isRecord(finish.settings) ? finish.settings : {};
  const change = isRecord(finish.core_change) ? finish.core_change : {};
  const levels = Number(change.levels) || 0;
  const outline = [];
  if (Number(settings.edge_colour) > 0) outline.push("edge pixels take the colour of his own neighbouring pixels");
  if (Number(settings.wrap) > 0) outline.push("a light wrap of the blurred plate goes on his edge band");
  const grain = grainRan(finish);
  // the plate's sky: said only when this render asked for it, and then whether the plate had a sky to read
  const sky = maskInSkyWords(settings);
  const skyDone = sky.asked && isRecord(report?.sky) && report.sky.applied === true;
  const skyLine = sky.asked ? [skyDone ? sky.line : sky.none] : [];
  return {
    model: "no model touches him and nothing of him is generated",
    resampled_times: 1,
    resampled_by: "the card pass: his take is sized and positioned to follow the camera, once (card_resample)",
    matte: shapedLine(report, settings),
    plate: [...skyLine, maskInGainWords(settings).line, maskInShadowWords(settings).line].join("; ") + (maskInGainOn(settings) || maskInShadowOn(settings) || skyDone ? `. ${MASK_IN_PLATE_EDGE}` : ""),
    outline: outline.length ? outline.join("; ") : "the outline step is off",
    changed_by_the_finish: levels
      ? `the outline step changed his pixels by up to ${levels} of 255 levels in a band reaching ${trim(Number(change.depth_px) || 0, 1)} px inside his outline (${Number(change.pixels) || 0} of ${Number(change.core_px) || 0} pixels of the 3 px solid core on frame ${change.frame}); deeper than that the written frames hold the card pass's pixels to the level (the proof)`
      : "the outline step changed no pixel inside the 3 px solid core of his matte; there the written frames hold the card pass's pixels to the level (the proof)",
    then: `${grain ? "one film grain over the whole frame, then one encode" : "one encode, with no grain"}. The encode stores colour at half resolution (4:2:0), as a delivery file does.`,
    before: "his take's file is decoded to RGB once, at its own size",
  };
}

/**
 * The five pictures a mask-in keeps beside its clip: first, middle, last, his head at the closest frame, and that
 * head crop again with every pixel the outline step touched marked.
 */
export function maskInStills(frames) {
  return [
    { label: "first", frame: 1, file: "still_first.png" },
    { label: "middle", frame: Math.floor((frames + 1) / 2), file: "still_middle.png" },
    { label: "last", frame: frames, file: "still_last.png" },
    // his head cut out of the frame where his face is widest, as it is: the frame is the render's to say
    { label: "head_closest", frame: null, file: "still_head_closest.png" },
    // the same crop, with the pixels the outline step touched marked: what the finish touched at his ear
    { label: "head_outline_touched", frame: null, file: MASK_IN_TOUCHED_STILL },
  ];
}

/**
 * What a mask-in's report says, in sentences. The headline carries the proof, as exactly what was compared, and in
 * the same sentence what the proof does not cover: the card pass resamples his take once, the outline finish
 * changes a band inside his outline, and the grain and one encode follow. Each line is a thing to know: none of
 * them stopped the render and none changed a pixel. Pure; reads only the report.
 */
export function maskInVerdict(report) {
  if (!isRecord(report)) return { tone: "none", headline: "This mask-in has not been rendered.", lines: [] };
  const frames = Number(report.frames) || 0;
  const lines = [];
  const plate = isRecord(report.plate) ? report.plate : {};
  if (plate.map === "nearest") lines.push(`The plate was paired by the nearest frame in time: ${Number(plate.dropped_count) || 0} plate frames dropped, ${Number(plate.repeated_count) || 0} guide frames repeat the frame before.`);
  if (typeof plate.speed === "number" && plate.speed !== 1) lines.push(`The plate was paired by frame number and plays at ${trim(plate.speed, 2)} of its own speed.`);
  if (Number(plate.tail_unused) > 0) lines.push(`The plate's last ${plate.tail_unused} frames are not used: it is longer than the guide.`);
  if (plate.resize?.resized) lines.push(`The plate was resized once from ${plate.resize.from?.[0]} by ${plate.resize.from?.[1]} to ${plate.resize.to?.[0]} by ${plate.resize.to?.[1]} (${plate.resize.filter}). No model.`);
  const take = isRecord(report.inputs?.take) ? report.inputs.take : {};
  for (const [what, tags] of [["take", take.colour], ["plate", plate.colour]]) {
    if (!isRecord(tags) || tags.tagged !== false) continue;
    lines.push(
      `The ${what}'s file does not say which colour matrix it was written with. ${
        tags.assumed === "bt709"
          ? `It was decoded as BT.709 because it is ${tags.height} pixels high (${UNTAGGED_BT709_HEIGHT} or more), the way a browser reads such a file.`
          : `It is under ${UNTAGGED_BT709_HEIGHT} pixels high, so ffmpeg's own reading of an untagged file (BT.601) was used, the way a browser reads such a file.`
      } If its colour is off beside the asset as it plays, export it tagged.`,
    );
  }
  if (isRecord(take.derived_from)) {
    const method = typeof take.derived_from.method === "string" ? take.derived_from.method : "";
    lines.push(
      /plac/i.test(method)
        ? "The take on this card is already a placed copy of the original; this job resamples it once more."
        : `The take on this card is already a copy made from another asset${method ? ` (its row says: ${method})` : ""}; if that copy was resized or placed, his pixels were resampled then, and this job resamples it once more.`,
    );
  }
  const person = isRecord(report.person) ? report.person : {};
  const side = framesIn(person.angle?.warn_frames);
  const behind = framesIn(person.angle?.behind_frames);
  if (side || behind) {
    lines.push(`The card is seen from more than ${person.angle.warn_past} degrees off its front on ${side + behind} of ${frames} frames${behind ? `, and from behind on ${behind}` : ""} (most ${Number(person.angle.most).toFixed(1)} degrees). A card is one flat view of the take: it reads only near its front.`);
  }
  const absent = framesIn(person.absent_frames);
  if (absent) lines.push(`His card is not in the picture on ${absent} of ${frames} frames (${maskInRangeWords(person.absent_frames)}).`);
  const matte = isRecord(report.matte) ? report.matte : {};
  const thin = framesIn(matte.not_solid_frames);
  const firmedHere = isRecord(matte.firmed) && matte.firmed.applied === true;
  if (thin) {
    lines.push(`His matte is not fully solid inside him on ${thin} of ${frames} frames (at the least ${(Number(matte.least_solid_share) * 100).toFixed(1)}% of his body is alpha 1): the plate shows through his body there by up to ${Number(report.proof?.body?.levels) || 0} of 255 levels. ${firmedHere ? "That is measured on the firmed matte: beyond that remap nothing was filled or re-keyed." : "The matte was used as it came."}`);
  }
  const firmedSaid = firmedHere ? matte.firmed : null;
  if (firmedSaid) {
    const words = maskInMatteWords({ matte_floor: firmedSaid.floor, matte_ceiling: firmedSaid.ceiling });
    const at = isRecord(firmedSaid.head_still) ? firmedSaid.head_still : {};
    lines.push(
      `The soft edge of his matte was firmed (${words.numbers}), on his whole outline and on every frame: matte values at or under ${trim(words.floor, 3)} are clear and values at or over ${trim(words.ceiling, 3)} are solid. This is not the matte as it came. ` +
        `In the head crop on frame ${at.frame ?? "?"}, ${Number(at.to_solid) || 0} pixels went from part-clear to solid and ${Number(at.to_clear) || 0} from part-clear to clear, of ${Number(at.part_clear) || 0} part-clear pixels. ` +
        `${words.edge_moves_words[0].toUpperCase()}${words.edge_moves_words.slice(1)}. A firmed matte can bring out a fringe of the room he was filmed in along his outline: look at the head still. It is a test until the owner judges it.`,
    );
  }
  const shapesSaid = isRecord(matte.shapes) && matte.shapes.applied === true && Array.isArray(matte.shapes.shapes) ? matte.shapes.shapes.filter(isRecord) : [];
  if (shapesSaid.length) {
    const words = maskInShapesWords(shapesSaid.map((shape) => ({ ...shape, frames: shape.whole_shot === true ? null : shape.frames })));
    const each = shapesSaid.map((shape, i) => {
      const at = isRecord(shape.at) ? shape.at : {};
      const count = (k) => (isRecord(at[k]) ? `${Number(at[k].over_half_before) || 0} before and ${Number(at[k].over_half_after) || 0} after on guide frame ${at[k].frame ?? "?"}` : "?");
      const most = isRecord(shape.changed_most) ? shape.changed_most : {};
      const beyond = framesIn(shape.held_beyond);
      return `${words.each[i].slice(0, 1).toUpperCase()}${words.each[i].slice(1)}: pixels over alpha 0.5, ${count("first")}, ${count("middle")}, ${count("last")}; at most ${Number(most.px) || 0} matte pixels changed (guide frame ${most.frame ?? "?"})${beyond ? `; the take's held last frame carries it onto ${beyond} more guide frames (${maskInRangeWords(shape.held_beyond)})` : ""}.`;
    });
    lines.push(`His matte was changed by ${shapesSaid.length} hand-given shape${shapesSaid.length === 1 ? "" : "s"} (${words.counted}), in the order given, before the card pass: every step after it reads the matte as the shapes leave it. ${each.join(" ")} ${MASK_IN_SHAPES_NOT_TRACKED.slice(0, 1).toUpperCase()}${MASK_IN_SHAPES_NOT_TRACKED.slice(1)}. His take's colour pixels are not changed, only its matte; an add shows what the take has there, which can be his room, and where this report says the matte as it came it means the matte as the shapes left it. It is a test until the owner judges it.`);
    shapesSaid.forEach((shape, i) => {
      if (shape.none_changed === true) lines.push(`Shape ${i + 1} changed no pixel of his matte on any frame it names. Check that its points lie on his take's picture, in its own pixels (x right, y down).`);
    });
  }
  const skySaid = isRecord(report.sky) && report.sky.asked === true ? report.sky : null;
  if (skySaid) {
    const rgb = Array.isArray(skySaid.target_rgb) ? skySaid.target_rgb : [];
    const words = maskInSkyWords({ sky_r: rgb[0], sky_g: rgb[1], sky_b: rgb[2], sky_amount: skySaid.amount, sky_reach: skySaid.reach });
    const looked = Array.isArray(skySaid.sampled_plate_frames) ? skySaid.sampled_plate_frames.length : 0;
    const where = `the top ${trim(MASK_IN_SKY.top * 100, 1)}% of ${looked} plate frame${looked === 1 ? "" : "s"}`;
    const smooth = `${(Number(skySaid.smooth_share) * 100).toFixed(1)}%`;
    if (skySaid.applied === true && words.asked) {
      const touched = isRecord(skySaid.touched) ? skySaid.touched : {};
      const at = isRecord(touched.share_at) ? touched.share_at : {};
      const share = (v) => (Number.isFinite(Number(v)) && v !== null ? `${(Number(v) * 100).toFixed(1)}%` : "?");
      lines.push(
        `The plate's sky was brought toward the colour asked (${words.numbers}), before anything else was done to the plate. ` +
          `The plate's own sky measured as ${maskInLabWords(skySaid.measured_lab)}, read once for the render from the smooth part of ${where} (${smooth} of the pixels looked at were smooth); the target is ${maskInLabWords(skySaid.target_lab)}. ` +
          `The key touched ${share(at.first)} of the plate's pixels on the first frame, ${share(at.middle)} on the middle and ${share(at.last)} on the last (from ${share(touched.share_least)} to ${share(touched.share_most)} over the shot). ${MASK_IN_PLATE_EDGE} ` +
          `Its limits: ${MASK_IN_SKY_LIMITS.map((l, i) => `(${i + 1}) ${l}`).join(" ")}`,
      );
      lines.push(...maskInSkyCautions(skySaid));
    } else if (words.asked) {
      lines.push(`A sky colour was asked for (${words.colour}) and the plate has no sky to read: only ${smooth} of the pixels looked at (${where}) are smooth, and ${trim(MASK_IN_SKY.least * 100, 1)}% is the least. Nothing of the plate was changed for it, and the job went on.`);
    }
  }
  const gainSaid = isRecord(report.scene_gain) && report.scene_gain.applied === true ? report.scene_gain : null;
  if (gainSaid) {
    const rgb = Array.isArray(gainSaid.rgb) ? gainSaid.rgb : [];
    const words = maskInGainWords({ scene_gain_r: rgb[0], scene_gain_g: rgb[1], scene_gain_b: rgb[2] });
    const withShadow = isRecord(report.shadow) && report.shadow.applied === true;
    lines.push(`The plate was brought to his white (${words.numbers}): each plate channel multiplied in linear light before ${withShadow ? "his shadow and before " : ""}he was laid over it. ${MASK_IN_PLATE_EDGE} This is ${words.chain} It is a test until the owner judges it.`);
  }
  const shadowSaid = isRecord(report.shadow) && report.shadow.applied === true ? report.shadow : null;
  if (shadowSaid) {
    const words = maskInShadowWords({ shadow: shadowSaid.strength, shadow_soft: shadowSaid.soft_degrees });
    const sun = isRecord(shadowSaid.sun) ? shadowSaid.sun : {};
    const inShadow = isRecord(shadowSaid.in_shadow) ? shadowSaid.in_shadow : {};
    const px = isRecord(inShadow.px_at) ? inShadow.px_at : {};
    const caster = isRecord(shadowSaid.caster) ? shadowSaid.caster : null;
    const ground = isRecord(shadowSaid.ground) ? shadowSaid.ground : null;
    const low = ground && ground.low_sun === true && typeof ground.low_sun_words === "string" ? ground.low_sun_words : "";
    lines.push(
      `His shadow was laid on the plate (${words.numbers}), cast from the sun at elevation ${trim(Number(sun.elevation), 2)} degrees and azimuth ${trim(Number(sun.azimuth), 2)} degrees, read from ${typeof sun.from === "string" ? sun.from : "the guide's built set"}. ` +
        `It is in the picture on ${Number(inShadow.frames) || 0} of ${frames} frames (pixels where it takes more than half the sun's light: ${px.first ?? "?"} on the first frame, ${px.middle ?? "?"} on the middle, ${px.last ?? "?"} on the last). ` +
        `${ground && Number.isFinite(Number(ground.z)) && ground.z !== null ? `It falls on one flat ground plane at ${Number(ground.z).toFixed(3)} m, the height of his contact (the lowest solid row of his matte on his card). ` : ""}` +
        `${low ? `${low.slice(0, 1).toUpperCase()}${low.slice(1)}. ` : ""}` +
        `${caster && Number.isFinite(Number(caster.turn_degrees)) ? `His caster was turned ${trim(Math.abs(Number(caster.turn_degrees)), 1)} degrees at the top of his outline, about the upright line through the middle of the lowest band of his matte; the turn grows with height and his base is not turned. ` : ""}${MASK_IN_PLATE_EDGE} ` +
        `Its limits: ${MASK_IN_SHADOW_LIMITS.map((l, i) => `(${i + 1}) ${l}`).join(" ")}`,
    );
  }
  const shownMost = Number(report.card_resample?.shown_px_per_take_px?.most);
  const edgeColourAsked = Number(report.finish?.settings?.edge_colour) || 0;
  if (Number.isFinite(shownMost) && shownMost > MASK_IN_LARGER_THAN_TAKE && edgeColourAsked > 0) {
    const soft = isRecord(matte.soft_edge) ? matte.soft_edge : {};
    const band = Number.isFinite(Number(soft.px_at_most)) && soft.px_at_most !== null && Number.isFinite(Number(soft.take_px)) && soft.take_px !== null
      ? `a band about ${soft.px_at_most} pixels wide round his outline (his soft edge is about ${trim(Number(soft.take_px), 2)} take pixels wide at his head on frame ${soft.frame ?? "?"})`
      : "the whole soft edge of his matte";
    lines.push(
      `His take is shown larger than its own size (up to ${shownMost.toFixed(2)} frame pixels to one pixel of his take). The chain's edge colour number was set with him smaller than that. ` +
        `At this enlargement edge colour ${trim(edgeColourAsked, 3)} lays one flat colour over ${band}. On Meditate B1 the band was gone with edge colour 0 and wrap 0 (seen on the draft, not judged by the owner: docs/recipes/GUIDE_TO_SEEDANCE.md, "The first run").`,
    );
  }
  const bare = framesIn(matte.no_core_frames);
  if (bare) lines.push(`On ${bare} of ${frames} frames no part of his matte is solid past the reach of the outline finish, so the proof had nothing to check there.`);
  const finish = isRecord(report.finish) ? report.finish : {};
  const edgeOn = Number(finish.settings?.edge_colour) > 0;
  const cut = isRecord(matte.cut_to_black) ? matte.cut_to_black : {};
  if (Number(cut.worst_share) > Number(cut.warn_past)) {
    const counted = cutCounts(cut);
    lines.push(
      `His take looks cut to black outside a hard outline while its matte is soft: on frame ${cut.worst_frame}, ${counted.dark ?? "?"} of ${counted.edge ?? "?"} pixels of his soft edge beside his body are near black where the body next to them is not. ${
        edgeOn ? "With edge colour from inside on, those edge pixels take the colour of his own neighbouring pixels. With edge_colour at 0 they show as a dark rim round him." : "edge_colour is 0, so they show as a dark rim round him."
      }`,
    );
  }
  const change = isRecord(finish.core_change) ? finish.core_change : {};
  const moved = Number(change.levels) || 0;
  if (moved) {
    lines.push(
      `The outline finish changed his card's pixels inside the 3 px solid core of his matte by up to ${moved} of 255 levels: ${Number(change.pixels) || 0} of ${Number(change.core_px) || 0} core pixels on frame ${change.frame}, reaching ${trim(Number(change.depth_px) || 0, 1)} px inside his outline. That is the light wrap's band, and the proof is taken deeper than that. With the wrap at 0 nothing inside the core changes.`,
    );
  }
  const touched = isRecord(report.head_still?.outline_touched) ? report.head_still.outline_touched : {};
  if (Number(touched.pixels_inside) > 0) {
    lines.push(
      `The outline step touched ${touched.pixels_inside} pixels inside him in the head crop (of ${Number(touched.pixels) || 0} touched there): parts of his matte under alpha 0.98 that are not his outer edge, such as an ear, an earring or glasses, took the colour of his own neighbouring pixels. Look at the marked head still (${MASK_IN_TOUCHED_STILL}).`,
    );
  }
  const held = framesIn(person.take?.held_frames);
  if (held) lines.push(`The take's last frame is held for ${held} frames.`);
  const rate = take.fps;
  if (typeof rate === "number" && Number.isFinite(rate) && rate > 0 && Math.abs(rate - MASK_IN_FPS) > PLATE_FPS_TOLERANCE) {
    lines.push(`The take is ${trim(rate)} frames a second and a guide is ${MASK_IN_FPS}. This mask-in said to pair it by frame number (take_frame_map "index"): the card shows one take frame on each guide frame, so the take plays at ${(MASK_IN_FPS / rate).toFixed(2)} of its own speed.`);
  }
  if (Array.isArray(report.left_out) && report.left_out.length) lines.push(`The guide's other people are not drawn by a mask-in: ${report.left_out.slice(0, 6).join(", ")}.`);
  const headline = `He is laid over the plate on ${frames} frames. ${maskInProofLine(report)}`;
  if (!lines.length) return { tone: "ok", headline, lines };
  return { tone: "warn", headline: `${headline} ${lines.length} thing${lines.length === 1 ? "" : "s"} to know.`, lines };
}

/**
 * The proof in one sentence, as exactly what was compared, with what it does not cover in the same sentence: the
 * card pass resamples his take once, the outline finish changes a band inside his outline (the levels and the
 * depth measured), and the grain and one encode follow. It says on how many of the frames the proof had a pixel
 * to check. It reads AVT's kept report and the worker's own report alike. Pure; reads only the report.
 */
export function maskInProofLine(report) {
  const proof = isRecord(report?.proof) ? report.proof : {};
  const levels = Number(proof.levels);
  const least = Number(proof.erode_px_least);
  const most = Number(proof.erode_px_most);
  const eroded = Number.isFinite(least) && Number.isFinite(most) ? (least === most ? `${least}` : `${least} to ${most}`) : "?";
  const finish = isRecord(report?.finish) ? report.finish : {};
  const change = isRecord(finish.core_change) ? finish.core_change : {};
  const moved = Number(change.levels) || 0;
  const band = moved ? `the outline finish changed up to ${moved} of 255 levels in a band ${trim(Number(change.depth_px) || 0, 1)} px inside his outline` : "the outline finish changed nothing inside the 3 px solid core";
  const after = grainRan(finish) ? "one grain and one encode follow" : "one encode follows";
  // on how many frames anything was checked: said in the sentence itself, so a proof taken on one frame of many reads as that
  const on = maskInProofFrames(report);
  return `Proof: deep inside his matte (alpha 1, eroded ${eroded} px, past the outline finish's reach; ${Number(proof.pixels) || 0} pixels on ${on.checked ?? "?"} of ${on.frames ?? "?"} frames) the pre-grain frames read back from disk differ from the card pass's frames by ${Number.isFinite(levels) ? levels : "?"} of 255 levels; the card pass sized and positioned his take to follow the camera, which resamples it once, ${band}, and ${after}.`;
}
