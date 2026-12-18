// Asset-store tools. Every write goes through the owner's RLS client and record_mcp_write.
// Nothing here deletes a locked asset, a remote object, or a local file.
import { resolveOwnerStoragePath } from "./contract.ts";
import { parseStyleProfile, planStyleFromToolArgs } from "../_shared/styleLearn.ts";
import { composeStyle, parseStyleEffects, searchEffects, type StyleEffect } from "../_shared/styleLibrary.ts";
import { parseShotList } from "../_shared/assetFormats.ts";
import {
  appendSupersededNote,
  attachAllows,
  deleteGuardStatus,
  isUuid,
  licenseRequired,
  planAssetTag,
  planBoardShots,
  planDescribe,
  planEditLock,
  planEffectDraft,
  planEffectPublish,
  keepsStandingRules,
  planFormatSave,
  planLicense,
  planListFilters,
  planPublish,
  planShotListApply,
  planSkillApprove,
  planSkillAudit,
  planSkillDraft,
  planSupersede,
  planValidation,
  supersededVariationNote,
  type AssetTag,
  type BoardShotRef,
} from "./storeContract.ts";
import {
  evidenceReady,
  methodDiff,
  skillBodySha,
  skillBodyText,
  type SkillEvidence,
} from "../_shared/skillMethodReview.ts";

type Row = Record<string, unknown>;
type DbResult<T> = { data: T; error: { message: string } | null };

// deno-lint-ignore no-explicit-any
export type StoreDb = any;

export type Audit = {
  tool: string;
  action: string;
  subject_table: string;
  subject_id: string | null;
  summary: Record<string, unknown>;
};

type Ctx = { userId: string; credentialId: string; db: StoreDb };

function bang<T>(result: DbResult<T>, fallback: string): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

async function audit(ctx: Ctx, entry: Audit): Promise<{ audit_id: string | null; audit_error?: string }> {
  const { data, error } = await ctx.db.rpc("record_mcp_write", {
    p_credential_id: ctx.credentialId,
    p_tool: entry.tool,
    p_action: entry.action,
    p_subject_table: entry.subject_table,
    p_subject_id: entry.subject_id,
    p_summary: entry.summary,
  });
  if (error) return { audit_id: null, audit_error: error.message };
  return { audit_id: typeof data === "string" ? data : null };
}

async function owned(ctx: Ctx, table: string, id: string): Promise<Row> {
  const data = bang(await ctx.db.from(table).select("*").eq("id", id).eq("user_id", ctx.userId).maybeSingle(), "read failed");
  if (!data) throw new Error(`${table} row not found`);
  return data as Row;
}

export async function lockedPathBlock(ctx: Ctx, bucket: string, path: string): Promise<string | null> {
  const data = bang(
    await ctx.db.from("project_assets").select("id, tags, metadata_json, file_url").eq("user_id", ctx.userId).eq("file_url", path),
    "read failed",
  ) as Row[] | null;
  for (const row of data ?? []) {
    const meta = row.metadata_json as { bucket?: string } | null;
    if (meta?.bucket && meta.bucket !== bucket) continue;
    const guard = deleteGuardStatus(row.tags as string[] | null);
    if (!guard.deletable) return guard.reason;
  }
  return null;
}

async function listAssets(ctx: Ctx, args: Record<string, unknown>) {
  const filters = planListFilters(args);
  if (!filters.ok) throw new Error(filters.error);
  let q = ctx.db.from("project_assets").select("id, project_id, shot_id, version_number, parent_asset_id, tags, origin, license_id, file_url, fps, sar, width, height, frame_count, duration_seconds, codec, sha256, size_bytes, approval_status, asset_type").eq("user_id", ctx.userId);
  if (filters.value.project_id) q = q.eq("project_id", filters.value.project_id);
  if (filters.value.shot_id) q = q.eq("shot_id", filters.value.shot_id);
  if (filters.value.version_number) q = q.eq("version_number", filters.value.version_number);
  if (filters.value.tag) q = q.contains("tags", [filters.value.tag]);
  const data = bang(await q.limit(100), "list failed");
  return { assets: data ?? [] };
}

async function tagAsset(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.asset_id)) throw new Error("asset_id must be a uuid");
  const row = await owned(ctx, "project_assets", args.asset_id);
  const next = planAssetTag(row.tags as string[] | null, args.tag, args.op);
  if (!next.ok) throw new Error(next.error);
  bang(await ctx.db.from("project_assets").update({ tags: next.value }).eq("id", row.id).eq("user_id", ctx.userId).select("id"), "update failed");
  const logged = await audit(ctx, { tool: "avt_asset_tag", action: String(args.op), subject_table: "project_assets", subject_id: row.id as string, summary: { tag: args.tag, tags: next.value } });
  return { id: row.id, tags: next.value, deleted: false, ...logged };
}

async function supersede(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.asset_id)) throw new Error("asset_id must be a uuid");
  const previous = await owned(ctx, "project_assets", args.asset_id);
  if (!isUuid(args.successor_id)) throw new Error("successor_id must be a uuid");
  const successor = await owned(ctx, "project_assets", args.successor_id);
  const plan = planSupersede(
    { id: previous.id as string, version_number: (previous.version_number as number | null) ?? 1, tags: (previous.tags as string[] | null) ?? [] },
    successor.id as string,
  );
  if (!plan.ok) throw new Error(plan.error);
  bang(await ctx.db.from("project_assets").update({ tags: plan.value.previousTags }).eq("id", previous.id).eq("user_id", ctx.userId), "update failed");
  bang(
    await ctx.db.from("project_assets").update({ parent_asset_id: plan.value.parent_asset_id, version_number: plan.value.version_number }).eq("id", successor.id).eq("user_id", ctx.userId),
    "update failed",
  );
  const logged = await audit(ctx, {
    tool: "avt_asset_supersede",
    action: "supersede",
    subject_table: "project_assets",
    subject_id: previous.id as string,
    summary: { successor_id: successor.id, version_number: plan.value.version_number, deleted: false },
  });
  return { asset_id: previous.id, successor_id: successor.id, ...plan.value, ...logged };
}

async function describeAsset(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.asset_id)) throw new Error("asset_id must be a uuid");
  const row = await owned(ctx, "project_assets", args.asset_id);
  const plan = planDescribe(args);
  if (!plan.ok) throw new Error(plan.error);
  bang(await ctx.db.from("project_assets").update(plan.value).eq("id", row.id).eq("user_id", ctx.userId), "update failed");
  const logged = await audit(ctx, { tool: "avt_asset_describe", action: "describe", subject_table: "project_assets", subject_id: row.id as string, summary: { fields: Object.keys(plan.value) } });
  return { id: row.id, ...plan.value, ...logged };
}

async function attachLicense(ctx: Ctx, args: Record<string, unknown>) {
  const plan = planLicense(args);
  if (!plan.ok) throw new Error(plan.error);
  const row = await owned(ctx, "project_assets", plan.value.asset_id);
  let licenseId = plan.value.license_id;
  if (plan.value.create) {
    const inserted = bang(
      await ctx.db.from("asset_licenses").insert({ user_id: ctx.userId, ...plan.value.create }).select("id").single(),
      "insert failed",
    ) as Row;
    licenseId = inserted.id as string;
  }
  const origin = plan.value.origin ?? (row.origin as string) ?? "generated";
  const allowed = attachAllows(origin, licenseId);
  if (!allowed.ok) throw new Error(allowed.error);
  if (licenseRequired(origin) && !licenseId) throw new Error("a license is required for stock and element assets");
  bang(
    await ctx.db.from("project_assets").update({ license_id: licenseId, origin }).eq("id", row.id).eq("user_id", ctx.userId),
    "update failed",
  );
  const logged = await audit(ctx, { tool: "avt_asset_attach_license", action: "attach", subject_table: "project_assets", subject_id: row.id as string, summary: { license_id: licenseId, origin } });
  return { asset_id: row.id, license_id: licenseId, origin, ...logged };
}

async function getLicense(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.asset_id)) throw new Error("asset_id must be a uuid");
  const row = await owned(ctx, "project_assets", args.asset_id);
  if (!row.license_id) return { asset_id: row.id, origin: row.origin, license: null };
  const license = await owned(ctx, "asset_licenses", row.license_id as string);
  return { asset_id: row.id, origin: row.origin, license };
}

async function deleteGuard(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.asset_id)) throw new Error("asset_id must be a uuid");
  const row = await owned(ctx, "project_assets", args.asset_id);
  return { asset_id: row.id, ...deleteGuardStatus(row.tags as string[] | null) };
}

async function skillBy(ctx: Ctx, args: Record<string, unknown>): Promise<Row> {
  if (isUuid(args.skill_id)) return owned(ctx, "production_skills", args.skill_id);
  if (typeof args.slug !== "string") throw new Error("skill_id or slug is required");
  const data = bang(await ctx.db.from("production_skills").select("*").eq("user_id", ctx.userId).eq("slug", args.slug).maybeSingle(), "read failed");
  if (!data) throw new Error("skill not found");
  return data as Row;
}

async function skillList(ctx: Ctx, args: Record<string, unknown>) {
  let q = ctx.db.from("production_skills").select("id, slug, name, summary, updated_at").eq("user_id", ctx.userId);
  if (typeof args.slug === "string") q = q.eq("slug", args.slug);
  const skills = (bang(await q.limit(100), "list failed") ?? []) as Row[];
  const versions = (bang(await ctx.db.from("production_skill_versions").select("id, skill_id, version_number, status, is_current").eq("user_id", ctx.userId).eq("is_current", true), "list failed") ?? []) as Row[];
  const current = new Map(versions.map((v) => [v.skill_id as string, v]));
  return { skills: skills.map((s) => ({ ...s, current: current.get(s.id as string) ?? null })) };
}

async function skillGet(ctx: Ctx, args: Record<string, unknown>) {
  if (isUuid(args.version_id)) {
    const version = await owned(ctx, "production_skill_versions", args.version_id);
    const skill = await owned(ctx, "production_skills", version.skill_id as string);
    return { skill, version };
  }
  const skill = await skillBy(ctx, args);
  const versions = bang(await ctx.db.from("production_skill_versions").select("*").eq("skill_id", skill.id).eq("user_id", ctx.userId).order("version_number", { ascending: false }), "list failed");
  return { skill, versions: versions ?? [] };
}

async function actorLabel(ctx: Ctx): Promise<string> {
  const found = await ctx.db.from("batch_credentials").select("label").eq("id", ctx.credentialId).maybeSingle();
  if (found.error || !found.data || typeof found.data.label !== "string" || found.data.label.length === 0) return ctx.credentialId;
  return found.data.label;
}

async function requireEvidenceRows(ctx: Ctx, evidence: SkillEvidence) {
  for (const id of evidence.render_ids) {
    const row = bang(await ctx.db.from("edit_renders").select("id").eq("id", id).eq("user_id", ctx.userId).maybeSingle(), "read failed");
    if (!row) throw new Error("An evidence render was not found.");
  }
  for (const id of evidence.job_ids) {
    const row = bang(await ctx.db.from("provider_jobs").select("id").eq("id", id).eq("user_id", ctx.userId).maybeSingle(), "read failed");
    if (!row) throw new Error("An evidence job was not found.");
  }
  for (const id of evidence.asset_ids) {
    const row = bang(await ctx.db.from("project_assets").select("id").eq("id", id).eq("user_id", ctx.userId).maybeSingle(), "read failed");
    if (!row) throw new Error("An evidence asset was not found.");
  }
}

function asEvidence(raw: unknown): SkillEvidence {
  const row = (raw && typeof raw === "object" ? raw : {}) as Partial<SkillEvidence>;
  return {
    render_ids: Array.isArray(row.render_ids) ? row.render_ids.filter((id): id is string => typeof id === "string") : [],
    job_ids: Array.isArray(row.job_ids) ? row.job_ids.filter((id): id is string => typeof id === "string") : [],
    asset_ids: Array.isArray(row.asset_ids) ? row.asset_ids.filter((id): id is string => typeof id === "string") : [],
  };
}

function asSettings(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") out[key] = String(value);
  }
  return out;
}

function asStringList(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string") : [];
}

type EvidenceRecord = { kind: "render" | "job"; id: string; status: string | null; settings: Record<string, unknown>; log_excerpt: string; asset_ids: string[] };

async function recordedEvidence(ctx: Ctx, evidence: SkillEvidence): Promise<{ records: EvidenceRecord[]; assets: Row[] }> {
  const records: EvidenceRecord[] = [];
  for (const id of evidence.render_ids) {
    const row = await owned(ctx, "edit_renders", id);
    const inputs = asStringList(row.input_asset_ids);
    const outputs = asStringList(row.output_asset_ids);
    if (typeof row.output_asset_id === "string") outputs.push(row.output_asset_id);
    const log = typeof row.log_text === "string" ? row.log_text : "";
    const settings = { ...((row.settings && typeof row.settings === "object" ? row.settings : {}) as Record<string, unknown>) };
    // A mask-in keeps its finish on its mask_ins row: carry it in as mask_in, as record_skill_method_audit does.
    if (isUuid(settings.mask_in_id)) {
      const maskIn = bang(
        await ctx.db.from("mask_ins").select("options").eq("id", settings.mask_in_id).eq("user_id", ctx.userId).maybeSingle(),
        "read failed",
      ) as Row | null;
      if (maskIn) settings.mask_in = maskIn.options && typeof maskIn.options === "object" ? maskIn.options : {};
    }
    records.push({
      kind: "render",
      id,
      status: typeof row.status === "string" ? row.status : null,
      settings,
      log_excerpt: log.slice(0, 2000),
      asset_ids: [...new Set([...inputs, ...outputs])],
    });
  }
  for (const id of evidence.job_ids) {
    const row = await owned(ctx, "provider_jobs", id);
    const assets = typeof row.result_asset_id === "string" ? [row.result_asset_id] : [];
    const log = typeof row.error_text === "string" ? row.error_text : "";
    records.push({
      kind: "job",
      id,
      status: typeof row.status === "string" ? row.status : null,
      settings: (row.request_payload_json && typeof row.request_payload_json === "object" ? row.request_payload_json : {}) as Record<string, unknown>,
      log_excerpt: log.slice(0, 2000),
      asset_ids: assets,
    });
  }
  const assets: Row[] = [];
  for (const id of evidence.asset_ids) {
    const row = await owned(ctx, "project_assets", id);
    assets.push({
      id: row.id,
      origin: row.origin ?? null,
      tags: row.tags ?? [],
      linked_to: records.filter((record) => record.asset_ids.includes(id)).map((record) => record.id),
    });
  }
  return { records, assets };
}

async function skillDraft(ctx: Ctx, args: Record<string, unknown>) {
  const plan = planSkillDraft(args);
  if (!plan.ok) throw new Error(plan.error);
  await requireEvidenceRows(ctx, plan.value.evidence);
  let skill = bang(await ctx.db.from("production_skills").select("*").eq("user_id", ctx.userId).eq("slug", plan.value.slug).maybeSingle(), "read failed") as Row | null;
  if (!skill) {
    skill = bang(
      await ctx.db.from("production_skills").insert({ user_id: ctx.userId, slug: plan.value.slug, name: plan.value.name, summary: plan.value.summary }).select("*").single(),
      "insert failed",
    ) as Row;
  }
  const prior = bang(
    await ctx.db.from("production_skill_versions").select("version_number").eq("skill_id", skill.id).eq("user_id", ctx.userId).order("version_number", { ascending: false }).limit(1),
    "read failed",
  ) as Row[] | null;
  const versionNumber = ((prior?.[0]?.version_number as number | undefined) ?? 0) + 1;
  const authorLabel = await actorLabel(ctx);
  const bodySha = await skillBodySha(skillBodyText({
    instructions: plan.value.instructions,
    supported_tools: plan.value.supported_tools,
    dependencies: plan.value.dependencies,
    examples: plan.value.examples,
    evidence: plan.value.evidence,
    method_settings: plan.value.method_settings,
    free_settings: plan.value.free_settings,
  }));
  const version = bang(
    await ctx.db.from("production_skill_versions").insert({
      skill_id: skill.id,
      user_id: ctx.userId,
      version_number: versionNumber,
      status: "draft",
      is_current: false,
      instructions: plan.value.instructions,
      supported_tools: plan.value.supported_tools,
      dependencies: plan.value.dependencies,
      examples: plan.value.examples,
      changelog: plan.value.changelog,
      preview_asset_id: plan.value.preview_asset_id,
      test_result_asset_id: plan.value.test_result_asset_id,
      evidence: plan.value.evidence,
      method_settings: plan.value.method_settings,
      free_settings: plan.value.free_settings,
      author_id: ctx.credentialId,
      author_label: authorLabel,
      published_before_audit: false,
      parameter_schema: { locked: plan.value.method_settings, free: plan.value.free_settings, required_checks: [] },
      body_sha: bodySha,
    }).select("id, version_number, status, is_current, body_sha, author_id").single(),
    "insert failed",
  ) as Row;
  const logged = await audit(ctx, { tool: "avt_skill_draft", action: "draft", subject_table: "production_skill_versions", subject_id: version.id as string, summary: { slug: plan.value.slug, version_number: versionNumber } });
  return { skill_id: skill.id, ...version, ...logged };
}

async function skillPublish(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.version_id)) throw new Error("version_id must be a uuid");
  const version = await owned(ctx, "production_skill_versions", args.version_id);
  const validations = (bang(
    await ctx.db.from("skill_validations").select("result, effect_preset_id").eq("skill_version_id", version.id).eq("user_id", ctx.userId),
    "read failed",
  ) ?? []) as { result: string; effect_preset_id: string | null }[];
  const audits = (bang(
    await ctx.db.from("skill_method_audits").select("id, result, auditor_id, body_sha, created_at").eq("skill_version_id", version.id).eq("user_id", ctx.userId),
    "read failed",
  ) ?? []) as { id: string; result: string; auditor_id: string; body_sha: string; created_at?: string }[];
  const approvals = (bang(
    await ctx.db.from("skill_method_approvals").select("approver_id, body_sha, audit_id").eq("skill_version_id", version.id).eq("user_id", ctx.userId),
    "read failed",
  ) ?? []) as { approver_id: string; body_sha: string; audit_id?: string }[];
  const plan = planPublish(
    {
      id: version.id as string,
      status: version.status as string,
      is_current: version.is_current === true,
      published_before_audit: version.published_before_audit === true,
      author_id: typeof version.author_id === "string" ? version.author_id : null,
      body_sha: typeof version.body_sha === "string" ? version.body_sha : null,
      evidence: asEvidence(version.evidence),
    },
    validations.filter((v) => v.effect_preset_id == null),
    audits,
    approvals,
  );
  if (!plan.ok) throw new Error(plan.error);
  const published = bang(await ctx.db.rpc("publish_skill_version", { p_version_id: version.id }), "publish failed");
  const logged = await audit(ctx, { tool: "avt_skill_publish", action: "publish", subject_table: "production_skill_versions", subject_id: version.id as string, summary: { result: published } });
  return { ...(published as object), ...logged };
}

async function skillAuditRead(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.version_id)) throw new Error("version_id must be a uuid");
  const version = await owned(ctx, "production_skill_versions", args.version_id);
  const evidence = asEvidence(version.evidence);
  const methodSettings = asSettings(version.method_settings);
  const freeSettings = asStringList(version.free_settings);
  const recorded = evidenceReady(evidence) ? await recordedEvidence(ctx, evidence) : { records: [], assets: [] };
  const computed = methodDiff(methodSettings, recorded.records);
  const creative = freeSettings.map((key) => ({
    key,
    compared: false,
    values: recorded.records.map((record) => ({ id: record.id, value: (record.settings as Record<string, unknown>)[key] ?? null })),
  }));
  return {
    version_id: version.id,
    author_id: version.author_id ?? null,
    author_label: version.author_label ?? null,
    body_sha: version.body_sha ?? null,
    status: version.status,
    published_before_audit: version.published_before_audit === true,
    draft: {
      instructions: version.instructions ?? "",
      supported_tools: version.supported_tools ?? [],
      dependencies: version.dependencies ?? [],
      examples: version.examples ?? [],
      method_settings: methodSettings,
      free_settings: freeSettings,
      evidence,
    },
    recorded: recorded.records,
    assets: recorded.assets,
    computed_diff: computed,
    creative_not_compared: creative,
  };
}

async function skillAuditRecord(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.version_id)) throw new Error("version_id must be a uuid");
  const version = await owned(ctx, "production_skill_versions", args.version_id);
  const evidence = asEvidence(version.evidence);
  const recorded = evidenceReady(evidence) ? await recordedEvidence(ctx, evidence) : { records: [], assets: [] };
  const computed = methodDiff(asSettings(version.method_settings), recorded.records);
  const plan = planSkillAudit({
    authorId: typeof version.author_id === "string" ? version.author_id : null,
    auditorId: ctx.credentialId,
    result: args.result,
    summary: args.summary,
    matched: args.matched,
    differed: args.differed,
    missing: args.missing,
    computed,
    evidenceReady: evidenceReady(evidence),
  });
  if (!plan.ok) throw new Error(plan.error);
  const recordedAudit = bang(await ctx.db.rpc("record_skill_method_audit", {
    p_version_id: version.id,
    p_result: plan.value.result,
    p_matched: plan.value.matched,
    p_differed: plan.value.differed,
    p_missing: plan.value.missing,
    p_summary: plan.value.summary,
  }), "audit failed") as Row;
  const logged = await audit(ctx, { tool: "avt_skill_audit_record", action: "audit", subject_table: "skill_method_audits", subject_id: String(recordedAudit.id ?? version.id), summary: { result: plan.value.result, version_id: version.id } });
  return { ...recordedAudit, status: plan.value.status, computed_diff: computed, ...logged };
}

async function skillApprove(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.version_id)) throw new Error("version_id must be a uuid");
  const version = await owned(ctx, "production_skill_versions", args.version_id);
  const audits = (bang(
    await ctx.db.from("skill_method_audits").select("id, result, auditor_id, body_sha, created_at").eq("skill_version_id", version.id).eq("user_id", ctx.userId),
    "read failed",
  ) ?? []) as { id: string; result: string; auditor_id: string; body_sha: string; created_at?: string }[];
  const sha = typeof version.body_sha === "string" ? version.body_sha : "";
  const matching = audits.filter((row) => row.body_sha === sha);
  const latest = matching.every((row) => typeof row.created_at === "string")
    ? [...matching].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).at(-1) ?? null
    : matching.at(-1) ?? null;
  const approvals = (bang(
    await ctx.db.from("skill_method_approvals").select("id, audit_id, display").eq("skill_version_id", version.id).eq("user_id", ctx.userId),
    "read failed",
  ) ?? []) as { id: string; audit_id?: string; display?: string }[];
  const existing = latest ? approvals.find((row) => row.audit_id === latest.id) : undefined;
  const designated = (bang(
    await ctx.db.from("skill_approvers").select("credential_id").eq("owner_user_id", ctx.userId).eq("credential_id", ctx.credentialId),
    "read failed",
  ) ?? []) as { credential_id: string }[];
  const plan = planSkillApprove({
    authorId: typeof version.author_id === "string" ? version.author_id : null,
    auditorId: latest?.auditor_id ?? null,
    approverId: ctx.credentialId,
    agent: true,
    designated: designated.length > 0,
    fendiWords: args.fendi_words,
    instructedAt: args.instructed_at,
    auditPass: latest?.result === "pass",
    sameVersion: latest !== null,
    already: Boolean(existing),
    approverLabel: await actorLabel(ctx),
  });
  if (!plan.ok) throw new Error(plan.error);
  if (plan.value.already) return { id: existing?.id ?? null, already: true, display: existing?.display ?? plan.value.display, status: version.status };
  const approved = bang(await ctx.db.rpc("approve_skill_method", {
    p_version_id: version.id,
    p_fendi_words: plan.value.fendiWords,
    p_instructed_at: plan.value.instructedAt,
  }), "approve failed") as Row;
  const logged = await audit(ctx, { tool: "avt_skill_approve", action: "approve", subject_table: "skill_method_approvals", subject_id: String(approved.id ?? version.id), summary: { display: plan.value.display } });
  return { ...approved, display: plan.value.display, status: "approved", ...logged };
}

async function skillPin(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.project_id) || !isUuid(args.skill_version_id)) throw new Error("project_id and skill_version_id must be uuids");
  const version = await owned(ctx, "production_skill_versions", args.skill_version_id);
  bang(
    await ctx.db.from("project_skill_pins").upsert({
      project_id: args.project_id,
      skill_id: version.skill_id,
      skill_version_id: version.id,
      user_id: ctx.userId,
      pinned_at: new Date().toISOString(),
    }),
    "pin failed",
  );
  const logged = await audit(ctx, { tool: "avt_skill_pin", action: "pin", subject_table: "project_skill_pins", subject_id: version.skill_id as string, summary: { project_id: args.project_id, skill_version_id: version.id } });
  return { project_id: args.project_id, skill_id: version.skill_id, skill_version_id: version.id, ...logged };
}

async function skillPinGet(ctx: Ctx, args: Record<string, unknown>) {
  if (isUuid(args.job_id)) {
    const job = await owned(ctx, "edit_renders", args.job_id);
    return { job_id: job.id, skill_version_id: job.skill_version_id ?? null, effect_preset_id: job.effect_preset_id ?? null };
  }
  if (!isUuid(args.project_id)) throw new Error("project_id or job_id is required");
  let q = ctx.db.from("project_skill_pins").select("*").eq("user_id", ctx.userId).eq("project_id", args.project_id);
  if (isUuid(args.skill_id)) q = q.eq("skill_id", args.skill_id);
  const pins = bang(await q, "read failed");
  return { project_id: args.project_id, pins: pins ?? [] };
}

async function effectList(ctx: Ctx, args: Record<string, unknown>) {
  let q = ctx.db.from("effect_presets").select("id, slug, name, version_number, status, is_current, code_ref, skill_version_id, preview_asset_id").eq("user_id", ctx.userId);
  if (typeof args.slug === "string") q = q.eq("slug", args.slug);
  const effects = bang(await q.order("slug", { ascending: true }).limit(200), "list failed");
  return { effects: effects ?? [] };
}

async function effectGet(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.id)) throw new Error("id must be a uuid");
  return { effect: await owned(ctx, "effect_presets", args.id) };
}

async function effectSync(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.skill_version_id)) throw new Error("skill_version_id must be a uuid");
  await owned(ctx, "production_skill_versions", String(args.skill_version_id));
  const synced = bang(await ctx.db.rpc("sync_effect_presets", { p_skill_version_id: args.skill_version_id }), "sync failed");
  const logged = await audit(ctx, { tool: "avt_effect_sync", action: "sync", subject_table: "effect_presets", subject_id: null, summary: { skill_version_id: args.skill_version_id, result: synced } });
  return { ...(isRecord(synced) ? synced : { result: synced }), ...logged };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

async function effectDraft(ctx: Ctx, args: Record<string, unknown>) {
  const plan = planEffectDraft(args);
  if (!plan.ok) throw new Error(plan.error);
  await owned(ctx, "production_skill_versions", plan.value.skill_version_id);
  const prior = bang(
    await ctx.db.from("effect_presets").select("id, version_number").eq("user_id", ctx.userId).eq("slug", plan.value.slug).order("version_number", { ascending: false }).limit(1),
    "read failed",
  ) as Row[] | null;
  const versionNumber = ((prior?.[0]?.version_number as number | undefined) ?? 0) + 1;
  const parentId = (prior?.[0]?.id as string | undefined) ?? null;
  const row = bang(
    await ctx.db.from("effect_presets").insert({
      user_id: ctx.userId,
      slug: plan.value.slug,
      name: plan.value.name,
      version_number: versionNumber,
      parent_id: parentId,
      skill_version_id: plan.value.skill_version_id,
      code_ref: plan.value.code_ref,
      params_schema: plan.value.params_schema,
      params_defaults: plan.value.params_defaults,
      preview_asset_id: plan.value.preview_asset_id,
      status: "draft",
      is_current: false,
      changelog: plan.value.changelog,
    }).select("id, version_number, status, is_current").single(),
    "insert failed",
  ) as Row;
  const logged = await audit(ctx, { tool: "avt_effect_draft", action: "draft", subject_table: "effect_presets", subject_id: row.id as string, summary: { slug: plan.value.slug, version_number: versionNumber } });
  return { ...row, ...logged };
}

async function effectPublish(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.id)) throw new Error("id must be a uuid");
  const preset = await owned(ctx, "effect_presets", args.id);
  const validations = (bang(await ctx.db.from("skill_validations").select("result").eq("effect_preset_id", preset.id).eq("user_id", ctx.userId), "read failed") ?? []) as { result: string }[];
  const plan = planEffectPublish({ id: preset.id as string, status: preset.status as string, is_current: preset.is_current === true }, validations);
  if (!plan.ok) throw new Error(plan.error);
  const published = bang(await ctx.db.rpc("publish_effect_preset", { p_preset_id: preset.id }), "publish failed");
  const logged = await audit(ctx, { tool: "avt_effect_publish", action: "publish", subject_table: "effect_presets", subject_id: preset.id as string, summary: { result: published } });
  return { ...(published as object), ...logged };
}

async function validationRecord(ctx: Ctx, args: Record<string, unknown>) {
  const plan = planValidation(args);
  if (!plan.ok) throw new Error(plan.error);
  await owned(ctx, "production_skill_versions", plan.value.skill_version_id);
  if (plan.value.effect_preset_id) await owned(ctx, "effect_presets", plan.value.effect_preset_id);
  const row = bang(await ctx.db.from("skill_validations").insert({ user_id: ctx.userId, ...plan.value }).select("id, result").single(), "insert failed") as Row;
  const logged = await audit(ctx, { tool: "avt_validation_record", action: "record", subject_table: "skill_validations", subject_id: row.id as string, summary: { result: plan.value.result, skill_version_id: plan.value.skill_version_id } });
  return { ...row, ...logged };
}

async function validationList(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.skill_version_id) && !isUuid(args.effect_preset_id)) throw new Error("skill_version_id or effect_preset_id is required");
  let q = ctx.db.from("skill_validations").select("*").eq("user_id", ctx.userId);
  if (isUuid(args.skill_version_id)) q = q.eq("skill_version_id", args.skill_version_id);
  if (isUuid(args.effect_preset_id)) q = q.eq("effect_preset_id", args.effect_preset_id);
  const validations = bang(await q.order("created_at", { ascending: false }).limit(100), "list failed");
  return { validations: validations ?? [] };
}

async function validationGet(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.id)) throw new Error("id must be a uuid");
  return { validation: await owned(ctx, "skill_validations", args.id) };
}

const FORMAT_KIND = {
  avt_shot_list_get: "shot_list",
  avt_shot_list_save: "shot_list",
  avt_beat_grid_get: "beat_grid",
  avt_beat_grid_save: "beat_grid",
  avt_style_profile_get: "style_profile",
  avt_style_profile_save: "style_profile",
  avt_project_rules_get: "project_rules",
  avt_project_rules_save: "project_rules",
} as const;

const FORMAT_NAME = {
  shot_list: "avt.shot_list",
  beat_grid: "avt.beat_grid",
  style_profile: "avt.style_profile",
  project_rules: "avt.project_rules",
} as const;

async function currentFormat(ctx: Ctx, projectId: string, format: string) {
  const rows = (bang(
    await ctx.db.from("project_assets").select("*").eq("user_id", ctx.userId).eq("project_id", projectId).contains("metadata_json", { format }).order("version_number", { ascending: false }).limit(20),
    "read failed",
  ) ?? []) as Row[];
  const current = rows.find((row) => !((row.tags as string[] | null) ?? []).includes("superseded")) ?? null;
  return { asset: current, document: (current?.metadata_json as { document?: unknown } | null)?.document ?? null };
}

const FORMAT_PATH_TRIES = 32;

function missingObject(error: { message?: string; statusCode?: string | number } | null | undefined): boolean {
  if (!error) return true;
  const code = String(error.statusCode ?? "");
  if (code === "404") return true;
  const msg = (error.message ?? "").toLowerCase();
  return msg.includes("not found") || msg.includes("does not exist");
}

async function storedBytes(data: unknown): Promise<Uint8Array | null> {
  if (!data) return null;
  if (data instanceof Uint8Array) return data;
  if (typeof data === "object" && data !== null && "arrayBuffer" in data && typeof (data as { arrayBuffer: unknown }).arrayBuffer === "function") {
    return new Uint8Array(await (data as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer());
  }
  return null;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** missing: the path is free. same: reuse the file, do not upload. different: leave it and try the next version. */
async function probeFormatFile(bucket: { download: (path: string) => Promise<{ data: unknown; error: { message?: string; statusCode?: string | number } | null }> }, path: string, body: Uint8Array): Promise<"missing" | "same" | "different"> {
  try {
    const got = await bucket.download(path);
    if (got?.error || !got?.data) return missingObject(got?.error) ? "missing" : "different";
    const bytes = await storedBytes(got.data);
    if (!bytes) return "different";
    return sameBytes(bytes, body) ? "same" : "different";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return missingObject({ message }) ? "missing" : "different";
  }
}

async function saveFormat(ctx: Ctx, tool: string, kind: "shot_list" | "beat_grid" | "project_rules" | "style_profile", args: Record<string, unknown>) {
  const plan = planFormatSave(kind, args);
  if (!plan.ok) throw new Error(plan.error);
  const previous = await currentFormat(ctx, plan.value.project_id, plan.value.format);
  if (kind === "project_rules") {
    const kept = keepsStandingRules(previous.document, args.document);
    if (!kept.ok) throw new Error(kept.error);
  }
  const start = ((previous.asset?.version_number as number | undefined) ?? 0) + 1;
  const body = new TextEncoder().encode(JSON.stringify(plan.value.document));
  const bucket = ctx.db.storage.from("project-references");
  let chosen: { version: number; path: string; upload: boolean } | null = null;
  for (let version = start; version < start + FORMAT_PATH_TRIES; version++) {
    const path = `${ctx.userId}/${plan.value.project_id}/formats/${plan.value.format}/v${version}.json`;
    const ownedPath = resolveOwnerStoragePath(ctx.userId, path);
    if (!ownedPath.ok) throw new Error(ownedPath.error);
    const state = await probeFormatFile(bucket, ownedPath.path, body);
    if (state === "different") continue;
    chosen = { version, path: ownedPath.path, upload: state === "missing" };
    break;
  }
  if (!chosen) throw new Error(`refusing to overwrite an existing ${plan.value.format} file`);
  // The row is the record. The file is written only after the insert commits, so a
  // rejected insert (a missing column, a check) leaves no vN.json behind.
  const row = bang(
    await ctx.db.from("project_assets").insert({
      user_id: ctx.userId,
      project_id: plan.value.project_id,
      asset_type: "other",
      file_url: chosen.path,
      source_tool: "manual",
      origin: "edit",
      version_number: chosen.version,
      parent_asset_id: previous.asset?.id ?? null,
      tags: [] as AssetTag[],
      metadata_json: { bucket: "project-references", format: plan.value.format, document: plan.value.document },
    }).select("id, version_number").single(),
    "insert failed",
  ) as Row;
  if (chosen.upload) {
    const up = await bucket.upload(chosen.path, body, { contentType: "application/json", upsert: false });
    if (up.error) {
      const removed = await ctx.db.from("project_assets").delete().eq("id", row.id).eq("user_id", ctx.userId);
      const cleanup = removed?.error ? ` Row cleanup failed: ${removed.error.message}.` : "";
      throw new Error(`${up.error.message}.${cleanup} The existing file was not overwritten.`);
    }
  }
  if (previous.asset) {
    const tags = planAssetTag((previous.asset.tags as string[] | null) ?? [], "superseded", "add");
    if (tags.ok) {
      await ctx.db.from("project_assets").update({ tags: tags.value }).eq("id", previous.asset.id).eq("user_id", ctx.userId);
    }
  }
  const logged = await audit(ctx, { tool, action: "save", subject_table: "project_assets", subject_id: row.id as string, summary: { format: plan.value.format, version_number: chosen.version, uploaded: chosen.upload, deleted: false } });
  return { asset_id: row.id, version_number: chosen.version, format: plan.value.format, uploaded: chosen.upload, deleted: false, ...logged };
}

function withStoredTreatment(result: { asset: Row | null; document: unknown }): { asset: Row | null; document: unknown } {
  const doc = result.document;
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return result;
  const record = doc as Record<string, unknown>;
  if (typeof record.treatment_asset_id === "string") return result;
  const meta = result.asset?.metadata_json as { treatment_asset_id?: unknown } | null | undefined;
  if (typeof meta?.treatment_asset_id !== "string" || !isUuid(meta.treatment_asset_id)) return result;
  return { ...result, document: { ...record, treatment_asset_id: meta.treatment_asset_id } };
}

async function applyShotList(ctx: Ctx, args: Record<string, unknown>) {
  const plan = planShotListApply(args);
  if (!plan.ok) throw new Error(plan.error);
  const project = await owned(ctx, "video_projects", plan.value.project_id);
  let document = plan.value.document;
  if (!document) {
    const current = withStoredTreatment(await currentFormat(ctx, plan.value.project_id, "avt.shot_list"));
    const parsed = parseShotList(current.document);
    if (!parsed.ok) throw new Error(parsed.error);
    if (parsed.value.project_id !== plan.value.project_id) throw new Error("document project_id must match");
    document = parsed.value;
  }
  const variations = (bang(
    await ctx.db.from("video_variations").select("*").eq("user_id", ctx.userId).eq("project_id", plan.value.project_id),
    "read failed",
  ) ?? []) as Row[];
  const named = variations.filter((row) => row.name === plan.value.variation_name);
  const open = named.filter((row) => row.archived !== true);
  const pool = (open.length ? open : named).slice().sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
  let created = false;
  let target = pool[0] ?? null;
  if (!target) {
    target = bang(
      await ctx.db.from("video_variations").insert({
        user_id: ctx.userId,
        project_id: plan.value.project_id,
        name: plan.value.variation_name,
        notes: "Board from avt_shot_list_apply.",
        archived: false,
        treatment_json: {},
      }).select("*").single(),
      "insert failed",
    ) as Row;
    created = true;
  }
  const shotRows = (bang(
    await ctx.db.from("shots").select("id, spec_key, shot_number, locked").eq("user_id", ctx.userId).eq("project_id", plan.value.project_id).eq("variation_id", target.id),
    "read failed",
  ) ?? []) as Row[];
  const existing: BoardShotRef[] = shotRows.map((row) => ({
    id: String(row.id),
    spec_key: typeof row.spec_key === "string" ? row.spec_key : null,
    shot_number: typeof row.shot_number === "number" ? row.shot_number : 0,
    locked: row.locked === true,
  }));
  const planned = planBoardShots(document, plan.value.fps, existing);
  const shots: { spec_key: string; id: string; shot_number: number; action: "insert" | "update" }[] = [];
  let inserted = 0;
  let updated = 0;
  for (const write of planned.writes) {
    if (write.action === "update" && write.id) {
      bang(
        await ctx.db.from("shots").update(write.patch).eq("id", write.id).eq("user_id", ctx.userId).eq("variation_id", target.id),
        "update failed",
      );
      shots.push({ spec_key: write.spec_key, id: write.id, shot_number: write.shot_number, action: "update" });
      updated += 1;
      continue;
    }
    const row = bang(
      await ctx.db.from("shots").insert({
        user_id: ctx.userId,
        project_id: plan.value.project_id,
        variation_id: target.id,
        ...write.patch,
      }).select("id, shot_number").single(),
      "insert failed",
    ) as Row;
    shots.push({ spec_key: write.spec_key, id: String(row.id), shot_number: Number(row.shot_number ?? write.shot_number), action: "insert" });
    inserted += 1;
  }
  const requested = plan.value.supersede_variation_id ?? (typeof project.active_variation_id === "string" ? project.active_variation_id : null);
  let superseded: { id: string; archived: true; notes: string } | null = null;
  if (requested && requested !== target.id) {
    const previous = variations.find((row) => row.id === requested) ?? await owned(ctx, "video_variations", requested);
    if (previous.project_id !== plan.value.project_id) throw new Error("supersede_variation_id is not in this project");
    const sentence = supersededVariationNote(String(target.name), String(target.id));
    const notes = appendSupersededNote(typeof previous.notes === "string" ? previous.notes : null, sentence);
    bang(
      await ctx.db.from("video_variations").update({ archived: true, notes }).eq("id", previous.id).eq("user_id", ctx.userId),
      "update failed",
    );
    superseded = { id: String(previous.id), archived: true, notes };
  }
  let active = typeof project.active_variation_id === "string" ? project.active_variation_id : null;
  if (plan.value.make_active) {
    bang(
      await ctx.db.from("video_projects").update({ active_variation_id: target.id }).eq("id", project.id).eq("user_id", ctx.userId),
      "update failed",
    );
    active = String(target.id);
  }
  const logged = await audit(ctx, {
    tool: "avt_shot_list_apply",
    action: "apply",
    subject_table: "video_variations",
    subject_id: String(target.id),
    summary: {
      inserted,
      updated,
      kept: planned.kept,
      superseded_variation_id: superseded?.id ?? null,
      deleted: false,
      cost_usd: 0,
    },
  });
  return {
    variation_id: target.id,
    variation_name: target.name,
    created_variation: created,
    shots,
    inserted,
    updated,
    kept: planned.kept,
    deleted: false,
    superseded,
    active_variation_id: active,
    cost_usd: 0,
    ...logged,
  };
}

async function editLock(ctx: Ctx, args: Record<string, unknown>) {
  const plan = planEditLock(args);
  if (!plan.ok) throw new Error(plan.error);
  const sequence = await owned(ctx, "edit_sequences", plan.value.sequence_id);
  const clips = (bang(await ctx.db.from("edit_clips").select("id, locked").eq("sequence_id", sequence.id).eq("user_id", ctx.userId), "read failed") ?? []) as Row[];
  if (plan.value.read) {
    return { sequence_id: sequence.id, locked: sequence.locked === true, clips: clips.map((c) => ({ id: c.id, locked: c.locked === true })) };
  }
  if (plan.value.sequenceLocked !== null) {
    bang(await ctx.db.from("edit_sequences").update({ locked: plan.value.sequenceLocked }).eq("id", sequence.id).eq("user_id", ctx.userId), "update failed");
  }
  for (const clip of plan.value.clips) {
    if (!clips.some((row) => row.id === clip.id)) throw new Error(`clip ${clip.id} is not on this sequence`);
    bang(await ctx.db.from("edit_clips").update({ locked: clip.locked }).eq("id", clip.id).eq("user_id", ctx.userId), "update failed");
  }
  const logged = await audit(ctx, {
    tool: "avt_edit_lock",
    action: plan.value.sequenceLocked === false || plan.value.clips.some((c) => !c.locked) ? "unlock" : "lock",
    subject_table: "edit_sequences",
    subject_id: sequence.id as string,
    summary: { locked: plan.value.sequenceLocked, clips: plan.value.clips },
  });
  return { sequence_id: sequence.id, locked: plan.value.sequenceLocked ?? sequence.locked === true, clips: plan.value.clips, ...logged };
}

async function libraryRows(ctx: Ctx, projectId: string): Promise<Row[]> {
  return (bang(
    await ctx.db.from("style_learn_effects").select("*").eq("user_id", ctx.userId).eq("project_id", projectId),
    "read failed",
  ) ?? []) as Row[];
}

function effectOf(row: Row): StyleEffect | null {
  const doc = row.document;
  if (!doc || typeof doc !== "object") return null;
  const parsed = parseStyleEffects([doc]);
  return parsed.ok ? parsed.value[0] ?? null : null;
}

async function libraryList(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.project_id)) throw new Error("project_id must be a uuid");
  const effects = (await libraryRows(ctx, args.project_id)).map(effectOf).filter((effect): effect is StyleEffect => !!effect && !effect.variant_of);
  return { effects, cost_usd: 0 };
}

async function librarySearch(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.project_id)) throw new Error("project_id must be a uuid");
  if (typeof args.query !== "string" || args.query.length === 0) throw new Error("query is required");
  const effects = (await libraryRows(ctx, args.project_id)).map(effectOf).filter((effect): effect is StyleEffect => !!effect);
  return { effects: searchEffects(effects, args.query), cost_usd: 0 };
}

async function libraryGet(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.id)) throw new Error("id must be a uuid");
  const row = bang(await ctx.db.from("style_learn_effects").select("*").eq("id", args.id).eq("user_id", ctx.userId).maybeSingle(), "read failed") as Row | null;
  if (!row) throw new Error("effect not found");
  return { effect: effectOf(row), cost_usd: 0 };
}

async function librarySave(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.project_id)) throw new Error("project_id must be a uuid");
  const parsed = parseStyleProfile(args.profile ?? args.document);
  if (!parsed.ok) throw new Error(parsed.error);
  const profile = parsed.value;
  const saved = bang(
    await ctx.db.from("style_learn_profiles").insert({
      user_id: ctx.userId,
      project_id: args.project_id,
      label: profile.source.label,
      summary: profile.summary,
      document: profile,
      superseded: false,
    }).select("id").single(),
    "insert failed",
  ) as Row;
  const existing = await libraryRows(ctx, args.project_id);
  let merged = 0;
  for (const effect of profile.effects) {
    const canonical = existing.find((row) => row.effect_key === effect.effect_key && !row.variant_of);
    const variantOf = canonical ? (canonical.id as string) : null;
    if (variantOf) merged += 1;
    const inserted = bang(
      await ctx.db.from("style_learn_effects").insert({
        user_id: ctx.userId,
        project_id: args.project_id,
        profile_id: saved.id,
        effect_key: effect.effect_key,
        taxonomy_id: effect.taxonomy_id,
        plain: effect.plain,
        variant_of: variantOf,
        document: { ...effect, variant_of: variantOf },
      }).select("id").single(),
      "insert failed",
    ) as Row;
    existing.push({ id: inserted.id, effect_key: effect.effect_key, variant_of: variantOf, document: { ...effect, variant_of: variantOf } });
  }
  const logged = await audit(ctx, {
    tool: "avt_style_library_save",
    action: "save",
    subject_table: "style_learn_profiles",
    subject_id: saved.id as string,
    summary: { effects: profile.effects.length, merged, resolution: profile.resolution },
  });
  return { profile_id: saved.id, effects: profile.effects.length, merged, resolution: profile.resolution, cost_usd: 0, ...logged };
}

async function libraryApply(ctx: Ctx, args: Record<string, unknown>) {
  if (!isUuid(args.project_id)) throw new Error("project_id must be a uuid");
  let rhythm = args.profile ?? args.document;
  if (!rhythm && isUuid(args.rhythm_profile_id)) {
    const row = bang(
      await ctx.db.from("style_learn_profiles").select("*").eq("id", args.rhythm_profile_id).eq("user_id", ctx.userId).maybeSingle(),
      "read failed",
    ) as Row | null;
    if (!row) throw new Error("style profile not found");
    rhythm = row.document;
  }
  const parsed = parseStyleProfile(rhythm);
  if (!parsed.ok) throw new Error(parsed.error);
  let picked = parsed.value.effects;
  if (Array.isArray(args.effects)) {
    const inline = parseStyleEffects(args.effects);
    if (!inline.ok) throw new Error(inline.error);
    picked = inline.value;
  } else if (Array.isArray(args.effect_ids)) {
    const rows = await libraryRows(ctx, args.project_id);
    picked = args.effect_ids.map((id) => effectOf(rows.find((row) => row.id === id) ?? {})).filter((effect): effect is StyleEffect => !!effect);
  }
  const composed = composeStyle(parsed.value, picked);
  const tier3 = picked
    .filter((effect) => effect.recipe.tier === "generative")
    .map((effect) => ({
      effect_id: effect.id,
      plain: effect.plain,
      avt_function: effect.recipe.avt_function,
      avt_route: effect.recipe.avt_route,
      why: effect.recipe.why,
      called: false,
    }));
  if (!Array.isArray(args.clips)) {
    return { profile: composed, tier3_routes: tier3, reanalyzed: false, rendered: false, cost_usd: 0 };
  }
  const planned = planStyleFromToolArgs({ ...args, profile: composed });
  if (!planned.ok) throw new Error(planned.error);
  return { ...planned.value, tier3_routes: tier3, reanalyzed: false };
}

const HANDLERS: Record<string, (ctx: Ctx, args: Record<string, unknown>) => Promise<unknown>> = {
  avt_asset_list: listAssets,
  avt_asset_tag: tagAsset,
  avt_asset_supersede: supersede,
  avt_asset_describe: describeAsset,
  avt_asset_attach_license: attachLicense,
  avt_asset_get_license: getLicense,
  avt_asset_delete_guard: deleteGuard,
  avt_skill_list: skillList,
  avt_skill_get: skillGet,
  avt_skill_draft: skillDraft,
  avt_skill_publish: skillPublish,
  avt_skill_audit_read: skillAuditRead,
  avt_skill_audit_record: skillAuditRecord,
  avt_skill_approve: skillApprove,
  avt_skill_pin: skillPin,
  avt_skill_pin_get: skillPinGet,
  avt_effect_sync: effectSync,
  avt_effect_list: effectList,
  avt_effect_get: effectGet,
  avt_effect_draft: effectDraft,
  avt_effect_publish: effectPublish,
  avt_validation_record: validationRecord,
  avt_validation_list: validationList,
  avt_validation_get: validationGet,
  avt_edit_lock: editLock,
  avt_shot_list_apply: applyShotList,
  avt_style_library_list: libraryList,
  avt_style_library_search: librarySearch,
  avt_style_library_get: libraryGet,
  avt_style_library_save: librarySave,
  avt_style_library_apply: libraryApply,
};

export async function runStoreTool(db: StoreDb, userId: string, credentialId: string, name: string, args: Record<string, unknown>) {
  const ctx: Ctx = { db, userId, credentialId };
  const formatKind = FORMAT_KIND[name as keyof typeof FORMAT_KIND];
  if (formatKind && name.endsWith("_get")) {
    if (!isUuid(args.project_id)) throw new Error("project_id must be a uuid");
    const format = FORMAT_NAME[formatKind];
    const current = await currentFormat(ctx, args.project_id, format);
    return formatKind === "shot_list" ? withStoredTreatment(current) : current;
  }
  if (formatKind && name.endsWith("_save")) return saveFormat(ctx, name, formatKind, args);
  const handler = HANDLERS[name];
  if (!handler) throw new Error(`unknown store tool ${name}`);
  return handler(ctx, args);
}

export const STORE_TOOL_NAMES = [
  ...Object.keys(HANDLERS),
  ...Object.keys(FORMAT_KIND),
];
