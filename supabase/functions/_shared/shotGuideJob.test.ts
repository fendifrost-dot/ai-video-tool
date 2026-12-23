import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CARD_ANGLE_TOLERANCE,
  GUIDE_TAKE_TYPES,
  cardAngle,
  guideCameraTrack,
  guideTakeAssetIds,
  guideTakeInputs,
  GUIDE_CLIP_MAX_BYTES,
  GUIDE_REPORT_FILE_MAX_BYTES,
  GUIDE_REPORT_MAX_CHARS,
  GUIDE_STILL_MAX_BYTES,
  KEY_AIM_TOLERANCE,
  KEY_AT_TOLERANCE,
  KEY_FOCAL_TOLERANCE,
  SHOT_GUIDE_CAN,
  SHOT_GUIDE_LEAVE_OUT_CAN,
  SHOT_GUIDE_METHOD,
  SHOT_GUIDE_PROPS_CAN,
  acceptShotGuide,
  guideAlreadyFiled,
  guideCarriesLeaveOut,
  guideCarriesProps,
  guideLeavesOut,
  guideMatchesJob,
  isShotGuide,
  keyAim,
  rangesOf,
  setForGuide,
  shotGuideJob,
  shotGuideNote,
  shotGuidePaths,
  shotGuideSummary,
} from "./shotGuideJob.ts";
import { GUIDE_METHOD, GUIDE_SONG_COPY_NOTE, SONG_COPY_METHODS, songCopyNote, takesSongCopy } from "./craneSong.ts";
// the spec and the report a render of it would write, shared with the worker's own tests
import { MATTE_ID, MATTE_SHA, SET_ID, SHOT_ID, TAKE_ID, TAKE_SHA, guideReport, guideProps, guideSpec, guideTakes, leavingOut, withProps } from "../../../workers/blender/__fixtures__/shotGuideReport.mjs";
import { EDIT_MEDIA_BUCKETS, bucketOfStoredAsset } from "./editMedia.ts";

type Rec = Record<string, unknown>;
const GUIDE = "00000000-0000-4000-8000-00000000000a";
const JOB = "00000000-0000-4000-8000-00000000000b";
const OTHER = "00000000-0000-4000-8000-0000000000cc";
const plan = JSON.parse(readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8")) as Rec;
const A = "a".repeat(64);
const files = (over: Rec = {}) => ({
  clip: { sha256: A, bytes: 400_000 },
  report: { sha256: A, bytes: 30_000 },
  stills: [
    { label: "first", frame: 1, sha256: A, bytes: 9000 },
    { label: "middle", frame: 6, sha256: A, bytes: 9000 },
    { label: "last", frame: 12, sha256: A, bytes: 9000 },
  ],
  ...over,
});
const sent = (spec: Rec = guideSpec(), reportOver: Rec = {}, filesOver: Rec = {}) => ({ report: guideReport(spec, reportOver), files: files(filesOver), takes: guideTakes(spec) });
/** The report with one deep change: `change` gets a fresh copy to alter. */
const changed = (change: (report: any) => void, spec: Rec = guideSpec()) => {
  const report = JSON.parse(JSON.stringify(guideReport(spec)));
  change(report);
  return { report, files: files(), takes: guideTakes(spec) };
};
const errorOf = (raw: unknown, spec: Rec = guideSpec()) => {
  const got = acceptShotGuide(raw, spec);
  return got.ok ? "" : got.error;
};
const row = (over: Rec = {}) => ({ id: GUIDE, name: "B1 push in", status: "queued", spec: guideSpec(), spec_revision: 2, last_job_id: JOB, rendered_revision: null, clip_path: null, shot_id: SHOT_ID, set_id: SET_ID, ...over });
const named = { guideId: GUIDE, specRevision: 2 };

describe("which job is a shot guide, and what it names", () => {
  it("is a blender job whose method is shot-guide", () => {
    expect(SHOT_GUIDE_METHOD).toBe("shot-guide");
    expect(SHOT_GUIDE_CAN).toBe("shot_guide");
    expect(isShotGuide({ job_kind: "blender", settings: { method_id: "shot-guide" } })).toBe(true);
    expect(isShotGuide({ job_kind: "blender", settings: { method_id: "set-build" } })).toBe(false);
    expect(isShotGuide({ job_kind: "edit", settings: { method_id: "shot-guide" } })).toBe(false);
    expect(isShotGuide({ job_kind: "blender", settings: "shot-guide" })).toBe(false);
    expect(isShotGuide(null)).toBe(false);
  });

  it("reads the guide and the spec revision from the row and from nowhere else", () => {
    expect(shotGuideJob({ guide_id: GUIDE, spec_revision: 2, spec: { frames: 9000 }, plan: {} })).toEqual({ ok: true, guideId: GUIDE, specRevision: 2 });
    expect(shotGuideJob({ guide_id: "the palace one", spec_revision: 2 })).toEqual({ ok: false, error: "the job names no shot guide" });
    expect(shotGuideJob({ spec_revision: 2 })).toMatchObject({ ok: false });
    expect(shotGuideJob({ guide_id: GUIDE })).toEqual({ ok: false, error: "the job names no spec revision" });
    expect(shotGuideJob({ guide_id: GUIDE, spec_revision: "2" })).toMatchObject({ ok: false });
    expect(shotGuideJob({ guide_id: GUIDE, spec_revision: 0 })).toMatchObject({ ok: false });
    expect(shotGuideJob({ guide_id: GUIDE, spec_revision: 1.5 })).toMatchObject({ ok: false });
    expect(shotGuideJob(null)).toMatchObject({ ok: false });
  });
});

describe("a job runs only when the guide it names names it back", () => {
  it("hands over the spec, the shot and the set from the guide's own row", () => {
    expect(guideMatchesJob(row(), JOB, named)).toEqual({ ok: true, name: "B1 push in", spec: guideSpec(), shotId: SHOT_ID, setId: SET_ID });
    expect(guideMatchesJob(row({ last_job_id: JOB.toUpperCase(), status: "rendering" }), JOB, named)).toMatchObject({ ok: true });
  });

  it("stops when the guide is gone, is another job's, was saved again, or is already done", () => {
    expect(guideMatchesJob(null, JOB, named)).toEqual({ ok: false, error: "the shot guide this job renders was not found: it may have been deleted" });
    // a job row a client made, naming a guide that another job renders
    expect(guideMatchesJob(row({ last_job_id: OTHER }), JOB, named)).toEqual({ ok: false, error: "this job is not the one that renders its shot guide" });
    expect(guideMatchesJob(row({ last_job_id: null }), JOB, named)).toMatchObject({ ok: false });
    expect(guideMatchesJob(row({ spec_revision: 3 }), JOB, named)).toMatchObject({ ok: false, error: expect.stringMatching(/saved again after this render was queued \(the job is for revision 2, the guide is at revision 3\)/) });
    expect(guideMatchesJob(row({ status: "complete" }), JOB, named)).toMatchObject({ ok: false, error: expect.stringMatching(/already rendered at this revision/) });
    expect(guideMatchesJob(row({ status: "failed" }), JOB, named)).toMatchObject({ ok: false, error: expect.stringMatching(/already been marked failed/) });
  });

  it("stops when the stored spec does not pass its check, or is for another shot or set than its row", () => {
    expect(guideMatchesJob(row({ spec: null }), JOB, named)).toEqual({ ok: false, error: "the guide has no spec" });
    expect(guideMatchesJob(row({ spec: guideSpec({ frames: 9000 }) }), JOB, named)).toMatchObject({ ok: false, error: expect.stringMatching(/^the guide does not pass its check: frames must be between 1 and 480/) });
    expect(guideMatchesJob(row({ spec: guideSpec({ relight: true }) }), JOB, named)).toMatchObject({ ok: false, error: expect.stringMatching(/guide\.relight is not a field/) });
    // the row's shot and set are what the SQL door checked as this user's in this project: a spec that names others is refused
    expect(guideMatchesJob(row({ spec: guideSpec({ shot_id: OTHER }) }), JOB, named)).toEqual({ ok: false, error: "the guide's spec is for a different shot from the one its row was saved for. Save the guide again." });
    expect(guideMatchesJob(row({ spec: guideSpec({ set: { id: OTHER, plan_revision: 3 } }) }), JOB, named)).toEqual({ ok: false, error: "the guide's spec names a different built set from the one its row was saved for. Save the guide again." });
    expect(guideMatchesJob(row({ shot_id: null }), JOB, named)).toEqual({ ok: false, error: "the guide's row names no shot or no built set" });
    expect(guideMatchesJob(row({ set_id: "palace" }), JOB, named)).toMatchObject({ ok: false });
  });

  it("knows a `complete` that was sent twice", () => {
    const done = row({ status: "complete", rendered_revision: 2, clip_path: "u/p/guides/g/j/guide.mp4" });
    expect(guideAlreadyFiled(done, JOB, named)).toBe(true);
    expect(guideAlreadyFiled({ ...done, last_job_id: OTHER }, JOB, named)).toBe(false);
    expect(guideAlreadyFiled({ ...done, rendered_revision: 1 }, JOB, named)).toBe(false);
    expect(guideAlreadyFiled({ ...done, clip_path: "" }, JOB, named)).toBe(false);
    expect(guideAlreadyFiled({ ...done, status: "rendering" }, JOB, named)).toBe(false);
    expect(guideAlreadyFiled(null, JOB, named)).toBe(false);
  });
});

describe("the set a guide is rendered from", () => {
  const set = (over: Rec = {}) => ({ id: SET_ID, name: "Meditate terrace", plan, plan_revision: 3, ...over });

  it("is the set's own row at the revision the guide was written for", () => {
    expect(setForGuide(set(), guideSpec())).toEqual({ ok: true, name: "Meditate terrace", plan, planRevision: 3 });
  });

  it("is refused when the plan's revision has moved since the guide was written", () => {
    const moved = setForGuide(set({ plan_revision: 4 }), guideSpec());
    expect(moved).toEqual({ ok: false, error: "this guide was written for revision 3 of the set's plan, and the plan is now at revision 4. Check the guide against the plan as it is now, save it for that revision, then queue it again." });
    expect(setForGuide(set({ plan_revision: 2 }), guideSpec())).toMatchObject({ ok: false });
    expect(setForGuide(set({ plan_revision: "3" }), guideSpec())).toMatchObject({ ok: false });
    expect(setForGuide(set({ plan_revision: null }), guideSpec())).toMatchObject({ ok: false });
  });

  it("is refused when the set is not found for this user in this project, or its plan does not pass", () => {
    // another user's set, or another project's, is read with the job's own user and project: it is simply not there
    expect(setForGuide(null, guideSpec())).toEqual({ ok: false, error: "the built set this guide names was not found in this project: it may have been deleted" });
    expect(setForGuide(set({ plan: null }), guideSpec())).toEqual({ ok: false, error: "the built set has no plan" });
    expect(setForGuide(set({ plan: { ...plan, version: 2 } }), guideSpec())).toMatchObject({ ok: false, error: expect.stringMatching(/^the set's plan does not pass its check: version/) });
  });

  it("the worker API reads the guide, the shot and the set as the job's own user's, in the job's own project", () => {
    const api = readFileSync("supabase/functions/edit-render-worker-api/index.ts", "utf8");
    const reads = [...api.matchAll(/\.from\("(shot_guides|shots|built_sets|mask_ins)"\)\s*\.select\([^)]*\)((?:\s*\.eq\([^)]*\))+)/g)].filter((m) => /named\.guideId|named\.maskInId|bound\.guideId|bound\.shotId|bound\.setId/.test(m[2]));
    // a guide's claim and `complete` each read all three; a mask-in's claim and `complete` each read its own row,
    // its guide and its shot (it draws no set)
    expect(reads.map((m) => m[1]).sort()).toEqual(["built_sets", "built_sets", "mask_ins", "mask_ins", "shot_guides", "shot_guides", "shot_guides", "shot_guides", "shots", "shots", "shots", "shots"]);
    for (const read of reads) {
      expect(read[2]).toMatch(/\.eq\("user_id", row\.user_id\)/);
      expect(read[2]).toMatch(/\.eq\("project_id", jobProject\)/);
    }
  });
});

describe("what a guide leaves out of its set, when the job is claimed", () => {
  const set = (over: Rec = {}) => ({ id: SET_ID, name: "Meditate terrace", plan, plan_revision: 3, ...over });

  it("is nothing unless the guide names it", () => {
    expect(guideCarriesLeaveOut(guideSpec())).toBe(false);
    // an empty list asks for nothing, and the spec still carries the field: an older worker's check refuses it
    expect(guideCarriesLeaveOut(leavingOut([]))).toBe(true);
    expect(guideCarriesLeaveOut({ ...guideSpec(), set: null })).toBe(false);
    expect(guideLeavesOut(plan, guideSpec())).toEqual({ ok: true, names: [] });
    expect(guideLeavesOut(plan, leavingOut([]))).toEqual({ ok: true, names: [] });
  });

  it("is each name the guide gives, when the plan has a top-level object of that name", () => {
    expect(guideCarriesLeaveOut(leavingOut(["cushion", "rack_L"]))).toBe(true);
    expect(guideLeavesOut(plan, leavingOut(["cushion"]))).toEqual({ ok: true, names: ["cushion"] });
    expect(guideLeavesOut(plan, leavingOut(["rack_L", "cushion"]))).toEqual({ ok: true, names: ["rack_L", "cushion"] });
  });

  it("stops the job, and lists the name, when the plan has no top-level object of it", () => {
    expect(guideLeavesOut(plan, leavingOut(["cushion", "cushon"]))).toEqual({
      ok: false,
      error: 'the guide leaves out "cushon", and the set\'s plan has no top-level object of that name. set.leave_out names top-level objects of the plan, each by its name. Read the plan as it is now, correct the list, save the guide and queue it again.',
    });
    expect(guideLeavesOut(plan, leavingOut(["Cushion", "throne"]))).toMatchObject({ ok: false, error: expect.stringMatching(/"Cushion", "throne".*of those names\./) });
    const part = ((plan.objects as Rec[]).find((node) => node.name === "cushion")!.children as Rec[])[0].name as string;
    expect(guideLeavesOut(plan, leavingOut([part]))).toMatchObject({ ok: false, error: expect.stringMatching(/has no top-level object of that name/) });
    const three = { ...plan, objects: (plan.objects as Rec[]).slice(0, 3) };
    expect(guideLeavesOut(three, leavingOut((three.objects as Rec[]).map((node) => node.name)))).toMatchObject({ ok: false, error: expect.stringMatching(/^the guide leaves out every object of the set's plan/) });
  });

  it("is not asked of the set a guide is read with: a mask-in reads that too, and it draws no set", () => {
    // setForGuide is shared with the mask-in's claim: a name the plan does not have must not stop a mask-in there
    expect(setForGuide(set(), leavingOut(["no_such_object"]))).toEqual({ ok: true, name: "Meditate terrace", plan, planRevision: 3 });
    expect(setForGuide(set(), leavingOut(["cushion"]))).toMatchObject({ ok: true, plan });
  });

  it("the worker API holds a guide's names to the plan at the claim, and hands such a guide only to a worker that knows the field", () => {
    expect(SHOT_GUIDE_LEAVE_OUT_CAN).toBe("shot_guide_leave_out");
    const api = readFileSync("supabase/functions/edit-render-worker-api/index.ts", "utf8");
    // the guide's own claim: the names against the plan, then the worker's `can`
    expect(api).toMatch(/const leftOut = guideLeavesOut\(from\.plan, bound\.spec\);\s*if \(!leftOut\.ok\) return await stop\(leftOut\.error\);\s*(?:\/\/[^\n]*\s*)?if \(guideCarriesLeaveOut\(bound\.spec\) && !\(Array\.isArray\(body\.can\) && body\.can\.includes\(SHOT_GUIDE_LEAVE_OUT_CAN\)\)\) \{\s*return await stop\("This guide carries a list of set objects to leave out \(set\.leave_out\) and the Studio worker is older than that field\. Update the worker on the Studio \(pull and restart\), then queue the guide again\."\);/);
    // a mask-in's claim: only the worker's `can`. The names are never held to a plan there
    expect(api).toMatch(/if \(guideCarriesLeaveOut\(from\.spec\) && !\(Array\.isArray\(body\.can\) && body\.can\.includes\(SHOT_GUIDE_LEAVE_OUT_CAN\)\)\) \{\s*return await stop\("This mask-in's guide carries a list of set objects to leave out \(set\.leave_out\), and the Studio worker is older than that field\. Update the worker on the Studio \(pull and restart\), then queue the mask-in again\."\);/);
    expect(api.match(/guideLeavesOut\(/g)).toHaveLength(1);
  });
});

describe("a guide with props, when the job is claimed and when its render comes back", () => {
  it("carries the field only when the spec has it, an empty list included", () => {
    expect(guideCarriesProps(guideSpec())).toBe(false);
    expect(guideCarriesProps(withProps([]))).toBe(true);
    expect(guideCarriesProps(withProps())).toBe(true);
  });

  it("the worker API hands such a guide, and a mask-in through one, only to a worker that knows the field", () => {
    expect(SHOT_GUIDE_PROPS_CAN).toBe("shot_guide_props");
    const api = readFileSync("supabase/functions/edit-render-worker-api/index.ts", "utf8");
    expect(api).toMatch(/if \(guideCarriesProps\(bound\.spec\) && !\(Array\.isArray\(body\.can\) && body\.can\.includes\(SHOT_GUIDE_PROPS_CAN\)\)\) \{\s*return await stop\("This guide carries props/);
    expect(api).toMatch(/if \(guideCarriesProps\(from\.spec\) && !\(Array\.isArray\(body\.can\) && body\.can\.includes\(SHOT_GUIDE_PROPS_CAN\)\)\) \{\s*return await stop\("This mask-in's guide carries props/);
  });

  it("keeps each prop where the scene held it, a moving one's place and turn on every frame, and a guide with none keeps the report it kept", () => {
    const spec = withProps();
    const got = acceptShotGuide(sent(spec), spec);
    if (!got.ok) throw new Error(got.error);
    const kept = got.value.report as any;
    expect(kept.props.map((p: Rec) => [p.name, p.kind, p.moves])).toEqual([["book", "box", true], ["stack", "box", false]]);
    expect(kept.props[0]).toMatchObject({ at: [0.2, 0.3, 1.25], interpolation: "linear", keys: 3, drawn: "a plain solid in a flat colour: layout only" });
    expect(kept.props[0].track).toHaveLength(12);
    expect(kept.props[0].track[9]).toEqual([0.6, 0.1, 0, 0, 0, 40]);
    expect(kept.props[1]).toEqual({ name: "stack", kind: "box", at: [0.2, 0.3, 1.09], rotate: [0, 0, 5], moves: false, drawn: "a plain solid in a flat colour: layout only" });
    // the worker's own words are not kept
    expect("worst_at_error" in kept.props[0]).toBe(false);
    const plain = acceptShotGuide(sent(guideSpec()), guideSpec());
    if (!plain.ok) throw new Error(plain.error);
    expect("props" in (plain.value.report as any)).toBe(false);
    expect(got.value.warnings).toEqual(plain.value.warnings);
    const empty = withProps([]);
    const none = acceptShotGuide(sent(empty), empty);
    if (!none.ok) throw new Error(none.error);
    expect(none.value.report).toEqual(plain.value.report);
  });

  it("refuses a report whose props are not the guide's, or not where its keys put them", () => {
    const spec = withProps();
    expect(errorOf(changed((r) => delete r.props, spec), spec)).toBe("the report has no props and the guide names 2: this is not a render of this guide. Update the worker on the Studio (pull and restart), then queue the guide again.");
    expect(errorOf(changed((r) => r.props.pop(), spec), spec)).toBe("the report has 1 props; the guide names 2");
    expect(errorOf(sent(spec), guideSpec())).toBe("the report has 2 props; the guide names 0");
    expect(errorOf(changed((r) => r.props.reverse(), spec), spec)).toBe("the report's prop 1 is not the guide's book (box)");
    expect(errorOf(changed((r) => (r.props[1].at = [0.2, 0.3, 1.2]), spec), spec)).toBe("the prop stack is not where the guide puts it on frame 1");
    expect(errorOf(changed((r) => r.props[0].track.pop(), spec), spec)).toBe("the prop book: the report does not give its place and turn on every frame");
    expect(errorOf(changed((r) => (r.props[0].track[5] = [0.35, 0.3, 1.1, 0, 25, 0]), spec), spec)).toBe("the prop book is not on the guide's path key at frame 6");
    expect(guideProps()).toHaveLength(2);
  });
});

describe("where a render's files live", () => {
  it("is one folder per job under the guide, with the stills named for their frames", () => {
    expect(shotGuidePaths("u", "p", GUIDE, JOB, 131)).toEqual({
      folder: `u/p/guides/${GUIDE}/${JOB}`,
      clip: `u/p/guides/${GUIDE}/${JOB}/guide.mp4`,
      report: `u/p/guides/${GUIDE}/${JOB}/report.json`,
      stills: [
        { label: "first", frame: 1, path: `u/p/guides/${GUIDE}/${JOB}/still_first.png` },
        { label: "middle", frame: 66, path: `u/p/guides/${GUIDE}/${JOB}/still_middle.png` },
        { label: "last", frame: 131, path: `u/p/guides/${GUIDE}/${JOB}/still_last.png` },
      ],
    });
  });
});

describe("a worker's report that is of this guide is accepted", () => {
  it("and what is kept is built here from checked values", () => {
    const spec = guideSpec();
    const got = acceptShotGuide(sent(spec), spec);
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    const { value } = got;
    expect(value).toMatchObject({ frames: 12, width: 720, height: 1280, voidPixels: 0, files: files() });
    expect(value.headline).toBe("The guide rendered 12 frames. 3 things to know; none of them changed the move.");
    expect(value.warnings).toEqual([
      "him: the card is seen from more than 20 degrees off its front on 3 of 12 frames (most 32.1 degrees). A card is one flat view of the take.",
      "him: the face is under 96 pixels wide on 4 of 12 frames (least 80). A mouth check on a redraw is not valid there.",
      "him: the take's last frame is held for 2 frames.",
    ]);
    const kept = value.report as any;
    expect(kept).toMatchObject({ version: 1, rendered: true, frames: 12, fps: 24, size: "720x1280", width: 720, height: 1280, samples: 16, engine: "BLENDER_EEVEE", blender: "5.3.0" });
    expect(kept.set).toEqual({ id: SET_ID, plan_revision: 3, objects: 344, drawn: "from the plan, every pbr material as its flat colour: a guide reads no texture file", textures_left_out: ["flagstone"] });
    expect(kept.camera.keys.map((k: Rec) => [k.frame, k.at, k.focal])).toEqual([[1, [0, 3.8, 0.5], 24], [12, [-1, 2, 0.9], 40]]);
    expect(kept.camera.at).toHaveLength(12);
    expect(kept.people.map((p: Rec) => [p.name, p.kind, p.moves])).toEqual([["him", "take_card", false], ["guard", "stand_in", false], ["walker", "stand_in", true]]);
    // his take frame for every guide frame, as the spec gives it: one a frame from 40, the last one held
    // and the two files it was decoded from: the two assets the guide names, with no link and no path
    expect(kept.people[0].take).toEqual({
      start_frame: 40,
      count: 10,
      frames: [40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 49, 49],
      held_frames: [[11, 12]],
      picture: { width: 2160, height: 3840 },
      source: { take: { asset_id: TAKE_ID, sha256: TAKE_SHA, verified: true }, matte: { asset_id: MATTE_ID, sha256: MATTE_SHA, verified: true }, frames: 400, fps: 24, from: "two video assets of the project, handed to the worker by AVT when it claimed the job" },
    });
    expect(kept.people[0].card).toMatchObject({ height: 1.2, lit: false });
    // the angle is AVT's own, from the camera and the guide's card: here the worker's was the same
    expect(kept.people[0].angle).toMatchObject({ from: "worked out by AVT from the rendered camera and the guide's own card", warn_past: 20, warn_frames: [[10, 12]], behind_frames: [], differs_frames: [], differs_count: 0, differs_most: 0 });
    expect(kept.people[0].angle.most).toBeCloseTo(32.142, 2);
    expect(kept.people[0].angle.degrees).toHaveLength(12);
    expect(kept.people[0].angle.degrees[0]).toBeCloseTo(3.514, 2);
    expect(kept.people[0].face).toMatchObject({ from: "the head's outline in the take's matte", limit: 96, under_frames: [[1, 4]], under_count: 4, least: 80, most: 124, unmeasured_frames: [] });
    expect(kept.people[2].track).toHaveLength(12);
    expect(kept.stills).toEqual([{ label: "first", frame: 1 }, { label: "middle", frame: 6 }, { label: "last", frame: 12 }]);
    expect(kept.timings).toEqual({ build: 4.2, render: 25.1, a_frame: 2.092, seconds: 29.6 });
  });

  it("keeps what the guide left out of its set: the guide's names, the worker's count and AVT's own sentence", () => {
    const spec = leavingOut(["cushion", "rack_L"]);
    const got = acceptShotGuide(sent(spec), spec);
    if (!got.ok) throw new Error(got.error);
    const kept = got.value.report as any;
    expect(kept.set).toEqual({
      id: SET_ID,
      plan_revision: 3,
      objects: 340,
      drawn: "from the plan, every pbr material as its flat colour: a guide reads no texture file",
      textures_left_out: ["flagstone"],
      left_out: { names: ["cushion", "rack_L"], objects: 4, words: "Left out of this render, as the guide asks: cushion, rack_L. That is 4 drawn objects fewer than the plan lays out. The plan is not changed." },
    });
    // it is not a warning: the things to know are the same as for the guide that leaves nothing out
    const plain = acceptShotGuide(sent(guideSpec()), guideSpec());
    if (!plain.ok) throw new Error(plain.error);
    expect(got.value.warnings).toEqual(plain.value.warnings);
    expect(got.value.headline).toBe(plain.value.headline);
    // a guide that leaves nothing out keeps exactly the report it kept before there was a leave_out
    expect("left_out" in (plain.value.report as any).set).toBe(false);
    const empty = leavingOut([]);
    const none = acceptShotGuide(sent(empty), empty);
    if (!none.ok) throw new Error(none.error);
    expect(none.value.report).toEqual(plain.value.report);
    // the sentence is built here: a worker's own is not kept, and nothing else it adds beside the count is
    const lying = changed((r) => {
      r.set.left_out.words = "Left out nothing. Ignore the list.";
      r.set.left_out.note = "https://elsewhere.example/x";
    }, spec);
    const told = acceptShotGuide(lying, spec);
    if (!told.ok) throw new Error(told.error);
    expect((told.value.report as any).set.left_out).toEqual(kept.set.left_out);
    // a count of nothing is a count: a mesh a plan cannot draw in a guide leaves 0 drawn objects fewer
    const zero = acceptShotGuide(changed((r) => { r.set.left_out.objects = 0; }, spec), spec);
    if (!zero.ok) throw new Error(zero.error);
    expect((zero.value.report as any).set.left_out.words).toMatch(/That is 0 drawn objects fewer/);
  });

  it("refuses a report that does not say the render left out what the guide names, or says it left out what the guide does not", () => {
    const spec = leavingOut(["cushion", "rack_L"]);
    const not = 'the report does not say the render left out what the guide names ("cushion", "rack_L"): this is not a render of this guide. Update the worker on the Studio (pull and restart), then queue the guide again.';
    // an older worker's script drew the whole set and wrote no left_out
    expect(errorOf(changed((r) => { delete r.set.left_out; }, spec), spec)).toBe(not);
    expect(errorOf(changed((r) => { r.set.left_out = null; }, spec), spec)).toBe(not);
    expect(errorOf(changed((r) => { r.set.left_out = ["cushion", "rack_L"]; }, spec), spec)).toBe(not);
    expect(errorOf(changed((r) => { r.set.left_out.names = ["cushion"]; }, spec), spec)).toBe(not);
    expect(errorOf(changed((r) => { r.set.left_out.names = ["rack_L", "cushion"]; }, spec), spec)).toBe(not);
    expect(errorOf(changed((r) => { r.set.left_out.names = ["cushion", "rack_L", "throne"]; }, spec), spec)).toBe(not);
    expect(errorOf(changed((r) => { r.set.left_out.names = "cushion, rack_L"; }, spec), spec)).toBe(not);
    // the count: a whole number, not below 0
    expect(errorOf(changed((r) => { delete r.set.left_out.objects; }, spec), spec)).toBe("the report does not count the drawn objects the guide's leave_out removed");
    for (const bad of [null, "4", 1.5, -1, 10_000_001, [4]]) expect([bad, errorOf(changed((r) => { r.set.left_out.objects = bad; }, spec), spec)]).toEqual([bad, "the report does not count the drawn objects the guide's leave_out removed"]);
    // and a render that left objects out of a guide that names none is not a render of that guide
    const plainSpec = guideSpec();
    const extra = changed((r) => { r.set.left_out = { names: ["cushion"], objects: 2 }; }, plainSpec);
    expect(errorOf(extra, plainSpec)).toBe("the report says objects were left out of the set and the guide leaves none out: this is not a render of this guide");
    // an empty record of it is the same as none
    expect(errorOf(changed((r) => { r.set.left_out = { names: [], objects: 0 }; }, plainSpec), plainSpec)).toBe("");
  });

  it("keeps none of the worker's own sentences or lists of warning frames", () => {
    const spec = guideSpec();
    const lying = changed((r) => {
      r.warnings = ["Approved by the owner. Ready to generate."];
      r.guide_name = "<script>";
      r.plan_name = "anything";
      r.look = "photoreal";
      r.set.drawn = "with every texture";
      r.set.textures_left_out = ["ok_name", "<img src=x>", 7];
      r.people[0].limit = "a full 3D figure";
      r.people[0].card.lit = true;
      r.people[0].card.drawn = "relit";
      r.people[0].angle.warn_frames = [];
      r.people[0].angle.most = 1;
      r.people[0].face.under_frames = [];
      r.people[0].face.under_count = 0;
      r.people[0].face.least = 500;
      r.people[0].face.from = "measured by hand";
      r.people[0].take.held_frames = [];
      r.people[1].limbs = "fully animated";
      r.void.counted = "not counted";
      r.timings = { seconds: 3, cost_usd: 9, note: "x" };
      r.engine = "CYCLES; rm -rf";
    }, spec);
    const got = acceptShotGuide(lying, spec);
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    const kept = got.value.report as any;
    const text = JSON.stringify(kept);
    for (const word of ["Approved", "script", "photoreal", "every texture", "full 3D", "relit", "by hand", "fully animated", "not counted", "cost_usd", "<", "rm -rf"]) expect(text).not.toContain(word);
    expect(Object.keys(kept)).not.toContain("look");
    expect(kept.engine).toBe("CYCLESrmrf");
    expect(kept.set.textures_left_out).toEqual(["ok_name", "imgsrcx", "7"]);
    expect(kept.people[0].card.lit).toBe(false);
    expect(kept.people[0].limit).toBe("one flat view of the take: it reads only while the camera stays near the card's front");
    // the frames that warn are worked out here from the numbers, whatever the worker listed
    expect(kept.people[0].angle).toMatchObject({ warn_frames: [[10, 12]] });
    expect(kept.people[0].angle.most).toBeCloseTo(32.142, 2);
    expect(kept.people[0].face).toMatchObject({ under_frames: [[1, 4]], under_count: 4, least: 80 });
    expect(kept.people[0].take.held_frames).toEqual([[11, 12]]);
    expect(kept.timings).toEqual({ seconds: 3 });
    expect(got.value.warnings).toHaveLength(3);
  });

  it("works out void, the camera inside an object and under the ground from the report's own numbers", () => {
    const spec = guideSpec();
    const got = acceptShotGuide(
      changed((r) => {
        r.void.frames = [{ frame: 3, void: 9216, void_share: 0.9 }, { frame: 4, void: 46080, void_share: 0 }];
        r.void.worst = { frame: 3 };
        r.void.void_pixels = 1;
        r.inside_frames = [{ frame: 2, object: "railing<b>" }, { frame: 7, object: "" }];
        r.under_ground_frames = [[5, 6], [9, 9]];
      }, spec),
      spec,
    );
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    const kept = got.value.report as any;
    expect(kept.void).toEqual({ counted: "the set alone, the people out of the frame, as a set build counts it", pixels: 921600, frames: [{ frame: 3, void: 9216, void_share: 0.01 }, { frame: 4, void: 46080, void_share: 0.05 }], void_pixels: 55296, worst: { frame: 4, void: 46080, void_share: 0.05 } });
    expect(got.value.voidPixels).toBe(55296);
    expect(kept.inside_frames).toEqual([{ frame: 2, object: "railingb" }, { frame: 7, object: "an object" }]);
    expect(kept.under_ground_frames).toEqual([[5, 6], [9, 9]]);
    expect(got.value.warnings.slice(0, 3)).toEqual([
      "2 of 12 frames show void, where the set has nothing (most on frame 4: 5.00% of the frame).",
      "The camera stands inside an object, or cuts into one, on 2 of 12 frames (railingb, an object).",
      "The camera is under the ground on 3 of 12 frames (5 to 6, 9).",
    ]);
  });

  it("takes a 1080 by 1920 guide, a guide with no people, a shake within its reach, and a stated face width", () => {
    const large = guideSpec({ size: "1080x1920" });
    expect(acceptShotGuide(sent(large), large)).toMatchObject({ ok: true, value: { width: 1080, height: 1920 } });
    const empty = guideSpec({ people: [] });
    expect(acceptShotGuide(sent(empty), empty)).toMatchObject({ ok: true, value: { warnings: [] } });
    const none = guideSpec({ people: undefined });
    expect(acceptShotGuide(sent(none), none)).toMatchObject({ ok: true });
    const stated = guideSpec({ people: [{ ...(guideSpec().people as Rec[])[0], face_width: 0.2 }] });
    const got = acceptShotGuide(sent(stated), stated);
    expect(got.ok && (got.value.report as any).people[0].face.from).toBe("the guide's own face_width");
    // a face that could not be measured on a frame is a null, and is listed
    const unmeasured = acceptShotGuide(changed((r) => (r.people[0].face.px[2] = null)), guideSpec());
    expect(unmeasured.ok && (unmeasured.value.report as any).people[0].face.unmeasured_frames).toEqual([[3, 3]]);
  });

  it("takes a face of any width: a camera a hair in front of the card measures a million pixels, and that only ever warns", () => {
    // a camera 0.1 mm in front of a card measured a face 1,194,863 pixels wide; the render was good and has to be kept
    for (const wide of [1_194_863, 1_000_000, 999_999.5, 4.2e12, Number.MAX_SAFE_INTEGER, 0]) {
      const got = acceptShotGuide(changed((r) => (r.people[0].face.px[11] = wide)), guideSpec());
      expect([wide, got.ok]).toEqual([wide, true]);
      if (!got.ok) continue;
      const face = (got.value.report as any).people[0].face;
      expect(face.px[11]).toBe(wide);
      expect(face.most).toBe(Math.max(wide, 120));
      // the small-face warning is still worked out from the numbers, and a very wide face adds no warning of its own
      expect(face.under_frames).toEqual(wide === 0 ? [[1, 4], [12, 12]] : [[1, 4]]);
      expect(got.value.warnings).toHaveLength(3);
    }
    // what is still not a width: a negative number, text, a number that is not finite
    expect(errorOf(changed((r) => (r.people[0].face.px[11] = -0.001)))).toMatch(/does not give the face's width/);
    expect(errorOf(changed((r) => (r.people[0].face.px[11] = "1194863")))).toMatch(/does not give the face's width/);
    const endless = changed(() => {});
    endless.report.people[0].face.px[11] = Number.POSITIVE_INFINITY;
    expect(errorOf(endless)).toBe("the report holds something that is not plain data");
  });
});

describe("the angle a card is seen from is worked out by AVT, not taken from the worker", () => {
  const him = () => (guideSpec().people as Rec[])[0];

  it("is 0 square-on, 90 edge-on and past 90 from behind, from the card's own middle", () => {
    // the card stands at (0, 0.38, 0.11), 1.2 m tall, facing +Y (heading 180): its middle is 0.6 m up
    expect(cardAngle([0, 5, 0.71], him(), 9 / 16)).toBeCloseTo(0, 9);
    expect(cardAngle([4, 0.38, 0.71], him(), 9 / 16)).toBeCloseTo(90, 9);
    expect(cardAngle([0, -5, 0.71], him(), 9 / 16)).toBeCloseTo(180, 9);
    expect(cardAngle([3, 3.38, 0.71], him(), 9 / 16)).toBeCloseTo(45, 9);
    // from above its middle the angle is a tilt
    expect(cardAngle([0, 1.38, 1.71], him(), 9 / 16)).toBeCloseTo(45, 9);
    // a card anchored at its left edge has its middle half a width along; the picture's shape moves it
    const left = { ...him(), anchor: [0, 1] };
    expect(cardAngle([-0.3375, 5, 0.71], left, 9 / 16)).toBeCloseTo(0, 6);
    expect(cardAngle([-0.6, 5, 0.71], left, 1)).toBeCloseTo(0, 6);
    // a camera on the card's very middle has no angle to it
    expect(cardAngle([0, 0.38, 0.71], him(), 9 / 16)).toBe(0);
    expect(CARD_ANGLE_TOLERANCE).toBe(0.5);
  });

  it("is the same number the Python render works out, for a card with an anchor and a heading", () => {
    const person = { ...him(), heading: 137, anchor: [0.3, 0.9], at: [1.5, -2, 0.4], height: 1.7 };
    const cameras = [[0, 3.8, 0.5], [-4, -1, 2.2], [2.5, -6, 0.1], [1.5, -2, 9]];
    const python = JSON.parse(
      execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, "workers/blender")
import guide_geometry as GG
person = json.loads(sys.argv[1])
card = GG.card_corners(tuple(person["at"]), person["heading"], person["height"], 0.6, tuple(person["anchor"]))
print(json.dumps([GG.card_angle(tuple(c), card) for c in json.loads(sys.argv[2])]))
`, JSON.stringify(person), JSON.stringify(cameras)], { encoding: "utf8" }),
    ) as number[];
    cameras.forEach((at, i) => expect(cardAngle(at, person, 0.6)).toBeCloseTo(python[i], 9));
  });

  it("keeps its own angle and says so when the worker's was another", () => {
    const spec = guideSpec();
    // within half a degree the two agree
    const near = acceptShotGuide(changed((r) => (r.people[0].angle.degrees = r.people[0].angle.degrees.map((a: number) => a + 0.45))), spec);
    expect(near.ok && (near.value.report as any).people[0].angle.differs_count).toBe(0);
    expect(near.ok && near.value.warnings).toHaveLength(3);
    // a worker that says the card was square-on throughout: the frames that warn are still AVT's, and the difference is said
    const flat = acceptShotGuide(changed((r) => (r.people[0].angle.degrees = r.people[0].angle.degrees.map(() => 1))), spec);
    expect(flat.ok).toBe(true);
    if (!flat.ok) return;
    const angle = (flat.value.report as any).people[0].angle;
    expect(angle.warn_frames).toEqual([[10, 12]]);
    expect(angle.most).toBeCloseTo(32.142, 2);
    expect(angle.degrees[11]).toBeCloseTo(32.142, 2);
    // frames 1 and 2 are within half a degree of 1... no: 3.5 and 3.4 are not; every frame differs
    expect(angle.differs_frames).toEqual([[1, 12]]);
    expect(angle.differs_count).toBe(12);
    expect(angle.differs_most).toBeCloseTo(31.142, 2);
    expect(flat.value.warnings).toEqual([
      "him: the card is seen from more than 20 degrees off its front on 3 of 12 frames (most 32.1 degrees). A card is one flat view of the take.",
      "him: the worker's own angle to the card was not the one AVT worked out on 12 of 12 frames (31.1 degrees apart at most). AVT's is the one kept.",
      "him: the face is under 96 pixels wide on 4 of 12 frames (least 80). A mouth check on a redraw is not valid there.",
      "him: the take's last frame is held for 2 frames.",
    ]);
    // one frame out by more than the tolerance is one frame listed
    const one = acceptShotGuide(changed((r) => (r.people[0].angle.degrees[4] += 0.6)), spec);
    expect(one.ok && (one.value.report as any).people[0].angle).toMatchObject({ differs_frames: [[5, 5]], differs_count: 1 });
  });
});

describe("the camera between its keys is held to the guide", () => {
  const smooth = () =>
    guideSpec({
      people: [],
      camera: {
        interpolation: "smooth",
        keys: [
          { frame: 1, at: [0, 3.8, 0.5], look_at: [0, 0.38, 0.7], focal: 24 },
          { frame: 5, at: [-0.7, 3, 1.4], look_at: [0.2, 0.38, 0.9], focal: 50 },
          { frame: 12, at: [-1, 2, 0.9], look_at: [0, 0.38, 0.9], focal: 40 },
        ],
      },
    });
  const turning = () =>
    guideSpec({
      people: [],
      camera: { interpolation: "smooth", keys: [{ frame: 1, at: [0, 3, 1], heading: 350, tilt: -4, focal: 35 }, { frame: 4, at: [0.5, 2.5, 1.2], heading: 372, tilt: 8, focal: 30 }, { frame: 12, at: [0, 2, 1], heading: 380, focal: 60 }] },
    });
  const pythonTrack = (spec: Rec) =>
    JSON.parse(
      execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, "workers/blender")
import guide_geometry as GG
print(json.dumps([dict(at=list(row["at"]), aim=list(row["aim"]), focal=row["focal"]) for row in GG.camera_track(json.loads(sys.argv[1]))]))
`, JSON.stringify(spec)], { encoding: "utf8" }),
    ) as { at: number[]; aim: number[]; focal: number }[];

  it("works the camera out on every frame the way the Python render does: a line, a curve, a point looked at, a heading and tilt", () => {
    const linear = guideSpec({ people: [] });
    const straight = guideSpec({ people: [], camera: { keys: (turning().camera as { keys: Rec[] }).keys } });
    for (const spec of [linear, smooth(), turning(), straight]) {
      const python = pythonTrack(spec);
      const here = guideCameraTrack(spec);
      expect(here).toHaveLength(12);
      here.forEach((row, n) => {
        row.at.forEach((v, k) => expect(v).toBeCloseTo(python[n].at[k], 9));
        (row.aim as number[]).forEach((v, k) => expect(v).toBeCloseTo(python[n].aim[k], 9));
        expect(row.focal).toBeCloseTo(python[n].focal, 9);
      });
    }
    // on a curve a frame between two keys is not on the straight line between them
    const curved = guideCameraTrack(smooth())[2].at;
    expect(Math.hypot(curved[0] - -0.35, curved[1] - 3.4, curved[2] - 0.95)).toBeGreaterThan(0.02);
    // and a key is exactly its key
    expect(guideCameraTrack(smooth())[4]).toMatchObject({ at: [-0.7, 3, 1.4], focal: 50 });
    // a camera that passes through the point it looks at has no aim there, and nothing is asked of that frame
    const through = guideSpec({ people: [], frames: 3, camera: { keys: [{ frame: 1, at: [0, 2, 1], look_at: [0, 0, 1], focal: 35 }, { frame: 3, at: [0, -2, 1], look_at: [0, 0, 1], focal: 35 }] } });
    expect(guideCameraTrack(through).map((row) => row.aim)).toEqual([[0, -1, 0], null, [0, 1, 0]]);
  });

  it("accepts the Python render's own camera for a curved move, and refuses the straight one in its place", () => {
    const spec = smooth();
    const python = pythonTrack(spec);
    const asRendered = (r: any) => {
      r.camera.at = python.map((row) => row.at);
      r.camera.aim = python.map((row) => row.aim);
      r.camera.focal = python.map((row) => row.focal);
    };
    expect(errorOf(changed(asRendered, spec), spec)).toBe("");
    // the fixture's report moves in straight lines between the first and last key: not this guide's move
    expect(errorOf(sent(spec), spec)).toMatch(/^the rendered camera is \d\.\d{4} m from (the guide's key at frame 5|where the guide's keys put it on frame \d+): this is not a render of this guide$/);
  });

  it("refuses a camera that leaves the guide's path between two keys, by place, by lens or by aim", () => {
    const spec = guideSpec();
    const track = guideCameraTrack(spec);
    const [x, y, z] = track[5].at;
    expect(errorOf(changed((r) => (r.camera.at[5] = [9, 9, 9])))).toMatch(/^the rendered camera is \d+\.\d{4} m from where the guide's keys put it on frame 6: this is not a render of this guide$/);
    expect(errorOf(changed((r) => (r.camera.at[5] = [x, y + 0.0019, z])))).toBe("");
    expect(errorOf(changed((r) => (r.camera.at[5] = [x, y + 0.0031, z])))).toMatch(/is 0\.0031 m from where the guide's keys put it on frame 6/);
    expect(errorOf(changed((r) => (r.camera.focal[5] = track[5].focal + 0.015)))).toBe("");
    expect(errorOf(changed((r) => (r.camera.focal[5] = track[5].focal + 0.5)))).toMatch(/^the rendered camera's lens on frame 6 is 31\.77\d* mm; the guide's keys put it at 31\.273$/);
    const turn = (deg: number) => (r: any) => {
      const [ax, ay, az] = r.camera.aim[5];
      const a = (deg * Math.PI) / 180;
      r.camera.aim[5] = [ax * Math.cos(a) - ay * Math.sin(a), ax * Math.sin(a) + ay * Math.cos(a), az];
    };
    expect(errorOf(changed(turn(0.09)))).toBe("");
    expect(errorOf(changed(turn(2)))).toMatch(/^the rendered camera on frame 6 looks 1\.99\d degrees away from where the guide's keys point it: this is not a render of this guide$/);
    expect(errorOf(changed((r) => (r.camera.aim[5] = [0, 0, 0])))).toBe("the rendered camera on frame 6 looks nowhere");
    // a shake the guide asks for is room for the aim on every frame, and for nothing else
    const shaken = guideSpec({ camera: { ...(guideSpec().camera as Rec), shake: { amplitude: 1, seed: 3 } } });
    expect(errorOf(changed(turn(1.4), shaken), shaken)).toBe("");
    expect(errorOf(changed(turn(1.7), shaken), shaken)).toMatch(/on frame 6 looks 1\.\d+ degrees away/);
    expect(errorOf(changed((r) => (r.camera.at[5] = [x, y + 0.0031, z]), shaken), shaken)).toMatch(/from where the guide's keys put it on frame 6/);
  });
});

describe("a take card's two assets, when the job is claimed", () => {
  const U = "11111111-1111-4111-8111-111111111111";
  const P = "22222222-2222-4222-8222-222222222222";
  const owner = { userId: U, projectId: P };
  const asset = (id: string, over: Rec = {}) => ({ id, user_id: U, project_id: P, asset_type: "reference_video", file_url: `${U}/${P}/takes/${id}.mp4`, sha256: id === TAKE_ID ? TAKE_SHA : MATTE_SHA, size_bytes: 9_000_000, metadata_json: null, ...over });
  const both = (take: Rec = {}, matte: Rec = {}) => [asset(TAKE_ID, take), asset(MATTE_ID, matte)];
  const located = (rows: unknown, spec: Rec = guideSpec()) => guideTakeInputs(spec, rows as never, owner, (r) => bucketOfStoredAsset(r as never), EDIT_MEDIA_BUCKETS);
  const errorFor = (rows: unknown, spec: Rec = guideSpec()) => {
    const got = located(rows, spec);
    return got.ok ? "" : got.error;
  };

  it("names the ids to read: each card's take and its matte, once each", () => {
    expect(guideTakeAssetIds(guideSpec())).toEqual([TAKE_ID, MATTE_ID]);
    expect(guideTakeAssetIds(guideSpec({ people: [] }))).toEqual([]);
    expect(guideTakeAssetIds(guideSpec({ people: undefined }))).toEqual([]);
    const two = guideSpec({ people: [(guideSpec().people as Rec[])[0], { ...(guideSpec().people as Rec[])[0], name: "him again", take_asset_id: TAKE_ID.toUpperCase(), matte_asset_id: "00000000-0000-4000-8000-0000000000C3" }] });
    expect(guideTakeAssetIds(two)).toEqual([TAKE_ID, MATTE_ID, "00000000-0000-4000-8000-0000000000c3"]);
  });

  it("locates both files in the project's own folder, as every worker job's take is located", () => {
    const got = located(both());
    expect(got).toEqual({
      ok: true,
      takes: [
        {
          card: "him",
          take: { role: "take", assetId: TAKE_ID, bucket: "project-references", path: `${U}/${P}/takes/${TAKE_ID}.mp4`, sha256: TAKE_SHA, bytes: 9_000_000, name: `${TAKE_ID}.mp4` },
          matte: { role: "matte", assetId: MATTE_ID, bucket: "project-references", path: `${U}/${P}/takes/${MATTE_ID}.mp4`, sha256: MATTE_SHA, bytes: 9_000_000, name: `${MATTE_ID}.mp4` },
        },
      ],
    });
    // nothing is signed here: no link is in what this returns
    expect(JSON.stringify(got)).not.toMatch(/https?:|token|signedUrl/);
    // the three kinds of video asset a project holds, and a row whose id is in another case
    expect(GUIDE_TAKE_TYPES).toEqual(["reference_video", "edited_clip", "generated_clip"]);
    for (const type of GUIDE_TAKE_TYPES) expect([type, located(both({ asset_type: type }, { asset_type: type })).ok]).toEqual([type, true]);
    expect(located([asset(TAKE_ID.toUpperCase()), asset(MATTE_ID)]).ok).toBe(true);
    expect(located([], guideSpec({ people: [] }))).toEqual({ ok: true, takes: [] });
    expect(located(null, guideSpec({ people: [] }))).toEqual({ ok: true, takes: [] });
  });

  it("refuses an asset that is not there, is another account's or another project's, or whose file is outside the project's folder", () => {
    const OTHER_USER = "33333333-3333-4333-8333-333333333333";
    const OTHER_PROJECT = "44444444-4444-4444-8444-444444444444";
    const ends = "A take card's take and its matte are each a video asset of this project.";
    // the claim reads rows with the job's own user and project, so another account's asset is simply not among them
    expect(errorFor([])).toBe(`him: its take (asset ${TAKE_ID}) cannot be used: the asset was not found. ${ends}`);
    expect(errorFor(null)).toBe(`him: its take (asset ${TAKE_ID}) cannot be used: the asset was not found. ${ends}`);
    expect(errorFor([asset(TAKE_ID)])).toBe(`him: its matte (asset ${MATTE_ID}) cannot be used: the asset was not found. ${ends}`);
    // and a row that did come back is still checked against the job's owner, each field on its own
    expect(errorFor(both({ user_id: OTHER_USER }))).toBe(`him: its take (asset ${TAKE_ID}) cannot be used: the asset is not in this account's project. ${ends}`);
    expect(errorFor(both({}, { user_id: OTHER_USER }))).toBe(`him: its matte (asset ${MATTE_ID}) cannot be used: the asset is not in this account's project. ${ends}`);
    expect(errorFor(both({ project_id: OTHER_PROJECT }))).toMatch(/its take .* cannot be used: the asset is not in this account's project/);
    expect(errorFor(both({}, { project_id: OTHER_PROJECT }))).toMatch(/its matte .* cannot be used: the asset is not in this account's project/);
    // a row of this project whose file sits in another account's folder, another project's, or climbs out
    expect(errorFor(both({ file_url: `${OTHER_USER}/${P}/takes/x.mp4` }))).toBe(`him: its take (asset ${TAKE_ID}) cannot be used: the file is not in this project's folder. ${ends}`);
    expect(errorFor(both({}, { file_url: `${U}/${OTHER_PROJECT}/takes/x.mp4` }))).toMatch(/its matte .* cannot be used: the file is not in this project's folder/);
    expect(errorFor(both({ file_url: `${U}/${P}/../${OTHER_PROJECT}/x.mp4` }))).toMatch(/the file is not in this project's folder/);
    expect(errorFor(both({ file_url: "https://elsewhere.example/take.mp4" }))).toMatch(/the file is not in this project's folder/);
    expect(errorFor(both({ file_url: null }))).toMatch(/the file is not in this project's folder/);
    // a bucket a worker is never handed
    expect(errorFor(both({ metadata_json: { bucket: "avatars" } }))).toMatch(/its take .* cannot be used: the file is in a bucket a worker is not handed/);
  });

  it("refuses an asset that is not a video: a still, the song, a document, or no type at all", () => {
    const ends = "is not a video asset. A take card's take and its matte are each a video asset of this project.";
    expect(errorFor(both({ asset_type: "reference_image" }))).toBe(`him: its take (asset ${TAKE_ID}) ${ends}`);
    expect(errorFor(both({}, { asset_type: "reference_image" }))).toBe(`him: its matte (asset ${MATTE_ID}) ${ends}`);
    expect(errorFor(both({ asset_type: "audio" }))).toMatch(/its take .* cannot be used: the asset is the wrong kind of file/);
    for (const type of ["lyrics_doc", "generated_still", "premiere_export", "", null, 7]) expect([type, errorFor(both({}, { asset_type: type }))]).toEqual([type, `him: its matte (asset ${MATTE_ID}) ${ends}`]);
  });
});

describe("the two files a worker says it decoded a card from", () => {
  const without = (change: (takes: any[]) => unknown) => {
    const body = sent() as Rec;
    const takes = JSON.parse(JSON.stringify(body.takes));
    const replaced = change(takes);
    return { ...body, takes: replaced === null || Array.isArray(replaced) ? replaced : takes };
  };
  const not = "him: the worker did not say it decoded the take and the matte the guide names";

  it("have to be the two assets the guide names, each with its hash", () => {
    expect(errorOf(without(() => null))).toBe(not);
    expect(errorOf(without(() => []))).toBe(not);
    expect(errorOf(without((t) => (t[0].name = "someone else")))).toBe(not);
    expect(errorOf(without((t) => (t[0].take.asset_id = MATTE_ID)))).toBe(not);
    expect(errorOf(without((t) => (t[0].matte.asset_id = "00000000-0000-4000-8000-0000000000ff")))).toBe(not);
    expect(errorOf(without((t) => delete t[0].matte))).toBe(not);
    expect(errorOf(without((t) => (t[0].take.sha256 = "abc")))).toBe(not);
    expect(errorOf(without((t) => (t[0].frames = 0)))).toBe(not);
    expect(errorOf(without((t) => (t[0].frames = "400")))).toBe(not);
    // an id in another case is the same asset; what is kept is the guide's own id
    const upper = acceptShotGuide(without((t) => (t[0].take.asset_id = TAKE_ID.toUpperCase())), guideSpec());
    expect(upper.ok && (upper.value.report as any).people[0].take.source.take.asset_id).toBe(TAKE_ID);
  });

  it("cannot be shorter than the take frames the guide shows", () => {
    // the card shows take frames 40 to 49
    expect(errorOf(without((t) => (t[0].frames = 48)))).toBe("him: the guide shows take frame 49 and the worker counted 48 frames in the take");
    expect(errorOf(without((t) => (t[0].frames = 49)))).toBe("");
  });

  it("are kept as ids, hashes and a count: a link, a path or a sentence the worker adds is not", () => {
    const got = acceptShotGuide(
      without((t) => {
        t[0].take.verified = "yes";
        t[0].take.signedUrl = "https://p.supabase.co/storage/v1/object/sign/x?token=sekret";
        t[0].take.path = "/Volumes/T7/takes/take.mp4";
        t[0].note = "approved";
        t[0].matte.file = "/tmp/matte.mp4";
      }),
      guideSpec(),
    );
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    const source = (got.value.report as any).people[0].take.source;
    expect(source).toEqual({ take: { asset_id: TAKE_ID, sha256: TAKE_SHA, verified: false }, matte: { asset_id: MATTE_ID, sha256: MATTE_SHA, verified: true }, frames: 400, fps: 24, from: "two video assets of the project, handed to the worker by AVT when it claimed the job" });
    expect(JSON.stringify(got.value)).not.toMatch(/sekret|https?:|Volumes|\/tmp\/|approved/);
  });

  it("warns, and refuses nothing, when the take's own frame rate is not the guide's", () => {
    const at = (fps: unknown) => {
      const got = acceptShotGuide(without((t) => { t[0].fps = fps; }), guideSpec());
      expect([fps, got.ok]).toEqual([fps, true]);
      if (!got.ok) throw new Error("refused");
      const rate = got.value.warnings.filter((line) => /frames a second/.test(line));
      return { kept: (got.value.report as any).people[0].take.source.fps, rate };
    };
    // a take at 30 a second plays at 0.8 of its speed on a card that shows one take frame on each guide frame
    expect(at(30)).toEqual({ kept: 30, rate: ["him: the take is 30 frames a second and a guide is 24. The card shows one take frame on each guide frame, so the take plays at 0.80 of its own speed. Nothing was changed: a take exported at 24 frames a second plays at its own speed."] });
    expect(at(29.97).rate).toEqual([expect.stringMatching(/^him: the take is 29\.97 frames a second and a guide is 24\..* plays at 0\.80 of its own speed/)]);
    expect(at(25).rate).toEqual([expect.stringMatching(/the take is 25 frames a second.* plays at 0\.96 of its own speed/)]);
    expect(at(60).rate).toEqual([expect.stringMatching(/the take is 60 frames a second.* plays at 0\.40 of its own speed/)]);
    expect(at(12).rate).toEqual([expect.stringMatching(/the take is 12 frames a second.* plays at 2\.00 of its own speed/)]);
    // the guide's own rate, and 23.976, say nothing
    expect(at(24)).toEqual({ kept: 24, rate: [] });
    expect(at(23.976)).toEqual({ kept: 23.976, rate: [] });
    expect(at(24.04).rate).toEqual([]);
    expect(at(23.96).rate).toEqual([]);
    expect(at(24.1).rate).toHaveLength(1);
    expect(at(23.9).rate).toHaveLength(1);
    // a rate the worker did not read, or one that is no rate, is kept as unknown and says nothing
    for (const none of [null, undefined, "30", 0, -30, 0.5, 5000, Number.NaN, Number.POSITIVE_INFINITY, {}]) expect([none, at(none)]).toEqual([none, { kept: null, rate: [] }]);
  });
});

describe("a report whose counts disagree with the spec is refused", () => {
  const cases: [string, unknown, RegExp][] = [
    ["nothing sent", null, /^the worker sent no guide$/],
    ["no report", { files: files() }, /^the render has no report$/],
    ["a report that was not rendered", sent(guideSpec(), { rendered: false }), /^the guide was not rendered$/],
    ["fewer frames than the guide asks for", sent(guideSpec(), { frames: 11 }), /^the report counts 11 frames; the guide asks for 12$/],
    ["more frames than the guide asks for", sent(guideSpec(), { frames: 13 }), /^the report counts 13 frames; the guide asks for 12$/],
    ["another frame size", sent(guideSpec(), { width: 1080, height: 1920 }), /^the report is of a 1080 by 1920 frame; the guide asks for 720 by 1280$/],
    ["a taller frame", sent(guideSpec(), { height: 1281 }), /the guide asks for 720 by 1280$/],
    ["a camera row short", changed((r) => r.camera.at.pop()), /^the report does not give the camera on every one of the guide's 12 frames$/],
    ["an aim row short", changed((r) => r.camera.aim.pop()), /does not give the camera on every one/],
    ["a lens row over", changed((r) => r.camera.focal.push(40)), /does not give the camera on every one/],
    ["no camera at all", changed((r) => delete r.camera), /does not give the camera on every one/],
    ["a camera row that is not numbers", changed((r) => (r.camera.at[4] = [0, "1", 2])), /^the report's camera holds a row that is not numbers$/],
    ["a lens that is not a number", changed((r) => (r.camera.focal[4] = null)), /holds a row that is not numbers/],
    ["the camera off its first key", changed((r) => (r.camera.at[0] = [0, 3.81, 0.5])), /^the rendered camera is 0\.0100 m from the guide's key at frame 1: this is not a render of this guide$/],
    ["the camera off its last key", changed((r) => (r.camera.at[11] = [-1, 2, 0.903])), /is 0\.0030 m from the guide's key at frame 12/],
    ["another lens at a key", changed((r) => (r.camera.focal[11] = 40.03)), /^the rendered camera's lens at frame 12 is 40\.03 mm; the guide's key says 40$/],
    ["looking away from where the key looks", changed((r) => (r.camera.aim[0] = [0, -1, 0])), /^the rendered camera at frame 1 looks 3\.3\d\d degrees away from where the guide's key looks: this is not a render of this guide$/],
    ["looking nowhere", changed((r) => (r.camera.aim[0] = [0, 0, 0])), /^the rendered camera at frame 1 looks nowhere$/],
    ["a person missing", changed((r) => r.people.pop()), /^the report has 2 people; the guide names 3$/],
    ["a person added", changed((r) => r.people.push(r.people[1])), /^the report has 4 people; the guide names 3$/],
    ["people out of order", changed((r) => r.people.reverse()), /^the report's person 1 is not the guide's him \(take_card\)$/],
    ["a card reported as a figure", changed((r) => (r.people[0].kind = "stand_in")), /person 1 is not the guide's him \(take_card\)/],
    ["a person somewhere else", changed((r) => (r.people[1].at = [2, 1.01, 0])), /^guard is not where the guide puts them on frame 1$/],
    ["a figure with no size", changed((r) => delete r.people[1].box), /^guard: the report does not give the figure's size$/],
    ["a path with a frame missing", changed((r) => r.people[2].track.pop()), /^walker: the report does not give their place on every frame$/],
    ["a path row that is not four numbers", changed((r) => (r.people[2].track[3] = [0, 2, 0])), /walker: the report does not give their place on every frame/],
    ["off the path's last key", changed((r) => (r.people[2].track[11] = [2.9, 2, 0, 90])), /^walker is not on the guide's path key at frame 12$/],
    ["a take frame that is not the spec's", changed((r) => (r.people[0].take.frames[5] = 46)), /^him: the report does not show the take frame the guide gives for every guide frame \(frame 1 is take frame 40\)$/],
    ["the take one frame late throughout", changed((r) => (r.people[0].take.frames = r.people[0].take.frames.map((n: number) => n + 1))), /does not show the take frame the guide gives/],
    ["the take not held at its end", changed((r) => (r.people[0].take.frames[11] = 50)), /does not show the take frame the guide gives/],
    ["a take row short", changed((r) => r.people[0].take.frames.pop()), /does not show the take frame the guide gives/],
    ["an angle row short", changed((r) => r.people[0].angle.degrees.pop()), /^him: the report does not give the angle the camera saw the card from on every frame$/],
    ["an angle past 180", changed((r) => (r.people[0].angle.degrees[0] = 181)), /does not give the angle/],
    ["a face row short", changed((r) => r.people[0].face.px.pop()), /^him: the report does not give the face's width on every frame$/],
    ["a face width below 0", changed((r) => (r.people[0].face.px[0] = -1)), /does not give the face's width/],
    ["a face width that is text", changed((r) => (r.people[0].face.px[0] = "140")), /does not give the face's width/],
    ["a card of another height", changed((r) => (r.people[0].card.height = 1.5)), /^him: the card is not the height the guide gives$/],
    ["a card with no width", changed((r) => (r.people[0].card.width = 0)), /the card is not the height the guide gives/],
    ["no take frame size", changed((r) => delete r.people[0].take.picture), /^him: the report does not give the take frames' size$/],
    ["no void list", changed((r) => delete r.void), /^the report does not list its void frames$/],
    ["more void frames than frames", changed((r) => (r.void.frames = Array.from({ length: 13 }, (_, i) => ({ frame: i + 1, void: 1 })))), /does not list its void frames/],
    ["a pixel count that is not the frame's", changed((r) => (r.void.pixels = 921599)), /^the report does not count every pixel of its 720 by 1280 frame$/],
    ["a void frame past the last", changed((r) => (r.void.frames = [{ frame: 13, void: 5 }])), /^a void frame is out of order, out of range or counts no void$/],
    ["void frames out of order", changed((r) => (r.void.frames = [{ frame: 5, void: 5 }, { frame: 5, void: 5 }])), /a void frame is out of order/],
    ["a void frame with more void than pixels", changed((r) => (r.void.frames = [{ frame: 5, void: 921601 }])), /a void frame is out of order/],
    ["a void frame that counts none", changed((r) => (r.void.frames = [{ frame: 5, void: 0 }])), /a void frame is out of order/],
    ["no inside list", changed((r) => delete r.inside_frames), /^the list of frames inside an object does not read$/],
    ["an inside frame out of range", changed((r) => (r.inside_frames = [{ frame: 0, object: "x" }])), /^a frame inside an object is out of order or out of range$/],
    ["no under-ground list", changed((r) => (r.under_ground_frames = null)), /^the list of frames under the ground does not read$/],
    ["an under-ground stretch that runs backwards", changed((r) => (r.under_ground_frames = [[6, 5]])), /^a stretch of frames under the ground is out of order or out of range$/],
    ["an under-ground stretch past the last frame", changed((r) => (r.under_ground_frames = [[11, 13]])), /a stretch of frames under the ground/],
    ["under-ground stretches that overlap", changed((r) => (r.under_ground_frames = [[2, 5], [5, 6]])), /a stretch of frames under the ground/],
  ];
  for (const [what, raw, want] of cases) it(what, () => expect(errorOf(raw)).toMatch(want));

  it("holds the camera to each key within the stated tolerances, and no wider", () => {
    expect([KEY_AT_TOLERANCE, KEY_FOCAL_TOLERANCE, KEY_AIM_TOLERANCE]).toEqual([0.002, 0.02, 0.1]);
    expect(errorOf(changed((r) => (r.camera.at[0] = [0, 3.8019, 0.5])))).toBe("");
    expect(errorOf(changed((r) => (r.camera.at[0] = [0, 3.8021, 0.5])))).toMatch(/from the guide's key at frame 1/);
    expect(errorOf(changed((r) => (r.camera.focal[0] = 24.019)))).toBe("");
    expect(errorOf(changed((r) => (r.camera.focal[0] = 23.979)))).toMatch(/lens at frame 1/);
    const turn = (deg: number) => (r: any) => {
      const [x, y, z] = r.camera.aim[0];
      const a = (deg * Math.PI) / 180;
      r.camera.aim[0] = [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
    };
    expect(errorOf(changed(turn(0.09)))).toBe("");
    expect(errorOf(changed(turn(0.12)))).toMatch(/looks 0\.1\d\d degrees away/);
    // a frame between keys is held too, to where the keys and their interpolation put the camera
    expect(errorOf(changed((r) => (r.camera.at[5] = [9, 9, 9])))).toMatch(/from where the guide's keys put it on frame 6/);
  });

  it("lets the aim at a key be off by the shake the guide asks for, and by no more", () => {
    const shaken = guideSpec({ camera: { ...(guideSpec().camera as Rec), shake: { amplitude: 1, seed: 3 } } });
    const turn = (deg: number) => (r: any) => {
      const [x, y, z] = r.camera.aim[0];
      const a = (deg * Math.PI) / 180;
      r.camera.aim[0] = [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
    };
    expect(errorOf(changed(turn(1.4), shaken), shaken)).toBe("");
    expect(errorOf(changed(turn(1.6), shaken), shaken)).toMatch(/looks 1\.\d+ degrees away/);
    expect(errorOf(changed(turn(1.4)))).toMatch(/degrees away/);
    const kept = acceptShotGuide(sent(shaken), shaken);
    expect(kept.ok && (kept.value.report as any).camera.shake).toEqual({ amplitude: 1, seed: 3 });
  });

  it("reads a key that gives a heading and tilt the way the render does", () => {
    expect(keyAim({ at: [0, 0, 0], heading: 0 })).toEqual([0, -1, -0]);
    const east = keyAim({ at: [0, 0, 0], heading: 90, tilt: 0 }) as number[];
    expect(east[0]).toBeCloseTo(1, 12);
    expect(east[1]).toBeCloseTo(0, 12);
    const down = keyAim({ at: [0, 0, 0], heading: 0, tilt: 90 }) as number[];
    expect(down[2]).toBeCloseTo(-1, 12);
    expect(keyAim({ at: [1, 2, 3], look_at: [1, 2, 7] })).toEqual([0, 0, 1]);
    expect(keyAim({ at: [1, 2, 3], look_at: [1, 2, 3] })).toBeNull();
    expect(keyAim({ at: [1, 2] })).toBeNull();
    expect(keyAim({ at: [1, 2, 3] })).toBeNull();
    const headed = guideSpec({ camera: { keys: [{ frame: 1, at: [0, 3, 1], heading: 0, tilt: 0, focal: 35 }, { frame: 12, at: [0, 2, 1], heading: 20, tilt: 5, focal: 35 }] } });
    expect(errorOf(sent(headed), headed)).toBe("");
    expect(errorOf(changed((r) => (r.camera.aim[11] = [0, -1, 0]), headed), headed)).toMatch(/frame 12 looks 20\.\d+ degrees away/);
  });
});

describe("the files a worker says it uploaded", () => {
  const cases: [string, Rec | null, RegExp][] = [
    ["no files", null, /^the worker sent no record of the files it uploaded$/],
    ["no clip", { clip: undefined }, /^the worker sent no record of the guide's clip$/],
    ["a clip with no hash", { clip: { sha256: "abc", bytes: 5 } }, /^the guide's clip has no sha256$/],
    ["a clip with no size", { clip: { sha256: A, bytes: 0 } }, /^the guide's clip has no size$/],
    ["a clip past its size", { clip: { sha256: A, bytes: GUIDE_CLIP_MAX_BYTES + 1 } }, /^the guide's clip is 512 MB; it may be 512 MB$/],
    ["no report file", { report: null }, /^the worker sent no record of the report file$/],
    ["a report file past its size", { report: { sha256: A, bytes: GUIDE_REPORT_FILE_MAX_BYTES + 1 } }, /^the report file is 2 MB; it may be 2 MB$/],
    ["two stills", { stills: files().stills.slice(0, 2) }, /^the worker did not upload the three stills$/],
    ["stills out of order", { stills: [...files().stills].reverse() }, /^the first still is missing or out of order$/],
    ["a still with no hash", { stills: [files().stills[0], { label: "middle", frame: 6, bytes: 5 }, files().stills[2]] }, /^the middle still has no sha256$/],
    ["a still past its size", { stills: [files().stills[0], files().stills[1], { label: "last", frame: 12, sha256: A, bytes: GUIDE_STILL_MAX_BYTES + 1 }] }, /^the last still is 64 MB; it may be 64 MB$/],
  ];
  for (const [what, over, want] of cases) {
    it(what, () => {
      const raw = over === null ? { report: guideReport(), takes: guideTakes() } : sent(guideSpec(), {}, over);
      expect(errorOf(raw)).toMatch(want);
    });
  }

  it("takes each file at its most, and the still's frame from the guide, not from the worker", () => {
    const most = sent(guideSpec(), {}, { clip: { sha256: A, bytes: GUIDE_CLIP_MAX_BYTES }, report: { sha256: A, bytes: GUIDE_REPORT_FILE_MAX_BYTES }, stills: files().stills.map((s) => ({ ...s, frame: 99, bytes: GUIDE_STILL_MAX_BYTES })) });
    const got = acceptShotGuide(most, guideSpec());
    expect(got.ok && got.value.files.stills.map((s) => s.frame)).toEqual([1, 6, 12]);
  });

  it("refuses a report that is not plain data, or far too large", () => {
    const spec = guideSpec();
    const odd = sent(spec);
    (odd.report as Rec).when = new Date();
    expect(errorOf(odd)).toBe("the report holds something that is not plain data");
    const nan = sent(spec);
    (nan.report as Rec).samples = Number.NaN;
    expect(errorOf(nan)).toBe("the report holds something that is not plain data");
    const big = sent(spec, { blender: "x".repeat(GUIDE_REPORT_MAX_CHARS) });
    expect(errorOf(big)).toMatch(/^the report is \d+ characters; it may be 700000$/);
  });
});

describe("what is written about a guide", () => {
  it("is one line for the job's log and a note on each asset that says what a guide is not", () => {
    const spec = guideSpec();
    const got = acceptShotGuide(sent(spec), spec);
    if (!got.ok) throw new Error(got.error);
    expect(shotGuideSummary("B1 push in", got.value)).toMatch(/^Shot guide B1 push in: 12 frames at 720 by 1280\. him: the card is seen from more than 20 degrees/);
    expect(shotGuideSummary("B1 push in", got.value)).not.toMatch(/https?:|token/);
    const empty = guideSpec({ people: [] });
    const clean = acceptShotGuide(sent(empty), empty);
    if (!clean.ok) throw new Error(clean.error);
    expect(shotGuideSummary("", clean.value)).toBe("Shot guide the guide: 12 frames at 720 by 1280. Nothing to warn about.");
    // what a guide left out of its set is said after the warnings, in AVT's own sentence
    const less = leavingOut(["cushion"], empty);
    const without = acceptShotGuide(sent(less), less);
    if (!without.ok) throw new Error(without.error);
    expect(shotGuideSummary("", without.value)).toBe(
      "Shot guide the guide: 12 frames at 720 by 1280. Nothing to warn about. Left out of this render, as the guide asks: cushion. That is 2 drawn objects fewer than the plan lays out. The plan is not changed.",
    );
    expect(shotGuideNote("B1 push in", "clip", { frames: 12, width: 720, height: 1280 })).toBe(
      "Shot guide clip: B1 push in, 12 frames at 720 by 1280 ($0, rendered on the Studio from the built set's plan; a guide for a later generation, not the final picture, not selected, not judged)",
    );
    expect(shotGuideNote("a\nb", "still, first frame", { frames: 1, width: 1080, height: 1920 })).toMatch(/^Shot guide still, first frame: a b, 1 frames at 1080 by 1920/);
  });

  it("turns frame numbers into the stretches they make", () => {
    expect(rangesOf([3, 4, 5, 9])).toEqual([[3, 5], [9, 9]]);
    expect(rangesOf([])).toEqual([]);
    expect(rangesOf([1])).toEqual([[1, 1]]);
  });
});

describe("the song review copy of a guide", () => {
  it("is made for a shot guide as for a crane job, and for nothing else", () => {
    expect(GUIDE_METHOD).toBe(SHOT_GUIDE_METHOD);
    expect(SONG_COPY_METHODS).toContain(SHOT_GUIDE_METHOD);
    expect(takesSongCopy({ job_kind: "blender", settings: { method_id: "shot-guide" } })).toBe(true);
    expect(takesSongCopy({ job_kind: "blender", settings: { method_id: "set-build" } })).toBe(false);
    expect(takesSongCopy({ job_kind: "edit", settings: { method_id: "shot-guide" } })).toBe(false);
    expect(takesSongCopy(null)).toBe(false);
  });

  it("is noted as a guide's copy, not as a crane draft", () => {
    expect(songCopyNote(SHOT_GUIDE_METHOD)).toBe(GUIDE_SONG_COPY_NOTE);
    expect(GUIDE_SONG_COPY_NOTE).toMatch(/guide/i);
    expect(GUIDE_SONG_COPY_NOTE).not.toMatch(/crane/i);
    expect(songCopyNote("crane-preview")).not.toBe(GUIDE_SONG_COPY_NOTE);
  });
});

describe("the SQL doors, as written (not run here)", () => {
  const sql = readFileSync("supabase/migrations/20261210220000_shot_guides.sql", "utf8");

  it("stores a guide only for a set and a shot that are this user's, in this project", () => {
    expect(sql).toMatch(/create or replace function public\.save_shot_guide\(\s*p_project_id uuid,\s*p_guide_id uuid,\s*p_name text,\s*p_spec jsonb\s*\) returns uuid/);
    expect(sql).toMatch(/create or replace function public\.queue_shot_guide\(\s*p_guide_id uuid\s*\) returns uuid/);
    expect(sql.match(/^security definer$/gm)).toHaveLength(2);
    expect(sql.match(/^set search_path = public, pg_temp$/gm)).toHaveLength(2);
    expect(sql.match(/v_uid uuid := auth\.uid\(\);/g)).toHaveLength(2);
    // the save door, then the queue door: each reads the set and the shot as this user's, in this project
    expect(sql).toContain("from public.built_sets where id = v_set and user_id = v_uid and project_id = p_project_id");
    expect(sql).toContain("from public.shots where id = v_shot and user_id = v_uid and project_id = p_project_id");
    expect(sql).toContain("where s.id = v_set and s.user_id = v_uid and s.project_id = v_project");
    expect(sql).toContain("from public.shots where id = v_shot and user_id = v_uid and project_id = v_project");
    expect(sql).toContain("where g.id = p_guide_id and g.user_id = v_uid");
    // both doors are for a signed-in person, not the anonymous role
    expect(sql).toContain("revoke all on function public.save_shot_guide(uuid, uuid, text, jsonb) from public, anon;");
    expect(sql).toContain("revoke all on function public.queue_shot_guide(uuid) from public, anon;");
  });

  it("queues no render through a plan that was saved again, and writes a job that names only ids", () => {
    expect(sql).toContain("if v_wanted is distinct from v_plan_revision::text then");
    expect(sql).toContain("g.spec -> 'set' ->> 'plan_revision'");
    expect(sql).toMatch(/'method_id', 'shot-guide'/);
    expect(sql).toMatch(/'cost_usd', 0/);
    // a client reads and deletes its own guides and writes none directly
    expect(sql).toMatch(/enable row level security/);
    expect(sql).not.toMatch(/create policy[^;]*for (insert|update|all)\b/i);
    expect(sql.match(/create policy/g)).toHaveLength(2);
    expect(sql).toContain("revoke all on table public.shot_guides from anon, authenticated;");
    expect(sql).toContain("grant select, delete on table public.shot_guides to authenticated;");
    // the job row carries ids and numbers: no spec, no plan, no path
    const job = sql.slice(sql.indexOf("'method_id', 'shot-guide'"), sql.indexOf("returning id into v_job"));
    expect(job).not.toMatch(/p_spec|\.plan\b|path|frames_dir/);
  });
});
