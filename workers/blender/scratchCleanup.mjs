// Keep the worker's scratch volume from filling (Fendi, 17 Dec 2026: the Mac holds applications and plugins; a build
// must not leave its working files behind).
//
// Two kinds of files live under AVT_SCRATCH_DIR:
//   avt-blender-XXXXXX/   one folder per claimed job (scratchDir() in worker.mjs). Each job removes its own folder when
//                         it ends; a crane job that fails keeps it, so its frames can be looked at. A folder is left
//                         behind only by a failed crane job or by a worker that was stopped mid-job.
//   avt-input-cache/      files fetched from AVT Storage, named by their sha256 (cacheFileName in takeSync.mjs) and
//                         hashed again before every reuse, so any of them can be fetched again at the cost of a
//                         download. A cache hit touches the file, so its mtime is when a job last used it.
//
// sweepScratch removes, and only removes:
//   - job folders (name avt-blender-*, a real folder, not a link) not changed for keepHours, other than the folders
//     named in `keep` (a job in progress);
//   - cache files and their .part downloads not used for cacheDays;
//   - then the least recently used cache files until the cache is at most cacheMaxBytes.
// Nothing outside those two places is read or removed, and in the cache only names cacheFileName writes (CACHE_NAME).
// Links are never followed. The age of a job folder is its own mtime: a failed job marks its folder when it fails
// (markKept), so "kept for keepHours" counts from the failure.
import { lstatSync, readdirSync, rmSync, unlinkSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const JOB_DIR_PREFIX = "avt-blender-";
/**
 * The only names the cache sweep may remove: what cacheFileName (takeSync.mjs) writes, a sha256 or asset-<uuid>, an
 * optional short extension, and an optional .part. The cache folder is set by the environment and could be pointed at
 * a folder of media by mistake: a file with any other name there is never listed, so never removed.
 */
export const CACHE_NAME =
  /^(?:[0-9a-f]{64}|asset-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\.[a-z0-9]{1,5})?(?:\.part)?$/;
export const KEEP_HOURS_DEFAULT = 24;
export const CACHE_DAYS_DEFAULT = 14;
export const CACHE_MAX_GB_DEFAULT = 20;

const HOUR = 3600 * 1000;
const GB = 1024 ** 3;

function positive(raw, fallback) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** The sweep's limits from the worker's environment, each falling back to its default when unset or not a positive number. */
export function sweepLimits(env = process.env) {
  return {
    keepHours: positive(env.AVT_SCRATCH_KEEP_HOURS, KEEP_HOURS_DEFAULT),
    cacheDays: positive(env.AVT_INPUT_CACHE_DAYS, CACHE_DAYS_DEFAULT),
    cacheMaxBytes: positive(env.AVT_INPUT_CACHE_MAX_GB, CACHE_MAX_GB_DEFAULT) * GB,
  };
}

/**
 * Which entries to remove. Pure: it is handed what is on disk and returns names, so every rule is tested without a disk.
 * jobDirs: [{ name, mtimeMs, isDir, isLink }] under the scratch root.
 * cacheFiles: [{ name, mtimeMs, size, isFile, isLink }] in the input cache.
 */
export function planSweep({
  jobDirs = [],
  cacheFiles = [],
  keep = [],
  now = Date.now(),
  keepHours = KEEP_HOURS_DEFAULT,
  cacheDays = CACHE_DAYS_DEFAULT,
  cacheMaxBytes = CACHE_MAX_GB_DEFAULT * GB,
} = {}) {
  const kept = new Set(keep);
  const jobs = jobDirs
    .filter((d) => d.isDir && !d.isLink && d.name.startsWith(JOB_DIR_PREFIX) && !kept.has(d.name))
    .filter((d) => now - d.mtimeMs > keepHours * HOUR)
    .map((d) => d.name);

  const files = cacheFiles.filter((f) => f.isFile && !f.isLink && CACHE_NAME.test(f.name));
  const stale = new Set(
    files.filter((f) => now - f.mtimeMs > cacheDays * 24 * HOUR).map((f) => f.name),
  );
  // a .part is a download that can be carried on by the next job; it counts toward the cap like any file
  let total = files.filter((f) => !stale.has(f.name)).reduce((s, f) => s + f.size, 0);
  const overCap = [];
  for (const f of files.filter((x) => !stale.has(x.name)).sort((a, b) => a.mtimeMs - b.mtimeMs)) {
    if (total <= cacheMaxBytes) break;
    overCap.push(f.name);
    total -= f.size;
  }
  return { jobs, cache: [...stale, ...overCap], cacheBytesAfter: total };
}

function listJobDirs(root, readdir, lstat) {
  let names;
  try {
    names = readdir(root);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    if (!name.startsWith(JOB_DIR_PREFIX)) continue;
    try {
      const s = lstat(join(root, name));
      out.push({ name, mtimeMs: s.mtimeMs, isDir: s.isDirectory(), isLink: s.isSymbolicLink() });
    } catch {
      // gone between the listing and the look: nothing to do
    }
  }
  return out;
}

function listCache(dir, readdir, lstat) {
  let names;
  try {
    names = readdir(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    if (!CACHE_NAME.test(name)) continue;
    try {
      const s = lstat(join(dir, name));
      out.push({
        name,
        mtimeMs: s.mtimeMs,
        size: s.size,
        isFile: s.isFile(),
        isLink: s.isSymbolicLink(),
      });
    } catch {
      // gone between the listing and the look
    }
  }
  return out;
}

/**
 * Sweep the scratch root and the input cache. Never throws: a file that cannot be removed is counted in `errors`.
 * Returns { jobs: [names removed], cache: [names removed], freedBytes, cacheBytesAfter, errors }.
 */
export function sweepScratch({
  // the same root scratchDir() in worker.mjs makes job folders in
  root = process.env.AVT_SCRATCH_DIR || tmpdir(),
  // undefined: <root>/avt-input-cache. null: no cache to sweep (the worker passes inputCacheDir(), null when unset)
  cacheDir = undefined,
  keep = [],
  now = Date.now(),
  limits = sweepLimits(),
  readdir = readdirSync,
  lstat = lstatSync,
  removeDir = (p) => rmSync(p, { recursive: true, force: true }),
  removeFile = unlinkSync,
  sizeOfDir = null,
} = {}) {
  const result = { jobs: [], cache: [], freedBytes: 0, cacheBytesAfter: null, errors: 0 };
  if (!root) return result;
  const rootAbs = resolve(root);
  const cache =
    cacheDir === undefined ? join(rootAbs, "avt-input-cache") : cacheDir ? resolve(cacheDir) : null;
  const jobDirs = listJobDirs(rootAbs, readdir, lstat);
  const cacheFiles = cache ? listCache(cache, readdir, lstat) : [];
  const plan = planSweep({ jobDirs, cacheFiles, keep, now, ...limits });
  result.cacheBytesAfter = plan.cacheBytesAfter;
  for (const name of plan.jobs) {
    try {
      const bytes = sizeOfDir ? sizeOfDir(join(rootAbs, name)) : 0;
      removeDir(join(rootAbs, name));
      result.jobs.push(name);
      result.freedBytes += bytes;
    } catch {
      result.errors += 1;
    }
  }
  const sizes = new Map(cacheFiles.map((f) => [f.name, f.size]));
  for (const name of plan.cache) {
    try {
      removeFile(join(cache, name));
      result.cache.push(name);
      result.freedBytes += sizes.get(name) ?? 0;
    } catch {
      result.errors += 1;
    }
  }
  return result;
}

/** Bytes under a folder, without following links. Used only to report what a sweep freed. */
export function dirBytes(dir, { readdir = readdirSync, lstat = lstatSync } = {}) {
  let total = 0;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    let names;
    try {
      names = readdir(d);
    } catch {
      continue;
    }
    for (const name of names) {
      const p = join(d, name);
      try {
        const s = lstat(p);
        if (s.isSymbolicLink()) continue;
        if (s.isDirectory()) stack.push(p);
        else total += s.size;
      } catch {
        // gone
      }
    }
  }
  return total;
}

/**
 * Remove one job's own folder. Never throws: the job's result is already decided, and a folder that cannot be removed
 * now (a busy disk, a Spotlight read on the T7) is left for the sweep. Returns true when the folder is gone.
 */
export function removeJobDir(
  dir,
  {
    remove = (p) => rmSync(p, { recursive: true, force: true, maxRetries: 3 }),
    log = () => {},
  } = {},
) {
  try {
    remove(dir);
    return true;
  } catch (e) {
    log(
      `job folder not removed, left for the sweep: ${dir} (${e instanceof Error ? e.message : String(e)})`,
    );
    return false;
  }
}

/** A failed job keeps its folder: stamp it now, so the sweep's keep time counts from the failure. Never throws. */
export function markKept(dir, { touch = (p) => utimesSync(p, new Date(), new Date()) } = {}) {
  try {
    touch(dir);
    return true;
  } catch {
    return false;
  }
}
