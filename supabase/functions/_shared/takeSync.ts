// Lining a take up to the song as a worker job (method "take-song-sync", SQL queue_take_sync).
//
// The job row carries two asset ids. The worker API signs those two files at the claim and, at the end,
// writes one performance_syncs row from what the worker measured. Everything the API trusts comes from the
// row or from the database; the worker's own words are only the measurement, and that is range-checked here.
// No network. The one function that touches the database (storeSync) is handed its client, so a test can stand in
// for it. Used by edit-render-worker-api and tested in takeSync.test.ts.

export const TAKE_SYNC_METHOD = "take-song-sync";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;

type Fail = { ok: false; error: string };

export function isTakeSync(row: { job_kind?: unknown; settings?: unknown } | null | undefined): boolean {
  if (!row || row.job_kind !== "blender") return false;
  const settings = row.settings && typeof row.settings === "object" ? (row.settings as Record<string, unknown>) : {};
  return settings.method_id === TAKE_SYNC_METHOD;
}

/** The two assets a sync job names, read from the row and from nowhere else. */
export function takeSyncAssets(settings: unknown): { ok: true; takeAssetId: string; songAssetId: string } | Fail {
  const rec = settings && typeof settings === "object" ? (settings as Record<string, unknown>) : {};
  const take = rec.take_asset_id;
  const song = rec.song_asset_id;
  if (typeof take !== "string" || !UUID.test(take)) return { ok: false, error: "the job names no take" };
  if (typeof song !== "string" || !UUID.test(song)) return { ok: false, error: "the job names no song" };
  if (take.toLowerCase() === song.toLowerCase()) return { ok: false, error: "the take and the song are the same asset" };
  return { ok: true, takeAssetId: take, songAssetId: song };
}

export type SyncInputRow = {
  id?: unknown;
  user_id?: unknown;
  project_id?: unknown;
  asset_type?: unknown;
  file_url?: unknown;
  sha256?: unknown;
  size_bytes?: unknown;
  metadata_json?: unknown;
};

export type SyncInput = {
  role: "take" | "song";
  assetId: string;
  bucket: string;
  path: string;
  /** The hash on the asset row. The worker checks the bytes it downloads against it. Null when the row has none. */
  sha256: string | null;
  bytes: number | null;
  name: string;
};

/**
 * One file a worker may be handed. The row has to be this user's, in this project, and its file has to sit
 * in this user's folder for this project (`<uid>/<projectId>/…`): no file of another account or project is signed.
 */
export function syncInputOf(
  role: "take" | "song",
  row: SyncInputRow | null | undefined,
  owner: { userId: string; projectId: string },
  bucketOf: (row: { asset_type: string | null; metadata_json: unknown }) => string,
  allowedBuckets: readonly string[],
): { ok: true; input: SyncInput } | Fail {
  if (!row || typeof row.id !== "string") return { ok: false, error: `the ${role} asset was not found` };
  if (row.user_id !== owner.userId || row.project_id !== owner.projectId) return { ok: false, error: `the ${role} asset is not in this account's project` };
  const path = typeof row.file_url === "string" ? row.file_url : "";
  const parts = path.split("/");
  if (
    parts.length < 3 ||
    parts[0] !== owner.userId ||
    parts[1] !== owner.projectId ||
    parts.some((part) => part === "" || part === "." || part === ".." || part !== part.trim()) ||
    // an encoded character, a backslash or a control character has no place in a stored path; a space inside a name does
    // deno-lint-ignore no-control-regex
    /[%\\\u0000-\u001f\u007f]/.test(path)
  ) {
    return { ok: false, error: `the ${role} file is not in this project's folder` };
  }
  const assetType = typeof row.asset_type === "string" ? row.asset_type : null;
  if (role === "song" ? assetType !== "audio" : assetType === "audio") return { ok: false, error: `the ${role} asset is the wrong kind of file` };
  const bucket = bucketOf({ asset_type: assetType, metadata_json: row.metadata_json ?? null });
  if (!allowedBuckets.includes(bucket)) return { ok: false, error: `the ${role} file is in a bucket a worker is not handed` };
  const meta = row.metadata_json && typeof row.metadata_json === "object" ? (row.metadata_json as Record<string, unknown>) : {};
  const hashRaw = typeof row.sha256 === "string" && row.sha256 ? row.sha256 : meta.sha256;
  const sha256 = typeof hashRaw === "string" && SHA256.test(hashRaw) ? hashRaw : null;
  const sizeRaw = row.size_bytes ?? meta.file_size_bytes ?? meta.bytes;
  const sizeNum = typeof sizeRaw === "number" ? sizeRaw : typeof sizeRaw === "string" && /^\d+$/.test(sizeRaw) ? Number(sizeRaw) : NaN;
  const bytes = Number.isSafeInteger(sizeNum) && sizeNum > 0 ? sizeNum : null;
  return { ok: true, input: { role, assetId: row.id, bucket, path, sha256, bytes, name: parts[parts.length - 1] } };
}

export type SyncMeasurement = {
  offsetSeconds: number;
  driftPpm: number;
  method: string;
  confident: boolean;
  confidence: {
    windowsTotal: number;
    windowsConsistent: number;
    medianOffsetSeconds: number;
    minOffsetSeconds: number;
    maxOffsetSeconds: number;
    peakSharpnessMedian: number;
    /** The rhythm vote (syncMatch.ts step 3), when the matcher took one. */
    rhythmWindowsTotal?: number;
    rhythmWindowsConsistent?: number;
    rhythmMedianOffsetSeconds?: number;
  };
  /** What the worker hashed, so the row says which bytes were measured. */
  takeSha256: string | null;
  songSha256: string | null;
  takeVerified: boolean;
  songVerified: boolean;
};

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** One hour either way covers any take; a camera clock is not off by more than a few hundred ppm. */
export const MAX_OFFSET_SECONDS = 3600;
export const MAX_DRIFT_PPM = 2000;

/** The worker's measurement, range-checked. Anything else in the body is dropped. */
export function acceptSyncMeasurement(raw: unknown): { ok: true; value: SyncMeasurement } | Fail {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!rec) return { ok: false, error: "the worker sent no measurement" };
  if (!finite(rec.offsetSeconds) || Math.abs(rec.offsetSeconds) > MAX_OFFSET_SECONDS) return { ok: false, error: "the offset is not a time within an hour" };
  if (!finite(rec.driftPpm) || Math.abs(rec.driftPpm) > MAX_DRIFT_PPM) return { ok: false, error: "the drift is outside what a camera clock does" };
  const c = rec.confidence && typeof rec.confidence === "object" ? (rec.confidence as Record<string, unknown>) : null;
  if (!c) return { ok: false, error: "the measurement has no confidence record" };
  const keys = ["windowsTotal", "windowsConsistent", "medianOffsetSeconds", "minOffsetSeconds", "maxOffsetSeconds", "peakSharpnessMedian"] as const;
  for (const key of keys) if (!finite(c[key])) return { ok: false, error: `confidence.${key} is not a number` };
  const total = c.windowsTotal as number;
  const consistent = c.windowsConsistent as number;
  if (!Number.isInteger(total) || !Number.isInteger(consistent) || total < 1 || consistent < 0 || consistent > total) {
    return { ok: false, error: "the window counts do not add up" };
  }
  const hash = (v: unknown) => (typeof v === "string" && SHA256.test(v) ? v : null);
  const method = typeof rec.method === "string" && /^[a-z0-9_]{1,64}$/.test(rec.method) ? rec.method : "worker_envelope_gcc_phat";
  // the rhythm vote is kept only whole and only when it adds up; a partial or odd one is dropped, not refused
  const rTotal = c.rhythmWindowsTotal;
  const rAgree = c.rhythmWindowsConsistent;
  const rMed = c.rhythmMedianOffsetSeconds;
  const rhythm =
    finite(rTotal) && finite(rAgree) && finite(rMed) && Number.isInteger(rTotal) && Number.isInteger(rAgree) &&
    rTotal >= 1 && rAgree >= 0 && rAgree <= rTotal && rTotal <= 1000 && Math.abs(rMed) <= MAX_OFFSET_SECONDS
      ? { rhythmWindowsTotal: rTotal, rhythmWindowsConsistent: rAgree, rhythmMedianOffsetSeconds: rMed }
      : {};
  return {
    ok: true,
    value: {
      offsetSeconds: rec.offsetSeconds,
      driftPpm: rec.driftPpm,
      method,
      // lined up by rhythm alone is good to about a frame: never confident, whatever the worker says
      confident: rec.confident === true && !method.endsWith("_rhythm"),
      confidence: {
        windowsTotal: total,
        windowsConsistent: consistent,
        medianOffsetSeconds: c.medianOffsetSeconds as number,
        minOffsetSeconds: c.minOffsetSeconds as number,
        maxOffsetSeconds: c.maxOffsetSeconds as number,
        peakSharpnessMedian: c.peakSharpnessMedian as number,
        ...rhythm,
      },
      takeSha256: hash(rec.takeSha256),
      songSha256: hash(rec.songSha256),
      takeVerified: rec.takeVerified === true,
      songVerified: rec.songVerified === true,
    },
  };
}

/**
 * Whether a new measurement may replace the row already on this take. A row a person set or confirmed is
 * his decision and stays. A row derived for a generated clip stays too. Only an earlier automatic row is replaced.
 */
export function syncRowDecision(existing: { status?: unknown; method?: unknown } | null | undefined): { write: true } | { write: false; why: string } {
  if (!existing) return { write: true };
  if (existing.status === "auto" && existing.method !== "derived") return { write: true };
  return { write: false, why: `this take already has a ${String(existing.status)} sync (${String(existing.method)}); the new measurement is on the job, not on the take` };
}

/** song_time = take_time * (1 + drift/1e6) + offset. The frame of the take, at its own rate, where the song starts. */
export function songZeroFrame(offsetSeconds: number, driftPpm: number, fps: number): number {
  return (-offsetSeconds / (1 + driftPpm / 1e6)) * fps;
}

export function syncRow(
  job: { id: string; userId: string; projectId: string },
  assets: { takeAssetId: string; songAssetId: string },
  m: SyncMeasurement,
): Record<string, unknown> {
  return {
    user_id: job.userId,
    project_id: job.projectId,
    song_asset_id: assets.songAssetId,
    performance_asset_id: assets.takeAssetId,
    offset_seconds: m.offsetSeconds,
    drift_ppm: m.driftPpm,
    method: m.method,
    status: "auto",
    confidence_json: {
      ...m.confidence,
      confident: m.confident,
      job_id: job.id,
      take_sha256: m.takeSha256,
      song_sha256: m.songSha256,
      take_verified: m.takeVerified,
      song_verified: m.songVerified,
    },
    notes: `measured by the Studio worker from the take's audio against the song master (job ${job.id})${m.confident ? "" : "; NOT confident: check it by ear before using it"}`,
  };
}

type DbError = { message?: string; code?: string } | null;
// deno-lint-ignore no-explicit-any
type Db = { from(table: string): any };

/**
 * Write the measurement on the take, or leave the take's sync alone. One row per take.
 *
 * "A sync a person set is never replaced" has to hold when he confirms at the same moment: the read decides, and
 * the write checks again. A new row is an insert (a row that appeared meanwhile is a conflict, read again). An
 * existing automatic row is an update that names `status = auto` in its own filter, so a row confirmed between the
 * read and the write is not touched. A read that fails is an error, never "no row".
 */
export async function storeSync(
  db: Db,
  job: { id: string; userId: string; projectId: string },
  assets: { takeAssetId: string; songAssetId: string },
  m: SyncMeasurement,
  now: () => string = () => new Date().toISOString(),
): Promise<{ ok: true; stored: boolean; syncId: string | null; why: string | null } | Fail> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const read = await db.from("performance_syncs").select("id,status,method").eq("project_id", job.projectId).eq("performance_asset_id", assets.takeAssetId).maybeSingle();
    const readErr = read.error as DbError;
    if (readErr) return { ok: false, error: `the take's sync could not be read: ${readErr.message ?? "database error"}` };
    const existing = read.data as { id?: string; status?: unknown; method?: unknown } | null;
    const decision = syncRowDecision(existing);
    if (!decision.write) return { ok: true, stored: false, syncId: null, why: decision.why };
    const values = { ...syncRow(job, assets, m), updated_at: now() };
    if (!existing) {
      const made = await db.from("performance_syncs").insert(values).select("id").maybeSingle();
      const madeErr = made.error as DbError;
      if (!madeErr) return { ok: true, stored: true, syncId: (made.data as { id?: string } | null)?.id ?? null, why: null };
      if (madeErr.code === "23505") continue; // a row appeared since the read: read it
      return { ok: false, error: `the take's sync could not be written: ${madeErr.message ?? "database error"}` };
    }
    const changed = await db.from("performance_syncs").update(values).eq("id", existing.id).eq("status", "auto").neq("method", "derived").select("id");
    const changedErr = changed.error as DbError;
    if (changedErr) return { ok: false, error: `the take's sync could not be written: ${changedErr.message ?? "database error"}` };
    const rows = Array.isArray(changed.data) ? (changed.data as { id?: string }[]) : [];
    if (rows.length === 1) return { ok: true, stored: true, syncId: rows[0].id ?? null, why: null };
    // nothing matched: the row was confirmed or changed between the read and the write. Read it again.
  }
  return { ok: false, error: "the take's sync kept changing while it was being written" };
}
