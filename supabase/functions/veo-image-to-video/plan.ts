// Veo 3.1 image-to-video. Pure: the request, the price, and what a dry run returns.
// The paid call is index.ts. The model is not approved here; the caller must already
// have Fendi's confirmation for veo-3.1-generate-preview (or the alias veo-3.1).

export const VEO_MODEL = "veo-3.1-generate-preview";
export const VEO_ENDPOINT = "video-providers-veo-generate";
/** Control Center's estimate, the same figure Animate the plate uses. The provider's bill is authoritative. */
export const VEO_USD_PER_SECOND = 0.5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type VeoImagePlan = {
  projectId: string;
  shotId: string | null;
  assetId: string;
  prompt: string;
  aspectRatio: "9:16" | "16:9";
  resolution: "720p" | "1080p";
  duration: number;
  model: typeof VEO_MODEL;
  endpoint: typeof VEO_ENDPOINT;
  estimatedUsd: number;
  priceNote: string;
  ingestNote: string;
  dryRun: boolean;
};

export function planVeoImageToVideo(input: {
  projectId?: unknown;
  shotId?: unknown;
  assetId?: unknown;
  prompt?: unknown;
  aspectRatio?: unknown;
  resolution?: unknown;
  duration?: unknown;
  dryRun?: unknown;
}): { ok: true; plan: VeoImagePlan } | { ok: false; error: string; detail: string } {
  if (typeof input.projectId !== "string" || !UUID.test(input.projectId)) {
    return { ok: false, error: "missing_project_id", detail: "projectId is required" };
  }
  if (typeof input.assetId !== "string" || !UUID.test(input.assetId)) {
    return { ok: false, error: "missing_asset_id", detail: "assetId is the project_assets id of the starting image" };
  }
  let shotId: string | null = null;
  if (input.shotId != null && input.shotId !== "") {
    if (typeof input.shotId !== "string" || !UUID.test(input.shotId)) {
      return { ok: false, error: "bad_shot_id", detail: "shotId, when sent, is a shots id" };
    }
    shotId = input.shotId;
  }
  if (typeof input.prompt !== "string" || !input.prompt.trim() || input.prompt.length > 8000) {
    return { ok: false, error: "invalid_prompt", detail: "prompt is required and at most 8000 characters" };
  }
  if (input.dryRun != null && typeof input.dryRun !== "boolean") {
    return { ok: false, error: "invalid_dry_run", detail: "dryRun must be true or false" };
  }
  const aspectRatio = input.aspectRatio == null || input.aspectRatio === "" ? "9:16" : input.aspectRatio;
  if (aspectRatio !== "9:16" && aspectRatio !== "16:9") {
    return { ok: false, error: "invalid_aspect_ratio", detail: "aspectRatio is 9:16 or 16:9" };
  }
  const resolution = input.resolution == null || input.resolution === "" ? "720p" : input.resolution;
  if (resolution !== "720p" && resolution !== "1080p") {
    return { ok: false, error: "invalid_resolution", detail: "resolution is 720p or 1080p" };
  }
  const duration = input.duration == null || input.duration === "" ? 8 : input.duration;
  if (typeof duration !== "number" || ![4, 6, 8].includes(duration)) {
    return { ok: false, error: "invalid_duration", detail: "duration is 4, 6, or 8 seconds" };
  }
  if (resolution === "1080p" && duration !== 8) {
    return { ok: false, error: "invalid_duration", detail: "Veo 3.1 renders 1080p only as an 8 second clip" };
  }
  const estimatedUsd = Math.round(VEO_USD_PER_SECOND * duration * 1000) / 1000;
  return {
    ok: true,
    plan: {
      projectId: input.projectId,
      shotId,
      assetId: input.assetId,
      prompt: input.prompt.trim(),
      aspectRatio,
      resolution,
      duration,
      model: VEO_MODEL,
      endpoint: VEO_ENDPOINT,
      estimatedUsd,
      priceNote: `About $${estimatedUsd.toFixed(3)} (${duration} s of Veo 3.1 at $${VEO_USD_PER_SECOND}/s, Control Center's estimate)`,
      ingestNote: resolution === "1080p"
        ? "An 8 s 1080p clip often exceeds Control Center's inline response cap. Saving it needs deliveryUrl from video-providers-job-result. 720p is the size AVT can save before that change."
        : "720p is within the size AVT can save if Control Center still returns the clip inline. A keyless deliveryUrl is the durable path.",
      dryRun: input.dryRun === true,
    },
  };
}

/** The Control Center body. referenceImageUrl is filled by the caller after the asset is signed. */
export function veoGenerateBody(plan: VeoImagePlan, referenceImageUrl: string, userId: string): Record<string, unknown> {
  return {
    promptText: plan.prompt,
    mode: "image_to_video",
    referenceImageUrl,
    modelVariant: plan.model,
    duration: plan.duration,
    aspectRatio: plan.aspectRatio,
    resolution: plan.resolution,
    avt_project_id: plan.projectId,
    avt_user_id: userId,
    ...(plan.shotId ? { shotId: plan.shotId } : {}),
  };
}
