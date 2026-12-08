import { describe, expect, it } from "vitest";
import { parseShotList } from "../../../supabase/functions/_shared/assetFormats.ts";
import { planShotListApply } from "../../../supabase/functions/avt-mcp/storeContract.ts";
import {
  commitScenarioSpend,
  estimateClipCu,
  estimateSoundCu,
  parseOutline,
  planFormatRemake,
  readStoredAnalysis,
  type FormatRemakeInput,
  type FormatRemakePlan,
} from "./index";

const PROJECT = "00000000-0000-4000-8000-000000000001";

function base(extra: Partial<FormatRemakeInput> = {}): FormatRemakeInput {
  return {
    projectId: PROJECT,
    reference: { kind: "link", url: "https://example.com/reel" },
    idea: "what if the block went quiet",
    durationSeconds: 8,
    fps: 24,
    ...extra,
  };
}

function planned(extra: Partial<FormatRemakeInput> = {}): FormatRemakePlan {
  const result = planFormatRemake(base(extra));
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

describe("format map parsing and validation", () => {
  it("reads the four beats from a pasted outline", () => {
    const parsed = parseOutline("0-1.5 hook\n1.5–6 climbing number\n6-8 turn\n00:08-00:10 ending");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.map((beat) => beat.role)).toEqual(["hook", "build", "turn", "ending"]);
    expect(parsed.value[1].startSeconds).toBe(1.5);
    expect(parsed.value[3].endSeconds).toBe(10);
  });

  it("reads the same beats from JSON", () => {
    const parsed = parseOutline(
      JSON.stringify({
        beats: [
          { role: "hook", startSeconds: 0, endSeconds: 2 },
          { role: "build", startSeconds: 2, endSeconds: 5 },
          { role: "turn", startSeconds: 5, endSeconds: 7 },
          { role: "ending", startSeconds: 7, endSeconds: 8 },
        ],
      }),
    );
    expect(parsed.ok).toBe(true);
  });

  it("rejects a gap, an overlap, a missing role, and a bad clock", () => {
    expect(parseOutline("0-2 hook\n3-6 build\n6-8 turn\n8-10 ending").ok).toBe(false);
    expect(parseOutline("0-2 hook\n1-6 build\n6-8 turn\n8-10 ending").ok).toBe(false);
    expect(parseOutline("0-2 hook\n2-6 build\n6-10 ending").ok).toBe(false);
    expect(parseOutline("0-2 hook\n2-6 build\n6-8 turn\n8-00:70 ending").ok).toBe(false);
  });

  it("uses a stored song's sections when they already name the four parts", () => {
    const plan = planned({
      durationSeconds: 10,
      sections: [
        { name: "intro", start: 0, end: 2 },
        { name: "verse", start: 2, end: 6 },
        { name: "chorus", start: 6, end: 8 },
        { name: "outro", start: 8, end: 10 },
      ],
    });
    expect(plan.map.analysis.path).toBe("song_sections");
    expect(plan.map.analysis.costUsd).toBe(0);
    expect(plan.map.beats.map((beat) => [beat.role, beat.startSeconds, beat.endSeconds])).toEqual([
      ["hook", 0, 2],
      ["build", 2, 6],
      ["turn", 6, 8],
      ["ending", 8, 10],
    ]);
    expect(plan.map.analysis.calls.join(" ")).toContain("song_analyses.sections_json");
    expect(plan.map.analysis.calls.join(" ")).toContain("not fetched");
  });

  it("snaps to a stored beat map, and falls back to equal quarters when the beats cannot hold four parts", () => {
    const times = Array.from({ length: 21 }, (_, index) => index * 0.5);
    const snapped = planned({ durationSeconds: 10, beatTimes: times });
    expect(snapped.map.analysis.path).toBe("beat_grid");
    expect(snapped.map.beats.map((beat) => beat.startSeconds)).toEqual([0, 1.5, 5.5, 8]);

    const sparse = planned({ durationSeconds: 10, beatTimes: [0, 9] });
    expect(sparse.map.analysis.path).toBe("equal_quarters");
    expect(sparse.map.beats.map((beat) => beat.endSeconds)).toEqual([2.5, 5, 7.5, 10]);
  });

  it("does not fetch a link, and a link without a duration or outline fails closed", () => {
    const result = planFormatRemake(base());
    expect(result).not.toBeInstanceOf(Promise);
    expect(result.ok).toBe(true);
    const missing = planFormatRemake(base({ durationSeconds: undefined, outline: undefined }));
    expect(missing.ok).toBe(false);
  });

  it("reads a stored song analysis row without inventing sections", () => {
    const stored = readStoredAnalysis({
      bpm: 122,
      duration_seconds: 8,
      sections_json: [{ name: "intro", start: 0, end: 8 }, { name: 4 }],
      beat_map_json: [{ t: 0.5 }, { t: "nope" }, { t: 1 }],
    });
    expect(stored.bpm).toBe(122);
    expect(stored.durationSeconds).toBe(8);
    expect(stored.sections).toEqual([{ name: "intro", start: 0, end: 8 }]);
    expect(stored.beatTimes).toEqual([0.5, 1]);
  });
});

describe("shot list conversion into the #569 shape", () => {
  it("produces an avt.shot_list that parseShotList and planShotListApply accept", () => {
    const plan = planned({
      outline: "0-2 hook\n2-4 build\n4-6 turn\n6-8 ending",
    });
    const parsed = parseShotList(plan.shotList);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.slots.map((slot) => slot.slot)).toEqual(["fr01-hook", "fr02-build", "fr03-turn", "fr04-ending"]);
    expect(parsed.value.slots.map((slot) => [slot.in_frame, slot.out_frame, slot.length_frames])).toEqual([
      [0, 48, 48],
      [48, 96, 48],
      [96, 144, 48],
      [144, 192, 48],
    ]);
    const apply = planShotListApply(plan.apply);
    expect(apply.ok).toBe(true);
    if (!apply.ok) return;
    expect(apply.value.make_active).toBe(false);
    expect(apply.value.variation_name).toBe("Format Remake");
    expect(apply.value.document?.slots).toHaveLength(4);
    expect(plan.map.beats[1].climb).toBe("1–3");
    expect(plan.map.beats[1].line).toContain("Climbing number 1–3");
    expect(plan.map.beats[1].line).toContain("what if the block went quiet");
  });
});

describe("default to his own footage", () => {
  it("leaves every beat on fendi_performance when no Scenario toggle is set", () => {
    const plan = planned();
    const parsed = parseShotList(plan.shotList);
    if (!parsed.ok) throw new Error(parsed.error);
    for (const slot of parsed.value.slots) {
      expect(slot.subject).toBe("fendi_performance");
      expect(slot.rules).toEqual(["OWN_FOOTAGE"]);
      expect(slot.source).toBe("own_performance");
      expect(slot.wardrobe_swap).toBe(false);
    }
    for (const beat of plan.map.beats) {
      expect(beat.source).toBe("own_performance");
      expect(beat.scenario).toEqual({ image: false, clip: false, sound: false });
    }
    expect(plan.estimate.totalCu).toBe(0);
  });

  it("keeps his footage when only image or sound is opted in, and a clip is a cutaway with no likeness", () => {
    const plan = planned({
      scenario: {
        hook: { image: true },
        build: { sound: true },
        turn: { clip: true },
      },
    });
    const parsed = parseShotList(plan.shotList);
    if (!parsed.ok) throw new Error(parsed.error);
    const bySlot = Object.fromEntries(parsed.value.slots.map((slot) => [slot.slot, slot]));
    expect(bySlot["fr01-hook"].subject).toBe("fendi_performance");
    expect(bySlot["fr01-hook"].source).toBe("own_performance+scenario_image");
    expect(bySlot["fr01-hook"].rules).toEqual(["OWN_FOOTAGE", "SCENARIO_IMAGE"]);
    expect(bySlot["fr02-build"].subject).toBe("fendi_performance");
    expect(bySlot["fr02-build"].rules).toContain("SCENARIO_SOUND");
    expect(bySlot["fr03-turn"].subject).toBe("no_fendi");
    expect(bySlot["fr03-turn"].rules).toEqual(["SCENARIO_CLIP", "NO_LIKENESS"]);
    expect(bySlot["fr04-ending"].subject).toBe("fendi_performance");
    expect(bySlot["fr04-ending"].rules).toEqual(["OWN_FOOTAGE"]);
    expect(plan.map.beats[2].source).toBe("scenario_clip");
    expect(plan.map.beats[2].line).toContain("No generated likeness");
  });

  it("treats a missing flag as off", () => {
    const plan = planned({ scenario: { hook: { image: true } } });
    expect(plan.map.beats[0].scenario).toEqual({ image: true, clip: false, sound: false });
    expect(plan.map.beats[1].scenario).toEqual({ image: false, clip: false, sound: false });
  });
});

describe("CU estimate math", () => {
  it("matches the published clip table, the Flux still, and Seed Audio", () => {
    expect(estimateClipCu(10, "draft_480p")).toBe(206);
    expect(estimateClipCu(10, "p720")).toBe(464);
    expect(estimateClipCu(10, "p1080")).toBe(1138);
    expect(estimateClipCu(2, "draft_480p")).toBe(42);
    expect(estimateSoundCu(10)).toBe(7);
    expect(estimateSoundCu(30)).toBe(19);
    expect(estimateSoundCu(120)).toBe(75);
    expect(estimateSoundCu(0.1)).toBe(1);
    expect(estimateSoundCu(200)).toBe(75);
  });

  it("sums only the opted-in beats and reports them against the 1,500 CU Starter allowance", () => {
    const plan = planned({
      scenario: {
        hook: { clip: true },
        build: { image: true },
        ending: { sound: true },
      },
      spentCu: 100,
    });
    // Equal quarters of 8s: each beat is 2s. Clip 42, image 5, sound ceil(1.25) = 2.
    expect(plan.estimate.lines.map((line) => line.totalCu)).toEqual([42, 5, 0, 2]);
    expect(plan.estimate.totalCu).toBe(49);
    expect(plan.estimate.allowanceCu).toBe(1500);
    expect(plan.estimate.remainingCu).toBe(1500 - 100 - 49);
    expect(plan.estimate.overAllowance).toBe(false);
    expect(plan.estimate.provenance.allowance).toContain("1,500");
  });

  it("flags an estimate that would pass the monthly allowance", () => {
    const plan = planned({
      durationSeconds: 40,
      clipTier: "p1080",
      scenario: { hook: { clip: true }, build: { clip: true }, turn: { clip: true }, ending: { clip: true } },
    });
    expect(plan.estimate.totalCu).toBeGreaterThan(1500);
    expect(plan.estimate.overAllowance).toBe(true);
    expect(plan.estimate.remainingCu).toBe(null);
  });
});

describe("no Scenario spend without confirm", () => {
  it("does not call a spender when every beat is his own footage, even if confirm is set", () => {
    const plan = planned();
    let calls = 0;
    const result = commitScenarioSpend(plan, { confirmed: true, totalCu: 0 }, () => {
      calls += 1;
    });
    expect(result.called).toBe(false);
    expect(result.ok).toBe(true);
    expect(calls).toBe(0);
  });

  it("does not call a spender when confirm is missing, false, or for a different total", () => {
    const plan = planned({ scenario: { hook: { clip: true } } });
    expect(plan.estimate.totalCu).toBe(42);
    let calls = 0;
    const caller = () => {
      calls += 1;
    };
    expect(commitScenarioSpend(plan, null, caller).called).toBe(false);
    expect(commitScenarioSpend(plan, undefined, caller).called).toBe(false);
    expect(commitScenarioSpend(plan, { confirmed: true, totalCu: 41 }, caller).called).toBe(false);
    expect(calls).toBe(0);
    const wrong = commitScenarioSpend(plan, { confirmed: true, totalCu: 0 }, caller);
    expect(wrong.ok).toBe(false);
    expect(wrong.called).toBe(false);
    expect(calls).toBe(0);
  });

  it("calls a spender only after the total matches, and the screen's path (no caller) still sends nothing", () => {
    const plan = planned({ scenario: { hook: { image: true, clip: true, sound: true } } });
    const seen: unknown[] = [];
    const committed = commitScenarioSpend(plan, { confirmed: true, totalCu: plan.estimate.totalCu }, (request) => {
      seen.push(request);
    });
    expect(committed.called).toBe(true);
    expect(seen).toHaveLength(1);
    expect(committed.request?.totalCu).toBe(plan.estimate.totalCu);
    const unwired = commitScenarioSpend(plan, { confirmed: true, totalCu: plan.estimate.totalCu });
    expect(unwired.called).toBe(false);
    expect(unwired.ok).toBe(true);
    expect(unwired.reason).toContain("nothing was sent");
    expect(seen).toHaveLength(1);
  });
});
