// A take's matte, from the MCP side. $0. The Mac Studio worker makes it (SAM 3 for the first frame, MatAnyone2 for
// every frame, both open source and local; no provider). queue_take_matte calls the owner's door (SQL
// queue_take_matte): one asset id and the matte's options, no path, no command. get_take_matte reads the mattes made
// of a take and the latest job for each. Neither tool changes a take, a shot or a cut.
import { MATTE_DEFAULTS, MATTE_KERNEL_MAX, MATTE_MAX_SIZE_RANGE, TAKE_MATTE_METHOD, normalizeMatteOptions } from "../_shared/takeMatte.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const TAKE_MATTE_TOOLS = [
  {
    name: "queue_take_matte",
    description:
      `Queue the matte of one take as a job for the owner's Studio worker. $0, no provider: SAM 3 finds him on the take's first frame (text prompt, "${MATTE_DEFAULTS.prompt}" unless given; with a point, the instance that holds it; with a box, the one that best covers it; else the largest), and MatAnyone2 carries that mask over every frame, both run locally. The worker takes the take from AVT Storage and checks it against the sha256 on its asset row. The matte is a grey video, white where he is, at the take's own size and frame rate, with exactly the take's count of frames (counted as packets and as decoded frames on both files; a take whose two counts differ, or that is not one picture stream, stops the job in words). It is filed as a new video asset of the project (source_take_asset_id = the take), unselected and unapproved, ready to be named as a take card's matte_asset_id, with three stills (first, middle and last frame, take and matte side by side) as reference pictures. Speed: about 15 s a frame at 1536x2048 on the Studio; max_size brings the take's shorter side down for the matting and the matte is brought back to the take's size (said in the result). A draft for a person to judge, not an approved method. The same take with the same options already queued or running returns that job. Read the result with get_take_matte, the job with avt_job_status.`,
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        take_asset_id: { type: "string", description: "A video asset in this project (reference_video, edited_clip or generated_clip): the take window to matte." },
        prompt: { type: "string", description: `SAM 3's text prompt for the first frame. Default "${MATTE_DEFAULTS.prompt}". 1 to 60 letters, spaces, hyphens or apostrophes.` },
        point: { type: "array", items: { type: "number" }, description: "Optional. [x, y], a point on him in the take's first frame, each a share of the frame from 0 to 1 (x right, y down). Not with box." },
        box: { type: "array", items: { type: "number" }, description: "Optional. [x0, y0, x1, y1], a box round him in the first frame, shares from 0 to 1. Not with point." },
        max_size: { type: "integer", description: `Optional. MatAnyone2's max_size: when the take's shorter side is over it, the frames are brought down to it for the matting (${MATTE_MAX_SIZE_RANGE[0]} to ${MATTE_MAX_SIZE_RANGE[1]}). Left out: full size.` },
        erode: { type: "integer", description: `MatAnyone2's erode kernel on the first-frame mask, pixels, 0 to ${MATTE_KERNEL_MAX}. Default ${MATTE_DEFAULTS.erode}.` },
        dilate: { type: "integer", description: `MatAnyone2's dilate kernel on the first-frame mask, pixels, 0 to ${MATTE_KERNEL_MAX}. Default ${MATTE_DEFAULTS.dilate}.` },
      },
      required: ["project_id", "take_asset_id"],
    },
  },
  {
    name: "get_take_matte",
    description:
      "Read the mattes made of a project's takes on the Studio (method take-matte). For each matte: its asset id, the take it was made from and that take's sha256, the count of frames of both (equal), size, the models and their weights' sha256, the settings used (and the size the matting ran at), the seconds it took, and its three still asset ids. Also the latest matte job for each take, with its status and error. Read only. $0.",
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

export const TAKE_MATTE_TOOL_NAMES = TAKE_MATTE_TOOLS.map((tool) => tool.name);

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
export async function runTakeMatteTool(user: any, name: string, args: Record<string, unknown>) {
  const projectId = uuidArg(args, "project_id", true) as string;
  if (name === "queue_take_matte") {
    const takeId = uuidArg(args, "take_asset_id", true) as string;
    const given: Record<string, unknown> = {};
    for (const key of ["prompt", "point", "box", "max_size", "erode", "dilate"]) if (args[key] !== undefined && args[key] !== null) given[key] = args[key];
    const options = normalizeMatteOptions(given);
    if (!options.ok) throw new Error(options.error);
    // the options go whole, normalized: the same matte asked twice is the same row, and the door finds it
    const { data, error } = await user.rpc("queue_take_matte", { p_project_id: projectId, p_take_asset_id: takeId, p_options: options.options });
    if (error) throw new Error(error.message);
    return { job_id: data, cost_usd: 0, take_asset_id: takeId, options: options.options, note: "The Studio worker makes it. Read the result with get_take_matte." };
  }
  if (name === "get_take_matte") {
    const only = uuidArg(args, "take_asset_id", false);
    let mattesQuery = user
      .from("project_assets")
      .select("id, file_url, asset_type, source_take_asset_id, width, height, frame_count, fps, sha256, approval_status, metadata_json, created_at")
      .eq("project_id", projectId)
      .eq("asset_type", "edited_clip");
    if (only) mattesQuery = mattesQuery.eq("source_take_asset_id", only);
    const mattes = await mattesQuery;
    if (mattes.error) throw new Error(mattes.error.message);
    const jobs = await user.from("edit_renders").select("id, status, progress, error, settings, created_at, finished_at").eq("project_id", projectId).eq("job_kind", "blender").order("created_at", { ascending: false }).limit(200);
    if (jobs.error) throw new Error(jobs.error.message);
    const rows = ((mattes.data ?? []) as Record<string, unknown>[])
      .filter((a) => isRecord(a.metadata_json) && a.metadata_json.method_id === TAKE_MATTE_METHOD)
      .map((a) => {
        const meta = a.metadata_json as Record<string, unknown>;
        return {
          matte_asset_id: a.id,
          take_asset_id: a.source_take_asset_id ?? meta.source_take_asset_id ?? null,
          take_sha256: meta.source_take_sha256 ?? null,
          take_verified: meta.source_take_verified ?? null,
          frame_count: meta.frame_count ?? null,
          width: a.width,
          height: a.height,
          fps: a.fps,
          rate: meta.rate ?? null,
          matte_sha256: a.sha256,
          approval_status: a.approval_status,
          model: meta.model ?? null,
          first_frame: meta.first_frame ?? null,
          settings: meta.settings ?? null,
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
      if (settings.method_id !== TAKE_MATTE_METHOD) continue;
      const take = String(settings.take_asset_id ?? "").toLowerCase();
      if (only && take !== only) continue;
      if (seen.has(take)) continue;
      seen.add(take);
      latest.push({ take_asset_id: take, job_id: row.id, status: row.status, progress: row.progress ?? null, error: row.error ?? null, options: settings.options ?? null, created_at: row.created_at, finished_at: row.finished_at ?? null });
    }
    return {
      project_id: projectId,
      mattes: rows,
      latest_jobs: latest,
      note: rows.length ? "A matte is a draft: it is filed unapproved. Name it as a take card's matte_asset_id to use it." : "no matte yet: queue_take_matte makes one",
    };
  }
  throw new Error(`unknown tool ${name}`);
}
