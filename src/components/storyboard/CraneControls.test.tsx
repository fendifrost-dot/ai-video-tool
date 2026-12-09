import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BlenderJobPanel } from "./BlenderJobPanel";

vi.mock("@/lib/supabase", () => {
  const shot = { crane_json: null as unknown };
  return {
    supabase: {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { crane_json: shot.crane_json, id: "s1", shot_number: 1 }, error: null }),
          }),
        }),
        update: (values: { crane_json: unknown }) => {
          shot.crane_json = values.crane_json;
          return { eq: async () => ({ error: null }) };
        },
      }),
      rpc: async () => ({ data: "job-1", error: null }),
    },
  };
});

describe("crane controls", () => {
  it("starts blank, allows a close-up, and does not offer a verified reset", async () => {
    render(<BlenderJobPanel projectId="p1" shotId="s1" shotType="performance" />);
    fireEvent.change(screen.getByTestId("blender-job-method"), { target: { value: "meditate-crane" } });
    expect(await screen.findByTestId("crane-controls")).toBeTruthy();
    expect((screen.getByTestId("crane-push") as HTMLInputElement).value).toBe("");
    expect(screen.getByTestId("crane-close-up-note").textContent).toMatch(/soft close-up/);
    expect(document.body.textContent).not.toMatch(/Reset to Verified|proven range/i);
    fireEvent.click(screen.getByTestId("crane-close-up"));
    await waitFor(() => expect((screen.getByTestId("crane-push") as HTMLInputElement).value).toBe("2.4"));
    expect((screen.getByTestId("crane-zoom-end") as HTMLInputElement).value).toBe("3");
    fireEvent.change(screen.getByTestId("crane-push"), { target: { value: "6" } });
    expect((screen.getByTestId("crane-push") as HTMLInputElement).value).toBe("6");
  });
});
