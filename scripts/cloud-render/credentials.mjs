// Find the AVT machine credential on the Mac. Never prints the secret.
// Claude Code stores MCP servers in several places. The avt server may carry the
// 64-hex credential in the URL, an Authorization or x-api-key header, or an env block.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const SECRET = /^[0-9a-f]{64}$/;

function pushSecret(list, value, env = process.env) {
  if (typeof value !== "string") return;
  let text = value.trim().replace(/^["']|["']$/g, "");
  const ref = /^\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?$/.exec(text);
  if (ref && typeof env[ref[1]] === "string") text = env[ref[1]].trim();
  const header = /^(?:authorization|x-api-key|x-batch-secret)\s*:\s*(.+)$/i.exec(text);
  if (header) text = header[1].trim();
  const bearer = /^bearer\s+([0-9a-f]{64})$/i.exec(text);
  if (bearer) {
    list.push(bearer[1]);
    return;
  }
  if (SECRET.test(text)) {
    list.push(text);
    return;
  }
  const embedded = text.match(/\b[0-9a-f]{64}\b/);
  if (embedded && (/avt-mcp/i.test(text) || /bearer\s+[0-9a-f]{64}/i.test(text) || /(?:authorization|x-api-key|x-batch-secret)/i.test(text))) {
    list.push(embedded[0]);
  }
  try {
    const url = new URL(text);
    const tail = url.pathname.split("/").filter(Boolean).pop() ?? "";
    if (SECRET.test(tail)) list.push(tail);
    const key = url.searchParams.get("key");
    if (key && SECRET.test(key)) list.push(key);
  } catch {
    // not a URL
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

function looksLikeAvt(name, server) {
  if (/avt/i.test(String(name ?? ""))) return true;
  const blob = JSON.stringify(server ?? {});
  return /avt-mcp/i.test(blob);
}

function secretsFromServer(server, env) {
  const found = [];
  if (!server || typeof server !== "object") return found;
  pushSecret(found, server.url, env);
  if (Array.isArray(server.args)) {
    for (const arg of server.args) pushSecret(found, arg, env);
  }
  for (const block of [server.headers, server.env, server.environment]) {
    if (!block || typeof block !== "object") continue;
    for (const [key, value] of Object.entries(block)) {
      if (typeof value !== "string") continue;
      if (/authorization|x-api-key|x-batch-secret|secret|token|key/i.test(key) || SECRET.test(value.trim()) || /avt-mcp/i.test(value) || /^bearer\s+/i.test(value.trim())) {
        pushSecret(found, value, env);
        pushSecret(found, `${key}: ${value}`, env);
      }
    }
  }
  return found;
}

function serversIn(data) {
  const servers = [];
  if (!data || typeof data !== "object") return servers;
  if (data.mcpServers && typeof data.mcpServers === "object") {
    for (const [name, server] of Object.entries(data.mcpServers)) servers.push([name, server]);
  }
  if (data.projects && typeof data.projects === "object") {
    for (const project of Object.values(data.projects)) {
      if (project?.mcpServers && typeof project.mcpServers === "object") {
        for (const [name, server] of Object.entries(project.mcpServers)) servers.push([name, server]);
      }
    }
  }
  return servers;
}

function fromClaudeJson(path, env) {
  if (!existsSync(path)) return [];
  try {
    const data = JSON.parse(readFileSync(path, "utf8"));
    const found = [];
    for (const [name, server] of serversIn(data)) {
      if (looksLikeAvt(name, server)) found.push(...secretsFromServer(server, env));
    }
    return found;
  } catch {
    return [];
  }
}

function projectConfigFiles(home) {
  const files = [];
  const roots = [join(home, "Projects"), join(home, "projects")];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    let names = [];
    try {
      names = readdirSync(root);
    } catch {
      continue;
    }
    for (const name of names) {
      files.push(join(root, name, ".mcp.json"));
      files.push(join(root, name, ".claude", "settings.json"));
      files.push(join(root, name, ".claude", "settings.local.json"));
    }
  }
  return files;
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
  const envFiles = [
    join(home, ".config/avt/cloud-render.env"),
    join(home, ".secrets/avt_mcp.env"),
    join(home, ".secrets/avt_batch.env"),
  ];
  for (const path of envFiles) {
    for (const secret of unique(fromEnvFile(path))) found.push({ secret, source: path });
  }
  const jsonFiles = [
    join(home, ".claude.json"),
    join(home, ".claude", "settings.json"),
    join(home, ".claude", "settings.local.json"),
    join(home, ".mcp.json"),
    join(home, "Library/Application Support/Claude/claude_desktop_config.json"),
    ...projectConfigFiles(home),
  ];
  for (const path of jsonFiles) {
    for (const secret of unique(fromClaudeJson(path, env))) found.push({ secret, source: path });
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
