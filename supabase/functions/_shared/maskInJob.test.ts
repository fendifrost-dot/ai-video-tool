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
  maskInPaths,
  maskInSummary,
} from "./maskInJob.ts";
import { MASK_IN_BOUNDS, MASK_IN_FINISH, MASK_IN_LIMITS, PLATE_FRAME_MAPS } from "./maskIn.ts";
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
    expect(maskInMatchesJob(row(), JOB)).toEqual({ ok: true, guideId: GUIDE, shotId: SHOT_ID, specRevision: 4, plateAssetId: PLATE, options: { frame_map: null, finish: { ...MASK_IN_FINISH } } });
    expect(maskInMatchesJob(row({ options: { frame_map: "nearest", finish: { grain: 0 } } }), JOB.toUpperCase())).toMatchObject({ ok: true, options: { frame_map: "nearest", finish: { ...MASK_IN_FINISH, grain: 0 } } });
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
    expect(value.headline).toMatch(/^He is laid over the plate on 6 frames\. Inside the solid core of his matte the composite is his card to the level \(0 of 255 apart/);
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
    expect(value.files.stills.map((s) => [s.label, s.frame])).toEqual([["first", 1], ["middle", 3], ["last", 6], ["head_closest", head.frame]]);
  });

  it("is refused when the proof is not 0, was taken on no pixel, or not on the core the report gives", () => {
    expect(errorOf(changed((b) => void ((b.report.proof as Rec).levels = 1)))).toMatch(/^the proof is not 0: inside the solid core of his matte the composite differs from his card by 1 of 255 levels/);
    expect(errorOf(changed((b) => void delete b.report.proof))).toMatch(/^the proof is not 0/);
    expect(errorOf(changed((b) => void ((b.report.proof as Rec).levels = "0")))).toMatch(/^the proof is not 0/);
    expect(errorOf(changed((b) => void ((b.report.proof as Rec).pixels = 0)))).toMatch(/sum of the cores/);
    expect(errorOf(changed((b) => void ((b.report.proof as Rec).pixels = ((b.report.proof as Rec).pixels as number) - 1)))).toMatch(/sum of the cores/);
    expect(errorOf(changed((b) => void ((b.report.matte as Rec).core_px = [0, 0, 0, 0, 0, 0])))).toMatch(/sum of the cores/);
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
    expect(errorOf(changed((b) => void (b.files.stills as Rec[]).pop()))).toMatch(/four stills/);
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
    expect(maskInSummary("B1 push in", value)).toMatch(/^Mask-in on B1 push in: 6 frames at 720 by 1280\. Proof: 0 of 255 levels apart inside the solid core of his matte \(\d+ pixels\)\./);
    const note = maskInNote("B1 push in", "clip, silent", value);
    expect(note).toMatch(/one flat card over a plate/);
    expect(note).toMatch(/not selected, not judged/);
    expect(note).not.toMatch(/3D/);
  });
});

describe("the SQL door (supabase/migrations/20261211000000_mask_ins.sql), read as text and held to the same numbers", () => {
  const sql = readFileSync("supabase/migrations/20261211000000_mask_ins.sql", "utf8");
  const door = sql.slice(sql.indexOf("create or replace function public.queue_mask_in"));

  it("holds every finish number to the bounds the worker and the edge function hold it to, and knows no other", () => {
    const rows = [...door.matchAll(/when '([a-z_]+)' then v_low := ([0-9.]+); v_high := ([0-9.]+);/g)].map((m) => [m[1], [Number(m[2]), Number(m[3])]]);
    expect(Object.fromEntries(rows)).toEqual(MASK_IN_BOUNDS);
    expect(rows.map((r) => r[0])).toEqual(Object.keys(MASK_IN_FINISH));
    // the wrap stops at the PROBLEM_INDEX limit on both sides
    expect(MASK_IN_BOUNDS.wrap[1]).toBe(0.15);
  });

  it("holds the options, the note, the frame map and the plate's types to the same limits", () => {
    expect(door).toContain(`octet_length(v_options::text) > ${MASK_IN_LIMITS.optionsChars} then`);
    expect(door).toContain(`char_length(v_options ->> 'note') > ${MASK_IN_LIMITS.noteChars} then`);
    expect(door).toContain(`v_key not in ('frame_map', 'finish', 'note')`);
    expect(door).toContain(`(v_options ->> 'frame_map') not in (${PLATE_FRAME_MAPS.map((m) => `'${m}'`).join(", ")})`);
    expect(door).toContain(`v_plate_type not in (${PLATE_TYPES.map((t) => `'${t}'`).join(", ")})`);
    // the job it queues is the method the worker API knows, and carries no path, command or option
    expect(door).toContain(`'method_id', '${MASK_IN_METHOD}'`);
    const settings = door.slice(door.indexOf("jsonb_build_object("), door.indexOf("returning id into v_job"));
    expect(settings).not.toMatch(/options|path|command|frame_map|finish/);
  });

  it("is a security-definer door with a fixed search path, for a signed-in user only, over a table a client cannot write", () => {
    expect(door).toMatch(/security definer\s+set search_path = public, pg_temp/);
    expect(sql).toContain("revoke all on function public.queue_mask_in(uuid, uuid, jsonb) from public, anon;");
    expect(sql).toContain("grant execute on function public.queue_mask_in(uuid, uuid, jsonb) to authenticated;");
    expect(sql).toContain("alter table public.mask_ins enable row level security;");
    expect(sql).toContain("revoke all on table public.mask_ins from anon, authenticated;");
    expect(sql).toContain("grant select, delete on table public.mask_ins to authenticated;");
    // no policy lets a client insert or update a row: the door and the worker API are the only writers
    const policies = [...sql.matchAll(/create policy [^;]+;/g)].map((m) => m[0]);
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
