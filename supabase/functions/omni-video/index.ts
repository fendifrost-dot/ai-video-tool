// AVT edge function — omni-video
//
// Google Gemini Omni 1.2 Flash video (gemini-omni-1.2-flash) through Control Center
// (video-providers-omni-generate), which holds Frost_Gemini. Not Runway's gemini_omni_flash_1.1
// and not Veo: another model id is refused, never rewritten, and a failure here never falls
// over to Veo (or the other way round).
//
// What it makes, by what is sent:
//   prompt only                         text-to-video
//   startAssetId (or assetId, lookId)   image-to-video from that start frame
//   + endAssetId (or endLookId)         start and end frame (3 to 10 s)
//   referenceAssetIds (up to 6)         reference-to-video (not with a start frame)
//   continueFromJobId                   extends an earlier Omni job of this project from its end
//                                       (3 to 10 s a turn, 30 s in all)
//   videoAssetId                        video-to-video edit of that project clip (3 to 15 s;
//                                       source at most 15 s and 15 MB). Optional reference
//                                       images. Not with a start/end frame or a continuation.
// To continue from a clip of another model, send its last frame as the start image and name the
// clip in continuesAssetId; the job records it.
//
// dryRun: true checks every asset and the earlier job, returns the exact request (images and the
// source video shown by their asset id), the price, whether Control Center and Frost_Gemini are
// set, and the model confirmation. It signs nothing, writes nothing and calls Google for nothing.
// A paid call is refused (MODEL_NOT_CONFIRMED) until Fendi has confirmed gemini-omni-1.2-flash
// for the project or the shot. A Veo confirmation does not count.
//
// The job is written before the call (provider "gemini", external_job_id "gemini-omni:<id>").
// provider-jobs-tick polls Control Center, files the clip through _shared/ingestClip.ts and puts
// it on its shot unselected (the shot's chosen clip is not replaced).
//
// Request:
//   { projectId, prompt, model: "gemini-omni-1.2-flash", shotId?, aspectRatio?: "9:16" | "16:9",
//     resolution?: "360p" | "720p" | "1080p" | "4k", duration?: 3..15 (default 8),
//     startAssetId?, lookId?, endAssetId?, endLookId?, referenceAssetIds?, continueFromJobId?,
//     continuesAssetId?, videoAssetId?, dryRun? }
//
// Auth: user JWT. Secrets: SUPABASE_URL, SUPABASE_ANON_KEY, CONTROL_CENTER_URL, AVT_PROXY_KEY.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {
  blockUnconfirmedModel,
  cutKeyFromBody,
  decideModelChoice,
  loadActiveModelChoices,
} from "../_shared/modelChoice.ts";
import { blockWithoutCurrentSpec, specFieldsFromBody, specGateCallFromBody } from "../_shared/shotSpecGate.ts";
import {
  OMNI_CC_PROXY_KEY,
  OMNI_CC_URL_KEY,
  OMNI_ROUTE,
  buildOmniBody,
  interactionIdOf,
  isOmniJobId,
  OMNI_VIDEO_MAX_BYTES,
  planOmniVideo,
  type OmniImage,
  type OmniPlan,
  type OmniVideo,
  type OmniVideoMime,
} from "../_shared/geminiOmni.ts";
import { fetchOmniVideo, probeOmniKey, submitOmniVideo } from "../_shared/geminiOmniClient.ts";
import { controlCenterConfig } from "../_shared/controlCenterClient.ts";
import { fetchStartFrame } from "../_shared/vertexVeoClient.ts";
import {
  isStartImage,
  omniVideoMimeOf,
  readOmniRequest,
  secondsOfAsset,
  secondsOfOmniJob,
} from "./plan.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BUCKETS = ["project-references", "project-clips", "project-exports"] as const;
const ENDPOINT = "omni-video";

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

type ImageSource = {
  role: "start" | "end" | "reference";
  assetId?: string;
  lookId?: string;
  path: string;
  buckets: string[];
};

type VideoSource = {
  assetId: string;
  path: string;
  buckets: string[];
  mimeType: OmniVideoMime;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !anonKey) return json(500, { ok: false, error: "server_misconfigured" });

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.toLowerCase().startsWith("bearer "))
    return json(401, { ok: false, error: "missing_bearer" });
  const db = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userErr } = await db.auth.getUser();
  if (userErr || !userData?.user) return json(401, { ok: false, error: "unauthenticated" });
  if ((userData.user as { is_anonymous?: boolean }).is_anonymous === true) {
    return json(403, { ok: false, error: "sign_in_required", detail: "Sign in to generate." });
  }
  const userId = userData.user.id;

  let raw: Record<string, unknown>;
  try {
    const parsed = await req.json();
    raw = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return json(400, { ok: false, error: "invalid_json" });
  }
  const read = readOmniRequest(raw);
  if (!read.ok)
    return json(400, { ok: false, error: read.error, detail: read.detail, billed: false });
  const request = read.request;
  let plan: OmniPlan = read.plan;
  const fail = (status: number, error: string, detail: string) =>
    json(status, { ok: false, error, detail, billed: false });

  // Row-level security limits every read below to the caller's own rows.
  const { data: project, error: projectErr } = await db
    .from("video_projects")
    .select("id, user_id")
    .eq("id", request.projectId)
    .maybeSingle();
  if (projectErr) return fail(500, "project_query_failed", projectErr.message);
  if (!project || project.user_id !== userId)
    return fail(403, "project_forbidden", "The project is not yours. Nothing was sent.");

  // --- the images ---------------------------------------------------------------------------------------------
  const sources: ImageSource[] = [];
  const assetIds: { id: string; role: ImageSource["role"] }[] = [
    ...(request.startAssetId ? [{ id: request.startAssetId, role: "start" as const }] : []),
    ...(request.endAssetId ? [{ id: request.endAssetId, role: "end" as const }] : []),
    ...request.referenceAssetIds.map((id) => ({ id, role: "reference" as const })),
  ];
  if (assetIds.length) {
    const { data: rows, error } = await db
      .from("project_assets")
      .select("id, project_id, file_url, asset_type, metadata_json")
      .in(
        "id",
        assetIds.map((a) => a.id),
      );
    if (error) return fail(500, "asset_query_failed", error.message);
    for (const want of assetIds) {
      const row = (rows ?? []).find((r) => r.id === want.id);
      if (!row || row.project_id !== request.projectId) {
        return fail(
          404,
          "asset_not_found",
          `The ${want.role} image ${want.id} is not an asset on this project. Nothing was sent.`,
        );
      }
      if (!row.file_url || !isStartImage(row as never)) {
        return fail(
          400,
          "not_an_image",
          `The ${want.role} image ${want.id} is not a JPEG or PNG image asset. Nothing was sent.`,
        );
      }
      const meta = (row.metadata_json ?? {}) as { bucket?: string };
      const preferred = typeof meta.bucket === "string" ? meta.bucket : "project-references";
      sources.push({
        role: want.role,
        assetId: row.id,
        path: row.file_url,
        buckets: [preferred, ...BUCKETS.filter((b) => b !== preferred)],
      });
    }
  }
  for (const [role, lookId] of [
    ["start", request.startLookId],
    ["end", request.endLookId],
  ] as const) {
    if (!lookId) continue;
    const { data: look, error } = await db
      .from("artist_looks")
      .select("id, generated_storage_path")
      .eq("id", lookId)
      .maybeSingle();
    if (error) return fail(500, "look_query_failed", error.message);
    if (!look?.generated_storage_path)
      return fail(
        404,
        "look_not_found",
        `The ${role} look is not yours or has no rendered picture. Nothing was sent.`,
      );
    sources.push({
      role,
      lookId: look.id,
      path: look.generated_storage_path,
      buckets: ["look-composites"],
    });
  }

  // --- a video edit: the source clip -------------------------------------------------------------------------
  let videoSource: VideoSource | null = null;
  if (request.videoAssetId) {
    const { data: row, error } = await db
      .from("project_assets")
      .select("id, project_id, file_url, asset_type, metadata_json, duration_seconds, size_bytes")
      .eq("id", request.videoAssetId)
      .maybeSingle();
    if (error) return fail(500, "asset_query_failed", error.message);
    if (!row || row.project_id !== request.projectId) {
      return fail(
        404,
        "asset_not_found",
        `The source video ${request.videoAssetId} is not an asset on this project. Nothing was sent.`,
      );
    }
    const mimeType = omniVideoMimeOf(row as never);
    if (!row.file_url || !mimeType) {
      return fail(
        400,
        "not_a_video",
        `The source video ${request.videoAssetId} is not an MP4, QuickTime or WebM video asset. Nothing was sent.`,
      );
    }
    const sizeBytes = typeof row.size_bytes === "number" ? row.size_bytes : null;
    if (sizeBytes != null && sizeBytes > OMNI_VIDEO_MAX_BYTES) {
      return fail(
        400,
        "video_too_large",
        `The source video is over ${Math.round(OMNI_VIDEO_MAX_BYTES / 1048576)} MB. Nothing was sent.`,
      );
    }
    const seconds = secondsOfAsset(row as never);
    const again = planOmniVideo({
      model: plan.model,
      prompt: plan.prompt,
      duration: plan.durationSeconds,
      aspectRatio: plan.aspectRatio,
      resolution: plan.resolution,
      hasVideo: true,
      videoInputSeconds: seconds,
      referenceCount: request.referenceAssetIds.length,
    });
    if (!again.ok) return fail(400, again.error, again.detail);
    plan = again.plan;
    const meta = (row.metadata_json ?? {}) as { bucket?: string };
    const preferred = typeof meta.bucket === "string" ? meta.bucket : "project-clips";
    videoSource = {
      assetId: row.id,
      path: row.file_url,
      buckets: [preferred, ...BUCKETS.filter((b) => b !== preferred)],
      mimeType,
    };
  }

  // --- an extension: the earlier Omni job --------------------------------------------------------------------
  let previousInteractionId: string | null = null;
  let previousSeconds: number | null = null;
  if (request.continueFromJobId) {
    const { data: prior, error } = await db
      .from("provider_jobs")
      .select("id, project_id, provider, status, external_job_id, request_payload_json")
      .eq("id", request.continueFromJobId)
      .maybeSingle();
    if (error) return fail(500, "job_query_failed", error.message);
    const payload = (prior?.request_payload_json ?? {}) as Record<string, unknown>;
    const route = ((payload.settings ?? {}) as Record<string, unknown>).route;
    if (!prior || prior.project_id !== request.projectId)
      return fail(
        404,
        "continue_job_not_found",
        "The job to extend is not on this project. Nothing was sent.",
      );
    if (route !== OMNI_ROUTE || !isOmniJobId(prior.external_job_id)) {
      return fail(
        400,
        "continue_job_not_omni",
        "Only an earlier Gemini Omni job can be extended this way. For another model's clip, send its last frame as the start image. Nothing was sent.",
      );
    }
    if (prior.status !== "succeeded")
      return fail(
        409,
        "continue_job_not_finished",
        `The job to extend is ${prior.status}, not finished. Nothing was sent.`,
      );
    previousInteractionId = interactionIdOf(prior.external_job_id);
    previousSeconds = secondsOfOmniJob(payload);
    const again = planOmniVideo({
      model: plan.model,
      prompt: plan.prompt,
      duration: plan.durationSeconds,
      aspectRatio: plan.aspectRatio,
      resolution: plan.resolution,
      continues: true,
      continuesSeconds: previousSeconds,
    });
    if (!again.ok) return fail(400, again.error, again.detail);
    plan = again.plan;
  }

  const cc = controlCenterConfig();
  const choiceCall = {
    endpoint: ENDPOINT,
    model: plan.model,
    projectId: request.projectId,
    shotId: request.shotId,
    jobKind: "motion" as const,
    dryRun: false,
    estimatedUsd: plan.estimatedUsd,
    cutKey: cutKeyFromBody(raw as Record<string, unknown>),
  };

  {
    const specBlocked = await blockWithoutCurrentSpec(db, specGateCallFromBody(raw as Record<string, unknown>, request.projectId, request.shotId));
    if (specBlocked) return json(specBlocked.status, specBlocked.body);
  }

  if (request.dryRun) {
    const loaded = await loadActiveModelChoices(db, request.projectId);
    const decided = loaded.ok
      ? decideModelChoice(loaded.rows, choiceCall)
      : { ok: false as const, detail: loaded.error };
    const marker = (s: ImageSource): OmniImage => ({
      base64: `<${s.role} image: ${s.assetId ? `asset ${s.assetId}` : `look ${s.lookId}`}>`,
      mimeType: "image/jpeg",
    });
    const body = buildOmniBody(
      plan,
      {
        start: sources.find((s) => s.role === "start")
          ? marker(sources.find((s) => s.role === "start")!)
          : null,
        end: sources.find((s) => s.role === "end")
          ? marker(sources.find((s) => s.role === "end")!)
          : null,
        references: sources.filter((s) => s.role === "reference").map(marker),
        video: videoSource
          ? {
              base64: `<video: asset ${videoSource.assetId}>`,
              mimeType: videoSource.mimeType,
            }
          : null,
      },
      previousInteractionId,
    );
    const probe = cc
      ? await probeOmniKey(cc)
      : {
          keyConfigured: false,
          keyMissing: [OMNI_CC_URL_KEY, OMNI_CC_PROXY_KEY],
        };
    return json(200, {
      ok: true,
      dryRun: true,
      billed: false,
      ...plan,
      projectId: request.projectId,
      shotId: request.shotId,
      continueFromJobId: request.continueFromJobId,
      continuesAssetId: request.continuesAssetId,
      videoAssetId: request.videoAssetId,
      totalSeconds:
        previousSeconds != null ? previousSeconds + plan.durationSeconds : plan.durationSeconds,
      request: body,
      keyConfigured: probe.keyConfigured,
      keyMissing: probe.keyMissing,
      ...(probe.detail ? { keyProbeDetail: probe.detail } : {}),
      modelChoice: decided.ok
        ? { confirmed: true, model: decided.matched }
        : { confirmed: false, detail: decided.detail },
      notes: [
        "Mime types in this dry run are placeholders for images; the paid call sends each file's own JPEG or PNG type. A source video is shown by its asset id and sends its own MP4, QuickTime or WebM type.",
        "Omni generates audio by default and has no switch for it: say so in the prompt if you want none.",
        "Omni may cut between shots unless the prompt asks for a single continuous shot.",
      ],
    });
  }

  const blocked = await blockUnconfirmedModel(db, choiceCall);
  if (blocked) return json(blocked.status, blocked.body);
  if (!cc)
    return json(503, {
      ok: false,
      error: "control_center_not_configured",
      detail:
        "Gemini Omni needs CONTROL_CENTER_URL and AVT_PROXY_KEY in AVT's Lovable Cloud secrets so AVT can reach Control Center. The Gemini key stays on Control Center as Frost_Gemini. Nothing was sent.",
      missing: [OMNI_CC_URL_KEY, OMNI_CC_PROXY_KEY],
      billed: false,
    });

  // --- image bytes -------------------------------------------------------------------------------------------
  const fetched: { source: ImageSource; image: OmniImage }[] = [];
  for (const source of sources) {
    let signedUrl: string | null = null;
    for (const bucket of source.buckets) {
      const signed = await db.storage.from(bucket).createSignedUrl(source.path, 600);
      if (signed.data?.signedUrl) {
        signedUrl = signed.data.signedUrl;
        break;
      }
    }
    if (!signedUrl)
      return fail(
        400,
        "asset_sign_failed",
        `The ${source.role} image could not be signed. Nothing was sent.`,
      );
    const frame = await fetchStartFrame(signedUrl, fetch, "Gemini Omni");
    if (!frame.ok) return fail(400, frame.error, frame.detail);
    fetched.push({ source, image: { base64: frame.base64, mimeType: frame.mimeType } });
  }
  const startImage = fetched.find((f) => f.source.role === "start")?.image ?? null;
  const endImage = fetched.find((f) => f.source.role === "end")?.image ?? null;
  const references = fetched.filter((f) => f.source.role === "reference").map((f) => f.image);

  let sourceVideo: OmniVideo | null = null;
  if (videoSource) {
    let signedUrl: string | null = null;
    for (const bucket of videoSource.buckets) {
      const signed = await db.storage.from(bucket).createSignedUrl(videoSource.path, 600);
      if (signed.data?.signedUrl) {
        signedUrl = signed.data.signedUrl;
        break;
      }
    }
    if (!signedUrl)
      return fail(
        400,
        "asset_sign_failed",
        "The source video could not be signed. Nothing was sent.",
      );
    const clip = await fetchOmniVideo(signedUrl, videoSource.mimeType, fetch);
    if (!clip.ok) return fail(400, clip.error, clip.detail);
    sourceVideo = { base64: clip.base64, mimeType: clip.mimeType };
  }

  // --- write ahead, then the paid call -----------------------------------------------------------------------
  const startSource = sources.find((s) => s.role === "start");
  const totalSeconds =
    previousSeconds != null ? previousSeconds + plan.durationSeconds : plan.durationSeconds;
  const { data: job, error: jobErr } = await db
    .from("provider_jobs")
    .insert({
      user_id: userId,
      project_id: request.projectId,
      provider: "gemini",
      status: "queued",
      request_payload_json: {
        promptText: plan.prompt,
        mode: plan.mode,
        modelVariant: plan.model,
        duration: plan.durationSeconds,
        aspectRatio: plan.aspectRatio,
        resolution: plan.resolution,
        shotId: request.shotId,
        ...specFieldsFromBody(raw as Record<string, unknown>),
        referenceImagePath: startSource?.path ?? null,
        settings: {
          route: OMNI_ROUTE,
          // provider-jobs-tick moves only jobs that carry a batchRun: it polls Control Center, files the clip and puts it
          // on its shot unselected (alternate), so nothing already chosen for the shot is replaced.
          batchRun: "storyboard",
          alternate: true,
          model: plan.model,
          provider: "google",
          start_asset_id: request.startAssetId,
          start_look_id: request.startLookId,
          end_asset_id: request.endAssetId,
          end_look_id: request.endLookId,
          reference_asset_ids: request.referenceAssetIds,
          video_asset_id: request.videoAssetId,
          continuation: request.continueFromJobId
            ? { kind: "omni_extend", jobId: request.continueFromJobId }
            : request.continuesAssetId
              ? {
                  kind: "last_frame",
                  assetId: request.continuesAssetId,
                  startAssetId: request.startAssetId,
                }
              : null,
          totalSeconds,
          estimatedUsd: plan.estimatedUsd,
        },
      },
    })
    .select("id")
    .single();
  if (jobErr || !job) return fail(500, "job_record_failed", jobErr?.message ?? "no row");
  const rowId = String(job.id);

  let submitted: { jobId: string; interactionId: string; status: string };
  try {
    submitted = await submitOmniVideo(
      cc,
      plan,
      { start: startImage, end: endImage, references, video: sourceVideo },
      previousInteractionId,
      {
        avt_user_id: userId,
        avt_project_id: request.projectId,
        avt_shot_id: request.shotId,
        jobRowId: rowId,
      },
    );
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    const message = aborted
      ? "Control Center did not answer within 125 s. No interaction id came back, so AVT cannot poll it; Google may still have made and billed the clip."
      : error instanceof Error
        ? error.message
        : String(error);
    await db
      .from("provider_jobs")
      .update({ status: "failed", error_text: message.slice(0, 500) })
      .eq("id", rowId);
    return json(502, {
      ok: false,
      error: aborted ? "provider_timeout" : "provider_refused",
      detail: message,
      jobId: rowId,
      billed: aborted ? "unknown" : false,
    });
  }

  await db
    .from("provider_jobs")
    .update({
      external_job_id: submitted.jobId,
      status: "queued",
      response_payload_json: {
        ok: true,
        geminiOmni: true,
        provider: "gemini",
        providerJobId: submitted.jobId,
        status: "queued",
        providerStatus: submitted.status,
        model: plan.model,
      },
    })
    .eq("id", rowId);

  return json(200, {
    ok: true,
    dryRun: false,
    billed: true,
    jobId: rowId,
    providerJobId: submitted.jobId,
    status: "queued",
    model: plan.model,
    mode: plan.mode,
    estimatedUsd: plan.estimatedUsd,
    aspectRatio: plan.aspectRatio,
    resolution: plan.resolution,
    duration: plan.durationSeconds,
    totalSeconds,
    provider: "gemini",
  });
});
