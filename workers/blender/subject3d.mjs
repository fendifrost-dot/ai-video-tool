// Build a front-view relief (method "subject-3d-build", SQL queue_subject_3d_build). $0. No Blender, no generation.
//
// A front-view relief is how far each height of the performer reaches forward and back, measured once from his own
// takes. The claim hands one FRONT take and 1 to 6 other VIEW takes, each already lined up to the song. Every
// file is downloaded into the input cache and held to the sha256 on its asset row (takeSync.mjs fetchInput,
// unchanged). The measurement is workers/blender/subject3d_build.py, run with a job file this module writes:
// the job row cannot add an argument to it. What comes back is a small record and one report sheet (a JPEG),
// which is uploaded to the path the claim signed.
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fetchInput, inputCacheDir, repoRoot, storageHostOf } from "./takeSync.mjs";

export const SUBJECT_3D_METHOD = "subject-3d-build";

/** Moments of the song each take is read at. Fixed here; the job row does not choose it. */
export const SUBJECT_3D_SAMPLES = 24;
export const MAX_VIEWS = 6;
/** Heights from the top of his head to the lowest point of him (subject3d.py N_HEIGHTS). */
export const PROFILE_HEIGHTS = 96;
export const BUILD_TIMEOUT_MS = 30 * 60 * 1000;
export const SHEET_MAX_BYTES = 20 * 1024 * 1024;
const RECORD_MAX_BYTES = 2 * 1024 * 1024;
const REASON_MAX_CHARS = 500;
const WORDS_MAX_CHARS = 160;
/** The script prints progress far more often than the job row needs it. */
export const PROGRESS_EVERY_MS = 2000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const plain = (text, max) => String(text ?? "").replace(/\p{Cc}+/gu, " ").trim().slice(0, max);

/**
 * The takes a claim names, checked: one front, 1 to 6 other views, no take twice, and a place on the song for
 * each. Pure. A take with no drift on its sync is taken as 0 (no drift was measured).
 */
export function subjectInputs(claim) {
  const inputs = Array.isArray(claim?.inputs) ? claim.inputs : [];
  const fronts = inputs.filter((i) => i?.role === "front");
  const views = inputs.filter((i) => i?.role === "view");
  if (fronts.length !== 1) return { ok: false, error: `the job names ${fronts.length === 0 ? "no front take" : `${fronts.length} front takes`}: a front-view relief is built from exactly one. Build it again from Setup and pick the front take.` };
  if (views.length < 1) return { ok: false, error: "the job names no other view of him: a front-view relief needs the front take and at least one take from another angle. Build it again from Setup with a second take ticked." };
  if (views.length > MAX_VIEWS) return { ok: false, error: `the job names ${views.length} other views; ${MAX_VIEWS} is the most one build reads. Build it again from Setup with fewer takes ticked.` };
  const seen = new Set();
  const checked = [];
  for (const input of [fronts[0], ...views]) {
    const label = plain(input?.name, 80) || `the ${input?.role} take`;
    if (typeof input?.assetId !== "string" || !UUID.test(input.assetId)) return { ok: false, error: `${label} has no asset id in the claim. Queue the build again.` };
    const id = input.assetId.toLowerCase();
    if (seen.has(id)) return { ok: false, error: `${label} is named twice in the job. Build it again from Setup: each take is either the front take or another view, not both.` };
    seen.add(id);
    if (!finite(input.offsetSeconds)) return { ok: false, error: `${label} has no place on the song in the claim. Line it up to the song on Setup, then build again.` };
    if (input.driftPpm != null && !finite(input.driftPpm)) return { ok: false, error: `${label} has a drift that is not a number. Line it up to the song again on Setup, then build again.` };
    checked.push({ ...input, driftPpm: finite(input.driftPpm) ? input.driftPpm : 0 });
  }
  return { ok: true, front: checked[0], views: checked.slice(1) };
}

const SYNC_STATUSES = ["auto", "manual", "confirmed", "rejected"];

/**
 * The job file the build script reads. Local paths and numbers only. Pure.
 * `syncStatus` is added when the claim gives one of the four known words: whether a person has checked that
 * take's place on the song ("auto" is measured and not yet confirmed). The script may say so in its report.
 */
export function buildJob(front, views, samples = SUBJECT_3D_SAMPLES) {
  const one = (t) => ({
    assetId: t.assetId,
    path: t.path,
    offsetSeconds: t.offsetSeconds,
    driftPpm: t.driftPpm,
    name: plain(t.name, 200),
    ...(SYNC_STATUSES.includes(t.syncStatus) ? { syncStatus: t.syncStatus } : {}),
  });
  return { front: one(front), views: views.map(one), samples };
}

/** The build command. Built here from two local paths; the job row supplies neither a flag nor a script. */
export function buildArgv(python, jobFile, outDir, root = repoRoot()) {
  return [python, "-I", join(root, "workers/blender/subject3d_build.py"), "--job", jobFile, "--out", outDir];
}

/** One "PROGRESS <0..1> <words>" line, or null for any other line. Pure. */
export function readProgressLine(line) {
  const m = /^PROGRESS\s+(\S+)(?:\s+(.*))?$/.exec(String(line ?? "").trim());
  if (!m) return null;
  const p = Number(m[1]);
  if (!Number.isFinite(p)) return null;
  return { progress: Math.min(1, Math.max(0, p)), words: plain(m[2], WORDS_MAX_CHARS) };
}

/** The last JSON line the script printed. Pure. */
export function readBuildResult(stdout) {
  const lines = String(stdout ?? "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith("{"));
  for (const line of lines.reverse()) {
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      // not the result line
    }
  }
  return null;
}

/** The script's own reason: the last line it wrote on stderr that is not empty, kept short. Pure. */
export function lastReason(stderr) {
  const lines = String(stderr ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return plain(lines[lines.length - 1], REASON_MAX_CHARS);
}

/** The environment the script runs in: the worker's own, without its API secret, with a temp folder inside this job. */
export function buildEnv(env = process.env, { ffmpeg, tmp } = {}) {
  const out = { ...env };
  delete out.AVT_WORKER_SECRET; // the script reads files and writes two; it never talks to AVT
  if (typeof ffmpeg === "string" && ffmpeg.startsWith("/")) out.PATH = `${dirname(ffmpeg)}:${out.PATH ?? ""}`;
  if (tmp) out.TMPDIR = tmp;
  return out;
}

function runBuild(argv, { spawnImpl = spawn, env, onProgress = () => {}, timeoutMs = BUILD_TIMEOUT_MS } = {}) {
  return new Promise((resolveRun, reject) => {
    const child = spawnImpl(argv[0], argv.slice(1), { cwd: repoRoot(), env, stdio: ["ignore", "pipe", "pipe"] });
    let rest = "";
    let kept = ""; // stdout without its progress lines: the result line is in here
    let stderr = "";
    const takeLine = (line) => {
      const progress = readProgressLine(line);
      if (progress) onProgress(progress);
      else if (line.trim()) kept = `${kept}${line}\n`.slice(-65536);
    };
    // a build that hangs would hold the job (the heartbeat keeps it alive): stop it and say so
    const timer = setTimeout(() => {
      try {
        child.kill?.("SIGKILL");
      } catch {
        // already gone
      }
      reject(new Error(`the build did not finish in ${Math.round(timeoutMs / 60000)} minutes and was stopped. Build it again from Setup; if it stops again, try with fewer takes ticked.`));
    }, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    child.stdout?.on("data", (chunk) => {
      const lines = `${rest}${chunk}`.split(/\r?\n/);
      rest = lines.pop() ?? "";
      for (const line of lines) takeLine(line);
    });
    child.stderr?.on("data", (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-65536);
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`the build could not start (${e instanceof Error ? e.message : String(e)}). Check AVT_BLENDER_PYTHON on the Studio worker, then build again.`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (rest) takeLine(rest);
      resolveRun({ code, stdout: kept, stderr });
    });
  });
}

/**
 * A file the script says it wrote: there, and inside this job's own folder once every link is followed.
 * Returns { file } or { missing: true } or { outside: true }.
 */
function written(workDir, named, fallback) {
  const file = resolve(workDir, typeof named === "string" && named ? named : fallback);
  if (!existsSync(file)) return { missing: true };
  const root = realpathSync(workDir);
  const real = realpathSync(file);
  return real.startsWith(`${root}${sep}`) ? { file: real } : { outside: true };
}

const numbers = (v, n) => Array.isArray(v) && v.length === n && v.every(finite);

/** What the script wrote, read and checked. Returns { profile, views, report }. Throws with a plain sentence. */
export function readSubjectRecord(file, { read = readFileSync, stat = statSync } = {}) {
  if (stat(file).size > RECORD_MAX_BYTES) throw new Error("the build wrote a record far larger than a front-view relief is. Nothing was saved. Build it again from Setup.");
  let record;
  try {
    record = JSON.parse(read(file, "utf8"));
  } catch {
    throw new Error("the build wrote a record that could not be read. Nothing was saved. Build it again from Setup.");
  }
  const profile = record?.profile;
  if (!numbers(profile?.front, PROFILE_HEIGHTS) || !numbers(profile?.back, PROFILE_HEIGHTS)) {
    throw new Error(`the build did not measure his depth at all ${PROFILE_HEIGHTS} heights. Nothing was saved. Build it again from Setup; a side view where all of him is in frame reads best.`);
  }
  if (!Array.isArray(record.views) || !record.report || typeof record.report !== "object" || Array.isArray(record.report)) {
    throw new Error("the build wrote a record with no views or no report. Nothing was saved. Build it again from Setup.");
  }
  return { profile: { front: profile.front, back: profile.back }, views: record.views, report: record.report };
}

/** The report sheet's bytes, held to being a JPEG of a sane size. Throws with a plain sentence. */
export function readSheet(file, { read = readFileSync, stat = statSync } = {}) {
  const bytes = stat(file).size;
  if (bytes > SHEET_MAX_BYTES) throw new Error(`the report sheet is ${Math.round(bytes / 1048576)} MB; a sheet is under ${Math.round(SHEET_MAX_BYTES / 1048576)} MB. Nothing was saved. Build it again from Setup.`);
  const data = read(file);
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) throw new Error("the report sheet the build wrote is not a JPEG picture. Nothing was saved. Build it again from Setup.");
  return { data, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") };
}

/** A signed upload link: https, and on this project's Storage when the worker knows its host. Pure. */
export function uploadUrlOk(raw, host = null) {
  let url;
  try {
    url = new URL(String(raw));
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  return !host || url.hostname === host;
}

/**
 * The whole job after the claim. `say` writes a progress line. Returns the body for the API's `complete`.
 * Throws with a plain sentence when a take is missing, does not match its row, or the build stops.
 *
 * `uploadFile(signedUrl, file)` puts the sheet (image/jpeg) where the claim signed. `workDir` is this job's own
 * scratch folder: the caller removes it afterwards.
 */
export async function runSubject3dBuild(
  claim,
  {
    say = async () => {},
    python = process.env.AVT_BLENDER_PYTHON || "python3",
    ffmpeg = process.env.AVT_FFMPEG || "ffmpeg",
    workDir,
    fetchImpl = fetch,
    spawnImpl = spawn,
    dir = inputCacheDir(),
    fetchOne = fetchInput,
    storageHost = storageHostOf(),
    uploadFile = null,
    env = process.env,
    buildTimeoutMs = BUILD_TIMEOUT_MS,
    progressEveryMs = PROGRESS_EVERY_MS,
    now = Date.now,
  } = {},
) {
  if (!dir) throw new Error("no scratch folder is set for files from AVT: set AVT_SCRATCH_DIR (or AVT_INPUT_CACHE) on the worker, then build again");
  if (!workDir) throw new Error("the worker gave this build no folder to work in. Restart the Studio worker, then build again.");
  const named = subjectInputs(claim);
  if (!named.ok) throw new Error(named.error);
  // both are needed at the very end: find out now, not after a long build
  if (!uploadFile) throw new Error("this worker has no upload step for the report sheet. Update the Studio worker, then build again.");
  if (!uploadUrlOk(claim?.upload?.signedUrl, storageHost)) throw new Error("the claim did not sign a place in this project's Storage for the report sheet. Build it again from Setup.");

  const all = [named.front, ...named.views];
  const local = [];
  for (let i = 0; i < all.length; i++) {
    const input = all[i];
    const label = plain(input.name, 80) || `the ${input.role} take`;
    await say("input", { detail: `${input.role} ${label}` });
    let file;
    try {
      file = await fetchOne(input, { dir, fetchImpl, storageHost });
    } catch (e) {
      // with several views, "the view file" does not say which one
      throw new Error(`${label}: ${e instanceof Error ? e.message : String(e)}`);
    }
    local.push({ ...input, path: file.path });
    await say("input", {
      detail: `${input.role} ${label} ${file.cached ? "from the cache" : "downloaded"}, ${file.verified ? "sha256 matches its asset row" : "NOT checked: its asset row has no sha256"}`,
      progress: (0.3 * (i + 1)) / all.length,
    });
  }

  mkdirSync(workDir, { recursive: true });
  const tmp = join(workDir, "tmp");
  mkdirSync(tmp, { recursive: true });
  const jobFile = join(workDir, "job.json");
  writeFileSync(jobFile, `${JSON.stringify(buildJob(local[0], local.slice(1)), null, 2)}\n`);

  await say("progress", { detail: `measuring him from ${all.length} takes`, progress: 0.3 });
  // The script's own 0..1 is the middle of the job: the downloads came before it and the upload comes after.
  const sent = [];
  let lastSent = -Infinity;
  const onProgress = ({ progress, words }) => {
    const at = now();
    if (at - lastSent < progressEveryMs) return;
    lastSent = at;
    sent.push(Promise.resolve(say("progress", { detail: words || "measuring", progress: 0.3 + 0.62 * progress })).catch(() => {}));
  };
  const ran = await runBuild(buildArgv(python, jobFile, workDir), { spawnImpl, env: buildEnv(env, { ffmpeg, tmp }), onProgress, timeoutMs: buildTimeoutMs });
  // a progress line still on its way must land before `complete`, or it would set the finished job back
  await Promise.all(sent);

  const result = readBuildResult(ran.stdout);
  if (ran.code !== 0 || result?.ok !== true) {
    const why = lastReason(ran.stderr) || plain(result?.message ?? result?.error, REASON_MAX_CHARS);
    throw new Error(why || `the build stopped${ran.code ? ` (exit ${ran.code})` : ""} and gave no reason. Build it again from Setup; if it stops again, read the worker's log on the Studio.`);
  }
  const subject = written(workDir, result.subject, "subject.json");
  const sheetAt = written(workDir, result.sheet, "report.jpg");
  if (subject.missing) throw new Error("the build finished and wrote no record of him. Nothing was saved. Build it again from Setup.");
  if (sheetAt.missing) throw new Error("the build finished and wrote no report sheet. Nothing was saved. Build it again from Setup.");
  if (subject.outside || sheetAt.outside) throw new Error("the build named a file outside its own folder. Nothing was saved. Build it again from Setup.");
  const subjectFile = subject.file;
  const sheetFile = sheetAt.file;
  const record = readSubjectRecord(subjectFile);
  const sheet = readSheet(sheetFile);

  await say("progress", { detail: "sending the report sheet to AVT", progress: 0.95 });
  try {
    await uploadFile(claim.upload.signedUrl, sheetFile);
  } catch (e) {
    throw new Error(`the report sheet could not be sent to AVT (${plain(e instanceof Error ? e.message : String(e), 200)}). Nothing was saved. Build it again from Setup.`);
  }
  return { subject: { ...record, sheet: { sha256: sheet.sha256, bytes: sheet.bytes } } };
}
