import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BlenderJobPanel } from "./BlenderJobPanel";

const db = vi.hoisted(() => ({
  job: null as Record<string, unknown> | null,
  filters: [] as string[],
}));

vi.mock("@/lib/storage", () => ({
  signedUrl: async (bucket: string, path: string) => `signed:${bucket}/${path}`,
}));

vi.mock("@/lib/supabase", () => {
  // Every builder method answers the same chain; awaiting it, or maybeSingle(), gives the table's rows.
  const chain = (table: string) => {
    const result = () => {
      if (table === "edit_renders") return { data: db.job, error: null };
      if (table === "shots")
        return { data: { crane_json: null, id: "s1", shot_number: 1 }, error: null };
      return { data: [], error: null };
    };
    const self: Record<string, unknown> = {
      select: () => self,
      order: () => self,
      limit: () => self,
      eq: (column: string, value: unknown) => {
        if (table === "edit_renders") db.filters.push(`${column}=${String(value)}`);
        return self;
      },
      maybeSingle: async () => result(),
      update: () => ({ eq: async () => ({ error: null }) }),
      then: (resolve: (v: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve),
    };
    return self;
  };
  return {
    supabase: {
      from: (table: string) => chain(table),
      rpc: async () => ({ data: "job-1", error: null }),
    },
  };
});

function open() {
  render(<BlenderJobPanel projectId="p1" shotId="s1" shotType="performance" />);
  fireEvent.change(screen.getByTestId("blender-job-method"), {
    target: { value: "meditate-crane" },
  });
}

describe("crane box: this shot's last job", () => {
  beforeEach(() => {
    db.job = null;
    db.filters = [];
  });

  it("shows a finished full render when the shot is opened, however long ago it finished", async () => {
    db.job = {
      id: "388dbfb6-aae9-4ae2-8998-77652f61b0ca",
      status: "complete",
      output_bucket: "project-exports",
      output_path: "u/p/renders/388dbfb6.mp4",
      error: null,
      settings: { shot_id: "s1", method_id: "meditate-crane", preflight: { preview: false } },
    };
    open();
    expect(await screen.findByTestId("crane-clip")).toBeTruthy();
    expect(screen.getByTestId("crane-note").textContent).toMatch(
      /last crane job, 388dbfb6\. Full render is ready/,
    );
    // asked for this project's crane jobs on this shot, and nothing wider
    expect(db.filters).toEqual(
      expect.arrayContaining([
        "project_id=p1",
        "job_kind=blender",
        "settings->>shot_id=s1",
        "settings->>method_id=meditate-crane",
      ]),
    );
  });

  it("says a job is still rendering instead of showing nothing", async () => {
    db.job = {
      id: "job-9",
      status: "rendering",
      output_bucket: null,
      output_path: null,
      error: null,
      settings: { preflight: { preview: false } },
    };
    open();
    expect((await screen.findByTestId("crane-note")).textContent).toMatch(
      /Full render is still rendering on the Studio\. Job job-9/,
    );
    expect(screen.queryByTestId("crane-clip")).toBeNull();
  });

  it("shows no clip and no note when the shot has never had a crane job", async () => {
    open();
    expect(await screen.findByTestId("crane-controls")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId("crane-clip")).toBeNull();
    expect(screen.queryByTestId("crane-note")).toBeNull();
  });
});
