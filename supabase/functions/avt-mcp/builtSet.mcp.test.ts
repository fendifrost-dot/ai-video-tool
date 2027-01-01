import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABLE_NOTES, TOOLS } from "./contract.ts";
import { KNOWN_TABLES } from "./catalog.generated.ts";
import { BUILT_SET_TOOLS, BUILT_SET_TOOL_NAMES, runBuiltSetTool } from "./builtSetHandlers.ts";
import { MASK_IN_LIGHT_KEYS, MASK_IN_MATCH_NOT_MEASURED } from "../_shared/maskIn.ts";

const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const SET = "7d1b3f0e-52a4-4a0e-9a53-0f6f5c1f6a11";
const OLDER = "7d1b3f0e-52a4-4a0e-9a53-0f6f5c1f6a12";
const JOB = "19da2f19-52db-40c0-9a71-68acea0580e5";
const plan = JSON.parse(readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8")) as Record<string, unknown>;

type Row = Record<string, unknown>;

/** A user client over fixed tables. It records what was selected and which doors were called, in order. */
function fakeUser(tables: Record<string, Row[]>, rpcResult: { data: unknown; error: { message: string } | null } = { data: SET, error: null }) {
  const calls: { fn: string; args: Row }[] = [];
  const selects: { table: string; columns: string; limit: number | null }[] = [];
  const user = {
    calls,
    selects,
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const seen = { table, columns: "", limit: null as number | null };
      selects.push(seen);
      const q = {
        select: (columns: string) => ((seen.columns = columns), q),
        eq: (key: string, value: unknown) => {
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

const PIXELS = 540 * 960;
const report = {
  version: 1,
  rendered: true,
  scene: { objects: 344 },
  skipped: [],
  flat_materials: [],
  views: ["6547", "6548"].map((name) => ({ name, width: 540, height: 960, pixels: PIXELS, object: PIXELS - 1000, sky: 1000, void: 0, inside: "" })),
  orbits: [{ name: "seat", frames: 96, width: 540, height: 960, pixels: PIXELS, void_pixels: 2592, void_frames: [{ frame: 40, void: 2592 }], inside_frames: [] }],
  outputs: {
    bucket: "project-exports",
    preview: true,
    views: [{ name: "6547", path: "u/p/sets/s/j/view_6547.png", asset_id: "00000000-0000-4000-8000-0000000000a1" }],
    orbits: [{ name: "seat", path: "u/p/sets/s/j/orbit_seat.mp4", asset_id: "00000000-0000-4000-8000-0000000000a2", frames: 96 }],
  },
};
const setRow = {
  id: SET,
  project_id: PID,
  name: "Meditate terrace",
  status: "incomplete",
  error: null,
  plan,
  plan_revision: 3,
  built_revision: 3,
  last_job_id: JOB,
  blend_path: "u/p/sets/s/j/set.blend",
  report,
  created_at: "2026-12-10T12:00:00Z",
  updated_at: "2026-12-10T12:09:00Z",
};
const olderRow = { ...setRow, id: OLDER, name: "first try", status: "building", plan_revision: 1, built_revision: null, blend_path: null, report: null, last_job_id: "00000000-0000-4000-8000-0000000000bb", created_at: "2026-12-10T09:00:00Z" };
const jobRow = { id: JOB, status: "complete", progress: 1, error: null };

describe("built set mcp tools", () => {
  it("are on the server's list, say what they are and what they cost, and their table is known", () => {
    expect(BUILT_SET_TOOL_NAMES).toEqual(["set_plan_save", "set_plan_get", "queue_set_build", "set_light_get", "set_light_save"]);
    expect(TOOLS.map((t) => t.name)).toEqual(expect.arrayContaining(BUILT_SET_TOOL_NAMES));
    for (const tool of BUILT_SET_TOOLS) {
      expect(tool.description).toMatch(/\$0/);
      // the three plan tools say what a built set is; the two light tools say what the light record is
      if (!tool.name.startsWith("set_light_")) expect(tool.description).toMatch(/modelled as real geometry from a stored plan/);
      // the tool builds a set; it does not judge one
      expect(tool.description).not.toMatch(/approved|verified/i);
    }
    const [save, get, queue, lightGet, lightSave] = BUILT_SET_TOOLS;
    expect(lightGet.inputSchema.required).toEqual(["project_id", "set_id"]);
    expect(lightSave.inputSchema.required).toEqual(["project_id", "set_id", "light"]);
    expect(lightSave.description).toMatch(/kept beside the plan and not part of it \(saving it changes no plan, no revision and no build\)/);
    expect(lightSave.description).toMatch(/Every field is optional, an unknown field is refused and every number is held to its bounds/);
    for (const key of MASK_IN_LIGHT_KEYS as string[]) expect(lightSave.description).toContain(`${key} (`);
    // the sky is the sky of the finished frame, and what a match does not measure is said on both
    expect(lightSave.description).toMatch(/sky_rgb \(the scene's sky colour as it should read in the FINISHED frame \(after the scene gain\)/);
    for (const tool of [lightGet, lightSave]) expect(tool.description).toContain(MASK_IN_MATCH_NOT_MEASURED);
    expect(save.inputSchema.required).toEqual(["project_id", "name", "plan"]);
    expect(save.description).toMatch(/workers\/blender\/README\.md under "A built set"/);
    expect(save.description).toMatch(/Nothing is built or rendered by this call/);
    expect(get.inputSchema.required).toEqual(["project_id"]);
    expect(queue.inputSchema.required).toEqual(["project_id", "set_id"]);
    expect(queue.description).toMatch(/preview is true unless you send false/);
    expect(queue.description).toMatch(/Studio worker/);
    expect(queue.description).toMatch(/no object and no sky \(void\)/);
    expect(KNOWN_TABLES).toContain("built_sets");
    expect(TABLE_NOTES.built_sets).toMatch(/modelled as real geometry from a stored plan/);
  });

  it("checks a plan, stores it through the owner's door and reads the revision back", async () => {
    const user = fakeUser({ built_sets: [{ ...setRow, status: "draft", plan_revision: 4 }] });
    const out = await runBuiltSetTool(user, "set_plan_save", { project_id: PID, name: "  Meditate   terrace ", plan, set_id: ` ${SET} `, command: "rm -rf /", status: "complete" });
    expect(user.calls).toEqual([{ fn: "save_built_set_plan", args: { p_project_id: PID, p_set_id: SET, p_name: "Meditate terrace", p_plan: plan } }]);
    expect(out).toMatchObject({ set_id: SET, name: "Meditate terrace", status: "draft", plan_revision: 4, cost_usd: 0, counts: { objects: 108, instances: 343, materials: 24, views: 4, orbits: 1, orbitFrames: 96 } });
    expect((out as { next: string }).next).toMatch(/queue_set_build/);
    expect(user.selects[0]).toMatchObject({ table: "built_sets", columns: "id, name, status, plan_revision" });
    // no set_id makes a new set
    const fresh = fakeUser({ built_sets: [] });
    await runBuiltSetTool(fresh, "set_plan_save", { project_id: PID, name: "Hall", plan });
    expect(fresh.calls[0].args.p_set_id).toBeNull();
  });

  it("refuses a plan that does not pass, naming each field, before the database is asked", async () => {
    const user = fakeUser({});
    const base = { project_id: PID, name: "Meditate terrace", plan };
    await expect(runBuiltSetTool(user, "set_plan_save", { ...base, plan: { ...plan, version: 2, ground: undefined } })).rejects.toThrow(/^The plan was not stored\. .*version.*ground is missing/);
    await expect(runBuiltSetTool(user, "set_plan_save", { ...base, plan: JSON.stringify(plan) })).rejects.toThrow(/plan is required and must be an object/);
    await expect(runBuiltSetTool(user, "set_plan_save", { ...base, plan: [plan] })).rejects.toThrow(/must be an object/);
    await expect(runBuiltSetTool(user, "set_plan_save", { ...base, plan: undefined })).rejects.toThrow(/plan is required/);
    await expect(runBuiltSetTool(user, "set_plan_save", { ...base, name: "  " })).rejects.toThrow(/name is required/);
    await expect(runBuiltSetTool(user, "set_plan_save", { ...base, name: "x".repeat(81) })).rejects.toThrow(/80 characters/);
    await expect(runBuiltSetTool(user, "set_plan_save", { ...base, set_id: "../x" })).rejects.toThrow(/set_id must be a uuid/);
    await expect(runBuiltSetTool(user, "set_plan_save", { ...base, project_id: "nope" })).rejects.toThrow(/project_id must be a uuid/);
    // a plan with many faults names the first twenty and counts the rest
    const many = { ...plan, objects: Array.from({ length: 30 }, (_, i) => ({ name: `o${i}`, kind: "nope" })) };
    await expect(runBuiltSetTool(user, "set_plan_save", { ...base, plan: many })).rejects.toThrow(/And \d+ more\.$/);
    // a texture file in another project's folder is said at once, not first by a failed build
    const UID = "3ca10935-8c3d-4479-9a0c-8bfe8050840c";
    const pbr = (project: string) => ({ ...plan, materials: { ...(plan.materials as Row), paving: { kind: "pbr", base_colour: `${UID}/${project}/textures/paving.jpg` } } });
    await expect(runBuiltSetTool(user, "set_plan_save", { ...base, plan: pbr(SET) })).rejects.toThrow(
      `The plan was not stored. Texture file ${UID}/${SET}/textures/paving.jpg is not in this project's folder: a build reads only files written <your user id>/${PID}/... in the project-references bucket.`,
    );
    await expect(runBuiltSetTool(user, "set_plan_save", { ...base, plan: pbr("https:") })).rejects.toThrow(/base_colour must be a path inside AVT's Storage/);
    expect(user.calls).toEqual([]);
    expect((await runBuiltSetTool(fakeUser({ built_sets: [setRow] }), "set_plan_save", { ...base, plan: pbr(PID) })).counts).toMatchObject({ textures: 1 });
    const WALL = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee1";
    const pictured = { ...plan, materials: { ...(plan.materials as Row), wall: { kind: "image", asset_id: WALL, mapping: "planar" } }, marks: [{ name: "seat_a", at: [0, 0, 0], facing: 90 }] };
    await expect(runBuiltSetTool(fakeUser({ built_sets: [setRow] }), "set_plan_save", { ...base, plan: pictured })).rejects.toThrow(/Image asset .* was not found/);
    const owned = fakeUser({
      built_sets: [setRow],
      video_projects: [{ id: PID, user_id: UID }],
      project_assets: [{ id: WALL, user_id: UID, asset_type: "reference_image", file_url: `${UID}/99999999-8888-4777-8666-555555555555/walls/wall.jpg` }],
    });
    expect((await runBuiltSetTool(owned, "set_plan_save", { ...base, plan: pictured })).counts).toMatchObject({ images: 1 });
    const stranger = fakeUser({
      built_sets: [setRow],
      video_projects: [{ id: PID, user_id: UID }],
      project_assets: [{ id: WALL, user_id: "11111111-2222-4333-8444-555555555555", asset_type: "reference_image", file_url: `11111111-2222-4333-8444-555555555555/${PID}/wall.jpg` }],
    });
    await expect(runBuiltSetTool(stranger, "set_plan_save", { ...base, plan: pictured })).rejects.toThrow(/was not found/);
    const refused = fakeUser({}, { data: null, error: { message: "This set is being built. Wait for the build to finish, then save the plan." } });
    await expect(runBuiltSetTool(refused, "set_plan_save", base)).rejects.toThrow(/This set is being built/);
  });

  it("queues a build through the owner's door with a set id and a size and nothing else", async () => {
    const user = fakeUser({ built_sets: [setRow] }, { data: JOB, error: null });
    const out = await runBuiltSetTool(user, "queue_set_build", { project_id: PID, set_id: SET, pct: 400, samples: 4096, engine: "CYCLES", command: "rm -rf /" });
    expect(user.calls).toEqual([{ fn: "queue_set_build", args: { p_set_id: SET, p_preview: true } }]);
    expect(out).toMatchObject({ set_id: SET, job_id: JOB, name: "Meditate terrace", plan_revision: 3, preview: true, status: "queued", cost_usd: 0 });
    const pinned = fakeUser({ built_sets: [setRow] }, { data: JOB, error: null });
    await runBuiltSetTool(pinned, "queue_set_build", { project_id: PID, set_id: SET, target_worker_id: "gcp-l4-blender" });
    expect(pinned.calls).toEqual([{ fn: "queue_set_build", args: { p_set_id: SET, p_preview: true, p_target_worker_id: "gcp-l4-blender" } }]);
    await expect(runBuiltSetTool(fakeUser({ built_sets: [setRow] }), "queue_set_build", { project_id: PID, set_id: SET, target_worker_id: "gcp l4" })).rejects.toThrow(/worker id/);
    const full = fakeUser({ built_sets: [setRow] }, { data: JOB, error: null });
    await runBuiltSetTool(full, "queue_set_build", { project_id: PID, set_id: SET, preview: false });
    expect(full.calls[0].args).toEqual({ p_set_id: SET, p_preview: false });
    // "false" in quotes is not a size
    await expect(runBuiltSetTool(fakeUser({ built_sets: [setRow] }), "queue_set_build", { project_id: PID, set_id: SET, preview: "false" })).rejects.toThrow(/preview must be true or false/);
    await expect(runBuiltSetTool(fakeUser({ built_sets: [setRow] }), "queue_set_build", { project_id: PID })).rejects.toThrow(/set_id is required/);
    // a set of another project is not queued from this one
    const other = fakeUser({ built_sets: [{ ...setRow, project_id: "00000000-0000-4000-8000-0000000000dd" }] });
    await expect(runBuiltSetTool(other, "queue_set_build", { project_id: PID, set_id: SET })).rejects.toThrow(/set not found in this project/);
    expect(other.calls).toEqual([]);
    const refused = fakeUser({ built_sets: [setRow] }, { data: null, error: { message: "This set is already being built at full size. Wait for it to finish." } });
    await expect(runBuiltSetTool(refused, "queue_set_build", { project_id: PID, set_id: SET })).rejects.toThrow(/already being built/);
  });

  it("lists the project's sets newest first with the verdict in words, and leaves the plan out", async () => {
    const user = fakeUser({
      built_sets: [olderRow, setRow, { ...setRow, id: "00000000-0000-4000-8000-0000000000cc", project_id: "00000000-0000-4000-8000-0000000000dd" }],
      edit_renders: [jobRow, { id: olderRow.last_job_id, status: "cancelled", progress: 0.4, error: "cancelled" }],
    });
    const out = (await runBuiltSetTool(user, "set_plan_get", { project_id: PID })) as { project_id: string; sets: Row[] };
    expect(out.sets.map((s) => s.id)).toEqual([SET, OLDER]);
    expect(Object.keys(out.sets[0]).sort()).toEqual(["build", "built_revision", "created_at", "default_blender_worker", "error", "id", "job", "marks", "name", "note", "plan_revision", "status", "updated_at"]);
    expect(out.sets[0]).toMatchObject({
      name: "Meditate terrace",
      status: "incomplete",
      plan_revision: 3,
      built_revision: 3,
      job: { job_id: JOB, status: "complete", progress: 1 },
      note: null,
      build: { complete: false, void_pixels: 2592, frames: 98, preview: true, objects: 344, blend_path: "u/p/sets/s/j/set.blend", bucket: "project-exports", views: report.outputs.views, orbits: report.outputs.orbits },
    });
    expect((out.sets[0].build as { words: string }).words).toMatch(/^Incomplete\. Orbit seat shows void in 1 of its 96 frames: 40\./);
    // a set still marked building whose job is over says so; it has no build to describe
    expect(out.sets[1]).toMatchObject({ status: "building", build: null, job: { status: "cancelled" }, note: expect.stringMatching(/queue it again with queue_set_build/) });
    expect(user.selects[0].columns).not.toMatch(/plan$/);
    expect(user.selects[0].limit).toBe(20);
    const empty = (await runBuiltSetTool(fakeUser({}), "set_plan_get", { project_id: PID })) as { sets: Row[]; note: string };
    expect(empty).toMatchObject({ sets: [], note: expect.stringMatching(/no built set yet/) });
  });

  it("reads one set with its plan, says when the plan is newer than the build, and refuses an id that is not in the project", async () => {
    const tables = { built_sets: [olderRow, setRow], edit_renders: [jobRow] };
    const user = fakeUser(tables);
    const one = (await runBuiltSetTool(user, "set_plan_get", { project_id: PID, set_id: SET })) as { set: Row };
    expect(one.set).toMatchObject({ id: SET, plan, status: "incomplete" });
    expect(user.selects[0].columns).toMatch(/, plan$/);
    const listed = (await runBuiltSetTool(fakeUser(tables), "set_plan_get", { project_id: PID, with_plan: true })) as { sets: Row[] };
    expect(listed.sets[0]).toHaveProperty("plan");
    // "true" in quotes is not the switch
    const quoted = (await runBuiltSetTool(fakeUser(tables), "set_plan_get", { project_id: PID, with_plan: "true" })) as { sets: Row[] };
    expect(quoted.sets[0]).not.toHaveProperty("plan");
    const stale = (await runBuiltSetTool(fakeUser({ built_sets: [{ ...setRow, status: "draft", plan_revision: 5 }], edit_renders: [jobRow] }), "set_plan_get", { project_id: PID, set_id: SET })) as { set: Row };
    expect(stale.set.note).toMatch(/the plan is at revision 5 and the build below is of revision 3/);
    await expect(runBuiltSetTool(fakeUser(tables), "set_plan_get", { project_id: PID, set_id: "../x" })).rejects.toThrow(/set_id must be a uuid/);
    await expect(runBuiltSetTool(fakeUser(tables), "set_plan_get", { project_id: PID, set_id: "00000000-0000-4000-8000-0000000000ee" })).rejects.toThrow(/set not found in this project/);
    await expect(runBuiltSetTool(fakeUser(tables), "nope", { project_id: PID })).rejects.toThrow(/unknown tool/);
  });

  it("reads a set's light record, and says when it has none", async () => {
    const light = { sky_rgb: [0.67, 0.724, 0.76], shadow: 0.72, contact: 0.4, note: "the approved shot" };
    const user = fakeUser({ built_sets: [{ ...setRow, light_match: light }] });
    const got = (await runBuiltSetTool(user, "set_light_get", { project_id: PID, set_id: SET })) as Row;
    expect(got).toMatchObject({ project_id: PID, set_id: SET, light, cost_usd: 0, not_measured: MASK_IN_MATCH_NOT_MEASURED });
    expect(Object.keys(got.fields as Row).sort()).toEqual([...(MASK_IN_LIGHT_KEYS as string[])].sort());
    expect(got.next).toMatch(/queue_mask_in with options\.match true takes from this record every look number the render does not give/);
    // it reads, and asks no door
    expect(user.calls).toEqual([]);
    expect(user.selects[0]).toMatchObject({ table: "built_sets", columns: "id, name, plan_revision, light_match" });
    const none = (await runBuiltSetTool(fakeUser({ built_sets: [setRow] }), "set_light_get", { project_id: PID, set_id: SET })) as Row;
    expect(none.light).toBe(null);
    expect(none.next).toMatch(/This set has no light record: a mask-in that asks to match the scene is refused until set_light_save stores one/);
    await expect(runBuiltSetTool(fakeUser({ built_sets: [setRow] }), "set_light_get", { project_id: PID, set_id: OLDER })).rejects.toThrow(/set not found in this project/);
  });

  it("stores a light record through the owner's door once it passes, clears it with null, and names each fault before the database is asked", async () => {
    const light = { sky_rgb: [0.67, 0.724, 0.76], shadow: 0.72, contact: 0.4 };
    const user = fakeUser({ built_sets: [setRow] }, { data: light, error: null });
    const saved = (await runBuiltSetTool(user, "set_light_save", { project_id: PID, set_id: SET, light })) as Row;
    expect(user.calls).toEqual([{ fn: "set_light_save", args: { p_set_id: SET, p_light: light } }]);
    expect(saved).toMatchObject({ set_id: SET, light, cost_usd: 0 });
    const cleared = fakeUser({ built_sets: [{ ...setRow, light_match: light }] }, { data: null, error: null });
    const gone = (await runBuiltSetTool(cleared, "set_light_save", { project_id: PID, set_id: SET, light: null })) as Row;
    expect(cleared.calls).toEqual([{ fn: "set_light_save", args: { p_set_id: SET, p_light: null } }]);
    expect(gone.light).toBe(null);
    // an unknown field, a number out of bounds, a string of JSON and a missing record are each refused in words, with no door asked
    for (const [bad, said] of [
      [{ zoom: 1 }, /The light record was not stored\. zoom is not a field of a set's light record/],
      [{ shadow: 2 }, /The light record was not stored\. shadow must be a number from 0 to 0\.9/],
      ["{}", /light must be an object \(the record itself, not a string of JSON\), or null to clear it/],
    ] as [unknown, RegExp][]) {
      const asked = fakeUser({ built_sets: [setRow] });
      await expect(runBuiltSetTool(asked, "set_light_save", { project_id: PID, set_id: SET, light: bad })).rejects.toThrow(said);
      expect(asked.calls).toEqual([]);
    }
    await expect(runBuiltSetTool(fakeUser({ built_sets: [setRow] }), "set_light_save", { project_id: PID, set_id: SET })).rejects.toThrow(/light is required: the record itself, or null to clear it/);
    // a set of another project is not found before the door is asked; the door's own refusal is passed on as it is
    const other = fakeUser({ built_sets: [{ ...setRow, project_id: "00000000-0000-4000-8000-0000000000ee" }] });
    await expect(runBuiltSetTool(other, "set_light_save", { project_id: PID, set_id: SET, light })).rejects.toThrow(/set not found in this project/);
    expect(other.calls).toEqual([]);
    await expect(runBuiltSetTool(fakeUser({ built_sets: [setRow] }, { data: null, error: { message: "built set not found" } }), "set_light_save", { project_id: PID, set_id: SET, light })).rejects.toThrow(/built set not found/);
  });
});
