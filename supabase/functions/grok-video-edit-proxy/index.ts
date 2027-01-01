// AVT edge function — grok-video-edit-proxy (Architecture C product lane)
//
// User-JWT-only Grok /v1/videos/edits with source video + garment reference_images.
// Inserts a reviewable project_assets edited_clip row. Does NOT composite onto master
// (that is a follow-on SAM-3 / deterministic-brand step in the product workflow).

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { callerMayReadAny } from "../_shared/storageAccess.ts";
import { pickGrokVideoEditReferencePaths, pickGrokGarmentReferencePaths } from "../_shared/garmentReference.ts";
import { composeConstraintsFirst, lookSpecificationText, orderLookReferences, resolveReferencePolicy, type ReferencePolicy } from "../_shared/lookReferences.ts";
import { getProviderCapability } from "../_shared/providerCapabilities.ts";
import {
  resolveGrokEditPrompt,
  buildGrokVideoEditAssetInsert,
  buildGrokVideoEditXaiBody,
  redactSignedUrls,
} from "../_shared/grokVideoEditRequest.ts";
import { resolveXaiApiKey, xaiKeyMissingMessage } from "../_shared/xaiApiKey.ts";
import { blockUnconfirmedModel, cutKeyFromBody } from "../_shared/modelChoice.ts";
import { blockWithoutCurrentSpec, specFieldsFromBody, specGateCallFromBody } from "../_shared/shotSpecGate.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const XAI_BASE_URL = "https://api.x.ai/v1";
const SIGN_TTL = 3600;
const OUTPUT_SIGN_TTL = 604800;
const DEFAULT_MODEL = "grok-imagine-video";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_MAX_COST_USD = 0.5;
const POLL_INTERVAL_MS = 4000;
const POLL_TIMEOUT_MS = 600_000;
const PRICE_USD_PER_SECOND: Record<string, number> = {
  "grok-imagine-video": 0.05,
  "grok-imagine-video-1.5": 0.08,
};

const VIDEO_BUCKETS = ["project-clips", "project-exports", "project-references"];
const IMAGE_BUCKETS = [
  "project-references",
  "look-composites",
  "project-exports",
  "project-clips",
  "wardrobe-refs",
  "product-assets",
];

type Body = {
  projectId: string;
  artistId: string;
  videoAssetId: string;
  wardrobeFeatureId: string;
  prompt?: string;
  model?: string;
  maxCostUsd?: number;
  shotId?: string;
  dryRun?: boolean;
  promptVersion?: string;
  /**
   * Which wardrobe references go to xAI. "flat" (default, unchanged behaviour): the flat
   * product photo only, max 1 — the R4 benchmark choice for jacket-only edits. "full_look":
   * on-model photo first + flat, max 2 — for prompts that replace the whole outfit
   * (shirt/tie/trousers come from the on-model reference, not from the model's imagination).
   */
  referenceMode?: "flat" | "full_look";
  /**
   * A composed Look (artist_looks.id). When set, the outfit is the Look's
   * wardrobe_feature_ids in order; how many references each piece sends comes from the
   * reference policy (request > Look recipe > defaults; see resolveReferencePolicy).
   * wardrobeFeatureId then only has to be one of the Look's pieces
   * (kept for the asset row / ownership check). Fendi 2026-09-21: "the outfit swap is only
   * placing the jacket on me and not the entire YSL outfit — it should be in AVT."
   */
  lookId?: string;
  /** Per-request override of the reference policy (see _shared/lookReferences.ts). */
  referencePolicy?: ReferencePolicy;
};

// Reference policy is DATA, not code (Fendi 2026-09-21: "an outfit update should populate in
// the tool in a seamless workflow" — no redeploy for wardrobe changes). Resolution order
// (ChatGPT ruling 2026-09-21 §3): artist identity_profile_json.reference_policy  <
// project treatment_json.reference_policy  <  Look composition_recipe_json.reference_policy  <
// request.referencePolicy, all clamped by the provider capability (_shared/providerCapabilities.ts).
const XAI_VIDEO_EDIT_CAPABILITY_KEY = "xai:videos/edits";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const makeAdmin = (url: string, key: string) =>
  createClient(url, key, { auth: { persistSession: false } });
type Admin = ReturnType<typeof makeAdmin>;

function bucketForAssetType(assetType: string): string {
  switch (assetType) {
    case "reference_image":
    case "reference_video":
    case "lyrics_doc":
      return "project-references";
    case "ae_asset":
    case "premiere_export":
      return "project-exports";
    default:
      return "project-clips";
  }
}

async function signStorage(
  admin: Admin,
  path: string,
  buckets: string[],
): Promise<string | null> {
  for (const bucket of buckets) {
    const { data, error } = await admin.storage.from(bucket).createSignedUrl(path, SIGN_TTL);
    if (!error && data?.signedUrl) return data.signedUrl;
  }
  return null;
}

function estimateCostUsd(model: string, durationSeconds: number): number {
  const rate = PRICE_USD_PER_SECOND[model] ?? 0.08;
  return Number((rate * durationSeconds).toFixed(4));
}

async function readJsonSafe(res: Response): Promise<unknown> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { _raw: text.slice(0, 4000) };
  }
}

function extractRequestId(payload: unknown): string | null {
  const p = payload as Record<string, unknown> | null;
  if (!p) return null;
  for (const key of ["request_id", "id", "requestId"]) {
    const v = p[key];
    if (typeof v === "string" && v) return v;
  }
  return null;
}

function extractVideoUrl(payload: unknown): string | null {
  const p = payload as Record<string, unknown> | null;
  if (!p) return null;
  const video = p.video as Record<string, unknown> | undefined;
  if (video && typeof video.url === "string") return video.url;
  if (typeof p.url === "string") return p.url;
  return null;
}

function costFromTicks(payload: unknown): number | null {
  const usage = (payload as Record<string, unknown> | null)?.usage as
    | Record<string, unknown>
    | undefined;
  const ticks = usage?.cost_in_usd_ticks;
  if (typeof ticks === "number") return ticks / 10_000_000_000;
  if (typeof ticks === "string") return Number(ticks) / 10_000_000_000;
  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const xaiKey = resolveXaiApiKey();
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!xaiKey) return json(500, { error: "xai_api_key_missing", detail: xaiKeyMissingMessage() });
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(500, { error: "server_misconfigured" });
  }

  const authHeader = req.headers.get("authorization") ?? "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return json(401, { error: "missing_bearer" });
  }
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) return json(401, { error: "unauthenticated" });
  const userId = userData.user.id;

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "invalid_json" });
  }
  if (!body.projectId || !body.artistId || !body.videoAssetId || !body.wardrobeFeatureId) {
    return json(400, { error: "missing_required_fields" });
  }
  if (body.lookId != null && body.lookId !== "" && !UUID_RE.test(body.lookId)) {
    return json(400, { error: "invalid_look_id", detail: "lookId must be an artist_looks.id uuid" });
  }
  // Fail closed BEFORE any billed call: shot_id is a uuid column, so a treatment
  // label like "S06" would bill xAI and then lose the row at insert time.
  if (body.shotId != null && body.shotId !== "" && !UUID_RE.test(body.shotId)) {
    return json(400, {
      error: "invalid_shot_id",
      detail: "shotId must be a shots.id uuid (treatment labels belong in metadata, not shot_id)",
    });
  }

  const admin = makeAdmin(supabaseUrl, serviceRoleKey);
  const model = body.model ?? DEFAULT_MODEL;
  const requestPrompt = body.prompt?.trim() ?? "";
  const maxCostUsd = body.maxCostUsd ?? DEFAULT_MAX_COST_USD;
  // A request with no prompt and no Look is refused before any lookup; with a Look, the Look's own tuned
  // prompt (composition_recipe_json.base_prompt) is used — checked once the Look is loaded below.
  if (!requestPrompt && !body.dryRun && !(body.lookId && body.lookId.trim())) {
    return json(400, {
      error: "prompt_required",
      detail:
        "Grok video edit prompt is not configured. Pass a Look whose recipe carries a tuned base_prompt, or a prompt.",
    });
  }

  const { data: project, error: pErr } = await admin
    .from("video_projects")
    .select("id, artist_id, user_id, treatment_json")
    .eq("id", body.projectId)
    .maybeSingle();
  if (pErr) return json(500, { error: "project_query_failed", detail: pErr.message });
  if (!project || project.user_id !== userId || project.artist_id !== body.artistId) {
    return json(403, { error: "project_forbidden" });
  }
  const { data: artistRow } = await admin
    .from("artists")
    .select("id, identity_profile_json")
    .eq("id", body.artistId)
    .maybeSingle();
  const artistPolicy = ((artistRow?.identity_profile_json ?? {}) as { reference_policy?: ReferencePolicy }).reference_policy ?? null;
  const projectPolicy = ((project.treatment_json ?? {}) as { reference_policy?: ReferencePolicy }).reference_policy ?? null;
  const capability = getProviderCapability(XAI_VIDEO_EDIT_CAPABILITY_KEY, undefined, model);

  const { data: videoAsset, error: vErr } = await admin
    .from("project_assets")
    .select("id, user_id, project_id, file_url, asset_type")
    .eq("id", body.videoAssetId)
    .maybeSingle();
  if (vErr) return json(500, { error: "video_asset_query_failed", detail: vErr.message });
  if (!videoAsset || videoAsset.user_id !== userId || videoAsset.project_id !== body.projectId) {
    return json(403, { error: "not_owner" });
  }
  if (!videoAsset.file_url) return json(404, { error: "video_asset_not_resolvable" });

  const videoPath = videoAsset.file_url as string;
  const videoBuckets = [bucketForAssetType(String(videoAsset.asset_type ?? "")), ...VIDEO_BUCKETS];
  if (!videoPath.startsWith("https://")) {
    const videoAccess = await callerMayReadAny(admin, userId, videoBuckets, videoPath);
    if (!videoAccess.ok) {
      if (videoAccess.reason === "invalid_path") return json(400, { error: "invalid_storage_path" });
      if (videoAccess.reason === "lookup_failed") return json(500, { error: "storage_access_lookup_failed" });
      return json(403, { error: "storage_path_forbidden" });
    }
  }
  const videoUrl = videoPath.startsWith("https://")
    ? videoPath
    : await signStorage(
        admin,
        videoPath,
        videoBuckets,
      );
  if (!videoUrl) return json(404, { error: "video_asset_not_resolvable" });

  const { data: wardrobe, error: wErr } = await admin
    .from("character_features")
    .select("id, artist_id, label, file_url, storage_path, reference_images")
    .eq("id", body.wardrobeFeatureId)
    .maybeSingle();
  if (wErr) return json(500, { error: "wardrobe_query_failed", detail: wErr.message });
  if (!wardrobe || wardrobe.artist_id !== body.artistId) {
    return json(404, { error: "wardrobe_not_found" });
  }

  const referenceMode = body.referenceMode === "full_look" ? "full_look" : "flat";
  let garmentPaths: string[] = [];
  let referencePlan: Array<{ role: string; featureId: string | null; file: string }> = [];
  let lookPieces: Array<{ featureId: string; label: string; featureType: string; path: string | null }> = [];
  let lookSpec = "";
  let lookConstraints: string[] = [];
  let lookBasePrompt = "";
  let lookPromptVersion = "";
  let policyUsed: Required<ReferencePolicy>;
  const lookId = body.lookId?.trim() || null;
  if (lookId) {
    // Outfit from a composed Look — the Look truth hierarchy (outfit sheet → hero piece
    // primary refs → hero piece detail refs → other pieces → structured spec) is resolved
    // by _shared/lookReferences.ts from the Look recipe; nothing here is garment-specific.
    const { data: look, error: lErr } = await admin
      .from("artist_looks")
      .select("id, artist_id, name, composition_recipe_json, generated_storage_path")
      .eq("id", lookId)
      .maybeSingle();
    if (lErr) return json(500, { error: "look_query_failed", detail: lErr.message });
    if (!look || look.artist_id !== body.artistId) return json(404, { error: "look_not_found" });
    const recipe = (look.composition_recipe_json ?? {}) as {
      wardrobe_feature_ids?: unknown; hero_feature_id?: unknown; outfit_sheet_path?: unknown;
      reference_policy?: ReferencePolicy; constraints?: unknown; spec?: unknown;
      base_prompt?: unknown; prompt_version?: unknown;
    };
    // the Look's tuned prompt (2026-10-15): the recipe that won is data on the Look, so every caller — the app, an
    // agent, a script — runs the same prompt by passing only the Look
    if (typeof recipe.base_prompt === "string" && recipe.base_prompt.trim()) lookBasePrompt = recipe.base_prompt.trim();
    if (typeof recipe.prompt_version === "string" && recipe.prompt_version.trim()) lookPromptVersion = recipe.prompt_version.trim();
    policyUsed = resolveReferencePolicy(capability.maxReferenceImages, artistPolicy, projectPolicy, recipe.reference_policy, body.referencePolicy);
    const featureIds = Array.isArray(recipe.wardrobe_feature_ids)
      ? recipe.wardrobe_feature_ids.filter((x): x is string => typeof x === "string" && UUID_RE.test(x))
      : [];
    if (featureIds.length === 0) return json(400, { error: "look_has_no_wardrobe", detail: `Look "${look.name}" has no wardrobe_feature_ids` });
    if (!featureIds.includes(body.wardrobeFeatureId)) {
      return json(400, { error: "wardrobe_not_in_look", detail: "wardrobeFeatureId must be one of the Look's pieces" });
    }
    const heroFeatureId = typeof recipe.hero_feature_id === "string" && featureIds.includes(recipe.hero_feature_id) ? recipe.hero_feature_id : featureIds[0];
    const { data: pieces, error: pErr2 } = await admin
      .from("character_features")
      .select("id, artist_id, label, feature_type, file_url, storage_path, reference_images")
      .in("id", featureIds);
    if (pErr2) return json(500, { error: "wardrobe_query_failed", detail: pErr2.message });
    const byId = new Map((pieces ?? []).map((f) => [f.id as string, f]));
    const pieceInputs = featureIds.flatMap((fid) => {
      const f = byId.get(fid);
      if (!f || f.artist_id !== body.artistId) return [];
      return [{ featureId: fid, label: String(f.label ?? ""), featureType: String(f.feature_type ?? ""), refs: Array.isArray(f.reference_images) ? f.reference_images : [], fallbackPath: f.storage_path ?? f.file_url }];
    });
    const outfitSheetPath = typeof recipe.outfit_sheet_path === "string" && recipe.outfit_sheet_path ? recipe.outfit_sheet_path : (look.generated_storage_path ?? null);
    const ordered = orderLookReferences({ mode: referenceMode, outfitSheetPath, heroFeatureId, pieces: pieceInputs, policy: policyUsed });
    garmentPaths = ordered.paths;
    referencePlan = ordered.plan.map((p) => ({ role: p.role, featureId: p.featureId, file: p.path.split("/").pop() ?? p.path }));
    lookPieces = pieceInputs.map((p) => ({ featureId: p.featureId, label: p.label, featureType: p.featureType, path: ordered.plan.find((r) => r.featureId === p.featureId)?.path ?? null }));
    lookSpec = lookSpecificationText({ spec: recipe.spec, name: look.name }, pieceInputs);
    lookConstraints = Array.isArray(recipe.constraints) ? recipe.constraints.filter((c): c is string => typeof c === "string" && c.trim().length > 0) : [];
  } else {
    const refImages = Array.isArray(wardrobe.reference_images) ? wardrobe.reference_images : [];
    const fallback = wardrobe.storage_path ?? wardrobe.file_url;
    policyUsed = resolveReferencePolicy(capability.maxReferenceImages, artistPolicy, projectPolicy, body.referencePolicy);
    garmentPaths = referenceMode === "full_look"
      ? pickGrokGarmentReferencePaths(refImages, null, Math.min(policyUsed.primaryPieceRefs, policyUsed.maxRefs))
      : pickGrokVideoEditReferencePaths(refImages, fallback, 1);
    referencePlan = garmentPaths.map((p) => ({ role: "primary_piece", featureId: body.wardrobeFeatureId, file: p.split("/").pop() ?? p }));
  }
  // the request's prompt wins; otherwise the Look's tuned prompt; a billed run never goes out with neither
  const resolved = resolveGrokEditPrompt({ requestPrompt, lookBasePrompt, dryRun: body.dryRun, requestVersion: body.promptVersion, lookVersion: lookPromptVersion });
  if (!resolved.ok) {
    return json(400, {
      error: "prompt_required",
      detail: "This Look has no tuned base_prompt in its recipe and the request carries no prompt.",
    });
  }
  const promptSource = resolved.source;
  const effectivePrompt = resolved.prompt;
  // Prompt composition: the Look's hard construction constraints go FIRST (the mechanism that
  // took the hook hit rate from 1/5 to 4/4 on 2026-09-21), the structured Look specification
  // LAST. Both are Look data; the client's prompt is the body in between.
  const composedPrompt = lookSpec
    ? `${composeConstraintsFirst(lookConstraints, effectivePrompt)} ${lookSpec}`
    : composeConstraintsFirst(lookConstraints, effectivePrompt);
  // Provider prompt limit (capability config): fail closed with the composed length so the
  // caller can shorten its prompt — the provider rejects it anyway (unbilled), but without saying
  // how much of the length is Look data.
  if (capability.maxPromptChars != null && composedPrompt.length > capability.maxPromptChars) {
    return json(400, {
      error: "prompt_too_long",
      composedPromptChars: composedPrompt.length,
      maxPromptChars: capability.maxPromptChars,
      lookConstraintsChars: composeConstraintsFirst(lookConstraints, "").length,
      lookSpecChars: lookSpec.length,
      clientPromptChars: effectivePrompt.length,
    });
  }
  const referenceUrls: string[] = [];
  for (const p of garmentPaths) {
    const signed = await signStorage(admin, p, IMAGE_BUCKETS);
    if (signed) referenceUrls.push(signed);
  }
  if (referenceUrls.length === 0) return json(404, { error: "wardrobe_no_signable_image" });

  const xaiBody = buildGrokVideoEditXaiBody({
    model,
    prompt: composedPrompt,
    videoUrl,
    referenceUrls,
  });

  const promptVersion = resolved.version;
  const plan = {
    lane: "architecture_c_grok_video_edit",
    model,
    endpoint: `${XAI_BASE_URL}/videos/edits`,
    videoAssetId: body.videoAssetId,
    wardrobeFeatureId: body.wardrobeFeatureId,
    referenceMode,
    lookId,
    lookPieces: lookPieces.map((p) => ({ featureId: p.featureId, label: p.label, featureType: p.featureType, file: p.path?.split("/").pop() ?? null })),
    referencePlan,
    referencePolicy: policyUsed,
    providerCapability: { key: XAI_VIDEO_EDIT_CAPABILITY_KEY, ...capability },
    promptComposition: { constraintsFirst: lookConstraints, lookSpecification: lookSpec || null },
    garmentPathsUsed: garmentPaths,
    garmentFilenames: garmentPaths.map((p) => p.split("/").pop() ?? p),
    estimatedCostUsd: estimateCostUsd(model, 4.5),
    maxCostUsd,
    promptVersion,
    promptSource,
    prompt: composedPrompt,
    referenceCount: referenceUrls.length,
    xaiRequestBody: redactSignedUrls(xaiBody),
  };

  {
    const specBlocked = await blockWithoutCurrentSpec(userClient, specGateCallFromBody(body as unknown as Record<string, unknown>, body.projectId, body.shotId ?? null));
    if (specBlocked) return json(specBlocked.status, specBlocked.body);
  }

  if (body.dryRun) return json(200, { dryRun: true, billed: false, ...plan });

  if (plan.estimatedCostUsd !== 0) {
    const blocked = await blockUnconfirmedModel(userClient, {
      endpoint: "grok-video-edit-proxy",
      model,
      projectId: body.projectId,
      shotId: body.shotId ?? null,
      jobKind: "motion",
      dryRun: false,
      estimatedUsd: plan.estimatedCostUsd,
      cutKey: cutKeyFromBody(body as unknown as Record<string, unknown>),
    });
    if (blocked) return json(blocked.status, blocked.body);
  }

  if (plan.estimatedCostUsd > maxCostUsd) {
    return json(400, {
      error: "cost_ceiling_exceeded",
      detail: `Estimated $${plan.estimatedCostUsd} exceeds maxCostUsd $${maxCostUsd}`,
      ...plan,
    });
  }

  const submitRes = await fetch(`${XAI_BASE_URL}/videos/edits`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${xaiKey}` },
    body: JSON.stringify(xaiBody),
  });
  const submitPayload = await readJsonSafe(submitRes);
  const requestId = extractRequestId(submitPayload);
  const accepted = submitRes.ok && !!requestId;
  if (!accepted) {
    return json(200, {
      ...plan,
      billed: false,
      submit: { httpStatus: submitRes.status, accepted: false, payload: submitPayload },
    });
  }

  const pollStart = Date.now();
  let finalPayload: unknown = null;
  let finalStatus = "unknown";
  while (Date.now() - pollStart < POLL_TIMEOUT_MS) {
    const pollRes = await fetch(`${XAI_BASE_URL}/videos/${requestId}`, {
      headers: { Authorization: `Bearer ${xaiKey}` },
    });
    finalPayload = await readJsonSafe(pollRes);
    finalStatus = String((finalPayload as Record<string, unknown>)?.status ?? "unknown");
    if (finalStatus === "done" || finalStatus === "failed" || finalStatus === "expired") break;
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }

  const outputUrl = finalStatus === "done" ? extractVideoUrl(finalPayload) : null;
  const actualCostUsd = costFromTicks(finalPayload);

  let storedPath: string | null = null;
  let assetId: string | null = null;
  let byteLength: number | null = null;
  let persistError: string | null = null;

  if (outputUrl) {
    const dl = await fetch(outputUrl);
    if (dl.ok) {
      const bytes = new Uint8Array(await dl.arrayBuffer());
      byteLength = bytes.length;
      storedPath = `${userId}/${body.projectId}/grok-video-edit/${requestId}.mp4`;
      const { error: upErr } = await admin.storage
        .from("project-clips")
        .upload(storedPath, bytes, { contentType: "video/mp4", upsert: true });
      if (upErr) {
        persistError = `storage_upload: ${upErr.message}`;
      } else {
        const insertRow = buildGrokVideoEditAssetInsert({
          userId,
          projectId: body.projectId,
          videoAssetId: body.videoAssetId,
          wardrobeFeatureId: body.wardrobeFeatureId,
          storedPath,
          shotId: body.shotId,
          requestId,
          model,
          actualCostUsd,
          finalStatus,
          byteLength,
          promptVersion,
          referenceMode,
          lookId,
          promptSource,
          composedPrompt,
          referenceFiles: garmentPaths.map((p) => p.split("/").pop() ?? p),
        });
        Object.assign(insertRow.metadata_json, specFieldsFromBody(body as unknown as Record<string, unknown>));
        const { data: assetRow, error: assetErr } = await admin
          .from("project_assets")
          .insert(insertRow)
          .select("id")
          .single();
        if (!assetErr && assetRow) assetId = assetRow.id as string;
        else persistError = `project_assets_insert: ${assetErr?.message ?? "no_row"}`;
      }
    }
  }

  let previewUrl: string | null = null;
  if (storedPath) {
    const { data: signed } = await admin.storage
      .from("project-clips")
      .createSignedUrl(storedPath, OUTPUT_SIGN_TTL);
    previewUrl = signed?.signedUrl ?? null;
  }

  return json(200, {
    ...plan,
    billed: true,
    submit: { httpStatus: submitRes.status, accepted: true, requestId },
    finalStatus,
    actualCostUsd,
    assetId,
    persistError,
    output: {
      storedBucket: storedPath ? "project-clips" : null,
      storedPath,
      previewUrl,
      byteLength,
    },
  });
});
