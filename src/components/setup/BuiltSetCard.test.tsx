import { readFileSync } from "node:fs";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BuiltSetCard, checkPlanText } from "./BuiltSetCard";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  sets: [] as Record<string, unknown>[],
  jobs: [] as Record<string, unknown>[],
  rpc: [] as { fn: string; args: unknown }[],
  rpcAnswer: { data: "s-new" as unknown, error: null as { message: string } | null },
  deleted: [] as string[],
  reads: 0,
  columns: [] as string[],
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "built_sets") {
        return {
          select: (columns: string) => {
            db.columns.push(columns);
            return {
              eq: (_column: string, id: string) => ({
                order: async () => {
                  db.reads += 1;
                  // the list never carries the plan
                  return { data: db.sets.map(({ plan: _plan, ...rest }) => rest), error: null };
                },
                maybeSingle: async () => ({ data: db.sets.find((s) => s.id === id) ?? null, error: null }),
              }),
            };
          },
          delete: () => ({
            eq: async (_column: string, id: string) => {
              db.deleted.push(id);
              db.sets = db.sets.filter((s) => s.id !== id);
              return { error: null };
            },
          }),
        };
      }
      return { select: () => ({ in: async () => ({ data: db.jobs, error: null }) }) };
    },
    rpc: async (fn: string, args: unknown) => {
      db.rpc.push({ fn, args });
      return db.rpcAnswer;
    },
    storage: { from: () => ({ createSignedUrls: async (paths: string[]) => ({ data: paths.map((p) => ({ path: p, signedUrl: `https://signed.test/${p}` })), error: null }) }) },
  },
}));

const planText = readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8");
const plan = JSON.parse(planText) as Record<string, unknown>;
const PIXELS = 540 * 960;
const report = (orbitOver: Row = {}) => ({
  rendered: true,
  scene: { objects: 344 },
  skipped: [],
  flat_materials: [],
  views: [{ name: "6547", width: 540, height: 960, pixels: PIXELS, object: PIXELS - 1000, sky: 1000, void: 0, inside: "" }],
  orbits: [{ name: "seat", frames: 96, width: 540, height: 960, pixels: PIXELS, void_frames: [], inside_frames: [], ...orbitOver }],
  outputs: {
    bucket: "project-exports",
    preview: true,
    views: [{ name: "6547", path: "u/p/sets/s2/j2/view_6547.png", asset_id: "a1" }],
    orbits: [{ name: "seat", path: "u/p/sets/s2/j2/orbit_seat.mp4", asset_id: "a2", frames: 96 }],
  },
});

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <BuiltSetCard projectId="p1" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  db.sets = [];
  db.jobs = [];
  db.rpc = [];
  db.rpcAnswer = { data: "s-new", error: null };
  db.deleted = [];
  db.reads = 0;
  db.columns = [];
});

describe("the plan text as the editor reads it", () => {
  it("passes the Meditate terrace plan and says what is in it", () => {
    const got = checkPlanText(planText);
    expect(got).toMatchObject({ ok: true, summary: "The plan reads: 343 objects once every repeat is placed, 24 materials, 4 views, 1 orbit (96 frames)." });
  });

  it("says what is wrong in plain sentences, a few at a time", () => {
    expect(checkPlanText("  ")).toEqual({ ok: false, errors: ["Paste the plan here: JSON, format version 1."], more: 0 });
    expect(checkPlanText("{ nope")).toMatchObject({ ok: false, errors: [expect.stringMatching(/^This is not JSON yet: /)] });
    const bad = checkPlanText(JSON.stringify({ ...plan, version: 2, ground: undefined }));
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errors.join(" ")).toMatch(/version.*ground is missing/);
    const many = checkPlanText(JSON.stringify({ ...plan, objects: Array.from({ length: 30 }, (_, i) => ({ name: `o${i}`, kind: "nope" })) }));
    expect(!many.ok && many.errors).toHaveLength(12);
    expect(!many.ok && many.more).toBeGreaterThan(0);
    expect(checkPlanText(`"${"x".repeat(400_001)}"`)).toMatchObject({ ok: false, errors: [expect.stringMatching(/characters; it may be 400000/)] });
  });
});

describe("the built set card on Setup", () => {
  it("says what it is in plain words, and judges nothing", async () => {
    show();
    const card = screen.getByTestId("setup-built-set");
    expect(card.textContent).toMatch(/Built set/);
    expect(card.textContent).toMatch(/A set modelled as real geometry from a plan stored with this project/);
    expect(card.textContent).toMatch(/\$0, on your Studio, nothing generated\./);
    expect(card.textContent).toMatch(/Whether the set looks right is your call\./);
    expect(card.textContent).not.toMatch(/approved|verified/i);
    expect(await screen.findByTestId("setup-built-set-empty")).toBeTruthy();
    expect(screen.queryByTestId("setup-built-set-editor")).toBeNull();
  });

  it("checks a new plan as it is typed and stores it through the owner's door", async () => {
    show();
    fireEvent.click(screen.getByTestId("setup-built-set-add"));
    const save = screen.getByTestId("setup-built-set-save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const area = screen.getByTestId("setup-built-set-plan") as HTMLTextAreaElement;

    fireEvent.change(area, { target: { value: "{ nope" } });
    expect(screen.getByTestId("setup-built-set-plan-errors").textContent).toMatch(/This is not JSON yet/);
    fireEvent.change(area, { target: { value: JSON.stringify({ ...plan, materials: undefined }) } });
    expect(screen.getByTestId("setup-built-set-plan-errors").textContent).toMatch(/materials/);
    expect(save.disabled).toBe(true);

    fireEvent.change(area, { target: { value: planText } });
    expect(screen.getByTestId("setup-built-set-plan-ok").textContent).toMatch(/343 objects once every repeat is placed/);
    // a plan that passes still needs a name
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("setup-built-set-name"), { target: { value: "  Meditate terrace " } });
    expect(save.disabled).toBe(false);

    db.sets = [{ id: "s-new", name: "Meditate terrace", status: "draft", plan_revision: 1, built_revision: null, plan }];
    fireEvent.click(save);
    await waitFor(() => expect(db.rpc).toHaveLength(1));
    expect(db.rpc[0]).toEqual({ fn: "save_built_set_plan", args: { p_project_id: "p1", p_set_id: null, p_name: "Meditate terrace", p_plan: plan } });
    const row = await screen.findByTestId("setup-built-set-row");
    expect(row.getAttribute("data-state")).toBe("draft");
    expect(row.textContent).toMatch(/plan revision 1/);
    expect(row.textContent).toMatch(/Plan revision 1 is saved and not built yet\./);
    expect(screen.getByTestId("setup-built-set-state").textContent).toBe("not built");
    // the editor closes once the plan is stored; nothing was built
    await waitFor(() => expect(screen.queryByTestId("setup-built-set-editor")).toBeNull());
    expect(db.rpc.some((c) => c.fn === "queue_set_build")).toBe(false);
  });

  it("shows the server's refusal of a plan word for word", async () => {
    db.rpcAnswer = { data: null, error: { message: "A project can hold 50 sets. Delete one first." } };
    show();
    fireEvent.click(screen.getByTestId("setup-built-set-add"));
    fireEvent.change(screen.getByTestId("setup-built-set-plan"), { target: { value: planText } });
    fireEvent.change(screen.getByTestId("setup-built-set-name"), { target: { value: "Hall" } });
    fireEvent.click(screen.getByTestId("setup-built-set-save"));
    expect((await screen.findByTestId("setup-built-set-error")).textContent).toBe("A project can hold 50 sets. Delete one first.");
    expect(screen.getByTestId("setup-built-set-editor")).toBeTruthy();
  });

  it("queues a build at the small size, and shows a refusal on that set's row", async () => {
    db.sets = [{ id: "s1", name: "Meditate terrace", status: "draft", plan_revision: 2, built_revision: null, plan }];
    db.rpcAnswer = { data: "j1", error: null };
    show();
    const build = (await screen.findByTestId("setup-built-set-build")) as HTMLButtonElement;
    expect(build.textContent).toMatch(/Build$/);
    db.sets = [{ ...db.sets[0], status: "queued", last_job_id: "j1" }];
    fireEvent.click(build);
    await waitFor(() => expect(db.rpc).toEqual([{ fn: "queue_set_build", args: { p_set_id: "s1", p_preview: true } }]));
    await waitFor(() => expect(screen.getByTestId("setup-built-set-row").getAttribute("data-state")).toBe("queued"));
    expect(screen.getByTestId("setup-built-set-line").textContent).toMatch(/Waiting for the Studio worker…/);
    // while it builds, neither button can be pressed
    expect((screen.getByTestId("setup-built-set-build") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("setup-built-set-edit") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("setup-built-set-row").textContent).toMatch(/The plan can be changed once this build has ended\./);
  });

  it("shows the database's refusal of a build word for word", async () => {
    db.sets = [{ id: "s1", name: "Meditate terrace", status: "draft", plan_revision: 2, built_revision: null, plan }];
    db.rpcAnswer = { data: null, error: { message: "This set is already being built at full size. Wait for it to finish." } };
    show();
    fireEvent.click(await screen.findByTestId("setup-built-set-build"));
    expect((await screen.findByTestId("setup-built-set-row-error")).textContent).toBe("This set is already being built at full size. Wait for it to finish.");
  });

  it("lists the sets with their state, the void report in plain words and the check pictures", async () => {
    const voidOrbit = { void_frames: [{ frame: 40, void: 3 }, { frame: 41, void: 129_600 }] };
    db.sets = [
      { id: "s4", name: "Hall", status: "building", plan_revision: 1, built_revision: null, last_job_id: "j4" },
      { id: "s3", name: "Terrace, gap behind the rail", status: "incomplete", plan_revision: 5, built_revision: 5, last_job_id: "j3", report: { ...report(voidOrbit), outputs: { ...report().outputs, views: [], orbits: [] } } },
      { id: "s2", name: "Meditate terrace", status: "complete", plan_revision: 3, built_revision: 3, last_job_id: "j2", blend_path: "u/p/sets/s2/j2/set.blend", report: report() },
      { id: "s1", name: "First try", status: "failed", plan_revision: 1, built_revision: null, last_job_id: "j1", error: "Failed. The set was not built: objects[3].material names no material. Change the plan on Setup, save it and build again." },
    ] as Row[];
    db.jobs = [{ id: "j4", status: "rendering", progress: 0.42, error: null }];
    show();
    const rows = await screen.findAllByTestId("setup-built-set-row");
    expect(rows.map((r) => [r.getAttribute("data-set-id"), r.getAttribute("data-state")])).toEqual([
      ["s4", "building"],
      ["s3", "incomplete"],
      ["s2", "complete"],
      ["s1", "failed"],
    ]);
    expect(rows[0].textContent).toMatch(/The Studio is building the set \(42%\)…/);
    expect(rows[3].textContent).toMatch(/Failed\. The set was not built: objects\[3\]\.material names no material\./);
    expect(rows[3].textContent).not.toMatch(/Failed\. Failed/);

    // incomplete: the frames are named, in words
    const bad = rows[1].querySelector('[data-testid="setup-built-set-result"]')!;
    expect(bad.getAttribute("data-complete")).toBe("false");
    expect([...bad.querySelectorAll('[data-testid="setup-built-set-report"] li')].map((li) => li.textContent)).toEqual(["Orbit seat shows void in 2 of its 96 frames: 40 to 41. The worst is frame 41, with 25.0% of the picture."]);

    // complete: the count of frames, a still for the view and a clip for the orbit
    const good = rows[2].querySelector('[data-testid="setup-built-set-result"]')!;
    expect(good.getAttribute("data-complete")).toBe("true");
    expect(good.textContent).toMatch(/Build of plan revision 3, 344 objects, check pictures at half size\./);
    expect(good.textContent).toMatch(/No void in 97 rendered frames: every pixel saw an object or the sky\. The far ground counts as an object/);
    const still = (await screen.findByTestId("setup-built-set-still")) as HTMLImageElement;
    expect(still.src).toBe("https://signed.test/u/p/sets/s2/j2/view_6547.png");
    expect(still.getAttribute("data-view")).toBe("6547");
    const clip = screen.getByTestId("setup-built-set-clip") as HTMLVideoElement;
    expect(clip.getAttribute("src")).toBe("https://signed.test/u/p/sets/s2/j2/orbit_seat.mp4");
    expect(clip.muted).toBe(true);
    expect(rows[2].textContent).toMatch(/Orbit seat, 96 frames, silent/);
    expect((rows[2].querySelector('[data-testid="setup-built-set-build"]') as HTMLButtonElement).textContent).toMatch(/Build again/);
    // only the built ones have a result; the list was read without any plan
    expect(screen.getAllByTestId("setup-built-set-result")).toHaveLength(2);
    expect(db.columns[0]).not.toMatch(/\bplan\b(?!_)/);
    // nothing on the card calls a set approved
    expect(screen.getByTestId("setup-built-set").textContent).not.toMatch(/approved|verified/i);
  });

  it("says when the plan was saved after the build it shows", async () => {
    db.sets = [{ id: "s2", name: "Meditate terrace", status: "draft", plan_revision: 4, built_revision: 3, last_job_id: "j2", report: report() }];
    show();
    const row = await screen.findByTestId("setup-built-set-row");
    expect(row.textContent).toMatch(/Plan revision 4 is saved and not built yet\. The build below is of revision 3\./);
    expect(row.textContent).toMatch(/The plan has been saved since: build again to see it as it is now\./);
    expect((screen.getByTestId("setup-built-set-build") as HTMLButtonElement).textContent).toMatch(/Build$/);
  });

  it("opens a stored plan in the editor and saves it as a new revision of the same set", async () => {
    db.sets = [{ id: "s2", name: "Meditate terrace", status: "complete", plan_revision: 3, built_revision: 3, last_job_id: "j2", report: report(), plan }];
    show();
    fireEvent.click(await screen.findByTestId("setup-built-set-edit"));
    const area = (await screen.findByTestId("setup-built-set-plan")) as HTMLTextAreaElement;
    expect(JSON.parse(area.value)).toEqual(plan);
    expect((screen.getByTestId("setup-built-set-name") as HTMLInputElement).value).toBe("Meditate terrace");
    expect(screen.getByTestId("setup-built-set-save").textContent).toMatch(/Save plan/);

    const changed = { ...plan, name: "Meditate terrace, wider" };
    fireEvent.change(area, { target: { value: JSON.stringify(changed) } });
    db.sets = [{ ...db.sets[0], status: "draft", plan_revision: 4, plan: changed }];
    fireEvent.click(screen.getByTestId("setup-built-set-save"));
    await waitFor(() => expect(db.rpc).toHaveLength(1));
    expect(db.rpc[0]).toEqual({ fn: "save_built_set_plan", args: { p_project_id: "p1", p_set_id: "s2", p_name: "Meditate terrace", p_plan: changed } });
    await waitFor(() => expect(screen.getByTestId("setup-built-set-revision").textContent).toBe("plan revision 4"));
    await waitFor(() => expect(screen.queryByTestId("setup-built-set-editor")).toBeNull());
  });

  it("deletes a set only after an in-page yes", async () => {
    const confirm = vi.spyOn(window, "confirm");
    db.sets = [{ id: "s1", name: "Hall", status: "draft", plan_revision: 1, built_revision: null }];
    show();
    fireEvent.click(await screen.findByTestId("setup-built-set-delete"));
    expect(screen.getByTestId("setup-built-set-delete-confirm").textContent).toMatch(/Delete\?\s*Yes\s*No/);
    fireEvent.click(screen.getByTestId("setup-built-set-delete-no"));
    expect(db.deleted).toEqual([]);
    fireEvent.click(screen.getByTestId("setup-built-set-delete"));
    fireEvent.click(screen.getByTestId("setup-built-set-delete-yes"));
    await waitFor(() => expect(db.deleted).toEqual(["s1"]));
    await waitFor(() => expect(screen.queryByTestId("setup-built-set-row")).toBeNull());
    expect(confirm).not.toHaveBeenCalled();
  });

  it("keeps asking only while a build has not ended", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      db.sets = [{ id: "s1", name: "Hall", status: "building", plan_revision: 1, built_revision: null, last_job_id: "j1" }];
      db.jobs = [{ id: "j1", status: "rendering", progress: 0.2, error: null }];
      show();
      await screen.findByTestId("setup-built-set-row");
      const first = db.reads;
      await vi.advanceTimersByTimeAsync(4100);
      await waitFor(() => expect(db.reads).toBeGreaterThan(first));
      // the build ends: the next read shows it, and no further read follows
      db.sets = [{ id: "s1", name: "Hall", status: "complete", plan_revision: 1, built_revision: 1, last_job_id: "j1", report: report() }];
      db.jobs = [];
      await vi.advanceTimersByTimeAsync(4100);
      await waitFor(() => expect(screen.getByTestId("setup-built-set-row").getAttribute("data-state")).toBe("complete"));
      const settled = db.reads;
      await vi.advanceTimersByTimeAsync(12_500);
      expect(db.reads).toBe(settled);
    } finally {
      vi.useRealTimers();
    }
  });
});
