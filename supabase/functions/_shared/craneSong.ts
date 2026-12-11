// The song review copy of a crane job (worker method "meditate-crane").
//
// A crane job's review file is silent and stays silent. When the job names a shot and the project has a song, the
// worker API also hands the worker the song, signed for this one claim, and the shot's own start on the song. The
// worker lays that stretch under a copy of the same pictures and uploads it as a second file.
//
// Where the two facts come from: the shot's row (`shots.timestamp_start`) and the project's newest audio asset. They
// are the two things the shot panel plays the silent draft with (FocusView's `box.start` and `useProjectAudio`). Both
// are read here with the service role at the claim. Nothing about the song is taken from the job row a client wrote.
//
// The song copy is an extra. No function here throws, and none fails a job: each answers "no, and why" so the caller
// finishes the job with its silent file whatever happens. Used by edit-render-worker-api, tested in craneSong.test.ts.

import { syncInputOf, type SyncInput } from "./takeSync.ts";

export const CRANE_METHOD = "meditate-crane";
/** What a worker says in `can` when its code makes the song copy. An older worker is handed no song. */
export const SONG_COPY_CAN = "song_copy";
/** Four hours covers any song. A start beyond it is a row that does not read. */
export const MAX_SONG_START_SECONDS = 4 * 3600;
export const SONG_COPY_NOTE = "Crane draft with the song (review copy). The same pictures as the silent draft, copied, with the song under them at this shot's song time. $0, not selected.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;

type No = { ok: false; why: string };
const no = (why: string): No => ({ ok: false, why });
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** A reason as one plain line: no line break, no link (a signed link must never reach a log), not long. */
export function plainWhy(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e ?? "");
  return text.replace(/[\r\n]+/g, " ").replace(/https?:\/\/\S+/gi, "[link]").replace(/\btoken=\S+/gi, "token=[hidden]").trim().slice(0, 240) || "no reason was given";
}

// deno-lint-ignore no-explicit-any
type Db = { from(table: string): any };

export function isCraneJob(row: { job_kind?: unknown; settings?: unknown } | null | undefined): boolean {
  return !!row && row.job_kind === "blender" && rec(row.settings).method_id === CRANE_METHOD;
}

/** A shot guide (worker method "shot-guide", _shared/shotGuideJob.ts) gets the same copy: every clip a person plays carries the song. */
export const GUIDE_METHOD = "shot-guide";
/** A mask-in (worker method "mask-in", _shared/maskInJob.ts) gets it too: his take over a plate is a clip a person plays. */
export const MASK_IN_SONG_METHOD = "mask-in";
export const SONG_COPY_METHODS: readonly string[] = [CRANE_METHOD, GUIDE_METHOD, MASK_IN_SONG_METHOD];
export const GUIDE_SONG_COPY_NOTE = "Shot guide with the song (review copy). The same pictures as the silent guide clip, copied, with the song under them at this shot's song time. $0, a guide and not the final picture, not selected.";

export const MASK_IN_SONG_COPY_NOTE = "Mask-in with the song (review copy). The same pictures as the silent mask-in clip, copied, with the song under them at this shot's song time. $0, his take on a flat card over a plate, not selected, not judged.";

/** The jobs that are handed the song for a review copy: a crane job, a shot guide and a mask-in. */
export function takesSongCopy(row: { job_kind?: unknown; settings?: unknown } | null | undefined): boolean {
  return !!row && row.job_kind === "blender" && SONG_COPY_METHODS.includes(rec(row.settings).method_id as string);
}

/** The note on a song copy's asset row, by the job that made it. */
export function songCopyNote(methodId: string | null): string {
  if (methodId === MASK_IN_SONG_METHOD) return MASK_IN_SONG_COPY_NOTE;
  return methodId === GUIDE_METHOD ? GUIDE_SONG_COPY_NOTE : SONG_COPY_NOTE;
}

/** The shot a crane job was queued from, or null. */
export function craneShotId(settings: unknown): string | null {
  const id = rec(settings).shot_id;
  return typeof id === "string" && UUID.test(id) ? id : null;
}

/** Where a shot starts on the song, from its own row. A shot with no start has no place on the song. */
export function songStartOf(shot: { timestamp_start?: unknown } | null | undefined): { ok: true; startSeconds: number } | No {
  if (!shot) return no("the shot was not found in this project");
  const raw = shot.timestamp_start;
  if (raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "")) return no("the shot has no start time on the song");
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > MAX_SONG_START_SECONDS) return no("the shot's start time on the song does not read as a time");
  return { ok: true, startSeconds: n };
}

/** One object per job, beside the silent file. The silent file's own path is not this one and is never written here. */
export function songCopyPath(userId: string, projectId: string, renderId: string): string {
  return `${userId}/${projectId}/renders/${renderId}_song.mp4`;
}

export type CraneSong = SyncInput & { startSeconds: number };

/**
 * The song and the song time for one crane job, read from the database. The shot has to be this account's in this
 * project. The song is the project's newest audio asset, and its file has to sit in this account's folder for this
 * project (`syncInputOf`, the same check a take sync's song passes).
 */
export async function craneSongOf(
  db: Db,
  job: { userId: string; projectId: string; settings: unknown },
  bucketOf: (row: { asset_type: string | null; metadata_json: unknown }) => string,
  allowedBuckets: readonly string[],
): Promise<{ ok: true; song: CraneSong } | No> {
  const shotId = craneShotId(job.settings);
  if (!shotId) return no("the job names no shot, so there is no song time to lay the song at");
  try {
    const shot = await db.from("shots").select("id,timestamp_start").eq("id", shotId).eq("project_id", job.projectId).eq("user_id", job.userId).maybeSingle();
    if (shot.error) return no(`the shot could not be read (${plainWhy(shot.error.message)})`);
    const start = songStartOf(shot.data);
    if (!start.ok) return start;
    const audio = await db
      .from("project_assets")
      .select("id,user_id,project_id,asset_type,file_url,sha256,size_bytes,metadata_json")
      .eq("project_id", job.projectId)
      .eq("user_id", job.userId)
      .eq("asset_type", "audio")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (audio.error) return no(`the project's song could not be read (${plainWhy(audio.error.message)})`);
    if (!audio.data) return no("this project has no song uploaded");
    const located = syncInputOf("song", audio.data, { userId: job.userId, projectId: job.projectId }, bucketOf, allowedBuckets);
    if (!located.ok) return no(located.error);
    return { ok: true, song: { ...located.input, startSeconds: start.startSeconds } };
  } catch (e) {
    return no(`the song could not be looked up (${plainWhy(e)})`);
  }
}

/** What the API writes on the job row when it hands a song over: which song, and the song time. */
export function handedRecord(song: CraneSong): Record<string, unknown> {
  return { song_asset_id: song.assetId, start_seconds: song.startSeconds, song_sha256: song.sha256 };
}

/** The song this job was handed at its claim, read back from the row. Null when none was. */
export function handedSongOf(settings: unknown): { songAssetId: string; startSeconds: number } | null {
  const h = rec(rec(settings).song_copy);
  const id = h.song_asset_id;
  const start = h.start_seconds;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (typeof start !== "number" || !Number.isFinite(start) || start < 0 || start > MAX_SONG_START_SECONDS) return null;
  return { songAssetId: id, startSeconds: start };
}

export type ClaimSong =
  | { song: { role: "song"; assetId: string; sha256: string | null; bytes: number | null; name: string; signedUrl: string; startSeconds: number }; songUpload: { path: string; signedUrl: string; token: string } }
  | { songNote: string }
  | Record<string, never>;

/**
 * What a crane claim adds for the song copy: the signed song with its song time and a signed upload for the copy,
 * or one line saying why there is none. Nothing for a job that is not a crane job, or a worker that does not say it
 * makes the copy. The song is signed only after the upload link and the row's record both exist, so a signed song
 * never leaves without a place for the copy and a record of what was handed.
 */
export async function songForClaim(
  db: Db,
  row: { id: string; user_id: string; job_kind?: unknown; settings?: unknown },
  projectId: string,
  can: unknown,
  deps: {
    bucketOf: (row: { asset_type: string | null; metadata_json: unknown }) => string;
    allowedBuckets: readonly string[];
    signRead: (bucket: string, path: string) => Promise<string | null>;
    signUpload: (path: string) => Promise<{ signedUrl: string; token: string } | null>;
  },
): Promise<ClaimSong> {
  if (!takesSongCopy(row)) return {};
  try {
    // A record of a handed song is only ever written below. One already on the row (an earlier claim's, or one a
    // client wrote) is taken off first, so `complete` can never file a copy against a song this claim did not hand.
    if (rec(row.settings).song_copy !== undefined) {
      const { song_copy: _stale, ...rest } = rec(row.settings);
      const cleared = await db.from("edit_renders").update({ settings: rest }).eq("id", row.id);
      if (cleared.error) return { songNote: `an earlier song record on the job could not be cleared (${plainWhy(cleared.error.message)})` };
      row = { ...row, settings: rest };
    }
    if (!Array.isArray(can) || !can.includes(SONG_COPY_CAN)) return {};
    const found = await craneSongOf(db, { userId: row.user_id, projectId, settings: row.settings }, deps.bucketOf, deps.allowedBuckets);
    if (!found.ok) return { songNote: found.why };
    const path = songCopyPath(row.user_id, projectId, row.id);
    const up = await deps.signUpload(path);
    if (!up) return { songNote: "the upload for the song copy could not be signed" };
    const { error } = await db.from("edit_renders").update({ settings: { ...rec(row.settings), song_copy: handedRecord(found.song) } }).eq("id", row.id);
    if (error) return { songNote: `the job could not record which song it was handed (${plainWhy(error.message)})` };
    const signedUrl = await deps.signRead(found.song.bucket, found.song.path);
    if (!signedUrl) return { songNote: "the song file could not be signed: it may not be in Storage" };
    const { assetId, sha256, bytes, name, startSeconds } = found.song;
    return { song: { role: "song", assetId, sha256, bytes, name, signedUrl, startSeconds }, songUpload: { path, signedUrl: up.signedUrl, token: up.token } };
  } catch (e) {
    return { songNote: `the song could not be handed over (${plainWhy(e)})` };
  }
}

export type SongCopy = {
  sha256: string;
  bytes: number;
  durationSeconds: number | null;
  frames: number;
  fps: number;
  startSeconds: number;
  songAssetId: string;
  songSha256: string | null;
  songVerified: boolean;
};

/**
 * What the worker says about the copy it uploaded, range-checked, and held to what this job was handed: the same
 * song and the same song time. Anything else in the body is dropped.
 */
export function acceptSongCopy(raw: unknown, handed: { songAssetId: string; startSeconds: number } | null): { ok: true; value: SongCopy } | No {
  if (!handed) return no("this job was handed no song");
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return no("the worker sent no record of the song copy");
  const r = raw as Record<string, unknown>;
  if (typeof r.sha256 !== "string" || !SHA256.test(r.sha256)) return no("the song copy has no sha256");
  if (typeof r.bytes !== "number" || !Number.isSafeInteger(r.bytes) || r.bytes <= 0) return no("the song copy's size is not a byte count");
  if (typeof r.frames !== "number" || !Number.isInteger(r.frames) || r.frames < 1 || r.frames > 100000) return no("the song copy's picture count does not read");
  if (typeof r.fps !== "number" || !Number.isFinite(r.fps) || r.fps < 1 || r.fps > 120) return no("the song copy's frame rate does not read");
  if (typeof r.songAssetId !== "string" || r.songAssetId.toLowerCase() !== handed.songAssetId.toLowerCase()) return no("the song copy names a different song from the one this job was handed");
  if (typeof r.startSeconds !== "number" || !Number.isFinite(r.startSeconds) || Math.abs(r.startSeconds - handed.startSeconds) > 0.0005) return no("the song copy starts at a different song time from the one this job was handed");
  const d = r.durationSeconds;
  const durationSeconds = typeof d === "number" && Number.isFinite(d) && d > 0 && d < 24 * 3600 ? d : null;
  return {
    ok: true,
    value: {
      sha256: r.sha256,
      bytes: r.bytes,
      durationSeconds,
      frames: r.frames,
      fps: r.fps,
      startSeconds: handed.startSeconds,
      songAssetId: handed.songAssetId,
      songSha256: typeof r.songSha256 === "string" && SHA256.test(r.songSha256) ? r.songSha256 : null,
      songVerified: r.songVerified === true,
    },
  };
}

/** The asset row of a song copy: a review draft on its shot, never the performance take, never selected. */
export function songCopyAssetRow(
  job: { id: string; userId: string; projectId: string; shotId: string | null; methodId: string | null },
  file: { bucket: string; path: string },
  copy: SongCopy,
  silentAssetId: string | null,
): Record<string, unknown> {
  const duration = copy.durationSeconds ?? copy.frames / copy.fps;
  return {
    project_id: job.projectId,
    user_id: job.userId,
    asset_type: "edited_clip",
    file_url: file.path,
    footage_role: "reference",
    shot_id: job.shotId,
    duration_seconds: duration,
    notes: songCopyNote(job.methodId),
    metadata_json: {
      bucket: file.bucket,
      edit_render_id: job.id,
      duration_seconds: duration,
      bytes: copy.bytes,
      sha256: copy.sha256,
      cost_usd: 0,
      method_id: job.methodId,
      shot_id: job.shotId,
      review_draft: true,
      // the same pictures as the silent draft; the sound is the song, read and never changed
      song_review_copy: true,
      silent_asset_id: silentAssetId,
      song_asset_id: copy.songAssetId,
      song_sha256: copy.songSha256,
      song_verified: copy.songVerified,
      song_start_seconds: copy.startSeconds,
      frames: copy.frames,
      fps: copy.fps,
    },
  };
}

/**
 * File an uploaded song copy: one `project_assets` row with its shot's id, as the silent draft is filed. No row is
 * written on the shot, so nothing the director selected can change. `storedBytes` reads the object's size back from Storage at
 * the path this API signed. Returns the asset id, or null with one line for the job log. Never throws.
 */
export async function fileSongCopy(
  db: Db,
  job: { id: string; userId: string; projectId: string; settings: unknown },
  raw: unknown,
  silentAssetId: string | null,
  deps: { bucket: string; storedBytes: (path: string) => Promise<number | null> },
): Promise<{ assetId: string | null; line: string | null }> {
  const notFiled = (why: string) => ({ assetId: null, line: `SONG_COPY not filed: ${plainWhy(why)}` });
  try {
    const accepted = acceptSongCopy(raw, handedSongOf(job.settings));
    if (!accepted.ok) return notFiled(accepted.why);
    const path = songCopyPath(job.userId, job.projectId, job.id);
    const stored = await deps.storedBytes(path);
    if (stored === null) return notFiled("the song copy is not in Storage");
    if (stored !== accepted.value.bytes) return notFiled(`the song copy in Storage is ${stored} bytes; the worker said ${accepted.value.bytes}`);
    // `complete` can be sent twice (an answer lost on the way back). The copy's path belongs to this one job, so
    // an asset that already names it is the copy filed the first time: it is used again and no second row is made.
    const filed = await db.from("project_assets").select("id").eq("project_id", job.projectId).eq("user_id", job.userId).eq("file_url", path).order("created_at", { ascending: true }).limit(1);
    if (filed.error) return notFiled(`the asset rows could not be read (${plainWhy(filed.error.message)})`);
    if (Array.isArray(filed.data) && typeof filed.data[0]?.id === "string") return { assetId: filed.data[0].id as string, line: null };
    const shotId = craneShotId(job.settings);
    const methodId = typeof rec(job.settings).method_id === "string" ? (rec(job.settings).method_id as string) : null;
    const made = await db
      .from("project_assets")
      .insert(songCopyAssetRow({ id: job.id, userId: job.userId, projectId: job.projectId, shotId, methodId }, { bucket: deps.bucket, path }, accepted.value, silentAssetId))
      .select("id")
      .single();
    if (made.error || !made.data?.id) return notFiled(`the asset row was not written (${plainWhy(made.error?.message ?? "no row came back")})`);
    // Like the silent draft, the copy is tied to its shot by the asset's own shot_id. It gets no row on the shot:
    // a row per preview would pile up on the shot's card, and a reference row is read by other tools.
    return { assetId: made.data.id as string, line: null };
  } catch (e) {
    return notFiled(plainWhy(e));
  }
}
