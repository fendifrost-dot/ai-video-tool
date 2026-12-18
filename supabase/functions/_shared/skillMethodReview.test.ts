import { describe, expect, it } from "vitest";
import { methodDiff, planSkillApprove, planSkillAudit } from "./skillMethodReview.ts";

const evidence = { render_ids: ["cccccccc-cccc-4ccc-8ccc-cccccccccccc"], job_ids: [], asset_ids: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"] };

describe("method audit", () => {
  it("compares method settings and leaves creative keys alone", () => {
    const diff = methodDiff({ tool: "ffmpeg" }, [
      { settings: { tool: "ffmpeg", scale: "1.2", plan: { encodes: "1" } } },
    ]);
    expect(diff.matched.map((row) => row.item)).toEqual(["tool"]);
    expect(diff.differed).toEqual([]);
    expect(diff.missing).toEqual([]);
    const nested = methodDiff({ encodes: "1" }, [{ settings: { plan: { encodes: "1" } } }]);
    expect(nested.matched[0]).toMatchObject({ item: "encodes", recorded: "1" });
    const wrong = methodDiff({ tool: "blender" }, [{ settings: { tool: "ffmpeg" } }]);
    expect(wrong.differed[0]).toMatchObject({ item: "tool", draft: "blender", recorded: "ffmpeg" });
    expect(methodDiff({ tool: "ffmpeg" }, [{ settings: {} }]).missing[0].item).toBe("tool");
    const maskIn = { mask_in_id: "x", mask_in: { match: true, finish: { matte_floor: 0.15, wrap: 0 } } };
    const fromMaskIn = methodDiff({ match: "true", matte_floor: "0.15", wrap: "0" }, [{ settings: maskIn }]);
    expect(fromMaskIn.matched.map((row) => row.item)).toEqual(["match", "matte_floor", "wrap"]);
    expect(fromMaskIn.missing).toEqual([]);
    expect(methodDiff({ wrap: "0.15" }, [{ settings: maskIn }]).differed[0]).toMatchObject({ item: "wrap", recorded: "0" });
  });

  it("refuses the author's audit and a pass that contradicts the jobs", () => {
    const base = {
      authorId: "author",
      auditorId: "author",
      result: "pass" as const,
      summary: "The steps match the recorded job.",
      matched: [{ item: "tool" }],
      differed: [],
      missing: [],
      computed: methodDiff({ tool: "ffmpeg" }, [{ settings: { tool: "ffmpeg" } }]),
      evidenceReady: evidence.render_ids.length > 0,
    };
    expect(planSkillAudit(base).ok).toBe(false);
    if (!planSkillAudit(base).ok) expect(planSkillAudit(base).error).toMatch(/cannot audit it/);
    const differ = planSkillAudit({
      ...base,
      auditorId: "auditor",
      computed: methodDiff({ tool: "blender" }, [{ settings: { tool: "ffmpeg" } }]),
    });
    expect(differ.ok).toBe(false);
    if (!differ.ok) expect(differ.error).toMatch(/recorded job settings differ/);
    const pass = planSkillAudit({ ...base, auditorId: "auditor" });
    expect(pass.ok).toBe(true);
    if (pass.ok) expect(pass.value.status).toBe("audited");
  });

  it("lets Fendi approve, refuses the author, and lets a designated auditor approve", () => {
    const base = {
      authorId: "author",
      approverId: "fendi",
      agent: false,
      designated: false,
      fendiWords: null,
      instructedAt: null,
      auditPass: true,
      sameVersion: true,
      already: false,
      approverLabel: "Fendi",
    };
    const fendi = planSkillApprove(base);
    expect(fendi.ok).toBe(true);
    if (fendi.ok) expect(fendi.value.display).toMatch(/Fendi in the app/);
    expect(planSkillApprove({ ...base, approverId: "author", agent: true, designated: true, fendiWords: "yes", instructedAt: "2026-12-10T12:00:00Z" }).ok).toBe(false);
    const quiet = planSkillApprove({ ...base, approverId: "approver", agent: true, designated: true, approverLabel: "ChatGPT" });
    expect(quiet.ok).toBe(false);
    if (!quiet.ok) expect(quiet.error).toMatch(/exact words/);
    const quoted = planSkillApprove({
      ...base,
      approverId: "approver",
      agent: true,
      designated: true,
      fendiWords: "Publish it.",
      instructedAt: "2026-12-10T12:00:00Z",
      approverLabel: "ChatGPT",
    });
    expect(quoted.ok).toBe(true);
    if (quoted.ok) expect(quoted.value.display).toMatch(/Publish it/);
    const auditorApprove = planSkillApprove({
      ...base,
      approverId: "auditor",
      agent: true,
      designated: true,
      fendiWords: "Publish it.",
      instructedAt: "2026-12-10T12:00:00Z",
      approverLabel: "Grok",
    });
    expect(auditorApprove.ok).toBe(true);
    expect(planSkillApprove({ ...base, approverId: "auditor", agent: true, designated: false, fendiWords: "Publish it.", instructedAt: "2026-12-10T12:00:00Z" }).ok).toBe(false);
    expect(planSkillApprove({ ...base, auditPass: false }).ok).toBe(false);
    expect(planSkillApprove({ ...base, sameVersion: false }).ok).toBe(false);
  });
});
