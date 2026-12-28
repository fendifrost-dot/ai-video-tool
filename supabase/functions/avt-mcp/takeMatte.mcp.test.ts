import { describe, expect, it } from "vitest";
import { TOOLS } from "./contract.ts";
import { TAKE_MATTE_TOOLS, runTakeMatteTool } from "./takeMatteHandlers.ts";

const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const TAKE = "bed41367-3059-4433-b9b3-37e7799c8141";
const MATTE = "00000000-0000-4000-8000-0000000000a1";

type Row = Record<string, unknown>;

/** A user client over fixed tables: every filter is an equality, which is all these tools use. */
function fakeUser(tables: Record<string, Row[]>, rpcResult: { data: unknown; error: { message: string } | null } = { data: "job-1", error: null }) {
  const calls: { fn: string; args: Row }[] = [];
  return {
    calls,
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const q = {
        select: () => q,
        eq: (key: string, value: unknown) => {
          rows = rows.filter((r) => r[key] === value);
          return q;
        },
        order: () => q,
        limit: () => q,
        then: (resolve: (v: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
      };
      return q;
    },
    async rpc(fn: string, args: Row) {
      calls.push({ fn, args });
      return rpcResult;
    },
  };
}

describe("take matte mcp tools", () => {
  it("are on the server's list, and say what they cost", () => {
    expect(TAKE_MATTE_TOOLS.map((t) => t.name)).toEqual(["queue_take_matte", "get_take_matte"]);
    expect(TOOLS.map((t) => t.name)).toEqual(expect.arrayContaining(["queue_take_matte", "get_take_matte"]));
    for (const tool of TAKE_MATTE_TOOLS) expect(tool.description).toMatch(/\$0/);
    expect(TAKE_MATTE_TOOLS[0].description).toMatch(/no provider/);
  });

  it("queues through the owner's door with one asset id and the options, normalized whole", async () => {
    const user = fakeUser({});
    const out = await runTakeMatteTool(user, "queue_take_matte", { project_id: PID, take_asset_id: TAKE, max_size: 1024, prompt: " Person ", command: "rm -rf /" });
    const options = { prompt: "person", point: null, box: null, max_size: 1024, erode: 10, dilate: 10 };
    expect(out).toMatchObject({ job_id: "job-1", cost_usd: 0, take_asset_id: TAKE, options });
    expect(user.calls).toEqual([{ fn: "queue_take_matte", args: { p_project_id: PID, p_take_asset_id: TAKE, p_options: options } }]);
  });

  it("refuses bad options before the door, and passes the door's refusal on", async () => {
    const user = fakeUser({});
    await expect(runTakeMatteTool(user, "queue_take_matte", { project_id: PID, take_asset_id: TAKE, point: [0.5, 0.5], box: [0, 0, 1, 1] })).rejects.toThrow(/a point or a box, not both/);
    await expect(runTakeMatteTool(user, "queue_take_matte", { project_id: PID, take_asset_id: "../x" })).rejects.toThrow(/take_asset_id must be a uuid/);
    await expect(runTakeMatteTool(user, "queue_take_matte", { project_id: PID })).rejects.toThrow(/take_asset_id is required/);
    expect(user.calls).toEqual([]);
    const refused = fakeUser({}, { data: null, error: { message: "the take has to be a video asset, not audio" } });
    await expect(runTakeMatteTool(refused, "queue_take_matte", { project_id: PID, take_asset_id: TAKE })).rejects.toThrow(/video asset, not audio/);
  });

  it("reads the mattes made of a take and its latest job", async () => {
    const user = fakeUser({
      project_assets: [
        { id: MATTE, project_id: PID, asset_type: "edited_clip", source_take_asset_id: TAKE, width: 2160, height: 3840, frame_count: 96, fps: 24, sha256: "b".repeat(64), approval_status: "pending", created_at: "t", metadata_json: { method_id: "take-matte", source_take_sha256: "a".repeat(64), frame_count: { take: 96, matte: 96 }, stills: [{ label: "first", asset_id: "s1" }], edit_render_id: "job-1" } },
        { id: "other", project_id: PID, asset_type: "edited_clip", source_take_asset_id: TAKE, metadata_json: { method_id: "mask-in" } },
      ],
      edit_renders: [
        { id: "job-2", project_id: PID, job_kind: "blender", status: "failed", error: "the take counts 97 frames in its file and plays 96", settings: { method_id: "take-matte", take_asset_id: TAKE, options: {} }, created_at: "t2" },
        { id: "job-1", project_id: PID, job_kind: "blender", status: "complete", settings: { method_id: "take-matte", take_asset_id: TAKE }, created_at: "t1" },
        { id: "job-0", project_id: PID, job_kind: "blender", status: "complete", settings: { method_id: "take-song-sync", take_asset_id: TAKE }, created_at: "t0" },
      ],
    });
    const out = (await runTakeMatteTool(user, "get_take_matte", { project_id: PID, take_asset_id: TAKE })) as { mattes: Row[]; latest_jobs: Row[] };
    expect(out.mattes).toHaveLength(1);
    expect(out.mattes[0]).toMatchObject({ matte_asset_id: MATTE, take_asset_id: TAKE, frame_count: { take: 96, matte: 96 }, approval_status: "pending", job_id: "job-1" });
    expect(out.latest_jobs).toEqual([expect.objectContaining({ job_id: "job-2", status: "failed", error: expect.stringMatching(/plays 96/) })]);
  });
});
