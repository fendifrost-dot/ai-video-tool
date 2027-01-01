// A mask-in, from the MCP side. $0. The Mac Studio worker renders it; no model touches him and nothing of him is
// generated.
// A mask-in is his real take, on the one flat take card of a saved shot guide, laid over a plate (a video asset of
// the project) frame by frame, through the guide's own camera. His take is sized and positioned to follow the
// camera, which resamples it once. It is one flat
// view of the take: it reads only while the camera stays near the card's front, and it is not a 3D figure.
// queue_mask_in checks the options and calls the owner's door (SQL queue_mask_in): a guide id, a plate's asset id
// and options; no path, no command. mask_in_get reads what is stored and what a render reported. No tool here
// changes a take, a plate, a shot's selection, a cut or the song.
import { GUIDE_LIMITS } from "../_shared/shotGuide.ts";
import {
  MASK_IN_BOUNDS,
  MASK_IN_CARD_LINE,
  MASK_IN_CONTACT,
  MASK_IN_CONTACT_LIMITS,
  MASK_IN_FINISH,
  MASK_IN_LIGHT_KEYS,
  MASK_IN_MATCH,
  MASK_IN_MATCH_LINE,
  MASK_IN_MATCH_NOT_MEASURED,
  MASK_IN_MATCH_NO_PASSES,
  MASK_IN_RELIGHT_BOUNDS,
  MASK_IN_RELIGHT_LIMITS,
  MASK_IN_RELIGHT_LINE,
  MASK_IN_OCCLUDER_BOUNDS,
  MASK_IN_OCCLUDER_DEFAULTS,
  MASK_IN_OCCLUDER_LINE,
  MASK_IN_RELIGHT_LOOK,
  MASK_IN_PLATE_EDGE,
  MASK_IN_SHADOW_BASE_GIVEN,
  MASK_IN_SHADOW_BASE_LIMITS,
  MASK_IN_SHADOW_BASE_NOT_HIM,
  MASK_IN_SHADOW_BASE_WIDTH,
  MASK_IN_SHADOW_LIMITS,
  MASK_IN_SHAPES,
  MASK_IN_SHAPES_NOT_TRACKED,
  MASK_IN_SHAPES_RULE,
  MASK_IN_SKY,
  MASK_IN_SKY_LIMITS,
  MASK_IN_FPS,
  MASK_IN_HIS_PIXELS_LINE,
  MASK_IN_LIMITS,
  PLATE_FILTER,
  PLATE_FRAME_MAPS,
  UNTAGGED_BT709_HEIGHT,
  maskInCardOf,
  maskInProofLine,
  maskInVerdict,
  validateMaskInOptions,
} from "../_shared/maskIn.ts";
import { MASK_IN_LIMIT, PLATE_TYPES } from "../_shared/maskInJob.ts";
import { blenderWorkerIdOf } from "../_shared/blenderTarget.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_MAX = 20;
const ERRORS_SHOWN = 12;
const MATTE_KEYS = ["matte_floor", "matte_ceiling"];
const PLATE_KEYS = ["scene_gain_r", "scene_gain_g", "scene_gain_b", "shadow", "shadow_soft"];
const SKY_KEYS = ["sky_r", "sky_g", "sky_b", "sky_amount", "sky_reach"];
const finishWord = ([key, value]: [string, number]) => `${key} ${value} (${(MASK_IN_BOUNDS as Record<string, readonly number[]>)[key].join(" to ")})`;
const FINISH_WORDS = Object.entries(MASK_IN_FINISH)
  .filter(([key]) => !MATTE_KEYS.includes(key) && !PLATE_KEYS.includes(key) && !SKY_KEYS.includes(key) && key !== "contact" && key !== "shadow_base")
  .map(finishWord)
  .join(", ");
/** The two numbers that firm the soft edge of his matte, said for what they are: the whole outline, never one place. */
const MATTE_WORDS =
  `Two more numbers of the finish firm the soft edge of his matte, ONLY when asked: ${Object.entries(MASK_IN_FINISH).filter(([key]) => MATTE_KEYS.includes(key)).map(finishWord).join(" and ")}. ` +
  "Left at 0 and 1 the matte is used as it came. With either moved, the card pass's alpha is remapped, alpha' = clamp((alpha - floor) / (ceiling - floor), 0, 1), on his WHOLE outline and on every frame by itself, before he is laid over the plate: " +
  "matte values at or under the floor become clear and values at or over the ceiling become solid. It is a broad refine of the matte's soft edge, for a take shown larger than its own size, where a soft edge a few take pixels wide spreads over an ear or an earring. " +
  "It is NOT a touch-up of one place, it does nothing across time, and it does not repair a matte that is wrong in shape. A floor over 0 clears the faintest part of his edge, which is what a choke does to that part, and when the two numbers' half-way point is over 0.5 his whole outline moves inward, which is what a choke does. The proof's core is then cut from the firmed matte (it holds the whole deep core of the matte as it came). " +
  "A firmed matte can bring out a fringe of the room he was filmed in along his outline (collar, shoulder): the head still at the closest frame is the check. The report says it was firmed, what it did at his head and which way his outline moved. A result made with it is a TEST until the owner judges it.";

const plateWord = (key: string) => finishWord([key, (MASK_IN_FINISH as Record<string, number>)[key]]);
/** The five numbers that change the PLATE, never him, said for what they are and what they are not. */
const PLATE_WORDS =
  `Five more numbers of the finish change the PLATE, and each ONLY when asked. The scene to his white: ${["scene_gain_r", "scene_gain_g", "scene_gain_b"].map(plateWord).join(", ")}. ` +
  "Left at 1 the plate is laid as it was decoded. Moved, each plate channel is multiplied by its gain in linear light (sRGB to linear, times the gain, back), before his shadow when one is asked and before he is laid over it: the chain's step 1 of the finish moved onto the plate, because here the plate is the scene. " +
  "The chain's own numbers (0.701, 0.724, 0.679) were read off the Blender terrace plate, not off a generated plate: no number is a rule. " +
  `His shadow: ${plateWord("shadow")} is the share of the sun's light his shadow takes off the plate at its darkest (0.72 was the look on the earlier c16 shot, shadow at 0.28 of lit; it is that shot's number, not a rule), and ${plateWord("shadow_soft")} is the sun's width in degrees. ` +
  "Left at 0 no shadow is laid and no extra pass runs. Over 0, the worker renders one more Blender pass (EEVEE, 32 samples, 4 shadow rays, not blurred) through the guide's camera on ONE flat ground plane at the height of his contact (the bottom of the lowest solid row of his matte on his card, the median over the shot), lit by the sun of the set's plan (sky.sun; a plan with no sun stops the job in words), with his take's matte as the caster's shape, the take frame the card shows on each guide frame. The guide's set and its stand-ins are not built in that pass: only the sun, the plane and his caster, so his shadow starts at his base with no lines or holes from the set's slabs, steps or blocks. " +
  "The caster is his front outline turned to face the sun: an approximation of his shape from the sun's side, not his true side outline. Of the two ways square to the sun it takes the one nearer his card's own heading, so it turns at most 90 degrees and his left stays his left; the turn grows with height about the upright line through the middle of the lowest band of his matte (the median over the shot) and his base is not turned, so his shadow starts at his base along its width. " +
  "The pass gives a factor (lit with him over lit without him), and the plate is multiplied in linear light by 1 - shadow x (1 - factor). Nothing else of that pass reaches the clip. " +
  `Its limits: ${MASK_IN_SHADOW_LIMITS.map((l: string, i: number) => `(${i + 1}) ${l}`).join(" ")} ` +
  `What these numbers do to him: ${MASK_IN_PLATE_EDGE} ` +
  "The report says the numbers, the sun used and where it was read, the ground plane's height and how it was found, the caster's turn and pivot, on how many frames the shadow is in the picture and its pixel count on the first, middle and last frame, and the pass's seconds. The proof is unchanged and taken with these on. A result made with any of them is a TEST until the owner judges it.";

const skyBound = (key: string) => (MASK_IN_BOUNDS as Record<string, readonly number[]>)[key].join(" to ");
const SKY = MASK_IN_SKY as { top: number; least: number; inner: number; lightness: number; blur: number; frames: number };
/** The five numbers that bring the PLATE's sky toward a given colour, said for what they do and what they do not. */
const SKY_WORDS =
  `Five further numbers of the finish also change the PLATE and never his take, ONLY when asked: they bring the plate's sky toward a colour you give, to match one plate's sky to another shot's. sky_r, sky_g and sky_b (each ${skyBound("sky_r")}) are that colour in sRGB: give all three, or none. ` +
  `sky_amount (${skyBound("sky_amount")}) is how much of the shift is applied: with a colour given and no amount it is 1, and at 0 the sky is left as it is. sky_reach ${(MASK_IN_FINISH as Record<string, number>).sky_reach} (${skyBound("sky_reach")}) is how far from the plate's own sky colour the shift reaches, as a colour distance (CIE Lab): a wider reach takes in more of the plate. ` +
  `What it does: once for the render the worker measures the plate's own sky colour, the middle colour of the smooth part of the top ${SKY.top * 100}% of the plate on up to ${SKY.frames} plate frames (the first, the middle and the last among them). Then on every plate frame each pixel is weighed by how near its colour is to that measured colour (wholly within ${SKY.inner} of the reach, falling smoothly to nothing at the reach, a difference in lightness counting ${SKY.lightness}; the weight is blurred about ${SKY.blur} px at 1080 wide) and moved, in CIE Lab, by weight x amount x (the colour asked - the measured sky colour). ` +
  "The same measured colour and the same target are used on every frame, and the weight is a rule on colour: it is not an outline found frame by frame. The key does have an edge, in colour: where the plate's colour passes out of the reach the shift stops, and a band can show there. It runs before the scene gain, before his shadow and before he is laid over the plate, and it reads nothing of him: with a scene gain on, the finished sky is the colour asked times the gain, not the colour asked. " +
  `If under ${SKY.least * 100}% of the pixels looked at are smooth, the plate has no sky to read: nothing of the plate is changed for it, the job goes on, and the report says so. ` +
  `Its limits: ${MASK_IN_SKY_LIMITS.map((l: string, i: number) => `(${i + 1}) ${l}`).join(" ")} ` +
  `What these numbers do to him: ${MASK_IN_PLATE_EDGE} ` +
  "The report says whether the sky was shifted, the plate's own sky colour as measured, the target, the reach and the amount, and the share of the plate's pixels the shift touched on every frame. It warns, without stopping the job, when the shift is large beside the key's falloff (a band can show where the sky grades out of the reach) and when the plate's own sky is pale (stone, white cloth and cloud of about its lightness are then within the reach). The proof is unchanged and taken with these on. A result made with them is a TEST until the owner judges it.";

const CONTACT = MASK_IN_CONTACT as { low: number; reach: number; least: number };
/** The contact shadow: one more number that changes the PLATE, never him, said for what it is and is not. */
const CONTACT_WORDS =
  `One more number of the finish changes the PLATE and never his take, ONLY when asked: contact ${(MASK_IN_FINISH as Record<string, number>).contact} (${skyBound("contact")}) lays a soft dark band on the plate directly under the lower outline of his matte, so he does not float. Left at 0 nothing is laid. ` +
  `In each column of the picture it takes the lowest pixel of his matte, where that pixel lies in the lowest ${CONTACT.low * 100}% of his matte's height, so it follows a slanted edge; the band is strongest at that outline and gone within ${CONTACT.reach * 100}% of his shown width below it (at least ${CONTACT.least} px), and the plate is multiplied there, in linear light, by 1 - contact x band. It is laid where his shadow is laid in the order (after the sky shift and the scene gain, before he is laid over the plate) and it works with shadow at 0. ` +
  `Its limits: ${MASK_IN_CONTACT_LIMITS.map((l: string, i: number) => `(${i + 1}) ${l}`).join(" ")} The report says where it was laid and on how many frames.`;

/** His shadow carried up to his base: one more number, on his shadow's factor, said for what it is and is not. */
const SHADOW_BASE_WORDS =
  `One more number of the finish carries his shadow up to his base, ONLY when asked and only with a shadow: shadow_base ${(MASK_IN_FINISH as Record<string, number>).shadow_base} (${skyBound("shadow_base")}). The shadow pass lays his shadow on one flat plane at the lowest row of his matte, so where his base is not level in his take (a wide seat seen in perspective, one end of it higher in the picture than the other) lit floor shows between part of his base and his shadow. ` +
  `Over 0, in each column of his base where his shadow starts under it, the floor between the two is given ${MASK_IN_SHADOW_BASE_GIVEN}, and the first rows of his shadow lighter than that are darkened to it too. The number is the most rows it is carried, as a share of his shown width on that frame (${MASK_IN_SHADOW_BASE_WIDTH}, so the most rows move with his arms: size the number for the frame on which his matte is least wide): give it the height of the lit strip to close and no more, since it is also how far under a hand or a hem near the floor the same is done. ` +
  "With the sun behind him the strip is taller than his base's own rise (on a synthetic base whose one end stood 0.07 of its width above its lowest row, 0.1 closed it and 0.07 left that end lit). " +
  `It changes his shadow's factor before the plate is multiplied by it, and only under the lowest pixel of his matte in a column: ${MASK_IN_SHADOW_BASE_NOT_HIM}, and nothing above his base, so light between an arm and his body stays. In the written picture the plate is darker there, so his soft edge and, with the light wrap on, the band inside his outline that mixes in the plate show the darker plate, as with his shadow itself; the core of his matte (the proof) holds the card pass's pixels. Where his shadow already meets his base, or does not start under it within that many rows, nothing is changed. ` +
  "Left at 0 the factor is used as the pass wrote it. It is not part of the set's light record: it belongs to his take, not to the scene's light. " +
  `Its limits: ${MASK_IN_SHADOW_BASE_LIMITS.map((l: string, i: number) => `(${i + 1}) ${l}`).join(" ")} The report (shadow.base) says on how many frames it was carried, the most rows in one column and the most pixels on one frame, on how many frames his shadow starts further under part of his base than the number allows (beyond), on how many frames part of his lower outline ends higher above his lowest row than the number allows with his shadow under it, and so was not taken for his base (higher), and the frames on which nothing was carried between frames on which it was (gaps); each of the three is a warning.`;

const RL = MASK_IN_RELIGHT_BOUNDS as unknown as Record<string, readonly number[]>;
const LOOK = MASK_IN_RELIGHT_LOOK as unknown as Record<string, number | readonly number[]>;
/** The occluder, said for what it is: a model's matte of the plate, laid as the plate over him, a test. */
const OCCLUDER_WORDS =
  `options.occluder: { matte_asset_id, feather (${MASK_IN_OCCLUDER_BOUNDS.feather[0]} to ${MASK_IN_OCCLUDER_BOUNDS.feather[1]} px, default ${MASK_IN_OCCLUDER_DEFAULTS.feather}), dilate (${MASK_IN_OCCLUDER_BOUNDS.dilate[0]} to ${MASK_IN_OCCLUDER_BOUNDS.dilate[1]} whole px, default ${MASK_IN_OCCLUDER_DEFAULTS.dilate}) }. ${MASK_IN_OCCLUDER_LINE} ` +
  "Make the matte by running the take-matte job on the PLATE asset with a prompt naming the object (\"coffee table\"); it must have the plate's frame count and size, or the job stops in words with both numbers. The report says the occluder's asset and how many pixels of the plain core of his matte it covered on every frame (first, middle, last and the most), and warns that it is a model's matte of the plate.";

/** The relight, said for what it is: his own pixels multiplied by a smooth ratio, nothing generated, nothing drawn. */
const RELIGHT_WORDS =
  `options.relight. ${MASK_IN_RELIGHT_LINE} ` +
  `Give: normal_asset_id and base_colour_asset_id (two video assets of this project: the normal pass and the base colour pass of his take, as mp4, x264 4:4:4, BT.709, limited range, at the crop's own size, one picture for each frame of his take; named by id, never by path), crop_x and crop_y (where that crop's top left corner sits in his take's picture, in pixels) and take_focal_px (his take's lens in pixels of his take: focal length x picture width / sensor width). ` +
  `Optional: camera_frame (the guide frame whose camera stands for the take's camera; 1), self_shade (${RL.self_shade.join(" to ")}; 1: how much of the sun a pixel of him loses when his own matte goes on toward the sun; 0 is off), head_box ([x0, y0, x1, y1] in pixels of his take; read off his matte when left out), and the look: ` +
  `ratio ${LOOK.ratio} (${RL.ratio.join(" to ")}; sunlit ground over sky-lit ground), face_level ${LOOK.face_level} (${RL.face_level.join(" to ")}), saturation ${LOOK.saturation} (${RL.saturation.join(" to ")}), bounce ${LOOK.bounce} (${RL.bounce.join(" to ")}), rim ${LOOK.rim} (${RL.rim.join(" to ")}), rim_px ${LOOK.rim_px} (${RL.rim_px.join(" to ")}), and sky_colour, sun_colour, bounce_colour (each red, green, blue, ${RL.colour.join(" to ")}). Those look numbers were read off one plate and are no rule. ` +
  "The sun's direction is never given: the worker works it out from the sun of the guide's set plan (a plan with no sun stops the job in words) and the guide's camera on camera_frame, and the report says it as numbers and in words (how high, which side of the frame, in front of or behind him). His room's light is measured from his take once for the clip, and the white hold and the exposure are set once for the clip. It runs after matte shapes and before the card pass, only inside the passes' crop, and the crop's size is the passes' own picture size. A pass whose frame count or frame rate is not his take's stops the job in words. " +
  "The report gives the ratio's mean on him for every take frame and its largest change from one frame to the next, and warns when that is over 3% (the passes flicker, so his shading can boil), when the relight brought over 0.5% of his solid pixels to full white, and when the camera on camera_frame stands more than 5 degrees off his card's front (the sun is then that far wrong around him). A saturation other than 1 scales his colour's strength as well, and the report says so. " +
  `Its limits: ${MASK_IN_RELIGHT_LIMITS.map((l: string, i: number) => `(${i + 1}) ${l}`).join(" ")} ` +
  "The proof still holds the written frames to the card pass's on the deep core of his matte; with a relight on, the card pass shows his RELIT take, and the report gives the ratio's range and where it was largest, his room's light as fitted, and a check that each written frame is his take times the ratio. If too few pixels of his head can be read, he is laid unlit and the report says so.";

/** Match to the scene: every look number the render does not give, from the set's light record. */
const MATCH_WORDS =
  `options.match (true or false; off unless asked). ${MASK_IN_MATCH_LINE} The record is the guide's built set's (set_light_get, set_light_save; fields ${(MASK_IN_LIGHT_KEYS as readonly string[]).join(", ")}), and a match on a set with no record is refused in words. So with a record saved, a shot needs only: guide_id, plate_asset_id and options { match: true }, plus options.relight with its two passes when his take is not yet lit for the scene (with no passes, ${MASK_IN_MATCH_NO_PASSES}). ` +
  `The sky: a sky colour given on the render (sky_r, sky_g, sky_b) is applied as asked. The record's sky colour is applied only when the plate's measured sky is further than ${(MASK_IN_MATCH as { skyApart: number }).skyApart} from it (in the sky key's measure) and the measured sky's strength of colour is at least the reach; otherwise the plate's sky is left as it is and the report says why. The sky numbers come as a set: with no sky colour on the render the sky is taken from the record whole, and a sky_amount on the render other than 0 is then not used (0 leaves the sky as it is; a sky_reach on the render is kept). ` +
  `The scene gain: given on the render (scene_gain_r, scene_gain_g, scene_gain_b), it is used as given. Not given, it is one number worked out for this plate after any sky shift, and the report's match.gain says the plate's measured sky, the record's sky, the ratio before the limits and the number used; a plate already darker than the scene is not brightened and the report says so. A plate with no sky to read uses the record's three gains, or none when the record has none, and the report says which. The three gains come as a set too: one of them given on the render counts as the gain given, nothing is worked out from the plate, and the other two come from the record (or 1). ` +
  `The report's match record lists each number, its value and where it came from (given on this render, the set's light record, measured on the plate, computed from the plate's sky and the scene's, the tool's default), the sun in words, and warnings in plain words; no warning stops the job. ${MASK_IN_MATCH_NOT_MEASURED}`;

/** Hand-given shapes on his matte, said for what they are: fixed polygons, not tracked, his colour pixels untouched. */
const SHAPES_WORDS =
  `options.matte_shapes, ONLY when given: up to ${MASK_IN_SHAPES.most} shapes that change his take's MATTE, never its colour pixels. Each is { op: "cut" | "add", polygon: ${MASK_IN_SHAPES.pointsLeast} to ${MASK_IN_SHAPES.pointsMost} points [x, y] in pixels of his take's own picture (x right, y down; points may lie outside the picture, by at most one picture's size), feather: 0 to ${MASK_IN_SHAPES.featherMost} px (${MASK_IN_SHAPES.featherDefault} when left out), frames: [first, last] in guide frames counted from 1 (the whole shot when left out) }. ` +
  `The rule: ${MASK_IN_SHAPES_RULE}. So every step after it, the card pass, the outline finish, the proof's core, the stills and the shadow pass (its caster and his contact row), reads the one matte the shapes leave. A take frame the guide holds over several guide frames (the take's last frame, when the take is shorter than the guide) is one picture: a shape on any of those guide frames is on all of them, and the report says where else it shows. ` +
  `${MASK_IN_SHAPES_NOT_TRACKED.charAt(0).toUpperCase()}${MASK_IN_SHAPES_NOT_TRACKED.slice(1)}. A cut can take away part of him as well as part of the room, and an add can bring part of the room in: look at the stills. ` +
  "The report says, for each shape, its op, points, feather and frames and how many matte pixels were over alpha 0.5 before and after it on the first, middle and last frame it covers, and the most pixels it changed on any frame; a shape that changes no pixel is a warning, not a refusal. The proof is unchanged and taken on the matte the shapes leave. A result made with shapes is a TEST until the owner judges it. Shapes are typed here as numbers: drawing them in the app is not built yet.";

export const MASK_IN_TOOLS = [
  {
    name: "queue_mask_in",
    description:
      `Queue a mask-in, as a job for the owner's Studio worker: his real take, on a saved shot guide's one flat take card, laid over a plate frame by frame through that guide's camera. $0, no generation, no paid call. ${MASK_IN_HIS_PIXELS_LINE} ${MASK_IN_CARD_LINE} The guide (shot_guide_save) must have exactly one take_card person: that card's take and matte are what is laid, and the guide's keyed camera is the camera. A mask-in draws no set: when the guide leaves objects of its set out of its own render (set.leave_out), a mask-in does not read that list. The plate is a video asset of the guide's project, named by id (plate_asset_id): the clip that was generated from this guide's own move. The worker renders the card alone through the guide's camera on a transparent frame at the guide's size, brings the plate to the guide's size and count of frames, and lays the card over it with the matte as it came (its soft edge firmed only when options.finish asks: see matte_floor and matte_ceiling below). The plate is paired to the guide BY FRAME NUMBER, never by clock: plate frame n on guide frame n. A plate of another size is resized once with ffmpeg's ${PLATE_FILTER} scaler (no model, no upscaler); a plate of another shape is refused; a plate shorter than the guide is refused in words (it is never held, looped or stretched); a plate longer than the guide gives its first frames and the report says how many are unused; a plate that is not ${MASK_IN_FPS} frames a second is refused unless options.frame_map says how to pair it (${PLATE_FRAME_MAPS.map((m) => `"${m}"`).join(" or ")}: "index" is plate frame n on guide frame n, so the plate changes speed; "nearest" is the plate frame nearest each guide frame's time, so plate frames are dropped or repeated). His take is paired to the guide by frame number too (the card's take_frame): a take that is not ${MASK_IN_FPS} frames a second stops the job in words, unless options.take_frame_map is "index" (take frame n on guide frame n, so his take changes speed; the report says by how much). A take or a plate whose file names no colour matrix is decoded as BT.709 when it is ${UNTAGGED_BT709_HEIGHT} pixels high or more (the way a browser reads it), and the report and a warning say so. What was done is in the report as numbers and as sentences. Then the outline finish: options.finish, every number optional, the Meditate chain's numbers when left out: ${FINISH_WORDS}; 0 switches a step off, and none is a rule. ${MATTE_WORDS} ${PLATE_WORDS} ${SKY_WORDS} ${CONTACT_WORDS} ${SHADOW_BASE_WORDS} ${SHAPES_WORDS} ${RELIGHT_WORDS} ${MATCH_WORDS} ${OCCLUDER_WORDS} edge_colour is a length on him in pixels of his take; edge_tween is recorded and NOT applied (a card shows a new take frame on every guide frame, and nothing across time is done to the matte); the grain is laid once, last. No median, hold, freeze or re-key of the matte, and nothing done to it at all unless matte_floor or matte_ceiling is moved or matte_shapes are given. His take is not relit or graded to the plate by this job unless options.relight asks (then his own pixels are multiplied by a smooth light ratio; nothing of him is generated). THE PROOF, and exactly what it is: the pre-grain frames as written, read back from disk, must equal the card pass's frames to the level (0 of 255 apart) on the deep core of his matte (alpha 1, eroded past the reach of the outline finish; the erosion used is in the report); a render that does not hold that is not filed. It does not cover the card pass itself (which resamples his take once), the band at his outline the finish changes (the report gives the levels, the count of pixels and the depth in pixels, and warns when it is not 0), or the grain and the one encode that follow. The job files a clip, a copy with the song under it at the shot's song time when the project has a song, five stills (first, middle, last; his head at the frame where his face is widest, cut from the frame and not resized: the outline check; and that same crop with every pixel the outline step touched marked, a check picture), and a report. All are filed on the guide's shot as reference: a draft, not selected, not judged, not the final picture. What it cannot do: ${MASK_IN_LIMIT}; it is not a 3D figure, and the report lists the frames seen from more than ${GUIDE_LIMITS.cardWarnDegrees} degrees off the card's front and gives his face's width in pixels on every frame. Nothing of the set is drawn in front of him, unless options.occluder names a matte of the plate: then that object of the plate is. The guide's other people are not drawn. The mask-in is tied to the guide's revision as it is now: a guide saved again before the worker claims the job stops the job, in words. The same guide revision, plate and options already queued or rendering returns that job. Read the result with mask_in_get, the job with avt_job_status (job_id).`,
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        guide_id: { type: "string", description: "The shot guide whose camera and take card are used, from shot_guide_save or shot_guide_get. It need not have been rendered." },
        plate_asset_id: { type: "string", description: "The plate: a video asset of this project (avt_asset_list). It is read, never changed." },
        options: {
          type: "object",
          description: `Optional. { frame_map: ${PLATE_FRAME_MAPS.map((m) => `"${m}"`).join(" | ")} (only for a plate that is not ${MASK_IN_FPS} fps), take_frame_map: "index" (only for a take that is not ${MASK_IN_FPS} fps), finish: { ${Object.keys(MASK_IN_FINISH).join(", ")} }, matte_shapes: [{ op: "cut" | "add", polygon: [[x, y], ...], feather, frames: [first, last] }] (at most ${MASK_IN_SHAPES.most}; not tracked), relight: { normal_asset_id, base_colour_asset_id, crop_x, crop_y, take_focal_px, and optionally camera_frame, self_shade, head_box, ratio, face_level, saturation, bounce, rim, rim_px, sky_colour, sun_colour, bounce_colour }, match: true | false (take what is not given from the set's light record), occluder: { matte_asset_id, feather, dilate } (a grey matte video of the PLATE made by the take-matte job, white where an object of the plate stands in front of him; drawn over him; a test), note: text up to ${MASK_IN_LIMITS.noteChars} characters }. An unknown field is refused.`,
        },
        target_worker_id: { type: "string", description: "Optional. Pin the mask-in to this worker id (AVT_WORKER_ID), for example gcp-l4-blender. Left out, the set or project default is used when one is set." },
      },
      required: ["project_id", "guide_id", "plate_asset_id"],
    },
  },
  {
    name: "mask_in_get",
    description:
      `Read the project's mask-ins (his real take on a guide's flat take card, laid over a plate through the guide's camera), newest first (at most ${LIST_MAX}), one of them with mask_in_id, or a guide's with guide_id. For each: its guide and the guide revision it was queued for, its plate, the options as run, its status (queued, rendering, complete, failed), and what the render reported in plain words: THE PROOF (the most the written pre-grain frames, read back from disk, differ from the card pass's frames on the deep core of his matte, which is 0 on every filed render, on how many pixels and how far inside his matte), what the job did to his pixels (his_pixels: no model, resampled once by the card pass, what the outline step changed in levels and depth), how the card pass resampled his take and at what scale he is shown (card_resample), how the plate was paired and resized, the frames where the card is seen from the side, the frames where his matte is not fully solid, his face's width in pixels on the first and last frame and at its widest, the head still that is the outline check, and how many of its pixels the outline step touched. Each line is a thing to know that changed nothing; none is a judgement of the picture, which is the owner's. Also the clip, the song review copy and the five stills as asset ids, and the render job's status. with_frames: true (with mask_in_id) also returns the per-frame rows: the plate frame shown, the card's bounds in pixels, his head's box, his face's width and the angle. A complete mask-in is a rendered draft. It is not selected, not approved and not the final picture. Read only. $0.`,
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        mask_in_id: { type: "string", description: "Optional. One mask-in only." },
        guide_id: { type: "string", description: "Optional. Only the mask-ins of this guide." },
        with_frames: { type: "boolean", description: "With mask_in_id: also return the report's per-frame rows. Large: several numbers a frame." },
      },
      required: ["project_id"],
    },
  },
] as const;

export const MASK_IN_TOOL_NAMES = MASK_IN_TOOLS.map((tool) => tool.name);

function uuidArg(args: Record<string, unknown>, key: string, required: boolean): string | null {
  const raw = args[key];
  if (raw === undefined || raw === null || raw === "") {
    if (required) throw new Error(`${key} is required`);
    return null;
  }
  if (typeof raw !== "string" || !UUID.test(raw.trim())) throw new Error(`${key} must be a uuid`);
  return raw.trim();
}

type Row = Record<string, unknown>;
const recordOf = (v: unknown): Row | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : null);
const lower = (v: unknown) => String(v ?? "").toLowerCase();
const without = (rec: Row | null, keys: string[]) => (rec ? Object.fromEntries(Object.entries(rec).filter(([k]) => !keys.includes(k))) : null);

const LIVE_JOB = ["queued", "rendering"];
const COLUMNS = "id, guide_id, spec_revision, shot_id, plate_asset_id, options, status, error, job_id, clip_path, report, created_at, updated_at";

function maskInOut(row: Row, job: Row | null, guide: Row | null, withFrames: boolean) {
  const waiting = row.status === "queued" || row.status === "rendering";
  // a job that was cancelled, or reaped three times, leaves its mask-in saying "rendering": say what is true
  const stranded = waiting && job !== null && !LIVE_JOB.includes(String(job.status));
  const report = row.status === "complete" ? recordOf(row.report) : null;
  const outputs = recordOf(report?.outputs);
  const verdict = report ? (maskInVerdict(report) as { tone: string; headline: string; lines: string[] }) : null;
  const person = recordOf(report?.person);
  const face = recordOf(person?.face);
  const angle = recordOf(person?.angle);
  const plate = recordOf(report?.plate);
  const proof = recordOf(report?.proof);
  const stale = guide !== null && typeof guide.spec_revision === "number" && guide.spec_revision !== row.spec_revision;
  const note = stranded
    ? `the render job is ${String(job?.status)} and the mask-in was not finished: queue it again with queue_mask_in`
    : row.plate_asset_id === null
      ? "the plate's asset has since been deleted; this record keeps what was rendered from it"
      : stale
        ? `the guide has been saved again since (it is at revision ${String(guide?.spec_revision)}; this mask-in is of revision ${String(row.spec_revision)}): queue_mask_in lays him through the guide as it is now`
        : null;
  return {
    id: row.id,
    guide_id: row.guide_id,
    guide_name: guide?.name ?? null,
    spec_revision: row.spec_revision,
    shot_id: row.shot_id,
    plate_asset_id: row.plate_asset_id ?? null,
    options: row.options ?? {},
    status: row.status,
    error: row.error ?? null,
    render:
      verdict && report
        ? {
            words: verdict.headline,
            warnings: verdict.lines,
            what_it_is: recordOf(report.relight)?.applied === true
              ? "his real take on one flat card over a plate, through the guide's camera. No model runs in this job and nothing of him is generated: his own pixels were multiplied by a smooth light ratio measured from his take and the scene's sun (a test until the owner judges it). A draft: not graded to the plate, not selected, not judged, not the final picture."
              : "his real take on one flat card over a plate, through the guide's camera. No model touches him and nothing of him is generated. A draft: not relit or graded to the plate, not selected, not judged, not the final picture.",
            his_pixels: report.his_pixels ?? null,
            proof_line: (maskInProofLine as (r: unknown) => string)(report),
            limits: report.limits ?? [],
            frames: report.frames,
            fps: report.fps,
            width: report.width,
            height: report.height,
            proof: proof ? (withFrames ? proof : without(proof, ["erode_px", "finish_reach_px"])) : null,
            card_resample: withFrames ? (report.card_resample ?? null) : without(recordOf(report.card_resample), ["filter_px"]),
            inputs: report.inputs ?? null,
            plate: withFrames ? plate : without(plate, ["frames"]),
            finish: report.finish ?? null,
            contact: report.contact ?? null,
            ...(recordOf(recordOf(report.shadow)?.base)
              ? {
                  shadow_base: withFrames
                    ? recordOf(report.shadow)?.base
                    : (() => {
                        // the record without its per-frame lists: the rows, the pixels, and the two per-frame counts of columns
                        const said = without(recordOf(recordOf(report.shadow)?.base), ["rows", "px", "limits", "rule"]) as Row;
                        for (const key of ["beyond", "higher"]) if (recordOf(said[key])) said[key] = without(recordOf(said[key]), ["columns"]);
                        return said;
                      })(),
                }
              : {}),
            relight: withFrames ? (report.relight ?? null) : (() => {
              const said = without(recordOf(report.relight), ["stats"]) as Row | null;
              return said && recordOf(said.frames) ? { ...said, frames: without(recordOf(said.frames), ["take_frames", "mean"]) } : said;
            })(),
            match: report.match ?? null,
            occluder: withFrames ? (report.occluder ?? null) : without(recordOf(report.occluder), ["core_px_covered"]),
            matte: withFrames ? report.matte : { ...without(recordOf(report.matte), ["solid_share", "core_px", "proof_core_px"]), cut_to_black: without(recordOf(recordOf(report.matte)?.cut_to_black), ["px"]) },
            person: person
              ? {
                  name: person.name,
                  limit: person.limit,
                  at: person.at,
                  heading: person.heading,
                  take: withFrames ? person.take : without(recordOf(person.take), ["frames"]),
                  card: person.card,
                  absent_frames: person.absent_frames ?? [],
                  angle: withFrames ? angle : without(angle, ["degrees"]),
                  face: withFrames ? face : without(face, ["px"]),
                  ...(withFrames ? { quad_px: person.quad_px, head_px: person.head_px, matte_box_px: person.matte_box_px, take_px_scale: person.take_px_scale } : {}),
                }
              : null,
            ...(withFrames ? { camera: report.camera ?? null } : {}),
            left_out: report.left_out ?? [],
            head_still: report.head_still ?? null,
            stills_are: report.stills_are ?? null,
            timings: report.timings ?? null,
            clip: outputs?.clip ?? null,
            song_copy_asset_id: outputs?.song_copy_asset_id ?? null,
            stills: Array.isArray(outputs?.stills) ? outputs.stills : [],
            report_file: outputs?.report ?? null,
            bucket: outputs?.bucket ?? null,
          }
        : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    job: job ? { job_id: job.id, status: job.status, progress: job.progress ?? null, error: job.error ?? null } : row.job_id ? { job_id: row.job_id, status: null, progress: null, error: null } : null,
    note,
  };
}

// deno-lint-ignore no-explicit-any
export async function runMaskInTool(user: any, name: string, args: Record<string, unknown>) {
  const projectId = uuidArg(args, "project_id", true) as string;
  if (name === "queue_mask_in") {
    const guideId = uuidArg(args, "guide_id", true) as string;
    const plateId = uuidArg(args, "plate_asset_id", true) as string;
    if (args.options !== undefined && args.options !== null && !recordOf(args.options)) throw new Error("options must be an object: the options themselves, not a string of JSON");
    // checked here so every fault is named in one answer; the door checks the same bounds again
    const checked = validateMaskInOptions(args.options ?? null);
    if (!checked.ok) {
      const shown = checked.errors.slice(0, ERRORS_SHOWN);
      throw new Error(`The mask-in was not queued. ${shown.map((s: string) => s.replace(/\.$/, "")).join(". ")}.`);
    }
    // Said here so it is not first heard from a failed render. What a render may read is decided again by the SQL
    // door and when the worker claims the job, on the job's own user and project; this is only the early word.
    const found = await user.from("shot_guides").select("id, name, spec, spec_revision, shot_id").eq("id", guideId).eq("project_id", projectId).maybeSingle();
    if (found.error) throw new Error(found.error.message);
    const guide = (found.data ?? null) as Row | null;
    if (!guide) throw new Error("The mask-in was not queued. The shot guide was not found in this project.");
    const card = maskInCardOf(guide.spec) as { ok: boolean; error?: string; person?: Row };
    if (!card.ok) throw new Error(`The mask-in was not queued. ${String(card.error).replace(/^a /, "A ")}`);
    const plate = await user.from("project_assets").select("id, asset_type").eq("id", plateId).eq("project_id", projectId).maybeSingle();
    if (plate.error) throw new Error(plate.error.message);
    if (!plate.data) throw new Error(`The mask-in was not queued. The plate (plate_asset_id ${lower(plateId)}) was not found in this project. A plate is a video asset of this project: add the file to the project (avt_upload_asset, avt_file_asset), then name its id.`);
    const type = String((plate.data as Row).asset_type ?? "");
    if (!PLATE_TYPES.includes(type)) throw new Error(`The mask-in was not queued. The plate (plate_asset_id ${lower(plateId)}) is not a video asset (it is ${type || "an asset with no type"}). A plate is a video asset of this project.`);
    const target = blenderWorkerIdOf(args.target_worker_id);
    const rpcArgs: Record<string, unknown> = { p_guide_id: guideId, p_plate_asset_id: plateId, p_options: recordOf(args.options) ?? {} };
    if (target) rpcArgs.p_target_worker_id = target;
    const { data, error } = await user.rpc("queue_mask_in", rpcArgs);
    if (error) throw new Error(error.message);
    const jobId = typeof data === "string" ? data : null;
    if (!jobId) throw new Error("the mask-in was queued but no job id came back");
    const read = await user.from("mask_ins").select("id").eq("job_id", jobId).eq("project_id", projectId).maybeSingle();
    if (read.error) throw new Error(read.error.message);
    return {
      mask_in_id: ((read.data ?? null) as Row | null)?.id ?? null,
      job_id: jobId,
      guide_id: guideId,
      guide_name: guide.name,
      spec_revision: guide.spec_revision,
      shot_id: guide.shot_id,
      plate_asset_id: plateId,
      card: card.person?.name ?? null,
      options: checked.options,
      ...(checked.options.match === true
        ? { matched: "Matched to the scene: the options above are as this call gave them. Every look number it did not give is taken from the guide's set's light record when the Studio claims the job, and the scene gain is worked out from the plate's own sky. The report's match record (mask_in_get) says each number and where it came from." }
        : {}),
      status: "queued",
      cost_usd: 0,
      what_it_is: `his real take on the guide's one flat take card, laid over the plate through the guide's camera. ${MASK_IN_LIMIT}. Not a 3D figure.`,
      next: "The Studio worker renders it. Read the result with mask_in_get (mask_in_id), the job with avt_job_status (job_id). A plate that is shorter than the guide, of another shape, or not 24 frames a second with no frame_map, or a take that is not 24 frames a second with no take_frame_map, stops the job in words. The result is a draft: not selected, not judged.",
    };
  }
  if (name === "mask_in_get") {
    const only = uuidArg(args, "mask_in_id", false);
    const guideId = uuidArg(args, "guide_id", false);
    const withFrames = only !== null && args.with_frames === true;
    let query = user.from("mask_ins").select(COLUMNS).eq("project_id", projectId);
    if (only) query = query.eq("id", only);
    if (guideId) query = query.eq("guide_id", guideId);
    const masks = await query.order("created_at", { ascending: false }).limit(only ? 1 : LIST_MAX);
    if (masks.error) throw new Error(masks.error.message);
    const rows = (Array.isArray(masks.data) ? masks.data : []) as Row[];
    if (only && rows.length === 0) throw new Error("mask-in not found in this project");
    const jobIds = rows.map((row) => row.job_id).filter((id): id is string => typeof id === "string");
    const jobOf = new Map<string, Row>();
    if (jobIds.length > 0) {
      const jobs = await user.from("edit_renders").select("id, status, progress, error").in("id", jobIds);
      if (jobs.error) throw new Error(jobs.error.message);
      for (const job of (jobs.data ?? []) as Row[]) jobOf.set(lower(job.id), job);
    }
    const guideIds = [...new Set(rows.map((row) => row.guide_id).filter((id): id is string => typeof id === "string"))];
    const guideOf = new Map<string, Row>();
    if (guideIds.length > 0) {
      const guides = await user.from("shot_guides").select("id, name, spec_revision").eq("project_id", projectId).in("id", guideIds);
      if (guides.error) throw new Error(guides.error.message);
      for (const guide of (guides.data ?? []) as Row[]) guideOf.set(lower(guide.id), guide);
    }
    const out = rows.map((row) => maskInOut(row, typeof row.job_id === "string" ? (jobOf.get(lower(row.job_id)) ?? null) : null, guideOf.get(lower(row.guide_id)) ?? null, withFrames));
    if (only) return { project_id: projectId, mask_in: out[0] };
    return {
      project_id: projectId,
      mask_ins: out,
      note: out.length === 0 ? "no mask-in yet: queue_mask_in (guide_id, plate_asset_id) lays his take over a plate through a guide's camera" : null,
    };
  }
  throw new Error(`unknown tool ${name}`);
}
