import { describe, expect, it } from "vitest";
import { TOOLS } from "./contract.ts";
import { TAKE_SYNC_TOOLS, runTakeSyncTool } from "./takeSyncHandlers.ts";

const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const TAKE = "bed41367-3059-4433-b9b3-37e7799c8141";
const SONG = "14eedbe0-3068-4526-b38d-117cee141dce";

type Row = Record<string, unknown>;

/** A user client over fixed tables: every filter is an equality, which is all these tools use. */
function fakeUser(tables: Record<string, Row[]>, rpcResult: { data: unknown; error: { message: string } | null } = { data: "job-1", error: null }) {
  const calls: { fn: string; args: Row }[] = [];
  const user = {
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
  return user;
}

const takeRow = { id: TAKE, project_id: PID, asset_type: "reference_video", footage_role: "performance", file_url: `u/${PID}/takes/originals/IMG_6547.MOV`, duration_seconds: 214.618, frame_count: 5151, metadata_json: {} };
const songRow = { id: SONG, project_id: PID, asset_type: "audio", file_url: `u/${PID}/MEDITATE_cut_0-158.00.wav` };

describe("take sync mcp tools", () => {
  it("are on the server's list, and say what they cost", () => {
    expect(TAKE_SYNC_TOOLS.map((t) => t.name)).toEqual(["queue_take_sync", "get_take_sync"]);
    expect(TOOLS.map((t) => t.name)).toEqual(expect.arrayContaining(["queue_take_sync", "get_take_sync"]));
    for (const tool of TAKE_SYNC_TOOLS) expect(tool.description).toMatch(/\$0/);
  });

  it("queues through the owner's door with two asset ids and nothing else", async () => {
    const user = fakeUser({ project_assets: [takeRow, songRow] });
    const out = await runTakeSyncTool(user, "queue_take_sync", { project_id: PID, take_asset_id: TAKE, song_asset_id: SONG, command: "rm -rf /" });
    expect(out).toMatchObject({ job_id: "job-1", cost_usd: 0, take_asset_id: TAKE, song_asset_id: SONG });
    expect(user.calls).toEqual([{ fn: "queue_take_sync", args: { p_project_id: PID, p_take_asset_id: TAKE, p_song_asset_id: SONG } }]);
  });

  it("finds the song when the project has exactly one, and asks when it has two", async () => {
    const one = fakeUser({ project_assets: [takeRow, songRow] });
    await runTakeSyncTool(one, "queue_take_sync", { project_id: PID, take_asset_id: TAKE });
    expect(one.calls[0].args.p_song_asset_id).toBe(SONG);
    const two = fakeUser({ project_assets: [takeRow, songRow, { ...songRow, id: "00000000-0000-4000-8000-000000000001", file_url: "u/p/other.wav" }] });
    await expect(runTakeSyncTool(two, "queue_take_sync", { project_id: PID, take_asset_id: TAKE })).rejects.toThrow(/2 audio assets; name the song master.*other\.wav/);
    expect(two.calls).toEqual([]);
    const none = fakeUser({ project_assets: [takeRow] });
    await expect(runTakeSyncTool(none, "queue_take_sync", { project_id: PID, take_asset_id: TAKE })).rejects.toThrow(/no audio asset/);
  });

  it("refuses an id that is not a uuid, and passes the database's refusal on", async () => {
    const user = fakeUser({ project_assets: [takeRow, songRow] });
    await expect(runTakeSyncTool(user, "queue_take_sync", { project_id: PID, take_asset_id: "../x" })).rejects.toThrow(/take_asset_id must be a uuid/);
    await expect(runTakeSyncTool(user, "queue_take_sync", { project_id: PID })).rejects.toThrow(/take_asset_id is required/);
    const refused = fakeUser({ project_assets: [takeRow, songRow] }, { data: null, error: { message: "take not found in this project" } });
    await expect(runTakeSyncTool(refused, "queue_take_sync", { project_id: PID, take_asset_id: TAKE })).rejects.toThrow(/take not found in this project/);
  });

  it("reads each take's place on the song, the frame where the song starts, and its last job", async () => {
    const user = fakeUser({
      project_assets: [takeRow, songRow, { ...takeRow, id: "00000000-0000-4000-8000-000000000002", file_url: "u/p/IMG_6548.MOV" }],
      performance_syncs: [
        { id: "s1", project_id: PID, performance_asset_id: TAKE, song_asset_id: SONG, offset_seconds: -23.5, drift_ppm: 0, method: "browser_envelope_gcc_phat", status: "auto", confidence_json: { confident: true, windowsConsistent: 8, windowsTotal: 8, take_verified: true, song_verified: true }, notes: null, updated_at: "t" },
      ],
      edit_renders: [
        { id: "j2", project_id: PID, job_kind: "blender", status: "complete", progress: 1, error: null, settings: { method_id: "take-song-sync", take_asset_id: TAKE }, created_at: "2", finished_at: "3" },
        { id: "j1", project_id: PID, job_kind: "blender", status: "failed", progress: 0, error: "x", settings: { method_id: "take-song-sync", take_asset_id: TAKE }, created_at: "1", finished_at: "1" },
        { id: "c1", project_id: PID, job_kind: "blender", status: "complete", settings: { method_id: "meditate-crane" }, created_at: "4" },
      ],
    });
    const out = (await runTakeSyncTool(user, "get_take_sync", { project_id: PID })) as { takes: Row[] };
    expect(out.takes).toHaveLength(2);
    const first = out.takes.find((t) => t.take_asset_id === TAKE) as { sync: Row; latest_job: Row; fps: number; file: string };
    expect(first.file).toBe("IMG_6547.MOV");
    expect(first.fps).toBeCloseTo(24, 1);
    expect(first.sync).toMatchObject({ offset_seconds: -23.5, status: "auto", confident: true, windows_consistent: 8, take_verified: true, song_zero_take_seconds: 23.5 });
    expect(first.sync.song_zero_take_frame as number).toBeCloseTo(23.5 * first.fps, 1);
    expect(first.latest_job).toMatchObject({ job_id: "j2", status: "complete" });
    const second = out.takes.find((t) => t.take_asset_id !== TAKE) as { sync: unknown; note: string; latest_job: unknown };
    expect(second).toMatchObject({ sync: null, latest_job: null, note: expect.stringMatching(/no sync yet/) });
  });
});
