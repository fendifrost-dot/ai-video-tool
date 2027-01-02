// AVT edge function — avt-mcp (AVT as an MCP server for Claude, ChatGPT and Grok)
//
// An outside AI connects here (MCP over streamable HTTP, JSON responses) with a MACHINE CREDENTIAL the owner created
// in AVT Settings → Machine credentials (batch_credentials). This function exchanges it for an ORDINARY user session
// through batch-token-proxy (rate limit + audit there) and then does everything as that user: table reads and writes
// through PostgREST (row-level security holds), files through Storage, generation through AVT's own edge functions.
// Nothing downstream learns this function exists. The session leaves it in exactly one way: avt_browser_session
// hands the ACCESS token (never the refresh token) to a headless browser that presses the app — see browserSession.
//
// Money: no budgets or caps here, by the owner's decision (8 Oct 2026) — spend is controlled on the provider
// accounts themselves. Every call is still the owner's own session, audited by batch_credential_mints.
//
// avt_upload_asset puts bytes into Storage as that same owner (signed upload URL, or base64 up to 50 MB).
// avt_file_asset files a project_assets row and swaps the shot primary in one transaction (file_mcp_asset).
// avt_delete_object removes one object under the owner's prefix. None of these call a paid provider.
// One row per upload or delete is written by record_mcp_upload into mcp_upload_events.
// No service role: storage RLS already lets the owner insert and delete under their own user-id prefix.
//
// The credential may arrive as x-batch-secret, an Authorization bearer, the last path segment
// (/functions/v1/avt-mcp/<secret>) for clients that only take a URL, or ?key=.
//
// verify_jwt = false in config.toml: callers hold a machine credential, not a Supabase JWT.
// Required secrets: SUPABASE_URL, SUPABASE_ANON_KEY.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { FUNCTION_DOCS, KNOWN_TABLES } from "./catalog.generated.ts";
import { editGet, editList, editRender, editSave } from "./editTools.ts";
import { JOB_TOOL_NAMES } from "./jobContract.ts";
import { runJobTool } from "./jobHandlers.ts";
import { CRANE_TOOL_NAMES, runCraneTool } from "./craneHandlers.ts";
import { TAKE_SYNC_TOOL_NAMES, runTakeSyncTool } from "./takeSyncHandlers.ts";
import { TAKE_MATTE_TOOL_NAMES, runTakeMatteTool } from "./takeMatteHandlers.ts";
import { CLIP_RETIME_TOOL_NAMES, runClipRetimeTool } from "./clipRetimeHandlers.ts";
import { HEADLESS_RENDER_TOOL_NAMES, runHeadlessRenderTool } from "./headlessRenderHandlers.ts";
import { PAIRING_TOOL_NAMES, runPairingTool } from "./pairingHandlers.ts";
import { ensureL4WorkerReady } from "./l4WakeHandlers.ts";
import { headlessScopeRefusal } from "../_shared/machinePairing.ts";
import { SUBJECT_3D_TOOL_NAMES, runSubject3dTool } from "./subject3dHandlers.ts";
import { BUILT_SET_TOOL_NAMES, runBuiltSetTool } from "./builtSetHandlers.ts";
import { SHOT_GUIDE_TOOL_NAMES, runShotGuideTool } from "./shotGuideHandlers.ts";
import { MASK_IN_TOOL_NAMES, runMaskInTool } from "./maskInHandlers.ts";
import { MODEL_CHOICE_TOOL_NAMES, runModelChoiceTool } from "./modelChoiceHandlers.ts";
import { SHOT_SPEC_TOOL_NAMES, runShotSpecTool } from "./shotSpecHandlers.ts";
import { blockWithoutCurrentSpec, clipImportNeedsGate, decideImportGate, preflightIdFrom, specGateCallFromBody } from "../_shared/shotSpecGate.ts";
import { deleteGuardStatus } from "./storeContract.ts";
import { lockedPathBlock, runStoreTool, STORE_TOOL_NAMES } from "./storeHandlers.ts";
import { CAMERA_MOVE_TOOL_NAMES } from "../_shared/cameraMoves/toolDefs.ts";
import { runCameraMoveTool } from "../_shared/cameraMoves/tools.ts";
import { ALTER_TOOL_NAMES } from "../_shared/alter/toolDefs.ts";
import { refusalForCall } from "../_shared/skillGateLoad.ts";
import { runAlterTool } from "../_shared/alter/tools.ts";
import { planStyleFromToolArgs } from "../_shared/styleLearn.ts";
import type { EditSequence, RenderAspect, RenderKind } from "../_shared/editModel.ts";
import {
  RPC,
  RPC_ALLOWED,
  TABLE_NOTES,
  TOOLS,
  TOOL_NAMES,
  FINALIZE_MAX_BYTES,
  credentialFrom,
  methodNeedsCredential,
  functionPolicy,
  initializeResult,
  isRpcRequest,
  namesRowsById,
  parseDeleteObject,
  fillEditMarkerOwner,
  parseFileAsset,
  prepareProjectAssetInsert,
  parseFilters,
  parseUploadRequest,
  planFinalizeRead,
  rpcError,
  rpcResult,
  sha256HexBytes,
  scratchClearance,
  signedUploadResult,
  storageMetadataHeader,
  storedObjectResult,
  storedObjectSize,
  tusUploadPlan,
  tableAccess,
  toolText,
  uploadAuditArgs,
  validColumn,
  validSelect,
  type Filter,
  type RpcRequest,
  type RpcResponse,
} from "./contract.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-batch-secret, mcp-session-id, mcp-protocol-version",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Cache-Control": "no-store",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

type Session = { accessToken: string; refreshToken: string; expiresAt: number; userId: string; credentialId: string };
// First-level cache only: one isolate serves several requests, and a valid token here saves even the proxy
// round trip. It is NOT the fix for minting — it cannot be. A Supabase isolate is recycled constantly, so a
// conversation lands on a cold one with an empty Map on most calls, which is what produced the mint storm
// ("120 mints per 3600s per credential", 9 Oct 2026). The session that survives an isolate lives in
// batch_credential_sessions, and batch-token-proxy is the one thing that reuses, refreshes and mints it.
const sessions = new Map<string, Session>();

async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

class ToolError extends Error {}

type Ctx = {
  url: string;
  anonKey: string;
  secret: string;
  session: Session;
  // deno-lint-ignore no-explicit-any
  user: any;
};

async function sessionFor(secret: string, url: string, anonKey: string): Promise<Session> {
  const key = await sha256Hex(secret);
  const now = Date.now() / 1000;
  const cached = sessions.get(key);
  if (cached && cached.expiresAt - now > 60) return cached;
  // Deliberately NOT refreshing here. Supabase rotates the refresh token, so a refresh from this isolate would
  // invalidate the one stored in batch_credential_sessions and force the proxy to mint on the next cold start —
  // two places renewing one session, each breaking the other. Asking the proxy instead costs one local call and
  // keeps the session's lifecycle in exactly one place; it answers `reused`, `refreshed` or `minted`.
  sessions.delete(key);
  const res = await fetch(`${url}/functions/v1/batch-token-proxy`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: anonKey, Authorization: `Bearer ${anonKey}`, "x-batch-secret": secret },
    body: JSON.stringify({ action: "session" }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.accessToken) {
    const detail = body?.detail ?? body?.error ?? `HTTP ${res.status}`;
    throw new AuthError(res.status === 429 ? 429 : 401, `credential refused: ${detail}`);
  }
  const s: Session = { accessToken: body.accessToken, refreshToken: body.refreshToken, expiresAt: body.expiresAt ?? now + 3000, userId: body.userId, credentialId: body.credentialId };
  sessions.set(key, s);
  return s;
}

class AuthError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ------------------------------------------------------------------------------------------------------ tools

/**
 * A sign-in for a headless browser that drives the app (scripts/agent-browser/avt-press.mjs): the parts of the
 * storyboard that only run in a browser (the composite lane's WebCodecs render, the dialogs) become pressable by the
 * AI without a person at the keyboard.
 *
 * What leaves here is the owner's ACCESS token only — the same session this server already acts with — never the
 * refresh token: a browser holding the refresh token would rotate it and race batch-token-proxy for the one stored
 * session, and without it the sign-in simply ends when the token expires (an hour at most). The proxy audits the
 * hand-out as `[browser]` in batch_credential_mints. The owner is the credential's, as everywhere: nothing in the
 * request names a user.
 */
async function browserSession(ctx: Ctx) {
  const res = await fetch(`${ctx.url}/functions/v1/batch-token-proxy`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ctx.anonKey, Authorization: `Bearer ${ctx.anonKey}`, "x-batch-secret": ctx.secret },
    body: JSON.stringify({ action: "session", purpose: "browser" }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.accessToken) throw new ToolError(`no browser session: ${body?.detail ?? body?.error ?? `HTTP ${res.status}`}`);
  const { data: who } = await ctx.user.auth.getUser(body.accessToken);
  if (!who?.user || who.user.id !== ctx.session.userId) throw new ToolError("the session does not belong to this credential's owner");
  const expiresAt = typeof body.expiresAt === "number" && Number.isFinite(body.expiresAt) ? body.expiresAt : null;
  if (!expiresAt) throw new ToolError("the session came back without an expiry");
  const ref = new URL(ctx.url).hostname.split(".")[0];
  // only what supabase-js needs to boot the app signed in — the rest of the record would sit in the AI vendor's
  // transcript for nothing
  const u = who.user;
  return {
    access_token: body.accessToken,
    token_type: "bearer",
    expires_at: expiresAt,
    expires_in: Math.max(0, Math.floor(expiresAt - Date.now() / 1000)),
    user: { id: u.id, aud: u.aud, role: u.role, email: u.email ?? null, is_anonymous: u.is_anonymous ?? false },
    supabase_url: ctx.url,
    storage_key: `sb-${ref}-auth-token`,
    source: body.source ?? null,
    note: "access token only: the sign-in ends when it expires; no refresh token is issued",
  };
}

function arg<T>(args: Record<string, unknown>, k: string): T {
  return args[k] as T;
}

function tableOrThrow(table: unknown, need: "read" | "write"): string {
  if (typeof table !== "string") throw new ToolError("table is required");
  const access = tableAccess(table, KNOWN_TABLES);
  if (!access) throw new ToolError(`no table "${table}" here — avt_tables lists them`);
  if (need === "write" && access !== "write") throw new ToolError(`"${table}" is read-only through this server`);
  return table;
}

function filtersOrThrow(raw: unknown): Filter[] {
  const p = parseFilters(raw);
  if (!p.ok) throw new ToolError(p.error);
  return p.filters;
}

// deno-lint-ignore no-explicit-any
function applyFilters(q: any, filters: Filter[]) {
  for (const f of filters) {
    if (f.op === "in") q = q.in(f.column, f.value as unknown[]);
    else if (f.op === "contains") q = q.contains(f.column, f.value);
    else if (f.op === "is") q = q.is(f.column, f.value);
    else q = q.filter(f.column, f.op, f.value);
  }
  return q;
}

function dbResult({ data, error }: { data: unknown; error: { message: string } | null }) {
  if (error) throw new ToolError(error.message);
  return data;
}

async function bytesOfDownload(data: unknown): Promise<Uint8Array> {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (data && typeof (data as Blob).arrayBuffer === "function") return new Uint8Array(await (data as Blob).arrayBuffer());
  throw new ToolError("stored object could not be read");
}

function ownerStorageHeaders(ctx: Ctx, extra: Record<string, string> = {}): Record<string, string> {
  return { apikey: ctx.anonKey, Authorization: `Bearer ${ctx.session.accessToken}`, ...extra };
}

async function readObjectInfo(ctx: Ctx, bucket: string, path: string): Promise<unknown | null> {
  const storage = ctx.user.storage.from(bucket);
  if (typeof storage.info === "function") {
    const { data, error } = await storage.info(path);
    if (!error && data) return data;
  }
  const res = await fetch(`${ctx.url}/storage/v1/object/info/${bucket}/${path}`, { headers: ownerStorageHeaders(ctx) });
  if (!res.ok) return null;
  return await res.json().catch(() => null);
}

async function uploadOwnedBytes(ctx: Ctx, bucket: string, path: string, bytes: Uint8Array, contentType: string, upsert: boolean, sha256: string) {
  const res = await fetch(`${ctx.url}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: ownerStorageHeaders(ctx, {
      "content-type": contentType,
      "cache-control": "max-age=3600",
      "x-upsert": String(upsert),
      "x-metadata": storageMetadataHeader(sha256),
    }),
    body: bytes as Uint8Array<ArrayBuffer>,
  });
  if (res.ok) return;
  const text = await res.text();
  let detail = text.slice(0, 500);
  try {
    const parsed = JSON.parse(text) as { message?: string; error?: string };
    detail = parsed.message ?? parsed.error ?? detail;
  } catch {
    /* the body was not JSON */
  }
  throw new ToolError(detail || `upload failed (${res.status})`);
}

async function writeUploadAudit(
  ctx: Ctx,
  input: { mode: "signed_url" | "base64" | "finalize" | "delete" | "tus" | "verify"; bucket: string; path: string; bytes: number | null; sha256: string | null },
): Promise<{ audit_id: string | null; audit_error?: string }> {
  const args = uploadAuditArgs({ credentialId: ctx.session.credentialId, ...input });
  const { data, error } = await ctx.user.rpc("record_mcp_upload", args);
  if (error) {
    console.error("avt-mcp upload_audit_failed", error.message);
    return { audit_id: null, audit_error: error.message };
  }
  if (typeof data !== "string" || data.length === 0) return { audit_id: null, audit_error: "audit row was not written" };
  return { audit_id: data };
}

/**
 * Storage writes run on the owner's client. The insert policy is auth.uid() = the first folder, which is the
 * same prefix parseUploadRequest already enforced, so a service-role upload is not required.
 */
async function requireImportSpec(ctx: Ctx, args: Record<string, unknown>, shotId: string | null) {
  const call = specGateCallFromBody(args, typeof args.project_id === "string" ? args.project_id : null, shotId);
  const blocked = await blockWithoutCurrentSpec(ctx.user, call);
  if (blocked) throw new ToolError(String(blocked.body.errorMessage ?? blocked.body.detail));

  const preflightId = preflightIdFrom(args);
  let preflight: { id: string; spec_hash: string; shot_spec_id: string } | null = null;
  if (preflightId) {
    const { data } = await ctx.user.from("shot_spec_preflights").select("id, spec_hash, shot_spec_id").eq("id", preflightId).maybeSingle();
    preflight = data as { id: string; spec_hash: string; shot_spec_id: string } | null;
  }
  const { data: spec } = call.specId
    ? await ctx.user.from("shot_specs").select("id, spec_hash, spec_revision, stale, shot_id, cut_number").eq("id", call.specId).maybeSingle()
    : { data: null };
  const decided = decideImportGate(call, spec as never, preflight, preflightId);
  if (!decided.ok) throw new ToolError(decided.detail);
  return { flagged: decided.flagged, flag: decided.flag, preflight_id: preflightId, shot_spec_id: call.specId, shot_spec_hash: call.specHash };
}

async function uploadAsset(ctx: Ctx, args: Record<string, unknown>) {
  const parsed = parseUploadRequest(ctx.session.userId, args);
  if (!parsed.ok) throw new ToolError(parsed.error);
  const req = parsed.request;
  let importGate: Awaited<ReturnType<typeof requireImportSpec>> | null = null;
  if (clipImportNeedsGate(req.bucket, args.shot_id, "contentType" in req ? req.contentType : null, req.path)) {
    importGate = await requireImportSpec(ctx, args, typeof args.shot_id === "string" ? args.shot_id : null);
  }
  const finish = <T extends Record<string, unknown>>(value: T) =>
    importGate ? { ...value, spec_preflight_missing: importGate.flagged, spec_flag: importGate.flag, preflight_id: importGate.preflight_id } : value;

  if (req.mode === "signed_url" || req.mode === "tus") {
    const { data, error } = await ctx.user.storage.from(req.bucket).createSignedUploadUrl(req.path, { upsert: req.upsert });
    if (error || !data) throw new ToolError(error?.message ?? "signed upload url was not created");
    let shaped: ReturnType<typeof signedUploadResult>;
    try {
      shaped = signedUploadResult(req.bucket, req.path, data);
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
    const audit = await writeUploadAudit(ctx, { mode: req.mode, bucket: req.bucket, path: req.path, bytes: null, sha256: null });
    if (req.mode === "signed_url") return finish({ ...shaped, ...audit });
    return finish({
      bucket: req.bucket,
      path: req.path,
      expires_in: shaped.expires_in,
      tus: tusUploadPlan({
        supabaseUrl: ctx.url,
        bucket: req.bucket,
        path: req.path,
        token: shaped.token,
        contentType: req.contentType,
        uploadLength: req.uploadLength,
        upsert: req.upsert,
        sha256: req.expectedSha256,
      }),
      ...audit,
    });
  }

  if (req.mode === "base64") {
    const sha256 = await sha256HexBytes(req.bytes);
    await uploadOwnedBytes(ctx, req.bucket, req.path, req.bytes, req.contentType, req.upsert, sha256);
    const audit = await writeUploadAudit(ctx, { mode: "base64", bucket: req.bucket, path: req.path, bytes: req.bytes.byteLength, sha256 });
    return finish({ ...storedObjectResult(req.bucket, req.path, req.bytes.byteLength, sha256), ...audit });
  }

  if (req.mode === "verify") {
    const info = await readObjectInfo(ctx, req.bucket, req.path);
    const meta = info && typeof info === "object" ? (info as { metadata?: { sha256?: unknown }; size?: unknown }).metadata : null;
    const remote = typeof meta?.sha256 === "string" ? meta.sha256 : null;
    const size = storedObjectSize(info);
    const decision = scratchClearance(req.localSha256, remote, { localBytes: req.localBytes, remoteBytes: size });
    const bytes = decision.match && size && size > 0 ? size : null;
    const audit = decision.match
      ? await writeUploadAudit(ctx, { mode: "verify", bucket: req.bucket, path: req.path, bytes, sha256: remote })
      : { audit_id: null as string | null };
    return finish({ bucket: req.bucket, path: req.path, ...decision, sha256: remote, ...audit });
  }

  const info = await readObjectInfo(ctx, req.bucket, req.path);
  // The plan reads the size before any byte: downloading a take to hash it ran the function out of time (9 Dec 2026).
  const plan = planFinalizeRead({ expectedSha256: req.expectedSha256, expectedBytes: req.expectedBytes, info });
  if (plan.action === "reject") throw new ToolError(plan.error);
  if (plan.action === "skip") {
    const audit = await writeUploadAudit(ctx, { mode: "finalize", bucket: req.bucket, path: req.path, bytes: plan.sizeBytes, sha256: plan.sha256 });
    return finish({ ...storedObjectResult(req.bucket, req.path, plan.sizeBytes, plan.sha256), sha256_source: "metadata", bytes_read_back: false, ...audit });
  }

  const { data, error } = await ctx.user.storage.from(req.bucket).download(req.path);
  if (error || !data) throw new ToolError(error?.message ?? "object not found");
  const bytes = await bytesOfDownload(data);
  if (bytes.byteLength === 0) throw new ToolError("stored object is empty");
  if (bytes.byteLength > FINALIZE_MAX_BYTES) {
    throw new ToolError(`object is ${bytes.byteLength} bytes; finalize reads it back to hash it and stops at ${FINALIZE_MAX_BYTES}`);
  }
  const sha256 = await sha256HexBytes(bytes);
  if (req.expectedSha256 && sha256 !== req.expectedSha256) throw new ToolError("downloaded sha256 does not match expected_sha256");
  const audit = await writeUploadAudit(ctx, { mode: "finalize", bucket: req.bucket, path: req.path, bytes: bytes.byteLength, sha256 });
  return finish({ ...storedObjectResult(req.bucket, req.path, bytes.byteLength, sha256), sha256_source: "bytes", bytes_read_back: true, ...audit });
}

async function deleteObject(ctx: Ctx, args: Record<string, unknown>) {
  const parsed = parseDeleteObject(ctx.session.userId, args);
  if (!parsed.ok) throw new ToolError(parsed.error);
  const blocked = await lockedPathBlock({ db: ctx.user, userId: ctx.session.userId, credentialId: ctx.session.credentialId }, parsed.bucket, parsed.path);
  if (blocked) throw new ToolError(blocked);
  const { data, error } = await ctx.user.storage.from(parsed.bucket).remove([parsed.path]);
  if (error) throw new ToolError(error.message);
  if (!Array.isArray(data) || data.length === 0) throw new ToolError("object not found");
  const audit = await writeUploadAudit(ctx, { mode: "delete", bucket: parsed.bucket, path: parsed.path, bytes: null, sha256: null });
  return { bucket: parsed.bucket, path: parsed.path, deleted: true, ...audit };
}

async function fileAsset(ctx: Ctx, args: Record<string, unknown>) {
  const parsed = parseFileAsset(ctx.session.userId, args);
  if (!parsed.ok) throw new ToolError(parsed.error);
  const gate = await requireImportSpec(ctx, args, typeof args.shot_id === "string" ? args.shot_id : null);
  const meta = args.metadata_json && typeof args.metadata_json === "object" ? { ...(args.metadata_json as Record<string, unknown>) } : {};
  meta.shot_spec_id = gate.shot_spec_id;
  meta.shot_spec_hash = gate.shot_spec_hash;
  meta.preflight_id = gate.preflight_id;
  meta.spec_preflight_missing = gate.flagged;
  args = { ...args, metadata_json: meta };
  const reparsed = parseFileAsset(ctx.session.userId, args);
  if (!reparsed.ok) throw new ToolError(reparsed.error);
  const { data, error } = await ctx.user.rpc("file_mcp_asset", reparsed.args);
  if (error) throw new ToolError(error.message);
  if (!data || typeof data !== "object") throw new ToolError("filing returned nothing");
  return { ...(data as Record<string, unknown>), spec_preflight_missing: gate.flagged, spec_flag: gate.flag };
}

async function callFunction(ctx: Ctx, args: Record<string, unknown>) {
  const name = arg<string>(args, "function");
  const body = (arg<Record<string, unknown>>(args, "body") ?? {}) as Record<string, unknown>;
  const method = arg<string>(args, "method") === "GET" ? "GET" : "POST";
  const policy = typeof name === "string" ? functionPolicy(name, FUNCTION_DOCS.map((f) => f.name)) : null;
  if (!policy) throw new ToolError(`no function "${name}" — avt_functions lists them`);
  if (policy.access === "blocked") throw new ToolError(`"${name}" cannot be called from here: ${policy.why}`);
  const refusal = await refusalForCall(ctx.user, ctx.session.userId, name, body);
  if (refusal) throw new ToolError(refusal);
  const GENERATION_FUNCTIONS = new Set([
    "montage-shot", "world-still-proxy", "dress-clip", "veo-image-to-video", "omni-video",
    "grok-broll-proxy", "grok-video-edit-proxy", "runway-video-edit-proxy", "faceswap-proxy",
    "lipsync-shot", "proxy-provider-call", "grok-image-garment-proxy", "grok-image-look-composite",
    "grok-imagine-video", "compose-look-proxy",
  ]);
  if (GENERATION_FUNCTIONS.has(name)) {
    const inner = name === "proxy-provider-call" && body.body && typeof body.body === "object"
      ? { ...(body.body as Record<string, unknown>), shot_spec_id: body.shot_spec_id ?? (body.body as Record<string, unknown>).shot_spec_id, shot_spec_hash: body.shot_spec_hash ?? (body.body as Record<string, unknown>).shot_spec_hash }
      : body;
    const blocked = await blockWithoutCurrentSpec(ctx.user, specGateCallFromBody(inner, null, null));
    if (blocked) throw new ToolError(String(blocked.body.errorMessage));
  }

  const target = new URL(`${ctx.url}/functions/v1/${name}`);
  if (method === "GET") for (const [k, v] of Object.entries(body)) target.searchParams.set(k, typeof v === "string" ? v : JSON.stringify(v));
  let status = 0;
  let answer: unknown = null;
  try {
    const res = await fetch(target, {
      method,
      headers: { "Content-Type": "application/json", apikey: ctx.anonKey, Authorization: `Bearer ${ctx.session.accessToken}` },
      body: method === "POST" ? JSON.stringify(body) : undefined,
    });
    status = res.status;
    const text = await res.text();
    try {
      answer = JSON.parse(text);
    } catch {
      answer = text.length > 20000 ? `${text.slice(0, 20000)}…` : text;
    }
  } catch (e) {
    answer = { error: "function_unreachable", detail: e instanceof Error ? e.message : String(e) };
  }

  const failed = status < 200 || status >= 300 || (answer && typeof answer === "object" && (answer as { ok?: unknown }).ok === false);
  return toolText({ function: name, http_status: status, answer }, !!failed);
}

async function runTool(ctx: Ctx, name: string, args: Record<string, unknown>) {
  const { data: credScope } = await ctx.user.from("batch_credentials").select("scope").eq("id", ctx.session.credentialId).maybeSingle();
  const scopeRefusal = headlessScopeRefusal(typeof credScope?.scope === "string" ? credScope.scope : null, name, args);
  if (scopeRefusal) throw new ToolError(scopeRefusal);
  switch (name) {
    case "avt_whoami": {
      const { data: cred } = await ctx.user.from("batch_credentials").select("id, label, created_at, expires_at").eq("id", ctx.session.credentialId).maybeSingle();
      const { data: who } = await ctx.user.auth.getUser(ctx.session.accessToken);
      const base = { user_id: ctx.session.userId, email: who?.user?.email ?? null, credential: cred };
      if (args.browser_session === true) return toolText({ ...base, browser_session: await browserSession(ctx) });
      return toolText(base);
    }
    case "avt_browser_session":
      return toolText(await browserSession(ctx));
    case "avt_tables":
      return toolText(
        KNOWN_TABLES.map((t) => ({ table: t, access: tableAccess(t, KNOWN_TABLES), about: TABLE_NOTES[t] ?? null })).filter((t) => t.access),
      );
    case "avt_select": {
      const table = tableOrThrow(args.table, "read");
      const columns = args.columns === undefined ? "*" : args.columns;
      if (!validSelect(columns)) throw new ToolError("bad columns list");
      const limit = Math.min(Math.max(Number(args.limit ?? 50) || 50, 1), 500);
      let q = applyFilters(ctx.user.from(table).select(columns as string), filtersOrThrow(args.filters));
      const order = args.order as { column?: string; ascending?: boolean } | undefined;
      if (order?.column) {
        if (!validColumn(order.column)) throw new ToolError("bad order column");
        q = q.order(order.column, { ascending: order.ascending !== false });
      }
      return toolText(dbResult(await q.limit(limit)));
    }
    case "avt_insert": {
      const table = tableOrThrow(args.table, "write");
      const rows = args.rows;
      if (!Array.isArray(rows) || rows.length === 0 || rows.length > 50) throw new ToolError("rows must be 1–50 objects");
      if (table === "edit_markers") {
        for (let i = 0; i < rows.length; i++) {
          rows[i] = fillEditMarkerOwner(rows[i] as Record<string, unknown>, ctx.session.userId);
        }
      }
      if (table === "shot_asset_assignments" || table === "edit_clips" || table === "project_assets") {
        for (let i = 0; i < rows.length; i++) {
          const rec = { ...(rows[i] as Record<string, unknown>) };
          const shotId = typeof rec.shot_id === "string" ? rec.shot_id : null;
          if (!shotId && table !== "shot_asset_assignments") {
            rows[i] = rec;
            continue;
          }
          const gate = await requireImportSpec(ctx, { ...args, ...rec }, shotId);
          if (table === "project_assets") {
            const meta = rec.metadata_json && typeof rec.metadata_json === "object" ? { ...(rec.metadata_json as Record<string, unknown>) } : {};
            meta.shot_spec_id = gate.shot_spec_id;
            meta.shot_spec_hash = gate.shot_spec_hash;
            meta.preflight_id = gate.preflight_id;
            meta.spec_preflight_missing = gate.flagged;
            rec.metadata_json = meta;
            rows[i] = prepareProjectAssetInsert(rec);
          } else {
            rec.shot_spec_id = gate.shot_spec_id;
            rec.shot_spec_hash = gate.shot_spec_hash;
            rec.preflight_id = gate.preflight_id;
            rec.spec_preflight_missing = gate.flagged;
            rows[i] = rec;
          }
        }
      }
      return toolText(dbResult(await ctx.user.from(table).insert(rows).select()));
    }
    case "avt_update": {
      const table = tableOrThrow(args.table, "write");
      const filters = filtersOrThrow(args.filters);
      if (!namesRowsById(filters)) throw new ToolError("name the rows by id (a filter on id with eq or in)");
      if (!args.values || typeof args.values !== "object" || Array.isArray(args.values)) throw new ToolError("values must be an object");
      if (table === "project_assets" && (args.values as { approval_status?: string }).approval_status === "approved") {
        const peek = dbResult(await applyFilters(ctx.user.from(table).select("id, shot_id, asset_type"), filters));
        for (const row of Array.isArray(peek) ? peek : []) {
          const asset = row as { id: string; shot_id: string | null; asset_type: string };
          if (!asset.shot_id) continue;
          if (!["generated_clip", "edited_clip", "generated_still"].includes(asset.asset_type)) continue;
          const { data: checks, error } = await ctx.user.from("shot_spec_reviews").select("id, overall").eq("clip_asset_id", asset.id).eq("overall", "pass").limit(1);
          if (error) throw new ToolError(error.message);
          if (!checks || (Array.isArray(checks) && checks.length === 0)) {
            throw new ToolError("cannot mark this take approved without a passing shot spec check; call avt_shot_spec_check");
          }
        }
      }
      return toolText(dbResult(await applyFilters(ctx.user.from(table).update(args.values), filters).select()));
    }
    case "avt_delete": {
      const table = tableOrThrow(args.table, "write");
      if (args.confirm !== true) throw new ToolError("deleting needs confirm: true");
      const filters = filtersOrThrow(args.filters);
      if (!namesRowsById(filters)) throw new ToolError("name the rows by id (a filter on id with eq or in)");
      if (table === "project_assets") {
        const peek = dbResult(await applyFilters(ctx.user.from(table).select("id, tags"), filters));
        const rows = Array.isArray(peek) ? peek : [];
        const locked = rows.filter((row) => deleteGuardStatus((row as { tags?: string[] }).tags).locked);
        if (locked.length) throw new ToolError("locked asset cannot be deleted");
      }
      return toolText({ deleted: dbResult(await applyFilters(ctx.user.from(table).delete(), filters).select("id")) });
    }
    case "avt_rpc": {
      const fn = arg<string>(args, "name");
      if (!RPC_ALLOWED.has(fn)) throw new ToolError(`database function "${fn}" is not callable here (${[...RPC_ALLOWED].join(", ")})`);
      return toolText(dbResult(await ctx.user.rpc(fn, (args.args as Record<string, unknown>) ?? {})));
    }
    case "avt_functions": {
      const names = FUNCTION_DOCS.map((f) => f.name);
      // A client whose tool list predates avt_browser_session cannot call it, and some clients drop arguments
      // their cached schema does not declare (so avt_whoami's flag never arrives). `name` is declared here and
      // always forwarded: asking this catalogue for the tool by name performs it. Verified 16 Oct 2026.
      if (args.name === "avt_browser_session") return toolText(await browserSession(ctx));
      if (typeof args.name === "string") {
        const doc = FUNCTION_DOCS.find((f) => f.name === args.name);
        if (!doc) throw new ToolError(`no function "${args.name}"`);
        return toolText({ ...functionPolicy(doc.name, names), notes: doc.notes, request: doc.request || "(no request type declared — see notes)" });
      }
      return toolText(
        FUNCTION_DOCS.map((f) => ({ ...functionPolicy(f.name, names), summary: f.notes.split("\n")[0] })),
      );
    }
    case "avt_call":
      return await callFunction(ctx, args);
    case "avt_montage": {
      // the storyboard's Montage button as a server call (montage-shot); the same policy and answer as avt_call
      const blockedMontage = await blockWithoutCurrentSpec(ctx.user, specGateCallFromBody(args, typeof args.project_id === "string" ? args.project_id : null, typeof args.shot_id === "string" ? args.shot_id : null));
      if (blockedMontage) throw new ToolError(String(blockedMontage.body.errorMessage));
      const body: Record<string, unknown> = { projectId: args.project_id };
      if (typeof args.shot_id === "string") body.shotId = args.shot_id;
      if (typeof args.shot_key === "string") body.shotKey = args.shot_key;
      if (typeof args.variation_id === "string") body.variationId = args.variation_id;
      if (typeof args.lines === "string") body.lines = args.lines;
      if (args.dry_run === true) body.dryRun = true;
      if (typeof args.shot_spec_id === "string") body.shot_spec_id = args.shot_spec_id;
      if (typeof args.shot_spec_hash === "string") body.shot_spec_hash = args.shot_spec_hash;
      return await callFunction(ctx, { function: "montage-shot", body });
    }
    case "avt_signed_url": {
      const expires = Math.min(Math.max(Number(args.expires_in ?? 3600) || 3600, 60), 86400);
      const { data, error } = await ctx.user.storage.from(String(args.bucket)).createSignedUrl(String(args.path), expires);
      if (error) throw new ToolError(error.message);
      return toolText({ url: data.signedUrl, expires_in: expires });
    }
    case "avt_list_files": {
      const limit = Math.min(Math.max(Number(args.limit ?? 100) || 100, 1), 1000);
      const { data, error } = await ctx.user.storage.from(String(args.bucket)).list(typeof args.prefix === "string" ? args.prefix : "", { limit });
      if (error) throw new ToolError(error.message);
      return toolText(data);
    }
    case "avt_upload_asset": {
      const uploaded = await uploadAsset(ctx, args);
      return toolText(uploaded);
    }
    case "avt_file_asset":
      return toolText(await fileAsset(ctx, args));
    case "avt_delete_object":
      return toolText(await deleteObject(ctx, args));
    case "avt_edit_list":
      return toolText(await editList(ctx.user, String(args.project_id ?? "")));
    case "avt_edit_get":
      return toolText(await editGet(ctx.user, String(args.sequence_id ?? "")));
    case "avt_edit_save": {
      const sequence = args.sequence as EditSequence;
      if (!sequence || typeof sequence !== "object" || !sequence.projectId) throw new ToolError("sequence.projectId is required");
      for (const clip of sequence.clips ?? []) {
        if (!clip.shotId) continue;
        const gate = await requireImportSpec(ctx, { ...args, ...(clip as unknown as Record<string, unknown>), project_id: sequence.projectId }, clip.shotId);
        (clip as unknown as Record<string, unknown>).shot_spec_id = gate.shot_spec_id;
        (clip as unknown as Record<string, unknown>).shot_spec_hash = gate.shot_spec_hash;
        (clip as unknown as Record<string, unknown>).preflight_id = gate.preflight_id;
        (clip as unknown as Record<string, unknown>).spec_preflight_missing = gate.flagged;
      }
      return toolText(await editSave(ctx.user, sequence, args.commit === true, args.unlock === true));
    }
    case "avt_edit_render":
      return toolText(
        await editRender(ctx.user, {
          sequenceId: String(args.sequence_id ?? ""),
          dryRun: args.dry_run !== false,
          kind: args.kind as RenderKind | undefined,
          aspect: args.aspect as RenderAspect | undefined,
          unlock: args.unlock === true,
        }),
      );
    case "avt_style_plan": {
      const planned = planStyleFromToolArgs(args);
      if (!planned.ok) throw new ToolError(planned.error);
      return toolText(planned.value);
    }
  }
  if ((SHOT_SPEC_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runShotSpecTool(ctx.user, name, args));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((MODEL_CHOICE_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runModelChoiceTool(ctx.user, name, args));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((CRANE_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runCraneTool(ctx.user, name, args));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((TAKE_SYNC_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runTakeSyncTool(ctx.user, name, args));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((TAKE_MATTE_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runTakeMatteTool(ctx.user, name, args));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((CLIP_RETIME_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runClipRetimeTool(ctx.user, name, args));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((PAIRING_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runPairingTool(ctx.user, ctx.session.credentialId));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((HEADLESS_RENDER_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      let wake: string | null = null;
      if (name === "queue_headless_render") wake = await ensureL4WorkerReady(ctx.user);
      const result = await runHeadlessRenderTool(ctx.user, name, args);
      return toolText(wake ? { ...result, worker_wake: wake } : result);
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((SUBJECT_3D_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runSubject3dTool(ctx.user, name, args));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((BUILT_SET_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runBuiltSetTool(ctx.user, name, args));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((SHOT_GUIDE_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runShotGuideTool(ctx.user, name, args));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((MASK_IN_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runMaskInTool(ctx.user, name, args));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((CAMERA_MOVE_TOOL_NAMES as readonly string[]).includes(name)) {
    const planned = runCameraMoveTool(name, args);
    if (!planned.ok) throw new ToolError(planned.error);
    return toolText(planned.value);
  }
  if ((ALTER_TOOL_NAMES as readonly string[]).includes(name)) {
    const planned = runAlterTool(name, args);
    if (!planned.ok) throw new ToolError(planned.error);
    return toolText(planned.value);
  }
  if ((JOB_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runJobTool(ctx.user, ctx.session.userId, ctx.session.credentialId, name, args));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  if ((STORE_TOOL_NAMES as readonly string[]).includes(name)) {
    try {
      return toolText(await runStoreTool(ctx.user, ctx.session.userId, ctx.session.credentialId, name, args));
    } catch (e) {
      throw new ToolError(e instanceof Error ? e.message : String(e));
    }
  }
  throw new ToolError(`unknown tool ${name}`);
}

// ------------------------------------------------------------------------------------------------------ protocol

async function answer(msg: RpcRequest, ctx: Ctx): Promise<RpcResponse | null> {
  const id = msg.id ?? null;
  if (msg.id === undefined) return null; // a notification: nothing to answer
  switch (msg.method) {
    case "initialize":
      return rpcResult(id, initializeResult(msg.params?.protocolVersion));
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: TOOLS });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      if (!TOOL_NAMES.has(name)) return rpcError(id, RPC.invalidParams, `unknown tool ${name}`);
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        return rpcResult(id, await runTool(ctx, name, args));
      } catch (e) {
        if (e instanceof ToolError) return rpcResult(id, toolText({ error: e.message }, true));
        const detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
        console.error("avt-mcp tool_failed", name, detail);
        return rpcResult(id, toolText({ error: "tool_failed", detail }, true));
      }
    }
    case "resources/list":
      return rpcResult(id, { resources: [] });
    case "prompts/list":
      return rpcResult(id, { prompts: [] });
  }
  return rpcError(id, RPC.methodNotFound, `method ${msg.method} is not supported`);
}

async function handleRequest(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  // no server-initiated stream: every answer comes back on the POST that asked
  if (req.method !== "POST") return json(405, { error: "method_not_allowed", detail: "POST JSON-RPC to this URL" });

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!url || !anonKey) return json(500, { error: "server_misconfigured" });

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return json(400, rpcError(null, RPC.parse, "invalid JSON"));
  }

  const secret = credentialFrom(req);
  const messagesPreview = (Array.isArray(payload) ? payload : [payload]) as unknown[];
  const needsSecret = messagesPreview.some((message) => !isRpcRequest(message) || methodNeedsCredential(message.method));
  if (!secret && needsSecret)
    return json(401, rpcError(null, RPC.invalidRequest, "missing credential: create one in AVT Settings → Machine credentials and send it as a bearer token, x-batch-secret, or at the end of this URL"));

  let ctx: Ctx;
  if (!secret) {
    ctx = { url, anonKey, secret: "", session: { accessToken: "", refreshToken: "", expiresAt: 0, userId: "", credentialId: "" }, user: null };
  } else {
    let session: Session;
    try {
      session = await sessionFor(secret, url, anonKey);
    } catch (e) {
      if (e instanceof AuthError) return json(e.status, rpcError(null, RPC.invalidRequest, e.message));
      throw e;
    }
    ctx = {
      url,
      anonKey,
      secret,
      session,
      user: createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${session.accessToken}` } }, auth: { persistSession: false, autoRefreshToken: false } }),
    };
  }

  const batch = Array.isArray(payload);
  const messages = batch ? (payload as unknown[]) : [payload];
  const out: RpcResponse[] = [];
  for (const m of messages) {
    if (!isRpcRequest(m)) {
      out.push(rpcError(null, RPC.invalidRequest, "not a JSON-RPC 2.0 request"));
      continue;
    }
    const r = await answer(m, ctx);
    if (r) out.push(r);
  }
  if (out.length === 0) return new Response(null, { status: 202, headers: corsHeaders });
  return json(200, batch ? out : out[0]);
}

serve(async (req) => {
  try {
    return await handleRequest(req);
  } catch (e) {
    const detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    console.error("avt-mcp unhandled_exception", detail);
    return json(500, { error: "unhandled_exception", detail });
  }
});
