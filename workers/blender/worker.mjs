#!/usr/bin/env node
// Mac Studio Blender worker. Claims job_kind "blender" only. $0. No provider.
// Does not run a command from the job row. The allowlist in allowlist.mjs is the only argv.
// The review file is silent: ffmpeg is called with -an, and that file is what the job uploads as its output.
// A crane job also writes a second file, the song review copy (songCopy.mjs): the same pictures, copied, with
// the project's song under them at the shot's song time. The song comes signed from AVT with the claim, is only
// read, and is never uploaded. A song copy that cannot be made never fails the job.
// A set build (setBuild.mjs, method "set-build") builds a set as real geometry from the plan AVT hands over with the
// claim. Its command is in the allowlist too (setBuildCommand); its orbit clips are silent, made like any review.
// A shot guide (shotGuideJob.mjs, method "shot-guide") renders one shot's camera move and blocking from a built set's
// plan. Its command is in the allowlist (shotGuideCommand); its clip is silent, and its song review copy is made by
// the same step a crane job's is.
// A mask-in (maskInJob.mjs, method "mask-in") lays his real take, on its flat card, over a plate through a saved shot
// guide's camera. Its commands are in the allowlist (plateProbeCommand, plateDecodeCommand, maskInCardCommand,
// maskInCompCommand); its clip is silent, and its song review copy is the same step again.
// A take matte (takeMatte.mjs, method "take-matte") makes a grey matte of one take from AVT: SAM 3 for the first
// frame and MatAnyone2 for every frame, in the matting venv (AVT_MATTING_PYTHON). Its commands are in the allowlist
// (matteTakeProbeCommand, takeMatteCommand, matteEncodeCommand, matteStillCommand).
// A clip retime (clipRetime.mjs, method "clip-retime") slows one clip from AVT down with one ffmpeg command
// (clipRetimeCommand: mci in-betweens, blended or repeated frames) to exactly the expected count of frames.
//
// AVT_BLENDER is optional. Unset, the worker uses the highest versioned
// /Applications/Blender*.app (the Studio has "Blender 5.3.app").
//
//   AVT_WORKER_SECRET=... AVT_WORKER_API=.../functions/v1/edit-render-worker-api \
//   AVT_MEDITATE_ROOT="/Volumes/T7/STUDIO" \
//   AVT_SCRATCH_DIR="/Volumes/T7/avt-scratch" \
//   AVT_BLENDER_PYTHON="$HOME/.avt-venv/bin/python" \
//   node workers/blender/worker.mjs --once
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { planCommands, reliefScriptPath } from "./allowlist.mjs";
import { TAKE_SYNC_METHOD, inputCacheDir, runTakeSync } from "./takeSync.mjs";
import { dirBytes, markKept, removeJobDir, sweepLimits, sweepScratch } from "./scratchCleanup.mjs";
import { SUBJECT_3D_METHOD, runSubject3dBuild } from "./subject3d.mjs";
import { SET_BUILD_CAN, SET_BUILD_METHOD, SET_IMAGES_CAN, SET_TEXTURES_CAN, runSetBuild } from "./setBuild.mjs";
import { SHOT_GUIDE_CAN, SHOT_GUIDE_LEAVE_OUT_CAN, SHOT_GUIDE_METHOD, SHOT_GUIDE_PROPS_CAN, runShotGuide } from "./shotGuideJob.mjs";
import { MASK_IN_CAN, MASK_IN_METHOD, runMaskIn } from "./maskInJob.mjs";
import { TAKE_MATTE_CAN, TAKE_MATTE_METHOD, runTakeMatte } from "./takeMatte.mjs";
import { CLIP_RETIME_CAN, CLIP_RETIME_METHOD, runClipRetime } from "./clipRetime.mjs";
import { HEADLESS_RENDER_CAN, HEADLESS_RENDER_METHOD, runHeadlessRender } from "./headlessRender.mjs";
import { SONG_COPY_FILE, SONG_COPY_METHOD, fetchSong, makeSongCopy, plainWhy, runMux, songCopyDetail } from "./songCopy.mjs";

export function tailLines(text, count = 30) {
  const lines = String(text ?? "").split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.trim() !== "");
  return lines.slice(-count).join("\n");
}

export function spawnCommand(argv, { spawnImpl = spawn, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnImpl(argv[0], argv.slice(1), { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr?.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        const noted = lockViewLines(stdout).join("\n");
        const tail = tailLines(stderr || stdout, 30);
        reject(new Error([noted, tail].filter(Boolean).join("\n") || `${argv[0]} exited ${code}`));
      } else resolve({ stdout, stderr });
    });
  });
}

export function sha256File(file, { createReadStreamImpl = createReadStream } = {}) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStreamImpl(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("error", reject)
      .on("end", () => resolve(hash.digest("hex")));
  });
}

function walk(dir, depth, acc, readdir) {
  let entries = [];
  try {
    entries = readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const path = join(dir, ent.name);
    if (ent.isDirectory() && depth < 2) walk(path, depth + 1, acc, readdir);
    else if (ent.isFile?.() && ent.name.endsWith(".mp4")) acc.mp4.push(path);
    else if (ent.isFile?.() && /f_\d{4}\.png$/.test(ent.name)) acc.png.push(path);
  }
}

/** Sparse frames (every 4th) renamed to a continuous f_0001 sequence so the review plays as one clip. */
export function renamesForSparseFrames(names) {
  const frames = names
    .map((name) => ({ name, n: Number((String(name).match(/(\d+)\.png$/) || [])[1]) }))
    .filter((f) => Number.isFinite(f.n))
    .sort((a, b) => a.n - b.n);
  if (frames.length < 2) return [];
  const sparse = frames.some((f, i) => i > 0 && f.n !== frames[i - 1].n + 1);
  if (!sparse) return [];
  return frames.map((f, i) => ({ from: f.name, to: `f_${String(i + 1).padStart(4, "0")}.png` }));
}

function packSparseFrames(dir) {
  let names = [];
  try {
    names = readdirSync(dir).filter((name) => /f_\d+\.png$/.test(name));
  } catch {
    return;
  }
  const plan = renamesForSparseFrames(names);
  if (!plan.length) return;
  for (const step of plan) renameSync(join(dir, step.from), join(dir, `tmp_${step.to}`));
  for (const step of plan) renameSync(join(dir, `tmp_${step.to}`), join(dir, step.to));
}

/** The review picture the script wrote under the scratch folder. Nowhere else. */
export function findReviewFrames(dir, { readdir = readdirSync } = {}) {
  const acc = { mp4: [], png: [] };
  walk(dir, 0, acc, readdir);
  if (acc.mp4.length) return { kind: "mp4", file: acc.mp4[0] };
  if (!acc.png.length) return null;
  const folder = dirname(acc.png[0]);
  const same = acc.png.filter((p) => dirname(p) === folder);
  const start = Math.min(...same.map((p) => Number(p.match(/(\d+)\.png$/)[1])));
  return { kind: "png", dir: folder, pattern: "f_%04d.png", start };
}

const BLENDER_APP_RE = /^Blender(?: (\d+(?:\.\d+)*))?\.app$/;
const UNVERSIONED_BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender";

function defaultListApps() {
  try {
    return readdirSync("/Applications");
  } catch {
    return [];
  }
}

/** Versioned app bundles first, highest version first. "Blender 5.3.app" beats "Blender.app". */
export function rankBlenderApps(names) {
  const apps = [];
  for (const name of names) {
    const match = BLENDER_APP_RE.exec(String(name));
    if (!match) continue;
    apps.push({
      name,
      version: match[1] ? match[1].split(".").map((part) => Number(part)) : null,
      bin: `/Applications/${name}/Contents/MacOS/Blender`,
    });
  }
  apps.sort((a, b) => {
    if (a.version && !b.version) return -1;
    if (!a.version && b.version) return 1;
    const av = a.version ?? [];
    const bv = b.version ?? [];
    const length = Math.max(av.length, bv.length);
    for (let i = 0; i < length; i++) {
      const diff = (bv[i] ?? 0) - (av[i] ?? 0);
      if (diff) return diff;
    }
    return a.name.localeCompare(b.name);
  });
  return apps;
}

/**
 * AVT_BLENDER when it is set. Otherwise the Blender binary inside the highest
 * versioned app under /Applications, then the unversioned app name.
 */
export function resolveBlenderBin({ env = process.env.AVT_BLENDER, exists = existsSync, listApps = defaultListApps } = {}) {
  if (typeof env === "string" && env.trim()) return env.trim();
  for (const app of rankBlenderApps(listApps())) {
    if (exists(app.bin)) return app.bin;
  }
  return UNVERSIONED_BLENDER;
}

/** ffprobe's duration, in seconds. Empty, N/A, and 0 are not a duration. */
export function parseProbeDuration(text) {
  const line = String(text ?? "").trim().split(/\s+/)[0] ?? "";
  const n = Number(line);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

export function probeDurationArgv(ffprobe, file) {
  return [ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", file];
}

/** The review clip's duration, or null when ffprobe is missing or reports none. Never fails the job. */
export async function probeReviewDuration(ffprobe, file, spawnImpl) {
  try {
    const text = await spawnCommand(probeDurationArgv(ffprobe, file), { spawnImpl });
    return parseProbeDuration(typeof text === "string" ? text : text.stdout);
  } catch {
    return null;
  }
}

/**
 * A review file is BT.709 and says so. Before 9 Dec 2026 these encodes named no colour matrix: ffmpeg wrote BT.601
 * with no tag, and a browser assumes BT.709 for an untagged file about 720 px high or more (previews at 540x960
 * included), so his dark reds showed with green about a fifth up. Measured on T1: a flat patch of his card read 23
 * green, the untagged file decoded as 709 read 28.
 * His card is laid over the set in RGB (overlay format=rgb), so this filter does the only RGB to YUV step. With
 * format=auto a 16-bit set frame made ffmpeg composite in YUV after a conversion that names no matrix.
 */
export const REVIEW_COLOUR_FILTER = "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int+bicubic,format=yuv420p";
// Only the matrix and the range are named. The transfer and primaries tags stay what each encode wrote before
// (one change at a time: the matrix is the measured fault).
export const REVIEW_COLOUR_TAGS = Object.freeze(["-colorspace", "bt709", "-color_range", "tv"]);

/**
 * A silent review. -an is fixed. No audio input is accepted.
 * hold is how many shot frames each painted frame stands in for.
 * 192 frames at 24 fps is 8 seconds, so a preview that painted every 4th frame holds each one for 4.
 */
export function silentReviewArgv(ffmpeg, source, outMp4, { fps = 24, hold = 1 } = {}) {
  if (source.kind === "mp4") return [ffmpeg, "-y", "-i", source.file, "-an", "-c:v", "copy", outMp4];
  const each = fps / Math.max(1, hold);
  return [
    ffmpeg, "-y",
    "-framerate", String(each),
    "-start_number", String(source.start),
    "-i", join(source.dir, source.pattern),
    "-vf", REVIEW_COLOUR_FILTER,
    "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", ...REVIEW_COLOUR_TAGS,
    "-r", String(fps),
    outMp4,
  ];
}

/** His card over the set. Both folders are consecutive f_0001 sequences. The result lasts the shot, not the painted-frame count. */
export function overlayReviewArgv(ffmpeg, envDir, fgDir, outMp4, { fps = 24, hold = 1 } = {}) {
  const each = fps / Math.max(1, hold);
  return [
    ffmpeg, "-y",
    "-framerate", String(each),
    "-i", join(envDir, "f_%04d.png"),
    "-framerate", String(each),
    "-i", join(fgDir, "f_%04d.png"),
    "-filter_complex", `[0:v][1:v]overlay=format=rgb,${REVIEW_COLOUR_FILTER}`,
    "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", ...REVIEW_COLOUR_TAGS,
    "-r", String(fps),
    outMp4,
  ];
}

/** Names of painted frames that are not in the preview list. Those files are dropped before the review. */
export function framesOutsideList(names, frames) {
  const keep = new Set((frames ?? []).map((n) => `f_${String(n).padStart(4, "0")}.png`));
  return names.filter((name) => /^f_\d+\.png$/.test(name) && !keep.has(name));
}

function onlyFrameOf(argv) {
  const i = argv.indexOf("--only");
  if (i < 0) return null;
  const n = Number(argv[i + 1]);
  return Number.isInteger(n) ? n : null;
}

function passDirOf(argv) {
  const i = argv.indexOf("--");
  if (i < 0) return null;
  return argv[i + 3] ?? null;
}

/** --only N sometimes writes f_0001.png. Keep the real frame number so later frames do not overwrite it. */
export function settleOnlyFrame(argv, { exists = existsSync, rename = renameSync } = {}) {
  const frame = onlyFrameOf(argv);
  const dir = passDirOf(argv);
  if (frame == null || !dir || frame === 1) return null;
  const wanted = join(dir, `f_${String(frame).padStart(4, "0")}.png`);
  if (exists(wanted)) return null;
  const first = join(dir, "f_0001.png");
  if (!exists(first)) return null;
  rename(first, wanted);
  return wanted;
}

function dropUnlistedFrames(dir, frames) {
  let names = [];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of framesOutsideList(names, frames)) unlinkSync(join(dir, name));
}

function dirHasFrames(dir) {
  try {
    return readdirSync(dir).some((name) => /f_\d+\.png$/.test(name));
  } catch {
    return false;
  }
}

/** PUT one file to a signed upload link. A review is video/mp4; a front-view relief's report sheet says image/jpeg. */
export async function uploadSigned(signedUrl, file, fetchImpl = fetch, hashFile = sha256File, contentType = "video/mp4") {
  const sha256 = await hashFile(file);
  const bytes = statSync(file).size;
  const res = await fetchImpl(signedUrl, {
    method: "PUT",
    headers: { "content-type": contentType, "x-upsert": "true" },
    body: readFileSync(file),
  });
  if (!res.ok) throw new Error(`upload failed ${res.status} ${await res.text().catch(() => "")}`.trim());
  return { sha256, bytes, durationSeconds: null };
}

export function scratchDir() {
  const root = process.env.AVT_SCRATCH_DIR || tmpdir();
  mkdirSync(root, { recursive: true });
  return mkdtempSync(join(root, "avt-blender-"));
}

/** The set's own line about the soft edge it drew, for the job log. */
export function softEdgeLines(text) {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("SOFT_EDGE"));
}

/** The finish's own lines (what it read, what it wrote), for the job log. */
export function finishLines(text) {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("FINISH "));
}

export function lockViewLines(text) {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("LOCK_VIEW") || line.startsWith("LOCK_POINT") || line.startsWith("LOCK_CHECK") || line.startsWith("LOCK_FAIL"));
}

export function hasAimPoint(settings) {
  const present = (row, col) => row != null && row !== "" && col != null && col !== "";
  return present(settings.subject_row, settings.subject_col)
    || present(settings.lock_target_row, settings.lock_target_col)
    || present(settings.lock_target_u, settings.lock_target_v);
}

async function measureSubject(python, root, rel, spawnImpl, range = {}) {
  if (typeof rel !== "string" || !rel.trim()) return { error: "his card folder is not set" };
  const folder = rel.startsWith("/") ? rel : join(root, rel);
  const script = join(dirname(fileURLToPath(import.meta.url)), "detect_subject.py");
  const argv = [python, script, folder];
  if (range.from != null && range.from !== "") argv.push("--from", String(range.from));
  if (range.to != null && range.to !== "") argv.push("--to", String(range.to));
  try {
    const ran = await spawnCommand(argv, { spawnImpl });
    const text = typeof ran === "string" ? ran : ran.stdout;
    return JSON.parse(String(text).trim().split(/\n/).pop() || "{}");
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/** What this worker's code understands beyond the plain render. Sent with every claim. */
// "camera": this worker passes a shot's own camera and his size to the set (allowlist.mjs). AVT hands a job that names
// them only to a worker that says so: an older one would render camera 6547 without a word.
// "set_build": this worker has set_build.py and setBuild.mjs. AVT hands a set build only to a worker that says so.
// "set_textures": it also downloads the picture files a set's pbr materials name.
// "shot_guide": this worker has shot_guide.py and shotGuideJob.mjs. AVT hands a shot guide only to a worker that says so.
// "mask_in": this worker has mask_in.py, mask_in_comp.py and maskInJob.mjs. AVT hands a mask-in only to a worker that says so.
// "shot_guide_leave_out": its guide check reads set.leave_out, and shot_guide.py draws the set without those objects.
// AVT hands a guide whose spec carries set.leave_out, or a mask-in through such a guide, only to a worker that says so.
// "shot_guide_props": its guide check reads props, and shot_guide.py builds and keys them. AVT hands a guide whose spec
// carries props, or a mask-in through such a guide, only to a worker that says so.
// "take_matte": this worker has takeMatte.mjs and take_matte.py. AVT hands a take matte only to a worker that says so.
// "clip_retime": this worker has clipRetime.mjs. AVT hands a clip retime only to a worker that says so.
export const WORKER_CAN = ["subject3d", "finish", "song_copy", "camera", SET_BUILD_CAN, SET_TEXTURES_CAN, SET_IMAGES_CAN, SHOT_GUIDE_CAN, MASK_IN_CAN, SHOT_GUIDE_LEAVE_OUT_CAN, SHOT_GUIDE_PROPS_CAN, TAKE_MATTE_CAN, CLIP_RETIME_CAN, HEADLESS_RENDER_CAN];

/** The mux has two minutes and the copy is a few MB to upload. Past this the job completes with its silent file. */
export const SONG_COPY_DEADLINE_MS = 6 * 60 * 1000;

/** The promise's value, or `late()`'s when it has not settled in time. The late promise is left to finish alone. */
export function withinDeadline(promise, ms, late) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(Promise.resolve().then(late).catch(() => null)), ms);
    if (typeof timer.unref === "function") timer.unref();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

/**
 * The song review copy of a crane job, after the silent review is uploaded: made, uploaded to its own link, and
 * one line in the job log either way. Returns what `complete` is told about it, or null. Never throws: the job
 * completes with its silent file whatever happens here.
 */
export async function songReviewCopy({ claim, song, review, workDir, frames, fps = 24, reviewSeconds = null, ffmpeg = "ffmpeg", ffprobe = "ffprobe", spawnImpl = spawn, uploadFile, say = async () => {}, make = makeSongCopy } = {}) {
  try {
    if (!song?.ok) {
      await say("SONG_COPY", { detail: `not made: ${plainWhy(song?.why || "there is no song for this job")}` });
      return null;
    }
    if (!claim?.songUpload?.signedUrl) {
      await say("SONG_COPY", { detail: "not made: AVT handed the song with no upload for the copy" });
      return null;
    }
    // the mux is stopped when it does not finish in two minutes: a stuck ffmpeg must not hold a finished render
    const made = await make({ song, review, workDir, frames, fps, reviewSeconds, ffmpeg, ffprobe, run: (argv) => runMux(argv, { spawnImpl, cwd: workDir }) });
    if (!made.ok) {
      await say("SONG_COPY", { detail: `not made: ${plainWhy(made.why)}` });
      return null;
    }
    let uploaded;
    try {
      uploaded = await uploadFile(claim.songUpload.signedUrl, made.file);
    } catch (e) {
      await say("SONG_COPY", { detail: `not filed: ${SONG_COPY_FILE} is in the job folder and its upload failed (${plainWhy(e)})` });
      return null;
    }
    // the copy holds the review's own picture stream, so it runs as long as the review does
    const durationSeconds = made.window.duration;
    await say("SONG_COPY", { detail: songCopyDetail(made.window) });
    return {
      sha256: uploaded.sha256,
      bytes: uploaded.bytes ?? made.bytes,
      durationSeconds,
      frames: made.window.frames,
      fps: made.window.fps,
      startSeconds: made.window.start,
      songAssetId: song.assetId,
      songSha256: song.sha256,
      songVerified: song.verified,
    };
  } catch (e) {
    try {
      await say("SONG_COPY", { detail: `not made: ${plainWhy(e)}` });
    } catch {
      // the line could not be written; the job still completes
    }
    return null;
  }
}

/**
 * The front-view relief for a shot that asks for one. AVT hands its profile over with the claim; it is written into
 * the job's own folder and that file is the only one the relief step reads. Returns the file, or null when the shot
 * asks for none. A shot that asks and was handed nothing stops here with the reason.
 */
export function subject3dFileFor(claim, settings, workDir, write = writeFileSync) {
  const asked = settings?.subject3d && typeof settings.subject3d === "object" && !Array.isArray(settings.subject3d);
  if (!asked) return null;
  const handed = claim?.subject3d;
  const side = (list) => Array.isArray(list) && list.length === 96 && list.every((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 3);
  if (!handed || !side(handed.profile?.front) || !side(handed.profile?.back)) {
    throw new Error("The front-view relief is on for this shot and AVT did not hand it over. Build it on Setup, or switch it off on the shot.");
  }
  if (typeof handed.id === "string" && typeof settings.subject3d.id === "string" && handed.id.toLowerCase() !== settings.subject3d.id.toLowerCase()) {
    throw new Error("AVT handed over a different front-view relief from the one this shot names.");
  }
  mkdirSync(workDir, { recursive: true });
  const file = join(workDir, "subject3d.json");
  write(file, JSON.stringify({ id: handed.id ?? null, profile: { front: handed.profile.front, back: handed.profile.back } }));
  return file;
}

/** One claim. Returns the render id, or null when the queue is empty. */
export async function pollOnce({
  api,
  workerId,
  root = process.env.AVT_MEDITATE_ROOT || "",
  blender,
  python = process.env.AVT_BLENDER_PYTHON || "python3",
  ffmpeg = process.env.AVT_FFMPEG || "ffmpeg",
  ffprobe = process.env.AVT_FFPROBE || "ffprobe",
  exists = existsSync,
  spawnImpl = spawn,
  outDir = null,
  findFrames = findReviewFrames,
  uploadFile = null,
  takeSync = runTakeSync,
  subject3d = runSubject3dBuild,
  setBuild = runSetBuild,
  shotGuide = runShotGuide,
  maskIn = runMaskIn,
  takeMatte = runTakeMatte,
  clipRetime = runClipRetime,
  headlessRender = runHeadlessRender,
  songFor = fetchSong,
  songCopyOf = songReviewCopy,
  songCopyDeadlineMs = SONG_COPY_DEADLINE_MS,
} = {}) {
  if (!root) throw new Error("AVT_MEDITATE_ROOT is not set");
  const blenderBin = blender || resolveBlenderBin();
  // `can` says what this worker's code understands, so AVT never hands a job to a worker that would ignore part of it.
  // workerId is AVT_WORKER_ID (gcp-l4-blender on the L4 VM, mac-studio-blender on the Studio). A job pinned to one
  // worker is handed only to the claim that sends that id. A claim with no id never takes a pinned job.
  const claim = await api({ action: "claim", workerId, kinds: ["blender"], can: WORKER_CAN });
  if (!claim.render) return null;
  const render = claim.render;
  const methodId = render.settings?.method_id;
  const workDir = outDir || scratchDir();
  const say = (event, extra = {}) => {
    const line = { ts: new Date().toISOString(), event, renderId: render.id, method: methodId ?? null, ...extra };
    console.log(JSON.stringify(line));
    return api({ action: "progress", workerId, renderId: render.id, progress: extra.progress ?? null, line: `${event}${extra.detail ? ` ${extra.detail}` : ""}` }).catch(() => {});
  };
  // This job's own folder goes when the job is done with it. Never throws: a folder that cannot be removed now is
  // left for the scratch sweep, and the job's result stands.
  const dropWorkDir = () => {
    if (outDir) return;
    removeJobDir(workDir, {
      log: (detail) =>
        console.log(
          JSON.stringify({
            ts: new Date().toISOString(),
            event: "scratch",
            renderId: render.id,
            detail,
          }),
        ),
    });
  };
  let beat;
  try {
    await say("claim", { detail: methodId ?? "" });
    beat = setInterval(() => {
      api({ action: "progress", workerId, renderId: render.id, line: "heartbeat" }).catch(() => {});
    }, 30000);
    if (typeof beat.unref === "function") beat.unref();
    // Lining a take up to the song is a measurement, not a render: no Blender, no review file, no upload.
    if (methodId === TAKE_SYNC_METHOD) {
      // nothing is rendered: the scratch folder made for this claim is not needed
      dropWorkDir();
      const body = await takeSync(claim, { say, spawnImpl, ffmpeg });
      clearInterval(beat);
      const done = await api({ action: "complete", workerId, renderId: render.id, ...body });
      const s = body.sync;
      await say("done", { progress: 1, detail: `offset ${Number(s.offsetSeconds).toFixed(4)} s, drift ${Number(s.driftPpm).toFixed(1)} ppm${s.confident ? "" : ", NOT confident"}${done?.stored === false ? `; not stored: ${done.note ?? ""}` : ""}` });
      return { id: render.id, ok: true };
    }
    // A take's matte is made from the take alone: SAM 3 for the first frame, MatAnyone2 for every frame, in the
    // matting venv. No Blender, no song. Its four files go up to the links the claim signed.
    if (methodId === TAKE_MATTE_METHOD) {
      try {
        const body = await takeMatte(claim, {
          say,
          spawnImpl,
          ffmpeg,
          ffprobe,
          workDir,
          uploadFile: uploadFile ? (url, file, contentType) => uploadFile(url, file, undefined, undefined, contentType) : (url, file, contentType) => uploadSigned(url, file, fetch, sha256File, contentType),
        });
        clearInterval(beat);
        const done = await api({ action: "complete", workerId, renderId: render.id, ...body });
        await say("done", { progress: 1, detail: typeof done?.words === "string" ? done.words.slice(0, 600) : "matte filed" });
        return { id: render.id, ok: true };
      } finally {
        // the decoded alpha frames and the matte are in this job's own folder, and go once they are uploaded
        dropWorkDir();
      }
    }
    // A clip retime is one ffmpeg command on one clip from AVT. No Blender, no song. Its four files go up to the links
    // the claim signed.
    if (methodId === CLIP_RETIME_METHOD) {
      try {
        const body = await clipRetime(claim, {
          say,
          spawnImpl,
          ffmpeg,
          ffprobe,
          workDir,
          uploadFile: uploadFile ? (url, file, contentType) => uploadFile(url, file, undefined, undefined, contentType) : (url, file, contentType) => uploadSigned(url, file, fetch, sha256File, contentType),
        });
        clearInterval(beat);
        const done = await api({ action: "complete", workerId, renderId: render.id, ...body });
        await say("done", { progress: 1, detail: typeof done?.words === "string" ? done.words.slice(0, 600) : "retime filed" });
        return { id: render.id, ok: true };
      } finally {
        dropWorkDir();
      }
    }
    // A headless render of uploaded files. Blender runs on this worker; the Mac CLI pulls the zip back.
    if (methodId === HEADLESS_RENDER_METHOD) {
      try {
        const body = await headlessRender(claim, {
          say,
          spawnImpl,
          blender: blenderBin,
          python,
          workDir,
          uploadFile: uploadFile ? (url, file, contentType) => uploadFile(url, file, undefined, undefined, contentType) : null,
        });
        clearInterval(beat);
        const done = await api({ action: "complete", workerId, renderId: render.id, ...body });
        await say("done", { progress: 1, detail: typeof done?.words === "string" ? done.words.slice(0, 600) : "headless render filed" });
        return { id: render.id, ok: true };
      } finally {
        dropWorkDir();
      }
    }
    // A front-view relief is measured from his takes: no Blender. Its one file is a report sheet, a JPEG, not a review clip.
    if (methodId === SUBJECT_3D_METHOD) {
      try {
        const body = await subject3d(claim, {
          say,
          spawnImpl,
          python,
          ffmpeg,
          workDir,
          uploadFile: uploadFile ? (url, file) => uploadFile(url, file, undefined, undefined, "image/jpeg") : null,
        });
        clearInterval(beat);
        await api({ action: "complete", workerId, renderId: render.id, ...body });
        const who = claim.subject?.name ? ` ${String(claim.subject.name).slice(0, 80)}` : "";
        const views = Array.isArray(body?.subject?.views) ? body.subject.views.length : 0;
        await say("done", { progress: 1, detail: `Front-view relief${who}: ${views} takes read, report sheet ${body?.subject?.sheet?.bytes ?? 0} bytes` });
        return { id: render.id, ok: true };
      } finally {
        // the takes stay in the input cache; everything this build wrote is in its own folder, and goes
        dropWorkDir();
      }
    }
    // A built set is modelled from the plan AVT hands over with the claim. One Blender run builds it, saves the
    // scene and renders the check frames; each orbit's frames become a silent clip the way every review file does.
    if (methodId === SET_BUILD_METHOD) {
      try {
        const body = await setBuild(claim, {
          say,
          spawnImpl,
          blender: blenderBin,
          ffmpeg,
          workDir,
          uploadFile: uploadFile ? (url, file, contentType) => uploadFile(url, file, undefined, undefined, contentType) : null,
          reviewArgv: silentReviewArgv,
          runCommand: spawnCommand,
        });
        clearInterval(beat);
        const done = await api({ action: "complete", workerId, renderId: render.id, ...body });
        const who = claim.set?.name ? ` ${String(claim.set.name).slice(0, 80)}` : "";
        await say("done", { progress: 1, detail: `built set${who}: ${typeof done?.words === "string" ? done.words.slice(0, 600) : "filed"}` });
        return { id: render.id, ok: true };
      } finally {
        // the scene, the frames and the clips are in this job's own folder, and go once they are uploaded
        dropWorkDir();
      }
    }
    // A shot guide is one shot's camera move and blocking, rendered from the plan of a built set that AVT hands over
    // with the claim. One Blender run renders its frames; the clip is silent, made the way every review file is, and
    // the song review copy is the crane job's own step, so every clip a person plays carries the song.
    if (methodId === SHOT_GUIDE_METHOD) {
      try {
        // fetched before the render: a signed link lasts two hours. A song that does not arrive is a reason, not a failure.
        const song = await songFor(claim, { workDir }).catch((e) => ({ ok: false, why: plainWhy(e) }));
        const body = await shotGuide(claim, {
          say,
          spawnImpl,
          blender: blenderBin,
          ffmpeg,
          ffprobe,
          workDir,
          exists,
          uploadFile: uploadFile ? (url, file, contentType) => uploadFile(url, file, undefined, undefined, contentType) : null,
          reviewArgv: silentReviewArgv,
          runCommand: spawnCommand,
          // the whole step has one deadline: a stuck upload or probe must not hold a finished, uploaded guide open
          songCopy: async ({ review, frames, fps }) => {
            const reviewSeconds = await probeReviewDuration(ffprobe, review, spawnImpl).catch(() => null);
            return withinDeadline(
              songCopyOf({ claim, song, review, workDir, frames, fps, reviewSeconds, ffmpeg, ffprobe, spawnImpl, uploadFile, say }).catch(() => null),
              songCopyDeadlineMs,
              async () => {
                await say("SONG_COPY", { detail: `not made: the copy was not ready in ${Math.round(songCopyDeadlineMs / 1000)} seconds, so the job finished without it` }).catch(() => {});
                return null;
              },
            );
          },
        });
        clearInterval(beat);
        const done = await api({ action: "complete", workerId, renderId: render.id, ...body });
        if (typeof done?.songCopyNote === "string") console.log(JSON.stringify({ ts: new Date().toISOString(), event: "song_copy", renderId: render.id, detail: done.songCopyNote.slice(0, 300) }));
        const who = claim.guide?.name ? ` ${String(claim.guide.name).slice(0, 80)}` : "";
        await say("done", { progress: 1, detail: `shot guide${who}: ${typeof done?.words === "string" ? done.words.slice(0, 600) : "filed"}` });
        return { id: render.id, ok: true };
      } finally {
        // the frames and the clip are in this job's own folder, and go once they are uploaded
        dropWorkDir();
      }
    }
    // A mask-in lays his real take, on its flat card, over a plate through a saved guide's camera. Blender renders
    // his card alone, the worker's Python lays it over the plate and prints the proof; the clip is silent, made the
    // way every review file is, and the song review copy is the crane job's own step.
    if (methodId === MASK_IN_METHOD) {
      try {
        // fetched before the render: a signed link lasts two hours. A song that does not arrive is a reason, not a failure.
        const song = await songFor(claim, { workDir }).catch((e) => ({ ok: false, why: plainWhy(e) }));
        const body = await maskIn(claim, {
          say,
          spawnImpl,
          blender: blenderBin,
          python,
          ffmpeg,
          ffprobe,
          workDir,
          exists,
          uploadFile: uploadFile ? (url, file, contentType) => uploadFile(url, file, undefined, undefined, contentType) : null,
          reviewArgv: silentReviewArgv,
          runCommand: spawnCommand,
          // the whole step has one deadline: a stuck upload or probe must not hold a finished, uploaded mask-in open
          songCopy: async ({ review, frames, fps }) => {
            const reviewSeconds = await probeReviewDuration(ffprobe, review, spawnImpl).catch(() => null);
            return withinDeadline(
              songCopyOf({ claim, song, review, workDir, frames, fps, reviewSeconds, ffmpeg, ffprobe, spawnImpl, uploadFile, say }).catch(() => null),
              songCopyDeadlineMs,
              async () => {
                await say("SONG_COPY", { detail: `not made: the copy was not ready in ${Math.round(songCopyDeadlineMs / 1000)} seconds, so the job finished without it` }).catch(() => {});
                return null;
              },
            );
          },
        });
        clearInterval(beat);
        const done = await api({ action: "complete", workerId, renderId: render.id, ...body });
        if (typeof done?.songCopyNote === "string") console.log(JSON.stringify({ ts: new Date().toISOString(), event: "song_copy", renderId: render.id, detail: done.songCopyNote.slice(0, 300) }));
        const who = claim.guide?.name ? ` on ${String(claim.guide.name).slice(0, 80)}` : "";
        await say("done", { progress: 1, detail: `mask-in${who}: ${typeof done?.words === "string" ? done.words.slice(0, 600) : "filed"}` });
        return { id: render.id, ok: true };
      } finally {
        // every decoded frame of his take and of the plate is in this job's own folder, and goes once the files are uploaded
        dropWorkDir();
      }
    }
    let settings = { ...(render.settings?.inputs ?? {}) };
    const lockOn = settings.subject_lock === true;
    const pointSupplied = hasAimPoint(settings);
    if ((settings.subject_auto === true || lockOn) && !pointSupplied) {
      const lock = settings.lock && typeof settings.lock === "object" ? settings.lock : {};
      const point = await measureSubject(python, root, settings.fg_dir, spawnImpl, { from: lock.from, to: lock.to });
      if (point?.row != null && point?.source === "face") {
        settings = { ...settings, subject_row: point.row, subject_col: point.col };
        await say("subject", { detail: `face row ${point.row} col ${point.col} ${point.detector || ""} ${point.frames || 0} frames`.trim() });
      } else if (lockOn) {
        throw new Error(`The aim lock is on and no face point was measured or supplied. ${point?.error || "no face on the card"}`);
      } else {
        await say("subject", { detail: point?.error || "no face on the card" });
      }
    }
    const subject3dFile = subject3dFileFor(claim, settings, workDir);
    const plan = planCommands(methodId, {
      root,
      blender: blenderBin,
      python,
      outDir: workDir,
      exists,
      settings,
      subject3dFile,
    });
    if (!plan.ok) throw new Error(plan.error);
    for (const note of plan.notes ?? []) await say("mirror", { detail: note });
    for (const dir of Object.values(plan.passDirs ?? {})) mkdirSync(dir, { recursive: true });
    // A crane job's song, for the review copy made at the end. It is fetched now, before the render: a signed link
    // lasts two hours and a full render can outlast it. A song that does not arrive is a reason, not a failure.
    const song = methodId === SONG_COPY_METHOD ? await songFor(claim, { workDir }).catch((e) => ({ ok: false, why: plainWhy(e) })) : null;
    const total = plan.commands.length || 1;
    let blenderErr = "";
    for (let i = 0; i < plan.commands.length; i += 1) {
      const argv = plan.commands[i];
      const only = onlyFrameOf(argv);
      await say("progress", { progress: i / total, detail: only ? `frame ${only}` : `pass ${i + 1}/${total}` });
      const ran = await spawnCommand(argv, { spawnImpl, cwd: plan.cwd });
      if (ran?.stderr) blenderErr = ran.stderr;
      // the relief step says what it measured on this shot's frames: his height, and how far his depth reaches
      if (argv[2] === reliefScriptPath()) await say("subject3d", { detail: tailLines(ran?.stdout ?? "", 1).slice(0, 400) });
      for (const line of softEdgeLines(ran?.stdout)) await say("soft_edge", { detail: line.slice(0, 300) });
      for (const line of finishLines(ran?.stdout)) await say("finish", { detail: line.replaceAll(workDir, "").slice(0, 300) });
      for (const line of lockViewLines(ran?.stdout)) {
        if (line.startsWith("LOCK_FAIL")) throw new Error(line);
        await say("lock", { detail: line });
      }
      settleOnlyFrame(argv);
    }
    const hold = plan.frameStep > 1 ? plan.frameStep : 1;
    const fps = 24;
    if (plan.sampled?.length) {
      for (const dir of Object.values(plan.passDirs ?? {})) dropUnlistedFrames(dir, plan.sampled);
    }
    if (hold > 1) {
      for (const dir of Object.values(plan.passDirs ?? {})) packSparseFrames(dir);
    }
    const fgDir = plan.passDirs?.fg;
    const envDir = plan.passDirs?.env;
    const review = join(workDir, "review.mp4");
    let reviewArgv;
    if (plan.finishFile) {
      // The finished file is the review: its pictures are copied as they are, never encoded again, and it has no sound.
      if (!exists(plan.finishFile)) throw new Error(`Failed. The finish ran and wrote no file.\n${tailLines(blenderErr, 30)}`.trim());
      reviewArgv = silentReviewArgv(ffmpeg, { kind: "mp4", file: plan.finishFile }, review, { fps, hold });
    } else if (plan.composite && fgDir && envDir && dirHasFrames(fgDir) && dirHasFrames(envDir)) {
      reviewArgv = overlayReviewArgv(ffmpeg, envDir, fgDir, review, { fps, hold });
    } else {
      // When the plan names a review folder (crane: <scratch>/env), only that folder is the review.
      // Falling back to the scratch root would walk into <scratch>/depth and could pick the depth pass.
      const source = plan.reviewDir ? findFrames(plan.reviewDir) : findFrames(workDir);
      if (!source) throw new Error(`Failed. The script finished and wrote nothing in ${workDir}.\n${tailLines(blenderErr, 30)}`.trim());
      reviewArgv = silentReviewArgv(ffmpeg, source, review, { fps, hold });
    }
    if (!uploadFile) throw new Error("the script finished but this worker has no upload step");
    if (!claim.upload?.signedUrl) throw new Error("the claim did not include an upload URL");
    if (!reviewArgv.includes("-an")) throw new Error("the review encode must be silent");
    await spawnCommand(reviewArgv, { spawnImpl, cwd: workDir });
    const durationSeconds = await probeReviewDuration(ffprobe, review, spawnImpl);
    const uploaded = await uploadFile(claim.upload.signedUrl, review);
    // The silent review is made and uploaded. The song copy is a second file; review.mp4 is only read from here on.
    // The whole step has one deadline: a stuck upload or probe must not hold a finished, uploaded render open.
    const songCopy = song
      ? await withinDeadline(
          songCopyOf({ claim, song, review, workDir, frames: plan.frames, fps, reviewSeconds: durationSeconds, ffmpeg, ffprobe, spawnImpl, uploadFile, say }).catch(() => null),
          songCopyDeadlineMs,
          async () => {
            await say("SONG_COPY", { detail: `not made: the copy was not ready in ${Math.round(songCopyDeadlineMs / 1000)} seconds, so the job finished without it` }).catch(() => {});
            return null;
          },
        )
      : null;
    clearInterval(beat);
    const done = await api({
      action: "complete",
      workerId,
      renderId: render.id,
      durationSeconds,
      bytes: uploaded.bytes ?? 0,
      sha256: uploaded.sha256,
      ...(songCopy ? { songCopy } : {}),
      probe: {
        method_id: methodId,
        cost_usd: 0,
        review_draft: true,
        silent: true,
        ...(plan.finishFile ? { finished: true, finish: plan.finish } : {}),
        commands: plan.commands.map((a) => a.join(" ")),
      },
    });
    // AVT writes this line on the job itself when the copy was uploaded and could not be filed
    if (typeof done?.songCopyNote === "string") console.log(JSON.stringify({ ts: new Date().toISOString(), event: "song_copy", renderId: render.id, detail: done.songCopyNote.slice(0, 300) }));
    await say("done", { progress: 1, detail: render.id });
    // The passes, the frames and both review files are uploaded and the job is complete: its folder goes. A song copy
    // that missed its deadline may still be running on this folder; it was already given up, so losing its files is
    // only that late copy failing, and the job has completed without it.
    dropWorkDir();
    return { id: render.id, ok: true };
  } catch (error) {
    if (beat) clearInterval(beat);
    const message = error instanceof Error ? error.message : String(error);
    const failed = message.startsWith("Failed") ? message : `Failed. ${message}`;
    console.log(JSON.stringify({ ts: new Date().toISOString(), event: "fail", renderId: render.id, detail: failed }));
    // A failed crane job keeps its folder so its frames can be looked at. It is stamped now, so the scratch sweep
    // removes it AVT_SCRATCH_KEEP_HOURS after the failure. The other job kinds have already removed theirs in their
    // own finally.
    if (!outDir && existsSync(workDir) && markKept(workDir))
      console.log(
        JSON.stringify({
          ts: new Date().toISOString(),
          event: "kept",
          renderId: render.id,
          detail: `job folder kept for ${sweepLimits().keepHours} h: ${workDir}`,
        }),
      );
    // The API may already have failed the row with its own reason (a refused result), and then it refuses this
    // call too. That must not stop the worker: the reason is on the row and in this log.
    try {
      await api({ action: "fail", workerId, renderId: render.id, error: failed });
    } catch (reportError) {
      console.log(JSON.stringify({ ts: new Date().toISOString(), event: "fail_not_recorded", renderId: render.id, detail: reportError instanceof Error ? reportError.message : String(reportError) }));
    }
    return { id: render.id, ok: false };
  }
}

async function main() {
  const secret = process.env.AVT_WORKER_SECRET ?? "";
  const url = process.env.AVT_WORKER_API ?? "";
  if (!secret || !url) {
    console.error("AVT_WORKER_SECRET and AVT_WORKER_API are required");
    process.exit(2);
  }
  const api = async (body) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-worker-secret": secret },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(`api ${body.action} ${res.status} ${data.error ?? ""}`.trim());
    return data;
  };
  // The id AVT matches a pinned job against. Set AVT_WORKER_ID on each host (gcp-l4-blender, mac-studio-blender).
  const workerId = process.env.AVT_WORKER_ID || `blender-${hostname()}`;
  const once = process.argv.includes("--once");
  // Between jobs nothing is in flight, so the sweep can hold every job folder to its age alone.
  const sweep = () => {
    const swept = sweepScratch({ cacheDir: inputCacheDir(), sizeOfDir: dirBytes });
    if (swept.jobs.length || swept.cache.length || swept.errors) {
      console.log(
        JSON.stringify({
          ts: new Date().toISOString(),
          event: "scratch_sweep",
          jobs: swept.jobs.length,
          cacheFiles: swept.cache.length,
          freedGB: Number((swept.freedBytes / 1024 ** 3).toFixed(2)),
          cacheGB:
            swept.cacheBytesAfter == null
              ? null
              : Number((swept.cacheBytesAfter / 1024 ** 3).toFixed(2)),
          errors: swept.errors,
        }),
      );
    }
  };
  sweep();
  do {
    const result = await pollOnce({ api, workerId, uploadFile: uploadSigned });
    if (result?.id) sweep();
    const idle = !result?.id;
    console.log(JSON.stringify({ ts: new Date().toISOString(), event: idle ? "idle" : result.ok ? "done" : "fail", renderId: result?.id ?? null }));
    if (once) break;
    await new Promise((r) => setTimeout(r, Math.max(2, Number(process.env.AVT_POLL_SECONDS) || 15) * 1000));
  } while (true);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
