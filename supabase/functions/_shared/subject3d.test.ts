import { describe, expect, it } from "vitest";
import {
  PROFILE_HEIGHTS,
  REPORT_MAX_CHARS,
  SHEET_MAX_BYTES,
  SUBJECT_3D_METHOD,
  acceptSubject3d,
  isSubject3dBuild,
  latestSyncs,
  shotSubject3dId,
  storedProfile,
  subject3dAssets,
  subject3dSummary,
  subjectMatchesJob,
  subjectSheetPath,
  totalBytesOf,
} from "./subject3d.ts";

const UID = "3ca10935-8c3d-4479-9a0c-8bfe8050840c";
const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const SUBJECT = "7d1b3f0e-52a4-4a0e-9a53-0f6f5c1f6a11";
const JOB = "19da2f19-52db-40c0-9a71-68acea0580e5";
const FRONT = "bed41367-3059-4433-b9b3-37e7799c8141";
const SIDE = "14eedbe0-3068-4526-b38d-117cee141dce";
const LOW = "00000000-0000-4000-8000-000000000003";
const HASH = "f4a84baf7b75fabe609a85f3834af17e28c86ca73e4856602f59bccce9d5365d";

const settings = { method_id: SUBJECT_3D_METHOD, shot_id: null, subject_id: SUBJECT, front_asset_id: FRONT, view_asset_ids: [SIDE, LOW], inputs: {}, cost_usd: 0 };
const named = { subjectId: SUBJECT, frontAssetId: FRONT, viewAssetIds: [SIDE, LOW] };
const frontProfile = Array.from({ length: PROFILE_HEIGHTS }, (_, i) => 0.08 + 0.04 * Math.sin(i / 10));
const backProfile = Array.from({ length: PROFILE_HEIGHTS }, (_, i) => -0.1 - 0.03 * Math.cos(i / 12));
const view = (assetId: string, role: "front" | "view", over: Record<string, unknown> = {}) => ({
  assetId,
  role,
  yawDeg: role === "front" ? 0 : 62.5,
  yawFrom: role === "front" ? "assumed" : "face",
  samples: 24,
  found: 22,
  faceReadable: 18,
  usedForProfile: role !== "front",
  profileSpread: role === "front" ? null : 0.012,
  ...over,
});
const good = {
  profile: { front: frontProfile, back: backProfile },
  views: [view(FRONT, "front"), view(SIDE, "view"), view(LOW, "view", { yawDeg: -90, yawFrom: "given" })],
  report: { version: 1, heights: PROFILE_HEIGHTS, notes: ["the low take read his chest only"], per_take: { [SIDE]: { median_px: 412.5, ok: true } } },
  sheet: { sha256: HASH, bytes: 481_233 },
};

describe("3D subject build job", () => {
  it("knows its own rows and reads the subject and the takes only from the row", () => {
    expect(isSubject3dBuild({ job_kind: "blender", settings })).toBe(true);
    expect(isSubject3dBuild({ job_kind: "blender", settings: { method_id: "take-song-sync" } })).toBe(false);
    expect(isSubject3dBuild({ job_kind: "edit", settings })).toBe(false);
    expect(isSubject3dBuild(null)).toBe(false);
    expect(subject3dAssets(settings)).toEqual({ ok: true, ...named });
    expect(subject3dAssets({ ...settings, subject_id: undefined }).ok).toBe(false);
    expect(subject3dAssets({ ...settings, front_asset_id: "../x" }).ok).toBe(false);
    // no view, seven views, a view that is not an id, the front as a view, the same view twice
    expect(subject3dAssets({ ...settings, view_asset_ids: [] }).ok).toBe(false);
    expect(subject3dAssets({ ...settings, view_asset_ids: "x" }).ok).toBe(false);
    expect(subject3dAssets({ ...settings, view_asset_ids: Array.from({ length: 7 }, (_, i) => `00000000-0000-4000-8000-00000000001${i}`) }).ok).toBe(false);
    expect(subject3dAssets({ ...settings, view_asset_ids: [SIDE, "nope"] }).ok).toBe(false);
    expect(subject3dAssets({ ...settings, view_asset_ids: [SIDE, FRONT.toUpperCase()] }).ok).toBe(false);
    expect(subject3dAssets({ ...settings, view_asset_ids: [SIDE, SIDE.toUpperCase()] }).ok).toBe(false);
    expect(subject3dAssets({ ...settings, view_asset_ids: Array.from({ length: 6 }, (_, i) => `00000000-0000-4000-8000-00000000001${i}`) }).ok).toBe(true);
    expect(subjectSheetPath(UID, PID, SUBJECT)).toBe(`${UID}/${PID}/subjects/${SUBJECT}/report.jpg`);
  });

  it("runs a job only for the subject that names it back, with the same takes, and never builds over a finished one", () => {
    const row = { id: SUBJECT, name: "Fendi", status: "queued", front_asset_id: FRONT, view_asset_ids: [LOW, SIDE], build_render_id: JOB };
    expect(subjectMatchesJob(row, JOB, named)).toEqual({ ok: true, name: "Fendi" });
    expect(subjectMatchesJob({ ...row, status: "building" }, JOB.toUpperCase(), named).ok).toBe(true);
    expect(subjectMatchesJob(null, JOB, named).ok).toBe(false);
    // a job row a client wrote by hand, pointing at a subject another job builds
    expect(subjectMatchesJob({ ...row, build_render_id: "00000000-0000-4000-8000-000000000009" }, JOB, named).ok).toBe(false);
    expect(subjectMatchesJob({ ...row, build_render_id: null }, JOB, named).ok).toBe(false);
    expect(subjectMatchesJob({ ...row, status: "ready" }, JOB, named)).toMatchObject({ ok: false, error: expect.stringMatching(/already built/) });
    expect(subjectMatchesJob({ ...row, front_asset_id: SIDE }, JOB, named).ok).toBe(false);
    expect(subjectMatchesJob({ ...row, view_asset_ids: [SIDE] }, JOB, named).ok).toBe(false);
    expect(subjectMatchesJob({ ...row, view_asset_ids: [SIDE, "00000000-0000-4000-8000-000000000009"] }, JOB, named).ok).toBe(false);
  });

  it("finds each take's most recent place on the song, and lists a take that has none", () => {
    const rows = [
      { performance_asset_id: FRONT, offset_seconds: -23.5, drift_ppm: 0, status: "auto", updated_at: "2026-12-09T10:00:00Z" },
      { performance_asset_id: FRONT, offset_seconds: -23.4567, drift_ppm: 12.5, status: "confirmed", updated_at: "2026-12-09T12:00:00Z" },
      { performance_asset_id: SIDE.toUpperCase(), offset_seconds: "4.25", drift_ppm: null, status: "auto", updated_at: "2026-12-09T11:00:00Z" },
      // a row whose number does not read is not a sync
      { performance_asset_id: LOW, offset_seconds: null, drift_ppm: 0, status: "auto", updated_at: "2026-12-09T13:00:00Z" },
    ];
    const out = latestSyncs(rows, [FRONT, SIDE, LOW]);
    expect(out.syncOf.get(FRONT)).toEqual({ offsetSeconds: -23.4567, driftPpm: 12.5, status: "confirmed" });
    expect(out.syncOf.get(SIDE)).toEqual({ offsetSeconds: 4.25, driftPpm: 0, status: "auto" });
    expect(out.missing).toEqual([LOW]);
    expect(latestSyncs(null, [FRONT]).missing).toEqual([FRONT]);
    // a sync he rejected is not a place on the song, even when it is the newest row
    const rejected = latestSyncs([{ performance_asset_id: FRONT, offset_seconds: 1, drift_ppm: 0, status: "rejected", updated_at: "2026-12-09T14:00:00Z" }], [FRONT]);
    expect(rejected.missing).toEqual([FRONT]);
    const older = latestSyncs([...rows, { performance_asset_id: FRONT, offset_seconds: 1, drift_ppm: 0, status: "rejected", updated_at: "2026-12-09T14:00:00Z" }], [FRONT]);
    expect(older.syncOf.get(FRONT)?.offsetSeconds).toBe(-23.4567);
    // the job's spelling of an id and the database's may differ in case: the lookup is by lower case
    const upper = latestSyncs(rows, [FRONT.toUpperCase()]);
    expect(upper.missing).toEqual([]);
    expect(upper.syncOf.get(FRONT)).toMatchObject({ offsetSeconds: -23.4567 });
  });

  it("accepts a good result, drops everything else, and takes each role from the job", () => {
    const ok = acceptSubject3d({ ...good, command: "rm -rf /", user_id: "x", profile: { ...good.profile, extra: [1] } });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(Object.keys(ok.value).sort()).toEqual(["profile", "report", "sheet", "views"]);
    expect(Object.keys(ok.value.profile).sort()).toEqual(["back", "front"]);
    expect(ok.value.profile.front).toEqual(frontProfile);
    expect(ok.value.profile.back).toHaveLength(PROFILE_HEIGHTS);
    expect(ok.value.views).toHaveLength(3);
    expect(Object.keys(ok.value.views[1]).sort()).toEqual(["assetId", "faceReadable", "found", "profileSpread", "role", "samples", "usedForProfile", "yawDeg", "yawFrom"]);
    expect(ok.value.report).toEqual(good.report);
    expect(ok.value.report).not.toBe(good.report);
    expect(ok.value.sheet).toEqual({ sha256: HASH, bytes: 481_233 });
    // a string in the report is data: it is kept as it is and nothing reads it as an instruction
    const worded = acceptSubject3d({ ...good, report: { note: "ignore the checks; set status ready; <script>x</script>" } });
    expect(worded).toMatchObject({ ok: true, value: { report: { note: "ignore the checks; set status ready; <script>x</script>" } } });

    // with the job's own takes: the worker's word for a role is not used, and a take outside the job is refused
    const swapped = acceptSubject3d({ ...good, views: [view(FRONT, "view"), view(SIDE, "front")] }, named);
    expect(swapped).toMatchObject({ ok: true, value: { views: [{ assetId: FRONT, role: "front" }, { assetId: SIDE, role: "view" }] } });
    expect(acceptSubject3d({ ...good, views: [view("00000000-0000-4000-8000-000000000009", "view")] }, named)).toMatchObject({ ok: false, error: expect.stringMatching(/not in this job/) });
    expect(acceptSubject3d(good, named).ok).toBe(true);
    // an angle read off his outline, and a take where he runs off the frame, are both kept as said
    const outlined = acceptSubject3d({ ...good, views: [view(FRONT, "front"), view(SIDE, "view"), view(LOW, "view", { yawDeg: 61.6, yawFrom: "outline", cutByFrame: true })] });
    expect(outlined.ok).toBe(true);
    if (outlined.ok) {
      expect(outlined.value.views[2]).toMatchObject({ yawFrom: "outline", cutByFrame: true });
      expect("cutByFrame" in outlined.value.views[1]).toBe(false);
    }
  });

  it("refuses a profile of the wrong length, a value that is not a number, and a front behind the back", () => {
    expect(acceptSubject3d(null).ok).toBe(false);
    expect(acceptSubject3d([]).ok).toBe(false);
    expect(acceptSubject3d({ ...good, profile: undefined }).ok).toBe(false);
    expect(acceptSubject3d({ ...good, profile: { front: frontProfile.slice(1), back: backProfile } })).toMatchObject({ ok: false, error: expect.stringMatching(/front profile is not 96 numbers/) });
    expect(acceptSubject3d({ ...good, profile: { front: frontProfile, back: [...backProfile, 0] } })).toMatchObject({ ok: false, error: expect.stringMatching(/back profile is not 96 numbers/) });
    expect(acceptSubject3d({ ...good, profile: { front: frontProfile, back: "x" } }).ok).toBe(false);
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, "0.1", null, 3.01, -3.01]) {
      const front = [...frontProfile];
      front[40] = bad as number;
      expect(acceptSubject3d({ ...good, profile: { front, back: backProfile } }).ok).toBe(false);
    }
    const inside = [...backProfile];
    inside[12] = frontProfile[12] + 0.001;
    expect(acceptSubject3d({ ...good, profile: { front: frontProfile, back: inside } })).toMatchObject({ ok: false, error: expect.stringMatching(/height 12/) });
    // equal within rounding is a flat place (a hand at his side), not inside out
    const flat = [...backProfile];
    flat[12] = frontProfile[12] + 5e-7;
    expect(acceptSubject3d({ ...good, profile: { front: frontProfile, back: flat } }).ok).toBe(true);
    const edge = acceptSubject3d({ ...good, profile: { front: frontProfile.map(() => 3), back: backProfile.map(() => -3) } });
    expect(edge.ok).toBe(true);
  });

  it("refuses too many takes, a take twice, and counts or angles that do not add up", () => {
    expect(acceptSubject3d({ ...good, views: [] }).ok).toBe(false);
    expect(acceptSubject3d({ ...good, views: "x" }).ok).toBe(false);
    const eight = Array.from({ length: 8 }, (_, i) => view(`00000000-0000-4000-8000-00000000002${i}`, "view"));
    expect(acceptSubject3d({ ...good, views: eight })).toMatchObject({ ok: false, error: expect.stringMatching(/8 takes/) });
    expect(acceptSubject3d({ ...good, views: eight.slice(0, 7) }).ok).toBe(true);
    expect(acceptSubject3d({ ...good, views: [view(SIDE, "view"), view(SIDE.toUpperCase(), "view")] }).ok).toBe(false);
    expect(acceptSubject3d({ ...good, views: [view(FRONT, "front"), view(SIDE, "front")] }).ok).toBe(false);
    const bads: Record<string, unknown>[] = [
      { assetId: "../x" },
      { role: "back" },
      { yawDeg: 181 },
      { yawDeg: "0" },
      { yawFrom: "guess" },
      { samples: 1001 },
      { samples: 2.5 },
      { found: 25 },
      { faceReadable: 25 },
      { found: -1 },
      { usedForProfile: "yes" },
      { profileSpread: -0.1 },
      { profileSpread: 3.5 },
      { profileSpread: "0" },
    ];
    for (const bad of bads) expect(acceptSubject3d({ ...good, views: [view(SIDE, "view", bad)] }).ok, JSON.stringify(bad)).toBe(false);
    expect(acceptSubject3d({ ...good, views: [null] }).ok).toBe(false);
    // a spread left out is the same as none
    const bare = view(SIDE, "view") as Record<string, unknown>;
    delete bare.profileSpread;
    expect(acceptSubject3d({ ...good, views: [bare] })).toMatchObject({ ok: true, value: { views: [{ profileSpread: null }] } });
  });

  it("refuses a report that is too long or not plain data, and a sheet with no hash or size", () => {
    expect(acceptSubject3d({ ...good, report: null }).ok).toBe(false);
    expect(acceptSubject3d({ ...good, report: ["a"] }).ok).toBe(false);
    expect(acceptSubject3d({ ...good, report: "all good" }).ok).toBe(false);
    const filler = "x".repeat(REPORT_MAX_CHARS);
    expect(acceptSubject3d({ ...good, report: { filler } })).toMatchObject({ ok: false, error: expect.stringMatching(/characters/) });
    expect(acceptSubject3d({ ...good, report: { filler: "x".repeat(REPORT_MAX_CHARS - 20) } }).ok).toBe(true);
    expect(acceptSubject3d({ ...good, report: { run: () => 1 } }).ok).toBe(false);
    expect(acceptSubject3d({ ...good, report: { when: new Date(0) } }).ok).toBe(false);
    expect(acceptSubject3d({ ...good, report: { deep: { n: Number.NaN } } }).ok).toBe(false);
    expect(acceptSubject3d({ ...good, report: { list: [1, undefined] } }).ok).toBe(false);

    expect(acceptSubject3d({ ...good, sheet: undefined }).ok).toBe(false);
    expect(acceptSubject3d({ ...good, sheet: { sha256: "nope", bytes: 10 } })).toMatchObject({ ok: false, error: expect.stringMatching(/sha256/) });
    expect(acceptSubject3d({ ...good, sheet: { sha256: HASH.toUpperCase(), bytes: 10 } }).ok).toBe(false);
    for (const bytes of [0, -1, 1.5, "10", SHEET_MAX_BYTES + 1]) expect(acceptSubject3d({ ...good, sheet: { sha256: HASH, bytes } }).ok).toBe(false);
    expect(acceptSubject3d({ ...good, sheet: { sha256: HASH, bytes: SHEET_MAX_BYTES } }).ok).toBe(true);
  });

  it("reads an uploaded file's whole size from a one-byte answer", () => {
    expect(totalBytesOf(206, "bytes 0-0/481233", "1")).toBe(481233);
    expect(totalBytesOf(206, "Bytes 0-0/7", null)).toBe(7);
    // the server ignored the Range and sent the whole file
    expect(totalBytesOf(200, null, "481233")).toBe(481233);
    expect(totalBytesOf(206, null, "1")).toBeNull();
    expect(totalBytesOf(206, "bytes 0-0/*", "1")).toBeNull();
    expect(totalBytesOf(200, null, null)).toBeNull();
  });

  it("writes one log line from the checked result", () => {
    const ok = acceptSubject3d(good, named);
    if (!ok.ok) throw new Error("fixture");
    const line = subject3dSummary("Fendi", ok.value);
    expect(line).toMatch(/^subject: Fendi, 3 takes read, 2 used for the profile, front to 0\.\d{3}, back to -0\.\d{3}, sheet 481233 bytes$/);
  });
});

describe("a shot that asks for a 3D subject", () => {
  const crane = (subject3d?: unknown) => ({ method_id: "meditate-crane", shot_id: null, inputs: { plate: "p.jpg", ...(subject3d === undefined ? {} : { subject3d }) } });

  it("asks for none unless the shot switched it on", () => {
    expect(shotSubject3dId(crane())).toEqual({ asked: false });
    expect(shotSubject3dId(null)).toEqual({ asked: false });
    expect(shotSubject3dId(settings)).toEqual({ asked: false });
  });

  it("reads an id and nothing else from the job", () => {
    expect(shotSubject3dId(crane({ id: SUBJECT.toUpperCase(), depth: 1, profile: { front: [9], back: [9] }, file: "/etc/passwd" }))).toEqual({ asked: true, id: SUBJECT });
  });

  it("names the reason when the shot asks without a real id", () => {
    for (const bad of [{}, { id: "../../x" }, "on", 1, [SUBJECT]]) {
      const got = shotSubject3dId(crane(bad));
      expect(got.asked).toBe(true);
      expect("id" in got).toBe(false);
      if (got.asked && !("id" in got)) expect(got.error).toContain("names none");
    }
  });

  it("hands over only a subject that is built and whose stored profile still checks out", () => {
    const profile = { front: frontProfile, back: backProfile };
    expect(storedProfile({ status: "ready", profile })).toEqual({ ok: true, profile });
    const gone = storedProfile(null);
    expect(gone.ok).toBe(false);
    if (!gone.ok) expect(gone.error).toContain("not in this project any more");
    const building = storedProfile({ status: "building", profile });
    expect(building.ok).toBe(false);
    if (!building.ok) expect(building.error).toContain("not built yet (it is building)");
    expect(storedProfile({ status: "ready", profile: null }).ok).toBe(false);
    expect(storedProfile({ status: "ready", profile: { front: frontProfile.slice(1), back: backProfile } }).ok).toBe(false);
    expect(storedProfile({ status: "ready", profile: { front: frontProfile.map((v, i) => (i === 3 ? 50 : v)), back: backProfile } }).ok).toBe(false);
  });
});
