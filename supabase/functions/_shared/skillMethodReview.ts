// Second check before a production skill can be published.
// The author logs the draft against real jobs. A different agent compares that draft
// to the recorded settings. Fendi, or a designated approver quoting him, approves.
// Per-shot creative values named in free_settings are not part of the method.

export type ReviewResult<T> = { ok: true; value: T } | { ok: false; error: string };

export type SkillEvidence = {
  render_ids: string[];
  job_ids: string[];
  asset_ids: string[];
};

export type DiffEntry = {
  item: string;
  draft?: string;
  recorded?: string;
  detail?: string;
};

export type MethodDiff = {
  matched: DiffEntry[];
  differed: DiffEntry[];
  missing: DiffEntry[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SETTING_KEY = /^[a-z0-9_]{1,40}$/;

function fail(error: string): ReviewResult<never> {
  return { ok: false, error };
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function uuidList(raw: unknown, label: string): ReviewResult<string[]> {
  if (raw === undefined || raw === null) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return fail(`${label} must be a list of ids`);
  const ids: string[] = [];
  for (const item of raw) {
    if (!isUuid(item)) return fail(`${label} must be uuids`);
    if (!ids.includes(item)) ids.push(item);
  }
  return { ok: true, value: ids };
}

export function parseSkillEvidence(raw: unknown): ReviewResult<SkillEvidence> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return fail("evidence needs render_ids or job_ids, and asset_ids, from the work that produced the result");
  }
  const row = raw as Record<string, unknown>;
  const renders = uuidList(row.render_ids, "render_ids");
  if (!renders.ok) return renders;
  const jobs = uuidList(row.job_ids, "job_ids");
  if (!jobs.ok) return jobs;
  const assets = uuidList(row.asset_ids, "asset_ids");
  if (!assets.ok) return assets;
  if (renders.value.length + jobs.value.length < 1) return fail("evidence needs at least one render id or job id");
  if (assets.value.length < 1) return fail("evidence needs at least one asset id");
  if (renders.value.length > 12 || jobs.value.length > 12 || assets.value.length > 24) return fail("evidence lists are capped at 12 jobs and 24 assets");
  return { ok: true, value: { render_ids: renders.value, job_ids: jobs.value, asset_ids: assets.value } };
}

export function evidenceReady(evidence: SkillEvidence | null | undefined): boolean {
  if (!evidence) return false;
  return evidence.render_ids.length + evidence.job_ids.length > 0 && evidence.asset_ids.length > 0;
}

export function parseMethodSettings(raw: unknown): ReviewResult<Record<string, string>> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return fail("method_settings must name the settings that define the method");
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!SETTING_KEY.test(key)) return fail("method setting names are lowercase letters, numbers, and underscores");
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
      return fail("method settings are single values. Per-shot creative numbers stay in free_settings, not in the method.");
    }
    const text = typeof value === "string" ? value : String(value);
    if (text.length === 0 || text.length > 200) return fail("method setting values must be short");
    out[key] = text;
  }
  if (Object.keys(out).length < 1) return fail("method_settings needs the settings that define the method");
  return { ok: true, value: out };
}

export function parseFreeSettings(raw: unknown): ReviewResult<string[]> {
  if (raw === undefined || raw === null) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return fail("free_settings must be a list of setting names");
  const names: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !SETTING_KEY.test(item)) return fail("free_settings names are lowercase letters, numbers, and underscores");
    if (!names.includes(item)) names.push(item);
  }
  return { ok: true, value: names };
}

export function parseDiffList(raw: unknown, label: string): ReviewResult<DiffEntry[]> {
  if (raw === undefined || raw === null) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return fail(`${label} must be a list`);
  const entries: DiffEntry[] = [];
  for (const item of raw) {
    if (typeof item === "string") {
      if (item.trim().length === 0) return fail(`${label} entries need a name`);
      entries.push({ item: item.trim() });
      continue;
    }
    if (!item || typeof item !== "object" || Array.isArray(item)) return fail(`${label} entries must name what was compared`);
    const row = item as Record<string, unknown>;
    if (typeof row.item !== "string" || row.item.trim().length === 0) return fail(`${label} entries need an item`);
    const entry: DiffEntry = { item: row.item.trim() };
    if (row.draft !== undefined && row.draft !== null) entry.draft = String(row.draft);
    if (row.recorded !== undefined && row.recorded !== null) entry.recorded = String(row.recorded);
    if (typeof row.detail === "string") entry.detail = row.detail;
    entries.push(entry);
  }
  return { ok: true, value: entries };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/**
 * A method key may sit on the job, or one level down in plan, settings, inputs, or mask_in (a mask-in render's own
 * options), or in mask_in.finish. Same order as public.avt_lookup_setting.
 */
export function lookupSetting(settings: unknown, key: string): string | undefined {
  const row = asRecord(settings);
  if (!row) return undefined;
  if (Object.prototype.hasOwnProperty.call(row, key) && row[key] !== undefined && row[key] !== null) {
    return scalar(row[key]);
  }
  const maskIn = asRecord(row.mask_in);
  const nests = [row.plan, row.settings, row.inputs, row.mask_in, maskIn ? maskIn.finish : undefined];
  for (const nest of nests) {
    const inner = asRecord(nest);
    if (inner && Object.prototype.hasOwnProperty.call(inner, key) && inner[key] !== undefined && inner[key] !== null) {
      return scalar(inner[key]);
    }
  }
  return undefined;
}

function scalar(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
}

export function methodDiff(methodSettings: Record<string, string>, records: readonly { settings: unknown }[]): MethodDiff {
  const matched: DiffEntry[] = [];
  const differed: DiffEntry[] = [];
  const missing: DiffEntry[] = [];
  for (const [key, expected] of Object.entries(methodSettings)) {
    if (records.length === 0) {
      missing.push({ item: key, detail: "not on every evidence job" });
      continue;
    }
    let missed = false;
    let conflict = false;
    let recorded = "";
    for (const record of records) {
      const actual = lookupSetting(record.settings, key);
      if (actual === undefined) missed = true;
      else if (actual !== expected) {
        conflict = true;
        recorded = actual;
      }
    }
    if (conflict) differed.push({ item: key, draft: expected, recorded });
    else if (missed) missing.push({ item: key, detail: "not on every evidence job" });
    else matched.push({ item: key, draft: expected, recorded: expected });
  }
  return { matched, differed, missing };
}

export function diffIsClean(diff: MethodDiff): boolean {
  return diff.differed.length === 0 && diff.missing.length === 0;
}

export type AuditPlan = {
  result: "pass" | "fail";
  status: "audited" | "draft";
  summary: string;
  matched: DiffEntry[];
  differed: DiffEntry[];
  missing: DiffEntry[];
};

export function planSkillAudit(input: {
  authorId: string | null;
  auditorId: string;
  result: unknown;
  summary: unknown;
  matched: unknown;
  differed: unknown;
  missing: unknown;
  computed: MethodDiff;
  evidenceReady: boolean;
}): ReviewResult<AuditPlan> {
  if (!input.authorId) return fail("This draft has no recorded author. Log a new version.");
  if (input.auditorId === input.authorId) return fail("The agent that logged this draft cannot audit it.");
  if (!input.evidenceReady) return fail("This draft has no evidence of the work it came from.");
  if (input.result !== "pass" && input.result !== "fail") return fail('result must be "pass" or "fail"');
  if (typeof input.summary !== "string" || input.summary.trim().length < 20) {
    return fail("The audit needs a plain-words summary for Fendi.");
  }
  const matched = parseDiffList(input.matched, "matched");
  if (!matched.ok) return matched;
  const differed = parseDiffList(input.differed, "differed");
  if (!differed.ok) return differed;
  const missing = parseDiffList(input.missing, "missing");
  if (!missing.ok) return missing;
  if (input.result === "pass") {
    if (!diffIsClean(input.computed)) return fail("A pass cannot stand while the recorded job settings differ from the draft.");
    if (differed.value.length > 0 || missing.value.length > 0) return fail("A passing audit cannot also list differences or missing steps.");
    if (matched.value.length < 1) return fail("A passing audit has to say what matched.");
  }
  return {
    ok: true,
    value: {
      result: input.result,
      status: input.result === "pass" ? "audited" : "draft",
      summary: input.summary.trim(),
      matched: matched.value,
      differed: differed.value,
      missing: missing.value,
    },
  };
}

export type ApprovalPlan = {
  already: boolean;
  display: string;
  fendiWords: string | null;
  instructedAt: string | null;
};

export function planSkillApprove(input: {
  authorId: string | null;
  auditorId: string | null;
  approverId: string;
  agent: boolean;
  designated: boolean;
  fendiWords: unknown;
  instructedAt: unknown;
  auditPass: boolean;
  sameVersion: boolean;
  already: boolean;
  approverLabel: string;
}): ReviewResult<ApprovalPlan> {
  if (input.already) {
    return { ok: true, value: { already: true, display: "Already approved.", fendiWords: null, instructedAt: null } };
  }
  if (!input.auditPass || !input.sameVersion) return fail("Approval waits for a passing audit of this exact version.");
  if (input.authorId && input.approverId === input.authorId) return fail("The agent that logged this draft cannot approve it.");
  if (input.auditorId && input.approverId === input.auditorId) return fail("The agent that audited this draft cannot approve it.");
  let fendiWords: string | null = null;
  let instructedAt: string | null = null;
  let display: string;
  if (input.agent) {
    if (!input.designated) return fail("This agent is not a designated approver. Fendi chooses approvers in the app.");
    if (typeof input.fendiWords !== "string" || input.fendiWords.trim().length === 0) {
      return fail("An approver agent has to include Fendi's exact words.");
    }
    if (typeof input.instructedAt !== "string" || input.instructedAt.trim().length === 0 || Number.isNaN(Date.parse(input.instructedAt))) {
      return fail("An approver agent has to include the time Fendi gave that instruction.");
    }
    fendiWords = input.fendiWords.trim();
    instructedAt = new Date(input.instructedAt).toISOString();
    display = `Approved by ${input.approverLabel} on Fendi's instruction: "${fendiWords}"`;
  } else {
    display = "Approved by Fendi in the app.";
  }
  return { ok: true, value: { already: false, display, fendiWords, instructedAt } };
}

export type PublishVersion = {
  id: string;
  status: string;
  is_current: boolean;
  published_before_audit?: boolean;
  author_id?: string | null;
  body_sha?: string | null;
  evidence?: SkillEvidence | null;
};

export type PublishAudit = {
  id?: string;
  result: string;
  auditor_id: string;
  body_sha: string;
  created_at?: string;
};

export type PublishApproval = {
  approver_id: string;
  body_sha: string;
  audit_id?: string;
};

function latestAudit(audits: readonly PublishAudit[], sha: string | null | undefined): PublishAudit | null {
  if (!sha) return null;
  const rows = audits.filter((row) => row.body_sha === sha);
  if (rows.length === 0) return null;
  if (rows.every((row) => typeof row.created_at === "string")) {
    return [...rows].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).at(-1) ?? null;
  }
  return rows[rows.length - 1];
}

export function planPublish(
  version: PublishVersion | null,
  validations: readonly { result: string; effect_preset_id?: string | null }[],
  audits: readonly PublishAudit[] = [],
  approvals: readonly PublishApproval[] = [],
): ReviewResult<{ already: boolean }> {
  if (!version) return fail("version not found");
  if (version.status === "published" && version.is_current) return { ok: true, value: { already: true } };
  const legacy = version.published_before_audit === true && version.status === "published";
  const pass = validations.some((row) => row.result === "pass" && (row.effect_preset_id === undefined || row.effect_preset_id === null));
  if (legacy) {
    if (!pass) return fail("publish requires a passing validation");
    return { ok: true, value: { already: false } };
  }
  if (!evidenceReady(version.evidence)) return fail("This draft has no evidence of the work it came from.");
  if (!version.author_id) return fail("This draft has no recorded author. Log a new version.");
  if (!pass) return fail("publish requires a passing validation");
  const audit = latestAudit(audits, version.body_sha);
  if (!audit || audit.result !== "pass" || audit.auditor_id === version.author_id) {
    return fail("publish requires a passing method audit");
  }
  const approval = approvals.find((row) => {
    if (row.body_sha !== version.body_sha) return false;
    if (audit.id && row.audit_id && row.audit_id !== audit.id) return false;
    if (row.approver_id === version.author_id || row.approver_id === audit.auditor_id) return false;
    return true;
  });
  if (!approval) return fail("publish requires Fendi's approval");
  return { ok: true, value: { already: false } };
}

export function skillBodyText(parts: {
  instructions: string;
  supported_tools: readonly string[];
  dependencies: readonly { name: string; constraint: string }[];
  examples: unknown;
  evidence: SkillEvidence;
  method_settings: Record<string, string>;
  free_settings: readonly string[];
}): string {
  return [
    parts.instructions,
    [...parts.supported_tools].sort().join(","),
    [...parts.dependencies].map((row) => `${row.name}${row.constraint}`).sort().join(","),
    JSON.stringify(parts.examples ?? []),
    [...parts.evidence.render_ids].sort().join(","),
    [...parts.evidence.job_ids].sort().join(","),
    [...parts.evidence.asset_ids].sort().join(","),
    Object.keys(parts.method_settings).sort().map((key) => `${key}=${parts.method_settings[key]}`).join("\n"),
    [...parts.free_settings].sort().join(","),
  ].join("\n~\n");
}

export async function skillBodySha(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
