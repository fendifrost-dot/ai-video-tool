import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { acceptMaskIn, maskInMatchesJob, PLATE_TYPES as EDGE_PLATE_TYPES } from "../../../supabase/functions/_shared/maskInJob.ts";
import { FINISH_BOUNDS, FINISH_DEFAULTS, MASK_IN_JOB_GONE, MASK_IN_WORDS, PLATE_TYPES, anyMaskInActive, checkMaskIn, faceWords, maskInBadge, maskInGuideRefusal, maskInRender, maskInState, plateRefusal, type MaskInRow } from "./maskInJob";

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
    ],
    song_copy_asset_id: null,
    ...outputs,
  },
});
const row = (over: Partial<MaskInRow> = {}): MaskInRow => ({ id: "m1", guide_id: "g1", spec_revision: 2, plate_asset_id: PLATE, status: "queued", job_id: "j1", ...over });

describe("what a mask-in's row says", () => {
  it("says what a mask-in is and what it is not, in words that never call it 3D or approved", () => {
    expect(MASK_IN_WORDS).toMatch(/His pixels are laid, not redrawn/);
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
    expect(checkMaskIn(PLATE, "blend", { grain: "lots" })).toEqual({ ok: false, errors: ["grain must be a number.", "options.frame_map must be one of index, nearest, or left out."] });
    // the numbers in grey are the worker's, and the wrap stops where the problem index stops it
    expect(FINISH_DEFAULTS).toEqual({ edge_colour: 3, edge_tween: 6, wrap: 0.15, grain: 1.7, grain_size: 0.9, vignette: 0 });
    expect(FINISH_BOUNDS.wrap).toEqual([0, 0.15]);
    expect(Object.keys(FINISH_BOUNDS)).toEqual(Object.keys(FINISH_DEFAULTS));
  });

  it("refuses a plate that is not a video of this project, by the same list the worker API holds", () => {
    expect(PLATE_TYPES).toEqual(EDGE_PLATE_TYPES);
    for (const type of PLATE_TYPES) expect(plateRefusal(PLATE, { id: PLATE, asset_type: type })).toBeNull();
    expect(plateRefusal(PLATE, null)).toBe(`The mask-in was not queued. The plate (${PLATE}) was not found in this project. A plate is a video in this project: upload the file to the project, then name its id.`);
    expect(plateRefusal(PLATE, { id: PLATE, asset_type: "reference_image" })).toBe(`The mask-in was not queued. The plate (${PLATE}) is not a video (it is reference image). A plate is a video in this project.`);
    expect(plateRefusal(PLATE, { id: PLATE, asset_type: null })).toMatch(/it is an asset with no type/);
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
    expect(render.headline).toMatch(/^He is laid over the plate on 6 frames\. Inside the solid core of his matte the composite is his card to the level \(0 of 255 apart/);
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
    // the clip's path is the row's own first; a report with no still gives none
    const other = maskInRender({ status: "complete", clip_path: null, report: stored({ stills: [], song_copy_asset_id: "a9" }) })!;
    expect(other.clip?.path).toBe("u/p/guides/g1/mask-ins/j1/mask_in.mp4");
    expect(other.headStill).toBeNull();
    expect(other.songCopyAssetId).toBe("a9");
  });
});
