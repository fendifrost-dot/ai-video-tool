// Lay his real take over a plate through a saved shot guide's camera (method "mask-in", SQL queue_mask_in). $0.
// Blender, headless, for his card alone; then numpy for the composite. No generation, no model, no upscaler.
//
// A mask-in is his take on ONE FLAT CARD over a plate (README.md, "Mask him in over a plate"). It reads only while
// the camera stays near the card's front; it is not a 3D figure. No model touches him and nothing of him is
// generated: his take is sized and positioned to follow the camera, which resamples it once.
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
//   3. fetches his take and its matte as a shot guide does (shotGuideJob.mjs decodeTakeCard) and reads what the
//      take is. A take that is not 24 frames a second stops the job here, before a frame is decoded, unless the
//      job said to pair it by frame number (maskIn.mjs maskInTakeRate). Then its frames are decoded;
//   4. decodes the plate's frames at the guide's size with one fixed command (allowlist.mjs plateDecodeCommand).
//      A take or a plate whose file names no colour matrix is read as BT.709 when it is 720 pixels high or more
//      (maskIn.mjs maskInColourRule), and the report and the log say so;
//   5. ONLY when the job names a relight's two passes: fetches and decodes them beside the take's frames and runs
//      the worker's Python on mask_in_relight.py (his own pixels multiplied by a smooth light ratio, before the
//      card pass). Then runs the allowlisted commands: Blender on mask_in.py (his card alone, clear film); ONLY when the finish asks
//      for his shadow, Blender on mask_in_shadow.py (one flat ground plane at the height of his contact, lit by the
//      set plan's own sun, with his matte as the caster's shape: one factor picture a frame; the set is not built);
//      then the worker's Python on mask_in_comp.py
//      (the plate brought to his white and his shadow laid on it when asked, card over plate, the outline finish,
//      the proof on the written frames, one grain last);
//   6. makes the silent clip the way every review file is made, and uploads the clip, the report and five stills.
//
// The job row cannot add an argument, a path, a size or a sample count. A signed link is never written to a log, a
// report or a row, and every sentence this job logs or stops with goes through one scrubber (maskInPlain: no
// link, no token, no absolute path). No folder on the Studio or the T7 is read: a mask-in cannot name one. What
// comes back for `complete` is the report and each file's hash and size; AVT checks the report against the spec
// and the options.
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MASK_IN_SUN_AZIMUTH, MASK_IN_SUN_ELEVATION, maskInCardCommand, maskInCompCommand, maskInRelightCommand, maskInShadowCommand, maskInShapesCommand, plateDecodeCommand, plateProbeCommand, readPlateProbe, relightPassDecodeCommand } from "./allowlist.mjs";
import { MASK_IN_FPS, maskInCardOf, maskInColourRule, maskInMatched, maskInOccluderFits, maskInPassHeld, maskInRelightLook, maskInShadowOn, maskInShapesFit, maskInStills, maskInTakeRate, maskInVerdict, plateAssetIdOk, plateConform, validateMaskInOptions } from "./maskIn.mjs";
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The one scrubber for every sentence a mask-in logs or stops with (songCopy.mjs plainWhy, and paths as well): a
 * link becomes [link], a token becomes token=[hidden], an absolute path on this machine becomes [path], and it
 * is one line of a bounded length. A signed link is a key; a path says where the Studio keeps things. Pure.
 */
export function maskInPlain(text, max = REASON_MAX_CHARS) {
  return String(text ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[link]")
    .replace(/\btoken=\S+/gi, "token=[hidden]")
    .replace(/(^|[\s"'`(\[=:,;])(?:~|[A-Za-z]:)?[\/\\](?:[^\s"'`()\[\]:,;\/\\]+[\/\\])+[^\s"'`()\[\]:,;\/\\]*/g, "$1[path]")
    .replace(/\p{Cc}+/gu, " ")
    .trim()
    .slice(0, max);
}

/**
 * What the claim said of where the card's take came from, held to plain values: AVT reads it off the take's own
 * asset row when it hands the job over (maskInJob.ts takeDerivedOf). Null when the claim said nothing. Pure.
 */
export function takeDerivedOf(handed) {
  const said = handed?.derived;
  if (!isRecord(said)) return null;
  const method = plain(said.method, 40).replace(/[^A-Za-z0-9 _.-]/g, "");
  const from = typeof said.asset_id === "string" && UUID.test(said.asset_id) ? said.asset_id.toLowerCase() : null;
  if (!method && !from && said.parent !== true) return null;
  return { method: method || null, asset_id: from, parent: said.parent === true };
}

/**
 * What a claim hands a mask-in, checked. The spec passes a guide's check and has exactly one take card; the
 * options pass theirs; the plate is the asset the mask-in names, signed from this project's Storage; the card has
 * its take and its matte; and there is a signed place for the clip, the report and the five stills. Pure.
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
  const asGiven = validateMaskInOptions(job.options);
  if (!asGiven.ok) return { ok: false, error: `the mask-in's options do not pass their check: ${asGiven.errors.slice(0, 3).join("; ")}. Queue the mask-in again with options that do.` };
  // The guide's built set, when the claim handed it: its sun (for his shadow and for a relight) and its light
  // record (for a match to the scene). Nothing else of the set reaches this job.
  const set = isRecord(claim?.set) ? claim.set : null;
  const wantSet = isRecord(guide.spec.set) ? guide.spec.set : {};
  if (set && (typeof set.id !== "string" || typeof wantSet.id !== "string" || set.id.toLowerCase() !== wantSet.id.toLowerCase())) return { ok: false, error: "the claim handed a different set from the one the guide names. Queue the mask-in again." };
  let handedSun = null;
  if (set && isRecord(set.sun)) {
    const inBounds = (v, [low, high]) => typeof v === "number" && Number.isFinite(v) && v >= low && v <= high;
    if (!inBounds(set.sun.elevation, MASK_IN_SUN_ELEVATION) || !inBounds(set.sun.azimuth, MASK_IN_SUN_AZIMUTH)) {
      return { ok: false, error: `the sun the claim handed is not inside a set plan's bounds (elevation ${MASK_IN_SUN_ELEVATION.join(" to ")}, azimuth ${MASK_IN_SUN_AZIMUTH.join(" to ")} degrees). Change the plan's sun on Setup and save it, then save the guide for the new plan.` };
    }
    // the plan has to be the revision the guide was written for (a camera keyed through one plan is not lit through another)
    if (set.planRevision !== wantSet.plan_revision) return { ok: false, error: `the guide was written for revision ${wantSet.plan_revision} of the set's plan and the claim handed revision ${plain(set.planRevision, 12)}. Save the guide for the plan as it is now, then queue the mask-in again.` };
    handedSun = { elevation: set.sun.elevation, azimuth: set.sun.azimuth };
  }
  // Match to the scene: every look number the render did not give is taken from the set's light record, by the
  // same function AVT runs (maskIn.mjs maskInMatched), from the options as the render gave them.
  let options = asGiven;
  let match = null;
  if (asGiven.options.match === true) {
    if (!set || !isRecord(set.light)) return { ok: false, error: "this mask-in asks to match the scene and the claim handed no light record from the guide's set. Update the Studio worker and AVT to the same version, then queue the mask-in again." };
    // `given` is the row's options as the render gave them (the claim's `options` has every number filled in, and a
    // filled-in number would read as one the render gave)
    if (!isRecord(job.given)) return { ok: false, error: "this mask-in asks to match the scene and the claim did not hand the options as the render gave them. Update the Studio worker and AVT to the same version, then queue the mask-in again." };
    const worked = maskInMatched(job.given, set.light, handedSun);
    if (!worked.ok || !worked.match) return { ok: false, error: `the match to the scene could not be worked out: ${worked.errors.slice(0, 3).join("; ")}. Queue the mask-in again.` };
    options = { ok: true, options: worked.options };
    match = worked.match;
  }
  // matte shapes name guide frames: they have to be inside this guide's (their points are held to the take's picture once it is read)
  const shapesFit = maskInShapesFit(options.options.matte_shapes, { frames: checked.counts.frames });
  if (!shapesFit.ok) return { ok: false, error: `the mask-in's matte shapes do not fit this guide: ${shapesFit.errors.slice(0, 3).join("; ")}. Queue the mask-in again with shapes that do.` };
  const plate = claim?.plate;
  if (!isRecord(plate) || typeof plate.assetId !== "string" || plate.assetId.toLowerCase() !== job.plateAssetId.toLowerCase() || !signedUrlOk(plate.signedUrl, storageHost)) {
    return { ok: false, error: "the claim did not hand the plate the mask-in names, signed from this project's Storage. Queue the mask-in again." };
  }
  const cards = takeCardInputs(claim, guide.spec, storageHost);
  if (!cards.ok) return { ok: false, error: cards.error.replace("Queue the guide again.", "Queue the mask-in again.") };
  // only when the options as they run ask for his shadow or a relight: the sun of the guide's set plan, and nothing else of the plan
  let sun = null;
  const relightAsked = options.options.relight ?? null;
  if (maskInShadowOn(options.options.finish) || relightAsked) {
    if (!handedSun) return { ok: false, error: `this mask-in asks for ${maskInShadowOn(options.options.finish) ? "his shadow" : "a relight"} and the claim handed no sun from the guide's set plan. Update the Studio worker and AVT to the same version, then queue the mask-in again.` };
    sun = handedSun;
  }
  // only when the options name a relight's two passes: each signed from this project's Storage, under the id the options give
  let passes = null;
  if (relightAsked) {
    if (relightAsked.camera_frame > checked.counts.frames) return { ok: false, error: `the relight's camera_frame is guide frame ${relightAsked.camera_frame} and the guide has ${checked.counts.frames} frames. Queue the mask-in again with a frame of the guide.` };
    const handedPasses = isRecord(claim?.relight) ? claim.relight : {};
    const passOf = (file, id, role) => (isRecord(file) && typeof file.assetId === "string" && file.assetId.toLowerCase() === id && signedUrlOk(file.signedUrl, storageHost) ? { ...file, role } : null);
    const normal = passOf(handedPasses.normal, relightAsked.normal_asset_id, "normal pass");
    const baseColour = passOf(handedPasses.baseColour, relightAsked.base_colour_asset_id, "base colour pass");
    if (!normal || !baseColour) return { ok: false, error: "this mask-in asks for a relight and the claim did not hand the two passes it names (the normal pass and the base colour pass), signed from this project's Storage. Update the Studio worker and AVT to the same version, then queue the mask-in again." };
    passes = { normal, baseColour };
  }
  // only when the options name an occluder: its matte of the plate, signed from this project's Storage, under the id the options give
  let occluder = null;
  const occluderAsked = options.options.occluder ?? null;
  if (occluderAsked) {
    const file = claim?.occluder;
    if (!isRecord(file) || typeof file.assetId !== "string" || file.assetId.toLowerCase() !== occluderAsked.matte_asset_id || !signedUrlOk(file.signedUrl, storageHost)) {
      return { ok: false, error: "this mask-in asks for an occluder and the claim did not hand the occluder matte it names, signed from this project's Storage. Update the Studio worker and AVT to the same version, then queue the mask-in again." };
    }
    occluder = { ...file, role: "occluder matte" };
  }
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
    if (given.length !== wanted.length || !url || given[i].label !== wanted[i].label) return { ok: false, error: "the claim did not sign a place in this project's Storage for the five stills. Update the Studio worker and AVT to the same version, then queue the mask-in again." };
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
    sun,
    match,
    passes,
    occluder,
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

/**
 * The lines the composite printed for the job's log: the proof, what the finish changed, the matte, the plate's sky,
 * (and, when its numbers call for them, the sky's two things to know), its gain, his shadow, his shadow carried up
 * to his base, the contact shadow, the match and the grain. Twelve at the most are printed, and thirteen are let
 * through. Pure.
 */
export function maskInSaid(stdout) {
  return String(stdout ?? "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith("MASKIN ")).map((l) => plain(l.slice(7), 400)).slice(0, 13);
}

/**
 * The report mask_in_comp.py wrote, read and held to a sane size, to the guide's own frame count and size, and to
 * the proof: on the deep core of his matte the written pre-grain frames, read back from disk, have to be the card
 * pass's frames to the level. Throws a plain sentence.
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
    throw new Error("the mask-in's report does not carry the proof (the written frames 0 levels apart from the card pass's frames on the deep core of his matte, on at least one pixel). Nothing was saved. Queue the mask-in again; if it stops again, read the worker's log on the Studio.");
  }
  return report;
}

function sha256Of(text) {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * The whole job after the claim. `say` writes a progress line. Returns the body for the API's `complete`.
 * Throws with a plain sentence when the guide or the options do not pass, the plate cannot be fetched, read or
 * paired to the guide, a take or its matte cannot be fetched or read, the take is not 24 frames a second and the
 * job did not say to pair it by frame number, Blender or the composite stops, the proof is not 0, or a file is
 * missing. Every sentence it logs or throws has been through maskInPlain: no link, no token, no absolute path.
 *
 * `python` is the worker's Python with numpy and OpenCV (AVT_BLENDER_PYTHON). `uploadFile`, `reviewArgv`,
 * `runCommand`, `songCopy` and `fetchOne` are what a shot guide is given (shotGuideJob.mjs runShotGuide).
 * `workDir` is this job's own scratch folder: the caller removes it afterwards, every decoded frame with it.
 */
export async function runMaskIn(claim, given = {}) {
  const say = typeof given.say === "function" ? given.say : async () => {};
  const scrubbed = (kind, fields = {}) => say(kind, isRecord(fields) && typeof fields.detail === "string" ? { ...fields, detail: maskInPlain(fields.detail, 400) } : fields);
  try {
    return await layHim(claim, { ...given, say: scrubbed });
  } catch (e) {
    throw new Error(maskInPlain(e instanceof Error ? e.message : String(e)) || "the mask-in stopped and gave no reason. Queue it again.");
  }
}

async function layHim(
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
  const { guide, person, options, sun, match, passes, occluder } = handed;
  const shadowAsked = maskInShadowOn(options.finish);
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
  // a file that names no colour matrix is read the way a browser plays it, and that is said
  const untaggedLine = (what, colour) =>
    `${what}'s file does not say which colour matrix it was written with. ${
      colour.assumed === "bt709" ? `It is ${colour.height} pixels high (720 or more), so it is decoded as BT.709, the way a browser reads such a file.` : "It is under 720 pixels high, so ffmpeg's own reading of an untagged file (BT.601) is used, the way a browser reads such a file."
    } If its colour is off beside the asset as it plays, export it tagged.`;
  const plateColour = maskInColourRule({ space: is.colour?.space, range: is.colour?.range, height: is.height });
  if (!plateColour.tagged) await say("plate", { detail: untaggedLine("The plate", plateColour) });

  // only when the job names an occluder: its matte of the plate, fetched and held to its sha256 as the plate is,
  // counted against the plate (it is paired by the plate's own frame numbers, so the two counts must be one), and
  // decoded with the plate's own command. Before his take is fetched: a matte that does not fit the plate stops the job first.: the same frames, the same resize to the guide's size
  let occluderDir = null;
  let occluderSource = null;
  if (occluder) {
    await say("progress", { detail: "fetching the occluder matte of the plate from AVT and counting its frames against the plate's", progress: 0.065 });
    let file;
    try {
      file = await fetchOne(occluder, { dir: inputsDir, storageHost });
    } catch (e) {
      throw new Error(`the occluder matte: ${plain(noLinks(e instanceof Error ? e.message : String(e)), 300)}`);
    }
    let read = null;
    try {
      const ran = await runCommand(plateProbeCommand({ ffprobe, file: file.path }), { spawnImpl });
      read = readPlateProbe(ran?.stdout);
    } catch {
      read = null;
    }
    if (!read) throw new Error(`the occluder matte is not a video whose frames could be counted. It is a grey matte video of the plate (the take-matte job run on the plate). ${AGAIN}`);
    const check = maskInOccluderFits({ occluder: read, plate: is });
    if (!check.ok) throw new Error(`${check.error} ${AGAIN}`);
    occluderDir = join(job, "occluder");
    mkdirSync(occluderDir, { recursive: true });
    const occluderColour = maskInColourRule({ space: read.colour?.space, range: read.colour?.range, height: read.height });
    try {
      await runCommand(plateDecodeCommand({ ffmpeg, plateFile: file.path, outDir: occluderDir, count: conform.last, width, height, ...(occluderColour.assumed ? { matrix: occluderColour.assumed } : {}) }), { spawnImpl });
    } catch (e) {
      throw new Error(`the occluder matte's frames could not be decoded (${plain(noLinks(e instanceof Error ? e.message : String(e)), 200)}). ${AGAIN}`);
    }
    let gotOcc = 0;
    while (gotOcc < conform.last && exists(join(occluderDir, PLATE_PATTERN(gotOcc + 1)))) gotOcc++;
    if (gotOcc < conform.last) throw new Error(`the guide needs occluder matte frames 1 to ${conform.last} (the plate's own frames) and only ${gotOcc} of them decoded. Make the occluder matte again from the whole plate, as a plain file with every frame shown. ${AGAIN}`);
    occluderSource = { asset_id: occluder.assetId.toLowerCase(), sha256: file.sha256, verified: file.verified === true, frames: read.frames, width: read.width, height: read.height, feather: options.occluder.feather, dilate: options.occluder.dilate };
  }

  // his take and its matte, fetched and decoded as a shot guide fetches and decodes them, with two checks first
  await say("progress", { detail: `${person.name}: fetching the take and its matte from AVT, and decoding ${takeNeedOf(person, guide.frames).count} frames`, progress: 0.03 });
  let takeColour = maskInColourRule({});
  let takeRate = { ok: true, fps: null, same: true, speed: 1 };
  const made = await decodeTakeCard(handed.takes[0], {
    frames: guide.frames,
    folder: join(job, "takes", "01"),
    ffmpeg,
    ffprobe,
    dir: inputsDir,
    storageHost,
    fetchOne,
    runCommand,
    spawnImpl,
    exists,
    readColour: true,
    beforeDecode: (read) => {
      // a card shows one take frame on each guide frame: a take at another rate is not retimed in silence
      takeRate = maskInTakeRate({ fps: read.take.fps, takeFrameMap: options.take_frame_map ?? null });
      if (!takeRate.ok) throw new Error(takeRate.error);
      // the matte is read as its own file: it is held to the same rate, so a matte made from another export is not paired by luck
      const matteRate = maskInTakeRate({ fps: read.matte.fps, takeFrameMap: options.take_frame_map ?? null });
      if (!matteRate.ok) {
        const is = typeof read.matte.fps === "number" && Number.isFinite(read.matte.fps) ? `is ${Number(read.matte.fps.toFixed(3))} frames a second` : "gives no frame rate that reads";
        throw new Error(`the matte of his take ${is} and a guide is ${MASK_IN_FPS}. A matte is paired to its take frame by frame, so it has to be made from the very take file the card shows: make it from that file at ${MASK_IN_FPS} frames a second and save the guide with it; or queue the mask-in again with take_frame_map "index" to pair the take and its matte by frame number as they are.`);
      }
      // matte shapes are in pixels of his take's own picture: a point more than one picture's size outside it stops the job here
      const fit = maskInShapesFit(options.matte_shapes, { frames: guide.frames, width: read.take.width, height: read.take.height });
      if (!fit.ok) throw new Error(`the mask-in's matte shapes do not fit his take: ${fit.errors.slice(0, 3).join("; ")}. Queue the mask-in again with shapes in pixels of the take's own picture.`);
      takeColour = maskInColourRule({ space: read.take.colour?.space, range: read.take.colour?.range, height: read.take.height });
      return { matrix: takeColour.assumed };
    },
  });
  if (!takeRate.same) {
    await say("take", {
      detail:
        takeRate.fps === null
          ? `His take's file gives no frame rate that reads. It is paired by frame number because the job said so (take_frame_map "index").`
          : `His take is ${takeRate.fps} frames a second and the guide is ${MASK_IN_FPS}. It is paired by frame number because the job said so (take_frame_map "index"): it plays at ${(MASK_IN_FPS / takeRate.fps).toFixed(2)} of its own speed.`,
    });
  }
  if (!takeColour.tagged) await say("take", { detail: untaggedLine("His take", takeColour) });
  const derived = takeDerivedOf(handed.takes[0].take);
  if (derived) {
    await say("take", {
      detail: /plac/i.test(derived.method ?? "")
        ? "The take on this card is already a placed copy of the original; this job resamples it once more."
        : `The take on this card is already a copy made from another asset${derived.method ? ` (its row says: ${derived.method})` : ""}; this job resamples it once more.`,
    });
  }

  await say("progress", { detail: `decoding plate frames 1 to ${conform.last} at ${width} by ${height}`, progress: 0.06 });
  const plateDir = join(job, "plate");
  mkdirSync(plateDir, { recursive: true });
  try {
    await runCommand(plateDecodeCommand({ ffmpeg, plateFile: plateFile.path, outDir: plateDir, count: conform.last, width, height, ...(plateColour.assumed ? { matrix: plateColour.assumed } : {}) }), { spawnImpl });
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
  writeFileSync(conformFile, `${JSON.stringify({ ...conform, colour: plateColour })}\n`);
  // what went in, by hash: no link and no path. `verified` says the file matched the sha256 on its asset row.
  const inputs = {
    guide: { id: handed.guideId, spec_revision: handed.specRevision, sha256: sha256Of(guideText), of: "the guide's spec as this job read it (guide.json)" },
    take: { ...made.source.take, frames: made.source.frames, fps: made.source.fps, width: made.source.width, height: made.source.height, colour: takeColour, ...(derived ? { derived_from: derived } : {}) },
    matte: { ...made.source.matte, frames: made.source.frames, width: made.source.matte_width, height: made.source.matte_height },
    plate: plateSource,
    ...(occluderSource ? { occluder: occluderSource } : {}),
    options,
  };
  writeFileSync(inputsFile, `${JSON.stringify(inputs)}\n`);

  // only when the job gave matte shapes: they are laid on his decoded take frames' matte, once, before anything
  // reads them, so the card pass, the outline finish, the proof's core, the stills and the shadow pass all see one matte
  const shapes = Array.isArray(options.matte_shapes) && options.matte_shapes.length ? options.matte_shapes : null;
  let shapesFile = null;
  if (shapes) {
    await say("progress", { detail: `laying ${shapes.length} hand-given shape${shapes.length === 1 ? "" : "s"} on his matte (not tracked; his colour pixels are not changed)`, progress: 0.07 });
    const handedShapes = join(job, "shapes.json");
    writeFileSync(handedShapes, `${JSON.stringify({ shapes })}\n`);
    const laid = await runBlender(maskInShapesCommand({ python, guideFile, takeDir: made.folder, shapesFile: handedShapes, outFile: join(job, "shapes_done.json") }), {
      spawnImpl,
      env: buildEnv(env, { ffmpeg, tmp }),
      timeoutMs,
      late: `the shapes on his matte were not laid in ${Math.round(timeoutMs / 60000)} minutes and the job was stopped. Queue it again.`,
      noStart: "Check AVT_BLENDER_PYTHON on the Studio worker (it needs numpy and OpenCV), then queue the mask-in again.",
    }).catch((e) => {
      throw new Error(String(e instanceof Error ? e.message : e).replace(/^Blender could not start/, "The worker's Python could not start"));
    });
    if (laid.code !== 0 || readBuildResult(laid.stdout)?.ok !== true) {
      throw new Error(maskInReason(laid.stderr) || `the shapes on his matte were not laid${laid.code ? ` (exit ${laid.code})` : ""} and no reason was given. Queue the mask-in again.`);
    }
    shapesFile = written(job, "shapes_done.json", OUTSIDE);
    if (!shapesFile) throw new Error("the shapes on his matte were laid and no record was written. Nothing was saved. Queue the mask-in again.");
  }

  // only when the job names a relight's two passes: his take's light brought to the scene's on his own pixels, after
  // the shapes and before the card pass, so every later step (and the proof) reads the relit take. The passes are
  // fetched and held to their sha256 as the take is, and decoded by index beside the take's frames.
  let relightFile = null;
  if (options.relight) {
    const need = takeNeedOf(person, guide.frames);
    await say("progress", { detail: `his take's light to the scene's: fetching the normal and base colour passes and decoding ${need.count} frames of each`, progress: 0.072 });
    const passDirs = { normal: join(job, "relight", "normal"), baseColour: join(job, "relight", "base") };
    const passSaid = {};
    for (const [key, what] of [["normal", "normal"], ["baseColour", "base colour"]]) {
      let file;
      try {
        file = await fetchOne(passes[key], { dir: inputsDir, storageHost });
      } catch (e) {
        throw new Error(`the relight's ${what} pass: ${plain(noLinks(e instanceof Error ? e.message : String(e)), 300)}`);
      }
      // a pass is paired to his take frame by frame, as his matte is: one of another length or another rate would
      // lay the light off him in silence, so it is read as its own file and held to the take's before a frame is decoded
      let read = null;
      try {
        const ran = await runCommand(plateProbeCommand({ ffprobe, file: file.path }), { spawnImpl });
        read = readPlateProbe(ran?.stdout);
      } catch {
        read = null;
      }
      if (!read) throw new Error(`the relight's ${what} pass is not a video whose frames could be counted. A pass is a video asset of this project with one picture for each frame of the take. Check AVT_FFPROBE on the Studio worker if the asset plays. ${AGAIN}`);
      const held = maskInPassHeld({ what, pass: read, take: { frames: made.source.frames, fps: made.source.fps } });
      if (!held.ok) throw new Error(held.error);
      mkdirSync(passDirs[key], { recursive: true });
      try {
        await runCommand(relightPassDecodeCommand({ ffmpeg, passFile: file.path, outDir: passDirs[key], first: need.first, count: need.count }), { spawnImpl });
      } catch (e) {
        throw new Error(`the relight's ${what} pass could not be decoded (${plain(noLinks(e instanceof Error ? e.message : String(e)), 200)}). A pass is a video asset of this project with one picture for each frame of the take. ${AGAIN}`);
      }
      let got = 0;
      while (got < need.count && exists(join(passDirs[key], PLATE_PATTERN(need.first + got)))) got++;
      if (got < need.count) throw new Error(`the relight's ${what} pass has no picture for take frames ${need.first + got} to ${need.last}: the card shows take frames ${need.first} to ${need.last} and only ${got} of them decoded. A pass has the take's own frame count: make it from the whole take, add it to the project and queue the mask-in on it. ${AGAIN}`);
      passSaid[key === "normal" ? "normal" : "base_colour"] = { asset_id: passes[key].assetId.toLowerCase(), sha256: file.sha256, verified: file.verified === true, frames: read.frames, fps: read.fps, width: read.width, height: read.height };
    }
    const asked = options.relight;
    const handedRelight = join(job, "relight.json");
    writeFileSync(
      handedRelight,
      `${JSON.stringify({
        crop: { x: asked.crop_x, y: asked.crop_y },
        take_focal_px: asked.take_focal_px,
        camera_frame: asked.camera_frame,
        self_shade: asked.self_shade,
        head_box: asked.head_box ?? null,
        look: maskInRelightLook(asked),
        sun: { elevation: sun.elevation, azimuth: sun.azimuth, from: "the guide's built set: its plan's sky.sun (elevation and azimuth), the sun the set itself is lit by" },
        passes: passSaid,
      })}\n`,
    );
    await say("progress", { detail: "his take's light to the scene's: his own pixels multiplied by a smooth ratio (nothing of him is generated)", progress: 0.075 });
    const lit = await runBlender(maskInRelightCommand({ python, guideFile, takeDir: made.folder, normalDir: passDirs.normal, baseDir: passDirs.baseColour, relightFile: handedRelight, outFile: join(job, "relight_done.json") }), {
      spawnImpl,
      env: buildEnv(env, { ffmpeg, tmp }),
      timeoutMs,
      late: `his take's light was not brought to the scene's in ${Math.round(timeoutMs / 60000)} minutes and the job was stopped. Queue it again.`,
      noStart: "Check AVT_BLENDER_PYTHON on the Studio worker (it needs numpy and OpenCV), then queue the mask-in again.",
    }).catch((e) => {
      throw new Error(String(e instanceof Error ? e.message : e).replace(/^Blender could not start/, "The worker's Python could not start"));
    });
    for (const line of maskInSaid(lit.stdout)) await say("mask_in", { detail: line });
    if (lit.code !== 0 || readBuildResult(lit.stdout)?.ok !== true) {
      throw new Error(maskInReason(lit.stderr) || `his take's light was not brought to the scene's${lit.code ? ` (exit ${lit.code})` : ""} and no reason was given. Queue the mask-in again.`);
    }
    relightFile = written(job, "relight_done.json", OUTSIDE);
    if (!relightFile) throw new Error("his take's light was worked on and no record was written. Nothing was saved. Queue the mask-in again.");
  }
  // only when the job asks to match the scene: where each number came from, for the composite's report
  let matchFile = null;
  if (match) {
    matchFile = join(job, "match.json");
    writeFileSync(matchFile, `${JSON.stringify(match)}\n`);
    for (const line of match.warnings.slice(0, 3)) await say("mask_in", { detail: plain(line, 300) });
  }

  await say("progress", { detail: `rendering ${person.name}'s card alone through ${handed.name || "the guide"}'s camera: ${guide.frames} frames at ${width} by ${height}`, progress: 0.08 });
  // The scripts make the middle of the job: the card pass is 0.08 to 0.55 of it (to 0.4 when the shadow pass
  // follows it, which is 0.4 to 0.55), the composite 0.55 to 0.84.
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
  const card = await runBlender(maskInCardCommand({ blender, guideFile, cardsFile, outDir: cardDir }), { ...runs, onProgress: progressIn(0.08, shadowAsked ? 0.32 : 0.47), noStart: "Check AVT_BLENDER on the Studio worker, then queue the mask-in again." });
  await Promise.all(sent);
  if (card.code !== 0 || readBuildResult(card.stdout)?.ok !== true) {
    throw new Error(maskInReason(card.stderr) || `his card's render stopped${card.code ? ` (exit ${card.code})` : ""} and gave no reason. Queue the mask-in again; if it stops again, read the worker's log on the Studio.`);
  }
  if (!written(job, join("card", "card.json"), OUTSIDE)) throw new Error("his card's render finished and wrote no record. Nothing was saved. Queue the mask-in again.");

  // only when the finish asks for it: his shadow, as a factor, on one ground plane at his contact, from the plan's sun
  let shadowDir = null;
  if (shadowAsked) {
    await say("progress", { detail: `his shadow: one ground plane at his contact lit by the set plan's sun, his matte as the caster, ${guide.frames} frames`, progress: 0.4 });
    shadowDir = join(job, "shadow");
    const cast = await runBlender(maskInShadowCommand({ blender, guideFile, cardsFile, outDir: shadowDir, soft: options.finish.shadow_soft, elevation: sun?.elevation, azimuth: sun?.azimuth }), {
      ...runs,
      onProgress: progressIn(0.4, 0.15),
      noStart: "Check AVT_BLENDER on the Studio worker, then queue the mask-in again.",
    });
    await Promise.all(sent);
    if (cast.code !== 0 || readBuildResult(cast.stdout)?.ok !== true) {
      throw new Error(maskInReason(cast.stderr) || `his shadow's render stopped${cast.code ? ` (exit ${cast.code})` : ""} and gave no reason. Queue the mask-in again; if it stops again, read the worker's log on the Studio.`);
    }
    if (!written(job, join("shadow", "shadow.json"), OUTSIDE)) throw new Error("his shadow's render finished and wrote no record. Nothing was saved. Queue the mask-in again.");
  }

  await say("progress", { detail: "laying him over the plate, frame by frame", progress: 0.55 });
  const comp = await runBlender(maskInCompCommand({ python, cardDir, plateDir, conformFile, inputsFile, outDir: job, ffmpeg, finish: options.finish, shadowDir, shapesFile, relightFile, matchFile, ...(occluderDir ? { occluderDir, occluder: { feather: options.occluder.feather, dilate: options.occluder.dilate } } : {}) }), {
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
  return { maskIn: { report, files, take: { ...made.source, ...(derived ? { derived_from: derived } : {}) }, plate: plateSource, ...(occluderSource ? { occluder: occluderSource } : {}) }, ...(copy ? { songCopy: copy } : {}) };
}
