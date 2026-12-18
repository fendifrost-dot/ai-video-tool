import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  chmodSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CACHE_DAYS_DEFAULT,
  KEEP_HOURS_DEFAULT,
  dirBytes,
  markKept,
  planSweep,
  removeJobDir,
  sweepLimits,
  sweepScratch,
} from "./scratchCleanup.mjs";
import { fetchInput } from "./takeSync.mjs";
import { pollOnce } from "./worker.mjs";

const HOUR = 3600 * 1000;
const GB = 1024 ** 3;
const NOW = Date.UTC(2026, 11, 18, 12);
// names cacheFileName writes: a sha256 (or asset-<uuid>) and the file's extension
const h = (c: string) => c.repeat(64);
const STALE = `${h("1")}.mp4`;
const A = `${h("a")}.mp4`;
const B = `${h("b")}.mp4`;
const C = `${h("c")}.mov`;
const FRESH = `${h("f")}.wav`;

const job = (name: string, ageHours: number, extra: Record<string, unknown> = {}) => ({
  name,
  mtimeMs: NOW - ageHours * HOUR,
  isDir: true,
  isLink: false,
  ...extra,
});
const file = (
  name: string,
  ageDays: number,
  size: number,
  extra: Record<string, unknown> = {},
) => ({ name, mtimeMs: NOW - ageDays * 24 * HOUR, size, isFile: true, isLink: false, ...extra });

describe("planSweep", () => {
  it("removes job folders past the keep time and leaves younger ones", () => {
    const plan = planSweep({
      now: NOW,
      jobDirs: [job("avt-blender-old", 25), job("avt-blender-new", 2)],
    });
    expect(plan.jobs).toEqual(["avt-blender-old"]);
  });

  it("never touches a folder in use, a link, a file, or anything not named as a job folder", () => {
    const plan = planSweep({
      now: NOW,
      keep: ["avt-blender-live"],
      jobDirs: [
        job("avt-blender-live", 100),
        job("avt-blender-link", 100, { isLink: true }),
        job("avt-blender-file", 100, { isDir: false }),
        job("avt-input-cache", 100),
        job("meditate_root", 100),
      ],
    });
    expect(plan.jobs).toEqual([]);
  });

  it("prunes cache files unused for the cache days, then the least recently used down to the cap", () => {
    const plan = planSweep({
      now: NOW,
      cacheMaxBytes: 10 * GB,
      cacheFiles: [
        file(STALE, 30, 1 * GB),
        file(A, 5, 6 * GB),
        file(B, 3, 4 * GB),
        file(C, 1, 3 * GB),
      ],
    });
    // stale goes on age; a (oldest use) goes to bring 13 GB under 10 GB; b and c stay
    expect(plan.cache).toEqual([STALE, A]);
    expect(plan.cacheBytesAfter).toBe(7 * GB);
  });

  it("keeps a cache under the cap and in use as it is", () => {
    const plan = planSweep({
      now: NOW,
      cacheFiles: [file(A, 1, 1 * GB), file(`${B}.part`, 1, 1 * GB)],
    });
    expect(plan.cache).toEqual([]);
  });

  it("does not count or remove links in the cache", () => {
    const plan = planSweep({
      now: NOW,
      cacheMaxBytes: 1,
      cacheFiles: [file(A, 99, 5 * GB, { isLink: true })],
    });
    expect(plan.cache).toEqual([]);
  });

  it("never counts or removes a file whose name the cache does not write, however old or large", () => {
    const plan = planSweep({
      now: NOW,
      cacheMaxBytes: 1,
      cacheFiles: [
        file("IMG_6550.MOV", 400, 5 * GB),
        file("song.wav", 400, 1 * GB),
        file(`${h("a").slice(0, 63)}.mp4`, 400, GB),
        file(`asset-12345678-1234-1234-1234-123456789abc.mov.part`, 400, GB),
      ],
    });
    expect(plan.cache).toEqual(["asset-12345678-1234-1234-1234-123456789abc.mov.part"]);
  });
});

describe("sweepLimits", () => {
  it("reads the three limits from the environment and falls back on bad values", () => {
    expect(
      sweepLimits({
        AVT_SCRATCH_KEEP_HOURS: "6",
        AVT_INPUT_CACHE_DAYS: "3",
        AVT_INPUT_CACHE_MAX_GB: "5",
      }),
    ).toEqual({ keepHours: 6, cacheDays: 3, cacheMaxBytes: 5 * GB });
    expect(sweepLimits({ AVT_SCRATCH_KEEP_HOURS: "-1", AVT_INPUT_CACHE_DAYS: "abc" })).toEqual({
      keepHours: KEEP_HOURS_DEFAULT,
      cacheDays: CACHE_DAYS_DEFAULT,
      cacheMaxBytes: 20 * GB,
    });
  });
});

describe("sweepScratch on disk", () => {
  let root: string;
  let outside: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "sweep-root-"));
    outside = mkdtempSync(join(tmpdir(), "sweep-outside-"));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  });

  const age = (p: string, ms: number) => {
    const t = new Date(NOW - ms);
    utimesSync(p, t, t);
  };

  it("removes old job folders and stale cache files, and nothing else", () => {
    const old = join(root, "avt-blender-old1");
    mkdirSync(join(old, "env"), { recursive: true });
    writeFileSync(join(old, "env", "f_0001.png"), "x".repeat(100));
    age(old, 30 * HOUR);
    const young = join(root, "avt-blender-young");
    mkdirSync(young);
    age(young, 1 * HOUR);
    mkdirSync(join(root, "meditate_root"));
    age(join(root, "meditate_root"), 999 * HOUR);
    const cache = join(root, "avt-input-cache");
    mkdirSync(cache);
    writeFileSync(join(cache, STALE), "s");
    age(join(cache, STALE), 20 * 24 * HOUR);
    writeFileSync(join(cache, FRESH), "f");
    age(join(cache, FRESH), 1 * HOUR);

    const swept = sweepScratch({
      root,
      now: NOW,
      limits: { keepHours: 24, cacheDays: 14, cacheMaxBytes: 20 * GB },
      sizeOfDir: dirBytes,
    });
    expect(swept.jobs).toEqual(["avt-blender-old1"]);
    expect(swept.cache).toEqual([STALE]);
    expect(swept.freedBytes).toBe(101);
    expect(swept.errors).toBe(0);
    expect(readdirSync(root).sort()).toEqual([
      "avt-blender-young",
      "avt-input-cache",
      "meditate_root",
    ]);
    expect(readdirSync(cache)).toEqual([FRESH]);
  });

  it("leaves a job-named link, and the folder it points at, in place", () => {
    writeFileSync(join(outside, "precious.mov"), "keep me");
    const link = join(root, "avt-blender-link");
    symlinkSync(outside, link);
    const swept = sweepScratch({
      root,
      now: NOW + 1000 * HOUR,
      limits: { keepHours: 1, cacheDays: 1, cacheMaxBytes: GB },
    });
    expect(swept.jobs).toEqual([]);
    expect(existsSync(join(outside, "precious.mov"))).toBe(true);
  });

  it("leaves media in a cache folder pointed at the wrong place, through the age and the cap prunes", () => {
    // AVT_INPUT_CACHE set to a folder of his media by mistake: only names the cache writes may go
    const media = join(outside, "media");
    mkdirSync(media);
    for (const n of ["IMG_6550.MOV", "MEDITATE.wav", "notes.txt"]) {
      writeFileSync(join(media, n), "x".repeat(1000));
      age(join(media, n), 400 * 24 * HOUR);
    }
    writeFileSync(join(media, A), "y".repeat(10));
    age(join(media, A), 400 * 24 * HOUR);
    const swept = sweepScratch({
      root,
      cacheDir: media,
      now: NOW,
      limits: { keepHours: 1, cacheDays: 1, cacheMaxBytes: 1 },
    });
    expect(swept.cache).toEqual([A]);
    expect(readdirSync(media).sort()).toEqual(["IMG_6550.MOV", "MEDITATE.wav", "notes.txt"]);
  });

  it("prunes the cache on disk down to the cap, least recently used first, .part included", () => {
    const cache = join(root, "avt-input-cache");
    mkdirSync(cache);
    writeFileSync(join(cache, A), "a".repeat(600));
    age(join(cache, A), 5 * HOUR);
    writeFileSync(join(cache, `${B}.part`), "b".repeat(300));
    age(join(cache, `${B}.part`), 3 * HOUR);
    writeFileSync(join(cache, C), "c".repeat(300));
    age(join(cache, C), 1 * HOUR);
    const swept = sweepScratch({
      root,
      now: NOW,
      limits: { keepHours: 24, cacheDays: 14, cacheMaxBytes: 700 },
    });
    expect(swept.cache).toEqual([A]);
    expect(swept.freedBytes).toBe(600);
    expect(swept.cacheBytesAfter).toBe(600);
    expect(readdirSync(cache).sort()).toEqual([`${B}.part`, C].sort());
  });

  it("skips the cache when the worker has none (cacheDir null)", () => {
    const cache = join(root, "avt-input-cache");
    mkdirSync(cache);
    writeFileSync(join(cache, STALE), "s");
    age(join(cache, STALE), 400 * 24 * HOUR);
    const swept = sweepScratch({ root, cacheDir: null, now: NOW });
    expect(swept.cache).toEqual([]);
    expect(existsSync(join(cache, STALE))).toBe(true);
  });

  it("does nothing with no scratch root", () => {
    expect(sweepScratch({ root: "" })).toEqual({
      jobs: [],
      cache: [],
      freedBytes: 0,
      cacheBytesAfter: null,
      errors: 0,
    });
  });
});

describe("removeJobDir and markKept", () => {
  it("never throws: a folder that cannot be removed is logged and left for the sweep", () => {
    const log = vi.fn();
    const ok = removeJobDir("/scratch/avt-blender-x", {
      remove: () => {
        throw new Error("EBUSY: resource busy");
      },
      log,
    });
    expect(ok).toBe(false);
    expect(log.mock.calls[0][0]).toMatch(/left for the sweep.*EBUSY/);
  });

  it("stamps a kept folder now, so its keep time counts from the failure", () => {
    const dir = mkdtempSync(join(tmpdir(), "kept-"));
    try {
      const long = new Date(NOW - 100 * HOUR);
      utimesSync(dir, long, long);
      expect(markKept(dir)).toBe(true);
      expect(Date.now() - statSync(dir).mtimeMs).toBeLessThan(60 * 1000);
      expect(markKept(join(dir, "gone"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a cache hit marks the file as just used", () => {
  it("touches the cached file when its hash checks out", async () => {
    const sha = "cd".repeat(32);
    const touch = vi.fn();
    const dir = mkdtempSync(join(tmpdir(), "cache-hit-"));
    try {
      const got = await fetchInput(
        {
          role: "take",
          sha256: sha,
          name: "IMG.mov",
          signedUrl: "https://x.supabase.co/storage/v1/object/sign/b/p?token=t",
        },
        {
          dir,
          exists: () => true,
          stat: () => ({ size: 3 }) as never,
          hash: async () => sha,
          touch,
          fetchImpl: vi.fn() as never,
        },
      );
      expect(got.cached).toBe(true);
      expect(touch).toHaveBeenCalledWith(join(dir, `${sha}.mov`));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a crane job's own folder", () => {
  let scratch: string;
  const prior = process.env.AVT_SCRATCH_DIR;
  beforeEach(() => {
    scratch = mkdtempSync(join(tmpdir(), "crane-scratch-"));
    process.env.AVT_SCRATCH_DIR = scratch;
  });
  afterEach(() => {
    chmodSync(scratch, 0o700);
    rmSync(scratch, { recursive: true, force: true });
    if (prior === undefined) delete process.env.AVT_SCRATCH_DIR;
    else process.env.AVT_SCRATCH_DIR = prior;
  });

  const craneInputs = {
    layers: "STUDIO/terrace/layers_6547_c16",
    plate: "STUDIO/terrace/plates/c16.png",
    clean: "STUDIO/terrace/plates/c16_clean.png",
    frames: 192,
    pct: 200,
    rise: 0.3,
    push: 0.22,
    side: 0.05,
    tilt: -6,
    pan: 0.6,
    ease: "sine",
    prow: 926,
  };
  const onDisk = (p: string) =>
    p.endsWith("terrace_set2.py") || p.endsWith("c16.png") || p.endsWith("c16_clean.png");
  const spawnImpl = vi.fn((bin: string) => ({
    stdout: {
      on: (ev: string, cb: (c: string) => void) => {
        if (ev === "data" && bin === "ffprobe") cb("8.0\n");
      },
    },
    stderr: { on: () => {} },
    on: (ev: string, cb: (code?: number) => void) => {
      if (ev === "close") cb(0);
    },
  }));
  const run = (findFrames: () => unknown, onComplete: () => void = () => {}) => {
    const api = vi.fn(async (body: { action: string }) => {
      if (body.action === "complete") onComplete();
      return body.action === "claim"
        ? {
            render: { id: "job-c", settings: { method_id: "meditate-crane", inputs: craneInputs } },
            upload: { signedUrl: "https://example.test/upload" },
          }
        : { ok: true };
    });
    return pollOnce({
      api,
      workerId: "mac",
      root: "/studio",
      blender: "blender",
      exists: onDisk,
      spawnImpl,
      findFrames: findFrames as never,
      uploadFile: vi.fn(async () => ({ sha256: "ab".repeat(32), bytes: 12 })),
      songFor: async () => ({ ok: false, why: "test" }),
    });
  };
  const jobFolders = () => readdirSync(scratch).filter((n) => n.startsWith("avt-blender-"));

  it("is removed once the job is complete", async () => {
    const result = await run(() => ({
      kind: "png",
      dir: "/tmp/none",
      pattern: "f_%04d.png",
      start: 1,
    }));
    expect(result).toEqual({ id: "job-c", ok: true });
    expect(jobFolders()).toEqual([]);
  });

  it("stays a completed job when its folder cannot be removed, and is left for the sweep", async () => {
    // the scratch folder turns read-only once the job is complete: removing the job folder fails with EACCES
    const result = await run(
      () => ({ kind: "png", dir: "/tmp/none", pattern: "f_%04d.png", start: 1 }),
      () => chmodSync(scratch, 0o500),
    );
    expect(result).toEqual({ id: "job-c", ok: true });
    expect(jobFolders()).toHaveLength(1);
  });

  it("is kept when the job fails, for the sweep to remove later", async () => {
    const result = await run(() => null);
    expect(result).toEqual({ id: "job-c", ok: false });
    expect(jobFolders()).toHaveLength(1);
  });
});
