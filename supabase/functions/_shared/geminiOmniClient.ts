// Network half of Gemini Omni 1.2 Flash. geminiOmni.ts is the plan and the response reading.
// AVT never holds the Gemini key. Submit, poll and download go to Control Center
// (CONTROL_CENTER_URL + AVT_PROXY_KEY), which calls Google with Frost_Gemini.

import { DOWNLOAD_MAX_BYTES } from "./dressConform.ts";
import {
  callControlCenter,
  type ControlCenterCall,
  type ControlCenterConfig,
  type ControlCenterResult,
} from "./controlCenterClient.ts";
import {
  buildOmniBody,
  interactionIdOf,
  interpretInteraction,
  isGeminiFileUri,
  isOmniInteractionId,
  omniErrorMessage,
  omniJobId,
  omniStatusEnvelope,
  type InterpretedInteraction,
  type OmniImage,
  type OmniPlan,
} from "./geminiOmni.ts";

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
  images: { start?: OmniImage | null; end?: OmniImage | null; references?: OmniImage[] },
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
    throw new Error("Control Center accepted the request and returned no interaction id AVT can poll");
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
  if (!isGeminiFileUri(uri))
    throw new Error("Google returned a video link AVT will not fetch");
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
