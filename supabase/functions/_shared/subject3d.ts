// Building a front-view relief as a worker job (method "subject-3d-build", SQL queue_subject_3d_build).
//
// A front-view relief is how far each height of one performer reaches toward the camera and away from it: 96 numbers
// for his front, 96 for his back, measured once per video from one FRONT take and 1 to 6 other VIEW takes that are
// already lined up to the song. The job row carries the subject id and the asset ids. The worker API signs those
// files at the claim and, at the end, fills in the subjects_3d row from what the worker measured. Everything the API
// trusts comes from the job row or from the database; the worker's own words are only the measurement, and that is
// range-checked here. No network. Used by edit-render-worker-api and tested in subject3d.test.ts.
import type { SyncInput } from "./takeSync.ts";

// The method id, the table subjects_3d and the subject3d names are historical: the tool was called a "3D subject"
// until 10 Dec 2026, and saved shots, job rows and the worker depend on them. The thing is a front-view relief (his
// front take on a measured depth), not a full 3D model. See HARD_RULES, "Full 3D means full 3D".
export const SUBJECT_3D_METHOD = "subject-3d-build";
/** How many heights the profile has, feet to crown. The worker and the renderer both count on this number. */
export const PROFILE_HEIGHTS = 96;
/** A profile number is a distance in the set's own unit. Three either way is far past any pose of a person. */
export const PROFILE_LIMIT = 3;
export const MIN_VIEWS = 1;
export const MAX_VIEWS = 6;
/** The report is a record for a person to read, not a place to keep frames. */
export const REPORT_MAX_CHARS = 24_000;
export const SHEET_MAX_BYTES = 20 * 1024 * 1024;
/** The kinds of asset a take can be: the same list SQL queue_subject_3d_build checks. */
export const SUBJECT_3D_TAKE_TYPES = ["reference_video", "edited_clip", "generated_clip"] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;

type Fail = { ok: false; error: string };

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const lower = (v: string) => v.toLowerCase();
const recordOf = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export function isSubject3dBuild(row: { job_kind?: unknown; settings?: unknown } | null | undefined): boolean {
  if (!row || row.job_kind !== "blender") return false;
  const settings = recordOf(row.settings) ?? {};
  return settings.method_id === SUBJECT_3D_METHOD;
}

export type Subject3dAssets = { subjectId: string; frontAssetId: string; viewAssetIds: string[] };

/** The subject and the takes a build job names, read from the row and from nowhere else. */
export function subject3dAssets(settings: unknown): ({ ok: true } & Subject3dAssets) | Fail {
  const rec = recordOf(settings) ?? {};
  const subject = rec.subject_id;
  const front = rec.front_asset_id;
  const views = rec.view_asset_ids;
  if (typeof subject !== "string" || !UUID.test(subject)) return { ok: false, error: "the job names no subject" };
  if (typeof front !== "string" || !UUID.test(front)) return { ok: false, error: "the job names no front take" };
  if (!Array.isArray(views) || views.length < MIN_VIEWS) return { ok: false, error: "the job names no other view of him" };
  if (views.length > MAX_VIEWS) return { ok: false, error: `the job names ${views.length} views; a subject is built from at most ${MAX_VIEWS}` };
  const seen = new Set<string>();
  for (const view of views) {
    if (typeof view !== "string" || !UUID.test(view)) return { ok: false, error: "one of the job's views is not an asset id" };
    if (lower(view) === lower(front)) return { ok: false, error: "the front take is also named as a view" };
    if (seen.has(lower(view))) return { ok: false, error: "the same take is named twice in the views" };
    seen.add(lower(view));
  }
  return { ok: true, subjectId: subject, frontAssetId: front, viewAssetIds: views as string[] };
}

export type Subject3dRow = {
  id?: unknown;
  name?: unknown;
  status?: unknown;
  front_asset_id?: unknown;
  view_asset_ids?: unknown;
  build_render_id?: unknown;
};

/**
 * Whether this job is the one that builds this subject. A subjects_3d row is made only by the SQL door, which
 * writes the job's id on it; a job row can be made by a client. So the job is run only when the subject it names
 * names it back, and names the same takes. A subject that is already built is not built over: its sheet is on file.
 */
export function subjectMatchesJob(subject: Subject3dRow | null | undefined, jobId: string, named: Subject3dAssets): { ok: true; name: string } | Fail {
  if (!subject || typeof subject.id !== "string") return { ok: false, error: "the subject this job builds was not found: it may have been deleted" };
  if (typeof subject.build_render_id !== "string" || lower(subject.build_render_id) !== lower(jobId)) return { ok: false, error: "this job is not the one that builds its subject" };
  if (subject.status === "ready") return { ok: false, error: "this subject is already built; queue a new one to measure him again" };
  const views = Array.isArray(subject.view_asset_ids) ? subject.view_asset_ids.filter((v): v is string => typeof v === "string").map(lower) : [];
  const wanted = named.viewAssetIds.map(lower);
  const sameFront = typeof subject.front_asset_id === "string" && lower(subject.front_asset_id) === lower(named.frontAssetId);
  if (!sameFront || views.length !== wanted.length || wanted.some((id) => !views.includes(id))) return { ok: false, error: "the job's takes are not the subject's takes" };
  return { ok: true, name: typeof subject.name === "string" ? subject.name : "" };
}

/** One take a worker is handed for the build: the file, and where it sits on the song. */
export type Subject3dInput = Omit<SyncInput, "role"> & {
  role: "front" | "view";
  /** song_time = take_time * (1 + driftPpm/1e6) + offsetSeconds, from the take's performance_syncs row. */
  offsetSeconds: number;
  driftPpm: number;
  /** auto, manual, confirmed or rejected: the worker says in its report which syncs a person has not checked. */
  syncStatus: string | null;
};

export type TakeSync = { offsetSeconds: number; driftPpm: number; status: string | null };

/**
 * Each take's place on the song: its most recent performance_syncs row that a person has not rejected. A take with
 * no such row, or with a row whose numbers do not read, is listed as missing and the build does not start. A row
 * nobody confirmed yet is used, and the report says so. `syncOf` is keyed by
 * the asset id in lower case.
 */
export function latestSyncs(rows: readonly Record<string, unknown>[] | null | undefined, assetIds: readonly string[]): { syncOf: Map<string, TakeSync>; missing: string[] } {
  const num = (v: unknown): number | null => {
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : Number.NaN;
    return Number.isFinite(n) ? n : null;
  };
  const best = new Map<string, { at: string; sync: TakeSync }>();
  for (const row of rows ?? []) {
    const id = typeof row.performance_asset_id === "string" ? lower(row.performance_asset_id) : "";
    const offset = num(row.offset_seconds);
    const drift = num(row.drift_ppm ?? 0);
    if (!id || offset === null || drift === null) continue;
    // a sync he marked as wrong is not a place on the song
    if (row.status === "rejected") continue;
    const at = String(row.updated_at ?? row.created_at ?? "");
    const held = best.get(id);
    if (!held || at > held.at) best.set(id, { at, sync: { offsetSeconds: offset, driftPpm: drift, status: typeof row.status === "string" ? row.status : null } });
  }
  const syncOf = new Map<string, TakeSync>();
  const missing: string[] = [];
  for (const id of assetIds) {
    const held = best.get(lower(id));
    if (held) syncOf.set(lower(id), held.sync);
    else missing.push(id);
  }
  return { syncOf, missing };
}

export type Subject3dView = {
  assetId: string;
  role: "front" | "view";
  /** Where the camera stood around him, in degrees: 0 is straight on. */
  yawDeg: number;
  /** How the angle was found: read off his face, off his outline against the truest side view, taken as square-on to his side, or given. */
  yawFrom: "face" | "outline" | "assumed" | "given";
  /** He runs off the side of the frame in this take, so his full depth is not in it. */
  cutByFrame?: boolean;
  samples: number;
  found: number;
  faceReadable: number;
  usedForProfile: boolean;
  /** How far this take's own reading sat from the profile it helped make. Null when it was not used. */
  profileSpread: number | null;
};

export type Subject3dResult = {
  profile: { front: number[]; back: number[] };
  views: Subject3dView[];
  report: Record<string, unknown>;
  sheet: { sha256: string; bytes: number };
};

/**
 * The front-view relief a render job asks for (a crane move with the relief switched on), or null when it asks for
 * none. Only an id is read. The profile is never taken from the job: the API reads it from the owner's own row.
 */
export function shotSubject3dId(settings: unknown): { asked: false } | { asked: true; id: string } | ({ asked: true } & Fail) {
  const rec = recordOf(settings) ?? {};
  if (rec.method_id === SUBJECT_3D_METHOD) return { asked: false };
  const inputs = recordOf(rec.inputs) ?? {};
  if (inputs.subject3d === undefined || inputs.subject3d === null) return { asked: false };
  const asked = recordOf(inputs.subject3d);
  const id = asked?.id;
  if (typeof id !== "string" || !UUID.test(id)) return { asked: true, ok: false, error: "The shot switches the front-view relief on and names none. Pick one on the shot, or switch it off." };
  return { asked: true, id: lower(id) };
}

/** A stored subject, checked again before it is handed to a worker for a shot. */
export function storedProfile(row: { status?: unknown; profile?: unknown } | null | undefined): { ok: true; profile: { front: number[]; back: number[] } } | Fail {
  if (!row) return { ok: false, error: "The front-view relief this shot names is not in this project any more. Pick another on the shot, or switch it off." };
  if (row.status !== "ready") return { ok: false, error: `The front-view relief this shot names is not built yet (it is ${typeof row.status === "string" ? row.status : "unfinished"}). Build it on Setup, or switch it off on the shot.` };
  const profile = recordOf(row.profile);
  const front = profileSide(profile?.front, "front");
  if (!front.ok) return front;
  const back = profileSide(profile?.back, "back");
  if (!back.ok) return back;
  return { ok: true, profile: { front: front.value, back: back.value } };
}

/** Only what JSON can hold: no function, no symbol, no number that is not a number, no object with a class. */
function isJsonValue(v: unknown, depth = 0): boolean {
  if (v === null || typeof v === "string" || typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v !== "object" || depth > 16) return false;
  if (Array.isArray(v)) return v.every((item) => isJsonValue(item, depth + 1));
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return false;
  return Object.values(v as Record<string, unknown>).every((item) => isJsonValue(item, depth + 1));
}

function profileSide(raw: unknown, side: "front" | "back"): { ok: true; value: number[] } | Fail {
  if (!Array.isArray(raw) || raw.length !== PROFILE_HEIGHTS) return { ok: false, error: `the ${side} profile is not ${PROFILE_HEIGHTS} numbers` };
  for (let i = 0; i < raw.length; i++) {
    if (!finite(raw[i])) return { ok: false, error: `the ${side} profile has a value that is not a number, at height ${i}` };
    if (Math.abs(raw[i]) > PROFILE_LIMIT) return { ok: false, error: `the ${side} profile reaches further than a person does, at height ${i}` };
  }
  return { ok: true, value: [...(raw as number[])] };
}

/**
 * The worker's result, range-checked. Anything else in the body is dropped.
 *
 * `named` is the job's own takes. When it is given, a view of a take the job does not name is refused, and each
 * view's role is the job's, not the worker's.
 */
export function acceptSubject3d(raw: unknown, named?: { frontAssetId: string; viewAssetIds: readonly string[] }): { ok: true; value: Subject3dResult } | Fail {
  const rec = recordOf(raw);
  if (!rec) return { ok: false, error: "the worker sent no subject" };

  const profile = recordOf(rec.profile);
  if (!profile) return { ok: false, error: "the subject has no profile" };
  const front = profileSide(profile.front, "front");
  if (!front.ok) return front;
  const back = profileSide(profile.back, "back");
  if (!back.ok) return back;
  for (let i = 0; i < PROFILE_HEIGHTS; i++) {
    if (front.value[i] < back.value[i] - 1e-6) return { ok: false, error: `his front is behind his back at height ${i}: the profile is inside out` };
  }

  if (!Array.isArray(rec.views) || rec.views.length < 1) return { ok: false, error: "the subject has no record of the takes it was read from" };
  if (rec.views.length > MAX_VIEWS + 1) return { ok: false, error: `the subject records ${rec.views.length} takes; a build reads at most ${MAX_VIEWS + 1}` };
  const count = (v: unknown): v is number => finite(v) && Number.isInteger(v) && v >= 0 && v <= 1000;
  const views: Subject3dView[] = [];
  const seen = new Set<string>();
  for (const item of rec.views) {
    const view = recordOf(item);
    if (!view) return { ok: false, error: "one of the take records is not a record" };
    const assetId = view.assetId;
    if (typeof assetId !== "string" || !UUID.test(assetId)) return { ok: false, error: "one of the take records names no asset" };
    if (seen.has(lower(assetId))) return { ok: false, error: "the same take is recorded twice" };
    seen.add(lower(assetId));
    let role: "front" | "view";
    if (named) {
      const isFront = lower(assetId) === lower(named.frontAssetId);
      if (!isFront && !named.viewAssetIds.some((id) => lower(id) === lower(assetId))) return { ok: false, error: "a take record names a take that is not in this job" };
      role = isFront ? "front" : "view";
    } else {
      if (view.role !== "front" && view.role !== "view") return { ok: false, error: "a take record is neither the front nor a view" };
      role = view.role;
    }
    if (!finite(view.yawDeg) || Math.abs(view.yawDeg) > 180) return { ok: false, error: "a take's angle is not within half a turn" };
    if (view.yawFrom !== "face" && view.yawFrom !== "outline" && view.yawFrom !== "assumed" && view.yawFrom !== "given") return { ok: false, error: "a take record does not say how its angle was found" };
    if (!count(view.samples) || !count(view.found) || !count(view.faceReadable) || view.found > view.samples || view.faceReadable > view.samples) {
      return { ok: false, error: "a take's sample counts do not add up" };
    }
    if (typeof view.usedForProfile !== "boolean") return { ok: false, error: "a take record does not say whether it was used for the profile" };
    const spreadRaw = view.profileSpread ?? null;
    if (spreadRaw !== null && (!finite(spreadRaw) || spreadRaw < 0 || spreadRaw > PROFILE_LIMIT)) return { ok: false, error: "a take's spread from the profile is not a distance" };
    views.push({ assetId, role, yawDeg: view.yawDeg, yawFrom: view.yawFrom, samples: view.samples, found: view.found, faceReadable: view.faceReadable, usedForProfile: view.usedForProfile, profileSpread: spreadRaw, ...(view.cutByFrame === true ? { cutByFrame: true } : {}) });
  }
  if (views.filter((v) => v.role === "front").length > 1) return { ok: false, error: "two takes are recorded as the front" };

  const report = recordOf(rec.report);
  if (!report) return { ok: false, error: "the subject has no report" };
  if (!isJsonValue(report)) return { ok: false, error: "the report holds something that is not plain data" };
  const reportText = JSON.stringify(report);
  if (reportText.length > REPORT_MAX_CHARS) return { ok: false, error: `the report is ${reportText.length} characters; it may be ${REPORT_MAX_CHARS}` };

  const sheet = recordOf(rec.sheet);
  if (!sheet) return { ok: false, error: "the subject has no report sheet" };
  if (typeof sheet.sha256 !== "string" || !SHA256.test(sheet.sha256)) return { ok: false, error: "the report sheet has no sha256" };
  if (!finite(sheet.bytes) || !Number.isInteger(sheet.bytes) || sheet.bytes <= 0) return { ok: false, error: "the report sheet has no size" };
  if (sheet.bytes > SHEET_MAX_BYTES) return { ok: false, error: "the report sheet is larger than 20 MB" };

  return {
    ok: true,
    value: {
      profile: { front: front.value, back: back.value },
      views,
      // stored as given: a copy made from its own JSON, so what was checked is what is kept
      report: JSON.parse(reportText) as Record<string, unknown>,
      sheet: { sha256: sheet.sha256, bytes: sheet.bytes },
    },
  };
}

/** Where a subject's report sheet lives in the output bucket: one object per subject. */
export function subjectSheetPath(userId: string, projectId: string, subjectId: string): string {
  return `${userId}/${projectId}/subjects/${subjectId}/report.jpg`;
}

/**
 * The whole size of an object, read from the answer to a one-byte Range request: `Content-Range: bytes 0-0/12345`.
 * A server that ignored the Range answers 200 with the whole file, and then Content-Length is the size.
 */
export function totalBytesOf(status: number, contentRange: string | null, contentLength: string | null): number | null {
  const ranged = /^bytes\s+\d+-\d+\/(\d+)$/i.exec((contentRange ?? "").trim());
  const text = ranged ? ranged[1] : status === 200 && /^\d+$/.test((contentLength ?? "").trim()) ? (contentLength as string).trim() : null;
  if (text === null) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) ? n : null;
}

/** One line for the job log: what was read and what the profile spans. */
export function subject3dSummary(name: string, result: Subject3dResult): string {
  const used = result.views.filter((v) => v.usedForProfile).length;
  const reach = Math.max(...result.profile.front);
  const depth = Math.min(...result.profile.back);
  return `subject: ${name || "unnamed"}, ${result.views.length} takes read, ${used} used for the profile, front to ${reach.toFixed(3)}, back to ${depth.toFixed(3)}, sheet ${result.sheet.bytes} bytes`;
}
