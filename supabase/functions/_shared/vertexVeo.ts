// Veo 3.1 on Google Cloud Vertex AI (Gemini platform), not the retired Gemini AI Studio preview.
//
// Checked against Google's pages on 17 Dec 2026:
//   https://docs.cloud.google.com/gemini/platform/models/video/generate-videos-from-an-image
//   https://docs.cloud.google.com/gemini/platform/models/veo/3-1-generate
//   https://cloud.google.com/model-garden/pricing
//
// Model ids (GA, us-central1): veo-3.1-generate-001 and veo-3.1-fast-generate-001.
// Submit: POST https://LOCATION-aiplatform.googleapis.com/v1/projects/PROJECT/locations/LOCATION/publishers/google/models/MODEL:predictLongRunning
// Poll:    POST the same prefix with :fetchPredictOperation and { operationName }.
// A start frame is instances[0].image { bytesBase64Encoded, mimeType } (image/jpeg or image/png).
// Parameters used here: storageUri, sampleCount, aspectRatio, resolution, durationSeconds,
// personGeneration, generateAudio, seed.
// A finished clip is response.videos[0].gcsUri when storageUri was set, otherwise bytesBase64Encoded.
//
// The caller names the model. This file does not rewrite a retired id, and it does not
// substitute another model family (Seedance, Grok, Gemini Omni, Veo 2, Veo 3.0, Lite).

export const VEO_STANDARD_MODEL = "veo-3.1-generate-001";
export const VEO_FAST_MODEL = "veo-3.1-fast-generate-001";
export const VEO_MODEL_IDS = [VEO_STANDARD_MODEL, VEO_FAST_MODEL] as const;
export type VeoModelId = (typeof VEO_MODEL_IDS)[number];

/** The Gemini AI Studio preview id that now 404s on v1beta. Never sent. */
export const RETIRED_VEO_MODEL = "veo-3.1-generate-preview";

export const VERTEX_LOCATION_DEFAULT = "us-central1";

export const VERTEX_ENV_PROJECT = "VERTEX_AI_PROJECT";
export const VERTEX_ENV_LOCATION = "VERTEX_AI_LOCATION";
export const VERTEX_ENV_OUTPUT_URI = "VERTEX_VEO_OUTPUT_URI";
export const VERTEX_ENV_SERVICE_ACCOUNT = "VERTEX_SERVICE_ACCOUNT_JSON";

const ALIAS: Record<string, VeoModelId> = {
  [VEO_STANDARD_MODEL]: VEO_STANDARD_MODEL,
  "veo-3.1": VEO_STANDARD_MODEL,
  [VEO_FAST_MODEL]: VEO_FAST_MODEL,
  "veo-3.1-fast": VEO_FAST_MODEL,
};

const OPERATION_RE =
  /^projects\/[^/]+\/locations\/[^/]+\/publishers\/google\/models\/([^/]+)\/operations\/[^/]+$/;

export type VeoAspect = "9:16" | "16:9";
export type VeoResolution = "720p" | "1080p";
export type VeoDuration = 4 | 6 | 8;

export type ServiceAccountKey = {
  client_email: string;
  private_key: string;
  project_id: string | null;
};

export type VertexEnv = {
  project: string;
  location: string;
  /** gs://bucket/prefix/ with a trailing slash. */
  outputUri: string;
  account: ServiceAccountKey;
};

export type VertexVideoPlan = {
  model: VeoModelId;
  prompt: string;
  aspectRatio: VeoAspect;
  resolution: VeoResolution;
  durationSeconds: VeoDuration;
  generateAudio: boolean;
  personGeneration: "allow_adult";
  sampleCount: 1;
  seed: number | null;
  mode: "image_to_video" | "text_to_video";
  /** Present when the call is image-to-video. The bytes are fetched by the caller. */
  referenceImageUrl: string | null;
  estimatedUsd: number;
  /** Dollars per second at this model, resolution, and audio setting. */
  usdPerSecond: number;
  priceNote: string;
};

export type PlanFail = { ok: false; error: string; detail: string };

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

export function isVertexOperationName(value: string): boolean {
  return OPERATION_RE.test(value);
}

/** The model id embedded in a Vertex operation name. Not rewritten. */
export function modelIdFromOperation(name: string): string | null {
  const match = OPERATION_RE.exec(name);
  return match ? match[1] : null;
}

/**
 * Google's pricing table labels the unit "1 count". Veo 2 on that same table is
 * $0.50 / 1 count, which is the long-standing per-second price, so a count is read
 * here as one output second. The provider invoice is authoritative.
 */
export function veoUsdPerSecond(model: VeoModelId, resolution: VeoResolution, audio: boolean): number {
  if (model === VEO_FAST_MODEL) {
    if (audio) return resolution === "1080p" ? 0.12 : 0.1;
    return resolution === "1080p" ? 0.1 : 0.08;
  }
  return audio ? 0.4 : 0.2;
}

export function resolveVeoModel(raw: string): { ok: true; model: VeoModelId } | PlanFail {
  if (raw === RETIRED_VEO_MODEL || raw.endsWith("-generate-preview")) {
    return {
      ok: false,
      error: "retired_veo_model",
      detail: `${raw} is retired (Gemini AI Studio returns 404 for it). Send ${VEO_STANDARD_MODEL} or ${VEO_FAST_MODEL}. Nothing was rewritten and nothing was sent.`,
    };
  }
  const model = ALIAS[raw];
  if (!model) {
    return {
      ok: false,
      error: "unsupported_veo_model",
      detail: `${raw} is not a Veo 3.1 model on Vertex. Send ${VEO_STANDARD_MODEL} or ${VEO_FAST_MODEL}. AVT does not substitute another model. Nothing was sent.`,
    };
  }
  return { ok: true, model };
}

function numberOrMissing(value: unknown): number | null | PlanFail {
  if (value == null || value === "") return null;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return { ok: false, error: "invalid_number", detail: "duration, seed, and flags must be JSON numbers or booleans, not strings" };
  }
  return value;
}

export function planVertexGenerate(input: {
  model?: unknown;
  modelVariant?: unknown;
  prompt?: unknown;
  promptText?: unknown;
  mode?: unknown;
  referenceImageUrl?: unknown;
  /** image_to_video whose start frame is a project asset signed after this plan. */
  startFrame?: unknown;
  duration?: unknown;
  durationSeconds?: unknown;
  aspectRatio?: unknown;
  resolution?: unknown;
  seed?: unknown;
  generateAudio?: unknown;
  generate_audio?: unknown;
}): { ok: true; plan: VertexVideoPlan } | PlanFail {
  const named = text(input.modelVariant) ?? text(input.model);
  const other = text(input.modelVariant) && text(input.model) ? text(input.model) : null;
  if (!named) {
    return {
      ok: false,
      error: "veo_model_required",
      detail: `Name the Veo model: ${VEO_STANDARD_MODEL} or ${VEO_FAST_MODEL}. AVT does not pick one for you, and it does not fall back to another family. Nothing was sent.`,
    };
  }
  if (other && other !== named) {
    const a = resolveVeoModel(named);
    const b = resolveVeoModel(other);
    if (!a.ok || !b.ok || a.model !== b.model) {
      return {
        ok: false,
        error: "veo_model_conflict",
        detail: `modelVariant is ${named} and model is ${other}. Send one Veo model id. Nothing was sent.`,
      };
    }
  }
  const resolved = resolveVeoModel(named);
  if (!resolved.ok) return resolved;

  const prompt = text(input.promptText) ?? text(input.prompt);
  if (!prompt || prompt.length > 8000) {
    return { ok: false, error: "invalid_prompt", detail: "promptText is required and at most 8000 characters" };
  }

  const durationRaw = numberOrMissing(input.durationSeconds ?? input.duration);
  if (durationRaw && typeof durationRaw === "object") return durationRaw;
  const durationSeconds = (durationRaw ?? 8) as number;
  if (durationSeconds !== 4 && durationSeconds !== 6 && durationSeconds !== 8) {
    return { ok: false, error: "invalid_duration", detail: "duration is 4, 6, or 8 seconds" };
  }

  const aspectRaw = text(input.aspectRatio) ?? "9:16";
  if (aspectRaw !== "9:16" && aspectRaw !== "16:9") {
    return { ok: false, error: "invalid_aspect_ratio", detail: "aspectRatio is 9:16 or 16:9" };
  }

  const resolutionRaw = text(input.resolution) ?? "720p";
  if (resolutionRaw === "4k" || resolutionRaw === "4K") {
    return {
      ok: false,
      error: "invalid_resolution",
      detail: "These Veo 3.1 calls use 720p or 1080p. 4k is not sent. Nothing was sent.",
    };
  }
  if (resolutionRaw !== "720p" && resolutionRaw !== "1080p") {
    return { ok: false, error: "invalid_resolution", detail: "resolution is 720p or 1080p" };
  }

  let generateAudio = true;
  const audioFlag = input.generateAudio !== undefined ? input.generateAudio : input.generate_audio;
  if (audioFlag !== undefined && audioFlag !== null && audioFlag !== "") {
    if (typeof audioFlag !== "boolean") {
      return { ok: false, error: "invalid_generate_audio", detail: "generateAudio is true or false" };
    }
    generateAudio = audioFlag;
  }

  const seedRaw = numberOrMissing(input.seed);
  if (seedRaw && typeof seedRaw === "object") return seedRaw;
  let seed: number | null = null;
  if (typeof seedRaw === "number") {
    if (!Number.isInteger(seedRaw) || seedRaw < 0 || seedRaw > 4294967295) {
      return { ok: false, error: "invalid_seed", detail: "seed is an integer from 0 to 4294967295" };
    }
    seed = seedRaw;
  }

  const referenceImageUrl = text(input.referenceImageUrl);
  const modeRaw = text(input.mode);
  const startFrameLater = input.startFrame === "later";
  if (modeRaw === "image_to_video" && !referenceImageUrl && !startFrameLater) {
    return { ok: false, error: "missing_start_frame", detail: "image_to_video needs referenceImageUrl, the start frame. Nothing was sent." };
  }
  if (modeRaw && modeRaw !== "image_to_video" && modeRaw !== "text_to_video") {
    return {
      ok: false,
      error: "unsupported_veo_mode",
      detail: `Veo on Vertex is text_to_video or image_to_video. ${modeRaw} was not sent on as another model.`,
    };
  }
  const mode: VertexVideoPlan["mode"] = referenceImageUrl || startFrameLater || modeRaw === "image_to_video"
    ? "image_to_video"
    : "text_to_video";

  const usdPerSecond = veoUsdPerSecond(resolved.model, resolutionRaw, generateAudio);
  const estimatedUsd = Math.round(usdPerSecond * durationSeconds * 1000) / 1000;
  const audioWords = generateAudio ? "video with audio" : "video only";
  return {
    ok: true,
    plan: {
      model: resolved.model,
      prompt,
      aspectRatio: aspectRaw,
      resolution: resolutionRaw,
      durationSeconds: durationSeconds as VeoDuration,
      generateAudio,
      personGeneration: "allow_adult",
      sampleCount: 1,
      seed,
      mode,
      referenceImageUrl,
      estimatedUsd,
      usdPerSecond,
      priceNote: `About $${estimatedUsd.toFixed(3)} (${durationSeconds} s of ${resolved.model} at $${usdPerSecond.toFixed(2)}/s, Google's published list rate for ${audioWords} at ${resolutionRaw}; the invoice is authoritative)`,
    },
  };
}

export function buildPredictBody(
  plan: VertexVideoPlan,
  image: { base64: string; mimeType: "image/jpeg" | "image/png" } | null,
  storageUri: string,
): { instances: Record<string, unknown>[]; parameters: Record<string, unknown> } {
  const instance: Record<string, unknown> = { prompt: plan.prompt };
  if (plan.mode === "image_to_video") {
    if (!image) throw new Error("image_to_video needs the start frame bytes");
    instance.image = { bytesBase64Encoded: image.base64, mimeType: image.mimeType };
  }
  const parameters: Record<string, unknown> = {
    storageUri,
    sampleCount: 1,
    aspectRatio: plan.aspectRatio,
    resolution: plan.resolution,
    durationSeconds: plan.durationSeconds,
    personGeneration: plan.personGeneration,
    generateAudio: plan.generateAudio,
  };
  if (plan.seed != null) parameters.seed = plan.seed;
  return { instances: [instance], parameters };
}

export function predictUrl(env: Pick<VertexEnv, "project" | "location">, model: string): string {
  return `https://${env.location}-aiplatform.googleapis.com/v1/projects/${env.project}/locations/${env.location}/publishers/google/models/${model}:predictLongRunning`;
}

export function pollUrl(env: Pick<VertexEnv, "project" | "location">, model: string): string {
  return `https://${env.location}-aiplatform.googleapis.com/v1/projects/${env.project}/locations/${env.location}/publishers/google/models/${model}:fetchPredictOperation`;
}

export type InterpretedOperation =
  | { state: "running" }
  | { state: "failed"; message: string }
  | { state: "succeeded"; gcsUri: string | null; bytesBase64: string | null; mimeType: string };

/** Read a fetchPredictOperation body. Does not rewrite the model. Drops nothing the caller still needs to download. */
export function interpretVertexOperation(payload: unknown): InterpretedOperation | PlanFail {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "vertex_bad_response", detail: "Vertex returned a response that was not an operation object" };
  }
  const body = payload as Record<string, unknown>;
  const error = body.error;
  if (error && typeof error === "object") {
    const message = text((error as { message?: unknown }).message) ?? "Vertex reported an operation error";
    return { state: "failed", message: message.slice(0, 500) };
  }
  if (body.done !== true) return { state: "running" };
  const response = body.response;
  const videos = response && typeof response === "object" ? (response as { videos?: unknown; raiMediaFilteredCount?: unknown }).videos : null;
  const filtered = response && typeof response === "object" ? (response as { raiMediaFilteredCount?: unknown }).raiMediaFilteredCount : 0;
  const list = Array.isArray(videos) ? videos : [];
  const first = list[0] && typeof list[0] === "object" ? list[0] as Record<string, unknown> : null;
  const gcsUri = first ? text(first.gcsUri) : null;
  const bytesBase64 = first ? text(first.bytesBase64Encoded) : null;
  const mimeType = (first ? text(first.mimeType) : null) ?? "video/mp4";
  if (!gcsUri && !bytesBase64) {
    const count = typeof filtered === "number" ? filtered : 0;
    const why = count > 0
      ? `Vertex filtered the video (raiMediaFilteredCount ${count}) and returned no file`
      : "Vertex finished the operation and returned no video";
    return { state: "failed", message: why };
  }
  return { state: "succeeded", gcsUri, bytesBase64, mimeType };
}

/** Status envelope stored on the job. Never includes video bytes. */
export function vertexStatusEnvelope(operationName: string, interpreted: InterpretedOperation): Record<string, unknown> {
  const model = modelIdFromOperation(operationName);
  const base = {
    ok: true,
    vertexVeo: true,
    provider: "vertex",
    providerJobId: operationName,
    model,
  };
  if (interpreted.state === "running") {
    return { ...base, status: "running", resultUrl: null, deliveryUrl: null };
  }
  if (interpreted.state === "failed") {
    return { ...base, status: "failed", resultUrl: null, deliveryUrl: null, errorMessage: interpreted.message };
  }
  const httpsUrl = interpreted.gcsUri ? gcsUriToHttps(interpreted.gcsUri) : null;
  return {
    ...base,
    status: "succeeded",
    resultUrl: httpsUrl,
    deliveryUrl: httpsUrl,
    gcsUri: interpreted.gcsUri,
    inlineBytes: !interpreted.gcsUri && !!interpreted.bytesBase64,
    errorMessage: null,
  };
}

export function gcsUriToHttps(gcsUri: string): string | null {
  const parsed = parseGsUri(gcsUri);
  if (!parsed) return null;
  const path = parsed.object.split("/").map(encodeURIComponent).join("/");
  return `https://storage.googleapis.com/${parsed.bucket}/${path}`;
}

export function parseGsUri(gcsUri: string): { bucket: string; object: string } | null {
  const match = /^gs:\/\/([a-z0-9][a-z0-9._-]{1,61}[a-z0-9])\/(.+)$/.exec(gcsUri.trim());
  if (!match) return null;
  if (match[2].includes("..") || match[2].startsWith("/")) return null;
  return { bucket: match[1], object: match[2] };
}

export function readVertexEnv(get: (name: string) => string | undefined): { ok: true; env: VertexEnv } | { ok: false; missing: string[]; detail: string } {
  const missing: string[] = [];
  const project = text(get(VERTEX_ENV_PROJECT));
  const outputRaw = text(get(VERTEX_ENV_OUTPUT_URI));
  const accountRaw = text(get(VERTEX_ENV_SERVICE_ACCOUNT));
  const location = text(get(VERTEX_ENV_LOCATION)) ?? VERTEX_LOCATION_DEFAULT;
  if (!project) missing.push(VERTEX_ENV_PROJECT);
  if (!outputRaw) missing.push(VERTEX_ENV_OUTPUT_URI);
  if (!accountRaw) missing.push(VERTEX_ENV_SERVICE_ACCOUNT);
  if (!/^[a-z0-9-]{1,40}$/.test(location)) {
    return { ok: false, missing, detail: `${VERTEX_ENV_LOCATION} must be a Vertex location such as ${VERTEX_LOCATION_DEFAULT}` };
  }
  if (missing.length) {
    return {
      ok: false,
      missing,
      detail: `Vertex Veo needs ${missing.join(", ")} as edge secrets. ${VERTEX_ENV_LOCATION} defaults to ${VERTEX_LOCATION_DEFAULT}. Nothing was sent.`,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(accountRaw!);
  } catch {
    return { ok: false, missing: [VERTEX_ENV_SERVICE_ACCOUNT], detail: `${VERTEX_ENV_SERVICE_ACCOUNT} is not JSON. Nothing was sent.` };
  }
  const record = parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : {};
  const clientEmail = text(record.client_email);
  const privateKey = text(record.private_key);
  const projectId = text(record.project_id);
  if (!clientEmail || !privateKey) {
    return {
      ok: false,
      missing: [VERTEX_ENV_SERVICE_ACCOUNT],
      detail: `${VERTEX_ENV_SERVICE_ACCOUNT} must be a Google service account key with client_email and private_key. Nothing was sent.`,
    };
  }
  if (!privateKey.includes("BEGIN PRIVATE KEY")) {
    return {
      ok: false,
      missing: [VERTEX_ENV_SERVICE_ACCOUNT],
      detail: `${VERTEX_ENV_SERVICE_ACCOUNT} private_key must be the PKCS8 key Google puts in a service account JSON file. Nothing was sent.`,
    };
  }
  if (projectId && projectId !== project) {
    return {
      ok: false,
      missing: [],
      detail: `${VERTEX_ENV_PROJECT} is ${project} and the service account key says ${projectId}. They must be the same project. Nothing was sent.`,
    };
  }
  const output = normalizeOutputUri(outputRaw!);
  if (!output) {
    return {
      ok: false,
      missing: [VERTEX_ENV_OUTPUT_URI],
      detail: `${VERTEX_ENV_OUTPUT_URI} must be a gs://bucket/prefix URI. Nothing was sent.`,
    };
  }
  return {
    ok: true,
    env: {
      project: project!,
      location,
      outputUri: output,
      account: { client_email: clientEmail, private_key: privateKey, project_id: projectId },
    },
  };
}

function normalizeOutputUri(raw: string): string | null {
  const match = /^gs:\/\/([a-z0-9][a-z0-9._-]{1,61}[a-z0-9])(\/.*)?$/.exec(raw.trim());
  if (!match) return null;
  const prefix = (match[2] ?? "/").replace(/\/+$/, "");
  if (prefix.includes("..")) return null;
  return `gs://${match[1]}${prefix}/`;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}
