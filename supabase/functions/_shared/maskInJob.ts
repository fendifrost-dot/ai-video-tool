// Masking him in as a worker job (method "mask-in", SQL queue_mask_in).
//
// A mask-in lays the performer's real take over a plate through a saved shot guide's camera (mask_ins, SQL
// 20261211000000). The guide gives the camera move and where his take card stands; the plate is a video asset of
// the project, made elsewhere from the same move without him. No model touches him and nothing of him is
// generated: his take is sized and positioned to follow the camera, which resamples it once. It is his take
// on ONE FLAT CARD: it reads only while the camera stays near the card's front, and nothing here calls it 3D.
//
// The job row carries the mask-in's id and nothing else that is trusted. The mask-in's own row (written only by
// the SQL door) names the guide, the spec revision, the plate and the options; the guide's spec is read from the
// guide's own row; the take, the matte and the plate are project_assets rows read with the job's own user and
// project. Each is checked again here before a worker is handed anything.
//
// At the end the worker's report is held to all of that (acceptMaskIn): the camera on EVERY frame where the
// guide's keys put it, the take frame on every guide frame, the three files by asset id, the plate paired to the
// guide the way plateConform pairs it (worked out here again from what the worker read of the plate, with the
// row's own frame_map), the take at 24 frames a second unless the row said to pair it by frame number, the colour
// rule for a file that names no matrix, the card pass's interpolation and filter, the finish numbers the row asked
// for, and THE PROOF: on the deep core of his matte (alpha 1, eroded past the reach of the outline finish, which is
// worked out here from the row's finish and his size on screen) the written pre-grain frames differ from the card
// pass's frames by 0 levels, on at least one pixel. The report that is kept is built here from checked values, and
// what it means (which frames warn) is worked out here (maskIn.ts maskInVerdict).
//
// What this cannot check: that the pixels are right. The proof is the worker's own measurement, on the frames it
// wrote and read back. The worker is the owner's own machine running AVT's own code; AVT holds its report to the
// spec and reads the files' sizes back. What the proof does not cover is said with it: the card pass resamples his
// take once, the outline finish changes a band inside his outline, and the grain and one encode follow.
// No network. Used by edit-render-worker-api and tested in maskInJob.test.ts.
import {
  MASK_IN_CARD,
  MASK_IN_CORE_ERODE_PX,
  MASK_IN_FPS,
  MASK_IN_TOUCHED_STILL,
  maskInCardFilter,
  maskInCardOf,
  maskInColourRule,
  maskInFinishReach,
  maskInGainOf,
  maskInGainOn,
  maskInGainWords,
  maskInHisPixels,
  maskInMatteFirmed,
  maskInMatteUsed,
  maskInMatteWords,
  maskInProofErode,
  maskInProofLine,
  maskInRanges,
  MASK_IN_SHADOW_CASTER,
  MASK_IN_SHADOW_IN,
  MASK_IN_SHADOW_LIMITS,
  maskInShadowOn,
  maskInShadowWords,
  MASK_IN_SHAPES_NOT_TRACKED,
  MASK_IN_SHAPES_RULE,
  MASK_IN_SKY,
  MASK_IN_SKY_LIMITS,
  maskInLabOf,
  maskInSkyFrames,
  maskInSkyOf,
  maskInSkyOn,
  maskInSkyWords,
  maskInShapesFit,
  maskInShapesWords,
  maskInStills,
  maskInTakeRate,
  maskInVerdict,
  plateAssetIdOk,
  plateConform,
  validateMaskInOptions,
  MASK_IN_CONTACT,
  MASK_IN_CONTACT_LIMITS,
  MASK_IN_SHADOW_BASE,
  MASK_IN_SHADOW_BASE_LIMITS,
  MASK_IN_SHADOW_BASE_RULE,
  MASK_IN_SHADOW_BASE_WIDTH,
  MASK_IN_OCCLUDER_WARNING,
  MASK_IN_FROM,
  MASK_IN_MATCH,
  MASK_IN_NOT_RELIT_LINE,
  MASK_IN_RELIGHT_LIMITS,
  maskInRelightWarnings,
  maskInRelitLine,
  maskInRelitSaturated,
  maskInContactOn,
  maskInContactWords,
  maskInShadowBaseGaps,
  maskInShadowBaseOn,
  maskInShadowBaseSaid,
  maskInShadowBaseWords,
  maskInMatchGain,
  maskInMatchSky,
  maskInMatched,
  maskInRelightLook,
  maskInSunWords,
} from "./maskIn.ts";
import { GUIDE_LIMITS, guideSize, takeFramesOf, validateGuide } from "./shotGuide.ts";
import { GUIDE_TAKE_TYPES, cardAngle, heldCamera, setForGuide } from "./shotGuideJob.ts";
import { type SyncInput, type SyncInputRow, syncInputOf } from "./takeSync.ts";

export const MASK_IN_METHOD = "mask-in";
/** What a worker says in `can` when its code knows this job. An older worker is not handed one. */
export const MASK_IN_CAN = "mask_in";
export const MASK_IN_REPORT_MAX_CHARS = 1_500_000;
export const MASK_IN_REPORT_FILE_MAX_BYTES = 3 * 1024 * 1024;
export const MASK_IN_CLIP_MAX_BYTES = 1024 * 1024 * 1024;
export const MASK_IN_STILL_MAX_BYTES = 64 * 1024 * 1024;
/** Past this share of his body under alpha 1 on a frame, the frame is listed (mask_in_comp.py NOT_SOLID_WARN). */
export const NOT_SOLID_WARN = 0.02;
/** Past this share of his soft edge near black beside a lit body, the report warns (mask_in_comp.py CUT_TO_BLACK_WARN). */
export const CUT_TO_BLACK_WARN = 0.25;
/** The asset types a plate may be: the project's video assets, as a take card's take is. */
export const PLATE_TYPES: readonly string[] = GUIDE_TAKE_TYPES;
export const MASK_IN_LIMIT = "one flat view of the take: it reads only while the camera stays near the card's front";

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

export function isMaskIn(row: { job_kind?: unknown; settings?: unknown } | null | undefined): boolean {
  if (!row || row.job_kind !== "blender") return false;
  return (recordOf(row.settings) ?? {}).method_id === MASK_IN_METHOD;
}

/** The mask-in a job names, read from the row and from nowhere else. */
export function maskInJob(settings: unknown): { ok: true; maskInId: string } | Fail {
  const rec = recordOf(settings) ?? {};
  if (typeof rec.mask_in_id !== "string" || !UUID.test(rec.mask_in_id)) return no("the job names no mask-in");
  return { ok: true, maskInId: rec.mask_in_id };
}

export type MaskInRow = {
  id?: unknown;
  status?: unknown;
  job_id?: unknown;
  guide_id?: unknown;
  shot_id?: unknown;
  spec_revision?: unknown;
  plate_asset_id?: unknown;
  options?: unknown;
  clip_path?: unknown;
  report?: unknown;
};

/** Where a shadow's sun is read from, said in the kept report. */
export const MASK_IN_SUN_FROM = "the guide's built set: its plan's sky.sun (elevation and azimuth), the sun the set itself is lit by";
export type MaskInSun = { elevation: number; azimuth: number };

/**
 * Whether a mask-in's finish asks for his shadow, and if it does, what the worker is handed of the guide's built
 * set: its id, name and plan revision, and the plan's own sun (sky.sun: elevation and azimuth). Nothing else of the
 * plan goes to the worker: the shadow pass does not build the set, it casts on one flat ground plane at the height of
 * his contact. `set` is the built_sets row the caller read with the job's own user and project, for the set the guide
 * names. The plan has to be at the revision the guide was written for (setForGuide), and it has to give a sun: no
 * direction is made up. With no shadow asked nothing is read and nothing is handed. Pure.
 */
export function maskInShadowSet(
  set: { id?: unknown; name?: unknown; plan?: unknown; plan_revision?: unknown } | null | undefined,
  spec: Rec,
  options: MaskInOptions,
): { ok: true; set: { id: string; name: string; planRevision: number; sun: MaskInSun } | null; sun: MaskInSun | null } | Fail {
  if (!(maskInShadowOn as (finish: Rec) => boolean)(options.finish)) return { ok: true, set: null, sun: null };
  const from = setForGuide(set, spec);
  if (!from.ok) return no(`this mask-in asks for his shadow, which is cast from the guide's set: ${from.error}`);
  const sun = recordOf(recordOf(from.plan.sky)?.sun);
  if (!sun || !finite(sun.elevation) || !finite(sun.azimuth)) return no("this mask-in asks for his shadow and the set's plan gives no sun (sky.sun with an elevation and an azimuth), so there is no direction to cast it from. Give the plan its sun, or queue the mask-in with shadow 0.");
  const theSun = { elevation: sun.elevation as number, azimuth: sun.azimuth as number };
  return { ok: true, set: { id: lower(set?.id as string), name: from.name, planRevision: from.planRevision, sun: theSun }, sun: theSun };
}

/** What the worker is handed of the guide's built set: its sun when a shadow or a relight needs it, its light record when the render asks to match. */
export type MaskInSceneSet = { id: string; name: string; planRevision: number | null; sun?: MaskInSun; light?: Rec };

/** Whether a mask-in needs the guide's built set read at all: it asks to match the scene, to relight him, or for his shadow. */
export function maskInNeedsSet(options: MaskInOptions): boolean {
  return options.match === true || !!options.relight || (maskInShadowOn as (finish: Rec) => boolean)(options.finish);
}

/**
 * A mask-in's options as they run, and what the worker is handed of the guide's built set.
 *
 * `set` is the built_sets row (id, name, plan, plan_revision, light_match) the caller read with the job's own
 * user and project for the set the guide names, or null when maskInNeedsSet said it need not be read.
 *
 * Match to the scene (options.match): every look number the render did not give is taken from the set's light
 * record (built_sets.light_match), by maskIn.ts maskInMatched from the row's options AS GIVEN. No record: refused
 * in words. The worker is handed the record and works the same numbers out with the same function; at `complete`
 * this is run again on the set as it is then, and the report is held to it.
 *
 * The sun (the plan's sky.sun) is needed when the options as they run ask for his shadow or for a relight. The
 * plan then has to be at the revision the guide was written for (setForGuide) and has to give a sun: no direction
 * is made up. Nothing else of the plan goes to the worker. Pure.
 */
export function maskInSceneSet(
  set: { id?: unknown; name?: unknown; plan?: unknown; plan_revision?: unknown; light_match?: unknown } | null | undefined,
  spec: Rec,
  bound: { options: MaskInOptions; given: unknown },
): { ok: true; options: MaskInOptions; match: Rec | null; set: MaskInSceneSet | null; sun: MaskInSun | null } | Fail {
  if (!maskInNeedsSet(bound.options)) return { ok: true, options: bound.options, match: null, set: null, sun: null };
  const wantedId = recordOf(spec.set)?.id;
  const found = !!set && typeof set.id === "string" && typeof wantedId === "string" && lower(set.id) === lower(wantedId);
  if (set && !found) return no("the built set that was read is not the one this mask-in's guide names. Queue the mask-in again.");
  if (!found && bound.options.match === true) return no("this mask-in asks to match the scene, and the built set its guide names was not found in this project: it may have been deleted. The scene's light record is kept on that set.");
  // the sun, when the plan is the one the guide was written for and gives one
  const from = setForGuide(set, spec);
  const sky = from.ok ? recordOf(recordOf(from.plan.sky)?.sun) : null;
  const sun: MaskInSun | null = sky && finite(sky.elevation) && finite(sky.azimuth) ? { elevation: sky.elevation, azimuth: sky.azimuth } : null;
  let options = bound.options;
  let match: Rec | null = null;
  let light: Rec | null = null;
  if (bound.options.match === true) {
    light = recordOf(set?.light_match);
    const worked = (maskInMatched as (raw: unknown, light: unknown, sun: unknown) => { ok: boolean; errors: string[]; options: MaskInOptions; match: Rec | null })(bound.given, light, sun ? { ...sun, from: MASK_IN_SUN_FROM } : null);
    if (!worked.ok || !worked.match) return no(worked.errors.slice(0, 3).join("; ") || "this mask-in asks to match the scene and the match could not be worked out. Queue it again.");
    options = worked.options;
    match = worked.match;
  }
  if (options.relight && whole(spec.frames, 1, 100_000) && options.relight.camera_frame > spec.frames) return no(`the relight's camera_frame is guide frame ${options.relight.camera_frame} and the guide has ${spec.frames} frames. Queue the mask-in again with a frame of the guide.`);
  const shadowOn = (maskInShadowOn as (finish: Rec) => boolean)(options.finish);
  const needsSun = shadowOn || !!options.relight;
  if (needsSun) {
    const what = shadowOn && options.relight ? "his shadow and a relight, which both read" : shadowOn ? "his shadow, which is cast from" : "a relight, which reads the sun of";
    if (!from.ok) return no(`this mask-in asks for ${what} the guide's set: ${from.error}`);
    if (!sun) {
      return no(
        shadowOn && !options.relight
          ? "this mask-in asks for his shadow and the set's plan gives no sun (sky.sun with an elevation and an azimuth), so there is no direction to cast it from. Give the plan its sun, or queue the mask-in with shadow 0."
          : `this mask-in asks for ${shadowOn ? "his shadow and a relight" : "a relight"} and the set's plan gives no sun (sky.sun with an elevation and an azimuth), so there is no direction to work from. Give the plan its sun, or queue the mask-in without the relight${shadowOn ? " and with shadow 0" : ""}.`,
      );
    }
  }
  if (!set || typeof set.id !== "string") return no("the built set this mask-in's guide names was not found in this project: it may have been deleted");
  return {
    ok: true,
    options,
    match,
    set: { id: lower(set.id), name: typeof set.name === "string" ? set.name : "", planRevision: from.ok ? from.planRevision : null, ...(sun ? { sun } : {}), ...(light ? { light } : {}) },
    sun: needsSun ? sun : null,
  };
}

/** A matte shape as the options give it, checked (maskIn.ts maskInShapesOf): frames null is the whole shot. */
export type MaskInShape = { op: "cut" | "add"; polygon: number[][]; feather: number; frames: [number, number] | null };
/** A relight as the options give it, checked (maskIn.ts maskInRelightOf): a look number is there only when it was given. */
export type MaskInRelight = { normal_asset_id: string; base_colour_asset_id: string; crop_x: number; crop_y: number; take_focal_px: number; camera_frame: number; self_shade: number; head_box?: number[] } & Record<string, unknown>;
export type MaskInOptions = { frame_map: "index" | "nearest" | null; take_frame_map?: "index"; finish: Record<string, number>; matte_shapes?: MaskInShape[]; relight?: MaskInRelight; match?: true; occluder?: MaskInOccluder; note?: string };
/** A plate object drawn in front of him (maskIn.mjs maskInOccluderOf): a grey matte of the plate, its dilate and feather. */
export type MaskInOccluder = { matte_asset_id: string; feather: number; dilate: number };
export type TakeDerived = { method: string | null; asset_id: string | null; parent: boolean };

/**
 * Whether the take on a card is itself a copy made from another asset, read off its own asset row and nowhere else:
 * the row names a parent (a version of another asset), or its metadata says what it was derived from
 * (metadata_json.derived_from, the way every AVT step that makes a clip from a clip records it). Null when the
 * row says neither. A mask-in resamples such a copy once more, and the report says so. Pure.
 */
export function takeDerivedOf(row: { parent_asset_id?: unknown; metadata_json?: unknown } | null | undefined): TakeDerived | null {
  const from = recordOf(recordOf(row?.metadata_json)?.derived_from);
  const parent = typeof row?.parent_asset_id === "string" && UUID.test(row.parent_asset_id) ? lower(row.parent_asset_id) : null;
  if (!from && !parent) return null;
  const method = from ? plain(from.method, 40).replace(/[^A-Za-z0-9 _.-]/g, "") : "";
  const id = typeof from?.asset_id === "string" && UUID.test(from.asset_id) ? lower(from.asset_id) : parent;
  return { method: method || null, asset_id: id, parent: parent !== null };
}

/** What a worker said of the take's provenance (it was told by the claim), held to plain values again. */
function derivedSaid(v: unknown): TakeDerived | null {
  const rec = recordOf(v);
  if (!rec) return null;
  const method = plain(rec.method, 40).replace(/[^A-Za-z0-9 _.-]/g, "");
  const id = typeof rec.asset_id === "string" && UUID.test(rec.asset_id) ? lower(rec.asset_id) : null;
  if (!method && !id && rec.parent !== true) return null;
  return { method: method || null, asset_id: id, parent: rec.parent === true };
}
/** `given` is the row's options exactly as the render gave them: "match to the scene" needs to know which numbers were given. */
export type MaskInBound = { guideId: string; shotId: string; specRevision: number; plateAssetId: string; options: MaskInOptions; given: unknown };

/**
 * Whether this job is the one that renders this mask-in. A mask_ins row is written only by the SQL door, which
 * puts the job's id on it; a job row can be made by a client. So the job runs only when the mask-in it names names
 * it back. What the job does is read from the mask-in's row: the guide, the spec revision it was queued at, the
 * plate and the options, which have to pass their check here again.
 */
export function maskInMatchesJob(row: MaskInRow | null | undefined, jobId: string): ({ ok: true } & MaskInBound) | Fail {
  if (!row || typeof row.id !== "string") return no("the mask-in this job renders was not found: it may have been deleted");
  if (typeof row.job_id !== "string" || lower(row.job_id) !== lower(jobId)) return no("this job is not the one that renders its mask-in");
  if (row.status === "complete") return no("this mask-in is already rendered; queue a new one to render it again");
  if (row.status === "failed") return no("this mask-in has already been marked failed; queue it again");
  if (typeof row.guide_id !== "string" || !UUID.test(row.guide_id) || typeof row.shot_id !== "string" || !UUID.test(row.shot_id)) return no("the mask-in's row names no guide or no shot");
  if (!whole(row.spec_revision, 1, 2_000_000_000)) return no("the mask-in's row names no spec revision");
  if (!plateAssetIdOk(row.plate_asset_id)) return no("the mask-in's row names no plate");
  const options = validateMaskInOptions(row.options ?? {}) as { ok: boolean; errors: string[]; options: MaskInOptions };
  if (!options.ok) return no(`the mask-in's options do not pass their check: ${options.errors.slice(0, 3).join("; ")}. Queue the mask-in again with options that do.`);
  return { ok: true, guideId: row.guide_id, shotId: row.shot_id, specRevision: row.spec_revision, plateAssetId: row.plate_asset_id as string, options: options.options, given: row.options ?? {} };
}

/** `complete` sent twice: the mask-in is already filled in by this very job. */
export function maskInAlreadyFiled(row: MaskInRow | null | undefined, jobId: string): boolean {
  return !!row && typeof row.job_id === "string" && lower(row.job_id) === lower(jobId) && row.status === "complete" && typeof row.clip_path === "string" && row.clip_path.length > 0;
}

/**
 * The guide a mask-in is rendered through: the guide's own row, read by the caller with the job's own user and
 * project. It has to be at the spec revision the mask-in was queued at (a camera move saved again is another
 * move: the plate was made from the one before), its spec has to pass a guide's check, it has to be for the shot
 * the mask-in's row names, and it has to have exactly one take card. The guide does not have to be rendered: a
 * mask-in draws nothing of the guide's set.
 */
export function guideForMaskIn(
  guide: { id?: unknown; name?: unknown; spec?: unknown; spec_revision?: unknown; shot_id?: unknown } | null | undefined,
  bound: { shotId: string; specRevision: number },
): { ok: true; name: string; spec: Rec; person: Rec } | Fail {
  if (!guide || typeof guide.id !== "string") return no("the shot guide this mask-in goes through was not found in this project: it may have been deleted");
  if (guide.spec_revision !== bound.specRevision) {
    return no(`the guide was saved again after this mask-in was queued (the mask-in is for revision ${bound.specRevision}, the guide is at revision ${String(guide.spec_revision)}). A plate is made from one camera move: check the plate is of the move as it is now, then queue the mask-in again.`);
  }
  if (typeof guide.shot_id !== "string" || lower(guide.shot_id) !== lower(bound.shotId)) return no("the guide is for a different shot from the one this mask-in was queued for. Queue the mask-in again.");
  const spec = recordOf(guide.spec);
  if (!spec) return no("the guide has no spec");
  const checked = validateGuide(spec);
  if (!checked.ok) return no(`the guide does not pass its check: ${checked.errors.slice(0, 3).join("; ")}. Change the guide, save it and queue the mask-in again.`);
  const card = maskInCardOf(spec) as { ok: boolean; error?: string; person?: Rec };
  if (!card.ok || !card.person) return no(card.error ?? "the guide has no take card");
  return { ok: true, name: typeof guide.name === "string" ? guide.name : "", spec, person: card.person };
}

export type MaskInFile = Omit<SyncInput, "role"> & { role: "take" | "matte" | "plate" };

/**
 * The three files of a mask-in, located in Storage: the card's take, its matte and the plate. `rows` are the
 * project_assets rows the caller read for those three ids, with the job's own user and project as filters; each
 * is checked again here the way every worker job's take is (syncInputOf: the row's user and project, a path
 * inside <user>/<project>/, never audio, a bucket a worker is handed) and has to be one of the project's video
 * assets. One that is missing, another account's, another project's or not a video stops the job, and it is
 * named. Nothing is signed here.
 */
export function maskInFiles(
  person: Rec,
  plateAssetId: string,
  rows: SyncInputRow[] | null | undefined,
  owner: { userId: string; projectId: string },
  bucketOf: (row: { asset_type: string | null; metadata_json: unknown }) => string,
  allowedBuckets: readonly string[],
): { ok: true; take: MaskInFile; matte: MaskInFile; plate: MaskInFile } | Fail {
  const rowOf = (id: string) => (rows ?? []).find((r) => typeof r?.id === "string" && lower(r.id) === lower(id)) ?? null;
  const out: Partial<Record<"take" | "matte" | "plate", MaskInFile>> = {};
  for (const [role, id, what] of [
    ["take", person.take_asset_id as string, `${String(person.name)}: its take`],
    ["matte", person.matte_asset_id as string, `${String(person.name)}: its matte`],
    ["plate", plateAssetId, "the plate"],
  ] as const) {
    const row = rowOf(id);
    const found = syncInputOf("take", row, owner, bucketOf, allowedBuckets);
    const rule = role === "plate" ? "A plate is a video asset of this project." : "A take card's take and its matte are each a video asset of this project.";
    if (!found.ok) return no(`${what} (asset ${id}) cannot be used: ${found.error.replace(/^the take (asset|file)/, "the $1")}. ${rule}`);
    if (!PLATE_TYPES.includes(String(row?.asset_type ?? ""))) return no(`${what} (asset ${id}) is not a video asset. ${rule}`);
    out[role] = { ...found.input, role };
  }
  return { ok: true, take: out.take as MaskInFile, matte: out.matte as MaskInFile, plate: out.plate as MaskInFile };
}

export type MaskInPassFile = Omit<SyncInput, "role"> & { role: "normal" | "base_colour" | "occluder" };

/**
 * The two passes of a relight, located in Storage: the normal pass and the base colour pass the options name by
 * asset id. `rows` are the project_assets rows the caller read for those ids with the job's own user and project
 * as filters; each is checked again here exactly as the take, the matte and the plate are (maskInFiles: the row's
 * user and project, a path inside <user>/<project>/, a bucket a worker is handed, one of the project's video
 * assets). The options name an id and nothing else: no path and no link comes from the caller. Nothing is signed here.
 */
export function maskInRelightFiles(
  relight: MaskInRelight,
  rows: SyncInputRow[] | null | undefined,
  owner: { userId: string; projectId: string },
  bucketOf: (row: { asset_type: string | null; metadata_json: unknown }) => string,
  allowedBuckets: readonly string[],
): { ok: true; normal: MaskInPassFile; base_colour: MaskInPassFile } | Fail {
  const rowOf = (id: string) => (rows ?? []).find((r) => typeof r?.id === "string" && lower(r.id) === lower(id)) ?? null;
  const out: Partial<Record<"normal" | "base_colour", MaskInPassFile>> = {};
  const rule = "A relight's two passes are each a video asset of this project: the normal pass and the base colour pass made from his take.";
  for (const [role, id, what] of [
    ["normal", relight.normal_asset_id, "the relight's normal pass"],
    ["base_colour", relight.base_colour_asset_id, "the relight's base colour pass"],
  ] as const) {
    const row = rowOf(id);
    const found = syncInputOf("take", row, owner, bucketOf, allowedBuckets);
    if (!found.ok) return no(`${what} (asset ${id}) cannot be used: ${found.error.replace(/^the take (asset|file)/, "the $1")}. ${rule}`);
    if (!PLATE_TYPES.includes(String(row?.asset_type ?? ""))) return no(`${what} (asset ${id}) is not a video asset. ${rule}`);
    out[role] = { ...found.input, role };
  }
  return { ok: true, normal: out.normal as MaskInPassFile, base_colour: out.base_colour as MaskInPassFile };
}

/**
 * The occluder matte a mask-in names (options.occluder), located in Storage: a video asset of this project, of this
 * account, and not the plate itself. It is a matte OF THE PLATE (the take-matte job run on the plate asset); the
 * worker holds its frame count and size to the plate's. Pure.
 */
export function maskInOccluderFile(
  occluder: MaskInOccluder,
  plateAssetId: string,
  rows: SyncInputRow[] | null | undefined,
  owner: { userId: string; projectId: string },
  bucketOf: (row: { asset_type: string | null; metadata_json: unknown }) => string,
  allowedBuckets: readonly string[],
): { ok: true; occluder: MaskInPassFile } | Fail {
  const id = occluder.matte_asset_id;
  const rule = "An occluder is a grey matte video asset of this project, made from the plate (the take-matte job run on the plate asset), white where the plate's object stands in front of him.";
  if (lower(id) === lower(plateAssetId)) return no(`the occluder matte (asset ${id}) is the plate itself. ${rule}`);
  const row = (rows ?? []).find((r) => typeof r?.id === "string" && lower(r.id) === lower(id)) ?? null;
  const found = syncInputOf("take", row, owner, bucketOf, allowedBuckets);
  if (!found.ok) return no(`the occluder matte (asset ${id}) cannot be used: ${found.error.replace(/^the take (asset|file)/, "the $1")}. ${rule}`);
  if (!PLATE_TYPES.includes(String(row?.asset_type ?? ""))) return no(`the occluder matte (asset ${id}) is not a video asset. ${rule}`);
  return { ok: true, occluder: { ...found.input, role: "occluder" } };
}

export type MaskInPaths = { folder: string; clip: string; report: string; stills: { label: string; frame: number | null; path: string }[] };

/** Where one mask-in's files live in the output bucket. One folder per job, beside the guide's own renders. */
export function maskInPaths(userId: string, projectId: string, guideId: string, jobId: string, frames: number): MaskInPaths {
  const folder = `${userId}/${projectId}/guides/${guideId}/mask-ins/${jobId}`;
  return {
    folder,
    clip: `${folder}/mask_in.mp4`,
    report: `${folder}/report.json`,
    stills: (maskInStills(frames) as { label: string; frame: number | null; file: string }[]).map((s) => ({ label: s.label, frame: s.frame, path: `${folder}/${s.file}` })),
  };
}

export type FileRecord = { sha256: string; bytes: number };
export type MaskInResult = {
  report: Rec;
  frames: number;
  width: number;
  height: number;
  warnings: string[];
  headline: string;
  proofPixels: number;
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

/** A list with one entry a guide frame, each null or passing `ok`; or null when it is not that. */
function perFrame<T>(raw: unknown, frames: number, ok: (v: unknown) => v is T): (T | null)[] | null {
  if (!Array.isArray(raw) || raw.length !== frames) return null;
  return raw.every((v) => v === null || ok(v)) ? (raw as (T | null)[]) : null;
}
const numbersOf = (count: number, min: number, max: number) => (v: unknown): v is number[] => Array.isArray(v) && v.length === count && v.every((n) => finite(n) && n >= min && n <= max);
const quadOk = (v: unknown): v is number[][] => Array.isArray(v) && v.length === 4 && v.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => finite(n) && Math.abs(n) <= 1e7));

/**
 * The worker's result, checked against the guide's own spec and the mask-in's own row. Anything it does not check
 * is not kept. `spec` is the checked guide, `bound` what the mask-in's row asked for (maskInMatchesJob).
 *
 * The report has to be of this guide at this guide's size; the camera on every frame where the keys put it; the
 * one take card by name, showing the take frame the spec gives on every guide frame; the take, the matte and the
 * plate by the asset ids the guide and the row name; the plate paired to the guide as plateConform pairs it, worked
 * out here from what the worker read of the plate and the row's own frame_map (a worker cannot pair it another
 * way); the take at the guide's rate, unless the row said to pair it by frame number; the card pass's
 * interpolation and filter; the finish numbers the row asked for; and the proof, which has to be 0 on at least
 * one pixel and taken at least as deep inside his matte as the outline finish reaches (maskInProofErode, worked
 * out here). The angle the card is seen from, the frames that warn and every sentence are worked out here.
 */
export function acceptMaskIn(raw: unknown, spec: Rec, bound: { plateAssetId: string; options: MaskInOptions; sun?: MaskInSun | null; match?: Rec | null }): { ok: true; value: MaskInResult } | Fail {
  const rec = recordOf(raw);
  if (!rec) return no("the worker sent no mask-in");
  const report = recordOf(rec.report);
  if (!report) return no("the mask-in has no report");
  if (!isJsonValue(report)) return no("the report holds something that is not plain data");
  // whether a relight ran in this job, for the words of the plate steps (the relight's own record is held further down:
  // a report that says one ran when this mask-in asked for none, or does not carry its proof, is refused there)
  const relitRun = !!bound.options.relight && recordOf(report.relight)?.applied === true;
  const reportText = JSON.stringify(report);
  if (reportText.length > MASK_IN_REPORT_MAX_CHARS) return no(`the report is ${reportText.length} characters; it may be ${MASK_IN_REPORT_MAX_CHARS}`);
  if (report.kind !== "mask-in" || report.rendered !== true) return no("the mask-in was not rendered");
  const frames = spec.frames as number;
  const [width, height] = guideSize(spec) as [number, number];
  if (report.frames !== frames) return no(`the report counts ${String(report.frames)} frames; the guide asks for ${frames}`);
  if (report.width !== width || report.height !== height) return no(`the report is of a ${String(report.width)} by ${String(report.height)} frame; the guide asks for ${width} by ${height}`);
  const card = maskInCardOf(spec) as { ok: boolean; error?: string; person?: Rec };
  if (!card.ok || !card.person) return no(card.error ?? "the guide has no take card");
  const want = card.person;
  const name = want.name as string;

  // ---- the camera, held to the guide's keys on every frame
  const held = heldCamera(report, spec);
  if (!held.ok) return no(held.error.replace(/this is not a render of this guide/g, "this was not rendered through this guide's camera"));
  const { ats, aims, focals, keyRows, shake } = held;

  // ---- the three files: the two the guide names and the plate the row names
  const fileSaid = (v: unknown, id: string) => {
    const f = recordOf(v);
    return f && typeof f.asset_id === "string" && lower(f.asset_id) === lower(id) && typeof f.sha256 === "string" && SHA256.test(f.sha256) ? { asset_id: lower(id), sha256: f.sha256, verified: f.verified === true } : null;
  };
  const source = recordOf(rec.take);
  const takeSaid = fileSaid(source?.take, want.take_asset_id as string);
  const matteSaid = fileSaid(source?.matte, want.matte_asset_id as string);
  if (!source || !takeSaid || !matteSaid || !whole(source.frames, 1, 10_000_000)) return no(`${name}: the worker did not say it decoded the take and the matte the guide names`);
  const plateRec = recordOf(rec.plate);
  const plateSaid = fileSaid(plateRec, bound.plateAssetId);
  if (!plateRec || !plateSaid) return no("the worker did not say it decoded the plate this mask-in names");
  const wantedTake = takeFramesOf(want, frames) as number[];
  if ((wantedTake[wantedTake.length - 1] as number) > (source.frames as number)) return no(`${name}: the guide shows take frame ${wantedTake[wantedTake.length - 1]} and the worker counted ${String(source.frames)} frames in the take`);
  // ---- the take's own rate: one take frame on each guide frame, so it is the guide's rate or the row said to pair it as it is
  const takeFps = finite(source.fps) && source.fps >= 1 && source.fps <= 1000 ? source.fps : null;
  const takeRate = (maskInTakeRate as (args: Rec) => { ok: boolean; error?: string })({ fps: takeFps, takeFrameMap: bound.options.take_frame_map ?? null });
  if (!takeRate.ok) return no(`${name}: ${takeRate.error ?? "the take is not at the guide's rate"}`);
  const colourOf = (tags: unknown, tall: unknown) => (maskInColourRule as (args: Rec) => Rec)({ space: recordOf(tags)?.space, range: recordOf(tags)?.range, height: tall });
  const takeColour = colourOf(source.colour, source.height);
  const takeDerived = derivedSaid(source.derived_from);

  // ---- the plate, paired to the guide here, from what the worker read of the file and the row's own frame_map
  const plateFps = finite(plateRec.fps) && plateRec.fps >= 1 && plateRec.fps <= 1000 ? plateRec.fps : null;
  // plateConform is the worker's own function (plain JavaScript): its argument is typed here
  const paired = (plateConform as (args: Rec) => unknown)({ plate: { frames: plateRec.frames, fps: plateFps, width: plateRec.width, height: plateRec.height }, frames, width, height, frameMap: bound.options.frame_map }) as { ok: boolean; error?: string; conform?: Rec };
  if (!paired.ok || !paired.conform) return no(`the plate the worker read cannot be paired to this guide: ${paired.error ?? "no reason given"}`);
  const conform = paired.conform;
  const saidPlate = recordOf(report.plate);
  const saidShown = Array.isArray(saidPlate?.frames) ? saidPlate.frames : [];
  const shown = conform.frames as number[];
  if (saidShown.length !== frames || saidShown.some((v, n) => v !== shown[n])) return no("the report does not show the plate frame this guide and this mask-in's frame_map give for every guide frame");
  const plateKept = { ...conform, source: { ...plateSaid, from: "a video asset of the project, handed to the worker by AVT when it claimed the job" }, colour: colourOf(plateRec.colour, plateRec.height) };

  // ---- the card, held to the spec
  const person = recordOf(report.person);
  if (!person || person.name !== name || person.kind !== "take_card") return no(`the report's person is not the guide's take card, ${name}`);
  const take = recordOf(person.take);
  const takeShown = Array.isArray(take?.frames) ? take.frames : [];
  if (takeShown.length !== frames || takeShown.some((v, n) => v !== wantedTake[n])) return no(`${name}: the report does not show the take frame the guide gives for every guide frame (frame 1 is take frame ${String(want.start_frame)})`);
  const cardRec = recordOf(person.card);
  if (!cardRec || !finite(cardRec.width) || !finite(cardRec.height) || cardRec.width <= 0 || Math.abs(cardRec.height - (want.height as number)) > 1e-3) return no(`${name}: the card is not the height the guide gives`);
  const picture = recordOf(take?.picture);
  if (!picture || !whole(picture.width, 2, 16384) || !whole(picture.height, 2, 16384)) return no(`${name}: the report does not give the take frames' size`);
  const quads = perFrame(person.quad_px, frames, quadOk);
  const heads = perFrame(person.head_px, frames, numbersOf(4, -1e7, 1e7));
  const scales = perFrame(person.take_px_scale, frames, (v): v is number => finite(v) && v >= 0 && v <= 1e6);
  const boxes = perFrame(person.matte_box_px, frames, (v): v is number[] => Array.isArray(v) && v.length === 4 && whole(v[0], 0, width) && whole(v[1], 0, height) && whole(v[2], v[0], width) && whole(v[3], v[1], height));
  const face = recordOf(person.face);
  const px = perFrame(face?.px, frames, (v): v is number => finite(v) && v >= 0);
  if (!quads || !heads || !scales || !boxes || !px) return no(`${name}: the report does not give the card's corners, the head's box, the take's scale, the matte's box and the face's width on every frame`);
  const aspect = picture.width / picture.height;
  const degrees = ats.map((at) => cardAngle(at, want, aspect));
  const numbered = degrees.map((a, n) => ({ a, n: n + 1 }));
  const side = numbered.filter((v) => v.a > GUIDE_LIMITS.cardWarnDegrees && v.a <= 90).map((v) => v.n);
  const behind = numbered.filter((v) => v.a > 90).map((v) => v.n);
  const absent = boxes.map((b, n) => (b === null ? n + 1 : 0)).filter((n) => n > 0);
  if (absent.length === frames) return no(`${name}: his card is in the picture on none of the guide's frames`);
  const heldFrames: number[] = [];
  for (let n = (want.count as number) + 1; n <= frames; n++) heldFrames.push(n);
  const measured = px.map((v, n) => ({ v, n: n + 1 })).filter((f): f is { v: number; n: number } => f.v !== null);
  const widest = measured.reduce<{ v: number; n: number } | null>((best, f) => (!best || f.v > best.v ? f : best), null);
  const under = measured.filter((f) => f.v < GUIDE_LIMITS.faceMinPx).map((f) => f.n);

  // ---- the finish numbers this mask-in's row asked for (read first: the proof's depth depends on them)
  const finish = recordOf(report.finish);
  const settings = recordOf(finish?.settings);
  let asked = bound.options.finish;
  // Matched to the scene with no scene gain given on the render, the gain is worked out for THIS plate from its own
  // sky and the scene's (maskIn.ts maskInMatchGain). AVT works it out again here, from the plate's sky as the report
  // measured it, and holds the report's finish to that number; a plate with no sky to read keeps the numbers AVT
  // handed (the record's three gains, or none).
  const gainRule = recordOf(bound.match?.gain);
  let gainWorked: Rec | null = null;
  if (gainRule?.rule === "computed") {
    const gainSaid = recordOf(recordOf(report.match)?.gain);
    if (!gainSaid || typeof gainSaid.found !== "boolean") return no("this mask-in was matched to the scene with no scene gain given, and the report does not say whether the gain was worked out from the plate's sky. Update the worker on the Studio (pull and restart), then queue the mask-in again. Nothing was filed.");
    const lab3 = (v: unknown): number[] | null => (Array.isArray(v) && v.length === 3 && v.every(finite) && v[0] >= 0 && v[0] <= 100 && Math.abs(v[1]) <= 200 && Math.abs(v[2]) <= 200 ? (v as number[]) : null);
    const round2 = (v: number) => Number(v.toFixed(2));
    const skyOn = (maskInSkyOn as (finish: Rec) => boolean)(asked);
    const skyRead = recordOf(report.sky);
    if (skyOn && finite(skyRead?.smooth_share) && (skyRead.smooth_share >= (MASK_IN_SKY as unknown as { least: number }).least) !== gainSaid.found) return no("the report's scene gain and its sky record do not agree on whether the plate has a sky to read. Nothing was filed.");
    if (gainSaid.found) {
      const before = lab3(gainSaid.plate_sky_lab);
      if (!before) return no("the report does not give the plate's own sky colour its scene gain was worked out from. Nothing was filed.");
      let after = before;
      if (skyOn) {
        const measured = lab3(skyRead?.measured_lab);
        if (!measured || measured.some((v, i) => Math.abs(v - before[i]) > 0.011)) return no("the report's scene gain was not worked out from the sky colour its sky record measured. Nothing was filed.");
        const target = lab3(skyRead?.target_lab) ?? (maskInLabOf as (rgb: number[]) => number[])((maskInSkyOf as (finish: Rec) => number[])(asked)).map(round2);
        const fromRecord = recordOf(bound.match?.sky)?.from === (MASK_IN_FROM as unknown as Rec).record;
        const shifts = fromRecord ? (maskInMatchSky as (m: number[], t: number[], reach: number) => { shift: boolean })(before, target, asked.sky_reach as number).shift : true;
        if (shifts) after = before.map((b, i) => round2(b + (asked.sky_amount as number) * (target[i] - b)));
      }
      const targetRgb = Array.isArray(gainRule.target_rgb) ? (gainRule.target_rgb as number[]) : [];
      const worked = (maskInMatchGain as (lab: number[], rgb: number[]) => { plate_y: number; target_y: number; raw: number; gain: number; clamped: string | null; words: string })(after, targetRgb);
      const least = (MASK_IN_MATCH as unknown as { gainLeast: number; gainMost: number }).gainLeast;
      const most = (MASK_IN_MATCH as unknown as { gainLeast: number; gainMost: number }).gainMost;
      if (!finite(gainSaid.gain) || gainSaid.gain < least || gainSaid.gain > most || Math.abs(gainSaid.gain - worked.gain) > 1.5e-3) {
        return no(`matched to the scene, this plate's scene gain works out as ${worked.gain} (${worked.words}), and the report was run with ${plain(gainSaid.gain, 12) || "none"}. Nothing was filed.`);
      }
      const g = gainSaid.gain as number;
      asked = { ...asked, scene_gain_r: g, scene_gain_g: g, scene_gain_b: g };
      gainWorked = { found: true, plate_sky_lab: before, plate_sky_after_lab: after, shifted: after !== before, ...worked, gain: g };
    } else {
      const fallback = recordOf(gainRule.fallback);
      const fromRecord = fallback?.from === (MASK_IN_FROM as unknown as Rec).record;
      gainWorked = {
        found: false,
        used: (maskInGainOf as (finish: Rec) => number[])(asked),
        from: fallback?.from ?? null,
        words: `the plate has no sky to read, so its gain could not be worked out: ${fromRecord ? "the gains of the set's light record were used" : "no gain was applied (the record gives none)"}`,
      };
    }
  }
  for (const key of Object.keys(asked)) {
    if (!settings || !finite(settings[key]) || Math.abs(settings[key] - asked[key]) > 1e-9) return no(`the report's finish was not run with the ${key} this mask-in asked for (${asked[key]})`);
  }
  if (!settings || Object.keys(settings).length !== Object.keys(asked).length) return no("the report's finish has a setting this mask-in did not ask for");

  // ---- how the card pass resampled his take: linear, never "Closest", with the filter his size on screen gives
  const resample = recordOf(report.card_resample);
  if (!resample || resample.interpolation !== MASK_IN_CARD.interpolation) return no(`the card pass did not read his take with ${MASK_IN_CARD.interpolation} interpolation (it says ${plain(resample?.interpolation, 20) || "nothing"}). Update the worker on the Studio (pull and restart), then queue the mask-in again.`);
  const filters = Array.isArray(resample.filter_px) && resample.filter_px.length === frames && resample.filter_px.every((v) => finite(v) && v > 0 && v <= 10) ? (resample.filter_px as number[]) : null;
  if (!filters) return no("the report does not give the card pass's filter on every frame");
  for (let n = 0; n < frames; n++) {
    const wanted = (maskInCardFilter as (scale: number | null) => number)(scales[n]);
    if (Math.abs(filters[n] - wanted) > 1e-3) return no(`on frame ${n + 1} the card pass used a ${filters[n]} px filter; at his size on screen there it is ${wanted} px`);
  }
  const shownScales = scales.filter((v): v is number => v !== null);

  // ---- his matte, as the composite used it (as it came, or with its soft edge firmed when the job asked): what
  // was solid, the plain core, and the deep core the proof was taken on
  const matte = recordOf(report.matte);
  // the report has to say of the matte what this job asked, no more and no less, and it has to say it: a worker
  // that knows the two matte numbers always writes matte.firmed. (A worker older than them never gets this far:
  // its report's finish has six settings and the check above refuses it, and it refuses the job's options itself.
  // So the worker and this function are brought up in one window with no mask-in in flight.)
  const firmAsked = (maskInMatteFirmed as (finish: Rec) => boolean)(asked);
  const firmedSaid = recordOf(matte?.firmed);
  const firmApplied = firmedSaid?.applied === true;
  if (!firmedSaid || typeof firmedSaid.applied !== "boolean") return no("the report does not say whether the soft edge of his matte was firmed. Nothing was filed.");
  if (firmAsked && !firmApplied) return no("this mask-in asked for the soft edge of his matte to be firmed, and the report does not say it was. Nothing was filed.");
  if (!firmAsked && firmApplied) return no("this mask-in asked for his matte as it came, and the report says its soft edge was firmed. Nothing was filed.");
  let firmHead: Rec | null = null;
  if (firmAsked) {
    if (firmedSaid?.floor !== asked.matte_floor || firmedSaid?.ceiling !== asked.matte_ceiling) return no("the report's matte floor and ceiling are not the two this mask-in asked for. Nothing was filed.");
    const at = recordOf(firmedSaid?.head_still);
    const counts = at && whole(at.part_clear, 0, width * height) && whole(at.to_solid, 0, at.part_clear) && whole(at.to_clear, 0, at.part_clear) && whole(at.still_part_clear, 0, at.part_clear);
    if (!at || !counts || (at.to_solid as number) + (at.to_clear as number) + (at.still_part_clear as number) !== at.part_clear || !whole(at.frame, 1, frames)) {
      return no("the report does not say what firming did to his matte at his head: how many part-clear pixels there were, and how many became solid, clear or stayed part-clear");
    }
    firmHead = { frame: at.frame, part_clear: at.part_clear, to_solid: at.to_solid, to_clear: at.to_clear, still_part_clear: at.still_part_clear };
  }
  const matteWords = (maskInMatteWords as (finish: Rec) => Rec)(asked);

  // ---- hand-given shapes on his matte: said when this job gave them, exactly as given, and not said when it did not.
  // (A worker that knows them always writes matte.shapes; one older than them never gets here with shapes asked,
  // since it refuses the option itself. The worker and this function go up in one window with no mask-in in flight.)
  const shapesAsked: MaskInShape[] = Array.isArray(bound.options.matte_shapes) ? bound.options.matte_shapes : [];
  const shapesRec = recordOf(matte?.shapes);
  if (!shapesRec || typeof shapesRec.applied !== "boolean") return no("the report does not say whether hand-given shapes changed his matte. Nothing was filed.");
  if (shapesAsked.length && shapesRec.applied !== true) return no("this mask-in gave shapes for his matte, and the report does not say they were laid. Nothing was filed.");
  if (!shapesAsked.length && shapesRec.applied !== false) return no("this mask-in gave no shapes for his matte, and the report says shapes were laid on it. Nothing was filed.");
  let shapesKept: Rec = { applied: false };
  if (shapesAsked.length) {
    const fit = (maskInShapesFit as (shapes: unknown, args: Rec) => { ok: boolean; errors: string[] })(shapesAsked, { frames, width: picture.width, height: picture.height });
    if (!fit.ok) return no(`the shapes this mask-in gave do not fit this guide and his take: ${fit.errors.slice(0, 2).join("; ")}. Nothing was filed.`);
    const list = Array.isArray(shapesRec.shapes) ? shapesRec.shapes : [];
    if (list.length !== shapesAsked.length) return no(`this mask-in gave ${shapesAsked.length} shape${shapesAsked.length === 1 ? "" : "s"} for his matte and the report says ${list.length} were laid. Nothing was filed.`);
    const takePx = (picture.width as number) * (picture.height as number);
    const countOk = (v: unknown) => {
      const c = recordOf(v);
      return c && whole(c.frame, 1, frames) && whole(c.take_frame, 1, 10_000_000) && whole(c.over_half_before, 0, takePx) && whole(c.over_half_after, 0, takePx) && whole(c.changed, 0, takePx)
        ? { frame: c.frame, take_frame: c.take_frame, over_half_before: c.over_half_before, over_half_after: c.over_half_after, changed: c.changed }
        : null;
    };
    const keptShapes: Rec[] = [];
    for (let i = 0; i < shapesAsked.length; i++) {
      const want = shapesAsked[i];
      const got = recordOf(list[i]);
      const span: [number, number] = want.frames ?? [1, frames];
      const samePolygon = Array.isArray(got?.polygon) && got.polygon.length === want.polygon.length && got.polygon.every((pt, k) => Array.isArray(pt) && pt.length === 2 && pt[0] === want.polygon[k][0] && pt[1] === want.polygon[k][1]);
      if (!got || got.op !== want.op || !samePolygon || !finite(got.feather) || Math.abs(got.feather - want.feather) > 1e-9) return no(`the report's shape ${i + 1} on his matte is not the one this mask-in gave (its op, its points and its feather). Nothing was filed.`);
      const gotFrames = Array.isArray(got.frames) ? got.frames : [];
      if (gotFrames[0] !== span[0] || gotFrames[1] !== span[1] || got.whole_shot !== (want.frames === null)) return no(`the report's shape ${i + 1} on his matte is not laid on the frames this mask-in gave (${span[0]} to ${span[1]}). Nothing was filed.`);
      const at = recordOf(got.at);
      const middle = Math.floor((span[0] + span[1]) / 2);
      const first = countOk(at?.first);
      const mid = countOk(at?.middle);
      const last = countOk(at?.last);
      if (!first || !mid || !last || first.frame !== span[0] || mid.frame !== middle || last.frame !== span[1]) return no(`the report does not say, for shape ${i + 1}, how many matte pixels were over alpha 0.5 before and after it on the first, middle and last frame it covers. Nothing was filed.`);
      for (const c of [first, mid, last]) if (c.take_frame !== wantedTake[(c.frame as number) - 1]) return no(`the report's counts for shape ${i + 1} are not of the take frame the guide shows on guide frame ${c.frame}. Nothing was filed.`);
      const most = recordOf(got.changed_most);
      if (!most || !whole(most.frame, span[0], span[1]) || !whole(most.px, 0, takePx) || (most.px as number) < Math.max(first.changed as number, mid.changed as number, last.changed as number)) return no(`the report does not say the most matte pixels shape ${i + 1} changed on a frame it covers. Nothing was filed.`);
      const changedFrames = whole(got.changed_frames, 0, span[1] - span[0] + 1) ? got.changed_frames : null;
      if (changedFrames === null || (most.px === 0) !== (changedFrames === 0) || got.none_changed !== (most.px === 0)) return no(`the report does not say on how many frames shape ${i + 1} changed his matte. Nothing was filed.`);
      const beyond = Array.isArray(got.held_beyond) && got.held_beyond.every((r) => Array.isArray(r) && r.length === 2 && whole(r[0], 1, frames) && whole(r[1], r[0] as number, frames) && ((r[1] as number) < span[0] || (r[0] as number) > span[1])) ? (got.held_beyond as number[][]) : null;
      if (!beyond) return no(`the report does not say on which guide frames outside its range shape ${i + 1} reaches through the take's held last frame. Nothing was filed.`);
      keptShapes.push({ op: want.op, polygon: want.polygon, feather: want.feather, frames: span, whole_shot: want.frames === null, at: { first, middle: mid, last }, changed_most: { frame: most.frame, px: most.px }, changed_frames: changedFrames, none_changed: most.px === 0, held_beyond: beyond });
    }
    const shapeWords = (maskInShapesWords as (shapes: unknown) => Rec)(shapesAsked);
    shapesKept = {
      applied: true,
      what: "hand-given shapes laid on his matte, in the order given, before the card pass: every step after it reads the matte as the shapes leave it. His take's colour pixels are not changed, only its matte; an add shows what the take has there, which can be his room, and where this report says the matte as it came it means the matte as the shapes left it.",
      line: shapeWords.line,
      not_tracked: MASK_IN_SHAPES_NOT_TRACKED,
      rule: MASK_IN_SHAPES_RULE,
      counted_over: "pixels whose matte is over alpha 0.5 (128 of 255 and up), before and after that one shape; changed: pixels whose matte byte that shape changed",
      take_size: [picture.width, picture.height],
      shapes: keptShapes,
      seconds: finite(shapesRec.seconds) && shapesRec.seconds >= 0 ? shapesRec.seconds : null,
      measured_by: "the worker, on his decoded take frames before the card pass; AVT holds the shapes to the ones this mask-in gave and reads no pixel",
    };
  }
  const softSaid = recordOf(matte?.soft_edge);
  const softEdge = softSaid && (softSaid.take_px === null || (finite(softSaid.take_px) && softSaid.take_px >= 0 && softSaid.take_px <= 8192)) && (softSaid.px_at_most === null || whole(softSaid.px_at_most, 0, 65536))
    ? { take_px: softSaid.take_px, px_at_most: softSaid.px_at_most, frame: whole(softSaid.frame, 1, frames) ? softSaid.frame : null, what: "how wide the soft edge of his matte is at his head on the closest frame, in pixels of his take, on the matte as it was used; and that width in frame pixels at the most he is enlarged" }
    : null;
  const solid = perFrame(matte?.solid_share, frames, (v): v is number => finite(v) && v >= 0 && v <= 1);
  const corePx = Array.isArray(matte?.core_px) && matte.core_px.length === frames && matte.core_px.every((v) => whole(v, 0, width * height)) ? (matte.core_px as number[]) : null;
  const deepPx = Array.isArray(matte?.proof_core_px) && matte.proof_core_px.length === frames && matte.proof_core_px.every((v) => whole(v, 0, width * height)) ? (matte.proof_core_px as number[]) : null;
  if (!solid || !corePx || !deepPx) return no("the report does not give how solid his matte was, the core's size and the proof's core, on every frame");
  if (deepPx.some((v, n) => v > corePx[n])) return no("the report's proof core is larger than the solid core it is cut from");
  const thin = solid.map((v, n) => (v !== null && 1 - v > NOT_SOLID_WARN ? n + 1 : 0)).filter((n) => n > 0);
  const bare = deepPx.map((v, n) => (v === 0 && boxes[n] !== null ? n + 1 : 0)).filter((n) => n > 0);
  const solidMeasured = solid.filter((v): v is number => v !== null);
  // a take cut to black under a soft matte: [near-black soft-edge pixels beside a lit body, soft-edge pixels beside a lit body] a frame
  const cutSaid = recordOf(matte?.cut_to_black);
  const cutPx = Array.isArray(cutSaid?.px) && cutSaid.px.length === frames && cutSaid.px.every((v) => Array.isArray(v) && v.length === 2 && whole(v[0], 0, width * height) && whole(v[1], v[0] as number, width * height)) ? (cutSaid.px as number[][]) : null;
  if (!cutPx) return no("the report does not say, on every frame, how much of his soft edge is near black beside his body");
  const cutWorst = cutPx.reduce<{ share: number; dark: number; edge: number; frame: number | null }>((best, [dark, edge], n) => (edge > 0 && dark / edge > best.share ? { share: dark / edge, dark, edge, frame: n + 1 } : best), { share: 0, dark: 0, edge: 0, frame: null });

  // ---- the proof: 0, on at least one pixel, taken on the written frames at least as deep as the finish reaches
  const proof = recordOf(report.proof);
  if (!proof || proof.levels !== 0) return no(`the proof is not 0: on the deep core of his matte the written frames differ from the card pass's frames by ${String(proof?.levels)} of 255 levels. Nothing was filed.`);
  const erode = Array.isArray(proof.erode_px) && proof.erode_px.length === frames && proof.erode_px.every((v) => whole(v, MASK_IN_CORE_ERODE_PX, 8192)) ? (proof.erode_px as number[]) : null;
  if (!erode) return no("the proof does not say how far inside his matte it was taken on every frame");
  const reach = scales.map((v) => (maskInFinishReach as (finish: Rec, scale: number | null) => number)(asked, v));
  for (let n = 0; n < frames; n++) {
    const least = (maskInProofErode as (finish: Rec, scale: number | null) => number)(asked, scales[n]);
    if (erode[n] < least) return no(`on frame ${n + 1} the proof was taken ${erode[n]} px inside his matte, and with this finish at his size on screen there the outline finish reaches ${reach[n]} px: ${least} px is the least. Nothing was filed.`);
  }
  const deepTotal = deepPx.reduce((sum, v) => sum + v, 0);
  // a firmed matte's core holds the deep core of the matte as it came, and that one must not be empty: firming does
  // not stand in for a matte with a solid body
  const proofCame = firmAsked ? (whole(proof.pixels_as_it_came, 1, Number.MAX_SAFE_INTEGER) ? (proof.pixels_as_it_came as number) : null) : null;
  if (firmAsked && (proofCame === null || proofCame > deepTotal)) return no("the report does not say how much of the proof's core is the deep core of his matte as it came, or says it is more than the core itself. Nothing was filed.");
  if (!whole(proof.pixels, 1, Number.MAX_SAFE_INTEGER) || proof.pixels !== deepTotal) return no("the proof was not taken on the deep core the report gives: the count of pixels checked is not the sum of the proof's cores, or it is none");
  if (proof.core_erode_px !== MASK_IN_CORE_ERODE_PX) return no("the report's plain core is not eroded the 3 px a mask-in's is");
  const body = recordOf(proof.body);
  const bodyLevels = whole(body?.levels, 0, 255) ? body.levels : null;

  // ---- what the finish moved inside the plain core: its own measurement, apart from the proof
  const coreChange = recordOf(finish?.core_change);
  if (!coreChange || !whole(coreChange.levels, 0, 255)) return no("the report does not say what the outline finish changed inside the core");
  const changed = coreChange.levels > 0;
  if (changed && asked.wrap === 0) return no("the report says the outline finish changed pixels inside the solid core with the wrap at 0: edge colour reaches no pixel that is alpha 1");
  if (changed && !(whole(coreChange.frame, 1, frames) && whole(coreChange.pixels, 1, width * height) && whole(coreChange.core_px, coreChange.pixels as number, width * height) && finite(coreChange.depth_px) && coreChange.depth_px > 0 && coreChange.depth_px <= 8192)) {
    return no("the report says the outline finish changed pixels inside the solid core and does not give the frame, the count of pixels and how deep they reach");
  }
  if (changed && coreChange.core_px !== corePx[(coreChange.frame as number) - 1]) return no("the report's count of core pixels on the frame the finish changed most is not that frame's core");
  const edgeColour = recordOf(finish?.edge_colour);
  const edgePx = perFrame(edgeColour?.px_here, frames, (v): v is number => finite(v) && v >= 0 && v <= 1e6);
  const grain = recordOf(finish?.grain);
  const grainWanted = asked.grain > 0 || asked.vignette > 0;
  const grainOn = !!grain && grain.file === "finished.mp4";
  if (grainOn !== grainWanted) return no(grainWanted ? "this mask-in asked for a grain or a vignette and the report says none was put on" : "this mask-in asked for no grain and no vignette, and the report says one was put on");
  const edgeTween = recordOf(finish?.edge_tween);
  if (edgeTween?.applied !== false) return no("the report says the outline blend was applied: a mask-in does nothing to the matte across time");

  // ---- the head still
  const head = recordOf(report.head_still);
  const headBox = Array.isArray(head?.box_px) && head.box_px.length === 4 && whole(head.box_px[0], 0, width) && whole(head.box_px[1], 0, height) && whole(head.box_px[2], (head.box_px[0] as number) + 2, width) && whole(head.box_px[3], (head.box_px[1] as number) + 2, height) ? (head.box_px as number[]) : null;
  if (!head || !whole(head.frame, 1, frames) || !headBox || head.resized !== false) return no("the report does not say which frame his head was cut from, where, and that it was not resized");
  if (boxes[head.frame - 1] === null) return no("the head still was cut from a frame he is not in");
  const touched = recordOf(head.outline_touched);
  const crop = (headBox[2] - headBox[0]) * (headBox[3] - headBox[1]);
  if (!touched || !whole(touched.pixels, 0, crop) || !whole(touched.pixels_inside, 0, touched.pixels)) return no("the report does not say how many pixels of the head crop the outline step touched");
  if (asked.edge_colour === 0 && touched.pixels !== 0) return no("the report says the outline step touched pixels at his head with edge colour at 0");

  // ---- the files
  const files = recordOf(rec.files);
  if (!files) return no("the worker sent no record of the files it uploaded");
  const clip = fileOf(files.clip, "the mask-in's clip", MASK_IN_CLIP_MAX_BYTES);
  if (!clip.ok) return clip;
  const reportFile = fileOf(files.report, "the report file", MASK_IN_REPORT_FILE_MAX_BYTES);
  if (!reportFile.ok) return reportFile;
  const wantedStills = maskInStills(frames) as { label: string; frame: number | null }[];
  const gotStills = Array.isArray(files.stills) ? files.stills.map(recordOf) : [];
  if (gotStills.length !== wantedStills.length) return no("the worker did not upload the five stills");
  const stills: (FileRecord & { label: string; frame: number })[] = [];
  for (let i = 0; i < wantedStills.length; i++) {
    if (gotStills[i]?.label !== wantedStills[i].label) return no(`the ${wantedStills[i].label} still is missing or out of order`);
    const file = fileOf(gotStills[i], `the ${wantedStills[i].label} still`, MASK_IN_STILL_MAX_BYTES);
    if (!file.ok) return file;
    stills.push({ label: wantedStills[i].label, frame: wantedStills[i].frame ?? head.frame, sha256: file.sha256, bytes: file.bytes });
  }

  // ---- what was done to the PLATE before he was laid over it: its sky to a colour, the scene to his white and his
  // shadow, each said when this job asked for it and not said when it did not, with the numbers it asked for. (A
  // worker older than these numbers never gets this far: its finish has fewer settings and the check above refuses it.)
  //
  // The sky first. Asked for, the report has to say which colour, how much and how far (the three the row asked),
  // which frames the plate's own sky was read on (the frames maskInSkyFrames gives, paired to the plate as AVT
  // pairs it), and how much of what was looked at was smooth. With under MASK_IN_SKY.least of it smooth the plate
  // has no sky to read: the report then has to say nothing was changed, and that is kept as a thing to know, not
  // a refusal. Otherwise it has to give the colour measured, a target that IS the colour asked (worked out here
  // again), a shift that is amount x (target - measured), and the share of the plate the key touched on every frame.
  const skyAsked = (maskInSkyOn as (finish: Rec) => boolean)(asked);
  const skySaid = recordOf(report.sky);
  if (!skySaid || typeof skySaid.asked !== "boolean" || typeof skySaid.applied !== "boolean") return no("the report does not say whether the plate's sky was brought to a colour. Nothing was filed.");
  if (!skyAsked && (skySaid.asked !== false || skySaid.applied !== false)) return no("this mask-in asked for the plate's sky as it is, and the report says a sky colour was asked for. Nothing was filed.");
  if (skyAsked && skySaid.asked !== true) return no("this mask-in asked for the plate's sky to be brought to a colour, and the report does not say it was asked. Nothing was filed.");
  let skyKept: Rec = { asked: false, applied: false };
  let skyOrder: string[] = [];
  let skyRule: { apart: number; chroma: number; shift: boolean; left: string | null; words: string } | null = null;
  let skyMeasured: number[] | null = null;
  let skyLeft = false;
  if (skyAsked) {
    const skyWords = (maskInSkyWords as (finish: Rec, relit?: boolean) => Rec)(asked, relitRun);
    const skyRgb = (maskInSkyOf as (finish: Rec) => number[])(asked);
    const saidSky = Array.isArray(skySaid.target_rgb) ? skySaid.target_rgb : [];
    if (saidSky.length !== 3 || saidSky.some((v, i) => !finite(v) || Math.abs(v - skyRgb[i]) > 1e-9)) return no("the report's sky colour is not the one this mask-in asked for. Nothing was filed.");
    if (skySaid.amount !== asked.sky_amount || skySaid.reach !== asked.sky_reach) return no("the report's sky amount and reach are not the two this mask-in asked for. Nothing was filed.");
    const skyLimits = MASK_IN_SKY as unknown as { top: number; least: number; inner: number; blur: number; touched: number };
    const readOn = (maskInSkyFrames as (frames: number) => number[])(frames);
    const readPlate = readOn.map((n) => shown[n - 1]).filter((v, i, all) => all.indexOf(v) === i);
    const same = (got: unknown, want: number[]) => Array.isArray(got) && got.length === want.length && got.every((v, i) => v === want[i]);
    if (!same(skySaid.sampled_frames, readOn) || !same(skySaid.sampled_plate_frames, readPlate)) return no("the report does not say the plate's own sky colour was read on the frames it is read on (the first, the middle and the last among them). Nothing was filed.");
    if (skySaid.least_share !== skyLimits.least || skySaid.top_share !== skyLimits.top) return no("the report does not say the plate's sky was read in the top 30% of the plate, with 2% smooth as the least. Nothing was filed.");
    const smooth = skySaid.smooth_share;
    if (!finite(smooth) || smooth < 0 || smooth > 1) return no("the report does not say how much of the top of the plate is smooth. Nothing was filed.");
    const found = smooth >= skyLimits.least;
    // matched to the scene, a sky colour that came from the set's light record is applied by the rule (maskInMatchSky):
    // only a plate sky far from the scene's and strong enough in colour to key is shifted. AVT decides it again here,
    // from the plate's own sky colour as the report measured it, and holds the report to that.
    if (found && recordOf(bound.match?.sky)?.from === (MASK_IN_FROM as unknown as Rec).record) {
      const labOf = (v: unknown): number[] | null => (Array.isArray(v) && v.length === 3 && v.every(finite) && v[0] >= 0 && v[0] <= 100 && Math.abs(v[1]) <= 200 && Math.abs(v[2]) <= 200 ? (v as number[]) : null);
      const measured = labOf(skySaid.measured_lab);
      const target = labOf(skySaid.target_lab);
      if (!measured || !target) return no("the report does not give the plate's own sky colour and the scene's as three numbers each. Nothing was filed.");
      const wantTarget = (maskInLabOf as (rgb: number[]) => number[])(skyRgb);
      if (target.some((v, i) => Math.abs(v - wantTarget[i]) > 0.05)) return no("the report's sky target is not the scene's sky colour from the set's light record. Nothing was filed.");
      skyRule = (maskInMatchSky as (m: number[], t: number[], reach: number) => { apart: number; chroma: number; shift: boolean; left: string | null; words: string })(measured, target, asked.sky_reach as number);
      skyMeasured = measured;
      if (!skyRule.shift) {
        if (skySaid.found !== true || skySaid.applied !== false || skySaid.left !== skyRule.left) return no(`matched to the scene, this plate's sky is to be left as it is (${skyRule.words}), and the report does not say so. Nothing was filed.`);
        const measuredRgb = Array.isArray(skySaid.measured_rgb) && skySaid.measured_rgb.length === 3 && skySaid.measured_rgb.every((v) => finite(v) && v >= 0 && v <= 1) ? (skySaid.measured_rgb as number[]) : null;
        skyLeft = true;
        skyKept = {
          asked: true,
          applied: false,
          found: true,
          left: skyRule.left,
          apart: Number(skyRule.apart.toFixed(2)),
          chroma: Number(skyRule.chroma.toFixed(2)),
          apart_most: (MASK_IN_MATCH as unknown as { skyApart: number }).skyApart,
          measured_lab: measured,
          measured_rgb: measuredRgb,
          target_rgb: skyRgb,
          target_lab: target,
          amount: asked.sky_amount,
          reach: asked.sky_reach,
          smooth_share: smooth,
          least_share: skyLimits.least,
          top_share: skyLimits.top,
          sampled_frames: readOn,
          sampled_plate_frames: readPlate,
          what: `matched to the scene, the plate's sky was not shifted: ${skyRule.words}. Nothing of the plate was changed for it.`,
        };
      }
    }
    if (skyLeft) {
      // decided above: nothing of the plate was changed for its sky
    } else if (skySaid.found !== found || skySaid.applied !== found) return no(found ? "the report says the plate has a sky to read and does not say it was shifted. Nothing was filed." : "the report says the plate's sky was shifted where it measured no sky to read (under 2% of the top of the plate is smooth). Nothing was filed.");
    const read = { smooth_share: smooth, least_share: skyLimits.least, top_share: skyLimits.top, sampled_frames: readOn, sampled_plate_frames: readPlate };
    if (!found) {
      skyKept = { asked: true, applied: false, found: false, target_rgb: skyRgb, amount: asked.sky_amount, reach: asked.sky_reach, ...read, what: `${skyWords.none}. Nothing of the plate was changed for it, and the job went on.` };
    } else if (!skyLeft) {
      const lab = (v: unknown): number[] | null => (Array.isArray(v) && v.length === 3 && v.every(finite) && v[0] >= 0 && v[0] <= 100 && Math.abs(v[1]) <= 200 && Math.abs(v[2]) <= 200 ? (v as number[]) : null);
      const measured = lab(skySaid.measured_lab);
      const target = lab(skySaid.target_lab);
      const shift = Array.isArray(skySaid.shift_lab) && skySaid.shift_lab.length === 3 && skySaid.shift_lab.every(finite) ? (skySaid.shift_lab as number[]) : null;
      if (!measured || !target || !shift) return no("the report does not give the plate's own sky colour, the target and the shift as three numbers each. Nothing was filed.");
      const wantTarget = (maskInLabOf as (rgb: number[]) => number[])(skyRgb);
      if (target.some((v, i) => Math.abs(v - wantTarget[i]) > 0.05)) return no("the report's sky target is not the colour this mask-in asked for. Nothing was filed.");
      if (shift.some((v, i) => Math.abs(v - (target[i] - measured[i]) * (asked.sky_amount as number)) > 0.02)) return no("the report's sky shift is not the amount asked times (the target less the plate's own sky colour). Nothing was filed.");
      const touchedSaid = recordOf(skySaid.touched);
      const shares = (v: unknown): number[] | null => (Array.isArray(v) && v.length === frames && v.every((x) => finite(x) && x >= 0 && x <= 1) ? (v as number[]) : null);
      const share = shares(touchedSaid?.share);
      const full = shares(touchedSaid?.share_full);
      if (!share || !full || full.some((v, i) => v > share[i] + 1e-9)) return no("the report does not say, on every frame, the share of the plate's pixels the sky key touched and the share it took fully. Nothing was filed.");
      const middle = Math.floor((frames + 1) / 2);
      const measuredRgb = Array.isArray(skySaid.measured_rgb) && skySaid.measured_rgb.length === 3 && skySaid.measured_rgb.every((v) => finite(v) && v >= 0 && v <= 1) ? (skySaid.measured_rgb as number[]) : null;
      skyKept = {
        asked: true,
        applied: true,
        found: true,
        target_rgb: skyRgb,
        target_lab: target,
        amount: asked.sky_amount,
        reach: asked.sky_reach,
        measured_lab: measured,
        measured_rgb: measuredRgb,
        shift_lab: shift,
        ...read,
        how: "once for the render: on a few plate frames (the first, the middle and the last among them), the smooth part of the top 30% of the frame, the middle value of its lightness and of its two colour numbers (CIE Lab)",
        key: {
          distance: `sqrt(da^2 + db^2 + ${(MASK_IN_SKY as unknown as { lightness: number }).lightness} x dL^2) from the measured sky colour, in CIE Lab`,
          full_within: Number((skyLimits.inner * (asked.sky_reach as number)).toFixed(3)),
          none_at: asked.sky_reach,
          blur_px: Number(((skyLimits.blur * width) / 1080).toFixed(3)),
          what: "a key on colour alone, the same rule on every frame: not a shape found frame by frame",
        },
        touched: {
          what: `the share of the plate's pixels the key touched on every guide frame (a key of ${skyLimits.touched} or more: the pixel moved by a hundredth of the shift or more), and the share it took fully (a key of 1)`,
          share,
          share_full: full,
          share_at: { first: share[0], middle: share[middle - 1], last: share[frames - 1] },
          share_least: Math.min(...share),
          share_most: Math.max(...share),
        },
        what: skyWords.what,
        limits: [...MASK_IN_SKY_LIMITS],
      };
      skyOrder = [skyWords.order as string];
    }
  }
  const gainAsked = (maskInGainOn as (finish: Rec) => boolean)(asked);
  const gainSaid = recordOf(report.scene_gain);
  if (!gainSaid || typeof gainSaid.applied !== "boolean") return no("the report does not say whether the plate was brought to his white. Nothing was filed.");
  if (gainAsked && gainSaid.applied !== true) return no("this mask-in asked for the plate to be brought to his white, and the report does not say it was. Nothing was filed.");
  if (!gainAsked && gainSaid.applied !== false) return no("this mask-in asked for the plate as it was decoded, and the report says it was brought to his white. Nothing was filed.");
  const gainRgb = (maskInGainOf as (finish: Rec) => number[])(asked);
  const saidRgb = Array.isArray(gainSaid.rgb) ? gainSaid.rgb : [];
  if (saidRgb.length !== 3 || saidRgb.some((v, i) => !finite(v) || Math.abs(v - gainRgb[i]) > 1e-9)) return no("the report's gains on the plate are not the three this mask-in asked for. Nothing was filed.");
  const gainWords = (maskInGainWords as (finish: Rec, relit?: boolean) => Rec)(asked, relitRun);
  const shadowAsked = (maskInShadowOn as (finish: Rec) => boolean)(asked);
  const shadowSaid = recordOf(report.shadow);
  if (!shadowSaid || typeof shadowSaid.applied !== "boolean") return no("the report does not say whether his shadow was laid on the plate. Nothing was filed.");
  if (shadowAsked && shadowSaid.applied !== true) return no("this mask-in asked for his shadow on the plate, and the report does not say it was laid. Nothing was filed.");
  if (!shadowAsked && shadowSaid.applied !== false) return no("this mask-in asked for no shadow, and the report says his shadow was laid on the plate. Nothing was filed.");
  let shadowKept: Rec = { applied: false, strength: 0, soft_degrees: asked.shadow_soft };
  let shadowOrder: string[] = [];
  if (shadowAsked) {
    if (shadowSaid.strength !== asked.shadow || shadowSaid.soft_degrees !== asked.shadow_soft) return no("the report's shadow strength and sun width are not the two this mask-in asked for. Nothing was filed.");
    const sun = recordOf(shadowSaid.sun);
    const wantSun = bound.sun ?? null;
    if (!wantSun) return no("this mask-in asked for his shadow and AVT has no sun from the set's plan to hold the report to. Nothing was filed.");
    if (!sun || !finite(sun.elevation) || !finite(sun.azimuth) || Math.abs(sun.elevation - wantSun.elevation) > 1e-6 || Math.abs(sun.azimuth - wantSun.azimuth) > 1e-6) {
      return no(`the report's sun is not the set plan's (elevation ${wantSun.elevation}, azimuth ${wantSun.azimuth} degrees). Nothing was filed.`);
    }
    const caster = recordOf(shadowSaid.caster);
    if (caster?.what !== MASK_IN_SHADOW_CASTER) return no("the report does not say what cast his shadow: his front outline turned to face the sun. Nothing was filed.");
    // the caster is turned at most 90 degrees (his left stays his left), about a pivot on his card
    if (!finite(caster.turn_degrees) || Math.abs(caster.turn_degrees) > 90 + 1e-6) return no("the report does not say his caster was turned at most 90 degrees, so his shadow could be mirrored. Nothing was filed.");
    const pivot = recordOf(caster.pivot);
    const pivotAt = Array.isArray(pivot?.at) && pivot.at.length === 3 && pivot.at.every(finite) ? (pivot.at as number[]) : null;
    if (!pivot || !finite(pivot.share_across) || pivot.share_across < 0 || pivot.share_across > 1 || !pivotAt) return no("the report does not say where his caster was turned about (the middle of the lowest band of his matte). Nothing was filed.");
    // it falls on one flat ground plane at the height of his contact, and the guide's set is not in the pass
    const ground = recordOf(shadowSaid.ground);
    if (!ground || !finite(ground.z) || Math.abs(ground.z) > 1000 || !finite(ground.contact_share_down) || ground.contact_share_down < 0 || ground.contact_share_down > 1 || !finite(ground.reach) || ground.reach <= 0 || typeof ground.low_sun !== "boolean") {
      return no("the report does not say the height of the ground plane his shadow falls on (the height of his contact) and how it was found. Nothing was filed.");
    }
    if (shadowSaid.set_in_pass !== false) return no("the report does not say the guide's set was left out of the shadow pass. Nothing was filed.");
    const inShadow = recordOf(shadowSaid.in_shadow);
    const shadowPx = Array.isArray(inShadow?.px) && inShadow.px.length === frames && inShadow.px.every((v) => whole(v, 0, width * height)) ? (inShadow.px as number[]) : null;
    if (!shadowPx) return no("the report does not say, on every frame, how many pixels his shadow covers. Nothing was filed.");
    const darkest = Array.isArray(inShadow?.darkest) && inShadow.darkest.length === frames && inShadow.darkest.every((v) => finite(v) && v >= 0 && v <= (asked.shadow as number) + 5e-5) ? (inShadow.darkest as number[]) : null;
    if (!darkest) return no("the report does not say, on every frame, how much of the plate's light his shadow takes at its darkest (at most the shadow asked). Nothing was filed.");
    const present = shadowPx.map((v, n) => (v > 0 ? n + 1 : 0)).filter((n) => n > 0);
    const middle = Math.floor((frames + 1) / 2);
    const seconds = finite(shadowSaid.seconds) && shadowSaid.seconds >= 0 ? shadowSaid.seconds : null;
    const shadowWords = (maskInShadowWords as (finish: Rec, relit?: boolean) => Rec)(asked, relitRun);
    shadowKept = {
      applied: true,
      strength: asked.shadow,
      soft_degrees: asked.shadow_soft,
      what: shadowWords.what,
      sun: { elevation: wantSun.elevation, azimuth: wantSun.azimuth, from: MASK_IN_SUN_FROM },
      caster: {
        what: MASK_IN_SHADOW_CASTER,
        turned_to: finite(caster?.turned_to) ? caster.turned_to : null,
        card_heading: finite(caster?.card_heading) ? caster.card_heading : null,
        turn_degrees: caster.turn_degrees,
        pivot: { what: plain(pivot.what, 300), share_across: pivot.share_across, at: pivotAt },
      },
      ground: {
        what: plain(ground.what, 400),
        z: ground.z,
        how: plain(ground.how, 400),
        contact_share_down: ground.contact_share_down,
        reach: ground.reach,
        low_sun: ground.low_sun,
        ...(ground.low_sun === true ? { low_sun_words: plain(ground.low_sun_words, 300) } : {}),
      },
      set_in_pass: false,
      in_shadow: {
        what: `pixels of the frame where the factor is under ${MASK_IN_SHADOW_IN}: his outline takes more than half the sun's light there`,
        px: shadowPx,
        frames: present.length,
        frames_list: maskInRanges(present),
        px_at: { first: shadowPx[0], middle: shadowPx[middle - 1], last: shadowPx[frames - 1] },
        darkest,
        darkest_what: "on every frame, the share of the plate's light his shadow takes where it is darkest: shadow x (1 - the least factor)",
      },
      seconds,
      limits: [...MASK_IN_SHADOW_LIMITS],
    };
    shadowOrder = [`his shadow laid on the plate (${shadowWords.numbers}), in linear light`];
  } else if (shadowSaid.strength !== 0) {
    return no("the report's shadow says a strength this mask-in did not ask for. Nothing was filed.");
  }

  // ---- his shadow carried up to his base: said when this job asked for it, with the share it asked for and never more
  // rows than that share of the frame's width; not said when the job did not ask. It is a step on his shadow's factor.
  const baseAsked = (maskInShadowBaseOn as (finish: Rec) => boolean)(asked);
  const baseSaid = recordOf(shadowSaid.base);
  if (!baseAsked && shadowSaid.base !== undefined) return no("this mask-in did not ask for his shadow to be carried up to his base, and the report says something of it. Nothing was filed.");
  if (baseAsked) {
    if (!baseSaid || baseSaid.asked !== true || baseSaid.share !== asked.shadow_base || typeof baseSaid.applied !== "boolean") return no("the report's carry of his shadow up to his base is not the share this mask-in asked for. Nothing was filed.");
    if (!shadowAsked) {
      if (baseSaid.applied !== false) return no("this mask-in asked for no shadow, and the report says his shadow was carried up to his base. Nothing was filed.");
      shadowKept = { ...shadowKept, base: { asked: true, applied: false, share: asked.shadow_base, what: (maskInShadowBaseSaid as (finish: Rec, run: Rec | null, relit?: boolean) => string)(asked, null, relitRun) } };
    } else {
      // the most rows it may carry on any frame: the share of his shown width, and he is never wider than the frame
      const cap = Math.max(1, Math.round((asked.shadow_base as number) * width));
      const rows = Array.isArray(baseSaid.rows) && baseSaid.rows.length === frames && baseSaid.rows.every((v) => whole(v, 0, cap)) ? (baseSaid.rows as number[]) : null;
      const px = Array.isArray(baseSaid.px) && baseSaid.px.length === frames && baseSaid.px.every((v) => whole(v, 0, width * height)) ? (baseSaid.px as number[]) : null;
      const allowed = recordOf(baseSaid.rows_allowed);
      if (!rows || !px || !allowed || !whole(allowed.least, 0, cap) || !whole(allowed.most, allowed.least as number, cap)) {
        return no(`the report does not say, on every frame, how many rows his shadow was carried up to his base and over how many pixels, with at most ${cap} rows (shadow_base ${asked.shadow_base} of the frame's width). Nothing was filed.`);
      }
      if (rows.some((v) => v > (allowed.most as number))) return no("the report says his shadow was carried further up to his base than the most rows it says it may be. Nothing was filed.");
      const beyondSaid = recordOf(baseSaid.beyond);
      const beyond = Array.isArray(beyondSaid?.columns) && beyondSaid.columns.length === frames && beyondSaid.columns.every((v) => whole(v, 0, width)) ? (beyondSaid.columns as number[]) : null;
      if (!beyond) return no("the report does not say, on every frame, in how many columns of his base his shadow starts further under it than it may be carried. Nothing was filed.");
      // the columns the most rows left out of his base: his lower outline ending higher than that, with his shadow under it
      const higherSaid = recordOf(baseSaid.higher);
      const higher = Array.isArray(higherSaid?.columns) && higherSaid.columns.length === frames && higherSaid.columns.every((v) => whole(v, 0, width)) ? (higherSaid.columns as number[]) : null;
      if (!higher) return no("the report does not say, on every frame, in how many columns his lower outline ends higher above his lowest row than his shadow may be carried, with his shadow starting under it. Nothing was filed.");
      const on = px.map((v, n) => (v > 0 ? n + 1 : 0)).filter((n) => n > 0);
      if (baseSaid.applied !== on.length > 0) return no("the report says his shadow was carried up to his base where it counts no pixel of it, or the other way. Nothing was filed.");
      const rowsMost = Math.max(...rows);
      const rowsFrame = rows.indexOf(rowsMost) + 1;
      const there = whole(baseSaid.rows_allowed_there, rowsMost, allowed.most as number) ? baseSaid.rows_allowed_there : null;
      if (on.length && there === null) return no("the report does not say the most rows his shadow could be carried on the frame it was carried furthest. Nothing was filed.");
      const pxMost = Math.max(...px);
      const short = beyond.map((v, n) => (v > 0 ? n + 1 : 0)).filter((n) => n > 0);
      const above = higher.map((v, n) => (v > 0 ? n + 1 : 0)).filter((n) => n > 0);
      // read from the pixels counted, never from the worker's own list: the frames it skipped between frames it carried on
      const between = (maskInShadowBaseGaps as (px: number[]) => number[])(px);
      const middle = Math.floor((frames + 1) / 2);
      const rule = MASK_IN_SHADOW_BASE as unknown as { start: number; fell: number; steep: number; side: number; sideLeast: number; touched: number };
      shadowKept = {
        ...shadowKept,
        base: {
          asked: true,
          applied: on.length > 0,
          share: asked.shadow_base,
          what: (maskInShadowBaseSaid as (finish: Rec, run: Rec | null, relit?: boolean) => string)(asked, { rows_most: rowsMost, rows_most_frame: rowsFrame, rows_allowed_there: there, px_most: pxMost }, relitRun),
          rule: { start_share: rule.start, fell_share: rule.fell, steep_rows_a_column: rule.steep, side_share: rule.side, side_least_px: rule.sideLeast, touched: rule.touched, what: MASK_IN_SHADOW_BASE_RULE },
          frames: on.length,
          frames_list: maskInRanges(on),
          rows,
          rows_most: rowsMost,
          rows_most_frame: rowsFrame,
          rows_allowed_there: there,
          rows_allowed: { what: `the most rows it may carry on a frame: shadow_base x ${MASK_IN_SHADOW_BASE_WIDTH as string}, one at the least`, least: allowed.least, most: allowed.most },
          px,
          px_most: pxMost,
          px_at: { first: px[0], middle: px[middle - 1], last: px[frames - 1] },
          beyond: {
            what: "on every frame, in how many columns of his base his shadow starts further under it than the most rows: lit floor is left there",
            columns: beyond,
            frames: short.length,
            frames_list: maskInRanges(short),
            columns_most: Math.max(...beyond),
          },
          higher: {
            what: "on every frame, in how many columns his lower outline ends more than the most rows above his lowest row, and so was not taken for his base, with his shadow starting under it: lit floor is left there if that is his base; an arm held out over his shadow is counted too",
            columns: higher,
            frames: above.length,
            frames_list: maskInRanges(above),
            columns_most: Math.max(...higher),
          },
          gaps: { what: "the frames on which nothing was carried, between frames on which it was", frames: between.length, frames_list: maskInRanges(between) },
          limits: [...MASK_IN_SHADOW_BASE_LIMITS],
        },
      };
      if (on.length) shadowOrder = [(maskInShadowBaseWords as (finish: Rec, relit?: boolean) => Rec)(asked, relitRun).order as string, ...shadowOrder];
    }
  }
  const gainKept: Rec = gainAsked
    ? { applied: true, rgb: gainRgb, what: gainWords.what, chain: gainWords.chain, transfer: "sRGB to linear light, times the gain, back to sRGB, as crane_finish.py scene_to_his_white; kept in floating point until the frame is written" }
    : { applied: false, rgb: [1, 1, 1] };
  const gainOrder = gainAsked ? [`the plate brought to his white (${gainWords.numbers}), in linear light`] : [];

  // ---- the contact shadow: said when this job asked for it, with the strength it asked for, and not said when it did not
  const contactAsked = (maskInContactOn as (finish: Rec) => boolean)(asked);
  const contactSaid = recordOf(report.contact);
  if (!contactSaid || typeof contactSaid.applied !== "boolean") return no("the report does not say whether a contact shadow was laid on the plate. Nothing was filed.");
  if (!contactAsked && (contactSaid.applied !== false || contactSaid.asked === true)) return no("this mask-in asked for no contact shadow, and the report says one was asked for. Nothing was filed.");
  let contactKept: Rec = { asked: false, applied: false, strength: 0 };
  let contactOrder: string[] = [];
  if (contactAsked) {
    const contactWords = (maskInContactWords as (finish: Rec, relit?: boolean) => Rec)(asked, relitRun);
    if (contactSaid.asked !== true || contactSaid.strength !== asked.contact) return no("the report's contact shadow is not the strength this mask-in asked for. Nothing was filed.");
    const contactPx = perFrame(contactSaid.px, frames, (v): v is number => whole(v, 0, width * height));
    const reachSaid = recordOf(contactSaid.reach_px);
    if (!contactPx || !reachSaid || !whole(reachSaid.least, 0, width) || !whole(reachSaid.most, reachSaid.least as number, width)) return no("the report does not say, on every frame, how many pixels of the plate the contact shadow reached, and how far under his outline it goes. Nothing was filed.");
    const on = contactPx.map((v, n) => ((v as number) > 0 ? n + 1 : 0)).filter((n) => n > 0);
    if (contactSaid.applied !== on.length > 0) return no("the report's contact shadow says it was laid where it counts no pixel of it, or the other way. Nothing was filed.");
    const rule = MASK_IN_CONTACT as unknown as { low: number; reach: number; least: number };
    contactKept = {
      asked: true,
      applied: on.length > 0,
      strength: asked.contact,
      what: on.length ? contactWords.what : `a contact shadow was asked for (contact ${asked.contact}) and his lower outline is on no frame: it leaves the picture at the bottom, or he is not in it. Nothing of the plate was changed for it.`,
      rule: { low_share: rule.low, reach_share: rule.reach, least_px: rule.least, what: "in every column the lowest pixel of his matte (alpha 0.5 and up), where it lies in the lowest 12% of his matte's height and not on the frame's last row" },
      frames: on.length,
      frames_list: maskInRanges(on),
      px: contactPx,
      reach_px: { least: reachSaid.least, most: reachSaid.most },
      limits: [...MASK_IN_CONTACT_LIMITS],
    };
    if (on.length) contactOrder = [contactWords.order as string];
  }

  // ---- his take's light brought to the scene's (relight): said when this job named its passes, held to them, to the
  // look as it ran, to the set plan's sun and to its own proof; not said when the job did not ask.
  const relightAsked = bound.options.relight ?? null;
  const relightSaid = recordOf(report.relight);
  if (!relightSaid || typeof relightSaid.asked !== "boolean" || typeof relightSaid.applied !== "boolean") return no("the report does not say whether his take's light was brought to the scene's. Nothing was filed.");
  if (!relightAsked && (relightSaid.asked !== false || relightSaid.applied !== false)) return no("this mask-in asked for no relight, and the report says one was asked for. Nothing was filed.");
  let relightKept: Rec = { asked: false, applied: false };
  if (relightAsked) {
    if (relightSaid.asked !== true) return no("this mask-in asked for his take's light to be brought to the scene's, and the report does not say it was asked. Nothing was filed.");
    const passes = recordOf(relightSaid.passes);
    const passOf = (v: unknown, id: string) => {
      const f = recordOf(v);
      if (!f || typeof f.asset_id !== "string" || lower(f.asset_id) !== lower(id) || typeof f.sha256 !== "string" || !SHA256.test(f.sha256)) return null;
      // what the worker probed of the pass's file: its frame count, its rate and its picture size (the worker holds the count and the rate to his take's)
      if (!whole(f.frames, 1, 1_000_000) || !whole(f.width, 2, 16384) || !whole(f.height, 2, 16384) || !(f.fps === null || (finite(f.fps) && f.fps >= 1 && f.fps <= 1000))) return null;
      return { asset_id: lower(id), sha256: f.sha256, frames: f.frames, fps: f.fps as number | null, width: f.width, height: f.height };
    };
    const normalSaid = passOf(passes?.normal, relightAsked.normal_asset_id);
    const baseSaid = passOf(passes?.base_colour, relightAsked.base_colour_asset_id);
    if (!normalSaid || !baseSaid) return no("the worker did not say it read the two relight passes this mask-in names, with each pass's frame count, frame rate and picture size as it probed them. Nothing was filed.");
    if (normalSaid.frames !== baseSaid.frames || normalSaid.width !== baseSaid.width || normalSaid.height !== baseSaid.height) return no("the report's two relight passes are not the same length and size: they are one crop of one take. Nothing was filed.");
    const crop = Array.isArray(relightSaid.crop) ? relightSaid.crop : [];
    if (crop.length !== 4 || crop[0] !== relightAsked.crop_x || crop[1] !== relightAsked.crop_y || !whole(crop[2], 2, 16384) || !whole(crop[3], 2, 16384)) return no("the report's relight is not of the crop this mask-in gave. Nothing was filed.");
    // the crop's size is the passes' own picture size, and the report says so
    const passSize = Array.isArray(relightSaid.pass_size) ? relightSaid.pass_size : [];
    if (passSize.length !== 2 || passSize[0] !== crop[2] || passSize[1] !== crop[3] || normalSaid.width !== crop[2] || normalSaid.height !== crop[3]) return no("the report's relight does not give the passes' picture size as the size of the crop it used. Nothing was filed.");
    if (!finite(relightSaid.take_focal_px) || Math.abs(relightSaid.take_focal_px - relightAsked.take_focal_px) > 1e-9 || relightSaid.camera_frame !== relightAsked.camera_frame) return no("the report's relight was not worked out with the lens and the camera frame this mask-in gave. Nothing was filed.");
    const said = { passes: { normal: normalSaid, base_colour: baseSaid, from: "two video assets of the project, handed to the worker by AVT when it claimed the job" }, crop: crop as number[], pass_size: [crop[2], crop[3]] as number[], crop_from: "the corner (x, y) is the render's crop_x and crop_y; the size (w, h) is the passes' own picture size", take_focal_px: relightAsked.take_focal_px, camera_frame: relightAsked.camera_frame };
    if (relightSaid.applied !== true) {
      if (relightSaid.reason !== "too_few_pixels") return no("the report says the relight was not run and does not say it was for too few usable pixels on his head. Nothing was filed.");
      relightKept = { asked: true, applied: false, ...said, reason: "too_few_pixels", why: plain(relightSaid.why, 400), what: MASK_IN_NOT_RELIT_LINE, take_frames_written: 0 };
    } else {
      const look = (maskInRelightLook as (relight: Rec) => Rec)(relightAsked);
      const lookSaid = recordOf(relightSaid.look);
      const sameNumber = (a: unknown, b: unknown) => finite(a) && finite(b) && Math.abs(a - b) <= 1e-9;
      for (const [key, value] of Object.entries(look)) {
        const got = lookSaid?.[key];
        const ok = Array.isArray(value) ? Array.isArray(got) && got.length === 3 && (value as number[]).every((v, i) => sameNumber(got[i], v)) : sameNumber(got, value);
        if (!ok) return no(`the report's relight was not run with the ${key} this mask-in asked for. Nothing was filed.`);
      }
      const shade = recordOf(relightSaid.self_shade);
      if (!shade || !sameNumber(shade.strength, relightAsked.self_shade)) return no("the report's relight was not run with the self_shade this mask-in asked for. Nothing was filed.");
      // the sun: the set plan's own, and as the passes see it a direction whose height over the take's up is the plan's elevation
      const wantSun = bound.sun ?? null;
      if (!wantSun) return no("this mask-in asked for a relight and AVT has no sun from the set's plan to hold the report to. Nothing was filed.");
      const sunSaid = recordOf(relightSaid.sun);
      const vec = (v: unknown): number[] | null => (Array.isArray(v) && v.length === 3 && v.every(finite) && Math.abs(Math.hypot(v[0], v[1], v[2]) - 1) < 2e-3 ? (v as number[]) : null);
      const view = vec(sunSaid?.view);
      const upView = vec(sunSaid?.up_view);
      if (!sunSaid || !sameNumber(sunSaid.elevation, wantSun.elevation) || !sameNumber(sunSaid.azimuth, wantSun.azimuth) || !view || !upView) return no("the report's relight does not use the sun of the set's plan (its elevation and azimuth), turned into the take's view. Nothing was filed.");
      const height = view[0] * upView[0] + view[1] * upView[1] + view[2] * upView[2];
      if (Math.abs(height - Math.sin((wantSun.elevation * Math.PI) / 180)) > 4e-3) return no("the report's sun, as the take sees it, is not at the plan's elevation over the take's own up. Nothing was filed.");
      const sunWords = (maskInSunWords as (up: number[], sun: number[]) => string | null)(upView, view);
      if (!sunWords) return no("the report's sun, as the take sees it, does not read as a direction. Nothing was filed.");
      // how the camera on camera_frame stood to his card: three angles in degrees, measured by the worker
      const cameraSaid = recordOf(sunSaid.camera);
      const degrees = (v: unknown, most: number) => finite(v) && Math.abs(v) <= most;
      if (!cameraSaid || !degrees(cameraSaid.card_angle, 180) || (cameraSaid.card_angle as number) < 0 || !degrees(cameraSaid.tilt, 90) || !degrees(cameraSaid.roll, 90)) {
        return no("the report's relight does not say how the camera on its camera frame stood to his card (the angle off the card's front, the tilt and the roll). Nothing was filed.");
      }
      const proofSaid = recordOf(relightSaid.proof);
      if (!proofSaid || proofSaid.written_levels !== 0 || !whole(proofSaid.multiply_levels, 0, 1) || !whole(proofSaid.pixels, 1, 2_000_000_000) || !whole(proofSaid.take_frames, 1, frames)) {
        return no("the report's relight does not carry its proof: the relit take frames read back from disk 0 levels from the computed ones, and his take times the ratio on his solid pixels within 1 of 255. Nothing was filed.");
      }
      const ratioSaid = recordOf(relightSaid.ratio);
      if (!ratioSaid || !["min", "max", "mean", "largest_step", "step_median"].every((k) => finite(ratioSaid[k]) && (ratioSaid[k] as number) >= 0 && (ratioSaid[k] as number) <= 1000) || (ratioSaid.min as number) > (ratioSaid.mean as number) + 1e-6 || (ratioSaid.mean as number) > (ratioSaid.max as number) + 1e-6) {
        return no("the report's relight does not give the ratio's least, most and mean on his solid pixels, its largest step between neighbouring pixels and the step half of them stay under. Nothing was filed.");
      }
      // the ratio's mean on him on every take frame: the largest change from one frame to the next is worked out again here
      const framesSaid = recordOf(relightSaid.frames);
      const means = Array.isArray(framesSaid?.mean) ? framesSaid.mean : [];
      const meanFrames = Array.isArray(framesSaid?.take_frames) ? framesSaid.take_frames : [];
      if (!framesSaid || means.length < 1 || means.length > frames || means.length !== meanFrames.length || means.length > proofSaid.take_frames || !means.every((m) => finite(m) && m > 0 && m <= 1000) || !meanFrames.every((t, i) => whole(t, 1, 1_000_000) && (i === 0 || t > (meanFrames[i - 1] as number)))) {
        return no("the report's relight does not give the ratio's mean on him for the take frames it wrote (one for each frame that holds solid pixels of him). Nothing was filed.");
      }
      let change = 0;
      let changePair: (number | null)[] = [null, null];
      for (let i = 1; i < means.length; i++) {
        const step = (Math.abs((means[i] as number) - (means[i - 1] as number)) / (means[i - 1] as number)) * 100;
        if (step > change) [change, changePair] = [step, [meanFrames[i - 1] as number, meanFrames[i] as number]];
      }
      // the means are rounded to four places in the report, so the change worked out from them can sit a little off the worker's
      if (!finite(framesSaid.largest_change_pct) || Math.abs(framesSaid.largest_change_pct - change) > 0.05) return no("the report's relight gives a largest change of the ratio's mean from frame to frame that its own per-frame means do not give. Nothing was filed.");
      const saidPair = Array.isArray(framesSaid.largest_change_take_frames) && framesSaid.largest_change_take_frames.length === 2 && framesSaid.largest_change_take_frames.every((t) => t === null || whole(t, 1, 1_000_000)) ? (framesSaid.largest_change_take_frames as (number | null)[]) : changePair;
      // his highlights: solid pixels at full white only after the relight, as a share of his solid pixels
      const clippedSaid = recordOf(relightSaid.clipped);
      if (!clippedSaid || !whole(clippedSaid.pixels, 0, 2_000_000_000) || clippedSaid.solid_pixels !== proofSaid.pixels || clippedSaid.pixels > clippedSaid.solid_pixels) return no("the report's relight does not count the solid pixels it brought to full white. Nothing was filed.");
      const clippedPct = Math.round((clippedSaid.pixels / (clippedSaid.solid_pixels as number)) * 100_000) / 1000;
      const headSaid = recordOf(relightSaid.head_box);
      // one box for each sampled take frame (x0, y0, x1, y1 in pixels of his take's picture); a box this render gave is the same on each
      const boxOk = (b: unknown): b is number[] => Array.isArray(b) && b.length === 4 && b.every((v) => typeof v === "number" && Number.isFinite(v) && v >= -16384 && v <= 16384);
      const headPx = Array.isArray(headSaid?.take_px) && headSaid.take_px.length >= 1 && headSaid.take_px.length <= 8 && headSaid.take_px.every(boxOk) ? (headSaid.take_px as number[][]).map((b) => b.map((v) => Math.round(v))) : null;
      const headFrames = Array.isArray(headSaid?.take_frames) && headPx !== null && headSaid.take_frames.length === headPx.length && headSaid.take_frames.every((v) => whole(v, 1, 1_000_000)) ? (headSaid.take_frames as number[]) : null;
      const headGiven = Array.isArray(relightAsked.head_box) ? relightAsked.head_box : null;
      if (!headSaid || !headPx || !headFrames || (headGiven !== null && headPx.some((box) => headGiven.some((v, i) => v !== box[i])))) return no("the report's relight does not say which head box his room's light was read in, or it is not the one this mask-in gave. Nothing was filed.");
      const beyond = recordOf(relightSaid.outside_crop);
      const constants = recordOf(relightSaid.constants);
      const room = recordOf(relightSaid.room);
      const three = (v: unknown): number[] | null => (Array.isArray(v) && v.length === 3 && v.every(finite) ? (v as number[]) : null);
      if (!constants || !three(constants.white) || !finite(constants.exposure)) return no("the report's relight does not give the white hold and the exposure it set once for the clip. Nothing was filed.");
      if (!whole(relightSaid.take_frames_written, 1, 100_000)) return no("the report's relight does not say how many take frames it wrote. Nothing was filed.");
      // the sampled frames' numbers and his room's light: numbers only, with the two strings a frame's numbers may carry
      const STAT_NUMBERS = ["face_ratio", "face_px", "ratio_p01", "ratio_p10", "ratio_p50", "ratio_p90", "ratio_p99", "sun_reaches", "rolled_high", "rolled_low", "mean_before", "mean_after"];
      const FACE_FROM = ["his face in shade", "his head box out of the sun"];
      const statsSaid = Array.isArray(relightSaid.stats) ? relightSaid.stats : null;
      const statOk = (v: unknown) => {
        const row = recordOf(v);
        if (!row || !whole(row.take_frame, 1, 1_000_000) || !FACE_FROM.includes(row.face_from as string)) return false;
        const keys = Object.keys(row);
        return keys.length === STAT_NUMBERS.length + 2 && STAT_NUMBERS.every((k) => (k === "face_ratio" && row[k] === null) || (finite(row[k]) && Math.abs(row[k] as number) <= 1e9));
      };
      if (!statsSaid || statsSaid.length < 1 || statsSaid.length > 8 || !statsSaid.every(statOk)) return no("the report's relight carries something in its sampled frames' numbers (stats) that is not one of its numbers. Nothing was filed.");
      const stats = statsSaid.map((v) => {
        const row = v as Rec;
        return { take_frame: row.take_frame, face_from: row.face_from, ...Object.fromEntries(STAT_NUMBERS.map((k) => [k, row[k]])) };
      });
      const roomLight = Array.isArray(room?.light) && room.light.length === 3 && room.light.every((r) => Array.isArray(r) && r.length === 4 && r.every((v) => finite(v) && Math.abs(v) <= 1000)) ? (room.light as number[][]) : null;
      if (!room || !roomLight || !three(room.explained) || !three(room.kept_px)) return no("the report's relight does not give his room's light as numbers: three rows of four, with the share explained and the pixels kept. Nothing was filed.");
      relightKept = {
        asked: true,
        applied: true,
        ...said,
        what: (maskInRelitLine as (saturation: unknown) => string)(look.saturation),
        sun: {
          elevation: wantSun.elevation,
          azimuth: wantSun.azimuth,
          from: MASK_IN_SUN_FROM,
          view,
          up_view: upView,
          words: sunWords,
          computed_from: "the set plan's sun as a world direction, the guide's camera on the camera frame, and the ray through the middle of the passes' crop: computed, never typed",
          camera: {
            what: "the guide's camera on camera_frame, which stands for the take's camera: the angle between his card's front and the line from the card's middle to that camera (0 is square-on), how far it looks down (tilt; negative looks up) and how far it is rolled, in degrees. Measured by the worker.",
            card_angle: cameraSaid.card_angle,
            tilt: cameraSaid.tilt,
            roll: cameraSaid.roll,
          },
        },
        head_box: { from: headGiven ? (MASK_IN_FROM as unknown as Rec).given : "his matte", take_px: headPx, take_frames: headFrames, rule: headGiven ? "the box this render gave, in pixels of his take's picture" : "read off his matte inside the crop on each sampled frame: the top fifth of the matte's height, and the columns the matte holds there" },
        look,
        self_shade: { strength: relightAsked.self_shade, rule: "a pixel of him loses the sun when, stepping from it across the screen toward the sun, his matte goes on past a short gap; soft at its edge; on the sun's part of the light only", limit: MASK_IN_RELIGHT_LIMITS[2] },
        room: { explained: three(room.explained), kept_px: three(room.kept_px), light: roomLight },
        constants: { white: three(constants.white), exposure: constants.exposure, what: "the white hold (red, green, blue) and the exposure are set once for the clip" },
        ratio: { on: "his solid pixels, over the take frames the guide shows", min: ratioSaid.min, max: ratioSaid.max, mean: ratioSaid.mean, largest_step: ratioSaid.largest_step, largest_step_take_frame: whole(ratioSaid.largest_step_take_frame, 1, 100_000) ? ratioSaid.largest_step_take_frame : null, step_median: ratioSaid.step_median, step_median_what: "the change between two neighbouring solid pixels that half of the pairs stay under, on the worst take frame: how smooth the ratio is across him" },
        frames: {
          what: "the ratio's mean on his solid pixels on every take frame the guide shows, and the largest change from one take frame to the next, as a percentage of the earlier one (worked out by AVT from the means). The white hold and the exposure are the clip's; the ratio still follows the passes on each frame",
          take_frames: meanFrames as number[],
          mean: means as number[],
          largest_change_pct: Math.round(change * 100) / 100,
          largest_change_take_frames: change > 0 ? changePair : saidPair,
        },
        clipped: { what: "his solid pixels with a channel at full white after the relight that had none there before, over every take frame the guide shows, as a share of his solid pixels. Counted by the worker.", pixels: clippedSaid.pixels, solid_pixels: clippedSaid.solid_pixels, share_pct: clippedPct },
        stats,
        proof: {
          what: "on every take frame the guide shows: the relit file read back from disk against the picture that was computed (written_levels, has to be 0), and on his solid pixels against his take times the ratio worked out a second way (multiply_levels, at most 1 of 255: rounding). Measured by the worker; AVT holds the numbers and reads no pixel. The mask-in's own proof then holds the composite to this relit take.",
          written_levels: 0,
          multiply_levels: proofSaid.multiply_levels,
          pixels: proofSaid.pixels,
          take_frames: proofSaid.take_frames,
        },
        outside_crop: { take_frames: whole(beyond?.take_frames, 0, 100_000) ? beyond.take_frames : 0, most_px: whole(beyond?.most_px, 0, 2_000_000_000) ? beyond.most_px : 0, most_take_frame: whole(beyond?.most_take_frame, 1, 100_000) ? beyond.most_take_frame : null },
        notes: (Array.isArray(relightSaid.notes) ? relightSaid.notes : []).slice(0, 12).map((n) => plain(n, 400)).filter(Boolean),
        take_frames_written: relightSaid.take_frames_written,
        limits: [...MASK_IN_RELIGHT_LIMITS],
      };
      relightKept.warnings = (maskInRelightWarnings as (relight: Rec) => string[])(relightKept);
    }
  }
  const relit = relightKept.applied === true;

  // ---- matched to the scene: AVT's own record of where each number came from (maskInMatched, worked out again by the
  // caller from the row and the set as they are now), with what was measured on the plate added. Nothing of the
  // worker's own match record is kept.
  const matchSaid = recordOf(report.match);
  if (!matchSaid || typeof matchSaid.asked !== "boolean") return no("the report does not say whether this render was matched to the scene. Nothing was filed.");
  const matchAsked = bound.match ?? null;
  if ((matchAsked !== null) !== matchSaid.asked) return no(matchAsked ? "this mask-in asked to match the scene, and the report does not say it was matched. Nothing was filed." : "this mask-in did not ask to match the scene, and the report says it was matched. Nothing was filed.");
  let matchKept: Rec = { asked: false };
  if (matchAsked) {
    const upper = (words: string) => `${words[0].toUpperCase()}${words.slice(1)}.`;
    const warnings = (Array.isArray(matchAsked.warnings) ? matchAsked.warnings : []).filter((w): w is string => typeof w === "string");
    const skyFrom: Rec = { ...(recordOf(matchAsked.sky) ?? {}) };
    if (skyRule) {
      skyFrom.decision = { shifted: skyRule.shift, left: skyRule.left, apart: Number(skyRule.apart.toFixed(2)), chroma: Number(skyRule.chroma.toFixed(2)), apart_most: (MASK_IN_MATCH as unknown as { skyApart: number }).skyApart, reach: asked.sky_reach, words: skyRule.words };
      if (skyRule.left !== "within") warnings.push(upper(skyRule.words));
    } else if (skyAsked && skyKept.found === false) {
      warnings.push("The plate had no sky to read, so its sky could not be compared with the scene's and nothing of it was changed.");
    }
    if (relightAsked && !relit) warnings.push("A relight was asked for and his head box held too few usable pixels to read his room's light from: his take is laid with the light it was filmed in.");
    const measuredSky = skyMeasured ?? (Array.isArray(skyKept.measured_lab) ? (skyKept.measured_lab as number[]) : gainWorked?.found === true ? (gainWorked.plate_sky_lab as number[]) : null);
    // the scene gain, when it was worked out for this plate: the number that ran, and that it was computed
    const gainKeys = ["scene_gain_r", "scene_gain_g", "scene_gain_b"];
    const computed = gainWorked?.found === true;
    if (gainWorked && (gainWorked.found === false || gainWorked.clamped)) warnings.push(upper(String(gainWorked.words)));
    matchKept = {
      ...matchAsked,
      ...(gainWorked ? { gain: { ...(gainRule as Rec), ...gainWorked } } : {}),
      numbers: [...(Array.isArray(matchAsked.numbers) ? (matchAsked.numbers as Rec[]) : []).map((n) => (computed && gainKeys.includes(String(n?.name)) ? { ...n, value: gainWorked?.gain, from: (MASK_IN_FROM as unknown as Rec).computed } : n)), ...(measuredSky ? [{ name: "plate_sky_lab", value: measuredSky, from: (MASK_IN_FROM as unknown as Rec).plate }] : [])],
      sky: skyFrom,
      sun: recordOf(matchAsked.sun) ? { ...(matchAsked.sun as Rec), ...(relit ? { words: (relightKept.sun as Rec).words } : {}) } : null,
      warnings,
    };
  }

  // ---- a plate object drawn in front of him (occluder): said when this job named its matte, held to the asset, to
  // the plate's frame count, to the dilate and feather asked, and to the plain core it covered; not said otherwise.
  const occluderAsked = bound.options.occluder ?? null;
  // a report from a worker that knows no occluder says nothing of one: that is "none" when none was asked
  const occluderSaid = report.occluder === undefined && !occluderAsked ? { asked: false, applied: false } : recordOf(report.occluder);
  if (!occluderSaid || typeof occluderSaid.asked !== "boolean" || typeof occluderSaid.applied !== "boolean") return no("the report does not say whether an object of the plate was drawn in front of him (occluder). Nothing was filed.");
  if (!occluderAsked && (occluderSaid.asked !== false || occluderSaid.applied !== false)) return no("this mask-in asked for no occluder, and the report says one was used. Nothing was filed.");
  let occluderKept: Rec = { asked: false, applied: false };
  if (occluderAsked) {
    if (occluderSaid.asked !== true || occluderSaid.applied !== true) return no("this mask-in asked for an object of the plate to be drawn in front of him, and the report does not say it was. Nothing was filed.");
    const occRec = recordOf(rec.occluder);
    const occFile = fileSaid(occRec, occluderAsked.matte_asset_id);
    if (!occRec || !occFile) return no("the worker did not say it decoded the occluder matte this mask-in names");
    if (occRec.frames !== plateRec.frames || occluderSaid.frames !== plateRec.frames) return no(`the occluder matte has ${String(occRec.frames)} frames and the plate has ${String(plateRec.frames)}: it is paired with the plate by frame number. Nothing was filed.`);
    if (lower(String(occluderSaid.asset_id ?? "")) !== lower(occluderAsked.matte_asset_id)) return no("the report names another occluder matte than this mask-in asked for. Nothing was filed.");
    if (occluderSaid.dilate !== occluderAsked.dilate || !finite(occluderSaid.feather) || Math.abs((occluderSaid.feather as number) - occluderAsked.feather) > 1e-9) return no("the report's occluder was not dilated and feathered as this mask-in asked. Nothing was filed.");
    const covered = Array.isArray(occluderSaid.core_px_covered) && occluderSaid.core_px_covered.length === frames && occluderSaid.core_px_covered.every((v, n) => whole(v, 0, corePx[n] as number)) ? (occluderSaid.core_px_covered as number[]) : null;
    if (!covered) return no("the report does not say, on every frame, how many pixels of the core of his matte the occluder covered (never more than the core). Nothing was filed.");
    const at = (n: number) => ({ frame: n, pixels: covered[n - 1] });
    let mostN = 1;
    covered.forEach((v, i) => {
      if (v > (covered[mostN - 1] as number)) mostN = i + 1;
    });
    occluderKept = {
      asked: true,
      applied: true,
      asset_id: occFile.asset_id,
      sha256: occFile.sha256,
      verified: occFile.verified,
      frames: plateRec.frames,
      feather: occluderAsked.feather,
      dilate: occluderAsked.dilate,
      what: "the finished plate laid back over the finished frame through the occluder matte (dilated, then feathered), after the edge colour and the wrap, before the frame was written and the proof taken. Paired with the plate by frame number and resized with it.",
      core_px_covered: covered,
      covered: { first: at(1), middle: at(Math.floor((frames + 1) / 2)), last: at(frames), most: at(mostN) },
      covered_what: "pixels of the plain core of his matte (alpha exactly 1, eroded 3 px) where the occluder's alpha is over 0, a frame",
      proof: "the proof's core leaves out every pixel where the occluder's alpha is over 0: there the picture is the plate's object on purpose",
      warning: MASK_IN_OCCLUDER_WARNING,
    };
  }

  const pass = recordOf(report.card_pass);
  const timings = recordOf(report.timings);
  const names = (v: unknown) => (Array.isArray(v) ? v : []).slice(0, 80).map((n) => plain(n, 40).replace(/[^A-Za-z0-9 _.-]/g, "")).filter(Boolean);
  const others = ((Array.isArray(spec.people) ? spec.people : []) as Rec[]).filter((p) => p !== want).map((p) => plain(p.name, 40));
  const kept: Rec = {
    version: 1,
    kind: "mask-in",
    what_it_is: relit
      ? "his real take on one flat card, laid over a plate through the guide's camera, with his own pixels multiplied by a smooth light ratio first (relight). No model runs in this job and nothing of him is generated."
      : "his real take on one flat card, laid over a plate through the guide's camera. No model touches him and nothing of him is generated.",
    limits: [
      `${MASK_IN_LIMIT}. It is not a 3D figure.`,
      occluderAsked
        ? "only the plate object the occluder matte names is drawn in front of him, through a model's matte of the plate; anything else the plate has in front of where his card stands, he is laid over."
        : "nothing of the set is drawn in front of him: where the plate has something in front of where his card stands, he is laid over it.",
      relit
        ? "his take's light was brought to the scene's by a smooth ratio on his own pixels (relight), from a model of the scene's light and not from the plate: it is not graded to the plate, and which side the plate is lit from is still checked by eye."
        : "his take is laid as its asset holds it: this job does not relight or grade him to the plate.",
      "his take is sized and positioned to follow the camera, so its pixels are resampled once (card_resample), and the picture is the guide's size and no larger. The proof says the written pre-grain frames hold the card pass's pixels deep inside his matte; it does not say they are his take's untouched pixels.",
    ],
    rendered: true,
    frames,
    fps: MASK_IN_FPS,
    size: `${width}x${height}`,
    width,
    height,
    samples: whole(pass?.samples, 1, 64) ? pass.samples : null,
    engine: plain(pass?.engine, 40).replace(/[^A-Za-z0-9_]/g, ""),
    blender: plain(pass?.blender, 40).replace(/[^A-Za-z0-9_. -]/g, ""),
    inputs: {
      take: { ...takeSaid, frames: source.frames, fps: takeFps, colour: takeColour, ...(takeDerived ? { derived_from: { ...takeDerived, said_by: "the take's own asset row, read by AVT when the job was handed over" } } : {}) },
      matte: matteSaid,
      plate: plateSaid,
      options: bound.options,
      from: "three video assets of the project, handed to the worker by AVT when it claimed the job",
    },
    plate: plateKept,
    card_resample: {
      what: "his take is sized and positioned to follow the camera, so its pixels are resampled once, by the card pass. The frame is the guide's size and no larger.",
      times: 1,
      interpolation: MASK_IN_CARD.interpolation,
      filter_px: filters,
      filter_px_least: Math.min(...filters),
      filter_px_most: Math.max(...filters),
      filter_rule: `${MASK_IN_CARD.narrow} px where one pixel of his take covers one pixel of the frame or more; widening in a straight line to ${MASK_IN_CARD.wide} px at ${MASK_IN_CARD.wideAt} and under, where a narrow filter would let moire through`,
      output: `the frame is ${width} by ${height}, the guide's size: his take is never shown with more pixels than that`,
      shown_px_per_take_px: { first: scales[0], last: scales[frames - 1], at_widest_face: widest ? scales[widest.n - 1] : null, widest_face_frame: widest ? widest.n : null, least: shownScales.length ? Math.min(...shownScales) : null, most: shownScales.length ? Math.max(...shownScales) : null },
      measured: MASK_IN_CARD.measured,
    },
    camera: { interpolation: (spec.camera as Rec).interpolation ?? "linear", sensor: GUIDE_LIMITS.sensor, shake: shake ? { amplitude: shake.amplitude, seed: shake.seed ?? 0 } : null, keys: keyRows, at: ats, aim: aims, focal: focals },
    person: {
      name,
      kind: "take_card",
      limit: MASK_IN_LIMIT,
      at: want.at,
      heading: finite(want.heading) ? want.heading : 0,
      take: { start_frame: want.start_frame, count: want.count, frames: wantedTake, held_frames: maskInRanges(heldFrames), picture: { width: picture.width, height: picture.height } },
      card: { width: cardRec.width, height: cardRec.height, lit: false },
      quad_px: quads,
      head_px: heads,
      take_px_scale: scales,
      matte_box_px: boxes,
      absent_frames: maskInRanges(absent),
      angle: { degrees, from: "worked out by AVT from the rendered camera and the guide's own card", warn_past: GUIDE_LIMITS.cardWarnDegrees, warn_frames: maskInRanges(side), behind_frames: maskInRanges(behind), most: Math.max(...degrees) },
      face: {
        px,
        from: want.face_width !== undefined ? "the guide's own face_width" : "the head's outline in the take's matte",
        first: px[0],
        last: px[frames - 1],
        widest: widest ? widest.v : null,
        widest_frame: widest ? widest.n : null,
        limit: GUIDE_LIMITS.faceMinPx,
        under_frames: maskInRanges(under),
      },
    },
    sky: skyKept,
    scene_gain: gainKept,
    shadow: shadowKept,
    contact: contactKept,
    relight: relightKept,
    match: matchKept,
    matte: {
      used: (maskInMatteUsed as (finish: Rec, shapes: unknown) => string)(asked, shapesAsked),
      shapes: shapesKept,
      firmed: firmAsked
        ? { applied: true, floor: asked.matte_floor, ceiling: asked.matte_ceiling, rule: matteWords.rule, edge_line_at: matteWords.edge_line_at, edge_moves: matteWords.edge_moves, edge_moves_words: matteWords.edge_moves_words, floor_cuts: matteWords.floor_cuts, risk: matteWords.risk, head_still: firmHead }
        : { applied: false, floor: 0, ceiling: 1 },
      soft_edge: softEdge,
      solid_share: solid,
      least_solid_share: solidMeasured.length ? Math.min(...solidMeasured) : null,
      not_solid_frames: maskInRanges(thin),
      core_px: corePx,
      core: `alpha exactly 1${firmAsked ? " on the firmed matte" : ""}, eroded ${MASK_IN_CORE_ERODE_PX} px`,
      proof_core_px: deepPx,
      no_core_frames: maskInRanges(bare),
      cut_to_black: {
        what: "pixels of his soft edge (alpha 0.05 to 0.98) that are near black beside a body that is not: a take cut to black outside a hard outline, under a soft matte",
        px: cutPx,
        worst_share: Number(cutWorst.share.toFixed(4)),
        worst_frame: cutWorst.frame,
        dark: cutWorst.dark,
        edge: cutWorst.edge,
        warn_past: CUT_TO_BLACK_WARN,
      },
    },
    proof: {
      what: "the most the written pre-grain frames, read back from disk, differ from the card pass's frames rounded to 8 bits, on the deep core of his matte (alpha exactly 1, eroded past the reach of the outline finish), in 8-bit levels",
      levels: 0,
      has_to_be: 0,
      pixels: proof.pixels,
      // which matte the core is cut from. Firmed: the firmed matte's, which holds the whole deep core of the matte as it came
      core_alpha: firmAsked ? "firmed" : "as it came",
      pixels_as_it_came: firmAsked ? proofCame : proof.pixels,
      frames,
      core_erode_px: MASK_IN_CORE_ERODE_PX,
      erode_px: erode,
      erode_px_least: Math.min(...erode),
      erode_px_most: Math.max(...erode),
      erode_rule: "the reach of the outline finish inside his outline on that frame, taken upward, and 1 px more; never under 3. Edge colour reaches no pixel that is alpha 1. The wrap's band reaches the erosion of the edge band and its two blurs, at his size on screen. AVT works the least out again from this mask-in's finish and the reported scale, and refuses a proof taken nearer his outline.",
      finish_reach_px: reach,
      compared: "the written frame (8-bit, after the outline finish, before the grain) with the card pass's frame (16-bit, rounded to 8)",
      does_not_cover: ["the card pass itself, which resamples his take once (card_resample)", "the band nearer his outline, which the outline finish changes (finish.core_change)", "the film grain and the one encode, which follow"],
      measured_by: "the worker, on the pre-grain frames it wrote and read back from disk; AVT holds the report to the guide, the options and the erosion this finish needs, and reads no pixel",
      body: { levels: bodyLevels, frame: whole(body?.frame, 1, frames) ? body.frame : null },
    },
    finish: {
      settings: { ...asked },
      order: [...(shapesAsked.length ? [`his matte changed by ${shapesAsked.length} hand-given shape${shapesAsked.length === 1 ? "" : "s"} (${(maskInShapesWords as (shapes: unknown) => Rec)(shapesAsked).counted}), on his take's frames before the card pass`] : []), ...(relit ? ["his take's light brought to the scene's: his own pixels multiplied by a smooth ratio, on his take's frames before the card pass"] : []), ...skyOrder, ...gainOrder, ...shadowOrder, ...contactOrder, ...(firmAsked ? [`the soft edge of his matte firmed (${matteWords.numbers}), on every frame by itself`] : []), "card over plate (straight alpha)", "edge colour from inside", "light wrap on the edge band", ...(occluderAsked ? [`the finished plate laid back over him through the occluder matte (dilate ${occluderAsked.dilate} px, feather ${occluderAsked.feather} px)`] : []), "the frame written", "the proof, on the written frames", "film grain, once, last"],
      edge_colour: { px_of_take: asked.edge_colour, px_here: edgePx, applied: asked.edge_colour > 0 },
      edge_tween: { px_at_3840: asked.edge_tween, applied: false, why: "the chain's outline blend works across a held picture toward the next one; a card shows a new take frame on every guide frame. Nothing temporal is done to the matte." },
      wrap: { share: asked.wrap, applied: asked.wrap > 0 },
      core_change: {
        what: "what the outline finish changed inside the plain core of his matte (alpha exactly 1, eroded 3 px), on the written pre-grain frames against the card pass's: the most in 8-bit levels, on how many pixels, and how deep inside his outline",
        levels: coreChange.levels,
        frame: changed ? coreChange.frame : null,
        pixels: changed ? coreChange.pixels : 0,
        core_px: changed ? coreChange.core_px : 0,
        depth_px: changed ? coreChange.depth_px : 0,
        depth_frame: changed && whole(coreChange.depth_frame, 1, frames) ? coreChange.depth_frame : null,
        pixels_most: changed && whole(coreChange.pixels_most, 1, width * height) ? coreChange.pixels_most : null,
        pixels_most_frame: changed && whole(coreChange.pixels_most_frame, 1, frames) ? coreChange.pixels_most_frame : null,
      },
      grain: grainOn ? { applied: true, strength: asked.grain, size_px_at_3840: asked.grain_size, size_px_here: finite(grain?.size_px_here) ? grain.size_px_here : null, vignette: asked.vignette, once: true, last: true } : { applied: false },
      not_done: [...(firmAsked ? ["an erosion, a median, a hold, a freeze or a re-key of the matte (its soft edge WAS firmed by a remap of its alpha: matte.firmed says which way his outline moved)"] : ["a choke of the matte", "a firming of the soft edge of his matte"]), ...(relit ? ((maskInRelitSaturated as (relight: Rec) => boolean)(relightKept) ? [] : ["a grade of him to the plate (his take's light WAS brought to the scene's by a ratio on his own pixels: relight)"]) : ["a relight or a grade of him"]), "the scene's lens blur", "any step across time"],
    },
    occluder: occluderKept,
    left_out: names(others),
    stills: stills.map((s) => ({ label: s.label, frame: s.frame })),
    head_still: {
      frame: head.frame,
      box_px: headBox,
      width: headBox[2] - headBox[0],
      height: headBox[3] - headBox[1],
      face_px: px[head.frame - 1],
      take_px_scale: scales[head.frame - 1],
      resized: false,
      outline_touched: {
        file: MASK_IN_TOUCHED_STILL,
        what: "the same crop with every pixel the outline step touched marked magenta. There, edge pixels take the colour of his own neighbouring pixels: every pixel at or under alpha 0.98 next to his body, which is his outer edge and any part inside him his matte holds under 0.98 (an ear, an earring, glasses)",
        pixels: touched.pixels,
        pixels_inside: touched.pixels_inside,
        inside_means: "more than 6 take pixels from the outside of his matte: not his outer edge",
      },
    },
    stills_are: "the frames after the outline finish, before the grain and before any encode",
    timings: timings ? Object.fromEntries(["seconds", "a_frame"].filter((k) => finite(timings[k]) && (timings[k] as number) >= 0).map((k) => [k, timings[k]])) : {},
  };
  kept.his_pixels = (maskInHisPixels as (report: Rec) => Rec)(kept);
  const verdict = maskInVerdict(kept) as { tone: string; headline: string; lines: string[] };
  kept.warnings = verdict.lines;
  return {
    ok: true,
    value: { report: kept, frames, width, height, warnings: verdict.lines, headline: verdict.headline, proofPixels: proof.pixels, files: { clip: { sha256: clip.sha256, bytes: clip.bytes }, report: { sha256: reportFile.sha256, bytes: reportFile.bytes }, stills } },
  };
}

/** One line for the job's log: what was laid, the proof, and what there is to know about it. */
export function maskInSummary(name: string, result: MaskInResult): string {
  const who = plain(name, 80) || "the guide";
  return `Mask-in on ${who}: ${result.frames} frames at ${result.width} by ${result.height}. ${(maskInProofLine as (report: Rec) => string)(result.report)} ${result.warnings.length ? result.warnings.slice(0, 5).join(" ") : "Nothing to warn about."}`.slice(0, 1800);
}

/** The note on a mask-in's asset rows: what it is, and what it is not. */
export function maskInNote(name: string, what: string, result: { frames: number; width: number; height: number; report?: Rec }): string {
  const relit = recordOf(result.report?.relight)?.applied === true;
  return `Mask-in ${what}: ${plain(name, 80) || "a guide"}, ${result.frames} frames at ${result.width} by ${result.height} ($0, on the Studio; his real take on one flat card over a plate, through the guide's camera; ${relit ? "no model runs in this job" : "no model touches him"} and nothing of him is generated; his take resampled once, by the card pass; a draft, ${relit ? "his own pixels multiplied by a smooth light ratio toward the scene's light (relight, a test), not graded to the plate" : "not relit or graded to the plate"}, not selected, not judged)`;
}
