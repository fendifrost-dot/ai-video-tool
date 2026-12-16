// AVT edge function — veo-image-to-video
//
// Veo 3.1 image-to-video through Control Center video-providers-veo-generate.
// One starting image (a project_assets id), 9:16 or 16:9, a dry run, and a cost estimate.
// dryRun: true checks the asset and answers with the plan. It does not sign a URL,
// write a job, or call Control Center.
// A paid call is refused until Fendi has confirmed this model for the project or the shot
// (avt_model_choice_get / avt_model_choice_record). The function does not treat Veo as
// the only route. It is the route for this model.
//
// The clip is saved later by provider-jobs-tick / ingest-provider-job. A clip over the
// edge response cap needs Control Center to return deliveryUrl (see _shared/veoDelivery.ts).
// AVT calls Control Center directly. It does not hop through proxy-provider-call.
//
// Request:
//   { projectId, assetId, prompt, shotId?, aspectRatio?: "9:16" | "16:9",
//     resolution?: "720p" | "1080p", duration?: 4 | 6 | 8, dryRun?: boolean }
//
// Auth: user JWT. Required secrets: SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY, CONTROL_CENTER_URL, AVT_PROXY_KEY.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { callControlCenter, controlCenterConfig } from "../_shared/controlCenterClient.ts";
import { blockUnconfirmedModel, decideModelChoice, loadActiveModelChoices } from "../_shared/modelChoice.ts";
import { planVeoImageToVideo, veoGenerateBody, type VeoImagePlan } from "./plan.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BUCKETS = ["project-references", "project-clips", "project-exports"] as const;

type Body = {
  projectId: string;
  /** project_assets id of the starting image. */
  assetId: string;
  prompt: string;
  shotId?: string;
  aspectRatio?: "9:16" | "16:9";
  resolution?: "720p" | "1080p";
  /** 1080p is only valid at 8 seconds. */
  duration?: 4 | 6 | 8;
  dryRun?: boolean;
};

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isStartingImage(row: { asset_type?: string | null; file_url?: string | null; metadata_json?: { mime_type?: string } | null }): boolean {
  const mime = row.metadata_json?.mime_type ?? "";
  if (mime.startsWith("video/")) return false;
  if (mime.startsWith("image/")) return true;
  const path = row.file_url ?? "";
  if (/\.(mp4|mov|webm|m4v)$/i.test(path)) return false;
  if (/\.(png|jpe?g|webp|gif)$/i.test(path)) return true;
  const type = row.asset_type ?? "";
  return type.includes("image");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return json(500, { ok: false, error: "server_misconfigured" });

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) return json(401, { ok: false, error: "missing_bearer" });
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) return json(401, { ok: false, error: "unauthenticated" });
  if ((userData.user as { is_anonymous?: boolean }).is_anonymous === true) {
    return json(403, { ok: false, error: "sign_in_required", detail: "Sign in to generate." });
  }
  const userId = userData.user.id;

  let raw: Body;
  try {
    raw = await req.json();
  } catch {
    return json(400, { ok: false, error: "invalid_json" });
  }
  const planned = planVeoImageToVideo(raw);
  if (!planned.ok) return json(400, { ok: false, error: planned.error, detail: planned.detail, billed: false });
  const plan: VeoImagePlan = planned.plan;

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const { data: project, error: projectErr } = await admin.from("video_projects").select("id, user_id").eq("id", plan.projectId).maybeSingle();
  if (projectErr) return json(500, { ok: false, error: "project_query_failed", detail: projectErr.message, billed: false });
  if (!project || project.user_id !== userId) return json(403, { ok: false, error: "project_forbidden", billed: false });

  const { data: asset, error: assetErr } = await admin
    .from("project_assets")
    .select("id, project_id, file_url, asset_type, metadata_json")
    .eq("id", plan.assetId)
    .maybeSingle();
  if (assetErr) return json(500, { ok: false, error: "asset_query_failed", detail: assetErr.message, billed: false });
  if (!asset || asset.project_id !== plan.projectId) {
    return json(404, { ok: false, error: "asset_not_found", detail: "The starting image is not an asset on this project. Nothing was sent.", billed: false });
  }
  if (!asset.file_url || !isStartingImage(asset)) {
    return json(400, { ok: false, error: "not_an_image", detail: "Veo image-to-video starts from an image asset. Nothing was sent.", billed: false });
  }

  const choiceCall = {
    endpoint: "veo-image-to-video",
    model: plan.model,
    projectId: plan.projectId,
    shotId: plan.shotId,
    jobKind: "motion" as const,
    dryRun: false,
    estimatedUsd: plan.estimatedUsd,
  };

  if (plan.dryRun) {
    const loaded = await loadActiveModelChoices(userClient, plan.projectId);
    const decided = loaded.ok ? decideModelChoice(loaded.rows, choiceCall) : { ok: false as const, detail: loaded.error };
    return json(200, {
      ok: true,
      dryRun: true,
      billed: false,
      ...plan,
      referenceImageUrl: null,
      modelChoice: decided.ok ? { confirmed: true, model: decided.matched } : { confirmed: false, detail: decided.detail },
    });
  }

  const blocked = await blockUnconfirmedModel(userClient, choiceCall);
  if (blocked) return json(blocked.status, blocked.body);

  const meta = (asset.metadata_json ?? {}) as { bucket?: string };
  const preferred = typeof meta.bucket === "string" ? meta.bucket : "project-references";
  const buckets = [preferred, ...BUCKETS.filter((bucket) => bucket !== preferred)];
  let signedUrl: string | null = null;
  for (const bucket of buckets) {
    const signed = await userClient.storage.from(bucket).createSignedUrl(asset.file_url, 3600);
    if (signed.data?.signedUrl) {
      signedUrl = signed.data.signedUrl;
      break;
    }
  }
  if (!signedUrl) {
    return json(400, { ok: false, error: "asset_sign_failed", detail: "The starting image could not be signed. Nothing was sent.", billed: false });
  }

  const ccBody = veoGenerateBody(plan, signedUrl, userId);
  const { data: job, error: jobErr } = await userClient
    .from("provider_jobs")
    .insert({
      user_id: userId,
      project_id: plan.projectId,
      provider: "veo",
      status: "queued",
      request_payload_json: {
        promptText: plan.prompt,
        mode: "image_to_video",
        modelVariant: plan.model,
        duration: plan.duration,
        aspectRatio: plan.aspectRatio,
        resolution: plan.resolution,
        shotId: plan.shotId,
        referenceImagePath: asset.file_url,
        settings: { route: "veo_image_to_video", model: plan.model, asset_id: plan.assetId },
      },
    })
    .select("id")
    .single();
  if (jobErr || !job) {
    return json(500, { ok: false, error: "job_record_failed", detail: jobErr?.message ?? "no row", billed: false });
  }
  const rowId = String(job.id);

  const cc = controlCenterConfig();
  if (!cc) {
    await userClient.from("provider_jobs").update({ status: "failed", error_text: "control_center_not_configured" }).eq("id", rowId);
    return json(503, { ok: false, error: "control_center_not_configured", detail: "CONTROL_CENTER_URL and AVT_PROXY_KEY must be set. Nothing was billed.", jobId: rowId, billed: false });
  }

  let result;
  try {
    result = await callControlCenter(cc, { endpoint: plan.endpoint, body: ccBody });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await userClient.from("provider_jobs").update({ status: "failed", error_text: message.slice(0, 500) }).eq("id", rowId);
    return json(502, { ok: false, error: "provider_refused", detail: message, jobId: rowId, billed: false });
  }
  const payload = result.payload;
  const providerJobId = typeof payload.providerJobId === "string" ? payload.providerJobId : typeof payload.jobId === "string" ? payload.jobId : "";
  if (!result.httpStatus || result.httpStatus >= 400 || payload.ok === false || !providerJobId) {
    const detail = String(payload.errorMessage ?? payload.error ?? payload.detail ?? `HTTP ${result.httpStatus}`).slice(0, 500);
    await userClient.from("provider_jobs").update({ status: "failed", error_text: detail, response_payload_json: payload }).eq("id", rowId);
    return json(502, { ok: false, error: "provider_refused", detail, jobId: rowId, billed: false, ...plan });
  }
  await userClient.from("provider_jobs").update({
    external_job_id: providerJobId,
    status: payload.status === "running" ? "running" : "queued",
    response_payload_json: payload,
  }).eq("id", rowId);

  return json(200, {
    ok: true,
    dryRun: false,
    billed: true,
    jobId: rowId,
    providerJobId,
    model: plan.model,
    estimatedUsd: plan.estimatedUsd,
    aspectRatio: plan.aspectRatio,
    resolution: plan.resolution,
    duration: plan.duration,
    ingestNote: plan.ingestNote,
  });
});
