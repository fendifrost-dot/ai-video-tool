// Build a set as real geometry (method "set-build", SQL queue_set_build). $0. Blender, headless; no generation.
//
// A built set is a film set modelled as real geometry from a plan stored in AVT: every wall, post, flag and
// mountain is an object, so a camera can stand anywhere. The claim hands the plan (read by AVT from the set's own
// row) and one signed upload link per file this job makes. This module checks the plan again, writes it to this
// job's folder, runs the one allowlisted command (allowlist.mjs setBuildCommand: Blender on set_build.py), turns
// each orbit's frames into a silent check clip, and uploads the scene, the report, the stills and the clips. The
// job row cannot add an argument, a path or a size. What comes back for `complete` is the report and each file's
// hash and size; AVT checks the counts against the plan and decides whether the set is complete.
//
// TEXTURE FILES. A pbr material names picture files by their path in AVT's Storage. AVT signs a read link for
// each, and only for files in this job's own user's folder for this job's own project (edit-render-worker-api).
// This module downloads each into this job's folder (at most LIMITS.textures files of LIMITS.textureBytes each,
// JPEG or PNG by their first bytes) and hands the build a record of path to local file. A link is never written
// to a log, a progress line or an error. A file that does not arrive stops the job and is named: the build draws
// no flat colour in its place. What a hostile or careless file could cost is bounded before Blender starts: a
// redirect is refused, a picture's size in pixels is read from its header and held to LIMITS.textureSide, all the
// files of one build have TEXTURES_TIMEOUT_MS together, and together they may not pass LIMITS.textureBytesTotal
// (they are packed into set.blend, which AVT takes up to BLEND_MAX_BYTES) or LIMITS.texturePixelsTotal. A file used
// as colour and as data counts twice in both: Blender holds it as two pictures and packs its bytes with each.
// Each file's size and sha256 are kept and checked against the report set_build.py writes, which is what AVT keeps.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { setBuildCommand } from "./allowlist.mjs";
import { LIMITS, imageAssetIds, texturePaths, textureUses, validatePlan } from "./setPlan.mjs";
import { buildEnv, lastReason, readBuildResult, readProgressLine, uploadUrlOk } from "./subject3d.mjs";
import { repoRoot, signedUrlOk, storageHostOf } from "./takeSync.mjs";

export const SET_BUILD_METHOD = "set-build";
/** Said in `can` with every claim: AVT hands a set build only to a worker whose code has this file. */
export const SET_BUILD_CAN = "set_build";
/** Said in `can` too: this worker downloads a plan's texture files. AVT hands a textured plan to no other. */
export const SET_TEXTURES_CAN = "set_textures";
/** Said in `can` too: this worker downloads a plan's image assets. AVT hands such a plan to no other. */
export const SET_IMAGES_CAN = "set_images";
export const SET_BUILD_TIMEOUT_MS = 90 * 60 * 1000;
export const TEXTURE_MAX_BYTES = LIMITS.textureBytes;
export const TEXTURE_TIMEOUT_MS = 10 * 60 * 1000;
/** Every texture file of one build together: a build that cannot fetch its pictures in this long stops. */
export const TEXTURES_TIMEOUT_MS = 20 * 60 * 1000;
/** The most AVT takes as a scene file (_shared/builtSet.ts BLEND_MAX_BYTES, and the output bucket's own limit). */
export const BLEND_MAX_BYTES = 1024 * 1024 * 1024;
export const ORBIT_FPS = 24;
export const REPORT_MAX_BYTES = 4 * 1024 * 1024;
const PROGRESS_EVERY_MS = 2000;
const REASON_MAX_CHARS = 500;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);

const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const plain = (text, max) => String(text ?? "").replace(/\p{Cc}+/gu, " ").trim().slice(0, max);

/**
 * What a claim hands a set build, checked: the plan passes its check, and there is a signed place in this
 * project's Storage for the scene, the report, every view's still and every orbit's clip, by name and in the
 * plan's order. Pure. Returns { ok, plan, preview, name, uploads } or { ok: false, error }.
 */
export function setBuildInputs(claim, storageHost = null) {
  const set = claim?.set;
  if (!isRecord(set) || !isRecord(set.plan)) return { ok: false, error: "the claim handed no plan for this set. Build it again from Setup." };
  const checked = validatePlan(set.plan);
  if (!checked.ok) return { ok: false, error: `the plan does not pass its check: ${checked.errors.slice(0, 3).join("; ")}. Change the plan on Setup, save it and build again.` };
  const ups = claim?.uploads;
  const link = (up) => (isRecord(up) && uploadUrlOk(up.signedUrl, storageHost) ? up.signedUrl : null);
  const blend = link(ups?.blend);
  const report = link(ups?.report);
  if (!blend || !report) return { ok: false, error: "the claim did not sign a place in this project's Storage for the scene file and the report. Build it again from Setup." };
  const named = (wanted, given, what) => {
    const out = [];
    const list = Array.isArray(given) ? given : [];
    if (list.length !== wanted.length) return null;
    for (let i = 0; i < wanted.length; i++) {
      const url = link(list[i]);
      if (!url || list[i].name !== wanted[i].name) return null;
      out.push({ name: wanted[i].name, signedUrl: url, ...(what === "orbit" ? { frames: wanted[i].frames } : {}) });
    }
    return out;
  };
  const views = named(set.plan.views ?? [], ups?.views, "view");
  const orbits = named(set.plan.orbits ?? [], ups?.orbits, "orbit");
  if (!views || !orbits) return { ok: false, error: "the claim did not sign a place in this project's Storage for every view's still and every orbit's clip. Build it again from Setup." };
  // every texture file the plan names, and no other: what the claim signed beyond the plan is not fetched
  const signed = new Map((Array.isArray(claim?.textures) ? claim.textures : []).filter(isRecord).map((t) => [t.path, t.signedUrl]));
  const textures = [];
  for (const path of texturePaths(set.plan)) {
    const url = signed.get(path);
    if (!signedUrlOk(url, storageHost)) return { ok: false, error: `the claim did not sign texture file ${path} for this build. Check the file is in the project's folder in AVT, then build again from Setup.` };
    textures.push({ path, signedUrl: url });
  }
  const signedImages = new Map((Array.isArray(claim?.images) ? claim.images : []).filter(isRecord).map((t) => [String(t.assetId ?? "").toLowerCase(), t]));
  const images = [];
  for (const id of imageAssetIds(set.plan)) {
    const row = signedImages.get(id);
    const url = row && signedUrlOk(row.signedUrl, storageHost) ? row.signedUrl : null;
    if (!url) return { ok: false, error: `the claim did not sign image asset ${id} for this build. Check the picture is this account's, then build again from Setup.` };
    images.push({ path: `asset:${id}`, signedUrl: url, assetId: id });
  }
  return { ok: true, plan: set.plan, preview: set.preview !== false, name: plain(set.name, 80), counts: checked.counts, uploads: { blend, report, views, orbits }, textures, images };
}

const megabytes = (bytes) => `${Math.round(bytes / (1024 * 1024))} MB`;
const span = (ms) => (ms >= 60000 ? `${Math.round(ms / 60000)} minutes` : `${Math.max(1, Math.round(ms / 1000))} seconds`);

/**
 * What a picture file's own header says it is: its kind, its size in pixels and its bits a channel, read from the
 * PNG's first chunk (IHDR) or the JPEG's frame header (SOF). null when the bytes are neither. A size of 0 means
 * the header could not be read. Pure: it decodes nothing, so a small file that declares a huge picture costs
 * nothing to refuse.
 *
 * A JPEG is walked strictly. Before its frame header only a table, an application block or a comment may stand,
 * each a marker (FF and a code) with its length. Anything else there is unreadable: FF 00, a reserved code, a
 * restart, a second start, a byte that is not FF where a marker belongs, a length that runs past the file. Those
 * are the places where two readers part: a reader that steps by lengths and one that hunts for the next marker
 * (Blender's) find different frame headers behind an FF 00, so a file could say 16 by 16 here and open as
 * 17000 by 64 there.
 */
export function pictureSize(data) {
  if (data.length >= 8 && data.subarray(0, 8).equals(PNG)) {
    const unread = { kind: "png", width: 0, height: 0, depth: 0 };
    if (data.length < 29 || data.readUInt32BE(8) !== 13 || data.toString("latin1", 12, 16) !== "IHDR") return unread;
    const depth = data[24];
    if (![1, 2, 4, 8, 16].includes(depth)) return unread;
    return { kind: "png", width: data.readUInt32BE(16), height: data.readUInt32BE(20), depth };
  }
  if (data.length >= 3 && data.subarray(0, 3).equals(JPEG)) {
    let at = 2;
    while (at + 4 <= data.length && data[at] === 0xff) {
      const code = data[at + 1];
      if (code === 0xff) {
        at += 1; // a fill byte before a marker
        continue;
      }
      // a frame header: C0 to CF, but for the three of that range that are not (C4 and CC tables, C8 reserved)
      const frame = code >= 0xc0 && code <= 0xcf && code !== 0xc4 && code !== 0xc8 && code !== 0xcc;
      // what may stand before it: Huffman and arithmetic tables, quantisation tables, a restart interval, an
      // application block, a comment
      const before = code === 0xc4 || code === 0xcc || code === 0xdb || code === 0xdd || (code >= 0xe0 && code <= 0xef) || code === 0xfe;
      if (!frame && !before) break;
      const length = data.readUInt16BE(at + 2);
      if (length < 2 || at + 2 + length > data.length) break;
      if (frame) {
        if (length < 8) break;
        return { kind: "jpg", width: data.readUInt16BE(at + 7), height: data.readUInt16BE(at + 5), depth: data[at + 4] };
      }
      at += 2 + length;
    }
    return { kind: "jpg", width: 0, height: 0, depth: 0 };
  }
  return null;
}

/**
 * How many times a picture's pixels count toward what one build holds in memory: 4 when its header says more
 * than 8 bits a channel. Blender opens such a picture as floats, 16 bytes a pixel where an 8-bit one takes 4.
 */
export const pixelWeight = (depth) => (depth > 8 ? 4 : 1);

/**
 * Download one texture file into `dir`. Returns { file, bytes, sha256, width, height, weight } (weight: how many
 * times its pixels count, pixelWeight). The link is fetched as it
 * was signed (a redirect is refused: only the signed address was checked) and is never logged, and the file is
 * named by this function (tex_<n> and the kind its first bytes say it is), never by the plan. It stops reading at
 * `maxBytes`, and refuses a picture whose header declares a side longer than `maxSide` before anything decodes
 * it. `deadlineAt` (a Date.now() time) is the end of the time all of one build's texture files have together
 * (`allMs`, for the sentence). Throws with a plain sentence that names the texture's Storage path and never its
 * link.
 */
export async function fetchTexture(
  texture,
  dir,
  index,
  { fetchImpl = fetch, maxBytes = TEXTURE_MAX_BYTES, maxSide = LIMITS.textureSide, timeoutMs = TEXTURE_TIMEOUT_MS, deadlineAt = null, allMs = TEXTURES_TIMEOUT_MS } = {},
) {
  const fail = (why) => new Error(`texture file ${texture.path} ${why}`);
  const size = megabytes(maxBytes);
  const late = () => fail(`was not downloaded: this build's texture files took longer than ${span(allMs)} together, and the build was stopped. Build the set again from Setup; if it stops again, use smaller pictures or fewer of them.`);
  const left = deadlineAt === null ? Infinity : deadlineAt - Date.now();
  if (left <= 0) throw late();
  const stop = new AbortController();
  let ranOut = null;
  const timer = setTimeout(
    () => {
      ranOut = left < timeoutMs ? late() : fail(`took longer than ${span(timeoutMs)} to download and was stopped. Build the set again from Setup; if it stops again, use a smaller picture.`);
      stop.abort();
    },
    Math.min(timeoutMs, left),
  );
  if (typeof timer.unref === "function") timer.unref();
  const chunks = [];
  let bytes = 0;
  try {
    let res;
    try {
      res = await fetchImpl(texture.signedUrl, { signal: stop.signal, redirect: "error" });
    } catch {
      if (ranOut) throw ranOut;
      // the error's own words can carry the link: they are not repeated
      throw fail("could not be downloaded: the call to AVT's Storage did not go through. Build the set again from Setup.");
    }
    if (!res.ok) throw fail(`could not be downloaded (Storage answered ${res.status}). Check the file is in the project's folder in AVT, then build again from Setup.`);
    const declared = Number(res.headers?.get?.("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes) throw fail(`is larger than ${size}, the most a texture file may be. Use a smaller picture (4K is enough for a set).`);
    try {
      for await (const chunk of res.body ?? []) {
        bytes += chunk.length;
        if (bytes > maxBytes) {
          stop.abort();
          throw fail(`is larger than ${size}, the most a texture file may be. Use a smaller picture (4K is enough for a set).`);
        }
        chunks.push(Buffer.from(chunk));
      }
    } catch (e) {
      if (ranOut) throw ranOut;
      if (e instanceof Error && e.message.startsWith("texture file ")) throw e;
      throw fail("stopped arriving part way through its download. Build the set again from Setup.");
    }
  } finally {
    clearTimeout(timer);
  }
  const data = Buffer.concat(chunks);
  const picture = pictureSize(data);
  if (!picture) throw fail("is not a JPEG or a PNG picture. Put a JPEG or PNG at that path, then build again from Setup.");
  const { kind, width, height, depth } = picture;
  if (width < 1 || height < 1) throw fail(`is a ${kind === "png" ? "PNG" : "JPEG"} whose size in pixels could not be read from its header. Save it again as a plain JPEG or PNG, then build again from Setup.`);
  if (width > maxSide || height > maxSide) throw fail(`is ${width} by ${height} pixels; ${maxSide} is the longest side a texture file may have. Use a smaller picture (4K is enough for a set).`);
  const file = join(dir, `tex_${String(index).padStart(3, "0")}.${kind}`);
  writeFileSync(file, data);
  return { file, bytes, sha256: createHash("sha256").update(data).digest("hex"), width, height, weight: pixelWeight(depth) };
}

/**
 * One Blender run, its progress lines read as they come. `late` and `noStart` are the sentences for a run that
 * did not finish in time and for a Blender that could not start: a set build's own by default, and a shot guide
 * (shotGuideJob.mjs) passes its own.
 */
export function runBlender(argv, { spawnImpl = spawn, env, onProgress = () => {}, timeoutMs = SET_BUILD_TIMEOUT_MS, late = null, noStart = null } = {}) {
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
      reject(new Error(late ?? `the set build did not finish in ${Math.round(timeoutMs / 60000)} minutes and was stopped. Build it again from Setup; if it stops again, give the orbit fewer frames.`));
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
      reject(new Error(`Blender could not start (${e instanceof Error ? e.message : String(e)}). ${noStart ?? "Check AVT_BLENDER on the Studio worker, then build again."}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (rest) takeLine(rest);
      resolveRun({ code, stdout: kept, stderr });
    });
  });
}

/** The script's own reason. Blender writes its own lines after the script's: the script's sentence is looked for first. */
export function buildReason(stderr) {
  const lines = String(stderr ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const own = lines.reverse().find((l) => l.startsWith("The set was not built:"));
  return own ? plain(own, REASON_MAX_CHARS) : lastReason(stderr);
}

/** A file this job should have written: there, and inside this job's own folder once every link is followed. */
export function written(workDir, name, outside = "the build wrote a file outside its own folder. Nothing was saved. Build it again from Setup.") {
  const file = resolve(workDir, name);
  if (!existsSync(file)) return null;
  const root = realpathSync(workDir);
  const real = realpathSync(file);
  if (!real.startsWith(`${root}${sep}`)) throw new Error(outside);
  return real;
}

/** The report the script wrote, read and held to a sane size. Throws with a plain sentence. */
export function readSetReport(file, { read = readFileSync, stat = statSync } = {}) {
  if (stat(file).size > REPORT_MAX_BYTES) throw new Error("the build wrote a report far larger than a set's report is. Nothing was saved. Build it again from Setup.");
  let report;
  try {
    report = JSON.parse(read(file, "utf8"));
  } catch {
    throw new Error("the build wrote a report that could not be read. Nothing was saved. Build it again from Setup.");
  }
  if (!isRecord(report) || report.rendered !== true || !Array.isArray(report.views) || !Array.isArray(report.orbits)) {
    throw new Error("the build wrote a report with no rendered frames in it. Nothing was saved. Build it again from Setup.");
  }
  return report;
}

/**
 * The whole job after the claim. `say` writes a progress line. Returns the body for the API's `complete`.
 * Throws with a plain sentence when the plan does not pass, Blender stops, or a file is missing.
 *
 * `uploadFile(signedUrl, file, contentType)` puts one file where the claim signed and answers { sha256, bytes }.
 * `reviewArgv` and `runCommand` are the worker's own silent review encode and its command runner (worker.mjs
 * silentReviewArgv and spawnCommand): an orbit's clip is made the way every other review file is.
 * `workDir` is this job's own scratch folder: the caller removes it afterwards.
 */
export async function runSetBuild(
  claim,
  {
    say = async () => {},
    blender,
    ffmpeg = process.env.AVT_FFMPEG || "ffmpeg",
    workDir,
    spawnImpl = spawn,
    fetchImpl = fetch,
    storageHost = storageHostOf(),
    uploadFile = null,
    reviewArgv = null,
    runCommand = null,
    env = process.env,
    buildTimeoutMs = SET_BUILD_TIMEOUT_MS,
    texturesTimeoutMs = TEXTURES_TIMEOUT_MS,
    textureBytesTotal = LIMITS.textureBytesTotal,
    texturePixelsTotal = LIMITS.texturePixelsTotal,
    blendMaxBytes = BLEND_MAX_BYTES,
    progressEveryMs = PROGRESS_EVERY_MS,
    now = Date.now,
  } = {},
) {
  if (!workDir) throw new Error("the worker gave this build no folder to work in. Restart the Studio worker, then build again.");
  if (typeof blender !== "string" || !blender) throw new Error("the worker does not know where Blender is. Set AVT_BLENDER on the Studio worker, then build again.");
  // all of these are needed at the very end: find out now, not after a long build
  if (!uploadFile) throw new Error("this worker has no upload step for a set's files. Update the Studio worker, then build again.");
  if (!reviewArgv || !runCommand) throw new Error("this worker has no step that makes an orbit's clip. Update the Studio worker, then build again.");
  const handed = setBuildInputs(claim, storageHost);
  if (!handed.ok) throw new Error(handed.error);

  mkdirSync(workDir, { recursive: true });
  const root = realpathSync(workDir);
  const tmp = join(root, "tmp");
  mkdirSync(tmp, { recursive: true });
  const planFile = join(root, "plan.json");
  writeFileSync(planFile, `${JSON.stringify(handed.plan)}\n`);

  // the texture files first: a file that is missing stops the job here, before a long build
  let texturesFile = null;
  const fetched = [];
  const downloads = [...handed.textures, ...(handed.images ?? [])];
  if (downloads.length > 0) {
    await say("progress", { detail: `fetching ${downloads.length} texture ${downloads.length === 1 ? "file" : "files"}`, progress: 0.01 });
    const dir = join(root, "textures");
    mkdirSync(dir, { recursive: true });
    const local = {};
    // one clock for all of them: each file also has its own, and 64 slow files must not add up to hours
    const deadlineAt = Date.now() + texturesTimeoutMs;
    let bytesAll = 0;
    let pixelsAll = 0;
    // a file used as colour and as data is two pictures in Blender, each packed with the file: it counts twice
    const packs = new Map(textureUses(handed.plan).map((use) => [use.path, use.packs]));
    for (let i = 0; i < downloads.length; i++) {
      const texture = downloads[i];
      const got = await fetchTexture(texture, dir, i + 1, { fetchImpl, deadlineAt, allMs: texturesTimeoutMs });
      const times = packs.get(texture.path) ?? 1;
      bytesAll += got.bytes * times;
      pixelsAll += got.width * got.height * got.weight * times;
      fetched.push({ path: texture.path, bytes: got.bytes, sha256: got.sha256 });
      // the pictures are packed into set.blend, and AVT takes a scene file up to BLEND_MAX_BYTES: stop now, not after the build
      if (bytesAll > textureBytesTotal) {
        throw new Error(`texture file ${texture.path} takes this build's texture files past ${megabytes(textureBytesTotal)} together, the most one build reads (they are packed into the scene file, and AVT takes a scene file up to ${megabytes(BLEND_MAX_BYTES)}). Use smaller pictures (4K JPEGs are enough for a set), or texture fewer materials, then build again from Setup.`);
      }
      if (pixelsAll > texturePixelsTotal) {
        throw new Error(`texture file ${texture.path} takes this build's pictures past ${Math.round(texturePixelsTotal / 1e6)} million pixels together, the most one build holds in memory (64 pictures of 4096 by 4096; a file used as colour and as data counts twice, a picture of 16 bits a channel four times). Use smaller pictures, or texture fewer materials, then build again from Setup.`);
      }
      local[texture.path] = got.file;
    }
    texturesFile = join(root, "textures.json");
    writeFileSync(texturesFile, `${JSON.stringify(local)}\n`);
  }

  const size = handed.preview ? "preview size" : "full size";
  const pictures = handed.textures.length > 0 ? `, ${handed.textures.length} texture ${handed.textures.length === 1 ? "file" : "files"}` : "";
  await say("progress", { detail: `building ${handed.name || "the set"}: ${handed.counts.instances} objects, ${handed.counts.views} views, ${handed.counts.orbitFrames} orbit frames${pictures}, ${size}`, progress: 0.02 });
  // The script's own 0..1 is the middle of the job: the clips and the uploads come after it.
  const sent = [];
  let lastSent = -Infinity;
  const onProgress = ({ progress, words }) => {
    const at = now();
    if (at - lastSent < progressEveryMs) return;
    lastSent = at;
    sent.push(Promise.resolve(say("progress", { detail: words || "building", progress: 0.02 + 0.8 * progress })).catch(() => {}));
  };
  const argv = setBuildCommand({ blender, planFile, outDir: root, preview: handed.preview, texturesFile });
  const ran = await runBlender(argv, { spawnImpl, env: buildEnv(env, { ffmpeg, tmp }), onProgress, timeoutMs: buildTimeoutMs });
  // a progress line still on its way must land before `complete`, or it would set the finished job back
  await Promise.all(sent);

  const result = readBuildResult(ran.stdout);
  if (ran.code !== 0 || result?.ok !== true) {
    const why = buildReason(ran.stderr);
    throw new Error(why || `the set build stopped${ran.code ? ` (exit ${ran.code})` : ""} and gave no reason. Build it again from Setup; if it stops again, read the worker's log on the Studio.`);
  }
  const blendFile = written(root, "set.blend");
  const reportFile = written(root, "report.json");
  if (!blendFile) throw new Error("the build finished and wrote no scene file. Nothing was saved. Build it again from Setup.");
  // AVT refuses a larger scene file, and so does the bucket: say so here, by its size, before anything is sent
  const blendBytes = statSync(blendFile).size;
  if (blendBytes > blendMaxBytes) {
    throw new Error(`the scene file came to ${Math.ceil(blendBytes / (1024 * 1024))} MB with its texture files packed in; AVT takes a scene file up to ${megabytes(blendMaxBytes)}. Nothing was saved. Use smaller texture files (4K JPEGs are enough for a set) or texture fewer materials, then build again from Setup.`);
  }
  if (!reportFile) throw new Error("the build finished and wrote no report. Nothing was saved. Build it again from Setup.");
  const report = readSetReport(reportFile);
  // The report names each texture file with the size and sha256 the build read. They must be the files this job
  // downloaded: the report is what is kept, and it is how a file written over later is told from this one.
  const read = new Map((Array.isArray(report.textures) ? report.textures : []).filter(isRecord).map((row) => [row.path, row]));
  for (const file of fetched) {
    const row = read.get(file.path);
    if (!row || row.sha256 !== file.sha256 || row.bytes !== file.bytes) {
      throw new Error(`the build's report does not give texture file ${file.path} as it was downloaded (its size and sha256). Nothing was saved. Update the worker on the Studio (pull and restart), then build again from Setup.`);
    }
  }

  const stills = [];
  for (const view of handed.uploads.views) {
    const file = written(root, `view_${view.name}.png`);
    if (!file) throw new Error(`the build finished and wrote no still for view ${view.name}. Nothing was saved. Build it again from Setup.`);
    if (!readFileSync(file).subarray(0, 8).equals(PNG)) throw new Error(`the still for view ${view.name} is not a PNG picture. Nothing was saved. Build it again from Setup.`);
    stills.push({ ...view, file });
  }
  const clips = [];
  for (let i = 0; i < handed.uploads.orbits.length; i++) {
    const orbit = handed.uploads.orbits[i];
    const dir = written(root, `orbit_${orbit.name}`);
    const frames = dir ? readdirSync(dir).filter((n) => /^f_\d{4}\.png$/.test(n)).length : 0;
    if (!dir || frames !== orbit.frames) throw new Error(`the build wrote ${frames} of orbit ${orbit.name}'s ${orbit.frames} frames. Nothing was saved. Build it again from Setup.`);
    await say("progress", { detail: `making the clip of orbit ${orbit.name}`, progress: 0.83 + (0.05 * i) / handed.uploads.orbits.length });
    const clip = join(root, `orbit_${orbit.name}.mp4`);
    try {
      await runCommand(reviewArgv(ffmpeg, { kind: "png", dir, pattern: "f_%04d.png", start: 1 }, clip, { fps: ORBIT_FPS }), { spawnImpl });
    } catch (e) {
      throw new Error(`the clip of orbit ${orbit.name} could not be made (${plain(e instanceof Error ? e.message : String(e), 200)}). Nothing was saved. Check AVT_FFMPEG on the Studio worker, then build again.`);
    }
    if (!written(root, `orbit_${orbit.name}.mp4`)) throw new Error(`the clip of orbit ${orbit.name} was not written. Nothing was saved. Build it again from Setup.`);
    clips.push({ ...orbit, file: clip });
  }

  const send = async (what, url, file, contentType) => {
    try {
      const sentFile = await uploadFile(url, file, contentType);
      return { sha256: sentFile.sha256, bytes: sentFile.bytes };
    } catch (e) {
      throw new Error(`${what} could not be sent to AVT (${plain(e instanceof Error ? e.message : String(e), 200)}). Nothing was saved. Build it again from Setup.`);
    }
  };
  await say("progress", { detail: "sending the scene, the report, the stills and the clips to AVT", progress: 0.9 });
  const files = {
    blend: await send("the scene file", handed.uploads.blend, blendFile, "application/octet-stream"),
    report: await send("the report", handed.uploads.report, reportFile, "application/json"),
    views: [],
    orbits: [],
  };
  for (const still of stills) files.views.push({ name: still.name, ...(await send(`the still for view ${still.name}`, still.signedUrl, still.file, "image/png")) });
  for (const clip of clips) files.orbits.push({ name: clip.name, ...(await send(`the clip of orbit ${clip.name}`, clip.signedUrl, clip.file, "video/mp4")) });
  return { set: { report, files } };
}
