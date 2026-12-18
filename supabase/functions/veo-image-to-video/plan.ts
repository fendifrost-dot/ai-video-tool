// Veo 3.1 image-to-video on Vertex AI. Pure: the request, the price, and what a dry run returns.
// The paid call is index.ts. The caller names the model (veo-3.1-generate-001 or
// veo-3.1-fast-generate-001). A retired preview id is refused, not rewritten.

import { planVertexGenerate, type VertexVideoPlan } from "../_shared/vertexVeo.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type VeoImagePlan = VertexVideoPlan & {
  projectId: string;
  shotId: string | null;
  assetId: string;
  dryRun: boolean;
};

export function planVeoImageToVideo(input: {
  projectId?: unknown;
  shotId?: unknown;
  assetId?: unknown;
  prompt?: unknown;
  model?: unknown;
  aspectRatio?: unknown;
  resolution?: unknown;
  duration?: unknown;
  generateAudio?: unknown;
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
  if (input.dryRun != null && typeof input.dryRun !== "boolean") {
    return { ok: false, error: "invalid_dry_run", detail: "dryRun must be true or false" };
  }
  const vertex = planVertexGenerate({
    model: input.model,
    promptText: input.prompt,
    mode: "image_to_video",
    startFrame: "later",
    aspectRatio: input.aspectRatio,
    resolution: input.resolution,
    duration: input.duration,
    generateAudio: input.generateAudio,
  });
  if (!vertex.ok) return vertex;
  return {
    ok: true,
    plan: {
      ...vertex.plan,
      projectId: input.projectId,
      shotId,
      assetId: input.assetId,
      dryRun: input.dryRun === true,
    },
  };
}
