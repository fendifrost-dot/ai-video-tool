// Network half of Gemini Omni 1.2 Flash. geminiOmni.ts is the plan and the response reading.
// The API key (GEMINI_API_KEY) goes in the x-goog-api-key header to generativelanguage.googleapis.com
// only. It is never put in a URL, written on a job, or returned.

import { DOWNLOAD_MAX_BYTES, acceptDownloadHeaders, readBounded } from "./dressConform.ts";
import { base64ToBytes } from "./vertexVeo.ts";
import {
  OMNI_API_BASE,
  buildOmniBody,
  interactionIdOf,
  interactionUrl,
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

type FetchLike = typeof fetch;

/** A finished interaction carries the clip as base64: allow a large JSON body. */
const INTERACTION_MAX_BYTES = Math.ceil((DOWNLOAD_MAX_BYTES * 4) / 3) + 1024 * 1024;

async function googleJson(
  url: string,
  key: string,
  init: { method: "GET" | "POST"; body?: unknown },
  fetchImpl: FetchLike,
  timeoutMs: number,
): Promise<{ status: number; payload: unknown }> {
  if (!url.startsWith(`${OMNI_API_BASE}/`))
    throw new Error("Refusing to send the Gemini key to a URL outside the Gemini API");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: init.method,
      headers: {
        "x-goog-api-key": key,
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: ctrl.signal,
      redirect: "error",
    });
    if (!response.body) return { status: response.status, payload: {} };
    const bytes = await readBounded(response.body, INTERACTION_MAX_BYTES, () => ctrl.abort());
    const text = new TextDecoder().decode(bytes);
    let payload: unknown = {};
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`Google returned non-JSON (HTTP ${response.status})`);
    }
    return { status: response.status, payload };
  } finally {
    clearTimeout(timer);
  }
}

/** Starts the video. Returns the job id AVT stores (gemini-omni:<interaction id>). */
export async function submitOmniVideo(
  key: string,
  plan: OmniPlan,
  images: { start?: OmniImage | null; end?: OmniImage | null; references?: OmniImage[] },
  previousInteractionId: string | null,
  fetchImpl: FetchLike = fetch,
): Promise<{ jobId: string; interactionId: string; status: string }> {
  const body = buildOmniBody(plan, images, previousInteractionId);
  const { status, payload } = await googleJson(
    `${OMNI_API_BASE}/interactions`,
    key,
    { method: "POST", body },
    fetchImpl,
    120_000,
  );
  if (status >= 400) throw new Error(omniErrorMessage(payload, status));
  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const id = record.id;
  if (!isOmniInteractionId(id)) {
    throw new Error("Google accepted the request and returned no interaction id AVT can poll");
  }
  const model = typeof record.model === "string" ? record.model : null;
  if (model && model !== plan.model) {
    throw new Error(
      `Google started ${model} after AVT asked for ${plan.model}. The interaction ${id} was not recorded as the model you chose.`,
    );
  }
  return {
    jobId: omniJobId(id),
    interactionId: id,
    status: typeof record.status === "string" ? record.status : "in_progress",
  };
}

export async function pollOmniJob(
  key: string,
  jobId: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ interpreted: InterpretedInteraction; envelope: Record<string, unknown> }> {
  const id = interactionIdOf(jobId);
  const { status, payload } = await googleJson(
    interactionUrl(id),
    key,
    { method: "GET" },
    fetchImpl,
    90_000,
  );
  if (status >= 400) throw new Error(omniErrorMessage(payload, status));
  const interpreted = interpretInteraction(payload);
  if ("ok" in interpreted) throw new Error(interpreted.detail);
  return { interpreted, envelope: omniStatusEnvelope(jobId, interpreted) };
}

async function downloadFileUri(
  key: string,
  uri: string,
  fetchImpl: FetchLike,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  if (!isGeminiFileUri(uri))
    throw new Error("Google returned a video link AVT will not fetch with the key");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120_000);
  try {
    let response = await fetchImpl(uri, {
      headers: { "x-goog-api-key": key },
      signal: ctrl.signal,
      redirect: "manual",
    });
    if (response.status >= 300 && response.status < 400) {
      // The file may be served from another Google host: follow once, without the key.
      const next = response.headers.get("location");
      if (!next) throw new Error("Google's video link redirected nowhere");
      const target = new URL(next, uri);
      if (
        target.protocol !== "https:" ||
        !/(^|\.)(googleapis|googleusercontent)\.com$/.test(target.hostname)
      ) {
        throw new Error("Google's video link redirected to a host AVT will not fetch");
      }
      response = await fetchImpl(target.toString(), { signal: ctrl.signal, redirect: "error" });
    }
    if (!response.ok) throw new Error(`Google's video link returned HTTP ${response.status}`);
    const headers = acceptDownloadHeaders({
      contentLength: response.headers.get("content-length"),
      contentType: response.headers.get("content-type"),
      strictType: false,
    });
    if (!headers.ok) throw new Error(`Omni download refused: ${headers.why}`);
    if (!response.body) throw new Error("Google's video link returned no body");
    const bytes = await readBounded(response.body, DOWNLOAD_MAX_BYTES, () => ctrl.abort());
    return { bytes, contentType: "video/mp4" };
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadOmniVideo(
  key: string,
  jobId: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  const { interpreted } = await pollOmniJob(key, jobId, fetchImpl);
  if (interpreted.state === "running") throw new Error("Google has not finished the clip yet");
  if (interpreted.state === "failed") throw new Error(interpreted.message);
  if (interpreted.bytesBase64) {
    const bytes = base64ToBytes(interpreted.bytesBase64);
    if (bytes.byteLength > DOWNLOAD_MAX_BYTES) {
      throw new Error(
        `Google returned ${Math.round(bytes.byteLength / 1048576)} MB, over the download cap`,
      );
    }
    if (bytes.byteLength === 0) throw new Error("Google returned an empty video");
    return { bytes, contentType: interpreted.mimeType || "video/mp4" };
  }
  return downloadFileUri(key, interpreted.uri!, fetchImpl);
}
