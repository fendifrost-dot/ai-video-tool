// Building a set as a worker job (method "set-build", SQL queue_set_build).
//
// A built set is a film set modelled as real geometry in Blender from a plan stored with the project
// (built_sets.plan, plan format version 1). The job row carries the set's id and plan revision and nothing else:
// the plan is read from the set's own row, checked again here, and handed to the worker. The worker builds every
// object, saves the scene, renders a check still from each named view and a check clip of each orbit, and counts
// on every frame the pixels where the camera saw no object and no sky (void). A set is complete only when no
// frame shows void and none was taken from inside an object. At the end the worker API files
// what was uploaded and fills in the built_sets row. Everything the API trusts comes from the job row or from the
// database; the worker's own words are only counts, and those are checked here. What the counts mean is worked
// out here from the numbers (setPlan.ts voidVerdict), never taken from the worker. No network. Used by
// edit-render-worker-api and tested in builtSet.test.ts.
import { LIMITS, TEXTURE_BUCKET, TEXTURE_FIELDS, TEXTURE_TYPES, imageAssetIds, storagePathOk, textureBudget as weighTextures, textureOwnedBy, texturePathOk, texturePaths, validatePlan, voidVerdict } from "./setPlan.ts";

export const SET_BUILD_METHOD = "set-build";
/** What a worker says in `can` when its code knows this job. An older worker is not handed one. */
export const SET_BUILD_CAN = "set_build";
/** What a worker says in `can` when it downloads a plan's texture files. A plan that names one goes to no other. */
export const SET_TEXTURES_CAN = "set_textures";
/** What a worker says in `can` when it downloads a plan's image assets (kind image, camera projection). */
export const SET_IMAGES_CAN = "set_images";
export { TEXTURE_BUCKET };
/** The most one texture file may weigh. The worker stops a download that passes it. */
export const TEXTURE_MAX_BYTES: number = LIMITS.textureBytes;
/** Check clips play at this rate (the worker's review file rate). */
export const ORBIT_FPS = 24;
export const REPORT_MAX_CHARS = 200_000;
export const BLEND_MAX_BYTES = 1024 * 1024 * 1024;
export const STILL_MAX_BYTES = 64 * 1024 * 1024;
export const CLIP_MAX_BYTES = 512 * 1024 * 1024;
export const REPORT_FILE_MAX_BYTES = 4 * 1024 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;

type Fail = { ok: false; error: string };
type Rec = Record<string, unknown>;

const lower = (v: string) => v.toLowerCase();
const recordOf = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const whole = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const plain = (v: unknown, max: number): string => String(v ?? "").replace(/\p{Cc}+/gu, " ").trim().slice(0, max);

export function isSetBuild(row: { job_kind?: unknown; settings?: unknown } | null | undefined): boolean {
  if (!row || row.job_kind !== "blender") return false;
  return (recordOf(row.settings) ?? {}).method_id === SET_BUILD_METHOD;
}

export type SetBuildJob = { setId: string; planRevision: number; preview: boolean };

/** The set and the plan revision a build job names, read from the row and from nowhere else. */
export function setBuildJob(settings: unknown): ({ ok: true } & SetBuildJob) | Fail {
  const rec = recordOf(settings) ?? {};
  if (typeof rec.set_id !== "string" || !UUID.test(rec.set_id)) return { ok: false, error: "the job names no set" };
  if (!whole(rec.plan_revision, 1, 2_000_000_000)) return { ok: false, error: "the job names no plan revision" };
  // anything but an outright false is a preview: the small size is the default
  return { ok: true, setId: rec.set_id, planRevision: rec.plan_revision, preview: rec.preview !== false };
}

export type BuiltSetRow = {
  id?: unknown;
  name?: unknown;
  status?: unknown;
  plan?: unknown;
  plan_revision?: unknown;
  last_job_id?: unknown;
  built_revision?: unknown;
  blend_path?: unknown;
};

/**
 * Whether this job is the one that builds this set, at the plan the set holds now. A built_sets row is written
 * only by the SQL doors, which put the job's id on it; a job row can be made by a client. So the job runs only
 * when the set it names names it back. A plan saved again since the job was queued is a different plan: the job
 * stops and says so. A plan that does not pass its check is not handed to a worker.
 */
export function setMatchesJob(set: BuiltSetRow | null | undefined, jobId: string, named: SetBuildJob): { ok: true; name: string; plan: Rec } | Fail {
  if (!set || typeof set.id !== "string") return { ok: false, error: "the set this job builds was not found: it may have been deleted" };
  if (typeof set.last_job_id !== "string" || lower(set.last_job_id) !== lower(jobId)) return { ok: false, error: "this job is not the one that builds its set" };
  if (set.plan_revision !== named.planRevision) {
    return { ok: false, error: `the plan was saved again after this build was queued (the job is for revision ${named.planRevision}, the plan is at revision ${String(set.plan_revision)}). Build the set again.` };
  }
  if (set.status === "complete" || set.status === "incomplete") return { ok: false, error: "this set is already built at this plan revision; press Build to build it again" };
  if (set.status === "failed") return { ok: false, error: "this build has already been marked failed; press Build to build the set again" };
  const plan = recordOf(set.plan);
  if (!plan) return { ok: false, error: "the set has no plan" };
  const checked = validatePlan(plan);
  if (!checked.ok) return { ok: false, error: `the plan does not pass its check: ${checked.errors.slice(0, 3).join("; ")}. Change the plan on Setup, save it and build again.` };
  return { ok: true, name: typeof set.name === "string" ? set.name : "", plan };
}

/** `complete` sent twice: the set is already filled in by this very job, at this revision. */
export function setAlreadyFiled(set: BuiltSetRow | null | undefined, jobId: string, named: SetBuildJob): boolean {
  return (
    !!set &&
    typeof set.last_job_id === "string" &&
    lower(set.last_job_id) === lower(jobId) &&
    (set.status === "complete" || set.status === "incomplete") &&
    set.built_revision === named.planRevision &&
    typeof set.blend_path === "string" &&
    set.blend_path.length > 0
  );
}

/**
 * What a plan's texture files weigh as the scene file packs them (a file used as colour and as data twice), from
 * the size Storage records for each, or the sentence that stops the build: a file with no size, one past
 * TEXTURE_MAX_BYTES, or a total past LIMITS.textureBytesTotal. The rule is setPlan.ts textureBudget; this gives
 * it a type the callers can narrow.
 */
export function textureBudget(plan: Rec, sizes: Record<string, number>): { ok: true; bytes: number } | Fail {
  const got = weighTextures(plan, sizes);
  if (got.ok === true && typeof got.bytes === "number") return { ok: true, bytes: got.bytes };
  return { ok: false, error: typeof got.error === "string" && got.error ? got.error : "the plan's texture files could not be weighed. Build the set again." };
}
/**
 * The texture files this job's worker may read: the ones the plan's pbr materials name, each once, and every one
 * of them inside the job's own user's folder for the job's own project (<user id>/<project id>/...) in
 * TEXTURE_BUCKET. This is the check that decides what gets signed. `userId` and `projectId` come from the job
 * row, never from the worker and never from the plan, so a plan cannot name another user's file, another
 * project's, or a file in another bucket: a file that is not this job's own stops the build and is named.
 */
export function setTextureFiles(plan: Rec, owner: { userId: string; projectId: string }): { ok: true; paths: string[] } | Fail {
  // a path that is not written as a texture file's path is refused here, by name, not left out and unsigned
  for (const [name, raw] of Object.entries(recordOf(plan.materials) ?? {})) {
    const mat = recordOf(raw);
    if (!mat || mat.kind !== "pbr") continue;
    for (const key of TEXTURE_FIELDS as string[]) {
      if (mat[key] !== undefined && !texturePathOk(mat[key])) {
        return { ok: false, error: `material ${objectName(name) || "unnamed"}: its ${key} is not written as a texture file's path (<your user id>/<this project's id>/.../<name>.jpg, .jpeg or .png, with no folder named "." or ".."). Change it in the plan, save it and build again.` };
      }
    }
  }
  const paths = texturePaths(plan);
  if (paths.length > LIMITS.textures) return { ok: false, error: `the plan names ${paths.length} texture files; ${LIMITS.textures} is the most one build reads` };
  for (const path of paths) {
    if (!textureOwnedBy(path, owner.userId, owner.projectId)) {
      return { ok: false, error: `texture file ${path} is not in this project's own folder. A build reads only files under <your user id>/<this project's id>/ in the ${TEXTURE_BUCKET} bucket. Put the file there, name that path in the plan, save it and build again.` };
    }
  }
  return { ok: true, paths };
}

/**
 * Whether a stored path is a picture this user's build may read. The path has to sit in the user's own folder
 * (`<user id>/...`) and end as a JPEG or PNG. It does not have to sit in this project's folder: an image asset
 * owned by the same user may live under another of that user's projects. Another user's folder is refused.
 */
export function imagePathOwnedBy(path: unknown, userId: string): boolean {
  if (!storagePathOk(path) || typeof userId !== "string" || !userId) return false;
  const parts = String(path).split("/");
  if (parts.length < 2 || parts[0] !== userId || parts.includes(".")) return false;
  const lowerPath = String(path).toLowerCase();
  return (TEXTURE_TYPES as string[]).some((ending) => lowerPath.endsWith(ending) && lowerPath.length > ending.length && !lowerPath.endsWith(`/${ending}`));
}

export type ImageAssetRow = {
  id?: unknown;
  user_id?: unknown;
  project_id?: unknown;
  asset_type?: unknown;
  file_url?: unknown;
  metadata_json?: unknown;
};

/**
 * The image assets this job's worker may read: every id the plan names, each owned by the job's user, each a
 * picture. The storage path may sit outside this project's folder. Ownership is checked on the row's user_id
 * and again on the path's first folder. `rows` are the project_assets rows looked up by those ids with the
 * job's user as a filter. Nothing is signed here.
 */
export function setImageAssets(
  plan: Rec,
  rows: ImageAssetRow[] | null | undefined,
  owner: { userId: string; projectId: string },
  bucketOf: (row: { asset_type: string | null; metadata_json: unknown }) => string,
): { ok: true; assets: { assetId: string; path: string; bucket: string; key: string }[] } | Fail {
  const ids = imageAssetIds(plan);
  if (ids.length + texturePaths(plan).length > LIMITS.textures) {
    return { ok: false, error: `the plan names ${texturePaths(plan).length} texture files and ${ids.length} image assets; ${LIMITS.textures} is the most one build reads` };
  }
  const rowOf = (id: string) => (rows ?? []).find((r) => typeof r?.id === "string" && lower(r.id) === id) ?? null;
  const assets: { assetId: string; path: string; bucket: string; key: string }[] = [];
  for (const id of ids) {
    const row = rowOf(id);
    if (!row || typeof row.id !== "string") return { ok: false, error: `image asset ${id} was not found. Name a picture asset this account owns, save the plan and build again.` };
    if (row.user_id !== owner.userId) return { ok: false, error: `image asset ${id} is not this account's. A build reads only pictures this user owns.` };
    const path = typeof row.file_url === "string" ? row.file_url : "";
    if (!imagePathOwnedBy(path, owner.userId)) {
      return { ok: false, error: `image asset ${id} is not a JPEG or PNG in this account's Storage folder. Upload the picture, name that asset in the plan, save it and build again.` };
    }
    const assetType = typeof row.asset_type === "string" ? row.asset_type : "";
    if (assetType === "audio" || assetType === "reference_video" || assetType.endsWith("_video")) {
      return { ok: false, error: `image asset ${id} is not a picture. An image material and a camera projection each name a still.` };
    }
    const bucket = bucketOf({ asset_type: assetType || null, metadata_json: row.metadata_json ?? null });
    if (bucket !== TEXTURE_BUCKET && bucket !== "project-references") {
      return { ok: false, error: `image asset ${id} is in a bucket a set build is not handed (${bucket}). Put the picture in project-references.` };
    }
    assets.push({ assetId: id, path, bucket, key: `asset:${id}` });
  }
  return { ok: true, assets };
}

/** The plan's materials that are drawn from picture files, by name: a pbr material that names a base_colour. */
export function texturedMaterials(plan: Rec): { name: string; scale: number; files: Record<string, string> }[] {
  const out: { name: string; scale: number; files: Record<string, string> }[] = [];
  for (const [name, raw] of Object.entries(recordOf(plan.materials) ?? {})) {
    const mat = recordOf(raw);
    if (!mat || (mat.kind !== "pbr" && mat.kind !== "image")) continue;
    if (mat.kind === "image") {
      if (typeof mat.asset_id !== "string") continue;
      const files: Record<string, string> = { asset_id: String(mat.asset_id).toLowerCase() };
      if (typeof mat.roughness_asset_id === "string") files.roughness_asset_id = mat.roughness_asset_id.toLowerCase();
      out.push({ name, scale: typeof mat.scale === "number" ? mat.scale : 1, files });
      continue;
    }
    if (typeof mat.base_colour !== "string") continue;
    const files: Record<string, string> = {};
    for (const key of TEXTURE_FIELDS as string[]) if (typeof mat[key] === "string") files[key] = mat[key] as string;
    out.push({ name, scale: typeof mat.scale === "number" ? mat.scale : 1, files });
  }
  return out;
}

export type SetBuildPaths = {
  folder: string;
  blend: string;
  report: string;
  views: { name: string; path: string }[];
  orbits: { name: string; path: string; frames: number }[];
};

/**
 * Where one build's files live in the output bucket. One folder per job, so a later build never writes over a
 * file an asset row points at. The names come from the plan, which has been checked: letters, digits, dot, dash,
 * underscore.
 */
export function setBuildPaths(userId: string, projectId: string, setId: string, jobId: string, plan: Rec): SetBuildPaths {
  const folder = `${userId}/${projectId}/sets/${setId}/${jobId}`;
  const named = (list: unknown) => (Array.isArray(list) ? list : []).map(recordOf).filter((v): v is Rec => !!v && typeof v.name === "string" && NAME.test(v.name));
  return {
    folder,
    blend: `${folder}/set.blend`,
    report: `${folder}/report.json`,
    views: named(plan.views).map((v) => ({ name: v.name as string, path: `${folder}/view_${v.name as string}.png` })),
    orbits: named(plan.orbits).map((o) => ({ name: o.name as string, path: `${folder}/orbit_${o.name as string}.mp4`, frames: whole(o.frames, 1, 100_000) ? o.frames : 0 })),
  };
}

export type FileRecord = { sha256: string; bytes: number };
export type SetBuildResult = {
  report: Rec;
  complete: boolean;
  words: string;
  voidPixels: number;
  frames: number;
  files: { blend: FileRecord; report: FileRecord; views: (FileRecord & { name: string })[]; orbits: (FileRecord & { name: string; frames: number })[] };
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
  if (!rec) return { ok: false, error: `the worker sent no record of ${what}` };
  if (typeof rec.sha256 !== "string" || !SHA256.test(rec.sha256)) return { ok: false, error: `${what} has no sha256` };
  if (!whole(rec.bytes, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, error: `${what} has no size` };
  if (rec.bytes > maxBytes) return { ok: false, error: `${what} is ${Math.round(rec.bytes / 1048576)} MB; it may be ${Math.round(maxBytes / 1048576)} MB` };
  return { ok: true, sha256: rec.sha256, bytes: rec.bytes };
}

/** A plan object's name as the worker gave it, or "" when it is not one. Shown to a person, so it is held to a name. */
const objectName = (v: unknown): string => (typeof v === "string" && NAME.test(v) ? v : "");

/**
 * The worker's result, checked against the set's own plan. Anything it does not check is not kept as a count.
 *
 * Every view and orbit the plan names must be there, by name and in the plan's order, with counts that add up:
 * a frame's object, sky and void pixels are its whole picture. The verdict (complete, or incomplete with the
 * frames) is worked out here from those counts.
 */
export function acceptSetBuild(raw: unknown, plan: Rec): { ok: true; value: SetBuildResult } | Fail {
  const rec = recordOf(raw);
  if (!rec) return { ok: false, error: "the worker sent no set" };
  const report = recordOf(rec.report);
  if (!report) return { ok: false, error: "the build has no report" };
  if (!isJsonValue(report)) return { ok: false, error: "the report holds something that is not plain data" };
  const reportText = JSON.stringify(report);
  if (reportText.length > REPORT_MAX_CHARS) return { ok: false, error: `the report is ${reportText.length} characters; it may be ${REPORT_MAX_CHARS}` };
  if (report.rendered !== true) return { ok: false, error: "the build was not rendered, so no frame was counted" };
  const scene = recordOf(report.scene);
  if (!scene || !whole(scene.objects, 1, 1_000_000)) return { ok: false, error: "the report does not say how many objects were built" };

  const planViews = (Array.isArray(plan.views) ? plan.views : []).map(recordOf);
  const planOrbits = (Array.isArray(plan.orbits) ? plan.orbits : []).map(recordOf);
  const gotViews = Array.isArray(report.views) ? report.views.map(recordOf) : [];
  const gotOrbits = Array.isArray(report.orbits) ? report.orbits.map(recordOf) : [];
  if (gotViews.length !== planViews.length) return { ok: false, error: `the report counts ${gotViews.length} views; the plan names ${planViews.length}` };
  if (gotOrbits.length !== planOrbits.length) return { ok: false, error: `the report counts ${gotOrbits.length} orbits; the plan names ${planOrbits.length}` };

  const sized = (v: Rec, who: string): { ok: true; width: number; height: number; pixels: number } | Fail => {
    if (!whole(v.width, 2, 8192) || !whole(v.height, 2, 8192)) return { ok: false, error: `${who} has no frame size` };
    if (v.pixels !== v.width * v.height) return { ok: false, error: `${who} does not count every pixel of its ${v.width} by ${v.height} frame` };
    return { ok: true, width: v.width, height: v.height, pixels: v.pixels as number };
  };

  const views: Rec[] = [];
  for (let i = 0; i < planViews.length; i++) {
    const want = planViews[i]?.name;
    const got = gotViews[i];
    if (!got || typeof want !== "string" || got.name !== want) return { ok: false, error: `the report's view ${i + 1} is not the plan's view ${String(want)}` };
    const size = sized(got, `view ${want}`);
    if (!size.ok) return size;
    if (!whole(got.object, 0, size.pixels) || !whole(got.sky, 0, size.pixels) || !whole(got.void, 0, size.pixels) || got.object + got.sky + got.void !== size.pixels) {
      return { ok: false, error: `view ${want}: its object, sky and void pixels do not add up to its picture` };
    }
    views.push({ name: want, width: size.width, height: size.height, pixels: size.pixels, object: got.object, sky: got.sky, void: got.void, void_share: got.void / size.pixels, inside: objectName(got.inside) });
  }

  const orbits: Rec[] = [];
  for (let i = 0; i < planOrbits.length; i++) {
    const want = planOrbits[i]?.name;
    const frames = planOrbits[i]?.frames;
    const got = gotOrbits[i];
    if (!got || typeof want !== "string" || got.name !== want) return { ok: false, error: `the report's orbit ${i + 1} is not the plan's orbit ${String(want)}` };
    if (!whole(frames, 1, 100_000) || got.frames !== frames) return { ok: false, error: `orbit ${want}: the report counts ${String(got.frames)} frames; the plan asks for ${String(frames)}` };
    const size = sized(got, `orbit ${want}`);
    if (!size.ok) return size;
    if (!Array.isArray(got.void_frames) || got.void_frames.length > frames) return { ok: false, error: `orbit ${want}: the report does not list its void frames` };
    const voidFrames: { frame: number; void: number; void_share: number }[] = [];
    let last = 0;
    for (const item of got.void_frames) {
      const f = recordOf(item);
      if (!f || !whole(f.frame, last + 1, frames) || !whole(f.void, 1, size.pixels)) return { ok: false, error: `orbit ${want}: a void frame is out of order, out of range or counts no void` };
      last = f.frame;
      voidFrames.push({ frame: f.frame, void: f.void, void_share: f.void / size.pixels });
    }
    const insideRaw = got.inside_frames === undefined || got.inside_frames === null ? [] : got.inside_frames;
    if (!Array.isArray(insideRaw) || insideRaw.length > frames) return { ok: false, error: `orbit ${want}: the list of frames inside an object does not read` };
    const insideFrames: { frame: number; object: string }[] = [];
    last = 0;
    for (const item of insideRaw) {
      const f = recordOf(item);
      if (!f || !whole(f.frame, last + 1, frames)) return { ok: false, error: `orbit ${want}: a frame inside an object is out of order or out of range` };
      last = f.frame;
      insideFrames.push({ frame: f.frame, object: objectName(f.object) || "an object" });
    }
    const worst = voidFrames.reduce<{ frame: number; void: number; void_share: number } | null>((a, b) => (!a || b.void > a.void ? b : a), null);
    orbits.push({ name: want, frames, width: size.width, height: size.height, pixels: size.pixels, void_pixels: voidFrames.reduce((sum, f) => sum + f.void, 0), void_frames: voidFrames, worst, inside_frames: insideFrames });
  }

  const listed = (v: unknown): { name: string; why: string }[] =>
    (Array.isArray(v) ? v : [])
      .slice(0, 600)
      .map(recordOf)
      .filter((s): s is Rec => !!s)
      .map((s) => ({ name: objectName(s.name) || "unnamed", why: plain(s.why, 120) }));

  const files = recordOf(rec.files);
  if (!files) return { ok: false, error: "the worker sent no record of the files it uploaded" };
  const blend = fileOf(files.blend, "the scene file", BLEND_MAX_BYTES);
  if (!blend.ok) return blend;
  const reportFile = fileOf(files.report, "the report file", REPORT_FILE_MAX_BYTES);
  if (!reportFile.ok) return reportFile;
  const fileViews = Array.isArray(files.views) ? files.views.map(recordOf) : [];
  const fileOrbits = Array.isArray(files.orbits) ? files.orbits.map(recordOf) : [];
  if (fileViews.length !== views.length || fileOrbits.length !== orbits.length) return { ok: false, error: "the worker did not upload one still for every view and one clip for every orbit" };
  const viewFiles: (FileRecord & { name: string })[] = [];
  for (let i = 0; i < views.length; i++) {
    const name = views[i].name as string;
    if (fileViews[i]?.name !== name) return { ok: false, error: `the still for view ${name} is missing or out of order` };
    const file = fileOf(fileViews[i], `the still for view ${name}`, STILL_MAX_BYTES);
    if (!file.ok) return file;
    viewFiles.push({ name, sha256: file.sha256, bytes: file.bytes });
  }
  const orbitFiles: (FileRecord & { name: string; frames: number })[] = [];
  for (let i = 0; i < orbits.length; i++) {
    const name = orbits[i].name as string;
    if (fileOrbits[i]?.name !== name) return { ok: false, error: `the clip for orbit ${name} is missing or out of order` };
    const file = fileOf(fileOrbits[i], `the clip for orbit ${name}`, CLIP_MAX_BYTES);
    if (!file.ok) return file;
    orbitFiles.push({ name, sha256: file.sha256, bytes: file.bytes, frames: orbits[i].frames as number });
  }

  // A material the plan draws from picture files is built from them or the set is not filed: a flat colour in
  // its place is a different set. The list kept on the set is the plan's own, not the worker's words.
  const textured = texturedMaterials(plan);
  const flat = listed(report.flat_materials);
  const said = new Set((Array.isArray(report.textured_materials) ? report.textured_materials : []).map(recordOf).map((m) => (m && typeof m.name === "string" ? m.name : "")));
  for (const material of textured) {
    if (!said.has(material.name) || flat.some((f) => f.name === material.name)) {
      return { ok: false, error: `the build did not draw material ${material.name} from its picture files. Update the worker on the Studio (pull and restart), then build the set again.` };
    }
  }

  // Each texture file the plan names is in the report with its size and its sha256, as the build read it: the
  // path alone does not say which picture stood there on the day, and a file can be written over later.
  const readFiles = new Map<string, Rec>();
  for (const row of (Array.isArray(report.textures) ? report.textures : []).map(recordOf)) if (row && typeof row.path === "string") readFiles.set(row.path, row);
  const textureFiles: Rec[] = [];
  for (const path of texturePaths(plan)) {
    const row = readFiles.get(path);
    const file = row ? fileOf(row, `texture file ${path}`, LIMITS.textureBytes) : null;
    if (!row || !file || !file.ok) {
      return { ok: false, error: `the build's report does not give texture file ${path} with its size and sha256. Update the worker on the Studio (pull and restart), then build the set again.` };
    }
    textureFiles.push({ path, bytes: file.bytes, sha256: file.sha256, width: whole(row.width, 1, LIMITS.textureSide) ? row.width : null, height: whole(row.height, 1, LIMITS.textureSide) ? row.height : null, loads: row.loads === 2 ? 2 : 1 });
  }
  for (const id of imageAssetIds(plan)) {
    const key = `asset:${id}`;
    const row = readFiles.get(key);
    const file = row ? fileOf(row, `image asset ${id}`, LIMITS.textureBytes) : null;
    if (!row || !file || !file.ok) {
      return { ok: false, error: `the build's report does not give image asset ${id} with its size and sha256. Update the worker on the Studio (pull and restart), then build the set again.` };
    }
    textureFiles.push({ path: key, bytes: file.bytes, sha256: file.sha256, width: whole(row.width, 1, LIMITS.textureSide) ? row.width : null, height: whole(row.height, 1, LIMITS.textureSide) ? row.height : null, loads: row.loads === 2 ? 2 : 1 });
  }

  // kept as given where it is only a record for a person (the scene's counts, the engine, the checks); the
  // counted parts are the checked copies, and the verdict is this function's own
  const kept = JSON.parse(reportText) as Rec;
  const clean: Rec = { ...kept, views, orbits, skipped: listed(report.skipped), flat_materials: flat, textured_materials: textured, textures: textureFiles };
  const verdict = voidVerdict(clean);
  clean.verdict = { complete: verdict.complete === true, words: verdict.words, void_pixels: verdict.voidPixels, frames: verdict.frames };
  return {
    ok: true,
    value: {
      report: clean,
      complete: verdict.complete === true,
      words: verdict.words,
      voidPixels: verdict.voidPixels,
      frames: verdict.frames,
      files: { blend: { sha256: blend.sha256, bytes: blend.bytes }, report: { sha256: reportFile.sha256, bytes: reportFile.bytes }, views: viewFiles, orbits: orbitFiles },
    },
  };
}

/** One line for the job log: what was built and what the frames show. */
export function setBuildSummary(name: string, result: SetBuildResult): string {
  const scene = recordOf(result.report.scene) ?? {};
  return `set: ${name || "unnamed"}, ${String(scene.objects ?? "?")} objects, ${result.files.views.length} stills, ${result.files.orbits.length} clips, scene file ${result.files.blend.bytes} bytes. ${result.words}`.slice(0, 1200);
}
