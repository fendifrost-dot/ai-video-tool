import { describe, expect, it } from "vitest";
import { TOOLS } from "./contract.ts";
import { CLIP_RETIME_TOOLS, runClipRetimeTool } from "./clipRetimeHandlers.ts";

const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const SRC = "bc775d27-0379-4a6c-9f98-1968127790d4";
const OUT = "00000000-0000-4000-8000-0000000000b1";
type Row = Record<string, unknown>;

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

describe("clip retime mcp tools", () => {
  it("are on the server's list, and say what they cost", () => {
    expect(CLIP_RETIME_TOOLS.map((t) => t.name)).toEqual(["queue_clip_retime", "get_clip_retime"]);
    expect(TOOLS.map((t) => t.name)).toEqual(expect.arrayContaining(["queue_clip_retime", "get_clip_retime"]));
    for (const tool of CLIP_RETIME_TOOLS) expect(tool.description).toMatch(/\$0/);
    expect(CLIP_RETIME_TOOLS[0].description).toMatch(/no provider/);
  });

  it("queues through the owner's door with one asset id and the options, normalized whole", async () => {
    const user = fakeUser({});
    const out = await runClipRetimeTool(user, "queue_clip_retime", { project_id: PID, source_asset_id: SRC, speed: 0.5, command: "rm -rf /" });
    const options = { speed: 0.5, method: "mci", out_fps: 24 };
    expect(out).toMatchObject({ job_id: "job-1", cost_usd: 0, source_asset_id: SRC, options });
    expect(user.calls).toEqual([{ fn: "queue_clip_retime", args: { p_project_id: PID, p_source_asset_id: SRC, p_options: options } }]);
  });

  it("refuses bad options before the door, and passes the door's refusal on", async () => {
    const user = fakeUser({});
    await expect(runClipRetimeTool(user, "queue_clip_retime", { project_id: PID, source_asset_id: SRC, speed: 2 })).rejects.toThrow(/speed has to be/);
    await expect(runClipRetimeTool(user, "queue_clip_retime", { project_id: PID, source_asset_id: SRC, method: "optical" })).rejects.toThrow(/mci, blend or repeat/);
    await expect(runClipRetimeTool(user, "queue_clip_retime", { project_id: PID })).rejects.toThrow(/source_asset_id is required/);
    expect(user.calls).toEqual([]);
    const refused = fakeUser({}, { data: null, error: { message: "the source has to be a video asset, not audio" } });
    await expect(runClipRetimeTool(refused, "queue_clip_retime", { project_id: PID, source_asset_id: SRC })).rejects.toThrow(/video asset, not audio/);
  });

  it("reads the slowed clips of a source and its latest job", async () => {
    const user = fakeUser({
      project_assets: [
        { id: OUT, project_id: PID, asset_type: "edited_clip", parent_asset_id: SRC, width: 1920, height: 1080, frame_count: 480, fps: 24, sha256: "b".repeat(64), approval_status: "pending", created_at: "t", metadata_json: { method_id: "clip-retime", source_asset_id: SRC, speed: 0.5, retime_method: "mci", frame_count: { source: 240, clip: 480 }, edit_render_id: "job-1" } },
        { id: "other", project_id: PID, asset_type: "edited_clip", parent_asset_id: SRC, metadata_json: { method_id: "take-matte" } },
      ],
      edit_renders: [
        { id: "job-1", project_id: PID, job_kind: "blender", status: "complete", settings: { method_id: "clip-retime", source_asset_id: SRC }, created_at: "t1" },
        { id: "job-0", project_id: PID, job_kind: "blender", status: "complete", settings: { method_id: "take-matte", take_asset_id: SRC }, created_at: "t0" },
      ],
    });
    const out = (await runClipRetimeTool(user, "get_clip_retime", { project_id: PID, source_asset_id: SRC })) as { retimes: Row[]; latest_jobs: Row[] };
    expect(out.retimes).toHaveLength(1);
    expect(out.retimes[0]).toMatchObject({ retime_asset_id: OUT, source_asset_id: SRC, speed: 0.5, method: "mci", frame_count: { source: 240, clip: 480 }, job_id: "job-1" });
    expect(out.latest_jobs).toEqual([expect.objectContaining({ job_id: "job-1", status: "complete" })]);
  });
});
