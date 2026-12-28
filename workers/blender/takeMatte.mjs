// A take's matte (method "take-matte", SQL queue_take_matte). $0. No Blender, no provider, no network but AVT's own.
//
// The claim hands one signed file from AVT Storage (the take), the matte's options (checked by AVT, and again here),
// and one signed upload link each for the matte and its three stills. This module:
//
//   1. fetches the take the way every worker job does (takeSync.mjs fetchInput: into the input cache, held to the
//      sha256 and size on its asset row);
//   2. counts its frames twice with one fixed command (allowlist.mjs matteTakeProbeCommand): as packets and as
//      decoded frames. A file that is not one picture stream, whose counts cannot be read, or whose two counts differ
//      (an edit list: frames counted that never play) stops the job here, in words, before any model is loaded;
//   3. runs take_matte.py with the matting venv's Python: SAM 3 for the first frame's mask, MatAnyone2 over every
//      frame, one alpha PNG a frame. The two models are local files (AVT_MATANYONE2_DIR, AVT_SAM3_DIR) and the run is
//      offline (HF_HUB_OFFLINE, TRANSFORMERS_OFFLINE): nothing is downloaded. MatAnyone2's weights are held to their
//      sha256 (AVT_MATANYONE2_SHA256);
//   4. counts the PNGs (one per take frame, or the job stops with both numbers), encodes them once into the matte
//      (allowlist.mjs matteEncodeCommand: H.264 grey, full range, the take's size and rate) and counts the matte's
//      frames the same two ways: all four counts equal, or the job stops;
//   5. makes three stills (first, middle and last frame, take and matte side by side) and uploads the four files.
//
// What comes back for `complete` is the record AVT holds to the job (_shared/takeMatte.ts acceptTakeMatte). Every
// sentence this job logs or stops with goes through one scrubber (maskInPlain: no link, no token, no path).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { MATTE_FRAMES_MAX, MATTE_SIDE_MAX, MATTE_CRF, matteEncodeCommand, matteStillCommand, matteTakeProbeCommand, readMatteTakeProbe, takeMatteCommand, takeMatteScriptPath } from "./allowlist.mjs";
import { maskInPlain } from "./maskInJob.mjs";
import { uploadUrlOk } from "./subject3d.mjs";
import { fetchInput, inputCacheDir, signedUrlOk, storageHostOf } from "./takeSync.mjs";

export const TAKE_MATTE_METHOD = "take-matte";
/** Said in `can` with every claim: AVT hands a take matte only to a worker whose code has this file. */
export const TAKE_MATTE_CAN = "take_matte";
/** The weights this worker expects for MatAnyone2 (pretrained_models/matanyone2.pth, v1.0.0 release). */
export const MATANYONE2_SHA256 = "5e9821e4087231427376b437c85bb6e072b41e582314f06fd524f75bc4af5914";
export const TAKE_MATTE_STILLS = ["first", "middle", "last"];
/** The matting has 30 minutes to load and a minute a frame after that; the heartbeat keeps the row alive meanwhile. */
export const matteTimeoutMs = (frames) => (30 * 60 + 60 * frames) * 1000;
export const PROBE_TIMEOUT_MS = 20 * 60 * 1000;
export const ENCODE_TIMEOUT_MS = 30 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const AGAIN = "Queue the matte again when that is put right.";

// ------------------------------------------------------------------------------------------------- the options
// The same check as _shared/takeMatte.ts normalizeMatteOptions (takeMatte.test.ts holds the two to one table).
export const MATTE_DEFAULTS = Object.freeze({ prompt: "person", point: null, box: null, max_size: null, erode: 10, dilate: 10 });
const OPTION_KEYS = new Set(["prompt", "point", "box", "max_size", "erode", "dilate", "also"]);
const ALSO_MAX = 3;
const share = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;

/** The options as AVT handed them, checked again. Returns { ok, options } or { ok: false, error }. Pure. */
export function validateMatteOptions(raw) {
  if (raw === undefined || raw === null) return { ok: true, options: { ...MATTE_DEFAULTS } };
  if (!isRecord(raw)) return { ok: false, error: "the matte's options are not an object" };
  for (const key of Object.keys(raw)) if (!OPTION_KEYS.has(key)) return { ok: false, error: `the matte has no option "${String(key).slice(0, 40)}": it takes prompt, point, box, max_size, erode, dilate and also` };
  const out = { ...MATTE_DEFAULTS };
  if (raw.prompt !== undefined && raw.prompt !== null) {
    if (typeof raw.prompt !== "string") return { ok: false, error: "prompt is not text" };
    const prompt = raw.prompt.trim().replace(/\s+/g, " ");
    if (!/^[A-Za-z][A-Za-z '-]{0,59}$/.test(prompt)) return { ok: false, error: "prompt has to be 1 to 60 letters, spaces, hyphens or apostrophes, such as \"person\" or \"man in a robe\"" };
    out.prompt = prompt.toLowerCase();
  }
  if (raw.point !== undefined && raw.point !== null) {
    if (!Array.isArray(raw.point) || raw.point.length !== 2 || !raw.point.every(share)) return { ok: false, error: "point has to be [x, y], each a share of the frame from 0 to 1 (x right, y down)" };
    out.point = [raw.point[0], raw.point[1]];
  }
  if (raw.box !== undefined && raw.box !== null) {
    const b = raw.box;
    if (!Array.isArray(b) || b.length !== 4 || !b.every(share) || !(b[0] < b[2]) || !(b[1] < b[3])) {
      return { ok: false, error: "box has to be [x0, y0, x1, y1], each a share of the frame from 0 to 1, with x0 < x1 and y0 < y1" };
    }
    out.box = [b[0], b[1], b[2], b[3]];
  }
  if (out.point && out.box) return { ok: false, error: "give a point or a box, not both" };
  if (raw.max_size !== undefined && raw.max_size !== null) {
    const m = raw.max_size;
    if (!Number.isInteger(m) || m < 256 || m > 4096) return { ok: false, error: "max_size has to be a whole number of pixels from 256 to 4096 (the take's shorter side is brought down to it for the matting), or left out for full size" };
    out.max_size = m;
  }
  for (const key of ["erode", "dilate"]) {
    const v = raw[key];
    if (v === undefined || v === null) continue;
    if (!Number.isInteger(v) || v < 0 || v > 50) return { ok: false, error: `${key} has to be a whole number of pixels from 0 to 50` };
    out[key] = v;
  }
  if (raw.also !== undefined && raw.also !== null) {
    if (!Array.isArray(raw.also) || raw.also.length > ALSO_MAX) return { ok: false, error: `also has to be a list of up to ${ALSO_MAX} prompts, such as ["stool"]` };
    const also = [];
    for (const item of raw.also) {
      if (typeof item !== "string") return { ok: false, error: "each prompt in also has to be text" };
      const p = item.trim().replace(/\s+/g, " ");
      if (!/^[A-Za-z][A-Za-z '-]{0,59}$/.test(p)) return { ok: false, error: "each prompt in also has to be 1 to 60 letters, spaces, hyphens or apostrophes, such as \"stool\"" };
      also.push(p.toLowerCase());
    }
    if (also.length) out.also = also;
  }
  return { ok: true, options: out };
}

/** The take frames (counted from 1) the three stills show. The same as _shared/takeMatte.ts stillFrames. Pure. */
export function stillFrames(frames) {
  return { first: 1, middle: Math.max(1, Math.ceil(frames / 2)), last: frames };
}

/**
 * Where the matting tools are on this machine: from the worker's environment, with the Studio's defaults. Pure.
 * AVT_MATTING_PYTHON (~/avt-tools/matting-venv/bin/python), AVT_MATANYONE2_DIR (~/avt-tools/MatAnyone2),
 * AVT_SAM3_DIR (~/avt-tools/models/sam3), AVT_MATANYONE2_SHA256 (the v1.0.0 weights).
 */
export function matteTools(env = process.env, home = homedir()) {
  return {
    python: env.AVT_MATTING_PYTHON || join(home, "avt-tools/matting-venv/bin/python"),
    matanyoneDir: env.AVT_MATANYONE2_DIR || join(home, "avt-tools/MatAnyone2"),
    sam3Dir: env.AVT_SAM3_DIR || join(home, "avt-tools/models/sam3"),
    matanyoneSha256: env.AVT_MATANYONE2_SHA256 || MATANYONE2_SHA256,
    script: takeMatteScriptPath(),
  };
}

/** What is missing of the matting tools, said in words with the variable that points at each. Pure (exists given). */
export function matteToolsMissing(tools, exists = existsSync) {
  const missing = [];
  if (!exists(tools.python)) missing.push("the matting venv's Python (AVT_MATTING_PYTHON)");
  if (!exists(join(tools.matanyoneDir, "pretrained_models", "matanyone2.pth"))) missing.push("MatAnyone2 and its weights (AVT_MATANYONE2_DIR, pretrained_models/matanyone2.pth)");
  if (!exists(join(tools.sam3Dir, "config.json"))) missing.push("the SAM 3 model folder (AVT_SAM3_DIR)");
  if (!exists(tools.script)) missing.push("take_matte.py beside the worker");
  return missing;
}

/**
 * What a claim hands a take matte, checked. One take, signed from this project's Storage; options that pass; one
 * upload link for the matte and one each for the three stills. Pure.
 * Returns { ok, take, options, uploads } or { ok: false, error }.
 */
export function takeMatteInputs(claim, storageHost = null) {
  const inputs = Array.isArray(claim?.inputs) ? claim.inputs : [];
  const takes = inputs.filter((i) => i?.role === "take");
  if (takes.length !== 1 || inputs.length !== 1) return { ok: false, error: "the claim did not hand exactly one take. Queue the matte again." };
  const take = takes[0];
  if (typeof take.assetId !== "string" || !UUID.test(take.assetId)) return { ok: false, error: "the claim's take has no asset id. Queue the matte again." };
  if (!signedUrlOk(take.signedUrl, storageHost)) return { ok: false, error: "the claim did not sign the take from this project's Storage. Queue the matte again." };
  const options = validateMatteOptions(claim?.options);
  if (!options.ok) return { ok: false, error: `the matte's options do not pass their check: ${options.error}. Queue the matte again with options that do.` };
  const uploads = isRecord(claim?.uploads) ? claim.uploads : {};
  if (!isRecord(uploads.matte) || !uploadUrlOk(uploads.matte.signedUrl, storageHost)) return { ok: false, error: "the claim handed no upload for the matte. Queue the matte again." };
  const stills = Array.isArray(uploads.stills) ? uploads.stills : [];
  if (stills.length !== TAKE_MATTE_STILLS.length || stills.some((s, i) => !isRecord(s) || s.label !== TAKE_MATTE_STILLS[i] || !uploadUrlOk(s.signedUrl, storageHost))) {
    return { ok: false, error: "the claim handed no upload for each of the three stills. Queue the matte again." };
  }
  return { ok: true, take, options: options.options, uploads: { matte: uploads.matte, stills } };
}

/** The alpha PNGs the matting wrote: exactly a_000001.png to a_<frames>.png, or what is wrong, in words. Pure. */
export function alphaFramesCheck(names, frames) {
  const found = names.filter((n) => /^a_\d{6}\.png$/.test(n)).map((n) => Number(n.slice(2, 8))).sort((a, b) => a - b);
  if (found.length !== frames) return { ok: false, error: `the take has ${frames} frames and the matting wrote ${found.length}` };
  for (let i = 0; i < frames; i++) if (found[i] !== i + 1) return { ok: false, error: `the matting's frame ${i + 1} is missing` };
  return { ok: true };
}

/** A progress line of take_matte.py ({"progress": i, "of": n}), or null. Pure. */
export function readMatteProgress(line) {
  const text = String(line ?? "").trim();
  if (!text.startsWith("{\"progress\"")) return null;
  try {
    const p = JSON.parse(text);
    if (Number.isInteger(p.progress) && Number.isInteger(p.of) && p.of > 0) return { done: p.progress, of: p.of };
  } catch {
    // not a progress line
  }
  return null;
}

/** The last result line take_matte.py printed ({"ok": …}), or null. Pure. */
export function readMatteResult(stdout) {
  const lines = String(stdout ?? "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith("{\"ok\""));
  for (const line of lines.reverse()) {
    try {
      return JSON.parse(line);
    } catch {
      // not the result line
    }
  }
  return null;
}

/** The environment the matting runs in: the worker's own without its secret, offline, its temp folder inside the job. */
export function matteEnv(env = process.env, { tmp } = {}) {
  const out = { ...env };
  delete out.AVT_WORKER_SECRET; // the script reads files and writes files; it never talks to AVT
  out.HF_HUB_OFFLINE = "1";
  out.TRANSFORMERS_OFFLINE = "1";
  out.PYTORCH_ENABLE_MPS_FALLBACK = "1";
  if (tmp) out.TMPDIR = tmp;
  return out;
}

function run(argv, { spawnImpl = spawn, env, timeoutMs, onLine = () => {}, what }) {
  return new Promise((resolveRun, reject) => {
    const child = spawnImpl(argv[0], argv.slice(1), { env, stdio: ["ignore", "pipe", "pipe"] });
    let rest = "";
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
      const lines = `${rest}${chunk}`.split(/\r?\n/);
      rest = lines.pop() ?? "";
      for (const line of lines) {
        onLine(line);
        stdout = `${stdout}${line}\n`.slice(-262144);
      }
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
      if (rest) {
        onLine(rest);
        stdout = `${stdout}${rest}\n`;
      }
      resolveRun({ code, stdout, stderr });
    });
  });
}

async function probe(file, { ffprobe, spawnImpl, what }) {
  const ran = await run(matteTakeProbeCommand({ ffprobe, file }), { spawnImpl, env: process.env, timeoutMs: PROBE_TIMEOUT_MS, what: `counting ${what}'s frames` });
  if (ran.code !== 0) throw new Error(`${what} could not be read as a video: ${maskInPlain(String(ran.stderr).trim().split(/\r?\n/).pop() ?? "", 200)}`);
  const read = readMatteTakeProbe(ran.stdout, what);
  if (!read.ok) throw new Error(read.error);
  return read;
}

async function ffmpegOnce(argv, { spawnImpl, what, timeoutMs = ENCODE_TIMEOUT_MS }) {
  const ran = await run(argv, { spawnImpl, env: process.env, timeoutMs, what });
  if (ran.code !== 0) throw new Error(`${what} failed: ${maskInPlain(String(ran.stderr).trim().split(/\r?\n/).slice(-2).join(" "), 300)}`);
}

/**
 * The whole job after the claim. `say` writes a progress line. Returns the body for the API's `complete`.
 * Throws with a plain sentence when the take is missing, is not one picture stream, its counts differ, a tool is
 * missing, or the matting stops.
 */
export async function runTakeMatte(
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
    tools = matteTools(),
    exists = existsSync,
    env = process.env,
    now = () => Date.now(),
  } = {},
) {
  try {
    return await runInner(claim, { say, spawnImpl, ffmpeg, ffprobe, workDir, uploadFile, fetchOne, dir, storageHost, tools, exists, env, now });
  } catch (e) {
    throw new Error(maskInPlain(e instanceof Error ? e.message : String(e)));
  }
}

async function runInner(claim, { say, spawnImpl, ffmpeg, ffprobe, workDir, uploadFile, fetchOne, dir, storageHost, tools, exists, env, now }) {
  const started = now();
  if (!workDir) throw new Error("the matte has no folder of its own to work in");
  if (typeof uploadFile !== "function") throw new Error("the worker has no upload for the matte");
  const handed = takeMatteInputs(claim, storageHost);
  if (!handed.ok) throw new Error(handed.error);
  const missing = matteToolsMissing(tools, exists);
  if (missing.length) throw new Error(`the matting tools are not all on this machine: ${missing.join("; ")}. Install them on the Studio (workers/blender/README.md, "A take's matte"), restart the worker, then queue the matte again.`);

  // 1. the take, held to its asset row
  await say("input", { detail: `take ${String(handed.take.name ?? "").slice(0, 80)}`.trim(), progress: 0.01 });
  const take = await fetchOne(handed.take, { dir: dir || workDir, storageHost });
  const fetched = now();
  await say("input", { detail: `take ${take.cached ? "from the cache" : "downloaded"}, ${take.verified ? "sha256 matches its asset row" : "NOT checked: its asset row has no sha256"}`, progress: 0.05 });

  // 2. its frames, counted twice
  const tp = await probe(take.path, { ffprobe, spawnImpl, what: "the take" });
  if (tp.packets !== tp.frames) throw new Error(`the take counts ${tp.packets} frames in its file and plays ${tp.frames} (an edit list): a matte cannot be paired to it frame by frame. Export the take again as a plain file, file it in AVT and queue its matte.`);
  if (tp.frames > MATTE_FRAMES_MAX) throw new Error(`the take has ${tp.frames} frames; a matte job takes at most ${MATTE_FRAMES_MAX}. Cut the take window shorter, file it in AVT and queue its matte.`);
  if (tp.width > MATTE_SIDE_MAX || tp.height > MATTE_SIDE_MAX) throw new Error(`the take is ${tp.width} by ${tp.height}; a matte job takes at most ${MATTE_SIDE_MAX} on a side`);
  const probed = now();
  await say("probe", { detail: `take: ${tp.frames} frames, ${tp.width}x${tp.height}, ${tp.fps} fps (${tp.rate})`, progress: 0.08 });

  // 3. the matting
  const alphaDir = join(workDir, "alpha");
  const tmp = join(workDir, "tmp");
  mkdirSync(alphaDir, { recursive: true });
  mkdirSync(tmp, { recursive: true });
  const settingsFile = join(workDir, "matte_settings.json");
  const reportFile = join(workDir, "matte_report.json");
  writeFileSync(settingsFile, JSON.stringify(handed.options));
  const argv = takeMatteCommand({ python: tools.python, script: tools.script, take: take.path, ffmpeg, width: tp.width, height: tp.height, frames: tp.frames, settingsFile, outDir: alphaDir, reportFile, matanyoneDir: tools.matanyoneDir, matanyoneSha256: tools.matanyoneSha256, sam3Dir: tools.sam3Dir });
  await say("matting", { detail: `SAM 3 on the first frame ("${handed.options.prompt}"${handed.options.also ? ` with ${handed.options.also.map((a) => `"${a}"`).join(", ")}` : ""}), then MatAnyone2 on ${tp.frames} frames${handed.options.max_size ? `, shorter side brought to ${handed.options.max_size}` : ", full size"}`, progress: 0.1 });
  let lastSaid = 0;
  const ran = await run(argv, {
    spawnImpl,
    env: matteEnv(env, { tmp }),
    timeoutMs: matteTimeoutMs(tp.frames),
    what: "the matting",
    onLine: (line) => {
      const p = readMatteProgress(line);
      if (!p) return;
      const t = now();
      if (t - lastSaid < 20_000 && p.done !== p.of) return;
      lastSaid = t;
      say("matting", { detail: `${p.done} of ${p.of} frames`, progress: 0.1 + 0.75 * (p.done / p.of) }).catch?.(() => {});
    },
  });
  const result = readMatteResult(ran.stdout);
  if (!result) throw new Error(`the matting stopped with no result${ran.stderr ? `: ${maskInPlain(String(ran.stderr).trim().split(/\r?\n/).pop() ?? "", 300)}` : ""}. ${AGAIN}`);
  if (result.ok !== true) throw new Error(`${String(result.error ?? "the matting stopped")}`);
  if (result.frames !== tp.frames) throw new Error(`the take has ${tp.frames} frames and the matting made ${result.frames}: fewer or more play than the file counts. Export the take again as a plain file, file it in AVT and queue its matte.`);
  const checked = alphaFramesCheck(readdirSync(alphaDir), tp.frames);
  if (!checked.ok) throw new Error(checked.error);
  const matted = now();

  // 4. one encode, then the matte's frames counted the same two ways
  const matteFile = join(workDir, "matte.mp4");
  await say("encode", { detail: `matte: ${tp.frames} frames, H.264 grey full range, crf ${MATTE_CRF}, at ${tp.width}x${tp.height}`, progress: 0.88 });
  await ffmpegOnce(matteEncodeCommand({ ffmpeg, alphaDir, rate: tp.rate, frames: tp.frames, width: tp.width, height: tp.height, outFile: matteFile }), { spawnImpl, what: "the matte's encode" });
  const mp = await probe(matteFile, { ffprobe, spawnImpl, what: "the matte" });
  if (mp.frames !== tp.frames || mp.packets !== tp.frames) throw new Error(`the take has ${tp.frames} frames and its matte has ${mp.frames} (${mp.packets} packets). ${AGAIN}`);
  if (mp.width !== tp.width || mp.height !== tp.height) throw new Error(`the matte came out ${mp.width} by ${mp.height}; the take is ${tp.width} by ${tp.height}. ${AGAIN}`);
  const encoded = now();

  // 5. three stills, take and matte side by side
  const frames = stillFrames(tp.frames);
  const stillFiles = [];
  for (const label of TAKE_MATTE_STILLS) {
    const file = join(workDir, `still_${label}.jpg`);
    await ffmpegOnce(matteStillCommand({ ffmpeg, takeFile: take.path, matteFile, frame: frames[label], height: tp.height, outFile: file }), { spawnImpl, what: `the ${label} still` });
    if (!exists(file)) throw new Error(`the ${label} still was not written. ${AGAIN}`);
    stillFiles.push({ label, frame: frames[label], file });
  }
  const stilled = now();

  await say("upload", { detail: "the matte and three stills", progress: 0.95 });
  const matteUp = await uploadFile(handed.uploads.matte.signedUrl, matteFile, "video/mp4");
  const stills = [];
  for (let i = 0; i < stillFiles.length; i++) {
    const up = await uploadFile(handed.uploads.stills[i].signedUrl, stillFiles[i].file, "image/jpeg");
    stills.push({ label: stillFiles[i].label, frame: stillFiles[i].frame, sha256: up.sha256, bytes: up.bytes });
  }
  if (!SHA256.test(String(matteUp?.sha256 ?? ""))) throw new Error("the matte's upload did not say what it sent");
  const done = now();
  const secs = (a, b) => Math.round((b - a) / 10) / 100;
  const sam = isRecord(result.sam3) ? result.sam3 : {};
  const weights = isRecord(result.weights) ? result.weights : {};
  const processing = isRecord(result.processing) ? result.processing : {};
  return {
    matte: {
      take: { assetId: handed.take.assetId, sha256: take.sha256, verified: take.verified, frames: tp.frames, packets: tp.packets, width: tp.width, height: tp.height, rate: tp.rate, fps: tp.fps },
      matte: { frames: mp.frames, packets: mp.packets, width: mp.width, height: mp.height, sha256: matteUp.sha256, bytes: matteUp.bytes ?? statSync(matteFile).size, codec: "h264", crf: MATTE_CRF },
      stills,
      model: { matanyone2: weights.matanyone2 ?? null, sam3: weights.sam3 ?? [], device: result.device, warmup: result.warmup, versions: result.versions ?? {} },
      firstFrame: { instances: sam.instances, picked: sam.picked, score: sam.score ?? null, areaShare: sam.area_share ?? null },
      settings: { ...handed.options, max_size_used: processing.resized ? processing.max_size : null, processing: { width: processing.width, height: processing.height } },
      seconds: {
        download: secs(started, fetched),
        probe: secs(fetched, probed),
        ...(isRecord(result.seconds) ? { hash: result.seconds.hash, sam3: result.seconds.sam3, matanyone2: result.seconds.matanyone2 } : {}),
        encode: secs(matted, encoded),
        stills: secs(encoded, stilled),
        total: secs(started, done),
      },
    },
  };
}

/** The report take_matte.py wrote, read (for a test or a person on the Studio). Pure but for the read. */
export function readMatteReport(file, read = readFileSync) {
  try {
    return JSON.parse(read(file, "utf8"));
  } catch {
    return null;
  }
}
