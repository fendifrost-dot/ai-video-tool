// omni-video, pure half: reading the request into a checked plan. index.ts does the database,
// the image bytes and the paid call.

import { planOmniVideo, type OmniPlan, type PlanFail } from "../_shared/geminiOmni.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OmniRequest = {
  projectId: string;
  shotId: string | null;
  /** Start frame, a project_assets image. */
  startAssetId: string | null;
  /** Start frame from an artist look (the Video composer's first-frame look). */
  startLookId: string | null;
  endAssetId: string | null;
  /** End frame from an artist look (the Video composer's last-frame look). */
  endLookId: string | null;
  referenceAssetIds: string[];
  /** provider_jobs id of an earlier Omni job on this project to extend from its end. */
  continueFromJobId: string | null;
  /** The clip this one follows, when the start frame is that clip's last frame. Recorded on the job only. */
  continuesAssetId: string | null;
  dryRun: boolean;
};

function optionalUuid(value: unknown, name: string): { ok: true; id: string | null } | PlanFail {
  if (value == null || value === "") return { ok: true, id: null };
  if (typeof value !== "string" || !UUID.test(value))
    return { ok: false, error: `bad_${name}`, detail: `${name}, when sent, is a uuid` };
  return { ok: true, id: value };
}

/**
 * The request read and checked. `continuesSeconds` is filled by index.ts once the earlier job is read,
 * so the plan is made twice for an extension: here for the shape, there for the 30 s total.
 */
export function readOmniRequest(
  input: Record<string, unknown>,
): { ok: true; request: OmniRequest; plan: OmniPlan } | PlanFail {
  if (typeof input.projectId !== "string" || !UUID.test(input.projectId)) {
    return { ok: false, error: "missing_project_id", detail: "projectId is required" };
  }
  const fields: Record<string, string | null> = {};
  for (const name of [
    "shotId",
    "startAssetId",
    "assetId",
    "lookId",
    "endAssetId",
    "endLookId",
    "continueFromJobId",
    "continuesAssetId",
  ]) {
    const read = optionalUuid(input[name], name);
    if (!read.ok) return read;
    fields[name] = read.id;
  }
  if (fields.startAssetId && fields.assetId && fields.startAssetId !== fields.assetId) {
    return {
      ok: false,
      error: "start_conflict",
      detail: "assetId and startAssetId name different images. Send one.",
    };
  }
  const startAssetId = fields.startAssetId ?? fields.assetId;
  if (startAssetId && fields.lookId) {
    return {
      ok: false,
      error: "start_conflict",
      detail: "Send a start asset or a start look, not both.",
    };
  }
  if (fields.endAssetId && fields.endLookId) {
    return {
      ok: false,
      error: "end_conflict",
      detail: "Send an end asset or an end look, not both.",
    };
  }
  let referenceAssetIds: string[] = [];
  if (input.referenceAssetIds != null) {
    if (
      !Array.isArray(input.referenceAssetIds) ||
      input.referenceAssetIds.some((id) => typeof id !== "string" || !UUID.test(id))
    ) {
      return {
        ok: false,
        error: "bad_referenceAssetIds",
        detail: "referenceAssetIds is a list of project_assets ids",
      };
    }
    referenceAssetIds = [...new Set(input.referenceAssetIds as string[])];
  }
  if (input.dryRun != null && typeof input.dryRun !== "boolean") {
    return { ok: false, error: "invalid_dry_run", detail: "dryRun must be true or false" };
  }
  const hasStart = !!(startAssetId || fields.lookId);
  const planned = planOmniVideo({
    model: input.model,
    modelVariant: input.modelVariant,
    prompt: input.prompt ?? input.promptText,
    duration: input.duration ?? input.durationSeconds,
    aspectRatio: input.aspectRatio,
    resolution: input.resolution,
    hasStart,
    hasEnd: !!(fields.endAssetId || fields.endLookId),
    referenceCount: referenceAssetIds.length,
    continues: !!fields.continueFromJobId,
  });
  if (!planned.ok) return planned;
  return {
    ok: true,
    plan: planned.plan,
    request: {
      projectId: input.projectId,
      shotId: fields.shotId,
      startAssetId,
      startLookId: fields.lookId,
      endAssetId: fields.endAssetId,
      endLookId: fields.endLookId,
      referenceAssetIds,
      continueFromJobId: fields.continueFromJobId,
      continuesAssetId: fields.continuesAssetId,
      dryRun: input.dryRun === true,
    },
  };
}

/** Seconds already in an earlier Omni job's clip, from its own record. Null when it does not say. */
export function secondsOfOmniJob(
  payload: Record<string, unknown> | null | undefined,
): number | null {
  const settings = (payload?.settings ?? {}) as Record<string, unknown>;
  if (typeof settings.totalSeconds === "number") return settings.totalSeconds;
  return typeof payload?.duration === "number" ? payload.duration : null;
}

export function isStartImage(row: {
  asset_type?: string | null;
  file_url?: string | null;
  metadata_json?: { mime_type?: string } | null;
}): boolean {
  const mime = row.metadata_json?.mime_type ?? "";
  if (mime.startsWith("video/")) return false;
  if (mime.startsWith("image/")) return true;
  const path = row.file_url ?? "";
  if (/\.(mp4|mov|webm|m4v)$/i.test(path)) return false;
  if (/\.(png|jpe?g)$/i.test(path)) return true;
  return (row.asset_type ?? "").includes("image");
}
