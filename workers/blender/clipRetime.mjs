// A clip slowed down (method "clip-retime", SQL queue_clip_retime). $0. No Blender, no provider, no network but AVT's own.
//
// The claim hands one signed file from AVT Storage (the source clip), the retime's options (checked by AVT, and
// again here), and one signed upload link each for the slowed clip and its three stills. This module:
//
//   1. fetches the source the way every worker job does (takeSync.mjs fetchInput: held to the sha256 and size on its
//      asset row);
//   2. counts its frames twice (allowlist.mjs matteTakeProbeCommand: packets and decoded frames). A file that is not
//      one picture stream, or whose two counts differ, stops the job here in words;
//   3. runs one ffmpeg command (allowlist.mjs clipRetimeCommand): the pictures' times stretched by 1/speed, new frames
//      made at out_fps (mci: motion-compensated in-betweens; blend; repeat), exactly the expected count of frames;
//   4. counts the slowed clip's frames the same two ways: both must be the expected count, at the source's size;
//   5. makes three stills (first, middle and last frame) and uploads the four files.
//
// What comes back for `complete` is the record AVT holds to the job (_shared/clipRetime.ts acceptClipRetime).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { RETIME_CRF, RETIME_FRAMES_MAX, RETIME_SIDE_MAX, clipRetimeCommand, clipRetimeFilter, clipStillCommand, matteTakeProbeCommand, readMatteTakeProbe } from "./allowlist.mjs";
import { maskInPlain } from "./maskInJob.mjs";
import { uploadUrlOk } from "./subject3d.mjs";
import { fetchInput, inputCacheDir, signedUrlOk, storageHostOf } from "./takeSync.mjs";

export const CLIP_RETIME_METHOD = "clip-retime";
/** Said in `can` with every claim: AVT hands a retime only to a worker whose code has this file. */
export const CLIP_RETIME_CAN = "clip_retime";
export const CLIP_RETIME_STILLS = ["first", "middle", "last"];
export const PROBE_TIMEOUT_MS = 20 * 60 * 1000;
/** The retime has 10 minutes and 3 s an output frame (mci at 4K runs about a frame a second on the Studio). */
export const retimeTimeoutMs = (frames) => (10 * 60 + 3 * frames) * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const AGAIN = "Queue the retime again when that is put right.";

// ------------------------------------------------------------------------------------------------- the options
// The same check as _shared/clipRetime.ts normalizeRetimeOptions (clipRetime.test.ts holds the two to one table).
export const RETIME_DEFAULTS = Object.freeze({ speed: 0.5, method: "mci", out_fps: 24 });
const OPTION_KEYS = new Set(["speed", "method", "out_fps"]);

/** The options as AVT handed them, checked again. Returns { ok, options } or { ok: false, error }. Pure. */
export function validateRetimeOptions(raw) {
  if (raw === undefined || raw === null) return { ok: true, options: { ...RETIME_DEFAULTS } };
  if (!isRecord(raw)) return { ok: false, error: "the retime's options are not an object" };
  for (const key of Object.keys(raw)) if (!OPTION_KEYS.has(key)) return { ok: false, error: `the retime has no option "${String(key).slice(0, 40)}": it takes speed, method and out_fps` };
  const out = { ...RETIME_DEFAULTS };
  if (raw.speed !== undefined && raw.speed !== null) {
    if (typeof raw.speed !== "number" || !Number.isFinite(raw.speed) || raw.speed < 0.1 || raw.speed > 1) return { ok: false, error: "speed has to be a number from 0.1 to 1 (0.5 is half speed: the clip lasts twice as long)" };
    out.speed = Math.round(raw.speed * 10000) / 10000;
  }
  if (raw.method !== undefined && raw.method !== null) {
    if (!["mci", "blend", "repeat"].includes(raw.method)) return { ok: false, error: "method has to be mci, blend or repeat" };
    out.method = raw.method;
  }
  if (raw.out_fps !== undefined && raw.out_fps !== null) {
    if (!Number.isInteger(raw.out_fps) || raw.out_fps < 1 || raw.out_fps > 120) return { ok: false, error: "out_fps has to be a whole number of frames a second from 1 to 120" };
    out.out_fps = raw.out_fps;
  }
  return { ok: true, options: out };
}

/** The same as _shared/clipRetime.ts expectedRetimeFrames. Pure. */
export function expectedRetimeFrames(sourceFrames, sourceFps, speed, outFps) {
  return Math.max(1, Math.round((sourceFrames / sourceFps / speed) * outFps));
}

/** The output frames (counted from 1) the three stills show. Pure. */
export function retimeStillFrames(frames) {
  return { first: 1, middle: Math.max(1, Math.ceil(frames / 2)), last: frames };
}

/** What a claim hands a retime, checked: one source signed from this project's Storage, options, four uploads. Pure. */
export function clipRetimeInputs(claim, storageHost = null) {
  const inputs = Array.isArray(claim?.inputs) ? claim.inputs : [];
  const sources = inputs.filter((i) => i?.role === "source");
  if (sources.length !== 1 || inputs.length !== 1) return { ok: false, error: "the claim did not hand exactly one source clip. Queue the retime again." };
  const source = sources[0];
  if (typeof source.assetId !== "string" || !UUID.test(source.assetId)) return { ok: false, error: "the claim's source has no asset id. Queue the retime again." };
  if (!signedUrlOk(source.signedUrl, storageHost)) return { ok: false, error: "the claim did not sign the source from this project's Storage. Queue the retime again." };
  const options = validateRetimeOptions(claim?.options);
  if (!options.ok) return { ok: false, error: `the retime's options do not pass their check: ${options.error}. Queue the retime again with options that do.` };
  const uploads = isRecord(claim?.uploads) ? claim.uploads : {};
  if (!isRecord(uploads.clip) || !uploadUrlOk(uploads.clip.signedUrl, storageHost)) return { ok: false, error: "the claim handed no upload for the slowed clip. Queue the retime again." };
  const stills = Array.isArray(uploads.stills) ? uploads.stills : [];
  if (stills.length !== CLIP_RETIME_STILLS.length || stills.some((s, i) => !isRecord(s) || s.label !== CLIP_RETIME_STILLS[i] || !uploadUrlOk(s.signedUrl, storageHost))) {
    return { ok: false, error: "the claim handed no upload for each of the three stills. Queue the retime again." };
  }
  return { ok: true, source, options: options.options, uploads: { clip: uploads.clip, stills } };
}

function run(argv, { spawnImpl = spawn, timeoutMs, what }) {
  return new Promise((resolveRun, reject) => {
    const child = spawnImpl(argv[0], argv.slice(1), { env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try {
        child.kill?.("SIGKILL");
      } catch {
        // already gone
      }
      reject(new Error(`${what} did not finish in ${Math.round(timeoutMs / 60000)} minutes and was stopped. ${AGAIN}`));
    }, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    child.stdout?.on("data", (chunk) => {
      stdout = `${stdout}${chunk}`.slice(-262144);
    });
    child.stderr?.on("data", (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-65536);
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`${what} could not start (${e instanceof Error ? e.message : String(e)})`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolveRun({ code, stdout, stderr });
    });
  });
}

async function probe(file, { ffprobe, spawnImpl, what }) {
  const ran = await run(matteTakeProbeCommand({ ffprobe, file }), { spawnImpl, timeoutMs: PROBE_TIMEOUT_MS, what: `counting ${what}'s frames` });
  if (ran.code !== 0) throw new Error(`${what} could not be read as a video: ${maskInPlain(String(ran.stderr).trim().split(/\r?\n/).pop() ?? "", 200)}`);
  const read = readMatteTakeProbe(ran.stdout, what);
  if (!read.ok) throw new Error(read.error.replace("a matte is made of a file", "a retime is made of a file"));
  return read;
}

async function ffmpegOnce(argv, { spawnImpl, what, timeoutMs }) {
  const ran = await run(argv, { spawnImpl, timeoutMs, what });
  if (ran.code !== 0) throw new Error(`${what} failed: ${maskInPlain(String(ran.stderr).trim().split(/\r?\n/).slice(-2).join(" "), 300)}`);
}

async function ffmpegVersion(ffmpeg, spawnImpl) {
  try {
    const ran = await run([ffmpeg, "-hide_banner", "-version"], { spawnImpl, timeoutMs: 30_000, what: "ffmpeg -version" });
    return String(ran.stdout).split(/\r?\n/)[0]?.slice(0, 80) ?? "";
  } catch {
    return "";
  }
}

/** The whole job after the claim. Returns the body for the API's `complete`. Throws with a plain sentence. */
export async function runClipRetime(
  claim,
  {
    say = async () => {},
    spawnImpl = spawn,
    ffmpeg = process.env.AVT_FFMPEG || "ffmpeg",
    ffprobe = process.env.AVT_FFPROBE || "ffprobe",
    workDir,
    uploadFile,
    fetchOne = fetchInput,
    dir = inputCacheDir(),
    storageHost = storageHostOf(),
    exists = existsSync,
    now = () => Date.now(),
  } = {},
) {
  try {
    return await runInner(claim, { say, spawnImpl, ffmpeg, ffprobe, workDir, uploadFile, fetchOne, dir, storageHost, exists, now });
  } catch (e) {
    throw new Error(maskInPlain(e instanceof Error ? e.message : String(e)));
  }
}

async function runInner(claim, { say, spawnImpl, ffmpeg, ffprobe, workDir, uploadFile, fetchOne, dir, storageHost, exists, now }) {
  const started = now();
  if (!workDir) throw new Error("the retime has no folder of its own to work in");
  if (typeof uploadFile !== "function") throw new Error("the worker has no upload for the retime");
  const handed = clipRetimeInputs(claim, storageHost);
  if (!handed.ok) throw new Error(handed.error);
  const { speed, method, out_fps: outFps } = handed.options;

  // 1. the source, held to its asset row
  await say("input", { detail: `source ${String(handed.source.name ?? "").slice(0, 80)}`.trim(), progress: 0.01 });
  const src = await fetchOne(handed.source, { dir: dir || workDir, storageHost });
  const fetched = now();
  await say("input", { detail: `source ${src.cached ? "from the cache" : "downloaded"}, ${src.verified ? "sha256 matches its asset row" : "NOT checked: its asset row has no sha256"}`, progress: 0.05 });

  // 2. its frames, counted twice
  const sp = await probe(src.path, { ffprobe, spawnImpl, what: "the source" });
  if (sp.packets !== sp.frames) throw new Error(`the source counts ${sp.packets} frames in its file and plays ${sp.frames} (an edit list). Export it again as a plain file, file it in AVT and queue the retime.`);
  if (sp.width > RETIME_SIDE_MAX || sp.height > RETIME_SIDE_MAX) throw new Error(`the source is ${sp.width} by ${sp.height}; a retime takes at most ${RETIME_SIDE_MAX} on a side`);
  if (!(sp.fps > 0)) throw new Error("the source gives no frame rate");
  const frames = expectedRetimeFrames(sp.frames, sp.fps, speed, outFps);
  if (frames > RETIME_FRAMES_MAX) throw new Error(`the slowed clip would have ${frames} frames; a retime makes at most ${RETIME_FRAMES_MAX}`);
  const probed = now();
  await say("probe", { detail: `source: ${sp.frames} frames, ${sp.width}x${sp.height}, ${sp.fps} fps; slowed to ${speed}x: ${frames} frames at ${outFps} fps`, progress: 0.08 });

  // 3. the retime, once
  mkdirSync(workDir, { recursive: true });
  const outFile = join(workDir, "retimed.mp4");
  const filter = clipRetimeFilter({ speed, method, outFps });
  await say("retime", { detail: `${method}: ${frames} frames`, progress: 0.1 });
  await ffmpegOnce(clipRetimeCommand({ ffmpeg, source: src.path, outFile, speed, method, outFps, frames }), { spawnImpl, what: "the retime", timeoutMs: retimeTimeoutMs(frames) });

  // 4. the slowed clip's frames, counted the same two ways
  const op = await probe(outFile, { ffprobe, spawnImpl, what: "the slowed clip" });
  if (op.frames !== frames || op.packets !== frames) throw new Error(`the slowed clip should have ${frames} frames and has ${op.frames} (${op.packets} packets). ${AGAIN}`);
  if (op.width !== sp.width || op.height !== sp.height) throw new Error(`the slowed clip came out ${op.width} by ${op.height}; the source is ${sp.width} by ${sp.height}. ${AGAIN}`);
  if (Math.abs(op.fps - outFps) > 0.01) throw new Error(`the slowed clip plays at ${op.fps} frames a second; the job asked for ${outFps}. ${AGAIN}`);
  const retimed = now();

  // 5. three stills
  const at = retimeStillFrames(frames);
  const stillFiles = [];
  for (const label of CLIP_RETIME_STILLS) {
    const file = join(workDir, `still_${label}.jpg`);
    await ffmpegOnce(clipStillCommand({ ffmpeg, file: outFile, frame: at[label], height: op.height, outFile: file }), { spawnImpl, what: `the ${label} still`, timeoutMs: PROBE_TIMEOUT_MS });
    if (!exists(file)) throw new Error(`the ${label} still was not written. ${AGAIN}`);
    stillFiles.push({ label, frame: at[label], file });
  }
  const stilled = now();

  await say("upload", { detail: "the slowed clip and three stills", progress: 0.95 });
  const clipUp = await uploadFile(handed.uploads.clip.signedUrl, outFile, "video/mp4");
  if (!SHA256.test(String(clipUp?.sha256 ?? ""))) throw new Error("the slowed clip's upload did not say what it sent");
  const stills = [];
  for (let i = 0; i < stillFiles.length; i++) {
    const up = await uploadFile(handed.uploads.stills[i].signedUrl, stillFiles[i].file, "image/jpeg");
    stills.push({ label: stillFiles[i].label, frame: stillFiles[i].frame, sha256: up.sha256, bytes: up.bytes });
  }
  const version = await ffmpegVersion(ffmpeg, spawnImpl);
  const done = now();
  const secs = (a, b) => Math.round((b - a) / 10) / 100;
  return {
    retime: {
      source: { assetId: handed.source.assetId, sha256: src.sha256, verified: src.verified, frames: sp.frames, packets: sp.packets, width: sp.width, height: sp.height, rate: sp.rate, fps: sp.fps },
      clip: { frames: op.frames, packets: op.packets, width: op.width, height: op.height, fps: outFps, sha256: clipUp.sha256, bytes: clipUp.bytes ?? statSync(outFile).size, codec: "h264", crf: RETIME_CRF },
      stills,
      settings: { speed, method, out_fps: outFps, expected_frames: frames, filter },
      versions: version ? { ffmpeg: version } : {},
      seconds: { download: secs(started, fetched), probe: secs(fetched, probed), retime: secs(probed, retimed), stills: secs(retimed, stilled), total: secs(started, done) },
    },
  };
}
