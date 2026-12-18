// Line a take up to the song (method "take-song-sync", SQL queue_take_sync). $0. No Blender, no picture.
//
// The claim hands two signed files from AVT Storage: the take and the song. Each is downloaded into the
// input cache and hashed. A file whose hash differs from the sha256 on its asset row stops the job: the
// measurement would be of some other file. The measurement itself is scripts/performance-sync.mjs, run
// unchanged; the job row cannot add an argument to it.
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync, unlinkSync, utimesSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

export const TAKE_SYNC_METHOD = "take-song-sync";

const SHA256 = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Where files from AVT are kept between jobs: the scratch volume, never the repo and never the system temp folder
 * (originals are hundreds of MB each). Null when no scratch folder is configured; the job then stops.
 */
export function inputCacheDir(env = process.env) {
  if (env.AVT_INPUT_CACHE) return env.AVT_INPUT_CACHE;
  if (env.AVT_SCRATCH_DIR) return join(env.AVT_SCRATCH_DIR, "avt-input-cache");
  return null;
}

/** The host of the worker's own API. A signed file has to come from that same project's Storage. */
export function storageHostOf(env = process.env) {
  try {
    return env.AVT_WORKER_API ? new URL(env.AVT_WORKER_API).hostname : null;
  } catch {
    return null;
  }
}

/** A signed Storage link on the expected host, and nothing else. Pure. */
export function signedUrlOk(raw, host = null) {
  let url;
  try {
    url = new URL(String(raw));
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (host && url.hostname !== host) return false;
  return url.pathname.startsWith("/storage/v1/object/sign/");
}

export const DOWNLOAD_TIMEOUT_MS = 30 * 60 * 1000;
export const MEASURE_TIMEOUT_MS = 15 * 60 * 1000;

/**
 * A cache file name: the file's hash, or the asset id when its row has no hash, plus the extension of the row's
 * name when that is plain letters and digits. Nothing else from the row reaches the path.
 */
export function cacheFileName(input) {
  const key = typeof input?.sha256 === "string" && SHA256.test(input.sha256) ? input.sha256 : typeof input?.assetId === "string" && UUID.test(input.assetId) ? `asset-${input.assetId.toLowerCase()}` : null;
  if (!key) return null;
  const ext = extname(String(input?.name ?? "")).toLowerCase();
  return `${key}${/^\.[a-z0-9]{1,5}$/.test(ext) ? ext : ""}`;
}

/** Mark a cached file as just used: its mtime is now. */
export function touchFile(file) {
  const now = new Date();
  utimesSync(file, now, now);
}

export function hashFile(file, { createReadStreamImpl = createReadStream } = {}) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStreamImpl(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("error", reject)
      .on("end", () => resolve(hash.digest("hex")));
  });
}

/** What a downloaded or cached file is, against what its asset row says. Pure. */
export function judgeInput(input, found) {
  const role = input?.role ?? "input";
  if (typeof input?.bytes === "number" && input.bytes > 0 && found.bytes !== input.bytes) {
    return { ok: false, error: `the ${role} file from AVT is ${found.bytes} bytes; its asset row says ${input.bytes}` };
  }
  if (typeof input?.sha256 === "string" && SHA256.test(input.sha256)) {
    if (found.sha256 !== input.sha256) return { ok: false, error: `the ${role} file from AVT does not match the sha256 on its asset row (row ${input.sha256.slice(0, 12)}…, file ${found.sha256.slice(0, 12)}…)` };
    return { ok: true, verified: true };
  }
  return { ok: true, verified: false };
}

/** How many times one download is taken up again after it is cut off. */
export const DOWNLOAD_ATTEMPTS = 6;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** An empty start: any old part is removed. */
function freshPart(part, exists, remove) {
  if (exists(part)) {
    try {
      remove(part);
    } catch {
      // nothing to remove
    }
  }
  return { digest: createHash("sha256"), bytes: 0 };
}

/** What a part on disk holds: its bytes hashed so far, so the download can carry on from its end. */
async function partState(part) {
  const digest = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(part)) {
    digest.update(chunk);
    bytes += chunk.length;
  }
  return { digest, bytes };
}

/** True when a 206 answer starts at the byte that was asked for. */
function rangeStartsAt(res, from) {
  const m = /^bytes (\d+)-/.exec(res.headers?.get?.("content-range") ?? "");
  return m !== null && Number(m[1]) === from;
}

/**
 * One input on disk, checked. A cached copy is hashed again before it is trusted; a copy that fails is removed
 * and fetched once more. Returns { path, sha256, verified, cached }.
 */
export async function fetchInput(input, { dir = inputCacheDir(), fetchImpl = fetch, hash = hashFile, exists = existsSync, stat = statSync, remove = unlinkSync, touch = touchFile, storageHost = null, timeoutMs = DOWNLOAD_TIMEOUT_MS, retryWaitMs = 2000 } = {}) {
  if (!dir) throw new Error("no scratch folder is set for files from AVT: set AVT_SCRATCH_DIR (or AVT_INPUT_CACHE) on the worker");
  const name = cacheFileName(input);
  if (!name) throw new Error(`the ${input?.role ?? "input"} file has no hash and no asset id to cache it under`);
  if (!signedUrlOk(input?.signedUrl, storageHost)) throw new Error(`the claim did not sign the ${input?.role ?? "input"} file from this project's Storage`);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name);
  const hasHash = typeof input?.sha256 === "string" && SHA256.test(input.sha256);
  if (exists(file)) {
    // A cached copy is trusted only when its row has a hash to hold it to. With no hash, an old copy could be a
    // file that has since been replaced in AVT: it is fetched again every time.
    if (hasHash) {
      const found = { bytes: stat(file).size, sha256: await hash(file) };
      const verdict = judgeInput(input, found);
      if (verdict.ok) {
        // the scratch sweep prunes the cache by last use, read off the file's mtime
        try {
          touch(file);
        } catch {
          // a file that cannot be touched is still the right file
        }
        return { path: file, sha256: found.sha256, verified: verdict.verified, cached: true };
      }
    }
    remove(file);
  }
  const part = `${file}.part`;
  // A take is hundreds of MB and a long download can be cut off part way (found on Meditate IMG_6550, 784 MB,
  // 9 Dec 2026: "terminated" at 188 MB). What has arrived is kept and the download carries on from that byte, in
  // this job or the next one. Only a file named by its hash is carried on: the finished file is still held to it.
  let { digest, bytes } = hasHash && exists(part) ? await partState(part) : freshPart(part, exists, remove);
  const deadline = Date.now() + timeoutMs;
  let done = false;
  let lastError = null;
  for (let attempt = 0; attempt < DOWNLOAD_ATTEMPTS && !done; attempt++) {
    const left = deadline - Date.now();
    if (left <= 0) break;
    if (attempt > 0) await wait(Math.min(retryWaitMs * attempt, left));
    let res;
    try {
      res = await fetchImpl(input.signedUrl, { signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())), ...(bytes > 0 ? { headers: { Range: `bytes=${bytes}-` } } : {}) });
    } catch (e) {
      lastError = e;
      continue;
    }
    if (bytes > 0 && res.status === 416) {
      // nothing after this byte: the part on disk is the whole file. The hash below says whether it is the right one.
      done = true;
      break;
    }
    if (res.status >= 500 || res.status === 429) {
      lastError = new Error(`the ${input.role} file could not be fetched from AVT (${res.status})`);
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`the ${input.role} file could not be fetched from AVT (${res.status})`);
    const carriesOn = bytes > 0 && res.status === 206 && rangeStartsAt(res, bytes);
    if (res.status === 206 && !carriesOn) {
      // a piece of the file that is not the piece asked for: never written as the file
      lastError = new Error(`the ${input.role} file came back as a part that was not asked for`);
      await res.body.cancel?.().catch(() => {});
      continue;
    }
    if (bytes > 0 && !carriesOn) ({ digest, bytes } = freshPart(part, exists, remove)); // the whole file came again
    const tap = new Transform({
      transform(chunk, _enc, next) {
        digest.update(chunk);
        bytes += chunk.length;
        next(null, chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(res.body), tap, createWriteStream(part, { flags: carriesOn ? "a" : "w" }));
      done = true;
    } catch (e) {
      lastError = e;
      // The count above can be ahead of what reached the disk: read the part back and carry on from what is there.
      // Only for a file named by its hash. With no hash the object could have been replaced between two tries, and
      // nothing would catch a file spliced from the old head and the new tail: that one starts again from zero.
      ({ digest, bytes } = hasHash && exists(part) ? await partState(part) : freshPart(part, exists, remove));
    }
  }
  if (!done) {
    const why = lastError instanceof Error ? lastError.message : "it ran out of time";
    if (!hasHash) {
      freshPart(part, exists, remove); // nothing to hold a part to: it is not kept
      throw new Error(`the ${input.role} file did not finish downloading from AVT (${why}). Queue it again.`);
    }
    throw new Error(`the ${input.role} file did not finish downloading from AVT (${why}; ${bytes} bytes arrived and are kept). Queue it again to carry on.`);
  }
  const found = { bytes, sha256: digest.digest("hex") };
  const verdict = judgeInput(input, found);
  if (!verdict.ok) {
    try {
      remove(part);
    } catch {
      // nothing to remove
    }
    throw new Error(verdict.error);
  }
  renameSync(part, file);
  return { path: file, sha256: found.sha256, verified: verdict.verified, cached: false };
}

export function repoRoot() {
  return join(dirname(fileURLToPath(import.meta.url)), "..", "..");
}

/** The measurement command. Built here from two local paths; the job row supplies neither a flag nor a script. */
export function measureArgv(node, songPath, takePath, root = repoRoot()) {
  return [node, "--experimental-strip-types", join(root, "scripts/performance-sync.mjs"), "--song", songPath, "--take", takePath];
}

/** The last JSON line the script printed, as a measurement or a refusal. Pure. */
export function readMeasurement(stdout) {
  const lines = String(stdout ?? "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith("{"));
  let parsed = null;
  for (const line of lines.reverse()) {
    try {
      parsed = JSON.parse(line);
      break;
    } catch {
      // not the result line
    }
  }
  if (!parsed) return { ok: false, error: "the measurement printed no result" };
  if (parsed.ok !== true || !parsed.match) return { ok: false, error: String(parsed.message || parsed.error || "the take's audio did not line up with the song") };
  return { ok: true, match: parsed.match, confident: parsed.confident === true };
}

function runMeasure(argv, { spawnImpl = spawn, ffmpeg, tmp, timeoutMs = MEASURE_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    // performance-sync.mjs calls ffmpeg and ffprobe by name: put the worker's ffmpeg folder first on PATH
    const env = { ...process.env };
    if (typeof ffmpeg === "string" && ffmpeg.startsWith("/")) env.PATH = `${dirname(ffmpeg)}:${env.PATH ?? ""}`;
    // the script writes the decoded audio into the temp folder: give it one of this job's own, removed afterwards
    if (tmp) env.TMPDIR = tmp;
    const child = spawnImpl(argv[0], argv.slice(1), { cwd: repoRoot(), env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    // a measurement that hangs would hold the job (the heartbeat keeps it alive): stop it and say so
    const timer = setTimeout(() => {
      try {
        child.kill?.("SIGKILL");
      } catch {
        // already gone
      }
      reject(new Error(`the measurement did not finish in ${Math.round(timeoutMs / 60000)} minutes and was stopped`));
    }, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    child.stdout?.on("data", (c) => (stdout += c));
    child.stderr?.on("data", (c) => (stderr += c));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

/**
 * The whole job after the claim. `say` writes a progress line. Returns the body for the API's `complete`.
 * Throws with a plain sentence when a file is missing, does not match its row, or does not line up.
 */
export async function runTakeSync(claim, { say = async () => {}, fetchImpl = fetch, spawnImpl = spawn, ffmpeg = process.env.AVT_FFMPEG || "ffmpeg", node = process.execPath, dir = inputCacheDir(), fetchOne = fetchInput, storageHost = storageHostOf(), measureTimeoutMs = MEASURE_TIMEOUT_MS } = {}) {
  if (!dir) throw new Error("no scratch folder is set for files from AVT: set AVT_SCRATCH_DIR (or AVT_INPUT_CACHE) on the worker");
  const inputs = Array.isArray(claim?.inputs) ? claim.inputs : [];
  const take = inputs.find((i) => i?.role === "take");
  const song = inputs.find((i) => i?.role === "song");
  if (!take || !song) throw new Error("the claim did not include the take and the song");
  const got = {};
  for (const input of [song, take]) {
    await say("input", { detail: `${input.role} ${input.name ?? ""}`.trim() });
    const file = await fetchOne(input, { dir, fetchImpl, storageHost });
    got[input.role] = file;
    await say("input", {
      detail: `${input.role} ${file.cached ? "from the cache" : "downloaded"}, ${file.verified ? "sha256 matches its asset row" : "NOT checked: its asset row has no sha256"}`,
      progress: input.role === "song" ? 0.1 : 0.6,
    });
  }
  await say("progress", { detail: "measuring the take against the song", progress: 0.7 });
  mkdirSync(dir, { recursive: true });
  const tmp = mkdtempSync(join(dir, "measure-"));
  let ran;
  try {
    ran = await runMeasure(measureArgv(node, got.song.path, got.take.path), { spawnImpl, ffmpeg, tmp, timeoutMs: measureTimeoutMs });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  // a refusal (a file with no audio track) is printed on stderr, in the same shape
  let result = readMeasurement(ran.stdout);
  if (!result.ok && !String(ran.stdout ?? "").includes("{")) {
    const refused = readMeasurement(ran.stderr);
    if (!refused.ok && refused.error !== "the measurement printed no result") result = refused;
    else if (ran.code !== 0 && ran.stderr) result = { ok: false, error: `${result.error}\n${String(ran.stderr).trim().split(/\r?\n/).slice(-6).join("\n")}` };
  }
  if (!result.ok) throw new Error(result.error);
  return {
    sync: {
      offsetSeconds: result.match.offsetSeconds,
      driftPpm: result.match.driftPpm,
      method: result.match.method,
      confidence: result.match.confidence,
      confident: result.confident,
      takeSha256: got.take.sha256,
      songSha256: got.song.sha256,
      takeVerified: got.take.verified,
      songVerified: got.song.verified,
    },
  };
}
