// @vitest-environment node
import { describe, expect, it } from "vitest";
import { cmewOwnerCorrections, CMEW_PROJECT_ID, CMEW_SHOT_LIST_V22 } from "./cmewV1ShotSpecs.ts";
import { buildShotSpecs, parseCutsFromSlots, type SpecSources } from "./shotSpecBuild.ts";
import { applyCorrections, parseShotSpec, planReview, UNSPECIFIED } from "./shotSpec.ts";
import { blockWithoutCurrentSpec, clipImportNeedsGate, decideImportGate, decideSpecGate, specFromPayload, specGateCallFromBody } from "./shotSpecGate.ts";
import { readFileSync } from "node:fs";

const V1_SLOTS = [
  {
    slot: "V1-01",
    section: "Verse 1",
    story: "Street kids walk in and stream the trenches; the interviewer walks in, douses the room and walks out; KID1 steps out of the group and the Molotov comes in.",
    camera: "his camera (home base): iPhone 48 mm equiv, about 1.03 m high, about 2.5 m from the stool; cutaways on separate plates",
    source: "Fendi C021 hood-up chair take, masked into the WARZONE_FLAT room plate; Gemini Omni plate, Seedance for what Omni can't do",
    rules: ["kids only in the street, never in the room"],
    on_screen: "Five teens walk in and raise phones. THE INTERVIEWER pours gasoline then walks out. KID1 lights a Molotov and throws it up through the break. Fendi raps seated.",
    move: "montage, 8 cuts, returns to him: cut 1 51.42-53.36 him slow push-in 0 to +0.10 m; cut 2 53.36-54.90 low street track along the kids' phones, push to one phone; cut 3 54.90-55.90 him push +0.10 to +0.18 m; cut 4 55.90-57.40 interviewer walks in and pours gas; cut 5 57.40-58.30 floor-level track along the gas stream; cut 6 58.30-59.60 him, interviewer walks back out; cut 7 59.60-60.70 KID1 lights the rag; cut 8 60.70-61.42 follow bottle up through the break.",
  },
  {
    slot: "V1-02",
    section: "Verse 1",
    story: "The fire takes the room; the stream host walks in and walks out.",
    camera: "his camera: iPhone 48 mm equiv, about 1.03 m high",
    source: "Fendi hood-up chair takes C019-C024; Gemini Omni plate",
    rules: ["kids only in the street, never in the room", "graveyard behind him over his shoulder on his front shots, cuts 15-33"],
    on_screen: "Fire runs along the gasoline. THE STREAM HOST walks in with a blow torch then walks out. From cut 15 the graveyard plays behind him.",
    move: "montage, 7 cuts: cut 9 61.42-62.90 him; cut 10 62.90-64.40 low track with flame line; cut 11 64.40-65.80 him; cut 12 65.80-67.40 stream host walks in with the torch then walks out; cut 13 67.40-68.60 him; cut 14 68.60-70.20 low street track; cut 15 70.20-72.96 him, graveyard empty.",
  },
  {
    slot: "V1-03",
    section: "Verse 1",
    story: "Fire spreads; masked men drive into the graveyard.",
    camera: "his camera: iPhone 48 mm equiv",
    source: "Fendi hood-up chair takes C019-C024",
    rules: ["graveyard behind him over his shoulder"],
    on_screen: "cut 16 a car of masked men drives into the graveyard. Fendi leans forward.",
    move: "cut 16 him 1:12.96-1:15.28 low-angle push; cut 17 fire 1:15.28-1:16.80 low track; cut 18 him 1:16.80-1:20.30; cut 19 1:20.30-1:21.70 vertical rise with flames; cut 20 him 1:21.70-1:23.75 men get out.",
  },
  {
    slot: "V1-04",
    section: "Verse 1",
    story: "One masked man digs while the others watch.",
    camera: "his camera: iPhone 48 mm equiv",
    source: "Fendi hood-up chair takes C019-C024",
    rules: ["graveyard behind him"],
    on_screen: "one man digs the gravesite, lookouts watch",
    move: "cut 21 him 1:23.75-1:26.16; cut 22 walls 1:26.16-1:27.36; cut 23 him 1:27.36-1:29.36 digging; cut 24 him 1:29.36-1:30.96; cut 25 kids street 1:30.96-1:32.40; cut 26 him 1:32.40-1:34.63.",
  },
  {
    slot: "V1-05",
    section: "Verse 1",
    story: "Dissolve accelerates; men leave the graveyard.",
    camera: "his camera: iPhone 48 mm equiv",
    source: "Fendi hood-up chair takes C019-C024",
    rules: ["graveyard behind him"],
    on_screen: "digging goes on; they walk to the car",
    move: "cut 27 him 1:34.63-1:37.04; cut 28 fire 1:37.04-1:38.16; cut 29 him 1:38.16-1:41.06; cut 30 1:41.06-1:42.14 quick track across burning room; cut 31 him 1:42.14-1:44.08.",
  },
  {
    slot: "V1-06",
    section: "Verse 1",
    story: "Kids leave; dissolve completes.",
    camera: "his camera: iPhone 48 mm equiv",
    source: "Fendi hood-up chair takes C019-C024",
    rules: ["graveyard behind him"],
    on_screen: "kids lower phones; graveyard empty again",
    move: "cut 32 1:44.08-1:45.72 kids leaving; cut 33 him 1:45.72-1:49.38; cut 34 1:49.38-1:50.58 burning empty stool.",
  },
];

function sources(extra: Partial<SpecSources> = {}): SpecSources {
  return {
    project_id: CMEW_PROJECT_ID,
    shot_list_asset_id: CMEW_SHOT_LIST_V22,
    slots: V1_SLOTS,
    continuity: [
      { id: "695bc8ee-a159-44b5-afdd-417e51a8553a", kind: "character", name: "the blond kid in the grey hoodie", description: "A tall lean white boy about 17, pale skin, short messy blond hair, grey pullover hoodie, black joggers, white sneakers", constraints: "Never in the room." },
      { id: "64b8834d-6e26-4281-9f74-9e856f1ddfe8", kind: "character", name: "the red-haired kid in the white tee", description: "A stocky white boy about 16, freckles, red buzz cut, plain white t-shirt, baggy light-blue jeans", constraints: "Never in the room." },
      { id: "b04cd73e-9682-4c06-85ad-38d73a142cb6", kind: "character", name: "the kid in the backwards cap", description: "A white boy about 16, brown hair, backwards black baseball cap, navy windbreaker, khaki pants", constraints: "Never in the room." },
      { id: "9b55f00d-1924-4f5e-b790-9be79d291e92", kind: "character", name: "the girl in the black puffer", description: "A white girl about 16, long straight dark-brown hair, black puffer jacket, ripped blue jeans", constraints: "Never in the room." },
      { id: "1e49ed96-9183-4e50-8192-c9a9384a89a6", kind: "character", name: "the curly-haired kid in the green hoodie", description: "A short skinny white boy about 15, curly light-brown hair, green zip-up hoodie, grey sweatpants", constraints: "Never in the room." },
      { id: "7327e146-6980-4f6d-9a81-183328be00c7", kind: "character", name: "the interviewer (the gas pourer)", description: "A stocky middle-aged white man with a shaved head, black t-shirt or black zip hoodie, dark jeans, black sneakers.", constraints: "Face never shown." },
      { id: "0cb2b321-5999-42df-a3cf-6b6fb82d3a5b", kind: "character", name: "the stream host (with the blow torch)", description: "A Black man in his thirties, medium build, oversized hoodie.", constraints: "Face never shown. After the Molotov he walks in with a blow torch." },
      { id: "9b1b27fc-314d-4244-97fb-9fc9ca41a0f9", kind: "location", name: "the collapsed three-flat front room", description: "Front room of an old Chicago brick three-flat, peeling patterned wallpaper.", constraints: "" },
    ],
    built_sets: [{ id: "00022cda-1991-4a49-ba54-9065e6d0de0e", name: "CMEW war-zone flat", plan_revision: 6, status: "draft" }],
    guides: [],
    board_shots: [],
    treatment_text: "16:9",
    project_rules_text: "preview 1080x1920",
    notes: "16:9",
    skills_text: "",
    corrections: [],
    ...extra,
  };
}

describe("auto-build", () => {
  it("parses 34 Verse 1 cuts from the shot list move text", () => {
    expect(parseCutsFromSlots(V1_SLOTS)).toHaveLength(34);
  });

  it("rebuilds 34 draft specs and shows source conflicts", () => {
    const specs = buildShotSpecs(sources());
    expect(specs).toHaveLength(34);
    expect(specs[0].conflicts.length).toBeGreaterThan(0);
    expect(specs[0].field_sources.length).toBeGreaterThan(0);
    expect(specs[1].camera.lens).toBe(UNSPECIFIED);
  });

  it("lets a later owner correction win and still records the conflict", () => {
    const specs = buildShotSpecs(sources());
    const cut7 = specs.find((s) => s.cut_number === 7)!;
    expect(cut7.action).toMatch(/Only one Molotov/);
    expect(cut7.action).toMatch(/other kids keep filming/);
    const cut2 = specs.find((s) => s.cut_number === 2)!;
    expect(cut2.action).toMatch(/outside the room/);
    expect(cut2.cast.filter((c) => c.name.startsWith("KID")).every((c) => c.race === "white")).toBe(true);
    const cut16 = specs.find((s) => s.cut_number === 16)!;
    expect(cut16.action).toMatch(/run over the fence/);
    expect(cut16.location.some((l) => /window behind Fendi/.test(l.name))).toBe(true);
    const cut8 = specs.find((s) => s.cut_number === 8)!;
    expect(cut8.model_route).toMatchObject({ primary: "Kling", backup: "Seedance", never: ["Gemini"] });
    expect(cut8.environment).toMatch(/Never a static still/);
    expect(specs.find((s) => s.cut_number === 6)!.action).toMatch(/shown exiting/);
    expect(specs.find((s) => s.cut_number === 12)!.action).toMatch(/After ignition/);
    expect(cmewOwnerCorrections().some((c) => c.when.includes("4:16"))).toBe(true);
  });

  it("keeps cut 1 of two sections as two specs and matches the active board shot", () => {
    const specs = buildShotSpecs(sources({
      active_variation_id: "active",
      slots: [
        { slot: "CO-01", section: "Cold open", story: "Green Line train", on_screen: "Green Line train", camera: "wide", move: "cut 1 0:00.00-0:02.00 train" },
        ...V1_SLOTS,
      ],
      board_shots: [
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", spec_key: "V1-01", variation_id: "old", notes: "mentions CO-01" },
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2", spec_key: "CO-01", variation_id: "active" },
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3", spec_key: "V1-01", variation_id: "active" },
      ],
      corrections: [{
        cut_number: 1,
        field: "action",
        value: "Cold open is the platform, not the train.",
        who: "Fendi",
        when: "2026-12-29 5:00 PM CT",
        why: "replace the train",
        section: "Cold open",
      }],
    }));
    const cold = specs.find((s) => s.slot === "CO-01" && s.cut_number === 1)!;
    const verse = specs.find((s) => s.slot === "V1-01" && s.cut_number === 1)!;
    expect(cold.shot_id).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2");
    expect(verse.shot_id).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3");
    expect(cold.action).toMatch(/platform/);
    expect(cold.checklist.find((item) => item.id === "c1-action")?.text).toMatch(/platform/);
    expect(cold.checklist.find((item) => item.id === "c1-action")?.text).not.toMatch(/Green Line train/);
    expect(verse.checklist.find((item) => item.id === "c1-motion")?.text).toMatch(/torn wallpaper/);
    expect(verse.checklist.find((item) => item.id === "c1-motion")?.text).not.toMatch(/UNSPECIFIED/);
  });

  it("applies a Verse 1 correction only inside Verse 1", () => {
    const specs = buildShotSpecs(sources({
      slots: [
        { slot: "CO-01", section: "Pre-Song Cold Open", story: "Cold open", on_screen: "platform", camera: "wide", move: "cut 1 0:00.00-0:02.00 platform" },
        ...V1_SLOTS,
      ],
      corrections: [{
        cut_number: 0,
        field: "action",
        value: "Verse 1 room perspective only",
        who: "Fendi",
        when: "2026-12-29 6:25 PM CT",
        why: "Verse 1 only",
        section: "Verse 1",
      }],
    }));
    const cold = specs.find((s) => s.section === "Pre-Song Cold Open")!;
    const verse = specs.find((s) => s.section === "Verse 1" && s.cut_number === 1)!;
    expect(verse.action).toBe("Verse 1 room perspective only");
    expect(cold.action).not.toBe("Verse 1 room perspective only");
    expect(verse.checklist.find((item) => item.id === "c1-action")?.text).toBe("Verse 1 room perspective only");
    expect(cold.checklist.find((item) => item.id.endsWith("-action"))?.text).not.toMatch(/Verse 1 room perspective/);
  });

  it("does not apply a correction that has no scope", () => {
    const specs = buildShotSpecs(sources({
      corrections: [{
        cut_number: 0,
        field: "action",
        value: "unscoped",
        who: "Fendi",
        when: "2026-12-29 6:25 PM CT",
        why: "missing scope",
      }],
    }));
    expect(specs[0].action).not.toBe("unscoped");
  });

  it("keeps camera subfields and puts a string correction on the camera and the checklist", () => {
    const specs = buildShotSpecs(sources({
      corrections: [{
        cut_number: 0,
        field: "camera",
        value: "PERSPECTIVE RULE: every shot is from inside the room.",
        who: "Fendi",
        when: "2026-12-29 6:25 PM CT",
        why: "room perspective",
        section: "Verse 1",
      }],
    }));
    const cut = specs.find((s) => s.cut_number === 1)!;
    expect(cut.camera.angle).not.toBe("");
    expect(cut.camera.directive).toMatch(/PERSPECTIVE RULE/);
    expect(cut.owner_rules.some((rule) => rule.field === "camera" && /PERSPECTIVE RULE/.test(rule.text))).toBe(true);
    const ownerItem = cut.checklist.find((item) => item.owner_correction && /PERSPECTIVE RULE/.test(item.text));
    expect(ownerItem).toBeTruthy();
    const withoutOwner = planReview({
      spec: cut,
      clip_asset_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      items: cut.checklist.filter((item) => !item.owner_correction).map((item) => ({ id: item.id, result: "pass", notes: "" })),
      notes: "",
      change: { who: "Director", when: "2026-12-29 6:30 PM CT", why: "frame check" },
    });
    expect(withoutOwner.ok).toBe(false);
  });

  it("marks unspecified details instead of inventing them", () => {
    const parsed = parseShotSpec({
      project_id: CMEW_PROJECT_ID,
      shot_list_asset_id: CMEW_SHOT_LIST_V22,
      cut_number: 1,
      song_time: { in: "0:51.42", out: "0:53.36" },
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.action).toBe(UNSPECIFIED);
  });
});

describe("staleness and gate", () => {
  const current = { id: "11111111-1111-4111-8111-111111111111", spec_hash: "abc", spec_revision: 2, stale: false, shot_id: "22222222-2222-4222-8222-222222222222", cut_number: 1 };

  it("refuses a generation that did not fetch the spec", () => {
    const decided = decideSpecGate(specGateCallFromBody({ shotId: current.shot_id }, CMEW_PROJECT_ID, current.shot_id), current);
    expect(decided.ok).toBe(false);
    if (!decided.ok) expect(decided.detail).toMatch(/avt_shot_spec_get/);
  });

  it("refuses a stale hash, including a regeneration", () => {
    const decided = decideSpecGate({
      projectId: CMEW_PROJECT_ID,
      shotId: current.shot_id,
      specId: current.id,
      specHash: "old-hash",
      dryRun: false,
    }, current);
    expect(decided.ok).toBe(false);
    if (!decided.ok) {
      expect(decided.detail).toMatch(/SHOT_SPEC_REQUIRED/);
      expect(decided.detail).toMatch(/stale/);
    }
  });

  it("accepts the current id and hash", () => {
    expect(decideSpecGate({
      projectId: CMEW_PROJECT_ID,
      shotId: current.shot_id,
      specId: current.id,
      specHash: current.spec_hash,
      dryRun: true,
    }, current).ok).toBe(true);
  });

  it("refuses when the stored row is marked stale", async () => {
    const db = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { ...current, stale: true }, error: null }),
          }),
        }),
      }),
    };
    const blocked = await blockWithoutCurrentSpec(db, {
      projectId: CMEW_PROJECT_ID,
      shotId: current.shot_id,
      specId: current.id,
      specHash: current.spec_hash,
      dryRun: false,
    });
    expect(blocked?.status).toBe(409);
    expect(String(blocked?.body.errorMessage)).toMatch(/avt_shot_spec_get/);
  });
});

describe("external import gate and preflight", () => {
  const current = {
    id: "spec-1",
    spec_hash: "hash-1",
    spec_revision: 1,
    stale: false,
    shot_id: "shot-1",
    cut_number: 1,
  };

  it("refuses an import that did not pass the current spec", () => {
    const decided = decideImportGate({
      projectId: "p",
      shotId: "shot-1",
      specId: null,
      specHash: null,
      dryRun: false,
    }, current, null, null);
    expect(decided.ok).toBe(false);
    if (!decided.ok) expect(decided.detail).toMatch(/avt_shot_spec_get/);
  });

  it("accepts the current spec and flags an import with no preflight", () => {
    const decided = decideImportGate({
      projectId: "p",
      shotId: "shot-1",
      specId: "spec-1",
      specHash: "hash-1",
      dryRun: false,
    }, current, null, null);
    expect(decided.ok).toBe(true);
    if (decided.ok) {
      expect(decided.flagged).toBe(true);
      expect(decided.flag).toMatch(/preflight/);
    }
  });

  it("accepts a matching preflight without a flag", () => {
    const decided = decideImportGate({
      projectId: "p",
      shotId: "shot-1",
      specId: "spec-1",
      specHash: "hash-1",
      dryRun: false,
    }, current, { id: "pre-1", spec_hash: "hash-1", shot_spec_id: "spec-1" }, "pre-1");
    expect(decided).toEqual({ ok: true, flagged: false, flag: null });
  });

  it("gates a project-clips video upload and leaves a song upload alone", () => {
    expect(clipImportNeedsGate("project-clips", null, "video/mp4", "u/clip.mp4")).toBe(true);
    expect(clipImportNeedsGate("project-audio", null, "audio/wav", "u/song.wav")).toBe(false);
  });

  it("reads the spec a generation stored on the job", () => {
    expect(specFromPayload({ settings: { shot_spec_id: "spec-1", shot_spec_hash: "hash-1" } })).toEqual({
      shot_spec_id: "spec-1",
      shot_spec_hash: "hash-1",
      preflight_id: null,
    });
  });

  it("reads a fresh spec and preflight from metadata_json", () => {
    const call = specGateCallFromBody({
      metadata_json: {
        shot_spec_id: "spec-1",
        shot_spec_hash: "hash-1",
        preflight_id: "pre-1",
      },
    }, "p", "shot-1");
    expect(call.specId).toBe("spec-1");
    expect(call.specHash).toBe("hash-1");
    expect(decideSpecGate(call, current).ok).toBe(true);
    expect(decideImportGate(call, current, { id: "pre-1", spec_hash: "hash-1", shot_spec_id: "spec-1" }, "pre-1")).toEqual({
      ok: true,
      flagged: false,
      flag: null,
    });
  });

  it("still refuses a stale hash even when the spec id is present in metadata_json", () => {
    const call = specGateCallFromBody({
      metadata_json: { shot_spec_id: "spec-1", shot_spec_hash: "stale-hash" },
    }, "p", "shot-1");
    const decided = decideSpecGate(call, current);
    expect(decided.ok).toBe(false);
    if (!decided.ok) expect(decided.detail).toMatch(/stale or does not match/);
  });

  it("the preflight migration refuses a clip with no current spec", () => {
    const sql = readFileSync(new URL("../../migrations/20261229233000_shot_spec_preflight.sql", import.meta.url), "utf8");
    expect(sql).toMatch(/avt_record_shot_spec_preflight/);
    expect(sql).toMatch(/SHOT_SPEC_REQUIRED/);
    expect(sql).toMatch(/shot_spec_assignment_gate/);
    expect(sql).toMatch(/shot_spec_edit_clip_gate/);
    expect(sql).toMatch(/spec_preflight_missing/);
  });
});

describe("post-generation check and approval", () => {
  it("fails the cut if any checklist item fails", () => {
    const spec = buildShotSpecs(sources()).find((s) => s.cut_number === 7)!;
    const planned = planReview({
      spec,
      clip_asset_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      items: spec.checklist.map((item, i) => ({ id: item.id, result: i === 0 ? "fail" : "pass", notes: "" })),
      notes: "",
      change: { who: "Director", when: "2026-12-29 4:20 PM CT", why: "frame check" },
    });
    expect(planned.ok).toBe(true);
    if (planned.ok) expect(planned.value.overall).toBe("fail");
  });

  it("the migration refuses approval without a passing check", () => {
    const sql = readFileSync(new URL("../../migrations/20261229220000_shot_specs.sql", import.meta.url), "utf8");
    expect(sql).toMatch(/cannot mark this take approved without a passing shot spec check/);
    expect(sql).toMatch(/avt_shot_spec_check/);
  });

  it("the filing migration compares asset_type as text and defaults marker owners", () => {
    const sql = readFileSync(new URL("../../migrations/20261231030000_file_asset_gate_and_marker_owner.sql", import.meta.url), "utf8");
    expect(sql).toMatch(/new\.asset_type::text in \('generated_clip', 'edited_clip', 'generated_still'\)/);
    expect(sql).not.toMatch(/asset_type in \([^)]*generated_image/);
    expect(sql).toMatch(/alter column user_id set default auth\.uid\(\)/);
    expect(sql).toMatch(/SHOT_SPEC_REQUIRED/);
  });

  it("a later correction wins over an older derived field", () => {
    const base = buildShotSpecs(sources({ project_id: "00000000-0000-4000-8000-000000000001" }))[0];
    const next = applyCorrections(base, [{
      cut_number: 1,
      field: "action",
      value: "corrected action",
      who: "Fendi",
      when: "2026-12-29 4:16 PM CT",
      why: "owner correction",
      scope_project: true,
    }]);
    expect(next.action).toBe("corrected action");
    expect(next.conflicts.some((c) => c.field === "action" && c.winner === "corrected action")).toBe(true);
  });

  it("a song_time correction updates song_time and frames", () => {
    const base = buildShotSpecs(sources({ project_id: "00000000-0000-4000-8000-000000000001" }))[0];
    const next = applyCorrections(base, [{
      cut_number: 1,
      field: "song_time",
      value: { in: "0:51.42", out: "0:54.50", in_seconds: 51.42, out_seconds: 54.5 },
      who: "Fendi",
      when: "2026-12-30 5:19 PM CT",
      why: "locked v3.5 timing",
      scope_project: true,
    }]);
    expect(next.song_time).toEqual({ in: "0:51.42", out: "0:54.50", in_seconds: 51.42, out_seconds: 54.5 });
    expect(next.frames).toEqual({ in_frame: 1234, out_frame: 1308, fps: 24 });
  });

  it("a frames correction updates the dedicated frames field", () => {
    const base = buildShotSpecs(sources({ project_id: "00000000-0000-4000-8000-000000000001" }))[0];
    const next = applyCorrections(base, [{
      cut_number: 1,
      field: "frames",
      value: { in_frame: 10, out_frame: 40, fps: 24 },
      who: "Fendi",
      when: "2026-12-30 5:20 PM CT",
      why: "frame window",
      scope_project: true,
    }]);
    expect(next.frames).toEqual({ in_frame: 10, out_frame: 40, fps: 24 });
  });
});
