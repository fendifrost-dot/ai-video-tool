// Render jobs, worker registration, and cache reports. dry_run inserts nothing.
import { planPutback, queuePutbackArgs } from "../_shared/putback.ts";
import { planCacheReport, planCancel, planJobSubmit, planWorkerRegister, gateJob, parseSkillSchema, taskForCall, type SkillPin } from "./jobContract.ts";
import { isUuid } from "./storeContract.ts";
import { blockWithoutCurrentSpec, specGateCallFromBody } from "../_shared/shotSpecGate.ts";

type Row = Record<string, unknown>;
// deno-lint-ignore no-explicit-any
type Db = any;

type Ctx = { db: Db; userId: string; credentialId: string };

function bang<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

async function audit(ctx: Ctx, tool: string, action: string, table: string, id: string | null, summary: Record<string, unknown>) {
  const { data, error } = await ctx.db.rpc("record_mcp_write", {
    p_credential_id: ctx.credentialId,
    p_tool: tool,
    p_action: action,
    p_subject_table: table,
    p_subject_id: id,
    p_summary: summary,
  });
  if (error) return { audit_id: null as string | null, audit_error: error.message };
  return { audit_id: typeof data === "string" ? data : null };
}

async function owned(ctx: Ctx, table: string, id: string): Promise<Row> {
  // A blender job has no edit sequence. edit_renders_owner also admits job_kind blender
  // on a project this user owns, so status and list can read it. A put-back still uses putback_job.
  const data = bang(await ctx.db.from(table).select("*").eq("id", id).eq("user_id", ctx.userId).maybeSingle());
  if (!data) throw new Error(`${table} row not found`);
  return data as Row;
}

async function loadPins(ctx: Ctx, projectId: unknown): Promise<SkillPin[]> {
  if (typeof projectId !== "string") return [];
  const pins = (bang(
    await ctx.db.from("project_skill_pins").select("skill_id, skill_version_id").eq("user_id", ctx.userId).eq("project_id", projectId),
  ) ?? []) as { skill_id: string; skill_version_id: string }[];
  if (!pins.length) return [];
  const skills = (bang(await ctx.db.from("production_skills").select("id, slug").eq("user_id", ctx.userId)) ?? []) as { id: string; slug: string }[];
  const versions = (bang(await ctx.db.from("production_skill_versions").select("id, parameter_schema").eq("user_id", ctx.userId)) ?? []) as { id: string; parameter_schema: unknown }[];
  const slugOf = new Map(skills.map((skill) => [skill.id, skill.slug]));
  const schemaOf = new Map(versions.map((version) => [version.id, version.parameter_schema]));
  return pins.map((pin) => {
    const slug = slugOf.get(pin.skill_id) ?? "";
    return { slug, skill_version_id: pin.skill_version_id, schema: parseSkillSchema(schemaOf.get(pin.skill_version_id), slug) };
  });
}

async function hasApprovedOverride(ctx: Ctx, shotId: string, skillVersionId: string): Promise<boolean> {
  const rows = (bang(
    await ctx.db.from("skill_override_requests").select("status, skill_version_id").eq("user_id", ctx.userId).eq("shot_id", shotId),
  ) ?? []) as { status: string; skill_version_id: string }[];
  return rows.some((row) => row.status === "approved" && row.skill_version_id === skillVersionId);
}

async function submit(ctx: Ctx, args: Record<string, unknown>) {
  const settings = args.settings && typeof args.settings === "object" && !Array.isArray(args.settings) ? (args.settings as Record<string, unknown>) : {};
  const pins = await loadPins(ctx, args.project_id);
  const task = typeof settings.task === "string" ? settings.task : taskForCall(null, settings);
  const pin = task ? pins.find((item) => item.slug === task) : undefined;
  const shotId = typeof settings.shot_id === "string" ? settings.shot_id : "";
  const approvedOverride = pin && shotId ? await hasApprovedOverride(ctx, shotId, pin.skill_version_id) : false;
  const given = args.skill_version_id == null || args.skill_version_id === "" ? null : String(args.skill_version_id);
  const gated = gateJob({ task, skillVersionId: given, settings, pins, approvedOverride });
  if (!gated.ok) throw new Error(gated.error);
  args = { ...args, skill_version_id: gated.skill_version_id, settings: gated.settings };
  let deps: unknown = null;
  let manifest: Record<string, string> | null = null;
  if (isUuid(args.skill_version_id)) {
    const version = await owned(ctx, "production_skill_versions", String(args.skill_version_id));
    deps = version.dependencies ?? [];
  }
  if (typeof args.assigned_worker === "string") {
    const workers = bang(await ctx.db.rpc("list_edit_workers", {})) as Row[] | null;
    const worker = (workers ?? []).find((row) => row.label === args.assigned_worker || row.id === args.assigned_worker);
    manifest = (worker?.tool_versions as Record<string, string>) ?? null;
  }
  const plan = planJobSubmit(args, deps, manifest);
  if (!plan.ok) throw new Error(plan.error);
  const effect = typeof plan.value.settings.effect === "string" ? plan.value.settings.effect : "";
  if (plan.value.job_kind === "vfx" || plan.value.job_kind === "blender" || effect === "fire_sim") {
    const blocked = await blockWithoutCurrentSpec(ctx.db, specGateCallFromBody({ ...args, ...plan.value.settings }, plan.value.project_id, typeof args.shot_id === "string" ? args.shot_id : typeof plan.value.settings.shot_id === "string" ? plan.value.settings.shot_id : null));
    if (blocked) throw new Error(String(blocked.body.errorMessage));
    const specId = typeof args.shot_spec_id === "string" ? args.shot_spec_id : typeof plan.value.settings.shot_spec_id === "string" ? plan.value.settings.shot_spec_id : null;
    const specHash = typeof args.shot_spec_hash === "string" ? args.shot_spec_hash : typeof plan.value.settings.shot_spec_hash === "string" ? plan.value.settings.shot_spec_hash : null;
    plan.value.settings = { ...plan.value.settings, shot_spec_id: specId, shot_spec_hash: specHash, preflight_id: typeof args.preflight_id === "string" ? args.preflight_id : null };
  }
  if (plan.value.dryRun) return { ...plan.value, inserted: false };
  // A put-back is queued through its own door (SQL queue_putback_job): the job table's policy admits only rows tied
  // to an edit sequence, and that door checks the project and both files are the caller's own.
  if (plan.value.job_kind === "putback") {
    const putback = planPutback(plan.value.settings, plan.value.input_asset_ids);
    if (!putback.ok) throw new Error(putback.error);
    const id = bang(await ctx.db.rpc("queue_putback_job", queuePutbackArgs(plan.value.project_id, putback.value)));
    const logged = await audit(ctx, "avt_job_submit", "queue", "edit_renders", String(id), { job_kind: "putback", preset: putback.value.preset, dry_run: false, cost_usd: 0 });
    return { id, status: "queued", dryRun: false, costUsd: 0, inserted: true, next: "start a worker that can run a put-back (workers/edit-render/README.md), then read avt_job_status", ...logged };
  }
  const row = bang(
    await ctx.db.from("edit_renders").insert({
      user_id: ctx.userId,
      project_id: plan.value.project_id,
      sequence_id: plan.value.sequence_id,
      job_kind: plan.value.job_kind,
      kind: plan.value.job_kind === "edit" ? "proxy" : "job",
      status: "queued",
      plan: { costUsd: 0, settings: plan.value.settings, inputs: plan.value.input_asset_ids },
      cost_usd: 0,
      skill_version_id: plan.value.skill_version_id,
      effect_preset_id: plan.value.effect_preset_id,
      assigned_worker: plan.value.assigned_worker,
      target_worker_id: plan.value.target_worker_id,
      input_asset_ids: plan.value.input_asset_ids,
      settings: plan.value.settings,
      progress: 0,
    }).select("id, status").single(),
  ) as Row;
  const logged = await audit(ctx, "avt_job_submit", "queue", "edit_renders", row.id as string, { job_kind: plan.value.job_kind, dry_run: false, cost_usd: 0 });
  return { id: row.id, status: row.status, dryRun: false, costUsd: 0, inserted: true, ...logged };
}

async function job(ctx: Ctx, id: unknown): Promise<Row> {
  if (!isUuid(id)) throw new Error("job_id must be a uuid");
  // a put-back has no edit sequence, so the table's own policy does not show it: it is read through its own door
  const { data: putback } = await ctx.db.rpc("putback_job", { p_id: id });
  if (putback && typeof putback === "object") return putback as Row;
  return owned(ctx, "edit_renders", id);
}

async function cancel(ctx: Ctx, args: Record<string, unknown>) {
  const row = await job(ctx, args.job_id);
  if (row.job_kind === "putback") throw new Error("a put-back is not cancelled from here: a queued one that no worker takes costs nothing, and a running one finishes or fails on its own");
  const plan = planCancel(String(row.status));
  if (!plan.ok) throw new Error(plan.error);
  bang(await ctx.db.from("edit_renders").update({ status: "cancelled" }).eq("id", row.id).eq("user_id", ctx.userId));
  const logged = await audit(ctx, "avt_job_cancel", "cancel", "edit_renders", row.id as string, { previous: row.status });
  return { id: row.id, status: "cancelled", ...logged };
}

async function register(ctx: Ctx, args: Record<string, unknown>) {
  const plan = planWorkerRegister(args);
  if (!plan.ok) throw new Error(plan.error);
  const row = bang(await ctx.db.rpc("register_edit_worker", {
    p_label: plan.value.label,
    p_secret: plan.value.secret,
    p_os: plan.value.os_name,
    p_tool_versions: plan.value.tool_versions,
    p_manifest: plan.value.capability_manifest,
    p_cache_cap: plan.value.cache_cap_bytes,
  })) as Row;
  const logged = await audit(ctx, "avt_worker_register", "register", "edit_render_workers", (row.id as string) ?? null, { label: plan.value.label });
  return { id: row.id, label: plan.value.label, secret_returned: false, ...logged };
}

async function check(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.worker_id) || !isUuid(args.skill_version_id)) throw new Error("worker_id and skill_version_id must be uuids");
  const version = await owned(ctx, "production_skill_versions", String(args.skill_version_id));
  const workers = (bang(await ctx.db.rpc("list_edit_workers", {})) ?? []) as Row[];
  const worker = workers.find((row) => row.id === args.worker_id);
  if (!worker) throw new Error("worker not found");
  const plan = planJobSubmit(
    { job_kind: "vfx", project_id: "00000000-0000-4000-8000-000000000001", dry_run: true, skill_version_id: version.id, settings: { effect: "flash_frame" }, input_asset_ids: ["00000000-0000-4000-8000-000000000002"] },
    version.dependencies ?? [],
    (worker.tool_versions as Record<string, string>) ?? {},
  );
  if (!plan.ok) throw new Error(plan.error);
  return { worker_id: worker.id, skill_version_id: version.id, compatibility: plan.value.compatibility };
}

async function cacheReport(ctx: Ctx, args: Record<string, unknown>) {
  const plan = planCacheReport(args);
  if (!plan.ok) throw new Error(plan.error);
  bang(await ctx.db.rpc("report_worker_cache", {
    p_worker_id: args.worker_id,
    p_cache_bytes: plan.value.cache_bytes,
    p_cache_cap: plan.value.cap_bytes,
    p_report: { evict: plan.value.evict.map((entry) => entry.key), fetch: plan.value.fetch },
  }));
  const logged = await audit(ctx, "avt_cache_report", "report", "edit_render_workers", String(args.worker_id), {
    evict: plan.value.evict.length,
    deletes_remote: false,
  });
  return { ...plan.value, ...logged };
}

export async function runJobTool(db: Db, userId: string, credentialId: string, name: string, args: Record<string, unknown>) {
  const ctx: Ctx = { db, userId, credentialId };
  if (name === "avt_job_submit") return submit(ctx, args);
  if (name === "avt_job_status") {
    const row = await job(ctx, args.job_id);
    // a put-back says why it failed and what it filed: that is the whole of its status
    if (row.job_kind === "putback") {
      return { id: row.id, status: row.status, job_kind: "putback", preset: row.preset ?? null, attempts: row.attempts ?? 0, error: row.error ?? null, output_asset_id: row.output_asset_id ?? null, worker_id: row.worker_id ?? null, created_at: row.created_at ?? null, finished_at: row.finished_at ?? null };
    }
    const settings = row.settings && typeof row.settings === "object" && !Array.isArray(row.settings) ? (row.settings as Record<string, unknown>) : {};
    const result = settings.result;
    return { id: row.id, status: row.status, progress: row.progress ?? 0, job_kind: row.job_kind, ...(result !== undefined ? { result } : {}) };
  }
  if (name === "avt_job_logs") {
    const row = await job(ctx, args.job_id);
    return { id: row.id, log_text: row.log_text ?? "", log_asset_id: row.log_asset_id ?? null };
  }
  if (name === "avt_job_outputs") {
    const row = await job(ctx, args.job_id);
    return { id: row.id, output_asset_id: row.output_asset_id ?? null, output_asset_ids: row.output_asset_ids ?? [] };
  }
  if (name === "avt_job_cancel") return cancel(ctx, args);
  if (name === "avt_job_list") {
    if (!isUuid(args.project_id)) throw new Error("project_id must be a uuid");
    let q = ctx.db.from("edit_renders").select("id, status, progress, job_kind, skill_version_id, effect_preset_id").eq("user_id", ctx.userId).eq("project_id", args.project_id);
    if (typeof args.status === "string") q = q.eq("status", args.status);
    return { jobs: bang(await q.limit(100)) ?? [] };
  }
  if (name === "avt_worker_register") return register(ctx, args);
  if (name === "avt_worker_list") return { workers: bang(await ctx.db.rpc("list_edit_workers", {})) ?? [] };
  if (name === "avt_worker_check") return check(ctx, args);
  if (name === "avt_cache_report") return cacheReport(ctx, args);
  if (name === "avt_override_request") {
    if (!isUuid(args.shot_id) || !isUuid(args.skill_version_id)) throw new Error("shot_id and skill_version_id must be uuids");
    const id = bang(await ctx.db.rpc("request_skill_override", { p_shot_id: args.shot_id, p_skill_version_id: args.skill_version_id, p_reason: args.reason ?? "" }));
    const logged = await audit(ctx, "avt_override_request", "request", "skill_override_requests", String(id), { shot_id: args.shot_id });
    return { id, ...logged };
  }
  if (name === "avt_override_approve") {
    if (!isUuid(args.request_id)) throw new Error("request_id must be a uuid");
    const row = bang(await ctx.db.rpc("approve_skill_override", {
      p_request_id: args.request_id,
      p_fendi_words: typeof args.fendi_words === "string" ? args.fendi_words : null,
      p_instructed_at: typeof args.instructed_at === "string" ? args.instructed_at : null,
    }));
    const logged = await audit(ctx, "avt_override_approve", "approve", "skill_override_requests", String(args.request_id), { display: (row as Row | null)?.display ?? null });
    return { ...(row as Row), ...logged };
  }
  if (name === "avt_skill_check_record") {
    if (!isUuid(args.shot_id) || !isUuid(args.skill_version_id)) throw new Error("shot_id and skill_version_id must be uuids");
    const id = bang(await ctx.db.rpc("record_skill_check", {
      p_shot_id: args.shot_id,
      p_skill_version_id: args.skill_version_id,
      p_check_key: args.check_key ?? "",
      p_passed: args.passed === true,
      p_notes: typeof args.notes === "string" ? args.notes : "",
    }));
    return { id };
  }
  throw new Error(`unknown job tool ${name}`);
}
