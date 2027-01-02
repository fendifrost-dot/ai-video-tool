#!/usr/bin/env node
// Mac-side cloud Blender render. Uploads the job to AVT, pins it to gcp-l4-blender, waits, and
// writes the outputs into the same local folder a local Blender render would have used.
// There is no silent local fallback.

import "./netPrefer.mjs";
import { fetchIpv4 } from "./netPrefer.mjs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseBlenderArgv } from "../../workers/blender/headlessArgv.mjs";
import { credentialCandidates, findProjectId } from "./credentials.mjs";
import { deleteCreatedFallbacks, deleteIdleFallbacks, wakeL4 } from "./wake-l4.mjs";
import { createMcpClient } from "./mcpClient.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKER = process.env.AVT_CLOUD_RENDER_WORKER || "gcp-l4-blender";
const PROJECT_TITLE = "Cloud Blender scratch";

function die(message, code = 1) {
  console.error(`avt-cloud-render: ${message}`);
  process.exit(code);
}

function sha256File(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function usage() {
  return `Usage:
  avt-cloud-render -- blender -b scene.blend -o //out/frame_ -f 1
  avt-cloud-render -- blender -b -P script.py -- --out out
  avt-cloud-render avt set-build --project <id> --set <id>
  avt-cloud-render avt shot-guide --project <id> --guide <id>
  avt-cloud-render --test
  avt-cloud-render wait <job_id> --out <folder>

All renders go to ${WORKER}. AVT_BLENDER_LOCAL is ignored here: this command never runs the Mac's Blender.`;
}

async function clientFromEnv() {
  const candidates = credentialCandidates();
  if (!candidates.length) throw new Error("no AVT machine credential. Run scripts/cloud-render/install-mac.sh so it can copy the Claude AVT MCP credential into ~/.config/avt/cloud-render.env. This command does not use an Anthropic key.");
  let last = "AVT rejected every candidate credential";
  for (const candidate of candidates) {
    try {
      const mcp = createMcpClient({ secret: candidate.secret });
      const who = await mcp.call("avt_whoami", {});
      if (who?.user_id) return mcp;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
  }
  throw new Error(`the AVT machine credential was rejected (${last}). The secret was not printed.`);
}

async function resolveProject(mcp, explicit) {
  if (explicit) return explicit;
  const saved = findProjectId();
  if (saved) return saved;
  const who = await mcp.call("avt_whoami", {});
  const rows = await mcp.call("avt_select", { table: "video_projects", columns: "id,title", filters: [{ column: "title", op: "eq", value: PROJECT_TITLE }], limit: 5 });
  const list = Array.isArray(rows) ? rows : rows?.rows ?? [];
  if (list[0]?.id) return list[0].id;
  const inserted = await mcp.call("avt_insert", { table: "video_projects", rows: [{ user_id: who.user_id, title: PROJECT_TITLE, notes: "Scratch project for Mac cloud Blender renders." }] });
  const made = Array.isArray(inserted) ? inserted[0] : inserted?.rows?.[0] ?? inserted;
  if (!made?.id) throw new Error("could not find or create the Cloud Blender scratch project");
  return made.id;
}

async function uploadOne(mcp, { userId, projectId, path, name }) {
  if (!existsSync(path)) throw new Error(`file not found: ${path}`);
  const bytes = readFileSync(path);
  const sha = sha256File(path);
  const objectPath = `${userId}/${projectId}/cloud-render/${Date.now()}_${name}`;
  const signed = await mcp.call("avt_upload_asset", { mode: "signed_url", bucket: "project-references", path: objectPath, upsert: true });
  const put = await fetchIpv4(signed.signed_url, {
    method: "PUT",
    headers: {
      "content-type": "application/octet-stream",
      "x-upsert": "true",
      ...(signed.token ? { authorization: `Bearer ${signed.token}` } : {}),
    },
    body: bytes,
  });
  if (!put.ok) throw new Error(`upload of ${name} failed: HTTP ${put.status}`);
  await mcp.call("avt_upload_asset", { mode: "finalize", bucket: "project-references", path: objectPath, expected_sha256: sha, expected_bytes: bytes.length });
  const inserted = await mcp.call("avt_insert", {
    table: "project_assets",
    rows: [{
      user_id: userId,
      project_id: projectId,
      asset_type: "other",
      file_url: objectPath,
      source_tool: "manual",
      approval_status: "pending",
      footage_role: "reference",
      sha256: sha,
      size_bytes: bytes.length,
      metadata_json: { bucket: "project-references", sha256: sha, file_size_bytes: bytes.length, original_filename: name, derived_from: { method: "headless-render" } },
      notes: `Cloud Blender input ${name}`,
    }],
  });
  const row = Array.isArray(inserted) ? inserted[0] : inserted?.rows?.[0] ?? inserted;
  if (!row?.id) throw new Error(`could not file ${name} in the project`);
  return { asset_id: row.id, name, sha256: sha };
}

async function waitForJob(mcp, jobId, timeoutMs, { queuedLimitMs = 10 * 60 * 1000, wakeStarted = Date.now() } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const status = await mcp.call("avt_job_status", { job_id: jobId });
    if (status.status === "complete") return status;
    if (status.status === "failed" || status.status === "canceled" || status.status === "cancelled") {
      die(`cloud render ${status.status}: ${status.error || "no reason given"}. There is no local fallback.`);
    }
    if (status.status === "queued" && Date.now() - wakeStarted > queuedLimitMs) {
      await mcp.call("avt_job_cancel", { job_id: jobId });
      const error = new Error(`no L4 worker started within 10 minutes; cancelled ${jobId}`);
      error.code = "L4_UNAVAILABLE";
      throw error;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  die(`cloud render ${jobId} did not finish in time. There is no local fallback.`);
}

function unzipTo(zipPath, outDir) {
  mkdirSync(outDir, { recursive: true });
  const unzip = spawnSync("unzip", ["-o", zipPath, "-d", outDir], { encoding: "utf8" });
  if (unzip.status === 0) return;
  const py = spawnSync("python3", ["-c", "import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])", zipPath, outDir], { encoding: "utf8" });
  if (py.status !== 0) die(`could not unpack the cloud render: ${unzip.stderr || py.stderr || "unzip failed"}`);
}

async function pullJob(mcp, jobId, outDir) {
  const job = await mcp.call("get_headless_render", { job_id: jobId });
  if (job.status !== "complete") die(`job ${jobId} is ${job.status}${job.error ? `: ${job.error}` : ""}`);
  if (!job.output_bucket || !job.output_path) die("the finished job has no output zip");
  const signed = await mcp.call("avt_signed_url", { bucket: job.output_bucket, path: job.output_path, expires_in: 3600 });
  const res = await fetchIpv4(signed.url, {}, { timeoutMs: 60_000 });
  if (!res.ok) die(`could not download the output zip: HTTP ${res.status}`);
  const zipPath = join(outDir, ".avt-cloud-render.zip");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
  unzipTo(zipPath, outDir);
  const names = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else names.push(path);
    }
  };
  walk(outDir);
  if (!names.some((path) => /\.(png|jpe?g|exr|tif|tiff|bmp|mp4|blend)$/i.test(path))) {
    die(`the cloud render zip was empty or had no picture. Job ${jobId}.`);
  }
  return job;
}

function localOutputDir(parsed, cwd) {
  if (parsed.outputLocal) {
    const raw = String(parsed.outputLocal).replace(/^\/\//, "");
    const abs = resolve(cwd, raw);
    return abs.endsWith("/") ? abs : dirname(abs);
  }
  return resolve(cwd, "out");
}

async function runHeadless(mcp, argv, { cwd = process.cwd(), projectId = null } = {}) {
  const parsed = parseBlenderArgv(argv, { exists: existsSync });
  if (!parsed.ok) die(parsed.error);
  for (const file of parsed.files) {
    if (!existsSync(file.path)) die(`file not found: ${file.path}`);
  }
  let queued = null;
  const wakeStarted = Date.now();
  try {
    const who = await mcp.call("avt_whoami", {});
    const project = await resolveProject(mcp, projectId);
    const files = [];
    for (const file of parsed.files) {
      const uploaded = await uploadOne(mcp, { userId: who.user_id, projectId: project, path: resolve(cwd, file.path), name: file.name });
      files.push({ asset_id: uploaded.asset_id, name: file.name, role: file.role });
    }
    const wakeBudget = new AbortController();
    const wakeTimer = setTimeout(() => wakeBudget.abort(new Error("no L4 worker started within 10 minutes")), 10 * 60 * 1000);
    console.error(`avt-cloud-render: checking ${WORKER}; a stopped L4 VM is started before the job is queued`);
    let woke;
    try {
      woke = await wakeL4({ signal: wakeBudget.signal, budgetMs: 10 * 60 * 1000 });
    } finally {
      clearTimeout(wakeTimer);
    }
    if (!woke?.ok) throw new Error(`L4 wake failed (${woke?.reason || "unknown"})`);
    if (Date.now() - wakeStarted > 10 * 60 * 1000) throw new Error("no L4 worker started within 10 minutes");
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        queued = await mcp.call("queue_headless_render", {
          project_id: project,
          files,
          blender: parsed.blender,
          script_args: parsed.script_args,
          target_worker_id: WORKER,
        });
        break;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!/booting|heartbeat/i.test(message) || attempt === 7) throw error;
        console.error(`avt-cloud-render: ${WORKER} is still booting; waiting`);
        await new Promise((r) => setTimeout(r, 15000));
      }
    }
    if (!queued?.job_id) throw new Error(`queue failed: ${JSON.stringify(queued)}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await runLocalFallback(argv, message);
  }
  if (queued.worker_wake) console.error(`avt-cloud-render: ${queued.worker_wake}`);
  console.error(`avt-cloud-render: queued ${queued.job_id} on ${WORKER}`);
  try {
    await waitForJob(mcp, queued.job_id, 90 * 60 * 1000, { wakeStarted });
  } catch (error) {
    if (error && error.code === "L4_UNAVAILABLE") {
      await runLocalFallback(argv, error.message);
    }
    throw error;
  }
  const outDir = localOutputDir(parsed, cwd);
  await pullJob(mcp, queued.job_id, outDir);
  await deleteIdleFallbacks();
  console.error(`avt-cloud-render: wrote outputs to ${outDir}`);
  return { job_id: queued.job_id, outDir };
}

async function runLocalFallback(argv, reason) {
  try {
    await deleteCreatedFallbacks();
  } catch (error) {
    console.error(`avt-cloud-render: fallback cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  const real = process.env.AVT_BLENDER_REAL;
  console.error(`avt-cloud-render: WARNING: ${reason}`);
  console.error("avt-cloud-render: WARNING: falling back to the Mac's Blender. This is not the cloud render path.");
  if (!real) die("no L4 worker started, and AVT_BLENDER_REAL is not set for the local fallback");
  const args = argv[0] === "blender" ? argv.slice(1) : argv;
  const ran = spawnSync(real, args, { stdio: "inherit" });
  process.exit(ran.status ?? 1);
}

async function runAvt(mcp, args) {
  const kind = args[0];
  const flag = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : null;
  };
  const project = flag("--project");
  if (kind === "set-build") {
    const setId = flag("--set");
    if (!project || !setId) die("avt set-build needs --project and --set");
    const queued = await mcp.call("queue_set_build", { project_id: project, set_id: setId, preview: !args.includes("--full"), target_worker_id: WORKER });
    console.error(`avt-cloud-render: queued set build ${queued.job_id ?? queued} on ${WORKER}`);
    return queued;
  }
  if (kind === "shot-guide") {
    const guide = flag("--guide");
    if (!project || !guide) die("avt shot-guide needs --project and --guide");
    const queued = await mcp.call("queue_shot_guide", { project_id: project, guide_id: guide, target_worker_id: WORKER });
    console.error(`avt-cloud-render: queued shot guide ${queued.job_id ?? queued} on ${WORKER}`);
    return queued;
  }
  die(`unknown avt job ${kind}`);
}

async function runTest(mcp) {
  const script = join(HERE, "tiny_cube.py");
  const outDir = resolve(process.cwd(), "out");
  mkdirSync(outDir, { recursive: true });
  const result = await runHeadless(mcp, ["blender", "-b", "-F", "PNG", "-P", script, "--", "--out", "out/cube"], { cwd: process.cwd() });
  const png = ["out/cube.png", "out/cube0001.png"].map((rel) => resolve(process.cwd(), rel)).find((path) => existsSync(path));
  if (!png) die("the test render finished but no cube PNG came back");
  return result;
}

async function main(argv = process.argv.slice(2)) {
  if (argv.includes("-h") || argv.includes("--help") || argv.length === 0) {
    console.log(usage());
    return;
  }
  if (process.env.AVT_BLENDER_LOCAL === "1") {
    die("AVT_BLENDER_LOCAL=1 is the shim escape hatch for the real Mac Blender. avt-cloud-render itself never runs local Blender.");
  }
  let mcp;
  try {
    mcp = await clientFromEnv();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (argv[0] === "--test") {
      await runLocalFallback(["blender", "-b", "-F", "PNG", "-P", join(HERE, "tiny_cube.py"), "--", "--out", "out/cube"], message);
    }
    if (argv[0] !== "wait" && argv[0] !== "avt") {
      const blenderArgs = argv[0] === "--" ? argv.slice(1) : argv[0] === "blender" ? argv : ["blender", ...argv];
      await runLocalFallback(blenderArgs, message);
    }
    throw error;
  }
  if (argv[0] === "--test") return runTest(mcp);
  if (argv[0] === "wait") {
    const jobId = argv[1];
    const out = argv.includes("--out") ? argv[argv.indexOf("--out") + 1] : "out";
    if (!jobId) die("wait needs a job id");
    await waitForJob(mcp, jobId, 90 * 60 * 1000);
    await pullJob(mcp, jobId, resolve(out));
    return;
  }
  if (argv[0] === "avt") return runAvt(mcp, argv.slice(1));
  const blenderArgs = argv[0] === "--" ? argv.slice(1) : argv[0] === "blender" ? argv : ["blender", ...argv];
  return runHeadless(mcp, blenderArgs);
}

async function cleanupCreated() {
  try {
    await deleteCreatedFallbacks();
  } catch (error) {
    console.error(`avt-cloud-render: fallback cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  process.on("SIGINT", () => {
    cleanupCreated().finally(() => process.exit(130));
  });
  process.on("SIGTERM", () => {
    cleanupCreated().finally(() => process.exit(143));
  });
  main().catch(async (error) => {
    await cleanupCreated();
    die(error instanceof Error ? error.message : String(error));
  });
}

export { main, parseBlenderArgv, localOutputDir };
