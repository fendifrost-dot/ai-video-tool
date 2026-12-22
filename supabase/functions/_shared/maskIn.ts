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
 * That plane stands at the lowest row of his matte, so where his base is not level in his take (a wide seat seen in
 * perspective) lit floor shows between part of his base and his shadow. shadow_base (off at 0) carries his shadow up to
 * his base there, in the picture, on the shadow's factor: the number is the most rows it is carried, as a share of his
 * shown width (MASK_IN_SHADOW_BASE, MASK_IN_SHADOW_BASE_LIMITS). It does nothing without a shadow.
 * So is the plate's sky brought to a given colour (sky_r, sky_g, sky_b, sRGB 0 to 1: all three or none; sky_amount,
 * how much of the shift, 1 when a colour is given and no amount is; sky_reach, how far from the plate's own sky
 * colour the key goes). It is off at sky_amount 0, where the three colour numbers say nothing. The plate's own sky
 * colour is measured once for the render; on every plate frame the pixels near that colour are moved toward the
 * colour asked, before the gain, before his shadow and before he is laid over the plate. It shifts colour: it does
 * not draw clouds (MASK_IN_SKY, MASK_IN_SKY_LIMITS).
 * So is the contact shadow (contact, off at 0): a soft dark band on the plate directly under the lower outline of
 * his matte, an outline rule that knows nothing of the ground (MASK_IN_CONTACT, MASK_IN_CONTACT_LIMITS).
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
  contact: 0,
  shadow_base: 0,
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
  // the share of the plate's light a contact shadow takes directly under his lower outline; 0 is off
  contact: [0, 1],
  // the most rows his shadow is carried up to his base where his base is not level, as a share of his shown width (his
  // whole matte's width on that frame, arms included); 0 is off
  shadow_base: [0, 0.25],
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
/**
 * The same when a relight ran in the job: the core of his matte then holds the relit take, so "nothing is done to
 * his take's pixels" would not be true of the job (mask_in_comp.py PLATE_EDGE_RELIT).
 */
export const MASK_IN_PLATE_EDGE_RELIT =
  "It changes the plate. This step does nothing to his pixels; the relight did, before the card pass. At his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is.";
/** What a plate step does to him, said for one job: `relit` is whether a relight ran in it. Pure. */
export function maskInPlateEdge(relit) {
  return relit === true ? MASK_IN_PLATE_EDGE_RELIT : MASK_IN_PLATE_EDGE;
}
/** Whether a finish brings the plate to his white: any of the three gains off 1. Pure. */
export function maskInGainOn(finish) {
  return ["scene_gain_r", "scene_gain_g", "scene_gain_b"].some((k) => finish?.[k] !== undefined && finish?.[k] !== null && Number(finish[k]) !== 1);
}
/** The three gains as a list, red, green, blue; 1 where a finish leaves one out. Pure. */
export function maskInGainOf(finish) {
  return ["scene_gain_r", "scene_gain_g", "scene_gain_b"].map((k) => (finish?.[k] === undefined || finish?.[k] === null ? 1 : Number(finish[k])));
}
/** What bringing the plate to his white is, in words, from the three numbers alone (`relit`: a relight ran in the job). Pure. */
export function maskInGainWords(finish, relit = false) {
  const rgb = maskInGainOf(finish);
  const numbers = `red ${trim(rgb[0], 3)}, green ${trim(rgb[1], 3)}, blue ${trim(rgb[2], 3)}`;
  if (!maskInGainOn(finish)) return { applied: false, rgb: [1, 1, 1], numbers, line: "the plate is laid as it was decoded: no gain" };
  return {
    applied: true,
    rgb,
    numbers,
    what: `the plate was brought to his white: each of its channels multiplied in linear light (${numbers}), before ${maskInShadowOn(finish) ? "his shadow and before " : ""}he was laid over it. ${maskInPlateEdge(relit)}`,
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
export function maskInShadowWords(finish, relit = false) {
  const strength = Number(finish?.shadow) || 0;
  const soft = finish?.shadow_soft === undefined || finish?.shadow_soft === null ? 4 : Number(finish.shadow_soft);
  if (!(strength > 0)) return { applied: false, strength: 0, soft, line: "no shadow of him is laid on the plate" };
  const numbers = `shadow ${trim(strength, 3)}, the sun ${trim(soft, 3)} degrees wide`;
  return {
    applied: true,
    strength,
    soft,
    numbers,
    what: `his shadow was laid on the plate (${numbers}): where his outline takes all of the sun's light the plate keeps ${trim(1 - strength, 3)} of its light. The plate is multiplied in linear light by 1 - shadow x (1 - factor), before he is laid over it. ${maskInPlateEdge(relit)}`,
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
export function maskInSkyWords(finish, relit = false) {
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
    what: `the plate's sky was brought toward the colour asked (${numbers}): keyed pixels moved by key x amount x (target - measured sky colour), before anything else was done to the plate and before he was laid over it. ${maskInPlateEdge(relit)}`,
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

// ---- his contact shadow, his take's light, the set's light record and the match -----------------------------------

/** Whether a finish lays a contact shadow under him on the plate: contact over 0. Pure. */
export function maskInContactOn(finish) {
  return Number(finish?.contact) > 0;
}
/**
 * The contact shadow's own numbers (mask_in_comp.py CONTACT_*; maskIn.test.ts holds the two together). `low`: his
 * lower outline counts where it lies in this share of his matte's height, from the bottom. `reach`: the band is gone
 * this share of his shown width under the outline. `least`: and never nearer than this many pixels.
 */
export const MASK_IN_CONTACT = Object.freeze({ low: 0.12, reach: 0.06, least: 2 });
/** What the contact shadow is not (mask_in_comp.py CONTACT_LIMITS). */
export const MASK_IN_CONTACT_LIMITS = Object.freeze([
  "it is an outline rule: a soft dark band on the plate directly under the lower outline of his matte, where that outline lies in the lowest 12% of his matte's height. It does not know where the ground is, what the plate drew there, or where the light comes from.",
  "it does not know whether his lower outline is where he meets the ground or where the take's frame cut him off: leave it off for a take that cuts him at the waist or the knees.",
  "anything of him that hangs into that lowest band without touching the ground (a sleeve, a hand, the hem of a robe) gets the band under it too.",
  "the band follows his matte on each frame by itself: a hem or an outline that flickers in the matte flickers the band.",
  "it is a draft step: a test until the owner judges it.",
]);
/** What the contact shadow is, in words, from the finish alone. Pure. */
export function maskInContactWords(finish, relit = false) {
  const strength = Number(finish?.contact) || 0;
  if (!(strength > 0)) return { applied: false, strength: 0, line: "no contact shadow is laid under him" };
  return {
    applied: true,
    strength,
    what: `a contact shadow was laid on the plate under him (contact ${trim(strength, 3)}): a soft dark band directly under the lower outline of his matte, strongest at the outline (the plate keeps ${trim(1 - strength, 3)} of its light there) and gone within ${trim(MASK_IN_CONTACT.reach * 100, 1)}% of his shown width. The plate is multiplied in linear light, after his shadow and before he is laid over it. ${maskInPlateEdge(relit)}`,
    order: `a contact shadow under his lower outline (contact ${trim(strength, 3)}), on the plate`,
    line: `a contact shadow was laid on the plate under his lower outline (contact ${trim(strength, 3)}), a test until the owner judges it`,
  };
}

// ---- his shadow carried up to his base ----------------------------------------------------------------------------

/** Whether a finish asks for his shadow to be carried up to his base: shadow_base over 0. It does nothing without a shadow. Pure. */
export function maskInShadowBaseOn(finish) {
  return Number(finish?.shadow_base) > 0;
}
/**
 * The numbers his shadow is carried up to his base by (mask_in_comp.py BASE_*; maskIn.test.ts holds the two together).
 * `start`: in a column his shadow starts on the first row under his base where it takes this share of the frame's
 * darkest. `fell`: it has reached its own level where it next falls by this share of the frame's darkest. `steep`: his
 * lower outline is his base where it is nearer level than upright, no more than this many rows a column. `side`: what
 * is added is eased in at its sides over this share of the most rows it may be carried, `sideLeast` pixels at the
 * least. `touched`: a pixel counts as changed where this much more of the sun's light is taken.
 */
export const MASK_IN_SHADOW_BASE = Object.freeze({ start: 0.5, fell: 0.05, steep: 1, side: 0.0625, sideLeast: 0.75, touched: 0.01 });
/** What a column of his base is given (mask_in_comp.py BASE_GIVEN): the level the fill reaches. */
export const MASK_IN_SHADOW_BASE_GIVEN = "the darkest level his shadow reaches under it before it next lightens (looked for within twice the most rows and two more under his base)";
/** Whose width the most rows are a share of (mask_in_comp.py BASE_WIDTH). */
export const MASK_IN_SHADOW_BASE_WIDTH = "the width of his whole matte on that frame, arms included";
/**
 * Where the factor is never changed (mask_in_comp.py BASE_NOT_HIM). True of the factor, not of the written picture:
 * there his soft edge and the wrap band mix in the darker plate, and the plate-edge sentence says so.
 */
export const MASK_IN_SHADOW_BASE_NOT_HIM = "the factor is changed at no pixel where his matte is 0.5 or more";
/** What carrying his shadow up to his base is not (mask_in_comp.py BASE_LIMITS). */
export const MASK_IN_SHADOW_BASE_LIMITS = Object.freeze([
  `it is a rule in the picture, on the plate, column by column: where his base ends above the row his shadow starts on, the floor between the two is given ${MASK_IN_SHADOW_BASE_GIVEN}, and the first rows of his shadow that are lighter than that level are darkened to it too. It does not move the ground plane or his shadow, and it does not know why his base is not level in his take: a wide seat seen in perspective, or a thing that really is off the floor.`,
  `his base is taken from his matte alone: where its lower outline is nearer level than upright and ends within the most rows above the lowest row of his matte. The most rows are a share of ${MASK_IN_SHADOW_BASE_WIDTH}, so the number is sized for the frame on which his matte is least wide. A part of his lower outline that ends higher than that is not taken for his base; it is counted where his shadow starts under it, and so is an arm held out over his shadow. A hand, a sleeve or a hem that hangs within the most rows of his lowest row counts as his base, and has the floor under it darkened up to it too, where his shadow starts under it.`,
  "nothing above his base is changed in any column: light between an arm and his body, and light under an elbow held higher than the most rows, stays as the pass drew it. Where his shadow does not start within the most rows under his base (the sun in front of him, or a base further off the plane than that), nothing is changed. His shadow starts where it takes half of the frame's darkest: under a part of his base where it stays weaker than that (the pale far end of a soft shadow), nothing is changed and nothing is counted.",
  "it follows his matte on each frame by itself: a lower outline that flickers in the matte flickers what is added, and a solid patch of matte under him on a frame becomes his lowest row there and switches it off for that frame. It does not darken the plate under the part of his soft edge that is 0.5 or more (the contact shadow does that); under the part below 0.5, at the bottom of his base, it does.",
  "it is a draft step: a test until the owner judges it.",
]);
/**
 * What a render says its carry did, from the finish and the numbers the composite counted (mask_in_comp.py writes the
 * same sentences; maskIn.test.ts holds the two together). `run` is { rows_most, rows_most_frame, rows_allowed_there,
 * px_most }: the most rows carried in one column, the frame that was on, the most rows allowed on that frame, and the
 * most pixels changed on one frame. With px_most 0 nothing was carried. Pure.
 */
export function maskInShadowBaseSaid(finish, run, relit = false) {
  const share = Number(finish?.shadow_base) || 0;
  if (!maskInShadowOn(finish)) return `his shadow was asked to be carried up to his base (shadow_base ${trim(share, 3)}) and no shadow is laid on the plate (shadow 0). Nothing was changed for it.`;
  if (!(Number(run?.px_most) > 0)) return `his shadow was asked to be carried up to his base (shadow_base ${trim(share, 3)}) and on no frame does it start under his base, within the most rows, without already meeting it. Nothing was changed for it.`;
  return (
    `his shadow was carried up to his base (shadow_base ${trim(share, 3)}): in each column of his base where his shadow starts under it, the floor between the two was given ${MASK_IN_SHADOW_BASE_GIVEN}, and the first rows of his shadow lighter than that were darkened to it. ` +
    `At the most ${run.rows_most} rows in one column (on frame ${run.rows_most_frame}, where the most allowed was ${run.rows_allowed_there} rows: ${trim(share * 100, 3)}% of his shown width, ${MASK_IN_SHADOW_BASE_WIDTH}) and ${run.px_most} pixels of one frame. ` +
    `It changes his shadow's factor before the plate is multiplied by it, and only under the lowest pixel of his matte in a column: ${MASK_IN_SHADOW_BASE_NOT_HIM}. ${maskInPlateEdge(relit)}`
  );
}
/** The frames on which nothing was carried up to his base, between frames on which it was (numbered from 1; mask_in_comp.py base_gaps). Pure. */
export function maskInShadowBaseGaps(px) {
  const list = Array.isArray(px) ? px : [];
  const on = list.map((v, n) => (Number(v) > 0 ? n + 1 : 0)).filter((n) => n > 0);
  if (!on.length) return [];
  const out = [];
  for (let n = on[0]; n < on[on.length - 1]; n += 1) if (!(Number(list[n - 1]) > 0)) out.push(n);
  return out;
}
/**
 * What carrying his shadow up to his base left undone on a render, in sentences, from its record (report.shadow.base);
 * "" when nothing (mask_in_comp.py base_left writes the same sentences; maskIn.test.ts holds the two together). Pure.
 */
export function maskInShadowBaseLeft(base) {
  const said = [];
  const part = (v) => (isRecord(v) ? v : {});
  const beyond = part(base?.beyond);
  const higher = part(base?.higher);
  const gaps = part(base?.gaps);
  const count = (n) => `${n} frame${n === 1 ? "" : "s"}`;
  if (Number(beyond.frames) > 0) {
    said.push(`On ${count(Number(beyond.frames))} his shadow starts further under part of his base than the most rows (in up to ${beyond.columns_most ?? "?"} columns): lit floor is left there, and a larger shadow_base carries further.`);
  }
  if (Number(higher.frames) > 0) {
    said.push(
      `On ${count(Number(higher.frames))} part of his lower outline ends more than the most rows above his lowest row with his shadow starting under it (in up to ${higher.columns_most ?? "?"} columns): it was not taken for his base. ` +
        `If it is his base, lit floor is left there and a larger shadow_base takes it; an arm held out over his shadow is counted here too. The most rows are a share of ${MASK_IN_SHADOW_BASE_WIDTH}.`,
    );
  }
  if (Number(gaps.frames) > 0) {
    said.push(`On ${count(Number(gaps.frames))} (${maskInRangeWords(gaps.frames_list)}) nothing was carried, between frames on which it was: look at them. A solid patch of matte under him on a frame becomes his lowest row there and switches it off for that frame.`);
  }
  return said.join(" ");
}
/** The rule his shadow is carried by, as the report says it (mask_in_comp.py writes the same sentence). */
export const MASK_IN_SHADOW_BASE_RULE =
  "in every column of his base (the lowest pixel of his matte, alpha 0.5 and up, within the most rows of the lowest row of his whole matte, where his lower outline is nearer level than upright and not on the frame's last row): " +
  "from the first row under it down to where his shadow has reached its own level, the factor is lowered to that level, when his shadow starts within the most rows and not on the very first";
/** What carrying his shadow up to his base is, in words, from the finish alone. Said only with a shadow. Pure. */
export function maskInShadowBaseWords(finish, relit = false) {
  const share = Number(finish?.shadow_base) || 0;
  if (!(share > 0)) return { asked: false, applied: false, share: 0, line: "his shadow is laid as the pass drew it" };
  if (!maskInShadowOn(finish)) return { asked: true, applied: false, share, line: "his shadow is not laid, so nothing is carried up to his base" };
  return {
    asked: true,
    applied: true,
    share,
    what: `his shadow was carried up to his base (shadow_base ${trim(share, 3)}): the shadow pass lays his shadow on one flat plane at the lowest row of his matte, so where his base is not level in his take lit floor shows between part of his base and his shadow. In each column of his base where his shadow starts under it, within ${trim(share * 100, 1)}% of his shown width of rows (${MASK_IN_SHADOW_BASE_WIDTH}), the floor between the two is given ${MASK_IN_SHADOW_BASE_GIVEN}, and the first rows of his shadow lighter than that are darkened to it. It changes his shadow's factor before the plate is multiplied by it, and only under the lowest pixel of his matte in a column: ${MASK_IN_SHADOW_BASE_NOT_HIM}. ${maskInPlateEdge(relit)}`,
    order: `his shadow carried up to his base (shadow_base ${trim(share, 3)}), on its factor`,
    line: `his shadow was carried up to his base where his base is not level in his take (shadow_base ${trim(share, 3)}), a test until the owner judges it`,
  };
}

/** The look numbers of a relight, and the three light colours (each red, green, blue). */
export const MASK_IN_RELIGHT_NUMBERS = Object.freeze(["ratio", "face_level", "saturation", "bounce", "rim", "rim_px"]);
export const MASK_IN_RELIGHT_COLOURS = Object.freeze(["sky_colour", "sun_colour", "bounce_colour"]);
/**
 * The relight's look as the source ran it on one plate, the Meditate terrace (relight_take.py RelightParams, which
 * holds the colours blue, green, red; here and in every interface they are red, green, blue). ratio: sunlit ground
 * over sky-lit ground. face_level: where his face in shade sits after the exposure. saturation: of the relit pixels.
 * bounce: the share of the ground's light that comes back up. rim and rim_px: the sun's edge along his outline. None
 * is a rule for another scene: a render or the set's light record gives its own.
 */
export const MASK_IN_RELIGHT_LOOK = Object.freeze({
  ratio: 6.7,
  face_level: 0.85,
  saturation: 1,
  bounce: 0.2,
  rim: 1,
  rim_px: 5,
  sky_colour: Object.freeze([0.95, 1, 1.1]),
  sun_colour: Object.freeze([1.007, 1, 0.985]),
  bounce_colour: Object.freeze([1.1, 1, 0.81]),
});
export const MASK_IN_RELIGHT_BOUNDS = Object.freeze({
  ratio: [1, 40],
  face_level: [0.2, 2],
  saturation: [0, 2],
  bounce: [0, 1],
  rim: [0, 4],
  rim_px: [0.5, 40],
  // each of a light colour's three numbers
  colour: [0.2, 2],
  // where the passes' crop sits in his take's picture, in its pixels
  crop: [0, 7680],
  // his take's lens, in pixels of his take's picture
  take_focal_px: [100, 200000],
  // the guide frame whose camera stands for the take's camera (shotGuide.mjs GUIDE_LIMITS.frames)
  camera_frame: [1, 480],
  self_shade: [0, 1],
});
export const MASK_IN_RELIGHT_KEYS = Object.freeze(["normal_asset_id", "base_colour_asset_id", "crop_x", "crop_y", "take_focal_px", "camera_frame", "self_shade", "head_box", ...MASK_IN_RELIGHT_NUMBERS, ...MASK_IN_RELIGHT_COLOURS]);
/** What the relight is, in one line: every description and the panel say this. */
export const MASK_IN_RELIGHT_LINE =
  "Only when a render asks (options.relight): his own pixels are multiplied by a smooth light ratio measured from his take and the scene's sun, in linear light, before the card pass. Nothing of him is generated and nothing is drawn. It reads two passes made from his take by a separate tool before the job (a normal pass and a base colour pass, at the crop's own size, with the take's frame count). A test until the owner judges it.";
/** What the relight is not (mask_in_relight.py LIMITS; maskIn.test.ts holds the two together). */
export const MASK_IN_RELIGHT_LIMITS = Object.freeze([
  "his own pixels are multiplied by a smooth ratio. The two passes it reads (normal and base colour) were made from his take by a separate tool before this job; this job runs no model.",
  "the scene's light is a model: an open sky, one sun from the set plan's direction and the lit ground's bounce. It does not read the plate: which side a generated plate is lit from is still checked by eye.",
  "his own shade is an outline rule, not geometry: a pixel of him loses the sun when his matte goes on toward the sun across the screen. Look at his lap, his hands and his shoulders.",
  "the take's camera is taken as the guide's camera on one frame, and the lens's axis as the middle of the take's frame.",
  "only his pixels inside the passes' crop are relit: a part of him outside it keeps the take's light.",
  "the two passes are decoded as limited-range BT.709 whatever their own tags say: a pass written full range or with another matrix reads slightly off.",
  "it is a draft step: a test until the owner judges it.",
]);

/**
 * A mask-in's relight (options.relight), checked. Returns { errors, relight }: null when none was given. The two
 * passes are named by their asset ids; the crop's corner and the take's lens are numbers of his take's picture. A
 * look number is kept ONLY when it was given, so that a set's light record or the tool's default can stand in for
 * one that was not (maskInRelightLook, maskInMatched). camera_frame (1) and self_shade (1) are filled in. Pure.
 */
export function maskInRelightOf(raw) {
  const errors = [];
  if (raw === undefined || raw === null) return { errors, relight: null };
  if (!isRecord(raw)) return { errors: ["options.relight must be a record: normal_asset_id, base_colour_asset_id, crop_x, crop_y and take_focal_px, and what else it gives"], relight: null };
  for (const key of Object.keys(raw)) if (!MASK_IN_RELIGHT_KEYS.includes(key)) errors.push(`options.relight.${key} is not a field of a relight. They are: ${MASK_IN_RELIGHT_KEYS.join(", ")}`);
  const out = {};
  for (const key of ["normal_asset_id", "base_colour_asset_id"]) {
    if (typeof raw[key] !== "string" || !UUID.test(raw[key])) errors.push(`options.relight.${key} must be the id of a project asset: ${key === "normal_asset_id" ? "the normal pass" : "the base colour pass"} made from his take`);
    else out[key] = raw[key].toLowerCase();
  }
  if (out.normal_asset_id && out.normal_asset_id === out.base_colour_asset_id) errors.push("options.relight names one asset as both passes: the normal pass and the base colour pass are two files");
  const B = MASK_IN_RELIGHT_BOUNDS;
  for (const key of ["crop_x", "crop_y"]) {
    if (!whole(raw[key], B.crop[0], B.crop[1])) errors.push(`options.relight.${key} must be a whole number of pixels from ${B.crop[0]} to ${B.crop[1]}: where the passes' crop sits in his take's picture`);
    else out[key] = raw[key];
  }
  const focal = strict(raw.take_focal_px);
  if (focal === null || focal < B.take_focal_px[0] || focal > B.take_focal_px[1]) errors.push(`options.relight.take_focal_px must be a number from ${B.take_focal_px[0]} to ${B.take_focal_px[1]}: his take's lens, in pixels of his take's picture`);
  else out.take_focal_px = focal;
  if (raw.camera_frame === undefined || raw.camera_frame === null) out.camera_frame = 1;
  else if (!whole(raw.camera_frame, B.camera_frame[0], B.camera_frame[1])) errors.push(`options.relight.camera_frame must be a whole guide frame from ${B.camera_frame[0]} to ${B.camera_frame[1]}: the frame whose camera stands for the take's camera`);
  else out.camera_frame = raw.camera_frame;
  if (raw.self_shade === undefined || raw.self_shade === null) out.self_shade = 1;
  else if (strict(raw.self_shade) === null || raw.self_shade < 0 || raw.self_shade > 1) errors.push("options.relight.self_shade must be a number from 0 to 1: how much of the sun his own shade takes (an outline rule, not geometry)");
  else out.self_shade = raw.self_shade;
  if (raw.head_box !== undefined && raw.head_box !== null) {
    const box = raw.head_box;
    if (!Array.isArray(box) || box.length !== 4 || !box.every((v) => whole(v, B.crop[0], B.crop[1])) || box[2] <= box[0] || box[3] <= box[1]) {
      errors.push("options.relight.head_box must be x0, y0, x1, y1 in whole pixels of his take's picture, with x1 past x0 and y1 past y0, or left out (it is then read off his matte)");
    } else out.head_box = [...box];
  }
  for (const key of MASK_IN_RELIGHT_NUMBERS) {
    if (raw[key] === undefined || raw[key] === null) continue;
    const n = strict(raw[key]);
    if (n === null || n < B[key][0] || n > B[key][1]) errors.push(`options.relight.${key} must be a number from ${B[key][0]} to ${B[key][1]}`);
    else out[key] = n;
  }
  for (const key of MASK_IN_RELIGHT_COLOURS) {
    if (raw[key] === undefined || raw[key] === null) continue;
    const colour = raw[key];
    if (!Array.isArray(colour) || colour.length !== 3 || !colour.every((v) => strict(v) !== null && v >= B.colour[0] && v <= B.colour[1])) errors.push(`options.relight.${key} must be three numbers, red, green, blue, each from ${B.colour[0]} to ${B.colour[1]}`);
    else out[key] = [...colour];
  }
  if (errors.length) return { errors, relight: null };
  // one order of keys, whatever order they were given in
  const ordered = {};
  for (const key of MASK_IN_RELIGHT_KEYS) if (out[key] !== undefined) ordered[key] = out[key];
  return { errors, relight: ordered };
}

/** The whole look of a relight: each number as the relight gives it, and the tool's default where it gives none. Pure. */
export function maskInRelightLook(relight) {
  const look = {};
  for (const key of MASK_IN_RELIGHT_NUMBERS) look[key] = strict(relight?.[key]) ?? MASK_IN_RELIGHT_LOOK[key];
  for (const key of MASK_IN_RELIGHT_COLOURS) look[key] = Array.isArray(relight?.[key]) && relight[key].length === 3 ? [...relight[key]] : [...MASK_IN_RELIGHT_LOOK[key]];
  return look;
}

/**
 * Where the sun is, in plain words relative to the take's view (relight_take.py sun_words: the same arithmetic,
 * and maskInJob.test.ts holds the two together on a real run). `up` and `sun` are unit vectors as the passes see
 * them: x right, y up the frame, z toward the camera. Pure.
 */
export function maskInSunWords(up, sun) {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (v) => {
    const n = Math.hypot(v[0], v[1], v[2]);
    return n > 0 ? v.map((x) => x / n) : null;
  };
  const u = unit((up ?? []).map(Number));
  const s = unit((sun ?? []).map(Number));
  if (!u || !s || [...u, ...s].some((v) => !Number.isFinite(v))) return null;
  const high = (Math.asin(Math.max(-1, Math.min(1, dot(s, u)))) * 180) / Math.PI;
  const level = s.map((v, i) => v - dot(s, u) * u[i]);
  const back = [0, 0, 1].map((v, i) => v - u[2] * u[i]);
  if (Math.hypot(...level) < 1e-3 || Math.hypot(...back) < 1e-3) return `from straight overhead, ${high.toFixed(0)} degrees up`;
  const right = unit([u[1] * back[2] - u[2] * back[1], u[2] * back[0] - u[0] * back[2], u[0] * back[1] - u[1] * back[0]]);
  const l = unit(level);
  const b = unit(back);
  const toward = dot(l, b);
  const toRight = dot(l, right);
  const sideAngle = (Math.atan2(Math.abs(toRight), Math.abs(toward)) * 180) / Math.PI;
  const side = toRight > 0 ? "right" : "left";
  const up_ = `${high.toFixed(0)} degrees up`;
  if (sideAngle > 70) return `from screen ${side}, ${up_}`;
  const where = toward < 0 ? "from behind him" : "from in front of him (the camera's side)";
  if (sideAngle > 20) return `${where}, ${up_}, to screen ${side}`;
  if (sideAngle > 3) return `${where}, ${up_}, a little to screen ${side}`;
  return `${where}, ${up_}`;
}

/** The keys of a set's light record (built_sets.light_match): what "match to the scene" reads. */
export const MASK_IN_LIGHT_KEYS = Object.freeze([...MASK_IN_RELIGHT_NUMBERS, ...MASK_IN_RELIGHT_COLOURS, "sky_rgb", "sky_reach", "scene_gain_r", "scene_gain_g", "scene_gain_b", "shadow", "shadow_soft", "contact", "note"]);
/** The finish numbers a matched render takes from the set's light record when the render gives none. */
export const MASK_IN_MATCH_FINISH = Object.freeze(["scene_gain_r", "scene_gain_g", "scene_gain_b", "shadow", "shadow_soft", "contact"]);
/** What each field of a set's light record is, for a tool's description and the panel. */
export const MASK_IN_LIGHT_FIELDS = Object.freeze({
  sky_rgb: "the scene's sky colour as it should read in the FINISHED frame (after the scene gain), sRGB red, green, blue, each 0 to 1. A matched render works its scene gain out from it and the plate's own sky",
  sky_reach: "how far from the plate's own sky colour the sky key reaches (8 to 60)",
  scene_gain_r: "the plate brought to his white: the red gain, in linear light (0.2 to 2; 1 is off). A matched render uses the three gains only when it cannot work the gain out (the plate has no sky to read, or the record has no sky_rgb)",
  scene_gain_g: "the green gain",
  scene_gain_b: "the blue gain",
  shadow: "the share of the sun's light his shadow takes off the plate at its darkest (0 to 0.9; 0 is off)",
  shadow_soft: "the sun's width in degrees: how soft his shadow's edge is (0 to 12)",
  contact: "the contact shadow under his lower outline (0 to 1; 0 is off)",
  ratio: "relight: sunlit ground over sky-lit ground (1 to 40)",
  face_level: "relight: where his face in shade sits after the exposure (0.2 to 2)",
  saturation: "relight: the saturation of the relit pixels (0 to 2; 1 leaves it)",
  bounce: "relight: the share of the ground's light that comes back up (0 to 1)",
  rim: "relight: the sun's edge along his outline (0 to 4; 0 is off)",
  rim_px: "relight: how deep that edge reaches, in pixels at 1152 of crop width (0.5 to 40)",
  sky_colour: "relight: the sky light's colour, red, green, blue, each 0.2 to 2",
  sun_colour: "relight: the sun's colour, red, green, blue",
  bounce_colour: "relight: the bounce's colour, red, green, blue",
  note: "a note of up to 400 characters: where the numbers came from",
});
/**
 * A set's light record, checked (the SQL door set_light_save holds the same keys and bounds). Every key is
 * optional: the relight's look numbers and its three light colours (red, green, blue), the scene's sky colour
 * (sky_rgb, sRGB 0 to 1, as it should read in the finished frame, after the scene gain) and the
 * key's reach, the three scene gains (a matched render's fallback when it cannot work the gain out), his shadow's strength and the sun's width, the contact shadow, and a note. Returns { ok, errors, light } with the keys in one order. Pure.
 */
export function maskInLightOf(raw) {
  const errors = [];
  if (!isRecord(raw)) return { ok: false, errors: ["The light record must be a record."], light: null };
  for (const key of Object.keys(raw)) if (!MASK_IN_LIGHT_KEYS.includes(key)) errors.push(`${key} is not a field of a set's light record. They are: ${MASK_IN_LIGHT_KEYS.join(", ")}`);
  const out = {};
  const number = (key, [min, max]) => {
    if (raw[key] === undefined || raw[key] === null) return;
    const n = strict(raw[key]);
    if (n === null || n < min || n > max) errors.push(`${key} must be a number from ${min} to ${max}`);
    else out[key] = n;
  };
  const three = (key, [min, max]) => {
    if (raw[key] === undefined || raw[key] === null) return;
    const v = raw[key];
    if (!Array.isArray(v) || v.length !== 3 || !v.every((x) => strict(x) !== null && x >= min && x <= max)) errors.push(`${key} must be three numbers, red, green, blue, each from ${min} to ${max}`);
    else out[key] = [...v];
  };
  for (const key of MASK_IN_RELIGHT_NUMBERS) number(key, MASK_IN_RELIGHT_BOUNDS[key]);
  for (const key of MASK_IN_RELIGHT_COLOURS) three(key, MASK_IN_RELIGHT_BOUNDS.colour);
  three("sky_rgb", [0, 1]);
  for (const key of ["sky_reach", ...MASK_IN_MATCH_FINISH]) number(key, MASK_IN_BOUNDS[key]);
  if (raw.note !== undefined && raw.note !== null) {
    if (typeof raw.note !== "string" || [...raw.note].length > MASK_IN_LIMITS.noteChars) errors.push(`note must be text of ${MASK_IN_LIMITS.noteChars} characters or fewer`);
    else if (raw.note) out.note = raw.note;
  }
  const light = {};
  for (const key of MASK_IN_LIGHT_KEYS) if (out[key] !== undefined) light[key] = out[key];
  return { ok: errors.length === 0, errors, light: errors.length ? null : light };
}

/** Match to the scene: how far the plate's sky may be from the scene's and be left alone (mask_in_comp.py MATCH_SKY_APART). */
export const MASK_IN_MATCH = Object.freeze({ skyApart: 12, gainLeast: 0.6, gainMost: 1 });
/** Where a number of a matched render came from: the four things a match record can say. */
export const MASK_IN_FROM = Object.freeze({ given: "given on this render", record: "the set's light record", plate: "measured on the plate", computed: "computed from the plate's sky and the scene's", default: "the tool's default" });
/** What the match does not measure, said wherever it is offered. */
export const MASK_IN_MATCH_NOT_MEASURED =
  "The match reads the plate's sky colour and nothing else of the plate: which side a generated plate is lit from, and how hard its light is, are not measured and are still checked by eye.";
/** Why a match never relights by itself. */
export const MASK_IN_MATCH_NO_PASSES =
  "his take's light was not changed: this render names no relight passes (options.relight), and the match never relights by itself, because a take that is already lit must not be lit twice";
/** What "match to the scene" is, in one line: every description and the panel say this. */
export const MASK_IN_MATCH_LINE =
  "Only when a render asks (options.match): every look number the render does not give is taken from the set's light record (his shadow, the contact shadow, the scene's sky colour and reach, and the relight's look when the render names its passes). A number given on the render wins. The plate's sky is shifted only when it is far from the scene's and strong enough in colour to key; a pale sky is left as it is. The scene gain is worked out for each plate, not copied: one number on all three channels, the brightness of the scene's sky (the record's sky_rgb, as it should read in the finished frame) over the brightness of the plate's own sky, in linear light, kept between 0.6 and 1 so a plate is never brightened; the record's three gains are used only when the plate has no sky to read. The report says where each number came from. A test until the owner judges it.";

/**
 * How far two sky colours are apart, in the sky key's own measure (mask_in_comp.py sky_key): the distance in CIE Lab
 * with a difference of lightness counted a quarter. Pure.
 */
export function maskInSkyApart(a, b) {
  return Math.sqrt((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 + MASK_IN_SKY.lightness * (a[0] - b[0]) ** 2);
}

/**
 * Whether a matched render shifts the plate's sky to the scene's (mask_in_comp.py match_sky). It is shifted only when
 * BOTH hold: the plate's measured sky is further than MASK_IN_MATCH.skyApart from the scene's, and the measured sky
 * is strong enough in colour to key (its chroma, sqrt(a^2 + b^2), is at least the reach). A pale sky keys in pale
 * stone and white cloth with it, so it is left as the plate has it. Returns { apart, chroma, shift, left, words }:
 * `left` is null, "within" or "pale". Pure.
 */
export function maskInMatchSky(measuredLab, targetLab, reach) {
  const apart = maskInSkyApart(measuredLab, targetLab);
  const chroma = Math.hypot(measuredLab[1], measuredLab[2]);
  const most = MASK_IN_MATCH.skyApart;
  if (apart <= most) {
    return { apart, chroma, shift: false, left: "within", words: `the plate's sky is within ${most} of the scene's (${apart.toFixed(1)} apart, in the sky key's measure): left as it is` };
  }
  if (chroma < reach) {
    return {
      apart,
      chroma,
      shift: false,
      left: "pale",
      words: `the plate's sky is pale, so a shift would also move pale stone and white cloth: left as it is; if it must move, give the sky numbers on the render (it is ${apart.toFixed(1)} from the scene's, where ${most} is the most that counts as the same; its strength of colour is ${chroma.toFixed(1)} and the key's reach is ${trim(reach, 3)})`,
    };
  }
  return { apart, chroma, shift: true, left: null, words: `this plate's sky was not the scene's (${apart.toFixed(1)} apart, where ${most} is the most that counts as the same); it has been shifted; its light may still disagree: look at it` };
}

/** The brightness (CIE Y, 0 to 1, linear light) of a colour of CIE Lab lightness L. Pure. */
export function maskInSkyY(lightness) {
  const f = (Number(lightness) + 16) / 116;
  return f > 6 / 29 ? f ** 3 : 3 * (6 / 29) ** 2 * (f - 4 / 29);
}

/**
 * The scene gain a matched render works out for one plate (mask_in_comp.py match_gain says the same): one number
 * for all three channels, the brightness of the scene's sky as it should read in the finished frame (`targetRgb`,
 * the light record's sky_rgb) over the brightness of the plate's own sky (`plateLab`, the sky step's measure, after
 * any sky shift), in linear light, kept between MASK_IN_MATCH.gainLeast and gainMost: a plate is never brightened.
 * Returns { plate_y, target_y, raw, gain, clamped, words }: `clamped` is null, "low" or "high". Pure.
 */
export function maskInMatchGain(plateLab, targetRgb) {
  const targetLab = maskInLabOf(targetRgb);
  const plateY = maskInSkyY(plateLab[0]);
  const targetY = maskInSkyY(targetLab[0]);
  const raw = plateY > 1e-6 ? targetY / plateY : MASK_IN_MATCH.gainMost;
  const gain = Number(Math.min(MASK_IN_MATCH.gainMost, Math.max(MASK_IN_MATCH.gainLeast, raw)).toFixed(3));
  const clamped = raw > MASK_IN_MATCH.gainMost + 5e-4 ? "high" : raw < MASK_IN_MATCH.gainLeast - 5e-4 ? "low" : null;
  const read = `the plate's sky reads lightness ${trim(plateLab[0], 1)} of 100 and the scene's ${trim(targetLab[0], 1)} in the finished frame`;
  const words =
    clamped === "high"
      ? `${read}: the plate is already darker than the scene (the ratio is ${raw.toFixed(3)}), and a plate is never brightened, so its gain is ${trim(gain, 3)} and its sky stays darker than the scene's: look at it`
      : clamped === "low"
        ? `${read}: the ratio is ${raw.toFixed(3)}, under the least a plate is dimmed to, so its gain is ${trim(gain, 3)} and its sky stays lighter than the scene's: look at it`
        : `${read}: the plate is multiplied by ${trim(gain, 3)} on all three channels, in linear light (the brightness of the scene's sky over the plate's)`;
  return { plate_y: Number(plateY.toFixed(4)), target_y: Number(targetY.toFixed(4)), raw: Number(raw.toFixed(4)), gain, clamped, words };
}

/**
 * A mask-in's options with "match to the scene" worked out against the set's light record. Returns
 * { ok, errors, options, match }.
 *
 * `raw` is the options as the render gave them (the stored row), `light` the set's light record or null, `sun` the
 * set plan's sun ({ elevation, azimuth, from }) or null. With options.match off, `options` is validateMaskInOptions'
 * own answer and `match` is null. With it on, every look number the render did not give is taken from the record:
 * finish.scene_gain_r, scene_gain_g, scene_gain_b, shadow, shadow_soft and contact; the sky target (sky_rgb as sky_r, sky_g, sky_b at the whole amount, and
 * sky_reach); and, only when the render names its relight passes, the relight's look. A number given on the render
 * wins; a number in neither is the tool's default. `match` says where each number came from. Match on and no
 * record: refused in words. The result's options check clean again (validateMaskInOptions), so the worker and the
 * report hold the numbers that ran. Pure.
 */
export function maskInMatched(raw, light, sun = null) {
  const checked = validateMaskInOptions(raw);
  if (!checked.ok || checked.options.match !== true) return { ok: checked.ok, errors: checked.errors, options: checked.options, match: null };
  if (light === undefined || light === null) {
    return { ok: false, errors: ["This render asks to match the scene (options.match) and the guide's set has no light record. Save one with set_light_save (the scene's sky colour, his shadow, the relight's look), or queue it without match."], options: checked.options, match: null };
  }
  const record = maskInLightOf(light);
  if (!record.ok) return { ok: false, errors: [`The set's light record does not read: ${record.errors.slice(0, 3).join("; ")}. Save it again with set_light_save.`], options: checked.options, match: null };
  const L = record.light;
  const given = isRecord(raw?.finish) ? raw.finish : {};
  const has = (o, k) => isRecord(o) && Object.hasOwn(o, k) && o[k] !== undefined && o[k] !== null;
  const finish = { ...checked.options.finish };
  const numbers = [];
  const missing = [];
  // The scene gain: given on the render, it is the render's. Not given, it is worked out for each plate from the
  // plate's own sky and the record's sky colour (maskInMatchGain) once the plate is read; the numbers written here
  // are then only what is used if the plate has no sky to read: the record's three gains, else 1.
  const gainKeys = ["scene_gain_r", "scene_gain_g", "scene_gain_b"];
  const gainGiven = gainKeys.some((key) => has(given, key));
  let gain;
  if (gainGiven) gain = { rule: "given", what: "the scene gain given on this render is used as given" };
  else if (L.sky_rgb !== undefined) {
    const fromRecord = gainKeys.some((key) => L[key] !== undefined);
    gain = {
      rule: "computed",
      target_rgb: [...L.sky_rgb],
      clamp: [MASK_IN_MATCH.gainLeast, MASK_IN_MATCH.gainMost],
      fallback: { rgb: gainKeys.map((key) => (L[key] !== undefined ? L[key] : finish[key])), from: fromRecord ? MASK_IN_FROM.record : MASK_IN_FROM.default },
      what: `worked out for this plate once its sky is read: one number on all three channels, the brightness of the scene's sky (the record's sky_rgb, as it should read in the finished frame) over the brightness of the plate's own sky after any sky shift, in linear light, kept between ${MASK_IN_MATCH.gainLeast} and ${MASK_IN_MATCH.gainMost} (a plate is never brightened). If the plate has no sky to read, ${fromRecord ? "the record's three gains are used" : "no gain is applied (the record gives none)"}`,
    };
  } else gain = { rule: "record", what: "the set's light record has no sky colour (sky_rgb) to work the gain out from: the record's three gains are used where it gives them, else none" };
  for (const key of MASK_IN_MATCH_FINISH) {
    if (has(given, key)) numbers.push({ name: key, value: finish[key], from: MASK_IN_FROM.given });
    else if (L[key] !== undefined) {
      finish[key] = L[key];
      numbers.push({ name: key, value: L[key], from: MASK_IN_FROM.record });
    } else {
      numbers.push({ name: key, value: finish[key], from: MASK_IN_FROM.default });
      if (key === "shadow" || key === "contact") missing.push(key);
    }
  }
  // the sky: a colour given on the render is applied as asked; the record's is applied by the rule (maskInMatchSky)
  let sky;
  const reachFrom = has(given, "sky_reach") ? MASK_IN_FROM.given : L.sky_reach !== undefined ? MASK_IN_FROM.record : MASK_IN_FROM.default;
  if (reachFrom === MASK_IN_FROM.record) finish.sky_reach = L.sky_reach;
  if (has(given, "sky_r")) {
    sky = { from: MASK_IN_FROM.given, target_rgb: maskInSkyOf(finish), rule: "a sky colour given on the render is applied as asked" };
    numbers.push({ name: "sky_rgb", value: maskInSkyOf(finish), from: MASK_IN_FROM.given });
  } else if (has(given, "sky_amount") && Number(given.sky_amount) === 0) {
    sky = { from: MASK_IN_FROM.given, target_rgb: null, rule: "sky_amount 0 was given on the render: the plate's sky is left as it is" };
    numbers.push({ name: "sky_rgb", value: null, from: MASK_IN_FROM.given });
  } else if (L.sky_rgb !== undefined) {
    [finish.sky_r, finish.sky_g, finish.sky_b] = L.sky_rgb;
    finish.sky_amount = 1;
    sky = {
      from: MASK_IN_FROM.record,
      target_rgb: [...L.sky_rgb],
      rule: `the plate's sky is brought to the scene's only when it is further than ${MASK_IN_MATCH.skyApart} from it (in the sky key's measure) and its own strength of colour is at least the key's reach; otherwise it is left as the plate has it`,
    };
    numbers.push({ name: "sky_rgb", value: [...L.sky_rgb], from: MASK_IN_FROM.record });
  } else {
    sky = { from: MASK_IN_FROM.default, target_rgb: null, rule: "the set's light record has no sky colour: the plate's sky is left as it is" };
    numbers.push({ name: "sky_rgb", value: null, from: MASK_IN_FROM.default });
    missing.push("sky_rgb");
  }
  numbers.push({ name: "sky_reach", value: finish.sky_reach, from: reachFrom });
  const options = { ...checked.options, finish };
  let relight;
  if (checked.options.relight) {
    const asked = checked.options.relight;
    const lit = { ...asked };
    for (const key of [...MASK_IN_RELIGHT_NUMBERS, ...MASK_IN_RELIGHT_COLOURS]) {
      const copy = (v) => (Array.isArray(v) ? [...v] : v);
      if (asked[key] !== undefined) numbers.push({ name: `relight.${key}`, value: copy(asked[key]), from: MASK_IN_FROM.given });
      else if (L[key] !== undefined) {
        lit[key] = copy(L[key]);
        numbers.push({ name: `relight.${key}`, value: copy(L[key]), from: MASK_IN_FROM.record });
      } else {
        lit[key] = copy(MASK_IN_RELIGHT_LOOK[key]);
        numbers.push({ name: `relight.${key}`, value: copy(MASK_IN_RELIGHT_LOOK[key]), from: MASK_IN_FROM.default });
        missing.push(`relight ${key}`);
      }
    }
    const ordered = {};
    for (const key of MASK_IN_RELIGHT_KEYS) if (lit[key] !== undefined) ordered[key] = lit[key];
    options.relight = ordered;
    relight = { run: true, what: "his take's light is brought to the scene's with the look worked out above" };
  } else {
    relight = { run: false, what: MASK_IN_MATCH_NO_PASSES };
  }
  const warnings = [];
  if (missing.length) {
    warnings.push(
      `The set's light record has no number for: ${missing.join(", ")}. For those the tool's defaults were used (no shadow and no contact shadow where the record gives none; the plate's sky left as it is where it gives no sky colour; the relight's own numbers, which were read off one plate and are no rule for this scene). Save them with set_light_save, or give them on the render.`,
    );
  }
  const match = {
    asked: true,
    numbers,
    sky,
    gain,
    relight,
    sun: isRecord(sun) && strict(sun.elevation) !== null && strict(sun.azimuth) !== null ? { elevation: sun.elevation, azimuth: sun.azimuth, from: typeof sun.from === "string" ? sun.from : "the guide's built set: its plan's sky.sun" } : null,
    record_note: typeof L.note === "string" ? L.note : null,
    warnings,
    not_measured: MASK_IN_MATCH_NOT_MEASURED,
  };
  const again = validateMaskInOptions(options);
  if (!again.ok) return { ok: false, errors: again.errors, options: checked.options, match: null };
  return { ok: true, errors: [], options: again.options, match };
}

/** An asset's id, as a mask-in names its plate: a uuid and nothing else. Pure. */
export function plateAssetIdOk(id) {
  return typeof id === "string" && UUID.test(id);
}

/**
 * Check a mask-in's options. Returns { ok, errors, options }. `options` is the whole of what a render is given:
 * { frame_map, finish, note } with every finish number filled in (the chain's where none was given), so a
 * stored row and a report say what was run and not what was left out; take_frame_map is there only when the job
 * gave it, matte_shapes only when the job gave at least one (maskInShapesOf), relight only when the job named its
 * passes (maskInRelightOf) and match only when it is true. An unknown field is refused. The note is counted in characters as the SQL door counts them
 * (char_length: code points), so a note the door stored is never refused here. Pure.
 */
/**
 * A plate object in front of him (options.occluder), only when a render asks: a grey matte video of the plate, white
 * where the plate's foreground object is (a coffee table in front of his chair), made by the take-matte job run on
 * the PLATE. After he is laid over the plate and his outline is finished, the finished plate is laid back over the
 * frame through that matte (dilated, then feathered), so the object is drawn in front of him. The matte is paired
 * with the plate by frame number and resized with it, exactly as the plate is. The proof is taken where the occluder
 * matte is 0: where the object covers him, the picture is the plate's.
 */
export const MASK_IN_OCCLUDER_KEYS = Object.freeze(["matte_asset_id", "feather", "dilate"]);
/** feather: the blur of the occluder's edge, a Gaussian sigma in pixels of the guide's frame; dilate: whole pixels it grows by first. */
export const MASK_IN_OCCLUDER_BOUNDS = Object.freeze({ feather: [0, 8], dilate: [0, 6] });
export const MASK_IN_OCCLUDER_DEFAULTS = Object.freeze({ feather: 1, dilate: 0 });
/** What the occluder is, in one line: every description says this. */
export const MASK_IN_OCCLUDER_LINE =
  "Only when a render asks (options.occluder): a grey matte of the PLATE, white where an object of the plate stands in front of him (made by the take-matte job run on the plate), paired with the plate by frame number and resized with it; after he is laid over the plate and his outline is finished, the finished plate is laid back over the frame through that matte (dilated, then feathered), so the object is drawn in front of him. Nothing of him is changed where the matte is 0, and the proof is taken there. A test until the owner judges it.";
/** The warning every report with an occluder carries. */
export const MASK_IN_OCCLUDER_WARNING =
  "An object of the plate was drawn in front of him through an occluder matte (options.occluder). That matte was made by a model (the take-matte job) from the plate, not from him: where it is wrong, the plate covers a part of him that should show, or he shows through the object. Its edge is a dilate and a feather, the same on every frame. It is a test until the owner judges it.";

/**
 * A mask-in's occluder (options.occluder), checked. Returns { errors, occluder }: null when none was given.
 * matte_asset_id is required; feather (1) and dilate (0) are filled in. Pure.
 */
export function maskInOccluderOf(raw) {
  const errors = [];
  if (raw === undefined || raw === null) return { errors, occluder: null };
  if (!isRecord(raw)) return { errors: ["options.occluder must be a record: matte_asset_id, and optionally feather and dilate"], occluder: null };
  for (const key of Object.keys(raw)) if (!MASK_IN_OCCLUDER_KEYS.includes(key)) errors.push(`options.occluder.${key} is not a field of an occluder. They are: ${MASK_IN_OCCLUDER_KEYS.join(", ")}`);
  const out = { ...MASK_IN_OCCLUDER_DEFAULTS };
  if (typeof raw.matte_asset_id !== "string" || !UUID.test(raw.matte_asset_id)) errors.push("options.occluder.matte_asset_id must be the id of a project asset: a grey matte video of the plate, white where the object in front of him is");
  else out.matte_asset_id = raw.matte_asset_id.toLowerCase();
  const [fLow, fHigh] = MASK_IN_OCCLUDER_BOUNDS.feather;
  if (raw.feather !== undefined && raw.feather !== null) {
    const n = strict(raw.feather);
    if (n === null || n < fLow || n > fHigh) errors.push(`options.occluder.feather must be a number from ${fLow} to ${fHigh}: the blur of the occluder's edge in pixels of the guide's frame`);
    else out.feather = n;
  }
  const [dLow, dHigh] = MASK_IN_OCCLUDER_BOUNDS.dilate;
  if (raw.dilate !== undefined && raw.dilate !== null) {
    if (!whole(raw.dilate, dLow, dHigh)) errors.push(`options.occluder.dilate must be a whole number of pixels from ${dLow} to ${dHigh}: how far the occluder's matte grows before it is feathered`);
    else out.dilate = raw.dilate;
  }
  return { errors, occluder: errors.length ? null : { matte_asset_id: out.matte_asset_id, feather: out.feather, dilate: out.dilate } };
}

/**
 * Whether an occluder matte can stand over its plate: it is paired with the plate by the plate's own frame numbers
 * and resized with the plate's own resize, so it has the plate's frame count and the plate's picture size. Takes
 * the two probes (readPlateProbe). Returns { ok } or { ok: false, error } with both numbers in words. Pure.
 */
export function maskInOccluderFits({ occluder, plate } = {}) {
  if (!isRecord(occluder) || !isRecord(plate)) return { ok: false, error: "the occluder matte or the plate could not be read." };
  if (occluder.frames !== plate.frames) {
    return { ok: false, error: `the occluder matte has ${occluder.frames} frames and the plate has ${plate.frames}. It is paired with the plate by frame number, so it must be made from this very plate: run the take-matte job on the plate asset and name that matte.` };
  }
  if (occluder.width !== plate.width || occluder.height !== plate.height) {
    return { ok: false, error: `the occluder matte is ${occluder.width} by ${occluder.height} and the plate is ${plate.width} by ${plate.height}. It is resized with the plate, so it must be the plate's own size: run the take-matte job on the plate asset and name that matte.` };
  }
  return { ok: true };
}

export function validateMaskInOptions(raw) {
  const errors = [];
  const fail = (words) => {
    if (errors.length < 30) errors.push(words);
  };
  const finish = { ...MASK_IN_FINISH };
  const done = (frameMap = null, note = null, takeMap = null, shapes = null, relight = null, match = false, occluder = null) => ({
    ok: errors.length === 0,
    errors,
    options: { frame_map: frameMap, ...(takeMap ? { take_frame_map: takeMap } : {}), finish, ...(shapes ? { matte_shapes: shapes } : {}), ...(relight ? { relight } : {}), ...(match ? { match: true } : {}), ...(occluder ? { occluder } : {}), ...(note ? { note } : {}) },
  });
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
  for (const key of Object.keys(raw)) if (!["frame_map", "take_frame_map", "finish", "matte_shapes", "relight", "match", "occluder", "note"].includes(key)) fail(`options.${key} is not an option of a mask-in. The options are: frame_map, take_frame_map, finish, matte_shapes, relight, match, occluder, note`);
  const occluded = maskInOccluderOf(raw.occluder);
  for (const words of occluded.errors) fail(words);
  const shaped = maskInShapesOf(raw.matte_shapes);
  for (const words of shaped.errors) fail(words);
  const lit = maskInRelightOf(raw.relight);
  for (const words of lit.errors) fail(words);
  let match = false;
  if (raw.match !== undefined && raw.match !== null) {
    if (typeof raw.match !== "boolean") fail("options.match must be true or false: whether every look number the render does not give is taken from the set's light record");
    else match = raw.match;
  }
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
  return done(frameMap, note, takeMap, shaped.shapes, lit.relight, match, occluded.occluder);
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
 * A relight pass held to his take, the way his matte is: the same count of frames and the same frame rate. A pass
 * of another length or another rate is another cut or another export of the take, and pairing it by frame number
 * would lay the light off him in silence. `what` is "normal" or "base colour"; `pass` and `take` are each
 * { frames, fps } as the files were probed. Returns { ok, frames, fps } or { ok: false, error } in words. Pure.
 */
export function maskInPassHeld({ what = "normal", pass, take } = {}) {
  const count = (v) => (Number.isInteger(v) && v >= 1 ? v : null);
  const rate = (v) => (strict(v) !== null && v >= 1 && v <= 1000 ? v : null);
  const [passFrames, takeFrames] = [count(pass?.frames), count(take?.frames)];
  const remedy = "Make the pass from this very take file, whole, add it to the project and queue the mask-in on it. Nothing was rendered.";
  if (passFrames === null || takeFrames === null || passFrames !== takeFrames) {
    return { ok: false, error: `the relight's ${what} pass has ${passFrames ?? "no countable"} frames and his take has ${takeFrames ?? "none that could be counted"}. A pass is paired to its take frame by frame, as his matte is, so the two must be the same cut. ${remedy}` };
  }
  const [passRate, takeRate] = [rate(pass?.fps), rate(take?.fps)];
  if ((passRate === null) !== (takeRate === null) || (passRate !== null && Math.abs(passRate - takeRate) > PLATE_FPS_TOLERANCE)) {
    const said = (v) => (v === null ? "gives no frame rate that reads" : `is ${trim(v)} frames a second`);
    return { ok: false, error: `the relight's ${what} pass ${said(passRate)} and his take ${said(takeRate)}. A pass made from this very take file has the take's frame rate: one at another rate is another export, and its frames are not the take's frames. ${remedy}` };
  }
  return { ok: true, frames: passFrames, fps: passRate };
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

/** What a report's his_pixels says of his take's light when a relight ran, and when it was asked for and did not. */
/** What a saturation other than 1 adds where the relight is said: it mixes his channels, so it is not left out. Pure. */
export function maskInSaturationWords(saturation) {
  const s = Number(saturation);
  return !Number.isFinite(s) || s === 1 ? "" : `, and his colour's strength was scaled by ${Number(s.toPrecision(10))} about each pixel's own brightness (saturation)`;
}
/** What a relight did to his take, in one sentence (mask_in_comp.py relit_line). Pure. */
export function maskInRelitLine(saturation = 1) {
  return `his own pixels were multiplied by a smooth light ratio measured from his take and the scene's sun, in linear light${maskInSaturationWords(saturation)}, before the card pass: nothing of him was generated and nothing was drawn. A test until the owner judges it`;
}
export const MASK_IN_RELIT_LINE = maskInRelitLine(1);
/** A relight that ran also scaled his colour's strength: a saturation other than 1 in its look. Pure. */
export function maskInRelitSaturated(relight) {
  return isRecord(relight) && relight.applied === true && isRecord(relight.look) && Number.isFinite(Number(relight.look.saturation)) && Number(relight.look.saturation) !== 1;
}
/** The numbers past which a relight's record warns (mask_in_relight.py FRAME_CHANGE_WARN, CLIPPED_WARN, CARD_ANGLE_WARN). */
export const MASK_IN_RELIGHT_WARN = Object.freeze({ frameChangePct: 3, clippedPct: 0.5, cardAngle: 5 });
/**
 * The things to know about a relight that ran, from its record's numbers alone (mask_in_relight.py relight_warnings
 * says the same sentences from the same numbers). Pure. Always the crop line; then, each only past its number: a
 * camera off his card's front, passes that flicker, highlights the relight clipped.
 */
export function maskInRelightWarnings(relight) {
  if (!isRecord(relight) || relight.applied !== true) return [];
  const lines = [];
  const crop = Array.isArray(relight.crop) ? relight.crop.map(Number) : [];
  if (crop.length === 4 && crop.every(Number.isFinite)) {
    const [x, y, w, h] = crop;
    lines.push(`The crop's size (${w} by ${h}) was taken from the pass's own picture: his take was relit from x ${x}, y ${y} to x ${x + w}, y ${y + h}. Passes made at another crop than crop_x and crop_y would lay the light off him, and this job cannot tell.`);
  }
  const camera = isRecord(relight.sun) && isRecord(relight.sun.camera) ? relight.sun.camera : {};
  if (Number(camera.card_angle) > MASK_IN_RELIGHT_WARN.cardAngle) {
    lines.push(`The sun was placed with a camera ${Number(camera.card_angle)} degrees off his card's front: it is that far wrong around him; pick a camera_frame where the camera faces him.`);
  }
  const frames = isRecord(relight.frames) ? relight.frames : {};
  if (Number(frames.largest_change_pct) > MASK_IN_RELIGHT_WARN.frameChangePct) {
    const pair = Array.isArray(frames.largest_change_take_frames) ? frames.largest_change_take_frames : [];
    lines.push(`The ratio's mean on him changes by ${Number(frames.largest_change_pct)}% between take frames ${pair[0] ?? "?"} and ${pair[1] ?? "?"}: the passes flicker, so his shading can boil. Watch it in motion.`);
  }
  const clipped = isRecord(relight.clipped) ? relight.clipped : {};
  if (Number(clipped.share_pct) > MASK_IN_RELIGHT_WARN.clippedPct) {
    lines.push(`${Number(clipped.share_pct)}% of his solid pixels reached full white after the relight and were not there before (${clipped.pixels} of ${clipped.solid_pixels}): his highlights are clipped. Lower face_level or ratio.`);
  }
  return lines;
}
export const MASK_IN_NOT_RELIT_LINE = "a relight was asked for and was not run: his head held too few usable pixels to read his room's light from. His take is laid with the light it was filmed in";
/** The plate's sky left as it is by a matched render, in one phrase: `left` is "within" or "pale" (maskInMatchSky). Pure. */
export function maskInSkyLeftLine(left) {
  return left === "pale"
    ? "the plate's sky is left as it is: it is not the scene's, and it is pale, so a shift would also move pale stone and white cloth"
    : `the plate's sky is left as it is: it is within ${MASK_IN_MATCH.skyApart} of the scene's`;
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
  const skyLeft = sky.asked && isRecord(report?.sky) && typeof report.sky.left === "string" ? report.sky.left : null;
  const skyLine = sky.asked ? [skyDone ? sky.line : skyLeft ? maskInSkyLeftLine(skyLeft) : sky.none] : [];
  // his take's light: said only when this render asked for a relight, and then whether it ran
  const relit = isRecord(report?.relight) && report.relight.asked === true ? report.relight : null;
  const contact = maskInContactWords(settings);
  // said only when the run carried it on at least one frame, as the order line is
  const carriedRun = isRecord(report?.shadow) && isRecord(report.shadow.base) && report.shadow.base.applied === true;
  const carried = maskInShadowBaseWords(settings);
  return {
    model: relit?.applied === true ? "no model runs in this job and nothing of him is generated; the relight read two passes a separate tool made from his take before the job" : "no model touches him and nothing of him is generated",
    ...(relit ? { light: relit.applied === true ? maskInRelitLine(isRecord(relit.look) ? relit.look.saturation : 1) : MASK_IN_NOT_RELIT_LINE } : {}),
    resampled_times: 1,
    resampled_by: "the card pass: his take is sized and positioned to follow the camera, once (card_resample)",
    matte: shapedLine(report, settings),
    plate:
      [...skyLine, maskInGainWords(settings).line, maskInShadowWords(settings).line, ...(carried.applied && carriedRun ? [carried.line] : []), ...(contact.applied ? [contact.line] : [])].join("; ") +
      (maskInGainOn(settings) || maskInShadowOn(settings) || contact.applied || skyDone ? `. ${maskInPlateEdge(relit?.applied === true)}` : ""),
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
  // what a plate step does to him, said for this job: with a relight on, the core of his matte holds the relit take
  const edgeWords = maskInPlateEdge(isRecord(report.relight) && report.relight.applied === true);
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
  const occluderSaid = isRecord(report.occluder) && report.occluder.applied === true ? report.occluder : null;
  if (occluderSaid) {
    const covered = isRecord(occluderSaid.covered) ? occluderSaid.covered : {};
    const at = (k) => (isRecord(covered[k]) ? `${Number(covered[k].pixels) || 0} on guide frame ${covered[k].frame ?? "?"}` : "?");
    lines.push(`An object of the plate was drawn in front of him (occluder matte asset ${occluderSaid.asset_id}, dilate ${Number(occluderSaid.dilate) || 0} px, feather ${trim(Number(occluderSaid.feather) || 0, 2)} px). Pixels of the solid core of his matte it covered: ${at("first")}, ${at("middle")}, ${at("last")}; at the most ${at("most")}. The proof is taken where it covers nothing. ${MASK_IN_OCCLUDER_WARNING}`);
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
          `The key touched ${share(at.first)} of the plate's pixels on the first frame, ${share(at.middle)} on the middle and ${share(at.last)} on the last (from ${share(touched.share_least)} to ${share(touched.share_most)} over the shot). ${edgeWords} ` +
          `Its limits: ${MASK_IN_SKY_LIMITS.map((l, i) => `(${i + 1}) ${l}`).join(" ")}`,
      );
      lines.push(...maskInSkyCautions(skySaid));
    } else if (words.asked && typeof skySaid.left === "string" && Array.isArray(skySaid.measured_lab) && Array.isArray(skySaid.target_lab)) {
      const rule = maskInMatchSky(skySaid.measured_lab.map(Number), skySaid.target_lab.map(Number), Number(skySaid.reach));
      lines.push(
        `Matched to the scene, the plate's sky was NOT shifted: ${rule.words}. The plate's own sky measured as ${maskInLabWords(skySaid.measured_lab)}, read once for the render from the smooth part of ${where} (${smooth} of the pixels looked at were smooth); the scene's sky (${words.colour}) is ${maskInLabWords(skySaid.target_lab)}. Nothing of the plate was changed for it.`,
      );
    } else if (words.asked) {
      lines.push(`A sky colour was asked for (${words.colour}) and the plate has no sky to read: only ${smooth} of the pixels looked at (${where}) are smooth, and ${trim(MASK_IN_SKY.least * 100, 1)}% is the least. Nothing of the plate was changed for it, and the job went on.`);
    }
  }
  const gainSaid = isRecord(report.scene_gain) && report.scene_gain.applied === true ? report.scene_gain : null;
  if (gainSaid) {
    const rgb = Array.isArray(gainSaid.rgb) ? gainSaid.rgb : [];
    const words = maskInGainWords({ scene_gain_r: rgb[0], scene_gain_g: rgb[1], scene_gain_b: rgb[2] });
    const withShadow = isRecord(report.shadow) && report.shadow.applied === true;
    lines.push(`The plate was brought to his white (${words.numbers}): each plate channel multiplied in linear light before ${withShadow ? "his shadow and before " : ""}he was laid over it. ${edgeWords} This is ${words.chain} It is a test until the owner judges it.`);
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
        `${caster && Number.isFinite(Number(caster.turn_degrees)) ? `His caster was turned ${trim(Math.abs(Number(caster.turn_degrees)), 1)} degrees at the top of his outline, about the upright line through the middle of the lowest band of his matte; the turn grows with height and his base is not turned. ` : ""}${edgeWords} ` +
        `Its limits: ${MASK_IN_SHADOW_LIMITS.map((l, i) => `(${i + 1}) ${l}`).join(" ")}`,
    );
  }
  const baseSaid = isRecord(report.shadow) && isRecord(report.shadow.base) && report.shadow.base.asked === true ? report.shadow.base : null;
  const baseLeft = baseSaid ? maskInShadowBaseLeft(baseSaid) : "";
  if (baseSaid && baseSaid.applied === true) {
    lines.push(
      `His shadow was carried up to his base (shadow_base ${trim(Number(baseSaid.share), 3)}), on ${Number(baseSaid.frames) || 0} of ${frames} frames: at the most ${baseSaid.rows_most ?? "?"} rows in one column (frame ${baseSaid.rows_most_frame ?? "?"}) and ${baseSaid.px_most ?? "?"} pixels of one frame. ` +
        `${baseLeft ? `${baseLeft} ` : ""}` +
        `${edgeWords} Its limits: ${MASK_IN_SHADOW_BASE_LIMITS.map((l, i) => `(${i + 1}) ${l}`).join(" ")}`,
    );
  } else if (baseSaid && typeof baseSaid.what === "string" && baseSaid.what) {
    lines.push(`${baseSaid.what.slice(0, 1).toUpperCase()}${baseSaid.what.slice(1)}${baseLeft ? ` ${baseLeft}` : ""}`);
  }
  const contactSaid = isRecord(report.contact) && report.contact.applied === true ? report.contact : null;
  if (contactSaid) {
    const reach = isRecord(contactSaid.reach_px) ? contactSaid.reach_px : {};
    lines.push(
      `A contact shadow was laid on the plate under him (contact ${trim(Number(contactSaid.strength), 3)}): a soft dark band directly under the lower outline of his matte, on ${Number(contactSaid.frames) || 0} of ${frames} frames, gone within ${reach.least ?? "?"} to ${reach.most ?? "?"} pixels of the outline (${trim(MASK_IN_CONTACT.reach * 100, 1)}% of his shown width). ${edgeWords} ` +
        `Its limits: ${MASK_IN_CONTACT_LIMITS.map((l, i) => `(${i + 1}) ${l}`).join(" ")}`,
    );
  }
  const relitSaid = isRecord(report.relight) && report.relight.asked === true ? report.relight : null;
  if (relitSaid && relitSaid.applied === true) {
    const ratio = isRecord(relitSaid.ratio) ? relitSaid.ratio : {};
    const sun = isRecord(relitSaid.sun) ? relitSaid.sun : {};
    const head = isRecord(relitSaid.head_box) ? relitSaid.head_box : {};
    const proof = isRecord(relitSaid.proof) ? relitSaid.proof : {};
    const shade = isRecord(relitSaid.self_shade) ? Number(relitSaid.self_shade.strength) : NaN;
    lines.push(
      `His take's light was brought to the scene's before the card pass: his own pixels were multiplied by a smooth light ratio measured from his take and the scene's sun${maskInSaturationWords(isRecord(relitSaid.look) ? relitSaid.look.saturation : 1)}. Nothing of him was generated and nothing was drawn. ` +
        `The sun comes ${typeof sun.words === "string" ? sun.words : "?"} as his take sees it (the set plan's sun at elevation ${trim(Number(sun.elevation), 2)} and azimuth ${trim(Number(sun.azimuth), 2)} degrees, through the guide's camera on guide frame ${relitSaid.camera_frame ?? "?"} and the middle of the passes' crop: computed, not typed). ` +
        `On his solid pixels the ratio runs from ${trim(Number(ratio.min), 3)} to ${trim(Number(ratio.max), 3)} (mean ${trim(Number(ratio.mean), 3)}); half of all neighbouring pixels differ by under ${trim(Number(ratio.step_median), 4)}, and the most it changes between two is ${trim(Number(ratio.largest_step), 3)}. ` +
        `His room's light was read once off his head (the box ${head.from === MASK_IN_FROM.given ? "given on this render" : "read off his matte: the top fifth of its height"}), and the white hold and the exposure were set once for the clip. ` +
        `His own shade ${shade > 0 ? `takes ${trim(shade, 3)} of the sun where his matte goes on toward the sun: an outline rule, not geometry` : "is off: he does not shade himself"}. ` +
        `Proof of the multiply: the relit take frames read back from disk are the computed ones (${proof.written_levels ?? "?"} of 255 levels) and his take times the ratio on his solid pixels (within ${proof.multiply_levels ?? "?"} of 255, rounding), on ${Number(proof.pixels) || 0} pixels of ${Number(proof.take_frames) || 0} take frames; the mask-in's own proof then holds the composite to that relit take. ` +
        `Its limits: ${MASK_IN_RELIGHT_LIMITS.map((l, i) => `(${i + 1}) ${l}`).join(" ")}`,
    );
    const beyond = isRecord(relitSaid.outside_crop) ? relitSaid.outside_crop : {};
    if (Number(beyond.most_px) > 0) lines.push(`Part of him lies outside the passes' crop and keeps the take's light: up to ${beyond.most_px} pixels of his matte on take frame ${beyond.most_take_frame ?? "?"} (${Number(beyond.take_frames) || 0} take frames in all). Make the passes from a crop that holds all of him.`);
    for (const line of maskInRelightWarnings(relitSaid)) lines.push(line);
  } else if (relitSaid) {
    lines.push(`A relight was asked for and was NOT run: ${typeof relitSaid.why === "string" ? relitSaid.why : "his head held too few usable pixels to read his room's light from."} His take is laid with the light it was filmed in, and the job went on. Give a head box that lies on his head (options.relight.head_box, in pixels of his take's picture), or check the passes are of this take.`);
  }
  const matchSaid = isRecord(report.match) && report.match.asked === true ? report.match : null;
  if (matchSaid) {
    const numbers = Array.isArray(matchSaid.numbers) ? matchSaid.numbers.filter(isRecord) : [];
    const shown = (v) => (Array.isArray(v) ? `(${v.map((x) => trim(Number(x), 3)).join(", ")})` : v === null || v === undefined ? "none" : `${trim(Number(v), 3)}`);
    const by = (from) => numbers.filter((n) => n.from === from).map((n) => `${n.name} ${shown(n.value)}`);
    const parts = [
      [MASK_IN_FROM.record, "from the set's light record"],
      [MASK_IN_FROM.given, "given on this render"],
      [MASK_IN_FROM.plate, "measured on the plate"],
      [MASK_IN_FROM.computed, "computed from the plate's sky and the scene's"],
      [MASK_IN_FROM.default, "the tool's defaults"],
    ]
      .map(([from, words]) => [words, by(from)])
      .filter(([, list]) => list.length)
      .map(([words, list]) => `${words}: ${list.join(", ")}`);
    const sun = isRecord(matchSaid.sun) ? matchSaid.sun : null;
    const relight = isRecord(matchSaid.relight) ? matchSaid.relight : {};
    lines.push(
      `This render was matched to the scene. ${parts.map((p) => `${p[0].toUpperCase()}${p.slice(1)}.`).join(" ")} ` +
        `${sun ? `The scene's sun is at elevation ${trim(Number(sun.elevation), 2)} and azimuth ${trim(Number(sun.azimuth), 2)} degrees (${typeof sun.from === "string" ? sun.from : "the guide's built set"})${typeof sun.words === "string" ? `: ${sun.words} as his take sees it` : ""}. ` : ""}` +
        `${relight.run === false ? `${MASK_IN_MATCH_NO_PASSES[0].toUpperCase()}${MASK_IN_MATCH_NO_PASSES.slice(1)}. ` : ""}${MASK_IN_MATCH_NOT_MEASURED} It is a test until the owner judges it.`,
    );
    for (const words of Array.isArray(matchSaid.warnings) ? matchSaid.warnings : []) if (typeof words === "string" && words) lines.push(words);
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
