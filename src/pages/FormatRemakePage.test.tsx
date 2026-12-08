import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import FormatRemakePage from "./FormatRemakePage";

vi.mock("@/lib/queries/songAnalyses", () => ({
  useSongAnalysis: () => ({ data: null, isLoading: false, error: null }),
}));

const PROJECT = "00000000-0000-4000-8000-000000000001";

describe("Format Remake screen", () => {
  it("shows the mode, defaults every beat to his footage at 0 CU, and sends nothing on confirm", () => {
    render(<FormatRemakePage projectId={PROJECT} />);
    expect(screen.getByRole("heading", { name: "Format Remake" })).toBeTruthy();
    expect(screen.getByTestId("format-remake-waiting")).toBeTruthy();

    fireEvent.change(screen.getByTestId("format-remake-link"), { target: { value: "https://example.com/reel" } });
    fireEvent.change(screen.getByTestId("format-remake-idea"), { target: { value: "what if the block went quiet" } });
    fireEvent.change(screen.getByTestId("format-remake-duration"), { target: { value: "8" } });

    expect(screen.getByTestId("format-remake-path").textContent).toContain("equal quarters");
    expect(screen.getByTestId("format-remake-source-hook").textContent).toContain("His own performance");
    expect(screen.getByTestId("format-remake-source-ending").textContent).toContain("His own performance");
    expect(screen.getByTestId("format-remake-total-cu").textContent).toContain("0 CU");
    expect(screen.getByTestId("format-remake-no-spend")).toBeTruthy();
    expect(screen.queryByTestId("format-remake-confirm")).toBeNull();

    fireEvent.click(screen.getByTestId("format-remake-clip-hook"));
    expect(screen.getByTestId("format-remake-cu-hook").textContent).toContain("42");
    expect(screen.getByTestId("format-remake-source-hook").textContent).toContain("Cutaway");
    const confirm = screen.getByTestId("format-remake-confirm") as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(confirm);
    expect(screen.queryByTestId("format-remake-commit")).toBeNull();

    fireEvent.click(screen.getByTestId("format-remake-confirm-check"));
    fireEvent.click(screen.getByTestId("format-remake-confirm"));
    expect(screen.getByTestId("format-remake-commit").textContent).toContain("nothing was sent");
  });
});
