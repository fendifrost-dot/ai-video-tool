// Which model a paid generation may use. The model is not chosen here.
// Fendi confirms it per project or per shot (16 Dec 2026). This file only
// checks that a confirmation exists and that the call uses it.
// A dry run and a call whose estimate is $0 are not checked.
// Keep the record rules in step with avt_record_generation_model.

export const ASK_FENDI_MODEL =
  "Ask Fendi which model to use for this job before generating. Record his words and the time with avt_model_choice_record, or have him confirm the model in AVT. Nothing was sent.";

/** Models AVT can call today. A confirmation may name any of these, or another model string a call sends. This list is not an approval. */
export const OFFERED_GENERATION_MODELS: readonly {
  id: string;
  label: string;
  kind: "still" | "motion";
  route: string;
  sends: string;
  also?: readonly string[];
}[] = [
  { id: "gemini-nano-banana-2.1", label: "Gemini Nano Banana", kind: "still", route: "world-still-proxy", sends: "gemini-nano-banana-2.1" },
  { id: "grok-imagine-image-quality", label: "Grok Imagine image", kind: "still", route: "world-still-proxy", sends: "grok-imagine-image-quality" },
  { id: "grok-imagine-image", label: "Grok Imagine image (lower rate)", kind: "still", route: "world-still-proxy", sends: "grok-imagine-image" },
  { id: "seedance-2.5-reference", label: "Seedance 2.5 reference", kind: "motion", route: "montage-shot", sends: "seedance-2.5-reference" },
  { id: "seedance-2.5-i2v", label: "Seedance 2.5 image-to-video", kind: "motion", route: "video-providers-higgsfield-model", sends: "seedance-2.5-i2v" },
  { id: "wan-3.0-i2v", label: "Wan 3.0", kind: "motion", route: "video-providers-higgsfield-model", sends: "wan-3.0-i2v" },
  { id: "kling-4.0-i2v", label: "Kling 4.0", kind: "motion", route: "video-providers-higgsfield-model", sends: "kling-4.0-i2v" },
  { id: "kling-2.5-turbo-pro-i2v", label: "Kling 2.5 Turbo Pro", kind: "motion", route: "video-providers-higgsfield-model", sends: "kling-2.5-turbo-pro-i2v" },
  { id: "veo-3.1-generate-001", label: "Veo 3.1", kind: "motion", route: "veo-image-to-video", sends: "veo-3.1-generate-001", also: ["veo-3.1"] },
  { id: "veo-3.1-fast-generate-001", label: "Veo 3.1 Fast", kind: "motion", route: "veo-image-to-video", sends: "veo-3.1-fast-generate-001", also: ["veo-3.1-fast"] },
  { id: "gemini-omni-1.2-flash", label: "Gemini Omni 1.2 Flash (Google)", kind: "motion", route: "omni-video", sends: "gemini-omni-1.2-flash" },
  { id: "grok-imagine-video", label: "Grok Imagine video", kind: "motion", route: "video-providers-grok-generate", sends: "grok-imagine-video" },
  { id: "grok-imagine-video-1.5", label: "Grok Imagine video 1.5", kind: "motion", route: "grok-video-edit-proxy", sends: "grok-imagine-video-1.5" },
  { id: "genjutsu-object-swap", label: "Genjutsu object swap", kind: "motion", route: "dress-clip", sends: "genjutsu-object-swap" },
  { id: "aleph2", label: "Runway Aleph 2", kind: "motion", route: "runway-video-edit-proxy", sends: "aleph2" },
  { id: "gemini_omni_flash_1.1", label: "Runway Gemini Omni Flash 1.1", kind: "motion", route: "runway-video-edit-proxy", sends: "gemini_omni_flash_1.1" },
  { id: "seedance2_5", label: "Runway Seedance 2.5 edit", kind: "motion", route: "runway-video-edit-proxy", sends: "seedance2_5" },
  { id: "pika-2.0", label: "Pika 2.0", kind: "motion", route: "video-providers-pika-generate", sends: "pika-2.0" },
];

/** Endpoints that spend. Anything else this helper sees (a status poll, a result fetch) is left alone. */
export const PAID_GENERATION_ENDPOINTS = new Set([
  "video-providers-runway-generate",
  "video-providers-runway-video-edit",
  "video-providers-veo-generate",
  "video-providers-pika-generate",
  "video-providers-fal-generate",
  "video-providers-grok-generate",
  "video-providers-higgsfield-generate",
  "video-providers-higgsfield-model",
  "image-providers-grok-edit",
  "image-providers-gemini-generate",
  "world-still-proxy",
  "veo-image-to-video",
  "omni-video",
  "grok-video-edit-proxy",
]);

const STILL_ENDPOINTS = new Set([
  "image-providers-grok-edit",
  "image-providers-gemini-generate",
  "world-still-proxy",
]);

export type GenerationModelChoice = {
  id?: string;
  shot_id: string | null;
  model: string;
  job_kind: string | null;
  section?: string | null;
  cut_key?: string | null;
  cut_version?: string | null;
  backup_model?: string | null;
  status?: string | null;
};

export type GenerationCall = {
  endpoint: string;
  model: string | null;
  projectId: string | null;
  shotId: string | null;
  jobKind: string | null;
  dryRun: boolean;
  estimatedUsd: number | null;
  cutKey?: string | null;
};

export function generationCallIsGated(call: Pick<GenerationCall, "endpoint" | "dryRun" | "estimatedUsd">): boolean {
  if (call.dryRun) return false;
  if (call.estimatedUsd === 0) return false;
  return PAID_GENERATION_ENDPOINTS.has(call.endpoint);
}

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

export function cutKeyFromBody(body: Record<string, unknown> | null): string | null {
  const source = body ?? {};
  const named = text(source.cut_key) ?? text(source.cutKey) ?? text(source.avt_cut_key);
  if (named) return named;
  if (typeof source.cut_number === "number" && Number.isFinite(source.cut_number)) {
    return String(source.cut_number);
  }
  return text(source.cut_number);
}

export function generationCallFromProxy(endpoint: string, inner: Record<string, unknown> | null): GenerationCall {
  const body = inner ?? {};
  return {
    endpoint,
    model: text(body.modelVariant) ?? text(body.model),
    projectId: text(body.avt_project_id) ?? text(body.projectId) ?? text(body.project_id),
    shotId: text(body.shotId) ?? text(body.shot_id) ?? text(body.avt_shot_id),
    jobKind: STILL_ENDPOINTS.has(endpoint) ? "still" : "motion",
    dryRun: body.dryRun === true,
    // A caller-supplied cost cap is not a $0 call. Only dryRun, a real $0 estimate
    // passed by the function itself, or an endpoint that does not generate skips the check.
    estimatedUsd: null,
    cutKey: cutKeyFromBody(body),
  };
}

function aliasesOf(model: string): Set<string> {
  const key = model.trim();
  for (const offered of OFFERED_GENERATION_MODELS) {
    const group = new Set<string>([offered.id, offered.sends, ...(offered.also ?? [])]);
    if (group.has(key)) return group;
  }
  return new Set([key]);
}

export function modelsMatch(confirmed: string, called: string): boolean {
  return aliasesOf(called).has(confirmed.trim());
}

function kindMatches(row: GenerationModelChoice, jobKind: string | null): boolean {
  if (!row.job_kind || !jobKind) return true;
  return row.job_kind === jobKind;
}

function choiceStatus(row: GenerationModelChoice): string {
  const status = (row.status ?? "active").trim().toLowerCase();
  return status || "active";
}

function isCurrentChoice(row: GenerationModelChoice): boolean {
  const status = choiceStatus(row);
  return status === "active" || status === "hold";
}

/** "02" and "2" name the same cut. Other labels compare trimmed and case-sensitive. */
export function normalizeCutKey(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) return String(Number(trimmed));
  return trimmed;
}

function cutKeysMatch(rowKey: string | null | undefined, callKey: string | null | undefined): boolean {
  const left = normalizeCutKey(rowKey ?? null);
  const right = normalizeCutKey(callKey ?? null);
  return left != null && right != null && left === right;
}

function shotHasPerCutChoices(rows: readonly GenerationModelChoice[], shotId: string, jobKind: string | null): boolean {
  return rows.some((row) => row.shot_id === shotId && kindMatches(row, jobKind) && isCurrentChoice(row) && normalizeCutKey(row.cut_key) != null);
}

/** Shot rows for this kind win. Otherwise the project rows for this kind. A shot row for another kind does not hide the project row. */
export function applicableChoices(
  rows: readonly GenerationModelChoice[],
  shotId: string | null,
  jobKind: string | null,
): { scope: "shot" | "project"; rows: GenerationModelChoice[] } | null {
  if (shotId) {
    const shotRows = rows.filter((row) => row.shot_id === shotId && kindMatches(row, jobKind) && isCurrentChoice(row));
    if (shotRows.length) return { scope: "shot", rows: shotRows };
  }
  const projectRows = rows.filter((row) => row.shot_id == null && kindMatches(row, jobKind) && isCurrentChoice(row));
  if (projectRows.length) return { scope: "project", rows: projectRows };
  return null;
}

function describe(rows: readonly GenerationModelChoice[]): string {
  return rows
    .map((row) => {
      const cut = normalizeCutKey(row.cut_key) ? ` cut ${row.cut_key}` : "";
      return `${row.shot_id ? "shot" : "project"}${cut} ${row.job_kind ?? "any"} ${row.model || "(no model)"}`;
    })
    .join("; ");
}

function decidePerCutChoice(
  shotRows: readonly GenerationModelChoice[],
  call: GenerationCall,
): { ok: true; matched: string } | { ok: false; detail: string } {
  const cutKey = normalizeCutKey(call.cutKey ?? null);
  if (!cutKey) {
    return {
      ok: false,
      detail: "This shot has a confirmed model per cut. Name cut_key on the paid call. A call with no cut_key is refused. Nothing was sent.",
    };
  }
  const cutRows = shotRows.filter((row) => cutKeysMatch(row.cut_key, call.cutKey));
  if (!cutRows.length) {
    return {
      ok: false,
      detail: `No model is confirmed for cut ${call.cutKey} on this shot. Ask Fendi which model to use for that cut, record his words and the time, and send cut_key. Nothing was sent.`,
    };
  }
  if (cutRows.some((row) => choiceStatus(row) === "hold")) {
    return {
      ok: false,
      detail: `Cut ${call.cutKey} is on hold. A paid call for that cut is refused until Fendi takes it off hold. Nothing was sent.`,
    };
  }
  const active = cutRows.filter((row) => choiceStatus(row) === "active" && row.model);
  const primary = active.find((row) => modelsMatch(row.model, call.model!));
  if (primary) return { ok: true, matched: primary.model };

  const backupNamed = active.find((row) => row.backup_model && modelsMatch(row.backup_model, call.model!));
  if (backupNamed?.backup_model) {
    const backupRecord = active.find((row) => modelsMatch(row.model, backupNamed.backup_model!));
    if (backupRecord) return { ok: true, matched: backupRecord.model };
    return {
      ok: false,
      detail: `This call uses ${call.model}. That model is recorded as the backup for cut ${call.cutKey}, and the backup is not approved to run until it has its own confirmed record for that cut. Nothing was sent.`,
    };
  }

  const names = [...new Set(active.map((row) => row.model).filter(Boolean))].join(", ");
  return {
    ok: false,
    detail: `This call uses ${call.model}. Fendi confirmed ${names || "no model"} for cut ${call.cutKey} on this shot. Ask him before using a different model. Nothing was sent.`,
  };
}

export function decideModelChoice(
  rows: readonly GenerationModelChoice[],
  call: GenerationCall,
): { ok: true; matched: string } | { ok: false; detail: string } {
  if (!call.projectId) {
    return {
      ok: false,
      detail: "This paid call has no project, so AVT cannot read a confirmed model. Ask Fendi which model to use, record it, and send the project id. Nothing was sent.",
    };
  }
  if (!call.model) {
    return {
      ok: false,
      detail: "This paid call does not name a model. Ask Fendi which model to use and send that model. Nothing was sent.",
    };
  }
  if (call.shotId && shotHasPerCutChoices(rows, call.shotId, call.jobKind)) {
    const shotRows = rows.filter((row) => row.shot_id === call.shotId && kindMatches(row, call.jobKind) && isCurrentChoice(row));
    return decidePerCutChoice(shotRows, call);
  }
  const applicable = applicableChoices(rows, call.shotId, call.jobKind);
  if (!applicable) {
    const extra = rows.length ? ` Already confirmed: ${describe(rows)}.` : "";
    return { ok: false, detail: `${ASK_FENDI_MODEL}${extra}` };
  }
  const match = applicable.rows.find((row) => choiceStatus(row) === "active" && row.model && modelsMatch(row.model, call.model!));
  if (!match) {
    const names = [...new Set(applicable.rows.map((row) => row.model).filter(Boolean))].join(", ");
    return {
      ok: false,
      detail: `This call uses ${call.model}. Fendi confirmed ${names} for this ${applicable.scope}. Ask him before using a different model. Nothing was sent.`,
    };
  }
  return { ok: true, matched: match.model };
}

const MODEL_RE = /^[A-Za-z0-9._:+/-]{1,120}$/;
const KIND_RE = /^[a-z0-9_-]{1,40}$/;
const CUT_RE = /^[A-Za-z0-9._-]{1,40}$/;
const STATUSES = new Set(["active", "hold"]);

export function planModelChoiceRecord(input: {
  actor: "owner" | "agent";
  model: unknown;
  jobKind: unknown;
  fendiWords: unknown;
  instructedAt: unknown;
  section?: unknown;
  cutKey?: unknown;
  cutVersion?: unknown;
  backupModel?: unknown;
  status?: unknown;
  shotId?: unknown;
}): {
  ok: true;
  model: string | null;
  jobKind: string | null;
  fendiWords: string | null;
  instructedAt: string | null;
  section: string | null;
  cutKey: string | null;
  cutVersion: string | null;
  backupModel: string | null;
  status: "active" | "hold";
} | { ok: false; error: string } {
  const statusRaw = text(input.status) ?? "active";
  const status = statusRaw.toLowerCase();
  if (!STATUSES.has(status)) {
    return { ok: false, error: "status is active or hold" };
  }
  const model = text(input.model);
  if (status === "hold") {
    if (model && !MODEL_RE.test(model)) {
      return { ok: false, error: "model is the id the generation call will send, such as veo-3.1-generate-001 or gemini-nano-banana-2.1" };
    }
  } else if (!model || !MODEL_RE.test(model)) {
    return { ok: false, error: "model is the id the generation call will send, such as veo-3.1-generate-001 or gemini-nano-banana-2.1" };
  }
  let jobKind: string | null = null;
  if (input.jobKind != null && input.jobKind !== "") {
    jobKind = text(input.jobKind);
    if (!jobKind || !KIND_RE.test(jobKind)) {
      return { ok: false, error: "job_kind is a short label such as still or motion, or omit it to cover every kind of call that uses this model" };
    }
  }
  const section = text(input.section);
  if (section && section.length > 80) {
    return { ok: false, error: "section is at most 80 characters" };
  }
  const cutKey = text(input.cutKey);
  if (cutKey && !CUT_RE.test(cutKey)) {
    return { ok: false, error: "cut_key is a short cut label such as 02" };
  }
  if (cutKey && !text(input.shotId)) {
    return { ok: false, error: "cut_key needs shot_id" };
  }
  const cutVersion = text(input.cutVersion);
  if (cutVersion && cutVersion.length > 40) {
    return { ok: false, error: "cut_version is at most 40 characters" };
  }
  const backupModel = text(input.backupModel);
  if (backupModel && !MODEL_RE.test(backupModel)) {
    return { ok: false, error: "backup_model is the id a later call would send, or omit it" };
  }
  const words = text(input.fendiWords);
  const when = text(input.instructedAt);
  const planned = {
    model: model,
    jobKind,
    fendiWords: words,
    instructedAt: when,
    section,
    cutKey,
    cutVersion,
    backupModel,
    status: status as "active" | "hold",
  };
  if (input.actor === "agent") {
    if (!words || words.length < 8) {
      return { ok: false, error: "An agent records a model only with Fendi's words. Ask him, then send those words and the time he said them. An agent cannot confirm on its own." };
    }
    if (!when || Number.isNaN(Date.parse(when))) {
      return { ok: false, error: "An agent records a model only with the time Fendi said which model to use (instructed_at, ISO time)." };
    }
    return { ok: true, ...planned, fendiWords: words, instructedAt: when };
  }
  if (when && Number.isNaN(Date.parse(when))) {
    return { ok: false, error: "instructed_at must be an ISO time" };
  }
  return { ok: true, ...planned };
}

/**
 * A Supabase client. Kept to `from(): unknown` on purpose. Naming the
 * `.select().eq().is()` chain here makes Deno instantiate supabase-js's select
 * parser, and that instantiation does not terminate (TS2589). The cast in
 * `readActiveChoices` is the same query the check has always run.
 */
type ChoiceQuery = {
  from(table: string): unknown;
};

type ChoiceRows = PromiseLike<{ data: unknown; error: { message: string } | null }>;

function readActiveChoices(db: ChoiceQuery, projectId: string): ChoiceRows {
  const query = db.from("generation_model_choices") as {
    select(columns: string): {
      eq(column: string, value: string): {
        is(column: string, value: null): ChoiceRows;
      };
    };
  };
  return query
    .select("id, shot_id, model, job_kind, section, cut_key, cut_version, backup_model, status")
    .eq("project_id", projectId)
    .is("superseded_at", null);
}

export async function loadActiveModelChoices(
  db: ChoiceQuery,
  projectId: string,
): Promise<{ ok: true; rows: GenerationModelChoice[] } | { ok: false; error: string }> {
  const { data, error } = await readActiveChoices(db, projectId);
  if (error) return { ok: false, error: error.message };
  const rows = Array.isArray(data) ? data : [];
  return {
    ok: true,
    rows: rows.map((row) => {
      const item = row as {
        id?: unknown;
        shot_id?: unknown;
        model?: unknown;
        job_kind?: unknown;
        section?: unknown;
        cut_key?: unknown;
        cut_version?: unknown;
        backup_model?: unknown;
        status?: unknown;
      };
      const status = typeof item.status === "string" && item.status.trim() ? item.status.trim() : "active";
      return {
        id: typeof item.id === "string" ? item.id : undefined,
        shot_id: typeof item.shot_id === "string" ? item.shot_id : null,
        model: typeof item.model === "string" ? item.model : "",
        job_kind: typeof item.job_kind === "string" ? item.job_kind : null,
        section: typeof item.section === "string" ? item.section : null,
        cut_key: typeof item.cut_key === "string" ? item.cut_key : null,
        cut_version: typeof item.cut_version === "string" ? item.cut_version : null,
        backup_model: typeof item.backup_model === "string" ? item.backup_model : null,
        status,
      };
    }).filter((row) => row.status !== "superseded" && (row.model.length > 0 || row.status === "hold")),
  };
}

export function modelChoiceRefusalBody(detail: string): Record<string, unknown> {
  return {
    ok: false,
    error: "model_not_confirmed",
    errorCode: "MODEL_NOT_CONFIRMED",
    errorMessage: detail,
    detail,
    billed: false,
  };
}

/** Null when the call may proceed. A body when it must be refused before anything is billed. */
export async function blockUnconfirmedModel(
  db: ChoiceQuery,
  call: GenerationCall,
): Promise<{ status: number; body: Record<string, unknown> } | null> {
  if (!generationCallIsGated(call)) return null;
  const decidedWithoutRows = call.projectId ? null : decideModelChoice([], call);
  if (decidedWithoutRows && !decidedWithoutRows.ok) {
    return { status: 409, body: modelChoiceRefusalBody(decidedWithoutRows.detail) };
  }
  if (!call.model) {
    const missing = decideModelChoice([], { ...call, projectId: call.projectId });
    if (!missing.ok) return { status: 409, body: modelChoiceRefusalBody(missing.detail) };
  }
  const loaded = await loadActiveModelChoices(db, call.projectId!);
  if (!loaded.ok) {
    return {
      status: 503,
      body: {
        ok: false,
        error: "model_choice_unreadable",
        errorCode: "MODEL_CHOICE_UNREADABLE",
        errorMessage: `AVT could not read the confirmed model for this project (${loaded.error}). Nothing was sent.`,
        billed: false,
      },
    };
  }
  const decided = decideModelChoice(loaded.rows, call);
  if (!decided.ok) return { status: 409, body: modelChoiceRefusalBody(decided.detail) };
  return null;
}
