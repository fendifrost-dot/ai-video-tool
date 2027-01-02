// A headless Blender render of files AVT signed for this claim (method "headless-render").
// $0. No provider. The job row carries asset ids and a structured request, never a command.
// The worker downloads the files, builds argv in headlessArgv.mjs, runs Blender, packs the
// output folder, and uploads the zip (and the log) to the links the claim signed.

import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { uploadUrlOk } from "./subject3d.mjs";
import { fetchInput, inputCacheDir, signedUrlOk, storageHostOf } from "./takeSync.mjs";
import { headlessBlenderCommand, HEADLESS_RENDER_CAN, HEADLESS_RENDER_METHOD, validateHeadlessJob } from "./headlessArgv.mjs";

export { HEADLESS_RENDER_CAN, HEADLESS_RENDER_METHOD };

const SHA256 = /^[0-9a-f]{64}$/;

function walkFiles(dir, prefix, acc, readdir = readdirSync) {
  let entries = [];
  try {
    entries = readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    const path = join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(path, rel, acc, readdir);
    else if (ent.isFile?.()) acc.push({ rel, path });
  }
}

export function headlessInputs(claim, storageHost = null) {
  const checked = validateHeadlessJob({
    files: claim?.render?.settings?.files ?? claim?.job?.files,
    blender: claim?.render?.settings?.blender ?? claim?.job?.blender,
    script_args: claim?.render?.settings?.script_args ?? claim?.job?.script_args,
    timeout_seconds: claim?.render?.settings?.timeout_seconds ?? claim?.job?.timeout_seconds,
  });
  if (!checked.ok) return checked;
  const inputs = Array.isArray(claim?.inputs) ? claim.inputs : [];
  if (inputs.length !== checked.job.files.length) return { ok: false, error: "the claim did not hand every file the job names. Queue the render again." };
  const byId = new Map(inputs.map((item) => [String(item?.assetId ?? "").toLowerCase(), item]));
  const files = [];
  for (const file of checked.job.files) {
    const handed = byId.get(file.asset_id);
    if (!handed) return { ok: false, error: `the claim did not hand ${file.name}. Queue the render again.` };
    if (!signedUrlOk(handed.signedUrl, storageHost)) return { ok: false, error: `the claim did not sign ${file.name} from this project's Storage. Queue the render again.` };
    files.push({ ...file, signedUrl: handed.signedUrl, sha256: handed.sha256 ?? null, bytes: handed.bytes ?? null, assetId: file.asset_id });
  }
  const zip = claim?.uploads?.zip;
  if (!zip?.signedUrl || !uploadUrlOk(zip.signedUrl, storageHost)) return { ok: false, error: "the claim did not sign the output zip. Queue the render again." };
  const log = claim?.uploads?.log ?? null;
  if (log && (!log.signedUrl || !uploadUrlOk(log.signedUrl, storageHost))) return { ok: false, error: "the claim did not sign the log upload. Queue the render again." };
  return { ok: true, job: checked.job, files, zip, log };
}

function blenderEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith("AVT_WORKER") || key === "AVT_WORKER_SECRET") delete env[key];
  }
  return env;
}

function runBlender(argv, { cwd, timeoutMs, spawnImpl = spawn, env = blenderEnv() }) {
  return new Promise((resolve, reject) => {
    const child = spawnImpl(argv[0], argv.slice(1), { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`Blender ran longer than ${Math.round(timeoutMs / 1000)} seconds and was stopped`));
    }, timeoutMs);
    child.stdout?.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr?.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error((stderr || stdout).trim().split(/\r?\n/).slice(-30).join("\n") || `Blender exited ${code}`));
      else resolve({ stdout, stderr });
    });
  });
}

function zipFolder(python, folder, zipFile, spawnImpl) {
  return new Promise((resolve, reject) => {
    const child = spawnImpl(python, ["-I", "-c", "import shutil,sys; shutil.make_archive(sys.argv[1], 'zip', sys.argv[2])", zipFile.replace(/\.zip$/, ""), folder], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr?.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) reject(new Error(stderr.trim() || `zip exited ${code}`));
      else resolve();
    });
  });
}

export async function runHeadlessRender(claim, {
  say = async () => {},
  spawnImpl = spawn,
  blender,
  python = process.env.AVT_BLENDER_PYTHON || "python3",
  workDir,
  uploadFile,
  fetch = fetchInput,
  storageHost = storageHostOf(),
} = {}) {
  const started = Date.now();
  const handed = headlessInputs(claim, storageHost);
  if (!handed.ok) throw new Error(handed.error);
  if (!blender) throw new Error("this worker has no Blender binary");
  if (!uploadFile) throw new Error("the headless render has no upload step");
  mkdirSync(workDir, { recursive: true });
  const inDir = join(workDir, "in");
  const outDir = join(workDir, "out");
  mkdirSync(inDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });

  const local = {};
  for (const file of handed.files) {
    const dest = join(inDir, file.name);
    const got = await fetch(
      { role: file.role, assetId: file.assetId, signedUrl: file.signedUrl, sha256: file.sha256, bytes: file.bytes, name: file.name },
      { dir: inputCacheDir() ?? inDir, storageHost },
    );
    const path = got?.path && existsSync(got.path) ? got.path : dest;
    if (path !== dest) copyFileSync(path, dest);
    if (!existsSync(dest)) throw new Error(`${file.name} did not arrive`);
    local[file.role] = dest;
    local[file.name] = dest;
    await say("input", { detail: `${file.name} ${got?.cached ? "from the cache" : "downloaded"}`, progress: 0.1 });
  }

  const blendFile = handed.job.files.find((f) => f.role === "blend");
  const scriptFile = handed.job.files.find((f) => f.role === "script");
  const argv = headlessBlenderCommand({
    blender,
    blendFile: blendFile ? join(inDir, blendFile.name) : null,
    scriptFile: scriptFile ? join(inDir, scriptFile.name) : null,
    outDir,
    job: handed.job,
  });
  await say("render", { detail: "Blender on the cloud worker", progress: 0.2 });
  let ran;
  try {
    ran = await runBlender(argv, { cwd: workDir, timeoutMs: handed.job.timeout_seconds * 1000, spawnImpl });
  } catch (error) {
    const log = `${error instanceof Error ? error.message : String(error)}\n`;
    writeFileSync(join(workDir, "blender.log"), log);
    throw error;
  }
  const logText = `${ran.stdout}\n${ran.stderr}`.slice(-HEADLESS_LOG_KEEP);
  writeFileSync(join(workDir, "blender.log"), logText);

  const packed = [];
  walkFiles(outDir, "", packed);
  if (!packed.length) {
    // a script may write beside the inputs
    walkFiles(workDir, "", packed);
    packed.splice(0, packed.length, ...packed.filter((f) => f.rel !== "blender.log" && !f.rel.startsWith("in/") && f.rel !== "outputs.zip"));
  }
  if (!packed.length) throw new Error("Blender finished and wrote no output file");

  const zipFile = join(workDir, "outputs.zip");
  await zipFolder(python, outDir, zipFile, spawnImpl);
  if (!existsSync(zipFile) || statSync(zipFile).size < 1) throw new Error("the output zip was not written");
  await say("upload", { detail: `${packed.length} files`, progress: 0.9 });
  const zipUp = await uploadFile(handed.zip.signedUrl, zipFile, "application/zip");
  if (!SHA256.test(String(zipUp?.sha256 ?? ""))) throw new Error("the zip upload did not say what it sent");
  let logUp = null;
  if (handed.log?.signedUrl) {
    logUp = await uploadFile(handed.log.signedUrl, join(workDir, "blender.log"), "text/plain");
  }
  return {
    headless: {
      zip: { sha256: zipUp.sha256, bytes: zipUp.bytes ?? statSync(zipFile).size },
      log: logUp && SHA256.test(String(logUp.sha256 ?? "")) ? { sha256: logUp.sha256, bytes: logUp.bytes ?? statSync(join(workDir, "blender.log")).size } : null,
      files: packed.map((f) => f.rel),
      seconds: Math.round((Date.now() - started) / 100) / 10,
    },
  };
}

const HEADLESS_LOG_KEEP = 200_000;
