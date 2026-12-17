// AVT edge function — elevenlabs-audio
//
// Voiceovers and sound effects from ElevenLabs, saved in the project (Fendi, 17 Dec 2026: "we need to be able to do
// voice overs as the main need but also sound fx can be added as well").
//
//   { action: "status" }                          key check: plan, credits used and left. Free.
//   { action: "voices" }                          the account's voices and the speech models it can use. Free.
//   { action: "speak", projectId, text, voiceId } a voiceover. Uses the account's credits.
//   { action: "sound", projectId, text }          a sound effect. Uses the account's credits.
// dryRun: true on speak or sound answers with the exact request and sends nothing.
//
// The file is saved as a project asset of type "sfx" in project-clips, metadata audio_kind "voiceover" or
// "sound_effect". It is never type "audio": the newest "audio" asset of a project IS its song.
// The in-app Timeline renders the song only. These files reach a cut by download or in the export package (audio/).
//
// An agent asks Fendi for the voice and the words before a "speak". This is a new voice reading text. It is not a
// lip sync, it never touches his picture, and it never replaces his vocal.
//
// Auth: user JWT (verify_jwt) and getUser(); anonymous sessions are refused. Reads and writes are the caller's (RLS).
// Env: ELEVENLABS_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY. The key is never returned or logged.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {
  ELEVEN_BASE,
  elevenError,
  OUTPUT_FORMATS,
  planAudio,
  secondsOf,
  speechModelsFrom,
  voicesFrom,
  type AudioBody,
} from "./contract.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const READ_TIMEOUT_MS = 20_000;
const GENERATE_TIMEOUT_MS = 120_000;
const MAX_VOICE_PAGES = 5;

type Body = AudioBody;

function eleven(
  key: string,
  path: string,
  init: { method?: string; body?: string; timeoutMs: number },
): Promise<Response> {
  return fetch(`${ELEVEN_BASE}${path}`, {
    method: init.method ?? "GET",
    headers: { "xi-api-key": key, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    body: init.body,
    signal: AbortSignal.timeout(init.timeoutMs),
  });
}

async function readJson(
  key: string,
  path: string,
): Promise<{ ok: true; data: unknown } | { ok: false; error: string; detail: string }> {
  try {
    const r = await eleven(key, path, { timeoutMs: READ_TIMEOUT_MS });
    const text = await r.text();
    if (!r.ok) return { ok: false, ...elevenError(r.status, text) };
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return {
      ok: false,
      error: "elevenlabs_unreachable",
      detail: "ElevenLabs could not be reached or did not answer properly.",
    };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !anonKey) return json(500, { ok: false, error: "server_misconfigured" });

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.toLowerCase().startsWith("bearer "))
    return json(401, { ok: false, error: "missing_bearer" });
  const user = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userErr } = await user.auth.getUser();
  if (userErr || !userData?.user) return json(401, { ok: false, error: "unauthenticated" });
  if ((userData.user as { is_anonymous?: boolean }).is_anonymous === true)
    return json(403, {
      ok: false,
      error: "sign_in_required",
      detail: "Sign in to use ElevenLabs.",
    });
  const userId = userData.user.id;

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, error: "invalid_json" });
  }

  const key = Deno.env.get("ELEVENLABS_API_KEY")?.trim() ?? "";
  const noKey = () =>
    json(503, {
      ok: false,
      error: "elevenlabs_key_missing",
      detail: "ELEVENLABS_API_KEY is not set in AVT's Lovable Cloud secrets.",
      billed: false,
    });

  if (body?.action === "status") {
    if (!key) return noKey();
    const sub = await readJson(key, "/v1/user/subscription");
    if (!sub.ok) return json(502, { ...sub, billed: false });
    const s = (sub.data ?? {}) as Record<string, unknown>;
    return json(200, {
      ok: true,
      plan: s.tier ?? null,
      planStatus: s.status ?? null,
      creditsUsed: s.character_count ?? null,
      creditsLimit: s.character_limit ?? null,
      resetsAtUnix: s.next_character_count_reset_unix ?? null,
    });
  }

  if (body?.action === "voices") {
    if (!key) return noKey();
    const voices = [];
    let token = "";
    let more = false;
    for (let page = 0; page < MAX_VOICE_PAGES; page += 1) {
      const r = await readJson(
        key,
        `/v2/voices?page_size=100&include_total_count=false${token ? `&next_page_token=${encodeURIComponent(token)}` : ""}`,
      );
      if (!r.ok) return json(502, { ...r, billed: false });
      voices.push(...voicesFrom(r.data));
      const next = r.data as { has_more?: unknown; next_page_token?: unknown };
      more = next?.has_more === true && typeof next.next_page_token === "string";
      if (!more) break;
      token = String(next.next_page_token);
    }
    const models = await readJson(key, "/v1/models");
    if (!models.ok) return json(502, { ...models, billed: false });
    return json(200, {
      ok: true,
      voices,
      voicesTruncated: more,
      models: speechModelsFrom(models.data),
    });
  }

  const planned = planAudio(body);
  if (!planned.ok) return json(400, { ...planned, billed: false });
  const plan = planned.plan;

  const { data: project, error: projectErr } = await user
    .from("video_projects")
    .select("id, user_id")
    .eq("id", plan.projectId)
    .maybeSingle();
  if (projectErr)
    return json(500, {
      ok: false,
      error: "project_query_failed",
      detail: projectErr.message,
      billed: false,
    });
  if (!project || project.user_id !== userId)
    return json(404, { ok: false, error: "project_not_found", billed: false });

  if (plan.dryRun)
    return json(200, {
      ok: true,
      dryRun: true,
      billed: false,
      kind: plan.kind,
      model: plan.model,
      characters: plan.text.length,
      keySet: !!key,
      request: { path: plan.path, body: plan.request },
    });
  if (!key) return noKey();

  let bytes: Uint8Array;
  let credits: number | null = null;
  let requestId: string | null = null;
  try {
    const r = await eleven(key, plan.path, {
      method: "POST",
      body: JSON.stringify(plan.request),
      timeoutMs: GENERATE_TIMEOUT_MS,
    });
    if (!r.ok)
      return json(502, { ok: false, ...elevenError(r.status, await r.text()), billed: false });
    bytes = new Uint8Array(await r.arrayBuffer());
    // Not in the API reference. Kept when ElevenLabs sends them, null otherwise.
    const cost = Number(r.headers.get("character-cost") ?? NaN);
    credits = Number.isFinite(cost) ? cost : null;
    requestId = r.headers.get("request-id");
  } catch {
    return json(502, {
      ok: false,
      error: "elevenlabs_unreachable",
      detail:
        "ElevenLabs did not finish answering. It may still have used credits; check the balance before trying again.",
      billed: null,
    });
  }
  if (!bytes.length)
    return json(502, {
      ok: false,
      error: "empty_audio",
      detail: "ElevenLabs answered with an empty file.",
      billed: null,
    });

  const format = OUTPUT_FORMATS[plan.format];
  const path = `${userId}/${plan.projectId}/elevenlabs/${plan.kind}_${crypto.randomUUID()}.${format.ext}`;
  const up = await user.storage
    .from("project-clips")
    .upload(path, bytes, { contentType: format.mime, upsert: false });
  if (up.error)
    return json(500, {
      ok: false,
      error: "store_failed",
      detail: `The audio was made but could not be saved: ${up.error.message}`,
      billed: true,
    });
  const { data: asset, error: assetErr } = await user
    .from("project_assets")
    .insert({
      user_id: userId,
      project_id: plan.projectId,
      asset_type: "sfx",
      file_url: path,
      source_tool: "other",
      metadata_json: {
        bucket: "project-clips",
        mime_type: format.mime,
        original_filename: `${
          plan.label
            .replace(/[^A-Za-z0-9 _-]+/g, "")
            .trim()
            .slice(0, 50) || plan.kind
        }.${format.ext}`,
        size_bytes: bytes.length,
        duration_seconds: secondsOf(plan.format, bytes.length),
        audio_kind: plan.kind,
        provider: "elevenlabs",
        model: plan.model,
        label: plan.label,
        text: plan.text,
        voice_id: plan.voiceId,
        voice_name: plan.voiceName,
        output_format: plan.format,
        request: plan.request,
        credits,
        request_id: requestId,
      },
    })
    .select("*")
    .single();
  if (assetErr || !asset)
    return json(500, {
      ok: false,
      error: "file_failed",
      detail: `The audio was saved at project-clips/${path} but not listed in the project: ${assetErr?.message ?? "no row"}`,
      billed: true,
    });
  return json(200, { ok: true, billed: true, credits, asset });
});
