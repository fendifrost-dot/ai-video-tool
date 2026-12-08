// The text models the writers may use (treatment-writer-proxy, lyric-visualizer-proxy), and how to reach each.
//
// Fendi, 8 Dec 2026: "The treatment writer and lyric concepts tool, again, should have all options available, not just
// Grok. I never said no Grok. That's not a rule. But for realism, Grok is not the tool to use. But if we shoot a video
// where we want virtual reality, fantasy, something of that nature, Grok will be the perfect tool."
//
// Routes (secrets on the AVT project, names confirmed by Lovable on 8 Dec 2026):
//   xai      https://api.x.ai/v1/chat/completions                 XAI_API_KEY (resolveXaiApiKey)
//   gateway  https://ai.gateway.lovable.dev/v1/chat/completions   LOVABLE_API_KEY (Gemini and OpenAI models)
// The client keeps a copy of the ids and labels (src/lib/treatment/writerModels.ts); a test keeps the two in step.
// Prices are list estimates per million tokens, for the cost gate and the run record; the bill is authoritative.

import { resolveXaiApiKey, xaiKeyMissingMessage } from "./xaiApiKey.ts";

export { TEXT_MODELS, priceOf, textModelOf, unknownModelMessage, type TextModel } from "./textModelList.ts";
import type { TextModel } from "./textModelList.ts";

/** The endpoint and key for a model, or why it cannot be reached (a missing secret, said by name). */
export function routeOf(m: TextModel): { url: string; key: string } | { missing: string } {
  if (m.via === "xai") {
    const key = resolveXaiApiKey();
    return key ? { url: "https://api.x.ai/v1/chat/completions", key } : { missing: xaiKeyMissingMessage() };
  }
  const key = Deno.env.get("LOVABLE_API_KEY")?.trim() ?? "";
  return key ? { url: "https://ai.gateway.lovable.dev/v1/chat/completions", key } : { missing: "LOVABLE_API_KEY is not set on this project (the Lovable AI gateway serves the Gemini and OpenAI writer models)." };
}

type ChatPayload = {
  temperature: number;
  max_tokens: number;
  schema: unknown;
  messages: Array<{ role: "system" | "user"; content: string }>;
};

/** The request body for one model: OpenAI reasoning models take neither a temperature nor max_tokens. */
export function chatBody(m: TextModel, p: ChatPayload, jsonObjectOnly = false): Record<string, unknown> {
  const openai = m.upstream.startsWith("openai/");
  const reasoning = m.via === "gateway";
  // a thinking model spends part of the budget before it answers: give it room
  const budget = reasoning ? Math.min(32_000, p.max_tokens * 4) : p.max_tokens;
  const messages = jsonObjectOnly
    ? [{ role: "system", content: `${p.messages[0]?.content ?? ""}\n\nAnswer with ONE JSON object and nothing else. It must match this JSON schema exactly:\n${JSON.stringify((p.schema as { schema?: unknown })?.schema ?? p.schema)}` }, ...p.messages.slice(1)]
    : p.messages;
  return {
    model: m.upstream,
    ...(openai ? { max_completion_tokens: budget } : { temperature: p.temperature, max_tokens: budget }),
    response_format: jsonObjectOnly ? { type: "json_object" } : { type: "json_schema", json_schema: p.schema },
    messages,
  };
}

/**
 * One chat call. If the gateway refuses the strict schema format (400 naming response_format / json_schema), it asks
 * once more for a plain JSON object with the schema written into the instructions; the caller parses either the same.
 */
export async function postChat(m: TextModel, route: { url: string; key: string }, p: ChatPayload): Promise<{ ok: boolean; status: number; payload: Record<string, unknown> }> {
  const send = async (jsonObjectOnly: boolean) => {
    const res = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${route.key}`, "Content-Type": "application/json" },
      body: JSON.stringify(chatBody(m, p, jsonObjectOnly)),
    });
    const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, payload };
  };
  const first = await send(false);
  if (first.ok || m.via !== "gateway" || first.status !== 400) return first;
  const why = JSON.stringify(first.payload.error ?? first.payload).toLowerCase();
  if (!/response_format|json_schema|schema/.test(why)) return first;
  return await send(true);
}

/** The model's answer text, with a ```json fence removed if a model wrapped it in one. */
export function answerText(payload: Record<string, unknown>): string {
  const choices = payload.choices as Array<{ message?: { content?: string } }> | undefined;
  const text = String(choices?.[0]?.message?.content ?? "").trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(text);
  return fenced ? fenced[1] : text;
}
