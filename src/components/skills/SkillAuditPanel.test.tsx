import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SkillAuditPanel } from "./SkillAuditPanel";
import { buildSkillAuditViews, skillStatusLabel } from "@/lib/skills/skillAuditView";

const skill = { id: "skill-1", slug: "transitions", name: "Transitions" };

describe("skill audit panel", () => {
  it("names legacy skills and shows evidence, the diff, and an approve button", () => {
    expect(skillStatusLabel({ status: "published", published_before_audit: true })).toBe("Published before audits");
    const views = buildSkillAuditViews({
      skills: [skill],
      versions: [
        {
          id: "legacy-1",
          skill_id: skill.id,
          version_number: 1,
          status: "published",
          published_before_audit: true,
          instructions: "Old method.",
          evidence: {},
        },
        {
          id: "draft-1",
          skill_id: skill.id,
          version_number: 2,
          status: "audited",
          instructions: "Use ffmpeg once.",
          evidence: { render_ids: ["render-1"], asset_ids: ["asset-1"] },
          method_settings: { tool: "ffmpeg" },
          free_settings: ["scale"],
        },
      ],
      audits: [
        {
          skill_version_id: "draft-1",
          result: "pass",
          summary: "The steps match the recorded job.",
          matched: [{ item: "tool", detail: "ffmpeg" }],
          differed: [],
          missing: [],
          created_at: "2026-12-10T12:00:00Z",
        },
      ],
    });
    const approve = vi.fn();
    render(<SkillAuditPanel views={views} projectId="project-1" onApprove={approve} />);
    const legacy = screen.getByTestId("skill-legacy-1");
    expect(legacy.textContent).toContain("Published before audits");
    expect(legacy.textContent).toContain("No evidence yet");
    const draft = screen.getByTestId("skill-draft-1");
    expect(draft.textContent).toContain("Audited");
    expect(draft.textContent).toContain("render-1");
    expect(draft.textContent).toContain("asset-1");
    expect(draft.textContent).toContain("The steps match the recorded job.");
    expect(draft.textContent).toContain("Matched: tool");
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(approve).toHaveBeenCalledWith("draft-1");
  });
});
