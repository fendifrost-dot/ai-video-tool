// Wake cmew-blender-l4 through the Compute Engine REST API over IPv4.
// gcloud runs Python with -S, so a sitecustomize IPv4 hook never loads and each call can hang on IPv6.
import { spawn } from "node:child_process";
import { createSign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { abortError, COMPUTE_TIMEOUT_MS, fetchIpv4 } from "./netPrefer.mjs";

const PROJECT = "avt-render";
const PRIMARY = "cmew-blender-l4";
const PRIMARY_ZONE = "us-central1-b";
const FALLBACK_ZONES = ["us-central1-a", "us-central1-c", "us-east4-a", "us-east4-b", "us-east1-b", "us-west1-a", "us-west1-b"];
const IMAGE = "cmew-blender-l4-image";
const LAUNCHER = "avt-render-launcher@avt-render.iam.gserviceaccount.com";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/compute";
export const WAKE_BUDGET_MS = 10 * 60 * 1000;

const created = [];
let cachedToken = null;

function fallbackName(zone) {
  return `gcp-l4-fb-${zone}`;
}

function zoneOf(instance) {
  return String(instance.zone ?? "").split("/").pop() ?? "";
}

function stockout(text) {
  return /ZONE_RESOURCE_POOL_EXHAUSTED|STOCKOUT|does not have enough resources/i.test(text);
}

function quota(text) {
  return /GPUS_ALL_REGIONS|QUOTA_EXCEEDED|Quota .* exceeded/i.test(text);
}

function readJson(path) {
  if (!path || !existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

export function launcherKeyFromMac({ env = process.env, home = env.HOME || homedir() } = {}) {
  const candidates = [];
  if (env.AVT_RENDER_LAUNCHER_JSON) candidates.push(env.AVT_RENDER_LAUNCHER_JSON);
  for (const path of [
    env.GOOGLE_APPLICATION_CREDENTIALS,
    join(home, ".config/avt/avt-render-launcher.json"),
    join(home, ".config/avt/gcp-render-sa.json"),
    join(home, ".config/gcloud/application_default_credentials.json"),
  ]) {
    const parsed = readJson(path);
    if (parsed) candidates.push(JSON.stringify(parsed));
  }
  for (const raw of candidates) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed.client_email === LAUNCHER && typeof parsed.private_key === "string") {
        return { client_email: parsed.client_email, private_key: parsed.private_key };
      }
    } catch {
      // try the next candidate
    }
  }
  return null;
}

function b64url(value) {
  return Buffer.from(value).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function signJwt(account, nowMs = Date.now()) {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: account.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: Math.floor(nowMs / 1000),
    exp: Math.floor(nowMs / 1000) + 3600,
  }));
  const unsigned = `${header}.${claim}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  return `${unsigned}.${signer.sign(account.private_key, "base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")}`;
}

function gcloudToken({ timeoutMs = 8_000, signal } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("gcloud", ["auth", "print-access-token"], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("gcloud auth print-access-token timed out"));
    }, timeoutMs);
    const onAbort = () => {
      child.kill("SIGKILL");
      reject(abortError(signal));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      const token = out.trim();
      if (code === 0 && token) resolve(token);
      else reject(new Error(err.trim().split("\n").pop() || "gcloud auth print-access-token failed"));
    });
  });
}

export async function accessToken({ signal, fetchImpl, key = launcherKeyFromMac() } = {}) {
  if (cachedToken && cachedToken.expMs - 60_000 > Date.now()) return cachedToken.token;
  if (key) {
    const assertion = signJwt(key);
    const res = await fetchIpv4(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${encodeURIComponent(assertion)}`,
    }, { fetchImpl, timeoutMs: COMPUTE_TIMEOUT_MS, signal });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || typeof body.access_token !== "string") throw new Error("launcher token exchange failed");
    cachedToken = { token: body.access_token, expMs: Date.now() + (Number(body.expires_in) || 3600) * 1000 };
    return cachedToken.token;
  }
  const token = await gcloudToken({ signal });
  cachedToken = { token, expMs: Date.now() + 45 * 60 * 1000 };
  return token;
}

async function compute(path, { method = "GET", body, token, signal, fetchImpl } = {}) {
  const res = await fetchIpv4(`https://compute.googleapis.com/compute/v1/projects/${PROJECT}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }, { fetchImpl, timeoutMs: COMPUTE_TIMEOUT_MS, signal, retries: 3 });
  const text = await res.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { json = { error: { message: text.slice(0, 300) } }; }
  const message = json?.error?.message || json?.error?.errors?.[0]?.message || text;
  return { ok: res.ok, status: res.status, json, message: String(message || "") };
}

export async function listL4Instances({ token, signal, fetchImpl } = {}) {
  const filter = encodeURIComponent(`name eq "${PRIMARY}" OR name eq "gcp-l4-fb-.*"`);
  const found = [];
  let page = "";
  do {
    const path = `/aggregated/instances?filter=${filter}${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`;
    const res = await compute(path, { token, signal, fetchImpl });
    if (!res.ok) throw new Error(`Compute aggregatedList failed: ${res.message || res.status}`);
    const items = res.json.items && typeof res.json.items === "object" ? res.json.items : {};
    for (const scope of Object.values(items)) {
      for (const instance of scope.instances ?? []) found.push(instance);
    }
    page = res.json.nextPageToken || "";
  } while (page);
  return found;
}

async function waitOperation(op, { token, signal, fetchImpl, zone }) {
  const name = op?.name;
  if (!name) return { ok: true };
  const base = zone ? `/zones/${zone}/operations/${name}` : `/global/operations/${name}`;
  while (!signal?.aborted) {
    const res = await compute(base, { token, signal, fetchImpl });
    if (res.json.status === "DONE") {
      const err = res.json.error?.errors?.[0]?.message || res.json.httpErrorMessage || "";
      return { ok: !res.json.error, message: String(err) };
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw abortError(signal);
}

async function startInstance(name, zone, ctx) {
  const res = await compute(`/zones/${zone}/instances/${name}/start`, { method: "POST", ...ctx });
  if (!res.ok) return { ok: false, message: res.message };
  return waitOperation(res.json, { ...ctx, zone });
}

async function ensureImage(ctx, say) {
  const existing = await compute(`/global/machineImages/${IMAGE}`, ctx);
  if (existing.ok) return true;
  say(`avt-cloud-render: creating machine image ${IMAGE} from ${PRIMARY}`);
  const made = await compute("/global/machineImages", {
    method: "POST",
    body: {
      name: IMAGE,
      sourceInstance: `projects/${PROJECT}/zones/${PRIMARY_ZONE}/instances/${PRIMARY}`,
    },
    ...ctx,
  });
  if (!made.ok) {
    say(`avt-cloud-render: machine image failed: ${made.message}`);
    return false;
  }
  const done = await waitOperation(made.json, { ...ctx, zone: null });
  if (!done.ok) say(`avt-cloud-render: machine image failed: ${done.message}`);
  return done.ok;
}

function runningFallback(instances) {
  return instances.find((instance) => String(instance.name).startsWith("gcp-l4-fb-") && instance.status === "RUNNING") ?? null;
}

export async function wakeL4({
  say = (line) => console.error(line),
  budgetMs = WAKE_BUDGET_MS,
  signal,
  fetchImpl,
  token,
  request,
} = {}) {
  const budget = new AbortController();
  const timer = setTimeout(() => budget.abort(new Error("no L4 worker started within 10 minutes")), budgetMs);
  const onOuter = () => budget.abort(signal.reason ?? new Error("wake aborted"));
  signal?.addEventListener("abort", onOuter, { once: true });
  const work = (async () => {
    if (request) return request(budget.signal);
    const bearer = token ?? await accessToken({ signal: budget.signal, fetchImpl });
    const ctx = { token: bearer, signal: budget.signal, fetchImpl };
    let instances = await listL4Instances(ctx);
    const primary = instances.find((instance) => instance.name === PRIMARY);
    if (!primary) {
      say(`avt-cloud-render: could not read ${PRIMARY} from the Compute API`);
      return { ok: false, reason: "gcloud" };
    }
    say(`avt-cloud-render: ${PRIMARY} is ${primary.status}`);
    if (primary.status === "RUNNING") return { ok: true, status: "RUNNING" };

    if (primary.status === "TERMINATED" || primary.status === "STOPPED") {
      say(`avt-cloud-render: starting ${PRIMARY} in ${PRIMARY_ZONE}`);
      const started = await startInstance(PRIMARY, PRIMARY_ZONE, ctx);
      if (started.ok) return { ok: true, status: "STARTING" };
      if (quota(started.message)) {
        instances = await listL4Instances(ctx);
        const reused = runningFallback(instances);
        if (reused) {
          say(`avt-cloud-render: reusing running fallback ${reused.name}`);
          return { ok: true, status: "RUNNING", fallback: reused.name };
        }
      }
      if (!stockout(started.message) && !quota(started.message)) {
        say(`avt-cloud-render: start failed: ${started.message}`);
        return { ok: false, reason: "start" };
      }
      say(`avt-cloud-render: ${PRIMARY_ZONE} cannot start the L4; trying other zones`);
    }

    if (!(await ensureImage(ctx, say))) return { ok: false, reason: "image" };

    instances = await listL4Instances(ctx);
    for (const zone of FALLBACK_ZONES) {
      if (budget.signal.aborted) throw abortError(budget.signal);
      const name = fallbackName(zone);
      const existing = instances.find((instance) => instance.name === name);
      if (existing?.status === "RUNNING") {
        say(`avt-cloud-render: fallback ${name} is already RUNNING`);
        return { ok: true, status: "RUNNING", fallback: name };
      }
      if (existing && (existing.status === "TERMINATED" || existing.status === "STOPPED")) {
        const started = await startInstance(name, zone, ctx);
        if (started.ok) return { ok: true, status: "STARTING", fallback: name };
        if (quota(started.message)) {
          const reused = runningFallback(await listL4Instances(ctx));
          if (reused) return { ok: true, status: "RUNNING", fallback: reused.name };
        }
        if (!stockout(started.message) && !quota(started.message)) continue;
      }
      say(`avt-cloud-render: creating fallback L4 ${name} in ${zone}`);
      const made = await compute(`/zones/${zone}/instances`, {
        method: "POST",
        body: { name, sourceMachineImage: `projects/${PROJECT}/global/machineImages/${IMAGE}` },
        ...ctx,
      });
      if (made.ok) {
        created.push({ name, zone });
        const done = await waitOperation(made.json, { ...ctx, zone });
        if (done.ok) return { ok: true, status: "STARTING", fallback: name };
        if (quota(done.message) || stockout(done.message)) continue;
        say(`avt-cloud-render: ${zone} create failed: ${done.message}`);
        continue;
      }
      if (quota(made.message)) {
        const reused = runningFallback(await listL4Instances(ctx));
        if (reused) {
          say(`avt-cloud-render: reusing running fallback ${reused.name}`);
          return { ok: true, status: "RUNNING", fallback: reused.name };
        }
      }
      if (!stockout(made.message) && !quota(made.message)) say(`avt-cloud-render: ${zone} create failed: ${made.message}`);
    }
    return { ok: false, reason: "stockout" };
  })();

  try {
    return await Promise.race([
      work,
      new Promise((_, reject) => {
        const fail = () => reject(abortError(budget.signal));
        if (budget.signal.aborted) fail();
        else budget.signal.addEventListener("abort", fail, { once: true });
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onOuter);
  }
}

async function deleteNamed(names, { say, fetchImpl, token } = {}) {
  const bearer = token ?? await accessToken({ fetchImpl });
  const instances = await listL4Instances({ token: bearer, fetchImpl });
  for (const instance of instances) {
    if (!names(instance.name)) continue;
    const zone = zoneOf(instance);
    say(`avt-cloud-render: deleting fallback ${instance.name}`);
    await compute(`/zones/${zone}/instances/${instance.name}`, { method: "DELETE", token: bearer, fetchImpl });
  }
}

export async function deleteCreatedFallbacks({ say = (line) => console.error(line), fetchImpl, token } = {}) {
  const names = new Set(created.map((item) => item.name));
  created.length = 0;
  if (!names.size) return;
  await deleteNamed((name) => names.has(name), { say, fetchImpl, token });
}

export async function deleteIdleFallbacks({ say = (line) => console.error(line), fetchImpl, token } = {}) {
  created.length = 0;
  await deleteNamed((name) => String(name).startsWith("gcp-l4-fb-"), { say, fetchImpl, token });
}

export function resetWakeState() {
  created.length = 0;
  cachedToken = null;
}
