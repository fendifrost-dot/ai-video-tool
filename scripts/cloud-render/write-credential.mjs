#!/usr/bin/env node
// Copy a working AVT machine credential into cloud-render.env. Never prints the secret.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { credentialCandidates } from "./credentials.mjs";
import { createMcpClient } from "./mcpClient.mjs";

const home = process.env.HOME || homedir();
const conf = process.env.AVT_CLOUD_RENDER_ENV || join(home, ".config/avt/cloud-render.env");

async function works(secret) {
  try {
    const mcp = createMcpClient({ secret });
    const who = await mcp.call("avt_whoami", {});
    return Boolean(who?.user_id);
  } catch {
    return false;
  }
}

function writeSecret(secret) {
  mkdirSync(dirname(conf), { recursive: true });
  const previous = existsSync(conf) ? readFileSync(conf, "utf8") : "";
  const lines = previous.split(/\r?\n/).filter((line) => line && !/^(?:export\s+)?AVT_BATCH_SECRET=/.test(line));
  lines.push(`AVT_BATCH_SECRET=${secret}`);
  writeFileSync(conf, `${lines.join("\n")}\n`, { mode: 0o600 });
  chmodSync(conf, 0o600);
}

const candidates = credentialCandidates({ home, env: process.env });
if (!candidates.length) {
  console.error("write-credential: no AVT machine credential found in the environment, cloud-render.env, Claude MCP config (~/.claude.json, settings, or a repo .mcp.json).");
  process.exit(2);
}
for (const candidate of candidates) {
  if (await works(candidate.secret)) {
    writeSecret(candidate.secret);
    console.error(`write-credential: stored a working AVT credential from ${candidate.source} in ${conf}`);
    process.exit(0);
  }
}
console.error("write-credential: found a candidate credential, but AVT rejected it. The secret was not written and was not printed.");
process.exit(1);
