import { describe, expect, it } from "vitest";
// @ts-expect-error the worker's fixture is plain JavaScript with no declaration file
import { MATTE_ID, TAKE_ID, guideReport, guideSpec } from "../../../workers/blender/__fixtures__/shotGuideReport.mjs";
import { JOB_GONE, anyShotGuideActive, checkGuideText, hasTakeCard, shotGuideBadge, shotGuideRender, shotGuideState, shotLabel, takeCardAssetIds, takeCardRefusal, type ShotGuideRow } from "./shotGuideJob";

type Rec = Record<string, unknown>;
const spec = guideSpec() as Rec;
/** The report as AVT stores it: the worker's numbers, and where the files were filed. */
const stored = (over: Rec = {}, outputs: Rec = {}) => ({
  ...(guideReport(guideSpec(), over) as Rec),
  outputs: { bucket: "project-exports", clip: { path: "u/p/guides/g1/j1/guide.mp4", asset_id: "a1" }, stills: [], song_copy_asset_id: null, ...outputs },
});
const guide = (over: Partial<ShotGuideRow> = {}): ShotGuideRow => ({ id: "g1", name: "B1 push in", status: "complete", spec_revision: 2, rendered_revision: 2, last_job_id: "j1", ...over });

describe("what a shot guide's row says", () => {
  it("is a draft until it is rendered, and says which revision a stored render is of", () => {
    expect(shotGuideState(null, null)).toEqual({ phase: "draft", active: false, line: "No guide yet." });
    expect(shotGuideState(guide({ status: "draft", spec_revision: 1, rendered_revision: null }), null)).toEqual({ phase: "draft", active: false, line: "Spec revision 1 is saved and not rendered yet." });
    expect(shotGuideState(guide({ status: "draft", spec_revision: 3 }), null).line).toBe("Spec revision 3 is saved and not rendered yet. The clip below is of revision 2.");
    expect(shotGuideState(guide(), null)).toEqual({ phase: "complete", active: false, line: "Rendered at spec revision 2. The clip below is the guide, not the final picture." });
  });

  it("follows the render on the Studio and stops asking when it ends", () => {
    expect(shotGuideState(guide({ status: "queued" }), null)).toMatchObject({ phase: "queued", active: true, line: "Waiting for the Studio worker…" });
    expect(shotGuideState(guide({ status: "queued" }), { status: "rendering", progress: 0.1 })).toMatchObject({ phase: "rendering", line: "The Studio is rendering the guide (10%)…" });
    expect(shotGuideState(guide({ status: "rendering" }), { status: "rendering", progress: 0.424 })).toMatchObject({ phase: "rendering", active: true, line: "The Studio is rendering the guide (42%)…" });
    expect(shotGuideState(guide({ status: "rendering" }), { status: "rendering", progress: 0 }).line).toBe("The Studio is rendering the guide…");
    expect(shotGuideState(guide({ status: "rendering" }), { status: "complete" })).toMatchObject({ phase: "rendering", active: true, line: "The Studio has finished rendering; saving the result…" });
    // the job can stop before the guide's row hears of it
    expect(shotGuideState(guide({ status: "rendering" }), { status: "failed", error: "Failed. Blender could not start" })).toEqual({ phase: "failed", active: false, line: "Failed. Blender could not start." });
    expect(shotGuideState(guide({ status: "queued" }), { status: "cancelled" })).toMatchObject({ phase: "failed", active: false, line: "Failed. The render was cancelled. Render it again." });
    expect(shotGuideState(guide({ status: "failed", error: "him: the take has 131 frames and its matte 130" }), null).line).toBe("Failed. him: the take has 131 frames and its matte 130.");
    expect(shotGuideState(guide({ status: "failed", error: null }), null).line).toBe("Failed. The Studio gave no reason. Render it again.");
    // a guide that waits on a job whose row is not there has nothing to wait for
    const gone = { phase: "failed", active: false, line: "Its render is gone: the job is not in the queue any more. Nothing was rendered. Render it again." };
    expect(shotGuideState(guide({ status: "queued" }), { status: JOB_GONE })).toEqual(gone);
    expect(shotGuideState(guide({ status: "rendering" }), { status: JOB_GONE })).toEqual(gone);
    expect(anyShotGuideActive([guide({ status: "queued" })], () => ({ status: JOB_GONE }))).toBe(false);
    // a guide that is not waiting is not asked about its job
    expect(shotGuideState(guide(), { status: JOB_GONE }).phase).toBe("complete");
    expect(anyShotGuideActive([guide(), guide({ id: "g2", status: "queued" })], () => null)).toBe(true);
    expect(anyShotGuideActive([guide(), guide({ id: "g2", status: "rendering" })], () => ({ status: "failed" }))).toBe(false);
  });

  it("puts a word on the badge that does not say more than the row does", () => {
    expect((["draft", "queued", "rendering", "complete", "failed"] as const).map(shotGuideBadge)).toEqual(["not rendered", "waiting", "rendering", "rendered", "failed"]);
  });

  it("knows a guide with his take on a card from its people", () => {
    expect(hasTakeCard(spec.people)).toBe(true);
    expect(hasTakeCard([{ name: "guard", kind: "stand_in", at: [0, 0, 0] }])).toBe(false);
    expect(hasTakeCard(undefined)).toBe(false);
    expect(hasTakeCard("take_card")).toBe(false);
  });

  it("names a shot by its place on the song, not by a number", () => {
    expect(shotLabel("438c8d59-0000-4000-8000-000000000000", { timestamp_start: 24.886, timestamp_end: 92.9 })).toBe("Shot 438c8d59, song 0:24.9 to 1:32.9");
    expect(shotLabel("438c8d59-0000-4000-8000-000000000000", null)).toBe("Shot 438c8d59");
    expect(shotLabel(null, null)).toBe("Shot unknown");
  });
});

describe("what a stored render shows", () => {
  it("is nothing until a render has been accepted", () => {
    expect(shotGuideRender(null)).toBeNull();
    expect(shotGuideRender({ rendered_revision: null, report: stored() })).toBeNull();
    expect(shotGuideRender({ rendered_revision: 2, report: null })).toBeNull();
  });

  it("reads the clip, the song copy and the warnings off the report's numbers", () => {
    const got = shotGuideRender({ rendered_revision: 2, clip_path: "u/p/guides/g1/j1/guide.mp4", report: stored({}, { song_copy_asset_id: "a9" }) });
    expect(got).toMatchObject({ revision: 2, frames: 12, width: 720, height: 1280, clip: { bucket: "project-exports", path: "u/p/guides/g1/j1/guide.mp4" }, songCopyAssetId: "a9" });
    // the fixture's camera ends 32 degrees off the card's front; its face is 80 px on frame 1 and grows 4 px a frame; its take has 10 frames for a guide of 12
    expect(got?.warnings).toEqual([
      "him: the card is seen from more than 20 degrees off its front on 3 of 12 frames (most 32.1 degrees). A card is one flat view of the take.",
      "him: the face is under 96 pixels wide on 4 of 12 frames (least 80). A mouth check on a redraw is not valid there.",
      "him: the take's last frame is held for 2 frames.",
    ]);
    expect(got?.headline).toBe("The guide rendered 12 frames. 3 things to know; none of them changed the move.");
    // what the fixture's render left out is said apart from the warnings
    expect(got?.notes).toEqual(["A guide reads no texture file. This material is drawn as a flat colour: flagstone."]);
    // the report's own sentences are not read
    expect(got?.warnings.join(" ")).not.toMatch(/the take has 10 frames and the guide 12/);
  });

  it("says every kind of warning in a sentence", () => {
    const report = stored({ void: { frames: [{ frame: 3, void: 9216 }], worst: { frame: 3, void_share: 0.01 } }, inside_frames: [{ frame: 5, object: "rail_post" }], under_ground_frames: [[7, 8]] }) as Rec;
    const him = (report.people as Rec[])[0];
    him.angle = { warn_past: 20, warn_frames: [[1, 4]], behind_frames: [[11, 12]], most: 134.25 };
    (him.take as Rec).source = { fps: 29.97 };
    const lines = shotGuideRender({ rendered_revision: 1, report })?.warnings ?? [];
    expect(lines).toEqual([
      "1 of 12 frames show void, where the set has nothing (most on frame 3: 1.00% of the frame).",
      "The camera stands inside an object, or cuts into one, on 1 of 12 frames (rail_post).",
      "The camera is under the ground on 2 of 12 frames (7 to 8).",
      "him: the card is seen from more than 20 degrees off its front on 6 of 12 frames, and from behind on 2 (most 134.3 degrees). A card is one flat view of the take.",
      "him: the face is under 96 pixels wide on 4 of 12 frames (least 80). A mouth check on a redraw is not valid there.",
      "him: the take's last frame is held for 2 frames.",
      "him: the take is 29.97 frames a second and a guide is 24. The card shows one take frame on each guide frame, so the take plays at 0.80 of its own speed. Nothing was changed: a take exported at 24 frames a second plays at its own speed.",
    ]);
  });

  it("says the worker's angle was another one, and what could not be measured or was left out", () => {
    const report = stored() as Rec;
    const him = (report.people as Rec[])[0];
    him.angle = { warn_past: 20, warn_frames: [], behind_frames: [], most: 12, differs_frames: [[9, 10]], differs_count: 2, differs_most: 1.4 };
    (him.face as Rec).unmeasured_frames = [[2, 3], [7, 7]];
    (report.set as Rec).textures_left_out = ["flagstone", "roof_tile"];
    const got = shotGuideRender({ rendered_revision: 1, report });
    expect(got?.warnings[0]).toBe("him: the worker's own angle to the card was not the one AVT worked out on 2 of 12 frames (1.4 degrees apart at most). AVT's is the one kept.");
    expect(got?.notes).toEqual([
      "him: the face's width could not be measured on 3 of 12 frames (2 to 3, 7). Nothing says whether the face is under 96 pixels there.",
      "A guide reads no texture file. These materials are drawn as a flat colour: flagstone, roof_tile.",
    ]);
    // what the guide left out of its set is one more note, said from the report's names and its count, not from its sentence
    (report.set as Rec).left_out = { names: ["cushion", "rack_L"], objects: 4, words: "something a worker wrote" };
    expect(shotGuideRender({ rendered_revision: 1, report })?.notes).toEqual([
      "him: the face's width could not be measured on 3 of 12 frames (2 to 3, 7). Nothing says whether the face is under 96 pixels there.",
      "A guide reads no texture file. These materials are drawn as a flat colour: flagstone, roof_tile.",
      "Left out of this render, as the guide asks: cushion, rack_L. That is 4 drawn objects fewer than the plan lays out. The plan is not changed.",
    ]);
    // it is a note, never a warning: it changed what was drawn because the guide asked
    expect(shotGuideRender({ rendered_revision: 1, report })?.warnings.join(" ")).not.toMatch(/Left out/);
    for (const none of [{ names: [], objects: 0 }, { names: "cushion" }, null, "cushion"]) {
      (report.set as Rec).left_out = none;
      expect(shotGuideRender({ rendered_revision: 1, report })?.notes).toHaveLength(2);
    }
    delete (report.set as Rec).left_out;
    // nothing left out and everything measured: no note
    (him.face as Rec).unmeasured_frames = [];
    (report.set as Rec).textures_left_out = [];
    expect(shotGuideRender({ rendered_revision: 1, report })?.notes).toEqual([]);
    expect(shotGuideRender({ rendered_revision: 1, report: { ...report, set: null, people: "x" } })?.notes).toEqual([]);
  });

  it("says so when there is nothing to warn about, and falls back to the report for the clip", () => {
    const report = stored() as Rec;
    report.people = [];
    const got = shotGuideRender({ rendered_revision: 4, clip_path: null, report });
    expect(got).toMatchObject({ warnings: [], headline: "The guide rendered 12 frames with nothing to warn about.", clip: { bucket: "project-exports", path: "u/p/guides/g1/j1/guide.mp4" }, songCopyAssetId: null });
  });
});

describe("the spec text as the editor reads it", () => {
  it("passes the fixture guide and says what is in it", () => {
    expect(checkGuideText(JSON.stringify(spec))).toEqual({ ok: true, spec, summary: "The spec passes: 12 frames (0.5 s) at 720 by 1280, 2 camera keys, 3 people (1 take card, 2 stand-ins).", takeCard: true });
    const alone = checkGuideText(JSON.stringify({ ...spec, frames: 1, camera: { keys: [{ frame: 1, at: [0, 3, 1], look_at: [0, 0, 1], focal: 35 }] }, people: [] }));
    expect(alone).toMatchObject({ ok: true, summary: "The spec passes: 1 frame (0.042 s) at 720 by 1280, 1 camera key, no people.", takeCard: false });
  });

  it("says what is wrong in plain sentences, every one of them", () => {
    expect(checkGuideText("  ")).toEqual({ ok: false, errors: ["Paste the guide here: JSON, guide format version 1."] });
    expect(checkGuideText("{ nope")).toMatchObject({ ok: false, errors: [expect.stringMatching(/^This is not JSON yet: /)] });
    expect(checkGuideText("[]")).toEqual({ ok: false, errors: ["The guide must be a record."] });
    const bad = checkGuideText(JSON.stringify({ ...spec, version: 2, frames: 0, look: "real" }));
    expect(bad).toEqual({
      ok: false,
      errors: ["guide.look is not a field of the guide here. The fields are: version, name, note, set, shot_id, frames, size, camera, people, props.", "version must be 1.", "frames must be between 1 and 480."],
    });
    // none is held back: thirty keys with no lens are thirty sentences
    const keys = Array.from({ length: 30 }, (_, i) => ({ frame: i + 1, at: [0, 3, 1], look_at: [0, 0, 1] }));
    const many = checkGuideText(JSON.stringify({ ...spec, frames: 30, camera: { keys } }));
    expect(!many.ok && many.errors).toHaveLength(30);
    expect(!many.ok && many.errors[29]).toBe("camera.keys[29].focal is missing.");
  });
});

describe("a take card's two assets, said before a save", () => {
  it("lists each card's take and matte once", () => {
    expect(takeCardAssetIds(spec)).toEqual([TAKE_ID, MATTE_ID]);
    expect(takeCardAssetIds({ ...spec, people: [] })).toEqual([]);
  });

  it("passes two videos of the project", () => {
    expect(takeCardRefusal(spec, [{ id: TAKE_ID, asset_type: "reference_video" }, { id: MATTE_ID.toUpperCase(), asset_type: "edited_clip" }])).toBeNull();
    expect(takeCardRefusal(spec, [{ id: TAKE_ID, asset_type: "generated_clip" }, { id: MATTE_ID, asset_type: "generated_clip" }])).toBeNull();
    expect(takeCardRefusal({ ...spec, people: [] }, [])).toBeNull();
  });

  it("refuses one that is missing or is not a video, naming the card and the asset", () => {
    expect(takeCardRefusal(spec, [{ id: MATTE_ID, asset_type: "edited_clip" }])).toBe(
      `The guide was not saved. Card him: its take (take_asset_id ${TAKE_ID}) was not found in this project. A take card's take and its matte are each a video in this project: upload the file to the project, then name its id.`,
    );
    expect(takeCardRefusal(spec, [{ id: TAKE_ID, asset_type: "reference_video" }, { id: MATTE_ID, asset_type: "reference_image" }])).toBe(
      `The guide was not saved. Card him: its matte (matte_asset_id ${MATTE_ID}) is not a video (it is reference image). A take card's take and its matte are each a video in this project.`,
    );
    expect(takeCardRefusal(spec, [{ id: TAKE_ID, asset_type: "audio" }, { id: MATTE_ID, asset_type: null }])).toMatch(/Card him: its take .* is not a video \(it is audio\)/);
    expect(takeCardRefusal(spec, [{ id: TAKE_ID, asset_type: "edited_clip" }, { id: MATTE_ID, asset_type: null }])).toMatch(/its matte .* is not a video \(it is an asset with no type\)/);
  });
});
