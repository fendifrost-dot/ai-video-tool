import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { acceptMaskIn, maskInMatchesJob, PLATE_TYPES as EDGE_PLATE_TYPES } from "../../../supabase/functions/_shared/maskInJob.ts";
import { FINISH_BOUNDS, FINISH_DEFAULTS, MATTE_EDGE_WORDS, MATTE_SHAPES_WORDS, matteShapesLine, PLATE_FINISH_WORDS, SKY_FINISH_WORDS, finishPlaceholder, finishRunWords, MASK_IN_JOB_GONE, MASK_IN_LIMIT_LINE, MASK_IN_WORDS, PLATE_TYPES, anyMaskInActive, checkMaskIn, faceWords, maskInBadge, maskInGuideRefusal, maskInRender, maskInState, plateRefusal, CONTACT_FINISH_WORDS, MATCH_WORDS, RELIGHT_FIELDS, RELIGHT_WORDS, matchRunWords, type MaskInRow } from "./maskInJob";

type Rec = Record<string, unknown>;
// one real run's `complete` body on synthetic media, kept by workers/blender/maskInJob.test.ts
const kept = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBody.json", "utf8")) as { spec: Rec; plateAssetId: string; maskIn: Rec };
const PLATE = kept.plateAssetId;
const bound = maskInMatchesJob({ id: "m1", guide_id: "00000000-0000-4000-8000-00000000000a", shot_id: String(kept.spec.shot_id), spec_revision: 2, plate_asset_id: PLATE, options: {}, status: "rendering", job_id: "00000000-0000-4000-8000-00000000000b" }, "00000000-0000-4000-8000-00000000000b");
if (!bound.ok) throw new Error(bound.error);
const accepted = acceptMaskIn(kept.maskIn, kept.spec, bound);
if (!accepted.ok) throw new Error(accepted.error);
/** The report as AVT stores it: its own numbers, and where the files were filed. */
const stored = (outputs: Rec = {}) => ({
  ...accepted.value.report,
  outputs: {
    bucket: "project-exports",
    clip: { path: "u/p/guides/g1/mask-ins/j1/mask_in.mp4", asset_id: "a1" },
    stills: [
      { label: "first", frame: 1, path: "u/p/guides/g1/mask-ins/j1/still_first.png", asset_id: "a2" },
      { label: "head_closest", frame: 6, path: "u/p/guides/g1/mask-ins/j1/still_head_closest.png", asset_id: "a5" },
      { label: "head_outline_touched", frame: 6, path: "u/p/guides/g1/mask-ins/j1/still_head_closest_outline_touched.png", asset_id: "a6" },
    ],
    song_copy_asset_id: null,
    ...outputs,
  },
});
const row = (over: Partial<MaskInRow> = {}): MaskInRow => ({ id: "m1", guide_id: "g1", spec_revision: 2, plate_asset_id: PLATE, status: "queued", job_id: "j1", ...over });

describe("what a mask-in's row says", () => {
  it("says what a mask-in is and what it is not, in words that never call it 3D or approved", () => {
    // the limit line, said once: what the job does to his pixels, and what the card pass keeps of them, as measured
    expect(MASK_IN_LIMIT_LINE).toMatch(/^No model touches him and nothing of him is generated\. His take is resampled once by this job \(the card pass\)\. The outline step then changes only a band at his outline: edge pixels take the colour of his own neighbouring pixels/);
    expect(MASK_IN_LIMIT_LINE).toMatch(/half a pixel off the grid it keeps 0% of detail 1 pixel wide, 71% of 2 pixels and 87% of 4\. Shown between 0\.75 and 1 of its own size, detail finer than the frame's pixels can shimmer as the card moves, and sharpness can breathe as a move crosses 1:1\. The picture is the guide's size and no larger\.$/);
    expect(MASK_IN_LIMIT_LINE).not.toMatch(/does not alias|narrowest/);
    expect(`${MASK_IN_WORDS} ${MASK_IN_LIMIT_LINE}`).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|3D|approved|verified/i);
    expect(MASK_IN_WORDS).toMatch(/A card is one flat view: it reads only while the camera stays near its front/);
    expect(MASK_IN_WORDS).toMatch(/not relit or graded to the plate here/);
    expect(MASK_IN_WORDS).toMatch(/a draft, not the final picture\.$/);
    expect(MASK_IN_WORDS).not.toMatch(/3D|approved|verified/i);
  });

  it("follows the render on the Studio and stops asking when it ends", () => {
    expect(maskInState(row(), null)).toEqual({ phase: "queued", active: true, line: "Waiting for the Studio worker…" });
    expect(maskInState(row(), { status: "rendering", progress: 0.424 })).toEqual({ phase: "rendering", active: true, line: "The Studio is laying him over the plate (42%)…" });
    expect(maskInState(row({ status: "rendering" }), { status: "rendering", progress: 0 }).line).toBe("The Studio is laying him over the plate…");
    expect(maskInState(row({ status: "rendering" }), { status: "complete" })).toMatchObject({ phase: "rendering", active: true, line: "The Studio has finished; saving the result…" });
    expect(maskInState(row({ status: "complete" }), null)).toEqual({ phase: "complete", active: false, line: "Rendered. The clip below is a draft: not selected, not judged, not the final picture." });
    // the job can stop before the mask-in's row hears of it
    expect(maskInState(row({ status: "rendering" }), { status: "failed", error: "Failed. the plate has 40 frames and the guide needs plate frames 1 to 96" })).toEqual({ phase: "failed", active: false, line: "Failed. the plate has 40 frames and the guide needs plate frames 1 to 96." });
    expect(maskInState(row(), { status: "cancelled" })).toMatchObject({ phase: "failed", active: false, line: "Failed. The render was cancelled. Queue it again." });
    expect(maskInState(row({ status: "failed", error: "the plate is 30 frames a second and the guide is 24" }), null).line).toBe("Failed. the plate is 30 frames a second and the guide is 24.");
    expect(maskInState(row({ status: "failed", error: null }), null).line).toBe("Failed. The Studio gave no reason. Queue it again.");
    expect(maskInState(row(), { status: MASK_IN_JOB_GONE })).toEqual({ phase: "failed", active: false, line: "Its render is gone: the job is not in the queue any more. Nothing was rendered. Queue it again." });
    expect(anyMaskInActive([row({ status: "complete" }), row({ id: "m2" })], () => null)).toBe(true);
    expect(anyMaskInActive([row({ status: "complete" }), row({ id: "m2" })], () => ({ status: MASK_IN_JOB_GONE }))).toBe(false);
    expect((["queued", "rendering", "complete", "failed"] as const).map(maskInBadge)).toEqual(["waiting", "rendering", "rendered", "failed"]);
  });

  it("needs a guide with exactly one take card", () => {
    const people = kept.spec.people as Rec[];
    expect(maskInGuideRefusal(people)).toBeNull();
    expect(maskInGuideRefusal(people.filter((p) => p.kind !== "take_card"))).toMatch(/^A mask-in lays one take card over a plate, and this guide has none\./);
    expect(maskInGuideRefusal([...people, { ...people.find((p) => p.kind === "take_card"), name: "him2" }])).toMatch(/this guide has 2\./);
    expect(maskInGuideRefusal(undefined)).toMatch(/has none/);
  });
});

describe("the form, checked before the door is asked", () => {
  it("takes a plate by its asset id and nothing else", () => {
    expect(checkMaskIn(` ${PLATE.toUpperCase()} `, "", {})).toEqual({ ok: true, plateAssetId: PLATE, options: {} });
    expect(checkMaskIn("", "", {})).toEqual({ ok: false, errors: ["Give the plate: the id of a video in this project."] });
    for (const bad of ["plate.mp4", "/Volumes/T7/plate.mp4", "https://x.test/plate.mp4", "../x"]) {
      expect(checkMaskIn(bad, "", {})).toEqual({ ok: false, errors: ["The plate is named by its asset id (a uuid), not by a file name, a path or a link."] });
    }
  });

  it("sends only what was changed, and holds each number to the worker's own bounds", () => {
    expect(checkMaskIn(PLATE, "nearest", { wrap: "0.1", grain: "0", edge_colour: " " })).toEqual({ ok: true, plateAssetId: PLATE, options: { frame_map: "nearest", finish: { wrap: 0.1, grain: 0 } } });
    expect(checkMaskIn(PLATE, "", { wrap: "0.5" })).toEqual({ ok: false, errors: ["options.finish.wrap must be between 0 and 0.15."] });
    // a take at another rate is paired by frame number only when the form says so
    expect(checkMaskIn(PLATE, "", {}, "index")).toEqual({ ok: true, plateAssetId: PLATE, options: { take_frame_map: "index" } });
    expect(checkMaskIn(PLATE, "", {}, "nearest")).toMatchObject({ ok: false });
    expect(checkMaskIn(PLATE, "blend", { grain: "lots" })).toEqual({ ok: false, errors: ["grain must be a number.", "options.frame_map must be one of index, nearest, or left out."] });
    // the numbers in grey are the worker's, and the wrap stops where the problem index stops it
    expect(FINISH_DEFAULTS).toEqual({ edge_colour: 3, edge_tween: 6, wrap: 0.15, grain: 1.7, grain_size: 0.9, vignette: 0, matte_floor: 0, matte_ceiling: 1, scene_gain_r: 1, scene_gain_g: 1, scene_gain_b: 1, shadow: 0, shadow_soft: 4, sky_r: 0, sky_g: 0, sky_b: 0, sky_amount: 0, sky_reach: 26, contact: 0, shadow_base: 0 });
    // the five sky numbers: a colour is all three or none, the amount needs a colour, each held to its bounds as typed
    expect(checkMaskIn(PLATE, "", { sky_r: "0.748", sky_g: "0.782", sky_b: "0.821" })).toEqual({ ok: true, plateAssetId: PLATE, options: { finish: { sky_r: 0.748, sky_g: 0.782, sky_b: 0.821 } } });
    expect(checkMaskIn(PLATE, "", { sky_r: "0.748", sky_g: "0.782", sky_b: "0.821", sky_amount: "0.5", sky_reach: "20" })).toMatchObject({ ok: true, options: { finish: { sky_amount: 0.5, sky_reach: 20 } } });
    expect(checkMaskIn(PLATE, "", { sky_r: "0.748", sky_g: "0.782" })).toEqual({ ok: false, errors: ["options.finish.sky_r, sky_g and sky_b are one colour (the colour the plate's sky is brought to): give all three, or none."] });
    expect(checkMaskIn(PLATE, "", { sky_amount: "0.5" })).toEqual({ ok: false, errors: ["options.finish.sky_amount is given and no sky colour is: give sky_r, sky_g and sky_b (each 0 to 1) with it, or leave it out."] });
    expect(checkMaskIn(PLATE, "", { sky_r: "0.7", sky_g: "0.8", sky_b: "1.2" })).toMatchObject({ ok: false });
    expect(checkMaskIn(PLATE, "", { sky_r: "0.7", sky_g: "0.8", sky_b: "0.8", sky_reach: "7" })).toEqual({ ok: false, errors: ["options.finish.sky_reach must be between 8 and 60."] });
    // said for what they are beside their inputs: a colour shift on the plate that draws no clouds, found by colour, a test
    expect(SKY_FINISH_WORDS).toMatch(/^Sky r, sky g and sky b bring the plate's sky toward a colour you give \(red, green and blue, each 0 to 1\): give all three, or none\./);
    expect(SKY_FINISH_WORDS).toMatch(/measured once for the render, from the smooth part of the top 30% of the plate, and the same measured colour and the same target are used on every frame/);
    expect(SKY_FINISH_WORDS).toMatch(/It shifts colour\. It does not draw clouds, and it does not change the shape of the sky\. The sky is found by its colour, not by its shape/);
    expect(SKY_FINISH_WORDS).toMatch(/\(under 2%\) has no sky to read: nothing is changed and the report says so/);
    expect(SKY_FINISH_WORDS).toMatch(/leave this off for a shot with no sky/);
    expect(SKY_FINISH_WORDS).toMatch(/These numbers change the plate\. They do nothing to his take's pixels inside the core of his matte \(when a relight is asked, the relight changes his pixels, before the card pass\); at his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is\. A result made with them is a test until it is judged\.$/);
    expect(SKY_FINISH_WORDS).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat|approved|verified|3D|Reinhard|Lab\b|segment/i);
    // a pale sky and a graded sky are said: what else moves, and where a band can show
    expect(SKY_FINISH_WORDS).toMatch(/with a pale or grey sky, pale stone, white cloth and cloud are within the reach and move with it/);
    expect(SKY_FINISH_WORDS).toMatch(/Parts of the sky further than the reach from its middle colour are not moved, and where the sky grades out of the reach a band can show: look at the sky from top to horizon\. The report warns when the shift is large enough for that, and when the plate's sky is pale\./);
    expect(SKY_FINISH_WORDS).toMatch(/with a scene gain on, the finished sky is the colour given times the gain, not the colour given/);
    expect(SKY_FINISH_WORDS).toMatch(/Sky amount is how much of the shift is applied: left empty it is 1 when a colour is given, the whole shift, and 0 when none is; 0 leaves the sky as it is\./);
    expect(SKY_FINISH_WORDS).not.toMatch(/flicker/);
    // an empty sky colour shows "none" in grey, never a 0 that would read as black; the amount's grey number is what an
    // empty amount is: 0 with no colour typed (or one or two of the three), 1 once all three are
    expect(["sky_r", "sky_g", "sky_b", "sky_amount", "sky_reach", "wrap", "shadow"].map((key) => finishPlaceholder(key))).toEqual(["none", "none", "none", "0", "26", "0.15", "0"]);
    expect(finishPlaceholder("sky_amount", {})).toBe("0");
    expect(finishPlaceholder("sky_amount", { sky_r: "0.748", sky_g: "0.782" })).toBe("0");
    expect(finishPlaceholder("sky_amount", { sky_r: "0.748", sky_g: "0.782", sky_b: "  " })).toBe("0");
    expect(finishPlaceholder("sky_amount", { sky_r: "0.748", sky_g: "0.782", sky_b: "0.821" })).toBe("1");
    expect(finishPlaceholder("sky_reach", { sky_r: "0.748", sky_g: "0.782", sky_b: "0.821" })).toBe("26");
    // a render's finish in one line: no sky asked is said in words, a sky asked is said as its numbers, an older report says nothing of it
    expect(finishRunWords({ wrap: 0.15, shadow: 0, sky_r: 0, sky_g: 0, sky_b: 0, sky_amount: 0, sky_reach: 26 })).toBe("wrap 0.15, shadow 0, the plate's sky as it is");
    expect(finishRunWords({ wrap: 0.15, sky_r: 0.748, sky_g: 0.782, sky_b: 0.821, sky_amount: 1, sky_reach: 26 })).toBe("wrap 0.15, sky r 0.748, sky g 0.782, sky b 0.821, sky amount 1, sky reach 26");
    expect(finishRunWords({ wrap: 0.15, shadow_soft: 4 })).toBe("wrap 0.15, shadow soft 4");
    // the five plate numbers: held to their bounds as typed, and said for what they are beside their inputs
    expect(checkMaskIn(PLATE, "", { scene_gain_r: "0.701", shadow: "0.72" })).toMatchObject({ ok: true, options: { finish: { scene_gain_r: 0.701, shadow: 0.72 } } });
    expect(checkMaskIn(PLATE, "", { scene_gain_g: "0.1" })).toMatchObject({ ok: false });
    expect(checkMaskIn(PLATE, "", { shadow: "0.95" })).toMatchObject({ ok: false });
    expect(checkMaskIn(PLATE, "", { shadow_soft: "13" })).toMatchObject({ ok: false });
    expect(PLATE_FINISH_WORDS).toMatch(/his front outline turned to face the sun: an approximation of his shape from the sun's side, not his true side outline/);
    expect(PLATE_FINISH_WORDS).toMatch(/These numbers change the plate\. They do nothing to his take's pixels inside the core of his matte \(when a relight is asked, the relight changes his pixels, before the card pass\); at his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is\. A result made with them is a test until it is judged\.$/);
    expect(PLATE_FINISH_WORDS).toMatch(/It falls on one flat ground plane at the height of his contact, seen through the guide's camera\. It does not climb a wall, a step or anything else, and it does not know what the plate drew on its floor\./);
    expect(PLATE_FINISH_WORDS).toMatch(/so it can sit slightly off the plate's floor/);
    expect(PLATE_FINISH_WORDS).not.toMatch(/plain set/);
    expect(PLATE_FINISH_WORDS).toMatch(/his shadow can point another way than the plate's own shadows/);
    expect(PLATE_FINISH_WORDS).toMatch(/The guide's set and its stand-in people are not in that pass: under a roof or inside a hall his shadow is still drawn, so leave it off there/);
    expect(PLATE_FINISH_WORDS).toMatch(/not off this kind of plate: no number is a rule/);
    expect(PLATE_FINISH_WORDS).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat|approved|verified|3D/i);
    expect(FINISH_BOUNDS.wrap).toEqual([0, 0.15]);
    expect(Object.keys(FINISH_BOUNDS)).toEqual(Object.keys(FINISH_DEFAULTS));
    // the two matte numbers: held to their bounds as typed, and said for what they are beside their inputs
    expect(checkMaskIn(PLATE, "", { matte_floor: "0.15", matte_ceiling: "0.6" })).toMatchObject({ ok: true, options: { finish: { matte_floor: 0.15, matte_ceiling: 0.6 } } });
    expect(checkMaskIn(PLATE, "", { matte_floor: "0.5" })).toMatchObject({ ok: false });
    expect(checkMaskIn(PLATE, "", { matte_ceiling: "0.4" })).toMatchObject({ ok: false });
    expect(MATTE_EDGE_WORDS).toMatch(/firm the soft edge of his whole matte, on every frame, only when you move them/);
    expect(MATTE_EDGE_WORDS).toMatch(/It is not a touch-up of one place/);
    expect(MATTE_EDGE_WORDS).toMatch(/a test until it is judged/);
    expect(MATTE_EDGE_WORDS).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
  });

  it("refuses a plate that is not a video of this project, by the same list the worker API holds", () => {
    expect(PLATE_TYPES).toEqual(EDGE_PLATE_TYPES);
    for (const type of PLATE_TYPES) expect(plateRefusal(PLATE, { id: PLATE, asset_type: type })).toBeNull();
    expect(plateRefusal(PLATE, null)).toBe(`The mask-in was not queued. The plate (${PLATE}) was not found in this project. A plate is a video in this project: upload the file to the project, then name its id.`);
    expect(plateRefusal(PLATE, { id: PLATE, asset_type: "reference_image" })).toBe(`The mask-in was not queued. The plate (${PLATE}) is not a video (it is reference image). A plate is a video in this project.`);
    expect(plateRefusal(PLATE, { id: PLATE, asset_type: null })).toMatch(/it is an asset with no type/);
  });

  it("asks to match the scene only when the switch is on, and for a relight only when its inputs are typed: all five, the ids as ids", () => {
    const NORMAL = "00000000-0000-4000-8000-0000000000E1";
    const BASE = "00000000-0000-4000-8000-0000000000e2";
    expect(checkMaskIn(PLATE, "", {})).toEqual({ ok: true, plateAssetId: PLATE, options: {} });
    expect(checkMaskIn(PLATE, "", {}, "", { match: false, relight: { normal_asset_id: " ", crop_x: "" } })).toEqual({ ok: true, plateAssetId: PLATE, options: {} });
    // the one-call path: a plate and the switch
    expect(checkMaskIn(PLATE, "", {}, "", { match: true })).toEqual({ ok: true, plateAssetId: PLATE, options: { match: true } });
    const relit = checkMaskIn(PLATE, "", { contact: "0.4" }, "", { match: true, relight: { normal_asset_id: ` ${NORMAL} `, base_colour_asset_id: BASE, crop_x: "40", crop_y: "30", take_focal_px: "320" } });
    expect(relit).toEqual({ ok: true, plateAssetId: PLATE, options: { finish: { contact: 0.4 }, relight: { normal_asset_id: NORMAL.toLowerCase(), base_colour_asset_id: BASE, crop_x: 40, crop_y: 30, take_focal_px: 320 }, match: true } });
    // one input typed and the rest left empty: the shared check names what is missing; a word where a number goes is said by its label
    const part = checkMaskIn(PLATE, "", {}, "", { relight: { normal_asset_id: NORMAL } });
    expect(part).toMatchObject({ ok: false });
    expect((part as { errors: string[] }).errors).toEqual([
      "options.relight.base_colour_asset_id must be the id of a project asset: the base colour pass made from his take.",
      "options.relight.crop_x must be a whole number of pixels from 0 to 7680: where the passes' crop sits in his take's picture.",
      "options.relight.crop_y must be a whole number of pixels from 0 to 7680: where the passes' crop sits in his take's picture.",
      "options.relight.take_focal_px must be a number from 100 to 200000: his take's lens, in pixels of his take's picture.",
    ]);
    expect((checkMaskIn(PLATE, "", {}, "", { relight: { normal_asset_id: NORMAL, base_colour_asset_id: BASE, crop_x: "left", crop_y: "30", take_focal_px: "320" } }) as { errors: string[] }).errors[0]).toBe("Crop x (px of his take) must be a number.");
    expect(checkMaskIn(PLATE, "", { contact: "2" })).toEqual({ ok: false, errors: ["options.finish.contact must be between 0 and 1."] });
    // the panel asks for the fewest fields: the two passes, where their crop sits and the take's lens. No sun, no look
    expect(RELIGHT_FIELDS.map((f) => f.key)).toEqual(["normal_asset_id", "base_colour_asset_id", "crop_x", "crop_y", "take_focal_px"]);
  });

  it("shows, matched to the scene, which empty numbers come from the set's record and that the scene gain is worked out for the plate", () => {
    expect(finishPlaceholder("shadow", {}, true)).toBe("scene");
    expect(finishPlaceholder("contact", {}, true)).toBe("scene");
    expect(finishPlaceholder("sky_r", {}, true)).toBe("scene");
    for (const key of ["scene_gain_r", "scene_gain_g", "scene_gain_b"]) {
      expect(finishPlaceholder(key, {}, true)).toBe("computed");
      expect(finishPlaceholder(key, {}, false)).toBe("1");
    }
    // a number the match does not take from the record keeps the tool's own
    expect(finishPlaceholder("wrap", {}, true)).toBe("0.15");
    expect(finishPlaceholder("shadow", {}, false)).toBe("0");
    expect(finishPlaceholder("sky_amount", { sky_r: "0.7", sky_g: "0.7", sky_b: "0.8" }, true)).toBe("1");
  });

  it("says beside each new input what it is: on the plate, his own pixels, a test, and what a match does not measure", () => {
    expect(CONTACT_FINISH_WORDS).toMatch(/^Contact lays a soft dark band on the plate directly under the lower outline of his matte, so he does not float: 0 is off/);
    expect(RELIGHT_WORDS).toMatch(/his own pixels are multiplied by a smooth light ratio/);
    expect(RELIGHT_WORDS).toMatch(/The sun's direction is never typed: it is worked out from the sun of the set's plan and the guide's camera/);
    expect(RELIGHT_WORDS).toMatch(/His own shade is an outline rule, not geometry/);
    expect(MATCH_WORDS).toMatch(/The scene gain is worked out for each plate, not copied/);
    expect(MATCH_WORDS).toMatch(/the match never relights by itself, because a take that is already lit must not be lit twice/);
    expect(MATCH_WORDS).toMatch(/which side a generated plate is lit from, and how hard its light is, are not measured and are still checked by eye/);
    for (const words of [CONTACT_FINISH_WORDS, RELIGHT_WORDS, MATCH_WORDS]) expect(words).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|approved|verified|\b3D\b/i);
  });

  it("lists a matched render's numbers with where each came from, and says nothing for a render that was not matched", () => {
    const run = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyMatch.json", "utf8")) as { maskIn: { report: Rec } };
    const line = matchRunWords(run.maskIn.report) as string;
    expect(line).toMatch(/shadow 0\.5 \(the set's light record\)/);
    expect(line).toMatch(/shadow soft 2 \(given on this render\)/);
    expect(line).toMatch(/scene gain r 0\.\d+ \(computed from the plate's sky and the scene's\)/);
    expect(line).toMatch(/plate sky lab [\d.]+, -?[\d.]+, -?[\d.]+ \(measured on the plate\)/);
    expect(matchRunWords(kept.maskIn.report)).toBeNull();
    expect(matchRunWords(null)).toBeNull();
  });
});

describe("matte shapes, said for what they are", () => {
  it("says they change the matte only, are not tracked, are typed through the tool, and are a test; a row's shapes in one line", () => {
    expect(MATTE_SHAPES_WORDS).toMatch(/never its colour pixels/);
    expect(MATTE_SHAPES_WORDS).toMatch(/The shapes are not tracked: each is the same polygon/);
    expect(MATTE_SHAPES_WORDS).toMatch(/drawing them on this page is not built yet\. A result made with them is a test until it is judged\.$/);
    expect(MATTE_SHAPES_WORDS).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|3D|approved|verified|\u2014/i);
    expect(matteShapesLine({})).toBeNull();
    expect(matteShapesLine({ matte_shapes: [] })).toBeNull();
    expect(matteShapesLine({ matte_shapes: [{ op: "cut" }] })).toBe("1 hand-given shape on his matte (1 cut), not tracked; his take's colour pixels are not changed.");
    expect(matteShapesLine({ matte_shapes: [{ op: "cut" }, { op: "add" }, { op: "cut" }] })).toBe("3 hand-given shapes on his matte (2 cuts and 1 add), not tracked; his take's colour pixels are not changed.");
  });
});

describe("what a stored mask-in shows", () => {
  it("is nothing until the mask-in is complete", () => {
    expect(maskInRender(null)).toBeNull();
    expect(maskInRender({ status: "rendering", report: null })).toBeNull();
    expect(maskInRender({ status: "failed", report: stored() })).toBeNull();
  });

  it("gives the proof, the plate's pairing, his face's width, the finish as run, the clip and the outline still", () => {
    const render = maskInRender({ status: "complete", clip_path: "u/p/guides/g1/mask-ins/j1/mask_in.mp4", report: stored() })!;
    expect(render).toMatchObject({ frames: 6, width: 720, height: 1280, proofLevels: 0, proofPixels: accepted.value.proofPixels, songCopyAssetId: null });
    expect(render.headline).toBe(accepted.value.headline);
    expect(render.headline).toMatch(/^He is laid over the plate on 6 frames\. Proof: deep inside his matte \(alpha 1, eroded \d+ to \d+ px/);
    // the proof as exactly what was compared, and what the job did to his pixels, as measured
    expect(render.proofLine).toMatch(/^Proof: deep inside his matte \(alpha 1, eroded \d+ to \d+ px, past the outline finish's reach; \d+ pixels on 6 of 6 frames\) the pre-grain frames read back from disk differ from the card pass's frames by 0 of 255 levels; the card pass sized and positioned his take to follow the camera, which resamples it once, the outline finish changed up to \d+ of 255 levels in a band [\d.]+ px inside his outline, and one grain and one encode follow\.$/);
    expect(render.proofLine).not.toMatch(/his own take|the picture/);
    expect(render.hisPixels[0]).toBe("No model touches him and nothing of him is generated. His take is resampled once by this job (the card pass: his take is sized and positioned to follow the camera, once (card_resample)).");
    expect(render.hisPixels[1]).toMatch(/^The outline step changed his pixels by up to \d+ of 255 levels in a band reaching [\d.]+ px inside his outline/);
    expect(render.hisPixels[2]).toMatch(/^One film grain over the whole frame, then one encode\./);
    expect(render.shown).toMatch(/^One pixel of his take covers 0\.62 frame pixels on the first frame, 1\.27 on the last, and 1\.27 where his face is widest \(frame 6\)\. The picture is 720 by 1280, the guide's size, and no larger\.$/);
    expect(render.outlineStill).toEqual({ bucket: "project-exports", path: "u/p/guides/g1/mask-ins/j1/still_head_closest_outline_touched.png", frame: 6, pixels: ((accepted.value.report.head_still as Rec).outline_touched as Rec).pixels, pixelsInside: ((accepted.value.report.head_still as Rec).outline_touched as Rec).pixels_inside });
    expect(render.warnings).toEqual(accepted.value.warnings);
    expect(render.plate[0]).toBe("Plate frames 1 to 6 are shown on guide frames 1 to 6, one each, by frame number.");
    expect(render.plate.join(" ")).toMatch(/The plate was resized once from 540 by 960 to the guide's 720 by 1280 with ffmpeg's bicubic scaler\. No model\./);
    expect(render.plate.join(" ")).toMatch(/the last 14 \(from frame 7\) are not used/);
    expect(render.finish).toEqual(FINISH_DEFAULTS);
    expect(render.clip).toEqual({ bucket: "project-exports", path: "u/p/guides/g1/mask-ins/j1/mask_in.mp4" });
    expect(render.headStill).toEqual({ bucket: "project-exports", path: "u/p/guides/g1/mask-ins/j1/still_head_closest.png", frame: 6 });
    expect(render.face.first).toBeGreaterThan(0);
    expect(faceWords(render.face)).toMatch(/^His face is \d+ px wide on the first frame, \d+ px on the last, and \d+ px at its widest \(frame \d\)\.$/);
    expect(faceWords({ first: null, last: null, widest: null, widestFrame: null })).toBeNull();
    // left alone, the plate is not mentioned among what was done to his pixels
    expect(render.hisPixels.join(" ")).not.toMatch(/plate was brought|shadow/);
    // a render that brought the plate to his white and laid his shadow says so, plainly, with its limit as a thing to know
    const cast = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyShadow.json", "utf8")) as { spec: Rec; options: Rec; sun: { elevation: number; azimuth: number }; maskIn: Rec };
    const castBound = maskInMatchesJob({ id: "m1", guide_id: "00000000-0000-4000-8000-00000000000a", shot_id: String(cast.spec.shot_id), spec_revision: 2, plate_asset_id: PLATE, options: cast.options, status: "rendering", job_id: "00000000-0000-4000-8000-00000000000b" }, "00000000-0000-4000-8000-00000000000b");
    if (!castBound.ok) throw new Error(castBound.error);
    const castAccepted = acceptMaskIn(cast.maskIn, cast.spec, { ...castBound, sun: cast.sun });
    if (!castAccepted.ok) throw new Error(castAccepted.error);
    const shadowed = maskInRender({ status: "complete", clip_path: "u/p/guides/g1/mask-ins/j1/mask_in.mp4", report: castAccepted.value.report })!;
    expect(shadowed.hisPixels.join(" ")).toMatch(/The plate was brought to his white \(red 0\.701, green 0\.724, blue 0\.679, in linear light\); his shadow was laid on the plate \(shadow 0\.72, the sun 4 degrees wide\), a test until the owner judges it\. It changes the plate\. Nothing is done to his take's pixels inside the core of his matte \(the proof\); at his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is\./);
    expect(shadowed.warnings.join(" ")).toMatch(/the caster is his front outline turned to face the sun/);
    expect(shadowed.finish).toMatchObject({ scene_gain_r: 0.701, shadow: 0.72 });
    // a render whose matte was changed by hand-given shapes says so among what was done to his pixels, not tracked
    const shaped = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyShapes.json", "utf8")) as { spec: Rec; options: Rec; sun: { elevation: number; azimuth: number }; maskIn: Rec };
    const shapedBound = maskInMatchesJob({ id: "m1", guide_id: "00000000-0000-4000-8000-00000000000a", shot_id: String(shaped.spec.shot_id), spec_revision: 2, plate_asset_id: PLATE, options: shaped.options, status: "rendering", job_id: "00000000-0000-4000-8000-00000000000b" }, "00000000-0000-4000-8000-00000000000b");
    if (!shapedBound.ok) throw new Error(shapedBound.error);
    const shapedAccepted = acceptMaskIn(shaped.maskIn, shaped.spec, { ...shapedBound, sun: shaped.sun });
    if (!shapedAccepted.ok) throw new Error(shapedAccepted.error);
    const reshaped = maskInRender({ status: "complete", clip_path: "u/p/guides/g1/mask-ins/j1/mask_in.mp4", report: shapedAccepted.value.report })!;
    expect(reshaped.hisPixels.join(" ")).toMatch(/His matte was changed by 4 hand-given shapes \(3 cuts and 1 add\) before he was laid over the plate: they are not tracked, his take's colour pixels are not changed, and it is a test until the owner judges it; his matte is otherwise used as the shapes leave it\./);
    expect(reshaped.warnings.join(" ")).toMatch(/Shape 4 changed no pixel of his matte on any frame it names\./);
    expect(render.hisPixels.join(" ")).not.toMatch(/hand-given/);
    // a render that brought the plate's sky to a colour says so among what was done, as a change to the plate
    const sky = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodySky.json", "utf8")) as { spec: Rec; options: Rec; maskIn: Rec };
    const skyBound = maskInMatchesJob({ id: "m1", guide_id: "00000000-0000-4000-8000-00000000000a", shot_id: String(sky.spec.shot_id), spec_revision: 2, plate_asset_id: PLATE, options: sky.options, status: "rendering", job_id: "00000000-0000-4000-8000-00000000000b" }, "00000000-0000-4000-8000-00000000000b");
    if (!skyBound.ok) throw new Error(skyBound.error);
    const skyAccepted = acceptMaskIn(sky.maskIn, sky.spec, skyBound);
    if (!skyAccepted.ok) throw new Error(skyAccepted.error);
    const skied = maskInRender({ status: "complete", clip_path: "u/p/guides/g1/mask-ins/j1/mask_in.mp4", report: skyAccepted.value.report })!;
    expect(skied.hisPixels.join(" ")).toMatch(/The plate's sky was brought toward the colour asked \(red 0\.748, green 0\.782, blue 0\.821; amount 1, reach 26\), a colour shift on the plate and a test until the owner judges it; the plate is laid as it was decoded: no gain; no shadow of him is laid on the plate\. It changes the plate\. Nothing is done to his take's pixels inside the core of his matte \(the proof\)/);
    expect(skied.warnings.join(" ")).toMatch(/it shifts colour\. It does not draw clouds/);
    expect(skied.proofLevels).toBe(0);
    expect(skied.finish).toMatchObject({ sky_r: 0.748, sky_g: 0.782, sky_b: 0.821, sky_amount: 1, sky_reach: 26 });
    expect(finishRunWords(skied.finish)).toMatch(/shadow soft 4, sky r 0\.748, sky g 0\.782, sky b 0\.821, sky amount 1, sky reach 26, contact 0, shadow base 0$/);
    expect(render.hisPixels.join(" ")).not.toMatch(/sky/);
    expect(finishRunWords(render.finish)).toMatch(/shadow soft 4, contact 0, shadow base 0, the plate's sky as it is$/);
    // the clip's path is the row's own first; a report with no still gives none
    const other = maskInRender({ status: "complete", clip_path: null, report: stored({ stills: [], song_copy_asset_id: "a9" }) })!;
    expect(other.clip?.path).toBe("u/p/guides/g1/mask-ins/j1/mask_in.mp4");
    expect(other.headStill).toBeNull();
    expect(other.outlineStill).toBeNull();
    expect(other.songCopyAssetId).toBe("a9");
  });
});
