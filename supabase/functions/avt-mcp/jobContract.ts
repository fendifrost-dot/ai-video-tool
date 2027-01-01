// Job, worker, and cache decisions. dry_run defaults to true. Cost is always 0.
import { checkCompatibility, parseDependencies, type ToolManifest } from "../_shared/skillDeps.ts";
import { gateJob, parseSkillSchema, taskForCall, type SkillPin } from "../_shared/skillGate.ts";
import { assetsToFetch, evictionPlan, isProtected, type CacheEntry } from "../_shared/workerCache.ts";
import { planNativeJob } from "../_shared/nativeJobs.ts";
import { planPutback } from "../_shared/putback.ts";
import { blenderWorkerIdOf } from "../_shared/blenderTarget.ts";

export const JOB_KINDS = ["edit", "vfx", "qc", "blender", "beat_cut", "putback", "lens_look", "cinetic"] as const;
export type JobKind = (typeof JOB_KINDS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type JobResult<T> = { ok: true; value: T } | { ok: false; error: string };

function fail(error: string): JobResult<never> {
  return { ok: false, error };
}

export function planJobSubmit(args: Record<string, unknown>, deps: unknown, manifest: ToolManifest | null): JobResult<{
  dryRun: boolean;
  costUsd: 0;
  job_kind: JobKind;
  project_id: string;
  sequence_id: string | null;
  skill_version_id: string | null;
  effect_preset_id: string | null;
  input_asset_ids: string[];
  assigned_worker: string | null;
  target_worker_id: string | null;
  settings: Record<string, unknown>;
  compatibility: { ok: boolean; missing: { name: string; constraint: string; installed: string | null }[] } | null;
}> {
  const dryRun = args.dry_run !== false;
  if (typeof args.job_kind !== "string" || !(JOB_KINDS as readonly string[]).includes(args.job_kind)) {
    return fail(`job_kind must be one of ${JOB_KINDS.join(", ")}`);
  }
  if (typeof args.project_id !== "string" || !UUID.test(args.project_id)) return fail("project_id must be a uuid");
  const sequence_id = args.sequence_id == null || args.sequence_id === "" ? null : String(args.sequence_id);
  if (sequence_id !== null && !UUID.test(sequence_id)) return fail("sequence_id must be a uuid");
  if (args.job_kind === "edit" && !sequence_id) return fail("an edit job needs sequence_id");
  const skill_version_id = args.skill_version_id == null || args.skill_version_id === "" ? null : String(args.skill_version_id);
  const effect_preset_id = args.effect_preset_id == null || args.effect_preset_id === "" ? null : String(args.effect_preset_id);
  if (skill_version_id !== null && !UUID.test(skill_version_id)) return fail("skill_version_id must be a uuid");
  if (effect_preset_id !== null && !UUID.test(effect_preset_id)) return fail("effect_preset_id must be a uuid");
  const inputs = args.input_asset_ids === undefined ? [] : args.input_asset_ids;
  if (!Array.isArray(inputs) || inputs.some((id) => typeof id !== "string" || !UUID.test(id))) return fail("input_asset_ids must be uuids");
  if (args.settings !== undefined && (typeof args.settings !== "object" || args.settings === null || Array.isArray(args.settings))) {
    return fail("settings must be an object");
  }
  // a put-back is a preset and two asset ids (the original window, then its swap) — refused here, before it is queued
  if (args.job_kind === "putback") {
    const putback = planPutback(args.settings, inputs);
    if (!putback.ok) return fail(putback.error);
  }
  if (args.job_kind === "vfx" || args.job_kind === "beat_cut" || args.job_kind === "lens_look" || args.job_kind === "qc" || args.job_kind === "cinetic") {
    const native = planNativeJob(args.job_kind, (args.settings as Record<string, unknown>) ?? {}, inputs as string[]);
    if (!native.ok) return fail(native.error);
  }
  let target_worker_id: string | null = null;
  try {
    target_worker_id = blenderWorkerIdOf(args.target_worker_id);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "target_worker_id must be a worker id");
  }
  let compatibility = null;
  if (deps !== undefined && deps !== null) {
    const parsed = parseDependencies(deps);
    if (!parsed.ok) return parsed;
    compatibility = checkCompatibility(parsed.value, manifest ?? {});
    if (!dryRun && manifest && !compatibility.ok) return fail(`worker is missing ${compatibility.missing.map((item) => item.name).join(", ")}`);
  }
  return {
    ok: true,
    value: {
      dryRun,
      costUsd: 0,
      job_kind: args.job_kind as JobKind,
      project_id: args.project_id,
      sequence_id,
      skill_version_id,
      effect_preset_id,
      input_asset_ids: inputs as string[],
      assigned_worker: typeof args.assigned_worker === "string" ? args.assigned_worker : null,
      target_worker_id,
      settings: (args.settings as Record<string, unknown>) ?? {},
      compatibility,
    },
  };
}

export { gateJob, parseSkillSchema, taskForCall };
export type { SkillPin };

export function planCancel(status: string): JobResult<"cancelled"> {
  if (status === "complete") return fail("a finished job is not cancelled");
  if (status === "cancelled") return { ok: true, value: "cancelled" };
  if (status !== "queued" && status !== "rendering" && status !== "planned") return fail(`cannot cancel status ${status}`);
  return { ok: true, value: "cancelled" };
}

export function planWorkerRegister(args: Record<string, unknown>): JobResult<{
  label: string;
  secret: string;
  os_name: string;
  tool_versions: Record<string, string>;
  capability_manifest: Record<string, unknown>;
  cache_cap_bytes: number;
}> {
  if (typeof args.label !== "string" || !/^[a-z0-9][a-z0-9_-]{0,40}$/i.test(args.label)) return fail("label must be a short worker name");
  if (typeof args.secret !== "string" || args.secret.length < 32) return fail("secret must be at least 32 characters");
  if (typeof args.os_name !== "string" || args.os_name.length === 0) return fail("os_name is required");
  const tools = args.tool_versions === undefined ? {} : args.tool_versions;
  if (!tools || typeof tools !== "object" || Array.isArray(tools)) return fail("tool_versions must be an object");
  for (const value of Object.values(tools as Record<string, unknown>)) {
    if (typeof value !== "string" || !/^\d+(?:\.\d+){0,2}$/.test(value)) return fail("tool versions look like 4.2.3");
  }
  const manifest = args.capability_manifest === undefined ? {} : args.capability_manifest;
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) return fail("capability_manifest must be an object");
  const cap = args.cache_cap_bytes === undefined ? 20 * 1024 * 1024 * 1024 : args.cache_cap_bytes;
  if (typeof cap !== "number" || cap < 1) return fail("cache_cap_bytes must be positive");
  return {
    ok: true,
    value: {
      label: args.label,
      secret: args.secret,
      os_name: args.os_name,
      tool_versions: tools as Record<string, string>,
      capability_manifest: manifest as Record<string, unknown>,
      cache_cap_bytes: cap,
    },
  };
}

export function planCacheReport(args: Record<string, unknown>, now = Date.now()) {
  if (typeof args.worker_id !== "string" || !UUID.test(args.worker_id)) return fail("worker_id must be a uuid");
  const entries = (args.entries ?? []) as CacheEntry[];
  if (!Array.isArray(entries)) return fail("entries must be an array");
  for (const entry of entries) {
    if (!entry || typeof entry.key !== "string" || typeof entry.bytes !== "number" || typeof entry.lastUsed !== "number") {
      return fail("each cache entry needs key, bytes, and lastUsed");
    }
  }
  if (Array.isArray(args.evict)) {
    for (const key of args.evict) {
      const entry = entries.find((row) => row.key === key);
      if (!entry || isProtected(entry)) return fail("protected cache entries are not evicted");
    }
  }
  const cap = typeof args.cache_cap_bytes === "number" ? args.cache_cap_bytes : undefined;
  const plan = evictionPlan({ entries, capBytes: cap, now });
  if (plan.evict.some((entry) => isProtected(entry))) return fail("protected cache entries are not evicted");
  return { ok: true as const, value: { ...plan, fetch: assetsToFetch((args.needed_asset_ids as string[]) ?? [], entries.map((entry) => entry.key)) } };
}

export const JOB_TOOL_DEFS = [
  {
    name: "avt_job_submit",
    description: "Queue a render job on the existing edit_renders row (edit, vfx, qc, blender, beat_cut, putback, lens_look, or cinetic). vfx, beat_cut, lens_look, qc, and cinetic run on the edit-render worker from the repo scripts. A cinetic job is $0 motion graphics: mode titles renders a kinetic lyric or title film from the lines the shot set; mode pace writes a tempo review of one clip and does not recut. Catalog recordings are not downloaded. Remotion is not used. Creative numbers are only the ones in settings. A beat_cut carries its shot list in settings and does not move a locked cut or the song audio. lens_look is the published lens-look skill (lens, grade, one film-grain pass). qc records pass/fail and does not reject framing drift or a soft close-up. A vfx job with effect fire_sim is a real gas simulation (fire, smoke, fire_smoke or a burst) baked and rendered in Blender through the shot's camera and laid over the clip, the floor taking the fire's light and the smoke's shadow: settings.params is { camera, emitters, quality?, wind?, light?, seed?, frames?, grain?, matte? }, input_asset_ids is [the clip] or, with params.matte true, [the clip, a grey matte of what stays in front]; run sheet docs/recipes/FIRE_SIM.md. When settings.task names a skill pinned on the project, the method and the locked settings must match that skill. A job that does not match is refused, naming the skill and its version. A free setting, such as a crane number or a lock aid, is not a reason to refuse. A deviation is allowed only after an approved override on that shot. Creative shot numbers are not filled in. A putback is the face-preserving put-back of a clothing or creature swap (docs/recipes/FACE_PRESERVING_CLOTHING_SWAP.md), run unchanged by a worker: settings is { preset } and nothing else (c033_showroom for clothes on his take, hyenas_verse_creature for a creature or prop beside him), input_asset_ids is exactly [the take's window, the swap made from that window]; both must be files of that project under the owner's own folder, and the swap must say which window it was made from (a dress-clip result does by itself when the first asset is the window file it sent, or a cut of the same take over the same window; a creature or prop swap made through the provider call is filed with metadata_json.swap_of = { asset_id: the window }). avt_job_status gives a put-back's reason when it fails and the asset it filed. The clip is filed only when the script's proof prints 0 AND it found his face in every scene; it is filed unselected and unapproved. A worker that can run a put-back must be started for it (workers/edit-render/run-once-putback.sh): a queued one waits, at no cost. dry_run defaults to true and inserts nothing. cost_usd is 0. Pins the skill and effect versions. Refuses a worker whose tools do not satisfy the skill when dry_run is false. Audited only when a row is written.",
    inputSchema: {
      type: "object",
      properties: {
        job_kind: { type: "string", enum: ["edit", "vfx", "qc", "blender", "beat_cut", "putback", "lens_look", "cinetic"] },
        project_id: { type: "string" },
        sequence_id: { type: "string" },
        skill_version_id: { type: "string" },
        effect_preset_id: { type: "string" },
        input_asset_ids: { type: "array", items: { type: "string" } },
        assigned_worker: { type: "string" },
        target_worker_id: { type: "string", description: "Optional. Pin a Blender job to this worker id (AVT_WORKER_ID). Left out, the project default is used when one is set." },
        settings: { type: "object" },
        dry_run: { type: "boolean", description: "default true" },
      },
      required: ["job_kind", "project_id"],
    },
  },
  {
    name: "avt_job_status",
    description: "Status and progress of one render job. Read only. $0.",
    inputSchema: { type: "object", properties: { job_id: { type: "string" } }, required: ["job_id"] },
  },
  {
    name: "avt_job_logs",
    description: "Log text and log asset id for one render job. Read only. $0.",
    inputSchema: { type: "object", properties: { job_id: { type: "string" } }, required: ["job_id"] },
  },
  {
    name: "avt_job_outputs",
    description: "Output asset ids for one render job. Read only. $0.",
    inputSchema: { type: "object", properties: { job_id: { type: "string" } }, required: ["job_id"] },
  },
  {
    name: "avt_job_cancel",
    description: "Cancel a queued or rendering job. A finished job stays. Does not delete assets. $0. Audited.",
    inputSchema: { type: "object", properties: { job_id: { type: "string" } }, required: ["job_id"] },
  },
  {
    name: "avt_job_list",
    description: "List render jobs for a project. Read only. $0.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" }, status: { type: "string" } },
      required: ["project_id"],
    },
  },
  {
    name: "avt_worker_register",
    description: "Register this worker's OS, tool versions, and capability manifest. The secret is hashed and not returned. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: {
        label: { type: "string" },
        secret: { type: "string" },
        os_name: { type: "string" },
        tool_versions: { type: "object" },
        capability_manifest: { type: "object" },
        cache_cap_bytes: { type: "integer" },
      },
      required: ["label", "secret", "os_name", "tool_versions"],
    },
  },
  {
    name: "avt_worker_list",
    description: "Workers you registered: label, OS, tool versions, cache usage. The secret hash is not returned. Read only. $0.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "avt_worker_check",
    description: "Compare a worker's tool versions to a skill version's dependencies. Read only. Does not start a job. $0.",
    inputSchema: {
      type: "object",
      properties: { worker_id: { type: "string" }, skill_version_id: { type: "string" } },
      required: ["worker_id", "skill_version_id"],
    },
  },
  {
    name: "avt_cache_report",
    description: "Record a worker's cache usage and cap. Returns which disposable entries the worker may drop locally. Protected entries (originals, camera takes, locked or approved masters, unverified files) are never evicted. Does not delete anything on the server. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: {
        worker_id: { type: "string" },
        cache_cap_bytes: { type: "integer" },
        entries: { type: "array" },
        needed_asset_ids: { type: "array", items: { type: "string" } },
        evict: { type: "array", items: { type: "string" } },
      },
      required: ["worker_id", "entries"],
    },
  },
  {
    name: "avt_override_request",
    description: "Ask to leave a pinned skill on one shot. Any agent may ask. The ask is not itself permission to run a different method. The requester cannot approve it. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: { shot_id: { type: "string" }, skill_version_id: { type: "string" }, reason: { type: "string" } },
      required: ["shot_id", "skill_version_id", "reason"],
    },
  },
  {
    name: "avt_override_approve",
    description: "Approve one override request. Fendi can do this in the app. A designated approver agent can do it here only with fendi_words (his exact instruction) and instructed_at (when he said it). The agent that requested it is refused, even if that agent is on the approver list. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: { request_id: { type: "string" }, fendi_words: { type: "string" }, instructed_at: { type: "string" } },
      required: ["request_id"],
    },
  },
  {
    name: "avt_skill_check_record",
    description: "Record a pass or a fail for one required check on a shot (identity, mouth_sync, alter_retime, grain_last, and the checks named on the skill). Does not approve the shot. $0.",
    inputSchema: {
      type: "object",
      properties: {
        shot_id: { type: "string" },
        skill_version_id: { type: "string" },
        check_key: { type: "string" },
        passed: { type: "boolean" },
        notes: { type: "string" },
      },
      required: ["shot_id", "skill_version_id", "check_key", "passed"],
    },
  },
] as const;

export const JOB_TOOL_NAMES = JOB_TOOL_DEFS.map((tool) => tool.name);
