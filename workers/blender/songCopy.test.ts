import { describe, expect, it, vi } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync as fileExists, mkdirSync as makeDir, mkdtempSync as makeTempDir, readFileSync as readFile, rmSync as removeDir } from "node:fs";
import { tmpdir as osTmp } from "node:os";
import { join as joinPath } from "node:path";
import { MUX_TIMEOUT_MS, SONG_COPY_FILE, fetchSong, makeSongCopy, plainWhy, runMux, songCopyArgv, songCopyDetail, songWindow } from "./songCopy.mjs";
import { silentReviewArgv } from "./worker.mjs";

const SONG = "14eedbe0-3068-4526-b38d-117cee141dce";
const SIGNED = "https://p.supabase.co/storage/v1/object/sign/project-audio/u/p/song.wav?token=eyJsecret";

describe("the stretch of the song under a clip", () => {
  it("runs from the shot's start on the song for frames / fps", () => {
    const w = songWindow({ startSeconds: 65 / 24, frames: 131, fps: 24 });
    expect(w).toMatchObject({ ok: true, frames: 131, fps: 24 });
    expect(w.start).toBeCloseTo(2.708333, 6);
    expect(w.duration).toBeCloseTo(131 / 24, 9);
    expect(w.end).toBeCloseTo(196 / 24, 9);
    expect(songCopyDetail(w)).toBe("wrote review_song.mp4: song 2.708 to 8.167 s under 131 pictures");
    expect(songWindow({ startSeconds: 0, frames: 192 })).toMatchObject({ ok: true, start: 0, duration: 8, end: 8 });
  });

  it("refuses a start, a picture count or a rate that does not read", () => {
    expect(songWindow({ startSeconds: -1, frames: 192 }).ok).toBe(false);
    expect(songWindow({ startSeconds: Number.NaN, frames: 192 }).ok).toBe(false);
    expect(songWindow({ startSeconds: "3", frames: 192 }).ok).toBe(false);
    expect(songWindow({ startSeconds: 3, frames: 0 }).ok).toBe(false);
    expect(songWindow({ startSeconds: 3, frames: 12.5 }).ok).toBe(false);
    expect(songWindow({ startSeconds: 3, frames: undefined }).ok).toBe(false);
    expect(songWindow({ startSeconds: 3, frames: 192, fps: 0 }).ok).toBe(false);
    expect(songWindow().ok).toBe(false);
  });
});

describe("the mux", () => {
  const argv = songCopyArgv("ffmpeg", "/job/review.mp4", "/cache/song.wav", "/job/review_song.mp4", songWindow({ startSeconds: 24.9, frames: 192, fps: 24 }));

  it("copies the pictures and cuts the song by the shot's start and frames / fps", () => {
    expect(argv).toEqual([
      "ffmpeg", "-y",
      "-i", "/job/review.mp4",
      "-ss", "24.9", "-t", "8", "-i", "/cache/song.wav",
      "-map", "0:v:0", "-map", "1:a:0",
      "-c:v", "copy",
      "-c:a", "aac", "-b:a", "192k",
      "/job/review_song.mp4",
    ]);
    expect(argv[argv.indexOf("-c:v") + 1]).toBe("copy");
    // -ss and -t sit before the song, so they cut the song and never the pictures
    expect(argv.indexOf("-ss")).toBeGreaterThan(argv.indexOf("/job/review.mp4"));
    expect(argv.indexOf("-t")).toBeLessThan(argv.indexOf("/cache/song.wav"));
    const odd = songCopyArgv("ffmpeg", "a.mp4", "s.wav", "o.mp4", songWindow({ startSeconds: 65 / 24, frames: 131, fps: 24 }));
    expect(odd[odd.indexOf("-ss") + 1]).toBe("2.708333");
    expect(odd[odd.indexOf("-t") + 1]).toBe("5.458333");
  });

  it("has no fade, no gain and no filter, and encodes no picture", () => {
    for (const flag of ["-af", "-filter:a", "-filter", "-filter_complex", "-vf", "-filter:v", "-ar", "-ac", "-vol", "-shortest", "-an", "-crf", "-r"]) expect(argv).not.toContain(flag);
    expect(argv.join(" ")).not.toMatch(/afade|volume|loudnorm|libx264/);
    expect(argv.filter((a) => a === "-c:v")).toHaveLength(1);
  });

  it("writes one file, and never over the silent review or the song", () => {
    const w = songWindow({ startSeconds: 0, frames: 24 });
    expect(() => songCopyArgv("ffmpeg", "/job/review.mp4", "/cache/song.wav", "/job/review.mp4", w)).toThrow(/over one of its inputs/);
    expect(() => songCopyArgv("ffmpeg", "/job/review.mp4", "/cache/song.wav", "/cache/song.wav", w)).toThrow(/over one of its inputs/);
    expect(() => songCopyArgv("ffmpeg", "a", "b", "c", { ok: false })).toThrow();
    // every path after the output flag list is the output: the two inputs each follow an -i
    expect(argv.filter((a) => a === "/cache/song.wav")).toHaveLength(1);
    expect(argv[argv.indexOf("/cache/song.wav") - 1]).toBe("-i");
    expect(argv[argv.length - 1]).toBe(`/job/${SONG_COPY_FILE}`);
  });
});

describe("the song from AVT", () => {
  const claim = { song: { role: "song", assetId: SONG, sha256: "a".repeat(64), bytes: 10, name: "song.wav", signedUrl: SIGNED, startSeconds: 24.9 }, songUpload: { signedUrl: "https://p.supabase.co/up" } };

  it("is fetched through the checked download, into the cache or the job's own folder", async () => {
    const fetchOne = vi.fn(async () => ({ path: "/cache/aaaa.wav", sha256: "a".repeat(64), verified: true, cached: false }));
    const got = await fetchSong(claim, { workDir: "/job", fetchOne, dir: "/cache", storageHost: "p.supabase.co" });
    expect(got).toEqual({ ok: true, path: "/cache/aaaa.wav", sha256: "a".repeat(64), verified: true, assetId: SONG, startSeconds: 24.9 });
    expect(fetchOne).toHaveBeenCalledWith(expect.objectContaining({ role: "song", assetId: SONG, signedUrl: SIGNED }), expect.objectContaining({ dir: "/cache", storageHost: "p.supabase.co", timeoutMs: 180000 }));
    await fetchSong(claim, { workDir: "/job", fetchOne, dir: null });
    expect(fetchOne).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ dir: "/job/song-input" }));
  });

  it("answers with the reason when there is no song, and keeps a link out of it", async () => {
    const fetchOne = vi.fn();
    expect(await fetchSong({}, { fetchOne })).toEqual({ ok: false, why: "AVT handed no song with this job" });
    expect(await fetchSong({ songNote: "this project has no song uploaded" }, { fetchOne })).toEqual({ ok: false, why: "this project has no song uploaded" });
    expect(await fetchSong({ song: { ...claim.song, startSeconds: null }, songUpload: claim.songUpload }, { fetchOne })).toMatchObject({ ok: false, why: expect.stringContaining("no start time") });
    expect(await fetchSong({ song: claim.song }, { fetchOne })).toMatchObject({ ok: false, why: expect.stringContaining("no upload") });
    expect(fetchOne).not.toHaveBeenCalled();
    const failing = vi.fn(async () => { throw new Error(`the song file could not be fetched from AVT (403) ${SIGNED}`); });
    const got = await fetchSong(claim, { workDir: "/job", fetchOne: failing, dir: "/cache" });
    expect(got).toEqual({ ok: false, why: "the song file could not be fetched from AVT (403) [link]" });
    expect(plainWhy(new Error(`x\n${SIGNED}`))).toBe("x [link]");
  });

  it("refuses a link that is not a signed file from this project's Storage", async () => {
    const got = await fetchSong({ ...claim, song: { ...claim.song, signedUrl: "https://evil.test/storage/v1/object/sign/x" } }, { workDir: "/job", dir: "/cache", storageHost: "p.supabase.co", fetchImpl: vi.fn() });
    expect(got).toMatchObject({ ok: false, why: expect.stringContaining("did not sign the song file") });
  });
});

describe("making the copy, fail soft", () => {
  const song = { ok: true, path: "/cache/song.wav", sha256: "a".repeat(64), verified: true, assetId: SONG, startSeconds: 24.9 };

  it("runs the one mux and reports the file", async () => {
    const run = vi.fn(async () => ({ stdout: "", stderr: "" }));
    const made = await makeSongCopy({ song, review: "/job/review.mp4", workDir: "/job", frames: 192, fps: 24, ffmpeg: "ffmpeg", run, hasSound: async () => true, exists: () => true, stat: () => ({ size: 77 }) });
    expect(made).toMatchObject({ ok: true, file: "/job/review_song.mp4", bytes: 77, window: { start: 24.9, duration: 8, frames: 192 } });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0]).toEqual(songCopyArgv("ffmpeg", "/job/review.mp4", "/cache/song.wav", "/job/review_song.mp4", songWindow({ startSeconds: 24.9, frames: 192, fps: 24 })));
  });

  it("lays the song for as long as the review file runs, when its length was read", () => {
    // a 192-frame quick check paints 49 frames and holds each for 4: the file runs 196 frames
    expect(songWindow({ startSeconds: 24.9, frames: 192, fps: 24, reviewSeconds: 196 / 24 })).toMatchObject({ ok: true, duration: 196 / 24, frames: 192 });
    expect(songWindow({ startSeconds: 24.9, frames: 192, fps: 24, reviewSeconds: null })).toMatchObject({ duration: 8 });
    expect(songWindow({ startSeconds: 24.9, frames: 192, fps: 24, reviewSeconds: Number.NaN })).toMatchObject({ duration: 8 });
    expect(songWindow({ startSeconds: 24.9, frames: 192, fps: 24, reviewSeconds: 0 })).toMatchObject({ duration: 8 });
    // a reading far from frames / fps is a bad probe: the song is not laid to its end under an 8 second clip
    expect(songWindow({ startSeconds: 24.9, frames: 192, fps: 24, reviewSeconds: 3600 })).toMatchObject({ duration: 8 });
  });

  it("a copy with no sound, or one that cannot be checked, is removed and never passed on", async () => {
    const run = vi.fn(async () => ({ stdout: "", stderr: "" }));
    const remove = vi.fn();
    const base = { song, review: "/job/review.mp4", workDir: "/job", frames: 192, run, exists: () => true, stat: () => ({ size: 77 }), remove };
    expect(await makeSongCopy({ ...base, hasSound: async () => false })).toEqual({ ok: false, why: "the song has already ended where this shot starts, so there is no sound to lay under it" });
    expect(await makeSongCopy({ ...base, hasSound: async () => null })).toEqual({ ok: false, why: "the copy could not be checked for sound" });
    expect(remove.mock.calls).toEqual([["/job/review_song.mp4"], ["/job/review_song.mp4"]]);
  });

  it("never throws: no song, a bad window, a failed ffmpeg and a missing file are each a reason", async () => {
    const run = vi.fn(async () => ({}));
    expect(await makeSongCopy({ song: { ok: false, why: "this project has no song uploaded" }, review: "/job/review.mp4", workDir: "/job", frames: 192, run })).toEqual({ ok: false, why: "this project has no song uploaded" });
    expect(await makeSongCopy({ song: null, review: "/job/review.mp4", workDir: "/job", frames: 192, run })).toMatchObject({ ok: false });
    expect(await makeSongCopy({ song, review: "/job/review.mp4", workDir: "/job", frames: undefined, run })).toMatchObject({ ok: false, why: expect.stringContaining("picture count") });
    expect(run).not.toHaveBeenCalled();
    const failing = vi.fn(async () => { throw new Error("Invalid data found when processing input"); });
    expect(await makeSongCopy({ song, review: "/job/review.mp4", workDir: "/job", frames: 192, run: failing })).toEqual({ ok: false, why: "ffmpeg could not lay the song under the pictures (Invalid data found when processing input)" });
    expect(await makeSongCopy({ song, review: "/job/review.mp4", workDir: "/job", frames: 192, run, exists: () => false })).toEqual({ ok: false, why: "ffmpeg finished and wrote no song copy" });
    expect(await makeSongCopy()).toMatchObject({ ok: false });
  });

  it("removes a copy that was not finished, and never an input", async () => {
    const remove = vi.fn();
    const failing = vi.fn(async () => { throw new Error("stopped"); });
    await makeSongCopy({ song, review: "/job/review.mp4", workDir: "/job", frames: 192, run: failing, remove });
    expect(remove.mock.calls).toEqual([["/job/review_song.mp4"]]);
    // a work folder that would put the copy on top of the song: refused before anything runs, nothing removed
    remove.mockClear();
    const clash = await makeSongCopy({ song: { ...song, path: "/job/review_song.mp4" }, review: "/job/review.mp4", workDir: "/job", frames: 192, run: failing, remove });
    expect(clash.ok).toBe(false);
    expect(failing).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });

  it("stops a mux that does not finish, and passes on ffmpeg's own reason when it fails", async () => {
    const child = (onClose?: (cb: (code: number) => void) => void, err = "") => {
      const kill = vi.fn();
      return {
        kill,
        stderr: { on: (ev: string, cb: (chunk: string) => void) => { if (ev === "data" && err) cb(err); } },
        on: (ev: string, cb: (code: number) => void) => { if (ev === "close") onClose?.(cb); },
      };
    };
    const stuck = child();
    await expect(runMux(["ffmpeg", "-y"], { spawnImpl: () => stuck, timeoutMs: 20 })).rejects.toThrow("ffmpeg did not finish in 0 seconds and was stopped");
    expect(stuck.kill).toHaveBeenCalledWith("SIGKILL");
    const failed = child((cb) => cb(1), "line one\nStream map '1:a:0' matches no streams.\n");
    await expect(runMux(["ffmpeg"], { spawnImpl: () => failed })).rejects.toThrow("matches no streams");
    const fine = child((cb) => cb(0));
    const spawnImpl = vi.fn(() => fine);
    await expect(runMux(["ffmpeg", "-y", "a"], { spawnImpl, cwd: "/job" })).resolves.toBeTruthy();
    expect(spawnImpl).toHaveBeenCalledWith("ffmpeg", ["-y", "a"], { cwd: "/job", stdio: ["ignore", "ignore", "pipe"] });
    await expect(runMux(["ffmpeg"], { spawnImpl: () => { throw new Error("spawn ffmpeg ENOENT"); } })).rejects.toThrow("ENOENT");
    expect(MUX_TIMEOUT_MS).toBe(120000);
    // through makeSongCopy a stopped mux is a reason, not an error
    const made = await makeSongCopy({ song, review: "/job/review.mp4", workDir: "/job", frames: 192, run: (argv: string[]) => runMux(argv, { spawnImpl: () => child(), timeoutMs: 10 }), remove: () => {} });
    expect(made).toEqual({ ok: false, why: "ffmpeg could not lay the song under the pictures (ffmpeg did not finish in 0 seconds and was stopped)" });
  });
});

// Runs the real ffmpeg. Skipped where ffmpeg is not installed.
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;
describe("the copy as ffmpeg writes it", () => {
  const quiet = (argv: string[]) => execFileSync(argv[0], ["-v", "error", ...argv.slice(1)]);
  const sha = (file: string) => createHash("sha256").update(readFile(file)).digest("hex");
  /** The picture stream, one line per frame: its time stamps and the md5 of the decoded picture. */
  const frameMd5 = (file: string) =>
    execFileSync("ffmpeg", ["-v", "error", "-i", file, "-map", "0:v", "-f", "framemd5", "-"]).toString().split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  const streams = (file: string) => JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,duration,bit_rate", "-of", "json", file]).toString()).streams as { codec_type: string; codec_name: string; duration: string }[];
  /** Seconds into the file where the sound first rises above silence. */
  const firstSound = (file: string) => {
    const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", "48000", "-f", "s16le", "-"], { maxBuffer: 64 * 1024 * 1024 });
    for (let i = 0; i + 1 < pcm.length; i += 2) if (Math.abs(pcm.readInt16LE(i)) > 2000) return i / 2 / 48000;
    return null;
  };
  /** A 4 s stereo song: silence for 2 s, then a tone. Where the tone starts in a copy says where the song was cut. */
  const makeSong = (dir: string) => {
    const file = joinPath(dir, "song.wav");
    const side = (hz: number) => `if(gte(t\\,2)\\,0.5*sin(2*PI*${hz}*t)\\,0)`;
    quiet(["ffmpeg", "-f", "lavfi", "-i", `aevalsrc=${side(440)}|${side(660)}:s=48000:d=4`, "-c:a", "pcm_s16le", file]);
    return file;
  };
  const makeFrames = (dir: string, count: number) => {
    makeDir(joinPath(dir, "env"));
    quiet(["ffmpeg", "-f", "lavfi", "-i", "testsrc2=s=64x96:r=24", "-frames:v", String(count), "-pix_fmt", "rgb48be", joinPath(dir, "env", "f_%04d.png")]);
    return { kind: "png", dir: joinPath(dir, "env"), pattern: "f_%04d.png", start: 1 };
  };
  // the worker's own runner, with a short limit so a stuck ffmpeg fails the test instead of holding it
  const run = (argv: string[]) => runMux(argv, { timeoutMs: 20000 });

  it.skipIf(!hasFfmpeg)("keeps every picture of the silent review, adds one AAC stream of the clip's length, and changes neither input", async () => {
    const dir = makeTempDir(joinPath(osTmp(), "avt-song-copy-"));
    try {
      const frames = 36; // 1.5 s at 24 fps
      const review = joinPath(dir, "review.mp4");
      quiet(silentReviewArgv("ffmpeg", makeFrames(dir, frames), review));
      const songFile = makeSong(dir);
      const before = { review: sha(review), song: sha(songFile), pictures: frameMd5(review) };
      expect(before.pictures).toHaveLength(frames);
      expect(streams(review).map((s) => s.codec_type)).toEqual(["video"]);

      // the shot starts 1.5 s into the song: the tone at 2 s lands 0.5 s into the copy
      const made = await makeSongCopy({ song: { ok: true, path: songFile, startSeconds: 1.5 }, review, workDir: dir, frames, fps: 24, ffmpeg: "ffmpeg", run });
      expect(made.ok).toBe(true);
      expect(made.file).toBe(joinPath(dir, SONG_COPY_FILE));
      expect(frameMd5(made.file)).toEqual(before.pictures);
      const got = streams(made.file);
      expect(got.map((s) => s.codec_type).sort()).toEqual(["audio", "video"]);
      const audio = got.find((s) => s.codec_type === "audio")!;
      expect(audio.codec_name).toBe("aac");
      expect(Math.abs(Number(audio.duration) - frames / 24)).toBeLessThan(0.05);
      expect(Math.abs((firstSound(made.file) ?? -1) - 0.5)).toBeLessThan(0.03);
      // the silent review and the song are the bytes they were
      expect(sha(review)).toBe(before.review);
      expect(sha(songFile)).toBe(before.song);
      expect(streams(review).map((s) => s.codec_type)).toEqual(["video"]);

      // the same clip from the song's own start of the tone: sound from the first sample
      const dir2 = joinPath(dir, "second");
      makeDir(dir2);
      const again = await makeSongCopy({ song: { ok: true, path: songFile, startSeconds: 2 }, review, workDir: dir2, frames, fps: 24, ffmpeg: "ffmpeg", run });
      expect(again.ok).toBe(true);
      expect(firstSound(again.file) ?? 1).toBeLessThan(0.03);
      expect(frameMd5(again.file)).toEqual(before.pictures);
    } finally {
      removeDir(dir, { recursive: true, force: true });
    }
  });

  it.skipIf(!hasFfmpeg)("treats a preview that holds each painted frame the same way", async () => {
    const dir = makeTempDir(joinPath(osTmp(), "avt-song-copy-"));
    try {
      // 13 painted frames (1, 5, ..., 45, 48), each held for 4: the clip a 48-frame shot's quick check makes.
      // It runs 52 frames, so the song is laid for the file's own length, not for 48 / 24.
      const review = joinPath(dir, "review.mp4");
      quiet(silentReviewArgv("ffmpeg", makeFrames(dir, 13), review, { fps: 24, hold: 4 }));
      const songFile = makeSong(dir);
      const pictures = frameMd5(review);
      const made = await makeSongCopy({ song: { ok: true, path: songFile, startSeconds: 1 }, review, workDir: dir, frames: 48, fps: 24, reviewSeconds: 52 / 24, ffmpeg: "ffmpeg", run });
      expect(made.ok).toBe(true);
      expect(frameMd5(made.file)).toEqual(pictures);
      const audio = streams(made.file).find((s) => s.codec_type === "audio")!;
      expect(Math.abs(Number(audio.duration) - 52 / 24)).toBeLessThan(0.05);
      // a shot that starts after the song has ended: ffmpeg writes pictures only, and that is not a song copy
      const late = joinPath(dir, "late");
      makeDir(late);
      const none = await makeSongCopy({ song: { ok: true, path: songFile, startSeconds: 1000 }, review, workDir: late, frames: 48, fps: 24, ffmpeg: "ffmpeg", run });
      expect(none).toEqual({ ok: false, why: "the song has already ended where this shot starts, so there is no sound to lay under it" });
      expect(fileExists(joinPath(late, "review_song.mp4"))).toBe(false);
      expect(Math.abs((firstSound(made.file) ?? -1) - 1)).toBeLessThan(0.03);
    } finally {
      removeDir(dir, { recursive: true, force: true });
    }
  });

  it.skipIf(!hasFfmpeg)("leaves the silent review alone and answers with a reason when the song is not a sound file", async () => {
    const dir = makeTempDir(joinPath(osTmp(), "avt-song-copy-"));
    try {
      const review = joinPath(dir, "review.mp4");
      quiet(silentReviewArgv("ffmpeg", makeFrames(dir, 6), review));
      const before = sha(review);
      const made = await makeSongCopy({ song: { ok: true, path: joinPath(dir, "env", "f_0001.png"), startSeconds: 0 }, review, workDir: dir, frames: 6, fps: 24, ffmpeg: "ffmpeg", run });
      expect(made.ok).toBe(false);
      expect(made.why).toContain("ffmpeg could not lay the song under the pictures");
      expect(sha(review)).toBe(before);
    } finally {
      removeDir(dir, { recursive: true, force: true });
    }
  });
});
