// Line a take up to the song (method "take-song-sync", SQL queue_take_sync). $0. No Blender, no picture.
//
// The claim hands two signed files from AVT Storage: the take and the song. Each is downloaded into the
// input cache and hashed. A file whose hash differs from the sha256 on its asset row stops the job: the
// measurement would be of some other file. The measurement itself is scripts/performance-sync.mjs, run
// unchanged; the job row cannot add an argument to it.
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

export const TAKE_SYNC_METHOD = "take-song-sync";

const SHA256 = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Where files from AVT are kept between jobs. On the scratch volume, never in the repo. */
export function inputCacheDir(env = process.env) {
  return env.AVT_INPUT_CACHE || join(env.AVT_SCRATCH_DIR || tmpdir(), "avt-input-cache");
}

/** A cache file name made only from the hash (or the asset id) and a plain extension. Nothing from the row is a path. */
export function cacheFileName(input) {
  const key = typeof input?.sha256 === "string" && SHA256.test(input.sha256) ? input.sha256 : typeof input?.assetId === "string" && UUID.test(input.assetId) ? `asset-${input.assetId.toLowerCase()}` : null;
  if (!key) return null;
  const ext = extname(String(input?.name ?? "")).toLowerCase();
  return `${key}${/^\.[a-z0-9]{1,5}$/.test(ext) ? ext : ""}`;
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

/**
 * One input on disk, checked. A cached copy is hashed again before it is trusted; a copy that fails is removed
 * and fetched once more. Returns { path, sha256, verified, cached }.
 */
export async function fetchInput(input, { dir = inputCacheDir(), fetchImpl = fetch, hash = hashFile, exists = existsSync, stat = statSync, remove = unlinkSync } = {}) {
  const name = cacheFileName(input);
  if (!name) throw new Error(`the ${input?.role ?? "input"} file has no hash and no asset id to cache it under`);
  if (typeof input?.signedUrl !== "string" || !input.signedUrl.startsWith("https://")) throw new Error(`the claim did not sign the ${input?.role ?? "input"} file`);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name);
  if (exists(file)) {
    const found = { bytes: stat(file).size, sha256: await hash(file) };
    const verdict = judgeInput(input, found);
    if (verdict.ok) return { path: file, sha256: found.sha256, verified: verdict.verified, cached: true };
    remove(file);
  }
  const part = `${file}.part`;
  const res = await fetchImpl(input.signedUrl);
  if (!res.ok || !res.body) throw new Error(`the ${input.role} file could not be fetched from AVT (${res.status})`);
  const digest = createHash("sha256");
  let bytes = 0;
  const tap = new Transform({
    transform(chunk, _enc, done) {
      digest.update(chunk);
      bytes += chunk.length;
      done(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(res.body), tap, createWriteStream(part));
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

function runMeasure(argv, { spawnImpl = spawn, ffmpeg, tmp } = {}) {
  return new Promise((resolve, reject) => {
    // performance-sync.mjs calls ffmpeg and ffprobe by name: put the worker's ffmpeg folder first on PATH
    const env = { ...process.env };
    if (typeof ffmpeg === "string" && ffmpeg.startsWith("/")) env.PATH = `${dirname(ffmpeg)}:${env.PATH ?? ""}`;
    // the script writes the decoded audio into the temp folder: give it one of this job's own, removed afterwards
    if (tmp) env.TMPDIR = tmp;
    const child = spawnImpl(argv[0], argv.slice(1), { cwd: repoRoot(), env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (c) => (stdout += c));
    child.stderr?.on("data", (c) => (stderr += c));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

/**
 * The whole job after the claim. `say` writes a progress line. Returns the body for the API's `complete`.
 * Throws with a plain sentence when a file is missing, does not match its row, or does not line up.
 */
export async function runTakeSync(claim, { say = async () => {}, fetchImpl = fetch, spawnImpl = spawn, ffmpeg = process.env.AVT_FFMPEG || "ffmpeg", node = process.execPath, dir = inputCacheDir(), fetchOne = fetchInput } = {}) {
  const inputs = Array.isArray(claim?.inputs) ? claim.inputs : [];
  const take = inputs.find((i) => i?.role === "take");
  const song = inputs.find((i) => i?.role === "song");
  if (!take || !song) throw new Error("the claim did not include the take and the song");
  const got = {};
  for (const input of [song, take]) {
    await say("input", { detail: `${input.role} ${input.name ?? ""}`.trim() });
    const file = await fetchOne(input, { dir, fetchImpl });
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
    ran = await runMeasure(measureArgv(node, got.song.path, got.take.path), { spawnImpl, ffmpeg, tmp });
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
