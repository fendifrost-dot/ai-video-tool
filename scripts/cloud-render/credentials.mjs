// Find the AVT machine credential on the Mac. Never prints the secret.
// The same 64-hex machine credential Claude uses for AVT MCP is the credential
// queue_headless_render and get_headless_render accept: both run as that owner.

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const SECRET = /^[0-9a-f]{64}$/;

function pushSecret(list, value) {
  if (typeof value !== "string") return;
  const text = value.trim();
  const bearer = /^bearer\s+([0-9a-f]{64})$/i.exec(text);
  if (bearer) list.push(bearer[1]);
  else if (SECRET.test(text)) list.push(text);
  else {
    const tail = text.split("/").pop() ?? "";
    if (SECRET.test(tail) && /avt-mcp/i.test(text)) list.push(tail);
    const key = /[?&]key=([0-9a-f]{64})\b/i.exec(text);
    if (key) list.push(key[1]);
  }
}

function fromEnvFile(path) {
  if (!existsSync(path)) return [];
  const found = [];
  const text = readFileSync(path, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const m = /^(?:export\s+)?(?:AVT_BATCH_SECRET|AVT_MCP_SECRET|AVT_CLOUD_RENDER_SECRET)=([0-9a-f]{64})\s*$/.exec(line.trim());
    if (m) found.push(m[1]);
  }
  return found;
}

function walkJson(value, list, avtContext) {
  if (typeof value === "string") {
    if (avtContext) pushSecret(list, value);
    else if (/avt-mcp/i.test(value)) pushSecret(list, value);
    return;
  }
  if (!value || typeof value !== "object") return;
  const entries = Object.entries(value);
  const here = avtContext || entries.some(([key, item]) => /avt/i.test(key) || (typeof item === "string" && /avt-mcp/i.test(item)));
  for (const [, item] of entries) walkJson(item, list, here);
}

function fromJson(path) {
  if (!existsSync(path)) return [];
  try {
    const found = [];
    walkJson(JSON.parse(readFileSync(path, "utf8")), found, false);
    return found;
  } catch {
    return [];
  }
}

function unique(list) {
  return [...new Set(list.filter((item) => SECRET.test(item)))];
}

export function credentialCandidates({ env = process.env, home = homedir() } = {}) {
  const found = [];
  for (const key of ["AVT_BATCH_SECRET", "AVT_MCP_SECRET", "AVT_CLOUD_RENDER_SECRET"]) {
    const value = env[key]?.trim();
    if (value && SECRET.test(value)) found.push({ secret: value, source: key });
  }
  const files = [
    join(home, ".config/avt/cloud-render.env"),
    join(home, ".secrets/avt_mcp.env"),
    join(home, ".secrets/avt_batch.env"),
    join(home, ".claude.json"),
    join(home, ".claude/settings.json"),
    join(home, ".claude/settings.local.json"),
    join(home, ".mcp.json"),
    join(home, "Library/Application Support/Claude/claude_desktop_config.json"),
  ];
  for (const path of files) {
    const secrets = path.endsWith(".json") ? fromJson(path) : fromEnvFile(path);
    for (const secret of unique(secrets)) found.push({ secret, source: path });
  }
  const seen = new Set();
  return found.filter((item) => {
    if (seen.has(item.secret)) return false;
    seen.add(item.secret);
    return true;
  });
}

export function findCredential(opts = {}) {
  return credentialCandidates(opts)[0] ?? null;
}

export function findProjectId({ env = process.env, home = homedir() } = {}) {
  if (env.AVT_CLOUD_RENDER_PROJECT_ID && /^[0-9a-f-]{36}$/i.test(env.AVT_CLOUD_RENDER_PROJECT_ID)) return env.AVT_CLOUD_RENDER_PROJECT_ID;
  const path = join(home, ".config/avt/cloud-render.env");
  if (!existsSync(path)) return null;
  const m = /^(?:export\s+)?AVT_CLOUD_RENDER_PROJECT_ID=([0-9a-f-]{36})\s*$/im.exec(readFileSync(path, "utf8"));
  return m ? m[1] : null;
}
