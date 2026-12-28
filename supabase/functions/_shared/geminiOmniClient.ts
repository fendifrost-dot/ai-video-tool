// Network half of Gemini Omni 1.2 Flash. geminiOmni.ts is the plan and the response reading.
// AVT never holds the Gemini key. Submit, poll and download go to Control Center
// (CONTROL_CENTER_URL + AVT_PROXY_KEY), which calls Google with Frost_Gemini.

import { DOWNLOAD_MAX_BYTES, readBounded } from "./dressConform.ts";
import {
  callControlCenter,
  type ControlCenterCall,
  type ControlCenterConfig,
  type ControlCenterResult,
} from "./controlCenterClient.ts";
import {
  OMNI_VIDEO_MAX_BYTES,
  buildOmniBody,
  interactionIdOf,
  interpretInteraction,
  isGeminiFileUri,
  isOmniInteractionId,
  isOmniVideoMime,
  omniErrorMessage,
  omniJobId,
  omniStatusEnvelope,
  type InterpretedInteraction,
  type OmniMedia,
  type OmniPlan,
  type OmniVideoMime,
} from "./geminiOmni.ts";
import { validateUrl } from "./urlValidator.ts";
import { bytesToBase64 } from "./vertexVeo.ts";

type CallLike = (
  config: ControlCenterConfig,
  call: ControlCenterCall,
) => Promise<ControlCenterResult>;

export type OmniSubmitMeta = {
  avt_user_id: string;
  avt_project_id: string;
  avt_shot_id: string | null;
  jobRowId: string;
};

export type OmniKeyProbe = {
  keyConfigured: boolean;
  keyMissing: string[];
  detail?: string;
};

const GENERATE = "video-providers-omni-generate";
const STATUS = "video-providers-omni-status";
const PROBE_TIMEOUT_MS = 15_000;
const SUBMIT_TIMEOUT_MS = 125_000;
const POLL_TIMEOUT_MS = 90_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;

/** Base64 of a clip at the download cap, plus a little JSON slack. */
const BASE64_MAX_CHARS = Math.ceil((DOWNLOAD_MAX_BYTES * 4) / 3) + 8;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function said(payload: Record<string, unknown>, status: number): string {
  const found = [payload.errorMessage, payload.error, payload.detail, payload.errorCode].find(
    (v) => typeof v === "string" && v.trim(),
  );
  if (typeof found === "string") return found.trim().slice(0, 500);
  return omniErrorMessage(payload, status);
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/**
 * Decode Control Center's base64 without materialising every character
 * (Uint8Array.from(str, mapFn) measured +256 MB on an 8 MB still).
 */
export function decodeOmniBase64(value: string): Uint8Array {
  if (value.length > BASE64_MAX_CHARS) {
    throw new Error(
      `Control Center returned ${Math.round((value.length * 3) / 4 / 1048576)} MB, over the download cap`,
    );
  }
  // deno-lint-ignore no-explicit-any
  const native = (Uint8Array as any).fromBase64 as ((s: string) => Uint8Array) | undefined;
  let bytes: Uint8Array;
  if (typeof native === "function") bytes = native.call(Uint8Array, value);
  else {
    const binary = atob(value);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  }
  if (bytes.byteLength > DOWNLOAD_MAX_BYTES) {
    throw new Error(
      `Control Center returned ${Math.round(bytes.byteLength / 1048576)} MB, over the download cap`,
    );
  }
  if (bytes.byteLength === 0) throw new Error("Control Center returned an empty video");
  return bytes;
}

/** Asks Control Center whether Frost_Gemini is set. Sends nothing to Google. */
export async function probeOmniKey(
  config: ControlCenterConfig,
  call: CallLike = callControlCenter,
): Promise<OmniKeyProbe> {
  try {
    const checked = await call(config, {
      endpoint: GENERATE,
      body: { dryRun: true },
      timeoutMs: PROBE_TIMEOUT_MS,
    });
    const missing = stringList(checked.payload.keyMissing);
    if (checked.httpStatus !== 200 || checked.payload.ok !== true) {
      return {
        keyConfigured: false,
        keyMissing: missing.length ? missing : ["Frost_Gemini"],
        detail: said(checked.payload, checked.httpStatus),
      };
    }
    const keyConfigured = checked.payload.keyConfigured === true;
    return {
      keyConfigured,
      keyMissing: keyConfigured ? [] : missing.length ? missing : ["Frost_Gemini"],
    };
  } catch {
    return {
      keyConfigured: false,
      keyMissing: [],
      detail: "Control Center did not answer the Omni key probe. Nothing was sent to Google.",
    };
  }
}

/** Starts the video. Returns the job id AVT stores (gemini-omni:<interaction id>). */
export async function submitOmniVideo(
  config: ControlCenterConfig,
  plan: OmniPlan,
  images: OmniMedia,
  previousInteractionId: string | null,
  meta: OmniSubmitMeta,
  call: CallLike = callControlCenter,
): Promise<{ jobId: string; interactionId: string; status: string }> {
  const body = buildOmniBody(plan, images, previousInteractionId);
  const response = await call(config, {
    endpoint: GENERATE,
    body: {
      body,
      avt_user_id: meta.avt_user_id,
      avt_project_id: meta.avt_project_id,
      avt_shot_id: meta.avt_shot_id,
      jobRowId: meta.jobRowId,
    },
    timeoutMs: SUBMIT_TIMEOUT_MS,
  });
  if (response.httpStatus >= 400 || response.payload.ok !== true) {
    throw new Error(said(response.payload, response.httpStatus));
  }
  const id = response.payload.interactionId;
  if (!isOmniInteractionId(id)) {
    throw new Error(
      "Control Center accepted the request and returned no interaction id AVT can poll",
    );
  }
  const expected = omniJobId(id);
  if (typeof response.payload.jobId === "string" && response.payload.jobId !== expected) {
    throw new Error("Control Center returned a job id that is not this Omni interaction");
  }
  const interaction = asRecord(response.payload.interaction);
  const model = typeof interaction.model === "string" ? interaction.model : null;
  if (model && model !== plan.model) {
    throw new Error(
      `Google started ${model} after AVT asked for ${plan.model}. The interaction ${id} was not recorded as the model you chose.`,
    );
  }
  return {
    jobId: expected,
    interactionId: id,
    status: typeof response.payload.status === "string" ? response.payload.status : "in_progress",
  };
}

export async function pollOmniJob(
  config: ControlCenterConfig,
  jobId: string,
  call: CallLike = callControlCenter,
): Promise<{ interpreted: InterpretedInteraction; envelope: Record<string, unknown> }> {
  const id = interactionIdOf(jobId);
  const response = await call(config, {
    endpoint: STATUS,
    body: { interactionId: id },
    timeoutMs: POLL_TIMEOUT_MS,
  });
  if (response.httpStatus >= 400 || response.payload.ok !== true) {
    throw new Error(said(response.payload, response.httpStatus));
  }
  const interpreted = interpretInteraction(response.payload.interaction);
  if ("ok" in interpreted) throw new Error(interpreted.detail);
  return { interpreted, envelope: omniStatusEnvelope(jobId, interpreted) };
}

async function downloadFileUri(
  config: ControlCenterConfig,
  uri: string,
  call: CallLike,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  if (!isGeminiFileUri(uri)) throw new Error("Google returned a video link AVT will not fetch");
  const response = await call(config, {
    endpoint: STATUS,
    body: { fileUri: uri },
    timeoutMs: DOWNLOAD_TIMEOUT_MS,
  });
  if (response.httpStatus >= 400 || response.payload.ok !== true) {
    throw new Error(said(response.payload, response.httpStatus));
  }
  const base64 = response.payload.base64;
  if (typeof base64 !== "string" || !base64) {
    throw new Error("Control Center returned no video bytes for that file");
  }
  const mimeType =
    typeof response.payload.mimeType === "string" && response.payload.mimeType
      ? response.payload.mimeType
      : "video/mp4";
  return { bytes: decodeOmniBase64(base64), contentType: mimeType };
}

export async function downloadOmniVideo(
  config: ControlCenterConfig,
  jobId: string,
  call: CallLike = callControlCenter,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  const { interpreted } = await pollOmniJob(config, jobId, call);
  if (interpreted.state === "running") throw new Error("Google has not finished the clip yet");
  if (interpreted.state === "failed") throw new Error(interpreted.message);
  if (interpreted.bytesBase64) {
    return {
      bytes: decodeOmniBase64(interpreted.bytesBase64),
      contentType: interpreted.mimeType || "video/mp4",
    };
  }
  return downloadFileUri(config, interpreted.uri!, call);
}

type FetchLike = typeof fetch;

/**
 * Download a source clip from a signed Storage URL, cap it, and base64-encode in chunks
 * (bytesToBase64) so a 15 MB file does not overflow the call stack.
 */
export async function fetchOmniVideo(
  url: string,
  fallbackMime: OmniVideoMime,
  fetchImpl: FetchLike = fetch,
): Promise<
  | { ok: true; base64: string; mimeType: OmniVideoMime }
  | { ok: false; error: string; detail: string }
> {
  const checked = validateUrl(url);
  if (!checked.ok) {
    return {
      ok: false,
      error: "video_url_refused",
      detail: `The source video URL was refused (${checked.reason}). Nothing was sent.`,
    };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60_000);
  try {
    let response = await fetchImpl(checked.url.toString(), {
      signal: ctrl.signal,
      redirect: "manual",
    });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      if (!next)
        return {
          ok: false,
          error: "video_redirect",
          detail: "The source video redirect had no location. Nothing was sent.",
        };
      const again = validateUrl(new URL(next, checked.url).toString());
      if (!again.ok) {
        return {
          ok: false,
          error: "video_url_refused",
          detail: `The source video redirect was refused (${again.reason}). Nothing was sent.`,
        };
      }
      response = await fetchImpl(again.url.toString(), { signal: ctrl.signal, redirect: "error" });
    }
    if (!response.ok) {
      return {
        ok: false,
        error: "video_fetch_failed",
        detail: `The source video returned HTTP ${response.status}. Nothing was sent.`,
      };
    }
    const headerMime = (response.headers.get("content-type") ?? "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const mimeType = isOmniVideoMime(headerMime)
      ? headerMime
      : !headerMime ||
          headerMime === "application/octet-stream" ||
          headerMime === "binary/octet-stream"
        ? fallbackMime
        : null;
    if (!mimeType) {
      return {
        ok: false,
        error: "not_a_video",
        detail: `Gemini Omni video edit takes MP4, QuickTime or WebM. This file is ${headerMime || "an unknown type"}. Nothing was sent.`,
      };
    }
    const declared = response.headers.get("content-length");
    if (declared && Number(declared) > OMNI_VIDEO_MAX_BYTES) {
      return {
        ok: false,
        error: "video_too_large",
        detail: `The source video is over ${Math.round(OMNI_VIDEO_MAX_BYTES / 1048576)} MB. Nothing was sent.`,
      };
    }
    if (!response.body)
      return {
        ok: false,
        error: "video_empty",
        detail: "The source video had no body. Nothing was sent.",
      };
    const bytes = await readBounded(response.body, OMNI_VIDEO_MAX_BYTES, () => ctrl.abort());
    if (bytes.byteLength === 0)
      return {
        ok: false,
        error: "video_empty",
        detail: "The source video was empty. Nothing was sent.",
      };
    return { ok: true, base64: bytesToBase64(bytes), mimeType };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/download limit|ran past/i.test(message)) {
      return {
        ok: false,
        error: "video_too_large",
        detail: `The source video is over ${Math.round(OMNI_VIDEO_MAX_BYTES / 1048576)} MB. Nothing was sent.`,
      };
    }
    return { ok: false, error: "video_fetch_failed", detail: message.slice(0, 300) };
  } finally {
    clearTimeout(timer);
  }
}
