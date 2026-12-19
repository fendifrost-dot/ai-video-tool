import { describe, expect, it } from "vitest";
import { TABLE_NOTES, TOOLS } from "./contract.ts";
import { KNOWN_TABLES } from "./catalog.generated.ts";
import { SHOT_GUIDE_TOOLS, SHOT_GUIDE_TOOL_NAMES, runShotGuideTool } from "./shotGuideHandlers.ts";
import { acceptShotGuide } from "../_shared/shotGuideJob.ts";
// the spec and the report a render of it would write, shared with the worker's own tests
import { MATTE_ID, SET_ID, SHOT_ID, TAKE_ID, guideReport, guideSpec, guideTakes, leavingOut } from "../../../workers/blender/__fixtures__/shotGuideReport.mjs";

const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const OTHER_PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc4";
const GUIDE = "7d1b3f0e-52a4-4a0e-9a53-0f6f5c1f6a21";
const OLDER = "7d1b3f0e-52a4-4a0e-9a53-0f6f5c1f6a22";
const JOB = "19da2f19-52db-40c0-9a71-68acea0580e5";
const A = "a".repeat(64);

type Row = Record<string, unknown>;

/** A user client over fixed tables. It records what was selected and which doors were called, in order. */
function fakeUser(tables: Record<string, Row[]>, rpcResult: { data: unknown; error: { message: string } | null } = { data: GUIDE, error: null }) {
  const calls: { fn: string; args: Row }[] = [];
  const selects: { table: string; columns: string; limit: number | null; eq: [string, unknown][] }[] = [];
  const user = {
    calls,
    selects,
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const seen = { table, columns: "", limit: null as number | null, eq: [] as [string, unknown][] };
      selects.push(seen);
      const q = {
        select: (columns: string) => ((seen.columns = columns), q),
        eq: (key: string, value: unknown) => {
          seen.eq.push([key, value]);
          rows = rows.filter((r) => r[key] === value);
          return q;
        },
        in: (key: string, values: unknown[]) => {
          rows = rows.filter((r) => values.includes(r[key]));
          return q;
        },
        order: (key: string, opts: { ascending: boolean }) => {
          rows = [...rows].sort((a, b) => String(a[key]).localeCompare(String(b[key])) * (opts.ascending ? 1 : -1));
          return q;
        },
        limit: (n: number) => {
          seen.limit = n;
          rows = rows.slice(0, n);
          return q;
        },
        maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
        then: (resolve: (v: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
      };
      return q;
    },
    async rpc(fn: string, args: Row) {
      calls.push({ fn, args });
      return rpcResult;
    },
  };
  return user;
}

const spec = guideSpec();
const setRow = { id: SET_ID, project_id: PID, name: "Meditate terrace", plan_revision: 3 };
const shotRow = { id: SHOT_ID, project_id: PID };
const files = {
  clip: { sha256: A, bytes: 400_000 },
  report: { sha256: A, bytes: 30_000 },
  stills: ["first", "middle", "last"].map((label, i) => ({ label, frame: [1, 6, 12][i], sha256: A, bytes: 9000 })),
};
// the report as the worker API keeps it, with where its files were filed
const accepted = acceptShotGuide({ report: guideReport(spec), files, takes: guideTakes(spec) }, spec);
if (!accepted.ok) throw new Error(accepted.error);
const report = {
  ...accepted.value.report,
  outputs: {
    bucket: "project-exports",
    clip: { path: "u/p/guides/g/j/guide.mp4", asset_id: "00000000-0000-4000-8000-0000000000a1" },
    report: "u/p/guides/g/j/report.json",
    stills: [{ label: "first", frame: 1, path: "u/p/guides/g/j/still_first.png", asset_id: "00000000-0000-4000-8000-0000000000a2" }],
    song_copy_asset_id: "00000000-0000-4000-8000-0000000000a3",
  },
};
const guideRow = {
  id: GUIDE,
  project_id: PID,
  name: "B1 push in",
  status: "complete",
  error: null,
  shot_id: SHOT_ID,
  set_id: SET_ID,
  spec,
  spec_revision: 2,
  rendered_revision: 2,
  last_job_id: JOB,
  clip_path: "u/p/guides/g/j/guide.mp4",
  report,
  created_at: "2026-12-10T12:00:00Z",
  updated_at: "2026-12-10T12:09:00Z",
};
const olderRow = { ...guideRow, id: OLDER, name: "first try", status: "rendering", spec_revision: 1, rendered_revision: null, clip_path: null, report: null, last_job_id: "00000000-0000-4000-8000-0000000000bb", shot_id: "00000000-0000-4000-8000-0000000000dd", created_at: "2026-12-10T09:00:00Z" };
const jobRow = { id: JOB, status: "complete", progress: 1, error: null };
const takeRow = { id: TAKE_ID, project_id: PID, asset_type: "reference_video" };
const matteRow = { id: MATTE_ID, project_id: PID, asset_type: "generated_clip" };
const tables = () => ({ built_sets: [setRow], shots: [shotRow], project_assets: [takeRow, matteRow], shot_guides: [guideRow, olderRow], edit_renders: [jobRow] });

describe("shot guide mcp tools", () => {
  it("are on the server's list, say what a guide is and what it costs, and their table is known", () => {
    expect(SHOT_GUIDE_TOOL_NAMES).toEqual(["shot_guide_save", "shot_guide_get", "queue_shot_guide"]);
    expect(TOOLS.map((t) => t.name)).toEqual(expect.arrayContaining(SHOT_GUIDE_TOOL_NAMES));
    for (const tool of SHOT_GUIDE_TOOLS) {
      expect(tool.description).toMatch(/\$0/);
      // a guide is named for what it is: never the final picture, never an approval
      expect(tool.description).toMatch(/not the final picture/);
      expect(tool.description).not.toMatch(/is approved|verified|photoreal/i);
    }
    const [save, get, queue] = SHOT_GUIDE_TOOLS;
    expect(save.inputSchema.required).toEqual(["project_id", "name", "guide"]);
    expect(save.description).toMatch(/Nothing is rendered by this call/);
    expect(save.description).toMatch(/No framing rule, distance or cap on a move is applied/);
    expect(save.description).toMatch(/720x1280 or 1080x1920 or 1280x720 or 1920x1080; 720x1280 when left out/);
    expect(save.description).toMatch(/1 to 480 at 24 fps/);
    expect(save.description).toMatch(/its limbs do not animate/);
    // the card is said for what it is, with its limit, wherever it is offered
    expect(save.description).toMatch(/It is one flat view, never a 3D figure/);
    expect(save.description).toMatch(/more than 20 degrees off it/);
    expect(save.description).toMatch(/under 96 pixels wide \(a mouth check on a redraw is not valid there\)/);
    expect(save.description).toMatch(/The card shows the take's own pixels unlit: no shading, relight, blur or grade/);
    // a take reaches a guide as two assets of the project, and no other way
    expect(save.description).toMatch(/take_asset_id and matte_asset_id \(two video assets of this project: the take, and its matte as a grey picture/);
    expect(save.description).toMatch(/The two assets are the only way a take reaches a guide: his media is a project asset \(avt_upload_asset, avt_file_asset, or the app's upload\), and a guide names no folder, file, drive or link/);
    expect(save.description).toMatch(/a take and a matte with different counts of frames stop the job, with the two numbers/);
    expect(save.description).toMatch(/a side of at most 3840 pixels/);
    expect(save.description).not.toMatch(/frames_dir|on the Studio, named|\/Volumes/);
    expect(save.description).toMatch(/Those are warnings and change nothing/);
    // a guide may leave objects of its set out of its own render: the field, what it is for, and that nothing is baked
    expect(save.description).toMatch(/set \{id, plan_revision, leave_out\}/);
    expect(save.description).toMatch(/set\.leave_out is optional: a list of at most 20 names, each the name of a top-level object of the set's plan/);
    expect(save.description).toMatch(/a plate guide for a shot where the performer is masked in leaves out the set's own copy of what his take brings \(his cushion\)/);
    expect(save.description).toMatch(/Nothing is left out unless a guide names it\. It changes only this guide's render: the plan is not changed, and no other guide, set build or mask-in reads the list/);
    expect(save.description).toMatch(/a name the plan does not have stops the job and is listed/);
    expect(queue.description).toMatch(/without the top-level objects the guide names in set\.leave_out when it names any/);
    expect(queue.description).toMatch(/a name the plan does not have stops the job and is listed, and a worker older than that field is not handed the job/);
    expect(get.description).toMatch(/render\.set\.left_out names them and counts the drawn objects that removed/);
    expect(get.inputSchema.required).toEqual(["project_id"]);
    expect(get.description).toMatch(/Read only/);
    expect(queue.inputSchema.required).toEqual(["project_id", "guide_id"]);
    expect(queue.description).toMatch(/Studio worker/);
    expect(queue.description).toMatch(/no generation, no paid call/);
    expect(queue.description).toMatch(/The paid generation that would be made from a guide is not part of this job/);
    expect(queue.description).toMatch(/does not open the set's scene file/);
    expect(queue.description).not.toMatch(/Cycles/i);
    // the take reaches the worker from AVT: no tool says a frame has to be on the Studio, or names a folder for it
    expect(queue.description).toMatch(/A take card's take and its matte are two video assets of the project, named by id in the guide: AVT checks both and hands them to the worker when it claims the job/);
    expect(queue.description).toMatch(/No folder on the Studio is read/);
    for (const tool of [save, get, queue]) expect(tool.description).not.toMatch(/frames_dir|have to be on the Studio|on the Studio already|a folder of/);
    expect(KNOWN_TABLES).toContain("shot_guides");
    expect(TABLE_NOTES.shot_guides).toMatch(/guide/);
  });

  it("checks a guide, stores it through the owner's door and reads the revision back", async () => {
    const user = fakeUser({ ...tables(), shot_guides: [{ ...guideRow, status: "draft", spec_revision: 3 }] });
    const out = await runShotGuideTool(user, "shot_guide_save", { project_id: PID, name: "  B1   push in ", guide: spec, guide_id: ` ${GUIDE} `, command: "rm -rf /", status: "complete" });
    expect(user.calls).toEqual([{ fn: "save_shot_guide", args: { p_project_id: PID, p_guide_id: GUIDE, p_name: "B1 push in", p_spec: spec } }]);
    expect(out).toMatchObject({ guide_id: GUIDE, name: "B1 push in", status: "draft", spec_revision: 3, cost_usd: 0, set: { id: SET_ID, name: "Meditate terrace", plan_revision: 3 }, counts: { frames: 12, width: 720, height: 1280, keys: 2, people: 3, stand_ins: 2, take_cards: 1, moving: 1 } });
    expect((out as { next: string }).next).toMatch(/Nothing is rendered yet\. queue_shot_guide/);
    // the set, the shot and the card's two assets are looked for in this project before the door is asked
    expect(user.selects.slice(0, 3).map((s) => [s.table, s.eq])).toEqual([
      ["built_sets", [["id", SET_ID], ["project_id", PID]]],
      ["shots", [["id", SHOT_ID], ["project_id", PID]]],
      ["project_assets", [["project_id", PID]]],
    ]);
    expect(user.selects[2].columns).toBe("id, asset_type");
    // a guide with no take card reads no asset
    const plain = fakeUser(tables());
    await runShotGuideTool(plain, "shot_guide_save", { project_id: PID, name: "B3", guide: guideSpec({ people: [] }) });
    expect(plain.selects.map((s) => s.table)).not.toContain("project_assets");
    // no guide_id makes a new guide
    const fresh = fakeUser(tables());
    await runShotGuideTool(fresh, "shot_guide_save", { project_id: PID, name: "B2", guide: spec });
    expect(fresh.calls[0].args.p_guide_id).toBeNull();
  });

  it("stores a guide that leaves objects of its set out, says where the names are checked, and reads no plan for it", async () => {
    const less = leavingOut(["cushion", "no_such_object"], spec);
    const user = fakeUser({ ...tables(), shot_guides: [{ ...guideRow, status: "draft", spec_revision: 3 }] });
    const out = (await runShotGuideTool(user, "shot_guide_save", { project_id: PID, name: "B1 plate", guide: less, guide_id: GUIDE })) as Row;
    // the guide goes through the door as it was given, list and all
    expect(user.calls).toEqual([{ fn: "save_shot_guide", args: { p_project_id: PID, p_guide_id: GUIDE, p_name: "B1 plate", p_spec: less } }]);
    expect(out.leaves_out).toEqual({ names: ["cushion", "no_such_object"], checked: "not yet: the names are held to the set's plan when the render is claimed. A name the plan does not have stops that job and is listed. Nothing else reads this list, and the plan is not changed." });
    // the save reads the set's id, name and revision as before: no plan is read here, so a wrong name is not known here
    const setRead = user.selects.find((sel) => sel.table === "built_sets")!;
    expect(setRead.columns).toBe("id, name, plan_revision");
    expect(user.selects.filter((sel) => sel.table === "built_sets")).toHaveLength(1);
    // a guide that names none, or an empty list, says nothing of it
    for (const plain of [spec, leavingOut([], spec)]) {
      const again = (await runShotGuideTool(fakeUser(tables()), "shot_guide_save", { project_id: PID, name: "B1", guide: plain })) as Row;
      expect("leaves_out" in again).toBe(false);
    }
    // a list that is not a list of distinct names is refused before the database is asked
    const refused = fakeUser(tables());
    await expect(runShotGuideTool(refused, "shot_guide_save", { project_id: PID, name: "B1", guide: leavingOut(["cushion", "cushion"], spec) })).rejects.toThrow(/^The guide was not stored\. set\.leave_out\[1\] is "cushion", and the list already names it\.$/);
    await expect(runShotGuideTool(refused, "shot_guide_save", { project_id: PID, name: "B1", guide: leavingOut("cushion" as never, spec) })).rejects.toThrow(/^The guide was not stored\. set\.leave_out must be a list of names/);
    // a name no plan object could have is refused at the save: a line break, an angle bracket, a NUL, 41 characters
    for (const name of ["cushion\nrack_L", "cushion\n", "<cushion>", "cushion\u0000", "c".repeat(41), "rack L", ""]) {
      await expect(runShotGuideTool(refused, "shot_guide_save", { project_id: PID, name: "B1", guide: leavingOut([name], spec) })).rejects.toThrow(
        /^The guide was not stored\. set\.leave_out\[0\] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit\.$/,
      );
    }
    expect([refused.calls, refused.selects]).toEqual([[], []]);
  });

  it("reads what a render left out of its set with the rest of the report", async () => {
    const less = leavingOut(["cushion"], spec);
    const kept = acceptShotGuide({ report: guideReport(less), files, takes: guideTakes(less) }, less);
    if (!kept.ok) throw new Error(kept.error);
    const row = { ...guideRow, spec: less, report: { ...kept.value.report, outputs: report.outputs } };
    const out = (await runShotGuideTool(fakeUser({ ...tables(), shot_guides: [row] }), "shot_guide_get", { project_id: PID, guide_id: GUIDE })) as { guide: any };
    expect(out.guide.render.set.left_out).toEqual({ names: ["cushion"], objects: 2, words: "Left out of this render, as the guide asks: cushion. That is 2 drawn objects fewer than the plan lays out. The plan is not changed." });
    expect(out.guide.guide.set.leave_out).toEqual(["cushion"]);
    // it is not a warning: the things to know are the same three
    expect(out.guide.render.warnings).toHaveLength(3);
    // and a guide that left nothing out has no such entry
    const plain = (await runShotGuideTool(fakeUser(tables()), "shot_guide_get", { project_id: PID, guide_id: GUIDE })) as { guide: any };
    expect("left_out" in plain.guide.render.set).toBe(false);
  });

  it("refuses a guide that does not pass, naming each field, before the database is asked", async () => {
    const user = fakeUser(tables());
    const base = { project_id: PID, name: "B1 push in", guide: spec };
    await expect(runShotGuideTool(user, "shot_guide_save", { ...base, guide: guideSpec({ version: 2, frames: 0 }) })).rejects.toThrow(/^The guide was not stored\. version must be 1\. frames must be between 1 and 480/);
    await expect(runShotGuideTool(user, "shot_guide_save", { ...base, guide: guideSpec({ look: { sky: "dusk" } }) })).rejects.toThrow(/guide\.look is not a field of the guide here/);
    await expect(runShotGuideTool(user, "shot_guide_save", { ...base, guide: JSON.stringify(spec) })).rejects.toThrow(/guide is required and must be an object/);
    await expect(runShotGuideTool(user, "shot_guide_save", { ...base, guide: [spec] })).rejects.toThrow(/must be an object/);
    await expect(runShotGuideTool(user, "shot_guide_save", { ...base, guide: undefined })).rejects.toThrow(/guide is required/);
    await expect(runShotGuideTool(user, "shot_guide_save", { ...base, name: "  " })).rejects.toThrow(/name is required/);
    await expect(runShotGuideTool(user, "shot_guide_save", { ...base, name: "x".repeat(81) })).rejects.toThrow(/80 characters/);
    await expect(runShotGuideTool(user, "shot_guide_save", { ...base, guide_id: "../x" })).rejects.toThrow(/guide_id must be a uuid/);
    await expect(runShotGuideTool(user, "shot_guide_save", { ...base, project_id: "nope" })).rejects.toThrow(/project_id must be a uuid/);
    // a guide with many faults names the first twenty and counts the rest
    const many = guideSpec({ frames: 480, camera: { keys: Array.from({ length: 30 }, () => ({})) } });
    await expect(runShotGuideTool(user, "shot_guide_save", { ...base, guide: many })).rejects.toThrow(/And \d+ more\.$/);
    expect(user.calls).toEqual([]);
    expect(user.selects).toEqual([]);
  });

  it("refuses a guide for a set or a shot that is not in this project, or for a plan revision that has moved", async () => {
    const base = { project_id: PID, name: "B1 push in", guide: spec };
    // another project's set (another user's is not readable at all: row level security)
    const elsewhere = fakeUser({ ...tables(), built_sets: [{ ...setRow, project_id: OTHER_PID }] });
    await expect(runShotGuideTool(elsewhere, "shot_guide_save", base)).rejects.toThrow("The guide was not stored. Its built set (set.id) was not found in this project.");
    const noShot = fakeUser({ ...tables(), shots: [{ ...shotRow, project_id: OTHER_PID }] });
    await expect(runShotGuideTool(noShot, "shot_guide_save", base)).rejects.toThrow("The guide was not stored. Its shot (shot_id) was not found in this project.");
    const moved = fakeUser({ ...tables(), built_sets: [{ ...setRow, plan_revision: 4 }] });
    await expect(runShotGuideTool(moved, "shot_guide_save", base)).rejects.toThrow(/It says plan_revision 3 and the set's plan is at revision 4\. Read the plan as it is now \(set_plan_get\)/);
    // a take card's take or matte that is not an asset of this project (another user's is not readable at all), or is not a video
    const noTake = fakeUser({ ...tables(), project_assets: [matteRow] });
    await expect(runShotGuideTool(noTake, "shot_guide_save", base)).rejects.toThrow(`The guide was not stored. him: its take (take_asset_id ${TAKE_ID}) was not found in this project. A take card's take and its matte are each a video asset of this project: add the file to the project (avt_upload_asset), then name its id.`);
    const matteElsewhere = fakeUser({ ...tables(), project_assets: [takeRow, { ...matteRow, project_id: OTHER_PID }] });
    await expect(runShotGuideTool(matteElsewhere, "shot_guide_save", base)).rejects.toThrow(`him: its matte (matte_asset_id ${MATTE_ID}) was not found in this project.`);
    const still = fakeUser({ ...tables(), project_assets: [takeRow, { ...matteRow, asset_type: "reference_image" }] });
    await expect(runShotGuideTool(still, "shot_guide_save", base)).rejects.toThrow(`The guide was not stored. him: its matte (matte_asset_id ${MATTE_ID}) is not a video asset (it is reference_image). A take card's take and its matte are each a video asset of this project.`);
    const song = fakeUser({ ...tables(), project_assets: [{ ...takeRow, asset_type: "audio" }, matteRow] });
    await expect(runShotGuideTool(song, "shot_guide_save", base)).rejects.toThrow(/him: its take \(take_asset_id [0-9a-f-]+\) is not a video asset \(it is audio\)/);
    // an id in another case is the same asset
    const upper = fakeUser(tables());
    const shouting = guideSpec({ people: [{ ...(spec.people as Row[])[0], take_asset_id: TAKE_ID.toUpperCase() }] });
    await expect(runShotGuideTool(upper, "shot_guide_save", { ...base, guide: shouting })).resolves.toMatchObject({ guide_id: GUIDE });
    for (const user of [elsewhere, noShot, moved, noTake, matteElsewhere, still, song]) expect(user.calls).toEqual([]);
    // what the door itself refuses is passed on in its own words
    const door = fakeUser(tables(), { data: null, error: { message: "this guide is being rendered. Wait for the render to end, then save the guide." } });
    await expect(runShotGuideTool(door, "shot_guide_save", base)).rejects.toThrow(/this guide is being rendered/);
  });

  it("queues a render through the owner's door with a guide id and nothing else", async () => {
    const user = fakeUser(tables(), { data: JOB, error: null });
    const out = await runShotGuideTool(user, "queue_shot_guide", { project_id: PID, guide_id: GUIDE, frames: 9000, blender: "/bin/sh", preview: false });
    expect(user.calls).toEqual([{ fn: "queue_shot_guide", args: { p_guide_id: GUIDE } }]);
    expect(out).toMatchObject({ guide_id: GUIDE, job_id: JOB, name: "B1 push in", spec_revision: 2, shot_id: SHOT_ID, set_id: SET_ID, status: "queued", cost_usd: 0 });
    expect((out as { next: string }).next).toMatch(/The result is a guide, not the final picture\.$/);
    // a guide of another project is not found, and the door is not asked
    const other = fakeUser(tables());
    await expect(runShotGuideTool(other, "queue_shot_guide", { project_id: OTHER_PID, guide_id: GUIDE })).rejects.toThrow("shot guide not found in this project");
    expect(other.calls).toEqual([]);
    await expect(runShotGuideTool(fakeUser(tables()), "queue_shot_guide", { project_id: PID })).rejects.toThrow(/guide_id is required/);
    const moved = fakeUser(tables(), { data: null, error: { message: "this guide was written for revision 3 of the set's plan, and the plan is now at revision 4. Save the guide for the plan as it is now, then queue it." } });
    await expect(runShotGuideTool(moved, "queue_shot_guide", { project_id: PID, guide_id: GUIDE })).rejects.toThrow(/the plan is now at revision 4/);
    await expect(runShotGuideTool(fakeUser(tables(), { data: null, error: null }), "queue_shot_guide", { project_id: PID, guide_id: GUIDE })).rejects.toThrow(/no job id came back/);
  });

  it("reads the project's guides newest first, without their specs or per-frame rows", async () => {
    const user = fakeUser(tables());
    const out = (await runShotGuideTool(user, "shot_guide_get", { project_id: PID })) as { guides: Row[]; note: string | null };
    expect(out.guides.map((g) => g.id)).toEqual([GUIDE, OLDER]);
    expect(out.note).toBeNull();
    expect(user.selects[0]).toMatchObject({ table: "shot_guides", limit: 20 });
    expect(user.selects[0].columns).not.toMatch(/spec\b(?!_)/);
    const [first, older] = out.guides as any[];
    expect(first).toMatchObject({ name: "B1 push in", status: "complete", spec_revision: 2, rendered_revision: 2, shot_id: SHOT_ID, set_id: SET_ID, note: null, job: { job_id: JOB, status: "complete", progress: 1 } });
    expect("guide" in first).toBe(false);
    expect(first.render.words).toBe("The guide rendered 12 frames. 3 things to know; none of them changed the move.");
    expect(first.render.warnings).toHaveLength(3);
    expect(first.render.what_it_is).toBe("a guide: the layout and the movement for a later generation. Not the final picture, not selected, not judged.");
    expect(first.render).toMatchObject({ frames: 12, fps: 24, width: 720, height: 1280, song_copy_asset_id: "00000000-0000-4000-8000-0000000000a3", report_file: "u/p/guides/g/j/report.json", bucket: "project-exports" });
    expect(first.render.clip).toEqual({ path: "u/p/guides/g/j/guide.mp4", asset_id: "00000000-0000-4000-8000-0000000000a1" });
    // the camera at each key, and no row for every frame
    expect(first.render.camera.keys).toHaveLength(2);
    expect(Object.keys(first.render.camera)).toEqual(["interpolation", "shake", "keys"]);
    const card = first.render.people[0];
    expect(Object.keys(card.take)).not.toContain("frames");
    expect(Object.keys(card.angle)).not.toContain("degrees");
    expect(Object.keys(card.face)).not.toContain("px");
    expect(card.face).toMatchObject({ limit: 96, under_count: 4, under_frames: [[1, 4]], least: 80 });
    expect(card.angle).toMatchObject({ warn_past: 20, warn_frames: [[10, 12]], differs_count: 0 });
    expect(Object.keys(first.render.people[2])).not.toContain("track");
    // a guide that has not rendered says so by having no render
    expect(older).toMatchObject({ status: "rendering", render: null, rendered_revision: null });
    expect(older.job).toEqual({ job_id: "00000000-0000-4000-8000-0000000000bb", status: null, progress: null, error: null });
  });

  it("reads one guide with its spec, and its per-frame rows only when asked", async () => {
    const one = (await runShotGuideTool(fakeUser(tables()), "shot_guide_get", { project_id: PID, guide_id: GUIDE })) as { guide: any };
    expect(one.guide.guide).toEqual(spec);
    expect(Object.keys(one.guide.render.camera)).toEqual(["interpolation", "shake", "keys"]);
    const full = (await runShotGuideTool(fakeUser(tables()), "shot_guide_get", { project_id: PID, guide_id: GUIDE, with_frames: true })) as { guide: any };
    expect(full.guide.render.camera.at).toHaveLength(12);
    expect(full.guide.render.camera.aim).toHaveLength(12);
    expect(full.guide.render.camera.focal).toHaveLength(12);
    // his take frame, the angle and the face's width for every guide frame
    expect(full.guide.render.people[0].take.frames).toEqual([40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 49, 49]);
    expect(full.guide.render.people[0].angle.degrees).toHaveLength(12);
    expect(full.guide.render.people[0].face.px).toHaveLength(12);
    expect(full.guide.render.people[2].track).toHaveLength(12);
    // with_frames without a guide id is the short list
    const listed = (await runShotGuideTool(fakeUser(tables()), "shot_guide_get", { project_id: PID, with_frames: true, with_spec: true })) as { guides: any[] };
    expect(listed.guides[0].render.camera.at).toBeUndefined();
    expect(listed.guides[0].guide).toEqual(spec);
    await expect(runShotGuideTool(fakeUser(tables()), "shot_guide_get", { project_id: OTHER_PID, guide_id: GUIDE })).rejects.toThrow("shot guide not found in this project");
    const byShot = (await runShotGuideTool(fakeUser(tables()), "shot_guide_get", { project_id: PID, shot_id: SHOT_ID })) as { guides: Row[] };
    expect(byShot.guides.map((g) => g.id)).toEqual([GUIDE]);
    const none = (await runShotGuideTool(fakeUser({}), "shot_guide_get", { project_id: PID })) as { guides: Row[]; note: string };
    expect(none).toMatchObject({ guides: [], note: "no shot guide yet: shot_guide_save stores one, queue_shot_guide renders it" });
  });

  it("says when a render is of an older revision, and when its job ended without finishing it", async () => {
    const stale = fakeUser({ ...tables(), shot_guides: [{ ...guideRow, status: "draft", spec_revision: 3 }] });
    const a = (await runShotGuideTool(stale, "shot_guide_get", { project_id: PID, guide_id: GUIDE })) as { guide: any };
    expect(a.guide.note).toBe("the guide is at revision 3 and the render below is of revision 2: queue_shot_guide renders the guide as it is now");
    expect(a.guide.render.frames).toBe(12);
    const stranded = fakeUser({ ...tables(), shot_guides: [{ ...guideRow, status: "rendering", rendered_revision: null, report: null }], edit_renders: [{ ...jobRow, status: "cancelled" }] });
    const b = (await runShotGuideTool(stranded, "shot_guide_get", { project_id: PID, guide_id: GUIDE })) as { guide: any };
    expect(b.guide.note).toBe("the render job is cancelled and the guide was not finished: queue it again with queue_shot_guide");
    expect(b.guide.render).toBeNull();
  });

  it("knows no other tool", async () => {
    await expect(runShotGuideTool(fakeUser({}), "shot_guide_delete", { project_id: PID })).rejects.toThrow("unknown tool shot_guide_delete");
  });
});
