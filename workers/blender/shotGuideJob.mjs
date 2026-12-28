// Render one shot's guide clip (method "shot-guide", SQL queue_shot_guide). $0. Blender, headless; no generation.
//
// A shot guide is a shot's camera move and blocking rendered from a built set (README.md, "A shot guide"). The
// claim hands the guide's spec and the set's plan (each read by AVT from its own row), one signed upload link per
// file this job makes, for each take card a signed read link to its take and to its matte and, when the shot has
// a song slot, the song for the review copy. This module checks the spec and the plan again, fetches each card's
// two files, decodes the frames the card shows, checks every one is a picture with a matte, runs the one
// allowlisted command (allowlist.mjs shotGuideCommand: Blender on shot_guide.py), makes the silent clip the way
// every review file is made, and uploads the clip, the report and three stills. The job row cannot add an
// argument, a path, a size or a sample count. What comes back for `complete` is the report and each file's hash
// and size; AVT checks the report against the spec.
//
// THE SET IS BUILT FROM ITS PLAN, not opened from the set's stored set.blend. The plan is data this module has
// just checked; a .blend is a program-shaped file from Storage that Blender would have to parse. A guide also
// reads no texture file: every pbr material is drawn as its flat colour.
//
// A GUIDE MAY LEAVE OUT top-level objects of the plan, by name (set.leave_out), from its own render only. The names
// are held to the plan here, before a take is fetched or Blender starts: one the plan does not have stops the job
// and is listed. The script (shot_guide.py) asks again and draws the set without them. Nothing is left out unless
// the guide names it, and the plan is not changed.
//
// A TAKE CARD's picture comes from AVT and from nowhere else. The guide names two assets of the project: the take
// (a video) and its matte (a second video, the take's matte as a grey picture, white where he is, frame for
// frame). AVT checks whose they are and signs a link to each when the job is claimed (edit-render-worker-api).
// This module fetches the two the way every worker job fetches a take (takeSync.mjs fetchInput: into the worker's
// input cache, held to the sha256 on the asset row), counts their frames, stops when the two counts differ, and
// decodes only the frames the card shows into this job's own folder with one fixed command (allowlist.mjs
// takeDecodeCommand). No folder on the Studio or the T7 is read: a guide cannot name one. A signed link is never
// written to a log, a report or a row. Nothing of a take is uploaded but what the camera sees of it in the
// guide's own frames.
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TAKE_SIDE_MAX, plateProbeCommand, readPlateProbe, readTakeProbe, shotGuideCommand, takeDecodeCommand, takeProbeCommand } from "./allowlist.mjs";
import { pictureSize, runBlender, written } from "./setBuild.mjs";
import { validatePlan } from "./setPlan.mjs";
import { GUIDE_FPS, guideSize, guideStills, guideVerdict, leaveOutFromPlan, leaveOutOf, leftOutWords, takeCardsOf, takeFramesOf, takeNeedOf, validateGuide } from "./shotGuide.mjs";
import { buildEnv, lastReason, readBuildResult, uploadUrlOk } from "./subject3d.mjs";
import { fetchInput, inputCacheDir, signedUrlOk, storageHostOf } from "./takeSync.mjs";

export const SHOT_GUIDE_METHOD = "shot-guide";
/** Said in `can` with every claim: AVT hands a shot guide only to a worker whose code has this file. */
export const SHOT_GUIDE_CAN = "shot_guide";
/**
 * Said in `can` as well: this worker's code reads a guide's set.leave_out (the top-level objects of the plan a guide
 * leaves out of its own render). AVT hands a guide whose spec carries the list, or a mask-in through such a guide, only to a
 * worker that says this: an older worker's check refuses the field.
 */
export const SHOT_GUIDE_LEAVE_OUT_CAN = "shot_guide_leave_out";
/**
 * Said in `can` as well: this worker's code reads a guide's props (plain solids, still or keyed along a path), and
 * shot_guide.py builds and keys them. AVT hands a guide whose spec carries props, or a mask-in through such a guide,
 * only to a worker that says this: an older worker's check refuses the field.
 */
export const SHOT_GUIDE_PROPS_CAN = "shot_guide_props";
export const SHOT_GUIDE_TIMEOUT_MS = 90 * 60 * 1000;
export const GUIDE_REPORT_MAX_BYTES = 2 * 1024 * 1024;
/** A take frame's longer side, at most (allowlist.mjs): a file that says more is refused before a frame is decoded. */
export { TAKE_SIDE_MAX };
export const TAKE_PATTERN = (n) => `f_${String(n).padStart(4, "0")}.png`;
const PROGRESS_EVERY_MS = 2000;
const REASON_MAX_CHARS = 500;
const AGAIN = "Change the guide, save it and queue it again.";
const OUTSIDE = "the render wrote a file outside its own folder. Nothing was saved. Queue the guide again.";
const PNG_RGBA = 6;

const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const plain = (text, max) => String(text ?? "").replace(/\p{Cc}+/gu, " ").trim().slice(0, max);
/** A reason with no link in it: a signed link is a key, and a reason is written to the job's log. */
const noLinks = (text) => String(text ?? "").replace(/https?:\/\/\S+/gi, "[link]");

/**
 * The take and the matte a claim hands for each take card of a checked guide. Each has to be the asset the guide
 * names for that card, signed from this project's Storage. Pure. Returns { ok, takes: [{ person, take, matte }] }
 * in the guide's order, or { ok: false, error }.
 */
export function takeCardInputs(claim, guide, storageHost = null) {
  const handed = Array.isArray(claim?.takes) ? claim.takes : [];
  const takes = [];
  for (const person of takeCardsOf(guide)) {
    const entry = handed.find((t) => isRecord(t) && t.card === person.name);
    const file = (input, id) => (isRecord(input) && typeof input.assetId === "string" && input.assetId.toLowerCase() === id.toLowerCase() && signedUrlOk(input.signedUrl, storageHost) ? input : null);
    const take = file(entry?.take, person.take_asset_id);
    const matte = file(entry?.matte, person.matte_asset_id);
    if (!take || !matte) {
      return { ok: false, error: `the claim did not hand ${person.name}'s take and its matte, each the asset the guide names and each signed from this project's Storage. Queue the guide again.` };
    }
    takes.push({ person, take: { ...take, role: "take" }, matte: { ...matte, role: "matte" } });
  }
  return { ok: true, takes };
}

/**
 * What a claim hands a shot guide, checked: the spec and the plan each pass their check, the spec is for the set
 * and the plan revision that were handed, there is a signed place in this project's Storage for the clip, the
 * report and the three stills, and every take card has its take and its matte (takeCardInputs). Pure. Returns
 * { ok, guide, plan, name, counts, uploads, takes } or { ok: false, error }.
 */
export function shotGuideInputs(claim, storageHost = null) {
  const guide = claim?.guide;
  const set = claim?.set;
  if (!isRecord(guide) || !isRecord(guide.spec)) return { ok: false, error: "the claim handed no guide. Queue it again." };
  if (!isRecord(set) || !isRecord(set.plan)) return { ok: false, error: "the claim handed no plan for this guide's set. Queue the guide again." };
  const checked = validateGuide(guide.spec);
  if (!checked.ok) return { ok: false, error: `the guide does not pass its check: ${checked.errors.slice(0, 3).join("; ")}. ${AGAIN}` };
  const plan = validatePlan(set.plan);
  if (!plan.ok) return { ok: false, error: `the set's plan does not pass its check: ${plan.errors.slice(0, 3).join("; ")}. Change the plan on Setup and save it, then save the guide for the new plan.` };
  if (typeof set.id !== "string" || set.id.toLowerCase() !== guide.spec.set.id.toLowerCase()) return { ok: false, error: "the claim handed a different set from the one the guide names. Queue the guide again." };
  if (set.planRevision !== guide.spec.set.plan_revision) {
    return { ok: false, error: `the guide was written for revision ${guide.spec.set.plan_revision} of the set's plan and the claim handed revision ${plain(set.planRevision, 12)}. Save the guide for the plan as it is now, then queue it again.` };
  }
  // what the guide leaves out of its set has to be in the plan: a name the plan does not have is never passed over
  const left = leaveOutFromPlan(guide.spec, set.plan);
  if (!left.ok) return { ok: false, error: left.error };
  const ups = claim?.uploads;
  const link = (up) => (isRecord(up) && uploadUrlOk(up.signedUrl, storageHost) ? up.signedUrl : null);
  const clip = link(ups?.clip);
  const report = link(ups?.report);
  if (!clip || !report) return { ok: false, error: "the claim did not sign a place in this project's Storage for the clip and the report. Queue the guide again." };
  const wanted = guideStills(checked.counts.frames);
  const given = Array.isArray(ups?.stills) ? ups.stills : [];
  const stills = [];
  for (let i = 0; i < wanted.length; i++) {
    const url = link(given[i]);
    if (given.length !== wanted.length || !url || given[i].label !== wanted[i].label) return { ok: false, error: "the claim did not sign a place in this project's Storage for the three stills. Queue the guide again." };
    stills.push({ ...wanted[i], signedUrl: url });
  }
  const cards = takeCardInputs(claim, guide.spec, storageHost);
  if (!cards.ok) return cards;
  return { ok: true, guide: guide.spec, plan: set.plan, name: plain(guide.name ?? guide.spec.name, 80), counts: checked.counts, uploads: { clip, report, stills }, takes: cards.takes };
}

function headOf(file, bytes = 32) {
  const fd = openSync(file, "r");
  try {
    const buffer = Buffer.alloc(bytes);
    const got = readSync(fd, buffer, 0, bytes, 0);
    return buffer.subarray(0, got);
  } finally {
    closeSync(fd);
  }
}

/**
 * Every take frame a card will show, checked on disk after the decode and before Blender starts: it is there, it
 * is a PNG, it has a matte (RGBA, 8 or 16 bits), its size is sane and it is the size of the card's first frame.
 * Returns { ok, folder, width, height, frames } or { ok: false, error }. Reads 32 bytes of each file.
 */
export function checkTakeFrames(person, folder, frames, { exists = existsSync, head = headOf } = {}) {
  const wanted = [...new Set(takeFramesOf(person, frames))];
  let size = null;
  for (const number of wanted) {
    const name = TAKE_PATTERN(number);
    const file = join(folder, name);
    if (!exists(file)) return { ok: false, error: `${person.name}: take frame ${number} was not decoded from the take (${name}). The guide shows take frames ${person.start_frame} and on; check the take has them. ${AGAIN}` };
    let data;
    try {
      data = head(file);
    } catch {
      return { ok: false, error: `${person.name}: take frame ${name} could not be read. ${AGAIN}` };
    }
    const picture = pictureSize(data);
    if (!picture || picture.kind !== "png" || picture.width < 2 || picture.height < 2) return { ok: false, error: `${person.name}: take frame ${name} is not a PNG picture. ${AGAIN}` };
    if (data[25] !== PNG_RGBA || ![8, 16].includes(picture.depth)) return { ok: false, error: `${person.name}: take frame ${name} has no matte: a card's frames are RGBA, the take's own pixels with its matte as the alpha. Queue the guide again; if it stops again, read the worker's log on the Studio.` };
    if (Math.max(picture.width, picture.height) > TAKE_SIDE_MAX) return { ok: false, error: `${person.name}: take frame ${name} is ${picture.width} by ${picture.height}; ${TAKE_SIDE_MAX} pixels is the most a side may be. ${AGAIN}` };
    if (size && (size.width !== picture.width || size.height !== picture.height)) return { ok: false, error: `${person.name}: take frame ${name} is ${picture.width} by ${picture.height} and the first one is ${size.width} by ${size.height}. ${AGAIN}` };
    size = size ?? { width: picture.width, height: picture.height };
  }
  return { ok: true, folder, width: size.width, height: size.height, frames: wanted.length };
}

/**
 * One take card's frames, fetched from AVT and decoded into `folder`. The take and its matte are each fetched the
 * way every job fetches a take, their frames are counted, and only the frames the card shows are decoded, at the
 * take's own size. Stops, with the two numbers, when the take and the matte do not have the same count of frames:
 * a matte is paired to its take frame by frame, so a matte of another cut would put the wrong outline on him.
 * Returns { folder, source } where `source` is what the two files were (no link, no path). Throws a plain sentence.
 *
 * Two things a mask-in asks for and a shot guide does not. `readColour` reads the take's colour tags with the
 * probe (source.colour: { space, range }). `beforeDecode(is)` is called with what the two probes read, before a
 * frame is decoded: it may throw to stop the job in words, and it may return { matrix } to name the matrix an
 * untagged take is read with. Left out, the decode is the one a shot guide has always run.
 */
export async function decodeTakeCard(entry, { frames, folder, ffmpeg, ffprobe, dir, storageHost = null, fetchOne = fetchInput, runCommand, spawnImpl = spawn, exists = existsSync, readColour = false, beforeDecode = null } = {}) {
  const { person } = entry;
  const name = person.name;
  const fetched = {};
  for (const role of ["take", "matte"]) {
    try {
      fetched[role] = await fetchOne(entry[role], { dir, storageHost });
    } catch (e) {
      throw new Error(`${name}: ${plain(noLinks(e instanceof Error ? e.message : String(e)), 300)}`);
    }
  }
  const is = {};
  for (const role of ["take", "matte"]) {
    let read = null;
    try {
      const withColour = readColour && role === "take";
      const ran = await runCommand((withColour ? plateProbeCommand : takeProbeCommand)({ ffprobe, file: fetched[role].path }), { spawnImpl });
      read = (withColour ? readPlateProbe : readTakeProbe)(ran?.stdout);
    } catch {
      read = null;
    }
    if (!read) throw new Error(`${name}: the ${role} asset is not a video whose frames could be counted. A take card's take and its matte are each a video asset of the project. Check AVT_FFPROBE on the Studio worker if the asset plays. ${AGAIN}`);
    is[role] = read;
  }
  if (is.take.frames !== is.matte.frames) {
    throw new Error(`${name}: the take has ${is.take.frames} frames and its matte has ${is.matte.frames}. A matte is paired to its take frame by frame, so the two must be the same cut: make the matte from this very take file, add it to the project and name it in the guide. ${AGAIN}`);
  }
  const need = takeNeedOf(person, frames);
  if (need.last > is.take.frames) throw new Error(`${name}: the guide shows take frames ${need.first} to ${need.last}, and the take has ${is.take.frames} frames. ${AGAIN}`);
  if (Math.max(is.take.width, is.take.height) > TAKE_SIDE_MAX) throw new Error(`${name}: the take is ${is.take.width} by ${is.take.height}; ${TAKE_SIDE_MAX} pixels is the most a side may be. ${AGAIN}`);
  // a mask-in's own checks on what the probes read: they stop the job here, before a frame is decoded
  const told = beforeDecode ? await beforeDecode(is) : null;
  mkdirSync(folder, { recursive: true });
  try {
    await runCommand(takeDecodeCommand({ ffmpeg, takeFile: fetched.take.path, matteFile: fetched.matte.path, outDir: folder, first: need.first, count: need.count, width: is.take.width, height: is.take.height, ...(told?.matrix ? { matrix: told.matrix } : {}) }), { spawnImpl });
  } catch (e) {
    throw new Error(`${name}: the take's frames could not be decoded (${plain(noLinks(e instanceof Error ? e.message : String(e)), 200)}). Check AVT_FFMPEG on the Studio worker, then queue the guide again.`);
  }
  // the probe counts packets; a file cut with an edit list counts frames that never play, and the decode ends early
  let got = 0;
  while (got < need.count && exists(join(folder, TAKE_PATTERN(need.first + got)))) got++;
  if (got < need.count) {
    throw new Error(`${name}: the card shows take frames ${need.first} to ${need.last} (${need.count} frames) and only ${got} of them decoded${got ? `, to take frame ${need.first + got - 1}` : ""}. The take's file counts ${is.take.frames} frames and its matte ${is.matte.frames}, but fewer play: a file cut with an edit list counts frames it never shows. Export the take again as a plain file with every frame shown, make its matte from that file, add both to the project and name them in the guide. ${AGAIN}`);
  }
  const checked = checkTakeFrames(person, folder, frames, { exists });
  if (!checked.ok) throw new Error(checked.error);
  const fileOf = (role, id) => ({ asset_id: id, sha256: fetched[role].sha256, verified: fetched[role].verified === true });
  return {
    folder,
    source: { name, take: fileOf("take", person.take_asset_id), matte: fileOf("matte", person.matte_asset_id), frames: is.take.frames, fps: is.take.fps, width: checked.width, height: checked.height, ...(readColour ? { colour: is.take.colour ?? { space: null, range: null }, matte_fps: is.matte.fps } : {}), matte_width: is.matte.width, matte_height: is.matte.height },
  };
}

/** The script's own reason: its sentence is looked for first, since Blender writes its own lines after it. */
export function guideReason(stderr) {
  const lines = String(stderr ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const own = lines.reverse().find((l) => l.startsWith("The guide was not rendered:"));
  return own ? plain(own, REASON_MAX_CHARS) : lastReason(stderr);
}

/** The report the script wrote, read and held to a sane size and to the guide's own frame count and size. Throws with a plain sentence. */
export function readGuideReport(file, guide, { read = readFileSync, stat = statSync } = {}) {
  if (stat(file).size > GUIDE_REPORT_MAX_BYTES) throw new Error("the render wrote a report far larger than a guide's report is. Nothing was saved. Queue the guide again.");
  let report;
  try {
    report = JSON.parse(read(file, "utf8"));
  } catch {
    throw new Error("the render wrote a report that could not be read. Nothing was saved. Queue the guide again.");
  }
  const [width, height] = guideSize(guide);
  if (!isRecord(report) || report.rendered !== true || report.frames !== guide.frames || report.width !== width || report.height !== height) {
    throw new Error("the render wrote a report that is not of this guide's frames at this guide's size. Nothing was saved. Update the worker on the Studio (pull and restart), then queue the guide again.");
  }
  return report;
}

/**
 * The whole job after the claim. `say` writes a progress line. Returns the body for the API's `complete`.
 * Throws with a plain sentence when the guide does not pass, a take or its matte cannot be fetched or read, the
 * two do not have the same count of frames, a take frame is missing, Blender stops, or a file is missing.
 *
 * `uploadFile(signedUrl, file, contentType)` puts one file where the claim signed and answers { sha256, bytes }.
 * `reviewArgv` and `runCommand` are the worker's own silent review encode and its command runner (worker.mjs
 * silentReviewArgv and spawnCommand): the guide's clip is made the way every other review file is.
 * `songCopy({ review, frames, fps })` is the worker's own song review copy step (worker.mjs songReviewCopy, with
 * the song this claim handed): it never throws, and answers what `complete` is told about the copy, or null.
 * `fetchOne` fetches one signed file (takeSync.mjs fetchInput) into `dir`, the worker's input cache; with no cache
 * folder set, a take is fetched into this job's own folder. `workDir` is this job's own scratch folder: the caller
 * removes it afterwards, the decoded take frames with it.
 */
export async function runShotGuide(
  claim,
  {
    say = async () => {},
    blender,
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
    timeoutMs = SHOT_GUIDE_TIMEOUT_MS,
    progressEveryMs = PROGRESS_EVERY_MS,
    now = Date.now,
  } = {},
) {
  if (!workDir) throw new Error("the worker gave this render no folder to work in. Restart the Studio worker, then queue the guide again.");
  if (typeof blender !== "string" || !blender) throw new Error("the worker does not know where Blender is. Set AVT_BLENDER on the Studio worker, then queue the guide again.");
  // all of these are needed at the very end: find out now, not after the render
  if (!uploadFile) throw new Error("this worker has no upload step for a guide's files. Update the Studio worker, then queue the guide again.");
  if (!reviewArgv || !runCommand) throw new Error("this worker has no step that makes a guide's clip. Update the Studio worker, then queue the guide again.");
  const handed = shotGuideInputs(claim, storageHost);
  if (!handed.ok) throw new Error(handed.error);
  const { guide } = handed;

  mkdirSync(workDir, { recursive: true });
  const job = realpathSync(workDir);
  const tmp = join(job, "tmp");
  mkdirSync(tmp, { recursive: true });
  const planFile = join(job, "plan.json");
  const guideFile = join(job, "guide.json");
  writeFileSync(planFile, `${JSON.stringify(handed.plan)}\n`);
  writeFileSync(guideFile, `${JSON.stringify(guide)}\n`);

  // the take cards first: a take that cannot be fetched or read stops the job here, before the set is built
  let cardsFile = null;
  const sources = [];
  if (handed.takes.length > 0) {
    const folders = {};
    for (const [i, entry] of handed.takes.entries()) {
      await say("progress", { detail: `${entry.person.name}: fetching the take and its matte from AVT, and decoding ${takeNeedOf(entry.person, guide.frames).count} frames`, progress: 0.01 });
      const made = await decodeTakeCard(entry, {
        frames: guide.frames,
        folder: join(job, "takes", String(i + 1).padStart(2, "0")),
        ffmpeg,
        ffprobe,
        dir: dir || join(job, "inputs"),
        storageHost,
        fetchOne,
        runCommand,
        spawnImpl,
        exists,
      });
      folders[entry.person.name] = made.folder;
      sources.push(made.source);
    }
    cardsFile = join(job, "cards.json");
    writeFileSync(cardsFile, `${JSON.stringify(folders)}\n`);
  }

  const [width, height] = guideSize(guide);
  const who = `${handed.counts.stand_ins} stand-in${handed.counts.stand_ins === 1 ? "" : "s"}, ${handed.counts.take_cards} take card${handed.counts.take_cards === 1 ? "" : "s"}`;
  await say("progress", { detail: `rendering ${handed.name || "the guide"}: ${guide.frames} frames at ${width} by ${height}, ${handed.counts.keys} camera keys, ${who}`, progress: 0.02 });
  // The script's own 0..1 is the middle of the job: the clip, the song copy and the uploads come after it.
  const sent = [];
  let lastSent = -Infinity;
  const onProgress = ({ progress, words }) => {
    const at = now();
    if (at - lastSent < progressEveryMs) return;
    lastSent = at;
    sent.push(Promise.resolve(say("progress", { detail: words || "rendering", progress: 0.02 + 0.8 * progress })).catch(() => {}));
  };
  const argv = shotGuideCommand({ blender, planFile, guideFile, outDir: job, cardsFile });
  const ran = await runBlender(argv, {
    spawnImpl,
    env: buildEnv(env, { ffmpeg, tmp }),
    onProgress,
    timeoutMs,
    late: `the guide did not finish rendering in ${Math.round(timeoutMs / 60000)} minutes and was stopped. Queue it again; if it stops again, give it fewer frames.`,
    noStart: "Check AVT_BLENDER on the Studio worker, then queue the guide again.",
  });
  // a progress line still on its way must land before `complete`, or it would set the finished job back
  await Promise.all(sent);

  const result = readBuildResult(ran.stdout);
  if (ran.code !== 0 || result?.ok !== true) {
    const why = guideReason(ran.stderr);
    throw new Error(why || `the guide's render stopped${ran.code ? ` (exit ${ran.code})` : ""} and gave no reason. Queue it again; if it stops again, read the worker's log on the Studio.`);
  }
  const reportFile = written(job, "report.json", OUTSIDE);
  if (!reportFile) throw new Error("the render finished and wrote no report. Nothing was saved. Queue the guide again.");
  const report = readGuideReport(reportFile, guide);
  const framesDir = written(job, "frames", OUTSIDE);
  const frames = framesDir ? readdirSync(framesDir).filter((n) => /^f_\d{4}\.png$/.test(n)).length : 0;
  if (!framesDir || frames !== guide.frames) throw new Error(`the render wrote ${frames} of the guide's ${guide.frames} frames. Nothing was saved. Queue the guide again.`);
  const stills = [];
  for (const still of handed.uploads.stills) {
    const file = written(job, still.file, OUTSIDE);
    if (!file) throw new Error(`the render finished and wrote no ${still.label} still. Nothing was saved. Queue the guide again.`);
    stills.push({ ...still, path: file });
  }

  await say("progress", { detail: "making the guide's clip", progress: 0.84 });
  const clip = join(job, "guide.mp4");
  const encode = reviewArgv(ffmpeg, { kind: "png", dir: framesDir, pattern: "f_%04d.png", start: 1 }, clip, { fps: GUIDE_FPS });
  if (!encode.includes("-an")) throw new Error("the guide's clip must be silent: the song goes on its review copy, never on the clip itself. Update the Studio worker, then queue the guide again.");
  try {
    await runCommand(encode, { spawnImpl });
  } catch (e) {
    throw new Error(`the guide's clip could not be made (${plain(e instanceof Error ? e.message : String(e), 200)}). Nothing was saved. Check AVT_FFMPEG on the Studio worker, then queue the guide again.`);
  }
  if (!written(job, "guide.mp4", OUTSIDE)) throw new Error("the guide's clip was not written. Nothing was saved. Queue the guide again.");

  const send = async (what, url, file, contentType) => {
    try {
      const sentFile = await uploadFile(url, file, contentType);
      return { sha256: sentFile.sha256, bytes: sentFile.bytes };
    } catch (e) {
      throw new Error(`${what} could not be sent to AVT (${plain(e instanceof Error ? e.message : String(e), 200)}). Nothing was saved. Queue the guide again.`);
    }
  };
  await say("progress", { detail: "sending the clip, the report and the stills to AVT", progress: 0.9 });
  const files = {
    clip: await send("the guide's clip", handed.uploads.clip, clip, "video/mp4"),
    report: await send("the report", handed.uploads.report, reportFile, "application/json"),
    stills: [],
  };
  for (const still of stills) files.stills.push({ label: still.label, frame: still.frame, ...(await send(`the ${still.label} still`, still.signedUrl, still.path, "image/png")) });
  // The clip is made and uploaded. The song copy is a second file, and nothing here waits on it to keep the clip:
  // a copy that is not made is one line in the job's log.
  const copy = songCopy ? await songCopy({ review: clip, frames: guide.frames, fps: GUIDE_FPS }) : null;
  const verdict = guideVerdict(report);
  for (const line of verdict.lines.slice(0, 6)) await say("guide", { detail: plain(line, 300) });
  // not a warning: what the guide asked to be left out of its set, and how many drawn objects that was
  const leftOut = leaveOutOf(guide);
  if (leftOut.length > 0) await say("guide", { detail: plain(leftOutWords(leftOut, isRecord(report.set) && isRecord(report.set.left_out) ? report.set.left_out.objects : null), 300) });
  return { guide: { report, files, ...(sources.length ? { takes: sources } : {}) }, ...(copy ? { songCopy: copy } : {}) };
}
