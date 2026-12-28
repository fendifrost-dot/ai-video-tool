// A clip slowed down, from the MCP side. $0. The Mac Studio worker makes it with one ffmpeg command (no provider).
// queue_clip_retime calls the owner's door (SQL queue_clip_retime): one asset id and the retime's options, no path,
// no command. get_clip_retime reads the slowed clips made of a project's clips and the latest job for each. Neither
// tool changes a clip, a shot or a cut.
import { CLIP_RETIME_METHOD, RETIME_DEFAULTS, RETIME_FPS_RANGE, RETIME_SPEED_RANGE, normalizeRetimeOptions } from "../_shared/clipRetime.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CLIP_RETIME_TOOLS = [
  {
    name: "queue_clip_retime",
    description:
      `Queue a slowed-down copy of one clip as a job for the owner's Studio worker. $0, no provider: one ffmpeg command stretches the clip's pictures by 1/speed and makes the new frames at out_fps, by motion-compensated in-betweens (method "mci", the default: ffmpeg minterpolate mi_mode=mci, mc_mode=aobmc, me_mode=bidir, vsbmc=1), blended frames ("blend") or repeated frames ("repeat"). Use it for a plate in slow motion while his real take plays at its own speed: the mask-in pairs a plate to the guide frame by frame and never retimes in silence, so the slowed plate is made first, as its own asset. The output has exactly round(source frames / source fps / speed * out_fps) frames (counted as packets and decoded frames), the source's size, H.264 yuv420p tagged BT.709, no audio. It is filed as a new video asset (parent = the source), unselected and unapproved, with three stills (first, middle, last frame) as reference pictures. mci can tear or smear on fast crossing motion: a draft for a person to judge in motion, not an approved method. The same clip with the same options already queued or running returns that job. Read the result with get_clip_retime, the job with avt_job_status.`,
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        source_asset_id: { type: "string", description: "A video asset in this project (reference_video, edited_clip or generated_clip): the clip to slow down." },
        speed: { type: "number", description: `The new speed as a share of the source's, ${RETIME_SPEED_RANGE[0]} to ${RETIME_SPEED_RANGE[1]}. 0.5 is half speed: the clip lasts twice as long. Default ${RETIME_DEFAULTS.speed}.` },
        method: { type: "string", enum: ["mci", "blend", "repeat"], description: `How the new frames are made. Default "${RETIME_DEFAULTS.method}".` },
        out_fps: { type: "integer", description: `The output's frame rate, ${RETIME_FPS_RANGE[0]} to ${RETIME_FPS_RANGE[1]}. Default ${RETIME_DEFAULTS.out_fps} (the guide's rate).` },
      },
      required: ["project_id", "source_asset_id"],
    },
  },
  {
    name: "get_clip_retime",
    description:
      "Read the slowed clips made on the Studio (method clip-retime): for each, its asset id, the source it was made from and that source's sha256, both counts of frames, the speed, method and rate, size, the seconds it took and its three still asset ids. Also the latest retime job for each source, with its status and error. Read only. $0.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        source_asset_id: { type: "string", description: "Optional. One source clip only." },
      },
      required: ["project_id"],
    },
  },
] as const;

export const CLIP_RETIME_TOOL_NAMES = CLIP_RETIME_TOOLS.map((tool) => tool.name);

function uuidArg(args: Record<string, unknown>, key: string, required: boolean): string | null {
  const raw = args[key];
  if (raw === undefined || raw === null || raw === "") {
    if (required) throw new Error(`${key} is required`);
    return null;
  }
  if (typeof raw !== "string" || !UUID.test(raw.trim())) throw new Error(`${key} must be a uuid`);
  return raw.trim().toLowerCase();
}

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

// deno-lint-ignore no-explicit-any
export async function runClipRetimeTool(user: any, name: string, args: Record<string, unknown>) {
  const projectId = uuidArg(args, "project_id", true) as string;
  if (name === "queue_clip_retime") {
    const sourceId = uuidArg(args, "source_asset_id", true) as string;
    const given: Record<string, unknown> = {};
    for (const key of ["speed", "method", "out_fps"]) if (args[key] !== undefined && args[key] !== null) given[key] = args[key];
    const options = normalizeRetimeOptions(given);
    if (!options.ok) throw new Error(options.error);
    const { data, error } = await user.rpc("queue_clip_retime", { p_project_id: projectId, p_source_asset_id: sourceId, p_options: options.options });
    if (error) throw new Error(error.message);
    return { job_id: data, cost_usd: 0, source_asset_id: sourceId, options: options.options, note: "The Studio worker makes it. Read the result with get_clip_retime." };
  }
  if (name === "get_clip_retime") {
    const only = uuidArg(args, "source_asset_id", false);
    let q = user
      .from("project_assets")
      .select("id, file_url, asset_type, parent_asset_id, width, height, frame_count, fps, sha256, approval_status, metadata_json, created_at")
      .eq("project_id", projectId)
      .eq("asset_type", "edited_clip");
    if (only) q = q.eq("parent_asset_id", only);
    const clips = await q;
    if (clips.error) throw new Error(clips.error.message);
    const jobs = await user.from("edit_renders").select("id, status, progress, error, settings, created_at, finished_at").eq("project_id", projectId).eq("job_kind", "blender").order("created_at", { ascending: false }).limit(200);
    if (jobs.error) throw new Error(jobs.error.message);
    const rows = ((clips.data ?? []) as Record<string, unknown>[])
      .filter((a) => isRecord(a.metadata_json) && a.metadata_json.method_id === CLIP_RETIME_METHOD)
      .map((a) => {
        const meta = a.metadata_json as Record<string, unknown>;
        return {
          retime_asset_id: a.id,
          source_asset_id: meta.source_asset_id ?? a.parent_asset_id ?? null,
          source_sha256: meta.source_sha256 ?? null,
          source_verified: meta.source_verified ?? null,
          frame_count: meta.frame_count ?? null,
          speed: meta.speed ?? null,
          method: meta.retime_method ?? null,
          fps: a.fps,
          source_fps: meta.source_fps ?? null,
          width: a.width,
          height: a.height,
          clip_sha256: a.sha256,
          approval_status: a.approval_status,
          filter: meta.filter ?? null,
          seconds: meta.seconds ?? null,
          stills: meta.stills ?? null,
          job_id: meta.edit_render_id ?? null,
          created_at: a.created_at,
        };
      });
    const latest: Record<string, unknown>[] = [];
    const seen = new Set<string>();
    for (const row of (jobs.data ?? []) as Record<string, unknown>[]) {
      const settings = isRecord(row.settings) ? row.settings : {};
      if (settings.method_id !== CLIP_RETIME_METHOD) continue;
      const src = String(settings.source_asset_id ?? "").toLowerCase();
      if (only && src !== only) continue;
      if (seen.has(src)) continue;
      seen.add(src);
      latest.push({ source_asset_id: src, job_id: row.id, status: row.status, progress: row.progress ?? null, error: row.error ?? null, options: settings.options ?? null, created_at: row.created_at, finished_at: row.finished_at ?? null });
    }
    return {
      project_id: projectId,
      retimes: rows,
      latest_jobs: latest,
      note: rows.length ? "A slowed clip is a draft: it is filed unapproved. Judge it in motion before it is used as a plate." : "no slowed clip yet: queue_clip_retime makes one",
    };
  }
  throw new Error(`unknown tool ${name}`);
}
