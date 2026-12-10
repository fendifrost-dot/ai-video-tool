import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StandingRulesList } from "./StandingRulesList";

const lip = {
  id: "lip-sync",
  title: "Lip sync: the rule names the tool that failed",
  rule: "The lip-sync tool that failed stays out.",
  out: ["lipsync-shot (fal-ai/sync-lipsync/v2)"],
  in_use: ["Scenario lip sync", "Face put-back on a generated performance shot"],
  his_words: "My lip rule should be specifically to lip sync tool that doesn't work not a vague rule.",
  said_on: "2026-12-10",
  page: "docs/rules/LIP_SYNC.md",
};

describe("StandingRulesList", () => {
  it("shows nothing when the project has no standing rules", () => {
    const { container } = render(<StandingRulesList raw={undefined} />);
    expect(container.innerHTML).toBe("");
    const empty = render(<StandingRulesList raw={[]} />);
    expect(empty.container.innerHTML).toBe("");
  });

  it("shows a rule whole: what is out, what is in use, his words, the day and the page", () => {
    render(<StandingRulesList raw={[lip]} />);
    const item = screen.getByTestId("standing-rule");
    expect(item.getAttribute("data-rule-id")).toBe("lip-sync");
    expect(within(item).getByText(lip.title)).toBeTruthy();
    expect(within(screen.getByTestId("standing-rule-out")).getByText("lipsync-shot (fal-ai/sync-lipsync/v2)")).toBeTruthy();
    const inUse = within(screen.getByTestId("standing-rule-in-use"));
    expect(inUse.getByText("Scenario lip sync")).toBeTruthy();
    expect(inUse.getByText("Face put-back on a generated performance shot")).toBeTruthy();
    expect(screen.getByTestId("standing-rule-words").textContent).toContain(lip.his_words);
    expect(item.textContent).toContain("Said on 2026-12-10");
    expect(item.textContent).toContain("docs/rules/LIP_SYNC.md");
  });

  it("says so when the stored rules do not read, and shows none of them", () => {
    render(<StandingRulesList raw={[{ ...lip, his_words: "" }]} />);
    expect(screen.getByTestId("standing-rules-error").textContent).toMatch(/needs his words/);
    expect(screen.queryByTestId("standing-rule")).toBeNull();
  });
});
