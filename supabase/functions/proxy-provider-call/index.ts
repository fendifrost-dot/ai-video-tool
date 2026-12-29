/**
 * proxy-provider-call — thin AVT-side wrapper for Control Center video proxy.
 *
 * video-providers-veo-generate, and a Veo status or result whose id is a Vertex
 * operation, run on Google Cloud Vertex AI in this function. They are not
 * forwarded to Control Center. The caller names veo-3.1-generate-001 or
 * veo-3.1-fast-generate-001. veo-3.1-generate-preview is refused and not rewritten.
 *
 * Validates the calling AVT user JWT (default verify_jwt = true), looks up
 * the AVT_PROXY_KEY secret, and forwards the request to Control Center's
 * matching edge function. Returns CC's response envelope verbatim.
 *
 * This keeps the shared secret out of the browser bundle. AVT pages call
 * THIS function; this function calls CC.
 *
 * Request:
 *   POST /functions/v1/proxy-provider-call
 *   Authorization: Bearer <user_jwt>
 *   Content-Type: application/json
 *   Body: {
 *     "endpoint": "video-providers-runway-generate" |
 *                 "video-providers-runway-video-edit" |
 *                 "video-providers-veo-generate" |
 *                 "video-providers-pika-generate" |
 *                 "video-providers-fal-generate" |
 *                 "video-providers-grok-generate" |
 *                 "video-providers-higgsfield-generate" |
 *                 "video-providers-higgsfield-model" |
 *                 "video-providers-job-status" |
 *                 "video-providers-job-result" |
 *                 "ai-draft-treatment",
 *     "method": "POST" | "GET",
 *     "query": { ...optional, used for status/result endpoints... },
 *     "body": { ...forwarded verbatim, generate endpoints... }
 *   }
 *
 * Response: { ok, ... } — whatever CC returned, or the Vertex envelope for Veo.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { blockUnconfirmedModel, generationCallFromProxy } from "../_shared/modelChoice.ts";
import { blockWithoutCurrentSpec, specGateCallFromBody } from "../_shared/shotSpecGate.ts";
import { isVertexOperationName, planVertexGenerate, readVertexEnv } from "../_shared/vertexVeo.ts";
import { fetchStartFrame, pollVertexOperation, submitVertexVideo } from "../_shared/vertexVeoClient.ts";
import { isOmniJobId } from "../_shared/geminiOmni.ts";
import { pollOmniJob } from "../_shared/geminiOmniClient.ts";
import { controlCenterConfig } from "../_shared/controlCenterClient.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

const ALLOWED_ENDPOINTS = new Set([
  "video-providers-runway-generate",
  // Runway video EDIT (/v1/video_to_video). Separate CC function from -generate:
  // editing carries a source video, timed keyframes and reference lists that the
  // generation contract has no room for. Used by runway-video-edit-proxy.
  "video-providers-runway-video-edit",
  "video-providers-veo-generate",
  "video-providers-pika-generate",
  "video-providers-fal-generate",
  "video-providers-grok-generate",
  "video-providers-higgsfield-generate",
  // Higgsfield catalogue (Kling / Hailuo text-to-video and image-to-video): the world-builder lane
  "video-providers-higgsfield-model",
  "image-providers-grok-edit",
  "video-providers-job-status",
  "video-providers-job-result",
  "ai-draft-treatment",
  "research-provider-docs",
]);

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse(405, { ok: false, errorCode: "INVALID_INPUT", errorMessage: "Method must be POST" });

  // Verify user JWT (so only signed-in users can spend our API budget).
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return jsonResponse(401, { ok: false, errorCode: "UNAUTHORISED", errorMessage: "Missing bearer token" });
  }
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return jsonResponse(401, { ok: false, errorCode: "UNAUTHORISED", errorMessage: "Invalid bearer token" });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(400, { ok: false, errorCode: "INVALID_INPUT", errorMessage: "Body is not valid JSON" });
  }
  const endpoint = String(body.endpoint ?? "");
  const method = String(body.method ?? "POST").toUpperCase();
  if (!ALLOWED_ENDPOINTS.has(endpoint)) {
    return jsonResponse(400, { ok: false, errorCode: "INVALID_INPUT", errorMessage: `Unknown endpoint: ${endpoint}` });
  }
  if (method !== "POST" && method !== "GET") {
    return jsonResponse(400, { ok: false, errorCode: "INVALID_INPUT", errorMessage: `Invalid method: ${method}` });
  }

  const inner = body.body && typeof body.body === "object" && !Array.isArray(body.body)
    ? body.body as Record<string, unknown>
    : {};
  const query = body.query as Record<string, string> | undefined;

  if (endpoint === "video-providers-veo-generate") {
    return vertexGenerate(supabase, { ...inner, avt_user_id: userData.user.id });
  }
  if (
    (endpoint === "video-providers-job-status" || endpoint === "video-providers-job-result") &&
    query?.provider === "veo" &&
    typeof query.id === "string" &&
    isVertexOperationName(query.id)
  ) {
    return vertexPoll(query.id);
  }
  // A Gemini Omni job (made by omni-video) is read through Control Center's Omni status route.
  if (
    (endpoint === "video-providers-job-status" || endpoint === "video-providers-job-result") &&
    query?.provider === "gemini" &&
    isOmniJobId(query.id)
  ) {
    return omniPoll(query.id);
  }

  if (endpoint.includes("generate") || endpoint.includes("video-edit") || endpoint.includes("higgsfield") || endpoint.includes("grok-edit")) {
    const specBlocked = await blockWithoutCurrentSpec(supabase, specGateCallFromBody(inner, null, null));
    if (specBlocked) return jsonResponse(specBlocked.status, specBlocked.body);
  }
  const blocked = await blockUnconfirmedModel(supabase, generationCallFromProxy(endpoint, inner));
  if (blocked) return jsonResponse(blocked.status, blocked.body);

  const ccUrl = Deno.env.get("CONTROL_CENTER_URL")?.trim();
  const ccKey = Deno.env.get("AVT_PROXY_KEY")?.trim();
  if (!ccUrl || !ccKey) {
    return jsonResponse(503, {
      ok: false,
      errorCode: "PROVIDER_KEY_NOT_CONFIGURED",
      errorMessage:
        "AVT cannot reach Control Center. CONTROL_CENTER_URL and AVT_PROXY_KEY must be configured as Edge Function secrets on the AI Video Tool Supabase project.",
    });
  }

  // Inject the authenticated user id into the body so CC can stamp it on
  // its audit log without trusting the client-supplied value.
  const enrichedBody = {
    ...(body.body as Record<string, unknown> | undefined ?? {}),
    avt_user_id: userData.user.id,
  };

  const qs = query
    ? "?" + new URLSearchParams(query).toString()
    : "";
  const targetUrl = `${ccUrl.replace(/\/$/, "")}/functions/v1/${endpoint}${qs}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 180_000);
  try {
    const fetchInit: RequestInit = {
      method,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ccKey,
      },
      signal: ctrl.signal,
    };
    if (method === "POST") fetchInit.body = JSON.stringify(enrichedBody);

    const resp = await fetch(targetUrl, fetchInit);
    const text = await resp.text();
    return new Response(text, {
      status: resp.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return jsonResponse(502, {
      ok: false,
      errorCode: "INTERNAL",
      errorMessage: `Control Center proxy failed: ${String(err)}`,
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }
});

// `ReturnType<typeof createClient>` resolves the schema param to `never` under
// Deno check, while a real createClient() call is SupabaseClient<any, "public", any>.
async function vertexGenerate(
  supabase: import("https://esm.sh/@supabase/supabase-js@2.49.4").SupabaseClient,
  inner: Record<string, unknown>,
): Promise<Response> {
  const planned = planVertexGenerate(inner);
  if (!planned.ok) {
    return jsonResponse(400, {
      ok: false,
      error: planned.error,
      errorCode: "INVALID_INPUT",
      errorMessage: planned.detail,
      billed: false,
    });
  }
  const specBlocked = await blockWithoutCurrentSpec(supabase, specGateCallFromBody(inner, null, null));
  if (specBlocked) return jsonResponse(specBlocked.status, specBlocked.body);
  const blocked = await blockUnconfirmedModel(
    supabase,
    generationCallFromProxy("video-providers-veo-generate", { ...inner, modelVariant: planned.plan.model }),
  );
  if (blocked) return jsonResponse(blocked.status, blocked.body);
  const vertex = readVertexEnv((name) => Deno.env.get(name));
  if (!vertex.ok) {
    return jsonResponse(503, {
      ok: false,
      error: "vertex_not_configured",
      errorCode: "PROVIDER_KEY_NOT_CONFIGURED",
      errorMessage: vertex.detail,
      billed: false,
    });
  }
  let image: { base64: string; mimeType: "image/jpeg" | "image/png" } | null = null;
  if (planned.plan.mode === "image_to_video") {
    const frame = await fetchStartFrame(planned.plan.referenceImageUrl ?? "");
    if (!frame.ok) {
      return jsonResponse(400, { ok: false, error: frame.error, errorCode: "INVALID_INPUT", errorMessage: frame.detail, billed: false });
    }
    image = { base64: frame.base64, mimeType: frame.mimeType };
  }
  try {
    const submitted = await submitVertexVideo(vertex.env, planned.plan, image);
    return jsonResponse(200, {
      ok: true,
      providerJobId: submitted.operationName,
      status: "queued",
      model: planned.plan.model,
      modelVariant: planned.plan.model,
      provider: "vertex",
      costEstimateCents: Math.round(planned.plan.estimatedUsd * 100),
      resultUrl: null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return jsonResponse(502, { ok: false, error: "provider_refused", errorCode: "PROVIDER_API_ERROR", errorMessage: message.slice(0, 500), billed: false, retryable: true });
  }
}

async function omniPoll(jobId: string): Promise<Response> {
  const cc = controlCenterConfig();
  if (!cc) {
    return jsonResponse(503, {
      ok: false,
      error: "control_center_not_configured",
      errorCode: "PROVIDER_KEY_NOT_CONFIGURED",
      errorMessage:
        "AVT cannot reach Control Center. CONTROL_CENTER_URL and AVT_PROXY_KEY must be configured as Edge Function secrets on the AI Video Tool Supabase project.",
    });
  }
  try {
    const polled = await pollOmniJob(cc, jobId);
    return jsonResponse(200, polled.envelope);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return jsonResponse(502, { ok: false, errorCode: "PROVIDER_API_ERROR", errorMessage: message.slice(0, 500), retryable: true });
  }
}

async function vertexPoll(operationName: string): Promise<Response> {
  const vertex = readVertexEnv((name) => Deno.env.get(name));
  if (!vertex.ok) {
    return jsonResponse(503, {
      ok: false,
      error: "vertex_not_configured",
      errorCode: "PROVIDER_KEY_NOT_CONFIGURED",
      errorMessage: vertex.detail,
    });
  }
  try {
    const polled = await pollVertexOperation(vertex.env, operationName);
    return jsonResponse(200, polled.envelope);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return jsonResponse(502, { ok: false, errorCode: "PROVIDER_API_ERROR", errorMessage: message.slice(0, 500), retryable: true });
  }
}
