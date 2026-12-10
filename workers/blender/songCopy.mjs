// The song review copy of a crane job (method "meditate-crane"). $0. No Blender, no picture is made.
//
// The job's review file is silent and stays that way: review.mp4 is written and uploaded exactly as before.
// This step writes a second file beside it, review_song.mp4: the same pictures, copied and never encoded
// again, with the project's song under them from the shot's own start on the song.
//
// The song comes from AVT, not from a path on this machine. The claim hands it as a signed file with the
// shot's song time (edit-render-worker-api, _shared/craneSong.ts). It is downloaded into the input cache and
// checked against its asset row the same way a take sync's song is (takeSync.mjs fetchInput). The song file
// is only read. It is never an output and never uploaded.
//
// Nothing here throws. A song that was not handed over, a download that fails or an ffmpeg that fails ends
// in "no, and why", and the job completes with its silent file.
import { spawn } from "node:child_process";
import { existsSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { fetchInput, inputCacheDir, storageHostOf } from "./takeSync.mjs";

export const SONG_COPY_METHOD = "meditate-crane";
export const SONG_COPY_FILE = "review_song.mp4";
/** A song is a few tens of MB. A download that takes longer than this is given up, and the render goes on. */
export const SONG_DOWNLOAD_TIMEOUT_MS = 3 * 60 * 1000;
/**
 * The mux copies the pictures and encodes a few seconds of sound: it takes about a second. One that is still
 * running after this long is stopped, so a stuck ffmpeg can never hold a finished render. (Found while this was
 * built, 10 Dec 2026: ffmpeg's own AAC encoder did not return on a mono test tone at 192k. A stereo one did.)
 */
export const MUX_TIMEOUT_MS = 2 * 60 * 1000;

/** A reason as one plain line: no line break, no link (a signed link must never reach a log), not long. */
export function plainWhy(e) {
  const text = e instanceof Error ? e.message : String(e ?? "");
  return text.replace(/[\r\n]+/g, " ").replace(/https?:\/\/\S+/gi, "[link]").replace(/\btoken=\S+/gi, "token=[hidden]").trim().slice(0, 240) || "no reason was given";
}

/** Seconds as ffmpeg reads them: up to six decimals, no exponent. */
function seconds(n) {
  return String(Number(n.toFixed(6)));
}

/** The check that the copy has sound is one ffprobe of a small file. One that has not answered by now is given up. */
export const SOUND_CHECK_TIMEOUT_MS = 30 * 1000;

/**
 * The stretch of the song that sits under the clip: from the shot's start on the song, for as long as the review
 * file itself runs. A quick-check preview holds each painted frame and can run a few frames past frames / fps, so
 * the file's own length is used when it was read; frames / fps stands in when it was not.
 */
export function songWindow({ startSeconds, frames, fps = 24, reviewSeconds = null } = {}) {
  if (typeof startSeconds !== "number" || !Number.isFinite(startSeconds) || startSeconds < 0) return { ok: false, why: "the shot's start on the song does not read as a time" };
  if (typeof frames !== "number" || !Number.isInteger(frames) || frames < 1) return { ok: false, why: "the clip's picture count does not read" };
  if (typeof fps !== "number" || !Number.isFinite(fps) || fps <= 0) return { ok: false, why: "the clip's frame rate does not read" };
  // the file's own length is believed only near frames / fps: a held last frame adds a fraction of a second, and a
  // reading far from it is a bad probe, not a longer clip
  const planned = frames / fps;
  const read = typeof reviewSeconds === "number" && Number.isFinite(reviewSeconds) && reviewSeconds > 0 && Math.abs(reviewSeconds - planned) <= 1;
  const duration = read ? reviewSeconds : planned;
  return { ok: true, start: startSeconds, duration, end: startSeconds + duration, frames, fps };
}

/**
 * The mux. The picture stream is copied. The song is input 1, cut by -ss and -t before it is read, and encoded
 * AAC 192k. No fade, no gain, no filter. The only file written is `out`, which is neither input.
 */
export function songCopyArgv(ffmpeg, review, song, out, window) {
  if (!window?.ok) throw new Error("the song window is not set");
  if (out === review || out === song) throw new Error("the song copy cannot be written over one of its inputs");
  return [
    ffmpeg, "-y",
    "-i", review,
    "-ss", seconds(window.start), "-t", seconds(window.duration), "-i", song,
    "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "copy",
    "-c:a", "aac", "-b:a", "192k",
    out,
  ];
}

/** The job log's line for a copy that was made, after the event name SONG_COPY. */
export function songCopyDetail(window) {
  return `wrote ${SONG_COPY_FILE}: song ${window.start.toFixed(3)} to ${window.end.toFixed(3)} s under ${window.frames} pictures`;
}

/**
 * The song for this job, on disk and checked, before the render starts: a signed link lasts two hours and a full
 * render can outlast it. Returns { ok, path, sha256, verified, assetId, startSeconds } or { ok: false, why }.
 */
export async function fetchSong(claim, { workDir, fetchOne = fetchInput, fetchImpl = fetch, dir = inputCacheDir(), storageHost = storageHostOf(), timeoutMs = SONG_DOWNLOAD_TIMEOUT_MS } = {}) {
  try {
    const song = claim?.song;
    if (!song || typeof song !== "object") {
      const note = typeof claim?.songNote === "string" && claim.songNote.trim() ? claim.songNote : "AVT handed no song with this job";
      return { ok: false, why: plainWhy(note) };
    }
    if (typeof song.startSeconds !== "number" || !Number.isFinite(song.startSeconds) || song.startSeconds < 0) return { ok: false, why: "AVT handed the song with no start time for this shot" };
    if (!claim?.songUpload?.signedUrl) return { ok: false, why: "AVT handed the song with no upload for the copy" };
    // with no scratch volume set, the song is kept in this job's own folder
    const cache = dir || (workDir ? join(workDir, "song-input") : null);
    const file = await fetchOne({ ...song, role: "song" }, { dir: cache, fetchImpl, storageHost, timeoutMs });
    return { ok: true, path: file.path, sha256: file.sha256, verified: file.verified === true, assetId: song.assetId ?? null, startSeconds: song.startSeconds };
  } catch (e) {
    return { ok: false, why: plainWhy(e) };
  }
}

/**
 * Whether a file has a sound stream: true, false, or null when ffprobe could not say in time. ffmpeg exits 0 and
 * writes pictures only when the song has already ended at the shot's start, so a made file is not proof of sound.
 */
export function soundIn(ffprobe, file, { spawnImpl = spawn, timeoutMs = SOUND_CHECK_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawnImpl(ffprobe, ["-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type", "-of", "csv=p=0", file], { stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      resolve(null);
      return;
    }
    let out = "";
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      try {
        child.kill?.("SIGKILL");
      } catch {
        // already gone
      }
      done(null);
    }, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    child.stdout?.on("data", (chunk) => {
      out = `${out}${chunk}`.slice(-2000);
    });
    child.on("error", () => done(null));
    child.on("close", (code) => done(code === 0 ? /\baudio\b/.test(out) : null));
  });
}

/** Run the mux, and stop it when it does not finish in time. Rejects with ffmpeg's last lines when it fails. */
export function runMux(argv, { spawnImpl = spawn, cwd, timeoutMs = MUX_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawnImpl(argv[0], argv.slice(1), { cwd, stdio: ["ignore", "ignore", "pipe"] });
    } catch (e) {
      reject(e);
      return;
    }
    let stderr = "";
    let stopped = false;
    const timer = setTimeout(() => {
      stopped = true;
      try {
        child.kill?.("SIGKILL");
      } catch {
        // already gone
      }
      reject(new Error(`ffmpeg did not finish in ${Math.round(timeoutMs / 1000)} seconds and was stopped`));
    }, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    child.stderr?.on("data", (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-4000);
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (stopped) return;
      if (code === 0) resolve({ stderr });
      else reject(new Error(stderr.trim().split(/\r?\n/).slice(-3).join(" ") || `ffmpeg exited ${code}`));
    });
  });
}

/**
 * Write review_song.mp4 beside the silent review. `run` runs one argv and rejects when it fails or is stopped.
 * Returns { ok, file, bytes, window } or { ok: false, why }. The silent review and the song are only read. A copy
 * that was not finished is removed, so a part of a file is never taken for the copy.
 */
export async function makeSongCopy({ song, review, workDir, frames, fps = 24, reviewSeconds = null, ffmpeg = "ffmpeg", ffprobe = "ffprobe", run = runMux, hasSound = (f) => soundIn(ffprobe, f), exists = existsSync, stat = statSync, remove = (f) => rmSync(f, { force: true }) } = {}) {
  let file = null;
  try {
    if (!song?.ok) return { ok: false, why: song?.why || "there is no song for this job" };
    const window = songWindow({ startSeconds: song.startSeconds, frames, fps, reviewSeconds });
    if (!window.ok) return window;
    const out = join(workDir, SONG_COPY_FILE);
    const argv = songCopyArgv(ffmpeg, review, song.path, out, window);
    const at = argv.indexOf("-c:v");
    if (at < 0 || argv[at + 1] !== "copy") return { ok: false, why: "the song copy must copy the pictures, not encode them" };
    file = out;
    await run(argv);
    if (!exists(file)) return { ok: false, why: "ffmpeg finished and wrote no song copy" };
    // a copy with no sound is never passed on as "with the song"
    const sound = await hasSound(file);
    if (sound !== true) {
      remove(file);
      return { ok: false, why: sound === false ? "the song has already ended where this shot starts, so there is no sound to lay under it" : "the copy could not be checked for sound" };
    }
    return { ok: true, file, bytes: stat(file).size, window };
  } catch (e) {
    if (file) {
      try {
        remove(file);
      } catch {
        // nothing to remove
      }
    }
    return { ok: false, why: `ffmpeg could not lay the song under the pictures (${plainWhy(e)})` };
  }
}
