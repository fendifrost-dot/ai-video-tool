import { describe, expect, it } from "vitest";
import { parseProjectRules, parseStandingRules, STANDING_RULE_LIMITS } from "./assetFormats.ts";

const PROJECT = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const base = {
  format: "avt.project_rules",
  format_version: 1,
  project_id: PROJECT,
  face: "real_pixels_only",
  mouth: "no_alteration",
  likeness: "no_generated_likeness",
  preview: { width: 1080, height: 1920, sar: "1:1" },
  locked_looks: [],
  plates: [],
  allowed_black_windows: [],
};
const lip = {
  id: "lip-sync",
  title: "Lip sync: the rule names the tool that failed",
  rule: "The lip-sync tool that failed stays out. Other routes are judged by him on a draft.",
  out: ["lipsync-shot (fal-ai/sync-lipsync/v2)"],
  in_use: ["Scenario lip sync", "Face put-back on a generated performance shot"],
  his_words: "My lip rule should be specifically to lip sync tool that doesn't work not a vague rule.",
  said_on: "2026-12-10",
  page: "docs/rules/LIP_SYNC.md",
};

describe("project rules: the mouth and likeness wording", () => {
  it("still reads a document in the first wording, with no standing rules", () => {
    const parsed = parseProjectRules(base);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.mouth).toBe("no_alteration");
    expect(parsed.value.likeness).toBe("no_generated_likeness");
    expect("standing_rules" in parsed.value).toBe(false);
  });

  it("keeps the scoped wording a document asks for, it does not rewrite it to the first wording", () => {
    const parsed = parseProjectRules({ ...base, mouth: "failed_lip_sync_tool_out", likeness: "his_sources_judged_by_him" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.mouth).toBe("failed_lip_sync_tool_out");
    expect(parsed.value.likeness).toBe("his_sources_judged_by_him");
  });

  it("refuses a mouth or likeness word it does not know, and names the ones it does", () => {
    const mouth = parseProjectRules({ ...base, mouth: "anything_goes" });
    expect(mouth.ok).toBe(false);
    if (!mouth.ok) expect(mouth.error).toMatch(/no_alteration, failed_lip_sync_tool_out/);
    const likeness = parseProjectRules({ ...base, likeness: "generated" });
    expect(likeness.ok).toBe(false);
    if (!likeness.ok) expect(likeness.error).toMatch(/his_sources_judged_by_him/);
  });

  it("still refuses a face that is not his real pixels", () => {
    expect(parseProjectRules({ ...base, face: "generated" }).ok).toBe(false);
  });
});

describe("project rules: standing rules", () => {
  it("carries a rule through whole: what is out, what is in use, his words, the day and the page", () => {
    const parsed = parseProjectRules({ ...base, mouth: "failed_lip_sync_tool_out", standing_rules: [lip] });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.standing_rules).toEqual([lip]);
  });

  it("drops keys it does not know from a rule", () => {
    const parsed = parseStandingRules([{ ...lip, approved_by: "an agent" }]);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(Object.keys(parsed.value[0]).sort()).toEqual(Object.keys(lip).sort());
  });

  it.each([
    ["no id", { ...lip, id: undefined }, /needs an id/],
    ["an id with a space", { ...lip, id: "Lip Sync" }, /needs an id/],
    ["no title", { ...lip, title: "" }, /lip-sync needs a title/],
    ["no rule", { ...lip, rule: "   " }, /needs the rule/],
    ["out that is not a list", { ...lip, out: "lipsync-shot" }, /out must be a list/],
    ["an empty line in in_use", { ...lip, in_use: [""] }, /in_use must be a list/],
    ["no words of his", { ...lip, his_words: undefined }, /needs his words/],
    ["a day that is not a day", { ...lip, said_on: "10 Dec" }, /said_on/],
    ["a month that does not exist", { ...lip, said_on: "2026-13-40" }, /said_on/],
    ["a day that does not exist", { ...lip, said_on: "2026-02-30" }, /said_on/],
    ["the same line twice in out", { ...lip, out: ["lipsync-shot", "lipsync-shot"] }, /none repeated/],
    ["a page outside docs", { ...lip, page: "https://example.com/x.md" }, /page must be/],
    ["a page that climbs out", { ...lip, page: "docs/../secrets.md" }, /page must be/],
  ])("fails the whole save on a rule with %s", (_name, rule, message) => {
    const parsed = parseProjectRules({ ...base, standing_rules: [rule] });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(message);
  });

  it("refuses the same rule twice and more rules than the limit", () => {
    const twice = parseStandingRules([lip, lip]);
    expect(twice.ok).toBe(false);
    if (!twice.ok) expect(twice.error).toMatch(/listed twice/);
    const many = Array.from({ length: STANDING_RULE_LIMITS.rules + 1 }, (_, i) => ({ ...lip, id: `rule-${i}` }));
    expect(parseStandingRules(many).ok).toBe(false);
    expect(parseStandingRules(many.slice(1)).ok).toBe(true);
  });

  it("reads a page of null as no page", () => {
    const parsed = parseStandingRules([{ ...lip, page: null }]);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect("page" in parsed.value[0]).toBe(false);
  });

  it("refuses standing_rules that is not a list", () => {
    expect(parseProjectRules({ ...base, standing_rules: { lip } }).ok).toBe(false);
  });
});
