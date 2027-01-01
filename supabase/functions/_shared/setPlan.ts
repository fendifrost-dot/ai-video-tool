// Same rules as workers/blender/setPlan.mjs. setPlan.test.ts holds the two together.
// @ts-nocheck
// A built set's plan, checked. Plan version 1 (workers/blender/README.md, "A built set").
//
// A built set is a film set modelled as real geometry from a plan stored in AVT: every wall, post, flag and
// mountain is an object in Blender, so a camera can stand anywhere and still see a set. The plan is data: metres,
// Z up, nothing about one video written into the tool. This module refuses a bad plan with plain sentences that
// name the field, and says what a build's report means. It runs in four places and gives the same answer in each:
// the Setup page (as the plan is typed), avt-mcp (set_plan_save), edit-render-worker-api (before a job is handed
// over) and the Studio worker (before Blender starts). The edge copy is supabase/functions/_shared/setPlan.ts,
// and setPlan.test.ts holds the two together. No network, no file, no Blender.

export const PLAN_VERSION = 1;

/** How the sky is made. "gradient": two colours, the plan's. "physical": worked out from the sun's height and the air. */
export const SKY_KINDS = ["gradient", "physical"];
/** The numbers of sky.haze (objects fade toward one colour with distance) and of sky.sun.glow (the bright sky round the sun). */
export const HAZE_FIELDS = ["start", "full", "strength", "colour"];
export const GLOW_FIELDS = ["size", "strength", "colour"];
/** How a frame is developed. "standard" is the display's own curve; "agx" and "filmic" roll bright light off like film. */
export const FILMS = ["standard", "agx", "filmic"];
export const CONTRASTS = ["none", "low", "medium", "high"];

/** The same limits set_geometry.py holds. A plan cannot ask for millions of objects. */
export const LIMITS = {
  planChars: 400_000,
  notesChars: 8000,
  materials: 64,
  objects: 600,
  instances: 6000,
  depth: 6,
  flags: 40000,
  flagsTotal: 60000,
  // an irregular flag (a hand-laid stone with cut corners and a rolled edge) has up to 4 times the points of a bevelled
  // one, so it counts as this many toward flags and flagsTotal; its paving is a floor to stand on, so its height_jitter
  // is held; and each stone's top tilts by up to irregular x irregularTilt metres, so the paving has to be thicker than that
  irregularFlagWeight: 4,
  irregularJitter: 0.02,
  irregularTilt: 0.004,
  profilePoints: 64,
  footprintPoints: 256,
  regionPoints: 64,
  segments: 64,
  terrainCells: 40000,
  terrainCellsTotal: 200000,
  pennants: 200,
  colours: 12,
  views: 12,
  orbits: 4,
  orbitFrames: 480,
  orbitFramesTotal: 960,
  pixelsTotal: 2_500_000_000,
  frameSide: [64, 4096],
  reach: 200_000,
  textures: 64,
  textureBytes: 32 * 1024 * 1024,
  // one build's texture files together, as set.blend packs them: a file used both as colour and as data is packed
  // twice (Blender keeps one colour space a picture, and a copy of a picture packs its file again; measured on
  // Blender 5.3). AVT takes a scene file up to 1 GB, so this leaves 256 MB for the geometry.
  textureBytesTotal: 768 * 1024 * 1024,
  // a picture's longer side in pixels, and one build's pictures together (64 pictures of 4096 by 4096): a small
  // file can declare a huge picture, and Blender holds every pixel of it in memory
  textureSide: 16384,
  texturePixelsTotal: 64 * 4096 * 4096,
  textureScale: [0.01, 1000],
  cameras: 12,
  marks: 32,
  cutters: 8,
  cutOutlinePoints: 64,
  imageOffset: 1000,
};

/** The one bucket a plan's texture files are read from. A plan names a path inside it, never the bucket. */
export const TEXTURE_BUCKET = "project-references";
/** The pictures a build can read. */
export const TEXTURE_TYPES = [".jpg", ".jpeg", ".png"];
/** The four files a pbr material can name. base_colour is the picture; the other three are data. */
export const TEXTURE_FIELDS = ["base_colour", "roughness_map", "normal", "displacement"];

export const MATERIAL_KINDS = ["stone_flags", "whitewash", "aged_wood", "painted_wood", "cloth", "rock_snow", "metal", "plain", "pbr", "image"];
export const OBJECT_KINDS = ["box", "cylinder", "sphere", "lathe", "extrude", "paving", "repeat", "flagline", "terrain", "mesh", "group"];
export const REPEAT_ENDS = ["both", "none", "start", "end"];
/** How an image material lays its picture on a piece. */
export const IMAGE_MAPPINGS = ["uv", "box", "planar"];
/** Cutter solids a piece may subtract, so a hole is one wall with a hole. */
export const CUTTER_KINDS = ["box", "cylinder", "sphere"];
/** The axis a polygon outline is cut through. */
export const CUT_AXES = ["x", "y", "z"];
/** Pieces that may carry a camera projection, cutters or a cut outline. */
export const CUT_KINDS = ["box", "cylinder", "sphere", "lathe", "extrude", "group"];

const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A path inside AVT's Storage: no scheme, no host, no "..", no leading slash. */
const STORAGE_PATH = /^[A-Za-z0-9][A-Za-z0-9_./+-]{0,239}$/;

const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * A number, read strictly. A plan is JSON, so a number is a JSON number: text ("1.2", "", "1e3"), true, null and
 * anything that is not finite are refused and never turned into a number. (Number("") and Number(null) are 0, and
 * that is how a missing field becomes a wall at the origin.) Returns the number, or null when it is not one.
 */
export function strictNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function makeReader(errors) {
  const fail = (where, words) => {
    if (errors.length < 60) errors.push(`${where} ${words}`);
    return null;
  };
  const number = (v, where, { min = null, max = LIMITS.reach, above = null, integer = false } = {}) => {
    const n = strictNumber(v);
    if (n === null) return fail(where, v === undefined ? "is missing" : "must be a number");
    if (integer && !Number.isInteger(n)) return fail(where, "must be a whole number");
    if (above !== null && !(n > above)) return fail(where, `must be above ${above}`);
    // a number with a floor it has to be above and no least value of its own: say that floor, not the plan's reach
    if (above !== null && min === null) return n > max ? fail(where, `must be above ${above} and at most ${max}`) : n;
    const least = min === null ? -LIMITS.reach : min;
    if (n < least || n > max) return fail(where, `must be between ${least} and ${max}`);
    return n;
  };
  const optional = (v, where, opts) => (v === undefined ? undefined : number(v, where, opts));
  const list = (v, where, length, opts) => {
    if (!Array.isArray(v) || v.length !== length) return fail(where, v === undefined ? "is missing" : `must be ${length} numbers`);
    const out = v.map((item, i) => number(item, `${where}[${i}]`, opts));
    return out.every((n) => n !== null) ? out : null;
  };
  const optionalList = (v, where, length, opts) => (v === undefined ? undefined : list(v, where, length, opts));
  const colour = (v, where) => optionalList(v, where, 3, { min: 0, max: 1 });
  const points = (v, where, width, { min: least, max: most }, opts) => {
    if (!Array.isArray(v)) return fail(where, v === undefined ? "is missing" : "must be a list of points");
    if (v.length < least || v.length > most) return fail(where, `must have ${least} to ${most} points, not ${v.length}`);
    const out = v.map((p, i) => list(p, `${where}[${i}]`, width, opts));
    return out.every((p) => p !== null) ? out : null;
  };
  const name = (v, where) => {
    if (typeof v !== "string" || !NAME.test(v)) return fail(where, v === undefined ? "is missing" : "must be 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit");
    return v;
  };
  const keys = (rec, where, allowed) => {
    for (const key of Object.keys(rec)) if (!allowed.includes(key)) fail(`${where}.${key}`, `is not a field of the plan here. The fields are: ${allowed.join(", ")}`);
  };
  return { fail, number, optional, list, optionalList, colour, points, name, keys };
}

const COMMON_MATERIAL = ["kind", "colour", "roughness", "scale", "seed", "note"];
const MATERIAL_FIELDS = {
  stone_flags: ["colour2", "variation"],
  whitewash: ["stain"],
  aged_wood: ["grain"],
  painted_wood: ["colour2", "wear"],
  cloth: ["sheen"],
  rock_snow: ["snow_colour", "snow_line", "snow_blend", "snow_slope"],
  metal: ["metallic"],
  plain: ["metallic", "emission"],
  pbr: [...TEXTURE_FIELDS, "tint", "bump"],
  image: ["asset_id", "mapping", "offset", "rotation", "roughness_asset_id", "normal_from_image"],
};

/** A project asset id: a uuid. Pure. */
export function assetIdOk(id) {
  return typeof id === "string" && UUID.test(id);
}

function readMaterial(mat, where, r) {
  if (!isRecord(mat)) return r.fail(where, "must be a record with a kind");
  if (!MATERIAL_KINDS.includes(mat.kind)) return r.fail(`${where}.kind`, `must be one of ${MATERIAL_KINDS.join(", ")}`);
  r.keys(mat, where, [...COMMON_MATERIAL, ...MATERIAL_FIELDS[mat.kind]]);
  r.colour(mat.colour, `${where}.colour`);
  r.optional(mat.roughness, `${where}.roughness`, { min: 0, max: 1 });
  r.optional(mat.scale, `${where}.scale`, { above: 0, max: 100_000 });
  r.optional(mat.seed, `${where}.seed`, { min: 0, max: 1_000_000, integer: true });
  if (mat.note !== undefined && (typeof mat.note !== "string" || mat.note.length > 200)) r.fail(`${where}.note`, "must be text of 200 characters or fewer");
  for (const key of ["colour2", "snow_colour"]) if (key in mat) r.colour(mat[key], `${where}.${key}`);
  for (const key of ["variation", "stain", "grain", "wear", "sheen", "snow_slope", "metallic"]) if (key in mat) r.optional(mat[key], `${where}.${key}`, { min: 0, max: 1 });
  if ("emission" in mat) r.optional(mat.emission, `${where}.emission`, { min: 0, max: 50 });
  if ("snow_line" in mat) r.optional(mat.snow_line, `${where}.snow_line`);
  if ("snow_blend" in mat) r.optional(mat.snow_blend, `${where}.snow_blend`, { above: 0 });
  if (mat.kind === "pbr") {
    for (const key of TEXTURE_FIELDS) {
      if (mat[key] === undefined) continue;
      if (!storagePathOk(mat[key])) r.fail(`${where}.${key}`, storagePathRule(mat[key]));
      else if (!texturePathOk(mat[key])) r.fail(`${where}.${key}`, `must be a file in this project's folder of the ${TEXTURE_BUCKET} bucket, written <your user id>/<the project's id>/.../<name>, ending in ${TEXTURE_TYPES.join(", ")}, with no folder named "."`);
    }
    // the three data files change how the picture is lit; with no picture there is nothing for them to change
    if (mat.base_colour === undefined) for (const key of TEXTURE_FIELDS.slice(1)) if (mat[key] !== undefined) r.fail(`${where}.${key}`, "is read only when the material also names a base_colour file");
    if (strictNumber(mat.scale) !== null && mat.scale > 0 && (mat.scale < LIMITS.textureScale[0] || mat.scale > LIMITS.textureScale[1])) r.fail(`${where}.scale`, `must be between ${LIMITS.textureScale[0]} and ${LIMITS.textureScale[1]} for a pbr material: the metres one repeat of the picture covers`);
    r.colour(mat.tint, `${where}.tint`);
    r.optional(mat.bump, `${where}.bump`, { min: 0, max: 2 });
  }
  if (mat.kind === "image") {
    if (!assetIdOk(mat.asset_id)) r.fail(`${where}.asset_id`, mat.asset_id === undefined ? "is missing: name the project asset id of the picture" : "must be the id (a uuid) of a project image asset");
    if (mat.mapping !== undefined && !IMAGE_MAPPINGS.includes(mat.mapping)) r.fail(`${where}.mapping`, `must be one of ${IMAGE_MAPPINGS.join(", ")}`);
    if (strictNumber(mat.scale) !== null && mat.scale > 0 && (mat.scale < LIMITS.textureScale[0] || mat.scale > LIMITS.textureScale[1])) r.fail(`${where}.scale`, `must be between ${LIMITS.textureScale[0]} and ${LIMITS.textureScale[1]} for an image material: the metres one repeat of the picture covers`);
    r.optionalList(mat.offset, `${where}.offset`, 2, { min: -LIMITS.imageOffset, max: LIMITS.imageOffset });
    r.optional(mat.rotation, `${where}.rotation`, { min: -360, max: 360 });
    if (mat.roughness_asset_id !== undefined && !assetIdOk(mat.roughness_asset_id)) r.fail(`${where}.roughness_asset_id`, "must be the id (a uuid) of a project image asset");
    r.optional(mat.normal_from_image, `${where}.normal_from_image`, { min: 0, max: 2 });
  }
  return mat;
}

/** A texture file's path: inside a user's folder and a project's folder, and a picture by its ending. Pure. */
export function texturePathOk(path) {
  if (!storagePathOk(path)) return false;
  const parts = path.split("/");
  // a "." folder is the folder it stands in: Storage's web address drops it, so the path would name another file
  if (parts.length < 3 || parts.includes(".")) return false;
  const lower = path.toLowerCase();
  return TEXTURE_TYPES.some((ending) => lower.endsWith(ending) && lower.length > ending.length && !lower.endsWith(`/${ending}`));
}

/**
 * Every texture file a plan's pbr materials name, each once, in the plan's own order. Pure: reads only the plan.
 * A path that is not a texture path is left out; validatePlan is what refuses it.
 */
export function texturePaths(plan) {
  const seen = new Set();
  const materials = isRecord(plan?.materials) ? plan.materials : {};
  for (const mat of Object.values(materials)) {
    if (!isRecord(mat) || mat.kind !== "pbr") continue;
    for (const key of TEXTURE_FIELDS) if (texturePathOk(mat[key])) seen.add(mat[key]);
  }
  // each is a string (texturePathOk); written so that a type check of the edge's copy reads string[]
  return [...seen].map(String);
}

/**
 * Every project image asset a plan names, each once, lower case, in the plan's own order. Image materials
 * (asset_id, roughness_asset_id) and camera projections (project.asset_id). Pure: reads only the plan.
 * An id that is not a uuid is left out; validatePlan is what refuses it.
 */
export function imageAssetIds(plan) {
  const seen = new Set();
  const add = (id) => {
    if (assetIdOk(id)) seen.add(String(id).toLowerCase());
  };
  const materials = isRecord(plan?.materials) ? plan.materials : {};
  for (const mat of Object.values(materials)) {
    if (!isRecord(mat) || mat.kind !== "image") continue;
    add(mat.asset_id);
    add(mat.roughness_asset_id);
  }
  const walk = (nodes) => {
    if (!Array.isArray(nodes)) return;
    for (const node of nodes) {
      if (!isRecord(node)) continue;
      if (isRecord(node.project)) add(node.project.asset_id);
      if (node.kind === "group") walk(node.children);
      if (node.kind === "repeat" && isRecord(node.child)) walk([node.child]);
    }
  };
  walk(plan?.objects);
  return [...seen];
}

/** The plan's named marks, as stored. Pure. */
export function planMarks(plan) {
  return Array.isArray(plan?.marks) ? plan.marks.filter((m) => isRecord(m)) : [];
}

/** One named mark of a plan, or null. Pure. */
export function markOf(plan, name) {
  if (typeof name !== "string") return null;
  return planMarks(plan).find((m) => m.name === name) ?? null;
}

/**
 * Whether a texture file lies in this user's folder for this project. The build reads no other file: AVT signs a
 * texture for the worker only when this is true of it (edit-render-worker-api, on the job's own user and
 * project). The two ids are matched letter for letter: Storage tells upper case from lower, so a folder written
 * in another case is another folder.
 */
export function textureOwnedBy(path, userId, projectId) {
  if (!texturePathOk(path) || typeof userId !== "string" || typeof projectId !== "string" || !userId || !projectId) return false;
  const [user, project] = path.split("/");
  return user === userId && project === projectId;
}

/**
 * How many times set.blend packs each texture file a plan names: once when every material uses it as colour
 * (base_colour) or every one uses it as data (roughness_map, normal, displacement), twice when it is used as
 * both, because Blender holds a colour picture and a data picture as two pictures and packs the file with each.
 * [{ path, packs }] in the order of texturePaths. Pure.
 */
export function textureUses(plan) {
  const uses = new Map();
  const materials = isRecord(plan?.materials) ? plan.materials : {};
  for (const mat of Object.values(materials)) {
    if (!isRecord(mat) || mat.kind !== "pbr") continue;
    for (const key of TEXTURE_FIELDS) {
      if (!texturePathOk(mat[key])) continue;
      const row = uses.get(mat[key]) ?? { colour: false, data: false };
      if (key === "base_colour") row.colour = true;
      else row.data = true;
      uses.set(mat[key], row);
    }
  }
  return [...uses].map(([path, row]) => ({ path, packs: (row.colour ? 1 : 0) + (row.data ? 1 : 0) }));
}

/**
 * What a texture file may weigh, checked on sizes known before anything is downloaded (AVT reads them from
 * Storage at the claim). `sizes` is path to bytes. Answers { ok, bytes } with the bytes set.blend will pack, or
 * { ok: false, error } naming the file that is too large or the files that are too much together. Pure.
 */
export function textureBudget(plan, sizes) {
  const mb = (bytes) => `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
  let packed = 0;
  const rows = [];
  for (const { path, packs } of textureUses(plan)) {
    const bytes = sizes?.[path];
    if (!Number.isInteger(bytes) || bytes < 1) return { ok: false, error: `texture file ${path} has no size in AVT's Storage. Upload it again, then build the set again.` };
    if (bytes > LIMITS.textureBytes) return { ok: false, error: `texture file ${path} is ${mb(bytes)}; ${mb(LIMITS.textureBytes)} is the most a texture file may be. Use a smaller picture (a 4K JPEG is enough for a set), then build the set again.` };
    packed += bytes * packs;
    rows.push({ path, bytes: bytes * packs, packs });
  }
  if (packed > LIMITS.textureBytesTotal) {
    const largest = rows
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 3)
      .map((r) => `${r.path} (${mb(r.bytes)}${r.packs > 1 ? ", packed twice: it is used as colour and as data" : ""})`)
      .join(", ");
    return { ok: false, error: `this plan's texture files come to ${mb(packed)} as the scene file packs them; ${mb(LIMITS.textureBytesTotal)} is the most one build reads, so the scene file stays under the 1 GB AVT takes. The largest: ${largest}. Use smaller pictures (4K JPEGs are enough for a set) or texture fewer materials, then build the set again.` };
  }
  return { ok: true, bytes: packed };
}

/** The rule a Storage path is held to, and the path that broke it, as the end of a sentence. */
export function storagePathRule(path) {
  const shown = typeof path === "string" ? `"${(path.length > 120 ? `${path.slice(0, 120)}...` : path).replace(/[^\x20-\x7e]/g, "?")}"` : path === undefined ? "nothing" : JSON.stringify(path);
  return `must be a path inside AVT's Storage, written with letters, digits and _ . / + - only (no space, no bracket, no other mark), starting with a letter or a digit, at most 240 characters, with no web address, no leading slash, no .. and no //. It is ${shown}`;
}

/** A path inside AVT's Storage, and nothing that could leave it. */
export function storagePathOk(path) {
  return typeof path === "string" && STORAGE_PATH.test(path) && !path.split("/").includes("..") && !path.includes("//");
}

function signedArea(points) {
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[(i + 1) % points.length];
    total += x0 * y1 - x1 * y0;
  }
  return total / 2;
}

function isConvex(points) {
  let sign = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[(i + 1) % n];
    const [cx, cy] = points[(i + 2) % n];
    const turn = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(turn) <= 1e-9) continue;
    const s = turn > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return sign !== 0;
}

/** How many points a repeat lays along its line: the same count set_geometry.py repeat_positions makes. */
export function repeatCount(from, to, { count, spacing, ends = "both" } = {}) {
  const atStart = ends === "both" || ends === "start";
  const atEnd = ends === "both" || ends === "end";
  if (count !== undefined) return count;
  const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const spans = Math.max(1, Math.ceil(length / spacing - 1e-9));
  return Math.max(0, spans + 1 - (atStart ? 0 : 1) - (atEnd ? 0 : 1));
}

const NODE_COMMON = ["name", "kind", "at", "rotate", "scale", "note"];
/** Optional on a piece or a group: camera projection, cutter solids, a polygon cut through. */
const PIECE_EXTRA = ["project", "cutters", "cut_outline"];
const NODE_FIELDS = {
  box: ["material", "size", "bevel", ...PIECE_EXTRA],
  cylinder: ["material", "radius", "height", "radius_top", "segments", ...PIECE_EXTRA],
  sphere: ["material", "radius", "segments", ...PIECE_EXTRA],
  lathe: ["material", "profile", "segments", ...PIECE_EXTRA],
  extrude: ["material", "footprint", "height", ...PIECE_EXTRA],
  paving: ["material", "region", "flag", "joint", "thickness", "height_jitter", "bevel", "seed", "angle", "joint_material", "irregular", "joint_depth"],
  repeat: ["child", "from", "to", "count", "spacing", "ends"],
  flagline: ["from", "to", "sag", "pennants", "pennant", "colours", "line_material", "line_radius"],
  terrain: ["material", "distance", "height", "arc", "centre", "seed", "ridge", "segments"],
  mesh: ["path"],
  group: ["children", ...PIECE_EXTRA],
};

function readProject(project, where, r, cameras) {
  if (!isRecord(project)) return r.fail(where, "must be a record with a camera and an asset_id");
  r.keys(project, where, ["camera", "asset_id"]);
  const camera = r.name(project.camera, `${where}.camera`);
  if (camera && cameras && !cameras.has(camera)) r.fail(`${where}.camera`, `names a camera the plan does not have: ${JSON.stringify(camera)}`);
  if (!assetIdOk(project.asset_id)) r.fail(`${where}.asset_id`, project.asset_id === undefined ? "is missing: name the project asset id of the picture to project" : "must be the id (a uuid) of a project image asset");
}

function readCutter(cutter, where, r) {
  if (!isRecord(cutter)) return r.fail(where, "must be a record with a kind");
  if (!CUTTER_KINDS.includes(cutter.kind)) return r.fail(`${where}.kind`, `must be one of ${CUTTER_KINDS.join(", ")}`);
  r.keys(cutter, where, cutter.kind === "box" ? ["kind", "at", "rotate", "size"] : cutter.kind === "cylinder" ? ["kind", "at", "rotate", "radius", "height"] : ["kind", "at", "radius"]);
  r.optionalList(cutter.at, `${where}.at`, 3);
  r.optionalList(cutter.rotate, `${where}.rotate`, 3, { min: -360, max: 360 });
  if (cutter.kind === "box") r.list(cutter.size, `${where}.size`, 3, { above: 0 });
  else {
    r.number(cutter.radius, `${where}.radius`, { above: 0 });
    if (cutter.kind === "cylinder") r.number(cutter.height, `${where}.height`, { above: 0 });
  }
}

function readCutOutline(outline, where, r) {
  if (!isRecord(outline)) return r.fail(where, "must be a record with points and the axis it is cut through");
  r.keys(outline, where, ["points", "through", "depth"]);
  if (outline.through !== undefined && !CUT_AXES.includes(outline.through)) r.fail(`${where}.through`, `must be one of ${CUT_AXES.join(", ")}`);
  const through = CUT_AXES.includes(outline.through) ? outline.through : "y";
  if (outline.through === undefined) r.fail(`${where}.through`, `is missing: the axis the outline is cut through (${CUT_AXES.join(", ")})`);
  const width = 2;
  const points = r.points(outline.points, `${where}.points`, width, { min: 3, max: LIMITS.cutOutlinePoints });
  if (points && Math.abs(signedArea(points)) < 1e-9) r.fail(`${where}.points`, "has no area: its points are in one line");
  r.optional(outline.depth, `${where}.depth`, { above: 0 });
  return through;
}

function readPieceExtras(node, label, r, cameras) {
  if (node.project !== undefined) readProject(node.project, `${label}.project`, r, cameras);
  if (node.cutters !== undefined) {
    if (!Array.isArray(node.cutters) || node.cutters.length < 1) r.fail(`${label}.cutters`, `must list 1 to ${LIMITS.cutters} cutter shapes`);
    else if (node.cutters.length > LIMITS.cutters) r.fail(`${label}.cutters`, `lists ${node.cutters.length} cutters; ${LIMITS.cutters} is the most one piece takes`);
    else node.cutters.forEach((cutter, i) => readCutter(cutter, `${label}.cutters[${i}]`, r));
  }
  if (node.cut_outline !== undefined) readCutOutline(node.cut_outline, `${label}.cut_outline`, r);
}

/** The most flag places the layout walks for one paving: its box in the courses' own axes, cut into the smallest flags. */
export function pavingCells(region, flag, angle = 0) {
  const a = (angle * Math.PI) / 180;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const u = region.map(([x, y]) => x * ca + y * sa);
  const v = region.map(([x, y]) => -x * sa + y * ca);
  const cols = (Math.max(...u) - Math.min(...u) + flag[1]) / flag[0] + 1;
  const rows = (Math.max(...v) - Math.min(...v) + flag[0]) / flag[0] + 1;
  return cols * rows;
}

function readNode(node, where, ctx, depth) {
  const { r, state, mult = 1 } = ctx;
  if (!isRecord(node)) return r.fail(where, "must be a record with a name and a kind");
  const label = typeof node.name === "string" && NAME.test(node.name) ? `${where} "${node.name}"` : where;
  const name = r.name(node.name, `${where}.name`);
  if (name) {
    if (state.names.has(name)) r.fail(`${where}.name`, `"${name}" is used by another object. Every object needs its own name`);
    state.names.add(name);
  }
  if (!OBJECT_KINDS.includes(node.kind)) return r.fail(`${label}.kind`, `must be one of ${OBJECT_KINDS.join(", ")}`);
  const kind = node.kind;
  state.nodes += 1;
  if (state.nodes === LIMITS.objects + 1) r.fail("objects", `writes more than ${LIMITS.objects} objects. Use a repeat for things that recur, or split the set into two plans`);
  if (depth > LIMITS.depth) return r.fail(label, `is nested more than ${LIMITS.depth} deep`);
  // a terrain is placed by its own centre, distance and height, and nowhere else
  const common = kind === "terrain" ? NODE_COMMON.filter((k) => !["at", "rotate", "scale"].includes(k)) : NODE_COMMON;
  r.keys(node, label, [...common, ...NODE_FIELDS[kind]]);
  r.optionalList(node.at, `${label}.at`, 3);
  r.optionalList(node.rotate, `${label}.rotate`, 3, { min: -360, max: 360 });
  if (node.scale !== undefined) {
    if (Array.isArray(node.scale)) r.list(node.scale, `${label}.scale`, 3, { above: 0, max: 1000 });
    else r.number(node.scale, `${label}.scale`, { above: 0, max: 1000 });
  }
  if (node.note !== undefined && (typeof node.note !== "string" || node.note.length > 200)) r.fail(`${label}.note`, "must be text of 200 characters or fewer");
  const material = (value, field) => {
    if (typeof value !== "string" || !state.materials.has(value)) r.fail(`${label}.${field}`, value === undefined ? "is missing: name one of the plan's materials" : `names a material the plan does not have: ${JSON.stringify(value)}`);
  };
  const segments = () => r.optional(node.segments, `${label}.segments`, { min: 3, max: LIMITS.segments, integer: true });
  let instances = 1;
  if (!["mesh", "group", "repeat"].includes(kind)) state.buildable += 1;

  if (kind === "box") {
    material(node.material, "material");
    r.list(node.size, `${label}.size`, 3, { above: 0 });
    r.optional(node.bevel, `${label}.bevel`, { min: 0, max: 10 });
  } else if (kind === "cylinder") {
    material(node.material, "material");
    r.number(node.radius, `${label}.radius`, { above: 0 });
    r.number(node.height, `${label}.height`, { above: 0 });
    r.optional(node.radius_top, `${label}.radius_top`, { min: 0 });
    segments();
  } else if (kind === "sphere") {
    material(node.material, "material");
    r.number(node.radius, `${label}.radius`, { above: 0 });
    segments();
  } else if (kind === "lathe") {
    material(node.material, "material");
    const profile = r.points(node.profile, `${label}.profile`, 2, { min: 2, max: LIMITS.profilePoints });
    if (profile) {
      if (profile.some(([radius]) => radius < 0)) r.fail(`${label}.profile`, "has a radius below 0. Each point is [radius, height]");
      else if (!profile.some(([radius]) => radius > 0)) r.fail(`${label}.profile`, "needs a radius above 0 somewhere. Each point is [radius, height]");
    }
    segments();
  } else if (kind === "extrude") {
    material(node.material, "material");
    const footprint = r.points(node.footprint, `${label}.footprint`, 2, { min: 3, max: LIMITS.footprintPoints });
    if (footprint && Math.abs(signedArea(footprint)) < 1e-9) r.fail(`${label}.footprint`, "has no area: its points are in one line");
    r.number(node.height, `${label}.height`, { above: 0 });
  } else if (kind === "paving") {
    material(node.material, "material");
    if (node.joint_material !== undefined) material(node.joint_material, "joint_material");
    const region = r.points(node.region, `${label}.region`, 2, { min: 3, max: LIMITS.regionPoints });
    const flag = r.list(node.flag, `${label}.flag`, 2, { above: 0, max: 100 });
    const joint = r.number(node.joint, `${label}.joint`, { min: 0, max: 1 });
    const thickness = r.number(node.thickness, `${label}.thickness`, { above: 0, max: 10 });
    const jitter = r.optional(node.height_jitter, `${label}.height_jitter`, { min: 0, max: 1 });
    // hand-laid stones in a pattern of their own in place of cut flags: 0 (or left out) is the cut flags this always laid
    const irregular = r.optional(node.irregular, `${label}.irregular`, { min: 0, max: 1 });
    const weight = typeof irregular === "number" && irregular > 0 ? LIMITS.irregularFlagWeight : 1;
    if (weight > 1 && thickness !== null && !(thickness > irregular * LIMITS.irregularTilt)) {
      r.fail(`${label}.thickness`, `must be above ${+(irregular * LIMITS.irregularTilt).toFixed(6)} on a paving of irregular ${irregular}: each stone's top tilts by up to irregular x ${LIMITS.irregularTilt * 1000} mm, and it has to stay above the stone's base`);
    }
    if (weight > 1 && typeof jitter === "number" && jitter > LIMITS.irregularJitter) r.fail(`${label}.height_jitter`, `may be at most ${LIMITS.irregularJitter} on an irregular paving: it is a floor to stand on, and its tops stay within that and 4 mm of tilt`);
    if (node.joint_depth !== undefined) {
      // how far below the paving's top the joint's filling lies; left out, a fifth of the thickness
      const depth = r.number(node.joint_depth, `${label}.joint_depth`, { min: 0, max: 10 });
      if (node.joint_material === undefined) r.fail(`${label}.joint_depth`, "is read only when the paving names a joint_material: that is what fills the joint");
      else if (depth !== null && thickness !== null && depth >= thickness) r.fail(`${label}.joint_depth`, "must be less than the thickness: the filling lies inside the paving");
    }
    r.optional(node.bevel, `${label}.bevel`, { min: 0, max: 1 });
    r.optional(node.seed, `${label}.seed`, { min: 0, max: 1_000_000, integer: true });
    r.optional(node.angle, `${label}.angle`, { min: -360, max: 360 });
    if (region && !isConvex(region)) r.fail(`${label}.region`, "must be a convex outline. Split a floor that turns a corner into several pavings");
    if (flag && flag[1] < flag[0]) r.fail(`${label}.flag`, "is [smallest side, largest side], and the largest cannot be the smaller");
    if (flag && joint !== null && joint >= flag[0]) r.fail(`${label}.joint`, "must be narrower than the smallest flag");
    if (region && flag && flag[1] >= flag[0] && isConvex(region)) {
      // the layout walks the region's whole box, course by course, in the courses' own axes. That box, cut into the
      // smallest flags, is the most it can lay and what it costs: a long thin floor on a slant has a small area and a huge box
      const most = pavingCells(region, flag, typeof node.angle === "number" ? node.angle : 0);
      if (!(most * weight <= LIMITS.flags)) r.fail(`${label}.flag`, weight > 1
        ? `could lay up to ${Math.round(most)} flags over the box its region fills; ${LIMITS.flags / weight} is the most one irregular paving takes (an irregular flag counts as ${weight}). Use larger flags, a smaller region, or split the floor`
        : `could lay up to ${Math.round(most)} flags over the box its region fills; ${LIMITS.flags} is the most one paving takes. Use larger flags, a smaller region, or split a long slanted floor`);
      else state.flags += Math.min(most, Math.abs(signedArea(region)) / (flag[0] * flag[0]) + 1) * weight * mult;
    }
  } else if (kind === "repeat") {
    const from = r.list(node.from, `${label}.from`, 3);
    const to = r.list(node.to, `${label}.to`, 3);
    const hasCount = node.count !== undefined;
    const hasSpacing = node.spacing !== undefined;
    if (hasCount === hasSpacing) r.fail(label, "is laid out by count or by spacing: give one of the two");
    const count = hasCount ? r.number(node.count, `${label}.count`, { min: 1, max: LIMITS.instances, integer: true }) : undefined;
    const spacing = hasSpacing ? r.number(node.spacing, `${label}.spacing`, { above: 0 }) : undefined;
    if (node.ends !== undefined && !REPEAT_ENDS.includes(node.ends)) r.fail(`${label}.ends`, `must be one of ${REPEAT_ENDS.join(", ")}`);
    const ok = from && to && count !== null && spacing !== null && hasCount !== hasSpacing && (node.ends === undefined || REPEAT_ENDS.includes(node.ends));
    let times = ok ? repeatCount(from, to, { count, spacing, ends: node.ends }) : 1;
    if (ok && times > 1 && Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) < 1e-6) r.fail(`${label}.to`, `is the same point as from: its ${times} copies would stand on one spot`);
    // a repeat is held to the limit by its own places, whatever its child counts: a child that counts 0 must not hide it
    if (!Number.isFinite(times) || times > LIMITS.instances) {
      r.fail(label, `lays out ${Number.isFinite(times) ? times : "more than can be counted"} places; ${LIMITS.instances} is the most. Space it wider`);
      times = 1;
    } else if (times < 1) {
      r.fail(label, 'lays out nothing: with ends "none" its line needs room for at least one place');
      times = 1;
    }
    const inner = node.child === undefined ? r.fail(`${label}.child`, "is missing: the object to repeat") : readNode(node.child, `${label}.child`, { ...ctx, mult: mult * times }, depth + 1);
    instances = (inner ?? 1) * times;
  } else if (kind === "flagline") {
    const lineFrom = r.list(node.from, `${label}.from`, 3);
    const lineTo = r.list(node.to, `${label}.to`, 3);
    if (lineFrom && lineTo && Math.hypot(lineTo[0] - lineFrom[0], lineTo[1] - lineFrom[1], lineTo[2] - lineFrom[2]) < 1e-6) r.fail(`${label}.to`, "is the same point as from: a line needs a length");
    r.number(node.sag, `${label}.sag`, { min: 0, max: 1000 });
    const pennants = r.number(node.pennants, `${label}.pennants`, { min: 0, max: LIMITS.pennants, integer: true });
    r.list(node.pennant, `${label}.pennant`, 2, { above: 0, max: 100 });
    if (!Array.isArray(node.colours) || node.colours.length < 1 || node.colours.length > LIMITS.colours) r.fail(`${label}.colours`, `must list 1 to ${LIMITS.colours} of the plan's materials, in the order the pennants hang`);
    else node.colours.forEach((value, i) => material(value, `colours[${i}]`));
    material(node.line_material, "line_material");
    r.optional(node.line_radius, `${label}.line_radius`, { above: 0, max: 1 });
    instances = 1 + (pennants ?? 0);
  } else if (kind === "terrain") {
    material(node.material, "material");
    const distance = r.list(node.distance, `${label}.distance`, 2, { above: 0 });
    const height = r.list(node.height, `${label}.height`, 2);
    const arc = r.list(node.arc, `${label}.arc`, 2, { min: -720, max: 720 });
    r.optionalList(node.centre, `${label}.centre`, 2);
    r.optional(node.seed, `${label}.seed`, { min: 0, max: 1_000_000, integer: true });
    r.optional(node.ridge, `${label}.ridge`, { above: 0 });
    const cells = r.optionalList(node.segments, `${label}.segments`, 2, { min: 2, max: 1000, integer: true });
    if (distance && distance[1] <= distance[0]) r.fail(`${label}.distance`, "is [near edge, far edge], and the far edge must be the further");
    if (height && height[1] <= height[0]) r.fail(`${label}.height`, "is [base, peak], and the peak must be the higher");
    if (arc && (arc[1] <= arc[0] || arc[1] - arc[0] > 360)) r.fail(`${label}.arc`, "is [from, to] in degrees (0 is +X, 90 is +Y): to must be the larger, and at most a full turn on");
    if (cells && (cells[0] < 3 || cells[0] * cells[1] > LIMITS.terrainCells)) r.fail(`${label}.segments`, `is [around, outward]: at least 3 around, and no more than ${LIMITS.terrainCells} cells in all`);
    else state.terrainCells += (cells ? cells[0] * cells[1] : 96 * 24) * mult;
  } else if (kind === "mesh") {
    if (!storagePathOk(node.path)) r.fail(`${label}.path`, storagePathRule(node.path));
    else if (!/\.glb$/i.test(node.path)) r.fail(`${label}.path`, "must name a .glb file");
  } else if (kind === "group") {
    if (!Array.isArray(node.children) || node.children.length < 1) r.fail(`${label}.children`, "must list at least one object");
    else {
      instances = 0;
      node.children.forEach((child, i) => {
        instances += readNode(child, `${label}.children[${i}]`, ctx, depth + 1) ?? 1;
      });
    }
  }
  if (CUT_KINDS.includes(kind)) readPieceExtras(node, label, r, state.cameras);
  return instances;
}

function readCamera(view, where, r, names, isOrbit) {
  if (!isRecord(view)) return r.fail(where, "must be a record with a name");
  const label = typeof view.name === "string" && NAME.test(view.name) ? `${where} "${view.name}"` : where;
  const name = r.name(view.name, `${where}.name`);
  if (name) {
    // a picture file is named after its camera, and the Studio's disk does not tell upper case from lower
    const key = name.toLowerCase();
    if (names.has(key)) r.fail(`${where}.name`, `"${name}" is used twice (capitals do not tell two names apart). Its picture is named after it, so every view and orbit needs its own name`);
    names.add(key);
    if (/\.(mp4|png|json|blend)$/i.test(name)) r.fail(`${where}.name`, `"${name}" ends like a file name. Leave the ending off`);
  }
  r.keys(view, label, isOrbit ? ["name", "centre", "radius", "height", "look_at_height", "frames", "start", "arc", "focal", "focal_width", "frame", "note"] : ["name", "at", "look_at", "heading", "tilt", "focal", "focal_width", "frame", "horizon_row", "note"]);
  const frame = r.optionalList(view.frame, `${label}.frame`, 2, { min: LIMITS.frameSide[0], max: LIMITS.frameSide[1], integer: true });
  const focal = r.number(view.focal, `${label}.focal`, { min: 50, max: 40000 });
  const focalWidth = r.optional(view.focal_width, `${label}.focal_width`, { min: LIMITS.frameSide[0], max: 16384 });
  const size = frame ?? (view.frame === undefined ? [1080, 1920] : null);
  if (focal !== null && focalWidth !== null && size) {
    // Blender fits the camera to the frame's height on a 36 mm frame and holds a lens at 1 mm or more
    const lens = ((focal * size[0]) / (focalWidth ?? size[0])) * 36 / size[1];
    if (lens < 1) r.fail(`${label}.focal`, `makes a lens of ${lens.toFixed(2)} mm on a 36 mm frame, and 1 mm is the shortest the build can set. Use a longer focal`);
  }
  if (size && names.pixels !== undefined) names.pixels += size[0] * size[1] * (isOrbit && Number.isInteger(view.frames) && view.frames > 0 ? view.frames : 1);
  if (view.note !== undefined && (typeof view.note !== "string" || view.note.length > 200)) r.fail(`${label}.note`, "must be text of 200 characters or fewer");
  if (isOrbit) {
    r.list(view.centre, `${label}.centre`, 2);
    r.number(view.radius, `${label}.radius`, { above: 0, max: 10000 });
    const height = r.number(view.height, `${label}.height`);
    if (height !== null) names.heights?.push([`${label}.height`, height]);
    const lookAt = r.number(view.look_at_height, `${label}.look_at_height`);
    const frames = r.number(view.frames, `${label}.frames`, { min: 1, max: LIMITS.orbitFrames, integer: true });
    r.optional(view.start, `${label}.start`, { min: -360, max: 360 });
    const arc = r.optional(view.arc, `${label}.arc`, { min: -360, max: 360 });
    if (arc === 0) r.fail(`${label}.arc`, "cannot be 0: an orbit that does not turn is a view");
    // the camera looks at a point on the orbit's own axis: straight down or up has no upright picture
    const radius = strictNumber(view.radius);
    if (height !== null && lookAt !== null && radius !== null && radius > 0 && Math.abs(height - lookAt) / radius > 50) r.fail(`${label}.look_at_height`, "is so far above or below the camera that it looks straight down or up");
    return frames ?? 0;
  }
  const at = r.list(view.at, `${label}.at`, 3);
  if (at) names.heights?.push([`${label}.at`, at[2]]);
  const hasLook = view.look_at !== undefined;
  const hasHeading = view.heading !== undefined || view.tilt !== undefined;
  if (hasLook && hasHeading) r.fail(label, "aims by look_at or by heading and tilt: give one of the two");
  else if (!hasLook && view.heading === undefined) r.fail(label, "does not say where it looks: give look_at, or heading (and tilt)");
  if (hasLook) {
    const look = r.list(view.look_at, `${label}.look_at`, 3);
    if (at && look) {
      const flat = Math.hypot(look[0] - at[0], look[1] - at[1]);
      const whole = Math.hypot(flat, look[2] - at[2]);
      if (whole < 1e-6) r.fail(`${label}.look_at`, "is the camera's own position");
      else if (flat / whole < 0.0142) r.fail(`${label}.look_at`, "is straight above or below the camera. A camera cannot look straight up or straight down");
    }
  } else {
    r.optional(view.heading, `${label}.heading`, { min: -360, max: 360 });
    r.optional(view.tilt, `${label}.tilt`, { min: -89, max: 89 });
  }
  const height = frame ? frame[1] : 1920;
  r.optional(view.horizon_row, `${label}.horizon_row`, { min: 0, max: height });
  return 0;
}

/**
 * Check a plan. Returns { ok, errors, counts }. `errors` are plain sentences, each naming the field it is about;
 * at most 60 are listed. `counts` says how large the set is: objects written, objects once every repeat is laid
 * out, views, orbits and orbit frames. Nothing is filled in and nothing is changed: the plan is stored as given.
 */
export function validatePlan(plan) {
  const errors = [];
  const r = makeReader(errors);
  const counts = { objects: 0, instances: 0, materials: 0, textures: 0, images: 0, views: 0, orbits: 0, orbitFrames: 0 };
  if (!isRecord(plan)) return { ok: false, errors: ["The plan must be a JSON record: { \"version\": 1, \"name\": ..., \"materials\": ..., \"objects\": ..., \"sky\": ..., \"ground\": ... }."], counts };
  let chars = 0;
  try {
    chars = JSON.stringify(plan).length;
  } catch {
    return { ok: false, errors: ["The plan cannot be written as JSON."], counts };
  }
  if (chars > LIMITS.planChars) return { ok: false, errors: [`The plan is ${chars} characters; ${LIMITS.planChars} is the most a plan may be. Use a repeat for things that recur.`], counts };
  r.keys(plan, "plan", ["version", "name", "notes", "materials", "objects", "sky", "look", "views", "orbits", "ground", "cameras", "marks"]);
  if (plan.version !== PLAN_VERSION) r.fail("version", `must be ${PLAN_VERSION}: this is the only plan format the build reads`);
  if (typeof plan.name !== "string" || plan.name.trim().length < 1 || plan.name.length > 80) r.fail("name", "must be 1 to 80 characters");
  if (plan.notes !== undefined) {
    const text = JSON.stringify(plan.notes);
    if (text === undefined || text.length > LIMITS.notesChars) r.fail("notes", `must be ${LIMITS.notesChars} characters or fewer once written as JSON. Notes are for people; the build does not read them`);
  }

  const materials = new Set();
  if (!isRecord(plan.materials) || Object.keys(plan.materials).length < 1) r.fail("materials", "must name at least one material");
  else {
    const names = Object.keys(plan.materials);
    if (names.length > LIMITS.materials) r.fail("materials", `names ${names.length} materials; ${LIMITS.materials} is the most`);
    for (const name of names.slice(0, LIMITS.materials)) {
      if (!NAME.test(name)) {
        r.fail(`materials.${name}`, "is not a usable name: 1 to 40 letters, digits, dots, dashes or underscores");
        continue;
      }
      materials.add(name);
      readMaterial(plan.materials[name], `materials.${name}`, r);
    }
    counts.materials = materials.size;
    counts.textures = texturePaths(plan).length;
    if (counts.textures > LIMITS.textures) r.fail("materials", `name ${counts.textures} texture files; ${LIMITS.textures} is the most one build reads. Let materials share a file, or texture fewer materials`);
  }

  const cameras = new Set();
  if (plan.cameras !== undefined) {
    if (!Array.isArray(plan.cameras) || plan.cameras.length > LIMITS.cameras) r.fail("cameras", `must be a list of at most ${LIMITS.cameras} cameras`);
    else {
      plan.cameras.forEach((cam, i) => {
        const where = `cameras[${i}]`;
        if (!isRecord(cam)) return r.fail(where, "must be a record with a name");
        const label = typeof cam.name === "string" && NAME.test(cam.name) ? `${where} "${cam.name}"` : where;
        const name = r.name(cam.name, `${where}.name`);
        if (name) {
          if (cameras.has(name)) r.fail(`${where}.name`, `"${name}" is used by another camera. Every projection camera needs its own name`);
          cameras.add(name);
        }
        r.keys(cam, label, ["name", "at", "rotate", "focal", "sensor", "note"]);
        r.list(cam.at, `${label}.at`, 3);
        r.list(cam.rotate, `${label}.rotate`, 3, { min: -360, max: 360 });
        r.number(cam.focal, `${label}.focal`, { min: 1, max: 40000 });
        r.optional(cam.sensor, `${label}.sensor`, { min: 1, max: 100 });
        if (cam.note !== undefined && (typeof cam.note !== "string" || cam.note.length > 200)) r.fail(`${label}.note`, "must be text of 200 characters or fewer");
      });
    }
  }

  const markNames = new Set();
  if (plan.marks !== undefined) {
    if (!Array.isArray(plan.marks) || plan.marks.length > LIMITS.marks) r.fail("marks", `must be a list of at most ${LIMITS.marks} marks`);
    else {
      plan.marks.forEach((mark, i) => {
        const where = `marks[${i}]`;
        if (!isRecord(mark)) return r.fail(where, "must be a record with a name");
        const label = typeof mark.name === "string" && NAME.test(mark.name) ? `${where} "${mark.name}"` : where;
        const name = r.name(mark.name, `${where}.name`);
        if (name) {
          if (markNames.has(name)) r.fail(`${where}.name`, `"${name}" is used by another mark. Every mark needs its own name`);
          markNames.add(name);
        }
        r.keys(mark, label, ["name", "at", "facing", "note"]);
        r.list(mark.at, `${label}.at`, 3);
        r.number(mark.facing, `${label}.facing`, { min: -360, max: 360 });
        if (mark.note !== undefined && (typeof mark.note !== "string" || mark.note.length > 200)) r.fail(`${label}.note`, "must be text of 200 characters or fewer");
      });
    }
  }

  const state = { names: new Set(), materials, nodes: 0, flags: 0, terrainCells: 0, buildable: 0, cameras };
  if (!Array.isArray(plan.objects) || plan.objects.length < 1) r.fail("objects", "must list at least one object");
  else {
    let instances = 0;
    plan.objects.forEach((node, i) => {
      if (state.nodes > LIMITS.objects) return;
      instances += readNode(node, `objects[${i}]`, { r, state }, 1) ?? 1;
    });
    counts.objects = state.nodes;
    counts.instances = instances;
    if (!(instances <= LIMITS.instances)) r.fail("objects", `lay out ${instances} objects once every repeat is counted; ${LIMITS.instances} is the most. Space the repeats wider, or split the set into two plans`);
    if (state.buildable < 1 && errors.length === 0) r.fail("objects", "build nothing: a mesh is not loaded yet, so the plan needs at least one object of another kind");
    if (!(state.flags <= LIMITS.flagsTotal)) r.fail("objects", `lay about ${Math.round(state.flags)} flags in all once every repeat is counted; ${LIMITS.flagsTotal} is the most one set takes. Use larger flags, or do not repeat a paving`);
    if (!(state.terrainCells <= LIMITS.terrainCellsTotal)) r.fail("objects", `ask for ${state.terrainCells} terrain cells in all; ${LIMITS.terrainCellsTotal} is the most one set takes. Use fewer terrains or coarser segments`);
    const images = imageAssetIds(plan);
    counts.images = images.length;
    if (images.length > 0 && images.length + counts.textures > LIMITS.textures) r.fail("materials", `name ${counts.textures} texture files and ${images.length} image assets; ${LIMITS.textures} is the most one build reads. Let materials share a file, or texture fewer materials`);
  }
  if (counts.images === 0) counts.images = imageAssetIds(plan).length;

  if (plan.look !== undefined) {
    // how the frames are developed and lit beyond the sun: nothing here changes what is built or what is counted
    if (!isRecord(plan.look)) r.fail("look", "must be a record");
    else {
      r.keys(plan.look, "look", ["film", "contrast", "exposure", "bounce"]);
      if (plan.look.film !== undefined && !FILMS.includes(plan.look.film)) r.fail("look.film", `must be one of ${FILMS.join(", ")}`);
      if (plan.look.contrast !== undefined) {
        if (!CONTRASTS.includes(plan.look.contrast)) r.fail("look.contrast", `must be one of ${CONTRASTS.join(", ")}`);
        else if ((plan.look.film ?? "standard") === "standard" && plan.look.contrast !== "none") r.fail("look.contrast", 'is read only when look.film is "agx" or "filmic"');
      }
      if (plan.look.exposure !== undefined) r.number(plan.look.exposure, "look.exposure", { min: -10, max: 10 });
      if (plan.look.bounce !== undefined && typeof plan.look.bounce !== "boolean") r.fail("look.bounce", "must be true or false");
    }
  }

  if (!isRecord(plan.sky)) r.fail("sky", "is missing: the sun and the sky that light the set");
  else {
    r.keys(plan.sky, "sky", ["kind", "sun", "strength", "colour", "horizon_colour", "air", "dust", "ozone", "altitude", "haze"]);
    r.number(plan.sky.strength, "sky.strength", { min: 0, max: 20 });
    const skyKind = plan.sky.kind === undefined ? "gradient" : plan.sky.kind;
    if (!SKY_KINDS.includes(skyKind)) r.fail("sky.kind", `must be one of ${SKY_KINDS.join(", ")}`);
    if (skyKind === "physical") {
      // a sky worked out from the sun's height and the air, so its colour and the light it gives agree with the sun
      for (const key of ["air", "dust", "ozone"]) if (plan.sky[key] !== undefined) r.number(plan.sky[key], `sky.${key}`, { min: 0, max: 10 });
      if (plan.sky.altitude !== undefined) r.number(plan.sky.altitude, "sky.altitude", { min: 0, max: 60000 });
      for (const key of ["colour", "horizon_colour"]) if (plan.sky[key] !== undefined) r.fail(`sky.${key}`, "is not read by a physical sky: leave it out");
    } else {
      for (const key of ["air", "dust", "ozone", "altitude"]) if (plan.sky[key] !== undefined) r.fail(`sky.${key}`, 'is read only when sky.kind is "physical"');
      r.colour(plan.sky.colour, "sky.colour");
      r.colour(plan.sky.horizon_colour, "sky.horizon_colour");
    }
    const sun = plan.sky.sun;
    if (!isRecord(sun)) r.fail("sky.sun", "is missing: where the sun stands and how strong it is");
    else {
      r.keys(sun, "sky.sun", ["elevation", "azimuth", "strength", "angle", "colour", "glow"]);
      r.number(sun.elevation, "sky.sun.elevation", { min: 0.5, max: 90 });
      r.number(sun.azimuth, "sky.sun.azimuth", { min: -360, max: 720 });
      r.number(sun.strength, "sky.sun.strength", { min: 0, max: 50 });
      r.number(sun.angle, "sky.sun.angle", { min: 0.01, max: 30 });
      r.colour(sun.colour, "sky.sun.colour");
      if (sun.glow !== undefined) {
        // the bright sky round the sun, as the camera sees it: a picture in the sky. It lights nothing, the lamp
        // and its shadows are not changed by it, and it is sky to the count
        if (!isRecord(sun.glow)) r.fail("sky.sun.glow", "must be a record with a size and a strength");
        else {
          r.keys(sun.glow, "sky.sun.glow", GLOW_FIELDS);
          r.number(sun.glow.size, "sky.sun.glow.size", { min: 1, max: 90 });
          r.number(sun.glow.strength, "sky.sun.glow.strength", { min: 0, max: 50 });
          r.colour(sun.glow.colour, "sky.sun.glow.colour");
        }
      }
    }
    if (plan.sky.haze !== undefined) {
      // the air between the camera and a far object: the object fades toward the sky's colour at the horizon.
      // It is in the materials, so it is in the scene file; it covers nothing and uncovers nothing
      const haze = plan.sky.haze;
      if (!isRecord(haze)) r.fail("sky.haze", "must be a record with a start, a full and a strength");
      else {
        r.keys(haze, "sky.haze", HAZE_FIELDS);
        const start = r.number(haze.start, "sky.haze.start", { min: 0, max: LIMITS.reach });
        const full = r.number(haze.full, "sky.haze.full", { above: 0, max: 10 * LIMITS.reach });
        r.number(haze.strength, "sky.haze.strength", { min: 0, max: 1 });
        r.colour(haze.colour, "sky.haze.colour");
        if (start !== null && full !== null && full <= start) r.fail("sky.haze.full", "must be further than sky.haze.start: it is the distance at which the haze is nearly whole");
      }
    }
  }

  const cameraNames = new Set();
  cameraNames.pixels = 0;
  cameraNames.heights = [];
  if (plan.views !== undefined) {
    if (!Array.isArray(plan.views) || plan.views.length > LIMITS.views) r.fail("views", `must be a list of at most ${LIMITS.views} cameras`);
    else {
      plan.views.forEach((view, i) => readCamera(view, `views[${i}]`, r, cameraNames, false));
      counts.views = plan.views.length;
    }
  }
  if (plan.orbits !== undefined) {
    if (!Array.isArray(plan.orbits) || plan.orbits.length > LIMITS.orbits) r.fail("orbits", `must be a list of at most ${LIMITS.orbits} orbits`);
    else {
      plan.orbits.forEach((orbit, i) => {
        counts.orbitFrames += readCamera(orbit, `orbits[${i}]`, r, cameraNames, true) ?? 0;
      });
      counts.orbits = plan.orbits.length;
      if (counts.orbitFrames > LIMITS.orbitFramesTotal) r.fail("orbits", `ask for ${counts.orbitFrames} frames in all; ${LIMITS.orbitFramesTotal} is the most one build renders`);
    }
  }

  if (cameraNames.pixels > LIMITS.pixelsTotal) r.fail("views", `and orbits ask for ${Math.round(cameraNames.pixels / 1e6)} million pixels in all at full size; ${LIMITS.pixelsTotal / 1e6} million is the most one build renders. Use fewer orbit frames or a smaller frame`);

  if (!isRecord(plan.ground)) r.fail("ground", "is missing: what lies under and beyond the set, so that no view looks into nothing");
  else {
    const g = plan.ground;
    r.keys(g, "ground", ["level", "radius", "material", "horizon_material", "horizon_top", "note"]);
    const level = r.number(g.level, "ground.level");
    r.number(g.radius, "ground.radius", { min: 100, max: LIMITS.reach });
    const top = r.number(g.horizon_top, "ground.horizon_top");
    for (const key of ["material", "horizon_material"]) {
      if (typeof g[key] !== "string" || !materials.has(g[key])) r.fail(`ground.${key}`, g[key] === undefined ? "is missing: name one of the plan's materials" : `names a material the plan does not have: ${JSON.stringify(g[key])}`);
    }
    // a camera at or under the far floor looks at its underside, and nothing it sees is the set
    if (level !== null) for (const [where, z] of cameraNames.heights) if (z <= level) r.fail(where, `is at or below ground.level (${level}): a camera has to stand above the far floor`);
    if (level !== null && top !== null && top <= level) r.fail("ground.horizon_top", "must be above ground.level: it is the height the far band rises to, above every camera");
    if (g.note !== undefined && (typeof g.note !== "string" || g.note.length > 200)) r.fail("ground.note", "must be text of 200 characters or fewer");
  }
  return { ok: errors.length === 0, errors, counts };
}

/** Frame numbers as the stretches they make: [3, 4, 5, 9] reads "3 to 5, 9". At most `most` stretches are said. */
export function frameRangeWords(frames, most = 8) {
  const sorted = [...new Set((frames ?? []).filter((f) => Number.isInteger(f)))].sort((a, b) => a - b);
  const ranges = [];
  for (const f of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && f === last[1] + 1) last[1] = f;
    else ranges.push([f, f]);
  }
  const said = ranges.slice(0, most).map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`));
  if (ranges.length > most) said.push(`and ${ranges.length - most} more stretches`);
  return said.join(", ");
}

const share = (part, whole) => {
  if (!(whole > 0)) return "0%";
  const pct = (100 * part) / whole;
  if (pct === 0) return "0%";
  if (pct < 0.01) return "under 0.01%";
  return `${pct < 1 ? pct.toFixed(2) : pct.toFixed(1)}%`;
};

const count = (v) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

/**
 * What a build's report says, in plain words. Only the report's own counts are read, never its words.
 *
 * Void is a pixel where the camera saw no object and no sky: its ray points below the horizon and hits nothing.
 * It is counted on every rendered frame, exactly. A set whose orbit (or a named view) shows any void is
 * INCOMPLETE, and the frames are named. A frame taken from inside an object shows that object's inside and not
 * the set, so it proves nothing: a build with such a frame is INCOMPLETE too. `complete` is true only when at
 * least one frame was rendered, none of them has a void pixel and none was taken from inside an object; it is
 * null when nothing was rendered, because then nothing was measured.
 *
 * Returns { complete, words, lines, voidPixels, frames }.
 */
export function voidVerdict(report) {
  const views = Array.isArray(report?.views) ? report.views : [];
  const orbits = Array.isArray(report?.orbits) ? report.orbits : [];
  const lines = [];
  let voidPixels = 0;
  let frames = 0;
  let unread = 0;
  let within = 0;
  for (const view of views) {
    const pixels = count(view?.pixels);
    const empty = count(view?.void);
    if (pixels === null || empty === null || pixels === 0) {
      unread += 1;
      continue;
    }
    frames += 1;
    voidPixels += empty;
    const who = `View ${String(view?.name ?? "").slice(0, 40) || "unnamed"}`;
    if (empty > 0) lines.push(`${who} shows void in ${share(empty, pixels)} of its picture (${empty} pixels).`);
    if (typeof view?.inside === "string" && view.inside) {
      within += 1;
      lines.push(`${who} stands inside ${view.inside.slice(0, 60)}, or so close that the picture cuts into it. A camera inside an object does not show the set.`);
    }
  }
  for (const orbit of orbits) {
    const n = count(orbit?.frames);
    const pixels = count(orbit?.pixels);
    const who = `Orbit ${String(orbit?.name ?? "").slice(0, 40) || "unnamed"}`;
    if (n === null || pixels === null || n === 0 || pixels === 0 || !Array.isArray(orbit?.void_frames)) {
      unread += 1;
      continue;
    }
    frames += n;
    const bad = orbit.void_frames.filter((f) => count(f?.frame) !== null && count(f?.void) !== null && f.void > 0);
    if (bad.length > 0) {
      const worst = bad.reduce((a, b) => (b.void > a.void ? b : a));
      voidPixels += bad.reduce((sum, f) => sum + f.void, 0);
      lines.push(`${who} shows void in ${bad.length} of its ${n} frames: ${frameRangeWords(bad.map((f) => f.frame))}. The worst is frame ${worst.frame}, with ${share(worst.void, pixels)} of the picture.`);
    }
    const inside = Array.isArray(orbit?.inside_frames) ? orbit.inside_frames.filter((f) => count(f?.frame) !== null) : [];
    if (inside.length > 0) {
      within += inside.length;
      const what = [...new Set(inside.map((f) => String(f.object ?? "an object").slice(0, 60)))].slice(0, 3).join(", ");
      lines.push(`${who} passes inside ${what} on ${inside.length} of its ${n} frames: ${frameRangeWords(inside.map((f) => f.frame))}. A camera inside an object does not show the set.`);
    }
  }
  const skipped = Array.isArray(report?.skipped) ? report.skipped.length : 0;
  if (skipped > 0) lines.push(`${skipped} ${skipped === 1 ? "object was" : "objects were"} not built: ${report.skipped.slice(0, 4).map((s) => `${String(s?.name ?? "").slice(0, 40)} (${String(s?.why ?? "").slice(0, 80)})`).join("; ")}.`);
  const flat = Array.isArray(report?.flat_materials) ? report.flat_materials.length : 0;
  if (flat > 0) lines.push(`${flat} ${flat === 1 ? "material is" : "materials are"} drawn as a flat colour: ${report.flat_materials.slice(0, 4).map((m) => String(m?.name ?? "").slice(0, 40)).join(", ")}. A pbr material is textured once it names a base_colour file.`);
  const textured = Array.isArray(report?.textured_materials) ? report.textured_materials.length : 0;
  if (textured > 0) lines.push(`${textured} ${textured === 1 ? "material is" : "materials are"} drawn from picture files: ${report.textured_materials.slice(0, 6).map((m) => String(m?.name ?? "").slice(0, 40)).join(", ")}${textured > 6 ? " and others" : ""}.`);
  if (unread > 0) lines.push(`${unread} ${unread === 1 ? "picture has" : "pictures have"} no count in the report.`);
  if (frames === 0) {
    return { complete: null, words: "Nothing was rendered, so nothing was measured. Add a view or an orbit to the plan and build again.", lines, voidPixels: 0, frames: 0 };
  }
  // an object the plan asks for and the build left out is a hole in the set, whatever the frames show
  if (voidPixels > 0 || unread > 0 || within > 0 || skipped > 0) {
    return { complete: false, words: `Incomplete. ${lines.join(" ")}`.trim(), lines, voidPixels, frames };
  }
  const tail = lines.length ? ` ${lines.join(" ")}` : "";
  return { complete: true, words: `No void in ${frames} rendered ${frames === 1 ? "frame" : "frames"}: every pixel saw an object or the sky. The far ground counts as an object and closes most views, so this does not say the set is finished.${tail}`, lines, voidPixels: 0, frames };
}
