import { describe, expect, it } from "vitest";
import { TABLE_NOTES, TOOLS } from "./contract.ts";
import { KNOWN_TABLES } from "./catalog.generated.ts";
import { SUBJECT_3D_TOOLS, SUBJECT_3D_TOOL_NAMES, runSubject3dTool } from "./subject3dHandlers.ts";

const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const SUBJECT = "7d1b3f0e-52a4-4a0e-9a53-0f6f5c1f6a11";
const OLDER = "7d1b3f0e-52a4-4a0e-9a53-0f6f5c1f6a12";
const JOB = "19da2f19-52db-40c0-9a71-68acea0580e5";
const FRONT = "bed41367-3059-4433-b9b3-37e7799c8141";
const SIDE = "14eedbe0-3068-4526-b38d-117cee141dce";
const LOW = "00000000-0000-4000-8000-000000000003";

type Row = Record<string, unknown>;

/** A user client over fixed tables. It records what was selected and how many rows were asked for. */
function fakeUser(tables: Record<string, Row[]>, rpcResult: { data: unknown; error: { message: string } | null } = { data: SUBJECT, error: null }) {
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

const profile = { front: Array.from({ length: 96 }, () => 0.1), back: Array.from({ length: 96 }, () => -0.1) };
const subjectRow = {
  id: SUBJECT,
  project_id: PID,
  name: "Fendi, black tee",
  status: "ready",
  error: null,
  front_asset_id: FRONT,
  view_asset_ids: [SIDE, LOW],
  build_render_id: JOB,
  profile,
  report: { version: 1, views: [{ assetId: SIDE, role: "view", yawDeg: 62.5, usedForProfile: true }] },
  report_asset_id: "00000000-0000-4000-8000-0000000000aa",
  created_at: "2026-12-09T12:00:00Z",
  updated_at: "2026-12-09T12:04:00Z",
};
const olderRow = { ...subjectRow, id: OLDER, name: "first try", status: "building", profile: null, report: null, report_asset_id: null, build_render_id: "00000000-0000-4000-8000-0000000000bb", created_at: "2026-12-09T09:00:00Z" };
const jobRow = { id: JOB, status: "complete", progress: 1, error: null };

describe("3D subject mcp tools", () => {
  it("are on the server's list, say what they cost, and their table is known", () => {
    expect(SUBJECT_3D_TOOLS.map((t) => t.name)).toEqual(["queue_subject_3d_build", "get_subject_3d"]);
    expect(SUBJECT_3D_TOOL_NAMES).toEqual(["queue_subject_3d_build", "get_subject_3d"]);
    expect(TOOLS.map((t) => t.name)).toEqual(expect.arrayContaining(["queue_subject_3d_build", "get_subject_3d"]));
    for (const tool of SUBJECT_3D_TOOLS) expect(tool.description).toMatch(/\$0/);
    const queue = SUBJECT_3D_TOOLS[0];
    expect(queue.inputSchema.required).toEqual(["project_id", "name", "front_asset_id", "view_asset_ids"]);
    // the two things an agent gets wrong: which take is the front, and that every take has to be lined up first
    expect(queue.description).toMatch(/front_asset_id is the take the shots use/);
    expect(queue.description).toMatch(/lined up to the song \(queue_take_sync/);
    expect(queue.description).toMatch(/Studio worker/);
    expect(KNOWN_TABLES).toContain("subjects_3d");
    expect(TABLE_NOTES.subjects_3d).toMatch(/front-view relief/);
    expect(TABLE_NOTES.subjects_3d).toMatch(/not a full 3D model/);
    // the limit is said where the tool is offered (HARD_RULES, "Full 3D means full 3D")
    expect(queue.description).toMatch(/front-view relief/);
    expect(queue.description).toMatch(/Not a full 3D model: there is nothing of his sides or back, so the camera cannot go around him\./);
  });

  it("queues through the owner's door with a name and asset ids and nothing else, then reads the row back", async () => {
    const user = fakeUser({ subjects_3d: [{ ...subjectRow, status: "queued" }] });
    const out = await runSubject3dTool(user, "queue_subject_3d_build", { project_id: PID, name: "  Fendi,  black tee ", front_asset_id: FRONT, view_asset_ids: [SIDE, ` ${LOW} `], command: "rm -rf /", profile });
    expect(user.calls).toEqual([{ fn: "queue_subject_3d_build", args: { p_project_id: PID, p_name: "Fendi, black tee", p_front_asset_id: FRONT, p_view_asset_ids: [SIDE, LOW] } }]);
    expect(out).toMatchObject({ subject_id: SUBJECT, job_id: JOB, status: "queued", name: "Fendi, black tee", cost_usd: 0, front_asset_id: FRONT, view_asset_ids: [SIDE, LOW] });
    expect((out as { next: string }).next).toMatch(/get_subject_3d/);
    // the profile is not read back by the queue tool
    expect(user.selects[0]).toMatchObject({ table: "subjects_3d", columns: "id, name, status, build_render_id" });
  });

  it("refuses a bad id, a bad list of views or no name before the database is asked, and passes the database's refusal on", async () => {
    const user = fakeUser({ subjects_3d: [subjectRow] });
    const base = { project_id: PID, name: "Fendi", front_asset_id: FRONT, view_asset_ids: [SIDE] };
    await expect(runSubject3dTool(user, "queue_subject_3d_build", { ...base, front_asset_id: "../x" })).rejects.toThrow(/front_asset_id must be a uuid/);
    await expect(runSubject3dTool(user, "queue_subject_3d_build", { ...base, project_id: "nope" })).rejects.toThrow(/project_id must be a uuid/);
    await expect(runSubject3dTool(user, "queue_subject_3d_build", { ...base, front_asset_id: undefined })).rejects.toThrow(/front_asset_id is required/);
    await expect(runSubject3dTool(user, "queue_subject_3d_build", { ...base, name: "   " })).rejects.toThrow(/name is required/);
    await expect(runSubject3dTool(user, "queue_subject_3d_build", { ...base, name: "x".repeat(81) })).rejects.toThrow(/80 characters/);
    await expect(runSubject3dTool(user, "queue_subject_3d_build", { ...base, view_asset_ids: undefined })).rejects.toThrow(/view_asset_ids is required/);
    await expect(runSubject3dTool(user, "queue_subject_3d_build", { ...base, view_asset_ids: SIDE })).rejects.toThrow(/must be a list/);
    await expect(runSubject3dTool(user, "queue_subject_3d_build", { ...base, view_asset_ids: [] })).rejects.toThrow(/1 to 6 takes, not 0/);
    await expect(runSubject3dTool(user, "queue_subject_3d_build", { ...base, view_asset_ids: Array.from({ length: 7 }, (_, i) => `00000000-0000-4000-8000-00000000001${i}`) })).rejects.toThrow(/1 to 6 takes, not 7/);
    await expect(runSubject3dTool(user, "queue_subject_3d_build", { ...base, view_asset_ids: [SIDE, "../x"] })).rejects.toThrow(/list of uuids/);
    await expect(runSubject3dTool(user, "queue_subject_3d_build", { ...base, view_asset_ids: [SIDE, FRONT.toUpperCase()] })).rejects.toThrow(/front take cannot also be one of the views/);
    await expect(runSubject3dTool(user, "queue_subject_3d_build", { ...base, view_asset_ids: [SIDE, SIDE] })).rejects.toThrow(/named twice/);
    expect(user.calls).toEqual([]);
    const refused = fakeUser({}, { data: null, error: { message: "2 of the takes are not lined up to the song yet. Line each take up on Setup first." } });
    await expect(runSubject3dTool(refused, "queue_subject_3d_build", base)).rejects.toThrow(/2 of the takes are not lined up to the song yet/);
  });

  it("lists the project's subjects newest first with each build job, and leaves the profile out", async () => {
    const user = fakeUser({
      subjects_3d: [olderRow, subjectRow, { ...subjectRow, id: "00000000-0000-4000-8000-0000000000cc", project_id: "00000000-0000-4000-8000-0000000000dd" }],
      edit_renders: [jobRow, { id: olderRow.build_render_id, status: "cancelled", progress: 0.4, error: "cancelled" }],
    });
    const out = (await runSubject3dTool(user, "get_subject_3d", { project_id: PID })) as { project_id: string; subjects: Row[] };
    expect(out.project_id).toBe(PID);
    expect(out.subjects.map((s) => s.id)).toEqual([SUBJECT, OLDER]);
    expect(Object.keys(out.subjects[0]).sort()).toEqual(["created_at", "error", "front_asset_id", "id", "job", "name", "note", "report", "report_asset_id", "status", "updated_at", "view_asset_ids"]);
    expect(out.subjects[0]).toMatchObject({ name: "Fendi, black tee", status: "ready", front_asset_id: FRONT, view_asset_ids: [SIDE, LOW], report: subjectRow.report, job: { job_id: JOB, status: "complete", progress: 1 }, note: null });
    // a subject still marked building whose job is over says so
    expect(out.subjects[1]).toMatchObject({ status: "building", job: { status: "cancelled" }, note: expect.stringMatching(/queue it again/) });
    expect(user.selects[0].columns).not.toMatch(/profile/);
    expect(user.selects[0].limit).toBe(20);
    const empty = (await runSubject3dTool(fakeUser({}), "get_subject_3d", { project_id: PID })) as { subjects: Row[]; note: string };
    expect(empty).toMatchObject({ subjects: [], note: expect.stringMatching(/no front-view relief yet/) });
  });

  it("reads one subject, with its profile only when asked, and refuses an id that is not a uuid or not in the project", async () => {
    const tables = { subjects_3d: [olderRow, subjectRow], edit_renders: [jobRow] };
    const plain = (await runSubject3dTool(fakeUser(tables), "get_subject_3d", { project_id: PID, subject_id: SUBJECT })) as { subject: Row };
    expect(plain.subject).toMatchObject({ id: SUBJECT, status: "ready", job: { job_id: JOB, status: "complete" } });
    expect(plain.subject).not.toHaveProperty("profile");
    const user = fakeUser(tables);
    const full = (await runSubject3dTool(user, "get_subject_3d", { project_id: PID, subject_id: SUBJECT, with_profile: true })) as { subject: { profile: typeof profile } };
    expect(full.subject.profile.front).toHaveLength(96);
    expect(full.subject.profile.back).toHaveLength(96);
    expect(user.selects[0].columns).toMatch(/, profile$/);
    // "true" in quotes is not the switch
    const quoted = (await runSubject3dTool(fakeUser(tables), "get_subject_3d", { project_id: PID, subject_id: SUBJECT, with_profile: "true" })) as { subject: Row };
    expect(quoted.subject).not.toHaveProperty("profile");
    await expect(runSubject3dTool(fakeUser(tables), "get_subject_3d", { project_id: PID, subject_id: "../x" })).rejects.toThrow(/subject_id must be a uuid/);
    await expect(runSubject3dTool(fakeUser(tables), "get_subject_3d", { project_id: PID, subject_id: "00000000-0000-4000-8000-0000000000ee" })).rejects.toThrow(/subject not found in this project/);
    await expect(runSubject3dTool(fakeUser(tables), "nope", { project_id: PID })).rejects.toThrow(/unknown tool/);
  });
});
