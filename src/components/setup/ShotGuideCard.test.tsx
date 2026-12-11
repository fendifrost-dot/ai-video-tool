import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error the worker's fixture is plain JavaScript with no declaration file
import { MATTE_ID, SET_ID, SHOT_ID, TAKE_ID, guideReport, guideSpec } from "../../../workers/blender/__fixtures__/shotGuideReport.mjs";
import { validateGuide } from "../../../supabase/functions/_shared/shotGuide.ts";
import { GUIDE_WORDS, ShotGuideCard, TAKE_CARD_WORDS } from "./ShotGuideCard";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  rpc: [] as { fn: string; args: unknown }[],
  rpcAnswer: { data: "g-new" as unknown, error: null as { message: string } | null },
  /** What the database does when a door is called, so the next read shows it. */
  onRpc: null as null | ((fn: string, args: Record<string, unknown>) => void),
  deleted: [] as unknown[],
  reads: [] as { table: string; columns: string }[],
}));

// A small stand-in for the database: each table is a list of rows, and a read is held to its eq and in filters.
vi.mock("@/lib/supabase", () => {
  const from = (table: string) => {
    const filters: { kind: "eq" | "in"; column: string; value: unknown }[] = [];
    let columns = "";
    let deleting = false;
    const matching = () => (db.tables[table] ?? []).filter((row) => filters.every((f) => (f.kind === "eq" ? row[f.column] === f.value : (f.value as unknown[]).includes(row[f.column]))));
    const run = () => {
      const rows = matching();
      if (deleting) {
        db.tables[table] = (db.tables[table] ?? []).filter((row) => !rows.includes(row));
        db.deleted.push(...rows.map((row) => row.id));
        return { data: null, error: null };
      }
      db.reads.push({ table, columns });
      return { data: rows, error: null };
    };
    const query = {
      select(asked: string) {
        columns = asked;
        return query;
      },
      delete() {
        deleting = true;
        return query;
      },
      eq(column: string, value: unknown) {
        filters.push({ kind: "eq", column, value });
        return query;
      },
      in(column: string, value: unknown[]) {
        filters.push({ kind: "in", column, value });
        return query;
      },
      order: () => query,
      maybeSingle: async () => ({ data: run().data?.[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
    };
    return query;
  };
  return {
    supabase: {
      from,
      rpc: async (fn: string, args: Record<string, unknown>) => {
        db.rpc.push({ fn, args });
        if (!db.rpcAnswer.error) db.onRpc?.(fn, args);
        return db.rpcAnswer;
      },
      storage: { from: () => ({ createSignedUrls: async (paths: string[]) => ({ data: paths.map((p) => ({ path: p, signedUrl: `https://signed.test/${p}` })), error: null }) }) },
    },
  };
});

const spec = guideSpec() as Row;
const specText = JSON.stringify(spec, null, 2);
const standInsOnly = { ...spec, people: (spec.people as Row[]).filter((p) => p.kind === "stand_in") };

/** A `shot_guides` row. The list reads two things off the spec by name; a real row carries them in the spec. */
const guide = (over: Row = {}): Row => {
  const s = (over.spec ?? spec) as Row;
  return { id: "g1", project_id: "p1", name: "B1 push in", status: "draft", shot_id: SHOT_ID, set_id: SET_ID, spec_revision: 1, rendered_revision: null, last_job_id: null, error: null, updated_at: "2026-12-10T22:00:00Z", spec: s, set_plan_revision: (s.set as Row).plan_revision, people: s.people, ...over };
};
/** The report as AVT stores it: the worker's numbers, and where the files were filed. */
const stored = (folder: string, songCopy: string | null, over: Row = {}) => ({
  ...(guideReport(guideSpec(), over) as Row),
  outputs: { bucket: "project-exports", clip: { path: `${folder}/guide.mp4`, asset_id: "a1" }, stills: [], song_copy_asset_id: songCopy },
});

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ShotGuideCard projectId="p1" />
    </QueryClientProvider>,
  );
}

const typeSpec = (value: string) => fireEvent.change(screen.getByTestId("setup-shot-guide-spec"), { target: { value } });
const typeName = (value: string) => fireEvent.change(screen.getByTestId("setup-shot-guide-name"), { target: { value } });

beforeEach(() => {
  db.tables = {
    shot_guides: [],
    edit_renders: [],
    built_sets: [{ id: SET_ID, project_id: "p1", name: "Meditate terrace", plan_revision: 3 }],
    shots: [{ id: SHOT_ID, project_id: "p1", timestamp_start: 24.9, timestamp_end: 32.9 }],
    project_assets: [
      { id: TAKE_ID, project_id: "p1", asset_type: "reference_video", file_url: "u/p/take.mov" },
      { id: MATTE_ID, project_id: "p1", asset_type: "edited_clip", file_url: "u/p/matte.mp4" },
    ],
  };
  db.rpc = [];
  db.rpcAnswer = { data: "g-new", error: null };
  db.onRpc = null;
  db.deleted = [];
  db.reads = [];
});

describe("the shot guides card on Setup", () => {
  it("always says what a guide is, and shows that it is reading before it says there is none", async () => {
    show();
    const card = screen.getByTestId("setup-shot-guides");
    expect(screen.getByTestId("setup-shot-guide-words").textContent).toBe(
      "A guide is the layout for a shot: where things are, where people are, how the camera moves. It is not the final picture. The picture is generated from it later, by a paid step that is not on this card.",
    );
    expect(GUIDE_WORDS).toBe(screen.getByTestId("setup-shot-guide-words").textContent);
    expect(screen.getByTestId("setup-shot-guide-loading").textContent).toMatch(/Reading the guides/);
    expect(screen.queryByTestId("setup-shot-guide-empty")).toBeNull();
    expect((await screen.findByTestId("setup-shot-guide-empty")).textContent).toBe("No guide yet. Add one below.");
    expect(screen.queryByTestId("setup-shot-guide-loading")).toBeNull();
    expect(screen.queryByTestId("setup-shot-guide-editor")).toBeNull();
    // nothing here is called 3D, and nothing is called approved
    expect(card.textContent).not.toMatch(/3D|approved|verified/i);
  });

  it("checks a spec as it is typed with the worker's own check, lists every sentence, and keeps Save off until it passes", async () => {
    show();
    fireEvent.click(screen.getByTestId("setup-shot-guide-add"));
    const save = screen.getByTestId("setup-shot-guide-save") as HTMLButtonElement;
    const ok = () => screen.getByTestId("setup-shot-guide-spec-ok");
    expect(save.disabled).toBe(true);
    expect(ok().getAttribute("data-ok")).toBe("false");
    expect(ok().textContent).toBe("Paste the guide here: JSON, guide format version 1.");

    typeSpec("{ nope");
    expect(ok().textContent).toMatch(/The spec does not pass yet\.This is not JSON yet/);

    const bad = { ...spec, version: 2, frames: 0, look: "real", people: [{ name: "him", kind: "take_card", at: [0, 0, 0] }] };
    typeSpec(JSON.stringify(bad));
    typeName("B1 push in");
    const said = [...screen.getByTestId("setup-shot-guide-spec-errors").querySelectorAll("li")].map((li) => li.textContent);
    const wanted = (validateGuide(bad).errors as string[]).map((line) => (line.endsWith(".") ? line : `${line}.`));
    expect(wanted.length).toBeGreaterThan(6);
    expect(said).toEqual(wanted);
    expect(said).toContain("version must be 1.");
    expect(said).toContain("people[0].take_asset_id is missing.");
    expect(ok().getAttribute("data-ok")).toBe("false");
    expect(save.disabled).toBe(true);
    expect(screen.queryByTestId("setup-shot-guide-take-card-words")).toBeNull();

    typeName("");
    typeSpec(specText);
    expect(ok().getAttribute("data-ok")).toBe("true");
    expect(ok().textContent).toBe("The spec passes: 12 frames (0.5 s) at 720 by 1280, 2 camera keys, 3 people (1 take card, 2 stand-ins).");
    expect(screen.queryByTestId("setup-shot-guide-spec-errors")).toBeNull();
    expect(screen.getByTestId("setup-shot-guide-take-card-words").textContent).toBe("His take on its card is one flat view. It reads only while the camera stays near its front.");
    expect((await screen.findByTestId("setup-shot-guide-sets")).textContent).toBe(`Built sets in this project: Meditate terrace (id ${SET_ID}, plan revision 3).`);
    // a spec that passes still needs a name
    expect(save.disabled).toBe(true);
    typeName("  B1 push in ");
    expect(save.disabled).toBe(false);
    expect(db.rpc).toEqual([]);
  });

  it("stores a new guide through the owner's door and shows the revision that came back", async () => {
    db.onRpc = (_fn, args) => {
      db.tables.shot_guides = [guide({ id: "g-new", name: args.p_name, spec: args.p_spec as Row, spec_revision: 1 })];
    };
    show();
    fireEvent.click(screen.getByTestId("setup-shot-guide-add"));
    typeSpec(specText);
    typeName("  B1 push in ");
    fireEvent.click(screen.getByTestId("setup-shot-guide-save"));
    await waitFor(() => expect(db.rpc).toHaveLength(1));
    expect(db.rpc[0]).toEqual({ fn: "save_shot_guide", args: { p_project_id: "p1", p_guide_id: null, p_name: "B1 push in", p_spec: spec } });
    expect((await screen.findByTestId("setup-shot-guide-revision")).textContent).toBe("spec revision 1");
    expect(screen.getByTestId("setup-shot-guide-saved").textContent).toBe('Saved "B1 push in" at spec revision 1. Nothing is rendered yet.');
    const row = await screen.findByTestId("setup-shot-guide-row");
    expect(row.getAttribute("data-guide-id")).toBe("g-new");
    expect(row.getAttribute("data-state")).toBe("draft");
    expect(screen.getByTestId("setup-shot-guide-badge").textContent).toBe("not rendered");
    expect(screen.getByTestId("setup-shot-guide-state").textContent).toBe("Spec revision 1 is saved and not rendered yet.");
    // the editor closes once the guide is stored; nothing was rendered
    await waitFor(() => expect(screen.queryByTestId("setup-shot-guide-editor")).toBeNull());
    expect(db.rpc.some((c) => c.fn === "queue_shot_guide")).toBe(false);
    // the take and its matte were looked for in this project before the door was asked
    expect(db.reads.some((r) => r.table === "project_assets" && r.columns === "id, asset_type")).toBe(true);
  });

  it("refuses a take card whose take or matte is missing or is not a video, naming the card and the asset", async () => {
    db.tables.project_assets = [
      { id: TAKE_ID, project_id: "p1", asset_type: "reference_video" },
      { id: MATTE_ID, project_id: "p1", asset_type: "reference_image" },
    ];
    show();
    fireEvent.click(screen.getByTestId("setup-shot-guide-add"));
    typeSpec(specText);
    typeName("B1 push in");
    fireEvent.click(screen.getByTestId("setup-shot-guide-save"));
    expect((await screen.findByTestId("setup-shot-guide-error")).textContent).toBe(
      `The guide was not saved. Card him: its matte (matte_asset_id ${MATTE_ID}) is not a video (it is reference image). A take card's take and its matte are each a video in this project.`,
    );

    // the take is a video, but of another project: it is not found in this one
    db.tables.project_assets = [
      { id: TAKE_ID, project_id: "p2", asset_type: "reference_video" },
      { id: MATTE_ID, project_id: "p1", asset_type: "edited_clip" },
    ];
    fireEvent.click(screen.getByTestId("setup-shot-guide-save"));
    await waitFor(() =>
      expect(screen.getByTestId("setup-shot-guide-error").textContent).toBe(
        `The guide was not saved. Card him: its take (take_asset_id ${TAKE_ID}) was not found in this project. A take card's take and its matte are each a video in this project: upload the file to the project, then name its id.`,
      ),
    );
    expect(db.rpc).toEqual([]);
    expect(screen.getByTestId("setup-shot-guide-editor")).toBeTruthy();

    // a guide with no card asks for no asset
    db.tables.project_assets = [];
    typeSpec(JSON.stringify(standInsOnly));
    fireEvent.click(screen.getByTestId("setup-shot-guide-save"));
    await waitFor(() => expect(db.rpc).toHaveLength(1));
    expect(db.rpc[0]).toMatchObject({ fn: "save_shot_guide", args: { p_spec: standInsOnly } });
  });

  it("says before the door when the set, its plan revision or the shot is not this project's", async () => {
    show();
    fireEvent.click(screen.getByTestId("setup-shot-guide-add"));
    typeName("B1 push in");
    const error = () => screen.getByTestId("setup-shot-guide-error").textContent;

    typeSpec(JSON.stringify({ ...spec, set: { id: SET_ID, plan_revision: 2 } }));
    fireEvent.click(screen.getByTestId("setup-shot-guide-save"));
    await waitFor(() => expect(error()).toBe("The guide was not saved. It says plan_revision 2 and the set's plan is at revision 3. Check the move against the plan as it is now, then save the guide with that revision."));

    // the set is there, in another project: it is not found in this one
    db.tables.built_sets = [{ id: SET_ID, project_id: "p2", name: "Meditate terrace", plan_revision: 3 }];
    typeSpec(specText);
    fireEvent.click(screen.getByTestId("setup-shot-guide-save"));
    await waitFor(() => expect(error()).toBe("The guide was not saved. Its built set (set.id) was not found in this project."));

    db.tables.built_sets = [{ id: SET_ID, project_id: "p1", name: "Meditate terrace", plan_revision: 3 }];
    db.tables.shots = [{ id: SHOT_ID, project_id: "p2" }];
    fireEvent.click(screen.getByTestId("setup-shot-guide-save"));
    await waitFor(() => expect(error()).toBe("The guide was not saved. Its shot (shot_id) was not found in this project."));
    expect(db.rpc).toEqual([]);
  });

  it("shows the database's refusal of a save word for word", async () => {
    db.rpcAnswer = { data: null, error: { message: "this project already has 200 shot guides. Delete one first." } };
    show();
    fireEvent.click(screen.getByTestId("setup-shot-guide-add"));
    typeSpec(specText);
    typeName("B1 push in");
    fireEvent.click(screen.getByTestId("setup-shot-guide-save"));
    expect((await screen.findByTestId("setup-shot-guide-error")).textContent).toBe("this project already has 200 shot guides. Delete one first.");
    expect(screen.getByTestId("setup-shot-guide-editor")).toBeTruthy();
    expect(screen.queryByTestId("setup-shot-guide-saved")).toBeNull();
  });

  it("queues a render, says it is $0, and follows it", async () => {
    db.tables.shot_guides = [guide()];
    db.rpcAnswer = { data: "j1", error: null };
    db.onRpc = () => {
      db.tables.shot_guides = [guide({ status: "queued", last_job_id: "j1" })];
      db.tables.edit_renders = [{ id: "j1", status: "queued", progress: 0, error: null }];
    };
    show();
    const queue = (await screen.findByTestId("setup-shot-guide-queue")) as HTMLButtonElement;
    expect(queue.textContent).toMatch(/Render guide$/);
    expect(queue.title).toBe("$0. Rendered on your Studio. Nothing is generated.");
    expect(screen.getByTestId("setup-shot-guide-queue-help").textContent).toBe("$0. Rendered on your Studio. Nothing is generated.");
    expect(queue.getAttribute("aria-describedby")).toBe(screen.getByTestId("setup-shot-guide-queue-help").id);
    fireEvent.click(queue);
    await waitFor(() => expect(db.rpc).toEqual([{ fn: "queue_shot_guide", args: { p_guide_id: "g1" } }]));
    await waitFor(() => expect(screen.getByTestId("setup-shot-guide-row").getAttribute("data-state")).toBe("queued"));
    expect(screen.getByTestId("setup-shot-guide-state").textContent).toBe("Waiting for the Studio worker…");
    expect(screen.getByTestId("setup-shot-guide-badge").textContent).toBe("waiting");
    // while it renders, neither button can be pressed
    expect((screen.getByTestId("setup-shot-guide-queue") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("setup-shot-guide-edit") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("setup-shot-guide-queue-help").textContent).toBe("The guide can be changed once this render has ended.");
  });

  it("shows the database's refusal of a render word for word, on that guide's row", async () => {
    db.tables.shot_guides = [guide()];
    db.tables.built_sets = [{ id: SET_ID, project_id: "p1", name: "Meditate terrace", plan_revision: 5 }];
    db.rpcAnswer = { data: null, error: { message: "this guide was written for revision 3 of the set's plan, and the plan is now at revision 5. Save the guide for the plan as it is now, then queue it." } };
    show();
    // the card says so before the press, and does not stop the press
    expect((await screen.findByTestId("setup-shot-guide-plan-moved")).textContent).toMatch(/written for plan revision 3 and the set's plan is now at revision 5/);
    fireEvent.click(screen.getByTestId("setup-shot-guide-queue"));
    expect((await screen.findByTestId("setup-shot-guide-row-error")).textContent).toBe("this guide was written for revision 3 of the set's plan, and the plan is now at revision 5. Save the guide for the plan as it is now, then queue it.");
  });

  it("lists the guides with their state, and for a rendered one plays its clip and lists what the report warns about", async () => {
    const faults = { void: { frames: [{ frame: 3, void: 9216 }], worst: { frame: 3, void_share: 0.01 } }, inside_frames: [{ frame: 5, object: "rail_post" }], under_ground_frames: [[7, 8]] };
    const withFaults = stored("u/p/guides/g3/j3", "a9", faults) as Row;
    const him = (withFaults.people as Row[])[0];
    // the worker's own angle was another on two frames, and the face could not be measured on two
    him.angle = { warn_past: 20, warn_frames: [[1, 4]], behind_frames: [[11, 12]], most: 134.25, differs_frames: [[9, 10]], differs_count: 2, differs_most: 1.4 };
    (him.face as Row).unmeasured_frames = [[5, 6]];
    (him.take as Row).source = { fps: 29.97 };
    const clean = stored("u/p/guides/g2/j2", null) as Row;
    clean.people = (clean.people as Row[]).filter((p) => p.kind === "stand_in");
    db.tables.shot_guides = [
      guide({ id: "g4", name: "B2 arc", status: "rendering", last_job_id: "j4" }),
      guide({ id: "g3", name: "B1 push in", status: "complete", spec_revision: 2, rendered_revision: 2, last_job_id: "j3", clip_path: "u/p/guides/g3/j3/guide.mp4", report: withFaults }),
      guide({ id: "g2", name: "Hall walk", status: "complete", spec: standInsOnly, rendered_revision: 1, last_job_id: "j2", clip_path: "u/p/guides/g2/j2/guide.mp4", report: clean }),
      guide({ id: "g1", name: "First try", status: "failed", last_job_id: "j1", error: "Failed. him: the take has 131 frames and its matte 130" }),
    ];
    db.tables.edit_renders = [{ id: "j4", status: "rendering", progress: 0.42, error: null }];
    db.tables.project_assets.push({ id: "a9", project_id: "p1", asset_type: "edited_clip", file_url: "u/p/guides/g3/j3/guide_song.mp4", metadata_json: { bucket: "project-exports", song_review_copy: true } });
    show();
    const rows = await screen.findAllByTestId("setup-shot-guide-row");
    expect(rows.map((r) => [r.getAttribute("data-guide-id"), r.getAttribute("data-state")])).toEqual([
      ["g4", "rendering"],
      ["g3", "complete"],
      ["g2", "complete"],
      ["g1", "failed"],
    ]);
    const part = (row: HTMLElement, id: string) => within(row).getByTestId(id);
    expect(part(rows[0], "setup-shot-guide-state").textContent).toBe("The Studio is rendering the guide (42%)…");
    expect(part(rows[3], "setup-shot-guide-state").textContent).toBe("Failed. him: the take has 131 frames and its matte 130.");
    expect(part(rows[1], "setup-shot-guide-badge").textContent).toBe("rendered");
    expect(part(rows[1], "setup-shot-guide-state").textContent).toBe("Rendered at spec revision 2. The clip below is the guide, not the final picture.");
    // each row names its shot, its built set and the plan revision it was written for, its revisions and when it changed
    expect(part(rows[1], "setup-shot-guide-about").textContent).toMatch(/^Shot 00000000, song 0:24\.9 to 0:32\.9\. Built set Meditate terrace, plan revision 3\. Changed /);
    expect(rows[1].querySelector("time")?.getAttribute("datetime")).toBe("2026-12-10T22:00:00Z");
    expect(rows[1].textContent).toMatch(/spec revision 2, rendered at revision 2/);
    expect(rows[0].textContent).toMatch(/spec revision 1, never rendered/);

    // a rendered guide with a song copy plays that copy, with its sound
    const song = (await within(rows[1]).findByTestId("setup-shot-guide-clip")) as HTMLVideoElement;
    expect(song.getAttribute("src")).toBe("https://signed.test/u/p/guides/g3/j3/guide_song.mp4");
    expect(song.getAttribute("data-sound")).toBe("song");
    expect(song.muted).toBe(false);
    expect(rows[1].textContent).toMatch(/Guide clip with the song under it, for review\. Not the final picture\./);
    expect(rows[1].textContent).toMatch(/Render of spec revision 2, 12 frames at 720 by 1280\./);
    const warned = part(rows[1], "setup-shot-guide-warnings");
    expect(warned.getAttribute("data-count")).toBe("8");
    expect(warned.querySelector("p")?.textContent).toBe("The guide rendered 12 frames. 8 things to know; none of them changed the move.");
    expect([...warned.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "1 of 12 frames show void, where the set has nothing (most on frame 3: 1.00% of the frame).",
      "The camera stands inside an object, or cuts into one, on 1 of 12 frames (rail_post).",
      "The camera is under the ground on 2 of 12 frames (7 to 8).",
      "him: the card is seen from more than 20 degrees off its front on 6 of 12 frames, and from behind on 2 (most 134.3 degrees). A card is one flat view of the take.",
      "him: the worker's own angle to the card was not the one AVT worked out on 2 of 12 frames (1.4 degrees apart at most). AVT's is the one kept.",
      "him: the face is under 96 pixels wide on 4 of 12 frames (least 80). A mouth check on a redraw is not valid there.",
      "him: the take's last frame is held for 2 frames.",
      "him: the take is 29.97 frames a second and a guide is 24. The card shows one take frame on each guide frame, so the take plays at 0.80 of its own speed. Nothing was changed: a take exported at 24 frames a second plays at its own speed.",
    ]);
    // what the render could not measure and what it left out are said too, apart from the warnings
    expect([...part(rows[1], "setup-shot-guide-notes").querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "him: the face's width could not be measured on 2 of 12 frames (5 to 6). Nothing says whether the face is under 96 pixels there.",
      "A guide reads no texture file. This material is drawn as a flat colour: flagstone.",
    ]);
    expect(part(rows[2], "setup-shot-guide-notes").textContent).toBe("A guide reads no texture file. This material is drawn as a flat colour: flagstone.");

    // one with no song copy plays the silent clip; nothing to warn about is said, with no list
    const silent = (await within(rows[2]).findByTestId("setup-shot-guide-clip")) as HTMLVideoElement;
    expect(silent.getAttribute("src")).toBe("https://signed.test/u/p/guides/g2/j2/guide.mp4");
    expect(silent.getAttribute("data-sound")).toBe("silent");
    expect(silent.muted).toBe(true);
    expect(part(rows[2], "setup-shot-guide-warnings").textContent).toBe("The guide rendered 12 frames with nothing to warn about.");
    expect(part(rows[2], "setup-shot-guide-warnings").getAttribute("data-count")).toBe("0");

    // the line about his take is on every guide that has a card, and on no other
    expect(TAKE_CARD_WORDS).toBe("His take on its card is one flat view. It reads only while the camera stays near its front.");
    expect(rows.map((r) => within(r).queryByTestId("setup-shot-guide-take-card-words")?.textContent ?? null)).toEqual([TAKE_CARD_WORDS, TAKE_CARD_WORDS, null, TAKE_CARD_WORDS]);
    // only the rendered ones have a result; the list was read without any spec or report
    expect(screen.getAllByTestId("setup-shot-guide-render")).toHaveLength(2);
    const list = db.reads.find((r) => r.table === "shot_guides")!;
    expect(list.columns).not.toMatch(/\breport\b|(^|, )spec(,|$)/);
    expect(list.columns).toMatch(/set_plan_revision:spec->set->plan_revision/);
    expect(screen.getByTestId("setup-shot-guides").textContent).not.toMatch(/3D|approved|verified/i);
  });

  it("says when the guide was saved after the render it shows", async () => {
    db.tables.shot_guides = [guide({ status: "draft", spec_revision: 3, rendered_revision: 2, last_job_id: "j2", clip_path: "u/p/guides/g1/j2/guide.mp4", report: stored("u/p/guides/g1/j2", null) })];
    show();
    const row = await screen.findByTestId("setup-shot-guide-row");
    expect(within(row).getByTestId("setup-shot-guide-state").textContent).toBe("Spec revision 3 is saved and not rendered yet. The clip below is of revision 2.");
    expect((await within(row).findByTestId("setup-shot-guide-render")).textContent).toMatch(/Render of spec revision 2, 12 frames at 720 by 1280\. The guide has been saved since: render it again to see it as it is now\./);
    expect((screen.getByTestId("setup-shot-guide-queue") as HTMLButtonElement).textContent).toMatch(/Render guide$/);
  });

  it("opens a stored spec in the editor and saves it as a new revision of the same guide", async () => {
    db.tables.shot_guides = [guide({ status: "complete", spec_revision: 2, rendered_revision: 2, last_job_id: "j2", clip_path: "u/p/guides/g1/j2/guide.mp4", report: stored("u/p/guides/g1/j2", null) })];
    show();
    expect(((await screen.findByTestId("setup-shot-guide-queue")) as HTMLButtonElement).textContent).toMatch(/Render guide again/);
    fireEvent.click(screen.getByTestId("setup-shot-guide-edit"));
    const area = (await screen.findByTestId("setup-shot-guide-spec")) as HTMLTextAreaElement;
    expect(JSON.parse(area.value)).toEqual(spec);
    expect((screen.getByTestId("setup-shot-guide-name") as HTMLInputElement).value).toBe("B1 push in");
    expect(screen.getByTestId("setup-shot-guide-save").textContent).toMatch(/Save guide/);

    const changed = { ...spec, frames: 24 };
    typeSpec(JSON.stringify(changed));
    // the door answers with the id of the guide it was given
    db.rpcAnswer = { data: "g1", error: null };
    db.onRpc = (_fn, args) => {
      db.tables.shot_guides = [guide({ status: "draft", spec: args.p_spec as Row, spec_revision: 3, rendered_revision: 2, last_job_id: "j2" })];
    };
    fireEvent.click(screen.getByTestId("setup-shot-guide-save"));
    await waitFor(() => expect(db.rpc).toHaveLength(1));
    expect(db.rpc[0]).toEqual({ fn: "save_shot_guide", args: { p_project_id: "p1", p_guide_id: "g1", p_name: "B1 push in", p_spec: changed } });
    expect((await screen.findByTestId("setup-shot-guide-revision")).textContent).toBe("spec revision 3");
    await waitFor(() => expect(screen.getByTestId("setup-shot-guide-row").getAttribute("data-state")).toBe("draft"));
    await waitFor(() => expect(screen.queryByTestId("setup-shot-guide-editor")).toBeNull());
  });

  it("deletes a guide only after a yes in the app's own dialog", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const alert = vi.spyOn(window, "alert");
    db.tables.shot_guides = [guide()];
    show();
    fireEvent.click(await screen.findByTestId("setup-shot-guide-delete"));
    const dialog = screen.getByTestId("confirm-dialog");
    expect(dialog.textContent).toMatch(/Delete the guide "B1 push in"\?/);
    expect(dialog.textContent).toMatch(/Clips and stills a render already filed on the shot stay in the project\. This cannot be taken back\./);
    fireEvent.click(screen.getByTestId("confirm-cancel"));
    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
    expect(db.deleted).toEqual([]);
    fireEvent.click(screen.getByTestId("setup-shot-guide-delete"));
    fireEvent.click(screen.getByTestId("setup-shot-guide-delete-yes"));
    await waitFor(() => expect(db.deleted).toEqual(["g1"]));
    await waitFor(() => expect(screen.queryByTestId("setup-shot-guide-row")).toBeNull());
    expect(confirm).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });

  it("keeps asking only while a render has not ended", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      db.tables.shot_guides = [guide({ status: "rendering", last_job_id: "j1" })];
      db.tables.edit_renders = [{ id: "j1", status: "rendering", progress: 0.2, error: null }];
      show();
      await screen.findByTestId("setup-shot-guide-row");
      const lists = () => db.reads.filter((r) => r.table === "shot_guides" && r.columns.startsWith("id, name, status")).length;
      const first = lists();
      await vi.advanceTimersByTimeAsync(4100);
      await waitFor(() => expect(lists()).toBeGreaterThan(first));
      // the render ends: the next read shows it, its report is read once, and no further read follows
      db.tables.shot_guides = [guide({ status: "complete", rendered_revision: 1, last_job_id: "j1", clip_path: "u/p/guides/g1/j1/guide.mp4", report: stored("u/p/guides/g1/j1", null) })];
      db.tables.edit_renders = [];
      await vi.advanceTimersByTimeAsync(4100);
      await waitFor(() => expect(screen.getByTestId("setup-shot-guide-row").getAttribute("data-state")).toBe("complete"));
      await screen.findByTestId("setup-shot-guide-warnings");
      const settled = db.reads.length;
      await vi.advanceTimersByTimeAsync(12_500);
      expect(db.reads.length).toBe(settled);
      expect(db.reads.filter((r) => r.columns === "rendered_revision, clip_path, report")).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a second render of the same spec revision when it ends: its own clip and its own warnings", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const first = stored("u/p/guides/g1/j1", null);
      const rendered = { rendered_revision: 1, clip_path: "u/p/guides/g1/j1/guide.mp4", report: first };
      db.tables.shot_guides = [guide({ status: "complete", last_job_id: "j1", ...rendered })];
      db.rpcAnswer = { data: "j2", error: null };
      db.onRpc = () => {
        db.tables.shot_guides = [guide({ status: "queued", last_job_id: "j2", ...rendered, updated_at: "2026-12-10T22:05:00Z" })];
        db.tables.edit_renders = [{ id: "j2", status: "queued", progress: 0, error: null }];
      };
      show();
      const clip = () => screen.queryByTestId("setup-shot-guide-clip")?.getAttribute("src");
      await waitFor(() => expect(clip()).toBe("https://signed.test/u/p/guides/g1/j1/guide.mp4"));
      expect(screen.getByTestId("setup-shot-guide-warnings").getAttribute("data-count")).toBe("3");
      const player = screen.getByTestId("setup-shot-guide-clip");
      const again = screen.getByTestId("setup-shot-guide-queue");
      expect(again.textContent).toMatch(/Render guide again/);
      fireEvent.click(again);
      await waitFor(() => expect(screen.getByTestId("setup-shot-guide-row").getAttribute("data-state")).toBe("queued"));
      // while the second render waits, the first one's clip stays on screen: the same player, not one taken away and put back
      expect(clip()).toBe("https://signed.test/u/p/guides/g1/j1/guide.mp4");
      expect(screen.getByTestId("setup-shot-guide-clip")).toBe(player);

      // the second render ends: the same spec revision, the new job's file, another report
      const second = stored("u/p/guides/g1/j2", null) as Row;
      second.people = (second.people as Row[]).filter((p) => p.kind === "stand_in");
      db.tables.shot_guides = [guide({ status: "complete", last_job_id: "j2", rendered_revision: 1, clip_path: "u/p/guides/g1/j2/guide.mp4", report: second, updated_at: "2026-12-10T22:06:00Z" })];
      db.tables.edit_renders = [{ id: "j2", status: "complete", progress: 1, error: null }];
      await vi.advanceTimersByTimeAsync(4100);
      await waitFor(() => expect(clip()).toBe("https://signed.test/u/p/guides/g1/j2/guide.mp4"));
      expect(screen.getByTestId("setup-shot-guide-row").getAttribute("data-state")).toBe("complete");
      expect(screen.getByTestId("setup-shot-guide-warnings").textContent).toBe("The guide rendered 12 frames with nothing to warn about.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops waiting on a render whose job is gone, says so, and lets the guide be rendered or changed", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      db.tables.shot_guides = [guide({ id: "g2", name: "Names no job", status: "rendering", last_job_id: null }), guide({ status: "queued", last_job_id: "j-lost" })];
      db.tables.edit_renders = [];
      show();
      const rows = await screen.findAllByTestId("setup-shot-guide-row");
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(row.getAttribute("data-state")).toBe("failed");
        expect(within(row).getByTestId("setup-shot-guide-state").textContent).toBe("Its render is gone: the job is not in the queue any more. Nothing was rendered. Render it again.");
        expect((within(row).getByTestId("setup-shot-guide-queue") as HTMLButtonElement).disabled).toBe(false);
        expect((within(row).getByTestId("setup-shot-guide-edit") as HTMLButtonElement).disabled).toBe(false);
        expect(within(row).getByTestId("setup-shot-guide-queue-help").textContent).toBe("$0. Rendered on your Studio. Nothing is generated.");
      }
      // nothing is waited for: the list is not read again
      const settled = db.reads.length;
      await vi.advanceTimersByTimeAsync(12_500);
      expect(db.reads.length).toBe(settled);
      // and it can be rendered again
      db.rpcAnswer = { data: "j9", error: null };
      fireEvent.click(within(rows[1]).getByTestId("setup-shot-guide-queue"));
      await waitFor(() => expect(db.rpc).toEqual([{ fn: "queue_shot_guide", args: { p_guide_id: "g1" } }]));
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers Mask him in on a guide with his take on a card, and on no other; it reads nothing until it is opened", async () => {
    db.tables.shot_guides = [guide({ id: "g2", name: "Hall walk", spec: standInsOnly }), guide({ id: "g1" })];
    show();
    const rows = await screen.findAllByTestId("setup-shot-guide-row");
    expect(rows.map((r) => within(r).queryByTestId("setup-mask-in-open")?.textContent ?? null)).toEqual([null, "Mask him in"]);
    expect(db.reads.map((r) => r.table)).not.toContain("mask_ins");
    fireEvent.click(within(rows[1]).getByTestId("setup-mask-in-open"));
    expect((await within(rows[1]).findByTestId("setup-mask-in-empty")).textContent).toBe("No mask-in of this guide yet.");
    expect(within(rows[1]).getByTestId("setup-mask-in").getAttribute("data-guide-id")).toBe("g1");
    expect(screen.getByTestId("setup-shot-guides").textContent).not.toMatch(/3D|approved|verified/i);
  });

  it("never writes a signed link to the console", async () => {
    const spies = (["log", "info", "warn", "error", "debug", "trace"] as const).map((method) => vi.spyOn(console, method).mockImplementation(() => undefined));
    try {
      db.tables.shot_guides = [
        guide({ id: "g3", status: "complete", rendered_revision: 1, last_job_id: "j3", clip_path: "u/p/guides/g3/j3/guide.mp4", report: stored("u/p/guides/g3/j3", "a9") }),
        guide({ id: "g2", status: "complete", rendered_revision: 1, last_job_id: "j2", clip_path: "u/p/guides/g2/j2/guide.mp4", report: stored("u/p/guides/g2/j2", null) }),
      ];
      db.tables.project_assets.push({ id: "a9", project_id: "p1", asset_type: "edited_clip", file_url: "u/p/guides/g3/j3/guide_song.mp4", metadata_json: { bucket: "project-exports" } });
      show();
      await waitFor(() => expect(screen.getAllByTestId("setup-shot-guide-clip").map((v) => v.getAttribute("src"))).toEqual(["https://signed.test/u/p/guides/g3/j3/guide_song.mp4", "https://signed.test/u/p/guides/g2/j2/guide.mp4"]));
      const said = spies.flatMap((spy) => spy.mock.calls.flat()).map((v) => (typeof v === "string" ? v : (JSON.stringify(v) ?? String(v))));
      expect(said.filter((line) => /signed\.test|token=/.test(line))).toEqual([]);
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});
