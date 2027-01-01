// Same rules as workers/blender/shotGuide.mjs. shotGuide.test.ts holds the two together.
// @ts-nocheck
// A shot guide's spec, checked. Guide version 1 (workers/blender/README.md, "A shot guide").
//
// A shot guide is one shot's camera move and blocking, rendered from a built set: where the camera stands on
// every frame, where it looks, and where the people are. It is a guide. The final picture is generated from it
// later, by a paid step that is not part of this job, so nothing in a guide asks for a look: there is no
// material, sky or texture field here. This module refuses a bad guide with plain sentences that name the field,
// and says what a render's report means. It runs in three places and gives the same answer in each: avt-mcp
// (shot_guide_save), edit-render-worker-api (before a job is handed over) and the Studio worker (before Blender
// starts). The edge copy is supabase/functions/_shared/shotGuide.ts, and shotGuide.test.ts holds the two
// together. No network, no file, no Blender.
//
// Nothing here frames anybody. A camera goes where its keys say: there is no cap on a move beyond the numbers
// being numbers, no rule about what it looks at and no distance it has to keep. What a render reports about a
// move (the camera inside an object, a card seen from the side, a small face) is a warning and changes nothing.
//
// A guide may leave top-level objects of the set's plan out of its own render (set.leave_out): a plate guide for a
// shot where the performer is masked in leaves out the set's own copy of what his take brings (his cushion). That
// is layout, not a look. It is off unless a guide asks, and it changes nothing but that guide's render: not the
// plan, not another guide, not a set build. A mask-in reads a guide's camera and its take card and draws no set,
// so it does not read the list.
//
// A guide may add props: plain solids (a box or a cylinder) with a flat colour, each standing still or moving along
// its own keys, for a prop the shot's action moves (a book that slides off a stack and falls). That is layout, not a
// look. A mask-in draws no set and no prop.

export const GUIDE_VERSION = 1;
export const GUIDE_FPS = 24;
/** How far from the guide's rate a take's own rate may be before the report says so (23.976 is inside it). */
export const TAKE_FPS_TOLERANCE = 0.05;

/** The two frames a guide renders at. A guide cannot name any other size. */
export const GUIDE_SIZES = { "720x1280": [720, 1280], "1080x1920": [1080, 1920], "1280x720": [1280, 720], "1920x1080": [1920, 1080] };
export const GUIDE_DEFAULT_SIZE = "720x1280";
export const GUIDE_INTERPOLATIONS = ["linear", "smooth"];
export const PERSON_KINDS = ["stand_in", "take_card"];
export const STAND_IN_POSES = ["standing", "seated_cross_legged", "lying"];
/** A prop is a plain solid: layout only, never a look. */
export const PROP_KINDS = ["box", "cylinder"];

/** The same limits guide_geometry.py holds. */
export const GUIDE_LIMITS = {
  guideChars: 100_000,
  nameChars: 80,
  noteChars: 400,
  // 20 seconds at 24 a second: the most one guide renders
  frames: 480,
  keys: 120,
  // a long line of people down a hill needs more than a dozen (CMEW H2-01, 24 Dec 2026)
  people: 60,
  pathKeys: 120,
  // millimetres on a frame 36 mm high, the way a built set's own cameras are set
  focal: [4, 2000],
  sensor: 36,
  reach: 200_000,
  // a stand-in's standing height, and a card's own height, in metres
  height: [0.3, 3],
  cardHeight: [0.1, 20],
  // a handheld shake turns the camera by up to this many degrees
  shake: 5,
  seed: 2147483647,
  takeFrame: 99_999,
  // past this many degrees off its front, a card is reported as seen from the side
  cardWarnDegrees: 20,
  // under this many pixels of face, a mouth check on a redraw of the guide is not valid
  faceMinPx: 96,
  // the most top-level objects of the set's plan one guide leaves out of its own render
  leaveOut: 20,
  // props: plain solids a guide adds, each still or moving along its own keys
  props: 12,
  propKeys: 240,
  // a box's side, a cylinder's height, and a cylinder's radius, in metres
  propSize: [0.01, 20],
  propRadius: [0.005, 10],
};

const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** A number, read strictly: a JSON number that is finite. Text, true and null are never turned into one. */
export function strictGuideNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** An asset's id, as a guide names a take or its matte: a uuid and nothing else. Pure. */
export function takeAssetIdOk(id) {
  return typeof id === "string" && UUID.test(id);
}

function makeReader(errors) {
  const fail = (where, words) => {
    if (errors.length < 60) errors.push(`${where} ${words}`);
    return null;
  };
  const number = (v, where, { min = -GUIDE_LIMITS.reach, max = GUIDE_LIMITS.reach, integer = false } = {}) => {
    const n = strictGuideNumber(v);
    if (n === null) return fail(where, v === undefined ? "is missing" : "must be a number");
    if (integer && !Number.isInteger(n)) return fail(where, "must be a whole number");
    if (n < min || n > max) return fail(where, `must be between ${min} and ${max}`);
    return n;
  };
  const optional = (v, where, opts) => (v === undefined ? undefined : number(v, where, opts));
  const list = (v, where, length, opts) => {
    if (!Array.isArray(v) || v.length !== length) return fail(where, v === undefined ? "is missing" : `must be ${length} numbers`);
    const out = v.map((item, i) => number(item, `${where}[${i}]`, opts));
    return out.every((n) => n !== null) ? out : null;
  };
  const text = (v, where, most) => {
    if (v !== undefined && (typeof v !== "string" || v.length > most)) fail(where, `must be text of ${most} characters or fewer`);
  };
  const keys = (rec, where, allowed) => {
    for (const key of Object.keys(rec)) if (!allowed.includes(key)) fail(`${where}.${key}`, `is not a field of the guide here. The fields are: ${allowed.join(", ")}`);
  };
  /** Keys in order of frame: each a record, each frame a whole number inside the guide and after the one before. */
  const frameKeys = (list_, where, frames, most, least = 1) => {
    if (!Array.isArray(list_)) return fail(where, list_ === undefined ? "is missing" : "must be a list of keys");
    if (list_.length < least || list_.length > most) return fail(where, `must have ${least} to ${most} keys, not ${list_.length}`);
    let before = 0;
    let ok = true;
    list_.forEach((key, i) => {
      if (!isRecord(key)) {
        fail(`${where}[${i}]`, "must be a record");
        ok = false;
        return;
      }
      const frame = number(key.frame, `${where}[${i}].frame`, { min: 1, max: frames ?? GUIDE_LIMITS.frames, integer: true });
      if (frame !== null && frame <= before) fail(`${where}[${i}].frame`, `is ${frame}: a key comes after the one before it (${before})`);
      if (frame === null || frame <= before) ok = false;
      else before = frame;
    });
    return ok ? list_ : null;
  };
  return { fail, number, optional, list, text, keys, frameKeys };
}

function readCamera(camera, frames, r) {
  if (!isRecord(camera)) return r.fail("camera", camera === undefined ? "is missing" : "must be a record with keys");
  r.keys(camera, "camera", ["keys", "interpolation", "shake", "note"]);
  r.text(camera.note, "camera.note", GUIDE_LIMITS.noteChars);
  if (camera.interpolation !== undefined && !GUIDE_INTERPOLATIONS.includes(camera.interpolation)) r.fail("camera.interpolation", `must be one of ${GUIDE_INTERPOLATIONS.join(", ")}`);
  if (camera.shake !== undefined) {
    if (!isRecord(camera.shake)) r.fail("camera.shake", "must be a record with an amplitude");
    else {
      r.keys(camera.shake, "camera.shake", ["amplitude", "seed"]);
      r.number(camera.shake.amplitude, "camera.shake.amplitude", { min: 0, max: GUIDE_LIMITS.shake });
      r.optional(camera.shake.seed, "camera.shake.seed", { min: 0, max: GUIDE_LIMITS.seed, integer: true });
    }
  }
  const keys = r.frameKeys(camera.keys, "camera.keys", frames, GUIDE_LIMITS.keys);
  if (!Array.isArray(camera.keys)) return;
  let looks = 0;
  let turns = 0;
  camera.keys.forEach((key, i) => {
    if (!isRecord(key)) return;
    const where = `camera.keys[${i}]`;
    r.keys(key, where, ["frame", "at", "look_at", "heading", "tilt", "focal"]);
    const at = r.list(key.at, `${where}.at`, 3);
    r.number(key.focal, `${where}.focal`, { min: GUIDE_LIMITS.focal[0], max: GUIDE_LIMITS.focal[1] });
    if (key.look_at !== undefined) {
      looks += 1;
      const target = r.list(key.look_at, `${where}.look_at`, 3);
      if (key.heading !== undefined || key.tilt !== undefined) r.fail(where, "gives both look_at and a heading or tilt: a key looks at a point, or it has a heading and a tilt");
      if (at && target && Math.hypot(target[0] - at[0], target[1] - at[1], target[2] - at[2]) < 1e-6) r.fail(`${where}.look_at`, "is the point the camera stands on: it has nowhere to look");
    } else {
      turns += 1;
      r.number(key.heading, `${where}.heading`, { min: -36000, max: 36000 });
      r.optional(key.tilt, `${where}.tilt`, { min: -90, max: 90 });
    }
  });
  if (keys && looks > 0 && turns > 0) r.fail("camera.keys", `mix the two ways to aim: ${looks} look at a point and ${turns} give a heading. Every key of one move aims the same way`);
}

const PERSON_COMMON = ["name", "kind", "heading", "note", "mark"];
const PERSON_FIELDS = {
  stand_in: ["at", "path", "pose", "height", "colour"],
  take_card: ["at", "height", "take_asset_id", "matte_asset_id", "start_frame", "count", "anchor", "face_width"],
};

function readPerson(person, where, frames, r) {
  if (!isRecord(person)) return r.fail(where, "must be a record with a name and a kind");
  if (typeof person.name !== "string" || !NAME.test(person.name)) r.fail(`${where}.name`, person.name === undefined ? "is missing" : "must be 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit");
  if (!PERSON_KINDS.includes(person.kind)) return r.fail(`${where}.kind`, `must be one of ${PERSON_KINDS.join(", ")}`);
  r.keys(person, where, [...PERSON_COMMON, ...PERSON_FIELDS[person.kind]]);
  r.text(person.note, `${where}.note`, GUIDE_LIMITS.noteChars);
  r.optional(person.heading, `${where}.heading`, { min: -36000, max: 36000 });
  if (person.mark !== undefined && (typeof person.mark !== "string" || !NAME.test(person.mark))) r.fail(`${where}.mark`, "must be the name of a mark on the set's plan");
  if (person.kind === "stand_in") {
    if (person.pose !== undefined && !STAND_IN_POSES.includes(person.pose)) r.fail(`${where}.pose`, `must be one of ${STAND_IN_POSES.join(", ")}`);
    r.optional(person.height, `${where}.height`, { min: GUIDE_LIMITS.height[0], max: GUIDE_LIMITS.height[1] });
    if (person.colour !== undefined) r.list(person.colour, `${where}.colour`, 3, { min: 0, max: 1 });
    if (person.path !== undefined) {
      if (person.at !== undefined) r.fail(where, "gives both at and path: a person stands at one place, or moves along a path");
      const path = r.frameKeys(person.path, `${where}.path`, frames, GUIDE_LIMITS.pathKeys, 2);
      if (Array.isArray(person.path)) {
        person.path.forEach((key, i) => {
          if (!isRecord(key)) return;
          r.keys(key, `${where}.path[${i}]`, ["frame", "at", "heading"]);
          r.list(key.at, `${where}.path[${i}].at`, 3);
          r.optional(key.heading, `${where}.path[${i}].heading`, { min: -36000, max: 36000 });
        });
      }
      return path;
    }
    if (person.at === undefined && person.mark === undefined) r.fail(`${where}.at`, "is missing: give a place, a path, or a mark of the set's plan");
    else if (person.at !== undefined) r.list(person.at, `${where}.at`, 3);
    return person;
  }
  if (person.at === undefined && person.mark === undefined) r.fail(`${where}.at`, "is missing: give a place or a mark of the set's plan");
  else if (person.at !== undefined) r.list(person.at, `${where}.at`, 3);
  r.number(person.height, `${where}.height`, { min: GUIDE_LIMITS.cardHeight[0], max: GUIDE_LIMITS.cardHeight[1] });
  // The take and its matte are assets of the project, named by id. A guide names no folder, file or link: the
  // worker is handed each file by AVT when it claims the job, after AVT has checked whose it is.
  for (const field of ["take_asset_id", "matte_asset_id"]) {
    if (!takeAssetIdOk(person[field])) r.fail(`${where}.${field}`, person[field] === undefined ? "is missing" : "must be the id (a uuid) of a video asset of this project");
  }
  if (takeAssetIdOk(person.take_asset_id) && takeAssetIdOk(person.matte_asset_id) && person.take_asset_id.toLowerCase() === person.matte_asset_id.toLowerCase()) {
    r.fail(`${where}.matte_asset_id`, "is the take itself: the matte is a second video, the take's matte as a grey picture, frame for frame");
  }
  r.number(person.start_frame, `${where}.start_frame`, { min: 1, max: GUIDE_LIMITS.takeFrame, integer: true });
  r.number(person.count, `${where}.count`, { min: 1, max: GUIDE_LIMITS.takeFrame, integer: true });
  if (person.anchor !== undefined) r.list(person.anchor, `${where}.anchor`, 2, { min: 0, max: 1 });
  r.optional(person.face_width, `${where}.face_width`, { min: 0.005, max: 1 });
  return person;
}

/**
 * set.leave_out, checked: a list of at most GUIDE_LIMITS.leaveOut names, each once, each held to the pattern a
 * plan object's own name is held to (NAME: setPlan.mjs holds its objects to the same one), so a name no plan could
 * have is refused at the save. Whether the plan has an object of each name is not asked here: this check has no
 * plan (leaveOutFromPlan).
 */
function readLeaveOut(list, r) {
  if (list === undefined) return;
  if (!Array.isArray(list)) return r.fail("set.leave_out", "must be a list of names: the top-level objects of the set's plan this guide leaves out of its own render");
  if (list.length > GUIDE_LIMITS.leaveOut) return r.fail("set.leave_out", `has ${list.length} names; ${GUIDE_LIMITS.leaveOut} is the most`);
  const seen = new Set();
  list.forEach((name, i) => {
    if (typeof name !== "string" || !NAME.test(name)) return r.fail(`set.leave_out[${i}]`, "must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit");
    if (seen.has(name)) r.fail(`set.leave_out[${i}]`, `is ${JSON.stringify(name)}, and the list already names it`);
    seen.add(name);
  });
}

const PROP_FIELDS = {
  box: ["name", "kind", "size", "colour", "at", "rotate", "path", "interpolation", "note"],
  cylinder: ["name", "kind", "radius", "height", "colour", "at", "rotate", "path", "interpolation", "note"],
};

/**
 * One prop, checked. A prop is a plain solid (a box or a cylinder) with a flat colour: layout only, never a look.
 * Its `at` is the centre of its bottom face, the way a box of the set's plan stands. It stands at one place (at, and
 * optionally rotate in degrees about X, Y and Z), or moves along a path of keys {frame, at, rotate}, held before the
 * first key and after the last, joined by straight lines (linear, the default) or a curve with no corner (smooth).
 */
function readProp(prop, where, frames, r) {
  if (!isRecord(prop)) return r.fail(where, "must be a record with a name and a kind");
  if (typeof prop.name !== "string" || !NAME.test(prop.name)) r.fail(`${where}.name`, prop.name === undefined ? "is missing" : "must be 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit");
  if (!PROP_KINDS.includes(prop.kind)) return r.fail(`${where}.kind`, prop.kind === undefined ? "is missing" : `must be one of ${PROP_KINDS.join(", ")}`);
  r.keys(prop, where, PROP_FIELDS[prop.kind]);
  r.text(prop.note, `${where}.note`, GUIDE_LIMITS.noteChars);
  if (prop.kind === "box") r.list(prop.size, `${where}.size`, 3, { min: GUIDE_LIMITS.propSize[0], max: GUIDE_LIMITS.propSize[1] });
  else {
    r.number(prop.radius, `${where}.radius`, { min: GUIDE_LIMITS.propRadius[0], max: GUIDE_LIMITS.propRadius[1] });
    r.number(prop.height, `${where}.height`, { min: GUIDE_LIMITS.propSize[0], max: GUIDE_LIMITS.propSize[1] });
  }
  if (prop.colour !== undefined) r.list(prop.colour, `${where}.colour`, 3, { min: 0, max: 1 });
  if (prop.path === undefined) {
    if (prop.interpolation !== undefined) r.fail(`${where}.interpolation`, "is for a prop that moves along a path: this one stands at one place");
    r.list(prop.at, `${where}.at`, 3);
    if (prop.rotate !== undefined) r.list(prop.rotate, `${where}.rotate`, 3, { min: -36000, max: 36000 });
    return prop;
  }
  if (prop.at !== undefined || prop.rotate !== undefined) r.fail(where, "gives at or rotate and a path: a prop stands at one place, or moves along a path whose keys each give at and rotate");
  if (prop.interpolation !== undefined && !GUIDE_INTERPOLATIONS.includes(prop.interpolation)) r.fail(`${where}.interpolation`, `must be one of ${GUIDE_INTERPOLATIONS.join(", ")}`);
  const path = r.frameKeys(prop.path, `${where}.path`, frames, GUIDE_LIMITS.propKeys, 2);
  if (Array.isArray(prop.path)) {
    prop.path.forEach((key, i) => {
      if (!isRecord(key)) return;
      r.keys(key, `${where}.path[${i}]`, ["frame", "at", "rotate"]);
      r.list(key.at, `${where}.path[${i}].at`, 3);
      if (key.rotate !== undefined) r.list(key.rotate, `${where}.path[${i}].rotate`, 3, { min: -36000, max: 36000 });
    });
  }
  return path;
}

/**
 * Check a guide. Returns { ok, errors, counts }. `errors` are sentences that name the field. `counts` is what the
 * guide asks for: frames, the frame's size, camera keys, the people by kind, and the props (moving ones too). Pure.
 */
export function validateGuide(guide) {
  const errors = [];
  const r = makeReader(errors);
  const counts = { frames: 0, seconds: 0, width: 0, height: 0, keys: 0, people: 0, stand_ins: 0, take_cards: 0, moving: 0, props: 0, moving_props: 0 };
  const done = () => ({ ok: errors.length === 0, errors, counts });
  if (!isRecord(guide)) {
    errors.push("The guide must be a record.");
    return done();
  }
  let size = 0;
  try {
    size = JSON.stringify(guide).length;
  } catch {
    errors.push("The guide cannot be written as JSON.");
    return done();
  }
  if (size > GUIDE_LIMITS.guideChars) {
    errors.push(`The guide is ${size} characters of JSON; ${GUIDE_LIMITS.guideChars} is the most.`);
    return done();
  }
  r.keys(guide, "guide", ["version", "name", "note", "set", "shot_id", "frames", "size", "camera", "people", "props"]);
  if (guide.version !== GUIDE_VERSION) r.fail("version", `must be ${GUIDE_VERSION}`);
  r.text(guide.name, "name", GUIDE_LIMITS.nameChars);
  r.text(guide.note, "note", GUIDE_LIMITS.noteChars);
  if (!isRecord(guide.set)) r.fail("set", guide.set === undefined ? "is missing: a guide names the built set it is rendered from" : "must be a record with an id and a plan_revision");
  else {
    r.keys(guide.set, "set", ["id", "plan_revision", "leave_out"]);
    if (typeof guide.set.id !== "string" || !UUID.test(guide.set.id)) r.fail("set.id", "must be the built set's id");
    r.number(guide.set.plan_revision, "set.plan_revision", { min: 1, max: 2147483647, integer: true });
    readLeaveOut(guide.set.leave_out, r);
  }
  if (typeof guide.shot_id !== "string" || !UUID.test(guide.shot_id)) r.fail("shot_id", guide.shot_id === undefined ? "is missing: a guide is for one shot" : "must be the shot's id");
  const frames = r.number(guide.frames, "frames", { min: 1, max: GUIDE_LIMITS.frames, integer: true });
  if (guide.size !== undefined && !Object.hasOwn(GUIDE_SIZES, guide.size)) r.fail("size", `must be one of ${Object.keys(GUIDE_SIZES).join(", ")}`);
  readCamera(guide.camera, frames, r);
  const people = guide.people === undefined ? [] : guide.people;
  if (!Array.isArray(people)) r.fail("people", "must be a list");
  else if (people.length > GUIDE_LIMITS.people) r.fail("people", `has ${people.length}; ${GUIDE_LIMITS.people} is the most`);
  else {
    const seen = new Set();
    people.forEach((person, i) => {
      readPerson(person, `people[${i}]`, frames, r);
      if (!isRecord(person) || typeof person.name !== "string") return;
      const key = person.name.toLowerCase();
      if (seen.has(key)) r.fail(`people[${i}].name`, `is "${person.name}", and another person has that name`);
      seen.add(key);
      counts.people += 1;
      if (person.kind === "stand_in") counts.stand_ins += 1;
      if (person.kind === "take_card") counts.take_cards += 1;
      if (person.kind === "stand_in" && person.path !== undefined) counts.moving += 1;
    });
  }
  const props = guide.props === undefined ? [] : guide.props;
  if (!Array.isArray(props)) r.fail("props", "must be a list");
  else if (props.length > GUIDE_LIMITS.props) r.fail("props", `has ${props.length}; ${GUIDE_LIMITS.props} is the most`);
  else {
    const seen = new Set();
    props.forEach((prop, i) => {
      readProp(prop, `props[${i}]`, frames, r);
      if (!isRecord(prop) || typeof prop.name !== "string") return;
      const key = prop.name.toLowerCase();
      if (seen.has(key)) r.fail(`props[${i}].name`, `is "${prop.name}", and another prop has that name`);
      seen.add(key);
      counts.props += 1;
      if (prop.path !== undefined) counts.moving_props += 1;
    });
  }
  const [width, height] = GUIDE_SIZES[Object.hasOwn(GUIDE_SIZES, guide.size) ? guide.size : GUIDE_DEFAULT_SIZE];
  counts.frames = frames ?? 0;
  counts.seconds = Math.round(((frames ?? 0) / GUIDE_FPS) * 1000) / 1000;
  counts.width = width;
  counts.height = height;
  counts.keys = Array.isArray(guide.camera?.keys) ? guide.camera.keys.length : 0;
  return done();
}

/** The frame a checked guide renders at: [width, height]. */
export function guideSize(guide) {
  return GUIDE_SIZES[Object.hasOwn(GUIDE_SIZES, guide?.size) ? guide.size : GUIDE_DEFAULT_SIZE];
}

/** The take frame a card shows on each guide frame: frame 1 shows `start_frame`, and the take's last frame is held. */
export function takeFramesOf(person, frames) {
  const out = [];
  for (let n = 0; n < frames; n += 1) out.push(Math.min(person.start_frame + n, person.start_frame + person.count - 1));
  return out;
}

/**
 * The stretch of the take a card needs decoded: its first frame (counted from 1, as the take's own frames are) and
 * how many, which is never more than the guide has frames. Pure.
 */
export function takeNeedOf(person, frames) {
  const count = Math.min(person.count, frames);
  return { first: person.start_frame, count, last: person.start_frame + count - 1 };
}

/** The props of a checked guide, in the guide's order: [] when it has none. */
export function propsOf(guide) {
  return (Array.isArray(guide?.props) ? guide.props : []).filter((p) => isRecord(p) && typeof p.name === "string");
}

/** The take cards of a checked guide, in the guide's order. */
export function takeCardsOf(guide) {
  return (Array.isArray(guide?.people) ? guide.people : []).filter((p) => isRecord(p) && p.kind === "take_card");
}

/**
 * The names a checked guide leaves out of its set, in the guide's order: [] when it names none. They are top-level
 * objects of the set's plan, left out of this guide's own render and of nothing else: the plan is not changed, and
 * no other guide, set build or mask-in reads this list. Nothing leaves an object out unless a guide names it.
 */
export function leaveOutOf(guide) {
  const list = isRecord(guide?.set) ? guide.set.leave_out : undefined;
  return Array.isArray(list) ? list.filter((name) => typeof name === "string") : [];
}

/** Whether an object of this name is somewhere under a plan node: in a group's children or a repeat's child. */
function holdsNamed(node, name, depth = 0) {
  if (!isRecord(node) || depth > 12) return false;
  const under = [...(Array.isArray(node.children) ? node.children : []), node.child];
  return under.some((inner) => isRecord(inner) && (inner.name === name || holdsNamed(inner, name, depth + 1)));
}

/**
 * A guide's leave_out, held to the plan the guide is rendered from. Every name has to be the name of a top-level
 * object of that plan (a group or a repeat goes with everything it makes), and something has to be left to draw.
 * A name the plan does not have is never passed over: the answer lists it, and when the name is an object inside
 * a top-level one, says which to name instead. Pure. Returns { ok: true, names } or { ok: false, missing, error }.
 */
export function leaveOutFromPlan(guide, plan) {
  const names = leaveOutOf(guide);
  if (names.length === 0) return { ok: true, names };
  const top = (Array.isArray(plan?.objects) ? plan.objects : []).filter(isRecord);
  const missing = names.filter((name) => !top.some((node) => node.name === name));
  if (missing.length > 0) {
    const one = missing.length === 1;
    const inside = missing
      .map((name) => [name, top.find((node) => typeof node.name === "string" && holdsNamed(node, name))])
      .filter(([, holder]) => holder)
      .map(([name, holder]) => ` ${JSON.stringify(name)} is inside ${JSON.stringify(holder.name)}: name that.`)
      .join("");
    return {
      ok: false,
      missing,
      error: `the guide leaves out ${missing.map((name) => JSON.stringify(name)).join(", ")}, and the set's plan has no top-level object of ${one ? "that name" : "those names"}.${inside} set.leave_out names top-level objects of the plan, each by its name. Read the plan as it is now, correct the list, save the guide and queue it again.`,
    };
  }
  if (!top.some((node) => !names.includes(node.name))) {
    return { ok: false, missing: [], error: "the guide leaves out every object of the set's plan: there would be no set to draw. Take a name off set.leave_out, save the guide and queue it again." };
  }
  return { ok: true, names };
}

/** What a render says of the objects it left out, in one sentence. `objects` is how many drawn objects that removed. Pure. */
export function leftOutWords(names, objects) {
  const count = Number.isInteger(objects) && objects >= 0 ? objects : 0;
  return `Left out of this render, as the guide asks: ${(Array.isArray(names) ? names : []).join(", ")}. That is ${count} drawn object${count === 1 ? "" : "s"} fewer than the plan lays out. The plan is not changed.`;
}

/** The three stills a render keeps, and the guide frame each one is: first, middle, last. */
export function guideStills(frames) {
  return [
    { label: "first", frame: 1, file: "still_first.png" },
    { label: "middle", frame: Math.floor((frames + 1) / 2), file: "still_middle.png" },
    { label: "last", frame: frames, file: "still_last.png" },
  ];
}

/** Stretches of frames as words: [[3, 5], [9, 9]] is "3 to 5, 9". */
export function guideRangeWords(ranges, most = 4) {
  const list = Array.isArray(ranges) ? ranges : [];
  const words = list.slice(0, most).map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`));
  return words.join(", ") + (list.length > most ? `, and ${list.length - most} more` : "");
}

const framesIn = (ranges) => (Array.isArray(ranges) ? ranges : []).reduce((sum, r) => sum + (Array.isArray(r) ? r[1] - r[0] + 1 : 0), 0);

/**
 * What a render's report says, in sentences. Each line is a warning: none of them stopped the render, and none
 * of them changed the move. `tone` is "ok" when there is nothing to warn about. Pure; reads only the report.
 */
export function guideVerdict(report) {
  if (!isRecord(report)) return { tone: "none", headline: "This guide has not been rendered.", lines: [] };
  const frames = Number(report.frames) || 0;
  const lines = [];
  const voids = Array.isArray(report.void?.frames) ? report.void.frames : [];
  if (voids.length) {
    const worst = report.void.worst;
    lines.push(`${voids.length} of ${frames} frames show void, where the set has nothing${worst ? ` (most on frame ${worst.frame}: ${(worst.void_share * 100).toFixed(2)}% of the frame)` : ""}.`);
  }
  const inside = Array.isArray(report.inside_frames) ? report.inside_frames : [];
  if (inside.length) {
    const names = [...new Set(inside.map((f) => f.object))].slice(0, 3).join(", ");
    lines.push(`The camera stands inside an object, or cuts into one, on ${inside.length} of ${frames} frames (${names}).`);
  }
  const under = framesIn(report.under_ground_frames);
  if (under) lines.push(`The camera is under the ground on ${under} of ${frames} frames (${guideRangeWords(report.under_ground_frames)}).`);
  for (const person of Array.isArray(report.people) ? report.people : []) {
    if (!isRecord(person) || person.kind !== "take_card") continue;
    const side = framesIn(person.angle?.warn_frames);
    const behind = framesIn(person.angle?.behind_frames);
    if (side || behind) {
      lines.push(`${person.name}: the card is seen from more than ${person.angle.warn_past} degrees off its front on ${side + behind} of ${frames} frames${behind ? `, and from behind on ${behind}` : ""} (most ${Number(person.angle.most).toFixed(1)} degrees). A card is one flat view of the take.`);
    }
    // AVT works the angle out itself when it accepts a render, and keeps its own: this says the worker's was another
    if (person.angle?.differs_count) {
      lines.push(`${person.name}: the worker's own angle to the card was not the one AVT worked out on ${person.angle.differs_count} of ${frames} frames (${Number(person.angle.differs_most).toFixed(1)} degrees apart at most). AVT's is the one kept.`);
    }
    if (person.face?.under_count) lines.push(`${person.name}: the face is under ${person.face.limit} pixels wide on ${person.face.under_count} of ${frames} frames (least ${Math.round(Number(person.face.least))}). A mouth check on a redraw is not valid there.`);
    const held = framesIn(person.take?.held_frames);
    if (held) lines.push(`${person.name}: the take's last frame is held for ${held} frames.`);
    // a card shows one take frame on each guide frame, whatever rate the take was stored at
    const rate = person.take?.source?.fps;
    if (typeof rate === "number" && Number.isFinite(rate) && rate > 0 && Math.abs(rate - GUIDE_FPS) > TAKE_FPS_TOLERANCE) {
      lines.push(`${person.name}: the take is ${Number(rate.toFixed(3))} frames a second and a guide is ${GUIDE_FPS}. The card shows one take frame on each guide frame, so the take plays at ${(GUIDE_FPS / rate).toFixed(2)} of its own speed. Nothing was changed: a take exported at ${GUIDE_FPS} frames a second plays at its own speed.`);
    }
  }
  if (!lines.length) return { tone: "ok", headline: `The guide rendered ${frames} frames with nothing to warn about.`, lines };
  return { tone: "warn", headline: `The guide rendered ${frames} frames. ${lines.length} thing${lines.length === 1 ? "" : "s"} to know; none of them changed the move.`, lines };
}
