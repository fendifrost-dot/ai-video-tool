// Lining a take up to the song, from the MCP side. $0. The Mac Studio worker runs the measurement.
// queue_take_sync calls the owner's door (SQL queue_take_sync): two asset ids, no path, no command.
// get_take_sync reads what is stored. Neither tool changes a cut, a shot, or the song.
import { songZeroFrame } from "../_shared/takeSync.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const TAKE_SYNC_TOOLS = [
  {
    name: "queue_take_sync",
    description:
      "Queue the measurement of where one take sits on the song, as a job for the owner's Studio worker. $0. The worker takes the take and the song from AVT Storage, checks each file against the sha256 on its asset row, measures the take's own audio against the song master, and one performance_syncs row is written: song_time = take_time * (1 + drift_ppm/1e6) + offset_seconds. A negative offset means the camera was rolling before the song started. A sync a person set or confirmed is not replaced. song_asset_id may be left out when the project has exactly one audio asset. A take already queued or running returns that job. Read the result with get_take_sync, the job with avt_job_status.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        take_asset_id: { type: "string", description: "A video asset in this project: the take as filmed." },
        song_asset_id: { type: "string", description: "The song master, an audio asset in this project. Optional when there is exactly one." },
      },
      required: ["project_id", "take_asset_id"],
    },
  },
  {
    name: "get_take_sync",
    description:
      "Read how the project's takes sit on the song. For each performance take: its sync (offset_seconds, drift_ppm, status, whether the measurement was confident, how many windows agreed sample for sample and, when that vote was taken, by rhythm, whether the measured files matched their asset rows) and the take frame where the song starts. Also the latest sync job for each. A take with no sync says so. Read only. $0.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        take_asset_id: { type: "string", description: "Optional. One take only." },
      },
      required: ["project_id"],
    },
  },
] as const;

export const TAKE_SYNC_TOOL_NAMES = TAKE_SYNC_TOOLS.map((tool) => tool.name);

function uuidArg(args: Record<string, unknown>, key: string, required: boolean): string | null {
  const raw = args[key];
  if (raw === undefined || raw === null || raw === "") {
    if (required) throw new Error(`${key} is required`);
    return null;
  }
  if (typeof raw !== "string" || !UUID.test(raw.trim())) throw new Error(`${key} must be a uuid`);
  return raw.trim();
}

function fpsOf(row: { frame_count?: unknown; duration_seconds?: unknown; metadata_json?: unknown }): number | null {
  const meta = row.metadata_json && typeof row.metadata_json === "object" ? (row.metadata_json as Record<string, unknown>) : {};
  const named = typeof meta.fps === "number" && meta.fps > 0 ? meta.fps : null;
  if (named) return named;
  const frames = Number(row.frame_count);
  const seconds = Number(row.duration_seconds);
  if (Number.isFinite(frames) && Number.isFinite(seconds) && frames > 0 && seconds > 0) return Math.round((frames / seconds) * 1000) / 1000;
  return null;
}

// deno-lint-ignore no-explicit-any
export async function runTakeSyncTool(user: any, name: string, args: Record<string, unknown>) {
  const projectId = uuidArg(args, "project_id", true) as string;
  if (name === "queue_take_sync") {
    const takeId = uuidArg(args, "take_asset_id", true) as string;
    let songId = uuidArg(args, "song_asset_id", false);
    if (!songId) {
      const { data, error } = await user.from("project_assets").select("id, file_url").eq("project_id", projectId).eq("asset_type", "audio");
      if (error) throw new Error(error.message);
      const songs = Array.isArray(data) ? (data as { id: string; file_url: string | null }[]) : [];
      if (songs.length !== 1) {
        throw new Error(
          songs.length === 0
            ? "this project has no audio asset: add the song master first"
            : `this project has ${songs.length} audio assets; name the song master with song_asset_id: ${songs.map((s) => `${s.id} (${String(s.file_url ?? "").split("/").pop()})`).join(", ")}`,
        );
      }
      songId = songs[0].id;
    }
    const { data, error } = await user.rpc("queue_take_sync", { p_project_id: projectId, p_take_asset_id: takeId, p_song_asset_id: songId });
    if (error) throw new Error(error.message);
    return { job_id: data, cost_usd: 0, take_asset_id: takeId, song_asset_id: songId, note: "The Studio worker measures it. Read the result with get_take_sync." };
  }
  if (name === "get_take_sync") {
    const only = uuidArg(args, "take_asset_id", false);
    let takesQuery = user
      .from("project_assets")
      .select("id, file_url, footage_role, asset_type, duration_seconds, frame_count, metadata_json")
      .eq("project_id", projectId);
    takesQuery = only ? takesQuery.eq("id", only) : takesQuery.eq("asset_type", "reference_video").eq("footage_role", "performance");
    const takes = await takesQuery;
    if (takes.error) throw new Error(takes.error.message);
    const syncs = await user.from("performance_syncs").select("id, performance_asset_id, song_asset_id, offset_seconds, drift_ppm, method, status, confidence_json, notes, updated_at").eq("project_id", projectId);
    if (syncs.error) throw new Error(syncs.error.message);
    const jobs = await user.from("edit_renders").select("id, status, progress, error, settings, created_at, finished_at").eq("project_id", projectId).eq("job_kind", "blender").order("created_at", { ascending: false }).limit(200);
    if (jobs.error) throw new Error(jobs.error.message);
    const syncOf = new Map<string, Record<string, unknown>>();
    for (const row of (syncs.data ?? []) as Record<string, unknown>[]) syncOf.set(String(row.performance_asset_id), row);
    const jobOf = new Map<string, Record<string, unknown>>();
    for (const row of (jobs.data ?? []) as Record<string, unknown>[]) {
      const settings = (row.settings ?? {}) as Record<string, unknown>;
      if (settings.method_id !== "take-song-sync") continue;
      const take = String(settings.take_asset_id ?? "");
      if (!jobOf.has(take)) jobOf.set(take, row);
    }
    const rows = ((takes.data ?? []) as Record<string, unknown>[]).map((take) => {
      const id = String(take.id);
      const sync = syncOf.get(id) ?? null;
      const job = jobOf.get(id) ?? null;
      const fps = fpsOf(take);
      const conf = (sync?.confidence_json ?? {}) as Record<string, unknown>;
      const offset = sync ? Number(sync.offset_seconds) : null;
      const drift = sync ? Number(sync.drift_ppm) : null;
      return {
        take_asset_id: id,
        file: String(take.file_url ?? "").split("/").pop() ?? null,
        fps,
        sync: sync
          ? {
              id: sync.id,
              offset_seconds: offset,
              drift_ppm: drift,
              status: sync.status,
              method: sync.method,
              song_asset_id: sync.song_asset_id,
              confident: conf.confident ?? null,
              windows_consistent: conf.windowsConsistent ?? null,
              windows_total: conf.windowsTotal ?? null,
              rhythm_windows_consistent: conf.rhythmWindowsConsistent ?? null,
              rhythm_windows_total: conf.rhythmWindowsTotal ?? null,
              rhythm_offset_seconds: conf.rhythmMedianOffsetSeconds ?? null,
              take_verified: conf.take_verified ?? null,
              song_verified: conf.song_verified ?? null,
              // the take's own clock at song 0:00, and that as a frame of the take
              song_zero_take_seconds: offset !== null && drift !== null ? Math.round((-offset / (1 + drift / 1e6)) * 10000) / 10000 : null,
              song_zero_take_frame: offset !== null && drift !== null && fps ? Math.round(songZeroFrame(offset, drift, fps) * 100) / 100 : null,
              notes: sync.notes ?? null,
              updated_at: sync.updated_at ?? null,
            }
          : null,
        note: sync ? null : "no sync yet: queue_take_sync measures it",
        latest_job: job ? { job_id: job.id, status: job.status, progress: job.progress ?? null, error: job.error ?? null, created_at: job.created_at, finished_at: job.finished_at ?? null } : null,
      };
    });
    return { project_id: projectId, takes: rows, formula: "song_time = take_time * (1 + drift_ppm/1e6) + offset_seconds" };
  }
  throw new Error(`unknown tool ${name}`);
}
