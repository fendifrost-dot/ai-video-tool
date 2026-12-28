// Verified Blender methods the Mac Studio worker may run.
// Argv is built here from the method and from relative paths. A job row cannot add a command.
// Song audio is never an input to a command planned here: no render, pass or finish reads it. The Studio's
// finish_rap.sh and perfmatch_rap.py are not in this list: one muxes the song, the other grades his face and
// scalp. The finish itself is crane_finish.py, which ships with AVT, takes no audio and makes no face sheet; it
// runs only when a shot switches it on.
// The one place the song is read is outside this list: after a crane job's silent review is uploaded, the worker
// writes a second file with the song under the same pictures (songCopy.mjs). The song comes signed from AVT with
// the claim, never from a path in a job row. The crane plan gives that step its picture count (`frames`).

import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BOUNDS, CAMERA_ROW_EMPTY, FINISH_CHAIN, FINISH_FIELDS, FINISH_NEEDS_PPM, HIS_SIZE_PARTIAL, finishNeedsPpm, keysArgument, normalizeEase, plainNumber, readSceneGain } from "./craneMove.mjs";

const PATH_RE = /^[A-Za-z0-9_./+-]{1,240}$/;

function frameLaunchPath() {
  try {
    return fileURLToPath(new URL("./crane_launch.py", import.meta.url));
  } catch {
    return join(process.cwd(), "workers/blender/crane_launch.py");
  }
}

/** The step that turns a front-view relief into one shot's relief. It ships with AVT, beside the set. */
export function reliefScriptPath() {
  try {
    return fileURLToPath(new URL("./subject3d_relief.py", import.meta.url));
  } catch {
    return join(process.cwd(), "workers/blender/subject3d_relief.py");
  }
}

/** The finish of a crane render (the chain's step 11). It ships with AVT, beside the set. */
export function finishScriptPath() {
  try {
    return fileURLToPath(new URL("./crane_finish.py", import.meta.url));
  } catch {
    return join(process.cwd(), "workers/blender/crane_finish.py");
  }
}

/** The script that builds a set as real geometry from a plan (method "set-build"). It ships with AVT. */
export function setBuildScriptPath() {
  try {
    return fileURLToPath(new URL("./set_build.py", import.meta.url));
  } catch {
    return join(process.cwd(), "workers/blender/set_build.py");
  }
}

/**
 * The two sizes a set build renders its check pictures at. The job row says only "preview" or not: it cannot
 * name a size, a sample count, an engine or a device.
 */
export const SET_BUILD_SIZES = Object.freeze({
  preview: Object.freeze({ pct: 50, samples: 16 }),
  full: Object.freeze({ pct: 100, samples: 32 }),
});

/**
 * The one command of a set build: Blender, headless, on set_build.py. Built here from local paths the worker
 * made itself (the plan it wrote from the claim, this job's own folder and, when the plan names texture files,
 * the record of where the worker put each one). The job row supplies no argument.
 */
export function setBuildCommand({ blender, planFile, outDir, preview = true, texturesFile = null } = {}) {
  for (const [what, value] of [["blender", blender], ["planFile", planFile], ["outDir", outDir], ...(texturesFile === null ? [] : [["texturesFile", texturesFile]])]) {
    if (typeof value !== "string" || !value.startsWith("/")) throw new Error(`the set build needs an absolute ${what} path`);
  }
  const size = preview === false ? SET_BUILD_SIZES.full : SET_BUILD_SIZES.preview;
  return [
    blender,
    "--python-exit-code", "1",
    "-b",
    "--factory-startup",
    "-P", setBuildScriptPath(),
    "--",
    "--plan", planFile,
    "--out", outDir,
    ...(texturesFile === null ? [] : ["--textures", texturesFile]),
    "--pct", String(size.pct),
    "--samples", String(size.samples),
  ];
}

/** The script that renders one shot's guide clip from a built set's plan (method "shot-guide"). It ships with AVT. */
export function shotGuideScriptPath() {
  try {
    return fileURLToPath(new URL("./shot_guide.py", import.meta.url));
  } catch {
    return join(process.cwd(), "workers/blender/shot_guide.py");
  }
}

/** The samples a guide's frames are rendered with. The job row cannot name a sample count, an engine or a device. */
export const SHOT_GUIDE_SAMPLES = 16;

/**
 * The one command of a shot guide: Blender, headless, on shot_guide.py. Built here from local paths the worker
 * made itself (the plan and the guide it wrote from the claim, this job's own folder and, when the guide has a
 * take card, the record of which folder of this job each card's frames were decoded into). The job row supplies
 * no argument, and the frame's size comes from the guide, which names one of two fixed sizes.
 */
export function shotGuideCommand({ blender, planFile, guideFile, outDir, cardsFile = null } = {}) {
  for (const [what, value] of [["blender", blender], ["planFile", planFile], ["guideFile", guideFile], ["outDir", outDir], ...(cardsFile === null ? [] : [["cardsFile", cardsFile]])]) {
    if (typeof value !== "string" || !value.startsWith("/")) throw new Error(`the shot guide needs an absolute ${what} path`);
  }
  return [
    blender,
    "--python-exit-code", "1",
    "-b",
    "--factory-startup",
    "-P", shotGuideScriptPath(),
    "--",
    "--plan", planFile,
    "--guide", guideFile,
    "--out", outDir,
    ...(cardsFile === null ? [] : ["--cards", cardsFile]),
    "--samples", String(SHOT_GUIDE_SAMPLES),
  ];
}

/**
 * A take frame's longer side, at most. His takes are 2160 by 3840; a file that says more is refused before a frame
 * of it is decoded. The worst case this allows is in README.md ("A shot guide", "What a take card costs").
 */
export const TAKE_SIDE_MAX = 3840;
/** The most take frames one card decodes: a guide's own most frames. */
const TAKE_DECODE_MAX = 480;
const TAKE_FRAME_MAX = 99_999;

const absolute = (value) => typeof value === "string" && value.startsWith("/") && !value.includes("\0");
const wholeIn = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

/**
 * The one command that reads what a take card's video is: ffprobe, which counts the picture stream's packets
 * without decoding them and says its size, its frame rate and any turn the file asks a player to make. The file is one the worker
 * fetched from AVT itself. Nothing from a job row is in it.
 */
export function takeProbeCommand({ ffprobe, file } = {}) {
  if (typeof ffprobe !== "string" || ffprobe === "") throw new Error("the take probe needs ffprobe");
  if (!absolute(file)) throw new Error("the take probe needs an absolute file path");
  return [ffprobe, "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=codec_type,width,height,avg_frame_rate,nb_read_packets:stream_side_data=rotation", "-of", "json", file];
}

/**
 * What takeProbeCommand printed, read: { frames, width, height, fps } with the size as a player shows it (a file
 * that asks for a quarter turn has its sides swapped), or null when it is not one picture stream that could be
 * counted. `frames` is a count of packets: a file cut with an edit list can count frames that never play, which
 * the decode finds (shotGuideJob.mjs decodeTakeCard). `fps` is the file's average frame rate, or null when the
 * file does not give one that reads.
 */
export function readTakeProbe(stdout) {
  let parsed;
  try {
    parsed = JSON.parse(String(stdout ?? ""));
  } catch {
    return null;
  }
  const stream = Array.isArray(parsed?.streams) ? parsed.streams[0] : null;
  if (!stream || stream.codec_type !== "video") return null;
  const frames = Number(stream.nb_read_packets);
  const { width, height } = stream;
  if (!wholeIn(frames, 1, 10_000_000) || !wholeIn(width, 2, 65_535) || !wholeIn(height, 2, 65_535)) return null;
  const turns = (Array.isArray(stream.side_data_list) ? stream.side_data_list : []).map((d) => Number(d?.rotation)).filter((r) => Number.isFinite(r));
  const quarter = turns.some((r) => Math.abs(Math.round(r)) % 180 === 90);
  const rate = /^(\d{1,9})\/(\d{1,9})$/.exec(String(stream.avg_frame_rate ?? ""));
  const perSecond = rate && Number(rate[2]) > 0 ? Number(rate[1]) / Number(rate[2]) : 0;
  const fps = perSecond >= 1 && perSecond <= 1000 ? Math.round(perSecond * 1000) / 1000 : null;
  return quarter ? { frames, width: height, height: width, fps } : { frames, width, height, fps };
}

/**
 * The one command that decodes a take card's frames: ffmpeg, the take and its matte in, RGBA PNGs out.
 *
 * Only the frames the card shows are written: `first` to `first + count - 1`, counted from 1 as the take's own
 * frames are, and each file is named for its take frame (f_0040.png is take frame 40). The take is not resized:
 * its pixels are converted once, with the flags a recut uses (docs/recipes/RECUT_FROM_RAW_RENDERS.md). The matte is
 * a grey picture (white is him), brought to the take's size, and becomes the alpha. The two are paired frame by
 * frame, by index and never by the clock: each is given its own frame number as its time before they are joined,
 * so a matte stored at another frame rate cannot slide against its take. The join ends with the shorter of the
 * two (`shortest=1`): left to itself it repeats the take's last picture under a matte that goes on, which is what a
 * take with an edit list did. Fewer files than asked is then what the worker counts and stops on. `width` and
 * `height` are the take's own size as the probe read it.
 *
 * `matrix` is for a take whose file names no colour matrix: "bt709" has it read as BT.709 (maskIn.mjs
 * maskInColourRule decides when). Left out, the command is the one a shot guide has always run, and ffmpeg reads
 * the file's own tag, or BT.601 where there is none. The matte is a grey picture: only its brightness is read,
 * so no matrix applies to it.
 *
 * Every argument is built here. The two inputs are files the worker fetched from AVT, the output folder is the
 * job's own, and the numbers are whole and in range. A job row supplies nothing.
 */
export function takeDecodeCommand({ ffmpeg, takeFile, matteFile, outDir, first, count, width, height, matrix = null } = {}) {
  if (matrix !== null && matrix !== "bt709") throw new Error("the take decode knows one matrix for an untagged file: bt709");
  if (typeof ffmpeg !== "string" || ffmpeg === "") throw new Error("the take decode needs ffmpeg");
  for (const [what, value] of [["take file", takeFile], ["matte file", matteFile], ["output folder", outDir]]) {
    if (!absolute(value)) throw new Error(`the take decode needs an absolute ${what} path`);
  }
  if (outDir.includes("%")) throw new Error("the take decode's output folder has a % in its path");
  if (!wholeIn(first, 1, TAKE_FRAME_MAX) || !wholeIn(count, 1, TAKE_DECODE_MAX) || first + count - 1 > TAKE_FRAME_MAX) throw new Error("the take decode needs a first frame and a count of frames inside a take");
  if (!wholeIn(width, 2, TAKE_SIDE_MAX) || !wholeIn(height, 2, TAKE_SIDE_MAX)) throw new Error(`the take decode needs the take's size, each side from 2 to ${TAKE_SIDE_MAX}`);
  const pick = `select='between(n,${first - 1},${first + count - 2})',settb=1/1000,setpts=N*40`;
  const graph = [
    "sws_flags=accurate_rnd+full_chroma_int+bicubic",
    `[0:v:0]${pick},${matrix ? `scale=in_color_matrix=${matrix}:in_range=auto:out_range=full,` : ""}format=rgba[take]`,
    `[1:v:0]${pick},scale=${width}:${height}:in_range=auto:out_range=full,format=gray[matte]`,
    "[take][matte]alphamerge=shortest=1[card]",
  ].join(";");
  return [
    ffmpeg,
    "-hide_banner", "-nostdin", "-v", "error", "-y",
    "-i", takeFile,
    "-i", matteFile,
    "-filter_complex", graph,
    "-map", "[card]",
    "-an", "-sn", "-dn",
    "-fps_mode", "passthrough",
    "-frames:v", String(count),
    "-start_number", String(first),
    "-pix_fmt", "rgba",
    join(outDir, "f_%04d.png"),
  ];
}

/** The script that renders his take card alone through a guide's camera (method "mask-in", first half). It ships with AVT. */
export function maskInCardScriptPath() {
  try {
    return fileURLToPath(new URL("./mask_in.py", import.meta.url));
  } catch {
    return join(process.cwd(), "workers/blender/mask_in.py");
  }
}

/** The script that lays his card over the plate, prints the proof and finishes his outline (method "mask-in", second half). */
export function maskInCompScriptPath() {
  try {
    return fileURLToPath(new URL("./mask_in_comp.py", import.meta.url));
  } catch {
    return join(process.cwd(), "workers/blender/mask_in_comp.py");
  }
}

/** The script that renders his shadow as a factor through a guide's camera (method "mask-in", the shadow pass, only when asked). */
/** The step that lays hand-given shapes on his take's matte before the card pass (method "mask-in", step 0). It ships with AVT. */
export function maskInShapesScriptPath() {
  try {
    return fileURLToPath(new URL("./mask_in_shapes.py", import.meta.url));
  } catch {
    return join(process.cwd(), "workers/blender/mask_in_shapes.py");
  }
}

/**
 * Lay a mask-in's matte shapes on his decoded take frames, with the worker's Python. The shapes reach the script in
 * a file the worker wrote from the checked options (shapesFile), never on the command line: only paths do.
 */
export function maskInShapesCommand({ python, guideFile, takeDir, shapesFile, outFile } = {}) {
  if (typeof python !== "string" || python === "") throw new Error("the mask-in's shapes need the worker's Python");
  for (const [what, value] of [["guideFile", guideFile], ["takeDir", takeDir], ["shapesFile", shapesFile], ["outFile", outFile]]) {
    if (!absolute(value)) throw new Error(`the mask-in's shapes need an absolute ${what} path`);
  }
  return [python, "-I", maskInShapesScriptPath(), "--guide", guideFile, "--take-dir", takeDir, "--shapes", shapesFile, "--out", outFile];
}

/** The step that brings his take's light to the scene's, on his own pixels, before the card pass (method "mask-in", only when asked). It ships with AVT. */
export function maskInRelightScriptPath() {
  try {
    return fileURLToPath(new URL("./mask_in_relight.py", import.meta.url));
  } catch {
    return join(process.cwd(), "workers/blender/mask_in_relight.py");
  }
}

/**
 * The one command that decodes a relight pass (the Normal or the BaseColor pass a separate tool made from his take):
 * ffmpeg, the pass in, 8-bit RGB PNGs out. The passes are x264 4:4:4, BT.709, limited range, at the crop's own
 * size, one picture for each frame of the take. They are read with the inverse of that encode (limited to full
 * range, BT.709, the flags a recut uses) and never resized. Only the frames the card shows are written, picked by
 * index exactly as the take's are (takeDecodeCommand), and each file is named for its take frame, so pass frame
 * 40 lies beside take frame 40. Every argument is built here; a job row supplies nothing.
 */
export function relightPassDecodeCommand({ ffmpeg, passFile, outDir, first, count } = {}) {
  if (typeof ffmpeg !== "string" || ffmpeg === "") throw new Error("the relight pass decode needs ffmpeg");
  for (const [what, value] of [["pass file", passFile], ["output folder", outDir]]) {
    if (!absolute(value)) throw new Error(`the relight pass decode needs an absolute ${what} path`);
  }
  if (outDir.includes("%")) throw new Error("the relight pass decode's output folder has a % in its path");
  if (!wholeIn(first, 1, TAKE_FRAME_MAX) || !wholeIn(count, 1, TAKE_DECODE_MAX) || first + count - 1 > TAKE_FRAME_MAX) throw new Error("the relight pass decode needs a first frame and a count of frames inside a take");
  return [
    ffmpeg,
    "-hide_banner", "-nostdin", "-v", "error", "-y",
    "-i", passFile,
    "-vf", `select='between(n,${first - 1},${first + count - 2})',settb=1/1000,setpts=N*40,scale=in_range=tv:out_range=pc:in_color_matrix=bt709:flags=accurate_rnd+full_chroma_int+bicubic,format=rgb24`,
    "-map", "0:v:0",
    "-an", "-sn", "-dn",
    "-fps_mode", "passthrough",
    "-frames:v", String(count),
    "-start_number", String(first),
    "-pix_fmt", "rgb24",
    join(outDir, "f_%04d.png"),
  ];
}

/**
 * Bring his take's light to the scene's on his decoded take frames, with the worker's Python (mask_in_relight.py).
 * What was asked reaches the script in a file the worker wrote from the checked options and the set's sun
 * (relightFile), never on the command line: only paths do.
 */
export function maskInRelightCommand({ python, guideFile, takeDir, normalDir, baseDir, relightFile, outFile } = {}) {
  if (typeof python !== "string" || python === "") throw new Error("the mask-in's relight needs the worker's Python");
  for (const [what, value] of [["guideFile", guideFile], ["takeDir", takeDir], ["normalDir", normalDir], ["baseDir", baseDir], ["relightFile", relightFile], ["outFile", outFile]]) {
    if (!absolute(value)) throw new Error(`the mask-in's relight needs an absolute ${what} path`);
  }
  return [python, "-I", maskInRelightScriptPath(), "--guide", guideFile, "--take-dir", takeDir, "--normal-dir", normalDir, "--base-dir", baseDir, "--relight", relightFile, "--out", outFile];
}

export function maskInShadowScriptPath() {
  try {
    return fileURLToPath(new URL("./mask_in_shadow.py", import.meta.url));
  } catch {
    return join(process.cwd(), "workers/blender/mask_in_shadow.py");
  }
}

/** The most plate frames one mask-in decodes (maskIn.mjs MASK_IN_LIMITS.decodeFrames). */
const PLATE_DECODE_MAX = 1200;
/** A guide's two frame sizes, which a plate is brought to: each side from 2 to 1920. */
const PLATE_OUT_MAX = 1920;

/**
 * The one command that reads what a plate's video is: the take probe's own (packets counted, size, average frame
 * rate, any turn) with the file's colour tags added, so a plate with none is said to have none. The file is one
 * the worker fetched from AVT itself. Nothing from a job row is in it.
 */
export function plateProbeCommand({ ffprobe, file } = {}) {
  if (typeof ffprobe !== "string" || ffprobe === "") throw new Error("the plate probe needs ffprobe");
  if (!absolute(file)) throw new Error("the plate probe needs an absolute file path");
  return [ffprobe, "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=codec_type,width,height,avg_frame_rate,nb_read_packets,color_space,color_range:stream_side_data=rotation", "-of", "json", file];
}

/**
 * What plateProbeCommand printed, read: readTakeProbe's { frames, width, height, fps } with `colour`, the file's
 * own colour tags as text ({ space, range }, each null when the file does not say). Null when it is not one
 * picture stream that could be counted.
 */
export function readPlateProbe(stdout) {
  const base = readTakeProbe(stdout);
  if (!base) return null;
  let stream = {};
  try {
    stream = JSON.parse(String(stdout)).streams[0] ?? {};
  } catch {
    // readTakeProbe read it, so this does not happen
  }
  const tag = (value) => (typeof value === "string" && /^[a-z0-9_-]{1,24}$/i.test(value) && value !== "unknown" && value !== "unspecified" ? value : null);
  return { ...base, colour: { space: tag(stream.color_space), range: tag(stream.color_range) } };
}

/**
 * The one command that decodes a plate's frames for a mask-in: ffmpeg, the plate in, RGB PNGs out at the guide's
 * size. Plate frames 1 to `count` are written, each file named for its plate frame (f_0040.png is plate frame 40),
 * picked by frame number and never by the clock. A plate of another size is resampled once, here, with the bicubic
 * scaler and the flags a recut uses (docs/recipes/RECUT_FROM_RAW_RENDERS.md); a plate of the guide's own size goes
 * through the same filter untouched in size, for its one conversion to RGB. No model, no second pass. `width` and
 * `height` are the guide's.
 *
 * `matrix` is for a plate whose file names no colour matrix: "bt709" has it read as BT.709, the way a browser
 * plays an untagged file 720 pixels high or more (maskIn.mjs maskInColourRule decides when). Left out, ffmpeg
 * reads the file's own tag, or BT.601 where there is none: an untagged BT.709 plate read that way comes out with
 * its reds and greens off (measured: 200, 30, 30 came back 185, 11, 31).
 *
 * Every argument is built here. The input is a file the worker fetched from AVT, the output folder is the job's
 * own, and the numbers are whole and in range. A job row supplies nothing.
 */
export function plateDecodeCommand({ ffmpeg, plateFile, outDir, count, width, height, matrix = null } = {}) {
  if (matrix !== null && matrix !== "bt709") throw new Error("the plate decode knows one matrix for an untagged file: bt709");
  if (typeof ffmpeg !== "string" || ffmpeg === "") throw new Error("the plate decode needs ffmpeg");
  for (const [what, value] of [["plate file", plateFile], ["output folder", outDir]]) {
    if (!absolute(value)) throw new Error(`the plate decode needs an absolute ${what} path`);
  }
  if (outDir.includes("%")) throw new Error("the plate decode's output folder has a % in its path");
  if (!wholeIn(count, 1, PLATE_DECODE_MAX)) throw new Error(`the plate decode needs a count of frames from 1 to ${PLATE_DECODE_MAX}`);
  if (!wholeIn(width, 2, PLATE_OUT_MAX) || !wholeIn(height, 2, PLATE_OUT_MAX)) throw new Error(`the plate decode needs the guide's frame size, each side from 2 to ${PLATE_OUT_MAX}`);
  const graph = [
    "sws_flags=accurate_rnd+full_chroma_int+bicubic",
    `[0:v:0]select='between(n,0,${count - 1})',settb=1/1000,setpts=N*40,scale=${width}:${height}:${matrix ? `in_color_matrix=${matrix}:` : ""}in_range=auto:out_range=full,format=rgb24[plate]`,
  ].join(";");
  return [
    ffmpeg,
    "-hide_banner", "-nostdin", "-v", "error", "-y",
    "-i", plateFile,
    "-filter_complex", graph,
    "-map", "[plate]",
    "-an", "-sn", "-dn",
    "-fps_mode", "passthrough",
    "-frames:v", String(count),
    "-start_number", "1",
    "-pix_fmt", "rgb24",
    join(outDir, "f_%04d.png"),
  ];
}

/**
 * A mask-in's first command: Blender, headless, on mask_in.py, which renders his take card alone through the
 * guide's camera. Built from local paths the worker made itself (the guide it wrote from the claim, the record of
 * which folder of this job the card's frames were decoded into, this job's own folder). The job row supplies no
 * argument: no sample count, no engine, no size.
 */
export function maskInCardCommand({ blender, guideFile, cardsFile, outDir } = {}) {
  for (const [what, value] of [["blender", blender], ["guideFile", guideFile], ["cardsFile", cardsFile], ["outDir", outDir]]) {
    if (!absolute(value)) throw new Error(`the mask-in needs an absolute ${what} path`);
  }
  return [
    blender,
    "--python-exit-code", "1",
    "-b",
    "--factory-startup",
    "-P", maskInCardScriptPath(),
    "--",
    "--guide", guideFile,
    "--cards", cardsFile,
    "--out", outDir,
    "--samples", String(SHOT_GUIDE_SAMPLES),
  ];
}

/** An occluder's bounds (maskIn.mjs MASK_IN_OCCLUDER_BOUNDS). */
const MASK_IN_OCCLUDER_FEATHER_MAX = 8;
const MASK_IN_OCCLUDER_DILATE_MAX = 6;

/** The outline finish's numbers, in the order mask_in_comp.py reads them (maskIn.mjs MASK_IN_BOUNDS holds their bounds). */
const MASK_IN_FINISH_KEYS = ["edge_colour", "edge_tween", "wrap", "grain", "grain_size", "vignette", "matte_floor", "matte_ceiling", "scene_gain_r", "scene_gain_g", "scene_gain_b", "shadow", "shadow_soft", "sky_r", "sky_g", "sky_b", "sky_amount", "sky_reach", "contact", "shadow_base"];
/** The samples of the shadow pass (mask_in_shadow.py SAMPLES): measured, at 8 its soft edge was stippled and would shimmer as the camera moves; at 32 with 4 shadow rays it is smooth. Fixed here, never taken from a job. */
export const MASK_IN_SHADOW_SAMPLES = 32;
/** The widest sun the shadow pass takes, in degrees (maskIn.mjs MASK_IN_BOUNDS.shadow_soft). */
const MASK_IN_SHADOW_SOFT_MAX = 12;
/** The bounds of the sun's place, in degrees: a set plan's own (setPlan.mjs sky.sun.elevation and sky.sun.azimuth). */
export const MASK_IN_SUN_ELEVATION = Object.freeze([0.5, 90]);
export const MASK_IN_SUN_AZIMUTH = Object.freeze([-360, 720]);

/**
 * A mask-in's shadow pass, run only when its finish asks for a shadow (shadow over 0): Blender, headless, on
 * mask_in_shadow.py, which does NOT build the guide's set: it lights one flat ground plane at the height of his
 * contact with the plan's own sun and renders on every guide frame the factor his outline takes off the light there.
 * Built from local paths the worker made itself (the guide it wrote from the claim, the record of which folder the
 * card's frames were decoded into, this job's own folder). The numbers are the sun's elevation and azimuth (finite,
 * inside a set plan's own bounds) and its width in degrees (a finite number from 0 to 12), each already held to its
 * bounds by the caller and held again here; the sample count is fixed here. The job row supplies no other argument.
 */
export function maskInShadowCommand({ blender, guideFile, cardsFile, outDir, soft, elevation, azimuth } = {}) {
  for (const [what, value] of [["blender", blender], ["guideFile", guideFile], ["cardsFile", cardsFile], ["outDir", outDir]]) {
    if (!absolute(value)) throw new Error(`the mask-in's shadow pass needs an absolute ${what} path`);
  }
  if (typeof soft !== "number" || !Number.isFinite(soft) || soft < 0 || soft > MASK_IN_SHADOW_SOFT_MAX) throw new Error(`the mask-in's shadow pass needs the sun's width as a number of degrees from 0 to ${MASK_IN_SHADOW_SOFT_MAX}`);
  for (const [what, value, [low, high]] of [["elevation", elevation, MASK_IN_SUN_ELEVATION], ["azimuth", azimuth, MASK_IN_SUN_AZIMUTH]]) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < low || value > high) throw new Error(`the mask-in's shadow pass needs the sun's ${what} as a number of degrees from ${low} to ${high}`);
  }
  return [
    blender,
    "--python-exit-code", "1",
    "-b",
    "--factory-startup",
    "-P", maskInShadowScriptPath(),
    "--",
    "--guide", guideFile,
    "--cards", cardsFile,
    "--out", outDir,
    "--sun-elevation", String(elevation),
    "--sun-azimuth", String(azimuth),
    "--soft", String(soft),
    "--samples", String(MASK_IN_SHADOW_SAMPLES),
  ];
}

/**
 * A mask-in's second command: the worker's Python, isolated (-I), on mask_in_comp.py. The folders are this job's
 * own. The finish is written here as JSON from twenty plain numbers, which the caller has already held to their
 * bounds (maskIn.mjs validateMaskInOptions); anything that is not a finite number from 0 to 100 stops the command
 * being built, so no text from a job row reaches the command line. `shadowDir` is the shadow pass's own folder in
 * this job, given only when the finish asks for a shadow. `relightFile` is the relight step's own record and
 * `matchFile` the match record AVT handed over, each a file in this job and given only when the job asked.
 */
export function maskInCompCommand({ python, cardDir, plateDir, conformFile, inputsFile, outDir, ffmpeg, finish, shadowDir = null, shapesFile = null, relightFile = null, matchFile = null, occluderDir = null, occluder = null } = {}) {
  if (typeof python !== "string" || python === "") throw new Error("the mask-in needs the worker's Python");
  if (typeof ffmpeg !== "string" || ffmpeg === "") throw new Error("the mask-in needs ffmpeg");
  for (const [what, value] of [["cardDir", cardDir], ["plateDir", plateDir], ["conformFile", conformFile], ["inputsFile", inputsFile], ["outDir", outDir]]) {
    if (!absolute(value)) throw new Error(`the mask-in needs an absolute ${what} path`);
  }
  const numbers = {};
  for (const key of MASK_IN_FINISH_KEYS) {
    const n = finish?.[key];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 100) throw new Error(`the mask-in needs the finish's ${key} as a number`);
    numbers[key] = n;
  }
  const shadowAsked = numbers.shadow > 0;
  if (shadowAsked !== (shadowDir !== null)) throw new Error(shadowAsked ? "the mask-in asks for a shadow and the composite was given no shadow pass" : "the composite was given a shadow pass the mask-in did not ask for");
  if (shadowDir !== null && !absolute(shadowDir)) throw new Error("the mask-in needs an absolute shadowDir path");
  if (shapesFile !== null && !absolute(shapesFile)) throw new Error("the mask-in needs an absolute shapesFile path");
  if (relightFile !== null && !absolute(relightFile)) throw new Error("the mask-in needs an absolute relightFile path");
  if (matchFile !== null && !absolute(matchFile)) throw new Error("the mask-in needs an absolute matchFile path");
  // only when the job names an occluder: its decoded frames' own folder in this job and its two plain numbers
  if ((occluderDir === null) !== (occluder === null)) throw new Error("the mask-in's occluder needs both its decoded frames and its numbers");
  let occluderNumbers = null;
  if (occluderDir !== null) {
    if (!absolute(occluderDir)) throw new Error("the mask-in needs an absolute occluderDir path");
    const feather = occluder?.feather;
    const dilate = occluder?.dilate;
    if (typeof feather !== "number" || !Number.isFinite(feather) || feather < 0 || feather > MASK_IN_OCCLUDER_FEATHER_MAX) throw new Error(`the mask-in's occluder needs its feather as a number from 0 to ${MASK_IN_OCCLUDER_FEATHER_MAX}`);
    if (!Number.isInteger(dilate) || dilate < 0 || dilate > MASK_IN_OCCLUDER_DILATE_MAX) throw new Error(`the mask-in's occluder needs its dilate as a whole number from 0 to ${MASK_IN_OCCLUDER_DILATE_MAX}`);
    occluderNumbers = { feather, dilate };
  }
  return [
    python, "-I", maskInCompScriptPath(),
    "--card", cardDir,
    "--plate", plateDir,
    "--conform", conformFile,
    "--inputs", inputsFile,
    "--settings", JSON.stringify(numbers),
    "--out", outDir,
    "--ffmpeg", ffmpeg,
    ...(shadowDir !== null ? ["--shadow", shadowDir] : []),
    ...(shapesFile !== null ? ["--shapes", shapesFile] : []),
    ...(relightFile !== null ? ["--relight", relightFile] : []),
    ...(matchFile !== null ? ["--match", matchFile] : []),
    ...(occluderDir !== null ? ["--occluder", occluderDir, "--occluder-settings", JSON.stringify(occluderNumbers)] : []),
  ];
}

/** The plate point his pass follows so it writes track.json: his distance and the lens zoom on every frame. */
export const FINISH_TRACK_POINT = "540,1300";

/** The terrace set ships with AVT (Fendi, 9 Dec 2026: build through AVT). The Studio copies are fallbacks only. */
export function repoTerracePath() {
  try {
    return fileURLToPath(new URL("./terrace_set2.py", import.meta.url));
  } catch {
    return join(process.cwd(), "workers/blender/terrace_set2.py");
  }
}

export const SCRIPT_CANDIDATES = {
  relight: ["INT/relight_plate.py", "integrate/relight_plate.py"],
  grade: ["INT/apply_grade_placed.py", "integrate/apply_grade_placed.py"],
  crane: ["STUDIO/terrace/terrace_set2.py", "terrace/terrace_set2.py"],
};

/** Locked picture settings from the chain that made c16. Not a shell string. */
export const RELIGHT_FLAGS = [
  "--ratio", "6.7",
  "--bounce", "0.20",
  "--face", "0.85",
  "--rim", "1.0",
  "--rim-px", "5",
  "--rim-dir", "0.5,0.77",
  "--sun-colour", "0.85,1.0,1.14",
];

export const GRADE_FLAGS = ["--sat", "0.8", "--pillow-soft", "2.0", "--pillow-sat", "0.85"];

/** Passes when a job does not name them. Not a camera move. */
export const CRANE_DEFAULTS = {
  passes: ["env", "depth"],
};

export function methodOf(id) {
  return id === "his-take-in-a-built-plate" || id === "meditate-crane" ? id : null;
}

/** A relative path under the Studio root, or null when it could leave that root. */
export function studioPath(root, rel) {
  if (typeof rel !== "string" || !PATH_RE.test(rel)) return null;
  if (rel.startsWith("/") || rel.split("/").includes("..")) return null;
  const base = String(root ?? "").replace(/\/$/, "");
  if (!base) return null;
  return `${base}/${rel}`;
}

export function meditateMirror() {
  return process.env.AVT_MEDITATE_MIRROR || join(homedir(), "avt_worker/meditate_root");
}

export function findScript(root, candidates, exists = () => false, notes = []) {
  const tried = [];
  for (const rel of candidates) {
    const abs = studioPath(root, rel);
    tried.push(abs ?? rel);
    if (abs && exists(abs)) return { path: abs, tried };
  }
  const mirror = meditateMirror();
  if (mirror && mirror !== String(root ?? "").replace(/\/$/, "")) {
    for (const rel of candidates) {
      const abs = studioPath(mirror, rel);
      tried.push(abs ?? rel);
      if (abs && exists(abs)) {
        notes.push(`The Studio root was not readable. Using the mirror ${abs}`);
        return { path: abs, tried };
      }
    }
  }
  return { path: null, tried };
}

/**
 * A relative path that is on disk under the Studio root, or under this job's scratch dir.
 * The scratch dir is where a staged plate lands. Nothing outside those two folders is used.
 */
function mirrorRelative(rel) {
  const trimmed = rel.trim();
  if (trimmed.startsWith("/Volumes/T7/")) return trimmed.slice("/Volumes/T7/".length);
  return trimmed;
}

function resolveStudioOrScratch(root, scratch, rel, label, missing, exists, notes = []) {
  if (typeof rel !== "string" || rel.trim() === "") {
    missing.push(`${label} is not set`);
    return null;
  }
  const trimmed = rel.trim();
  const underRoot = studioPath(root, mirrorRelative(trimmed));
  const scratchRoot = typeof scratch === "string" ? scratch.replace(/\/$/, "") : "";
  const underScratch = scratchRoot ? studioPath(scratchRoot, mirrorRelative(trimmed)) : null;
  const onT7 = trimmed.startsWith("/Volumes/T7/") || String(root ?? "").includes("/Volumes/T7");
  if (!underRoot && !trimmed.startsWith("/Volumes/T7/")) {
    missing.push(`${label} is not a relative path under the Studio root`);
    return null;
  }
  if (underRoot && exists(underRoot)) return underRoot;
  if (underScratch && exists(underScratch)) return underScratch;
  const mirror = studioPath(meditateMirror(), mirrorRelative(trimmed));
  if (onT7 && mirror && exists(mirror)) {
    notes.push(`${label} was on the T7, which this worker cannot read. Using ${mirror}`);
    return mirror;
  }
  const tried = [underRoot, underScratch, onT7 ? mirror : null].filter(Boolean).join(", ");
  missing.push(`${label} is not under the Studio root or the scratch dir (${tried})`);
  return null;
}

function needPath(root, rel, label, missing) {
  if (typeof rel !== "string" || rel.trim() === "") {
    missing.push(`${label} is not set`);
    return null;
  }
  const abs = studioPath(root, rel.trim());
  if (!abs) missing.push(`${label} is not a relative path under the Studio root`);
  return abs;
}

function needNumber(value, key, fallback, missing) {
  const absent = value === undefined || value === null || value === "";
  if (absent && (fallback === undefined || fallback === null)) {
    missing.push(`${key} is not set`);
    return null;
  }
  const raw = absent ? fallback : value;
  const n = typeof raw === "number" ? raw : Number(raw);
  const [min, max] = BOUNDS[key];
  if (!Number.isFinite(n) || n < min || n > max) {
    missing.push(`${key} must be a number from ${min} to ${max}`);
    return null;
  }
  return n;
}

function needFrame(value, label, missing) {
  if (value === undefined || value === null || value === "") {
    missing.push(`${label} is not set`);
    return null;
  }
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 20000) {
    missing.push(`${label} must be a whole frame from 0 to 20000`);
    return null;
  }
  return n;
}

function fmt(n) {
  return String(n);
}

/** The flags that move the camera. The pass name and his card folder are not part of it. */
export function cameraMoveArgs(argv) {
  const dash = argv.indexOf("--");
  const rest = dash >= 0 ? argv.slice(dash + 1) : argv.slice();
  const tokens = rest.slice(4);
  const skip = new Set(["--pass", "--fg-dir", "--fg-s", "--fg-relief", "--fg-relief-gain", "--fg-relief-keys", "--soft-edge", "--track"]);
  const kept = [];
  let i = 0;
  while (i < tokens.length) {
    if (skip.has(tokens[i])) {
      i += 2;
      continue;
    }
    kept.push(tokens[i]);
    i += 1;
  }
  return kept;
}

/** Frame 1, then every Nth, and always the last frame. 192 and 4 → 1, 5, 9, …, 189, 192. */
export function previewFrames(total, every) {
  const frames = [];
  const step = Math.max(1, every);
  for (let frame = 1; frame <= total; frame += step) frames.push(frame);
  if (frames.length && frames[frames.length - 1] !== total) frames.push(total);
  return frames;
}

function readOptional(value, key, label, missing) {
  if (value === undefined || value === null || value === "") return null;
  return needNumber(value, key, undefined, missing);
}

/**
 * The camera row and the numbers added with it, read strictly (craneMove.mjs plainNumber): a finite number or a plain
 * decimal string. " ", false, [] and "0x10" are not numbers here, where Number() would make them 0, 0, 0 and 16.
 * `name` is the input's own key; `reason` is said in place of "must be a number" (the camera row's refusal).
 */
function readPlain(value, name, key, missing, reason) {
  const n = plainNumber(value);
  if (n === null) return null;
  if (Number.isNaN(n)) {
    missing.push(reason ?? `${name} must be a number`);
    return null;
  }
  return needNumber(n, key, undefined, missing);
}

/** A finite aim is sent as written, including off the plate. A non-number is rejected. */
function readAim(value, key, missing) {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) {
    missing.push(`${key} must be a finite number`);
    return null;
  }
  return n;
}

function parseKeyframeInputs(raw, missing, notes = []) {
  if (raw == null || raw === "") return [];
  if (!Array.isArray(raw)) {
    missing.push("keyframes must be a list");
    return [];
  }
  const keys = [];
  for (let i = 0; i < raw.length; i++) {
    const k = raw[i] ?? {};
    const frame = needNumber(k.frame, "frames", undefined, missing);
    const rise = needNumber(k.rise, "rise", undefined, missing);
    const push = needNumber(k.push, "push", undefined, missing);
    const side = needNumber(k.side, "side", undefined, missing);
    const tilt = needNumber(k.tilt, "tilt", undefined, missing);
    const pan = needNumber(k.pan, "pan", undefined, missing);
    const zoom = k.zoom === undefined || k.zoom === null || k.zoom === "" ? null : needNumber(k.zoom, "zoom", undefined, missing);
    const zoomRow = readAim(k.zoomRow ?? k.zoom_row, "zoom_row", missing);
    const zoomCol = readAim(k.zoomCol ?? k.zoom_col, "zoom_col", missing);
    const namedEase = k.ease != null && k.ease !== "";
    const ease = normalizeEase(k.ease) ?? (namedEase ? null : "sine");
    if (namedEase && !ease) missing.push("easing must be sine, linear, ease-in, ease-out, cubic, or snap");
    if (frame === null || rise === null || push === null || side === null || tilt === null || pan === null || !ease) continue;
    keys.push({ frame, rise, push, side, tilt, pan, zoom, zoomRow, zoomCol, ease });
  }
  if (keys.length === 1) missing.push("a move with keyframes needs at least two");
  return keys;
}

/**
 * Commands for one method. Missing scripts and missing inputs are named.
 * Nothing here launches a process.
 */
export function planCommands(methodId, { root, blender, python, outDir, exists = () => false, settings = {}, subject3dFile = null } = {}) {
  if (!methodOf(methodId)) return { ok: false, error: `not a verified Blender method: ${methodId}` };
  const missing = [];
  const inputs = settings && typeof settings === "object" ? settings : {};

  if (methodId === "meditate-crane") {
    const notes = [];
    const repoSet = repoTerracePath();
    const found = exists(repoSet) ? { path: repoSet, tried: [repoSet] } : findScript(root, SCRIPT_CANDIDATES.crane, exists, notes);
    if (found.path && found.path !== repoSet) notes.push(`terrace_set2.py came from the Studio (${found.path}), not from AVT`);
    if (!found.path) missing.push(`script not on this machine: ${found.tried.join(", ")}`);
    // terrace_set2.py requires <plate> <clean> <out_dir> before its flags. The plate and the clean
    // plate are files under the Studio root, or copies staged in this job's scratch dir.
    const plate = resolveStudioOrScratch(root, outDir, inputs.plate, "plate", missing, exists, notes);
    const clean = resolveStudioOrScratch(root, outDir, inputs.clean, "clean", missing, exists, notes);
    const out = typeof outDir === "string" && outDir.trim() ? String(outDir).replace(/\/$/, "") : null;
    if (!out) missing.push("out_dir is not set");
    const layers = needPath(root, inputs.layers, "layers", missing);
    const keys = parseKeyframeInputs(inputs.keyframes, missing, notes);
    const useKeys = keys.length >= 2;
    const frames = needNumber(inputs.frames, "frames", useKeys ? keys[keys.length - 1].frame : undefined, missing);
    const preview = inputs.preview === true;
    // A preview paints every frame at preview size. quick_check is the old skip, and it stays off.
    const quickCheck = preview && inputs.quick_check === true;
    const previewPct = readOptional(inputs.preview_pct, "pct", "preview picture size", missing);
    let pct = preview ? (previewPct ?? 50) : needNumber(inputs.pct, "pct", undefined, missing);
    const samples = preview ? readOptional(inputs.samples, "step", "preview samples", missing) ?? 4 : null;
    const rise = useKeys ? null : needNumber(inputs.rise, "rise", undefined, missing);
    const push = useKeys ? null : needNumber(inputs.push, "push", undefined, missing);
    const side = useKeys ? null : needNumber(inputs.side, "side", undefined, missing);
    const tilt = useKeys ? null : needNumber(inputs.tilt, "tilt", undefined, missing);
    const pan = useKeys ? null : needNumber(inputs.pan, "pan", undefined, missing);
    const ease = useKeys ? null : normalizeEase(inputs.ease) ?? (inputs.ease == null || inputs.ease === "" ? "sine" : null);
    if (!useKeys && !ease) missing.push("easing must be sine, linear, ease-in, ease-out, cubic, or snap");
    const zoomStart = readOptional(inputs.zoom_start, "zoom_start", "zoom at the start", missing);
    const zoomEnd = readOptional(inputs.zoom_end, "zoom_end", "zoom at the end", missing);
    const zoomRow = readAim(inputs.zoom_row, "zoom_row", missing);
    const zoomCol = readAim(inputs.zoom_col, "zoom_col", missing);
    // a row that is there and is not a number gets the empty row's refusal: it is never read as row 0
    const prow = readPlain(inputs.prow, "prow", "prow", missing, CAMERA_ROW_EMPTY);
    // The camera row is never left to the script: its fallback (960) is no camera's measured row, and until
    // 10 Dec 2026 the aim lock used another fallback (926) beside it. One row, named by the shot, goes to every pass,
    // and the launcher reads the lock's camera off that same command line (crane_launch.py read_set_arguments).
    if (plainNumber(inputs.prow) === null) missing.push(CAMERA_ROW_EMPTY);
    // The camera this shot's take was filmed with, and his size. All optional. A number the shot left empty sends no
    // flag, and the set then uses its own (terrace_set2.py: --F 1564.45, --H 1.0, --tilt-cam 0, his card unscaled).
    const cameraFocal = readPlain(inputs.camera_focal, "camera_focal", "camera_focal", missing);
    const cameraHeight = readPlain(inputs.camera_height, "camera_height", "camera_height", missing);
    const cameraTilt = readPlain(inputs.camera_tilt, "camera_tilt", "camera_tilt", missing);
    const sizeParts = [
      readPlain(inputs.fg_scale, "fg_scale", "fg_scale", missing),
      readPlain(inputs.fg_pivot_x, "fg_pivot_x", "fg_pivot", missing),
      readPlain(inputs.fg_pivot_y, "fg_pivot_y", "fg_pivot", missing),
      readPlain(inputs.fg_pivot_z, "fg_pivot_z", "fg_pivot", missing),
    ];
    // anything in the box counts as given, a non-number too: it is refused above, and never dropped as if empty
    const sizeGiven = ["fg_scale", "fg_pivot_x", "fg_pivot_y", "fg_pivot_z"].filter((key) => plainNumber(inputs[key]) !== null).length;
    // a scale with no floor point has nothing to be taken about, and none is made up
    if (sizeGiven > 0 && sizeGiven < 4) missing.push(HIS_SIZE_PARTIAL);
    const fgScale = sizeGiven === 4 && sizeParts.every((n) => n !== null) ? sizeParts.map(fmt).join(",") : null;
    const ownCamera = cameraFocal != null || cameraHeight != null || cameraTilt != null;
    // An older copy of the set draws his card and the racks card as four corners, which bends them on a camera that
    // tilts, and reads his distance for the finish as if the camera were level. Whether it reads each flag at all
    // cannot be told from here. So the shot's own camera and his size run on AVT's copy only.
    if ((ownCamera || sizeGiven > 0) && found.path && found.path !== repoSet) missing.push("The shot's own camera and his size need AVT's own terrace_set2.py and this worker is using the Studio's older copy. Update the worker (pull and restart), or clear the camera and his size on the shot.");
    const interp = typeof inputs.interp === "string" && inputs.interp.trim() ? inputs.interp.trim() : null;
    if (interp && !["Cubic", "Linear", "Closest"].includes(interp)) missing.push("resampling must be Cubic, Linear, or Closest");
    // The set's outline drawn soft, in pixels of the set's still. Off unless the shot names an amount above 0.
    const softEdgeRaw = readOptional(inputs.soft_edge, "soft_edge", "soft edge on the set's outline", missing);
    const softEdge = softEdgeRaw != null && softEdgeRaw > 0 ? softEdgeRaw : null;
    // an older copy of the set would ignore the flag and render the hard cut without a word
    if (softEdge != null && found.path && found.path !== repoSet) missing.push("The soft edge needs AVT's own terrace_set2.py and this worker is using the Studio's older copy. Update the worker (pull and restart), or clear the soft edge on the shot.");
    // --step is the relief mesh density in pixels, not which frames render. 2 is the script's
    // default. A full render uses 1 unless the shot names a mesh step. A preview keeps that mesh.
    const meshStep = needNumber(inputs.mesh_step, "step", preview ? 2 : 1, missing);
    // --step is mesh density. Frame skipping is only the optional quick check.
    const frameStep = quickCheck ? 4 : 1;
    const passes = Array.isArray(inputs.passes) && inputs.passes.length ? inputs.passes : CRANE_DEFAULTS.passes;
    const allowed = new Set(["env", "depth", "fg"]);
    let cleanPasses = passes.filter((p) => allowed.has(p));
    if (preview) cleanPasses = cleanPasses.filter((p) => p !== "depth");
    let fg = null;
    if (typeof inputs.fg_dir === "string" && inputs.fg_dir.trim() !== "") {
      fg = resolveStudioOrScratch(root, outDir, inputs.fg_dir, "his card", missing, exists, notes);
      if (!cleanPasses.includes("fg")) cleanPasses.push("fg");
    } else if (cleanPasses.includes("fg")) {
      fg = needPath(root, inputs.fg_dir, "fg_dir", missing);
    }
    const fgDistance = readOptional(inputs.fg_distance, "fg_distance", "how far he sits", missing);
    // The front-view relief: optional, off unless the shot asks. The subject itself is never read from the job row.
    // The worker is handed it by AVT at the claim, writes it into the job folder and names that file here.
    const subject3d = inputs.subject3d && typeof inputs.subject3d === "object" && !Array.isArray(inputs.subject3d) ? inputs.subject3d : null;
    let relief = null;
    if (subject3d) {
      if (!fg) {
        missing.push("The front-view relief is on and the shot has no card of him, so there is nothing to give depth to.");
      } else if (found.path && found.path !== repoSet) {
        // an older copy of the set would ignore the relief and render him flat without a word
        missing.push("The front-view relief needs AVT's own terrace_set2.py and this worker is using the Studio's older copy. Update the worker (pull and restart), or switch the front-view relief off on the shot.");
      } else if (typeof subject3dFile !== "string" || subject3dFile === "") {
        missing.push("The front-view relief is on and AVT did not hand it to this worker. Build it on Setup, or switch it off on the shot.");
      } else if (out) {
        const depth = needNumber(subject3d.depth, "relief_depth", 1, missing);
        const smooth = readOptional(subject3d.smooth, "relief_smooth", "how much his depth is smoothed", missing);
        const setback = readOptional(subject3d.setback, "relief_setback", "how far his shins sit behind his card", missing);
        const head = readOptional(subject3d.head, "relief_head", "where his head ends", missing);
        const headBlend = readOptional(subject3d.headBlend, "relief_head_blend", "how far his head eases into his chest", missing);
        const depthKeys = [];
        for (const key of Array.isArray(subject3d.keys) ? subject3d.keys.slice(0, 2400) : []) {
          const frame = needNumber(key?.frame, "frames", undefined, missing);
          const at = needNumber(key?.depth, "relief_depth", undefined, missing);
          if (frame !== null && at !== null) depthKeys.push({ frame, depth: at });
        }
        depthKeys.sort((a, b) => a.frame - b.frame);
        // one key is not a change: the shot's own depth is used, and the job says so
        if (depthKeys.length === 1) notes.push(`one keyframe carries a depth (frame ${fmt(depthKeys[0].frame)}); a change of depth needs two, so the shot's own depth is used`);
        relief = { file: `${out}/fg_relief.npy`, subject: subject3dFile, depth, smooth, setback, head, headBlend, keys: depthKeys.length >= 2 ? depthKeys : [] };
      }
    }
    // The finish: optional, off unless the shot asks. It runs on the full-size render only, on the three passes.
    const finishAsked = inputs.finish && typeof inputs.finish === "object" && !Array.isArray(inputs.finish) ? inputs.finish : null;
    let finish = null;
    if (finishAsked && preview) {
      notes.push("The finish runs on the full render only. This preview is unfinished.");
    } else if (finishAsked) {
      if (!fg) missing.push("The finish is on and the shot has no card of him, so there is nothing to finish.");
      // an older copy of the set writes no lens into his pass's track, and the finish cannot run without it
      if (found.path && found.path !== repoSet) missing.push("The finish needs AVT's own terrace_set2.py and this worker is using the Studio's older copy. Update the worker (pull and restart), or switch the finish off on the shot.");
      if (pct !== null && pct !== 200) missing.push("The finish is measured on a 2160×3840 picture. Set the picture size to 200, or switch the finish off.");
      const numbers = {};
      for (const [, key, bound, label] of FINISH_FIELDS) {
        const n = readOptional(finishAsked[key], bound, label, missing);
        if (n !== null) numbers[key] = n;
      }
      const gain = readSceneGain(finishAsked.scene_gain_rgb, missing);
      // his pixels per metre follow the lens: on another focal length 6547's number lays the bands at the wrong width.
      // His size alone does not trip this, on purpose: c16 was finished with his size 0.9 and 1190 (see finishNeedsPpm).
      if (finishNeedsPpm(cameraFocal, numbers.ppm)) missing.push(FINISH_NEEDS_PPM);
      finish = { ...FINISH_CHAIN, ...numbers, scene_gain_rgb: gain ?? [...FINISH_CHAIN.scene_gain_rgb], white_plate: [...FINISH_CHAIN.white_plate], white_source: [...FINISH_CHAIN.white_source] };
      // These two are read off a plate and a camera, not chosen. Say so when the shot set neither. Not a gate.
      const borrowed = [gain ? null : "the scene gain (the terrace to his white pillow)", numbers.ppm === undefined ? "his pixels per metre (camera 6547)" : null].filter(Boolean);
      if (borrowed.length) notes.push(`The finish used the Meditate terrace's own measurement for ${borrowed.join(" and ")}. A shot on another plate or camera needs its own numbers.`);
      for (const pass of ["env", "depth", "fg"]) if (!cleanPasses.includes(pass)) cleanPasses.push(pass);
    }
    if (!cleanPasses.length) missing.push("passes must include env or his card");
    if (fgScale && !fg && !cleanPasses.includes("fg")) notes.push("His size is set and the shot has no card of him, so it changes nothing in this render.");
    if (ownCamera) {
      notes.push(`This shot's own camera: ${[
        cameraFocal != null ? `focal ${fmt(cameraFocal)} px of 1080` : null,
        cameraHeight != null ? `height ${fmt(cameraHeight)} m` : null,
        cameraTilt != null ? `tilt ${fmt(cameraTilt)} degrees` : null,
      ].filter(Boolean).join(", ")}. A number not named here is the set's own (focal 1564.45, height 1 m, level).`);
    }
    if (fgScale) notes.push(`His size: ${fmt(sizeParts[0])} about the floor point ${sizeParts.slice(1).map(fmt).join(", ")}.`);
    // The racks card is added only when the shot names both the picture and how far it sits.
    let cards = null;
    if (typeof inputs.cards === "string" && inputs.cards.trim() !== "") {
      const card = resolveStudioOrScratch(root, outDir, inputs.cards, "cards", missing, exists, notes);
      const distance = readOptional(inputs.cards_distance, "cards_distance", "how far the racks card sits", missing);
      if (card && distance == null) notes.push("The racks card was not added. Set how far it sits. No distance is filled in.");
      if (card && distance != null) cards = `${card}:${fmt(distance)}`;
    }
    const subjectRow = readOptional(inputs.subject_row, "zoom_row", "his row", missing);
    const subjectCol = readOptional(inputs.subject_col, "zoom_col", "his column", missing);
    const targetRow = readAim(inputs.lock_target_row, "lock_target_row", missing);
    const targetCol = readAim(inputs.lock_target_col, "lock_target_col", missing);
    const targetU = readOptional(inputs.lock_target_u, "lock_x", "lock point across the card", missing);
    const targetV = readOptional(inputs.lock_target_v, "lock_y", "lock point down the card", missing);
    let aimRow = subjectRow;
    let aimCol = subjectCol;
    if (targetRow != null && targetCol != null) {
      aimRow = targetRow;
      aimCol = targetCol;
    } else if (targetU != null && targetV != null) {
      aimCol = targetU * 2160;
      aimRow = targetV * 3840;
    }
    const subjectLock = inputs.subject_lock === true;
    const lock = subjectLock && inputs.lock && typeof inputs.lock === "object" ? inputs.lock : null;
    const lockAims = Boolean(lock && ((lock.x != null && lock.y != null && lock.follow != null) || (Array.isArray(lock.keys) && lock.keys.length)));
    if (subjectLock && !lockAims) notes.push("The aim lock is on and has no target, so it adds nothing.");
    if (lockAims && (aimRow == null || aimCol == null || fgDistance == null)) {
      missing.push("The aim lock is on and no plate point was measured or supplied, so the job stops.");
    }
    if (missing.length || !found.path || !plate || !clean || !out) return { ok: false, error: missing.join("; "), missing };
    // Each pass writes f_####.png into its own folder (<out>/env, <out>/depth), so the depth pass
    // cannot overwrite the scene frames the review clip is built from.
    const passDirs = {};
    const sampled = quickCheck ? previewFrames(frames, frameStep) : null;
    const keysCarryAim = useKeys && keys.some((k) => k.zoomRow != null && k.zoomCol != null);
    const launch = preview || subjectLock;
    // The fg pass is the one that can see him. It runs first and writes the lock point the env pass reads.
    if (lockAims && cleanPasses.includes("fg")) {
      cleanPasses = ["fg", ...cleanPasses.filter((pass) => pass !== "fg")];
    }
    const commands = [];
    if (relief && fg) {
      // Before Blender: his depth for THIS shot's frames, from the subject AVT handed over. $0, no picture is made.
      commands.push([
        python || "python3", "-I", reliefScriptPath(),
        "--subject", relief.subject, "--fg-dir", fg, "--out", relief.file, "--frames", fmt(frames),
        ...(fgDistance != null ? ["--card-m", fmt(fgDistance)] : []),
        // his height in metres is read off his card through the shot's lens: the same camera the set is given
        ...(cameraFocal != null ? ["--focal", fmt(cameraFocal)] : []),
        ...(cameraTilt != null && cameraTilt !== 0 ? ["--tilt-cam", fmt(cameraTilt), "--prow", fmt(prow)] : []),
        ...(relief.smooth != null ? ["--smooth", fmt(relief.smooth)] : []),
        ...(relief.setback != null ? ["--setback", fmt(relief.setback)] : []),
        ...(relief.head != null ? ["--head-until", fmt(relief.head)] : []),
        ...(relief.headBlend != null ? ["--head-blend", fmt(relief.headBlend)] : []),
      ]);
    }
    for (const pass of cleanPasses) {
      const passOut = `${out}/${pass}`;
      passDirs[pass] = passOut;
      const argv = [
        blender,
        "--python-exit-code", "1",
        "-b",
        "--factory-startup",
        "-P",
        launch ? frameLaunchPath() : found.path,
        "--",
      ];
      if (launch) argv.push(found.path);
      argv.push(
        plate,
        clean,
        passOut,
        "--layers",
        layers,
        "--frames",
        fmt(frames),
        "--pct",
        fmt(pct),
      );
      if (useKeys) {
        argv.push("--keys", keysArgument(keys));
      } else if (ease === "sine" || ease === "linear") {
        argv.push(
          "--rise", fmt(rise),
          "--push", fmt(push),
          "--side", fmt(side),
          "--tilt", fmt(tilt),
          "--pan", fmt(pan),
          "--ease", ease,
        );
      } else {
        // terrace_set2.py's single-move flag is sine or linear. The other easings go out as two keys
        // so a snap or a cubic is still sent. An unknown letter fails in the script; it is not rewritten.
        argv.push("--keys", keysArgument([
          { frame: frames > 1 ? 1 : 0, rise: 0, push: 0, side: 0, tilt: 0, pan: 0, zoom: zoomStart, ease: "sine" },
          { frame: frames, rise, push, side, tilt, pan, zoom: zoomEnd, ease },
        ]));
      }
      if (!useKeys) {
        if (zoomStart != null) argv.push("--zoom0", fmt(zoomStart));
        if (zoomEnd != null) argv.push("--zoom1", fmt(zoomEnd));
        if (!subjectLock && zoomRow != null) argv.push("--zoom-row", fmt(zoomRow));
        if (!subjectLock && zoomCol != null) argv.push("--zoom-col", fmt(zoomCol));
      } else if (!keysCarryAim && !subjectLock) {
        if (zoomRow != null) argv.push("--zoom-row", fmt(zoomRow));
        if (zoomCol != null) argv.push("--zoom-col", fmt(zoomCol));
      }
      // The shot's camera, from this one place, on every pass. The row is always here (an empty one stopped the job
      // above); the other three are sent when the shot set them.
      argv.push("--prow", fmt(prow));
      // every pass, so the scene, the distance, his card and the aim lock (crane_launch.py reads these same flags)
      // are all one camera
      if (cameraFocal != null) argv.push("--F", fmt(cameraFocal));
      if (cameraHeight != null) argv.push("--H", fmt(cameraHeight));
      if (cameraTilt != null) argv.push("--tilt-cam", fmt(cameraTilt));
      // the set scales his card on his pass only; the launcher reads it on every pass for the lock's point
      if (fgScale) argv.push("--fg-scale", fgScale);
      if (interp) argv.push("--interp", interp);
      if (softEdge != null && pass !== "fg") argv.push("--soft-edge", fmt(softEdge));
      argv.push("--step", fmt(meshStep), "--pass", pass);
      if (preview) argv.push("--samples", fmt(samples));
      if (sampled) argv.push("--frames-list", sampled.join(","));
      if (lockAims && aimRow != null && aimCol != null && fgDistance != null) {
        argv.push(
          "--subject-row", fmt(aimRow),
          "--subject-col", fmt(aimCol),
          "--lock-distance", fmt(fgDistance),
          "--lock-json", JSON.stringify(lock),
        );
      }
      if (cards) argv.push("--cards", cards);
      if (pass === "fg" && fg) {
        argv.push("--fg-dir", fg);
        if (fgDistance != null) argv.push("--fg-s", fmt(fgDistance));
        if (finish) argv.push("--track", FINISH_TRACK_POINT);
        if (relief) {
          argv.push("--fg-relief", relief.file, "--fg-relief-gain", fmt(relief.depth));
          if (relief.keys.length) argv.push("--fg-relief-keys", relief.keys.map((k) => `${fmt(k.frame)}:${fmt(k.depth)}`).join(","));
        }
      }
      commands.push(argv);
    }
    const reviewDir = passDirs.env ?? passDirs[cleanPasses[0]];
    let finishFile = null;
    if (finish) {
      // After the three passes: the scene to his white, his phone's lens, clean edges, one grain. $0, silent.
      commands.push([
        python || "python3", "-I", finishScriptPath(),
        "--env", passDirs.env, "--depth", passDirs.depth, "--fg", passDirs.fg, "--out", `${out}/finish`,
        "--frames", fmt(frames), "--settings", JSON.stringify(finish),
      ]);
      finishFile = `${out}/finish/finished.mp4`;
    }
    return { ok: true, commands, cwd: outDir, reviewDir, passDirs, frameStep, sampled, meshStep, composite: Boolean(fg), notes, finishFile, finish, frames };
  }

  const relight = findScript(root, SCRIPT_CANDIDATES.relight, exists);
  const grade = findScript(root, SCRIPT_CANDIDATES.grade, exists);
  if (!relight.path) missing.push(`script not on this machine: ${relight.tried.join(", ")}`);
  if (!grade.path) missing.push(`script not on this machine: ${grade.tried.join(", ")}`);
  const model = needPath(root, inputs.model, "model", missing);
  const passes = needPath(root, inputs.passes, "passes", missing);
  const take = needPath(root, inputs.take_frames, "take_frames", missing);
  const placed = needPath(root, inputs.placed_frames, "placed_frames", missing);
  const homography = needPath(root, inputs.homography, "homography", missing);
  const fold = needPath(root, inputs.fold, "fold", missing);
  const first = needFrame(inputs.first, "first frame", missing);
  const last = needFrame(inputs.last, "last frame", missing);
  if (first !== null && last !== null && last < first) missing.push("last frame is before the first");
  if (missing.length) return { ok: false, error: missing.join("; "), missing };
  const outRel = `${String(outDir).replace(/\/$/, "")}/rel`;
  const outGrade = `${String(outDir).replace(/\/$/, "")}/static_fg_d1`;
  const py = python || "python3";
  const relightArgv = [
    py, "-I", relight.path,
    model, passes, take, placed, homography, fold,
    fmt(first), fmt(last), outRel,
    ...RELIGHT_FLAGS,
  ];
  if (Array.isArray(inputs.sun) && inputs.sun.length === 3 && inputs.sun.every((n) => Number.isFinite(Number(n)))) {
    relightArgv.push("--sun", inputs.sun.map((n) => fmt(Number(n))).join(","));
  }
  const gradeArgv = [
    py, "-I", grade.path,
    outRel, placed, homography, outGrade,
    fmt(first), fmt(last),
    ...GRADE_FLAGS,
  ];
  return { ok: true, commands: [relightArgv, gradeArgv], cwd: outDir, reviewDir: outGrade };
}

// ---------------------------------------------------------------------------------------------- a take's matte
// Method "take-matte" (takeMatte.mjs). Four fixed commands: a probe of the take (and of the matte made from it), the
// matting itself (take_matte.py, run by the matting venv's Python, SAM 3 then MatAnyone2), one encode of the alpha
// PNGs into the matte, and one side-by-side still. Every argument is built here; the files are the worker's own,
// fetched from AVT or written in the job's own folder. A job row supplies nothing but the options, and those reach
// the matting only as a JSON file the worker writes after checking them (takeMatte.mjs validateMatteOptions).

/** A take for a matte, at most this many pixels on its longer side, and at most this many frames. */
export const MATTE_SIDE_MAX = 4096;
export const MATTE_FRAMES_MAX = 20_000;
/** The matte's encode: H.264 grey, full range, near lossless. Read back by the mask-in exactly (tested). */
export const MATTE_CRF = 4;
/** The stills' height at most: take and matte side by side. */
export const MATTE_STILL_HEIGHT = 1280;
const RATE_RE = /^(\d{1,9})\/(\d{1,9})$/;

/**
 * The one command that reads what a take for a matte is (and, after, what the matte is): ffprobe over its picture
 * streams, counting each one's frames twice, as packets and as decoded frames. A file cut with an edit list counts
 * packets it never plays, and a matte must have the frames the take plays. It decodes the file once.
 */
export function matteTakeProbeCommand({ ffprobe, file } = {}) {
  if (typeof ffprobe !== "string" || ffprobe === "") throw new Error("the matte probe needs ffprobe");
  if (!absolute(file)) throw new Error("the matte probe needs an absolute file path");
  return [
    ffprobe, "-v", "error", "-select_streams", "v", "-count_frames", "-count_packets",
    "-show_entries", "stream=index,codec_type,width,height,avg_frame_rate,r_frame_rate,nb_read_frames,nb_read_packets:stream_disposition=attached_pic:stream_side_data=rotation",
    "-of", "json", file,
  ];
}

/**
 * What matteTakeProbeCommand printed, read: { ok, frames, packets, width, height, rate, fps } with the size as a
 * player shows it, or { ok: false, error } in words: not one picture stream, counts that cannot be read, a rate
 * that is not a rate. Cover art (an attached picture) is not a picture stream. Pure.
 */
export function readMatteTakeProbe(stdout, what = "the take") {
  let parsed;
  try {
    parsed = JSON.parse(String(stdout ?? ""));
  } catch {
    return { ok: false, error: `${what} could not be read as a video` };
  }
  const streams = (Array.isArray(parsed?.streams) ? parsed.streams : []).filter((s) => s?.codec_type === "video" && Number(s?.disposition?.attached_pic ?? 0) !== 1);
  if (streams.length !== 1) return { ok: false, error: `${what} has ${streams.length} picture streams; a matte is made of a file with exactly one` };
  const stream = streams[0];
  const frames = Number(stream.nb_read_frames);
  const packets = Number(stream.nb_read_packets);
  if (!wholeIn(frames, 1, 10_000_000) || !wholeIn(packets, 1, 10_000_000)) return { ok: false, error: `${what}'s count of frames could not be read` };
  if (!wholeIn(stream.width, 2, 65_535) || !wholeIn(stream.height, 2, 65_535)) return { ok: false, error: `${what}'s picture size could not be read` };
  const turns = (Array.isArray(stream.side_data_list) ? stream.side_data_list : []).map((d) => Number(d?.rotation)).filter((r) => Number.isFinite(r));
  const quarter = turns.some((r) => Math.abs(Math.round(r)) % 180 === 90);
  const rateOf = (raw) => {
    const m = RATE_RE.exec(String(raw ?? ""));
    if (!m || Number(m[2]) === 0) return null;
    const perSecond = Number(m[1]) / Number(m[2]);
    return perSecond >= 1 && perSecond <= 1000 ? { rate: `${Number(m[1])}/${Number(m[2])}`, fps: Math.round(perSecond * 1000) / 1000 } : null;
  };
  const rate = rateOf(stream.avg_frame_rate) ?? rateOf(stream.r_frame_rate);
  if (!rate) return { ok: false, error: `${what} gives no frame rate that reads` };
  const width = quarter ? stream.height : stream.width;
  const height = quarter ? stream.width : stream.height;
  return { ok: true, frames, packets, width, height, rate: rate.rate, fps: rate.fps };
}

/** The matting script, which ships with AVT beside this file. */
export function takeMatteScriptPath() {
  try {
    return fileURLToPath(new URL("./take_matte.py", import.meta.url));
  } catch {
    return join(process.cwd(), "workers/blender/take_matte.py");
  }
}

/**
 * The matting: the matting venv's Python, isolated (-I: no script folder, no user site, no PYTHON* variable), on
 * take_matte.py. It writes a_000001.png … into `outDir`, one per take frame, and its result to `reportFile`.
 */
export function takeMatteCommand({ python, script = takeMatteScriptPath(), take, ffmpeg, width, height, frames, settingsFile, outDir, reportFile, matanyoneDir, matanyoneSha256 = "", sam3Dir } = {}) {
  if (!absolute(python)) throw new Error("the matting needs the absolute path of the matting venv's Python (AVT_MATTING_PYTHON)");
  if (typeof ffmpeg !== "string" || ffmpeg === "") throw new Error("the matting needs ffmpeg");
  for (const [what, value] of [["script", script], ["take file", take], ["settings file", settingsFile], ["output folder", outDir], ["report file", reportFile], ["MatAnyone2 folder (AVT_MATANYONE2_DIR)", matanyoneDir], ["SAM 3 folder (AVT_SAM3_DIR)", sam3Dir]]) {
    if (!absolute(value)) throw new Error(`the matting needs an absolute ${what} path`);
  }
  if (!wholeIn(width, 2, MATTE_SIDE_MAX) || !wholeIn(height, 2, MATTE_SIDE_MAX)) throw new Error(`the matting needs the take's size, each side from 2 to ${MATTE_SIDE_MAX}`);
  if (!wholeIn(frames, 1, MATTE_FRAMES_MAX)) throw new Error(`the matting needs the take's count of frames, 1 to ${MATTE_FRAMES_MAX}`);
  if (matanyoneSha256 !== "" && !/^[0-9a-f]{64}$/.test(matanyoneSha256)) throw new Error("the MatAnyone2 weights' expected sha256 is not a sha256 (AVT_MATANYONE2_SHA256)");
  return [
    python, "-I", script,
    "--take", take,
    "--ffmpeg", ffmpeg,
    "--width", String(width),
    "--height", String(height),
    "--frames", String(frames),
    "--settings", settingsFile,
    "--out-dir", outDir,
    "--report", reportFile,
    "--matanyone-dir", matanyoneDir,
    ...(matanyoneSha256 ? ["--matanyone-sha256", matanyoneSha256] : []),
    "--sam3-dir", sam3Dir,
  ];
}

/**
 * The one encode of the matte: the alpha PNGs (a_000001.png …), at the matting's size, brought to the take's size
 * and written once as H.264 grey, full range, at the take's own frame rate, exactly `frames` pictures. One matte
 * frame for each take frame: the mask-in pairs them by index (allowlist takeDecodeCommand).
 */
export function matteEncodeCommand({ ffmpeg, alphaDir, rate, frames, width, height, outFile, crf = MATTE_CRF } = {}) {
  if (typeof ffmpeg !== "string" || ffmpeg === "") throw new Error("the matte encode needs ffmpeg");
  for (const [what, value] of [["alpha folder", alphaDir], ["output file", outFile]]) if (!absolute(value)) throw new Error(`the matte encode needs an absolute ${what} path`);
  if (alphaDir.includes("%")) throw new Error("the matte encode's alpha folder has a % in its path");
  if (!RATE_RE.test(String(rate ?? "")) || Number(RATE_RE.exec(rate)[2]) === 0) throw new Error("the matte encode needs the take's frame rate as n/d");
  if (!wholeIn(frames, 1, MATTE_FRAMES_MAX)) throw new Error("the matte encode needs a count of frames");
  if (!wholeIn(width, 2, MATTE_SIDE_MAX) || !wholeIn(height, 2, MATTE_SIDE_MAX)) throw new Error("the matte encode needs the take's size");
  if (!wholeIn(crf, 0, 51)) throw new Error("the matte encode needs a crf from 0 to 51");
  return [
    ffmpeg, "-hide_banner", "-nostdin", "-v", "error", "-y",
    "-framerate", rate,
    "-start_number", "1",
    "-i", join(alphaDir, "a_%06d.png"),
    "-vf", `scale=${width}:${height}:flags=bicubic,format=gray`,
    "-frames:v", String(frames),
    "-c:v", "libx264", "-preset", "medium", "-crf", String(crf),
    "-pix_fmt", "gray", "-color_range", "pc",
    "-an", "-sn", "-dn",
    "-movflags", "+faststart",
    outFile,
  ];
}

/**
 * One still of a matte: take frame `frame` (counted from 1) and the matte's same frame, side by side, take on the
 * left, both at the same height (the take's, at most MATTE_STILL_HEIGHT). The matte is read the way the mask-in
 * reads it (in_range=auto, out to full).
 */
export function matteStillCommand({ ffmpeg, takeFile, matteFile, frame, height, outFile } = {}) {
  if (typeof ffmpeg !== "string" || ffmpeg === "") throw new Error("the matte still needs ffmpeg");
  for (const [what, value] of [["take file", takeFile], ["matte file", matteFile], ["output file", outFile]]) if (!absolute(value)) throw new Error(`the matte still needs an absolute ${what} path`);
  if (!wholeIn(frame, 1, MATTE_FRAMES_MAX)) throw new Error("the matte still needs a frame of the take");
  if (!wholeIn(height, 2, MATTE_SIDE_MAX)) throw new Error("the matte still needs the take's height");
  const h = Math.min(MATTE_STILL_HEIGHT, height) - (Math.min(MATTE_STILL_HEIGHT, height) % 2);
  const pick = `select='eq(n,${frame - 1})'`;
  const graph = [
    "sws_flags=accurate_rnd+full_chroma_int+bicubic",
    `[0:v:0]${pick},scale=-2:${h},format=rgb24[take]`,
    `[1:v:0]${pick},scale=-2:${h}:in_range=auto:out_range=full,format=gray,format=rgb24[matte]`,
    "[take][matte]hstack=inputs=2[still]",
  ].join(";");
  return [
    ffmpeg, "-hide_banner", "-nostdin", "-v", "error", "-y",
    "-i", takeFile,
    "-i", matteFile,
    "-filter_complex", graph,
    "-map", "[still]",
    "-an", "-sn", "-dn",
    "-frames:v", "1", "-update", "1", "-q:v", "3",
    outFile,
  ];
}

// ---------------------------------------------------------------------------------------------- a clip slowed down
// Method "clip-retime" (clipRetime.mjs). Three fixed commands: the probe (matteTakeProbeCommand, the same count of
// frames twice), the one retime encode below, and one still per output frame asked. The job row supplies only the
// speed, the method and the output rate, each checked before it reaches a filter.

export const RETIME_FRAMES_MAX = 50_000;
export const RETIME_SIDE_MAX = 8192;
/** The slowed clip's encode: H.264 yuv420p, near lossless, so the mask-in reads a plate close to what was made. */
export const RETIME_CRF = 12;
const RETIME_METHOD_FILTERS = {
  // motion-compensated in-betweens: overlapped blocks, bidirectional motion search, variable-size blocks
  mci: (fps) => `minterpolate=fps=${fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`,
  blend: (fps) => `framerate=fps=${fps}`,
  repeat: (fps) => `fps=${fps}`,
};

/** The filter graph of a retime, as one string. Exported so the job can record exactly what ran. Pure. */
export function clipRetimeFilter({ speed, method, outFps } = {}) {
  if (typeof speed !== "number" || !Number.isFinite(speed) || speed < 0.1 || speed > 1) throw new Error("the retime needs a speed from 0.1 to 1");
  if (!Object.hasOwn(RETIME_METHOD_FILTERS, method)) throw new Error("the retime's method has to be mci, blend or repeat");
  if (!wholeIn(outFps, 1, 120)) throw new Error("the retime needs a whole output rate from 1 to 120");
  // the pictures' times stretched by 1/speed, new frames made at the output rate, the last frame held so the count
  // is always reached (-frames:v cuts it to exactly the expected count), then 8-bit 4:2:0
  const stretch = Number((1 / speed).toFixed(6));
  return `setpts=(PTS-STARTPTS)*${stretch},${RETIME_METHOD_FILTERS[method](outFps)},tpad=stop_mode=clone:stop=-1,format=yuv420p`;
}

/** The one retime encode: exactly `frames` pictures at `outFps`, H.264, BT.709 tagged, no audio. */
export function clipRetimeCommand({ ffmpeg, source, outFile, speed, method, outFps, frames, crf = RETIME_CRF } = {}) {
  if (typeof ffmpeg !== "string" || ffmpeg === "") throw new Error("the retime needs ffmpeg");
  for (const [what, value] of [["source file", source], ["output file", outFile]]) if (!absolute(value)) throw new Error(`the retime needs an absolute ${what} path`);
  if (!wholeIn(frames, 1, RETIME_FRAMES_MAX)) throw new Error(`the retime needs a count of frames from 1 to ${RETIME_FRAMES_MAX}`);
  if (!wholeIn(crf, 0, 51)) throw new Error("the retime needs a crf from 0 to 51");
  const filter = clipRetimeFilter({ speed, method, outFps });
  return [
    ffmpeg, "-hide_banner", "-nostdin", "-v", "error", "-y",
    "-i", source,
    "-map", "0:v:0",
    "-vf", filter,
    "-r", String(outFps),
    "-frames:v", String(frames),
    "-c:v", "libx264", "-preset", "medium", "-crf", String(crf),
    "-pix_fmt", "yuv420p",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-an", "-sn", "-dn",
    "-movflags", "+faststart",
    outFile,
  ];
}

/** One still of a slowed clip: output frame `frame` (counted from 1), at most 1280 high, as a JPEG. */
export function clipStillCommand({ ffmpeg, file, frame, height, outFile } = {}) {
  if (typeof ffmpeg !== "string" || ffmpeg === "") throw new Error("the still needs ffmpeg");
  for (const [what, value] of [["clip file", file], ["output file", outFile]]) if (!absolute(value)) throw new Error(`the still needs an absolute ${what} path`);
  if (!wholeIn(frame, 1, RETIME_FRAMES_MAX)) throw new Error("the still needs a frame of the clip");
  if (!wholeIn(height, 2, RETIME_SIDE_MAX)) throw new Error("the still needs the clip's height");
  const h = Math.min(1280, height) - (Math.min(1280, height) % 2);
  return [
    ffmpeg, "-hide_banner", "-nostdin", "-v", "error", "-y",
    "-i", file,
    "-vf", `select='eq(n,${frame - 1})',scale=-2:${h}`,
    "-an", "-sn", "-dn",
    "-frames:v", "1", "-update", "1", "-q:v", "3",
    outFile,
  ];
}
