// A headless Blender render, from the MCP side. $0. The L4 worker runs Blender. The job carries asset ids
// and a structured request, never a command. Default worker: gcp-l4-blender.
import { DEFAULT_CLOUD_WORKER, normalizeCloudWorkerId, normalizeHeadlessJob } from "../_shared/headlessRender.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const HEADLESS_RENDER_TOOLS = [
  {
    name: "queue_headless_render",
    description:
      "Queue a headless Blender render of files already uploaded to this project, as a job for the Google Cloud L4 worker gcp-l4-blender. If that VM is stopped, this starts cmew-blender-l4 and waits for the worker heartbeat before the job is queued. $0, no generation, no paid call. files is a list of {asset_id, name, role} where role is blend, script or extra. blender may name engine, format, frame, frame_start, frame_end, animation and output_name. script_args are the strings after --. The job row cannot carry a command, a host path or a shell string. target_worker_id defaults to gcp-l4-blender. Read the job with avt_job_status and avt_job_outputs. There is no local fallback.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        files: { type: "array", description: "Uploaded assets: {asset_id, name, role} with role blend, script or extra." },
        blender: { type: "object", description: "Optional. engine, format, frame, frame_start, frame_end, animation, output_name." },
        script_args: { type: "array", description: "Optional. Strings passed to the Python script after --." },
        timeout_seconds: { type: "integer", description: "Optional. 30 to 5400. Default 1800." },
        target_worker_id: { type: "string", description: `Optional. Default ${DEFAULT_CLOUD_WORKER}.` },
      },
      required: ["project_id", "files"],
    },
  },
  {
    name: "get_headless_render",
    description: "Read one headless-render job: status, error, the zip asset and the files the worker packed. Read only. $0.",
    inputSchema: {
      type: "object",
      properties: {
        job_id: { type: "string" },
      },
      required: ["job_id"],
    },
  },
] as const;

export const HEADLESS_RENDER_TOOL_NAMES = HEADLESS_RENDER_TOOLS.map((tool) => tool.name);

function uuidArg(args: Record<string, unknown>, key: string): string {
  const raw = args[key];
  if (typeof raw !== "string" || !UUID.test(raw.trim())) throw new Error(`${key} must be a uuid`);
  return raw.trim().toLowerCase();
}

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

// deno-lint-ignore no-explicit-any
export async function runHeadlessRenderTool(user: any, name: string, args: Record<string, unknown>) {
  if (name === "queue_headless_render") {
    const projectId = uuidArg(args, "project_id");
    const job = normalizeHeadlessJob({
      files: args.files,
      blender: args.blender,
      script_args: args.script_args,
      timeout_seconds: args.timeout_seconds,
    });
    if (!job.ok) throw new Error(job.error);
    const target = normalizeCloudWorkerId(args.target_worker_id);
    if (!target.ok) throw new Error(target.error);
    const { data, error } = await user.rpc("queue_headless_render", {
      p_project_id: projectId,
      p_job: job.job,
      p_target_worker_id: target.id,
    });
    if (error) throw new Error(error.message);
    return {
      job_id: data,
      cost_usd: 0,
      target_worker_id: target.id,
      note: "The cloud Blender worker renders it. There is no local fallback. Read the job with avt_job_status.",
    };
  }
  if (name === "get_headless_render") {
    const jobId = uuidArg(args, "job_id");
    const { data, error } = await user.from("edit_renders").select("id, status, progress, error, settings, output_asset_id, output_asset_ids, output_path, output_bucket, created_at, finished_at, target_worker_id").eq("id", jobId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("job not found");
    const settings = isRecord(data.settings) ? data.settings : {};
    if (settings.method_id !== "headless-render") throw new Error("that job is not a headless render");
    return {
      job_id: data.id,
      status: data.status,
      progress: data.progress ?? 0,
      error: data.error ?? null,
      target_worker_id: data.target_worker_id ?? null,
      output_asset_id: data.output_asset_id ?? null,
      output_asset_ids: data.output_asset_ids ?? [],
      output_bucket: data.output_bucket ?? null,
      output_path: data.output_path ?? null,
      result: settings.result ?? null,
      created_at: data.created_at,
      finished_at: data.finished_at ?? null,
    };
  }
  throw new Error(`unknown tool ${name}`);
}
