import { readFileSync } from "node:fs";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { acceptMaskIn, maskInMatchesJob } from "../../../supabase/functions/_shared/maskInJob.ts";
import { CONTACT_FINISH_WORDS, MASK_IN_LIMIT_LINE, MASK_IN_WORDS, MATCH_WORDS, MATTE_SHAPES_WORDS, PLATE_FINISH_WORDS, RELIGHT_WORDS, SHADOW_BASE_FINISH_WORDS, SKY_FINISH_WORDS } from "@/lib/storyboard/maskInJob";
import { MaskInPanel } from "./MaskInPanel";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  rpc: [] as { fn: string; args: unknown }[],
  rpcAnswer: { data: "j-new" as unknown, error: null as { message: string } | null },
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

// one real run's `complete` body on synthetic media, kept by workers/blender/maskInJob.test.ts
const kept = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBody.json", "utf8")) as { spec: Row; plateAssetId: string; maskIn: Row };
const PLATE = kept.plateAssetId;
const people = kept.spec.people as Row[];
const JOB = "00000000-0000-4000-8000-00000000000b";
const bound = maskInMatchesJob({ id: "m1", guide_id: "00000000-0000-4000-8000-00000000000a", shot_id: String(kept.spec.shot_id), spec_revision: 2, plate_asset_id: PLATE, options: {}, status: "rendering", job_id: JOB }, JOB);
if (!bound.ok) throw new Error(bound.error);
const accepted = acceptMaskIn(kept.maskIn, kept.spec, bound);
if (!accepted.ok) throw new Error(accepted.error);
const FOLDER = "u/p/guides/g1/mask-ins/j1";
/** The report as AVT stores it: its own numbers, and where the files were filed. */
const stored = (songCopy: string | null) => ({
  ...accepted.value.report,
  outputs: { bucket: "project-exports", clip: { path: `${FOLDER}/mask_in.mp4`, asset_id: "a1" }, stills: [{ label: "head_closest", frame: 6, path: `${FOLDER}/still_head_closest.png`, asset_id: "a5" }, { label: "head_outline_touched", frame: 6, path: `${FOLDER}/still_head_closest_outline_touched.png`, asset_id: "a6" }], song_copy_asset_id: songCopy },
});
const maskIn = (over: Row = {}): Row => ({ id: "m1", project_id: "p1", guide_id: "g1", spec_revision: 2, plate_asset_id: PLATE, options: {}, status: "queued", error: null, job_id: "j1", created_at: "2026-12-10T22:00:00Z", updated_at: "2026-12-10T22:00:00Z", ...over });

function show(over: { people?: unknown; specRevision?: number } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MaskInPanel projectId="p1" guideId="g1" people={over.people ?? people} specRevision={over.specRevision ?? 2} />
    </QueryClientProvider>,
  );
}
const open = () => fireEvent.click(screen.getByTestId("setup-mask-in-open"));
const typePlate = (value: string) => fireEvent.change(screen.getByTestId("setup-mask-in-plate"), { target: { value } });

beforeEach(() => {
  db.tables = { mask_ins: [], edit_renders: [], project_assets: [{ id: PLATE, project_id: "p1", asset_type: "generated_clip", file_url: "u/p/generated/plate.mp4" }] };
  db.rpc = [];
  db.rpcAnswer = { data: "j-new", error: null };
  db.onRpc = null;
  db.deleted = [];
  db.reads = [];
});

describe("Mask him in, on a guide's row", () => {
  it("is one button until it is asked for, and reads nothing before that", async () => {
    show();
    expect(screen.getByTestId("setup-mask-in-open").textContent).toBe("Mask him in");
    expect(screen.queryByTestId("setup-mask-in")).toBeNull();
    await Promise.resolve();
    expect(db.reads).toEqual([]);
    open();
    expect(screen.getByTestId("setup-mask-in-words").textContent).toBe(MASK_IN_WORDS);
    // the limit line, once: no model, nothing of him generated, resampled once, the outline band, the measured numbers
    const limit = screen.getByTestId("setup-mask-in-limit").textContent ?? "";
    expect(limit).toBe(MASK_IN_LIMIT_LINE);
    expect(limit).toMatch(/^No model touches him and nothing of him is generated\. His take is resampled once by this job \(the card pass\)\./);
    expect(limit).toMatch(/half a pixel off the grid it keeps 0% of detail 1 pixel wide, 71% of 2 pixels and 87% of 4/);
    expect(screen.getAllByTestId("setup-mask-in-limit")).toHaveLength(1);
    expect((await screen.findByTestId("setup-mask-in-empty")).textContent).toBe("No mask-in of this guide yet.");
    // the list is read without any report
    expect(db.reads.find((r) => r.table === "mask_ins")!.columns).not.toMatch(/report/);
    expect(screen.getByTestId("setup-mask-in-queue-help").textContent).toBe("$0. Rendered on your Studio through this guide at spec revision 2. Nothing is generated.");
    // the plate numbers are said for what they are beside their inputs
    expect(screen.getByTestId("setup-mask-in-plate-finish-help").textContent).toBe(PLATE_FINISH_WORDS);
    expect(screen.getByTestId("setup-mask-in-plate-finish-help").textContent).toMatch(/It falls on one flat ground plane at the height of his contact/);
    expect(screen.getByTestId("setup-mask-in-plate-finish-help").textContent).not.toMatch(/3D|approved|verified|plain set/i);
    // the sky numbers are said for what they are: a colour shift on the plate that draws no clouds; an empty sky colour reads "none"
    expect(screen.getByTestId("setup-mask-in-sky-help").textContent).toBe(SKY_FINISH_WORDS);
    expect(screen.getByTestId("setup-mask-in-sky-help").textContent).toMatch(/It shifts colour\. It does not draw clouds/);
    expect(screen.getByTestId("setup-mask-in-sky-help").textContent).not.toMatch(/3D|approved|verified/i);
    expect(["sky_r", "sky_g", "sky_b", "sky_amount", "sky_reach"].map((key) => (screen.getByTestId(`setup-mask-in-finish-${key}`) as HTMLInputElement).placeholder)).toEqual(["none", "none", "none", "0", "26"]);
    // the amount's grey number is what an empty amount is: 0 with no colour typed, 1 once all three are
    for (const [key, value] of [["sky_r", "0.748"], ["sky_g", "0.782"]]) fireEvent.change(screen.getByTestId(`setup-mask-in-finish-${key}`), { target: { value } });
    expect((screen.getByTestId("setup-mask-in-finish-sky_amount") as HTMLInputElement).placeholder).toBe("0");
    fireEvent.change(screen.getByTestId("setup-mask-in-finish-sky_b"), { target: { value: "0.821" } });
    expect((screen.getByTestId("setup-mask-in-finish-sky_amount") as HTMLInputElement).placeholder).toBe("1");
    for (const key of ["sky_r", "sky_g", "sky_b"]) fireEvent.change(screen.getByTestId(`setup-mask-in-finish-${key}`), { target: { value: "" } });
    expect((screen.getByTestId("setup-mask-in-finish-sky_amount") as HTMLInputElement).placeholder).toBe("0");
    expect(screen.getByTestId("setup-mask-in-finish").querySelector("summary")?.textContent).toMatch(/the shadow, the contact shadow and the shadow base are off at 0, and the sky is left as it is unless a sky colour is given; matched to the scene, a number shown as "scene" is the set's light record's and a scene gain shown as "computed" is worked out for this plate from its own sky and the scene's\)$/);
    // the matte shapes are said for what they are: not tracked, typed through the tool, no drawing here yet
    expect(screen.getByTestId("setup-mask-in-matte-shapes-help").textContent).toBe(MATTE_SHAPES_WORDS);
    // named for what it is: nothing here is called 3D, and nothing is called approved
    expect(screen.getByTestId("setup-mask-in").textContent).not.toMatch(/3D|approved|verified/i);
    fireEvent.click(screen.getByTestId("setup-mask-in-close"));
    expect(screen.queryByTestId("setup-mask-in")).toBeNull();
  });

  it("queues through the owner's door with the guide, the plate and only the options that were changed, then follows the job", async () => {
    db.onRpc = (_fn, args) => {
      db.tables.mask_ins = [maskIn({ plate_asset_id: args.p_plate_asset_id, options: args.p_options, job_id: "j-new" })];
      db.tables.edit_renders = [{ id: "j-new", status: "rendering", progress: 0.5, error: null }];
    };
    show();
    open();
    await screen.findByTestId("setup-mask-in-empty");
    typePlate(` ${PLATE.toUpperCase()} `);
    fireEvent.change(screen.getByTestId("setup-mask-in-frame-map"), { target: { value: "index" } });
    fireEvent.change(screen.getByTestId("setup-mask-in-take-frame-map"), { target: { value: "index" } });
    fireEvent.change(screen.getByTestId("setup-mask-in-finish-grain"), { target: { value: "0" } });
    fireEvent.click(screen.getByTestId("setup-mask-in-queue"));
    await waitFor(() => expect(db.rpc).toEqual([{ fn: "queue_mask_in", args: { p_guide_id: "g1", p_plate_asset_id: PLATE, p_options: { frame_map: "index", take_frame_map: "index", finish: { grain: 0 } } } }]));
    const row = await screen.findByTestId("setup-mask-in-row");
    expect(row.getAttribute("data-state")).toBe("rendering");
    expect(within(row).getByTestId("setup-mask-in-state").textContent).toBe("The Studio is laying him over the plate (50%)…");
    expect(within(row).getByTestId("setup-mask-in-badge").textContent).toBe("rendering");
    expect(screen.queryByTestId("setup-mask-in-error")).toBeNull();
  });

  it("matches the scene with one switch, and names a relight's two passes only when they are typed: the door is asked with just that", async () => {
    const NORMAL = "00000000-0000-4000-8000-0000000000e1";
    const BASE = "00000000-0000-4000-8000-0000000000e2";
    show();
    open();
    await screen.findByTestId("setup-mask-in-empty");
    // off until asked, and said for what each is
    expect((screen.getByTestId("setup-mask-in-match") as HTMLInputElement).checked).toBe(false);
    expect(screen.getByTestId("setup-mask-in-match-help").textContent).toBe(MATCH_WORDS);
    expect(screen.getByTestId("setup-mask-in-relight-help").textContent).toBe(RELIGHT_WORDS);
    expect(screen.getByTestId("setup-mask-in-contact-help").textContent).toBe(CONTACT_FINISH_WORDS);
    // his shadow carried up to his base: its own input with its bounds, and what it does said beside it
    expect(screen.getByTestId("setup-mask-in-finish-shadow_base").closest("label")?.textContent).toBe("shadow base (0 to 0.25)");
    expect(screen.getByTestId("setup-mask-in-shadow-base-help").textContent).toBe(SHADOW_BASE_FINISH_WORDS);
    expect(SHADOW_BASE_FINISH_WORDS).toMatch(/^Shadow base carries his shadow up to his base where his base is not level in his take/);
    expect(SHADOW_BASE_FINISH_WORDS).toMatch(/as a share of his shown width \(the width of his whole matte on that frame, arms included: size it for the frame on which his matte is least wide\)\. It needs the shadow on\./);
    expect(SHADOW_BASE_FINISH_WORDS).toMatch(/It changes his shadow only under the lowest pixel of his matte in a column \(the factor is changed at no pixel where his matte is 0\.5 or more; his soft edge and the wrap band show the darker plate, as with his shadow itself\), and is not taken from the set's light record\./);
    expect(SHADOW_BASE_FINISH_WORDS).not.toMatch(/no pixel inside his matte|darkness his shadow has where it starts/);
    expect((screen.getByTestId("setup-mask-in-finish-shadow") as HTMLInputElement).placeholder).toBe("0");
    // the one-call path: the plate and the switch
    typePlate(PLATE);
    fireEvent.click(screen.getByTestId("setup-mask-in-match"));
    expect((screen.getByTestId("setup-mask-in-finish-shadow") as HTMLInputElement).placeholder).toBe("scene");
    expect((screen.getByTestId("setup-mask-in-finish-contact") as HTMLInputElement).placeholder).toBe("scene");
    expect((screen.getByTestId("setup-mask-in-finish-scene_gain_g") as HTMLInputElement).placeholder).toBe("computed");
    expect((screen.getByTestId("setup-mask-in-finish-wrap") as HTMLInputElement).placeholder).toBe("0.15");
    fireEvent.click(screen.getByTestId("setup-mask-in-queue"));
    await waitFor(() => expect(db.rpc).toEqual([{ fn: "queue_mask_in", args: { p_guide_id: "g1", p_plate_asset_id: PLATE, p_options: { match: true } } }]));
    // with the take not yet lit for the scene: the two passes, where their crop sits and the take's lens
    db.rpc.length = 0;
    const typed: Record<string, string> = { normal_asset_id: NORMAL.toUpperCase(), base_colour_asset_id: BASE, crop_x: "40", crop_y: "30", take_focal_px: "320" };
    for (const [key, value] of Object.entries(typed)) fireEvent.change(screen.getByTestId(`setup-mask-in-relight-${key}`), { target: { value } });
    fireEvent.click(screen.getByTestId("setup-mask-in-queue"));
    await waitFor(() => expect(db.rpc).toEqual([{ fn: "queue_mask_in", args: { p_guide_id: "g1", p_plate_asset_id: PLATE, p_options: { relight: { normal_asset_id: NORMAL, base_colour_asset_id: BASE, crop_x: 40, crop_y: 30, take_focal_px: 320 }, match: true } } }]));
    // a relight half typed is said before the door, in the shared check's words
    db.rpc.length = 0;
    fireEvent.change(screen.getByTestId("setup-mask-in-relight-take_focal_px"), { target: { value: "" } });
    fireEvent.click(screen.getByTestId("setup-mask-in-queue"));
    const said = [...(await screen.findByTestId("setup-mask-in-error")).querySelectorAll("li")].map((li) => li.textContent);
    expect(said).toEqual(["options.relight.take_focal_px must be a number from 100 to 200000: his take's lens, in pixels of his take's picture."]);
    expect(db.rpc).toEqual([]);
  });

  it("says before the door when the plate is not an id, is not in this project, or is not a video, and when a number is out of bounds", async () => {
    show();
    open();
    await screen.findByTestId("setup-mask-in-empty");
    const said = async () => [...(await screen.findByTestId("setup-mask-in-error")).querySelectorAll("li")].map((li) => li.textContent);
    fireEvent.click(screen.getByTestId("setup-mask-in-queue"));
    expect(await said()).toEqual(["Give the plate: the id of a video in this project."]);
    typePlate("/Volumes/T7/plate.mp4");
    fireEvent.click(screen.getByTestId("setup-mask-in-queue"));
    expect(await said()).toEqual(["The plate is named by its asset id (a uuid), not by a file name, a path or a link."]);
    typePlate(PLATE);
    fireEvent.change(screen.getByTestId("setup-mask-in-finish-wrap"), { target: { value: "0.5" } });
    fireEvent.click(screen.getByTestId("setup-mask-in-queue"));
    expect(await said()).toEqual(["options.finish.wrap must be between 0 and 0.15."]);
    fireEvent.change(screen.getByTestId("setup-mask-in-finish-wrap"), { target: { value: "" } });
    db.tables.project_assets = [{ id: PLATE, project_id: "p2", asset_type: "generated_clip" }];
    fireEvent.click(screen.getByTestId("setup-mask-in-queue"));
    await waitFor(async () => expect((await said())[0]).toMatch(/was not found in this project\. A plate is a video in this project/));
    db.tables.project_assets = [{ id: PLATE, project_id: "p1", asset_type: "reference_image" }];
    fireEvent.click(screen.getByTestId("setup-mask-in-queue"));
    await waitFor(async () => expect((await said())[0]).toMatch(/is not a video \(it is reference image\)/));
    expect(db.rpc).toEqual([]);
  });

  it("shows the database's refusal word for word", async () => {
    db.rpcAnswer = { data: null, error: { message: "this guide already has 40 mask-ins. Delete one first." } };
    show();
    open();
    await screen.findByTestId("setup-mask-in-empty");
    typePlate(PLATE);
    fireEvent.click(screen.getByTestId("setup-mask-in-queue"));
    expect((await screen.findByTestId("setup-mask-in-error")).textContent).toBe("this guide already has 40 mask-ins. Delete one first.");
  });

  it("offers no form on a guide that does not have exactly one take card, and says why", async () => {
    show({ people: [...people, { ...people.find((p) => p.kind === "take_card"), name: "him2" }] });
    open();
    expect(screen.getByTestId("setup-mask-in-guide-refusal").textContent).toMatch(/^A mask-in lays one take card over a plate, and this guide has 2\./);
    expect(screen.queryByTestId("setup-mask-in-form")).toBeNull();
  });

  it("for a rendered one plays its clip, shows his head at the closest frame, the proof, and what there is to know", async () => {
    db.tables.mask_ins = [
      maskIn({ id: "m3", status: "failed", options: { matte_shapes: [{ op: "cut", polygon: [[0, 0], [10, 0], [10, 10]], feather: 1 }] }, error: "the plate has 4 frames and the guide needs plate frames 1 to 6 (6 guide frames, one each). A mask-in does not hold, loop or stretch a plate.", job_id: "j3", created_at: "2026-12-10T23:00:00Z" }),
      maskIn({ id: "m2", status: "complete", job_id: "j2", clip_path: `${FOLDER}/mask_in.mp4`, report: stored("a9"), created_at: "2026-12-10T22:30:00Z" }),
      maskIn({ id: "m1", status: "complete", spec_revision: 1, plate_asset_id: null, clip_path: `${FOLDER}/mask_in.mp4`, report: stored(null) }),
    ];
    db.tables.project_assets.push({ id: "a9", project_id: "p1", asset_type: "edited_clip", file_url: `${FOLDER}/mask_in_song.mp4`, metadata_json: { bucket: "project-exports", song_review_copy: true } });
    show();
    open();
    const rows = await screen.findAllByTestId("setup-mask-in-row");
    // a row whose options gave his matte shapes says so in one line; a row with none says nothing of shapes
    expect(within(rows[0]).getByTestId("setup-mask-in-row-shapes").textContent).toBe("1 hand-given shape on his matte (1 cut), not tracked; his take's colour pixels are not changed.");
    expect(within(rows[1]).queryByTestId("setup-mask-in-row-shapes")).toBeNull();
    expect(rows.map((r) => [r.getAttribute("data-mask-in-id"), r.getAttribute("data-state")])).toEqual([
      ["m3", "failed"],
      ["m2", "complete"],
      ["m1", "complete"],
    ]);
    expect(within(rows[0]).getByTestId("setup-mask-in-state").textContent).toBe("Failed. the plate has 4 frames and the guide needs plate frames 1 to 6 (6 guide frames, one each). A mask-in does not hold, loop or stretch a plate.");
    expect(within(rows[0]).queryByTestId("setup-mask-in-render")).toBeNull();
    expect(within(rows[1]).getByTestId("setup-mask-in-state").textContent).toBe("Rendered. The clip below is a draft: not selected, not judged, not the final picture.");

    // the copy with the song under it plays with its sound; the silent clip plays muted
    const song = (await within(rows[1]).findByTestId("setup-mask-in-clip")) as HTMLVideoElement;
    await waitFor(() => expect(song.getAttribute("src")).toBe(`https://signed.test/${FOLDER}/mask_in_song.mp4`));
    expect(song.getAttribute("data-sound")).toBe("song");
    expect(song.muted).toBe(false);
    const silent = (await within(rows[2]).findByTestId("setup-mask-in-clip")) as HTMLVideoElement;
    expect(silent.getAttribute("src")).toBe(`https://signed.test/${FOLDER}/mask_in.mp4`);
    expect(silent.muted).toBe(true);
    // the outline check: his head where his face is widest
    const head = (await within(rows[1]).findByTestId("setup-mask-in-head")) as HTMLImageElement;
    expect(head.getAttribute("src")).toBe(`https://signed.test/${FOLDER}/still_head_closest.png`);
    expect(rows[1].textContent).toMatch(/His head where his face is widest \(frame 6\), cut from the frame and not resized\. Look at his outline here\./);
    // the proof, in the report's own number
    const proof = within(rows[1]).getByTestId("setup-mask-in-proof");
    expect(proof.getAttribute("data-levels")).toBe("0");
    expect(proof.textContent).toMatch(/^Proof: deep inside his matte \(alpha 1, eroded \d+ to \d+ px, past the outline finish's reach; \d+ pixels on 6 of 6 frames\) the pre-grain frames read back from disk differ from the card pass's frames by 0 of 255 levels; the card pass sized and positioned his take to follow the camera, which resamples it once, the outline finish changed up to \d+ of 255 levels in a band [\d.]+ px inside his outline, and one grain and one encode follow\.$/);
    expect(proof.textContent).not.toMatch(/his own take|the picture/);
    // what the job did to his pixels, and at what scale he is shown
    const his = [...within(rows[1]).getByTestId("setup-mask-in-his-pixels").querySelectorAll("li")].map((li) => li.textContent ?? "");
    expect(his[0]).toMatch(/^No model touches him and nothing of him is generated\. His take is resampled once by this job/);
    expect(his.join(" ")).toMatch(/The outline step changed his pixels by up to \d+ of 255 levels in a band reaching [\d.]+ px inside his outline/);
    expect(his.at(-1)).toMatch(/^One pixel of his take covers [\d.]+ frame pixels on the first frame, [\d.]+ on the last, and [\d.]+ where his face is widest \(frame 6\)\. The picture is 720 by 1280, the guide's size, and no larger\.$/);
    // the marked still: the same crop, with what the outline step touched counted
    const marked = (await within(rows[1]).findByTestId("setup-mask-in-outline-touched")) as HTMLImageElement;
    expect(marked.getAttribute("src")).toBe(`https://signed.test/${FOLDER}/still_head_closest_outline_touched.png`);
    expect(within(rows[1]).getByTestId("setup-mask-in-outline-touched-words").textContent).toMatch(/^The same crop with every pixel the outline step touched marked magenta: [\d,]+ pixels, \d+ of them inside him and not at his outer edge\. There, edge pixels take the colour of his own neighbouring pixels\. A check picture, not a frame of the clip\.$/);
    expect(rows[1].textContent).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
    const warned = within(rows[1]).getByTestId("setup-mask-in-warnings");
    expect(warned.querySelector("p")?.textContent).toBe(accepted.value.headline);
    expect([...warned.querySelectorAll("li")].map((li) => li.textContent)).toEqual(accepted.value.warnings);
    const facts = [...within(rows[1]).getByTestId("setup-mask-in-facts").querySelectorAll("li")].map((li) => li.textContent);
    expect(facts[0]).toBe("Plate frames 1 to 6 are shown on guide frames 1 to 6, one each, by frame number.");
    expect(facts.join(" ")).toMatch(/resized once from 540 by 960 to the guide's 720 by 1280 with ffmpeg's bicubic scaler\. No model\./);
    expect(facts.join(" ")).toMatch(/His face is \d+ px wide on the first frame/);
    expect(facts.at(-1)).toBe("Finish as run: edge colour 3, edge tween 6, wrap 0.15, grain 1.7, grain size 0.9, vignette 0, matte floor 0, matte ceiling 1, scene gain r 1, scene gain g 1, scene gain b 1, shadow 0, shadow soft 4, contact 0, shadow base 0, the plate's sky as it is.");
    // a mask-in of an older revision of the guide, and one whose plate has since been deleted, say so
    expect(within(rows[2]).getByTestId("setup-mask-in-older").textContent).toBe("The guide has been saved since (it is at spec revision 2). This is the move as it was at revision 1.");
    expect(rows[2].textContent).toMatch(/Plate deleted since, guide at spec revision 1/);
    expect(within(rows[1]).queryByTestId("setup-mask-in-older")).toBeNull();
    expect(screen.getByTestId("setup-mask-in").textContent).not.toMatch(/3D|approved|verified/i);
  });

  it("deletes a mask-in only after a yes in the app's own dialog", async () => {
    db.tables.mask_ins = [maskIn({ status: "failed", error: "x" })];
    show();
    open();
    fireEvent.click(await screen.findByTestId("setup-mask-in-delete"));
    expect(db.deleted).toEqual([]);
    fireEvent.click(await screen.findByTestId("setup-mask-in-delete-yes"));
    await waitFor(() => expect(db.deleted).toEqual(["m1"]));
    expect((await screen.findByTestId("setup-mask-in-empty")).textContent).toBe("No mask-in of this guide yet.");
  });

  it("stops waiting on a mask-in whose job is gone, and says so", async () => {
    db.tables.mask_ins = [maskIn({ status: "rendering" })];
    show();
    open();
    const row = await screen.findByTestId("setup-mask-in-row");
    expect(row.getAttribute("data-state")).toBe("failed");
    expect(within(row).getByTestId("setup-mask-in-state").textContent).toBe("Its render is gone: the job is not in the queue any more. Nothing was rendered. Queue it again.");
  });

  it("never writes a signed link to the console", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    db.tables.mask_ins = [maskIn({ status: "complete", clip_path: `${FOLDER}/mask_in.mp4`, report: stored(null) })];
    show();
    open();
    await screen.findByTestId("setup-mask-in-clip");
    for (const spy of spies) {
      expect(JSON.stringify(spy.mock.calls)).not.toMatch(/signed\.test|token=/);
      spy.mockRestore();
    }
  });
});
