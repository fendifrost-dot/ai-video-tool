import { describe, expect, it } from "vitest";
import { TOOLS } from "./contract.ts";
import { HEADLESS_RENDER_TOOLS, runHeadlessRenderTool } from "./headlessRenderHandlers.ts";

const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const ASSET = "bc775d27-0379-4a6c-9f98-1968127790d4";
type Row = Record<string, unknown>;

function fakeUser(rpcResult: { data: unknown; error: { message: string } | null } = { data: "job-1", error: null }, row: Row | null = null) {
  const calls: { fn: string; args: Row }[] = [];
  return {
    calls,
    from() {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: row, error: null }),
      };
      return q;
    },
    async rpc(fn: string, args: Row) {
      calls.push({ fn, args });
      return rpcResult;
    },
  };
}

describe("headless render mcp tools", () => {
  it("are on the server's list, and say what they cost", () => {
    expect(HEADLESS_RENDER_TOOLS.map((t) => t.name)).toEqual(["queue_headless_render", "get_headless_render"]);
    expect(TOOLS.map((t) => t.name)).toEqual(expect.arrayContaining(["queue_headless_render", "get_headless_render"]));
    for (const tool of HEADLESS_RENDER_TOOLS) expect(tool.description).toMatch(/\$0/);
    expect(HEADLESS_RENDER_TOOLS[0].description).toMatch(/gcp-l4-blender/);
    expect(HEADLESS_RENDER_TOOLS[0].description).toMatch(/no local fallback/i);
  });

  it("queues through the owner's door with a structured request, pinned to the L4 worker", async () => {
    const user = fakeUser();
    const out = await runHeadlessRenderTool(user, "queue_headless_render", {
      project_id: PID,
      files: [{ asset_id: ASSET, name: "scene.blend", role: "blend" }],
      blender: { frame: 1 },
      command: "blender -b",
    });
    expect(out).toMatchObject({ job_id: "job-1", cost_usd: 0, target_worker_id: "gcp-l4-blender" });
    expect(user.calls[0].fn).toBe("queue_headless_render");
    expect(user.calls[0].args.p_target_worker_id).toBe("gcp-l4-blender");
    expect(user.calls[0].args.p_job).toMatchObject({ files: [{ asset_id: ASSET, name: "scene.blend", role: "blend" }] });
  });

  it("refuses a host path in a script argument", async () => {
    const user = fakeUser();
    await expect(runHeadlessRenderTool(user, "queue_headless_render", {
      project_id: PID,
      files: [{ asset_id: ASSET, name: "guide.py", role: "script" }],
      script_args: ["/Users/workhard/out"],
    })).rejects.toThrow(/relative name|host path/);
  });
});
