import { describe, expect, it } from "vitest";
import {
  GUIDE_UNPROVEN,
  GUIDE_WITH_HIM_AT_REST_GOES_TO_ALTER,
  GUIDE_WITH_HIM_MOUTH_UNSAID_GOES_TO_ALTER,
  GUIDE_WITH_HIM_RAPPING_GOES_TO_ALTER,
  guideClipOf,
  guideFromRow,
  guideIdOf,
  guidePreflight,
  guideRefusal,
  guideTraceGaps,
} from "./guide.ts";
import {
  GUIDE_MAX_SECONDS,
  GUIDE_MIN_SECONDS,
  planContinuous,
  planGuided,
  seedanceArithmetic,
  type GuideFacts,
  type GuidedInput,
} from "./plan.ts";
import { guidePrompt, GUIDE_VERSION } from "../_shared/guidePrompt.ts";
import { seedanceUsd } from "../_shared/montagePrompt.ts";
import { COLD_HOUR } from "../_shared/continuousPrompt.ts";
import { FUNCTION_DOCS } from "../avt-mcp/catalog.generated.ts";

const P = "764a63d2-93cd-44f3-905f-292f14ab2f51";
const ID = "9a1de000-0000-4000-8000-000000000001";
const SET = "5e700000-0000-4000-8000-000000000001";
const JOB = "e0000000-0000-4000-8000-000000000001";
const SHA = "AB".repeat(32);

const row = (over: Record<string, unknown> = {}) => ({
  id: ID,
  project_id: P,
  file_url: "u/p/guides/c050_guide.mp4",
  approval_status: "pending",
  sha256: SHA,
  duration_seconds: 6.0417,
  metadata_json: { bucket: "edit-renders", mime_type: "video/mp4", set_id: SET, plan_revision: 7, edit_render_id: JOB, method_id: "shot-guide" },
  ...over,
});

describe("the guide clip: one of the caller's project video assets", () => {
  it("the id must be a uuid in { assetId }", () => {
    expect(guideIdOf({ assetId: ` ${ID} ` })).toEqual({ ok: true, id: ID });
    for (const bad of [null, "x", ID, {}, { assetId: 5 }, { assetId: "c050" }, { assetId: `${ID}0` }, []]) {
      const r = guideIdOf(bad);
      expect(r.ok).toBe(false);
      if (!r.ok) expect([r.status, r.error]).toEqual([400, "bad_guide"]);
    }
  });

  it("reads the trace off the record: sha256, built set, plan revision, the job that rendered it", () => {
    expect(guideFromRow(row(), P)).toEqual({
      ok: true,
      guide: {
        id: ID,
        bucket: "edit-renders",
        path: "u/p/guides/c050_guide.mp4",
        seconds: 6.0417,
        sha256: "ab".repeat(32),
        setId: SET,
        planRevision: 7,
        editRenderId: JOB,
        madeBy: "shot-guide",
      },
    });
  });

  it("a record with none of the trace is still a guide: id, path and length", () => {
    const r = guideFromRow({ id: ID, file_url: "u/p/uploads/blocking.mov", metadata_json: { duration_seconds: "6" } }, P);
    expect(r).toEqual({
      ok: true,
      guide: { id: ID, bucket: "project-clips", path: "u/p/uploads/blocking.mov", seconds: 6, sha256: null, setId: null, planRevision: null, editRenderId: null, madeBy: null },
    });
  });

  it("the trace comes from the metadata when the columns are empty, and junk is not recorded as a trace", () => {
    const fromMeta = guideFromRow(row({ sha256: null, duration_seconds: null, metadata_json: { mime_type: "video/mp4", duration_seconds: 5.5, sha256: "cd".repeat(32), built_set_id: SET, plan_revision: "3" } }), P);
    expect(fromMeta.ok && [fromMeta.guide.seconds, fromMeta.guide.sha256, fromMeta.guide.setId, fromMeta.guide.planRevision]).toEqual([5.5, "cd".repeat(32), SET, 3]);
    const junk = guideFromRow(row({ sha256: "not-a-hash", metadata_json: { mime_type: "video/mp4", set_id: "the terrace", plan_revision: 0, edit_render_id: "job 4" } }), P);
    expect(junk.ok && [junk.guide.sha256, junk.guide.setId, junk.guide.planRevision, junk.guide.editRenderId]).toEqual([null, null, null, null]);
    const half = guideFromRow(row({ metadata_json: { mime_type: "video/mp4", plan_revision: 2.5 } }), P);
    expect(half.ok && half.guide.planRevision).toBe(null);
    // the first revision is a revision; a hash may hold any hex character; blank text is no value
    const first = guideFromRow(row({ sha256: "0f".repeat(32), metadata_json: { mime_type: "video/mp4", plan_revision: 1, bucket: "   ", method_id: " " } }), P);
    expect(first.ok && [first.guide.planRevision, first.guide.sha256, first.guide.bucket, first.guide.madeBy]).toEqual([1, "0f".repeat(32), "project-clips", null]);
    // a clip shorter than a second still has a length
    const brief = guideFromRow(row({ duration_seconds: 0.5 }), P);
    expect(brief.ok && brief.guide.seconds).toBe(0.5);
  });

  it("refuses what is not this project's, by the same answer as an id that does not exist", () => {
    const none = guideFromRow(null, P);
    const other = guideFromRow(row({ project_id: "11111111-1111-4111-8111-111111111111" }), P);
    expect(none).toEqual({ ok: false, status: 404, error: "guide_not_found", detail: "no asset of this project has that id" });
    expect(other).toEqual(none);
  });

  it("refuses a picture, a rejected clip and a clip with no length, each in words", () => {
    const picture = guideFromRow(row({ file_url: "u/p/refs/guards.png", metadata_json: { mime_type: "image/png", duration_seconds: 6 } }), P);
    expect(picture.ok === false && [picture.status, picture.error]).toEqual([422, "guide_not_video"]);
    expect(picture.ok === false && picture.detail).toMatch(/video clip/);
    const byName = guideFromRow(row({ file_url: "u/p/x.webm", metadata_json: {} }), P);
    expect(byName.ok).toBe(true);
    const byMime = guideFromRow(row({ file_url: "u/p/x", metadata_json: { mime_type: "video/quicktime" } }), P);
    expect(byMime.ok).toBe(true);
    const rejected = guideFromRow(row({ approval_status: "rejected" }), P);
    expect(rejected.ok === false && [rejected.status, rejected.error]).toEqual([422, "guide_rejected"]);
    for (const seconds of [null, 0, -2, "", "long"]) {
      const r = guideFromRow(row({ duration_seconds: seconds, metadata_json: { mime_type: "video/mp4" } }), P);
      expect(r.ok === false && [r.status, r.error]).toEqual([422, "guide_length_unknown"]);
    }
  });

  it("guideClipOf reads by id AND project, and never reads for a bad id", async () => {
    const asked: [string, string][] = [];
    const read = async (id: string, projectId: string) => {
      asked.push([id, projectId]);
      return { data: row(), error: null };
    };
    expect((await guideClipOf(read, P, { assetId: ID })).ok).toBe(true);
    expect(asked).toEqual([[ID, P]]);
    const bad = await guideClipOf(read, P, { assetId: "nope" });
    expect(bad.ok === false && bad.error).toBe("bad_guide");
    expect(asked.length).toBe(1);
    const gone = await guideClipOf(async () => ({ data: null, error: null }), P, { assetId: ID });
    expect(gone.ok === false && [gone.status, gone.error]).toEqual([404, "guide_not_found"]);
    const broke = await guideClipOf(async () => ({ data: null, error: { message: "boom" } }), P, { assetId: ID });
    expect(broke).toEqual({ ok: false, status: 500, error: "guide_lookup_failed", detail: "boom" });
  });
});

describe("who a guide on montage-shot is for", () => {
  it("a continuous take of a shot he is not in: allowed, whatever the mouth says", () => {
    expect(guideRefusal({ continuous: true, withHim: false, reference: false, mouthAtRest: false, performanceShot: true })).toBe(null);
    expect(guideRefusal({ continuous: true, withHim: false, reference: false, mouthAtRest: true, performanceShot: true })).toBe(null);
  });
  it("without continuous: refused, and told why", () => {
    const r = guideRefusal({ continuous: false, withHim: false, reference: false, mouthAtRest: false, performanceShot: true });
    expect([r?.status, r?.error]).toEqual([400, "guide_needs_continuous"]);
    expect(r?.detail).toMatch(/Nothing was sent/);
    // a montage with him and no continuous is still told about continuous first
    expect(guideRefusal({ continuous: false, withHim: true, reference: true, mouthAtRest: true, performanceShot: true })?.error).toBe("guide_needs_continuous");
  });
  it("a shot he raps in: sent to ALTER with performance: true, in words, never ignored", () => {
    const r = guideRefusal({ continuous: true, withHim: true, reference: false, mouthAtRest: false, performanceShot: true });
    expect([r?.status, r?.error, r?.detail]).toEqual([422, "guide_with_him_goes_to_alter", GUIDE_WITH_HIM_RAPPING_GOES_TO_ALTER]);
    expect(GUIDE_WITH_HIM_RAPPING_GOES_TO_ALTER).toBe(
      'a shot he is in is not generated from a guide on montage-shot. He is kept by ALTER: the guide clip, with his real take on its card, is the clip that is edited. Plan it with avt_alter_plan (preset "new-location", video_url = the guide clip, the place as the target frame, his face pictures) and performance: true, because this call has him rapping in the shot. (performance: true only when he raps in it; when his mouth is at rest it is performance: false.) The run sheet is docs/recipes/GUIDE_TO_SEEDANCE.md, "Guide to ALTER". For a shot of the place or its people without him, say continuous.withHim: false and give no reference. Nothing was sent.',
    );
  });
  it("a shot he is in with his mouth at rest, or a silent reference clip of him: ALTER with performance: false", () => {
    for (const input of [
      { continuous: true, withHim: true, reference: false, mouthAtRest: true, performanceShot: true },
      { continuous: true, withHim: false, reference: true, mouthAtRest: false, performanceShot: true },
      { continuous: true, withHim: true, reference: true, mouthAtRest: false, performanceShot: true },
      { continuous: true, withHim: true, reference: true, mouthAtRest: true, performanceShot: true },
    ]) {
      const r = guideRefusal(input);
      expect([r?.status, r?.error, r?.detail]).toEqual([422, "guide_with_him_goes_to_alter", GUIDE_WITH_HIM_AT_REST_GOES_TO_ALTER]);
    }
    expect(GUIDE_WITH_HIM_AT_REST_GOES_TO_ALTER).toBe(
      'a shot he is in is not generated from a guide on montage-shot. He is kept by ALTER: the guide clip, with his real take on its card, is the clip that is edited. Plan it with avt_alter_plan (preset "new-location", video_url = the guide clip, the place as the target frame, his face pictures) and performance: false, because this call has him in the shot with his mouth at rest (mouth: "still", or a silent reference clip). performance: true is only for a shot he raps in: it would put the rapping mouth rule and the mouth gate on a mouth that does not move. The run sheet is docs/recipes/GUIDE_TO_SEEDANCE.md, "Guide to ALTER". For a shot of the place or its people without him, say continuous.withHim: false and give no reference. Nothing was sent.',
    );
  });
  it("him in a shot that is not a performance shot, nothing said of his mouth: BOTH values named, which is which, neither picked", () => {
    const r = guideRefusal({ continuous: true, withHim: true, reference: false, mouthAtRest: false, performanceShot: false });
    expect([r?.status, r?.error, r?.detail]).toEqual([422, "guide_with_him_goes_to_alter", GUIDE_WITH_HIM_MOUTH_UNSAID_GOES_TO_ALTER]);
    expect(GUIDE_WITH_HIM_MOUTH_UNSAID_GOES_TO_ALTER).toBe(
      'a shot he is in is not generated from a guide on montage-shot. He is kept by ALTER: the guide clip, with his real take on its card, is the clip that is edited. Plan it with avt_alter_plan (preset "new-location", video_url = the guide clip, the place as the target frame, his face pictures) and say performance for his mouth in the guide\'s take: performance: true if he raps in it, performance: false if his mouth is at rest in it. This call puts him in a shot that is not a performance shot and says nothing of his mouth, so neither is picked here. The wrong one costs: performance: false on a rapping take leaves the mouth rule out of the prompt and turns the mouth gate off; performance: true on a mouth at rest puts both on a mouth that does not move. The run sheet is docs/recipes/GUIDE_TO_SEEDANCE.md, "Guide to ALTER". For a shot of the place or its people without him, say continuous.withHim: false and give no reference. Nothing was sent.',
    );
    // it picks neither: no "and performance: true" and no "and performance: false"
    expect(GUIDE_WITH_HIM_MOUTH_UNSAID_GOES_TO_ALTER).not.toMatch(/and performance: (true|false)/);
    // what the call does say still decides: mouth at rest, or a silent reference, on any shot type
    expect(guideRefusal({ continuous: true, withHim: true, reference: false, mouthAtRest: true, performanceShot: false })?.detail).toBe(GUIDE_WITH_HIM_AT_REST_GOES_TO_ALTER);
    expect(guideRefusal({ continuous: true, withHim: true, reference: true, mouthAtRest: false, performanceShot: false })?.detail).toBe(GUIDE_WITH_HIM_AT_REST_GOES_TO_ALTER);
    // and a shot he is not in is still allowed
    expect(guideRefusal({ continuous: true, withHim: false, reference: false, mouthAtRest: false, performanceShot: false })).toBe(null);
  });
  it("neither wording tells a mouth at rest to plan performance: true, and each names the other value", () => {
    expect(GUIDE_WITH_HIM_AT_REST_GOES_TO_ALTER).not.toMatch(/and performance: true/);
    expect(GUIDE_WITH_HIM_RAPPING_GOES_TO_ALTER).not.toMatch(/and performance: false/);
    for (const said of [GUIDE_WITH_HIM_AT_REST_GOES_TO_ALTER, GUIDE_WITH_HIM_RAPPING_GOES_TO_ALTER, GUIDE_WITH_HIM_MOUTH_UNSAID_GOES_TO_ALTER])
      for (const word of ["avt_alter_plan", '"new-location"', "performance: true", "performance: false", "video_url = the guide clip", "continuous.withHim: false", "Nothing was sent"])
        expect(said).toContain(word);
  });
});

describe("a guide whose record does not show where it came from", () => {
  const facts = { id: ID, bucket: "project-clips", path: "u/p/clips/x.mp4", seconds: 6, sha256: "ab".repeat(32), setId: SET, planRevision: 7, editRenderId: JOB, madeBy: "shot-guide" };
  it("a record with the built set, the plan revision and the sha256: no remark", () => {
    expect(guideTraceGaps(facts)).toEqual([]);
    // the job that rendered it and the method are not the trace: their absence is no remark
    expect(guideTraceGaps({ ...facts, editRenderId: null, madeBy: null })).toEqual([]);
  });
  it("a record with none of them (any project video, his dressed take included): one remark, never a refusal", () => {
    expect(guideTraceGaps({ ...facts, sha256: null, setId: null, planRevision: null })).toEqual([
      "the guide's record has no built set id, no plan revision, no sha256: nothing on it shows it was rendered from the built set (any project video is accepted as a guide; check it is the shot's guide render)",
    ]);
  });
  it("names exactly what is missing", () => {
    expect(guideTraceGaps({ ...facts, setId: null })[0]).toMatch(/^the guide's record has no built set id: /);
    expect(guideTraceGaps({ ...facts, planRevision: null })[0]).toMatch(/^the guide's record has no plan revision: /);
    expect(guideTraceGaps({ ...facts, sha256: null })[0]).toMatch(/^the guide's record has no sha256: /);
    expect(guideTraceGaps({ ...facts, setId: null, sha256: null })[0]).toMatch(/^the guide's record has no built set id, no sha256: /);
  });
});

describe("the checklist a guided take stores", () => {
  it("records guide-to-seedance and where it stands, whatever the caller named, and gates nothing", () => {
    const p = guidePreflight("broll-without-him", { acknowledged: true, methodId: "broll-without-him", deviations: ["mine"], expectedUsd: 1.849, advisory: null }, ["plan's"], 3.328);
    expect(p).toEqual({
      acknowledged: true,
      advisory: null,
      methodId: "guide-to-seedance",
      registry: "needs-confirmation: untested, no approved result",
      deviations: ["mine", "plan's", "the caller named method broll-without-him; this call is guide-to-seedance", "the caller expected $1.849; the list estimate is $3.328"],
      expectedUsd: 1.849,
      estimateUsd: 3.328,
    });
  });
  it("with no checklist from the caller it is still written", () => {
    expect(guidePreflight(undefined, undefined, [], 1.48)).toEqual({
      methodId: "guide-to-seedance",
      registry: "needs-confirmation: untested, no approved result",
      deviations: [],
      estimateUsd: 1.48,
    });
  });
  it("a caller who named this method and this price adds no difference", () => {
    const p = guidePreflight("guide-to-seedance", { methodId: "guide-to-seedance", expectedUsd: 3.33, deviations: [5, "x"] }, [], 3.328);
    expect(p.deviations).toEqual(["x"]);
    expect(guidePreflight(null, { methodId: "recipe-f-silent-broll" }, [], 1).deviations).toEqual(["the caller named method recipe-f-silent-broll; this call is guide-to-seedance"]);
    expect(guidePreflight(null, ["not", "an", "object"], [], 1)).toEqual({ methodId: "guide-to-seedance", registry: "needs-confirmation: untested, no approved result", deviations: [], estimateUsd: 1 });
    // a method name is held to 80 characters
    expect(guidePreflight("m".repeat(100), null, [], 1).deviations).toEqual([`the caller named method ${"m".repeat(80)}; this call is guide-to-seedance`]);
  });
  it("what only a paid draft can show is listed", () => {
    expect(GUIDE_UNPROVEN.length).toBe(4);
    expect(GUIDE_UNPROVEN.join(" ")).toMatch(/camera path/);
    expect(GUIDE_UNPROVEN.join(" ")).toMatch(/480p was not/);
  });
});

const GUIDE: GuideFacts = { id: ID, bucket: "edit-renders", path: "u/p/guides/c050_guide.mp4", seconds: 6.0417, sha256: "ab".repeat(32), setId: SET, planRevision: 7, editRenderId: JOB, madeBy: "shot-guide" };
const ACTION = "Six guards in grey robes run in from the left gate; each one pulls a staff off the rack in his own time, none in step. Hard morning sun from the right";

function guided(over: Partial<GuidedInput> = {}): GuidedInput {
  return {
    projectId: P,
    userId: "3ca10935-8c3d-4479-9a0c-8bfe8050840c",
    aspect: "9:16",
    shot: { id: "50505050-0000-4000-8000-000000000050", key: "c050", start: 80, end: 86, variationId: "358363e6", events: [] },
    plate: { id: "0fe81de8-543b-40f7-9414-13a54537dd12", bucket: "project-references", path: "u/p/worlds/plate_terrace.png", shotLabel: "plate_terrace", sceneTitle: "The terrace" },
    guide: GUIDE,
    action: ACTION,
    ...over,
  };
}
const ok = (i: GuidedInput) => {
  const r = planGuided(i);
  if (!r.ok) throw new Error(`${r.error}: ${r.detail}`);
  return r.plan;
};

describe("planGuided: the numbers of a shot generated from a guide", () => {
  it("6 s at 720p with a 6 s guide: 259,200 tokens, $3.328", () => {
    const plan = ok(guided());
    // tokens = 921600 px x (6 guide + 6 out) s x 24 / 1024 = 259,200; usd = 259.2 x 0.0214 x 0.6 = 3.328128
    expect(plan.cost).toEqual({ resolution: "720p", outputSeconds: 6, inputVideoSeconds: 6, pixels: 921600, tokens: 259200, usdPer1000Tokens: 0.0214, videoInputFactor: 0.6, usd: 3.328 });
    expect(plan.estimateUsd).toBe(3.328);
    expect((921600 * 12 * 24) / 1024).toBe(259200);
    expect(Number(((259200 / 1000) * 0.0214 * 0.6).toFixed(3))).toBe(3.328);
    // the same answer as the rule every other montage-shot estimate uses, and as a 6 s take costs today
    expect(plan.estimateUsd).toBe(Number(seedanceUsd("720p", 6, 6).toFixed(3)));
    expect(plan.deviations).toEqual([]);
  });

  it("6 s at 480p with a 6 s guide: 115,290 tokens, $1.480", () => {
    const plan = ok(guided({ resolution: "480p" }));
    // tokens = 409920 px x 12 s x 24 / 1024 = 115,290; usd = 115.29 x 0.0214 x 0.6 = 1.4803236
    expect(plan.cost).toEqual({ resolution: "480p", outputSeconds: 6, inputVideoSeconds: 6, pixels: 409920, tokens: 115290, usdPer1000Tokens: 0.0214, videoInputFactor: 0.6, usd: 1.48 });
    expect((409920 * 12 * 24) / 1024).toBe(115290);
    expect(Number(((115290 / 1000) * 0.0214 * 0.6).toFixed(3))).toBe(1.48);
    expect(plan.body.resolution).toBe("480p");
    expect(plan.deviations).toEqual(["480p: the published token rule, never yet charged on this route; an estimate, not a verified price"]);
  });

  it("6 s at 1080p with a 6 s guide: 583,200 tokens, $8.188", () => {
    const plan = ok(guided({ resolution: "1080p" }));
    expect([plan.cost?.tokens, plan.cost?.usdPer1000Tokens, plan.estimateUsd]).toEqual([583200, 0.0234, 8.188]);
    expect(plan.deviations?.[0]).toMatch(/^1080p: /);
  });

  it("the guide's seconds are counted as a take's are: whole seconds, added to the output's", () => {
    expect(ok(guided({ guide: { ...GUIDE, seconds: 4.4 }, seconds: 6 })).cost).toMatchObject({ inputVideoSeconds: 4, outputSeconds: 6, tokens: 216000 });
    expect(ok(guided({ guide: { ...GUIDE, seconds: 4.5 }, seconds: 6 })).cost).toMatchObject({ inputVideoSeconds: 5, tokens: 237600 });
    // never priced as a call with no video input
    const short = ok(guided({ guide: { ...GUIDE, seconds: 0.3 } }));
    expect(short.cost).toMatchObject({ inputVideoSeconds: 1, videoInputFactor: 0.6, outputSeconds: GUIDE_MIN_SECONDS });
    expect(seedanceArithmetic("720p", 6, 0)).toMatchObject({ videoInputFactor: 1, tokens: 129600, usd: 2.773 });
  });

  it("no existing estimate moved: a continuous take of the place and one with a 4 s take cost what they did", () => {
    expect(Number(seedanceUsd("720p", 4).toFixed(3))).toBe(2.219);
    expect(Number(seedanceUsd("720p", 4, 0).toFixed(3))).toBe(1.849);
    const place = planContinuous({ ...guided(), take: null, camera: "a slow crane down", action: "Guards run in", endMotion: "still running", seconds: 6 });
    expect(place.ok && place.plan.estimateUsd).toBe(2.773);
    expect(place.ok && place.plan.labels).toBeUndefined();
  });

  it("seconds default to the guide's length, are whole, and stay in 4 to 15", () => {
    expect(ok(guided()).seconds).toBe(6);
    expect(ok(guided()).deviations).toEqual([]);
    expect(ok(guided({ seconds: null })).seconds).toBe(6);
    expect(ok(guided({ seconds: 6 })).deviations).toEqual([]);
    expect(ok(guided({ guide: { ...GUIDE, seconds: 9.6 } })).seconds).toBe(10);
    expect(ok(guided({ seconds: 8.4 })).seconds).toBe(8);
    expect(ok(guided({ seconds: 8.6 })).seconds).toBe(9);
    expect(ok(guided({ seconds: 2 })).seconds).toBe(GUIDE_MIN_SECONDS);
    expect(ok(guided({ seconds: 40 })).seconds).toBe(GUIDE_MAX_SECONDS);
    const stretched = ok(guided({ seconds: 8 }));
    expect(stretched.body.duration).toBe(8);
    expect(stretched.deviations).toEqual(["the clip is sent at 8 s and the guide is 6.04 s: the move may come back stretched or cut short (a 4 s take asked at 5 s came back stretched, 2 Oct 2026)"]);
  });

  it("seconds asked outside 4 to 15, or not whole: sent at the nearest, and what was asked is said beside what is sent", () => {
    const over = ok(guided({ seconds: 20 }));
    expect(over.seconds).toBe(15);
    expect(over.body.duration).toBe(15);
    expect(over.deviations).toEqual([
      "20 s was asked; 15 s is sent: this lane renders whole seconds, 4 to 15, in one piece",
      "the clip is sent at 15 s and the guide is 6.04 s: the move may come back stretched or cut short (a 4 s take asked at 5 s came back stretched, 2 Oct 2026)",
    ]);
    // never reported as asked at what was sent
    expect(over.deviations?.join(" ")).not.toMatch(/asked at 15/);
    expect(ok(guided({ seconds: 2 })).deviations?.[0]).toBe("2 s was asked; 4 s is sent: this lane renders whole seconds, 4 to 15, in one piece");
    expect(ok(guided({ seconds: 8.4 })).deviations?.[0]).toBe("8.4 s was asked; 8 s is sent: this lane renders whole seconds, 4 to 15, in one piece");
    // asked at the guide's own length after a clamp: one line, the clamp
    expect(ok(guided({ seconds: 20, guide: { ...GUIDE, seconds: 15 } })).deviations).toEqual([
      "20 s was asked; 15 s is sent: this lane renders whole seconds, 4 to 15, in one piece",
      "the guide is 15.00 s: longer than the 12 s this repo has ever sent as a reference video; untested",
    ]);
  });

  it("seconds given as text, or as anything that is not a number: refused in words, never read and never dropped", () => {
    const said = (seconds: unknown) => {
      const r = planGuided(guided({ seconds }));
      return r.ok ? "ok" : `${r.status} ${r.error}: ${r.detail}`;
    };
    expect(said("9")).toBe(`400 bad_seconds: seconds is a number (4 to 15), or left out for the guide's own length; "9" is not one. Nothing was sent.`);
    expect(said("")).toBe(`400 bad_seconds: seconds is a number (4 to 15), or left out for the guide's own length; "" is not one. Nothing was sent.`);
    expect(said(true)).toMatch(/^400 bad_seconds: .*; true is not one\./);
    expect(said([9])).toMatch(/^400 bad_seconds: .*; \[9\] is not one\./);
    expect(said(Number.NaN)).toMatch(/^400 bad_seconds: .*; NaN is not one\./);
    expect(said(Number.POSITIVE_INFINITY)).toMatch(/^400 bad_seconds: .*; Infinity is not one\./);
    expect(said(undefined)).toBe("ok");
    expect(said(null)).toBe("ok");
    // the caller's value is echoed cut to 40 characters, never whole
    const long = said("9".repeat(100_000));
    expect(long).toBe(`400 bad_seconds: seconds is a number (4 to 15), or left out for the guide's own length; "${"9".repeat(39)}… is not one. Nothing was sent.`);
    expect(long.length).toBeLessThan(200);
    expect(said("x".repeat(38))).toContain(`"${"x".repeat(38)}" is not one`);
    expect(said("x".repeat(39))).toContain(`"${"x".repeat(39)}… is not one`);
    expect(said({ a: "y".repeat(5000) }).length).toBeLessThan(200);
  });

  it("a guide of 13 to 15 s is sent, and the checklist says it is longer than any reference video sent before", () => {
    expect(ok(guided({ guide: { ...GUIDE, seconds: 12.4 } })).deviations).toEqual([]);
    expect(ok(guided({ guide: { ...GUIDE, seconds: 12.6 } })).deviations).toEqual(["the guide is 12.60 s: longer than the 12 s this repo has ever sent as a reference video; untested"]);
    const long = ok(guided({ guide: { ...GUIDE, seconds: 15 } }));
    expect(long.seconds).toBe(15);
    expect(long.estimateUsd).toBe(8.32);
    expect(long.deviations).toEqual(["the guide is 15.00 s: longer than the 12 s this repo has ever sent as a reference video; untested"]);
  });

  it("the request: reference-to-video, the model the lane uses, the caller's size and frame; nothing hard-coded on top", () => {
    const plan = ok(guided({ aspect: "16:9" }));
    expect(plan.body).toEqual({
      promptText: plan.prompt,
      mode: "reference_to_video",
      modelVariant: "seedance-2.5-reference",
      duration: 6,
      resolution: "720p",
      aspectRatio: "16:9",
      generate_audio: false,
      avt_user_id: "3ca10935-8c3d-4479-9a0c-8bfe8050840c",
      avt_project_id: P,
    });
    expect(plan.prompt).toBe(guidePrompt({ seconds: 6, action: ACTION }));
    expect(plan.prompt).not.toContain(COLD_HOUR);
  });

  it("labels: the guide is @Video1, the place @Image1, the caller's pictures after it, each with its role", () => {
    const plan = ok(guided({ images: [{ bucket: "project-references", path: "u/p/refs/guards.png", as: " the guards:  they are these men " }] }));
    expect(plan.labels).toEqual([
      { label: "@Video1", kind: "video", role: "the guide: the camera path, the framing, where each figure is and how it travels, the timing; nothing of its look", assetId: ID, path: "u/p/guides/c050_guide.mp4", seconds: 6.0417, billedSeconds: 6 },
      { label: "@Image1", kind: "image", role: "the place: the look of every frame", assetId: "0fe81de8-543b-40f7-9414-13a54537dd12", path: "u/p/worlds/plate_terrace.png" },
      { label: "@Image2", kind: "image", role: "the guards: they are these men", path: "u/p/refs/guards.png" },
    ]);
    expect(plan.prompt).toContain("@Image2 is the guards: they are these men.");
  });

  it("the job's settings: the trace to the guide, the method, filed as a clip of the place and never as his take", () => {
    const plan = ok(guided({ camera: " a slow  crane down ", endMotion: "the last guard still running", images: [{ bucket: "project-references", path: "u/p/refs/guards.png", as: "the guards" }], resolution: "480p" }));
    const s = plan.payload.settings as Record<string, unknown>;
    expect(s).toEqual({
      batchRun: "storyboard",
      batchShotId: "c050_guided",
      route: "seedance_ref",
      kind: "world",
      estimateUsd: 1.48,
      lookPreset: s.lookPreset,
      stillPath: "u/p/worlds/plate_terrace.png",
      extraImages: [{ bucket: "project-references", path: "u/p/refs/guards.png" }],
      masterStart: 80,
      alternate: true,
      variant: {
        version: GUIDE_VERSION,
        seconds: 6,
        action: ACTION,
        camera: "a slow crane down",
        endMotion: "the last guard still running",
        withHim: false,
        images: [{ path: "u/p/refs/guards.png", as: "the guards" }],
        resolution: "480p",
      },
      submittedBy: "montage-shot",
      lead: 0,
      method_id: "guide-to-seedance",
      guide: { assetId: ID, label: "@Video1", bucket: "edit-renders", path: "u/p/guides/c050_guide.mp4", seconds: 6.0417, billedSeconds: 6, sha256: "ab".repeat(32), setId: SET, planRevision: 7, editRenderId: JOB, madeBy: "shot-guide" },
    });
    // jobProgress files a seedance_ref job with sourceAssetId as his restaged take in sync: a guide is never that
    expect(s).not.toHaveProperty("sourceAssetId");
    expect(s).not.toHaveProperty("reference");
    expect(plan.payload).toMatchObject({ mode: "reference_to_video", modelVariant: "seedance-2.5-reference", duration: 6, referenceImagePath: "u/p/worlds/plate_terrace.png", shotId: "50505050-0000-4000-8000-000000000050" });
    expect(plan.songStart).toBe(80);
    expect(plan.lead).toBe(0);
  });

  it("a plain 720p take with no camera words records neither", () => {
    const v = (ok(guided({ action: `  ${ACTION}\n` })).payload.settings as { variant: Record<string, unknown>; extraImages?: unknown }).variant;
    expect(v).toEqual({ version: GUIDE_VERSION, seconds: 6, action: ACTION, withHim: false, images: [] });
    expect(ok(guided()).payload.settings).not.toHaveProperty("extraImages");
    expect(ok(guided({ shot: { ...guided().shot, madeFrom: { treatment: "t", sceneWrittenAt: null, shotUpdatedAt: null } } })).payload.settings).toMatchObject({ madeFrom: { treatment: "t" } });
  });

  it("refusals: no action, a line too long, an empty shot, a guide too long or with no length, a size it does not know", () => {
    const no = (i: GuidedInput) => {
      const r = planGuided(i);
      return r.ok ? "ok" : `${r.status} ${r.error}`;
    };
    expect(no(guided({ action: "   " }))).toBe("400 missing_action");
    expect(no(guided({ action: undefined as unknown as string }))).toBe("400 missing_action");
    expect(no(guided({ action: "a".repeat(1201) }))).toBe("400 line_too_long");
    expect(no(guided({ action: "a".repeat(1200) }))).toBe("ok");
    expect(no(guided({ action: ` ${"a ".repeat(600)} ` }))).toBe("ok");
    expect(no(guided({ camera: "c".repeat(1201) }))).toBe("400 line_too_long");
    expect(no(guided({ endMotion: "e".repeat(1201) }))).toBe("400 line_too_long");
    expect(no(guided({ images: [{ bucket: "b", path: "p", as: "i".repeat(1201) }] }))).toBe("400 line_too_long");
    expect(no(guided({ shot: { ...guided().shot, end: 80 } }))).toBe("422 shot_has_no_length");
    expect(no(guided({ guide: { ...GUIDE, seconds: 15.6 } }))).toBe("422 guide_too_long");
    expect(no(guided({ guide: { ...GUIDE, seconds: 15.4 } }))).toBe("ok");
    expect(no(guided({ guide: { ...GUIDE, seconds: 0 } }))).toBe("422 guide_length_unknown");
    expect(no(guided({ guide: { ...GUIDE, seconds: Number.NaN } }))).toBe("422 guide_length_unknown");
    expect(no(guided({ resolution: "4k" }))).toBe("400 bad_resolution");
    expect(no(guided({ resolution: 720 }))).toBe("400 bad_resolution");
    expect(no(guided({ resolution: null }))).toBe("ok");
    expect(no(guided({ shot: { ...guided().shot, end: 80.5 } }))).toBe("ok");
    const said = (i: GuidedInput) => {
      const r = planGuided(i);
      return r.ok ? "ok" : r.detail;
    };
    expect(said(guided({ camera: "c".repeat(1201) }))).toBe("the camera is longer than 1200 characters — say it shorter (it is never cut)");
    expect(said(guided({ action: "a".repeat(1201) }))).toBe("the action is longer than 1200 characters — say it shorter (it is never cut)");
    expect(said(guided({ endMotion: "e".repeat(1201) }))).toBe("the motion it ends on is longer than 1200 characters — say it shorter (it is never cut)");
    expect(said(guided({ images: [{ bucket: "b", path: "p", as: "ok" }, { bucket: "b", path: "p", as: "i".repeat(1201) }] }))).toBe("the picture 3 is longer than 1200 characters — say it shorter (it is never cut)");
    expect(said(guided({ action: " " }))).toBe("say what is in the shot and what each figure does, in words (and the light, unless the shot row names a lighting entity: only that one is added)");
    expect(said(guided({ shot: { ...guided().shot, end: 80 } }))).toBe("the shot's window on the song is empty");
    expect(said(guided({ guide: { ...GUIDE, seconds: 0 } }))).toBe("the guide clip's length is not on its record");
    expect(said(guided({ guide: { ...GUIDE, seconds: 22.5 } }))).toBe("the guide is 22.50 s; at most 15 s are rendered in one piece and every second of the guide is billed — cut the guide to the shot");
    expect(said(guided({ resolution: "4k" }))).toBe('resolution is "480p", "720p" (the default) or "1080p"');
    const tooLong = planGuided(guided({ guide: { ...GUIDE, seconds: 22.5 } }));
    expect(tooLong.ok === false && tooLong.detail).toMatch(/^the guide is 22\.50 s; at most 15 s/);
  });
});

describe("what an outside caller is shown of montage-shot (the avt-mcp catalog)", () => {
  const doc = FUNCTION_DOCS.find((f) => f.name === "montage-shot");
  it("the request type is whole: continuous and guide are both shown, nothing is cut", () => {
    expect(doc?.request).toContain("continuous?: {");
    expect(doc?.request).toContain("guide?: { assetId: string };");
    expect(doc?.request).toContain('resolution?: "720p" | "1080p" | "480p";');
    expect(doc?.request).toContain("`performance: true` when he raps in it, `false` when his mouth is at rest");
    expect(doc?.request.endsWith("…")).toBe(false);
    expect(doc?.request.trimEnd().endsWith("}")).toBe(true);
  });
  it("the notes are whole: the guide lines and the Auth paragraph are both shown", () => {
    expect(doc?.notes).toContain("`guide: { assetId }` with `continuous`");
    expect(doc?.notes).toContain("Auth: the caller's user JWT");
    expect(doc?.notes.endsWith("…")).toBe(false);
  });
});
