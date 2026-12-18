// Network half of Vertex Veo. vertexVeo.ts is the plan and the response reading.
// A service-account JSON key (VERTEX_SERVICE_ACCOUNT_JSON) is exchanged for an
// access token. The private key never leaves this process and is not written on a job.

import { validateUrl } from "./urlValidator.ts";
import { DOWNLOAD_MAX_BYTES, acceptDownloadHeaders, readBounded } from "./dressConform.ts";
import {
  base64ToBytes,
  buildPredictBody,
  bytesToBase64,
  interpretVertexOperation,
  isVertexOperationName,
  modelIdFromOperation,
  parseGsUri,
  pollUrl,
  predictUrl,
  vertexStatusEnvelope,
  type InterpretedOperation,
  type ServiceAccountKey,
  type VertexEnv,
  type VertexVideoPlan,
} from "./vertexVeo.ts";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const START_FRAME_MAX = 20 * 1024 * 1024;

type FetchLike = typeof fetch;

type TokenCache = { email: string; token: string; expMs: number };
let tokenCache: TokenCache | null = null;

function pemToDer(pem: string): Uint8Array {
  const body = pem.replace(/-----BEGIN [^-]+-----/g, "").replace(/-----END [^-]+-----/g, "").replace(/\s+/g, "");
  return base64ToBytes(body);
}

function base64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function importPrivateKey(pem: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "pkcs8",
    pemToDer(pem).buffer as ArrayBuffer,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

export async function signServiceAccountJwt(account: ServiceAccountKey, nowMs: number): Promise<string> {
  const header = base64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claim = {
    iss: account.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: Math.floor(nowMs / 1000),
    exp: Math.floor(nowMs / 1000) + 3600,
  };
  const payload = base64Url(new TextEncoder().encode(JSON.stringify(claim)));
  const unsigned = `${header}.${payload}`;
  const key = await importPrivateKey(account.private_key);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned),
  );
  return `${unsigned}.${base64Url(new Uint8Array(signature))}`;
}

export async function vertexAccessToken(
  account: ServiceAccountKey,
  fetchImpl: FetchLike = fetch,
  nowMs: number = Date.now(),
): Promise<string> {
  if (tokenCache && tokenCache.email === account.client_email && tokenCache.expMs - 60_000 > nowMs) {
    return tokenCache.token;
  }
  const assertion = await signServiceAccountJwt(account, nowMs);
  const response = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${encodeURIComponent(assertion)}`,
  });
  const text = await response.text();
  let body: { access_token?: unknown; expires_in?: unknown; error?: unknown; error_description?: unknown };
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Vertex token endpoint returned non-JSON (HTTP ${response.status})`);
  }
  if (!response.ok || typeof body.access_token !== "string") {
    const why = typeof body.error_description === "string" ? body.error_description : typeof body.error === "string" ? body.error : `HTTP ${response.status}`;
    throw new Error(`Vertex token request failed: ${why.slice(0, 300)}`);
  }
  const expiresIn = typeof body.expires_in === "number" ? body.expires_in : 3600;
  tokenCache = { email: account.client_email, token: body.access_token, expMs: nowMs + expiresIn * 1000 };
  return body.access_token;
}

/** Test hook. Production calls share one cache per isolate. */
export function clearVertexTokenCache(): void {
  tokenCache = null;
}

async function vertexJson(
  url: string,
  token: string,
  body: unknown,
  fetchImpl: FetchLike,
  timeoutMs: number,
): Promise<{ status: number; payload: unknown }> {
  const host = new URL(url).hostname;
  if (!/^[a-z0-9-]+-aiplatform\.googleapis\.com$/.test(host)) {
    throw new Error("Refusing to send a Vertex token to a host that is not aiplatform.googleapis.com");
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      redirect: "error",
    });
    const text = await response.text();
    let payload: unknown = {};
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`Vertex returned non-JSON (HTTP ${response.status})`);
    }
    return { status: response.status, payload };
  } finally {
    clearTimeout(timer);
  }
}

function vertexErrorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === "object") {
    const error = (payload as { error?: { message?: unknown } }).error;
    if (error && typeof error.message === "string" && error.message.trim()) return error.message.trim().slice(0, 500);
  }
  return `Vertex returned HTTP ${status}`;
}

export async function submitVertexVideo(
  env: VertexEnv,
  plan: VertexVideoPlan,
  image: { base64: string; mimeType: "image/jpeg" | "image/png" } | null,
  fetchImpl: FetchLike = fetch,
): Promise<{ operationName: string }> {
  const token = await vertexAccessToken(env.account, fetchImpl);
  const url = predictUrl(env, plan.model);
  const { status, payload } = await vertexJson(url, token, buildPredictBody(plan, image, env.outputUri), fetchImpl, 60_000);
  const name = payload && typeof payload === "object" ? (payload as { name?: unknown }).name : null;
  if (status >= 400 || typeof name !== "string" || !isVertexOperationName(name)) {
    throw new Error(vertexErrorMessage(payload, status));
  }
  const returned = modelIdFromOperation(name);
  if (returned !== plan.model) {
    throw new Error(`Vertex started ${returned ?? "an unknown model"} after AVT asked for ${plan.model}. The operation was not recorded as the model you chose.`);
  }
  return { operationName: name };
}

export async function pollVertexOperation(
  env: VertexEnv,
  operationName: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ interpreted: InterpretedOperation; envelope: Record<string, unknown> }> {
  if (!isVertexOperationName(operationName)) {
    throw new Error("That id is not a Vertex Veo operation");
  }
  const model = modelIdFromOperation(operationName);
  if (!model) throw new Error("The Vertex operation name has no model id");
  const token = await vertexAccessToken(env.account, fetchImpl);
  const { status, payload } = await vertexJson(
    pollUrl(env, model),
    token,
    { operationName },
    fetchImpl,
    30_000,
  );
  if (status >= 400) throw new Error(vertexErrorMessage(payload, status));
  const interpreted = interpretVertexOperation(payload);
  if ("ok" in interpreted) throw new Error(interpreted.detail);
  return { interpreted, envelope: vertexStatusEnvelope(operationName, interpreted) };
}

export async function downloadVertexVideo(
  env: VertexEnv,
  operationName: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  const { interpreted } = await pollVertexOperation(env, operationName, fetchImpl);
  if (interpreted.state === "running") throw new Error("Vertex has not finished the clip yet");
  if (interpreted.state === "failed") throw new Error(interpreted.message);
  if (interpreted.bytesBase64 && !interpreted.gcsUri) {
    const bytes = base64ToBytes(interpreted.bytesBase64);
    if (bytes.byteLength > DOWNLOAD_MAX_BYTES) {
      throw new Error(`Vertex returned ${Math.round(bytes.byteLength / 1048576)} MB, over the download cap`);
    }
    return { bytes, contentType: interpreted.mimeType || "video/mp4" };
  }
  if (!interpreted.gcsUri) throw new Error("Vertex finished without a video");
  const parsed = parseGsUri(interpreted.gcsUri);
  if (!parsed) throw new Error("Vertex returned a Cloud Storage URI AVT will not fetch");
  const token = await vertexAccessToken(env.account, fetchImpl);
  const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(parsed.bucket)}/o/${encodeURIComponent(parsed.object)}?alt=media`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90_000);
  try {
    const response = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: ctrl.signal,
      redirect: "error",
    });
    if (!response.ok) throw new Error(`Cloud Storage returned HTTP ${response.status} for the Veo clip`);
    const headers = acceptDownloadHeaders({
      contentLength: response.headers.get("content-length"),
      contentType: response.headers.get("content-type"),
      strictType: true,
    });
    if (!headers.ok) throw new Error(`Veo download refused: ${headers.why}`);
    if (!response.body) throw new Error("Cloud Storage returned no clip body");
    const bytes = await readBounded(response.body, DOWNLOAD_MAX_BYTES, () => ctrl.abort());
    return { bytes, contentType: response.headers.get("content-type") ?? "video/mp4" };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchStartFrame(
  url: string,
  fetchImpl: FetchLike = fetch,
  /** Who reads the frame, for the refusal sentence. */
  who = "Vertex image-to-video",
): Promise<{ ok: true; base64: string; mimeType: "image/jpeg" | "image/png" } | { ok: false; error: string; detail: string }> {
  const checked = validateUrl(url);
  if (!checked.ok) {
    return { ok: false, error: "start_frame_url_refused", detail: `The start frame URL was refused (${checked.reason}). Nothing was sent.` };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    let response = await fetchImpl(checked.url.toString(), { signal: ctrl.signal, redirect: "manual" });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      if (!next) return { ok: false, error: "start_frame_redirect", detail: "The start frame redirect had no location. Nothing was sent." };
      const again = validateUrl(new URL(next, checked.url).toString());
      if (!again.ok) {
        return { ok: false, error: "start_frame_url_refused", detail: `The start frame redirect was refused (${again.reason}). Nothing was sent.` };
      }
      response = await fetchImpl(again.url.toString(), { signal: ctrl.signal, redirect: "error" });
    }
    if (!response.ok) {
      return { ok: false, error: "start_frame_fetch_failed", detail: `The start frame returned HTTP ${response.status}. Nothing was sent.` };
    }
    const mime = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (mime !== "image/jpeg" && mime !== "image/png") {
      return {
        ok: false,
        error: "start_frame_type",
        detail: `${who} takes a JPEG or PNG image. This file is ${mime || "an unknown type"}. Nothing was sent.`,
      };
    }
    const declared = response.headers.get("content-length");
    if (declared && Number(declared) > START_FRAME_MAX) {
      return { ok: false, error: "start_frame_too_large", detail: "The start frame is over 20 MB. Nothing was sent." };
    }
    if (!response.body) return { ok: false, error: "start_frame_empty", detail: "The start frame had no body. Nothing was sent." };
    const bytes = await readBounded(response.body, START_FRAME_MAX, () => ctrl.abort());
    return { ok: true, base64: bytesToBase64(bytes), mimeType: mime };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: "start_frame_fetch_failed", detail: message.slice(0, 300) };
  } finally {
    clearTimeout(timer);
  }
}
