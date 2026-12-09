import { describe, expect, it } from "vitest";
import { approvalBlock, gateJob, missingChecks, type SkillPin } from "./skillGate.ts";
import { planOverrideApprove } from "./skillApproval.ts";

const VERSION = "23178de9-b408-48ce-a07d-b41cdab02f42";
const OTHER = "22222222-2222-4222-8222-222222222222";
const PIN: SkillPin = {
  slug: "crane-and-lens",
  skill_version_id: VERSION,
  schema: {
    method: "crane-and-lens",
    locked: { tool: "blender" },
    free: ["rise", "push", "side", "tilt", "pan", "zoom", "lock_on", "framing"],
    required_checks: [],
  },
};

describe("a pinned skill", () => {
  it("refuses a job that leaves the pinned skill and names the skill and version", () => {
    const refused = gateJob({
      task: "crane-and-lens",
      skillVersionId: OTHER,
      settings: { tool: "seedance", rise: 4 },
      pins: [PIN],
      approvedOverride: false,
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.error).toContain("crane-and-lens");
      expect(refused.error).toContain(VERSION);
      expect(refused.error).toContain(OTHER);
    }
  });

  it("lets a free crane number through and refuses a locked tool", () => {
    const open = gateJob({
      task: "crane-and-lens",
      skillVersionId: null,
      settings: { tool: "blender", rise: 9, lock_on: false },
      pins: [PIN],
      approvedOverride: false,
    });
    expect(open.ok).toBe(true);
    if (open.ok) expect(open.settings.rise).toBe(9);
    const locked = gateJob({
      task: "crane-and-lens",
      skillVersionId: null,
      settings: { tool: "seedance" },
      pins: [PIN],
      approvedOverride: false,
    });
    expect(locked.ok).toBe(false);
    if (!locked.ok) expect(locked.error).toContain("Locked setting tool is blender");
  });

  it("allows a deviation only after that request was approved", () => {
    const refused = gateJob({
      task: "crane-and-lens",
      skillVersionId: OTHER,
      settings: { skill_override: true, tool: "seedance" },
      pins: [PIN],
      approvedOverride: false,
    });
    expect(refused.ok).toBe(false);
    const allowed = gateJob({
      task: "crane-and-lens",
      skillVersionId: OTHER,
      settings: { tool: "seedance" },
      pins: [PIN],
      approvedOverride: true,
    });
    expect(allowed.ok).toBe(true);
  });
});

describe("approval", () => {
  const requester = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const fendi = "3ca10935-8c3d-4479-9a0c-8bfe8050840c";
  const manager = "82a40690-4c5c-4c14-8b75-a17d688ac632";

  it("refuses the requester approving their own deviation", () => {
    const result = planOverrideApprove({
      requesterId: requester,
      actor: { kind: "agent", id: requester, label: "Claude" },
      designatedApproverIds: [requester],
      fendiWords: "use a different tool on this shot",
      instructedAt: "2026-12-09T15:38:00Z",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/cannot approve/);
  });

  it("refuses an agent who is not on Fendi's approver list", () => {
    const result = planOverrideApprove({
      requesterId: requester,
      actor: { kind: "agent", id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", label: "Claude" },
      designatedApproverIds: [manager],
      fendiWords: "yes",
      instructedAt: "2026-12-09T15:38:00Z",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/not a designated approver/);
  });

  it("refuses a designated approver who does not include Fendi's words", () => {
    const result = planOverrideApprove({
      requesterId: requester,
      actor: { kind: "agent", id: manager, label: "AVT Execution Manager" },
      designatedApproverIds: [manager],
      fendiWords: "  ",
      instructedAt: "2026-12-09T15:38:00Z",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/exact words/);
  });

  it("lets Fendi approve in the app, and shows an agent approval in his words", () => {
    const ui = planOverrideApprove({
      requesterId: requester,
      actor: { kind: "user", id: fendi },
      designatedApproverIds: [],
      fendiWords: null,
      instructedAt: null,
    });
    expect(ui.ok).toBe(true);
    if (ui.ok) expect(ui.display).toBe("Approved by Fendi in the app.");
    const agent = planOverrideApprove({
      requesterId: requester,
      actor: { kind: "agent", id: manager, label: "AVT Execution Manager" },
      designatedApproverIds: [manager],
      fendiWords: "let this one shot use the other tool",
      instructedAt: "2026-12-09T15:38:00Z",
    });
    expect(agent.ok).toBe(true);
    if (agent.ok)
      expect(agent.display).toBe(
        'Approved by AVT Execution Manager on Fendi\'s instruction: "let this one shot use the other tool"',
      );
  });

  it("blocks approval while a required check has no pass", () => {
    const missing = missingChecks(
      ["identity", "mouth_sync", "grain_last"],
      [
        { check_key: "identity", passed: true },
        { check_key: "mouth_sync", passed: false },
      ],
    );
    expect(missing).toEqual(["mouth_sync", "grain_last"]);
    expect(
      approvalBlock({
        slug: "recipe-f-silent-broll",
        version: VERSION,
        missing,
        requesterId: requester,
        approverId: fendi,
      }),
    ).toContain("still needs a recorded pass");
    expect(
      approvalBlock({
        slug: "recipe-f-silent-broll",
        version: VERSION,
        missing: [],
        requesterId: fendi,
        approverId: fendi,
      }),
    ).toMatch(/cannot approve/);
  });
});
