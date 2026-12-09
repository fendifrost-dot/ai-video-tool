import { describe, expect, it } from "vitest";
import { acceptSyncMeasurement, isTakeSync, songZeroFrame, storeSync, syncInputOf, syncRow, syncRowDecision, takeSyncAssets } from "./takeSync.ts";
import { bucketOfStoredAsset, EDIT_MEDIA_BUCKETS } from "./editMedia.ts";

const UID = "3ca10935-8c3d-4479-9a0c-8bfe8050840c";
const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const TAKE = "bed41367-3059-4433-b9b3-37e7799c8141";
const SONG = "14eedbe0-3068-4526-b38d-117cee141dce";
const HASH = "f4a84baf7b75fabe609a85f3834af17e28c86ca73e4856602f59bccce9d5365d";
const owner = { userId: UID, projectId: PID };
const bucketOf = (row: { asset_type: string | null; metadata_json: unknown }) => bucketOfStoredAsset(row as never);
const takeRow = { id: TAKE, user_id: UID, project_id: PID, asset_type: "reference_video", file_url: `${UID}/${PID}/takes/originals/IMG_6547.MOV`, sha256: HASH, size_bytes: 490232593, metadata_json: { bucket: "project-references" } };
const songRow = { id: SONG, user_id: UID, project_id: PID, asset_type: "audio", file_url: `${UID}/${PID}/MEDITATE_cut_0-158.00.wav`, sha256: null, size_bytes: null, metadata_json: { bucket: "project-audio", sha256: "a".repeat(64) } };
const good = {
  offsetSeconds: -23.4567,
  driftPpm: 12.5,
  method: "browser_envelope_gcc_phat",
  confident: true,
  confidence: { windowsTotal: 8, windowsConsistent: 8, medianOffsetSeconds: -23.4567, minOffsetSeconds: -23.46, maxOffsetSeconds: -23.45, peakSharpnessMedian: 9.1 },
  takeSha256: HASH,
  songSha256: "a".repeat(64),
  takeVerified: true,
  songVerified: true,
};

describe("take sync job", () => {
  it("knows its own rows and reads the two assets only from the row", () => {
    expect(isTakeSync({ job_kind: "blender", settings: { method_id: "take-song-sync" } })).toBe(true);
    expect(isTakeSync({ job_kind: "blender", settings: { method_id: "meditate-crane" } })).toBe(false);
    expect(isTakeSync({ job_kind: "edit", settings: { method_id: "take-song-sync" } })).toBe(false);
    expect(takeSyncAssets({ take_asset_id: TAKE, song_asset_id: SONG })).toEqual({ ok: true, takeAssetId: TAKE, songAssetId: SONG });
    expect(takeSyncAssets({ take_asset_id: TAKE }).ok).toBe(false);
    expect(takeSyncAssets({ take_asset_id: "../x", song_asset_id: SONG }).ok).toBe(false);
    expect(takeSyncAssets({ take_asset_id: TAKE, song_asset_id: TAKE }).ok).toBe(false);
  });

  it("hands a worker only this account's file in this project's folder", () => {
    const take = syncInputOf("take", takeRow, owner, bucketOf, EDIT_MEDIA_BUCKETS);
    expect(take).toMatchObject({ ok: true, input: { role: "take", bucket: "project-references", sha256: HASH, bytes: 490232593, name: "IMG_6547.MOV" } });
    const song = syncInputOf("song", songRow, owner, bucketOf, EDIT_MEDIA_BUCKETS);
    expect(song).toMatchObject({ ok: true, input: { bucket: "project-audio", sha256: "a".repeat(64), bytes: null } });
    expect(syncInputOf("take", null, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    expect(syncInputOf("take", { ...takeRow, user_id: "00000000-0000-4000-8000-000000000000" }, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    expect(syncInputOf("take", { ...takeRow, project_id: "00000000-0000-4000-8000-000000000000" }, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    // the row is his, but the path points into another account's folder
    expect(syncInputOf("take", { ...takeRow, file_url: `00000000-0000-4000-8000-000000000000/${PID}/x.mov` }, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    expect(syncInputOf("take", { ...takeRow, file_url: `${UID}/${PID}/../x.mov` }, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    expect(syncInputOf("take", { ...takeRow, file_url: `${UID}/${PID}/a%2e%2e/x.mov` }, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    expect(syncInputOf("take", { ...takeRow, file_url: `${UID}/${PID}` }, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    // a whole link, a backslash, a line break or a name padded with spaces is not a stored path
    expect(syncInputOf("take", { ...takeRow, file_url: `https://x.test/${UID}/${PID}/x.mov` }, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    expect(syncInputOf("take", { ...takeRow, file_url: `${UID}/${PID}/a\\..\\x.mov` }, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    expect(syncInputOf("take", { ...takeRow, file_url: `${UID}/${PID}/a\nb.mov` }, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    expect(syncInputOf("take", { ...takeRow, file_url: `${UID}/${PID}/ x.mov` }, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    // a space inside a file name is an ordinary name
    expect(syncInputOf("take", { ...takeRow, file_url: `${UID}/${PID}/takes/IMG 6547.MOV` }, owner, bucketOf, EDIT_MEDIA_BUCKETS)).toMatchObject({ ok: true, input: { name: "IMG 6547.MOV" } });
    expect(syncInputOf("take", { ...takeRow, metadata_json: { bucket: "avatars" } }, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    // a song in the take's seat, or a take in the song's, is refused
    expect(syncInputOf("take", songRow, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
    expect(syncInputOf("song", takeRow, owner, bucketOf, EDIT_MEDIA_BUCKETS).ok).toBe(false);
  });

  it("range-checks the worker's measurement and drops everything else", () => {
    const ok = acceptSyncMeasurement({ ...good, command: "rm -rf /", user_id: "x" });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(Object.keys(ok.value).sort()).toEqual(["confidence", "confident", "driftPpm", "method", "offsetSeconds", "songSha256", "songVerified", "takeSha256", "takeVerified"]);
      expect(ok.value.offsetSeconds).toBe(-23.4567);
    }
    expect(acceptSyncMeasurement(null).ok).toBe(false);
    expect(acceptSyncMeasurement({ ...good, offsetSeconds: "1" }).ok).toBe(false);
    expect(acceptSyncMeasurement({ ...good, offsetSeconds: 3601 }).ok).toBe(false);
    expect(acceptSyncMeasurement({ ...good, offsetSeconds: Number.NaN }).ok).toBe(false);
    expect(acceptSyncMeasurement({ ...good, driftPpm: 2001 }).ok).toBe(false);
    expect(acceptSyncMeasurement({ ...good, confidence: { ...good.confidence, windowsConsistent: 9 } }).ok).toBe(false);
    expect(acceptSyncMeasurement({ ...good, confidence: { ...good.confidence, peakSharpnessMedian: "9" } }).ok).toBe(false);
    const odd = acceptSyncMeasurement({ ...good, method: "x; drop table", takeSha256: "nope", takeVerified: "yes" });
    expect(odd).toMatchObject({ ok: true, value: { method: "worker_envelope_gcc_phat", takeSha256: null, takeVerified: false } });
  });

  it("keeps the rhythm vote when it adds up, and drops one that does not", () => {
    const rhythm = { rhythmWindowsTotal: 9, rhythmWindowsConsistent: 6, rhythmMedianOffsetSeconds: -12.12 };
    const kept = acceptSyncMeasurement({ ...good, method: "server_bandpass_envelope_gcc_phat_rhythm", confident: false, confidence: { ...good.confidence, windowsConsistent: 0, ...rhythm } });
    expect(kept).toMatchObject({ ok: true, value: { method: "server_bandpass_envelope_gcc_phat_rhythm", confidence: rhythm } });
    for (const bad of [{ ...rhythm, rhythmWindowsConsistent: 10 }, { ...rhythm, rhythmWindowsTotal: 2.5 }, { ...rhythm, rhythmMedianOffsetSeconds: "x" }, { rhythmWindowsTotal: 9 }]) {
      const out = acceptSyncMeasurement({ ...good, confidence: { ...good.confidence, ...bad } });
      expect(out.ok).toBe(true);
      if (out.ok) expect(Object.keys(out.value.confidence).some((k) => k.startsWith("rhythm"))).toBe(false);
    }
    // lined up by rhythm alone is never confident, whatever the worker sends
    const pushy = acceptSyncMeasurement({ ...good, method: "server_bandpass_envelope_gcc_phat_rhythm", confident: true });
    expect(pushy).toMatchObject({ ok: true, value: { confident: false } });
    expect(acceptSyncMeasurement({ ...good, confident: true })).toMatchObject({ ok: true, value: { confident: true } });
    // the IMG_6548 failure (9 Dec 2026): min and max of no windows arrived as null, and the job was refused. Still refused.
    expect(acceptSyncMeasurement({ ...good, confidence: { ...good.confidence, minOffsetSeconds: null } }).ok).toBe(false);
  });

  it("never replaces a sync a person set, and says so", () => {
    expect(syncRowDecision(null)).toEqual({ write: true });
    expect(syncRowDecision({ status: "auto", method: "browser_envelope_gcc_phat" })).toEqual({ write: true });
    expect(syncRowDecision({ status: "confirmed", method: "manual" }).write).toBe(false);
    expect(syncRowDecision({ status: "manual", method: "manual" }).write).toBe(false);
    expect(syncRowDecision({ status: "rejected", method: "x" }).write).toBe(false);
    expect(syncRowDecision({ status: "auto", method: "derived" }).write).toBe(false);
  });

  it("writes the row from the job, not from the worker", () => {
    const m = acceptSyncMeasurement(good);
    if (!m.ok) throw new Error("fixture");
    const row = syncRow({ id: "j1", userId: UID, projectId: PID }, { takeAssetId: TAKE, songAssetId: SONG }, m.value);
    expect(row).toMatchObject({ user_id: UID, project_id: PID, performance_asset_id: TAKE, song_asset_id: SONG, status: "auto", offset_seconds: -23.4567, drift_ppm: 12.5 });
    expect((row.confidence_json as Record<string, unknown>).take_verified).toBe(true);
    expect(String(row.notes)).not.toMatch(/NOT confident/);
    const shaky = syncRow({ id: "j1", userId: UID, projectId: PID }, { takeAssetId: TAKE, songAssetId: SONG }, { ...m.value, confident: false });
    expect(String(shaky.notes)).toMatch(/NOT confident/);
  });

  it("names the take frame where the song starts", () => {
    // the camera rolled 23.5 s before the song: song 0 is take frame 564 at 24 fps
    expect(songZeroFrame(-23.5, 0, 24)).toBeCloseTo(564, 6);
    expect(songZeroFrame(10, 0, 24)).toBeCloseTo(-240, 6);
    expect(songZeroFrame(-23.5, 100, 24)).toBeCloseTo(564 / 1.0001, 6);
  });
});

/** A stand-in for the one table storeSync touches. `onUpdate` runs just before an update is applied. */
function fakeDb(start: Record<string, unknown> | null, opts: { readError?: string; insertError?: { code: string; message: string }; onRead?: (n: number) => void; onUpdate?: () => void } = {}) {
  const state = { row: start, reads: 0, inserts: 0, updates: 0 };
  const db = {
    state,
    from() {
      const filters: [string, string, unknown][] = [];
      let op: "select" | "insert" | "update" = "select";
      let values: Record<string, unknown> = {};
      const q = {
        select: () => q,
        insert: (v: Record<string, unknown>) => ((op = "insert"), (values = v), q),
        update: (v: Record<string, unknown>) => ((op = "update"), (values = v), q),
        eq: (k: string, v: unknown) => (filters.push(["eq", k, v]), q),
        neq: (k: string, v: unknown) => (filters.push(["neq", k, v]), q),
        maybeSingle: async () => {
          if (op === "insert") {
            state.inserts++;
            if (opts.insertError) {
              const error = opts.insertError;
              opts.insertError = undefined;
              return { data: null, error };
            }
            state.row = { id: "new", ...values };
            return { data: { id: "new" }, error: null };
          }
          state.reads++;
          opts.onRead?.(state.reads);
          if (opts.readError) return { data: null, error: { message: opts.readError } };
          return { data: state.row, error: null };
        },
        then: (resolve: (v: unknown) => unknown) => {
          // an update: applied only when every filter matches the row as it is now
          state.updates++;
          opts.onUpdate?.();
          const row = state.row;
          const hit = !!row && filters.every(([kind, k, v]) => (kind === "eq" ? row[k] === v : row[k] !== v));
          if (hit) state.row = { ...row, ...values };
          return Promise.resolve({ data: hit ? [{ id: row!.id }] : [], error: null }).then(resolve);
        },
      };
      return q;
    },
  };
  return db;
}

describe("writing the sync", () => {
  const job = { id: "j1", userId: UID, projectId: PID };
  const assets = { takeAssetId: TAKE, songAssetId: SONG };
  const measured = () => {
    const m = acceptSyncMeasurement(good);
    if (!m.ok) throw new Error("fixture");
    return m.value;
  };

  it("makes the row when the take has none, and replaces an automatic one", async () => {
    const empty = fakeDb(null);
    expect(await storeSync(empty, job, assets, measured())).toEqual({ ok: true, stored: true, syncId: "new", why: null });
    expect(empty.state.row).toMatchObject({ status: "auto", offset_seconds: -23.4567, performance_asset_id: TAKE });
    const auto = fakeDb({ id: "s1", status: "auto", method: "browser_envelope_gcc_phat", offset_seconds: 1 });
    expect(await storeSync(auto, job, assets, measured())).toEqual({ ok: true, stored: true, syncId: "s1", why: null });
    expect(auto.state.row).toMatchObject({ offset_seconds: -23.4567 });
    expect(auto.state.inserts).toBe(0);
  });

  it("leaves a sync a person set, and writes nothing", async () => {
    const confirmed = fakeDb({ id: "s1", status: "confirmed", method: "manual", offset_seconds: 1 });
    const out = await storeSync(confirmed, job, assets, measured());
    expect(out).toMatchObject({ ok: true, stored: false, syncId: null, why: expect.stringMatching(/already has a confirmed sync/) });
    expect(confirmed.state).toMatchObject({ inserts: 0, updates: 0 });
    expect(confirmed.state.row).toMatchObject({ offset_seconds: 1 });
  });

  it("does not overwrite a sync he confirms between the read and the write", async () => {
    const db = fakeDb({ id: "s1", status: "auto", method: "m", offset_seconds: 1 }, {
      onUpdate: () => {
        // he pressed Confirm after the worker's read
        if (db.state.updates === 1) db.state.row = { ...db.state.row!, status: "confirmed" };
      },
    });
    const out = await storeSync(db, job, assets, measured());
    expect(out).toMatchObject({ ok: true, stored: false, why: expect.stringMatching(/confirmed/) });
    expect(db.state.row).toMatchObject({ status: "confirmed", offset_seconds: 1 });
  });

  it("treats a failed read as an error, never as no row", async () => {
    const db = fakeDb({ id: "s1", status: "confirmed", method: "manual", offset_seconds: 1 }, { readError: "connection reset" });
    expect(await storeSync(db, job, assets, measured())).toMatchObject({ ok: false, error: expect.stringMatching(/could not be read: connection reset/) });
    expect(db.state).toMatchObject({ inserts: 0, updates: 0 });
  });

  it("reads again when a row appears while it inserts", async () => {
    const db = fakeDb(null, {
      insertError: { code: "23505", message: "duplicate key" },
      onRead: (n) => {
        // the row that won the race is a manual one
        if (n === 2) db.state.row = { id: "s9", status: "manual", method: "manual", offset_seconds: 4 };
      },
    });
    const out = await storeSync(db, job, assets, measured());
    expect(out).toMatchObject({ ok: true, stored: false });
    expect(db.state.row).toMatchObject({ id: "s9", offset_seconds: 4 });
  });
});
