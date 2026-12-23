// Rendering a shot guide as a worker job (method "shot-guide", SQL queue_shot_guide).
//
// A shot guide is one shot's camera move and blocking, rendered from a built set as a guide clip
// (shot_guides.spec, guide format version 1). It is a guide: the final picture is generated from it later, by a
// paid step that is not here. The job row carries the guide's id and spec revision and nothing else that is
// trusted: the spec is read from the guide's own row and the plan from the set's own row, each checked again
// here, and both are handed to the worker. The worker draws the set from the plan, puts the people in, renders
// every frame through the keyed camera and writes a report. At the end the worker API files what was uploaded
// and fills in the shot_guides row.
//
// Everything the API trusts comes from the job row's ids or from the database. The worker's report is held to
// the spec: the frame count and size, the camera on EVERY frame where the keys and their interpolation put it
// (worked out here, guideCameraTrack), every person by name, kind and place, a card's take frame on every guide
// frame. The angle a card is seen from is worked out here too, from the camera and the guide's own card, and it
// is this number that is kept. What the report means (which frames warn) is worked out here from its numbers
// (shotGuide.ts guideVerdict), and none of the worker's sentences is kept.
//
// A GUIDE MAY LEAVE OUT top-level objects of the set's plan, by name (spec.set.leave_out), from its own render only.
// The names are held to the plan when the job is claimed (guideLeavesOut): one the plan does not have stops the job
// and is listed. The kept report says which objects were left out, from the spec, and how many drawn objects that
// removed, from the worker's count. Nothing is left out unless the guide names it. A mask-in reads a guide's camera
// and its take card and draws no set: it never calls guideLeavesOut, and the list means nothing to it.
//
// A TAKE CARD names two assets of the project: the take and its matte. When the job is claimed, each is checked
// the way every worker job's take is (takeSync.ts syncInputOf: the job's own user, the job's own project, a path
// inside that project's folder, a bucket a worker is handed) and has to be a video; guideTakeInputs does that and
// the API signs a read link for each. A guide names no folder, file or link.
// No network. Used by edit-render-worker-api and tested in shotGuideJob.test.ts.
import { validatePlan } from "./setPlan.ts";
import { GUIDE_FPS, GUIDE_LIMITS, guideSize, guideStills, guideVerdict, leaveOutFromPlan, leaveOutOf, leftOutWords, propsOf, takeCardsOf, takeFramesOf, validateGuide } from "./shotGuide.ts";
import { SUBJECT_3D_TAKE_TYPES } from "./subject3d.ts";
import { type SyncInput, type SyncInputRow, syncInputOf } from "./takeSync.ts";

export const SHOT_GUIDE_METHOD = "shot-guide";
/** What a worker says in `can` when its code knows this job. An older worker is not handed one. */
export const SHOT_GUIDE_CAN = "shot_guide";
/**
 * What a worker says in `can` when its code reads a guide's set.leave_out. A guide that carries the field, and a
 * mask-in through such a guide, is handed only to a worker that says it: an older worker's check refuses the field.
 */
export const SHOT_GUIDE_LEAVE_OUT_CAN = "shot_guide_leave_out";
/**
 * What a worker says in `can` when its code reads a guide's props (plain solids, still or keyed along a path). A
 * guide that carries the field, and a mask-in through such a guide, is handed only to a worker that says it: an
 * older worker's check refuses the field.
 */
export const SHOT_GUIDE_PROPS_CAN = "shot_guide_props";
/** How many drawn objects a render may say its leave_out removed: far above any plan (set_geometry.py MAX_INSTANCES). */
const LEFT_OUT_OBJECTS_MAX = 10_000_000;
export const GUIDE_REPORT_MAX_CHARS = 700_000;
export const GUIDE_CLIP_MAX_BYTES = 512 * 1024 * 1024;
export const GUIDE_STILL_MAX_BYTES = 64 * 1024 * 1024;
export const GUIDE_REPORT_FILE_MAX_BYTES = 2 * 1024 * 1024;
/** How far the rendered camera may stand from a key at that key's frame, in metres; how far its lens may be, in mm. */
export const KEY_AT_TOLERANCE = 0.002;
export const KEY_FOCAL_TOLERANCE = 0.02;
/** How far its aim may be from the key's, in degrees, before any shake the guide asks for. */
export const KEY_AIM_TOLERANCE = 0.1;
/** A shake turns pan and tilt by up to its amplitude each: together at most this many times it. */
const SHAKE_REACH = Math.SQRT2;
/** Past this many degrees between the worker's angle to a card and the one worked out here, the frame is counted as differing. */
export const CARD_ANGLE_TOLERANCE = 0.5;
/** The asset types a take card's take and matte may be: the project's video assets, as a front-view relief's takes are. */
export const GUIDE_TAKE_TYPES: readonly string[] = SUBJECT_3D_TAKE_TYPES;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;

type Fail = { ok: false; error: string };
type Rec = Record<string, unknown>;

const lower = (v: string) => v.toLowerCase();
const recordOf = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const whole = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const plain = (v: unknown, max: number): string => String(v ?? "").replace(/\p{Cc}+/gu, " ").trim().slice(0, max);
const no = (error: string): Fail => ({ ok: false, error });

export function isShotGuide(row: { job_kind?: unknown; settings?: unknown } | null | undefined): boolean {
  if (!row || row.job_kind !== "blender") return false;
  return (recordOf(row.settings) ?? {}).method_id === SHOT_GUIDE_METHOD;
}

export type ShotGuideJob = { guideId: string; specRevision: number };

/** The guide and the spec revision a job names, read from the row and from nowhere else. */
export function shotGuideJob(settings: unknown): ({ ok: true } & ShotGuideJob) | Fail {
  const rec = recordOf(settings) ?? {};
  if (typeof rec.guide_id !== "string" || !UUID.test(rec.guide_id)) return no("the job names no shot guide");
  if (!whole(rec.spec_revision, 1, 2_000_000_000)) return no("the job names no spec revision");
  return { ok: true, guideId: rec.guide_id, specRevision: rec.spec_revision };
}

export type ShotGuideRow = {
  id?: unknown;
  name?: unknown;
  status?: unknown;
  spec?: unknown;
  spec_revision?: unknown;
  last_job_id?: unknown;
  rendered_revision?: unknown;
  clip_path?: unknown;
  shot_id?: unknown;
  set_id?: unknown;
};

/**
 * Whether this job is the one that renders this guide, at the spec the guide holds now. A shot_guides row is
 * written only by the SQL doors, which put the job's id on it; a job row can be made by a client. So the job runs
 * only when the guide it names names it back. A spec saved again since the job was queued is a different guide:
 * the job stops and says so. A spec that does not pass its check is not handed to a worker. The shot and the set
 * are the row's own columns, which the SQL door checked are this user's in this project, and the spec has to name
 * the same two.
 */
export function guideMatchesJob(guide: ShotGuideRow | null | undefined, jobId: string, named: ShotGuideJob): { ok: true; name: string; spec: Rec; shotId: string; setId: string } | Fail {
  if (!guide || typeof guide.id !== "string") return no("the shot guide this job renders was not found: it may have been deleted");
  if (typeof guide.last_job_id !== "string" || lower(guide.last_job_id) !== lower(jobId)) return no("this job is not the one that renders its shot guide");
  if (guide.spec_revision !== named.specRevision) {
    return no(`the guide was saved again after this render was queued (the job is for revision ${named.specRevision}, the guide is at revision ${String(guide.spec_revision)}). Queue the guide again.`);
  }
  if (guide.status === "complete") return no("this guide is already rendered at this revision; queue it to render it again");
  if (guide.status === "failed") return no("this render has already been marked failed; queue the guide again");
  const spec = recordOf(guide.spec);
  if (!spec) return no("the guide has no spec");
  const checked = validateGuide(spec);
  if (!checked.ok) return no(`the guide does not pass its check: ${checked.errors.slice(0, 3).join("; ")}. Change the guide, save it and queue it again.`);
  if (typeof guide.shot_id !== "string" || !UUID.test(guide.shot_id) || typeof guide.set_id !== "string" || !UUID.test(guide.set_id)) return no("the guide's row names no shot or no built set");
  if (lower(spec.shot_id as string) !== lower(guide.shot_id)) return no("the guide's spec is for a different shot from the one its row was saved for. Save the guide again.");
  if (lower((spec.set as Rec).id as string) !== lower(guide.set_id)) return no("the guide's spec names a different built set from the one its row was saved for. Save the guide again.");
  return { ok: true, name: typeof guide.name === "string" ? guide.name : "", spec, shotId: guide.shot_id, setId: guide.set_id };
}

/** `complete` sent twice: the guide is already filled in by this very job, at this revision. */
export function guideAlreadyFiled(guide: ShotGuideRow | null | undefined, jobId: string, named: ShotGuideJob): boolean {
  return (
    !!guide &&
    typeof guide.last_job_id === "string" &&
    lower(guide.last_job_id) === lower(jobId) &&
    guide.status === "complete" &&
    guide.rendered_revision === named.specRevision &&
    typeof guide.clip_path === "string" &&
    guide.clip_path.length > 0
  );
}

/**
 * The plan a guide is rendered from: the set's own row, read by the caller with the job's own user and project
 * (so another user's set, or another project's, is simply not found). The plan has to be at the revision the
 * guide was written for: a camera keyed through one plan is not rendered through another. The set does not have
 * to be built: a guide draws the set from the plan and never opens the set's scene file.
 */
export function setForGuide(set: { id?: unknown; name?: unknown; plan?: unknown; plan_revision?: unknown } | null | undefined, spec: Rec): { ok: true; name: string; plan: Rec; planRevision: number } | Fail {
  const wanted = (recordOf(spec.set) ?? {}).plan_revision;
  if (!set || typeof set.id !== "string") return no("the built set this guide names was not found in this project: it may have been deleted");
  if (!whole(set.plan_revision, 1, 2_000_000_000) || set.plan_revision !== wanted) {
    return no(`this guide was written for revision ${String(wanted)} of the set's plan, and the plan is now at revision ${String(set.plan_revision)}. Check the guide against the plan as it is now, save it for that revision, then queue it again.`);
  }
  const plan = recordOf(set.plan);
  if (!plan) return no("the built set has no plan");
  const checked = validatePlan(plan);
  if (!checked.ok) return no(`the set's plan does not pass its check: ${checked.errors.slice(0, 3).join("; ")}. Change the plan on Setup and save it, then save the guide for the new plan.`);
  return { ok: true, name: typeof set.name === "string" ? set.name : "", plan, planRevision: set.plan_revision };
}

/**
 * What a guide leaves out of its set, held to the plan it is rendered from (setForGuide's plan): every name in
 * spec.set.leave_out has to be the name of a top-level object of that plan, and something has to be left to draw.
 * A name the plan does not have stops the job, and the sentence lists it. A guide that names nothing passes with no
 * names. Only a guide's own render asks this: a mask-in draws no set and does not.
 */
export function guideLeavesOut(plan: Rec, spec: Rec): { ok: true; names: string[] } | Fail {
  const held = leaveOutFromPlan(spec, plan) as { ok: boolean; names?: string[]; error?: string };
  return held.ok ? { ok: true, names: held.names ?? [] } : no(held.error ?? "the guide's leave_out does not fit the set's plan");
}

/**
 * Whether a guide's spec carries the set.leave_out field at all, an empty list included. A worker older than the
 * field refuses a spec that carries it (an unknown field of `set`), whatever the list holds: so a guide that carries
 * it, and a mask-in through such a guide, is handed only to a worker that says SHOT_GUIDE_LEAVE_OUT_CAN.
 */
export function guideCarriesLeaveOut(spec: Rec): boolean {
  const set = recordOf(spec.set);
  return set !== null && set.leave_out !== undefined;
}

/**
 * Whether a guide's spec carries the props field at all, an empty list included. A worker older than the field
 * refuses a spec that carries it (an unknown field of the guide): so a guide that carries it, and a mask-in through
 * such a guide, is handed only to a worker that says SHOT_GUIDE_PROPS_CAN.
 */
export function guideCarriesProps(spec: Rec): boolean {
  return recordOf(spec) !== null && spec.props !== undefined;
}

// the role is the card's own, not the take sync's "take" | "song": intersected, the two leave no "matte"
export type GuideTakeFile = Omit<SyncInput, "role"> & { role: "take" | "matte" };
export type GuideTake = { card: string; take: GuideTakeFile; matte: GuideTakeFile };

/** The asset ids a guide's take cards name, each once, lower case: what the claim reads from project_assets. */
export function guideTakeAssetIds(spec: Rec): string[] {
  const ids = new Set<string>();
  for (const person of takeCardsOf(spec) as Rec[]) {
    ids.add(lower(person.take_asset_id as string));
    ids.add(lower(person.matte_asset_id as string));
  }
  return [...ids];
}

/**
 * The take and the matte of every take card of a checked guide, located in Storage. `rows` are the project_assets
 * rows the caller read for guideTakeAssetIds, with the job's own user and project as filters; each is checked
 * again here the way every worker job's take is (syncInputOf: the row's user and project, a path inside
 * <user>/<project>/, never audio, a bucket a worker is handed) and has to be one of the project's video assets.
 * One that is missing, another account's, another project's or not a video stops the job, and the card and the
 * asset are named. Nothing is signed here. Returns the cards in the guide's order.
 */
export function guideTakeInputs(
  spec: Rec,
  rows: SyncInputRow[] | null | undefined,
  owner: { userId: string; projectId: string },
  bucketOf: (row: { asset_type: string | null; metadata_json: unknown }) => string,
  allowedBuckets: readonly string[],
): { ok: true; takes: GuideTake[] } | Fail {
  const rowOf = (id: string) => (rows ?? []).find((r) => typeof r?.id === "string" && lower(r.id) === lower(id)) ?? null;
  const takes: GuideTake[] = [];
  for (const person of takeCardsOf(spec) as Rec[]) {
    const files: Partial<Record<"take" | "matte", GuideTakeFile>> = {};
    for (const role of ["take", "matte"] as const) {
      const id = person[`${role}_asset_id`] as string;
      const row = rowOf(id);
      const found = syncInputOf("take", row, owner, bucketOf, allowedBuckets);
      const what = `${String(person.name)}: its ${role} (asset ${id})`;
      // syncInputOf speaks of "the take asset": here the sentence names the card and which of its two files
      if (!found.ok) return no(`${what} cannot be used: ${found.error.replace(/^the take (asset|file)/, "the $1")}. A take card's take and its matte are each a video asset of this project.`);
      if (!GUIDE_TAKE_TYPES.includes(String(row?.asset_type ?? ""))) return no(`${what} is not a video asset. A take card's take and its matte are each a video asset of this project.`);
      files[role] = { ...found.input, role };
    }
    takes.push({ card: person.name as string, take: files.take as GuideTakeFile, matte: files.matte as GuideTakeFile });
  }
  return { ok: true, takes };
}

export type ShotGuidePaths = { folder: string; clip: string; report: string; stills: { label: string; frame: number; path: string }[] };

/** Where one render's files live in the output bucket. One folder per job, so a later render never writes over a file an asset row points at. */
export function shotGuidePaths(userId: string, projectId: string, guideId: string, jobId: string, frames: number): ShotGuidePaths {
  const folder = `${userId}/${projectId}/guides/${guideId}/${jobId}`;
  return {
    folder,
    clip: `${folder}/guide.mp4`,
    report: `${folder}/report.json`,
    stills: (guideStills(frames) as { label: string; frame: number; file: string }[]).map((s) => ({ label: s.label, frame: s.frame, path: `${folder}/${s.file}` })),
  };
}

export type FileRecord = { sha256: string; bytes: number };
export type ShotGuideResult = {
  report: Rec;
  frames: number;
  width: number;
  height: number;
  warnings: string[];
  headline: string;
  voidPixels: number;
  files: { clip: FileRecord; report: FileRecord; stills: (FileRecord & { label: string; frame: number })[] };
};

/** Only what JSON can hold: no function, no symbol, no number that is not a number, no object with a class. */
function isJsonValue(v: unknown, depth = 0): boolean {
  if (v === null || typeof v === "string" || typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v !== "object" || depth > 16) return false;
  if (Array.isArray(v)) return v.every((item) => isJsonValue(item, depth + 1));
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return false;
  return Object.values(v as Rec).every((item) => isJsonValue(item, depth + 1));
}

function fileOf(raw: unknown, what: string, maxBytes: number): ({ ok: true } & FileRecord) | Fail {
  const rec = recordOf(raw);
  if (!rec) return no(`the worker sent no record of ${what}`);
  if (typeof rec.sha256 !== "string" || !SHA256.test(rec.sha256)) return no(`${what} has no sha256`);
  if (!whole(rec.bytes, 1, Number.MAX_SAFE_INTEGER)) return no(`${what} has no size`);
  if (rec.bytes > maxBytes) return no(`${what} is ${Math.round(rec.bytes / 1048576)} MB; it may be ${Math.round(maxBytes / 1048576)} MB`);
  return { ok: true, sha256: rec.sha256, bytes: rec.bytes };
}

const triple = (v: unknown): [number, number, number] | null => (Array.isArray(v) && v.length === 3 && v.every(finite) ? [v[0], v[1], v[2]] : null);
const far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (v: number[]): [number, number, number] | null => {
  const n = Math.hypot(v[0], v[1], v[2]);
  return n > 1e-9 ? [v[0] / n, v[1] / n, v[2] / n] : null;
};
const degreesBetween = (a: number[], b: number[]) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;

/** The way a key looks, worked out from the spec: toward its look_at, or along its heading and tilt (0 looks toward -Y, a positive tilt looks down). */
export function keyAim(key: Rec): [number, number, number] | null {
  const at = triple(key.at);
  if (!at) return null;
  if (key.look_at !== undefined) {
    const target = triple(key.look_at);
    return target ? unit([target[0] - at[0], target[1] - at[1], target[2] - at[2]]) : null;
  }
  if (!finite(key.heading)) return null;
  const h = (key.heading * Math.PI) / 180;
  const t = ((finite(key.tilt) ? key.tilt : 0) * Math.PI) / 180;
  return [Math.sin(h) * Math.cos(t), -Math.cos(h) * Math.cos(t), -Math.sin(t)];
}

/** The slope at each key, a frame: 0 at both ends, and between them the two neighbouring slopes weighed by the other side's length (guide_geometry.py _slopes). */
function slopesOf(frames: number[], values: number[][]): number[][] {
  const width = values[0].length;
  const out: number[][] = [new Array(width).fill(0)];
  for (let i = 1; i < frames.length - 1; i++) {
    const before = frames[i] - frames[i - 1];
    const after = frames[i + 1] - frames[i];
    out.push(values[i].map((_v, k) => (((values[i][k] - values[i - 1][k]) / before) * after + ((values[i + 1][k] - values[i][k]) / after) * before) / (before + after)));
  }
  out.push(new Array(width).fill(0));
  return out;
}

/** The value at `frame` of a list of keys: held before the first and after the last, a straight line or a curve between (guide_geometry.py along). */
function alongKeys(frames: number[], values: number[][], frame: number, smooth: boolean): number[] {
  if (frame <= frames[0]) return [...values[0]];
  if (frame >= frames[frames.length - 1]) return [...values[values.length - 1]];
  let i = 0;
  for (let k = 0; k < frames.length; k++) if (frames[k] <= frame) i = k;
  if (frames[i] === frame) return [...values[i]];
  const span = frames[i + 1] - frames[i];
  const t = (frame - frames[i]) / span;
  const a = values[i];
  const b = values[i + 1];
  if (!smooth) return a.map((v, k) => v + (b[k] - v) * t);
  const slopes = slopesOf(frames, values);
  const h00 = 2 * t ** 3 - 3 * t ** 2 + 1;
  const h10 = t ** 3 - 2 * t ** 2 + t;
  const h01 = -2 * t ** 3 + 3 * t ** 2;
  const h11 = t ** 3 - t ** 2;
  return a.map((v, k) => h00 * v + h10 * span * slopes[i][k] + h01 * b[k] + h11 * span * slopes[i + 1][k]);
}

export type GuideCameraRow = { at: number[]; aim: number[] | null; focal: number };

/**
 * Where a checked guide's keys put the camera on every frame, frame 1 first: its place, the way it looks before
 * any shake, and its lens. The same rule the worker's script follows (guide_geometry.py camera_track): held before
 * the first key and after the last, and between two keys a straight line or, for "smooth", a curve with no corner
 * at a key. `aim` is null on a frame where the camera stands on the very point it looks at.
 */
export function guideCameraTrack(spec: Rec): GuideCameraRow[] {
  const camera = spec.camera as Rec;
  const keys = camera.keys as Rec[];
  const smooth = camera.interpolation === "smooth";
  const at = keys.map((k) => k.frame as number);
  const places = keys.map((k) => k.at as number[]);
  const focals = keys.map((k) => [k.focal as number]);
  const looks = keys.every((k) => k.look_at !== undefined);
  const targets = looks ? keys.map((k) => k.look_at as number[]) : [];
  const turns = looks ? [] : keys.map((k) => [k.heading as number, finite(k.tilt) ? k.tilt : 0]);
  const out: GuideCameraRow[] = [];
  for (let frame = 1; frame <= (spec.frames as number); frame++) {
    const place = alongKeys(at, places, frame, smooth);
    let aim: number[] | null;
    if (looks) {
      const target = alongKeys(at, targets, frame, smooth);
      const toward = [target[0] - place[0], target[1] - place[1], target[2] - place[2]];
      aim = Math.hypot(toward[0], toward[1], toward[2]) >= 1e-6 ? unit(toward) : null;
    } else {
      const [heading, tilt] = alongKeys(at, turns, frame, smooth);
      aim = keyAim({ at: place, heading, tilt: Math.max(-90, Math.min(90, tilt)) });
    }
    out.push({ at: place, aim, focal: alongKeys(at, focals, frame, smooth)[0] });
  }
  return out;
}

/**
 * The angle a camera sees a guide's take card from, in degrees: between the way the card faces and the line from
 * its middle to the camera. 0 is square-on, 90 edge-on, and past 90 the camera is behind it. Worked out from the
 * guide's own card (its place, heading, height and anchor) and the take frame's shape (guide_geometry.py
 * card_corners and card_angle).
 */
export function cardAngle(cameraAt: number[], person: Rec, aspect: number): number {
  const h = ((finite(person.heading) ? person.heading : 0) * Math.PI) / 180;
  const normal = [Math.sin(h), -Math.cos(h), 0];
  const across = [Math.cos(h), Math.sin(h), 0];
  const place = person.at as number[];
  const anchor = Array.isArray(person.anchor) ? (person.anchor as number[]) : [0.5, 1];
  const tall = person.height as number;
  const side = (0.5 - anchor[0]) * tall * aspect;
  const centre = [place[0] + across[0] * side, place[1] + across[1] * side, place[2] + (anchor[1] - 0.5) * tall];
  const toward = unit([cameraAt[0] - centre[0], cameraAt[1] - centre[1], cameraAt[2] - centre[2]]);
  return toward ? degreesBetween(toward, normal) : 0;
}

/** Frame numbers as the stretches they make: [3, 4, 5, 9] is [[3, 5], [9, 9]]. */
export function rangesOf(frames: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const f of frames) {
    const last = out[out.length - 1];
    if (last && f === last[1] + 1) last[1] = f;
    else out.push([f, f]);
  }
  return out;
}

export type HeldCamera = { ats: number[][]; aims: number[][]; focals: number[]; keyRows: Rec[]; shake: Rec | null };

/**
 * A report's camera, held to a checked guide's keys: a row for every frame, standing where the keys and their
 * interpolation put it on that frame (guideCameraTrack), with that lens, looking that way (within the shake the
 * guide asks for). Used for a guide's own render and for anything rendered through a guide's camera (a mask-in,
 * maskInJob.ts). Returns the rows as numbers, or the sentence that says which frame is not this guide's.
 */
export function heldCamera(report: Rec, spec: Rec): ({ ok: true } & HeldCamera) | Fail {
  const frames = spec.frames as number;
  const camera = recordOf(report.camera);
  const ats = Array.isArray(camera?.at) ? camera.at.map(triple) : [];
  const aims = Array.isArray(camera?.aim) ? camera.aim.map(triple) : [];
  const focals = Array.isArray(camera?.focal) ? camera.focal : [];
  if (ats.length !== frames || aims.length !== frames || focals.length !== frames) return no(`the report does not give the camera on every one of the guide's ${frames} frames`);
  if (ats.some((v) => !v) || aims.some((v) => !v) || !focals.every(finite)) return no("the report's camera holds a row that is not numbers");
  const specCamera = spec.camera as Rec;
  const shake = recordOf(specCamera.shake);
  const reach = KEY_AIM_TOLERANCE + (shake && finite(shake.amplitude) ? shake.amplitude * SHAKE_REACH : 0);
  const keys = specCamera.keys as Rec[];
  const keyRows: Rec[] = [];
  for (const key of keys) {
    const n = key.frame as number;
    const at = ats[n - 1] as number[];
    const aim = unit(aims[n - 1] as number[]);
    const focal = focals[n - 1] as number;
    const wantedAim = keyAim(key);
    const moved = far(at, key.at as number[]);
    if (moved > KEY_AT_TOLERANCE) return no(`the rendered camera is ${moved.toFixed(4)} m from the guide's key at frame ${n}: this is not a render of this guide`);
    if (Math.abs(focal - (key.focal as number)) > KEY_FOCAL_TOLERANCE) return no(`the rendered camera's lens at frame ${n} is ${focal} mm; the guide's key says ${String(key.focal)}`);
    if (!aim || !wantedAim) return no(`the rendered camera at frame ${n} looks nowhere`);
    const turned = degreesBetween(aim, wantedAim);
    if (turned > reach) return no(`the rendered camera at frame ${n} looks ${turned.toFixed(3)} degrees away from where the guide's key looks: this is not a render of this guide`);
    keyRows.push({ frame: n, at, aim, focal, at_error: moved, aim_error: turned, focal_error: Math.abs(focal - (key.focal as number)) });
  }
  // and between the keys: every frame, against where the keys and their interpolation put the camera
  const wantedTrack = guideCameraTrack(spec);
  for (let n = 1; n <= frames; n++) {
    const want = wantedTrack[n - 1];
    const moved = far(ats[n - 1] as number[], want.at);
    if (moved > KEY_AT_TOLERANCE) return no(`the rendered camera is ${moved.toFixed(4)} m from where the guide's keys put it on frame ${n}: this is not a render of this guide`);
    if (Math.abs((focals[n - 1] as number) - want.focal) > KEY_FOCAL_TOLERANCE) return no(`the rendered camera's lens on frame ${n} is ${String(focals[n - 1])} mm; the guide's keys put it at ${want.focal.toFixed(3)}`);
    const aim = unit(aims[n - 1] as number[]);
    if (!aim) return no(`the rendered camera on frame ${n} looks nowhere`);
    if (want.aim) {
      const turned = degreesBetween(aim, want.aim);
      if (turned > reach) return no(`the rendered camera on frame ${n} looks ${turned.toFixed(3)} degrees away from where the guide's keys point it: this is not a render of this guide`);
    }
  }
  return { ok: true, ats: ats as number[][], aims: aims as number[][], focals: focals as number[], keyRows, shake };
}

/**
 * The worker's result, checked against the guide's own spec. Anything it does not check is not kept.
 *
 * The report has to be of this guide: its frame count and size; a camera row for every frame, standing where the
 * guide's keys and their interpolation put it on that frame (guideCameraTrack), with that lens, looking that way
 * (within the shake the guide asks for); every person the guide names, by name and kind and in the guide's order,
 * where the guide puts them; for a card, the take frame the spec gives for every guide frame and the two files the
 * worker decoded, which have to be the two assets the guide names. The angle a card is seen from is worked out
 * here and kept; the worker's own is only compared with it. The lists of frames that warn (void, the camera
 * inside an object, a card seen from the side, a small face) are worked out here from the report's numbers. The
 * report that is kept is built here from checked values: none of the worker's sentences is in it.
 *
 * A face's width is any number that is not negative: a camera a hair in front of a card measures a face a million
 * pixels wide, and a number that only ever warns must not lose a render.
 */
export function acceptShotGuide(raw: unknown, spec: Rec): { ok: true; value: ShotGuideResult } | Fail {
  const rec = recordOf(raw);
  if (!rec) return no("the worker sent no guide");
  const report = recordOf(rec.report);
  if (!report) return no("the render has no report");
  if (!isJsonValue(report)) return no("the report holds something that is not plain data");
  const reportText = JSON.stringify(report);
  if (reportText.length > GUIDE_REPORT_MAX_CHARS) return no(`the report is ${reportText.length} characters; it may be ${GUIDE_REPORT_MAX_CHARS}`);
  if (report.rendered !== true) return no("the guide was not rendered");
  const frames = spec.frames as number;
  const [width, height] = guideSize(spec) as [number, number];
  if (report.frames !== frames) return no(`the report counts ${String(report.frames)} frames; the guide asks for ${frames}`);
  if (report.width !== width || report.height !== height) return no(`the report is of a ${String(report.width)} by ${String(report.height)} frame; the guide asks for ${width} by ${height}`);
  const pixels = width * height;

  // ---- the camera, held to the keys
  const held = heldCamera(report, spec);
  if (!held.ok) return held;
  const { ats, aims, focals, keyRows, shake } = held;
  const specCamera = spec.camera as Rec;

  // ---- the people, held to the spec
  const wantedPeople = (Array.isArray(spec.people) ? spec.people : []) as Rec[];
  const decoded = Array.isArray(rec.takes) ? rec.takes.map(recordOf) : [];
  const gotPeople = Array.isArray(report.people) ? report.people.map(recordOf) : [];
  if (gotPeople.length !== wantedPeople.length) return no(`the report has ${gotPeople.length} people; the guide names ${wantedPeople.length}`);
  const people: Rec[] = [];
  for (let i = 0; i < wantedPeople.length; i++) {
    const want = wantedPeople[i];
    const got = gotPeople[i];
    const name = want.name as string;
    if (!got || got.name !== name || got.kind !== want.kind) return no(`the report's person ${i + 1} is not the guide's ${name} (${String(want.kind)})`);
    const path = Array.isArray(want.path) ? (want.path as Rec[]) : null;
    const first = (path ? path[0].at : want.at) as number[];
    const at = triple(got.at);
    if (!at || far(at, first) > KEY_AT_TOLERANCE) return no(`${name} is not where the guide puts them on frame 1`);
    const row: Rec = { name, kind: want.kind, at, heading: finite(got.heading) ? got.heading : null, moves: !!path };
    if (want.kind === "stand_in") {
      const box = recordOf(got.box);
      const lo = triple(box?.min);
      const hi = triple(box?.max);
      if (!lo || !hi) return no(`${name}: the report does not give the figure's size`);
      Object.assign(row, { pose: want.pose ?? "standing", height: finite(want.height) ? want.height : 1.7, box: { min: lo, max: hi }, limbs: "fixed: the figure does not animate" });
      if (path) {
        const track = Array.isArray(got.track) ? got.track : [];
        if (track.length !== frames || !track.every((p) => Array.isArray(p) && p.length === 4 && p.every(finite))) return no(`${name}: the report does not give their place on every frame`);
        for (const key of path) {
          const here = track[(key.frame as number) - 1] as number[];
          if (far(here, key.at as number[]) > KEY_AT_TOLERANCE) return no(`${name} is not on the guide's path key at frame ${String(key.frame)}`);
        }
        row.track = track;
      }
    } else {
      const take = recordOf(got.take);
      const shown = Array.isArray(take?.frames) ? take.frames : [];
      const wantedTake = takeFramesOf(want, frames) as number[];
      if (shown.length !== frames || shown.some((v, n) => v !== wantedTake[n])) return no(`${name}: the report does not show the take frame the guide gives for every guide frame (frame 1 is take frame ${String(want.start_frame)})`);
      const angle = recordOf(got.angle);
      const said = Array.isArray(angle?.degrees) ? angle.degrees : [];
      if (said.length !== frames || !said.every((v) => finite(v) && v >= 0 && v <= 180)) return no(`${name}: the report does not give the angle the camera saw the card from on every frame`);
      const face = recordOf(got.face);
      const px = Array.isArray(face?.px) ? face.px : [];
      // any width that is not negative: a camera a hair in front of the card measures a very wide face, and that only ever warns
      if (px.length !== frames || !px.every((v) => v === null || (finite(v) && v >= 0))) return no(`${name}: the report does not give the face's width on every frame`);
      const card = recordOf(got.card);
      if (!card || !finite(card.width) || !finite(card.height) || card.width <= 0 || Math.abs(card.height - (want.height as number)) > 1e-3) return no(`${name}: the card is not the height the guide gives`);
      const picture = recordOf(take?.picture);
      if (!picture || !whole(picture.width, 2, 16384) || !whole(picture.height, 2, 16384)) return no(`${name}: the report does not give the take frames' size`);
      // the two files the worker decoded: the two assets the guide names, and nothing about where they were
      const source = decoded.find((t) => t?.name === name);
      const fileSaid = (raw: unknown, id: string) => {
        const f = recordOf(raw);
        return f && typeof f.asset_id === "string" && lower(f.asset_id) === lower(id) && typeof f.sha256 === "string" && SHA256.test(f.sha256) ? { asset_id: lower(id), sha256: f.sha256, verified: f.verified === true } : null;
      };
      const takeSaid = fileSaid(source?.take, want.take_asset_id as string);
      const matteSaid = fileSaid(source?.matte, want.matte_asset_id as string);
      if (!source || !takeSaid || !matteSaid || !whole(source.frames, 1, 10_000_000)) return no(`${name}: the worker did not say it decoded the take and the matte the guide names`);
      if ((wantedTake[wantedTake.length - 1] as number) > (source.frames as number)) return no(`${name}: the guide shows take frame ${wantedTake[wantedTake.length - 1]} and the worker counted ${String(source.frames)} frames in the take`);
      // the angle is worked out here, from the camera row that was just held to the guide and the guide's own card
      const aspect = picture.width / picture.height;
      const degrees = (ats as number[][]).map((at) => cardAngle(at, want, aspect));
      const differs = degrees.map((a, n) => (Math.abs(a - (said[n] as number)) > CARD_ANGLE_TOLERANCE ? n + 1 : 0)).filter((n) => n > 0);
      const mostApart = degrees.reduce((most, a, n) => Math.max(most, Math.abs(a - (said[n] as number))), 0);
      const numbered = (degrees as number[]).map((a, n) => ({ a, n: n + 1 }));
      const side = numbered.filter((v) => v.a > GUIDE_LIMITS.cardWarnDegrees && v.a <= 90).map((v) => v.n);
      const behind = numbered.filter((v) => v.a > 90).map((v) => v.n);
      const measured = (px as (number | null)[]).filter((v): v is number => v !== null);
      const under = (px as (number | null)[]).map((v, n) => (v !== null && v < GUIDE_LIMITS.faceMinPx ? n + 1 : 0)).filter((n) => n > 0);
      const unmeasured = (px as (number | null)[]).map((v, n) => (v === null ? n + 1 : 0)).filter((n) => n > 0);
      const held: number[] = [];
      for (let n = (want.count as number) + 1; n <= frames; n++) held.push(n);
      const corners = Array.isArray(card.corners) ? card.corners.map(triple) : [];
      const outline = recordOf(got.outline);
      Object.assign(row, {
        limit: "one flat view of the take: it reads only while the camera stays near the card's front",
        take: {
          start_frame: want.start_frame,
          count: want.count,
          frames: wantedTake,
          held_frames: rangesOf(held),
          picture: { width: picture.width, height: picture.height },
          // the take's own frame rate as the worker's probe read it: a rate that is not the guide's only ever warns
          source: { take: takeSaid, matte: matteSaid, frames: source.frames, fps: finite(source.fps) && (source.fps as number) >= 1 && (source.fps as number) <= 1000 ? source.fps : null, from: "two video assets of the project, handed to the worker by AVT when it claimed the job" },
        },
        card: { width: card.width, height: card.height, corners: corners.length === 4 && corners.every((c) => !!c) ? corners : null, lit: false },
        outline: outline && ["left", "right", "top", "bottom", "width_m", "height_m"].every((k) => finite(outline[k])) ? { left: outline.left, right: outline.right, top: outline.top, bottom: outline.bottom, width_m: outline.width_m, height_m: outline.height_m } : null,
        angle: {
          degrees,
          from: "worked out by AVT from the rendered camera and the guide's own card",
          warn_past: GUIDE_LIMITS.cardWarnDegrees,
          warn_frames: rangesOf(side),
          behind_frames: rangesOf(behind),
          most: Math.max(...(degrees as number[])),
          // where the worker's own angle was not this one: kept as a count, and said as a warning
          differs_frames: rangesOf(differs),
          differs_count: differs.length,
          differs_most: differs.length ? mostApart : 0,
        },
        face: {
          px,
          // which of the two ways the width was worked out, not the worker's own words for it
          from: want.face_width !== undefined ? "the guide's own face_width" : "the head's outline in the take's matte",
          limit: GUIDE_LIMITS.faceMinPx,
          under_frames: rangesOf(under),
          under_count: under.length,
          unmeasured_frames: rangesOf(unmeasured),
          least: measured.length ? Math.min(...measured) : null,
          most: measured.length ? Math.max(...measured) : null,
        },
      });
    }
    people.push(row);
  }

  // ---- the props, held to the spec: each where the guide puts it on frame 1, and a moving one on each of its keys
  const wantedProps = propsOf(spec) as Rec[];
  const gotProps = Array.isArray(report.props) ? report.props.map(recordOf) : [];
  if (gotProps.length !== wantedProps.length) {
    return no(
      wantedProps.length && !Array.isArray(report.props)
        ? `the report has no props and the guide names ${wantedProps.length}: this is not a render of this guide. Update the worker on the Studio (pull and restart), then queue the guide again.`
        : `the report has ${gotProps.length} props; the guide names ${wantedProps.length}`,
    );
  }
  const props: Rec[] = [];
  for (let i = 0; i < wantedProps.length; i++) {
    const want = wantedProps[i];
    const got = gotProps[i];
    const name = want.name as string;
    if (!got || got.name !== name || got.kind !== want.kind) return no(`the report's prop ${i + 1} is not the guide's ${name} (${String(want.kind)})`);
    const path = Array.isArray(want.path) ? (want.path as Rec[]) : null;
    const at = triple(got.at);
    if (!at || far(at, (path ? path[0].at : want.at) as number[]) > KEY_AT_TOLERANCE) return no(`the prop ${name} is not where the guide puts it on frame 1`);
    const rotate = triple(got.rotate);
    const row: Rec = { name, kind: want.kind, at, rotate, moves: !!path, drawn: "a plain solid in a flat colour: layout only" };
    if (path) {
      const track = Array.isArray(got.track) ? got.track : [];
      if (track.length !== frames || !track.every((p) => Array.isArray(p) && p.length === 6 && p.every(finite))) return no(`the prop ${name}: the report does not give its place and turn on every frame`);
      for (const key of path) {
        const here = track[(key.frame as number) - 1] as number[];
        if (far(here.slice(0, 3), key.at as number[]) > KEY_AT_TOLERANCE) return no(`the prop ${name} is not on the guide's path key at frame ${String(key.frame)}`);
      }
      Object.assign(row, { interpolation: want.interpolation ?? "linear", keys: path.length, track });
    }
    props.push(row);
  }

  // ---- what is counted
  const voidRec = recordOf(report.void);
  if (!voidRec || !Array.isArray(voidRec.frames) || voidRec.frames.length > frames) return no("the report does not list its void frames");
  if (voidRec.pixels !== pixels) return no(`the report does not count every pixel of its ${width} by ${height} frame`);
  const voidFrames: { frame: number; void: number; void_share: number }[] = [];
  let last = 0;
  for (const item of voidRec.frames) {
    const f = recordOf(item);
    if (!f || !whole(f.frame, last + 1, frames) || !whole(f.void, 1, pixels)) return no("a void frame is out of order, out of range or counts no void");
    last = f.frame;
    voidFrames.push({ frame: f.frame, void: f.void, void_share: f.void / pixels });
  }
  const insideRaw = Array.isArray(report.inside_frames) ? report.inside_frames : null;
  if (!insideRaw || insideRaw.length > frames) return no("the list of frames inside an object does not read");
  const insideFrames: { frame: number; object: string }[] = [];
  last = 0;
  for (const item of insideRaw) {
    const f = recordOf(item);
    if (!f || !whole(f.frame, last + 1, frames)) return no("a frame inside an object is out of order or out of range");
    last = f.frame;
    insideFrames.push({ frame: f.frame, object: plain(f.object, 60).replace(/[^A-Za-z0-9 _.-]/g, "") || "an object" });
  }
  const underRaw = Array.isArray(report.under_ground_frames) ? report.under_ground_frames : null;
  if (!underRaw) return no("the list of frames under the ground does not read");
  const underGround: [number, number][] = [];
  last = 0;
  for (const item of underRaw) {
    if (!Array.isArray(item) || item.length !== 2 || !whole(item[0], last + 1, frames) || !whole(item[1], item[0], frames)) return no("a stretch of frames under the ground is out of order or out of range");
    last = item[1];
    underGround.push([item[0], item[1]]);
  }
  const worst = voidFrames.reduce<{ frame: number; void: number; void_share: number } | null>((a, b) => (!a || b.void > a.void ? b : a), null);
  const voidPixels = voidFrames.reduce((sum, f) => sum + f.void, 0);

  // ---- the files
  const files = recordOf(rec.files);
  if (!files) return no("the worker sent no record of the files it uploaded");
  const clip = fileOf(files.clip, "the guide's clip", GUIDE_CLIP_MAX_BYTES);
  if (!clip.ok) return clip;
  const reportFile = fileOf(files.report, "the report file", GUIDE_REPORT_FILE_MAX_BYTES);
  if (!reportFile.ok) return reportFile;
  const wantedStills = guideStills(frames) as { label: string; frame: number }[];
  const gotStills = Array.isArray(files.stills) ? files.stills.map(recordOf) : [];
  if (gotStills.length !== wantedStills.length) return no("the worker did not upload the three stills");
  const stills: (FileRecord & { label: string; frame: number })[] = [];
  for (let i = 0; i < wantedStills.length; i++) {
    if (gotStills[i]?.label !== wantedStills[i].label) return no(`the ${wantedStills[i].label} still is missing or out of order`);
    const file = fileOf(gotStills[i], `the ${wantedStills[i].label} still`, GUIDE_STILL_MAX_BYTES);
    if (!file.ok) return file;
    stills.push({ label: wantedStills[i].label, frame: wantedStills[i].frame, sha256: file.sha256, bytes: file.bytes });
  }

  const set = recordOf(report.set);
  // ---- what the guide leaves out of its set: the names are the spec's own, and the report has to say the same
  const leftAsked = leaveOutOf(spec) as string[];
  const leftSaid = recordOf(set?.left_out);
  const leftNames = Array.isArray(leftSaid?.names) ? leftSaid.names : [];
  if (leftNames.length !== leftAsked.length || leftNames.some((name, i) => name !== leftAsked[i])) {
    return no(
      leftAsked.length
        ? `the report does not say the render left out what the guide names (${leftAsked.map((name) => JSON.stringify(name)).join(", ")}): this is not a render of this guide. Update the worker on the Studio (pull and restart), then queue the guide again.`
        : "the report says objects were left out of the set and the guide leaves none out: this is not a render of this guide",
    );
  }
  if (leftAsked.length > 0 && !whole(leftSaid?.objects, 0, LEFT_OUT_OBJECTS_MAX)) return no("the report does not count the drawn objects the guide's leave_out removed");
  const leftOut = leftAsked.length > 0 ? { names: leftAsked, objects: leftSaid?.objects as number, words: leftOutWords(leftAsked, leftSaid?.objects) as string } : null;
  const timings = recordOf(report.timings);
  const names = (v: unknown) => (Array.isArray(v) ? v : []).slice(0, 80).map((n) => plain(n, 40).replace(/[^A-Za-z0-9_.-]/g, "")).filter(Boolean);
  const kept: Rec = {
    version: 1,
    rendered: true,
    frames,
    fps: GUIDE_FPS,
    size: `${width}x${height}`,
    width,
    height,
    samples: whole(report.samples, 1, 64) ? report.samples : null,
    engine: plain(report.engine, 40).replace(/[^A-Za-z0-9_]/g, ""),
    blender: plain(report.blender, 40).replace(/[^A-Za-z0-9_. -]/g, ""),
    set: {
      id: (spec.set as Rec).id,
      plan_revision: (spec.set as Rec).plan_revision,
      objects: whole(set?.objects, 0, 10_000_000) ? set.objects : null,
      drawn: "from the plan, every pbr material as its flat colour: a guide reads no texture file",
      textures_left_out: names(set?.textures_left_out),
      // only when the guide left objects out: a guide that leaves nothing out keeps the report it always kept
      ...(leftOut ? { left_out: leftOut } : {}),
    },
    camera: {
      interpolation: specCamera.interpolation ?? "linear",
      sensor: GUIDE_LIMITS.sensor,
      shake: shake ? { amplitude: shake.amplitude, seed: shake.seed ?? 0 } : null,
      keys: keyRows,
      at: ats,
      aim: aims,
      focal: focals,
    },
    people,
    // only when the guide has props: a guide with none keeps the report it always kept
    ...(props.length ? { props } : {}),
    void: { counted: "the set alone, the people out of the frame, as a set build counts it", pixels, frames: voidFrames, void_pixels: voidPixels, worst },
    inside_frames: insideFrames,
    under_ground_frames: underGround,
    stills: wantedStills.map((s) => ({ label: s.label, frame: s.frame })),
    timings: timings ? Object.fromEntries(["build", "render", "a_frame", "seconds"].filter((k) => finite(timings[k]) && (timings[k] as number) >= 0).map((k) => [k, timings[k]])) : {},
  };
  const verdict = guideVerdict(kept) as { tone: string; headline: string; lines: string[] };
  kept.warnings = verdict.lines;
  return { ok: true, value: { report: kept, frames, width, height, warnings: verdict.lines, headline: verdict.headline, voidPixels, files: { clip: { sha256: clip.sha256, bytes: clip.bytes }, report: { sha256: reportFile.sha256, bytes: reportFile.bytes }, stills } } };
}

/** One line for the job's log: what was rendered and what there is to know about it. */
export function shotGuideSummary(name: string, result: ShotGuideResult): string {
  const who = plain(name, 80) || "the guide";
  const left = recordOf(recordOf(result.report.set)?.left_out);
  const leftWords = left && typeof left.words === "string" ? ` ${plain(left.words, 400)}` : "";
  return `Shot guide ${who}: ${result.frames} frames at ${result.width} by ${result.height}. ${result.warnings.length ? result.warnings.slice(0, 4).join(" ") : "Nothing to warn about."}${leftWords}`.slice(0, 1500);
}

/** The note on a guide's asset rows: what it is, and what it is not. */
export function shotGuideNote(name: string, what: string, result: { frames: number; width: number; height: number }): string {
  return `Shot guide ${what}: ${plain(name, 80) || "a guide"}, ${result.frames} frames at ${result.width} by ${result.height} ($0, rendered on the Studio from the built set's plan; a guide for a later generation, not the final picture, not selected, not judged)`;
}
