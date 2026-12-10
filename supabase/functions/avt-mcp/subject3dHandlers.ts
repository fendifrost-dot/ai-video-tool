// A front-view relief, from the MCP side. $0. The Mac Studio worker runs the measurement.
// It was named a "3D subject" until 10 Dec 2026. The tool names, the table and the fields keep that name, because
// saved shots, job rows and the worker depend on them. It is not a full 3D model (HARD_RULES, "Full 3D means full 3D").
// queue_subject_3d_build calls the owner's door (SQL queue_subject_3d_build): a name and asset ids, no path, no
// command. get_subject_3d reads what is stored. Neither tool changes a take, a shot, a cut, or the song.
import { MAX_VIEWS, MIN_VIEWS, PROFILE_HEIGHTS } from "../_shared/subject3d.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_MAX = 20;

export const SUBJECT_3D_TOOLS = [
  {
    name: "queue_subject_3d_build",
    description:
      `Queue the build of a front-view relief (named a "3D subject" until 10 Dec 2026; the tool and field names keep that name), as a job for the owner's Studio worker. $0, no generation. His front take with depth. Not a full 3D model: there is nothing of his sides or back, so the camera cannot go around him. On Meditate B1 it held to about 12° of sideways travel and his robe smeared from about 17°. A front-view relief is a small record of one performer, measured once per video from his own takes: how far each height of him reaches toward the camera and away from it (${PROFILE_HEIGHTS} numbers for his front, ${PROFILE_HEIGHTS} for his back), plus a report and a report sheet. A shot whose camera moves near the front view reads it instead of treating him as a flat card. front_asset_id is the take the shots use. view_asset_ids are ${MIN_VIEWS} to ${MAX_VIEWS} other takes of the same performance from other angles. Every take must already be lined up to the song (queue_take_sync, then get_take_sync), because the worker finds the same instant in each take from those numbers; a take that is not lined up is refused here. The same front and views already queued or building return that subject. Read the result with get_subject_3d, the job with avt_job_status.`,
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        name: { type: "string", description: "What to call this subject, 1 to 80 characters: the performer, and the outfit if there is more than one." },
        front_asset_id: { type: "string", description: "A video asset in this project: the take the shots use, him facing the camera." },
        view_asset_ids: {
          type: "array",
          items: { type: "string" },
          minItems: MIN_VIEWS,
          maxItems: MAX_VIEWS,
          description: `${MIN_VIEWS} to ${MAX_VIEWS} other video assets in this project: the same performance from other angles. Not the front take, and no take twice.`,
        },
      },
      required: ["project_id", "name", "front_asset_id", "view_asset_ids"],
    },
  },
  {
    name: "get_subject_3d",
    description:
      "Read the project's front-view reliefs (named \"3D subjects\" until 10 Dec 2026; each is his front take with depth, not a full 3D model), newest first (at most 20), or one of them with subject_id. For each: its name, status (queued, building, ready, failed), error, the front take and the other views it was measured from, the report (how each take was read: its angle, how many samples were found, whether it was used), the report sheet's asset id, and the build job's status and progress. The profile itself (the numbers for his front and his back) comes only with with_profile: true. Read only. $0.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        subject_id: { type: "string", description: "Optional. One subject only." },
        with_profile: { type: "boolean", description: "Also return profile: { front, back }. Left out by default." },
      },
      required: ["project_id"],
    },
  },
] as const;

export const SUBJECT_3D_TOOL_NAMES = SUBJECT_3D_TOOLS.map((tool) => tool.name);

function uuidArg(args: Record<string, unknown>, key: string, required: boolean): string | null {
  const raw = args[key];
  if (raw === undefined || raw === null || raw === "") {
    if (required) throw new Error(`${key} is required`);
    return null;
  }
  if (typeof raw !== "string" || !UUID.test(raw.trim())) throw new Error(`${key} must be a uuid`);
  return raw.trim();
}

/** The other views, checked here so a slip is named before the database is asked. The database checks again. */
function viewArgs(args: Record<string, unknown>, frontId: string): string[] {
  const raw = args.view_asset_ids;
  if (raw === undefined || raw === null) throw new Error("view_asset_ids is required");
  if (!Array.isArray(raw)) throw new Error("view_asset_ids must be a list of asset ids");
  if (raw.length < MIN_VIEWS || raw.length > MAX_VIEWS) throw new Error(`view_asset_ids takes ${MIN_VIEWS} to ${MAX_VIEWS} takes, not ${raw.length}`);
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !UUID.test(item.trim())) throw new Error("view_asset_ids must be a list of uuids");
    const id = item.trim();
    if (id.toLowerCase() === frontId.toLowerCase()) throw new Error("the front take cannot also be one of the views");
    if (out.some((seen) => seen.toLowerCase() === id.toLowerCase())) throw new Error("the same take is named twice in view_asset_ids");
    out.push(id);
  }
  return out;
}

type Row = Record<string, unknown>;

const LIVE_JOB = ["queued", "rendering"];

function subjectOut(row: Row, job: Row | null, withProfile: boolean) {
  const waiting = row.status === "queued" || row.status === "building";
  // a job that was cancelled, or reaped three times, leaves its subject saying "building": say what is true
  const stranded = waiting && job !== null && !LIVE_JOB.includes(String(job.status));
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    error: row.error ?? null,
    front_asset_id: row.front_asset_id,
    view_asset_ids: Array.isArray(row.view_asset_ids) ? row.view_asset_ids : [],
    report: row.report ?? null,
    report_asset_id: row.report_asset_id ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    job: job ? { job_id: job.id, status: job.status, progress: job.progress ?? null, error: job.error ?? null } : row.build_render_id ? { job_id: row.build_render_id, status: null, progress: null, error: null } : null,
    ...(withProfile ? { profile: row.profile ?? null } : {}),
    note: stranded ? `the build job is ${String(job?.status)} and the subject was not finished: queue it again with queue_subject_3d_build` : null,
  };
}

// deno-lint-ignore no-explicit-any
export async function runSubject3dTool(user: any, name: string, args: Record<string, unknown>) {
  const projectId = uuidArg(args, "project_id", true) as string;
  if (name === "queue_subject_3d_build") {
    const rawName = args.name;
    if (typeof rawName !== "string" || rawName.trim() === "") throw new Error("name is required");
    const subjectName = rawName.trim().replace(/\s+/g, " ");
    if (subjectName.length > 80) throw new Error("name must be 80 characters or fewer");
    const frontId = uuidArg(args, "front_asset_id", true) as string;
    const viewIds = viewArgs(args, frontId);
    const { data, error } = await user.rpc("queue_subject_3d_build", { p_project_id: projectId, p_name: subjectName, p_front_asset_id: frontId, p_view_asset_ids: viewIds });
    if (error) throw new Error(error.message);
    const subjectId = typeof data === "string" ? data : null;
    if (!subjectId) throw new Error("the build was queued but no subject id came back");
    // the row is read back: it carries the job's id, and when these takes were already queued it is that earlier row
    const read = await user.from("subjects_3d").select("id, name, status, build_render_id").eq("id", subjectId).maybeSingle();
    if (read.error) throw new Error(read.error.message);
    const row = (read.data ?? null) as Row | null;
    return {
      subject_id: subjectId,
      job_id: row?.build_render_id ?? null,
      status: row?.status ?? "queued",
      name: row?.name ?? subjectName,
      cost_usd: 0,
      front_asset_id: frontId,
      view_asset_ids: viewIds,
      next: "The Studio worker measures it. Read the result with get_subject_3d (subject_id), the job with avt_job_status (job_id).",
    };
  }
  if (name === "get_subject_3d") {
    const only = uuidArg(args, "subject_id", false);
    const withProfile = args.with_profile === true;
    const columns = `id, name, status, error, front_asset_id, view_asset_ids, build_render_id, report, report_asset_id, created_at, updated_at${withProfile ? ", profile" : ""}`;
    let query = user.from("subjects_3d").select(columns).eq("project_id", projectId);
    if (only) query = query.eq("id", only);
    const subjects = await query.order("created_at", { ascending: false }).limit(only ? 1 : LIST_MAX);
    if (subjects.error) throw new Error(subjects.error.message);
    const rows = (Array.isArray(subjects.data) ? subjects.data : []) as Row[];
    if (only && rows.length === 0) throw new Error("subject not found in this project");
    const jobIds = rows.map((row) => row.build_render_id).filter((id): id is string => typeof id === "string");
    const jobOf = new Map<string, Row>();
    if (jobIds.length > 0) {
      const jobs = await user.from("edit_renders").select("id, status, progress, error").in("id", jobIds);
      if (jobs.error) throw new Error(jobs.error.message);
      for (const job of (jobs.data ?? []) as Row[]) jobOf.set(String(job.id), job);
    }
    const out = rows.map((row) => subjectOut(row, typeof row.build_render_id === "string" ? (jobOf.get(row.build_render_id) ?? null) : null, withProfile));
    if (only) return { project_id: projectId, subject: out[0] };
    return {
      project_id: projectId,
      subjects: out,
      note: out.length === 0 ? "no front-view relief yet: queue_subject_3d_build measures one" : null,
    };
  }
  throw new Error(`unknown tool ${name}`);
}
