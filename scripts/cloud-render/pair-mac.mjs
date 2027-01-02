#!/usr/bin/env node
// Exchange a pairing code for the Mac credential. Never prints the secret or the code.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fetchIpv4 } from "./netPrefer.mjs";
import { createMcpClient } from "./mcpClient.mjs";

const PAIR_URL = process.env.AVT_CLOUD_RENDER_PAIR_URL || "https://qoyxgnkvjukovkrvdaiq.supabase.co/functions/v1/cloud-render-pair";
const home = process.env.HOME || homedir();
const conf = process.env.AVT_CLOUD_RENDER_ENV || join(home, ".config/avt/cloud-render.env");
const code = process.argv[2] ?? "";

function writeSecret(secret) {
  mkdirSync(dirname(conf), { recursive: true });
  const previous = existsSync(conf) ? readFileSync(conf, "utf8") : "";
  const lines = previous.split(/\r?\n/).filter((line) => line && !/^(?:export\s+)?AVT_BATCH_SECRET=/.test(line));
  lines.push(`AVT_BATCH_SECRET=${secret}`);
  writeFileSync(conf, `${lines.join("\n")}\n`, { mode: 0o600 });
  chmodSync(conf, 0o600);
}

if (!code.trim()) {
  console.error("pair-mac: pass the pairing code. The code is not printed back.");
  process.exit(2);
}

const res = await fetchIpv4(PAIR_URL, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ code }),
});
const payload = await res.json().catch(() => ({}));
if (!res.ok || typeof payload.secret !== "string" || !/^[0-9a-f]{64}$/.test(payload.secret)) {
  console.error(`pair-mac: pairing failed (${payload.error || `HTTP ${res.status}`}). The secret was not written and was not printed.`);
  process.exit(1);
}
writeSecret(payload.secret);

const mcp = createMcpClient({ secret: payload.secret });
const who = await mcp.call("avt_whoami", {});
if (!who?.user_id) {
  console.error("pair-mac: the credential was stored, but the self-check failed. The secret was not printed.");
  process.exit(1);
}
console.error(`pair-mac: stored credential ${who.credential?.label ?? "mac-studio-cloud-render"} and self-check passed.`);
