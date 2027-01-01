// AVT edge function — world-still-proxy (still-first world building)
//
// User-JWT-only xAI POST /v1/images/generations: a photoreal STILL of a scene from the
// treatment — a world the artist is absent from, or a performance plate with the centre
// foreground left clear — stored under project-references/<user>/<project>/worlds/ so an
// image-to-video animator (Higgsfield DoP through Control Center, or Grok) can give it a
// camera move. Still-first because the frame can be approved (and gated) before any
// motion is paid for, and because the image model renders creatures, fur, ice and metal
// far more photographically than the same vendor's video model does from text.
//
// Modes: generate (billed; n ≤ 4 variants), dryRun (plan only). Every creative input is
// data on the request; nothing here knows a song, a shot or a project.
//
// REFERENCE PICTURES (2026-10-07): a request may name up to the endpoint's limit of reference pictures — project
// assets and the artist's wardrobe/identity pictures, BY RECORD ID, never by path or URL. Each is held to the caller
// (_shared/stillReferences.ts), signed only from the bucket its record lives in, and sent to xAI POST
// /v1/images/edits in the order given (the prompt names them <IMAGE_0>, <IMAGE_1>, …). Any reference that fails is
// refused by name and nothing is generated; more than the limit is refused, never trimmed. A dry run answers
// `referencesAccepted: true` and the limit, which is how the app knows it may send pictures at all. The answer says
// how many pictures went with the request (`referencesSent`).
//
// THE EDIT MODEL (2026-10-10): a request with pictures is drawn on the first listed edit model that takes them all
// (_shared/stillReferences.ts REFERENCE_MODELS — today three pictures on the model in use, five on the larger one),
// or on the listed model the request names (`model`) when it takes them. A dry run also answers `referenceModels`:
// each listed model with its limit and its estimate, which the app plans and prices with. `estimatedCostUsd` and
// `actualCostUsd` are estimates from list rates (`costBasis`, `costIsEstimate`): no edits rate is verified by a bill.
// `resolution` is "1k" or "2k"; anything else is refused.
//
// EXPLICIT GEMINI ROUTE: model="gemini-nano-banana-2.1" uses Control Center's
// image-providers-gemini-generate (Google billing, NOT Higgsfield/Runway credits).
// n=1, 1k/2k, up to 14 references, queued provider=gemini jobRowId required for
// generation. dryRun requires no job and submits no provider generation. This
// route files unselected assets; it never switches an existing shot's model.
// Required secrets: XAI_API_KEY (Grok only), CONTROL_CENTER_URL + AVT_PROXY_KEY
// (Gemini only), SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { resolveXaiApiKey, xaiKeyMissingMessage } from "../_shared/xaiApiKey.ts";
import { getProviderCapability } from "../_shared/providerCapabilities.ts";
import { callXaiImageEditsDetailed } from "../_shared/xaiImageEdits.ts";
import { boundedInt, normalizeResolution, parseReferenceRequest, planStillRequest, redactSigned, resolveReferences, STILL_RESOLUTIONS, type ResolvedReference } from "../_shared/stillReferences.ts";
import { GEMINI_MODEL, geminiPlan, geminiStill, recoverGeminiJob, unsupportedNanoAlias, validateGeminiRequest } from "./gemini.ts";
import { blockUnconfirmedModel, cutKeyFromBody } from "../_shared/modelChoice.ts";
import { blockWithoutCurrentSpec, specGateCallFromBody } from "../_shared/shotSpecGate.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const XAI_URL = "https://api.x.ai/v1/images/generations";
const DEFAULT_MODEL = "grok-imagine-image-quality";
// xAI list price per generated image (2026-09); unknown models price at the dearest known rate so the gate fails safe
// (a request WITHOUT reference pictures; one with pictures is priced by stillReferences.ts REFERENCE_MODELS, whose 2.0
// rate at 2K this table repeats so the two never disagree about the model)
const PRICE_USD_PER_IMAGE: Record<string, number> = { "grok-imagine-image-quality": 0.07, "grok-imagine-image": 0.02, "grok-imagine-image-2.0": 0.08 };
const DEFAULT_MAX_COST_USD = 0.5;
const MAX_N = 4;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGN_TTL = 86400;

type Body = {
  projectId: string;
  prompt: string;
  model?: string;
  n?: number;
  aspectRatio?: string;      // "9:16" default
  resolution?: string;       // "1k" | "2k" (default "2k"); anything else is refused
  shotLabel?: string;
  sceneTitle?: string;
  promptVersion?: string;
  maxCostUsd?: number;
  dryRun?: boolean;
  /**
   * The provider_jobs row this request belongs to (the caller's own, in this project). When given, the pictures are
   * written on that row the moment they are filed — so the paid result is on record even if the page that asked is
   * gone before the answer arrives, and the server can finish the job (provider-jobs-tick).
   */
  jobRowId?: string;
  /** When set, a shot-level model confirmation is the one this call must use. */
  shotId?: string;
  /** Gemini only: file an already-stored image of a failed job (asset_filing_failed) without regenerating. */
  recoverJobRowId?: string;
  /** Reference pictures, by record (see the header). Absent or empty = drawn from the prompt alone, as before. */
  references?: unknown;
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

type Filed = { path: string; previewUrl: string | null; bytes: number; assetId: string | null };

/**
 * File one drawn still: the project's bucket, a signed preview, a project_assets row. One function for both routes so
 * the record of a still is the same whichever endpoint drew it; `extraMeta` says what differs (route, references).
 */
// deno-lint-ignore no-explicit-any
async function fileStill(admin: any, input: { userId: string; projectId: string; bytes: Uint8Array; index: number; stamp: string; shotLabel?: string; sceneTitle?: string; promptVersion?: string; model: string; resolution: string; aspect: string; rate: number; provider?: "grok" | "gemini"; mime?: string; extraMeta: Record<string, unknown> }): Promise<Filed | { error: string; path?: string }> {
  const mime = input.mime ?? "image/png";
  const ext = mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png";
  const path = `${input.userId}/${input.projectId}/worlds/${(input.shotLabel ?? "scene").replace(/[^A-Za-z0-9_-]/g, "_")}_${input.stamp}_${input.index + 1}.${ext}`;
  // The bytes exist only in this worker until the upload lands: one retry before a paid image is declared lost.
  let upErr: { message?: string } | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    ({ error: upErr } = await admin.storage.from("project-references").upload(path, input.bytes, { contentType: mime, upsert: true }));
    if (!upErr) break;
  }
  if (upErr) return { error: String(upErr.message ?? upErr) };
  const { data: signed } = await admin.storage.from("project-references").createSignedUrl(path, SIGN_TTL);
  // RECEIVED AND STORED is not DECODED AND USABLE: Control Center decodes the pixels (imageUsable); a still that
  // failed that check is still filed (it may have been paid for) but its row says so in the notes and metadata.
  const notUsable = input.extraMeta.imageUsable === false;
  const baseNotes = input.sceneTitle ?? input.shotLabel ?? null;
  const notes = notUsable ? `NOT USABLE (received, failed decode: ${String(input.extraMeta.imageDecodeReason ?? "unknown")}) ${baseNotes ?? ""}`.trim() : baseNotes;
  const row = await recordStillRow(admin, { userId: input.userId, projectId: input.projectId, path, provider: input.provider, notes, metadata: { usable: !notUsable, bucket: "project-references", mime_type: mime, file_size_bytes: input.bytes.length, lane: "world_still", model: input.model, resolution: input.resolution, aspect_ratio: input.aspect, prompt_version: input.promptVersion ?? null, shot_label: input.shotLabel ?? null, scene_title: input.sceneTitle ?? null, actual_cost_usd: input.rate, ...input.extraMeta } });
  if ("error" in row) return { error: "asset_record_failed", path }; // stored, not recorded: recoverable
  return { path, previewUrl: signed?.signedUrl ?? null, bytes: input.bytes.length, assetId: row.assetId };
}

/** The project_assets row for a still that is already in project-references (first filing, or a later recovery). */
// deno-lint-ignore no-explicit-any
async function recordStillRow(admin: any, input: { userId: string; projectId: string; path: string; provider?: "grok" | "gemini"; notes: string | null; metadata: Record<string, unknown> }): Promise<{ assetId: string } | { error: string }> {
  const { data: filed, error: assetError } = await admin.from("project_assets").insert({
    user_id: input.userId, project_id: input.projectId, asset_type: "reference_image", file_url: input.path, source_tool: input.provider ?? "grok", approval_status: "pending", notes: input.notes,
    metadata_json: input.metadata,
  }).select("id").maybeSingle();
  if (assetError || !filed?.id) return { error: String(assetError?.message ?? "asset_record_failed") };
  return { assetId: filed.id as string };
}

function b64ToBytes(b64: string): Uint8Array {
  const raw = b64.includes(",") ? b64.split(",")[1]! : b64;
  const bin = atob(raw); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  const xaiKey = resolveXaiApiKey();
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? ""; const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? ""; const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return json(500, { error: "server_misconfigured" });
  const authHeader = req.headers.get("authorization") ?? "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) return json(401, { error: "missing_bearer" });
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) return json(401, { error: "unauthenticated" });
  const userId = userData.user.id;
  // Paid generation and the signing of private files are for a signed-in person, never an anonymous session: with the
  // database's RLS as open as it is today (RISK-001), an anonymous caller could re-own a project and spend on, or read
  // through, this route. The same refusal lyric-align-proxy makes.
  if ((userData.user as { is_anonymous?: boolean }).is_anonymous === true) return json(403, { error: "sign_in_required", detail: "Sign in to generate pictures." });

  let body: Body;
  try { body = await req.json(); } catch { return json(400, { error: "invalid_json" }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json(400, { error: "invalid_body" });
  if (!body.projectId || !UUID_RE.test(body.projectId)) return json(400, { error: "missing_project_id" });
  if (typeof body.prompt !== "string" || !body.prompt.trim()) return json(400, { error: "prompt_required" });
  const isGemini = body.model === GEMINI_MODEL;
  if (unsupportedNanoAlias(body.model)) return json(400, { error: "unsupported_nano_banana_route", detail: `Use ${GEMINI_MODEL} for direct Gemini. Runway/Higgsfield model aliases are not interchangeable.`, billed: false });
  if (isGemini) {
    const why = validateGeminiRequest(body);
    if (why) return json(400, { error: why, billed: false });
  } else if (!xaiKey) return json(500, { error: "xai_api_key_missing", detail: xaiKeyMissingMessage() });
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const { data: project, error: pErr } = await admin.from("video_projects").select("id, user_id").eq("id", body.projectId).maybeSingle();
  if (pErr) return json(500, { error: "project_query_failed", detail: pErr.message });
  if (!project || project.user_id !== userId) return json(403, { error: "project_forbidden" });

  const parsedRefs = parseReferenceRequest(body.references);
  if (parsedRefs.error) return json(400, { error: "invalid_references", detail: parsedRefs.error });
  const resolution = normalizeResolution(body.resolution);
  if (!resolution) return json(400, { error: "invalid_resolution", detail: `resolution must be one of ${STILL_RESOLUTIONS.join(", ")}. Nothing was generated.` });
  const withRefs = parsedRefs.refs.length > 0;
  const n = boundedInt(body.n, 1, 1, MAX_N);
  const aspect = body.aspectRatio ?? "9:16";
  const maxCostUsd = Number.isFinite(Number(body.maxCostUsd)) ? Number(body.maxCostUsd) : DEFAULT_MAX_COST_USD;
  // which model draws it and what it is estimated to cost — decided before any file or the provider is touched
  // (stillReferences.ts planStillRequest): the first listed edit model that takes all the pictures of THIS request, or
  // the listed one the caller names when it takes them; what the app is told it may send is the most any of them takes
  const decided = isGemini ? geminiPlan(parsedRefs.refs.length, resolution, maxCostUsd) : planStillRequest({
    pictures: parsedRefs.refs.length, n, resolution, askedModel: typeof body.model === "string" ? body.model : null, defaultModel: DEFAULT_MODEL, maxCostUsd,
    capOf: (m) => getProviderCapability("xai:images/edits", Deno.env, m).maxReferenceImages,
    generationRateOf: (m) => (Object.hasOwn(PRICE_USD_PER_IMAGE, m) ? PRICE_USD_PER_IMAGE[m] : Math.max(...Object.values(PRICE_USD_PER_IMAGE))),
  });
  if (!decided.ok) return json(400, { error: decided.error, detail: decided.detail, maxReferences: decided.maxReferences });
  const { model, rate, estimatedCostUsd, costBasis } = decided;
  const refCap = decided.maxReferences;
  const plan = {
    model, n, aspectRatio: aspect, resolution, estimatedCostUsd, maxCostUsd, promptChars: body.prompt.length, promptVersion: body.promptVersion ?? null,
    // what the app asks before it sends any picture: whether pictures go, and each listed model with its own limit
    // and estimate — the app plans and prices with these, not with numbers of its own. `maxReferences` stays the
    // USUAL model's limit: an app published before the models were listed reads only that number, fills every kind of
    // picture up to it and quotes the usual rate, so it must never be told the larger model's limit. An app that
    // reads `referenceModels` takes the most from there.
    referencesAccepted: true, maxReferences: decided.referenceModels[0]?.maxReferences ?? refCap, referenceModels: decided.referenceModels,
    // the edit model THIS request's pictures are drawn on (absent on a request without pictures)
    ...(decided.referenceModel ? { referenceModel: decided.referenceModel } : {}),
    // a caller's model is set aside when pictures go and it is not a listed model that takes them
    ...(decided.modelOverridden ? { modelOverridden: true } : {}),
    // where the estimate of a request with pictures comes from; no billed run has verified an edits rate (handoff)
    ...(costBasis ? { costBasis, costIsEstimate: true } : {}),
  };
  // a NaN estimate never opens the gate
  if (decided.overGate) return json(200, { ok: false, error: "cost_gate", ...plan });

  // every reference is held to the caller before anything is signed — and before a dry run says yes
  let resolvedRefs: ResolvedReference[] = [];
  if (withRefs) {
    const assetIds = parsedRefs.refs.filter((r) => r.source === "project_asset").map((r) => r.id);
    const featureIds = parsedRefs.refs.filter((r) => r.source === "character_feature").map((r) => r.id);
    const [assetsRes, featuresRes, artistsRes] = await Promise.all([
      assetIds.length ? admin.from("project_assets").select("id, project_id, file_url, asset_type, metadata_json").in("id", assetIds) : Promise.resolve({ data: [], error: null }),
      featureIds.length ? admin.from("character_features").select("id, artist_id, storage_path, file_url, feature_type").in("id", featureIds) : Promise.resolve({ data: [], error: null }),
      featureIds.length ? admin.from("artists").select("id").eq("user_id", userId) : Promise.resolve({ data: [], error: null }),
    ]);
    const lookupErr = assetsRes.error ?? featuresRes.error ?? artistsRes.error;
    if (lookupErr) return json(500, { error: "reference_lookup_failed" });
    const r = resolveReferences(parsedRefs.refs, {
      projectId: body.projectId,
      userId,
      assets: (assetsRes.data ?? []) as never,
      features: (featuresRes.data ?? []) as never,
      ownArtists: new Set(((artistsRes.data ?? []) as { id: string }[]).map((a) => a.id)),
    });
    if (r.refused.length > 0) {
      const refused = r.refused.map((x) => ({ source: x.ref.source, id: x.ref.id, label: x.ref.label, why: x.why }));
      return json(403, { error: "reference_refused", detail: `${refused.map((x) => `${x.label || x.id}: ${x.why}`).join("; ")}. Nothing was generated.`, refused });
    }
    resolvedRefs = r.resolved;
  }
  if (isGemini && typeof body.recoverJobRowId === "string") {
    // Recovery files an image that was already generated and stored; it never calls the provider.
    const result = await recoverGeminiJob({ userId, projectId: body.projectId, jobRowId: body.recoverJobRowId }, {
      admin,
      record: async ({ path, extraMeta }) => {
        const row = await recordStillRow(admin, { userId, projectId: body.projectId, path, provider: "gemini", notes: body.sceneTitle ?? body.shotLabel ?? "recovered Gemini still", metadata: { bucket: "project-references", lane: "world_still", model, resolution, aspect_ratio: aspect, actual_cost_usd: null, recovered: true, ...extraMeta } });
        return "error" in row ? { error: row.error, path } : { path, previewUrl: null, bytes: 0, assetId: row.assetId };
      },
    });
    return json(result.ok ? 200 : 409, { ...plan, provider: "gemini", billingAccount: "Google Gemini API", billed: false, recovery: true, ...result });
  }
  {
    const specBlocked = await blockWithoutCurrentSpec(userClient, specGateCallFromBody(body as unknown as Record<string, unknown>, body.projectId, typeof body.shotId === "string" ? body.shotId : null));
    if (specBlocked) return json(specBlocked.status, specBlocked.body);
  }
  if (isGemini) {
    if (body.dryRun !== true && estimatedCostUsd !== 0) {
      const blocked = await blockUnconfirmedModel(userClient, {
        endpoint: "world-still-proxy",
        model,
        projectId: body.projectId,
        shotId: typeof body.shotId === "string" ? body.shotId : null,
        jobKind: "still",
        dryRun: false,
        estimatedUsd: estimatedCostUsd,
        cutKey: cutKeyFromBody(body as unknown as Record<string, unknown>),
      });
      if (blocked) return json(blocked.status, blocked.body);
    }
    const result = await geminiStill({ userId, projectId: body.projectId, prompt: body.prompt, resolution, aspectRatio: aspect, maxCostUsd, dryRun: body.dryRun, jobRowId: body.jobRowId, references: resolvedRefs }, {
      admin, userClient,
      file: ({ bytes, mime, extraMeta }) => fileStill(admin, { userId, projectId: body.projectId, bytes, mime, index: 0, stamp: body.jobRowId!, shotLabel: body.shotLabel, sceneTitle: body.sceneTitle, promptVersion: body.promptVersion, model, resolution, aspect, rate, provider: "gemini", extraMeta }),
    });
    return json(200, { ...plan, provider: "gemini", billingAccount: "Google Gemini API", ...result });
  }
  if (body.dryRun) return json(200, { ok: true, dryRun: true, billed: false, ...plan, referencesSent: 0, referencesChecked: resolvedRefs.length });

  if (estimatedCostUsd !== 0) {
    const blocked = await blockUnconfirmedModel(userClient, {
      endpoint: "world-still-proxy",
      model,
      projectId: body.projectId,
      shotId: typeof body.shotId === "string" ? body.shotId : null,
      jobKind: "still",
      dryRun: false,
      estimatedUsd: estimatedCostUsd,
      cutKey: cutKeyFromBody(body as unknown as Record<string, unknown>),
    });
    if (blocked) return json(blocked.status, blocked.body);
  }

  if (withRefs) {
    const images: { url: string; type: "image_url" }[] = [];
    for (const ref of resolvedRefs) {
      let url: string | null = null;
      for (const bucket of ref.buckets) {
        // signed AS THE CALLER, never with the service role: storage RLS (first path segment = the caller's uid) then
        // decides, in the database, whether this file is theirs — a check no client-writable row can bend. The record
        // checks before this (stillReferences.ts inFolderOf) still hold; this is the one that survives an open table.
        const { data, error } = await userClient.storage.from(bucket).createSignedUrl(ref.path, 600);
        if (!error && data?.signedUrl) { url = data.signedUrl; break; }
      }
      if (!url) return json(200, { ok: false, billed: false, error: "reference_sign_failed", detail: `${ref.ref.label || ref.ref.id}: its file in ${ref.buckets[0]} could not be read as you. Nothing was generated.`, ...plan });
      images.push({ url, type: "image_url" });
    }
    // one edit call per candidate (the edits endpoint answers one picture); they run side by side
    const results = await Promise.allSettled(
      Array.from({ length: n }, () => callXaiImageEditsDetailed({ apiKey: xaiKey!, model, prompt: body.prompt, images, resolution, aspectRatio: aspect, timeoutMs: 100_000 })),
    );
    const sentRefs = resolvedRefs.map((r) => ({ source: r.ref.source, id: r.ref.id, role: r.ref.role, label: r.ref.label }));
    const stills: Array<{ path: string; previewUrl: string | null; bytes: number; assetId: string | null }> = [];
    const stamp = Date.now().toString(36);
    const failures: string[] = [];
    // what xAI drew is paid for whether or not it is filed: counted apart from what was stored. A timeout is the one
    // outcome nobody can count: xAI may have finished and charged — said as such, never as "not billed".
    let drawn = 0;
    let unknown = 0;
    for (let i = 0; i < results.length; i++) {
      const res = results[i];
      if (res.status !== "fulfilled") {
        const why = redactSigned(res.reason instanceof Error ? res.reason.message : String(res.reason));
        // a picture xAI made but could not be fetched was still made (and charged)
        if (/^xai_download|^xai_no_image/.test(why)) drawn++;
        else if (/timeout/.test(why)) unknown++;
        failures.push(why);
        continue;
      }
      drawn++;
      const bytes = res.value.bytes;
      const filed = await fileStill(admin, { userId, projectId: body.projectId, bytes, index: i, stamp, shotLabel: body.shotLabel, sceneTitle: body.sceneTitle, promptVersion: body.promptVersion, model, resolution, aspect, rate, extraMeta: { route: "images/edits", references: sentRefs, cost_basis: costBasis } });
      if ("error" in filed) { failures.push(`storage_upload: ${filed.error}`); continue; }
      stills.push(filed);
    }
    const actualCostUsd = Number((rate * drawn).toFixed(4));
    if (body.jobRowId && UUID_RE.test(body.jobRowId) && (drawn > 0 || unknown > 0 || failures.length > 0)) {
      await admin
        .from("provider_jobs")
        // `actualCostUsd` is the estimate times what was drawn — no edits rate has been verified against a bill — so
        // the job says which model drew it and where the figure comes from
        .update({ response_payload_json: { stills: stills.map((x) => ({ path: x.path, assetId: x.assetId })), model, actualCostUsd, costBasis, costIsEstimate: true, possiblyBilled: unknown > 0, references: sentRefs, failures, recordedAt: new Date().toISOString() } })
        .eq("id", body.jobRowId)
        .eq("user_id", userId)
        .eq("project_id", body.projectId)
        .in("status", ["queued", "running"]);
    }
    if (stills.length === 0) return json(200, { ok: false, billed: drawn > 0 ? true : unknown > 0 ? "unknown" : false, actualCostUsd, error: "xai_error", detail: failures[0] ?? "no picture returned", ...plan, referencesSent: images.length });
    return json(200, { ok: true, billed: true, possiblyBilled: unknown > 0, actualCostUsd, stills, ...plan, referencesSent: images.length, references: sentRefs, failedCandidates: failures.length, failures });
  }

  const res = await fetch(XAI_URL, {
    method: "POST", headers: { Authorization: `Bearer ${xaiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, prompt: body.prompt, n, aspect_ratio: aspect, resolution, response_format: "b64_json" }),
  });
  const text = await res.text(); let payload: Record<string, unknown> = {};
  try { payload = JSON.parse(text); } catch { payload = { _raw: text.slice(0, 1500) }; }
  if (!res.ok) return json(200, { ok: false, billed: false, error: "xai_error", httpStatus: res.status, detail: payload, ...plan });
  const data = (payload.data as Array<{ b64_json?: string; url?: string }> | undefined) ?? [];
  const stills: Array<{ path: string; previewUrl: string | null; bytes: number; assetId: string | null }> = [];
  const stamp = Date.now().toString(36);
  for (let i = 0; i < data.length; i++) {
    let bytes: Uint8Array | null = null;
    if (data[i].b64_json) bytes = b64ToBytes(data[i].b64_json!);
    else if (data[i].url) { const r = await fetch(data[i].url!); if (r.ok) bytes = new Uint8Array(await r.arrayBuffer()); }
    if (!bytes) continue;
    const filed = await fileStill(admin, { userId, projectId: body.projectId, bytes, index: i, stamp, shotLabel: body.shotLabel, sceneTitle: body.sceneTitle, promptVersion: body.promptVersion, model, resolution, aspect, rate, extraMeta: { route: "images/generations" } });
    if ("error" in filed) return json(200, { ok: false, billed: true, error: "storage_upload", detail: filed.error, ...plan });
    stills.push(filed);
  }
  const actualCostUsd = Number((rate * stills.length).toFixed(4));
  // Write the pictures on the job they belong to. The row's status is left alone: the page that asked checks the
  // pictures and finishes the job; if it is gone, the server does (provider-jobs-tick), from exactly this record.
  if (body.jobRowId && UUID_RE.test(body.jobRowId) && stills.length > 0) {
    await admin
      .from("provider_jobs")
      .update({ response_payload_json: { stills: stills.map((x) => ({ path: x.path, assetId: x.assetId })), actualCostUsd, recordedAt: new Date().toISOString() } })
      .eq("id", body.jobRowId)
      .eq("user_id", userId)
      .eq("project_id", body.projectId)
      .in("status", ["queued", "running"]);
  }
  return json(200, { ok: stills.length > 0, billed: true, actualCostUsd, stills, ...plan });
});
