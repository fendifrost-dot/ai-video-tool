import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MediaAsset, TakeSync } from "@/lib/storyboard/media";
import { Subject3dCard } from "./Subject3dCard";

const FRONT = "bed41367-3059-4433-b9b3-37e7799c8141";
const SIDE = "1f0c2a55-8d3e-4a0b-9c57-2f6f1f0a7e10";
const LOOSE = "7a9d5b0e-41c2-4f7d-8a11-0d3b6c9e2f44";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  subjects: [] as Record<string, unknown>[],
  jobs: [] as Record<string, unknown>[],
  assets: [] as Record<string, unknown>[],
  rpc: [] as { fn: string; args: unknown }[],
  rpcAnswer: { data: "s-new" as unknown, error: null as { message: string } | null },
  deleted: [] as string[],
  reads: 0,
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "subjects_3d") {
        return {
          select: () => ({
            eq: () => ({
              order: async () => {
                db.reads += 1;
                return { data: db.subjects, error: null };
              },
            }),
          }),
          delete: () => ({
            eq: async (_column: string, id: string) => {
              db.deleted.push(id);
              db.subjects = db.subjects.filter((s) => s.id !== id);
              return { error: null };
            },
          }),
        };
      }
      const rows = table === "edit_renders" ? () => db.jobs : () => db.assets;
      return { select: () => ({ in: async () => ({ data: rows(), error: null }) }) };
    },
    rpc: async (fn: string, args: unknown) => {
      db.rpc.push({ fn, args });
      return db.rpcAnswer;
    },
    storage: { from: () => ({ createSignedUrls: async (paths: string[]) => ({ data: paths.map((p) => ({ path: p, signedUrl: `https://signed.test/${p}` })), error: null }) }) },
  },
}));

const take = (id: string, name: string) => ({ id, name, footageRole: "performance", isVideo: true, bucket: "project-references", path: `u/p/${name}` }) as unknown as MediaAsset;
const takes = [take(FRONT, "IMG_6547.MOV"), take(SIDE, "IMG_6548.MOV"), take(LOOSE, "IMG_6549.MOV")];
const sync = (id: string) => ({ id: `sync-${id}`, performanceAssetId: id, offsetSeconds: -23.5, driftPpm: 0, status: "confirmed" }) as unknown as TakeSync;
const syncs = [sync(FRONT), sync(SIDE)];

function show(over: { takes?: MediaAsset[]; syncs?: TakeSync[] } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Subject3dCard projectId="p1" takes={over.takes ?? takes} syncs={over.syncs ?? syncs} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  db.subjects = [];
  db.jobs = [];
  db.assets = [];
  db.rpc = [];
  db.rpcAnswer = { data: "s-new", error: null };
  db.deleted = [];
  db.reads = 0;
});

describe("the 3D subject card on Setup", () => {
  it("says what it is in plain words and asks for the takes first when there are none", () => {
    show({ takes: [] });
    const card = screen.getByTestId("setup-subject-3d");
    expect(card.textContent).toMatch(/Front-view relief/);
    expect(card.textContent).not.toMatch(/3D subject/);
    expect(card.textContent).toMatch(/so a camera move near the front view sees depth in him and not a flat card\. His real pixels only\. \$0, on your Studio\./);
    // the limit is said where the tool is offered (HARD_RULES, "Full 3D means full 3D")
    expect(screen.getByTestId("setup-subject-3d-limit").textContent).toBe(
      "His front take with depth. Not a full 3D model: there is nothing of his sides or back, so the camera cannot go around him. On Meditate B1 it held to about 12° of sideways travel and his robe smeared from about 17°.",
    );
    expect(card.textContent).toMatch(/two or more takes of the same performance from different angles, each lined up to the song/);
    expect(card.textContent).not.toMatch(/mesh|proxy|\bUV\b/i);
    expect(screen.getByTestId("setup-subject-3d-empty")).toBeTruthy();
    expect(screen.queryByTestId("setup-subject-3d-build")).toBeNull();
  });

  it("offers only takes lined up to the song, and queues the build with the takes he picked", async () => {
    show();
    expect((screen.getByTestId("setup-subject-3d-name") as HTMLInputElement).value).toBe("Him");
    const build = screen.getByTestId("setup-subject-3d-build") as HTMLButtonElement;
    expect(build.disabled).toBe(true);

    // the take with no sync is listed, and cannot be picked either way
    const front = screen.getByTestId("setup-subject-3d-front") as HTMLSelectElement;
    const option = [...front.options].find((o) => o.value === LOOSE)!;
    expect(option.disabled).toBe(true);
    expect(option.textContent).toMatch(/IMG_6549\.MOV \(line it up to the song first\)/);
    const looseRow = screen.getAllByTestId("setup-subject-3d-view").find((r) => r.getAttribute("data-asset-id") === LOOSE)!;
    expect(looseRow.textContent).toMatch(/line it up to the song first/);
    expect((looseRow.querySelector("input") as HTMLInputElement).disabled).toBe(true);

    // a take that was measured and not yet confirmed can be used, and says so
    expect(looseRow.textContent).not.toMatch(/not confirmed/);

    fireEvent.change(front, { target: { value: FRONT } });
    // the front take is not also offered as another view
    expect(screen.getAllByTestId("setup-subject-3d-view").map((r) => r.getAttribute("data-asset-id"))).toEqual([SIDE, LOOSE]);
    expect(build.disabled).toBe(true);
    const sideRow = screen.getAllByTestId("setup-subject-3d-view").find((r) => r.getAttribute("data-asset-id") === SIDE)!;
    fireEvent.click(sideRow.querySelector("input")!);
    expect(build.disabled).toBe(false);

    db.subjects = [{ id: "s-new", name: "Him", status: "queued", front_asset_id: FRONT, view_asset_ids: [SIDE], build_render_id: "r1", created_at: "2026-12-09T10:00:00Z" }];
    fireEvent.click(build);
    await waitFor(() => expect(db.rpc).toHaveLength(1));
    expect(db.rpc[0]).toEqual({ fn: "queue_subject_3d_build", args: { p_project_id: "p1", p_name: "Him", p_front_asset_id: FRONT, p_view_asset_ids: [SIDE] } });
    // the new subject shows as waiting, built from the takes by name
    const row = await screen.findByTestId("setup-subject-3d-row");
    expect(row.getAttribute("data-state")).toBe("queued");
    expect(row.textContent).toMatch(/Waiting for the Studio worker…/);
    expect(row.textContent).toMatch(/Built from IMG_6547 \(front\), IMG_6548\./);
    expect(screen.queryByTestId("setup-subject-3d-error")).toBeNull();
  });

  it("lets a measured take be used before it is confirmed, and says which it is", () => {
    show({ syncs: [sync(FRONT), { ...sync(SIDE), status: "auto" } as TakeSync] });
    const sideRow = screen.getAllByTestId("setup-subject-3d-view").find((r) => r.getAttribute("data-asset-id") === SIDE)!;
    expect(sideRow.textContent).toMatch(/measured, not confirmed yet/);
    expect((sideRow.querySelector("input") as HTMLInputElement).disabled).toBe(false);
    const option = [...(screen.getByTestId("setup-subject-3d-front") as HTMLSelectElement).options].find((o) => o.value === SIDE)!;
    expect(option.disabled).toBe(false);
    expect(option.textContent).toMatch(/measured, not confirmed yet/);
  });

  it("shows the server's refusal word for word", async () => {
    db.rpcAnswer = { data: null, error: { message: "IMG_6548.MOV is measured but not confirmed. Confirm it on Setup first." } };
    show();
    fireEvent.change(screen.getByTestId("setup-subject-3d-front"), { target: { value: FRONT } });
    fireEvent.click(screen.getAllByTestId("setup-subject-3d-view")[0].querySelector("input")!);
    fireEvent.click(screen.getByTestId("setup-subject-3d-build"));
    expect((await screen.findByTestId("setup-subject-3d-error")).textContent).toBe("IMG_6548.MOV is measured but not confirmed. Confirm it on Setup first.");
  });

  it("lists the subjects with their state, and a ready one with its sheet and report", async () => {
    const report = { profileFrom: SIDE, views: [{ assetId: SIDE, role: "side", samples: 24, found: 24 }], depth: { faceM: 0.38, backM: 0.55 }, back: { seatedBackView: false }, notes: ["A note from the build."] };
    db.subjects = [
      { id: "s3", name: "Him (retry)", status: "building", front_asset_id: FRONT, view_asset_ids: [SIDE], build_render_id: "r3" },
      { id: "s2", name: "Him", status: "ready", front_asset_id: FRONT, view_asset_ids: [SIDE], build_render_id: "r2", report, report_asset_id: "a-sheet" },
      { id: "s1", name: "First try", status: "failed", front_asset_id: FRONT, view_asset_ids: [SIDE], build_render_id: "r1", error: "Failed. No side view could be read. Add a take shot from his side, then build again." },
    ] as Row[];
    db.jobs = [{ id: "r3", status: "rendering", progress: 0.42, error: null }];
    db.assets = [{ id: "a-sheet", asset_type: "reference_image", file_url: "u/p/subjects/s2/report.jpg", metadata_json: { bucket: "project-references" } }];
    show();
    const rows = await screen.findAllByTestId("setup-subject-3d-row");
    expect(rows.map((r) => [r.getAttribute("data-subject-id"), r.getAttribute("data-state")])).toEqual([
      ["s3", "building"],
      ["s2", "ready"],
      ["s1", "failed"],
    ]);
    expect(rows[0].textContent).toMatch(/The Studio is measuring him \(42%\)…/);
    expect(rows[1].textContent).toMatch(/Ready\. Depth read from IMG_6548 \(side view, 24 of 24 moments\)\./);
    expect(rows[2].textContent).toMatch(/Failed\. No side view could be read\. Add a take shot from his side, then build again\./);
    expect(rows[2].textContent).not.toMatch(/Failed\. Failed/);

    const reportLines = [...rows[1].querySelectorAll('[data-testid="setup-subject-3d-report"] li')].map((li) => li.textContent);
    expect(reportLines).toEqual(["Face about 38 cm behind his shins, back about 55 cm", "No view from behind him was given. The relief shows his front take alone, so a camera cannot go behind him", "A note from the build."]);
    const sheet = (await screen.findByTestId("setup-subject-3d-sheet")) as HTMLImageElement;
    expect(sheet.src).toBe("https://signed.test/u/p/subjects/s2/report.jpg");
    // only the ready one has a report and a sheet
    expect(screen.getAllByTestId("setup-subject-3d-report")).toHaveLength(1);
    expect(screen.getAllByTestId("setup-subject-3d-sheet")).toHaveLength(1);
  });

  it("deletes a subject only after an in-page yes", async () => {
    const confirm = vi.spyOn(window, "confirm");
    db.subjects = [{ id: "s1", name: "Him", status: "ready", front_asset_id: FRONT, view_asset_ids: [SIDE], build_render_id: "r1" }];
    show();
    fireEvent.click(await screen.findByTestId("setup-subject-3d-delete"));
    expect(screen.getByTestId("setup-subject-3d-delete-confirm").textContent).toMatch(/Delete\?\s*Yes\s*No/);
    fireEvent.click(screen.getByTestId("setup-subject-3d-delete-no"));
    expect(db.deleted).toEqual([]);
    expect(screen.queryByTestId("setup-subject-3d-delete-confirm")).toBeNull();
    fireEvent.click(screen.getByTestId("setup-subject-3d-delete"));
    fireEvent.click(screen.getByTestId("setup-subject-3d-delete-yes"));
    await waitFor(() => expect(db.deleted).toEqual(["s1"]));
    await waitFor(() => expect(screen.queryByTestId("setup-subject-3d-row")).toBeNull());
    expect(confirm).not.toHaveBeenCalled();
  });

  it("keeps asking only while a build has not ended", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      db.subjects = [{ id: "s1", name: "Him", status: "building", front_asset_id: FRONT, view_asset_ids: [SIDE], build_render_id: "r1" }];
      db.jobs = [{ id: "r1", status: "rendering", progress: 0.2, error: null }];
      const view = show();
      await screen.findByTestId("setup-subject-3d-row");
      expect(db.reads).toBe(1);
      await vi.advanceTimersByTimeAsync(4100);
      expect(db.reads).toBe(2);
      // the build ends: one more read shows it, and then the page stops asking
      db.subjects = [{ id: "s1", name: "Him", status: "ready", front_asset_id: FRONT, view_asset_ids: [SIDE], build_render_id: "r1" }];
      await vi.advanceTimersByTimeAsync(4100);
      expect(db.reads).toBe(3);
      await waitFor(() => expect(screen.getByTestId("setup-subject-3d-row").getAttribute("data-state")).toBe("ready"));
      await vi.advanceTimersByTimeAsync(12500);
      expect(db.reads).toBe(3);
      // and a page that is left stops at once
      db.subjects = [{ id: "s1", name: "Him", status: "building", front_asset_id: FRONT, view_asset_ids: [SIDE], build_render_id: "r1" }];
      view.unmount();
      await vi.advanceTimersByTimeAsync(12500);
      expect(db.reads).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
