import { describe, expect, it } from "vitest";
import { acceptSyncMeasurement, isTakeSync, songZeroFrame, syncInputOf, syncRow, syncRowDecision, takeSyncAssets } from "./takeSync.ts";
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
