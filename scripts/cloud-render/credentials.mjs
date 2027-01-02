// Find the AVT machine credential on the Mac. Never prints the secret.

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const SECRET = /^[0-9a-f]{64}$/;

function fromEnvFile(path) {
  if (!existsSync(path)) return null;
  const text = readFileSync(path, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const m = /^(?:export\s+)?(?:AVT_BATCH_SECRET|AVT_MCP_SECRET|AVT_CLOUD_RENDER_SECRET)=([0-9a-f]{64})\s*$/.exec(line.trim());
    if (m) return m[1];
  }
  const any = text.match(/\b[0-9a-f]{64}\b/);
  return any ? any[0] : null;
}

function fromJson(path) {
  if (!existsSync(path)) return null;
  let data;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
  const stack = [data];
  while (stack.length) {
    const cur = stack.pop();
    if (!cur || typeof cur !== "object") continue;
    for (const value of Object.values(cur)) {
      if (typeof value === "string") {
        const bearer = /^bearer\s+([0-9a-f]{64})$/i.exec(value.trim());
        if (bearer) return bearer[1];
        if (SECRET.test(value.trim())) return value.trim();
        const tail = value.trim().split("/").pop();
        if (tail && SECRET.test(tail) && value.includes("avt-mcp")) return tail;
      } else if (value && typeof value === "object") stack.push(value);
    }
  }
  return null;
}

export function findCredential({ env = process.env, home = homedir() } = {}) {
  for (const key of ["AVT_BATCH_SECRET", "AVT_MCP_SECRET", "AVT_CLOUD_RENDER_SECRET"]) {
    const value = env[key]?.trim();
    if (value && SECRET.test(value)) return { secret: value, source: key };
  }
  const files = [
    join(home, ".config/avt/cloud-render.env"),
    join(home, ".secrets/avt_mcp.env"),
    join(home, ".secrets/avt_batch.env"),
    join(home, ".claude.json"),
    join(home, ".claude/settings.json"),
    join(home, ".mcp.json"),
  ];
  for (const path of files) {
    const secret = path.endsWith(".json") ? fromJson(path) : fromEnvFile(path);
    if (secret) return { secret, source: path };
  }
  return null;
}

export function findProjectId({ env = process.env, home = homedir() } = {}) {
  if (env.AVT_CLOUD_RENDER_PROJECT_ID && /^[0-9a-f-]{36}$/i.test(env.AVT_CLOUD_RENDER_PROJECT_ID)) return env.AVT_CLOUD_RENDER_PROJECT_ID;
  const path = join(home, ".config/avt/cloud-render.env");
  if (!existsSync(path)) return null;
  const m = /^(?:export\s+)?AVT_CLOUD_RENDER_PROJECT_ID=([0-9a-f-]{36})\s*$/im.exec(readFileSync(path, "utf8"));
  return m ? m[1] : null;
}
