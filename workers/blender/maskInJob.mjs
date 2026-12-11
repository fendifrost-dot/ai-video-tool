// Lay his real take over a plate through a saved shot guide's camera (method "mask-in", SQL queue_mask_in). $0.
// Blender, headless, for his card alone; then numpy for the composite. No generation, no model, no upscaler.
//
// A mask-in is his take on ONE FLAT CARD over a plate (README.md, "Mask him in over a plate"). It reads only while
// the camera stays near the card's front; it is not a 3D figure. His pixels are laid, never redrawn.
//
// The claim hands the guide's spec (read by AVT from its own row), the mask-in's options, a signed read link to the
// plate and, for the guide's one take card, to its take and its matte, one signed upload link per file this job
// makes and, when the shot has a song slot, the song for the review copy. This module:
//
//   1. checks the spec and the options again, and that the guide has exactly one take card (maskIn.mjs);
//   2. fetches the plate the way every worker job fetches a take (takeSync.mjs fetchInput, held to the sha256 on
//      the asset row), reads what it is with one fixed command and decides how its frames pair to the guide's
//      (maskIn.mjs plateConform). A plate that cannot be paired stops the job here, in words, before a frame of
//      his take is decoded;
//   3. fetches and decodes his take and its matte exactly as a shot guide does (shotGuideJob.mjs decodeTakeCard);
//   4. decodes the plate's frames at the guide's size with one fixed command (allowlist.mjs plateDecodeCommand);
//   5. runs the two allowlisted commands: Blender on mask_in.py (his card alone, clear film), then the worker's
//      Python on mask_in_comp.py (card over plate, the proof, the outline finish, one grain last);
//   6. makes the silent clip the way every review file is made, and uploads the clip, the report and four stills.
//
// The job row cannot add an argument, a path, a size or a sample count. A signed link is never written to a log, a
// report or a row. No folder on the Studio or the T7 is read: a mask-in cannot name one. What comes back for
// `complete` is the report and each file's hash and size; AVT checks the report against the spec and the options.
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { maskInCardCommand, maskInCompCommand, plateDecodeCommand, plateProbeCommand, readPlateProbe } from "./allowlist.mjs";
import { MASK_IN_FPS, maskInCardOf, maskInStills, maskInVerdict, plateAssetIdOk, plateConform, validateMaskInOptions } from "./maskIn.mjs";
import { runBlender, written } from "./setBuild.mjs";
import { guideSize, takeNeedOf, validateGuide } from "./shotGuide.mjs";
import { decodeTakeCard, takeCardInputs } from "./shotGuideJob.mjs";
import { buildEnv, lastReason, readBuildResult, uploadUrlOk } from "./subject3d.mjs";
import { fetchInput, inputCacheDir, signedUrlOk, storageHostOf } from "./takeSync.mjs";

export const MASK_IN_METHOD = "mask-in";
/** Said in `can` with every claim: AVT hands a mask-in only to a worker whose code has this file. */
export const MASK_IN_CAN = "mask_in";
export const MASK_IN_TIMEOUT_MS = 90 * 60 * 1000;
export const MASK_IN_REPORT_MAX_BYTES = 3 * 1024 * 1024;
const PROGRESS_EVERY_MS = 2000;
const REASON_MAX_CHARS = 600;
const AGAIN = "Queue the mask-in again when that is put right.";
const OUTSIDE = "the mask-in wrote a file outside its own folder. Nothing was saved. Queue the mask-in again.";
const PLATE_PATTERN = (n) => `f_${String(n).padStart(4, "0")}.png`;

const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const plain = (text, max) => String(text ?? "").replace(/\p{Cc}+/gu, " ").trim().slice(0, max);
/** A reason with no link in it: a signed link is a key, and a reason is written to the job's log. */
const noLinks = (text) => String(text ?? "").replace(/https?:\/\/\S+/gi, "[link]");

/**
 * What a claim hands a mask-in, checked. The spec passes a guide's check and has exactly one take card; the
 * options pass theirs; the plate is the asset the mask-in names, signed from this project's Storage; the card has
 * its take and its matte; and there is a signed place for the clip, the report and the four stills. Pure.
 * Returns { ok, guide, person, name, options, plate, takes, uploads } or { ok: false, error }.
 */
export function maskInInputs(claim, storageHost = null) {
  const guide = claim?.guide;
  const job = claim?.maskIn;
  if (!isRecord(guide) || !isRecord(guide.spec)) return { ok: false, error: "the claim handed no guide. Queue the mask-in again." };
  if (!isRecord(job) || !plateAssetIdOk(job.plateAssetId)) return { ok: false, error: "the claim handed no mask-in and no plate. Queue the mask-in again." };
  const checked = validateGuide(guide.spec);
  if (!checked.ok) return { ok: false, error: `the guide does not pass its check: ${checked.errors.slice(0, 3).join("; ")}. Change the guide, save it and queue the mask-in again.` };
  const card = maskInCardOf(guide.spec);
  if (!card.ok) return { ok: false, error: card.error };
  const options = validateMaskInOptions(job.options);
  if (!options.ok) return { ok: false, error: `the mask-in's options do not pass their check: ${options.errors.slice(0, 3).join("; ")}. Queue the mask-in again with options that do.` };
  const plate = claim?.plate;
  if (!isRecord(plate) || typeof plate.assetId !== "string" || plate.assetId.toLowerCase() !== job.plateAssetId.toLowerCase() || !signedUrlOk(plate.signedUrl, storageHost)) {
    return { ok: false, error: "the claim did not hand the plate the mask-in names, signed from this project's Storage. Queue the mask-in again." };
  }
  const cards = takeCardInputs(claim, guide.spec, storageHost);
  if (!cards.ok) return { ok: false, error: cards.error.replace("Queue the guide again.", "Queue the mask-in again.") };
  const ups = claim?.uploads;
  const link = (up) => (isRecord(up) && uploadUrlOk(up.signedUrl, storageHost) ? up.signedUrl : null);
  const clip = link(ups?.clip);
  const report = link(ups?.report);
  if (!clip || !report) return { ok: false, error: "the claim did not sign a place in this project's Storage for the clip and the report. Queue the mask-in again." };
  const wanted = maskInStills(checked.counts.frames);
  const given = Array.isArray(ups?.stills) ? ups.stills : [];
  const stills = [];
  for (let i = 0; i < wanted.length; i++) {
    const url = link(given[i]);
    if (given.length !== wanted.length || !url || given[i].label !== wanted[i].label) return { ok: false, error: "the claim did not sign a place in this project's Storage for the four stills. Queue the mask-in again." };
    stills.push({ ...wanted[i], signedUrl: url });
  }
  return {
    ok: true,
    guide: guide.spec,
    guideId: typeof guide.id === "string" ? guide.id : null,
    specRevision: Number.isInteger(guide.specRevision) ? guide.specRevision : null,
    person: card.person,
    name: plain(guide.name ?? guide.spec.name, 80),
    options: options.options,
    plate: { ...plate, role: "plate" },
    takes: cards.takes,
    uploads: { clip, report, stills },
  };
}

/** The scripts' own reason: their sentence is looked for first, since Blender writes its own lines after it. */
export function maskInReason(stderr) {
  const lines = String(stderr ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const own = lines.reverse().find((l) => l.startsWith("He was not masked in:"));
  return own ? plain(own, REASON_MAX_CHARS) : lastReason(stderr);
}

/** The lines the composite printed for the job's log: the proof and the grain. Pure. */
export function maskInSaid(stdout) {
  return String(stdout ?? "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith("MASKIN ")).map((l) => plain(l.slice(7), 400)).slice(0, 4);
}

/**
 * The report mask_in_comp.py wrote, read and held to a sane size, to the guide's own frame count and size, and to
 * the proof: inside the solid core of his matte the composite has to be his card to the level. Throws a plain sentence.
 */
export function readMaskInReport(file, guide, { read = readFileSync, stat = statSync } = {}) {
  if (stat(file).size > MASK_IN_REPORT_MAX_BYTES) throw new Error("the mask-in wrote a report far larger than a mask-in's report is. Nothing was saved. Queue the mask-in again.");
  let report;
  try {
    report = JSON.parse(read(file, "utf8"));
  } catch {
    throw new Error("the mask-in wrote a report that could not be read. Nothing was saved. Queue the mask-in again.");
  }
  const [width, height] = guideSize(guide);
  if (!isRecord(report) || report.kind !== "mask-in" || report.rendered !== true || report.frames !== guide.frames || report.width !== width || report.height !== height) {
    throw new Error("the mask-in wrote a report that is not of this guide's frames at this guide's size. Nothing was saved. Update the worker on the Studio (pull and restart), then queue the mask-in again.");
  }
  if (!isRecord(report.proof) || report.proof.levels !== 0 || !Number.isInteger(report.proof.pixels) || report.proof.pixels < 1) {
    throw new Error("the mask-in's report does not carry the proof (0 levels apart inside the solid core of his matte, on at least one pixel). Nothing was saved. Queue the mask-in again; if it stops again, read the worker's log on the Studio.");
  }
  return report;
}

function sha256Of(text) {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * The whole job after the claim. `say` writes a progress line. Returns the body for the API's `complete`.
 * Throws with a plain sentence when the guide or the options do not pass, the plate cannot be fetched, read or
 * paired to the guide, a take or its matte cannot be fetched or read, Blender or the composite stops, the proof is
 * not 0, or a file is missing.
 *
 * `python` is the worker's Python with numpy and OpenCV (AVT_BLENDER_PYTHON). `uploadFile`, `reviewArgv`,
 * `runCommand`, `songCopy` and `fetchOne` are what a shot guide is given (shotGuideJob.mjs runShotGuide).
 * `workDir` is this job's own scratch folder: the caller removes it afterwards, every decoded frame with it.
 */
export async function runMaskIn(
  claim,
  {
    say = async () => {},
    blender,
    python,
    ffmpeg = process.env.AVT_FFMPEG || "ffmpeg",
    ffprobe = process.env.AVT_FFPROBE || "ffprobe",
    dir = inputCacheDir(),
    fetchOne = fetchInput,
    workDir,
    spawnImpl = spawn,
    storageHost = storageHostOf(),
    uploadFile = null,
    reviewArgv = null,
    runCommand = null,
    songCopy = null,
    exists = existsSync,
    env = process.env,
    timeoutMs = MASK_IN_TIMEOUT_MS,
    progressEveryMs = PROGRESS_EVERY_MS,
    now = Date.now,
  } = {},
) {
  if (!workDir) throw new Error("the worker gave this mask-in no folder to work in. Restart the Studio worker, then queue the mask-in again.");
  if (typeof blender !== "string" || !blender) throw new Error("the worker does not know where Blender is. Set AVT_BLENDER on the Studio worker, then queue the mask-in again.");
  if (typeof python !== "string" || !python) throw new Error("the worker does not know which Python has numpy and OpenCV. Set AVT_BLENDER_PYTHON on the Studio worker, then queue the mask-in again.");
  // all of these are needed at the very end: find out now, not after the render
  if (!uploadFile) throw new Error("this worker has no upload step for a mask-in's files. Update the Studio worker, then queue the mask-in again.");
  if (!reviewArgv || !runCommand) throw new Error("this worker has no step that makes a mask-in's clip. Update the Studio worker, then queue the mask-in again.");
  const handed = maskInInputs(claim, storageHost);
  if (!handed.ok) throw new Error(handed.error);
  const { guide, person, options } = handed;
  const [width, height] = guideSize(guide);

  mkdirSync(workDir, { recursive: true });
  const job = realpathSync(workDir);
  const tmp = join(job, "tmp");
  mkdirSync(tmp, { recursive: true });
  const inputsDir = dir || join(job, "inputs");

  // the plate first: one that cannot be paired to the guide stops the job before a frame of his take is decoded
  await say("progress", { detail: "fetching the plate from AVT and reading what it is", progress: 0.01 });
  let plateFile;
  try {
    plateFile = await fetchOne(handed.plate, { dir: inputsDir, storageHost });
  } catch (e) {
    throw new Error(`the plate: ${plain(noLinks(e instanceof Error ? e.message : String(e)), 300)}`);
  }
  let is = null;
  try {
    const ran = await runCommand(plateProbeCommand({ ffprobe, file: plateFile.path }), { spawnImpl });
    is = readPlateProbe(ran?.stdout);
  } catch {
    is = null;
  }
  if (!is) throw new Error(`the plate asset is not a video whose frames could be counted. A plate is a video asset of this project. Check AVT_FFPROBE on the Studio worker if the asset plays. ${AGAIN}`);
  const paired = plateConform({ plate: is, frames: guide.frames, width, height, frameMap: options.frame_map });
  if (!paired.ok) throw new Error(`${paired.error} ${AGAIN}`);
  const conform = paired.conform;
  for (const line of conform.said) await say("plate", { detail: plain(line, 300) });
  const untagged = !is.colour?.space;
  if (untagged) await say("plate", { detail: "The plate's file does not say which colour matrix it was written with: ffmpeg's own reading was used. If the plate's colour is off beside the asset as it plays, export it tagged BT.709." });

  // his take and its matte, exactly as a shot guide fetches and decodes them
  await say("progress", { detail: `${person.name}: fetching the take and its matte from AVT, and decoding ${takeNeedOf(person, guide.frames).count} frames`, progress: 0.03 });
  const made = await decodeTakeCard(handed.takes[0], { frames: guide.frames, folder: join(job, "takes", "01"), ffmpeg, ffprobe, dir: inputsDir, storageHost, fetchOne, runCommand, spawnImpl, exists });

  await say("progress", { detail: `decoding plate frames 1 to ${conform.last} at ${width} by ${height}`, progress: 0.06 });
  const plateDir = join(job, "plate");
  mkdirSync(plateDir, { recursive: true });
  try {
    await runCommand(plateDecodeCommand({ ffmpeg, plateFile: plateFile.path, outDir: plateDir, count: conform.last, width, height }), { spawnImpl });
  } catch (e) {
    throw new Error(`the plate's frames could not be decoded (${plain(noLinks(e instanceof Error ? e.message : String(e)), 200)}). Check AVT_FFMPEG on the Studio worker, then queue the mask-in again.`);
  }
  // the probe counts packets; a file cut with an edit list counts frames that never play, and the decode ends early
  let got = 0;
  while (got < conform.last && exists(join(plateDir, PLATE_PATTERN(got + 1)))) got++;
  if (got < conform.last) {
    throw new Error(`the guide needs plate frames 1 to ${conform.last} and only ${got} of them decoded. The plate's file counts ${is.frames} frames, but fewer play: a file cut with an edit list counts frames it never shows. Export the plate again as a plain file with every frame shown, add it to the project and queue the mask-in on it. A mask-in does not hold, loop or stretch a plate.`);
  }

  const guideText = `${JSON.stringify(guide)}\n`;
  const guideFile = join(job, "guide.json");
  const cardsFile = join(job, "cards.json");
  const conformFile = join(job, "conform.json");
  const inputsFile = join(job, "inputs.json");
  writeFileSync(guideFile, guideText);
  writeFileSync(cardsFile, `${JSON.stringify({ [person.name]: made.folder })}\n`);
  const plateSource = { asset_id: handed.plate.assetId, sha256: plateFile.sha256, verified: plateFile.verified === true, frames: is.frames, fps: is.fps, width: is.width, height: is.height, colour: is.colour };
  writeFileSync(conformFile, `${JSON.stringify({ ...conform, colour: { ...is.colour, tagged: !untagged } })}\n`);
  // what went in, by hash: no link and no path. `verified` says the file matched the sha256 on its asset row.
  const inputs = {
    guide: { id: handed.guideId, spec_revision: handed.specRevision, sha256: sha256Of(guideText), of: "the guide's spec as this job read it (guide.json)" },
    take: { ...made.source.take, frames: made.source.frames, fps: made.source.fps, width: made.source.width, height: made.source.height },
    matte: { ...made.source.matte, frames: made.source.frames, width: made.source.matte_width, height: made.source.matte_height },
    plate: plateSource,
    options,
  };
  writeFileSync(inputsFile, `${JSON.stringify(inputs)}\n`);

  await say("progress", { detail: `rendering ${person.name}'s card alone through ${handed.name || "the guide"}'s camera: ${guide.frames} frames at ${width} by ${height}`, progress: 0.08 });
  // Two scripts make the middle of the job: the card pass is 0.08 to 0.55 of it, the composite 0.55 to 0.84.
  const sent = [];
  let lastSent = -Infinity;
  const progressIn = (from, span) => ({ progress, words }) => {
    const at = now();
    if (at - lastSent < progressEveryMs) return;
    lastSent = at;
    sent.push(Promise.resolve(say("progress", { detail: words || "working", progress: from + span * progress })).catch(() => {}));
  };
  const runs = { spawnImpl, env: buildEnv(env, { ffmpeg, tmp }), timeoutMs, late: `the mask-in did not finish in ${Math.round(timeoutMs / 60000)} minutes and was stopped. Queue it again; if it stops again, save the guide with fewer frames.` };
  const cardDir = join(job, "card");
  const card = await runBlender(maskInCardCommand({ blender, guideFile, cardsFile, outDir: cardDir }), { ...runs, onProgress: progressIn(0.08, 0.47), noStart: "Check AVT_BLENDER on the Studio worker, then queue the mask-in again." });
  await Promise.all(sent);
  if (card.code !== 0 || readBuildResult(card.stdout)?.ok !== true) {
    throw new Error(maskInReason(card.stderr) || `his card's render stopped${card.code ? ` (exit ${card.code})` : ""} and gave no reason. Queue the mask-in again; if it stops again, read the worker's log on the Studio.`);
  }
  if (!written(job, join("card", "card.json"), OUTSIDE)) throw new Error("his card's render finished and wrote no record. Nothing was saved. Queue the mask-in again.");

  await say("progress", { detail: "laying him over the plate, frame by frame", progress: 0.55 });
  const comp = await runBlender(maskInCompCommand({ python, cardDir, plateDir, conformFile, inputsFile, outDir: job, ffmpeg, finish: options.finish }), {
    ...runs,
    onProgress: progressIn(0.55, 0.29),
    noStart: "Check AVT_BLENDER_PYTHON on the Studio worker (it needs numpy and OpenCV), then queue the mask-in again.",
  }).catch((e) => {
    // runBlender's own sentence says Blender; this step is the worker's Python
    throw new Error(String(e instanceof Error ? e.message : e).replace(/^Blender could not start/, "The worker's Python could not start"));
  });
  await Promise.all(sent);
  for (const line of maskInSaid(comp.stdout)) await say("mask_in", { detail: line });
  if (comp.code !== 0 || readBuildResult(comp.stdout)?.ok !== true) {
    throw new Error(maskInReason(comp.stderr) || `the composite stopped${comp.code ? ` (exit ${comp.code})` : ""} and gave no reason. Check AVT_BLENDER_PYTHON on the Studio worker has numpy and OpenCV, then queue the mask-in again.`);
  }
  const reportFile = written(job, "report.json", OUTSIDE);
  if (!reportFile) throw new Error("the mask-in finished and wrote no report. Nothing was saved. Queue the mask-in again.");
  const report = readMaskInReport(reportFile, guide);
  const framesDir = written(job, "frames", OUTSIDE);
  const frames = framesDir ? readdirSync(framesDir).filter((n) => /^f_\d{4}\.png$/.test(n)).length : 0;
  if (!framesDir || frames !== guide.frames) throw new Error(`the mask-in wrote ${frames} of the guide's ${guide.frames} frames. Nothing was saved. Queue the mask-in again.`);
  const stills = [];
  for (const still of handed.uploads.stills) {
    const file = written(job, still.file, OUTSIDE);
    if (!file) throw new Error(`the mask-in finished and wrote no ${still.label} still. Nothing was saved. Queue the mask-in again.`);
    stills.push({ ...still, frame: still.frame ?? report.head_still?.frame ?? null, path: file });
  }

  await say("progress", { detail: "making the mask-in's clip", progress: 0.86 });
  const clip = join(job, "mask_in.mp4");
  // with a grain, the grained file is the one encode and its pictures are copied; with none, the frames are encoded once
  const finished = report.clip?.finished ? written(job, "finished.mp4", OUTSIDE) : null;
  if (report.clip?.finished && !finished) throw new Error("the mask-in's report names a grained file that was not written. Nothing was saved. Queue the mask-in again.");
  const encode = finished ? reviewArgv(ffmpeg, { kind: "mp4", file: finished }, clip, { fps: MASK_IN_FPS }) : reviewArgv(ffmpeg, { kind: "png", dir: framesDir, pattern: "f_%04d.png", start: 1 }, clip, { fps: MASK_IN_FPS });
  if (!encode.includes("-an")) throw new Error("the mask-in's clip must be silent: the song goes on its review copy, never on the clip itself. Update the Studio worker, then queue the mask-in again.");
  try {
    await runCommand(encode, { spawnImpl });
  } catch (e) {
    throw new Error(`the mask-in's clip could not be made (${plain(e instanceof Error ? e.message : String(e), 200)}). Nothing was saved. Check AVT_FFMPEG on the Studio worker, then queue the mask-in again.`);
  }
  if (!written(job, "mask_in.mp4", OUTSIDE)) throw new Error("the mask-in's clip was not written. Nothing was saved. Queue the mask-in again.");

  const send = async (what, url, file, contentType) => {
    try {
      const sentFile = await uploadFile(url, file, contentType);
      return { sha256: sentFile.sha256, bytes: sentFile.bytes };
    } catch (e) {
      throw new Error(`${what} could not be sent to AVT (${plain(e instanceof Error ? e.message : String(e), 200)}). Nothing was saved. Queue the mask-in again.`);
    }
  };
  await say("progress", { detail: "sending the clip, the report and the stills to AVT", progress: 0.9 });
  const files = {
    clip: await send("the mask-in's clip", handed.uploads.clip, clip, "video/mp4"),
    report: await send("the report", handed.uploads.report, reportFile, "application/json"),
    stills: [],
  };
  for (const still of stills) files.stills.push({ label: still.label, frame: still.frame, ...(await send(`the ${still.label} still`, still.signedUrl, still.path, "image/png")) });
  // The clip is made and uploaded. The song copy is a second file, and nothing here waits on it to keep the clip.
  const copy = songCopy ? await songCopy({ review: clip, frames: guide.frames, fps: MASK_IN_FPS }) : null;
  const verdict = maskInVerdict(report);
  for (const line of verdict.lines.slice(0, 6)) await say("mask_in", { detail: plain(line, 300) });
  return { maskIn: { report, files, take: made.source, plate: plateSource }, ...(copy ? { songCopy: copy } : {}) };
}
