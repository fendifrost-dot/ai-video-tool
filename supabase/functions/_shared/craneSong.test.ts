import { describe, expect, it, vi } from "vitest";
import {
  SONG_COPY_NOTE,
  acceptSongCopy,
  craneShotId,
  craneSongOf,
  fileSongCopy,
  handedRecord,
  handedSongOf,
  isCraneJob,
  plainWhy,
  songCopyAssetRow,
  songCopyPath,
  songForClaim,
  songStartOf,
} from "./craneSong.ts";
import { bucketOfStoredAsset, EDIT_MEDIA_BUCKETS } from "./editMedia.ts";

const UID = "3ca10935-8c3d-4479-9a0c-8bfe8050840c";
const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const SHOT = "438c8d59-1111-4222-8333-444455556666";
const SONG = "14eedbe0-3068-4526-b38d-117cee141dce";
const JOB = "e1da1358-aaaa-4bbb-8ccc-ddddeeeeffff";
const SILENT = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const HASH = "a".repeat(64);
const bucketOf = (row: { asset_type: string | null; metadata_json: unknown }) => bucketOfStoredAsset(row as never);
const songRow = { id: SONG, user_id: UID, project_id: PID, asset_type: "audio", file_url: `${UID}/${PID}/MEDITATE_cut_0-158.00.wav`, sha256: HASH, size_bytes: 27871244, metadata_json: { bucket: "project-audio" } };
const craneSettings = { method_id: "meditate-crane", shot_id: SHOT, inputs: { frames: 192 } };
const craneRow = { id: JOB, user_id: UID, job_kind: "blender", settings: craneSettings };

type Answer = { data?: unknown; error?: { message: string } | null };
type Call = { table: string; op: "select" | "insert" | "update"; values: Record<string, unknown> | null; filters: [string, unknown][] };

/** A stand-in for the tables the song copy touches. Each table answers a read, an insert and an update. */
function fakeDb(answers: Record<string, { select?: Answer | (() => Answer); insert?: Answer; update?: Answer }>) {
  const calls: Call[] = [];
  const db = {
    calls,
    from(table: string) {
      const call: Call = { table, op: "select", values: null, filters: [] };
      calls.push(call);
      const answer = (): Answer => {
        const a = answers[table]?.[call.op];
        const got = typeof a === "function" ? a() : a;
        return { data: got?.data ?? null, error: got?.error ?? null };
      };
      const q = {
        select: () => q,
        insert: (v: Record<string, unknown>) => ((call.op = "insert"), (call.values = v), q),
        update: (v: Record<string, unknown>) => ((call.op = "update"), (call.values = v), q),
        eq: (k: string, v: unknown) => (call.filters.push([k, v]), q),
        order: () => q,
        limit: () => q,
        maybeSingle: async () => answer(),
        single: async () => answer(),
        then: (resolve: (v: Answer) => unknown) => Promise.resolve(answer()).then(resolve),
      };
      return q;
    },
  };
  return db;
}

describe("which job gets a song, and from where", () => {
  it("knows a crane job and reads its shot only from the row", () => {
    expect(isCraneJob(craneRow)).toBe(true);
    expect(isCraneJob({ job_kind: "blender", settings: { method_id: "take-song-sync" } })).toBe(false);
    expect(isCraneJob({ job_kind: "blender", settings: { method_id: "his-take-in-a-built-plate" } })).toBe(false);
    expect(isCraneJob({ job_kind: "edit", settings: { method_id: "meditate-crane" } })).toBe(false);
    expect(isCraneJob(null)).toBe(false);
    expect(craneShotId(craneSettings)).toBe(SHOT);
    expect(craneShotId({ shot_id: "../x" })).toBeNull();
    expect(craneShotId({ shot_id: null })).toBeNull();
  });

  it("takes the song time from the shot's own start, and refuses a shot with none", () => {
    expect(songStartOf({ timestamp_start: 24.9 })).toEqual({ ok: true, startSeconds: 24.9 });
    expect(songStartOf({ timestamp_start: "16.886" })).toEqual({ ok: true, startSeconds: 16.886 });
    expect(songStartOf({ timestamp_start: 0 })).toEqual({ ok: true, startSeconds: 0 });
    expect(songStartOf(null).ok).toBe(false);
    expect(songStartOf({ timestamp_start: null }).ok).toBe(false);
    expect(songStartOf({ timestamp_start: "" }).ok).toBe(false);
    expect(songStartOf({ timestamp_start: -1 }).ok).toBe(false);
    expect(songStartOf({ timestamp_start: "abc" }).ok).toBe(false);
    expect(songStartOf({ timestamp_start: 999999 }).ok).toBe(false);
  });

  it("reads the shot and the newest song as this account's, in this project", async () => {
    const db = fakeDb({ shots: { select: { data: { id: SHOT, timestamp_start: 24.9 } } }, project_assets: { select: { data: songRow } } });
    const found = await craneSongOf(db, { userId: UID, projectId: PID, settings: craneSettings }, bucketOf, EDIT_MEDIA_BUCKETS);
    expect(found).toMatchObject({ ok: true, song: { role: "song", assetId: SONG, bucket: "project-audio", sha256: HASH, bytes: 27871244, startSeconds: 24.9 } });
    const shotRead = db.calls.find((c) => c.table === "shots")!;
    expect(shotRead.filters).toEqual([["id", SHOT], ["project_id", PID], ["user_id", UID]]);
    const songRead = db.calls.find((c) => c.table === "project_assets")!;
    expect(songRead.filters).toEqual([["project_id", PID], ["user_id", UID], ["asset_type", "audio"]]);
  });

  it("says why there is no song, and never throws", async () => {
    const lookup = (answers: Parameters<typeof fakeDb>[0], settings: unknown = craneSettings) =>
      craneSongOf(fakeDb(answers), { userId: UID, projectId: PID, settings }, bucketOf, EDIT_MEDIA_BUCKETS);
    expect(await lookup({}, { method_id: "meditate-crane", shot_id: null })).toMatchObject({ ok: false, why: expect.stringContaining("names no shot") });
    expect(await lookup({ shots: { select: { data: null } } })).toMatchObject({ ok: false, why: expect.stringContaining("shot was not found") });
    expect(await lookup({ shots: { select: { error: { message: "timeout" } } } })).toMatchObject({ ok: false, why: expect.stringContaining("timeout") });
    expect(await lookup({ shots: { select: { data: { timestamp_start: 3 } } }, project_assets: { select: { data: null } } })).toMatchObject({ ok: false, why: "this project has no song uploaded" });
    // the song's row is his, but its file sits in another account's folder: not handed over
    const stray = { ...songRow, file_url: `00000000-0000-4000-8000-000000000000/${PID}/song.wav` };
    expect(await lookup({ shots: { select: { data: { timestamp_start: 3 } } }, project_assets: { select: { data: stray } } })).toMatchObject({ ok: false, why: expect.stringContaining("not in this project's folder") });
    const throwing = { from: () => { throw new Error("connection reset at https://x.test/secret?token=abc"); } };
    const thrown = await craneSongOf(throwing, { userId: UID, projectId: PID, settings: craneSettings }, bucketOf, EDIT_MEDIA_BUCKETS);
    expect(thrown.ok).toBe(false);
    expect(JSON.stringify(thrown)).not.toContain("token=abc");
  });

  it("keeps a link out of a reason", () => {
    expect(plainWhy(new Error("failed\nGET https://p.supabase.co/storage/v1/object/sign/a/b?token=eyJ"))).toBe("failed GET [link]");
    expect(plainWhy("")).toBe("no reason was given");
  });
});

describe("the song at the claim", () => {
  const deps = () => ({
    bucketOf,
    allowedBuckets: EDIT_MEDIA_BUCKETS,
    signRead: vi.fn(async () => "https://p.supabase.co/storage/v1/object/sign/project-audio/song?token=t"),
    signUpload: vi.fn(async () => ({ signedUrl: "https://p.supabase.co/storage/v1/object/upload/sign/x?token=u", token: "u" })),
  });
  const tables = () => ({ shots: { select: { data: { id: SHOT, timestamp_start: 24.9 } } }, project_assets: { select: { data: songRow } }, edit_renders: { update: {} } });

  it("hands a crane job the signed song, its song time and an upload for the copy, and records what it handed", async () => {
    const db = fakeDb(tables());
    const d = deps();
    const got = await songForClaim(db, craneRow, PID, ["subject3d", "finish", "song_copy"], d);
    expect(got).toEqual({
      song: { role: "song", assetId: SONG, sha256: HASH, bytes: 27871244, name: "MEDITATE_cut_0-158.00.wav", signedUrl: expect.stringContaining("/object/sign/"), startSeconds: 24.9 },
      songUpload: { path: `${UID}/${PID}/renders/${JOB}_song.mp4`, signedUrl: expect.any(String), token: "u" },
    });
    expect(d.signRead).toHaveBeenCalledWith("project-audio", songRow.file_url);
    expect(d.signUpload).toHaveBeenCalledWith(songCopyPath(UID, PID, JOB));
    // the copy's upload is its own object: the silent file's path is never signed here
    expect(songCopyPath(UID, PID, JOB)).not.toBe(`${UID}/${PID}/renders/${JOB}.mp4`);
    const wrote = db.calls.find((c) => c.table === "edit_renders" && c.op === "update")!;
    expect(wrote.filters).toEqual([["id", JOB]]);
    expect(wrote.values).toEqual({ settings: { ...craneSettings, song_copy: { song_asset_id: SONG, start_seconds: 24.9, song_sha256: HASH } } });
    expect(handedSongOf(wrote.values!.settings)).toEqual({ songAssetId: SONG, startSeconds: 24.9 });
  });

  it("takes a song record that is already on the row off before anything else, whoever wrote it", async () => {
    const planted = { ...craneSettings, song_copy: { song_asset_id: "9".repeat(8) + SONG.slice(8), start_seconds: 99, song_sha256: HASH } };
    // a worker that does not make the copy: nothing is handed, and the planted record is gone
    let db = fakeDb(tables());
    expect(await songForClaim(db, { ...craneRow, settings: planted }, PID, ["subject3d"], deps())).toEqual({});
    expect(db.calls.filter((c) => c.table === "edit_renders" && c.op === "update").map((c) => c.values)).toEqual([{ settings: craneSettings }]);
    // no song in the project: the record is cleared and the reason is given
    db = fakeDb({ ...tables(), project_assets: { select: { data: null } } });
    expect(await songForClaim(db, { ...craneRow, settings: planted }, PID, ["song_copy"], deps())).toEqual({ songNote: "this project has no song uploaded" });
    expect(db.calls.filter((c) => c.table === "edit_renders" && c.op === "update").map((c) => c.values)).toEqual([{ settings: craneSettings }]);
    // a song is handed: the row ends with this claim's record, not the planted one
    db = fakeDb(tables());
    await songForClaim(db, { ...craneRow, settings: planted }, PID, ["song_copy"], deps());
    const writes = db.calls.filter((c) => c.table === "edit_renders" && c.op === "update").map((c) => c.values);
    expect(writes[writes.length - 1]).toEqual({ settings: { ...craneSettings, song_copy: { song_asset_id: SONG, start_seconds: 24.9, song_sha256: HASH } } });
    // the record cannot be cleared: no song is handed
    db = fakeDb({ ...tables(), edit_renders: { update: { error: { message: "row locked" } } } });
    expect(await songForClaim(db, { ...craneRow, settings: planted }, PID, ["song_copy"], deps())).toEqual({ songNote: expect.stringContaining("could not be cleared") });
  });

  it("hands nothing to a job that is not a crane job, or a worker that does not make the copy", async () => {
    const d = deps();
    expect(await songForClaim(fakeDb(tables()), { ...craneRow, settings: { method_id: "his-take-in-a-built-plate", shot_id: SHOT } }, PID, ["song_copy"], d)).toEqual({});
    expect(await songForClaim(fakeDb(tables()), { ...craneRow, job_kind: "edit" }, PID, ["song_copy"], d)).toEqual({});
    expect(await songForClaim(fakeDb(tables()), craneRow, PID, ["subject3d", "finish"], d)).toEqual({});
    expect(await songForClaim(fakeDb(tables()), craneRow, PID, undefined, d)).toEqual({});
    expect(d.signRead).not.toHaveBeenCalled();
    expect(d.signUpload).not.toHaveBeenCalled();
  });

  it("answers with one line, and signs no song, when any step fails", async () => {
    const noSong = deps();
    expect(await songForClaim(fakeDb({ ...tables(), project_assets: { select: { data: null } } }), craneRow, PID, ["song_copy"], noSong)).toEqual({ songNote: "this project has no song uploaded" });
    expect(noSong.signRead).not.toHaveBeenCalled();
    const noUpload = { ...deps(), signUpload: vi.fn(async () => null) };
    expect(await songForClaim(fakeDb(tables()), craneRow, PID, ["song_copy"], noUpload)).toEqual({ songNote: "the upload for the song copy could not be signed" });
    expect(noUpload.signRead).not.toHaveBeenCalled();
    const noRecord = deps();
    const got = await songForClaim(fakeDb({ ...tables(), edit_renders: { update: { error: { message: "row locked" } } } }), craneRow, PID, ["song_copy"], noRecord);
    expect(got).toEqual({ songNote: expect.stringContaining("row locked") });
    expect(noRecord.signRead).not.toHaveBeenCalled();
    const unsigned = { ...deps(), signRead: vi.fn(async () => null) };
    expect(await songForClaim(fakeDb(tables()), craneRow, PID, ["song_copy"], unsigned)).toEqual({ songNote: expect.stringContaining("could not be signed") });
    const throws = { ...deps(), signUpload: vi.fn(async () => { throw new Error("boom"); }) };
    expect(await songForClaim(fakeDb(tables()), craneRow, PID, ["song_copy"], throws)).toEqual({ songNote: expect.stringContaining("boom") });
  });
});

describe("filing the copy", () => {
  const handed = { songAssetId: SONG, startSeconds: 24.9 };
  const sent = { sha256: "b".repeat(64), bytes: 4321, durationSeconds: 8, frames: 192, fps: 24, startSeconds: 24.9, songAssetId: SONG, songSha256: HASH, songVerified: true, extra: "dropped" };
  const settings = { ...craneSettings, song_copy: handedRecord({ role: "song", assetId: SONG, bucket: "project-audio", path: songRow.file_url, sha256: HASH, bytes: 1, name: "s.wav", startSeconds: 24.9 }) };
  const job = { id: JOB, userId: UID, projectId: PID, settings };

  it("holds the worker's record to the song and the song time this job was handed", () => {
    const ok = acceptSongCopy(sent, handed);
    expect(ok).toEqual({ ok: true, value: { sha256: "b".repeat(64), bytes: 4321, durationSeconds: 8, frames: 192, fps: 24, startSeconds: 24.9, songAssetId: SONG, songSha256: HASH, songVerified: true } });
    expect(acceptSongCopy(sent, null)).toMatchObject({ ok: false, why: "this job was handed no song" });
    expect(acceptSongCopy(null, handed).ok).toBe(false);
    expect(acceptSongCopy({ ...sent, sha256: "zz" }, handed).ok).toBe(false);
    expect(acceptSongCopy({ ...sent, bytes: 0 }, handed).ok).toBe(false);
    expect(acceptSongCopy({ ...sent, frames: 1.5 }, handed).ok).toBe(false);
    expect(acceptSongCopy({ ...sent, fps: 0 }, handed).ok).toBe(false);
    expect(acceptSongCopy({ ...sent, songAssetId: SILENT }, handed)).toMatchObject({ ok: false, why: expect.stringContaining("different song") });
    expect(acceptSongCopy({ ...sent, startSeconds: 30 }, handed)).toMatchObject({ ok: false, why: expect.stringContaining("different song time") });
    // a duration that does not read is left out, not refused
    expect(acceptSongCopy({ ...sent, durationSeconds: "8" }, handed)).toMatchObject({ ok: true, value: { durationSeconds: null } });
    expect(handedSongOf({ song_copy: { song_asset_id: "x", start_seconds: 1 } })).toBeNull();
    expect(handedSongOf(craneSettings)).toBeNull();
  });

  it("writes a review draft on its shot that is not the take and not selected", () => {
    const accepted = acceptSongCopy(sent, handed);
    if (!accepted.ok) throw new Error("not accepted");
    const row = songCopyAssetRow({ id: JOB, userId: UID, projectId: PID, shotId: SHOT, methodId: "meditate-crane" }, { bucket: "project-exports", path: songCopyPath(UID, PID, JOB) }, accepted.value, SILENT);
    expect(row).toMatchObject({ project_id: PID, user_id: UID, asset_type: "edited_clip", footage_role: "reference", shot_id: SHOT, file_url: `${UID}/${PID}/renders/${JOB}_song.mp4`, duration_seconds: 8, notes: SONG_COPY_NOTE });
    expect(row.metadata_json).toMatchObject({ bucket: "project-exports", edit_render_id: JOB, review_draft: true, song_review_copy: true, silent_asset_id: SILENT, song_asset_id: SONG, song_start_seconds: 24.9, frames: 192, fps: 24, cost_usd: 0, sha256: "b".repeat(64), bytes: 4321 });
    expect(SONG_COPY_NOTE).toContain("with the song (review copy)");
  });

  it("files the asset with its shot's id and writes no row on the shot", async () => {
    const db = fakeDb({ project_assets: { insert: { data: { id: "copy-asset" } } }, shot_asset_assignments: { select: { data: [{ sort_order: 3 }, { sort_order: 8 }] }, insert: {} } });
    const storedBytes = vi.fn(async () => 4321);
    const filed = await fileSongCopy(db, job, sent, SILENT, { bucket: "project-exports", storedBytes });
    expect(filed).toEqual({ assetId: "copy-asset", line: null });
    expect(storedBytes).toHaveBeenCalledWith(songCopyPath(UID, PID, JOB));
    const asset = db.calls.find((c) => c.table === "project_assets" && c.op === "insert")!;
    expect(asset.values).toMatchObject({ shot_id: SHOT, footage_role: "reference", file_url: songCopyPath(UID, PID, JOB) });
    expect(db.calls.filter((c) => c.table === "shot_asset_assignments")).toEqual([]);
  });

  it("files no second row when `complete` is sent again: the copy filed the first time is the one named", async () => {
    // the copy's path belongs to this one job, so an asset that already names it is the copy itself
    const db = fakeDb({ project_assets: { select: { data: [{ id: "filed-before" }] }, insert: { data: { id: "second-row" } } } });
    expect(await fileSongCopy(db, job, sent, SILENT, { bucket: "project-exports", storedBytes: async () => 4321 })).toEqual({ assetId: "filed-before", line: null });
    expect(db.calls.filter((c) => c.op === "insert")).toEqual([]);
    // it was looked up as this user's, in this project, by the copy's own path
    const read = db.calls.find((c) => c.table === "project_assets" && c.op === "select")!;
    expect(read.filters).toEqual([["project_id", PID], ["user_id", UID], ["file_url", songCopyPath(UID, PID, JOB)]]);
    // a copy whose size in Storage is not the worker's is still not filed, whatever was filed before
    expect(await fileSongCopy(db, job, sent, SILENT, { bucket: "project-exports", storedBytes: async () => 4000 })).toMatchObject({ assetId: null });
    // rows that cannot be read: nothing is written, since a second row could be
    const unread = fakeDb({ project_assets: { select: { error: { message: "connection reset" } }, insert: { data: { id: "second-row" } } } });
    expect(await fileSongCopy(unread, job, sent, SILENT, { bucket: "project-exports", storedBytes: async () => 4321 })).toEqual({ assetId: null, line: "SONG_COPY not filed: the asset rows could not be read (connection reset)" });
    expect(unread.calls.filter((c) => c.op === "insert")).toEqual([]);
    // no row names the path: the copy is filed, once
    const none = fakeDb({ project_assets: { select: { data: [] }, insert: { data: { id: "copy-asset" } } } });
    expect(await fileSongCopy(none, job, sent, SILENT, { bucket: "project-exports", storedBytes: async () => 4321 })).toEqual({ assetId: "copy-asset", line: null });
    expect(none.calls.filter((c) => c.op === "insert")).toHaveLength(1);
  });

  it("files nothing and says why when the record or the upload does not hold, and never throws", async () => {
    const tables = () => ({ project_assets: { insert: { data: { id: "copy-asset" } } }, shot_asset_assignments: { select: { data: [] }, insert: {} } });
    const file = (db: ReturnType<typeof fakeDb>, raw: unknown, stored: number | null, j = job) => fileSongCopy(db, j, raw, SILENT, { bucket: "project-exports", storedBytes: async () => stored });
    const inserts = (db: ReturnType<typeof fakeDb>) => db.calls.filter((c) => c.op === "insert").length;
    let db = fakeDb(tables());
    expect(await file(db, sent, 4000)).toEqual({ assetId: null, line: "SONG_COPY not filed: the song copy in Storage is 4000 bytes; the worker said 4321" });
    expect(inserts(db)).toBe(0);
    db = fakeDb(tables());
    expect(await file(db, sent, null)).toEqual({ assetId: null, line: "SONG_COPY not filed: the song copy is not in Storage" });
    db = fakeDb(tables());
    expect(await file(db, { ...sent, startSeconds: 2 }, 4321)).toMatchObject({ assetId: null, line: expect.stringContaining("different song time") });
    expect(inserts(db)).toBe(0);
    // a job that was handed no song files none, whatever the worker sends
    db = fakeDb(tables());
    expect(await file(db, sent, 4321, { ...job, settings: craneSettings })).toEqual({ assetId: null, line: "SONG_COPY not filed: this job was handed no song" });
    db = fakeDb({ ...tables(), project_assets: { insert: { error: { message: "column missing" } } } });
    expect(await file(db, sent, 4321)).toMatchObject({ assetId: null, line: expect.stringContaining("column missing") });
    const thrown = await fileSongCopy(fakeDb(tables()), job, sent, SILENT, { bucket: "project-exports", storedBytes: async () => { throw new Error("fetch failed https://x.test/a?token=abc"); } });
    expect(thrown.assetId).toBeNull();
    expect(thrown.line).toBe("SONG_COPY not filed: fetch failed [link]");
  });
});
