// avt-mcp — the pure half: the MCP wire protocol, the tools and their arguments, which tables and functions an
// outside AI may reach. No network or database here, so all of it
// is unit-tested (contract.test.ts); index.ts does the I/O.

import { CAMERA_MOVE_TOOLS } from "../_shared/cameraMoves/toolDefs.ts";
import { ALTER_TOOLS } from "../_shared/alter/toolDefs.ts";
import { JOB_TOOL_DEFS } from "./jobContract.ts";
import { CRANE_TOOLS } from "./craneHandlers.ts";
import { TAKE_SYNC_TOOLS } from "./takeSyncHandlers.ts";
import { TAKE_MATTE_TOOLS } from "./takeMatteHandlers.ts";
import { CLIP_RETIME_TOOLS } from "./clipRetimeHandlers.ts";
import { HEADLESS_RENDER_TOOLS } from "./headlessRenderHandlers.ts";
import { PAIRING_TOOLS } from "./pairingHandlers.ts";
import { SUBJECT_3D_TOOLS } from "./subject3dHandlers.ts";
import { BUILT_SET_TOOLS } from "./builtSetHandlers.ts";
import { SHOT_GUIDE_TOOLS } from "./shotGuideHandlers.ts";
import { MASK_IN_TOOLS } from "./maskInHandlers.ts";
import { SHOT_SPEC_TOOLS } from "./shotSpecHandlers.ts";

export const SERVER_NAME = "avt";
export const SERVER_VERSION = "1.16.0";
export const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;

export const INSTRUCTIONS = [
  "AVT (AI Video Tool) — Fendi's film production app. You act as the owner, through a machine credential.",
  "Read and edit anything in his projects with avt_select / avt_insert / avt_update / avt_delete (row-level security still applies).",
  "Generate and edit pictures and video by calling AVT's own edge functions with avt_call; avt_functions lists them with the request each one takes.",
  "Generation is billed to the owner's provider accounts at list price; prefer a dryRun first where a function offers one.",
  "Before any paid generation, avt_model_choice_get. If nothing is confirmed for that project or shot, ask Fendi which model to use and record his words and the time with avt_model_choice_record. Do not send the paid call until the model he named is the one confirmed. No model is the only approved route. A dry run does not need a confirmation.",
  "Projects: video_projects; boards: shots (per video_variations); casting/continuity: continuity_entities; generated files: project_assets + provider_jobs.",
  "Put bytes into Storage with avt_upload_asset (a signed upload URL, or base64 up to 50 MB). File a shot primary in one transaction with avt_file_asset. Delete one of your own objects with avt_delete_object. None of these call a paid provider.",
  "Camera moves: avt_camera_move_list, avt_camera_move_get, avt_camera_move_prompt, avt_camera_move_match, avt_camera_move_plan. The plan builds a fal Seedance reference-to-video body and does not submit it. The default plate has no generated person.",
  "ALTER (something changes in a take while the performance is kept): avt_alter_presets, avt_alter_prompt, avt_alter_plan, avt_alter_check. avt_alter_plan returns the exact avt_call arguments for the Seedance video edit and sends nothing; sending them is the paid step. The clip comes back about 7% fast: conform and score it with scripts/alter/run_draft.py before judging it. A rapping shot without a mouth score does not pass. Run sheet: docs/recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md.",
  "avt_shot_list_apply writes one board shot per slot into a named variation and archives the previous variation with a superseded note. It does not delete rows and it does not generate.",
  "Crane on a shot: get_shot_crane, set_shot_crane, queue_crane_preview, queue_crane_render. Each shot starts empty. There is no preset. A deep push to a close-up is allowed. Softness from a small plate is a note, not a block. $0.",
  "set_shot_crane tool list schema: 2026-12-10a.",
  "A new production skill is published only after evidence of the real jobs, a passing validation, a passing method audit by a different agent, and Fendi's approval. Skill audit schema: 2026-12-10a.",
  "Before any generation, edit, extend, i2v, fire_sim or provider call for a shot, call avt_shot_spec_get and pass shot_spec_id and shot_spec_hash. A missing or stale spec is refused. An outside generation (Higgsfield MCP, Kling, Seedance, LTX, Blender) calls avt_shot_spec_preflight first. Import, upload, attach and timeline placement need the current spec; a missing preflight is flagged. After a render, avt_shot_spec_check. A take cannot be marked approved without a passing check.",
].join("\n");

// ---------------------------------------------------------------------------------------------------- credentials

const SECRET_RE = /^[0-9a-f]{64}$/;

/**
 * The machine credential, wherever the client could put it: the x-batch-secret header, an Authorization bearer, the
 * last path segment (…/avt-mcp/<secret>, for clients that only take a URL) or ?key=. Only the credential format is
 * accepted, so a Supabase JWT in Authorization is never mistaken for one.
 */
export function credentialFrom(req: { headers: Headers; url: string }): string | null {
  const header = req.headers.get("x-batch-secret")?.trim();
  if (header && SECRET_RE.test(header)) return header;
  const bearer = /^bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]?.trim();
  if (bearer && SECRET_RE.test(bearer)) return bearer;
  let url: URL;
  try {
    url = new URL(req.url);
  } catch {
    return null;
  }
  const last = url.pathname.split("/").filter(Boolean).pop() ?? "";
  if (SECRET_RE.test(last)) return last;
  const key = url.searchParams.get("key")?.trim();
  if (key && SECRET_RE.test(key)) return key;
  return null;
}

// ---------------------------------------------------------------------------------------------------- JSON-RPC

export type RpcId = string | number | null;
export type RpcRequest = { jsonrpc: "2.0"; id?: RpcId; method: string; params?: Record<string, unknown> };
export type RpcResponse = { jsonrpc: "2.0"; id: RpcId; result?: unknown; error?: { code: number; message: string; data?: unknown } };

export const RPC = { parse: -32700, invalidRequest: -32600, methodNotFound: -32601, invalidParams: -32602, internal: -32603 } as const;

/** tools/list, initialize, and ping name no shot and change nothing, so they do not need a machine credential. tools/call does. */
export function methodNeedsCredential(method: string): boolean {
  return method !== "initialize" && method !== "ping" && method !== "tools/list" && method !== "notifications/initialized";
}

export function isRpcRequest(x: unknown): x is RpcRequest {
  return !!x && typeof x === "object" && (x as RpcRequest).jsonrpc === "2.0" && typeof (x as RpcRequest).method === "string";
}

export const rpcResult = (id: RpcId, result: unknown): RpcResponse => ({ jsonrpc: "2.0", id, result });
export const rpcError = (id: RpcId, code: number, message: string, data?: unknown): RpcResponse => ({
  jsonrpc: "2.0",
  id,
  error: data === undefined ? { code, message } : { code, message, data },
});

export function initializeResult(requested: unknown) {
  const protocolVersion = (PROTOCOL_VERSIONS as readonly string[]).includes(String(requested)) ? String(requested) : PROTOCOL_VERSIONS[0];
  return {
    protocolVersion,
    capabilities: { tools: { listChanged: false } },
    serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
    instructions: INSTRUCTIONS,
  };
}

/** A tool's answer: JSON as text (every client reads text), flagged as an error when it is one. */
export function toolText(value: unknown, isError = false) {
  return { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }], isError };
}

// ---------------------------------------------------------------------------------------------------- tables

/** Never reachable from the generic tools: credentials. */
export const HIDDEN_TABLES = new Set(["batch_credentials", "batch_credential_mints", "machine_pairing_codes"]);
/** Readable, never writable from the generic tools: server-side configuration. */
export const READ_ONLY_TABLES = new Set([
  "provider_capabilities",
  "job_runner_config",
  "generation_feasibility",
  "mcp_upload_events",
  "mcp_write_events",
  "skill_method_audits",
  "skill_method_approvals",
  // Confirmed generation models. Written only by avt_record_generation_model.
  "generation_model_choices",
  "shot_specs",
  "shot_spec_corrections",
  "shot_spec_reviews",
  "shot_spec_preflights",
  // Brand delivery receipts (S6): readable after catalog regen; writes stay refused by grants.
  "avt_brand_runs",
  "avt_brand_file_status",
  "avt_brand_run_status",
  "avt_production_archives",
]);
/** RPCs an AI may call. claim_provider_jobs belongs to the job runner, not to a client. */
export const RPC_ALLOWED = new Set(["duplicate_variation", "lyric_lines_in_window", "avt_brand_plan_v1", "avt_save_brand_run_v1"]);

export const TABLE_NOTES: Record<string, string> = {
  video_projects: "a song/video project (treatment_json holds the treatment; active_variation_id the board in use)",
  video_variations: "one storyboard variation of a project (candidates live here)",
  shots: "the board's shots: generated_json (writer's spec), override_json (director's edits; override_json.reframe = {scale 1–3, x, y 0–1} is the edit's punch-in on the shot's media, applied by Review and the render), spec_json, shot_number, variation_id",
  shot_overrides: "per-shot director overrides",
  continuity_entities: "cast (kind=character), continuity (location/prop/lighting) and outfits (kind=outfit: garment_feature_ids, version): description, approved_asset_id, reference_asset_ids",
  variation_scenes: "a video's scenes: a stretch of the song (start_seconds..end_seconds) wearing one outfit (outfit_key)",
  project_assets: "every file in a project. file_url is the storage path. First-class media columns (fps, sar, width, height, frame_count, duration_seconds, codec, sha256, size_bytes, source_take_asset_id, song_zero_offset_seconds, provenance, tags, origin, license_id) sit beside metadata_json. tags: locked, superseded, review, approved. A locked tag cannot be deleted",
  shot_asset_assignments: "which asset is placed on which shot. is_primary true is the one the box shows; false keeps it as an alternate",
  mcp_upload_events: "append-only ledger of avt_upload_asset calls (record_mcp_upload). Readable here, not writable",
  mcp_write_events: "append-only ledger of catalog and asset write tools (record_mcp_write). Readable here, not writable",
  production_skills: "a production skill (transitions, blender, QC). Versions live on production_skill_versions. Storing a skill does not run it",
  production_skill_versions: "one version of a skill. The body cannot be edited; a change is a new draft. Publish needs a passing validation, a passing method audit by someone else, and Fendi's approval. Versions published before that gate stay published.",
  project_skill_pins: "the skill version a project is pinned to",
  effect_presets: "one version of an effect: code_ref, params schema, defaults, preview asset, skill version",
  asset_licenses: "license or source record for a stock or element asset. Required when project_assets.origin is element or stock",
  skill_validations: "a pass/fail of a skill or effect version on a named worker, with tool versions and a QC asset",
  skill_method_audits: "a second agent's comparison of a skill draft to the recorded job settings. The author cannot write this. Read only here; avt_skill_audit_record writes it",
  skill_method_approvals: "Fendi's approval of one audited skill version, or a designated approver quoting his words. The author cannot write this. A designated approver may approve a version they audited",
  provider_jobs: "every generation job: status, request/response payloads, cost, result_asset_id",
  generation_model_choices: "the model Fendi confirmed for a project, a shot, or one cut of a shot, with his words and the time, or an in-app confirm by the owner. A row may name section, cut_key, backup_model and status (active, hold, superseded). Read only here; avt_model_choice_record writes it. A paid generation is refused until the call uses one of these. A shot with per-cut rows needs cut_key.",
  shot_specs: "derived per-cut shot spec. Rebuilt on avt_shot_spec_get from the shot list, continuity, sets, guides, treatment, rules, notes, skills and owner corrections. Read only here. Generation must pass id and spec_hash.",
  shot_spec_corrections: "owner corrections on a derived shot spec. Later timestamps win. Written by avt_shot_spec_correct.",
  shot_spec_reviews: "pass/fail of a render against a shot spec checklist. Written by avt_shot_spec_check. A take cannot be approved without a passing row.",
  shot_spec_preflights: "a record that a spec was read before an external generation. Written by avt_shot_spec_preflight. An import without one is flagged.",
  writer_runs: "treatment-writer runs and their evidence",
  lyric_lines: "the song's lyric lines on the song clock",
  song_analyses: "beat grid / sections",
  performance_syncs: "real takes synced to the song clock",
  subjects_3d: "a front-view relief (named a 3D subject until 10 Dec 2026; his front take with depth, not a full 3D model): one performer's depth at each height (profile: 96 numbers front, 96 back), measured from his takes by the Studio worker. status queued, building, ready or failed. Readable and deletable here; written only by queue_subject_3d_build and the worker",
  built_sets: "a built set: a set modelled as real geometry from a stored plan (plan: JSON, format version 1; plan_revision goes up on every save). status draft, queued, building, complete, incomplete or failed; report holds the void count of every rendered check frame; blend_path is the scene file; default_blender_worker pins later builds of this set when queue_set_build names no worker. Readable and deletable here; written only by set_plan_save, queue_set_build, set_default_blender_worker and the worker",
  mask_ins: "a mask-in: his real take on a shot guide's one flat take card, laid over a plate (plate_asset_id, a video asset of the project) frame by frame through the guide's camera (guide_id, spec_revision: the guide revision it was queued for). No model touches him and nothing of him is generated; his take is resampled once, by the card pass; one flat view, not a 3D figure. status queued, rendering, complete or failed; options holds the plate pairing, the take pairing and the outline finish asked for; report holds the proof (the written pre-grain frames 0 of 255 levels apart from the card pass's frames on the deep core of his matte), what the outline step changed, how the plate was paired and resized, the card's bounds and his face's width on every frame, and the warnings; clip_path is the silent clip. A draft, not selected, not judged. Readable and deletable here; written only by queue_mask_in and the worker",
  shot_guides: "a shot guide: one shot's camera move and blocking, rendered from a built set as a guide clip (spec: JSON, guide format version 1; spec_revision goes up on every save; spec.set.leave_out, when given, names the top-level objects of the set's plan this guide's own render leaves out). A guide is the layout and movement for a later generation, not the final picture. status draft, queued, rendering, complete or failed; report holds the camera as rendered on every frame, the people, the void and the warnings; clip_path is the silent guide clip. Readable and deletable here; written only by shot_guide_save, queue_shot_guide and the worker",
  edit_sequences: "an in-app cut of a project: fps, frame size, song offset, locked. Does not write shots or slip_seconds. Locked refuses re-render unless unlock is explicit",
  edit_clips: "clips on a sequence: shot id, asset id and asset_version, source in/out plus song_zero_offset_seconds (never a time remap when time_remap_allowed is false), timeline in/out in seconds and song frames, layer_stack, grade, transition, locked",
  edit_markers: "beat, lyric, lipsync and comment markers on a sequence",
  edit_sequence_versions: "a committed snapshot of a sequence",
  edit_renders: "a queued render job (edit, vfx, qc, blender, beat_cut, putback, lens_look, cinetic). cost_usd is constrained to 0. Pins skill_version_id and effect_preset_id. Inputs and outputs are asset ids",
  style_learn_profiles: "a learned editing style (avt.style_profile). Not the timeline style_profiles color/vfx rows. Versioned. cost stays 0",
  style_learn_effects: "one learned effect from a style: plain words, aliases, recipe tier (code, local model, or an existing AVT function). Variants point at the canonical row",
  timeline_items: "edit timeline",
  artists: "artist records",
  artist_assets: "artist pictures (faces, looks)",
  character_features: "the artist's identity/wardrobe pictures (wardrobe.garments)",
};

export function tableAccess(table: string, known: readonly string[]): "read" | "write" | null {
  if (!known.includes(table) || HIDDEN_TABLES.has(table)) return null;
  return READ_ONLY_TABLES.has(table) ? "read" : "write";
}

const COLUMN_RE = /^[A-Za-z_][A-Za-z0-9_]*(?:->>?'?[A-Za-z0-9_]+'?)*$/;
const SELECT_RE = /^[A-Za-z0-9_*,\s()!:.>-]{1,500}$/;
export const FILTER_OPS = ["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is", "in", "contains"] as const;
export type FilterOp = (typeof FILTER_OPS)[number];
export type Filter = { column: string; op: FilterOp; value: unknown };

export function parseFilters(raw: unknown): { ok: true; filters: Filter[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, filters: [] };
  if (!Array.isArray(raw) || raw.length > 20) return { ok: false, error: "filters must be an array of at most 20 {column, op, value}" };
  const out: Filter[] = [];
  for (const f of raw) {
    const column = (f as Filter)?.column;
    const op = (f as Filter)?.op;
    if (typeof column !== "string" || !COLUMN_RE.test(column)) return { ok: false, error: `bad filter column ${JSON.stringify(column)}` };
    if (!(FILTER_OPS as readonly string[]).includes(op)) return { ok: false, error: `bad filter op ${JSON.stringify(op)} (one of ${FILTER_OPS.join(", ")})` };
    if (op === "in" && !Array.isArray((f as Filter).value)) return { ok: false, error: `"in" takes an array value` };
    out.push({ column, op, value: (f as Filter).value });
  }
  return { ok: true, filters: out };
}

/** A select list, which may embed related tables — never a hidden one (an embed is a join around the table check). */
export const validSelect = (s: unknown) => typeof s === "string" && SELECT_RE.test(s) && ![...HIDDEN_TABLES].some((t) => s.includes(t));
export const validColumn = (s: unknown) => typeof s === "string" && COLUMN_RE.test(s);

/** An update or delete names its rows by id — never "every row matching a loose filter". */
export function namesRowsById(filters: Filter[]): boolean {
  return filters.some((f) => f.column === "id" && (f.op === "eq" || (f.op === "in" && Array.isArray(f.value) && f.value.length > 0 && f.value.length <= 100)));
}

// ---------------------------------------------------------------------------------------------------- functions

/** Functions an AI may not call: identity minting, server-to-server callbacks, research harnesses, itself. */
export function blockedFunction(name: string): string | null {
  if (name === "avt-mcp") return "this server";
  if (name === "batch-token-proxy") return "credentials are managed by the owner in AVT Settings";
  if (name.endsWith("-callback")) return "a server-to-server callback, not a client endpoint";
  if (name === "grok-resolution-test" || name === "grok-video-research-proxy") return "a research harness, not a product lane";
  return null;
}

export type FunctionPolicy = { name: string; access: "callable" | "blocked"; why?: string };

export function functionPolicy(name: string, known: readonly string[]): FunctionPolicy | null {
  if (!known.includes(name)) return null;
  const why = blockedFunction(name);
  return why ? { name, access: "blocked", why } : { name, access: "callable" };
}

// ---------------------------------------------------------------------------------------------------- uploads

/** Buckets an MCP upload may write. upload-asset also allows artist-assets and product-assets; this tool does not. */
export const UPLOAD_BUCKETS = ["project-exports", "project-clips", "project-references", "project-audio"] as const;
export type UploadBucket = (typeof UPLOAD_BUCKETS)[number];

/** Decoded-byte cap for mode base64. Larger files use mode signed_url so the bytes never enter the MCP body. */
export const BASE64_MAX_DECODED_BYTES = 50 * 1024 * 1024;

/**
 * Supabase Storage's signed upload token lifetime. createSignedUploadUrl does not take an expiry;
 * the platform default is two hours.
 */
export const SIGNED_UPLOAD_EXPIRES_IN = 7200;

/** finalize downloads the object to hash it. Above this, the caller hashes locally. */
export const FINALIZE_MAX_BYTES = 200 * 1024 * 1024;

const UPLOAD_MODES = ["signed_url", "base64", "finalize", "tus", "verify"] as const;
export type UploadMode = (typeof UPLOAD_MODES)[number];

export type ParsedUpload =
  | { mode: "signed_url"; bucket: UploadBucket; path: string; upsert: boolean }
  | { mode: "tus"; bucket: UploadBucket; path: string; upsert: boolean; contentType: string; uploadLength: number; expectedSha256: string | null }
  | { mode: "base64"; bucket: UploadBucket; path: string; upsert: boolean; bytes: Uint8Array; contentType: string }
  | { mode: "finalize"; bucket: UploadBucket; path: string; expectedSha256: string | null; expectedBytes: number | null }
  | { mode: "verify"; bucket: UploadBucket; path: string; localSha256: string; localBytes: number | null };

/** TUS PATCH size. Six megabytes matches the Storage resumable client. */
export const TUS_CHUNK_BYTES = 6 * 1024 * 1024;

export type AuditMode = UploadMode | "delete";

export type UploadAuditArgs = {
  p_credential_id: string;
  p_bucket: string;
  p_path: string;
  p_bytes: number | null;
  p_sha256: string | null;
  p_mode: AuditMode;
};

/**
 * How to file an uploaded object and make it the shot's primary, leaving the old primary as an alternate.
 * Written from the live row of asset 6f4edd50-90e1-4d1b-a1d8-297c14b14698 (c041 FINAL, read 5 Nov 2026).
 * There is no bucket column and no duration column: both live in metadata_json.
 */
export const FILE_ASSET_RECIPE = [
  "avt_file_asset does these writes in one transaction (file_mcp_asset, security invoker, so row level security still applies). The manual avt_insert and avt_update calls are the same columns if you need to see each row.",
  "Reference row: project_assets 6f4edd50-90e1-4d1b-a1d8-297c14b14698. asset_type edited_clip, source_tool manual, approval_status approved, footage_role performance, version_number 1, file_url the owner-prefixed path with no bucket in it, metadata_json.bucket project-exports, metadata_json.duration_seconds 4.0417, metadata_json.sha256, metadata_json.file_size_bytes, metadata_json.derived_from (method, asset_id, source_window), parent_asset_id 7b89d99f-fcb5-4bbb-b93b-c0ba68ec5e59, notes the what-and-why. Its active-board assignment is shot_asset_assignments 6711bed6-f813-4cf4-8d25-f65b585a0947 on variation c067efb9-90af-418e-aa6d-58834f6e19de, shot 0bad80da-e7a4-4edc-a281-8e7cd4a69300: role performance, is_primary true, sort_order 8, source_in_seconds null, source_out_seconds null, slip_seconds 0.",
  "1. avt_whoami. user_id is the path prefix and project_assets.user_id.",
  "2. Find the box. avt_select table shots columns id,spec_key,shot_number,variation_id,project_id filters variation_id eq c067efb9-90af-418e-aa6d-58834f6e19de AND spec_key eq the shot key (c036, c037, c043). spec_key is the column; spec_json.id repeats it. Use that shots.id.",
  "3. avt_insert table project_assets one row: user_id, project_id, shot_id, asset_type (edited_clip for a finished cut, or generated_clip), file_url (the upload path, no bucket prefix), source_tool manual, approval_status (pending until Fendi approves; 6f4edd50 is approved because he had), version_number 1, parent_asset_id (the asset it was made from, or null), footage_role (performance, b_roll, or reference — a silent cutaway is b_roll), metadata_json {bucket, sha256, file_size_bytes, duration_seconds, mime_type, original_filename, derived_from: {method, asset_id, replaced: {asset_id: the previous primary asset, why}}}, notes (what it replaced and why).",
  "4. Read the current primary. avt_select table shot_asset_assignments columns id,asset_id,role,is_primary,sort_order filters shot_id eq that shots.id AND variation_id eq c067efb9-90af-418e-aa6d-58834f6e19de AND is_primary eq true.",
  "5. For each of those ids, avt_update table shot_asset_assignments filters [{column:id, op:eq, value:that id}] values {is_primary: false}. The row stays. Do not avt_delete it. avt_update cannot filter on shot_id alone; it has to name id.",
  "6. avt_insert table shot_asset_assignments one row: project_id, variation_id c067efb9-90af-418e-aa6d-58834f6e19de, shot_id, asset_id (the new project_assets.id), role (performance, b_roll, generated_image, generated_clip, or reference), is_primary true, sort_order (one more than the highest sort_order already on that shot), source_in_seconds null, source_out_seconds null, slip_seconds 0, notes (what it replaced and why). Omit user_id; it defaults to the owner. A null variation_id is filled from the shot by trigger shot_asset_assignments_fill_variation; set it anyway. unique (shot_id, asset_id, role): on conflict, avt_update that existing row to is_primary true instead of inserting another.",
].join(" ");

export function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return crypto.subtle.digest("SHA-256", copy).then((digest) =>
    Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join(""),
  );
}

export function resolveUploadBucket(raw: unknown): { ok: true; bucket: UploadBucket } | { ok: false; error: string } {
  if (typeof raw === "string" && (UPLOAD_BUCKETS as readonly string[]).includes(raw)) return { ok: true, bucket: raw as UploadBucket };
  return { ok: false, error: `bucket must be one of ${UPLOAD_BUCKETS.join(", ")}` };
}

/** Owner prefix, no traversal. Rejects another user's first segment, absolute paths, and `..`. */
export function resolveOwnerStoragePath(userId: string, raw: unknown): { ok: true; path: string } | { ok: false; error: string } {
  if (typeof userId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    return { ok: false, error: "the session has no owner id" };
  }
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 1024) return { ok: false, error: "path is required" };
  if (raw !== raw.trim() || /[\u0000-\u001f\\]/.test(raw) || raw.includes("%")) {
    return { ok: false, error: "path must not contain whitespace, encoding, backslashes, or control characters" };
  }
  if (raw.startsWith("/")) return { ok: false, error: `path must start with ${userId}/` };
  const parts = raw.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) {
    return { ok: false, error: "path must not contain '..', '.' or empty segments" };
  }
  if (parts[0] !== userId) return { ok: false, error: `path must start with ${userId}/` };
  if (parts.length < 2) return { ok: false, error: `path must start with ${userId}/ and name a file` };
  return { ok: true, path: parts.join("/") };
}

export function resolveUpsert(raw: unknown): boolean {
  return raw === true;
}

const CONTENT_TYPE_RE = /^[\w.+-]+\/[\w.+-]+$/;

export function resolveContentType(raw: unknown): { ok: true; contentType: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === "") return { ok: true, contentType: "application/octet-stream" };
  if (typeof raw !== "string" || raw.length > 200 || !CONTENT_TYPE_RE.test(raw)) return { ok: false, error: "content_type must be a mime type such as video/mp4" };
  return { ok: true, contentType: raw };
}

/** Decode base64 and refuse anything over the cap before the caller has to chunk. */
export function decodeUploadBase64(data: unknown, maxBytes = BASE64_MAX_DECODED_BYTES): { ok: true; bytes: Uint8Array } | { ok: false; error: string } {
  if (typeof data !== "string" || data.trim().length === 0) return { ok: false, error: "data_base64 is required for mode base64" };
  const clean = data.replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean) || clean.length % 4 !== 0) return { ok: false, error: "data_base64 is not valid base64" };
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const decoded = (clean.length / 4) * 3 - pad;
  if (decoded > maxBytes) {
    return { ok: false, error: `decoded upload is ${decoded} bytes, over the ${maxBytes} byte cap; use mode "signed_url"` };
  }
  let bin: string;
  try {
    bin = atob(clean);
  } catch {
    return { ok: false, error: "data_base64 is not valid base64" };
  }
  if (bin.length === 0) return { ok: false, error: "data_base64 decoded to an empty file" };
  if (bin.length > maxBytes) {
    return { ok: false, error: `decoded upload is ${bin.length} bytes, over the ${maxBytes} byte cap; use mode "signed_url"` };
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { ok: true, bytes };
}

export function parseUploadRequest(userId: string, args: Record<string, unknown>): { ok: true; request: ParsedUpload } | { ok: false; error: string } {
  const mode = args.mode;
  if (typeof mode !== "string" || !(UPLOAD_MODES as readonly string[]).includes(mode)) {
    return { ok: false, error: `mode must be one of ${UPLOAD_MODES.join(", ")}` };
  }
  const bucket = resolveUploadBucket(args.bucket);
  if (!bucket.ok) return bucket;
  const path = resolveOwnerStoragePath(userId, args.path);
  if (!path.ok) return path;
  if (mode === "finalize") {
    const expected = parseExpectedSha256(args.expected_sha256);
    if (!expected.ok) return expected;
    const size = parseByteCount(args.expected_bytes, "expected_bytes");
    if (!size.ok) return size;
    return { ok: true, request: { mode: "finalize", bucket: bucket.bucket, path: path.path, expectedSha256: expected.sha256, expectedBytes: size.bytes } };
  }
  if (mode === "verify") {
    const local = parseExpectedSha256(args.local_sha256);
    if (!local.ok) return local;
    if (!local.sha256) return { ok: false, error: "local_sha256 must be 64 lowercase hex characters" };
    const size = parseByteCount(args.local_bytes, "local_bytes");
    if (!size.ok) return size;
    return { ok: true, request: { mode: "verify", bucket: bucket.bucket, path: path.path, localSha256: local.sha256, localBytes: size.bytes } };
  }
  const upsert = resolveUpsert(args.upsert);
  if (mode === "tus") {
    const length = args.upload_length;
    if (typeof length !== "number" || !Number.isInteger(length) || length <= 0 || length > 4 * 1024 * 1024 * 1024) {
      return { ok: false, error: "upload_length must be a positive integer up to 4 GB" };
    }
    const contentType = resolveContentType(args.content_type);
    if (!contentType.ok) return contentType;
    const expected = parseExpectedSha256(args.expected_sha256);
    if (!expected.ok) return expected;
    // finalize cannot read a large object back to hash it. Above the read-back limit the hash has to travel with the upload.
    if (length > FINALIZE_MAX_BYTES && !expected.sha256) {
      return { ok: false, error: `a file over ${FINALIZE_MAX_BYTES} bytes needs expected_sha256 (hash it locally): finalize cannot read it back to hash it` };
    }
    return { ok: true, request: { mode: "tus", bucket: bucket.bucket, path: path.path, upsert, contentType: contentType.contentType, uploadLength: length, expectedSha256: expected.sha256 } };
  }
  if (mode === "signed_url") return { ok: true, request: { mode: "signed_url", bucket: bucket.bucket, path: path.path, upsert } };
  const contentType = resolveContentType(args.content_type);
  if (!contentType.ok) return contentType;
  const bytes = decodeUploadBase64(args.data_base64);
  if (!bytes.ok) return bytes;
  return { ok: true, request: { mode: "base64", bucket: bucket.bucket, path: path.path, upsert, bytes: bytes.bytes, contentType: contentType.contentType } };
}

export function signedUploadResult(bucket: string, path: string, signed: { signedUrl?: unknown; token?: unknown }) {
  if (typeof signed.signedUrl !== "string" || signed.signedUrl.length === 0) throw new Error("signed upload url missing");
  if (typeof signed.token !== "string" || signed.token.length === 0) throw new Error("signed upload token missing");
  return { bucket, path, signed_url: signed.signedUrl, token: signed.token, expires_in: SIGNED_UPLOAD_EXPIRES_IN };
}

/**
 * Resumable upload the caller performs. This function does not upload and does not delete.
 *
 * The signed upload token is not a user session, so it goes to the SIGNED route (`/upload/resumable/sign`) in
 * `x-signature`. Sent as a bearer to `/upload/resumable` it is refused ("new row violates row-level security
 * policy", 9 Dec 2026, four takes of 490 to 784 MB). With `sha256`, the plan's metadata carries it as the object's
 * own metadata, which is what lets `finalize` answer without reading the object back (proved the same day on a
 * 70 kB probe: sha256_source "metadata").
 */
export function tusUploadPlan(input: {
  supabaseUrl: string;
  bucket: string;
  path: string;
  token: string;
  contentType: string;
  uploadLength: number;
  upsert: boolean;
  sha256?: string | null;
}) {
  const base = input.supabaseUrl.replace(/\/$/, "");
  const metadata: Record<string, string> = {
    bucketName: input.bucket,
    objectName: input.path,
    contentType: input.contentType,
    cacheControl: "3600",
  };
  if (input.sha256) metadata.metadata = JSON.stringify({ sha256: input.sha256 });
  return {
    protocol: "tus-1.0.0",
    endpoint: `${base}/storage/v1/upload/resumable/sign`,
    method: "POST",
    chunk_bytes: TUS_CHUNK_BYTES,
    upload_length: input.uploadLength,
    headers: {
      "tus-resumable": "1.0.0",
      "upload-length": String(input.uploadLength),
      "x-upsert": String(input.upsert),
      "x-signature": input.token,
    },
    metadata,
    steps: [
      "POST endpoint with headers and upload-metadata: each metadata pair as `key base64(value)`, joined by commas. 201 answers a Location.",
      "PATCH Location per chunk with x-signature, tus-resumable, upload-offset and content-type application/offset+octet-stream. 204 answers the new Upload-Offset.",
      "After a failed PATCH, HEAD Location with x-signature and tus-resumable for Upload-Offset, and resume from it.",
      "The token stops working after expires_in seconds. Finish inside that time.",
      "Then mode finalize with the same expected_sha256 and expected_bytes = upload_length. The server compares the stored size; it does not rehash a hash that came with the upload.",
    ],
    expires_in: SIGNED_UPLOAD_EXPIRES_IN,
  };
}

/** Size of a stored object from its info, or null. finalize reads this before it decides to download. */
export function storedObjectSize(info: unknown): number | null {
  const root = asRecord(info);
  const meta = asRecord(root?.metadata);
  const raw = root?.size ?? meta?.size;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && /^\d+$/.test(raw)) return Number(raw);
  return null;
}

/**
 * The caller may delete its own local scratch only when clear_scratch is true.
 * This result never deletes a remote object and never deletes the local file.
 */
export function scratchClearance(
  localSha256: string,
  remoteSha256: string | null,
  sizes?: { localBytes: number | null; remoteBytes: number | null },
): {
  match: boolean;
  clear_scratch: boolean;
  deleted: false;
  reason: string | null;
} {
  const hashMatch = remoteSha256 !== null && localSha256 === remoteSha256 && /^[0-9a-f]{64}$/.test(localSha256);
  // The stored hash may be the uploader's own claim (signed_url, tus). The stored size is the server's. When the
  // caller names the local size, a different stored size refuses the clearance even though the hashes agree.
  const sizeGiven = sizes !== undefined && sizes.localBytes !== null;
  const sizeMatch = !sizeGiven || (sizes!.remoteBytes !== null && sizes!.remoteBytes === sizes!.localBytes);
  const match = hashMatch && sizeMatch;
  return {
    match,
    clear_scratch: match,
    deleted: false,
    reason: match ? null : !remoteSha256 ? "remote sha256 is missing" : !hashMatch ? "sha256 does not match" : "stored size does not match local_bytes",
  };
}

export function storedObjectResult(bucket: string, path: string, sizeBytes: number, sha256: string) {
  return { bucket, path, size_bytes: sizeBytes, sha256 };
}

export function uploadAuditArgs(input: { credentialId: string; bucket: string; path: string; bytes: number | null; sha256: string | null; mode: AuditMode }): UploadAuditArgs {
  return {
    p_credential_id: input.credentialId,
    p_bucket: input.bucket,
    p_path: input.path,
    p_bytes: input.bytes,
    p_sha256: input.sha256,
    p_mode: input.mode,
  };
}

const SHA256_RE = /^[0-9a-f]{64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ASSET_TYPES = ["reference_image", "reference_video", "audio", "lyrics_doc", "generated_still", "generated_clip", "edited_clip", "premiere_export", "ae_asset", "lut", "overlay", "sfx", "thumbnail", "social_cutdown", "other"] as const;
export const SOURCE_TOOLS = ["runway", "veo", "gemini", "grok", "higgsfield", "pika", "fal", "openai", "firefly", "frame_io", "manual", "other"] as const;
export const APPROVAL_STATUSES = ["pending", "approved", "rejected", "archived"] as const;
export const FOOTAGE_ROLES = ["performance", "b_roll", "reference"] as const;
export const ASSIGNMENT_ROLES = ["performance", "b_roll", "generated_image", "generated_clip", "reference"] as const;

function parseByteCount(raw: unknown, name: string): { ok: true; bytes: number | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, bytes: null };
  // A client holding an older tool list does not know this field is an integer and sends its digits as text.
  const value = typeof raw === "string" && /^[1-9]\d{0,15}$/.test(raw) ? Number(raw) : raw;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) return { ok: false, error: `${name} must be a positive integer` };
  return { ok: true, bytes: value };
}

export function parseExpectedSha256(raw: unknown): { ok: true; sha256: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === "") return { ok: true, sha256: null };
  if (typeof raw !== "string" || !SHA256_RE.test(raw)) return { ok: false, error: "expected_sha256 must be 64 lowercase hex characters" };
  return { ok: true, sha256: raw };
}

/** Header value the storage API stores as the object's user metadata. ASCII only. */
export function storageMetadataHeader(sha256: string): string {
  return btoa(JSON.stringify({ sha256 }));
}

export type FinalizePlan =
  | { action: "skip"; sha256: string; sizeBytes: number }
  | { action: "download" }
  | { action: "reject"; error: string };

function asRecord(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/**
 * Decide what finalize does from the object's info alone, before any byte is read.
 *
 * Skip the download only when the caller named the hash and object metadata already carries that hash plus a size.
 * That stored hash came with the upload (base64 writes it on the server; signed_url and tus carry the uploader's own),
 * so a skip is "the uploader's hash agrees", not a server rehash. expected_bytes is compared with the stored size,
 * which Storage measured itself. A stored hash that differs is a reject.
 *
 * Otherwise the bytes are read back, and only when the size is known and within maxReadBytes: a 490 MB take ran the
 * function out of time (9 Dec 2026). An unknown size is a reject too, so the read-back never starts blind.
 */
export function planFinalizeRead(input: { expectedSha256: string | null; expectedBytes?: number | null; info: unknown; maxReadBytes?: number }): FinalizePlan {
  const limit = input.maxReadBytes ?? FINALIZE_MAX_BYTES;
  const meta = asRecord(asRecord(input.info)?.metadata);
  const storedRaw = meta?.sha256;
  const stored = typeof storedRaw === "string" && SHA256_RE.test(storedRaw) ? storedRaw : null;
  const size = storedObjectSize(input.info);
  if (size === null || size <= 0) return { action: "reject", error: "object not found, or Storage did not report its size" };
  if (input.expectedBytes != null && size !== input.expectedBytes) {
    return { action: "reject", error: `stored object is ${size} bytes; expected_bytes is ${input.expectedBytes}` };
  }
  if (input.expectedSha256) {
    if (stored && stored !== input.expectedSha256) return { action: "reject", error: "stored sha256 does not match expected_sha256" };
    if (stored === input.expectedSha256) return { action: "skip", sha256: stored, sizeBytes: size };
  }
  if (size > limit) {
    return {
      action: "reject",
      error: stored
        ? `object is ${size} bytes and carries a stored sha256; pass expected_sha256 (the hash of your local file) and finalize compares the two without reading the object back`
        : `object is ${size} bytes and has no stored sha256; finalize does not read back more than ${limit} bytes. Upload it again with mode tus and expected_sha256 so the hash is stored with the object`,
    };
  }
  return { action: "download" };
}

export function parseDeleteObject(userId: string, args: Record<string, unknown>): { ok: true; bucket: UploadBucket; path: string } | { ok: false; error: string } {
  const bucket = resolveUploadBucket(args.bucket);
  if (!bucket.ok) return bucket;
  const path = resolveOwnerStoragePath(userId, args.path);
  if (!path.ok) return path;
  return { ok: true, bucket: bucket.bucket, path: path.path };
}

export type FileAssetArgs = {
  p_project_id: string;
  p_shot_id: string;
  p_variation_id: string;
  p_asset_type: string;
  p_file_url: string;
  p_source_tool: string;
  p_approval_status: string;
  p_footage_role: string;
  p_parent_asset_id: string | null;
  p_version_number: number;
  p_metadata_json: Record<string, unknown>;
  p_notes: string | null;
  p_role: string;
  p_source_in_seconds: number | null;
  p_source_out_seconds: number | null;
  p_sort_order: number | null;
  p_slip_seconds: number;
  p_assignment_notes: string | null;
};

function oneOf(raw: unknown, allowed: readonly string[], name: string): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw === "string" && allowed.includes(raw)) return { ok: true, value: raw };
  return { ok: false, error: `${name} must be one of ${allowed.join(", ")}` };
}

function uuidField(raw: unknown, name: string, required: boolean): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === "") return required ? { ok: false, error: `${name} is required` } : { ok: true, value: null };
  if (typeof raw !== "string" || !UUID_RE.test(raw)) return { ok: false, error: `${name} must be a uuid` };
  return { ok: true, value: raw };
}

function optionalNumber(raw: unknown, name: string, bounds: { min: number; max: number }): { ok: true; value: number | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < bounds.min || raw > bounds.max) {
    return { ok: false, error: `${name} must be a number from ${bounds.min} to ${bounds.max}` };
  }
  return { ok: true, value: raw };
}

function optionalText(raw: unknown, name: string): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === "") return { ok: true, value: null };
  if (typeof raw !== "string" || raw.length > 4000) return { ok: false, error: `${name} must be a string of at most 4000 characters` };
  return { ok: true, value: raw };
}

const PROJECT_ASSET_INSERT_DROP = ["shot_spec_id", "shotSpecId", "shot_spec_hash", "shotSpecHash", "preflight_id", "preflightId", "shot_spec_preflight_id", "spec_preflight_missing"] as const;

/** project_assets stores the spec on metadata_json. These keys are not columns. */
export function prepareProjectAssetInsert(row: Record<string, unknown>): Record<string, unknown> {
  const next = { ...row };
  if (next.asset_type === "generated_image") next.asset_type = "generated_still";
  for (const key of PROJECT_ASSET_INSERT_DROP) delete next[key];
  return next;
}

/** edit_markers.user_id must equal auth.uid(). An omitted owner id fails the policy. */
export function fillEditMarkerOwner(row: Record<string, unknown>, userId: string): Record<string, unknown> {
  if (typeof row.user_id === "string" && row.user_id.trim()) return row;
  return { ...row, user_id: userId };
}

/** Arguments for file_mcp_asset. The database function runs as the caller, so row level security still applies. */
export function parseFileAsset(userId: string, args: Record<string, unknown>): { ok: true; args: FileAssetArgs } | { ok: false; error: string } {
  const projectId = uuidField(args.project_id, "project_id", true);
  if (!projectId.ok) return projectId;
  const shotId = uuidField(args.shot_id, "shot_id", true);
  if (!shotId.ok) return shotId;
  const variationId = uuidField(args.variation_id, "variation_id", true);
  if (!variationId.ok) return variationId;
  // generated_image is an assignment role. The asset enum stores a still as generated_still.
  const rawType = args.asset_type === "generated_image" ? "generated_still" : args.asset_type;
  const assetType = oneOf(rawType, ASSET_TYPES, "asset_type");
  if (!assetType.ok) return assetType;
  const fileUrl = resolveOwnerStoragePath(userId, args.file_url);
  if (!fileUrl.ok) return fileUrl;
  const sourceTool = oneOf(args.source_tool, SOURCE_TOOLS, "source_tool");
  if (!sourceTool.ok) return sourceTool;
  const approval = oneOf(args.approval_status === undefined ? "pending" : args.approval_status, APPROVAL_STATUSES, "approval_status");
  if (!approval.ok) return approval;
  const footage = oneOf(args.footage_role, FOOTAGE_ROLES, "footage_role");
  if (!footage.ok) return footage;
  const parent = uuidField(args.parent_asset_id, "parent_asset_id", false);
  if (!parent.ok) return parent;
  const versionRaw = args.version_number === undefined ? 1 : args.version_number;
  if (typeof versionRaw !== "number" || !Number.isInteger(versionRaw) || versionRaw < 1 || versionRaw > 1000) {
    return { ok: false, error: "version_number must be an integer from 1 to 1000" };
  }
  const metadata = args.metadata_json === undefined ? {} : args.metadata_json;
  if (!asRecord(metadata)) return { ok: false, error: "metadata_json must be an object" };
  const notes = optionalText(args.notes, "notes");
  if (!notes.ok) return notes;
  const role = oneOf(args.role, ASSIGNMENT_ROLES, "role");
  if (!role.ok) return role;
  const sourceIn = optionalNumber(args.source_in_seconds, "source_in_seconds", { min: 0, max: 86400 });
  if (!sourceIn.ok) return sourceIn;
  const sourceOut = optionalNumber(args.source_out_seconds, "source_out_seconds", { min: 0, max: 86400 });
  if (!sourceOut.ok) return sourceOut;
  if (sourceIn.value !== null && sourceOut.value !== null && sourceOut.value < sourceIn.value) {
    return { ok: false, error: "source_out_seconds must be greater than or equal to source_in_seconds" };
  }
  const sort = optionalNumber(args.sort_order, "sort_order", { min: 0, max: 100000 });
  if (!sort.ok) return sort;
  if (sort.value !== null && !Number.isInteger(sort.value)) return { ok: false, error: "sort_order must be an integer" };
  const slip = optionalNumber(args.slip_seconds === undefined || args.slip_seconds === null ? 0 : args.slip_seconds, "slip_seconds", { min: -30, max: 30 });
  if (!slip.ok || slip.value === null) return { ok: false, error: "slip_seconds must be a number from -30 to 30" };
  const assignmentNotes = optionalText(args.assignment_notes, "assignment_notes");
  if (!assignmentNotes.ok) return assignmentNotes;
  return {
    ok: true,
    args: {
      p_project_id: projectId.value as string,
      p_shot_id: shotId.value as string,
      p_variation_id: variationId.value as string,
      p_asset_type: assetType.value,
      p_file_url: fileUrl.path,
      p_source_tool: sourceTool.value,
      p_approval_status: approval.value,
      p_footage_role: footage.value,
      p_parent_asset_id: parent.value,
      p_version_number: versionRaw,
      p_metadata_json: metadata as Record<string, unknown>,
      p_notes: notes.value,
      p_role: role.value,
      p_source_in_seconds: sourceIn.value,
      p_source_out_seconds: sourceOut.value,
      p_sort_order: sort.value,
      p_slip_seconds: slip.value,
      p_assignment_notes: assignmentNotes.value,
    },
  };
}

// ---------------------------------------------------------------------------------------------------- tools

const filtersSchema = {
  type: "array",
  description: "Row filters, ANDed: [{column, op, value}]. op: eq neq gt gte lt lte like ilike is in contains. JSON paths like generated_json->>description are allowed.",
  items: {
    type: "object",
    properties: { column: { type: "string" }, op: { type: "string", enum: [...FILTER_OPS] }, value: {} },
    required: ["column", "op", "value"],
  },
};

export const TOOLS = [
  {
    name: "avt_whoami",
    description:
      "Who this server acts as and which credential is in use. Start here. With browser_session: true it also answers what avt_browser_session answers (for a client whose tool list predates that tool).",
    inputSchema: { type: "object", properties: { browser_session: { type: "boolean" } } },
  },
  {
    name: "avt_browser_session",
    description:
      "A short-lived sign-in for a headless browser that drives the app itself (scripts/agent-browser): the owner's access token, when it expires, the user record and the app's auth storage key. No refresh token — it ends with the hour. Audited in batch_credential_mints as [browser].",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "avt_tables",
    description: "The tables you can read or write, with what each holds.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "avt_select",
    description: "Read rows from a table (the owner's rows only).",
    inputSchema: {
      type: "object",
      properties: {
        table: { type: "string" },
        columns: { type: "string", description: 'PostgREST select list, default "*"' },
        filters: filtersSchema,
        order: { type: "object", properties: { column: { type: "string" }, ascending: { type: "boolean" } } },
        limit: { type: "integer", minimum: 1, maximum: 500, description: "default 50" },
      },
      required: ["table"],
    },
  },
  {
    name: "avt_insert",
    description: "Insert rows (up to 50). Returns the inserted rows.",
    inputSchema: {
      type: "object",
      properties: { table: { type: "string" }, rows: { type: "array", items: { type: "object" }, minItems: 1, maxItems: 50 } },
      required: ["table", "rows"],
    },
  },
  {
    name: "avt_update",
    description: "Update rows named by id (filters must include id eq/in). Returns the updated rows.",
    inputSchema: {
      type: "object",
      properties: { table: { type: "string" }, filters: filtersSchema, values: { type: "object" } },
      required: ["table", "filters", "values"],
    },
  },
  {
    name: "avt_delete",
    description: "Delete rows named by id. Requires confirm: true.",
    inputSchema: {
      type: "object",
      properties: { table: { type: "string" }, filters: filtersSchema, confirm: { type: "boolean" } },
      required: ["table", "filters", "confirm"],
    },
  },
  {
    name: "avt_rpc",
    description: `Call a database function: ${[...RPC_ALLOWED].join(", ")}.`,
    inputSchema: { type: "object", properties: { name: { type: "string" }, args: { type: "object" } }, required: ["name"] },
  },
  {
    name: "avt_functions",
    description:
      "Every AVT edge function this server can call, or one by name: callable or blocked, its notes and request type. name: \"avt_browser_session\" performs that tool instead (for a client whose tool list predates it or drops undeclared arguments).",
    inputSchema: { type: "object", properties: { name: { type: "string" } } },
  },
  {
    name: "avt_call",
    description: "Call an AVT edge function as the owner. Returns the function's own answer (HTTP status + body). Generation is billed to the owner's provider accounts. Before a paid call, avt_model_choice_get. If nothing is confirmed, ask Fendi which model to use for this client and this job and record his words and the time with avt_model_choice_record. Then send that model. No model is the only approved route: Seedance, Veo 3.1 (veo-image-to-video), Wan, Kling, Gemini stills (world-still-proxy), Grok and Genjutsu are all available. A dry run is allowed without a confirmation. world-still-proxy without a model runs Grok, and that paid call is refused unless Grok is the confirmed model.",
    inputSchema: {
      type: "object",
      properties: {
        function: { type: "string" },
        body: { type: "object" },
        method: { type: "string", enum: ["POST", "GET"], description: "default POST" },
      },
      required: ["function"],
    },
  },
  {
    name: "avt_montage",
    description:
      "Shoot a performance shot as a fast-cut montage (the storyboard's Montage button, without a browser): its DRESSED take re-shot in the place of its scene's plate in one Seedance 2.5 call, filed on the shot unselected when done. lines = the scenes, one per line, each optionally timed (\"2.0-2.7 s: …\"); absent = the dialog's prefill. About $2.22 list for 4 s. A shot he is NOT in (b-roll) is shot as a montage too: the scene's place and its people (a cast still, worlds/scene_*), no take, lines required, the lines sharing the shot's own seconds (about $1.85 for the 4 s minimum). Never a shot of his shoes or feet, and never a full-body shot of him (waist up or closer). Untimed lines are cut on the song's beats inside the part of the clip the shot plays (one render per shot; docs/recipes/MONTAGE_MUSIC_VIDEO_WORKFLOW.md). dry_run answers with the exact prompt and request and sends nothing.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        shot_id: { type: "string", description: "shots.id — or give shot_key" },
        shot_key: { type: "string", description: "the shot's spec key, e.g. c042, on the project's active variation (or variation_id)" },
        variation_id: { type: "string" },
        lines: { type: "string" },
        dry_run: { type: "boolean" },
      },
      required: ["project_id"],
    },
  },
  {
    name: "avt_signed_url",
    description: "A temporary URL to look at or download a stored file (bucket + path, e.g. from project_assets).",
    inputSchema: {
      type: "object",
      properties: { bucket: { type: "string" }, path: { type: "string" }, expires_in: { type: "integer", minimum: 60, maximum: 86400 } },
      required: ["bucket", "path"],
    },
  },
  {
    name: "avt_list_files",
    description: "List stored files under a folder of a bucket.",
    inputSchema: {
      type: "object",
      properties: { bucket: { type: "string" }, prefix: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 1000 } },
      required: ["bucket"],
    },
  },
  {
    name: "avt_upload_asset",
    description:
      "Put a file into Storage as the credential's owner. Cost is $0: this never calls a paid provider. mode signed_url returns {bucket, path, signed_url, token, expires_in} from createSignedUploadUrl on the owner's client (row level security, no service role). PUT the bytes to signed_url, then call mode finalize, which reads the object back and returns {bucket, path, size_bytes, sha256, sha256_source}. mode finalize accepts expected_sha256. When object metadata.sha256 equals it and the metadata includes a size, the bytes are not downloaded (sha256_source metadata). Otherwise the object is read back (sha256_source bytes) and a provided expected_sha256 must match. mode tus returns a tus 1.0.0 plan (the signed resumable endpoint, headers, metadata, chunk_bytes, steps) for a file up to 4 GB; pass expected_sha256 (required over 209715200 bytes) so the hash is stored with the object, PATCH the chunks yourself, then finalize with the same hash. sha256_source says where the hash came from: bytes means the server read the object back and hashed it; metadata means the hash stored at upload equals expected_sha256 and the bytes were not rehashed (on signed_url and tus that stored hash is the uploader's own). Pass expected_bytes to have finalize compare the size Storage measured. finalize never reads back an object over 209715200 bytes: it says to pass expected_sha256 when a hash is stored, or to upload again with one when none is. mode verify compares local_sha256 to the hash stored with the object, and local_bytes (when given) to the stored size, and returns {match, clear_scratch, deleted: false}. It never deletes. Clear local scratch only when clear_scratch is true. mode base64 takes data_base64, capped at 52428800 decoded bytes, stores sha256 in object metadata, and returns {bucket, path, size_bytes, sha256}; over the cap the error says to use signed_url or tus. path must start with the owner's user id and a slash. Rejects another user's prefix, '..', percent signs, and absolute paths. bucket is project-exports, project-clips, project-references, or project-audio. upsert defaults to false and is honored only when boolean true. Each call writes one mcp_upload_events row (tool avt_upload_asset, credential id, bucket, path, bytes, sha256) through record_mcp_upload. The result includes audit_id. If that function is not deployed yet, the upload still returns, audit_id is null, and audit_error says why. " +
      FILE_ASSET_RECIPE,
    inputSchema: {
      type: "object",
      properties: {
        mode: { type: "string", enum: ["signed_url", "base64", "finalize", "tus", "verify"] },
        bucket: { type: "string", enum: ["project-exports", "project-clips", "project-references", "project-audio"] },
        path: { type: "string", description: "Must start with the owner's user id and a slash. No '..' and no leading slash." },
        upsert: { type: "boolean", description: "default false. Only boolean true overwrites." },
        content_type: { type: "string", description: "base64 mode. Default application/octet-stream." },
        data_base64: { type: "string", description: "base64 mode only. Decoded size must be ≤ 52428800 bytes." },
        expected_sha256: { type: "string", description: "finalize and tus. 64 lowercase hex characters. On tus it is stored with the object. On finalize it skips the download when object metadata already has this hash and a size." },
        upload_length: { type: "integer", description: "tus only. Byte length of the file, up to 4 GB." },
        expected_bytes: { type: "integer", description: "finalize only. Byte length of the local file. The stored size must equal it." },
        local_bytes: { type: "integer", description: "verify only. Byte length of the local scratch file. A different stored size refuses the clearance." },
        local_sha256: { type: "string", description: "verify only. Hash of the local scratch file. The tool compares it to the stored object and deletes nothing." },
        shot_id: { type: "string", description: "Required with the current shot spec when this upload is a clip for a shot." },
        shot_spec_id: { type: "string", description: "Current spec id from avt_shot_spec_get. Required for a project-clips video or a shot upload." },
        shot_spec_hash: { type: "string", description: "Current spec hash. A missing or stale hash returns SHOT_SPEC_REQUIRED." },
        preflight_id: { type: "string", description: "From avt_shot_spec_preflight. A clip upload without one is flagged." },
      },
      required: ["mode", "bucket", "path"],
    },
  },
  {
    name: "avt_file_asset",
    description:
      "File one project_assets row and make it the primary on a shot, in one database transaction, as the owner. Cost is $0. Inserts the asset (user_id is the owner), sets is_primary false on the current primary rows for that shot_id and variation_id, then inserts or upserts the assignment with is_primary true. Old rows stay. Optional source_in_seconds and source_out_seconds. Does not call a provider and does not use the service role. Returns {asset_id, assignment_id, demoted_ids}. " +
      FILE_ASSET_RECIPE,
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        shot_id: { type: "string" },
        variation_id: { type: "string" },
        asset_type: { type: "string" },
        file_url: { type: "string", description: "Storage path, no bucket. Must start with the owner's user id." },
        source_tool: { type: "string" },
        approval_status: { type: "string", description: "default pending" },
        footage_role: { type: "string", enum: ["performance", "b_roll", "reference"] },
        parent_asset_id: { type: "string" },
        version_number: { type: "integer" },
        metadata_json: { type: "object" },
        notes: { type: "string" },
        role: { type: "string", enum: ["performance", "b_roll", "generated_image", "generated_clip", "reference"] },
        source_in_seconds: { type: "number" },
        source_out_seconds: { type: "number" },
        sort_order: { type: "integer", description: "default is one more than the highest sort_order on that shot and variation" },
        slip_seconds: { type: "number", description: "default 0, from -30 to 30" },
        assignment_notes: { type: "string" },
        shot_spec_id: { type: "string", description: "Current spec id from avt_shot_spec_get. Required." },
        shot_spec_hash: { type: "string", description: "Current spec hash. A missing or stale hash returns SHOT_SPEC_REQUIRED." },
        preflight_id: { type: "string", description: "From avt_shot_spec_preflight. Filing without one is flagged." },
      },
      required: ["project_id", "shot_id", "variation_id", "asset_type", "file_url", "source_tool", "footage_role", "role", "shot_spec_id", "shot_spec_hash"],
    },
  },
  {
    name: "avt_delete_object",
    description:
      "Delete one object from Storage as the owner. Cost is $0. Refuses when a project_assets row for that path is tagged locked. path must start with the owner's user id, with the same rejection of '..', percent signs, and other prefixes as avt_upload_asset. bucket is project-exports, project-clips, project-references, or project-audio. No service role. Writes one mcp_upload_events row with mode delete and tool avt_delete_object. Returns {bucket, path, deleted: true, audit_id}.",
    inputSchema: {
      type: "object",
      properties: {
        bucket: { type: "string", enum: ["project-exports", "project-clips", "project-references", "project-audio"] },
        path: { type: "string" },
      },
      required: ["bucket", "path"],
    },
  },
  {
    name: "avt_edit_list",
    description: "List in-app cut sequences for a project. Reads edit_sequences only.",
    inputSchema: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"] },
  },
  {
    name: "avt_edit_get",
    description: "One cut sequence with its clips and markers.",
    inputSchema: { type: "object", properties: { sequence_id: { type: "string" } }, required: ["sequence_id"] },
  },
  {
    name: "avt_edit_save",
    description:
      "Insert or replace a cut sequence, its clips and its markers. Does not write shots, assignments, slip_seconds, or performance_syncs. commit: true also stores a snapshot in edit_sequence_versions.",
    inputSchema: {
      type: "object",
      properties: {
        sequence: { type: "object" },
        commit: { type: "boolean" },
      },
      required: ["sequence"],
    },
  },
  {
    name: "avt_edit_render",
    description:
      "Plan an ffmpeg proxy or final for a sequence from the stored clip and song files. dry_run defaults to true and returns the plan, how many real picture inputs resolved, and any missing media. cost_usd is 0. Nothing is generated and no provider is called. dry_run false only queues an edit_renders row; scripts/edit-render.mjs downloads the files, probes them, and runs ffmpeg.",
    inputSchema: {
      type: "object",
      properties: {
        sequence_id: { type: "string" },
        dry_run: { type: "boolean", description: "default true" },
        kind: { type: "string", enum: ["proxy", "final"] },
        aspect: { type: "string", enum: ["9:16", "1:1", "16:9"] },
        unlock: { type: "boolean", description: "Required when the sequence or a clip is locked. Does not clear the lock." },
      },
      required: ["sequence_id"],
    },
  },
  {
    name: "avt_asset_list",
    description: "List project_assets for this owner, filtered by project_id, shot_id, version_number, or tag (locked, superseded, review, approved). Read only. $0.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        shot_id: { type: "string" },
        version_number: { type: "integer" },
        tag: { type: "string", enum: ["locked", "superseded", "review", "approved"] },
      },
    },
  },
  {
    name: "avt_asset_tag",
    description: "Add or remove one tag on an asset you own. Tags are locked, superseded, review, approved. Does not delete the asset. Writes one mcp_write_events row. $0.",
    inputSchema: {
      type: "object",
      properties: {
        asset_id: { type: "string" },
        tag: { type: "string", enum: ["locked", "superseded", "review", "approved"] },
        op: { type: "string", enum: ["add", "remove"] },
      },
      required: ["asset_id", "tag", "op"],
    },
  },
  {
    name: "avt_asset_supersede",
    description: "Point successor_id at asset_id via parent_asset_id, bump its version_number, and tag asset_id superseded. Demotes. Never deletes. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: { asset_id: { type: "string" }, successor_id: { type: "string" } },
      required: ["asset_id", "successor_id"],
    },
  },
  {
    name: "avt_asset_describe",
    description: "Set first-class media metadata on an asset: fps, sar, width, height, frame_count, duration_seconds, codec, sha256, size_bytes, source_take_asset_id, song_zero_offset_seconds, provenance, shot_id. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: {
        asset_id: { type: "string" },
        fps: { type: "number" },
        sar: { type: "string" },
        width: { type: "integer" },
        height: { type: "integer" },
        frame_count: { type: "integer" },
        duration_seconds: { type: "number" },
        codec: { type: "string" },
        sha256: { type: "string" },
        size_bytes: { type: "integer" },
        source_take_asset_id: { type: "string" },
        song_zero_offset_seconds: { type: "number" },
        provenance: { type: "object" },
        shot_id: { type: "string" },
      },
      required: ["asset_id"],
    },
  },
  {
    name: "avt_asset_attach_license",
    description: "Attach a license to an asset. Pass license_id or a license object (name, source, license_type, terms) which is inserted first. origin element or stock requires a license. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: {
        asset_id: { type: "string" },
        license_id: { type: "string" },
        origin: { type: "string", enum: ["generated", "camera", "element", "stock", "edit"] },
        license: { type: "object" },
      },
      required: ["asset_id"],
    },
  },
  {
    name: "avt_asset_get_license",
    description: "The license row linked to an asset, or null. Read only. $0.",
    inputSchema: { type: "object", properties: { asset_id: { type: "string" } }, required: ["asset_id"] },
  },
  {
    name: "avt_asset_delete_guard",
    description: "Whether an asset can be deleted. locked tags are not deletable. This tool does not delete. $0.",
    inputSchema: { type: "object", properties: { asset_id: { type: "string" } }, required: ["asset_id"] },
  },
  {
    name: "avt_skill_list",
    description: "List production skills you own, with the current version id when one is published. Read only. A skill record does not run the skill. $0.",
    inputSchema: { type: "object", properties: { slug: { type: "string" } } },
  },
  {
    name: "avt_skill_get",
    description: "One skill and its versions, or one version by version_id. Includes instructions, supported tools, dependencies, examples, and changelog. Read only. $0.",
    inputSchema: {
      type: "object",
      properties: { skill_id: { type: "string" }, slug: { type: "string" }, version_id: { type: "string" } },
    },
  },
  {
    name: "avt_skill_draft",
    description: "Create the next draft version of a skill (the skill row is created on first use of the slug). The draft must name the real render or job ids and the asset ids that produced the result, plus method_settings (the method, not per-shot creative numbers). free_settings names the creative keys that stay per shot and are not compared. A version cannot be edited; log another draft and its audit and approval start over. Does not publish. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string" },
        name: { type: "string" },
        summary: { type: "string" },
        instructions: { type: "string" },
        supported_tools: { type: "array", items: { type: "string" } },
        dependencies: { type: "array", items: { type: "object" }, description: "[{name, constraint}] such as blender>=5.2" },
        examples: { type: "array" },
        changelog: { type: "string" },
        preview_asset_id: { type: "string" },
        test_result_asset_id: { type: "string" },
        evidence: {
          type: "object",
          description: "{render_ids?: uuid[], job_ids?: uuid[], asset_ids: uuid[]}. At least one render or job, and at least one asset.",
        },
        method_settings: { type: "object", description: "Flat method settings that must match the recorded jobs. Not per-shot creative numbers." },
        free_settings: { type: "array", items: { type: "string" }, description: "Creative per-shot setting names. Shown beside the jobs and not compared." },
      },
      required: ["slug", "name", "instructions", "supported_tools", "evidence", "method_settings"],
    },
  },
  {
    name: "avt_skill_audit_read",
    description: "The skill draft beside the recorded settings, logs, and assets of its evidence jobs. Use this to compare the draft to the work, not to the author's description. Creative keys in free_settings are marked as not compared. Read only. $0.",
    inputSchema: { type: "object", properties: { version_id: { type: "string" } }, required: ["version_id"] },
  },
  {
    name: "avt_skill_audit_record",
    description: "Record a pass or fail after comparing this exact draft to the recorded jobs. The agent that logged the draft is refused. A pass is refused when method_settings differ from or are missing on those jobs, or when the diff itself lists a difference. summary is plain words for Fendi. Stores matched, differed, missing, and the computed diff. Does not publish. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: {
        version_id: { type: "string" },
        result: { type: "string", enum: ["pass", "fail"] },
        matched: { type: "array", items: { type: "object" }, description: "[{item, detail?}]. Required on a pass." },
        differed: { type: "array", items: { type: "object" }, description: "[{item, draft, recorded}]. Must be empty on a pass." },
        missing: { type: "array", items: { type: "object" }, description: "[{item, detail?}]. Must be empty on a pass." },
        summary: { type: "string", description: "Plain words for Fendi, at least a short sentence." },
      },
      required: ["version_id", "result", "summary"],
    },
  },
  {
    name: "avt_skill_approve",
    description: "Approve one audited skill version. A designated approver agent does this only with fendi_words (his exact instruction) and instructed_at (when he said it). The agent that logged the draft is refused. A designated approver may approve a version they audited. Fendi can approve in the app without this tool. Does not publish. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: {
        version_id: { type: "string" },
        fendi_words: { type: "string" },
        instructed_at: { type: "string", description: "ISO time he gave the instruction." },
      },
      required: ["version_id", "fendi_words", "instructed_at"],
    },
  },
  {
    name: "avt_skill_publish",
    description: "Make a draft the current published version. Refuses unless this exact version has a passing validation, a passing method audit by someone other than the author, and Fendi's approval (or a designated approver quoting him; that approver may be the auditor). Versions published before audits existed stay published. The body stays immutable. $0. Audited.",
    inputSchema: { type: "object", properties: { version_id: { type: "string" } }, required: ["version_id"] },
  },
  {
    name: "avt_skill_pin",
    description: "Pin a skill version on a project so another agent's later draft cannot change this project. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" }, skill_version_id: { type: "string" } },
      required: ["project_id", "skill_version_id"],
    },
  },
  {
    name: "avt_skill_pin_get",
    description: "The skill version pinned on a project, or the skill_version_id pinned on a render job. Read only. $0.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" }, skill_id: { type: "string" }, job_id: { type: "string" } },
    },
  },
  {
    name: "avt_effect_list",
    description: "List effect preset versions you own. Read only. $0.",
    inputSchema: { type: "object", properties: { slug: { type: "string" } } },
  },
  {
    name: "avt_effect_get",
    description: "One effect version: code_ref, params_schema, params_defaults, preview_asset_id, and the skill version it belongs to. Read only. $0.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "avt_effect_sync",
    description: "Copy the repo effect catalog (EFFECTS and RECIPES) into effect_presets for one skill version you own. A slug you already have at version 1 is left as it is. Defaults stay empty. $0. Audited.",
    inputSchema: { type: "object", properties: { skill_version_id: { type: "string" } }, required: ["skill_version_id"] },
  },
  {
    name: "avt_effect_draft",
    description: "Create the next draft version of an effect preset. Does not make it current. params_schema.type must be object. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string" },
        name: { type: "string" },
        code_ref: { type: "string" },
        skill_version_id: { type: "string" },
        params_schema: { type: "object" },
        params_defaults: { type: "object" },
        preview_asset_id: { type: "string" },
        changelog: { type: "string" },
      },
      required: ["slug", "name", "code_ref", "skill_version_id", "params_schema"],
    },
  },
  {
    name: "avt_effect_publish",
    description: "Make an effect draft the current version of its slug. Refuses without a passing validation whose effect_preset_id is that draft. $0. Audited.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "avt_validation_record",
    description: "Record a pass or fail for a skill version (and optional effect) on a named worker: OS, tool versions, input asset ids, and an optional QC JSON asset. Does not publish. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: {
        skill_version_id: { type: "string" },
        effect_preset_id: { type: "string" },
        worker_label: { type: "string" },
        os_name: { type: "string" },
        tool_versions: { type: "object" },
        input_asset_ids: { type: "array", items: { type: "string" } },
        result: { type: "string", enum: ["pass", "fail"] },
        qc_asset_id: { type: "string" },
        notes: { type: "string" },
      },
      required: ["skill_version_id", "worker_label", "os_name", "result"],
    },
  },
  {
    name: "avt_validation_list",
    description: "Validations for one skill version or one effect preset. Read only. $0.",
    inputSchema: {
      type: "object",
      properties: { skill_version_id: { type: "string" }, effect_preset_id: { type: "string" } },
    },
  },
  {
    name: "avt_validation_get",
    description: "One validation row. Read only. $0.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "avt_shot_list_get",
    description: "The current avt.shot_list asset for a project (the newest row that is not tagged superseded). Optional slot fields (in_frame, out_frame, section, story, on_screen, camera, move, source, made_by, built_asset_id) and treatment_asset_id are returned when the document or its metadata has them. Older documents still read. Read only. $0.",
    inputSchema: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"] },
  },
  {
    name: "avt_shot_list_save",
    description: "Validate an avt.shot_list document and store it as a new project_assets version. Optional slot fields are in_frame, out_frame, section, story, on_screen, camera, move, source, made_by, built_asset_id, plus document treatment_asset_id. The row is inserted before vN.json is uploaded. A failed insert leaves no file. An existing vN.json is never overwritten: identical bytes are reused, different bytes go to the next free version. The previous row is tagged superseded. Does not delete. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" }, document: { type: "object" } },
      required: ["project_id", "document"],
    },
  },
  {
    name: "avt_shot_list_apply",
    description: "Upsert one board shot (shots.spec_key) per avt.shot_list slot into a named video variation, so avt_file_asset has a shot to file onto. Creates the variation when the name is new. Archives the previous variation (the active one, or supersede_variation_id) and appends a superseded note. video_variations has no superseded state; archived plus that note is the mark. Does not delete rows, does not upload media, and does not call a provider. make_active defaults to true and points the project at the named variation. fps defaults to 24 and turns frames into the shot window. Omit document to use the project's current shot list. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        variation_name: { type: "string" },
        document: { type: "object" },
        fps: { type: "number" },
        supersede_variation_id: { type: "string" },
        make_active: { type: "boolean" },
      },
      required: ["project_id", "variation_name"],
    },
  },
  {
    name: "avt_beat_grid_get",
    description: "The current avt.beat_grid asset for a project. Read only. $0.",
    inputSchema: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"] },
  },
  {
    name: "avt_beat_grid_save",
    description: "Validate an avt.beat_grid document (BPM, beat and downbeat frames, sections) and store it as a versioned asset. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" }, document: { type: "object" } },
      required: ["project_id", "document"],
    },
  },
  {
    name: "avt_style_profile_get",
    description: "The current avt.style_profile for a project (the newest row that is not tagged superseded). Read only. $0. Does not render.",
    inputSchema: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"] },
  },
  {
    name: "avt_style_profile_save",
    description: "Validate an avt.style_profile (shot rhythm, grade, transitions, FX flags, the matched and approximated lists) and store it as a versioned project asset. The previous profile is tagged superseded, not deleted. $0. Audited. Does not render and does not call a model.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" }, document: { type: "object" } },
      required: ["project_id", "document"],
    },
  },
  {
    name: "avt_style_plan",
    description: "Plan an edit from a style profile, Fendi's clips, and beat times or an avt.beat_grid. Returns an EDL, a .cube LUT, and the local ffmpeg command. Performance speed stays 1. RGB split, glitch, and heavy shake are withheld on a performance take. $0. Does not render, does not write, and does not call a model.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        profile: { type: "object" },
        clips: { type: "array", items: { type: "object" } },
        beats: { type: "array", items: { type: "number" } },
        beat_grid: { type: "object" },
        fps: { type: "number" },
        width: { type: "number" },
        height: { type: "number" },
        song_asset_id: { type: "string" },
      },
      required: ["project_id", "profile", "clips"],
    },
  },
  {
    name: "avt_style_library_list",
    description: "Effects learned into the style library for a project. Canonical rows only (variants stay linked). Read only. $0. Does not re-analyze.",
    inputSchema: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"] },
  },
  {
    name: "avt_style_library_search",
    description: "Find a learned effect by plain words ('the screen flashes white') or by a time ('the thing at 0:42'). Read only. $0. Does not re-analyze.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" }, query: { type: "string" } },
      required: ["project_id", "query"],
    },
  },
  {
    name: "avt_style_library_get",
    description: "One learned effect, including its recipe tier and, for a generative effect, the existing AVT function it maps to. Read only. $0. Does not call that function.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "avt_style_library_save",
    description: "Store a style profile and its effects in the style library. Near-duplicate recipes are linked as variants, not copied. $0. Audited. Does not render and does not call a model. The tables were applied on 8 Dec 2026.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" }, profile: { type: "object" } },
      required: ["project_id", "profile"],
    },
  },
  {
    name: "avt_style_library_apply",
    description: "Combine a stored cut rhythm with picked effects and plan the edit. Does not re-analyze the source. A generative effect is returned as the existing AVT function to call later, and is not called. $0. Does not render.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        profile: { type: "object" },
        rhythm_profile_id: { type: "string" },
        effects: { type: "array", items: { type: "object" } },
        effect_ids: { type: "array", items: { type: "string" } },
        clips: { type: "array", items: { type: "object" } },
        beats: { type: "array", items: { type: "number" } },
      },
      required: ["project_id"],
    },
  },
  {
    name: "avt_project_rules_get",
    description: "The current avt.project_rules asset for a project. QC reads this. Read only. $0.",
    inputSchema: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"] },
  },
  {
    name: "avt_model_choice_get",
    description: "The models Fendi has confirmed for a project, and for one shot when shot_id is sent. Pass cut_key and section to narrow to one cut. Read only. $0. Also lists the models AVT can call today. That list is not an approval: a paid call is allowed only when its model is one of the confirmed rows. A shot with per-cut choices needs cut_key on the paid call. A backup_model is not approved to run until it has its own record. A hold refuses that cut. If choices is empty, ask Fendi which model to use before any generation. Do not pick one and send it.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        shot_id: { type: "string" },
        cut_key: { type: "string" },
        section: { type: "string" },
      },
      required: ["project_id"],
    },
  },
  {
    name: "avt_model_choice_record",
    description: "Record the model Fendi chose for a project, one shot, or one cut of a shot. An agent can do this only with fendi_words (his exact words) and instructed_at (when he said them). An agent cannot confirm on its own say-so. Fendi confirms in the app without this tool. model is the id the paid call will send (veo-3.1-generate-001, veo-3.1-fast-generate-001, gemini-nano-banana-2.1, seedance-2.5-reference, …). job_kind is still or motion, or omit it to cover every call that uses this model. section, cut_key, cut_version and backup_model are optional. status is active or hold; hold refuses a paid call for that cut. A backup is not approved to run until it is recorded as its own row. supersede true retires the other current choice for the same project, shot, cut_key and job_kind. Does not generate. $0. Audited by the row itself.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        shot_id: { type: "string" },
        model: { type: "string" },
        job_kind: { type: "string" },
        fendi_words: { type: "string" },
        instructed_at: { type: "string", description: "ISO time he named the model." },
        supersede: { type: "boolean" },
        section: { type: "string" },
        cut_key: { type: "string" },
        cut_version: { type: "string" },
        backup_model: { type: "string" },
        status: { type: "string", description: "active or hold. Omit for active." },
      },
      required: ["project_id", "model", "fendi_words", "instructed_at"],
    },
  },
  {
    name: "avt_project_rules_save",
    description: "Validate an avt.project_rules document. face is real_pixels_only. mouth is no_alteration (the first wording) or failed_lip_sync_tool_out (the owner, 10 Dec 2026: only the lip-sync tool that failed is out). likeness is no_generated_likeness or his_sources_judged_by_him. standing_rules is an optional list of rules in the owner's own words, shown on the Approved methods page: each has id (lower-case words joined by hyphens), title, rule, out (what is not used), in_use (what is), his_words (exact), said_on (YYYY-MM-DD) and an optional page (a .md path under docs/). A broken standing rule fails the save. Send the whole document: a save replaces it, and one that leaves standing_rules out while the project holds some is refused (send [] to clear them on purpose). Preview must be 1080x1920 SAR 1:1. Stored as a versioned asset. $0. Audited.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" }, document: { type: "object" } },
      required: ["project_id", "document"],
    },
  },
  {
    name: "avt_edit_lock",
    description: "Read or set the lock on an edit_sequences row and its clips. Clearing a lock requires unlock: true. A locked sequence or clip refuses re-render until that flag is passed. Does not render. $0. A write is audited; a read is not.",
    inputSchema: {
      type: "object",
      properties: {
        sequence_id: { type: "string" },
        locked: { type: "boolean" },
        clips: { type: "array", items: { type: "object" } },
        unlock: { type: "boolean" },
      },
      required: ["sequence_id"],
    },
  },
  ...CRANE_TOOLS,
  ...TAKE_SYNC_TOOLS,
  ...TAKE_MATTE_TOOLS,
  ...CLIP_RETIME_TOOLS,
  ...HEADLESS_RENDER_TOOLS,
  ...PAIRING_TOOLS,
  ...SUBJECT_3D_TOOLS,
  ...BUILT_SET_TOOLS,
  ...SHOT_GUIDE_TOOLS,
  ...MASK_IN_TOOLS,
  ...SHOT_SPEC_TOOLS,
  ...CAMERA_MOVE_TOOLS,
  ...ALTER_TOOLS,
  ...JOB_TOOL_DEFS,
] as const;

export type ToolName = (typeof TOOLS)[number]["name"];
export const TOOL_NAMES = new Set<string>(TOOLS.map((t) => t.name));
