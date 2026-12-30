import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, vi, expect, beforeEach } from "vitest";
import { Workspace } from "./ShotMatchPage";
import type { MatchSource } from "@/lib/shotMatch/sources";
import { COLOR_PRESETS } from "@/lib/shotMatch/engine";
import { createGroup, type MatchDocument } from "@/lib/shotMatch/groups";

const ports = vi.hoisted(() => ({
  read: vi.fn(),
  file: vi.fn(),
  render: vi.fn(),
  analyze: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/components/AppShell", () => ({ PageHeader: () => null }));
vi.mock("@tanstack/react-router", () => ({
  useBlocker: vi.fn(),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/lib/shotMatch/sources", () => ({
  useFileMatch: () => ({ mutateAsync: ports.file }),
  fetchMatchSource: ports.read,
}));
vi.mock("@/lib/shotMatch/video", () => ({ renderClip: ports.render, analyzeClip: ports.analyze }));
vi.mock("@/lib/queries/shotMatch", () => ({ saveLooks: ports.save }));
vi.mock("@/lib/queries/variations", () => ({
  variationsKeys: { forProject: (id: string) => ["variations", id] },
}));

const targets = Array.from(
  { length: 17 },
  (_, i) =>
    ({
      id: "c" + i,
      assetId: "a" + i,
      label: "Clip " + (i + 1),
      projectId: "p",
      name: "Clip " + i,
      userId: "u",
      shotId: null,
      shotNumber: null,
      performance: false,
      duration: 3,
      bucket: "project-clips" as const,
      path: "u/p/video" + i + ".mp4",
      eligible: true,
    }) satisfies MatchSource,
);
function open(initial: MatchDocument | null = null) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <Workspace
        projectId="p"
        variationId="v"
        initial={initial}
        targets={targets}
        references={targets}
      />
    </QueryClientProvider>,
  );
}
function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}
function select(from: number, to: number) {
  for (let i = from; i <= to; i++) fireEvent.click(screen.getByLabelText("Assign Clip " + i));
}

beforeEach(() => {
  vi.clearAllMocks();
  ports.read.mockResolvedValue(new Blob(["mock"]));
  ports.analyze.mockResolvedValue({
    width: 1280,
    height: 720,
    duration: 3,
    profile: { ...COLOR_PRESETS.Neutral, samples: 9 },
  });
  ports.render.mockResolvedValue(new Blob(["matched"]));
  ports.file.mockResolvedValue({ id: "output" });
  ports.save.mockImplementation(async (_p, _v, _rev, groups) => ({
    groups,
    revision: crypto.randomUUID(),
    version: 1,
  }));
});

describe("Color & grain", () => {
  it("saves, reopens and renders 2, 10 and 5 approved clips once each with independent looks", async () => {
    const view = open();
    select(1, 2);
    fireEvent.change(screen.getByLabelText("Color target"), { target: { value: "clip:a1" } });
    click("Use for both");
    fireEvent.change(screen.getByLabelText("Warmth"), { target: { value: "7" } });
    click("New group");
    select(3, 12);
    fireEvent.change(screen.getByLabelText("Grain target"), { target: { value: "keep" } });
    click("New group");
    click("Unassigned");
    fireEvent.change(screen.getByLabelText("Color target"), { target: { value: "keep" } });
    expect(screen.getByText("17 of 17 approved clips assigned")).toBeInTheDocument();
    click("Save groups");
    await screen.findByText("Saved");
    const saved = await ports.save.mock.results[0].value;
    expect(saved.groups.map((g: { members: string[] }) => g.members.length)).toEqual([2, 10, 5]);
    expect(ports.file).not.toHaveBeenCalled();
    view.unmount();
    open(saved);
    click("Render all groups (17)");
    await screen.findByText("17 saved for review.");
    expect(ports.save).toHaveBeenCalledTimes(1);
    expect(ports.file).toHaveBeenCalledTimes(17);
    const files = ports.file.mock.calls.map(([f]) => f);
    expect(new Set(files.map((f) => f.source.id)).size).toBe(17);
    expect(files[1].recipe).toMatchObject({
      color: "clip:a1",
      grain: "clip:a1",
      trims: { temperature: 7 },
      variationId: "v",
      before: { samples: 9 },
      after: { samples: 9 },
    });
    expect(files[2].recipe.grain).toBe("keep");
    expect(files[12].recipe.color).toBe("keep");
    expect(ports.analyze.mock.calls.length).toBeGreaterThanOrEqual(34);
  });

  it("never writes media when retrying failed measurements and renders only the requested group", async () => {
    const first = createGroup(1);
    first.members = ["c0", "c1"];
    const other = createGroup(2);
    other.members = ["c5"];
    ports.read.mockRejectedValueOnce(new Error("decode error"));
    open({ version: 1, revision: crypto.randomUUID(), groups: [first, other] });
    click("Measure group");
    await screen.findByText("decode error");
    click("Retry measurements (1)");
    await waitFor(() => expect(screen.queryByText("decode error")).not.toBeInTheDocument());
    expect(ports.file).not.toHaveBeenCalled();
    expect(ports.render).not.toHaveBeenCalled();
    click("Render group (2)");
    await screen.findByText("2 saved for review.");
    expect(ports.file.mock.calls.map(([f]) => f.source.id)).toEqual(["c0", "c1"]);
  });

  it("continues after a failed clip and retries only that render", async () => {
    const g = createGroup(1);
    g.members = ["c0", "c1", "c2", "no-longer-approved"];
    ports.file.mockRejectedValueOnce(new Error("upload failed"));
    open({ version: 1, revision: crypto.randomUUID(), groups: [g] });
    click("Render all groups (3)");
    await screen.findByText("upload failed");
    click("Retry renders (1)");
    await screen.findByText("1 saved for review.");
    expect(ports.file.mock.calls.map(([f]) => f.source.id)).toEqual(["c0", "c1", "c2", "c0"]);
  });
});
