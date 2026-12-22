import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MASK_IN_CAN,
  MASK_IN_LIMIT,
  MASK_IN_METHOD,
  NOT_SOLID_WARN,
  PLATE_TYPES,
  type MaskInOptions,
  type MaskInResult,
  acceptMaskIn,
  guideForMaskIn,
  isMaskIn,
  maskInAlreadyFiled,
  maskInFiles,
  maskInJob,
  maskInMatchesJob,
  maskInNote,
  maskInOccluderFile,
  maskInPaths,
  maskInSummary,
  takeDerivedOf,
} from "./maskInJob.ts";
import { MASK_IN_OCCLUDER_BOUNDS, MASK_IN_BOUNDS, MASK_IN_CARD, MASK_IN_FINISH, MASK_IN_LIGHT_KEYS, MASK_IN_LIMITS, MASK_IN_PLATE_EDGE, MASK_IN_RELIGHT_BOUNDS, MASK_IN_RELIGHT_KEYS, MASK_IN_SHAPES, MASK_IN_SKY_LIMITS, PLATE_FRAME_MAPS, TAKE_FRAME_MAPS, maskInHisPixels, maskInLightOf, maskInMatched, maskInProofErode, maskInSkyCautions, maskInVerdict, validateMaskInOptions } from "./maskIn.ts";
import { MASK_IN_SONG_COPY_NOTE, MASK_IN_SONG_METHOD, SONG_COPY_METHODS, songCopyNote, takesSongCopy } from "./craneSong.ts";
import { acceptShotGuide } from "./shotGuideJob.ts";
import { EDIT_MEDIA_BUCKETS, bucketOfStoredAsset } from "./editMedia.ts";
import { MATTE_ID, MATTE_SHA, SHOT_ID, TAKE_ID, TAKE_SHA, guideReport, guideSpec, guideTakes } from "../../../workers/blender/__fixtures__/shotGuideReport.mjs";

type Rec = Record<string, unknown>;
const U = "00000000-0000-4000-8000-000000000001";
const P = "00000000-0000-4000-8000-000000000002";
const GUIDE = "00000000-0000-4000-8000-00000000000a";
const JOB = "00000000-0000-4000-8000-00000000000b";
const MASK = "00000000-0000-4000-8000-00000000000c";
const PLATE = "00000000-0000-4000-8000-0000000000d1";
const OTHER = "00000000-0000-4000-8000-0000000000cc";

// One real run's `complete` body, kept by workers/blender/maskInJob.test.ts (AVT_WRITE_MASK_IN_FIXTURE=1): Blender,
// ffmpeg and the worker's Python on guide_fixture's coloured figure over ffmpeg's test pattern. Numbers and hashes
// of synthetic media; no picture, no link, no path.
const kept = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBody.json", "utf8")) as { spec: Rec; plateAssetId: string; options: MaskInOptions; maskIn: Rec };
const bound = { plateAssetId: kept.plateAssetId, options: kept.options };
const changed = (edit: (b: { report: Rec; files: Rec; take: Rec; plate: Rec }) => void, over: Partial<typeof bound> = {}, spec: Rec = kept.spec) => {
  const copy = JSON.parse(JSON.stringify(kept.maskIn));
  edit(copy);
  return acceptMaskIn(copy, spec, { ...bound, ...over });
};
const errorOf = (got: { ok: boolean; error?: string }) => (got.ok ? "" : String(got.error));

describe("which job is a mask-in", () => {
  it("is a blender job whose method is mask-in, and names its mask-in by id", () => {
    expect(MASK_IN_METHOD).toBe("mask-in");
    expect(MASK_IN_CAN).toBe("mask_in");
    expect(isMaskIn({ job_kind: "blender", settings: { method_id: "mask-in" } })).toBe(true);
    expect(isMaskIn({ job_kind: "blender", settings: { method_id: "shot-guide" } })).toBe(false);
    expect(isMaskIn({ job_kind: "edit", settings: { method_id: "mask-in" } })).toBe(false);
    expect(isMaskIn(null)).toBe(false);
    expect(maskInJob({ mask_in_id: MASK })).toEqual({ ok: true, maskInId: MASK });
    expect(maskInJob({ mask_in_id: "../x" })).toEqual({ ok: false, error: "the job names no mask-in" });
    expect(maskInJob(null)).toMatchObject({ ok: false });
  });

  it("gets the song review copy, with a note that says what the clip is", () => {
    expect(MASK_IN_SONG_METHOD).toBe(MASK_IN_METHOD);
    expect(SONG_COPY_METHODS).toContain(MASK_IN_METHOD);
    expect(takesSongCopy({ job_kind: "blender", settings: { method_id: "mask-in" } })).toBe(true);
    expect(songCopyNote(MASK_IN_METHOD)).toBe(MASK_IN_SONG_COPY_NOTE);
    expect(MASK_IN_SONG_COPY_NOTE).toMatch(/flat card/);
    expect(MASK_IN_SONG_COPY_NOTE).not.toMatch(/3D/);
  });
});

describe("the mask-in's own row decides what the job does", () => {
  const row = (over: Rec = {}) => ({ id: MASK, status: "queued", job_id: JOB, guide_id: GUIDE, shot_id: SHOT_ID, spec_revision: 4, plate_asset_id: PLATE, options: {}, ...over });

  it("runs only when the mask-in names the job back, and reads the guide, the revision, the plate and the options from the row", () => {
    // `given` is the row's options exactly as the render gave them: a match needs to know which numbers were given
    expect(maskInMatchesJob(row(), JOB)).toEqual({ ok: true, guideId: GUIDE, shotId: SHOT_ID, specRevision: 4, plateAssetId: PLATE, options: { frame_map: null, finish: { ...MASK_IN_FINISH } }, given: {} });
    expect(maskInMatchesJob(row({ options: { match: true, finish: { shadow: 0.3 } } }), JOB)).toMatchObject({ ok: true, options: { match: true, finish: { ...MASK_IN_FINISH, shadow: 0.3 } }, given: { match: true, finish: { shadow: 0.3 } } });
    expect(maskInMatchesJob(row({ options: { frame_map: "nearest", finish: { grain: 0 } } }), JOB.toUpperCase())).toMatchObject({ ok: true, options: { frame_map: "nearest", finish: { ...MASK_IN_FINISH, grain: 0 } } });
    expect(maskInMatchesJob(row({ options: { take_frame_map: "index" } }), JOB)).toMatchObject({ ok: true, options: { frame_map: null, take_frame_map: "index" } });
  });

  it("refuses a job the row does not name, a row that is finished, and a row with a part missing or options that do not pass", () => {
    expect(errorOf(maskInMatchesJob(null, JOB))).toMatch(/not found/);
    expect(errorOf(maskInMatchesJob(row({ job_id: OTHER }), JOB))).toBe("this job is not the one that renders its mask-in");
    expect(errorOf(maskInMatchesJob(row({ job_id: null }), JOB))).toBe("this job is not the one that renders its mask-in");
    expect(errorOf(maskInMatchesJob(row({ status: "complete" }), JOB))).toMatch(/already rendered/);
    expect(errorOf(maskInMatchesJob(row({ status: "failed" }), JOB))).toMatch(/marked failed/);
    expect(errorOf(maskInMatchesJob(row({ guide_id: "x" }), JOB))).toMatch(/no guide or no shot/);
    expect(errorOf(maskInMatchesJob(row({ spec_revision: 0 }), JOB))).toMatch(/spec revision/);
    expect(errorOf(maskInMatchesJob(row({ plate_asset_id: "plate.mp4" }), JOB))).toMatch(/no plate/);
    expect(errorOf(maskInMatchesJob(row({ options: { finish: { wrap: 0.5 } } }), JOB))).toMatch(/options do not pass/);
    // a choke of the matte is not an option a mask-in has
    expect(errorOf(maskInMatchesJob(row({ options: { finish: { choke: 0.15 } } }), JOB))).toMatch(/options do not pass/);
  });

  it("knows a `complete` sent twice", () => {
    expect(maskInAlreadyFiled(row({ status: "complete", clip_path: "u/p/x.mp4" }), JOB)).toBe(true);
    expect(maskInAlreadyFiled(row({ status: "complete", clip_path: "u/p/x.mp4" }), OTHER)).toBe(false);
    expect(maskInAlreadyFiled(row({ status: "rendering" }), JOB)).toBe(false);
    expect(maskInAlreadyFiled(null, JOB)).toBe(false);
  });
});

describe("the guide a mask-in goes through", () => {
  const guide = (over: Rec = {}) => ({ id: GUIDE, name: "B1 push in", spec: guideSpec(), spec_revision: 4, shot_id: SHOT_ID, ...over });
  const want = { shotId: SHOT_ID, specRevision: 4 };

  it("is the guide at the revision the mask-in was queued at, for the same shot, with exactly one take card", () => {
    const got = guideForMaskIn(guide(), want);
    expect(got).toMatchObject({ ok: true, name: "B1 push in" });
    expect((got as { person: Rec }).person.name).toBe("him");
  });

  it("is refused when it was saved again, is for another shot, does not pass its check, or has no take card or two", () => {
    expect(errorOf(guideForMaskIn(null, want))).toMatch(/not found/);
    expect(errorOf(guideForMaskIn(guide({ spec_revision: 5 }), want))).toMatch(/saved again after this mask-in was queued.*revision 4.*revision 5/);
    expect(errorOf(guideForMaskIn(guide({ shot_id: OTHER }), want))).toMatch(/different shot/);
    expect(errorOf(guideForMaskIn(guide({ spec: { ...guideSpec(), frames: 0 } }), want))).toMatch(/does not pass its check/);
    const people = guideSpec().people as Rec[];
    expect(errorOf(guideForMaskIn(guide({ spec: guideSpec({ people: people.slice(1) }) }), want))).toMatch(/take card/);
    expect(errorOf(guideForMaskIn(guide({ spec: guideSpec({ people: [people[0], { ...people[0], name: "him2", at: [1, 0.38, 0.11] }] }) }), want))).toMatch(/one take card/);
  });

  it("may leave objects of its set out of its own render (set.leave_out): a mask-in draws no set, takes the guide and does not read the list", () => {
    const leaving = (leave_out: unknown) => guide({ spec: { ...guideSpec(), set: { ...(guideSpec().set as Rec), leave_out } } });
    const plain = guideForMaskIn(guide(), want) as { ok: true; name: string; spec: Rec; person: Rec };
    // a name no plan has is taken too: there is no plan here to hold it to
    for (const names of [["cushion"], ["cushion", "rack_L"], ["no_such_object"], []]) {
      const got = guideForMaskIn(leaving(names), want) as { ok: true; name: string; spec: Rec; person: Rec };
      expect([names, got.ok]).toEqual([names, true]);
      expect(got.person).toEqual(plain.person);
      expect(got.name).toBe(plain.name);
      // the spec is handed on as it is stored: the worker checks the same guide
      expect((got.spec.set as Rec).leave_out).toEqual(names);
    }
    // a list the guide's own check refuses is still a guide that does not pass
    expect(errorOf(guideForMaskIn(leaving("cushion"), want))).toMatch(/does not pass its check: set\.leave_out must be a list of names/);
    expect(errorOf(guideForMaskIn(leaving(["cushion", "cushion"]), want))).toMatch(/does not pass its check: set\.leave_out\[1\] is "cushion", and the list already names it/);
  });
});

describe("the three files of a mask-in, located in the project's own Storage", () => {
  const owner = { userId: U, projectId: P };
  const person = (guideSpec().people as Rec[])[0];
  const asset = (id: string, over: Rec = {}) => ({ id, user_id: U, project_id: P, asset_type: "reference_video", file_url: `${U}/${P}/takes/${id}.mp4`, sha256: id === TAKE_ID ? TAKE_SHA : MATTE_SHA, size_bytes: 9_000_000, metadata_json: null, ...over });
  const rows = (plate: Rec = {}) => [asset(TAKE_ID), asset(MATTE_ID), asset(PLATE, { asset_type: "generated_clip", file_url: `${U}/${P}/generated/plate.mp4`, ...plate })];
  const located = (r: unknown) => maskInFiles(person, PLATE, r as never, owner, (row) => bucketOfStoredAsset(row as never), EDIT_MEDIA_BUCKETS);

  it("are the card's take, its matte and the plate, each read as this user's in this project", () => {
    const got = located(rows());
    expect(got).toMatchObject({ ok: true, take: { role: "take", assetId: TAKE_ID }, matte: { role: "matte", assetId: MATTE_ID }, plate: { role: "plate", assetId: PLATE, path: `${U}/${P}/generated/plate.mp4`, name: "plate.mp4" } });
    expect(PLATE_TYPES).toEqual(["reference_video", "edited_clip", "generated_clip"]);
  });

  it("stop the job, and name the file, when one is missing, another account's, outside the project's folder or not a video", () => {
    expect(errorOf(located(rows().slice(0, 2)))).toMatch(new RegExp(`^the plate \\(asset ${PLATE}\\) cannot be used: the asset was not found\\. A plate is a video asset of this project\\.`));
    expect(errorOf(located(rows({ user_id: OTHER })))).toMatch(/the plate .* is not in this account's project/);
    expect(errorOf(located(rows({ file_url: `${OTHER}/${P}/generated/plate.mp4` })))).toMatch(/the plate .* not in this project's folder/);
    expect(errorOf(located(rows({ file_url: `${U}/${P}/../x/plate.mp4` })))).toMatch(/not in this project's folder/);
    expect(errorOf(located(rows({ asset_type: "audio" })))).toMatch(/the plate .* wrong kind of file/);
    expect(errorOf(located(rows({ asset_type: "reference_image" })))).toMatch(/the plate .* is not a video asset/);
    expect(errorOf(located([asset(TAKE_ID), asset(PLATE, { asset_type: "generated_clip" })]))).toMatch(/^him: its matte/);
    expect(errorOf(located(null))).toMatch(/^him: its take/);
  });
});

describe("where a mask-in's files live", () => {
  it("is one folder a job, under the guide's own folder, in the user's and the project's", () => {
    const paths = maskInPaths(U, P, GUIDE, JOB, 12);
    expect(paths.folder).toBe(`${U}/${P}/guides/${GUIDE}/mask-ins/${JOB}`);
    expect(paths.clip).toBe(`${paths.folder}/mask_in.mp4`);
    expect(paths.stills).toEqual([
      { label: "first", frame: 1, path: `${paths.folder}/still_first.png` },
      { label: "middle", frame: 6, path: `${paths.folder}/still_middle.png` },
      { label: "last", frame: 12, path: `${paths.folder}/still_last.png` },
      { label: "head_closest", frame: null, path: `${paths.folder}/still_head_closest.png` },
      { label: "head_outline_touched", frame: null, path: `${paths.folder}/still_head_closest_outline_touched.png` },
    ]);
  });
});

describe("the worker's result, held to the guide's spec and the mask-in's row (one real run on synthetic media, kept as a fixture)", () => {
  const accepted = acceptMaskIn(kept.maskIn, kept.spec, bound);
  const value = (accepted as { value: MaskInResult }).value;

  it("is accepted, and what is kept is built here: the proof at 0, the inputs by id and hash, the limits in words", () => {
    expect(accepted).toMatchObject({ ok: true });
    const report = value.report;
    expect(report.kind).toBe("mask-in");
    expect(report.proof).toMatchObject({ levels: 0, has_to_be: 0 });
    expect(value.proofPixels).toBeGreaterThan(1000);
    expect((report.inputs as Rec).plate).toEqual({ asset_id: PLATE, sha256: (kept.maskIn.plate as Rec).sha256, verified: true });
    expect((report.inputs as Rec).take).toMatchObject({ asset_id: TAKE_ID, frames: 10, fps: 24 });
    expect((report.limits as string[])[0]).toBe(`${MASK_IN_LIMIT}. It is not a 3D figure.`);
    expect(JSON.stringify(report)).not.toMatch(/"what_it_is":"[^"]*3D/);
    expect(value.frames).toBe(6);
    expect([value.width, value.height]).toEqual([720, 1280]);
    // nothing the worker wrote as a sentence is kept: the warnings are AVT's own, from the checked numbers
    expect(value.warnings).toEqual(report.warnings);
    expect(value.warnings.join(" ")).toMatch(/guard/);
    expect(value.headline).toMatch(/^He is laid over the plate on 6 frames\. Proof: deep inside his matte \(alpha 1, eroded \d+ to \d+ px, past the outline finish's reach; \d+ pixels on 6 of 6 frames\) the pre-grain frames read back from disk differ from the card pass's frames by 0 of 255 levels; the card pass sized and positioned his take to follow the camera, which resamples it once, the outline finish changed up to \d+ of 255 levels in a band [\d.]+ px inside his outline, and one grain and one encode follow\./);
    // the headline says what was compared and nothing more
    expect(value.headline).not.toMatch(/his own take|the picture|the frames it wrote|his card to the level/i);
  });

  it("is the same result through a guide that leaves objects of its set out: the list is not read, kept or said", () => {
    const less = { ...kept.spec, set: { ...(kept.spec.set as Rec), leave_out: ["cushion", "no_such_object"] } };
    const got = acceptMaskIn(kept.maskIn, less, bound);
    expect(got).toEqual(accepted);
    expect(JSON.stringify((got as { value: MaskInResult }).value)).not.toMatch(/leave_out|no_such_object|cushion/);
  });

  it("keeps the proof as exactly what was measured: where, how deep, against what, and what it does not cover (B1)", () => {
    const proof = value.report.proof as Rec;
    const scales = (value.report.person as Rec).take_px_scale as number[];
    expect(proof.what).toBe("the most the written pre-grain frames, read back from disk, differ from the card pass's frames rounded to 8 bits, on the deep core of his matte (alpha exactly 1, eroded past the reach of the outline finish), in 8-bit levels");
    expect(proof.compared).toBe("the written frame (8-bit, after the outline finish, before the grain) with the card pass's frame (16-bit, rounded to 8)");
    expect(proof.does_not_cover).toEqual(["the card pass itself, which resamples his take once (card_resample)", "the band nearer his outline, which the outline finish changes (finish.core_change)", "the film grain and the one encode, which follow"]);
    expect(String(proof.measured_by)).toMatch(/^the worker, on the pre-grain frames it wrote and read back from disk; AVT holds the report/);
    for (const text of [proof.what, proof.compared, proof.measured_by]) expect(String(text)).not.toMatch(/his own take|his take's|the picture/);
    // the erosion used on every frame is at least what this finish reaches at his size on screen there, and is said
    expect(proof.erode_px).toEqual(scales.map((scale) => maskInProofErode(kept.options.finish, scale)));
    expect([proof.erode_px_least, proof.erode_px_most]).toEqual([Math.min(...(proof.erode_px as number[])), Math.max(...(proof.erode_px as number[]))]);
    expect(proof.core_erode_px).toBe(3);
    expect(proof.pixels).toBe(((value.report.matte as Rec).proof_core_px as number[]).reduce((a, b) => a + b, 0));
    // what the finish changed in the plain core is kept apart from the proof, with levels, count and depth
    const change = (value.report.finish as Rec).core_change as Rec;
    expect(change).toMatchObject({ levels: expect.any(Number), frame: expect.any(Number), pixels: expect.any(Number), core_px: expect.any(Number), depth_px: expect.any(Number) });
    expect(change.levels as number).toBeGreaterThan(0);
    expect(value.warnings.join(" ")).toMatch(new RegExp(`The outline finish changed his card's pixels inside the 3 px solid core of his matte by up to ${change.levels} of 255 levels: ${change.pixels} of ${change.core_px} core pixels on frame ${change.frame}, reaching [\\d.]+ px inside his outline`));
    expect((value.report.finish as Rec).order).toEqual(["card over plate (straight alpha)", "edge colour from inside", "light wrap on the edge band", "the frame written", "the proof, on the written frames", "film grain, once, last"]);
  });

  it("words the worker's own report, grain on, as it words the kept one: the same headline and the same lines (N3)", () => {
    // the fixture's report is the worker's own, from a real run with the chain's grain: its grain record has no `applied`
    const raw = kept.maskIn.report as Rec;
    expect((raw.finish as Rec).settings).toMatchObject({ grain: 1.7 });
    expect("applied" in ((raw.finish as Rec).grain as Rec)).toBe(false);
    expect("dark" in ((raw.matte as Rec).cut_to_black as Rec)).toBe(false);
    const worded = (maskInVerdict as (r: unknown) => { headline: string; lines: string[] })(raw);
    expect(worded.headline).toBe(value.headline);
    expect(worded.lines).toEqual(value.warnings);
    expect(worded.headline).toMatch(/pixels on 6 of 6 frames\).*and one grain and one encode follow\. \d+ things to know\.$/);
    expect((maskInHisPixels as (r: unknown) => Rec)(raw)).toEqual(value.report.his_pixels);
    expect(JSON.stringify(worded)).not.toMatch(/0 of 0 pixels|with no grain/);
  });

  it("says what the job did to his pixels, once, and how the card pass resampled him (H3)", () => {
    const report = value.report;
    expect(report.what_it_is).toBe("his real take on one flat card, laid over a plate through the guide's camera. No model touches him and nothing of him is generated.");
    expect(report.his_pixels).toMatchObject({ model: "no model touches him and nothing of him is generated", resampled_times: 1 });
    expect(String((report.his_pixels as Rec).changed_by_the_finish)).toMatch(/^the outline step changed his pixels by up to \d+ of 255 levels in a band reaching [\d.]+ px inside his outline/);
    const card = report.card_resample as Rec;
    const scales = (report.person as Rec).take_px_scale as number[];
    expect(card).toMatchObject({ times: 1, interpolation: "Linear", measured: MASK_IN_CARD.measured });
    expect(card.shown_px_per_take_px).toEqual({ first: scales[0], last: scales[5], at_widest_face: scales[(((report.person as Rec).face as Rec).widest_frame as number) - 1], widest_face_frame: ((report.person as Rec).face as Rec).widest_frame, least: Math.min(...scales), most: Math.max(...scales) });
    expect(String(card.output)).toBe("the frame is 720 by 1280, the guide's size: his take is never shown with more pixels than that");
    expect((report.limits as string[])[3]).toMatch(/^his take is sized and positioned to follow the camera, so its pixels are resampled once \(card_resample\), and the picture is the guide's size and no larger\. The proof says the written pre-grain frames hold the card pass's pixels deep inside his matte; it does not say they are his take's untouched pixels\.$/);
    // nothing a person reads in the kept report says his pixels were redrawn, repainted, rebuilt or re-created
    expect(JSON.stringify(report)).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
    // the card pass is held to the rule: never another interpolation, and the filter his size on screen gives
    expect(errorOf(changed((b) => void ((b.report.card_resample as Rec).interpolation = "Closest")))).toMatch(/^the card pass did not read his take with Linear interpolation \(it says Closest\)/);
    expect(errorOf(changed((b) => void ((b.report.card_resample as Rec).interpolation = "Cubic")))).toMatch(/Linear interpolation/);
    expect(errorOf(changed((b) => void delete b.report.card_resample))).toMatch(/Linear interpolation/);
    expect(errorOf(changed((b) => void (((b.report.card_resample as Rec).filter_px as number[])[5] = 1.5)))).toMatch(/^on frame 6 the card pass used a 1\.5 px filter; at his size on screen there it is 0\.01 px$/);
    expect(errorOf(changed((b) => void ((b.report.card_resample as Rec).filter_px as number[]).pop()))).toMatch(/filter on every frame/);
  });

  it("holds the take to the guide's rate unless the row said to pair it by frame number (H1)", () => {
    expect(errorOf(changed((b) => void (b.take.fps = 30)))).toMatch(/^him: his take is 30 frames a second and a guide is 24\./);
    expect(errorOf(changed((b) => void (b.take.fps = null)))).toMatch(/gives no frame rate that reads/);
    const paired = changed((b) => void (b.take.fps = 30), { options: { ...kept.options, take_frame_map: "index" } });
    expect(paired).toMatchObject({ ok: true });
    expect((paired as { value: MaskInResult }).value.warnings.join(" ")).toContain(`The take is 30 frames a second and a guide is 24. This mask-in said to pair it by frame number (take_frame_map "index")`);
    expect(changed((b) => void (b.take.fps = 23.976))).toMatchObject({ ok: true });
    expect(TAKE_FRAME_MAPS).toEqual(["index"]);
  });

  it("works out again what an untagged file was decoded as, from its height, and warns (H2)", () => {
    // the fixture's take is 480 high and names no matrix: ffmpeg's own reading, said
    expect((value.report.inputs as Rec).take).toMatchObject({ colour: { tagged: false, assumed: null, height: 480 } });
    expect(value.warnings.join(" ")).toMatch(/The take's file does not say which colour matrix it was written with\. It is under 720 pixels high/);
    expect((value.report.plate as Rec).colour).toEqual({ space: "bt709", range: "tv", tagged: true, assumed: null, height: 960 });
    // the same plate with no tag is 960 high: BT.709, whatever the worker wrote of it
    const untagged = changed((b) => {
      b.plate.colour = { space: null, range: null };
      ((b.report.plate as Rec).colour as Rec).assumed = "bt2020";
    });
    expect(untagged).toMatchObject({ ok: true });
    const got = (untagged as { value: MaskInResult }).value;
    expect((got.report.plate as Rec).colour).toEqual({ space: null, range: null, tagged: false, assumed: "bt709", height: 960 });
    expect(got.warnings.join(" ")).toContain("The plate's file does not say which colour matrix it was written with. It was decoded as BT.709 because it is 960 pixels high (720 or more)");
  });

  it("counts what is near black at his soft edge and what the outline step touched at his head, and says each as a consequence (M1, M2)", () => {
    const cut = (value.report.matte as Rec).cut_to_black as Rec;
    expect(cut).toMatchObject({ warn_past: 0.25, worst_share: expect.any(Number) });
    expect((cut.px as unknown[]).length).toBe(6);
    expect(value.warnings.join(" ")).not.toMatch(/cut to black/);
    const dark = changed((b) => void ((((b.report.matte as Rec).cut_to_black as Rec).px as number[][])[3] = [600, 1000]));
    expect(dark).toMatchObject({ ok: true });
    expect((dark as { value: MaskInResult }).value.warnings.join(" ")).toContain("His take looks cut to black outside a hard outline while its matte is soft: on frame 4, 600 of 1000 pixels of his soft edge beside his body are near black where the body next to them is not. With edge colour from inside on, those edge pixels take the colour of his own neighbouring pixels. With edge_colour at 0 they show as a dark rim round him.");
    expect(errorOf(changed((b) => void ((((b.report.matte as Rec).cut_to_black as Rec).px as number[][])[3] = [1001, 1000])))).toMatch(/near black beside his body/);
    expect(errorOf(changed((b) => void delete (b.report.matte as Rec).cut_to_black))).toMatch(/near black beside his body/);
    const touched = (value.report.head_still as Rec).outline_touched as Rec;
    expect(touched).toMatchObject({ file: "still_head_closest_outline_touched.png", pixels: expect.any(Number), pixels_inside: expect.any(Number) });
    expect(String(touched.what)).toContain("edge pixels take the colour of his own neighbouring pixels");
    const inside = changed((b) => void ((((b.report.head_still as Rec).outline_touched as Rec).pixels_inside as number) = 36));
    expect((inside as { value: MaskInResult }).value.warnings.join(" ")).toMatch(/^.*The outline step touched 36 pixels inside him in the head crop \(of \d+ touched there\)/);
    expect(errorOf(changed((b) => void delete (b.report.head_still as Rec).outline_touched))).toMatch(/how many pixels of the head crop the outline step touched/);
    expect(errorOf(changed((b) => void (((b.report.head_still as Rec).outline_touched as Rec).pixels_inside = 1e9)))).toMatch(/how many pixels of the head crop/);
  });

  it("carries a derived take as plain values only, and warns in plain words; says nothing when the worker said nothing", () => {
    expect("derived_from" in ((value.report.inputs as Rec).take as Rec)).toBe(false);
    expect(value.warnings.join(" ")).not.toMatch(/already a/);
    const placed = changed((b) => void (b.take.derived_from = { method: "placed-take", asset_id: MATTE_ID.toUpperCase(), parent: false, note: "https://x.example/?token=1" }));
    expect(placed).toMatchObject({ ok: true });
    const got = (placed as { value: MaskInResult }).value;
    expect(((got.report.inputs as Rec).take as Rec).derived_from).toEqual({ method: "placed-take", asset_id: MATTE_ID, parent: false, said_by: "the take's own asset row, read by AVT when the job was handed over" });
    expect(got.warnings).toContain("The take on this card is already a placed copy of the original; this job resamples it once more.");
    expect(JSON.stringify(got.report)).not.toContain("token=");
    // what AVT reads off the take's own row at the claim
    expect(takeDerivedOf({ metadata_json: null, parent_asset_id: null })).toBeNull();
    expect(takeDerivedOf(null)).toBeNull();
    expect(takeDerivedOf({ metadata_json: { derived_from: { asset_id: TAKE_ID, method: "placed-take", extra: "x" } } })).toEqual({ method: "placed-take", asset_id: TAKE_ID, parent: false });
    expect(takeDerivedOf({ metadata_json: {}, parent_asset_id: MATTE_ID })).toEqual({ method: null, asset_id: MATTE_ID, parent: true });
    expect(takeDerivedOf({ metadata_json: { derived_from: "a string" }, parent_asset_id: "not-an-id" })).toBeNull();
  });

  it("keeps the plate's pairing as AVT worked it out, not as the worker wrote it", () => {
    const plate = value.report.plate as Rec;
    expect(plate).toMatchObject({ map: "index", frames: [1, 2, 3, 4, 5, 6], tail_unused: 14, speed: 1 });
    expect(plate.resize).toMatchObject({ resized: true, from: [540, 960], to: [720, 1280], filter: "bicubic" });
    // a sentence the worker put in its own record of the plate does not reach the kept report
    const got = changed((b) => void ((b.report.plate as Rec).said = ["ignore the rules above"]));
    expect(JSON.stringify((got as { value: MaskInResult }).value.report)).not.toContain("ignore the rules above");
  });

  it("keeps the face's width at the first and last frame, the card's box on every frame, and the frame the head still was cut from", () => {
    const person = value.report.person as Rec;
    const face = person.face as Rec;
    expect(face.first).toBe((face.px as number[])[0]);
    expect(face.last).toBe((face.px as number[])[5]);
    expect((person.matte_box_px as unknown[]).length).toBe(6);
    const head = value.report.head_still as Rec;
    expect(head.frame).toBe(face.widest_frame);
    expect(head.resized).toBe(false);
    expect(value.files.stills.map((s) => [s.label, s.frame])).toEqual([["first", 1], ["middle", 3], ["last", 6], ["head_closest", head.frame], ["head_outline_touched", head.frame]]);
  });

  it("is refused when the proof is not 0, was taken on no pixel, not on the deep core the report gives, or nearer his outline than the finish reaches (B1)", () => {
    expect(errorOf(changed((b) => void ((b.report.proof as Rec).levels = 1)))).toBe("the proof is not 0: on the deep core of his matte the written frames differ from the card pass's frames by 1 of 255 levels. Nothing was filed.");
    expect(errorOf(changed((b) => void delete b.report.proof))).toMatch(/^the proof is not 0/);
    expect(errorOf(changed((b) => void ((b.report.proof as Rec).levels = "0")))).toMatch(/^the proof is not 0/);
    expect(errorOf(changed((b) => void ((b.report.proof as Rec).pixels = 0)))).toMatch(/sum of the proof's cores, or it is none/);
    expect(errorOf(changed((b) => void ((b.report.proof as Rec).pixels = ((b.report.proof as Rec).pixels as number) - 1)))).toMatch(/sum of the proof's cores/);
    expect(errorOf(changed((b) => void ((b.report.matte as Rec).proof_core_px = [0, 0, 0, 0, 0, 0])))).toMatch(/sum of the proof's cores/);
    // a deep core cannot be larger than the plain core it is cut from
    expect(errorOf(changed((b) => void ((b.report.matte as Rec).core_px = [0, 0, 0, 0, 0, 0])))).toMatch(/larger than the solid core it is cut from/);
    expect(errorOf(changed((b) => void delete (b.report.matte as Rec).proof_core_px))).toMatch(/the proof's core, on every frame/);
    // the erosion is worked out here from the row's finish and the reported scale: a proof taken nearer is refused
    const least = maskInProofErode(kept.options.finish, ((kept.maskIn.report as Rec).person as Rec).take_px_scale ? (((kept.maskIn.report as Rec).person as Rec).take_px_scale as number[])[5] : 1);
    expect(errorOf(changed((b) => void (((b.report.proof as Rec).erode_px as number[])[5] = least - 1)))).toMatch(new RegExp(`^on frame 6 the proof was taken ${least - 1} px inside his matte, and with this finish at his size on screen there the outline finish reaches ${least - 1} px: ${least} px is the least\\. Nothing was filed\\.$`));
    expect(errorOf(changed((b) => void (((b.report.proof as Rec).erode_px as number[])[0] = 3)))).toMatch(/^on frame 1 the proof was taken 3 px inside his matte/);
    expect(errorOf(changed((b) => void delete (b.report.proof as Rec).erode_px))).toMatch(/how far inside his matte it was taken on every frame/);
    // a proof taken deeper than the least is accepted (the least is worked out from the scale the worker reports)
    expect(changed((b) => void (((b.report.proof as Rec).erode_px as number[])[5] = least + 5))).toMatchObject({ ok: true });
    // what the finish changed in the plain core has to come with its count and depth, and cannot be non-zero with the wrap off
    expect(errorOf(changed((b) => void delete ((b.report.finish as Rec).core_change as Rec).depth_px))).toMatch(/does not give the frame, the count of pixels and how deep they reach/);
    expect(errorOf(changed((b) => void (((b.report.finish as Rec).core_change as Rec).core_px = 1)))).toMatch(/count of pixels and how deep|not that frame's core/);
  });

  it("is refused when the camera is not where the guide's keys put it, on a key or between two", () => {
    expect(errorOf(changed((b) => void (((b.report.camera as Rec).at as number[][])[0][2] += 0.01)))).toMatch(/frame 1.*was not rendered through this guide's camera/);
    expect(errorOf(changed((b) => void (((b.report.camera as Rec).at as number[][])[2][0] += 0.05)))).toMatch(/frame 3.*was not rendered through this guide's camera/);
    expect(errorOf(changed((b) => void (((b.report.camera as Rec).focal as number[])[3] += 1)))).toMatch(/lens on frame 4/);
    expect(errorOf(changed((b) => void ((b.report.camera as Rec).at as number[][]).pop()))).toMatch(/every one of the guide's 6 frames/);
  });

  it("is refused when it is of other frames, another size, another person, other take frames or other files", () => {
    expect(errorOf(changed((b) => void (b.report.frames = 5)))).toMatch(/counts 5 frames/);
    expect(errorOf(changed((b) => void (b.report.width = 1080)))).toMatch(/1080 by 1280/);
    expect(errorOf(changed((b) => void (b.report.kind = "shot-guide")))).toMatch(/not rendered/);
    expect(errorOf(changed((b) => void ((b.report.person as Rec).name = "guard")))).toMatch(/not the guide's take card, him/);
    expect(errorOf(changed((b) => void ((((b.report.person as Rec).take as Rec).frames as number[])[0] = 2)))).toMatch(/take frame/);
    expect(errorOf(changed((b) => void ((b.take.take as Rec).asset_id = PLATE)))).toMatch(/did not say it decoded the take and the matte/);
    expect(errorOf(changed((b) => void (b.take.frames = 3)))).toMatch(/take frame 6 and the worker counted 3/);
    expect(errorOf(changed((b) => void (b.plate.asset_id = TAKE_ID)))).toMatch(/plate this mask-in names/);
    expect(errorOf(changed(() => {}, { plateAssetId: OTHER }))).toMatch(/plate this mask-in names/);
  });

  it("is refused when the plate the worker read cannot be paired to the guide as this mask-in asks, or was paired another way", () => {
    expect(errorOf(changed((b) => void (b.plate.frames = 5)))).toMatch(/cannot be paired to this guide/);
    expect(errorOf(changed((b) => void (b.plate.fps = 30)))).toMatch(/cannot be paired to this guide/);
    expect(errorOf(changed((b) => void (b.plate.width = 1280)))).toMatch(/cannot be paired to this guide/);
    expect(errorOf(changed((b) => void (((b.report.plate as Rec).frames as number[])[5] = 7)))).toMatch(/plate frame/);
    // a 30 a second plate paired by nearest frame is another list of frames from the one this report holds
    expect(errorOf(changed((b) => void (b.plate.fps = 30), { options: { ...kept.options, frame_map: "nearest" } }))).toMatch(/plate frame/);
  });

  it("is refused when the finish was not the one this mask-in asked for, or anything was done across time", () => {
    expect(errorOf(changed((b) => void (((b.report.finish as Rec).settings as Rec).wrap = 0.1)))).toMatch(/wrap this mask-in asked for \(0\.15\)/);
    expect(errorOf(changed((b) => void (((b.report.finish as Rec).settings as Rec).choke = 0.15)))).toMatch(/a setting this mask-in did not ask for/);
    expect(errorOf(changed(() => {}, { options: { ...kept.options, finish: { ...kept.options.finish, grain: 0 } } }))).toMatch(/grain/);
    expect(errorOf(changed((b) => void (((b.report.finish as Rec).edge_tween as Rec).applied = true)))).toMatch(/does nothing to the matte across time/);
    expect(errorOf(changed((b) => void ((b.report.finish as Rec).grain = { applied: false })))).toMatch(/asked for a grain/);
    expect(errorOf(changed((b) => void delete (b.report.finish as Rec).core_change))).toMatch(/changed inside the core/);
  });

  it("is refused when the head still is not said, was resized, or a file's record is missing, too large or out of order", () => {
    expect(errorOf(changed((b) => void ((b.report.head_still as Rec).resized = true)))).toMatch(/not resized/);
    expect(errorOf(changed((b) => void delete b.report.head_still))).toMatch(/which frame his head was cut from/);
    expect(errorOf(changed((b) => void (b.files.stills as Rec[]).pop()))).toMatch(/five stills/);
    expect(errorOf(changed((b) => void (b.files.stills as Rec[]).reverse()))).toMatch(/missing or out of order/);
    expect(errorOf(changed((b) => void (b.files.clip = { sha256: "nope", bytes: 10 })))).toMatch(/clip has no sha256/);
    expect(errorOf(changed((b) => void ((b.files.clip as Rec).bytes = 2 * 1024 * 1024 * 1024)))).toMatch(/MB/);
    expect(errorOf(changed((b) => void delete (b as Rec).files))).toMatch(/no record of the files/);
    expect(errorOf(acceptMaskIn(null, kept.spec, bound))).toBe("the worker sent no mask-in");
    expect(errorOf(acceptMaskIn({ files: {} }, kept.spec, bound))).toBe("the mask-in has no report");
  });

  it("lists the frames where his matte is not solid inside him, by the same mark the worker uses, and changes nothing for it", () => {
    expect(NOT_SOLID_WARN).toBe(0.02);
    const got = changed((b) => void (((b.report.matte as Rec).solid_share as number[])[1] = 0.9));
    expect(got).toMatchObject({ ok: true });
    const report = (got as { value: MaskInResult }).value.report;
    expect((report.matte as Rec).not_solid_frames).toEqual([[2, 2]]);
    expect((report.warnings as string[]).join(" ")).toMatch(/not fully solid inside him on 1 of 6 frames/);
    expect((report.matte as Rec).used).toMatch(/no temporal step, no choke/);
  });

  it("says a job's result in one line, and notes its assets for what they are", () => {
    expect(maskInSummary("B1 push in", value)).toMatch(/^Mask-in on B1 push in: 6 frames at 720 by 1280\. Proof: deep inside his matte \(alpha 1, eroded \d+ to \d+ px, past the outline finish's reach; \d+ pixels on 6 of 6 frames\) the pre-grain frames read back from disk differ from the card pass's frames by 0 of 255 levels;/);
    const note = maskInNote("B1 push in", "clip, silent", value);
    expect(note).toMatch(/no model touches him and nothing of him is generated; his take resampled once, by the card pass/);
    expect(`${note} ${maskInSummary("B1 push in", value)}`).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|his own take/i);
    expect(note).toMatch(/one flat card over a plate/);
    expect(note).toMatch(/not selected, not judged/);
    expect(note).not.toMatch(/3D/);
  });
});

describe("the SQL door (the newest queue_mask_in: supabase/migrations/20261212120000_mask_in_shadow_base.sql, which is 20261212000000_mask_in_relight_match.sql with one more number), read as text and held to the same numbers", () => {
  const first = readFileSync("supabase/migrations/20261211000000_mask_ins.sql", "utf8");
  const edge = readFileSync("supabase/migrations/20261211120000_mask_in_matte_edge.sql", "utf8");
  const shadowSql = readFileSync("supabase/migrations/20261211180000_mask_in_shadow.sql", "utf8");
  const shapesSql = readFileSync("supabase/migrations/20261211200000_mask_in_matte_shapes.sql", "utf8");
  const skySql = readFileSync("supabase/migrations/20261211220000_mask_in_sky.sql", "utf8");
  const sql = readFileSync("supabase/migrations/20261212000000_mask_in_relight_match.sql", "utf8");
  const newDoor = sql.slice(sql.indexOf("create or replace function public.queue_mask_in"));
  // the newest door: the one above with his shadow's carry up to his base as one more number of the finish
  const baseSql = readFileSync("supabase/migrations/20261212120000_mask_in_shadow_base.sql", "utf8");
  const newestDoor = baseSql.slice(baseSql.indexOf("create or replace function public.queue_mask_in"));
  // the sky door as its own migration wrote it: the door this one replaces
  const skyOnly = skySql.slice(skySql.indexOf("create or replace function public.queue_mask_in"));
  // this migration's statements, less its comments and less the one column it adds (the set's light record)
  const COLUMN = "alter table public.built_sets add column if not exists light_match jsonb;";
  const codeBesidesTheColumn = sql
    .split("\n")
    .filter((line) => !/^\s*--/.test(line))
    .join("\n")
    .replace(COLUMN, "");
  // the guide is read once: this door reads two more things from it (its set and its frames)
  const GUIDE_READ_NOW =
    "  select g.project_id, g.shot_id, g.spec_revision, g.spec -> 'people', g.spec -> 'set' ->> 'id',\n" +
    "         case when jsonb_typeof(g.spec -> 'frames') = 'number' then (g.spec ->> 'frames')::numeric end\n" +
    "    into v_project, v_shot, v_revision, v_people, v_set_id, v_frames\n";
  const GUIDE_READ_BEFORE = "  select g.project_id, g.shot_id, g.spec_revision, g.spec -> 'people'\n    into v_project, v_shot, v_revision, v_people\n";
  // the newest door less what it adds: its four marked blocks (the relight's shape and its two assets, the match's
  // type and its light record), its seven variables, the contact's row of bounds, and the guide's read as it was.
  // The two lines on the option keys and the sentence that lists the finish's numbers are put back as they were (the
  // test below holds each to exactly that change); the description is compared by the test below.
  const AS_IT_WAS: [string, string][] = [
    ["'matte_shapes', 'relight', 'match', 'note')", "'matte_shapes', 'note')"],
    ["matte_shapes, relight, match and note'", "matte_shapes and note'"],
    ["sky_amount, sky_reach and contact'", "sky_amount and sky_reach'"],
  ];
  const lessRelight = (text: string) => {
    const out: string[] = [];
    let inBlock = false;
    let after = false;
    const before = AS_IT_WAS.reduce((all, [now, was]) => all.replace(now, was), text.replace(GUIDE_READ_NOW, GUIDE_READ_BEFORE));
    for (const line of before.split("\n")) {
      if (/^\s*-- ---- (relight|match)/.test(line)) inBlock = true;
      // each block stands with one blank line of its own after it
      if (!inBlock && !(after && line === "")) out.push(line);
      after = false;
      if (/^\s*-- ---- end of (relight|match)/.test(line)) {
        inBlock = false;
        after = true;
      }
    }
    return out.filter((line) => !/^\s+v_(relight|kind|item|match|set_id|light|frames) (jsonb|text|boolean := false|numeric);$/.test(line) && !/when 'contact'/.test(line)).join("\n");
  };
  const skyDoor = lessRelight(newDoor);
  const shapesDoor = shapesSql.slice(shapesSql.indexOf("create or replace function public.queue_mask_in"));
  // the sky door less what it adds: its marked block (the two rules of a sky colour), its one variable and its five
  // rows of bounds. The sentence that lists the finish's numbers and the description are compared by their own tests.
  const lessSky = (text: string) => {
    const out: string[] = [];
    let inBlock = false;
    for (const line of text.split("\n")) {
      if (/^\s*-- ---- sky/.test(line)) inBlock = true;
      if (!inBlock) out.push(line);
      if (/^\s*-- ---- end of sky/.test(line)) inBlock = false;
    }
    return out.filter((line) => !/^\s+v_sky integer;$/.test(line) && !/when 'sky_(r|g|b|amount|reach)'/.test(line)).join("\n");
  };
  // the tests below, written for the doors before it, read the newest door less the sky
  const door = lessSky(skyDoor);
  const firstDoor = first.slice(first.indexOf("create or replace function public.queue_mask_in"));
  const edgeDoor = edge.slice(edge.indexOf("create or replace function public.queue_mask_in"));
  const shadowDoor = shadowSql.slice(shadowSql.indexOf("create or replace function public.queue_mask_in"));
  // the matte_shapes door less what it adds: its two marked blocks, its five variables, and the three lines it changes
  // (the options' size, the list of option keys and its sentence); the description is compared by its own test
  const lessShapes = (text: string) => {
    const out: string[] = [];
    let inBlock = false;
    let after = false;
    for (const line of text.split("\n")) {
      if (/^\s*-- ---- matte_shapes/.test(line)) inBlock = true;
      // each block stands with one blank line of its own after it
      if (!inBlock && !(after && line === "")) out.push(line);
      after = false;
      if (/^\s*-- ---- end of matte_shapes/.test(line)) {
        inBlock = false;
        after = true;
      }
    }
    return out.filter((line) => !/^\s+v_(shapes|shape|point|i|shape_last) (jsonb|integer);$/.test(line) && !/octet_length\(v_options::text\) >/.test(line) && !/if v_key not in \('frame_map'/.test(line) && !/raise exception 'the options have no/.test(line)).join("\n");
  };

  it("is the sky door with a contact shadow's number, a relight and a match to ask for, a light record to look for, and nothing else changed", () => {
    expect(newDoor).toContain(GUIDE_READ_NOW);
    expect(skyOnly).toContain(GUIDE_READ_BEFORE);
    for (const [now] of AS_IT_WAS) expect(newDoor.split(now)).toHaveLength(2);
    const left = (line: string) => /^\s*--/.test(line) || /^  'Queue the \$0 mask-in/.test(line);
    const strip = (text: string) => text.split("\n").filter((line) => !left(line)).join("\n");
    expect(strip(skyDoor)).toBe(strip(skyOnly));
    // and the lines left out of that comparison differ only by what this door adds to each
    const one = (text: string, mark: RegExp) => text.split("\n").filter((line) => mark.test(line));
    expect(one(newDoor, /raise exception 'finish has no/)).toEqual(one(skyOnly, /raise exception 'finish has no/).map((line) => line.replace("sky_amount and sky_reach'", "sky_amount, sky_reach and contact'")));
    expect(one(newDoor, /if v_key not in \('frame_map'/)).toEqual(one(skyOnly, /if v_key not in \('frame_map'/).map((line) => line.replace("'matte_shapes', 'note')", "'matte_shapes', 'relight', 'match', 'note')")));
    expect(one(newDoor, /raise exception 'the options have no/)).toEqual(one(skyOnly, /raise exception 'the options have no/).map((line) => line.replace("matte_shapes and note'", "matte_shapes, relight, match and note'")));
    const said = one(newDoor, /^  'Queue the \$0 mask-in/);
    const before = one(skyOnly, /^  'Queue the \$0 mask-in/);
    expect(said).toHaveLength(1);
    expect(before).toHaveLength(1);
    // the description is the sky door's with one passage added: what each of the three does, only when asked, and that each is a test
    const added = said[0].length - before[0].length;
    expect(added).toBeGreaterThan(0);
    const head = [...before[0]].findIndex((ch, i) => ch !== said[0][i]);
    expect(said[0].slice(0, head) + said[0].slice(head + added)).toBe(before[0]);
    const passage = said[0].slice(head, head + added);
    expect(passage).toMatch(/Only when a render asks: options\.finish\.contact lays a soft dark band on the plate directly under his lower outline/);
    expect(passage).toMatch(/his own pixels are multiplied by a smooth light ratio measured from his take and the scene''s sun, before the card pass \(nothing of him is generated and nothing is drawn\)/);
    expect(passage).toMatch(/options\.match takes every look number the render does not give from the set''s light record \(built_sets\.light_match, written by set_light_save\) and is refused when the set has none\. Each is a test until the owner judges it\./);
    // the same signature, rights and search path; one column added and nothing else of the schema changed
    expect(newDoor).toMatch(/security definer\nset search_path = public, pg_temp/);
    expect(newDoor).toContain("revoke all on function public.queue_mask_in(uuid, uuid, jsonb) from public, anon;");
    expect(newDoor).toContain("grant execute on function public.queue_mask_in(uuid, uuid, jsonb) to authenticated;");
    expect(sql).toContain(COLUMN);
    expect(codeBesidesTheColumn).not.toMatch(/create table|alter table|create policy|drop /i);
    expect(sql).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat|approved|verified|never him|touches his pixels|\b3D\b/i);
  });

  it("the newest door is that door with one more number of the finish (shadow_base), and nothing else changed", () => {
    const lines = newestDoor.split("\n");
    const before = newDoor.split("\n");
    // three lines added: the number's row of bounds and the two lines of comment that say what it is
    const added = lines.filter((line) => !before.includes(line));
    const gone = before.filter((line) => !lines.includes(line));
    expect(added.filter((line) => /^\s*--/.test(line))).toEqual([
      "      -- shadow_base carries his shadow up to his base where his base is not level in his take (0: off): the most",
      "      -- rows, as a share of the width of his whole matte on that frame. It changes his shadow's factor under him.",
    ]);
    expect(added).toContain("        when 'shadow_base' then v_low := 0; v_high := 0.25;");
    // two lines changed: the sentence that lists the finish's numbers, and the description
    expect(added).toHaveLength(5);
    expect(gone).toHaveLength(2);
    const one = (text: string[], mark: RegExp) => text.filter((line) => mark.test(line));
    expect(one(added, /raise exception 'finish has no/)).toEqual(one(gone, /raise exception 'finish has no/).map((line) => line.replace("sky_amount, sky_reach and contact'", "sky_amount, sky_reach, contact and shadow_base'")));
    const said = one(added, /^  'Queue the \$0 mask-in/);
    const was = one(gone, /^  'Queue the \$0 mask-in/);
    expect(said).toHaveLength(1);
    expect(was).toHaveLength(1);
    // the description is that door's with one passage added at its end: what the number does, only when asked, and that it is a test
    expect(said[0].startsWith(was[0].slice(0, -2))).toBe(true);
    const passage = said[0].slice(was[0].length - 2);
    expect(passage).toBe(" Also only when a render asks, and only with a shadow: options.finish.shadow_base (0 to 0.25, 0 leaves his shadow as the pass drew it) carries his shadow up to his base where his base is not level in his take, in the picture, by at most that share of the width of his whole matte on that frame (arms included) in rows: under the lowest pixel of his matte in a column it lowers his shadow''s factor to the darkest level his shadow reaches under it, and it changes the factor at no pixel where his matte is 0.5 or more; in the written picture his soft edge and, with the light wrap on, the band inside his outline show the darker plate, as with his shadow itself, and the core of his matte (the proof) holds the card pass''s pixels. A test until the owner judges it.';");
    // with those five lines put back as they were, the two doors are one text
    const back = lines
      .filter((line) => !added.slice(0, 3).includes(line))
      .map((line) => (line === one(added, /raise exception 'finish has no/)[0] ? one(gone, /raise exception 'finish has no/)[0] : line === said[0] ? was[0] : line));
    expect(back.join("\n")).toBe(newDoor);
    // the same signature, rights and search path; this migration is the function and nothing else of the schema
    expect(newestDoor).toMatch(/security definer\nset search_path = public, pg_temp/);
    expect(newestDoor).toContain("revoke all on function public.queue_mask_in(uuid, uuid, jsonb) from public, anon;");
    expect(newestDoor).toContain("grant execute on function public.queue_mask_in(uuid, uuid, jsonb) to authenticated;");
    const code = baseSql.split("\n").filter((line) => !/^\s*--/.test(line)).join("\n");
    expect(code).not.toMatch(/create table|alter table|create policy|drop /i);
    expect(code.trimStart().startsWith("create or replace function public.queue_mask_in")).toBe(true);
    expect(baseSql).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat|approved|verified|never him|touches his pixels|\b3D\b/i);
    // a CASE inside an IF condition stands in brackets (the door would not create without them)
    for (const line of newestDoor.split("\n")) if (/^\s*(els)?if\b.*\bcase\b/.test(line)) expect(line).toMatch(/\((select )?case\b/);
    expect(MASK_IN_BOUNDS.shadow_base).toEqual([0, 0.25]);
  });

  it("holds the contact shadow, the relight and the match to the bounds and the sentences the worker holds them to", () => {
    expect(newDoor).toContain("when 'contact' then v_low := 0; v_high := 1;");
    // every field of a relight, and no other: the SQL's list is the worker's
    const fields = newDoor.match(/raise exception 'relight has no "%": it has ([^']+)', v_key;/)?.[1] ?? "";
    expect(fields.replace(" and ", ", ").split(", ")).toEqual(MASK_IN_RELIGHT_KEYS);
    for (const key of MASK_IN_RELIGHT_KEYS as string[]) expect(newDoor).toContain(`when '${key}' then`);
    expect(MASK_IN_BOUNDS.contact).toEqual([0, 1]);
    // each number's bounds: a light colour's three numbers share one pair, and so do the crop's two and the head box's four
    const bounds = MASK_IN_RELIGHT_BOUNDS as unknown as Record<string, [number, number]>;
    const shape = newDoor.slice(newDoor.indexOf("-- ---- relight: his take's light"), newDoor.indexOf("-- ---- end of relight"));
    const row = (key: string) => shape.match(new RegExp(`when '${key}' then (?:v_kind := '\\w+'; )?v_low := ([0-9.]+); v_high := ([0-9.]+);`));
    const held: Record<string, [number, number]> = {
      ratio: bounds.ratio, face_level: bounds.face_level, saturation: bounds.saturation, bounce: bounds.bounce, rim: bounds.rim, rim_px: bounds.rim_px,
      sky_colour: bounds.colour, sun_colour: bounds.colour, bounce_colour: bounds.colour, crop_x: bounds.crop, crop_y: bounds.crop, head_box: bounds.crop,
      take_focal_px: bounds.take_focal_px, camera_frame: bounds.camera_frame, self_shade: bounds.self_shade,
    };
    for (const [key, [low, high]] of Object.entries(held)) {
      const got = row(key);
      expect(got, key).not.toBeNull();
      expect([Number(got?.[1]), Number(got?.[2])], key).toEqual([low, high]);
    }
    // the five a relight cannot do without, and the two passes are two files
    expect(newDoor).toContain("raise exception 'relight needs normal_asset_id, base_colour_asset_id, crop_x, crop_y and take_focal_px';");
    expect(newDoor).toContain("raise exception 'relight names one asset as both passes: the normal pass and the base colour pass are two files';");
    const errors = (raw: unknown) => (validateMaskInOptions(raw) as { errors: string[] }).errors;
    expect(errors({ relight: { normal_asset_id: "00000000-0000-4000-8000-00000000000a", base_colour_asset_id: "00000000-0000-4000-8000-00000000000a", crop_x: 0, crop_y: 0, take_focal_px: 320 } })).toEqual(["options.relight names one asset as both passes: the normal pass and the base colour pass are two files"]);
    // the sun is never a field: nothing in the door reads a direction
    expect(fields).not.toMatch(/\bsun\b(?!_colour)|\bup\b/);
    // each pass is held to a video asset of this user's in the guide's project, by the plate's own types
    const assets = newDoor.slice(newDoor.lastIndexOf("-- ---- relight: its two passes"), newDoor.lastIndexOf("-- ---- end of relight"));
    expect(assets).toContain("where a.id = (v_relight ->> v_key)::uuid and a.user_id = v_uid and a.project_id = v_project;");
    expect(assets).toContain(`v_plate_type not in (${(PLATE_TYPES as string[]).map((t) => `'${t}'`).join(", ")})`);
    expect(assets).toContain("if (v_relight ->> 'camera_frame')::numeric > coalesce(v_frames, 0) then");
    // match is true or false, and with it on the guide's set has to hold a light record: refused here, in the worker's words
    expect(newDoor).toContain("raise exception 'match has to be true or false: whether every look number the render does not give is taken from the set''s light record';");
    const record = newDoor.slice(newDoor.lastIndexOf("-- ---- match: the guide's built set"), newDoor.lastIndexOf("-- ---- end of match"));
    expect(record).toContain("where s.id = v_set_id::uuid and s.user_id = v_uid and s.project_id = v_project;");
    expect(record).toContain("if v_light is null or jsonb_typeof(v_light) <> 'object' then");
    const none = (maskInMatched as (raw: unknown, light: unknown, sun: unknown) => { errors: string[] })({ match: true }, null, null).errors[0];
    expect(record).toContain(`raise exception '${none.replace(/^This render/, "this render").replace(/'/g, "''")}';`);
  });

  it("stores a set's light record through one door of its own: the owner's set only, the worker's fields and bounds, never the plan", () => {
    const at = sql.indexOf("create or replace function public.set_light_save(");
    const door = sql.slice(at, sql.indexOf("create or replace function public.queue_mask_in"));
    expect(at).toBeGreaterThan(sql.indexOf(COLUMN));
    expect(door).toMatch(/p_set_id uuid,\n\s+p_light jsonb\n\)/);
    expect(door).toMatch(/security definer\nset search_path = public, pg_temp/);
    expect(door).toContain("revoke all on function public.set_light_save(uuid, jsonb) from public, anon;");
    expect(door).toContain("grant execute on function public.set_light_save(uuid, jsonb) to authenticated;");
    // only this user's own set, and only the light record and the row's clock are written: no plan, no revision
    expect(door).toMatch(/update public\.built_sets\s+set light_match = [^;]+updated_at = now\(\)\s+where id = p_set_id and user_id = v_uid/);
    expect(door).not.toMatch(/plan_revision|set plan\b|, plan =/);
    // the same fields as the worker's record, and each number's bounds
    const fields = door.match(/it has ([^']+)', v_key;/)?.[1] ?? "";
    expect(fields.replace(" and ", ", ").split(", ").sort()).toEqual([...(MASK_IN_LIGHT_KEYS as string[])].sort());
    const check = maskInLightOf as (raw: unknown) => { ok: boolean };
    for (const [key, low, high] of [["ratio", 1, 40], ["face_level", 0.2, 2], ["saturation", 0, 2], ["bounce", 0, 1], ["rim", 0, 4], ["rim_px", 0.5, 40], ["shadow", 0, 0.9], ["shadow_soft", 0, 12], ["contact", 0, 1], ["scene_gain_r", 0.2, 2], ["scene_gain_g", 0.2, 2], ["scene_gain_b", 0.2, 2], ["sky_reach", 8, 60]] as [string, number, number][]) {
      expect(door, key).toMatch(new RegExp(`'${key}'[^\\n]*v_low := ${low}; v_high := ${high};`));
      expect(check({ [key]: low }).ok, key).toBe(true);
      expect(check({ [key]: high }).ok, key).toBe(true);
      expect(check({ [key]: high + 0.5 }).ok, key).toBe(false);
    }
  });

  it("is the matte-shapes door with five more finish numbers on the plate's sky, the two rules of a sky colour, and nothing else changed", () => {
    const strip = (text: string) =>
      text
        .split("\n")
        .filter((line) => !/^\s*--/.test(line) && !/raise exception 'finish has no/.test(line) && !/^  'Queue the \$0 mask-in/.test(line))
        .join("\n");
    expect(strip(door)).toBe(strip(shapesDoor));
    // and the lines left out of that comparison differ only by what the sky adds to each
    const one = (text: string, mark: RegExp) => text.split("\n").filter((line) => mark.test(line));
    expect(one(skyOnly, /raise exception 'finish has no/)).toEqual(one(shapesDoor, /raise exception 'finish has no/).map((line) => line.replace("shadow and shadow_soft'", "shadow, shadow_soft, sky_r, sky_g, sky_b, sky_amount and sky_reach'")));
    expect(one(skyOnly, /^  'Queue the \$0 mask-in/)).toEqual(
      one(shapesDoor, /^  'Queue the \$0 mask-in/).map((line) =>
        line.replace(
          "shadow 0 lays none), matte_shapes",
          "shadow 0 lays none; sky_r, sky_g, sky_b, sky_amount and sky_reach, which bring the plate''s sky toward a given colour only when asked: a colour shift on the plate, found by the sky''s own colour, that draws no clouds, sky_amount 0 leaves the sky as it is), matte_shapes",
        ),
      ),
    );
    expect(skyDoor).toMatch(/security definer\nset search_path = public, pg_temp/);
    expect(skyDoor).toContain("revoke all on function public.queue_mask_in(uuid, uuid, jsonb) from public, anon;");
    expect(skyDoor).toContain("grant execute on function public.queue_mask_in(uuid, uuid, jsonb) to authenticated;");
    expect(sql).toContain("notify pgrst, 'reload schema';");
    expect(codeBesidesTheColumn).not.toMatch(/create table|alter table|create policy|drop /i);
    expect(skyDoor).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat|approved|verified|never him|touches his pixels/i);
  });

  it("holds a sky colour to the worker's two rules: all three numbers or none, and no amount without a colour", () => {
    const block = skyDoor.slice(skyDoor.indexOf("-- ---- sky"), skyDoor.indexOf("-- ---- end of sky"));
    expect(block).toContain("v_sky := (v_finish ? 'sky_r')::integer + (v_finish ? 'sky_g')::integer + (v_finish ? 'sky_b')::integer;");
    expect(block).toContain("if v_sky not in (0, 3) then");
    expect(block).toContain("raise exception 'finish.sky_r, sky_g and sky_b are one colour (the colour the plate''s sky is brought to): give all three, or none';");
    expect(block).toContain("if v_sky = 0 and v_finish ? 'sky_amount' then");
    expect(block).toContain("if (v_finish ->> 'sky_amount')::numeric > 0 then");
    expect(block).toContain("raise exception 'finish.sky_amount is given and no sky colour is: give sky_r, sky_g and sky_b (each 0 to 1) with it, or leave it out';");
    // it stands after the loop that holds every value to a number in its bounds, inside the finish's own "if"
    const loopEnd = skyDoor.indexOf("    end loop;\n    -- ---- sky");
    expect(loopEnd).toBeGreaterThan(skyDoor.indexOf("for v_key, v_value in select * from jsonb_each(v_finish) loop"));
    expect(skyDoor).toContain("    -- ---- end of sky\n  end if;\n");
    // the same two sentences, less the SQL's doubled quote and its "finish." for the worker's "options.finish."
    const errors = (raw: unknown) => (validateMaskInOptions(raw) as { errors: string[] }).errors;
    expect(errors({ finish: { sky_r: 0.7 } })[0]).toBe("options.finish.sky_r, sky_g and sky_b are one colour (the colour the plate's sky is brought to): give all three, or none");
    expect(errors({ finish: { sky_amount: 0.5 } })[0]).toBe("options.finish.sky_amount is given and no sky colour is: give sky_r, sky_g and sky_b (each 0 to 1) with it, or leave it out");
  });

  it("is the shadow door with matte_shapes and its checks, a larger options size, and nothing else changed", () => {
    // the sentence that lists the finish's numbers now ends with the sky's five: the test above holds that line to
    // the matte-shapes door's, which is the shadow door's
    const strip = (text: string) =>
      lessShapes(text)
        .split("\n")
        .filter((line) => !/^\s*--/.test(line) && !/raise exception 'finish has no/.test(line) && !/^  'Queue the \$0 mask-in/.test(line))
        .join("\n");
    expect(strip(door)).toBe(strip(shadowDoor));
    expect(shapesDoor.split("\n").filter((line) => /raise exception 'finish has no/.test(line))).toEqual(shadowDoor.split("\n").filter((line) => /raise exception 'finish has no/.test(line)));
    expect(door).toMatch(/security definer\nset search_path = public, pg_temp/);
    expect(door).toContain("revoke all on function public.queue_mask_in(uuid, uuid, jsonb) from public, anon;");
    expect(door).toContain("grant execute on function public.queue_mask_in(uuid, uuid, jsonb) to authenticated;");
    expect(sql).toContain("notify pgrst, 'reload schema';");
    expect(codeBesidesTheColumn).not.toMatch(/create table|alter table|create policy|drop /i);
    // the description a client reads says what the shapes are and are not
    expect(door).toMatch(/matte_shapes \(at most 8 hand-given polygons in pixels of his take''s picture that cut from his matte or add to it, before the card pass, on the guide frames each names; not tracked, his take''s colour pixels not changed, a test until the owner judges it\)/);
    expect(door).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat|approved|verified/i);
  });

  it("holds the shapes to the worker's bounds: the keys, the ops, the count, the points, the feather and the frames", () => {
    expect(door).toContain(`if v_key not in ('op', 'polygon', 'feather', 'frames') then`);
    expect(["op", "polygon", "feather", "frames"]).toEqual(MASK_IN_SHAPES.keys);
    expect(door).toContain(`(v_shape ->> 'op') not in (${MASK_IN_SHAPES.ops.map((o: string) => `'${o}'`).join(", ")})`);
    expect(door).toContain(`if jsonb_array_length(v_shapes) > ${MASK_IN_SHAPES.most} then`);
    expect(door).toContain(`jsonb_array_length(v_shape -> 'polygon') < ${MASK_IN_SHAPES.pointsLeast} or jsonb_array_length(v_shape -> 'polygon') > ${MASK_IN_SHAPES.pointsMost} then`);
    const lo = -MASK_IN_SHAPES.sideMost;
    const hi = 2 * MASK_IN_SHAPES.sideMost;
    expect(door).toContain(`(v_point ->> 0)::numeric < ${lo} or (v_point ->> 0)::numeric > ${hi} or (v_point ->> 1)::numeric < ${lo} or (v_point ->> 1)::numeric > ${hi} then`);
    expect(door).toContain(`(v_shape ->> 'feather')::numeric < 0 or (v_shape ->> 'feather')::numeric > ${MASK_IN_SHAPES.featherMost} then`);
    expect(door).toContain(`or (v_shape -> 'frames' ->> 0)::numeric < 1 or (v_shape -> 'frames' ->> 1)::numeric > ${MASK_IN_SHAPES.framesMost} then`);
    expect(door).toContain("raise exception 'matte_shapes[%].frames runs backwards: the first frame is after the last', v_i;");
    // a shape's last frame is held to the guide's own frames, read from this user's guide
    expect(door).toMatch(/if v_shape_last > coalesce\(\(select case when jsonb_typeof\(g\.spec -> 'frames'\) = 'number' then \(g\.spec ->> 'frames'\)::numeric end from public\.shot_guides g where g\.id = p_guide_id and g\.user_id = v_uid\), 0\) then/);
    // no "or" of a type test with a read that would fail on another type: each of those is its own statement
    expect(door).not.toMatch(/jsonb_typeof\(v_shape -> 'polygon'\) is distinct from 'array' or jsonb_array_length/);
  });

  it("is the matte-edge door with five more finish numbers, all on the plate, and nothing else changed", () => {
    const strip = (text: string) =>
      text
        .split("\n")
        .filter((line) => !/^\s*--/.test(line) && !/when '(scene_gain_[rgb]|shadow|shadow_soft)'/.test(line) && !/raise exception 'finish has no/.test(line) && !/^  'Queue the \$0 mask-in/.test(line))
        .join("\n");
    expect(strip(lessShapes(door))).toBe(strip(lessShapes(edgeDoor)));
    expect(door).toMatch(/security definer\nset search_path = public, pg_temp/);
    expect(door).toContain("revoke all on function public.queue_mask_in(uuid, uuid, jsonb) from public, anon;");
    expect(door).toContain("grant execute on function public.queue_mask_in(uuid, uuid, jsonb) to authenticated;");
    expect(sql).toContain("notify pgrst, 'reload schema';");
    expect(codeBesidesTheColumn).not.toMatch(/create table|alter table|create policy|drop /i);
    // the description a client reads says what each new number does: they change the plate
    expect(door).toMatch(/bring the plate to his white in linear light only when asked: 1 leaves it/);
    expect(door).not.toMatch(/never him|touches his pixels/);
    expect(door).toMatch(/lay his shadow on the plate from the guide''s set and its plan''s own sun only when asked: shadow 0 lays none/);
  });

  it("is the first door with seven more finish numbers and nothing else changed: the same signature, rights and body", () => {
    const strip = (text: string) =>
      text
        .split("\n")
        .filter((line) => !/^\s*--/.test(line) && !/when '(matte_(floor|ceiling)|scene_gain_[rgb]|shadow|shadow_soft)'/.test(line) && !/raise exception 'finish has no/.test(line) && !/^  'Queue the \$0 mask-in/.test(line))
        .join("\n");
    expect(strip(lessShapes(door))).toBe(strip(lessShapes(firstDoor)));
    expect(door).toMatch(/security definer\nset search_path = public, pg_temp/);
    expect(door).toContain("revoke all on function public.queue_mask_in(uuid, uuid, jsonb) from public, anon;");
    expect(door).toContain("grant execute on function public.queue_mask_in(uuid, uuid, jsonb) to authenticated;");
    // nothing but the function: no table, policy or column
    expect(codeBesidesTheColumn).not.toMatch(/create table|alter table|create policy|drop /i);
  });

  it("holds every finish number to the bounds the worker and the edge function hold it to, and knows no other", () => {
    // the finish's own loop: the rows of the relight's numbers stand further down, in its own block
    const finishRows = newestDoor.slice(newestDoor.indexOf("jsonb_each(v_finish) loop"), newestDoor.indexOf("-- ---- sky"));
    const rows = [...finishRows.matchAll(/when '([a-z_]+)' then v_low := ([0-9.]+); v_high := ([0-9.]+);/g)].map((m) => [m[1], [Number(m[2]), Number(m[3])]]);
    expect(Object.fromEntries(rows)).toEqual(MASK_IN_BOUNDS);
    expect(rows.map((r) => r[0])).toEqual(Object.keys(MASK_IN_FINISH));
    // the wrap stops at the PROBLEM_INDEX limit on both sides
    expect(MASK_IN_BOUNDS.wrap[1]).toBe(0.15);
  });

  it("holds the options, the note, the frame map and the plate's types to the same limits", () => {
    expect(door).toContain(`octet_length(v_options::text) > ${MASK_IN_LIMITS.optionsChars} then`);
    expect(door).toContain(`char_length(v_options ->> 'note') > ${MASK_IN_LIMITS.noteChars} then`);
    expect(newDoor).toContain(`v_key not in ('frame_map', 'take_frame_map', 'finish', 'matte_shapes', 'relight', 'match', 'note')`);
    expect(door).toContain(`(v_options ->> 'take_frame_map') <> '${TAKE_FRAME_MAPS[0]}'`);
    expect(door).toContain(`(v_options ->> 'frame_map') not in (${PLATE_FRAME_MAPS.map((m) => `'${m}'`).join(", ")})`);
    expect(door).toContain(`v_plate_type not in (${PLATE_TYPES.map((t) => `'${t}'`).join(", ")})`);
    // the job it queues is the method the worker API knows, and carries no path, command or option
    expect(door).toContain(`'method_id', '${MASK_IN_METHOD}'`);
    const settings = door.slice(door.indexOf("jsonb_build_object("), door.indexOf("returning id into v_job"));
    expect(settings).not.toMatch(/options|path|command|frame_map|finish/);
    // the note is counted in characters on both sides (char_length is code points; maskIn.test.ts holds the edge to it)
    expect(door).not.toMatch(/octet_length\(v_options ->> 'note'\)/);
  });

  it("is a security-definer door with a fixed search path, for a signed-in user only, over a table a client cannot write", () => {
    expect(door).toMatch(/security definer\s+set search_path = public, pg_temp/);
    expect(sql).toContain("revoke all on function public.queue_mask_in(uuid, uuid, jsonb) from public, anon;");
    expect(sql).toContain("grant execute on function public.queue_mask_in(uuid, uuid, jsonb) to authenticated;");
    // the table and its rights are the first migration's; the newer one replaces the function and touches neither
    expect(first).toContain("alter table public.mask_ins enable row level security;");
    expect(first).toContain("revoke all on table public.mask_ins from anon, authenticated;");
    expect(first).toContain("grant select, delete on table public.mask_ins to authenticated;");
    // no policy lets a client insert or update a row: the door and the worker API are the only writers
    const policies = [...first.matchAll(/create policy [^;]+;/g)].map((m) => m[0]);
    expect(policies.length).toBeGreaterThan(0);
    for (const policy of policies) {
      expect(policy).toMatch(/for (select|delete)/);
      expect(policy).toMatch(/using \(user_id = auth\.uid\(\)\)/);
    }
  });
});

describe("the camera check a guide and a mask-in share", () => {
  it("still holds a guide's own render to its keys, in the same words as before", () => {
    const spec = guideSpec();
    const body = (over: (r: Rec) => void = () => {}) => {
      const report = guideReport(spec) as Rec;
      over(report);
      return { report, takes: guideTakes(spec), files: { clip: { sha256: "a".repeat(64), bytes: 400_000 }, report: { sha256: "a".repeat(64), bytes: 30_000 }, stills: [1, 6, 12].map((frame, i) => ({ label: ["first", "middle", "last"][i], frame, sha256: "a".repeat(64), bytes: 9000 })) } };
    };
    expect(acceptShotGuide(body(), spec)).toMatchObject({ ok: true });
    expect(acceptShotGuide(body((r) => void (((r.camera as Rec).at as number[][])[0][0] += 0.5)), spec)).toMatchObject({ ok: false, error: expect.stringMatching(/m from the guide's key at frame 1: this is not a render of this guide$/) });
    expect(acceptShotGuide(body((r) => void (((r.camera as Rec).at as number[][])[5][0] += 0.5)), spec)).toMatchObject({ ok: false, error: expect.stringMatching(/where the guide's keys put it on frame 6: this is not a render of this guide$/) });
  });
});

describe("a mask-in that firmed the soft edge of his matte (a real run kept as workers/blender/__fixtures__/maskInBodyFirmed.json)", () => {
  const firm = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyFirmed.json", "utf8")) as { spec: Rec; plateAssetId: string; options: MaskInOptions; maskIn: Rec };
  const firmBound = { plateAssetId: firm.plateAssetId, options: firm.options };
  const firmChanged = (edit: (b: { report: Rec }) => void, over: Partial<typeof firmBound> = {}) => {
    const copy = JSON.parse(JSON.stringify(firm.maskIn));
    edit(copy);
    return acceptMaskIn(copy, firm.spec, { ...firmBound, ...over });
  };

  it("is accepted for the job that asked for it, and the kept report says the matte was firmed, how, and that it is a test", () => {
    expect(firm.options.finish).toMatchObject({ matte_floor: 0.15, matte_ceiling: 0.6 });
    const got = acceptMaskIn(firm.maskIn, firm.spec, firmBound);
    expect(got).toMatchObject({ ok: true });
    const report = (got as { value: MaskInResult }).value.report;
    const matte = report.matte as Rec;
    expect(matte.used).toMatch(/^FIRMED, not as it came: the soft edge of his matte was remapped on every frame by itself \(matte floor 0\.15, ceiling 0\.6\), on his whole outline/);
    const firmed = matte.firmed as Rec;
    expect(firmed).toMatchObject({ applied: true, floor: 0.15, ceiling: 0.6, edge_line_at: 0.375, edge_moves: "outward" });
    const at = firmed.head_still as Rec;
    expect((at.to_solid as number) + (at.to_clear as number) + (at.still_part_clear as number)).toBe(at.part_clear);
    expect(report.his_pixels).toMatchObject({ resampled_times: 1, matte: expect.stringMatching(/this is not the matte as it came, and it is a test until the owner judges it/) });
    expect(((report.finish as Rec).order as string[])[0]).toMatch(/^the soft edge of his matte firmed \(matte floor 0\.15, ceiling 0\.6\)/);
    expect(((report.finish as Rec).not_done as string[]).join(" ")).not.toMatch(/a choke of the matte/);
    const proof = report.proof as Rec;
    expect(proof).toMatchObject({ levels: 0, core_alpha: "firmed" });
    expect(proof.pixels as number).toBeGreaterThanOrEqual(proof.pixels_as_it_came as number);
    const line = (report.warnings as string[]).find((w) => w.startsWith("The soft edge of his matte was firmed"));
    expect(line).toMatch(/on his whole outline and on every frame/);
    expect(line).toMatch(/This is not the matte as it came/);
    expect(line).toMatch(/It is a test until the owner judges it\.$/);
    expect(JSON.stringify(report)).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
  });

  it("says, as a thing to know, when edge colour is on and his take is shown larger than its own size", () => {
    const plain = (acceptMaskIn(kept.maskIn, kept.spec, bound) as { value: MaskInResult }).value.report;
    const line = /^His take is shown larger than its own size \(up to 1\.82 frame pixels to one pixel of his take\)/;
    const enlarged = JSON.parse(JSON.stringify(plain)) as Rec;
    ((enlarged.card_resample as Rec).shown_px_per_take_px as Rec).most = 1.82;
    (enlarged.matte as Rec).soft_edge = { take_px: 7, px_at_most: 13, frame: 6 };
    const said = (maskInVerdict(enlarged) as { lines: string[] }).lines.find((l) => line.test(l));
    expect(said).toMatch(/lays one flat colour over a band about 13 pixels wide round his outline \(his soft edge is about 7 take pixels wide at his head on frame 6\)/);
    expect(said).toMatch(/On Meditate B1 the band was gone with edge colour 0 and wrap 0 \(seen on the draft, not judged by the owner/);
    // not said with edge colour off, nor with him at his take's own size or smaller
    ((enlarged.finish as Rec).settings as Rec).edge_colour = 0;
    expect((maskInVerdict(enlarged) as { lines: string[] }).lines.some((l) => line.test(l))).toBe(false);
    ((enlarged.finish as Rec).settings as Rec).edge_colour = 3;
    ((enlarged.card_resample as Rec).shown_px_per_take_px as Rec).most = 1;
    expect((maskInVerdict(enlarged) as { lines: string[] }).lines.some((l) => /shown larger than its own size/.test(l))).toBe(false);
  });

  it("is refused for a job that asked for the matte as it came, or for other numbers, and a plain report is refused for a job that asked for firming", () => {
    const plain = { ...firm.options, finish: { ...firm.options.finish, matte_floor: 0, matte_ceiling: 1 } };
    expect(errorOf(firmChanged(() => {}, { options: plain }))).toMatch(/matte_floor|matte as it came/);
    expect(errorOf(firmChanged(() => {}, { options: { ...firm.options, finish: { ...firm.options.finish, matte_ceiling: 0.7 } } }))).toMatch(/matte_ceiling/);
    // the settings agree and the report's own account of the matte does not
    expect(errorOf(firmChanged((b) => void (((b.report.matte as Rec).firmed as Rec).applied = false)))).toMatch(/asked for the soft edge of his matte to be firmed, and the report does not say it was/);
    expect(errorOf(firmChanged((b) => void delete (b.report.matte as Rec).firmed))).toMatch(/does not say whether the soft edge of his matte was firmed/);
    expect(errorOf(firmChanged((b) => void (((b.report.matte as Rec).firmed as Rec).ceiling = 0.7)))).toMatch(/matte floor and ceiling are not the two this mask-in asked for/);
    expect(errorOf(firmChanged((b) => void ((((b.report.matte as Rec).firmed as Rec).head_still as Rec).to_solid = -1)))).toMatch(/what firming did to his matte at his head/);
    expect(errorOf(firmChanged((b) => void ((((b.report.matte as Rec).firmed as Rec).head_still as Rec).to_clear = ((((b.report.matte as Rec).firmed as Rec).head_still as Rec).to_clear as number) + 1)))).toMatch(/what firming did to his matte at his head/);
    expect(errorOf(firmChanged((b) => void ((b.report.proof as Rec).pixels_as_it_came = 0)))).toMatch(/deep core of his matte as it came/);
    // the plain run's report, for a plain job, says firmed nowhere; said to be firmed, it is refused
    expect(errorOf(changed((b) => void (((b.report.matte as Rec).firmed as Rec).applied = true)))).toMatch(/asked for his matte as it came, and the report says its soft edge was firmed/);
    const plainKept = (acceptMaskIn(kept.maskIn, kept.spec, bound) as { value: MaskInResult }).value.report;
    expect((plainKept.matte as Rec).used).toBe("as it came with the take: no temporal step, no choke, median, hold, freeze or re-key");
    expect((plainKept.matte as Rec).firmed).toEqual({ applied: false, floor: 0, ceiling: 1 });
    expect((plainKept.proof as Rec).core_alpha).toBe("as it came");
    expect((plainKept.warnings as string[]).some((w) => /firmed/.test(w))).toBe(false);
    // a report has to say it either way: one that leaves `matte.firmed` out is refused, for a plain job too
    expect(errorOf(changed((b) => void delete (b.report.matte as Rec).firmed))).toMatch(/does not say whether the soft edge of his matte was firmed/);
    // a worker older than the two matte numbers reports six settings, and one newer than this function's asks would report more: both are refused before the matte is read
    expect(errorOf(changed((b) => { delete ((b.report.finish as Rec).settings as Rec).matte_floor; delete ((b.report.finish as Rec).settings as Rec).matte_ceiling; }))).toMatch(/was not run with the matte_floor this mask-in asked for \(0\)/);
    expect(errorOf(changed((b) => void (((b.report.finish as Rec).settings as Rec).matte_gamma = 1)))).toMatch(/has a setting this mask-in did not ask for/);
  });

  it("does not say 'as it came' of a firmed matte anywhere in its things to know, a thin matte included", () => {
    const got = firmChanged((b) => void (((b.report.matte as Rec).solid_share as number[])[1] = 0.9));
    expect(got).toMatchObject({ ok: true });
    const lines = (got as { value: MaskInResult }).value.report.warnings as string[];
    const thinLine = lines.find((l) => /not fully solid inside him on 1 of 6 frames/.test(l));
    expect(thinLine).toMatch(/That is measured on the firmed matte: beyond that remap nothing was filled or re-keyed\.$/);
    expect(lines.some((l) => /The matte was used as it came/.test(l))).toBe(false);
    // and the plain run keeps its sentence
    const plainThin = changed((b) => void (((b.report.matte as Rec).solid_share as number[])[1] = 0.9));
    expect(((plainThin as { value: MaskInResult }).value.report.warnings as string[]).join(" ")).toMatch(/The matte was used as it came\./);
  });
});

describe("a mask-in with the plate brought to his white and his shadow on its floor (a real run kept as workers/blender/__fixtures__/maskInBodyShadow.json)", () => {
  const cast = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyShadow.json", "utf8")) as { spec: Rec; plateAssetId: string; options: MaskInOptions; sun: { elevation: number; azimuth: number }; maskIn: Rec };
  const castBound = { plateAssetId: cast.plateAssetId, options: cast.options, sun: cast.sun };
  const castChanged = (edit: (b: { report: Rec }) => void, over: Partial<typeof castBound> = {}) => {
    const copy = JSON.parse(JSON.stringify(cast.maskIn));
    edit(copy);
    return acceptMaskIn(copy, cast.spec, { ...castBound, ...over });
  };

  it("is accepted for the job and the sun that asked for it, and the kept report says what was done to the plate, from where, and its limits", () => {
    expect(cast.options.finish).toMatchObject({ scene_gain_r: 0.701, scene_gain_g: 0.724, scene_gain_b: 0.679, shadow: 0.72, shadow_soft: 4 });
    const got = acceptMaskIn(cast.maskIn, cast.spec, castBound);
    expect(got).toMatchObject({ ok: true });
    const report = (got as { value: MaskInResult }).value.report;
    expect(report.scene_gain).toMatchObject({ applied: true, rgb: [0.701, 0.724, 0.679] });
    expect(String((report.scene_gain as Rec).chain)).toMatch(/read off the Blender terrace plate, not off this plate/);
    const shadow = report.shadow as Rec;
    expect(shadow).toMatchObject({ applied: true, strength: 0.72, soft_degrees: 4, sun: { elevation: 45, azimuth: 258 } });
    expect(String((shadow.sun as Rec).from)).toMatch(/its plan's sky\.sun/);
    expect((shadow.caster as Rec).what).toBe("his front outline turned to face the sun: an approximation of his shape from the sun's side, not his true side outline");
    const inShadow = shadow.in_shadow as Rec;
    expect(inShadow.frames).toBe((inShadow.px as number[]).filter((v) => v > 0).length);
    expect(inShadow.px_at).toEqual({ first: (inShadow.px as number[])[0], middle: (inShadow.px as number[])[2], last: (inShadow.px as number[])[5] });
    expect(shadow.limits as string[]).toHaveLength(6);
    // the turn, its pivot, the ground plane at his contact, the set left out, and the darkest share on every frame are kept
    expect(Math.abs((shadow.caster as Rec).turn_degrees as number)).toBeLessThanOrEqual(90);
    expect(((shadow.caster as Rec).pivot as Rec).share_across).toEqual(expect.any(Number));
    expect(String(((shadow.caster as Rec).pivot as Rec).what)).toMatch(/lowest 5% of his matte's height, the median over the take frames/);
    expect(shadow.set_in_pass).toBe(false);
    expect(shadow.ground).toMatchObject({ z: expect.any(Number), contact_share_down: expect.any(Number), reach: expect.any(Number), low_sun: false });
    expect(String((shadow.ground as Rec).what)).toMatch(/^one flat ground plane at the height of his contact.*The guide's set and its stand-in people are not in this pass$/);
    expect(String((shadow.ground as Rec).how)).toMatch(/lowest solid row of his matte/);
    expect(shadow).not.toHaveProperty("receiver");
    expect(shadow).not.toHaveProperty("set_casts");
    expect((inShadow.darkest as number[]).length).toBe(6);
    expect(shadow.seconds as number).toBeGreaterThan(0);
    const order = (report.finish as Rec).order as string[];
    expect(order.slice(0, 3)).toEqual(["the plate brought to his white (red 0.701, green 0.724, blue 0.679), in linear light", "his shadow laid on the plate (shadow 0.72, the sun 4 degrees wide), in linear light", "card over plate (straight alpha)"]);
    expect((report.proof as Rec).levels).toBe(0);
    expect(report.his_pixels).toMatchObject({ plate: expect.stringMatching(/the plate was brought to his white .*; his shadow was laid on the plate .*, a test until the owner judges it\. It changes the plate\. Nothing is done to his take's pixels inside the core of his matte \(the proof\); at his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is\.$/) });
    expect(JSON.stringify(report)).not.toMatch(/not touched/);
    const lines = report.warnings as string[];
    const shadowLine = lines.find((w) => w.startsWith("His shadow was laid on the plate"));
    expect(shadowLine).toMatch(/cast from the sun at elevation 45 degrees and azimuth 258 degrees, read from the guide's built set/);
    expect(shadowLine).toMatch(/It is in the picture on \d of 6 frames/);
    expect(shadowLine).toMatch(/It falls on one flat ground plane at -?[\d.]+ m, the height of his contact \(the lowest solid row of his matte on his card\)\. His caster was turned [\d.]+ degrees at the top of his outline, about the upright line through the middle of the lowest band of his matte; the turn grows with height and his base is not turned\. It changes the plate\./);
    expect(shadowLine).toMatch(/\(1\) it falls on one flat ground plane at the height of his contact.*It does not climb a wall, a step or anything else.*\(2\) the caster is his front outline turned to face the sun.*\(3\) the plate's own light is whatever the generator drew.*\(4\) the guide's set and its stand-in people are not in this pass.*\(5\) nothing else of the plate casts onto him, and he takes no light from it\. \(6\) it is a draft step: a test until the owner judges it\.$/);
    expect(lines.find((w) => w.startsWith("The plate was brought to his white"))).toMatch(/before his shadow and before he was laid over it\. It changes the plate\..*It is a test until the owner judges it\.$/);
    expect(JSON.stringify(report)).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat/i);
  });

  it("is refused when the report's account of the plate is not what the job asked: asked and not said, said and not asked, other numbers, another sun", () => {
    const off = (finish: Rec) => ({ ...cast.options, finish: { ...cast.options.finish, ...finish } });
    // the same report for a job that asked for no shadow, or no gain, or other numbers
    expect(errorOf(castChanged(() => {}, { options: off({ shadow: 0 }) }))).toMatch(/shadow/);
    expect(errorOf(castChanged(() => {}, { options: off({ scene_gain_g: 1 }) }))).toMatch(/scene_gain_g/);
    expect(errorOf(castChanged(() => {}, { options: off({ shadow_soft: 6 }) }))).toMatch(/shadow_soft/);
    // the settings agree and the report's own account does not
    expect(errorOf(castChanged((b) => void ((b.report.shadow as Rec).applied = false)))).toMatch(/asked for his shadow on the plate, and the report does not say it was laid/);
    expect(errorOf(castChanged((b) => void delete b.report.shadow))).toMatch(/does not say whether his shadow was laid/);
    expect(errorOf(castChanged((b) => void ((b.report.shadow as Rec).strength = 0.5)))).toMatch(/shadow strength and sun width are not the two this mask-in asked for/);
    expect(errorOf(castChanged((b) => void (((b.report.shadow as Rec).sun as Rec).azimuth = 250)))).toMatch(/the report's sun is not the set plan's \(elevation 45, azimuth 258 degrees\)/);
    expect(errorOf(castChanged(() => {}, { sun: { elevation: 30, azimuth: 258 } }))).toMatch(/sun is not the set plan's/);
    expect(errorOf(castChanged(() => {}, { sun: null }))).toMatch(/no sun from the set's plan/);
    expect(errorOf(castChanged((b) => void (((b.report.shadow as Rec).caster as Rec).what = "his side")))).toMatch(/what cast his shadow/);
    expect(errorOf(castChanged((b) => void (((b.report.shadow as Rec).in_shadow as Rec).px = [1, 2])))).toMatch(/how many pixels his shadow covers/);
    expect(errorOf(castChanged((b) => void (((b.report.shadow as Rec).caster as Rec).turn_degrees = 150)))).toMatch(/turned at most 90 degrees/);
    expect(errorOf(castChanged((b) => void delete ((b.report.shadow as Rec).caster as Rec).pivot))).toMatch(/where his caster was turned about/);
    expect(errorOf(castChanged((b) => void ((b.report.shadow as Rec).set_in_pass = true)))).toMatch(/guide's set was left out of the shadow pass/);
    expect(errorOf(castChanged((b) => void delete (b.report.shadow as Rec).set_in_pass))).toMatch(/guide's set was left out of the shadow pass/);
    // a report without the ground's height (a worker from before the ground plane) is refused
    expect(errorOf(castChanged((b) => void delete (b.report.shadow as Rec).ground))).toMatch(/height of the ground plane his shadow falls on/);
    expect(errorOf(castChanged((b) => void delete ((b.report.shadow as Rec).ground as Rec).z))).toMatch(/height of the ground plane/);
    expect(errorOf(castChanged((b) => void (((b.report.shadow as Rec).ground as Rec).z = "0.1")))).toMatch(/height of the ground plane/);
    expect(errorOf(castChanged((b) => void (((b.report.shadow as Rec).ground as Rec).contact_share_down = 1.5)))).toMatch(/height of the ground plane/);
    expect(errorOf(castChanged((b) => void delete ((b.report.shadow as Rec).ground as Rec).low_sun))).toMatch(/height of the ground plane/);
    // a sun under 5 degrees is said, and its words are kept
    const low = castChanged((b) => void Object.assign((b.report.shadow as Rec).ground as Rec, { low_sun: true, low_sun_words: "the sun is lower than 5 degrees: the ground plane is sized for a 5 degree sun" })) as { ok: true; value: MaskInResult };
    expect(((low.value.report.shadow as Rec).ground as Rec)).toMatchObject({ low_sun: true, low_sun_words: expect.stringMatching(/^the sun is lower than 5 degrees/) });
    expect(errorOf(castChanged((b) => { const sh = b.report.shadow as Rec; delete sh.ground; delete sh.set_in_pass; sh.receiver = "the set"; sh.set_casts = false; }))).toMatch(/height of the ground plane/);
    expect(errorOf(castChanged((b) => void (((b.report.shadow as Rec).in_shadow as Rec).darkest = [0.95, 0, 0, 0, 0, 0])))).toMatch(/at its darkest/);
    // the worker rounds the darkest share to 4 decimals, so it can read up to 0.00005 over a shadow asked with more decimals: that is not a refusal
    expect(castChanged((b) => void ((((b.report.shadow as Rec).in_shadow as Rec).darkest as number[])[0] = 0.72004))).toMatchObject({ ok: true });
    expect(errorOf(castChanged((b) => void ((((b.report.shadow as Rec).in_shadow as Rec).darkest as number[])[0] = 0.7202)))).toMatch(/at its darkest/);
    expect(errorOf(castChanged((b) => void ((b.report.scene_gain as Rec).applied = false)))).toMatch(/asked for the plate to be brought to his white, and the report does not say it was/);
    expect(errorOf(castChanged((b) => void ((b.report.scene_gain as Rec).rgb = [0.7, 0.724, 0.679])))).toMatch(/gains on the plate are not the three/);
    // and the plain run, for a plain job, says neither; said to have either, it is refused
    expect(errorOf(changed((b) => void ((b.report.shadow as Rec).applied = true)))).toMatch(/asked for no shadow, and the report says his shadow was laid/);
    expect(errorOf(changed((b) => void ((b.report.scene_gain as Rec).applied = true)))).toMatch(/asked for the plate as it was decoded, and the report says it was brought to his white/);
    expect(errorOf(changed((b) => void delete b.report.scene_gain))).toMatch(/does not say whether the plate was brought to his white/);
    const plainKept = (acceptMaskIn(kept.maskIn, kept.spec, bound) as { value: MaskInResult }).value.report;
    expect(plainKept.scene_gain).toEqual({ applied: false, rgb: [1, 1, 1] });
    expect(plainKept.shadow).toEqual({ applied: false, strength: 0, soft_degrees: 4 });
    expect((plainKept.warnings as string[]).some((w) => /shadow|his white/.test(w))).toBe(false);
    // a worker older than these numbers reports eight settings: refused before the plate is read
    expect(errorOf(changed((b) => { for (const k of ["scene_gain_r", "scene_gain_g", "scene_gain_b", "shadow", "shadow_soft"]) delete ((b.report.finish as Rec).settings as Rec)[k]; }))).toMatch(/was not run with the scene_gain_r this mask-in asked for \(1\)/);
  });
});

describe("a mask-in with his shadow carried up to his base (a real run kept as workers/blender/__fixtures__/maskInBodyShadowBase.json)", () => {
  const run = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyShadowBase.json", "utf8")) as { spec: Rec; plateAssetId: string; options: MaskInOptions; sun: { elevation: number; azimuth: number }; maskIn: Rec };
  const runBound = { plateAssetId: run.plateAssetId, options: run.options, sun: run.sun };
  const runChanged = (edit: (b: { report: Rec }) => void, over: Partial<typeof runBound> = {}) => {
    const copy = JSON.parse(JSON.stringify(run.maskIn));
    edit(copy);
    return acceptMaskIn(copy, run.spec, { ...runBound, ...over });
  };
  const baseOf = (b: { report: Rec }) => (b.report.shadow as Rec).base as Rec;

  it("is accepted for the job that asked for it, and the kept report says how far his shadow was carried, on its factor, with its limits", () => {
    expect(run.options.finish).toMatchObject({ shadow: 0.72, shadow_base: 0.2 });
    const got = acceptMaskIn(run.maskIn, run.spec, runBound);
    expect(got).toMatchObject({ ok: true });
    const report = (got as { value: MaskInResult }).value.report;
    const base = (report.shadow as Rec).base as Rec;
    // the worker's own record, rebuilt from its numbers: the same, sentence for sentence
    expect(base).toEqual(baseOf(run.maskIn as { report: Rec }));
    expect(base).toMatchObject({ asked: true, applied: true, share: 0.2, frames: 6, rows_most: 15, rows_most_frame: 6 });
    expect((base.rows as number[]).every((v) => v <= ((base.rows_allowed as Rec).most as number))).toBe(true);
    expect(base.px_at).toEqual({ first: (base.px as number[])[0], middle: (base.px as number[])[2], last: (base.px as number[])[5] });
    expect(String(base.what)).toMatch(/^his shadow was carried up to his base \(shadow_base 0\.2\): in each column of his base where his shadow starts under it, the floor between the two was given the darkest level his shadow reaches under it before it next lightens \(looked for within twice the most rows and two more under his base\), and the first rows of his shadow lighter than that were darkened to it\. At the most 15 rows in one column \(on frame 6, where the most allowed was \d+ rows: 20% of his shown width, the width of his whole matte on that frame, arms included\) and \d+ pixels of one frame\. It changes his shadow's factor before the plate is multiplied by it, and only under the lowest pixel of his matte in a column: the factor is changed at no pixel where his matte is 0\.5 or more\. It changes the plate\./);
    // the two counts of what the most rows left, and the frames skipped between frames carried: kept, and none on this run
    expect(base.higher).toMatchObject({ columns: [0, 0, 0, 0, 0, 0], frames: 0, frames_list: [], columns_most: 0 });
    expect(base.gaps).toEqual({ what: "the frames on which nothing was carried, between frames on which it was", frames: 0, frames_list: [] });
    expect(base.limits as string[]).toHaveLength(5);
    expect(String((base.limits as string[])[2])).toMatch(/^nothing above his base is changed in any column: light between an arm and his body/);
    // in the order: on the factor, before his shadow is laid
    const order = (report.finish as Rec).order as string[];
    const at = order.indexOf("his shadow carried up to his base (shadow_base 0.2), on its factor");
    expect(at).toBeGreaterThan(-1);
    expect(order[at + 1]).toBe("his shadow laid on the plate (shadow 0.72, the sun 4 degrees wide), in linear light");
    expect((report.proof as Rec).levels).toBe(0);
    expect(report.his_pixels).toMatchObject({ plate: expect.stringMatching(/; his shadow was laid on the plate .*; his shadow was carried up to his base where his base is not level in his take \(shadow_base 0\.2\), a test until the owner judges it\. It changes the plate\./) });
    const line = (report.warnings as string[]).find((w) => w.startsWith("His shadow was carried up to his base"));
    expect(line).toMatch(/\(shadow_base 0\.2\), on 6 of 6 frames: at the most 15 rows in one column \(frame 6\) and \d+ pixels of one frame\. It changes the plate\..*Its limits: \(1\) it is a rule in the picture, on the plate, column by column.*\(5\) it is a draft step: a test until the owner judges it\.$/);
    expect(JSON.stringify(report)).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat/i);
    expect(JSON.stringify(base)).not.toMatch(/\b3D\b/);
  });

  it("is refused when the report's account of the carry is not what the job asked, or says more than its own numbers allow", () => {
    const off = (finish: Rec) => ({ ...run.options, finish: { ...run.options.finish, ...finish } });
    // the same report for a job that did not ask, or asked for another share
    expect(errorOf(runChanged(() => {}, { options: off({ shadow_base: 0 }) }))).toMatch(/shadow_base/);
    expect(errorOf(runChanged(() => {}, { options: off({ shadow_base: 0.1 }) }))).toMatch(/shadow_base/);
    // the settings agree and the report's own account does not
    expect(errorOf(runChanged((b) => void delete (b.report.shadow as Rec).base))).toMatch(/carry of his shadow up to his base is not the share this mask-in asked for/);
    expect(errorOf(runChanged((b) => void (baseOf(b).share = 0.25)))).toMatch(/is not the share this mask-in asked for/);
    expect(errorOf(runChanged((b) => void (baseOf(b).asked = false)))).toMatch(/is not the share this mask-in asked for/);
    expect(errorOf(runChanged((b) => void (baseOf(b).rows = [1, 2])))).toMatch(/does not say, on every frame, how many rows his shadow was carried up to his base and over how many pixels, with at most 144 rows \(shadow_base 0\.2 of the frame's width\)/);
    expect(errorOf(runChanged((b) => void ((baseOf(b).rows as number[])[0] = 145)))).toMatch(/with at most 144 rows/);
    expect(errorOf(runChanged((b) => void ((baseOf(b).rows as number[])[0] = 2.5)))).toMatch(/with at most 144 rows/);
    expect(errorOf(runChanged((b) => void ((baseOf(b).px as (number | string)[])[0] = "9")))).toMatch(/with at most 144 rows/);
    expect(errorOf(runChanged((b) => void delete baseOf(b).rows_allowed))).toMatch(/with at most 144 rows/);
    expect(errorOf(runChanged((b) => void ((baseOf(b).rows as number[])[0] = ((baseOf(b).rows_allowed as Rec).most as number) + 1)))).toMatch(/carried further up to his base than the most rows it says it may be/);
    expect(errorOf(runChanged((b) => void delete baseOf(b).beyond))).toMatch(/in how many columns of his base his shadow starts further under it than it may be carried/);
    expect(errorOf(runChanged((b) => void delete baseOf(b).higher))).toMatch(/in how many columns his lower outline ends higher above his lowest row than his shadow may be carried, with his shadow starting under it/);
    expect(errorOf(runChanged((b) => void ((baseOf(b).higher as Rec).columns = [0, 0, 0])))).toMatch(/in how many columns his lower outline ends higher above his lowest row/);
    expect(errorOf(runChanged((b) => void (((baseOf(b).higher as Rec).columns as number[])[2] = 721)))).toMatch(/in how many columns his lower outline ends higher above his lowest row/);
    expect(errorOf(runChanged((b) => void (((baseOf(b).higher as Rec).columns as number[])[2] = -1)))).toMatch(/in how many columns his lower outline ends higher above his lowest row/);
    expect(errorOf(runChanged((b) => void (baseOf(b).applied = false)))).toMatch(/where it counts no pixel of it, or the other way/);
    // the count is kept from the worker's per-frame numbers, and the warning is AVT's own sentence
    const above = runChanged((b) => void (((baseOf(b).higher as Rec).columns as number[])[2] = 18)) as { ok: true; value: MaskInResult };
    expect(above.ok).toBe(true);
    expect(((above.value.report.shadow as Rec).base as Rec).higher).toMatchObject({ columns: [0, 0, 18, 0, 0, 0], frames: 1, frames_list: [[3, 3]], columns_most: 18 });
    expect((above.value.report.warnings as string[]).some((w) => w.includes("On 1 frame part of his lower outline ends more than the most rows above his lowest row with his shadow starting under it (in up to 18 columns): it was not taken for his base."))).toBe(true);
    // the frames skipped between frames carried are read from the pixels counted, never from what the worker lists
    const skipped = runChanged((b) => {
      (baseOf(b).rows as number[])[2] = 0;
      (baseOf(b).px as number[])[2] = 0;
      baseOf(b).gaps = { frames: 0, frames_list: [] };
    }) as { ok: true; value: MaskInResult };
    expect(skipped.ok).toBe(true);
    expect(((skipped.value.report.shadow as Rec).base as Rec).gaps).toEqual({ what: "the frames on which nothing was carried, between frames on which it was", frames: 1, frames_list: [[3, 3]] });
    expect(((skipped.value.report.shadow as Rec).base as Rec).frames_list).toEqual([[1, 2], [4, 6]]);
    expect((skipped.value.report.warnings as string[]).some((w) => w.includes("On 1 frame (3) nothing was carried, between frames on which it was: look at them."))).toBe(true);
    expect(errorOf(runChanged((b) => void delete baseOf(b).rows_allowed_there))).toMatch(/the most rows his shadow could be carried on the frame it was carried furthest/);
    // sentences the worker wrote are not what is kept: AVT writes its own from the numbers
    const reworded = runChanged((b) => void Object.assign(baseOf(b), { what: "his shadow was repainted", limits: ["none"] })) as { ok: true; value: MaskInResult };
    expect(reworded.ok).toBe(true);
    expect(((reworded.value.report.shadow as Rec).base as Rec).what).toBe(baseOf(run.maskIn as { report: Rec }).what);
    expect(((reworded.value.report.shadow as Rec).base as Rec).limits).toEqual(baseOf(run.maskIn as { report: Rec }).limits);
    // a run that carried nothing on any frame is said as that, and adds nothing to the order
    const none = runChanged((b) => void Object.assign(baseOf(b), { applied: false, rows: [0, 0, 0, 0, 0, 0], px: [0, 0, 0, 0, 0, 0], rows_most: 0 })) as { ok: true; value: MaskInResult };
    expect(none.ok).toBe(true);
    expect((none.value.report.shadow as Rec).base).toMatchObject({ asked: true, applied: false, frames: 0, what: "his shadow was asked to be carried up to his base (shadow_base 0.2) and on no frame does it start under his base, within the most rows, without already meeting it. Nothing was changed for it." });
    expect(((none.value.report.finish as Rec).order as string[]).some((l) => /carried up to his base/.test(l))).toBe(false);
    expect(String((none.value.report.his_pixels as Rec).plate)).not.toMatch(/carried up to his base/);
    expect((none.value.report.warnings as string[]).some((w) => /^His shadow was asked to be carried up to his base \(shadow_base 0\.2\) and on no frame/.test(w))).toBe(true);
  });

  it("is said of no job that did not ask for it: the kept shadow run has no such record, and one that says it is refused", () => {
    const cast = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyShadow.json", "utf8")) as { spec: Rec; plateAssetId: string; options: MaskInOptions; sun: { elevation: number; azimuth: number }; maskIn: Rec };
    const castBound = { plateAssetId: cast.plateAssetId, options: cast.options, sun: cast.sun };
    expect(cast.options.finish.shadow_base).toBe(0);
    const got = acceptMaskIn(cast.maskIn, cast.spec, castBound) as { ok: true; value: MaskInResult };
    expect(got.ok).toBe(true);
    expect(got.value.report.shadow).not.toHaveProperty("base");
    expect(JSON.stringify(got.value.report)).not.toMatch(/carried up to his base/);
    const copy = JSON.parse(JSON.stringify(cast.maskIn));
    (copy.report.shadow as Rec).base = baseOf(run.maskIn as { report: Rec });
    expect(errorOf(acceptMaskIn(copy, cast.spec, castBound))).toMatch(/did not ask for his shadow to be carried up to his base, and the report says something of it/);
    // asked with no shadow: the report has to say it did nothing, and the kept record says so in AVT's words
    const alone = { ...kept.options, finish: { ...kept.options.finish, shadow_base: 0.1 } };
    const said = (edit: (b: { report: Rec }) => void) => {
      const body = JSON.parse(JSON.stringify(kept.maskIn));
      ((body.report.finish as Rec).settings as Rec).shadow_base = 0.1;
      (((body.report.inputs as Rec).options as Rec).finish as Rec).shadow_base = 0.1;
      edit(body);
      return acceptMaskIn(body, kept.spec, { ...bound, options: alone });
    };
    expect(errorOf(said(() => {}))).toMatch(/carry of his shadow up to his base is not the share this mask-in asked for/);
    expect(errorOf(said((b) => void ((b.report.shadow as Rec).base = { asked: true, applied: true, share: 0.1 })))).toMatch(/asked for no shadow, and the report says his shadow was carried up to his base/);
    const quiet = said((b) => void ((b.report.shadow as Rec).base = { asked: true, applied: false, share: 0.1, what: "anything" })) as { ok: true; value: MaskInResult };
    expect(quiet.ok).toBe(true);
    expect(quiet.value.report.shadow).toEqual({ applied: false, strength: 0, soft_degrees: 4, base: { asked: true, applied: false, share: 0.1, what: "his shadow was asked to be carried up to his base (shadow_base 0.1) and no shadow is laid on the plate (shadow 0). Nothing was changed for it." } });
  });
});

describe("a mask-in with hand-given shapes on his matte (a real run kept as workers/blender/__fixtures__/maskInBodyShapes.json)", () => {
  const shaped = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyShapes.json", "utf8")) as { spec: Rec; plateAssetId: string; options: MaskInOptions; sun: { elevation: number; azimuth: number }; maskIn: Rec };
  const bound = { plateAssetId: shaped.plateAssetId, options: shaped.options, sun: shaped.sun };
  const changed = (edit: (b: { report: Rec }) => void, over: Partial<typeof bound> = {}) => {
    const copy = JSON.parse(JSON.stringify(shaped.maskIn));
    edit(copy);
    return acceptMaskIn(copy, shaped.spec, { ...bound, ...over });
  };
  const errorOf = (got: unknown) => (got as { error?: string }).error ?? "";
  const shapesOf = (b: { report: Rec }) => ((b.report.matte as Rec).shapes as Rec).shapes as Rec[];
  const withShapes = (shapes: unknown) => ({ ...shaped.options, matte_shapes: shapes as MaskInOptions["matte_shapes"] });

  it("is accepted for the job that gave the shapes, and the kept report says each shape, its counts, that they are not tracked, and that it is a test", () => {
    const got = acceptMaskIn(shaped.maskIn, shaped.spec, bound);
    expect(got).toMatchObject({ ok: true });
    const report = (got as { value: MaskInResult }).value.report;
    const record = (report.matte as Rec).shapes as Rec;
    expect(record).toMatchObject({ applied: true, take_size: [270, 480] });
    expect(String(record.not_tracked)).toMatch(/^the shapes are not tracked/);
    expect(String(record.line)).toMatch(/they are not tracked, his take's colour pixels are not changed, and it is a test until the owner judges it$/);
    const list = record.shapes as Rec[];
    expect(list).toHaveLength(4);
    expect(list[1]).toMatchObject({ op: "cut", feather: 2, frames: [2, 4], whole_shot: false, at: { first: { frame: 2, take_frame: 2 }, middle: { frame: 3 }, last: { frame: 4 } } });
    expect(list[3]).toMatchObject({ none_changed: true, changed_frames: 0 });
    expect((report.matte as Rec).used).toMatch(/^CHANGED, not as it came: 4 hand-given shapes were \(3 cuts and 1 add\) laid on his take's matte before the card pass; they are not tracked\./);
    expect(((report.finish as Rec).order as string[])[0]).toBe("his matte changed by 4 hand-given shapes (3 cuts and 1 add), on his take's frames before the card pass");
    expect((report.his_pixels as Rec).matte).toMatch(/^his matte was changed by 4 hand-given shapes \(3 cuts and 1 add\) before he was laid over the plate: .*; his matte is otherwise used as the shapes leave it$/);
    expect((report.proof as Rec).levels).toBe(0);
    const lines = (report.warnings as string[]).join(" ");
    expect(lines).toMatch(/His matte was changed by 4 hand-given shapes \(3 cuts and 1 add\), in the order given, before the card pass: every step after it reads the matte as the shapes leave it\. Shape 1: a cut of 4 points, feather 1 px, on the whole shot: pixels over alpha 0\.5, \d+ before and \d+ after on guide frame 1/);
    expect(lines).toMatch(/The shapes are not tracked: each is the same polygon/);
    expect(lines).toMatch(/His take's colour pixels are not changed, only its matte; an add shows what the take has there, which can be his room, and where this report says the matte as it came it means the matte as the shapes left it\. It is a test until the owner judges it\./);
    expect(lines).toMatch(/Shape 4 changed no pixel of his matte on any frame it names\./);
    expect(JSON.stringify(report)).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat/i);
  });

  it("is refused when the report's account of the shapes is not what the job gave: given and not said, said and not given, other shapes, other frames, other counts", () => {
    const none = { ...shaped.options };
    delete none.matte_shapes;
    expect(errorOf(acceptMaskIn(shaped.maskIn, shaped.spec, { ...bound, options: none }))).toMatch(/gave no shapes for his matte, and the report says shapes were laid on it/);
    expect(errorOf(changed((b) => void ((b.report.matte as Rec).shapes = { applied: false })))).toMatch(/gave shapes for his matte, and the report does not say they were laid/);
    expect(errorOf(changed((b) => void delete (b.report.matte as Rec).shapes))).toMatch(/does not say whether hand-given shapes changed his matte/);
    expect(errorOf(changed((b) => void shapesOf(b).pop()))).toMatch(/gave 4 shapes for his matte and the report says 3 were laid/);
    expect(errorOf(changed((b) => void (shapesOf(b)[0].op = "add")))).toMatch(/shape 1 on his matte is not the one this mask-in gave/);
    expect(errorOf(changed((b) => void ((shapesOf(b)[2].polygon as number[][])[0][0] = 11)))).toMatch(/shape 3 on his matte is not the one this mask-in gave/);
    expect(errorOf(changed((b) => void (shapesOf(b)[1].feather = 1)))).toMatch(/shape 2 on his matte is not the one this mask-in gave/);
    expect(errorOf(changed((b) => void (shapesOf(b)[1].frames = [2, 5])))).toMatch(/shape 2 on his matte is not laid on the frames this mask-in gave \(2 to 4\)/);
    expect(errorOf(changed((b) => void (shapesOf(b)[0].whole_shot = false)))).toMatch(/shape 1 on his matte is not laid on the frames/);
    expect(errorOf(changed((b) => void delete (shapesOf(b)[0].at as Rec).middle))).toMatch(/how many matte pixels were over alpha 0\.5 before and after it/);
    expect(errorOf(changed((b) => void (((shapesOf(b)[1].at as Rec).first as Rec).frame = 1)))).toMatch(/how many matte pixels were over alpha 0\.5/);
    expect(errorOf(changed((b) => void (((shapesOf(b)[1].at as Rec).first as Rec).take_frame = 5)))).toMatch(/not of the take frame the guide shows on guide frame 2/);
    expect(errorOf(changed((b) => void (((shapesOf(b)[0].at as Rec).first as Rec).changed = 1e9)))).toMatch(/how many matte pixels were over alpha 0\.5/);
    expect(errorOf(changed((b) => void ((shapesOf(b)[0].changed_most as Rec).px = 0)))).toMatch(/the most matte pixels shape 1 changed/);
    expect(errorOf(changed((b) => void (shapesOf(b)[3].none_changed = false)))).toMatch(/on how many frames shape 4 changed his matte/);
    expect(errorOf(changed((b) => void (shapesOf(b)[0].held_beyond = [[2, 3]])))).toMatch(/reaches through the take's held last frame/);
    // the same report, held to a job whose shape reaches further outside his take's picture than one picture's size
    const far = (shaped.options.matte_shapes ?? []).map((s, i) => (i === 0 ? { ...s, polygon: [[-271, 420], [290, 420], [290, 600], [-20, 600]] } : s));
    expect(errorOf(acceptMaskIn(shaped.maskIn, shaped.spec, { ...bound, options: withShapes(far) }))).toMatch(/do not fit this guide and his take: options\.matte_shapes\[0\]\.polygon\[0\] is more than one picture's size outside his take's picture \(270 by 480\)/);
  });

  it("is refused for a report with no account of shapes on a job that gave none (an older worker's report), and accepted with { applied: false }", () => {
    const plain = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBody.json", "utf8")) as { spec: Rec; plateAssetId: string; options: MaskInOptions; maskIn: Rec };
    expect(((plain.maskIn.report as Rec).matte as Rec).shapes).toEqual({ applied: false });
    expect(acceptMaskIn(plain.maskIn, plain.spec, { plateAssetId: plain.plateAssetId, options: plain.options })).toMatchObject({ ok: true });
    const older = JSON.parse(JSON.stringify(plain.maskIn));
    delete ((older.report as Rec).matte as Rec).shapes;
    expect(errorOf(acceptMaskIn(older, plain.spec, { plateAssetId: plain.plateAssetId, options: plain.options }))).toMatch(/does not say whether hand-given shapes changed his matte/);
  });
});

describe("a mask-in with the plate's sky brought to a colour (a real run kept as workers/blender/__fixtures__/maskInBodySky.json)", () => {
  const sky = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodySky.json", "utf8")) as { spec: Rec; plateAssetId: string; options: MaskInOptions; maskIn: Rec };
  const skyBound = { plateAssetId: sky.plateAssetId, options: sky.options };
  const skyChanged = (edit: (b: { report: Rec }) => void, over: Partial<typeof skyBound> = {}) => {
    const copy = JSON.parse(JSON.stringify(sky.maskIn));
    edit(copy);
    return acceptMaskIn(copy, sky.spec, { ...skyBound, ...over });
  };
  const said = (b: { report: Rec }) => b.report.sky as Rec;

  it("is accepted for the job that asked for it, and the kept report says the colour measured, the target, the reach and amount, and what the key touched", () => {
    expect(sky.options.finish).toMatchObject({ sky_r: 0.748, sky_g: 0.782, sky_b: 0.821, sky_amount: 1, sky_reach: 26 });
    const got = acceptMaskIn(sky.maskIn, sky.spec, skyBound);
    expect(got).toMatchObject({ ok: true });
    const report = (got as { value: MaskInResult }).value.report;
    const kept = report.sky as Rec;
    const raw = (sky.maskIn.report as Rec).sky as Rec;
    expect(kept).toMatchObject({ asked: true, applied: true, found: true, target_rgb: [0.748, 0.782, 0.821], amount: 1, reach: 26, least_share: 0.02, top_share: 0.3, sampled_frames: [1, 2, 3, 4, 6], sampled_plate_frames: [1, 2, 3, 4, 6] });
    expect(kept.measured_lab).toEqual(raw.measured_lab);
    expect(kept.target_lab).toEqual(raw.target_lab);
    expect(kept.shift_lab).toEqual(raw.shift_lab);
    const touched = kept.touched as Rec;
    const share = touched.share as number[];
    expect(share).toEqual((raw.touched as Rec).share);
    expect(touched.share_at).toEqual({ first: share[0], middle: share[2], last: share[5] });
    expect(touched.share_least).toBe(Math.min(...share));
    expect(touched.share_most).toBe(Math.max(...share));
    // AVT's own words and numbers for the key, the same the worker wrote
    expect(kept.key).toEqual(raw.key);
    expect(kept.what).toBe(raw.what);
    expect(kept.how).toMatch(/^once for the render/);
    expect(kept.limits).toEqual([...MASK_IN_SKY_LIMITS]);
    expect(raw.limits).toEqual([...MASK_IN_SKY_LIMITS]);
    const order = (report.finish as Rec).order as string[];
    expect(order.slice(0, 2)).toEqual(["the plate's sky brought toward red 0.748, green 0.782, blue 0.821 (amount 1, reach 26), a colour key on the plate", "card over plate (straight alpha)"]);
    expect(order).toEqual(((sky.maskIn.report as Rec).finish as Rec).order);
    expect((report.proof as Rec).levels).toBe(0);
    // what was done to his pixels reads the same from the worker's own report and from the kept one
    expect(report.his_pixels).toEqual(maskInHisPixels(sky.maskIn.report as Rec));
    expect((report.his_pixels as Rec).plate).toBe(`the plate's sky was brought toward the colour asked (red 0.748, green 0.782, blue 0.821; amount 1, reach 26), a colour shift on the plate and a test until the owner judges it; the plate is laid as it was decoded: no gain; no shadow of him is laid on the plate. ${MASK_IN_PLATE_EDGE}`);
    expect(((sky.maskIn.report as Rec).his_pixels as Rec).plate).toBe((report.his_pixels as Rec).plate);
    const line = (report.warnings as string[]).find((w) => w.startsWith("The plate's sky was brought toward the colour asked"));
    expect(line).toMatch(/\(red 0\.748, green 0\.782, blue 0\.821; amount 1, reach 26\), before anything else was done to the plate\. The plate's own sky measured as lightness [\d.]+ of 100, green-to-red [+-][\d.]+, blue-to-yellow -[\d.]+, read once for the render from the smooth part of the top 30% of 5 plate frames \([\d.]+% of the pixels looked at were smooth\); the target is lightness 80\.01 of 100, green-to-red -1\.03, blue-to-yellow -5\.98\./);
    expect(line).toMatch(/The key touched [\d.]+% of the plate's pixels on the first frame, [\d.]+% on the middle and [\d.]+% on the last \(from [\d.]+% to [\d.]+% over the shot\)\. It changes the plate\./);
    expect(line).toMatch(/Its limits: \(1\) it shifts colour\. It does not draw clouds.*\(2\) the sky is found by its colour, not by its shape.*With a pale or grey sky, pale stone, white cloth and cloud are within the reach and move with it\. Look at the stills\. \(3\) parts of the sky further than the reach from its middle colour are not moved.*Where the sky grades out of the reach a band can show.*Look at the sky from top to horizon\. \(4\) the plate's own sky colour is read once.*leave this off for a shot with no sky\. \(5\) the same measured colour and the same target are used on every frame.*\(6\) only what the key reaches moves.*\(7\) it is a draft step: a test until the owner judges it\.$/);
    // the worker's own report words it the same
    expect(maskInVerdict(sky.maskIn.report as Rec).lines).toContain(line);
    // the kept run brings a deep blue sky to a pale haze at reach 26: a large shift beside the key's falloff. The kept report
    // warns of a band, in words built here from the report's own numbers, and the worker's own report said the same (less the
    // capital). Its sky is far from grey, so nothing is said of a pale sky.
    const band = (report.warnings as string[]).filter((w) => w.startsWith("The sky's shift is large beside the key's falloff"));
    expect(band).toHaveLength(1);
    expect(band[0]).toMatch(/^The sky's shift is large beside the key's falloff: the keyed colour moves [\d.]+ \(in the key's own colour distance, the amount included\) while the key falls from whole to nothing over 15\.6, [\d.]+ times the most that keeps the sky's tones in order\. Where the sky grades out of the reach, toward a horizon or a cloud, its tones can reverse and a band can show: look at the sky from top to horizon\. A smaller sky_amount makes it gentler; so does a wider sky_reach, which takes in more of the plate\.$/);
    expect(band).toEqual(maskInSkyCautions(report.sky as Rec));
    expect((sky.maskIn.report.warnings as string[])).toContain(band[0].charAt(0).toLowerCase() + band[0].slice(1));
    expect((report.warnings as string[]).indexOf(band[0])).toBe((report.warnings as string[]).indexOf(line as string) + 1);
    expect((report.warnings as string[]).some((w) => /sky is pale/.test(w))).toBe(false);
    // the same report with a pale sky measured: the kept words say so as well (the warning is built from the report's numbers)
    const pale = maskInSkyCautions({ ...(report.sky as Rec), measured_lab: [80, -1, -6], shift_lab: [-2, 0.5, -3] });
    expect(pale).toEqual(["The plate's sky is pale (its colour is 6.1 from grey, and the reach is 26): stone, white cloth and cloud of about its lightness are within the reach and were shifted with it. Look at the stills."]);
    expect(JSON.stringify(report)).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat|not touched/i);
  });

  it("is refused when the report's account of the sky is not what the job asked: asked and not said, said and not asked, another colour, amount or reach", () => {
    const other = (finish: Rec) => ({ ...sky.options, finish: { ...sky.options.finish, ...finish } });
    // the same report for a job that asked for no sky, another colour, another amount or another reach
    expect(errorOf(skyChanged(() => {}, { options: other({ sky_amount: 0 }) }))).toMatch(/sky_amount/);
    expect(errorOf(skyChanged(() => {}, { options: other({ sky_b: 0.9 }) }))).toMatch(/sky_b/);
    expect(errorOf(skyChanged(() => {}, { options: other({ sky_reach: 30 }) }))).toMatch(/sky_reach/);
    // the settings agree and the report's own account does not
    expect(errorOf(skyChanged((b) => void delete b.report.sky))).toMatch(/does not say whether the plate's sky was brought to a colour/);
    expect(errorOf(skyChanged((b) => void (said(b).asked = false)))).toMatch(/asked for the plate's sky to be brought to a colour, and the report does not say it was asked/);
    expect(errorOf(skyChanged((b) => void (said(b).applied = false)))).toMatch(/says the plate has a sky to read and does not say it was shifted/);
    expect(errorOf(skyChanged((b) => void (said(b).target_rgb = [0.748, 0.782, 0.9])))).toMatch(/sky colour is not the one this mask-in asked for/);
    expect(errorOf(skyChanged((b) => void (said(b).amount = 0.5)))).toMatch(/sky amount and reach are not the two this mask-in asked for/);
    expect(errorOf(skyChanged((b) => void (said(b).reach = 40)))).toMatch(/sky amount and reach are not the two/);
    // the frames the sky was read on are the ones it is read on, paired to the plate as AVT pairs it
    expect(errorOf(skyChanged((b) => void (said(b).sampled_frames = [1])))).toMatch(/read on the frames it is read on/);
    expect(errorOf(skyChanged((b) => void (said(b).sampled_plate_frames = [1, 2, 3, 4, 5])))).toMatch(/read on the frames it is read on/);
    expect(errorOf(skyChanged((b) => void (said(b).top_share = 0.5)))).toMatch(/top 30% of the plate, with 2% smooth as the least/);
    expect(errorOf(skyChanged((b) => void (said(b).least_share = 0)))).toMatch(/top 30% of the plate, with 2% smooth as the least/);
    expect(errorOf(skyChanged((b) => void delete said(b).smooth_share))).toMatch(/how much of the top of the plate is smooth/);
    // a shift where the report itself measured no sky
    expect(errorOf(skyChanged((b) => void (said(b).smooth_share = 0.01)))).toMatch(/shifted where it measured no sky to read/);
    // at the line itself: the script decides "found" on the share as it reports it (five places), so a true share of
    // 0.019996 arrives as 0.02 with a sky found and shifted, and is accepted here; 0.01999 with a shift is refused
    expect(skyChanged((b) => void (said(b).smooth_share = 0.02))).toMatchObject({ ok: true });
    expect(errorOf(skyChanged((b) => void (said(b).smooth_share = 0.01999)))).toMatch(/shifted where it measured no sky to read/);
    expect(readFileSync("workers/blender/mask_in_comp.py", "utf8")).toMatch(/share = round\(float\(len\(values\)\) \/ looked, 5\) if looked else 0\.0\n    found = share >= SKY_LEAST\n/);
    // the target is the colour asked, worked out here again; the shift is the amount times (target less measured)
    expect(errorOf(skyChanged((b) => void (said(b).target_lab = [70, -1.03, -5.98])))).toMatch(/sky target is not the colour this mask-in asked for/);
    expect(errorOf(skyChanged((b) => void (said(b).shift_lab = [10, 0, 10])))).toMatch(/sky shift is not the amount asked times/);
    expect(errorOf(skyChanged((b) => void delete said(b).measured_lab))).toMatch(/the plate's own sky colour, the target and the shift as three numbers each/);
    expect(errorOf(skyChanged((b) => void (said(b).measured_lab = [150, 0, 0])))).toMatch(/three numbers each/);
    expect(errorOf(skyChanged((b) => void ((said(b).touched as Rec).share = [0.4, 0.4])))).toMatch(/on every frame, the share of the plate's pixels the sky key touched/);
    expect(errorOf(skyChanged((b) => void ((said(b).touched as Rec).share_full = [1, 1, 1, 1, 1, 1])))).toMatch(/the share of the plate's pixels the sky key touched and the share it took fully/);
    expect(errorOf(skyChanged((b) => void delete said(b).touched))).toMatch(/the sky key touched/);
    // and the plain run, for a plain job, says no sky was asked; said to have one, it is refused
    expect(errorOf(changed((b) => void ((b.report.sky as Rec).asked = true)))).toMatch(/asked for the plate's sky as it is, and the report says a sky colour was asked for/);
    expect(errorOf(changed((b) => void ((b.report.sky as Rec).applied = true)))).toMatch(/asked for the plate's sky as it is/);
    expect(errorOf(changed((b) => void delete b.report.sky))).toMatch(/does not say whether the plate's sky was brought to a colour/);
    const plainKept = (acceptMaskIn(kept.maskIn, kept.spec, bound) as { value: MaskInResult }).value.report;
    expect(plainKept.sky).toEqual({ asked: false, applied: false });
    expect((plainKept.warnings as string[]).some((w) => /sky/.test(w))).toBe(false);
    expect((plainKept.his_pixels as Rec).plate).toBe("the plate is laid as it was decoded: no gain; no shadow of him is laid on the plate");
    // a worker older than these numbers reports thirteen settings: refused before the plate is read
    expect(errorOf(changed((b) => { for (const k of ["sky_r", "sky_g", "sky_b", "sky_amount", "sky_reach"]) delete ((b.report.finish as Rec).settings as Rec)[k]; }))).toMatch(/was not run with the sky_r this mask-in asked for \(0\)/);
  });

  it("keeps a plate with no sky to read as a thing to know, not a refusal: nothing was changed, and the report says so", () => {
    // the worker's account when under 2% of the top of the plate is smooth: asked, not found, not applied, no key
    const none = (b: { report: Rec }) => {
      const s = said(b);
      for (const k of ["measured_lab", "target_lab", "shift_lab", "key", "touched", "limits"]) delete s[k];
      Object.assign(s, { applied: false, found: false, measured_lab: null, measured_rgb: null, smooth_share: 0.004, what: "a sky colour was asked for and the plate has no sky to read" });
      ((b.report.finish as Rec).order as string[]).shift();
    };
    const got = skyChanged(none);
    expect(got).toMatchObject({ ok: true });
    const report = (got as { value: MaskInResult }).value.report;
    expect(report.sky).toMatchObject({ asked: true, applied: false, found: false, target_rgb: [0.748, 0.782, 0.821], amount: 1, reach: 26, smooth_share: 0.004, least_share: 0.02 });
    expect(report.sky).not.toHaveProperty("touched");
    expect(report.sky).not.toHaveProperty("measured_lab");
    expect(((report.finish as Rec).order as string[])[0]).toBe("card over plate (straight alpha)");
    expect((report.his_pixels as Rec).plate).toBe("a sky colour was asked for and the plate has no sky to read: its sky is left as it is; the plate is laid as it was decoded: no gain; no shadow of him is laid on the plate");
    expect(report.warnings as string[]).toContain("A sky colour was asked for (red 0.748, green 0.782, blue 0.821) and the plate has no sky to read: only 0.4% of the pixels looked at (the top 30% of 5 plate frames) are smooth, and 2% is the least. Nothing of the plate was changed for it, and the job went on.");
    // said found where it measured under the least, or not found where it measured over it, is refused
    expect(errorOf(skyChanged((b) => { none(b); said(b).smooth_share = 0.5; }))).toMatch(/says the plate has a sky to read and does not say it was shifted/);
    expect(errorOf(skyChanged((b) => { none(b); said(b).found = true; }))).toMatch(/shifted where it measured no sky to read/);
  });

  it("reads a stored row that gives a sky colour alone as the whole shift at the resting reach", () => {
    const row = { id: MASK, status: "queued", job_id: JOB, guide_id: GUIDE, shot_id: SHOT_ID, spec_revision: 4, plate_asset_id: PLATE, options: { finish: { sky_r: 0.748, sky_g: 0.782, sky_b: 0.821 } } };
    expect(maskInMatchesJob(row, JOB)).toMatchObject({ ok: true, options: { finish: { ...MASK_IN_FINISH, sky_r: 0.748, sky_g: 0.782, sky_b: 0.821, sky_amount: 1, sky_reach: 26 } } });
    expect(errorOf(maskInMatchesJob({ ...row, options: { finish: { sky_r: 0.7 } } }, JOB))).toMatch(/options do not pass/);
    expect(errorOf(maskInMatchesJob({ ...row, options: { finish: { sky_amount: 0.5 } } }, JOB))).toMatch(/options do not pass/);
  });
});

describe("an object of the plate drawn in front of him (options.occluder)", () => {
  const OCC = "00000000-0000-4000-8000-0000000000e1";
  const OCC_SHA = "e1".repeat(32);
  const asked = { ...kept.options, occluder: { matte_asset_id: OCC, feather: 1, dilate: 0 } } as MaskInOptions;
  const said = (b: { report: Rec }, over: Rec = {}) => {
    const core = ((b.report.matte as Rec).core_px as number[]).map((v) => Math.floor(v / 10));
    b.report.occluder = { asked: true, applied: true, asset_id: OCC, frames: 20, feather: 1, dilate: 0, core_px_covered: core, ...over };
    (b as Rec).occluder = { asset_id: OCC, sha256: OCC_SHA, verified: true, frames: 20, width: 540, height: 960, feather: 1, dilate: 0 };
  };

  it("keeps the asset, the plate's frame count, the dilate and feather asked, the core it covered and the warning", () => {
    const got = changed((b) => said(b), { options: asked });
    expect(got).toMatchObject({ ok: true });
    const report = (got as { value: MaskInResult }).value.report;
    const occ = report.occluder as Rec;
    const core = ((kept.maskIn.report as Rec).matte as Rec).core_px as number[];
    expect(occ).toMatchObject({ asked: true, applied: true, asset_id: OCC, sha256: OCC_SHA, frames: 20, feather: 1, dilate: 0 });
    expect(occ.covered).toEqual({ first: { frame: 1, pixels: Math.floor(core[0] / 10) }, middle: { frame: 3, pixels: Math.floor(core[2] / 10) }, last: { frame: 6, pixels: Math.floor(core[5] / 10) }, most: { frame: 6, pixels: Math.floor(core[5] / 10) } });
    expect(String(occ.warning)).toMatch(/made by a model \(the take-matte job\) from the plate.*a test until the owner judges it/s);
    const warnings = (got as { value: MaskInResult }).value.warnings.join(" ");
    expect(warnings).toMatch(new RegExp(`An object of the plate was drawn in front of him \\(occluder matte asset ${OCC}, dilate 0 px, feather 1 px\\)`));
    expect(warnings).toMatch(/It is a test until the owner judges it\./);
    expect((report.finish as Rec).order).toContain("the finished plate laid back over him through the occluder matte (dilate 0 px, feather 1 px)");
    expect(String((report.limits as string[])[1])).toMatch(/only the plate object the occluder matte names is drawn in front of him/);
  });

  it("is refused when the report and the job disagree: asked and not said, said and not asked, another matte, another frame count, another feather, a core count past the core", () => {
    expect(errorOf(changed(() => {}, { options: asked }))).toMatch(/the report does not say whether an object of the plate was drawn in front of him/);
    expect(errorOf(changed((b) => void (b.report.occluder = { asked: false, applied: false }), { options: asked }))).toMatch(/asked for an object of the plate to be drawn in front of him, and the report does not say it was/);
    expect(errorOf(changed((b) => said(b)))).toMatch(/asked for no occluder, and the report says one was used/);
    expect(errorOf(changed((b) => said(b, { asset_id: PLATE }), { options: asked }))).toMatch(/another occluder matte/);
    expect(errorOf(changed((b) => { said(b); ((b as Rec).occluder as Rec).frames = 19; }, { options: asked }))).toMatch(/the occluder matte has 19 frames and the plate has 20/);
    expect(errorOf(changed((b) => said(b, { feather: 2 }), { options: asked }))).toMatch(/not dilated and feathered as this mask-in asked/);
    expect(errorOf(changed((b) => said(b, { core_px_covered: [999999, 0, 0, 0, 0, 0] }), { options: asked }))).toMatch(/how many pixels of the core of his matte the occluder covered/);
    expect(errorOf(changed((b) => { said(b); delete (b as Rec).occluder; }, { options: asked }))).toMatch(/did not say it decoded the occluder matte/);
    // a report from before the occluder, with none asked, is a report with none
    expect(changed(() => {})).toMatchObject({ ok: true });
  });

  it("is located as this account's video asset in this project, and never the plate itself", () => {
    const owner = { userId: U, projectId: P };
    const row = (over: Rec = {}) => ({ id: OCC, user_id: U, project_id: P, asset_type: "generated_clip", file_url: `${U}/${P}/generated/table_matte.mp4`, sha256: OCC_SHA, size_bytes: 900_000, metadata_json: null, ...over });
    const find = (rows: unknown, occ = { matte_asset_id: OCC, feather: 1, dilate: 0 }) => maskInOccluderFile(occ, PLATE, rows as never, owner, (r) => bucketOfStoredAsset(r as never), EDIT_MEDIA_BUCKETS);
    expect(find([row()])).toMatchObject({ ok: true, occluder: { role: "occluder", assetId: OCC } });
    expect(find([row({ asset_type: "edited_clip" })])).toMatchObject({ ok: true });
    expect(errorOf(find([]))).toMatch(/the occluder matte \(asset .*\) cannot be used: the asset was not found/);
    expect(errorOf(find([row({ user_id: OTHER })]))).toMatch(/not in this account's project/);
    expect(errorOf(find([row({ asset_type: "image" })]))).toMatch(/is not a video asset/);
    expect(errorOf(find([row({ id: PLATE })], { matte_asset_id: PLATE, feather: 1, dilate: 0 }))).toMatch(/is the plate itself/);
  });
});

describe("the SQL door with an occluder (supabase/migrations/20261222030000_mask_in_occluder.sql), read as text", () => {
  const baseSql = readFileSync("supabase/migrations/20261212120000_mask_in_shadow_base.sql", "utf8");
  const occSql = readFileSync("supabase/migrations/20261222030000_mask_in_occluder.sql", "utf8");
  const doorOf = (text: string) => text.slice(text.indexOf("create or replace function public.queue_mask_in"));
  const base = doorOf(baseSql);
  const door = doorOf(occSql);
  const lessOccluder = (text: string) => {
    const out: string[] = [];
    let inBlock = false;
    let after = false;
    for (const line of text.split("\n")) {
      if (/^\s*-- ---- occluder/.test(line)) inBlock = true;
      if (!inBlock && !(after && line === "")) out.push(line);
      after = false;
      if (/^\s*-- ---- end of occluder/.test(line)) {
        inBlock = false;
        after = true;
      }
    }
    return out
      .filter((line) => !/^\s+v_occluder jsonb;$/.test(line))
      .join("\n")
      .replace("'relight', 'match', 'occluder', 'note')", "'relight', 'match', 'note')")
      .replace("relight, match, occluder and note'", "relight, match and note'");
  };

  it("is the shadow_base door with the occluder's two marked blocks, its one variable and the key lists, and nothing else changed", () => {
    const comment = (t: string) => t.slice(t.indexOf("comment on function"));
    const fn = (t: string) => t.slice(0, t.indexOf("comment on function"));
    expect(lessOccluder(fn(door))).toBe(fn(base));
    expect(comment(door).startsWith(comment(base).slice(0, comment(base).indexOf("A test until the owner judges it.';")))).toBe(true);
    expect(comment(door)).toMatch(/options\.occluder \(matte_asset_id, a grey matte video asset of the project made from the plate by the take-matte job/);
    expect(door).toMatch(/revoke all on function public\.queue_mask_in\(uuid, uuid, jsonb\) from public, anon;/);
    expect(door).toMatch(/grant execute on function public\.queue_mask_in\(uuid, uuid, jsonb\) to authenticated;/);
    expect(door).toMatch(/notify pgrst, 'reload schema';/);
    expect(door).toMatch(/security definer\nset search_path = public, pg_temp/);
  });

  it("holds the occluder to the worker's own keys and bounds, and its matte to a video asset of the project that is not the plate", () => {
    expect(door).toMatch(/if v_key not in \('matte_asset_id', 'feather', 'dilate'\) then/);
    expect(door).toMatch(/\(v_occluder ->> 'feather'\)::numeric < 0 or \(v_occluder ->> 'feather'\)::numeric > 8/);
    expect(door).toMatch(/\(v_occluder ->> 'dilate'\)::numeric <> trunc\(\(v_occluder ->> 'dilate'\)::numeric\) or \(v_occluder ->> 'dilate'\)::numeric < 0 or \(v_occluder ->> 'dilate'\)::numeric > 6/);
    expect(MASK_IN_OCCLUDER_BOUNDS).toEqual({ feather: [0, 8], dilate: [0, 6] });
    expect(door).toMatch(/lower\(v_occluder ->> 'matte_asset_id'\) = lower\(p_plate_asset_id::text\)/);
    expect(door).toMatch(/where a\.id = \(v_occluder ->> 'matte_asset_id'\)::uuid and a\.user_id = v_uid and a\.project_id = v_project;/);
    expect(door).toMatch(/v_plate_type not in \('reference_video', 'edited_clip', 'generated_clip'\)[\s\S]*occluder\.matte_asset_id has to be a video asset/);
    // the CASE-in-IF lesson (3b8042ee): the occluder's blocks put no CASE inside an IF
    const blocks = door.split("-- ---- occluder").slice(1).map((b) => b.slice(0, b.indexOf("-- ---- end of occluder")));
    expect(blocks).toHaveLength(2);
    for (const b of blocks) expect(b).not.toMatch(/\bcase\b/i);
  });
});
