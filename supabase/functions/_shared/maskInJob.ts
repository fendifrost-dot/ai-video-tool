// Masking him in as a worker job (method "mask-in", SQL queue_mask_in).
//
// A mask-in lays the performer's real take over a plate through a saved shot guide's camera (mask_ins, SQL
// 20261211000000). The guide gives the camera move and where his take card stands; the plate is a video asset of
// the project, made elsewhere from the same move without him. His pixels are laid, never redrawn. It is his take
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
// row's own frame_map), the finish numbers the row asked for, and THE PROOF: inside the solid core of his matte
// the composite differs from his card by 0 levels, on at least one pixel. The report that is kept is built here
// from checked values, and what it means (which frames warn) is worked out here (maskIn.ts maskInVerdict).
//
// What this cannot check: that the pixels are right. The proof is the worker's own measurement. The worker is the
// owner's own machine running AVT's own code; AVT holds its report to the spec and reads the files' sizes back.
// No network. Used by edit-render-worker-api and tested in maskInJob.test.ts.
import { MASK_IN_FPS, maskInCardOf, maskInRanges, maskInStills, maskInVerdict, plateAssetIdOk, plateConform, validateMaskInOptions } from "./maskIn.ts";
import { GUIDE_LIMITS, guideSize, takeFramesOf, validateGuide } from "./shotGuide.ts";
import { GUIDE_TAKE_TYPES, cardAngle, heldCamera } from "./shotGuideJob.ts";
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

export type MaskInOptions = { frame_map: "index" | "nearest" | null; finish: Record<string, number>; note?: string };
export type MaskInBound = { guideId: string; shotId: string; specRevision: number; plateAssetId: string; options: MaskInOptions };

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
  return { ok: true, guideId: row.guide_id, shotId: row.shot_id, specRevision: row.spec_revision, plateAssetId: row.plate_asset_id as string, options: options.options };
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
const colourTag = (v: unknown) => (typeof v === "string" && /^[a-z0-9_-]{1,24}$/i.test(v) ? v : null);

/**
 * The worker's result, checked against the guide's own spec and the mask-in's own row. Anything it does not check
 * is not kept. `spec` is the checked guide, `bound` what the mask-in's row asked for (maskInMatchesJob).
 *
 * The report has to be of this guide at this guide's size; the camera on every frame where the keys put it; the
 * one take card by name, showing the take frame the spec gives on every guide frame; the take, the matte and the
 * plate by the asset ids the guide and the row name; the plate paired to the guide as plateConform pairs it, worked
 * out here from what the worker read of the plate and the row's own frame_map (a worker cannot pair it another
 * way); the finish numbers the row asked for; and the proof, which has to be 0 on at least one pixel. The angle
 * the card is seen from, the frames that warn and every sentence are worked out here.
 */
export function acceptMaskIn(raw: unknown, spec: Rec, bound: { plateAssetId: string; options: MaskInOptions }): { ok: true; value: MaskInResult } | Fail {
  const rec = recordOf(raw);
  if (!rec) return no("the worker sent no mask-in");
  const report = recordOf(rec.report);
  if (!report) return no("the mask-in has no report");
  if (!isJsonValue(report)) return no("the report holds something that is not plain data");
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
  const colour = recordOf(plateRec.colour);
  const plateKept = { ...conform, source: { ...plateSaid, from: "a video asset of the project, handed to the worker by AVT when it claimed the job" }, colour: { space: colourTag(colour?.space), range: colourTag(colour?.range) } };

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

  // ---- his matte, as it came: what was solid, and the core the proof was taken on
  const matte = recordOf(report.matte);
  const solid = perFrame(matte?.solid_share, frames, (v): v is number => finite(v) && v >= 0 && v <= 1);
  const corePx = Array.isArray(matte?.core_px) && matte.core_px.length === frames && matte.core_px.every((v) => whole(v, 0, width * height)) ? (matte.core_px as number[]) : null;
  if (!solid || !corePx) return no("the report does not give how solid his matte was, and the core's size, on every frame");
  const thin = solid.map((v, n) => (v !== null && 1 - v > NOT_SOLID_WARN ? n + 1 : 0)).filter((n) => n > 0);
  const bare = corePx.map((v, n) => (v === 0 && boxes[n] !== null ? n + 1 : 0)).filter((n) => n > 0);
  const solidMeasured = solid.filter((v): v is number => v !== null);

  // ---- the proof: 0, on at least one pixel, and the count is the sum of the cores
  const proof = recordOf(report.proof);
  if (!proof || proof.levels !== 0) return no(`the proof is not 0: inside the solid core of his matte the composite differs from his card by ${String(proof?.levels)} of 255 levels. His pixels there have to be his card's own. Nothing was filed.`);
  const coreTotal = corePx.reduce((sum, v) => sum + v, 0);
  if (!whole(proof.pixels, 1, Number.MAX_SAFE_INTEGER) || proof.pixels !== coreTotal) return no("the proof was not taken on the solid core the report gives: the count of pixels checked is not the sum of the cores, or it is none");
  if (!whole(proof.core_erode_px, 1, 64)) return no("the proof does not say how far the core was eroded");
  const body = recordOf(proof.body);
  const bodyLevels = whole(body?.levels, 0, 255) ? body.levels : null;

  // ---- the finish: the numbers this mask-in's row asked for, and what they moved inside the core
  const finish = recordOf(report.finish);
  const settings = recordOf(finish?.settings);
  const asked = bound.options.finish;
  for (const key of Object.keys(asked)) {
    if (!settings || !finite(settings[key]) || Math.abs(settings[key] - asked[key]) > 1e-9) return no(`the report's finish was not run with the ${key} this mask-in asked for (${asked[key]})`);
  }
  if (!settings || Object.keys(settings).length !== Object.keys(asked).length) return no("the report's finish has a setting this mask-in did not ask for");
  const coreChange = recordOf(finish?.core_change);
  if (!whole(coreChange?.levels, 0, 255)) return no("the report does not say what the outline finish changed inside the core");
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

  // ---- the files
  const files = recordOf(rec.files);
  if (!files) return no("the worker sent no record of the files it uploaded");
  const clip = fileOf(files.clip, "the mask-in's clip", MASK_IN_CLIP_MAX_BYTES);
  if (!clip.ok) return clip;
  const reportFile = fileOf(files.report, "the report file", MASK_IN_REPORT_FILE_MAX_BYTES);
  if (!reportFile.ok) return reportFile;
  const wantedStills = maskInStills(frames) as { label: string; frame: number | null }[];
  const gotStills = Array.isArray(files.stills) ? files.stills.map(recordOf) : [];
  if (gotStills.length !== wantedStills.length) return no("the worker did not upload the four stills");
  const stills: (FileRecord & { label: string; frame: number })[] = [];
  for (let i = 0; i < wantedStills.length; i++) {
    if (gotStills[i]?.label !== wantedStills[i].label) return no(`the ${wantedStills[i].label} still is missing or out of order`);
    const file = fileOf(gotStills[i], `the ${wantedStills[i].label} still`, MASK_IN_STILL_MAX_BYTES);
    if (!file.ok) return file;
    stills.push({ label: wantedStills[i].label, frame: wantedStills[i].frame ?? head.frame, sha256: file.sha256, bytes: file.bytes });
  }

  const pass = recordOf(report.card_pass);
  const timings = recordOf(report.timings);
  const names = (v: unknown) => (Array.isArray(v) ? v : []).slice(0, 80).map((n) => plain(n, 40).replace(/[^A-Za-z0-9 _.-]/g, "")).filter(Boolean);
  const others = ((Array.isArray(spec.people) ? spec.people : []) as Rec[]).filter((p) => p !== want).map((p) => plain(p.name, 40));
  const takeFps = finite(source.fps) && source.fps >= 1 && source.fps <= 1000 ? source.fps : null;
  const kept: Rec = {
    version: 1,
    kind: "mask-in",
    what_it_is: "his real take on one flat card, laid over a plate through the guide's camera. His pixels are laid, not redrawn.",
    limits: [
      `${MASK_IN_LIMIT}. It is not a 3D figure.`,
      "nothing of the set is drawn in front of him: where the plate has something in front of where his card stands, he is laid over it.",
      "his take is laid as its asset holds it: this job does not relight or grade him to the plate.",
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
      take: { ...takeSaid, frames: source.frames, fps: takeFps },
      matte: matteSaid,
      plate: plateSaid,
      options: bound.options,
      from: "three video assets of the project, handed to the worker by AVT when it claimed the job",
    },
    plate: plateKept,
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
    matte: {
      used: "as it came with the take: no temporal step, no choke, median, hold, freeze or re-key",
      solid_share: solid,
      least_solid_share: solidMeasured.length ? Math.min(...solidMeasured) : null,
      not_solid_frames: maskInRanges(thin),
      core_px: corePx,
      core: `alpha exactly 1, eroded ${proof.core_erode_px} px`,
      no_core_frames: maskInRanges(bare),
    },
    proof: {
      what: "the most the composite differs from his card inside the solid core of his matte, in 8-bit levels of the written picture, before the outline finish",
      levels: 0,
      has_to_be: 0,
      pixels: proof.pixels,
      frames,
      core_erode_px: proof.core_erode_px,
      measured_by: "the worker, on the frames it wrote; AVT holds the report to the guide and the options and reads no pixel",
      body: { levels: bodyLevels, frame: whole(body?.frame, 1, frames) ? body.frame : null },
    },
    finish: {
      settings: { ...asked },
      order: ["card over plate (straight alpha)", "the proof", "edge colour from inside", "light wrap on the edge band", "film grain, once, last"],
      edge_colour: { px_of_take: asked.edge_colour, px_here: edgePx, applied: asked.edge_colour > 0 },
      edge_tween: { px_at_3840: asked.edge_tween, applied: false, why: "the chain's outline blend works across a held picture toward the next one; a card shows a new take frame on every guide frame. Nothing temporal is done to the matte." },
      wrap: { share: asked.wrap, applied: asked.wrap > 0 },
      core_change: { levels: coreChange.levels, frame: whole(coreChange.frame, 1, frames) ? coreChange.frame : null },
      grain: grainOn ? { applied: true, strength: asked.grain, size_px_at_3840: asked.grain_size, size_px_here: finite(grain?.size_px_here) ? grain.size_px_here : null, vignette: asked.vignette, once: true, last: true } : { applied: false },
      not_done: ["a choke of the matte", "a relight or a grade of him", "the scene's lens blur", "any step across time"],
    },
    left_out: names(others),
    stills: stills.map((s) => ({ label: s.label, frame: s.frame })),
    head_still: { frame: head.frame, box_px: headBox, width: headBox[2] - headBox[0], height: headBox[3] - headBox[1], face_px: px[head.frame - 1], take_px_scale: scales[head.frame - 1], resized: false },
    stills_are: "the frames after the outline finish, before the grain and before any encode",
    timings: timings ? Object.fromEntries(["seconds", "a_frame"].filter((k) => finite(timings[k]) && (timings[k] as number) >= 0).map((k) => [k, timings[k]])) : {},
  };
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
  return `Mask-in on ${who}: ${result.frames} frames at ${result.width} by ${result.height}. Proof: 0 of 255 levels apart inside the solid core of his matte (${result.proofPixels} pixels). ${result.warnings.length ? result.warnings.slice(0, 5).join(" ") : "Nothing to warn about."}`.slice(0, 1800);
}

/** The note on a mask-in's asset rows: what it is, and what it is not. */
export function maskInNote(name: string, what: string, result: { frames: number; width: number; height: number }): string {
  return `Mask-in ${what}: ${plain(name, 80) || "a guide"}, ${result.frames} frames at ${result.width} by ${result.height} ($0, on the Studio; his real take on one flat card over a plate, through the guide's camera; his pixels laid, not redrawn; a draft, not relit or graded to the plate, not selected, not judged)`;
}
