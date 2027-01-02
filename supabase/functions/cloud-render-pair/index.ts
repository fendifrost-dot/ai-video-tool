// Exchange a short-lived Mac pairing code for a scoped machine credential.
// The plaintext credential is returned once and is never logged. $0.
// verify_jwt = false: the Mac has no session yet. The pairing code is the only door.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { HEADLESS_RENDER_SCOPE, PAIRING_LABEL, normalizePairingCode } from "../_shared/machinePairing.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function newSecret() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json(405, { error: "POST a pairing code" });

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !service) return json(500, { error: "server_misconfigured" });

  let body: { code?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "the pairing request has to be JSON" });
  }
  const code = normalizePairingCode(body.code);
  if (!code) return json(400, { error: "that pairing code is not valid" });

  const db = createClient(url, service, { auth: { persistSession: false } });
  const hash = await sha256Hex(code);
  const now = new Date().toISOString();
  const { data: claimed, error: claimError } = await db
    .from("machine_pairing_codes")
    .update({ used_at: now })
    .eq("code_sha256", hash)
    .is("used_at", null)
    .gt("expires_at", now)
    .select("id, owner_user_id")
    .maybeSingle();
  if (claimError) return json(500, { error: "pairing_failed" });
  if (!claimed?.owner_user_id) return json(400, { error: "that pairing code is expired, already used, or unknown" });

  const secret = newSecret();
  const { data: cred, error: credError } = await db
    .from("batch_credentials")
    .insert({
      owner_user_id: claimed.owner_user_id,
      secret_sha256: await sha256Hex(secret),
      label: PAIRING_LABEL,
      created_by: claimed.owner_user_id,
      scope: HEADLESS_RENDER_SCOPE,
      note: "Minted by Mac pairing. Limited to headless-render queue and get.",
    })
    .select("id, label, scope, created_at")
    .single();
  if (credError || !cred) return json(500, { error: "could not mint the Mac credential" });

  await db.from("machine_pairing_codes").update({ credential_id: cred.id }).eq("id", claimed.id);

  return json(200, {
    ok: true,
    label: cred.label,
    scope: cred.scope,
    credential_id: cred.id,
    secret,
  });
});
