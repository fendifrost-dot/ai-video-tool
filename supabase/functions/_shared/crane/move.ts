// Same rules as workers/blender/craneMove.mjs. craneMove.test.ts holds the two together.
// @ts-nocheck
// One shot's crane move. Not a preset library and not the c16 numbers.
// C16_REGRESSION_INPUTS exists so a test can rebuild the command that matched asset 95aba3b4.
// Nothing here fills those numbers in when a field is left empty.

export const EASES = ["sine", "linear", "ease-in", "ease-out", "cubic", "snap"];

/** Wide on purpose. A tight close-up and a fast move are allowed. Softness is not a reason to stay wide. */
export const BOUNDS = {
  frames: [1, 2400],
  pct: [10, 400],
  rise: [-8, 8],
  push: [-12, 12],
  side: [-8, 8],
  tilt: [-80, 80],
  pan: [-180, 180],
  zoom: [0.05, 12],
  lock_x: [0, 1],
  lock_y: [0, 1],
  lock_follow: [0, 100],
  lock_blend: [0, 2400],
  angle_cap: [0, 100],
  zoom_start: [0.05, 12],
  zoom_end: [0.05, 12],
  zoom_row: [0, 8000],
  zoom_col: [0, 8000],
  prow: [0, 8000],
  cards_distance: [0.1, 400],
  step: [1, 24],
  // The set's outline drawn soft, in pixels of the set's still. Empty or 0 is the hard cut.
  soft_edge: [0, 6],
  fg_distance: [0.1, 40],
  // The front-view relief: his front take laid on his measured depth. The names here (relief_*, subject3d*, the
  // table subjects_3d, the method subject-3d-build) are historical: it was called a "3D subject" until 10 Dec 2026
  // and saved shots, job rows and the worker depend on them. It is not a full 3D model: it has nothing of his sides
  // or back. See HARD_RULES, "Full 3D means full 3D".
  // depth scales his measured depth: 0 is the flat card, 1 is as measured.
  relief_depth: [0, 3],
  relief_smooth: [0.002, 0.08],
  relief_setback: [0, 1],
  // His head is held as one flat plane so a close camera cannot bend his face. relief_head is where his head ends,
  // as a share of his height from the top: empty finds it from his face on the shot's frames, 0 leaves it rounded.
  relief_head: [0, 0.6],
  relief_head_blend: [0.02, 0.5],
  // The finish (the chain's step 11). Wrap stops at 0.15: above it his outline takes a pale rim (PROBLEM_INDEX).
  finish_f_stop: [1, 64],
  finish_wrap: [0, 0.15],
  finish_edge_tween: [0, 24],
  finish_edge_colour: [0, 12],
  finish_edge_choke: [0, 0.6],
  finish_grain: [0, 8],
  finish_vignette: [0, 0.6],
  finish_scene_gain: [0.2, 2],
  // his take's pixels per metre at 4K: 1190 on camera 6547. The range is tight on purpose: one digit dropped (119)
  // would widen his outline band tenfold and lay the wrap well inside him.
  finish_ppm: [300, 10000],
  // The camera the shot's take was filmed with, and his size. These are checks against a slipped key (a focal of 15
  // for 1564, a tilt of 681 for 0.681), not limits on what a shot may use: any real lens, tripod height, tilt and
  // size sits well inside them. camera_focal is in pixels of the 1080×1920 frame (terrace_set2.py --F): a phone's
  // widest lens is about 780, its main lens about 1560, a long lens several thousand. camera_tilt stops short of
  // straight up or down, where an upright card has no picture.
  camera_focal: [50, 40000],
  camera_height: [0.01, 50],
  camera_tilt: [-89, 89],
  fg_scale: [0.01, 100],
  fg_pivot: [-1000, 1000],
};

/**
 * The finish as the Meditate rap chain ran it: rap/finish_rap.sh d1 … 11 … 0.15 0 1.7, written up in
 * docs/videos/meditate/build/08_FINISH.md. The locked shot c16 was finished by finish_integrate.sh with the same
 * four arguments (docs/recipes/HIS_TAKE_IN_A_BUILT_PLATE.md). The scene gain and the pixels per metre are read
 * off the terrace plate and camera 6547: another plate or camera needs its own. A shot that switches the finish on and leaves a number
 * empty gets the number here. They are this method's measured numbers, not a rule about any shot's framing.
 * white_plate equals white_source and exposure is 0: the finish does not change his colour. softness is 0: he is
 * never softened. Those four, and eye (which only places a top light the chain runs at 0), are not per-shot fields.
 */
export const FINISH_CHAIN = Object.freeze({
  scene_gain_rgb: Object.freeze([0.701, 0.724, 0.679]),
  white_plate: Object.freeze([163, 161, 157]),
  white_source: Object.freeze([163, 161, 157]),
  ppm: 1190,
  eye: 0.8,
  exposure: 0,
  f_stop: 11,
  wrap: 0.15,
  softness: 0,
  edge_tween: 6,
  edge_colour: 3,
  edge_choke: 0.15,
  grain: 1.7,
  vignette: 0.15,
});

/** The per-shot finish numbers: the field on the move, the key on the job, the bound, the label. */
export const FINISH_FIELDS = Object.freeze([
  ["finishFStop", "f_stop", "finish_f_stop", "Finish: lens f-stop"],
  ["finishWrap", "wrap", "finish_wrap", "Finish: light wrap on his outline"],
  ["finishEdgeTween", "edge_tween", "finish_edge_tween", "Finish: outline blend"],
  ["finishEdgeColour", "edge_colour", "finish_edge_colour", "Finish: outline colour from inside"],
  ["finishEdgeChoke", "edge_choke", "finish_edge_choke", "Finish: outline choke"],
  ["finishGrain", "grain", "finish_grain", "Finish: film grain"],
  ["finishVignette", "vignette", "finish_vignette", "Finish: vignette"],
  ["finishPpm", "ppm", "finish_ppm", "Finish: his take's pixels per metre"],
]);

/** Three gains, red green blue, or null when the field is empty. A wrong entry is an error, not a silent default. */
export function readSceneGain(raw, errors) {
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) return null;
  const parts = Array.isArray(raw) ? raw : String(raw).split(/[\s,]+/).filter((p) => p !== "");
  const nums = parts.map((p) => (typeof p === "number" ? p : Number(p)));
  const [min, max] = BOUNDS.finish_scene_gain;
  if (nums.length !== 3 || nums.some((n) => !Number.isFinite(n) || n < min || n > max)) {
    errors.push(`Finish: the scene gain is three numbers (red, green, blue) from ${min} to ${max}`);
    return null;
  }
  return nums;
}

const EASE_LETTER = {
  sine: "e",
  linear: "l",
  "ease-in": "i",
  "ease-out": "o",
  cubic: "c",
  snap: "n",
};

export function blankCrane() {
  return {
    frames: null,
    pct: null,
    rise: null,
    push: null,
    side: null,
    tilt: null,
    pan: null,
    ease: null,
    zoomStart: null,
    zoomEnd: null,
    zoomRow: null,
    zoomCol: null,
    dollyZoom: false,
    closeUp: false,
    prow: null,
    // The camera this shot's take was filmed with, and his size. All empty unless the shot fills them: the set then
    // renders with its own script's camera (terrace_set2.py: focal 1564.45, height 1 m, level) and his card unscaled.
    cameraFocal: null,
    cameraHeight: null,
    cameraTilt: null,
    fgScale: null,
    fgPivotX: null,
    fgPivotY: null,
    fgPivotZ: null,
    interp: null,
    softEdge: null,
    cards: null,
    cardsDistance: null,
    fgDir: null,
    fgDistance: null,
    subjectRow: null,
    subjectCol: null,
    subjectAuto: false,
    lockOn: false,
    lockX: null,
    lockY: null,
    lockFollow: null,
    lockFrom: null,
    lockTo: null,
    lockBlendIn: null,
    lockBlendOut: null,
    lockEase: null,
    lockAngleCap: null,
    lockTargetRow: null,
    lockTargetCol: null,
    lockTargetU: null,
    lockTargetV: null,
    lockKeys: [],
    exitFrom: null,
    exitLabel: null,
    entryFromShot: null,
    entryFrames: null,
    plate: null,
    clean: null,
    layers: null,
    // The front-view relief: off unless this shot switches it on. Nothing here frames him.
    subject3dOn: false,
    subject3dId: null,
    subject3dDepth: null,
    subject3dSmooth: null,
    subject3dSetback: null,
    subject3dHead: null,
    subject3dHeadBlend: null,
    // The finish: off unless this shot switches it on. An empty number is the chain's (FINISH_CHAIN).
    finishOn: false,
    finishFStop: null,
    finishWrap: null,
    finishEdgeTween: null,
    finishEdgeColour: null,
    finishEdgeChoke: null,
    finishGrain: null,
    finishVignette: null,
    finishPpm: null,
    finishSceneGain: null,
    keyframes: [],
  };
}

export const CLOSE_UP_NOTE =
  "A push into a close-up uses more of the plate than a wide shot. If the plate is smaller than 4K, his face can look soft. That soft close-up is the cinematic look, not a reason to stay wide.";

/**
 * Numbers that rebuilt the verified c16 command (asset 95aba3b4). A test fixture.
 * Not a default and not a preset.
 */
export const C16_REGRESSION_INPUTS = {
  frames: 192,
  pct: 200,
  rise: 0.3,
  push: 0.22,
  side: 0.05,
  tilt: -6,
  pan: 0.6,
  ease: "sine",
  prow: 926,
  interp: "Cubic",
  cards: "terrace/weapons_6547c/racks_rgba.png",
  cards_distance: 6.03,
  plate: "STUDIO/terrace/plates/c16.png",
  clean: "STUDIO/terrace/plates/c16_clean.png",
  layers: "STUDIO/terrace/layers_6547_c16",
};

export function normalizeEase(value) {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (v === "easein" || v === "in") return "ease-in";
  if (v === "easeout" || v === "out") return "ease-out";
  return EASES.includes(v) ? v : null;
}

function num(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : NaN;
}

function inBounds(n, key) {
  const [min, max] = BOUNDS[key];
  return Number.isFinite(n) && n >= min && n <= max;
}

const SUBJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const UNBOUNDED = new Set(["rise", "push", "side", "tilt", "pan", "zoom", "zoom_row", "zoom_col"]);

function readNumber(raw, key, label, errors) {
  const n = num(raw);
  if (n === null) return null;
  if (!Number.isFinite(n)) {
    errors.push(`${label} must be a finite number`);
    return null;
  }
  if (UNBOUNDED.has(key)) return n;
  if (!inBounds(n, key)) {
    const [min, max] = BOUNDS[key];
    errors.push(`${label} must be from ${min} to ${max}`);
    return null;
  }
  return n;
}

const PLAIN_DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

/**
 * The camera row and the numbers added with it (10 Dec 2026) are read strictly. Number() makes " ", false and []
 * into 0, true into 1 and "0x10" into 16, and a row of 0 would build the set on the frame's top edge without a word.
 * Here a number is a finite number, or a string that is a plain decimal once trimmed (a sign, digits, a fraction; no
 * hex, no exponent). The answer is null for an empty box and NaN for anything that is not a number.
 * The fields that were here before that date keep `num` above, so their saved shots read as they always did.
 */
export function plainNumber(value) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  if (typeof value !== "string") return NaN;
  const text = value.trim();
  return PLAIN_DECIMAL.test(text) ? Number(text) : NaN;
}

/** readNumber for a strictly read field. `reason` is said in place of "must be a number" (the camera row's). */
function readPlain(raw, key, label, errors, reason) {
  const n = plainNumber(raw);
  if (n === null) return null;
  if (Number.isNaN(n)) {
    errors.push(reason ?? `${label} must be a number`);
    return null;
  }
  return readNumber(n, key, label, errors);
}

/** The four numbers of his size, in the order terrace_set2.py --fg-scale reads them. */
export const HIS_SIZE_FIELDS = ["fgScale", "fgPivotX", "fgPivotY", "fgPivotZ"];

export const HIS_SIZE_PARTIAL =
  "His size needs all four numbers: the scale, and the floor point's x, y and z. Fill all four, or clear all four. No floor point is assumed.";

/** His size is all four numbers or none. A scale with no floor point has nothing to be taken about, and none is made up. */
export function hisSizeError(move) {
  const given = HIS_SIZE_FIELDS.filter((field) => move[field] != null).length;
  return given === 0 || given === HIS_SIZE_FIELDS.length ? null : HIS_SIZE_PARTIAL;
}

/** True when the shot names any part of its own camera. A tilt of 0 is a camera that was named level. */
export function namesOwnCamera(move) {
  return move.cameraFocal != null || move.cameraHeight != null || move.cameraTilt != null;
}

/** terrace_set2.py's own --F when the shot names none: camera 6547's focal, in pixels of the 1080×1920 frame. */
export const SET_FOCAL = 1564.45;
/** terrace_set2.py's own --H and --tilt-cam when the shot names none. */
export const SET_HEIGHT = 1;
export const SET_TILT = 0;

/**
 * The camera row (terrace_set2.py --prow) has no stand-in. The script's own fallback is 960, the middle of the frame,
 * which is no camera's measured row: camera 6547's terrace is 926 (docs/videos/meditate/build/05_BLENDER_SET.md), and
 * with 960 the racks card no longer meets the floor it stands on. Until 10 Dec 2026 an empty row rendered at 960
 * while the aim lock aimed with 926. The tool takes any plate and layers, so 926 is not filled in either: it is right
 * for 6547's still only. A job with no row is not queued and not run.
 */
export const CAMERA_ROW_EMPTY =
  "Camera row is empty. The set would be built with row 960, the middle of the frame, which is no camera's measured row. Set the row of the camera that filmed this shot's still (camera 6547's terrace is 926).";

/**
 * The camera numbers a job from this move will use, in plain words, so an empty box is never a hidden number.
 * Each number says whether the shot set it or it is the set's own.
 */
export function cameraSummary(move) {
  const own = (value, fallback, unit) => (value != null ? `${value}${unit} (this shot's)` : `${fallback}${unit} (the set's own, camera 6547's)`);
  const parts = [
    move.prow != null ? `camera row ${move.prow}` : "camera row EMPTY, so the job will not be queued",
    `focal ${own(move.cameraFocal, SET_FOCAL, " px of 1080")}`,
    `height ${own(move.cameraHeight, SET_HEIGHT, " m")}`,
    `tilt ${own(move.cameraTilt, SET_TILT, "°")}`,
    move.fgScale != null && hisSizeError(move) === null
      ? `his size ${move.fgScale} about the floor point ${move.fgPivotX}, ${move.fgPivotY}, ${move.fgPivotZ}`
      : "his card unscaled",
  ];
  return `A job from this shot uses: ${parts.join("; ")}.`;
}

export const FINISH_NEEDS_PPM =
  "The finish is on, this shot names its own camera focal length, and his pixels per metre is empty, so the finish would size his outline band with camera 6547's 1190. Set his pixels per metre for this shot's camera, or switch the finish off.";

/**
 * True when the finish would borrow camera 6547's pixels per metre on a shot filmed with another lens. His pixels per
 * metre follow the focal length (half the focal is half the pixels), and the finish lays its wrap and edge bands in
 * metres through that number, so the borrowed one would lay them at the wrong width without saying so.
 *
 * DECISION (10 Dec 2026), not a gap: only an own focal length trips this. His size does not, though it also changes
 * how many pixels a metre of him covers. The Meditate chain finished its locked shot c16 with his size 0.9 and 1190
 * px per metre, so that pair is the chain's own and stays runnable with the box empty. A shot with another size can
 * set its own pixels per metre; nothing asks for it, and the job's note says when the finish borrowed 1190.
 */
export function finishNeedsPpm(focal, ppm) {
  return focal != null && focal !== SET_FOCAL && (ppm === undefined || ppm === null || ppm === "");
}

export function parseCrane(raw) {
  const errors = [];
  const move = blankCrane();
  if (raw == null) return { ok: true, move, errors };
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, move, errors: ["the crane move has to be an object"] };
  }
  const src = raw;
  move.frames = readNumber(src.frames, "frames", "Length in frames", errors);
  move.pct = readNumber(src.pct, "pct", "Picture size, percent", errors);
  move.rise = readNumber(src.rise, "rise", "Rise", errors);
  move.push = readNumber(src.push, "push", "Push", errors);
  move.side = readNumber(src.side, "side", "Side move", errors);
  move.tilt = readNumber(src.tilt, "tilt", "Tilt", errors);
  move.pan = readNumber(src.pan, "pan", "Pan", errors);
  if (src.ease != null && src.ease !== "") {
    move.ease = normalizeEase(src.ease);
    if (!move.ease) errors.push("easing must be sine, linear, ease-in, ease-out, cubic, or snap");
  }
  move.zoomStart = readNumber(src.zoomStart ?? src.zoom_start, "zoom", "Zoom at the start", errors);
  move.zoomEnd = readNumber(src.zoomEnd ?? src.zoom_end, "zoom", "Zoom at the end", errors);
  move.zoomRow = readNumber(src.zoomRow ?? src.zoom_row, "zoom_row", "Zoom aim row", errors);
  move.zoomCol = readNumber(src.zoomCol ?? src.zoom_col, "zoom_col", "Zoom aim column", errors);
  move.dollyZoom = src.dollyZoom === true || src.dolly_zoom === true;
  move.closeUp = src.closeUp === true || src.close_up === true;
  // Read strictly (plainNumber): a row that is not a number is the empty row's refusal, never a row of 0.
  move.prow = readPlain(src.prow, "prow", "Camera row", errors, CAMERA_ROW_EMPTY);
  move.cameraFocal = readPlain(src.cameraFocal ?? src.camera_focal, "camera_focal", "Camera focal length", errors);
  move.cameraHeight = readPlain(src.cameraHeight ?? src.camera_height, "camera_height", "Camera height", errors);
  move.cameraTilt = readPlain(src.cameraTilt ?? src.camera_tilt, "camera_tilt", "Camera tilt", errors);
  move.fgScale = readPlain(src.fgScale ?? src.fg_scale, "fg_scale", "His size", errors);
  move.fgPivotX = readPlain(src.fgPivotX ?? src.fg_pivot_x, "fg_pivot", "His size, floor point x", errors);
  move.fgPivotY = readPlain(src.fgPivotY ?? src.fg_pivot_y, "fg_pivot", "His size, floor point y", errors);
  move.fgPivotZ = readPlain(src.fgPivotZ ?? src.fg_pivot_z, "fg_pivot", "His size, floor point z", errors);
  const sizeError = hisSizeError(move);
  if (sizeError) errors.push(sizeError);
  move.interp = typeof src.interp === "string" && src.interp.trim() ? src.interp.trim() : null;
  if (move.interp && !["Cubic", "Linear", "Closest"].includes(move.interp)) {
    errors.push("resampling must be Cubic, Linear, or Closest");
    move.interp = null;
  }
  move.softEdge = readNumber(src.softEdge ?? src.soft_edge, "soft_edge", "Soft edge on the set's outline", errors);
  if (move.softEdge === 0) move.softEdge = null;
  move.finishOn = src.finishOn === true || src.finish_on === true;
  for (const [field, , bound, label] of FINISH_FIELDS) move[field] = readNumber(src[field] ?? src[bound], bound, label, errors);
  move.finishSceneGain = readSceneGain(src.finishSceneGain ?? src.finish_scene_gain, errors);
  move.cards = typeof src.cards === "string" ? src.cards.trim() : null;
  if (move.cards === "") move.cards = null;
  move.cardsDistance = readNumber(src.cardsDistance ?? src.cards_distance, "cards_distance", "How far the card is", errors);
  move.fgDir = typeof (src.fgDir ?? src.fg_dir) === "string" ? String(src.fgDir ?? src.fg_dir).trim() : null;
  if (move.fgDir === "") move.fgDir = null;
  move.fgDistance = readNumber(src.fgDistance ?? src.fg_distance, "fg_distance", "How far he sits", errors);
  move.subjectRow = readNumber(src.subjectRow ?? src.subject_row, "zoom_row", "His row on the plate", errors);
  move.subjectCol = readNumber(src.subjectCol ?? src.subject_col, "zoom_col", "His column on the plate", errors);
  move.subjectAuto = src.subjectAuto === true || src.subject_auto === true;
  move.lockOn = src.lockOn === true || src.lock_on === true;
  move.lockX = readNumber(src.lockX ?? src.lock_x, "lock_x", "Aim target across the frame", errors);
  move.lockY = readNumber(src.lockY ?? src.lock_y, "lock_y", "Aim target down the frame", errors);
  move.lockFollow = readNumber(src.lockFollow ?? src.lock_follow, "lock_follow", "How strongly the aim follows", errors);
  move.lockFrom = readNumber(src.lockFrom ?? src.lock_from, "frames", "Aim lock start frame", errors);
  move.lockTo = readNumber(src.lockTo ?? src.lock_to, "frames", "Aim lock end frame", errors);
  move.lockBlendIn = readNumber(src.lockBlendIn ?? src.lock_blend_in, "lock_blend", "Aim blend in, frames", errors);
  move.lockBlendOut = readNumber(src.lockBlendOut ?? src.lock_blend_out, "lock_blend", "Aim blend out, frames", errors);
  move.lockEase = src.lockEase || src.lock_ease ? normalizeEase(src.lockEase ?? src.lock_ease) : null;
  if ((src.lockEase || src.lock_ease) && !move.lockEase) errors.push("aim blend easing is not one of sine, linear, ease-in, ease-out, cubic, or snap");
  move.lockAngleCap = readNumber(src.lockAngleCap ?? src.lock_angle_cap, "angle_cap", "Aim turn cap", errors);
  move.lockTargetRow = readNumber(src.lockTargetRow ?? src.lock_target_row, "zoom_row", "Lock point row", errors);
  move.lockTargetCol = readNumber(src.lockTargetCol ?? src.lock_target_col, "zoom_col", "Lock point column", errors);
  move.lockTargetU = readNumber(src.lockTargetU ?? src.lock_target_u, "lock_x", "Lock point across the card", errors);
  move.lockTargetV = readNumber(src.lockTargetV ?? src.lock_target_v, "lock_y", "Lock point down the card", errors);
  move.exitFrom = readNumber(src.exitFrom ?? src.exit_from, "frames", "Exit start frame", errors);
  move.exitLabel = typeof (src.exitLabel ?? src.exit_label) === "string" ? String(src.exitLabel ?? src.exit_label).trim() : null;
  if (move.exitLabel === "") move.exitLabel = null;
  move.entryFromShot = typeof (src.entryFromShot ?? src.entry_from_shot) === "string" ? String(src.entryFromShot ?? src.entry_from_shot).trim() : null;
  if (move.entryFromShot === "") move.entryFromShot = null;
  move.entryFrames = readNumber(src.entryFrames ?? src.entry_frames, "frames", "How long the entry keeps that speed", errors);
  const lockKeys = Array.isArray(src.lockKeys ?? src.lock_keys) ? (src.lockKeys ?? src.lock_keys) : [];
  move.lockKeys = lockKeys.map((key, i) => readLockKey(key, i, errors)).filter(Boolean);
  move.plate = typeof src.plate === "string" ? src.plate.trim() : null;
  move.clean = typeof src.clean === "string" ? src.clean.trim() : null;
  move.layers = typeof src.layers === "string" ? src.layers.trim() : null;
  const subjectId = src.subject3dId ?? src.subject3d_id;
  move.subject3dId = typeof subjectId === "string" && SUBJECT_ID.test(subjectId.trim()) ? subjectId.trim().toLowerCase() : null;
  if (typeof subjectId === "string" && subjectId.trim() !== "" && move.subject3dId === null) errors.push("The front-view relief is not one AVT built");
  move.subject3dOn = src.subject3dOn === true || src.subject3d_on === true;
  move.subject3dDepth = readNumber(src.subject3dDepth ?? src.subject3d_depth, "relief_depth", "How deep he is", errors);
  move.subject3dSmooth = readNumber(src.subject3dSmooth ?? src.subject3d_smooth, "relief_smooth", "How much his depth is smoothed", errors);
  move.subject3dSetback = readNumber(src.subject3dSetback ?? src.subject3d_setback, "relief_setback", "How far his shins sit behind his card", errors);
  move.subject3dHead = readNumber(src.subject3dHead ?? src.subject3d_head, "relief_head", "Where his head ends", errors);
  move.subject3dHeadBlend = readNumber(src.subject3dHeadBlend ?? src.subject3d_head_blend, "relief_head_blend", "How far his head eases into his chest", errors);
  const keys = Array.isArray(src.keyframes) ? src.keyframes : [];
  move.keyframes = keys.map((k, i) => readKeyframe(k, i, errors)).filter(Boolean);
  return { ok: errors.length === 0, move, errors };
}

function readLockKey(raw, index, errors) {
  if (!raw || typeof raw !== "object") {
    errors.push(`aim key ${index + 1} is not a key`);
    return null;
  }
  const frame = readNumber(raw.frame, "frames", `aim key ${index + 1} frame`, errors);
  const x = readNumber(raw.x, "lock_x", `aim key ${index + 1} across`, errors);
  const y = readNumber(raw.y, "lock_y", `aim key ${index + 1} down`, errors);
  const follow = readNumber(raw.follow, "lock_follow", `aim key ${index + 1} follow`, errors);
  if (frame == null || x == null || y == null || follow == null) return null;
  const ease = raw.ease ? normalizeEase(raw.ease) : "linear";
  if (raw.ease && !ease) errors.push(`aim key ${index + 1} easing is not one of the six`);
  return { frame, x, y, follow, ease: ease || "linear" };
}

function readKeyframe(raw, index, errors) {
  if (!raw || typeof raw !== "object") {
    errors.push(`keyframe ${index + 1} is not a move`);
    return null;
  }
  const frame = readNumber(raw.frame, "frames", `keyframe ${index + 1} frame`, errors);
  const rise = readNumber(raw.rise, "rise", `keyframe ${index + 1} rise`, errors);
  const push = readNumber(raw.push, "push", `keyframe ${index + 1} push`, errors);
  const side = readNumber(raw.side, "side", `keyframe ${index + 1} side`, errors);
  const tilt = readNumber(raw.tilt, "tilt", `keyframe ${index + 1} tilt`, errors);
  const pan = readNumber(raw.pan, "pan", `keyframe ${index + 1} pan`, errors);
  const zoom = readNumber(raw.zoom, "zoom", `keyframe ${index + 1} zoom`, errors);
  const ease = normalizeEase(raw.ease) ?? "sine";
  if (raw.ease != null && raw.ease !== "" && !normalizeEase(raw.ease)) {
    errors.push(`keyframe ${index + 1} easing is not one of ${EASES.join(", ")}`);
  }
  // depth: how deep the front-view relief is at this key. Only kept when the key names one.
  const depth = readNumber(raw.depth, "relief_depth", `keyframe ${index + 1} depth`, errors);
  if (frame === null || rise === null || push === null || side === null || tilt === null || pan === null) return null;
  return { frame, rise, push, side, tilt, pan, zoom, ease, ...(depth !== null ? { depth } : {}) };
}

export function queueErrors(move, { preview = false } = {}) {
  const errors = [];
  if (!move.plate) errors.push("Plate is not set");
  if (!move.clean) errors.push("Clean plate is not set");
  if (!move.layers) errors.push("Layers folder is not set");
  if (move.prow == null) errors.push(CAMERA_ROW_EMPTY);
  if (move.subject3dOn === true && !move.subject3dId) errors.push("The front-view relief is on and none is picked. Pick one, or switch it off.");
  if (move.subject3dOn === true && move.subject3dId && !move.fgDir) errors.push("The front-view relief needs his card folder. Set it, or switch the front-view relief off.");
  if (move.finishOn === true && !move.fgDir) errors.push("The finish needs his card folder. Set it, or switch the finish off.");
  if (move.finishOn === true && !preview && move.pct != null && move.pct !== 200) errors.push("The finish is measured on a 2160×3840 picture. Set the picture size to 200, or switch the finish off.");
  if (move.finishOn === true && !preview && finishNeedsPpm(move.cameraFocal, move.finishPpm)) errors.push(FINISH_NEEDS_PPM);
  if (move.keyframes.length >= 2) {
    const frames = move.keyframes.map((k) => k.frame);
    if (new Set(frames).size !== frames.length) errors.push("two keyframes share a frame");
    if (!preview && (move.pct === null || move.pct === undefined)) {
      errors.push("Picture size is not set. The final render needs it. A preview does not.");
    }
    return errors;
  }
  for (const [key, label] of [
    ["frames", "Length in frames"],
    ...(preview ? [] : [["pct", "Picture size is not set. The final render needs it. A preview does not."]]),
    ["rise", "Rise"],
    ["push", "Push"],
    ["side", "Side move"],
    ["tilt", "Tilt"],
    ["pan", "Pan"],
  ]) {
    if (move[key] === null || move[key] === undefined) errors.push(key === "pct" ? label : `${label} is not set`);
  }
  return errors;
}

/**
 * terrace_set2.py --keys: f:side,push,rise,tilt,pan,zoom[,zrow,zcol]:ease
 * Ease letters: e sine, l linear, i ease-in, o ease-out, c cubic, n snap.
 */
export function keysArgument(keyframes) {
  return [...keyframes]
    .sort((a, b) => a.frame - b.frame)
    .map((k) => {
      const nums = [k.side, k.push, k.rise, k.tilt, k.pan, k.zoom ?? 1];
      if (k.zoomRow != null && k.zoomCol != null) nums.push(k.zoomRow, k.zoomCol);
      return `${k.frame}:${nums.join(",")}:${EASE_LETTER[k.ease] ?? "e"}`;
    })
    .join(";");
}

function unit(t, ease) {
  const x = Math.min(1, Math.max(0, t));
  if (ease === "linear") return x;
  if (ease === "ease-in") return x * x;
  if (ease === "ease-out") return 1 - (1 - x) * (1 - x);
  if (ease === "cubic") return x * x * (3 - 2 * x);
  if (ease === "snap") return x < 0.5 ? 8 * x ** 4 : 1 - 8 * (1 - x) ** 4;
  return 0.5 - 0.5 * Math.cos(Math.PI * x);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Where the camera is at one frame. The ease on the later key is the ease of that segment. */
export function sampleMove(keyframes, frame) {
  const keys = [...keyframes].sort((a, b) => a.frame - b.frame);
  if (!keys.length) return null;
  if (frame <= keys[0].frame) return pose(keys[0]);
  if (frame >= keys[keys.length - 1].frame) return pose(keys[keys.length - 1]);
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].frame < frame) i += 1;
  const a = keys[i];
  const b = keys[i + 1];
  const span = b.frame - a.frame || 1;
  const t = unit((frame - a.frame) / span, b.ease);
  return {
    rise: lerp(a.rise, b.rise, t),
    push: lerp(a.push, b.push, t),
    side: lerp(a.side, b.side, t),
    tilt: lerp(a.tilt, b.tilt, t),
    pan: lerp(a.pan, b.pan, t),
    zoom: a.zoom == null || b.zoom == null ? b.zoom ?? a.zoom : lerp(a.zoom, b.zoom, t),
  };
}

function pose(k) {
  return { rise: k.rise, push: k.push, side: k.side, tilt: k.tilt, pan: k.pan, zoom: k.zoom ?? null };
}

/**
 * Plate pixels, the same grid as --zoom-row and --zoom-col.
 * Row 0 is the top. Column 0 is the left.
 * The 6547 plate is 2160 wide by 3840 tall: focal 3128.9 px, principal point column 1080, row 1852
 * (level_and_place --plate 2160,3840,3128.9,1080,1852).
 */
export const PLATE = { width: 2160, height: 3840 };
/**
 * What projectSubject uses for a number the shot left empty. focalPx and principalRow are PLATE pixels: twice the
 * base 1080×1920 numbers the shot stores (cameraFocal, prow) and terrace_set2.py reads (--F, --prow). The shot has
 * one field for each: cameraFocal, cameraHeight, cameraTilt, prow. projectSubject converts them; nothing stores a
 * focal in plate pixels.
 */
export const DEFAULT_CAMERA = { focalPx: 3128.9, principalCol: 1080, principalRow: 1852, distance: 2.25, height: 1 };
const BASE_WIDTH = 1080;

function rotX(angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [[1, 0, 0], [0, c, -s], [0, s, c]];
}
function rotZ(angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
}
function matMul(a, b) {
  return [0, 1, 2].map((i) => [0, 1, 2].map((j) => a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j]));
}
function matVec(m, v) {
  return [0, 1, 2].map((i) => m[i][0] * v[0] + m[i][1] * v[1] + m[i][2] * v[2]);
}
function transpose(m) {
  return [0, 1, 2].map((j) => [0, 1, 2].map((i) => m[i][j]));
}

/** The still camera a shot is rendered with, in plate pixels and metres. The shot's own numbers where it set them. */
export function shotCamera(move) {
  const k = PLATE.width / BASE_WIDTH;
  return {
    focalPx: move.cameraFocal != null ? move.cameraFocal * k : DEFAULT_CAMERA.focalPx,
    principalCol: DEFAULT_CAMERA.principalCol,
    principalRow: move.prow != null ? move.prow * k : DEFAULT_CAMERA.principalRow,
    height: move.cameraHeight ?? DEFAULT_CAMERA.height,
    tiltDeg: move.cameraTilt ?? 0,
  };
}

/**
 * Blender camera: X right, Y up, looks along +Y after a 90° X rotation (the terrace camera).
 * Push moves the camera toward the card. Rise lifts it. A negative tilt pitches down.
 * The still camera is the shot's own where the shot set it (shotCamera): its lens axis dips cameraTilt degrees, and
 * his card stands upright fgDistance away, measured level, so a point's depth is distance / (cos t - y sin t), as
 * terrace_set2.py builds it. His size, when set, moves the point about the floor point the same way --fg-scale does.
 * Returns the card centre in plate pixels, or null when the card is behind the lens.
 */
export function projectSubject(move, pose) {
  if (move.subjectCol == null || move.subjectRow == null) return null;
  const camera = shotCamera(move);
  const f = camera.focalPx;
  const cx = camera.principalCol;
  const cy = camera.principalRow;
  const distance = move.fgDistance ?? DEFAULT_CAMERA.distance;
  const camH = camera.height;
  const dip = (camera.tiltDeg * Math.PI) / 180;
  const y = (move.subjectRow - cy) / f;
  const depthOnCard = distance / Math.max(Math.cos(dip) - y * Math.sin(dip), 0.05);
  let onCard = [((move.subjectCol - cx) / f) * depthOnCard, -y * depthOnCard, -depthOnCard];
  if (hisSizeError(move) === null && move.fgScale != null) {
    const pivot = [move.fgPivotX, move.fgPivotY, move.fgPivotZ];
    onCard = onCard.map((v, i) => pivot[i] + move.fgScale * (v - pivot[i]));
  }
  const rest = rotX(Math.PI / 2 - dip);
  const world = matVec(rest, onCard);
  world[2] += camH;
  const tilt = ((pose.tilt || 0) * Math.PI) / 180;
  const pan = ((pose.pan || 0) * Math.PI) / 180;
  const rotation = matMul(rotZ(pan), rotX(Math.PI / 2 - dip + tilt));
  const location = [pose.side || 0, pose.push || 0, camH + (pose.rise || 0)];
  const local = matVec(transpose(rotation), world.map((v, i) => v - location[i]));
  const depth = -local[2];
  if (!(depth > 0.05)) return null;
  return {
    col: cx + (f * local[0]) / depth,
    row: cy - (f * local[1]) / depth,
  };
}

export function plateOf(move) {
  return {
    width: move.plateWidth ?? PLATE.width,
    height: move.plateHeight ?? PLATE.height,
  };
}

/** Marks the shot as a close-up. Does not fill a push, a zoom, or an aim. */
export function withCloseUp(move) {
  return { ...move, closeUp: true };
}

/**
 * How far the relief still covers, from the build book: about ±0.8 m of side at his seat,
 * and a rise past about 0.35 m or a tilt past about 8° leaves the still. Not a clamp.
 */
export const SET_HOLD = { rise: 0.35, push: 2, side: 0.8, tilt: 8, pan: 15 };

function axisCover(value, hold) {
  const amount = Math.abs(Number(value) || 0);
  if (amount <= hold) return 1;
  return hold / amount;
}

export function frameCoverage(pose) {
  if (!pose) return 1;
  return Math.min(
    axisCover(pose.rise, SET_HOLD.rise),
    axisCover(pose.push, SET_HOLD.push),
    axisCover(pose.side, SET_HOLD.side),
    axisCover(pose.tilt, SET_HOLD.tilt),
    axisCover(pose.pan, SET_HOLD.pan),
  );
}

/** Travel coverage times the zoom. A zoom of 3 crops the frame to a third, so a set that fills a third of the wide frame fills the picture. */
export function framedCoverage(pose) {
  const travel = frameCoverage(pose);
  const zoom = pose?.zoom == null || pose.zoom <= 0 ? 1 : pose.zoom;
  return Math.min(1, travel * zoom);
}

function trackKeys(move) {
  if (move.keyframes?.length >= 2) return move.keyframes;
  const end = move.frames ?? 1;
  return [
    { frame: 1, rise: 0, push: 0, side: 0, tilt: 0, pan: 0, zoom: move.zoomStart ?? 1, ease: "sine" },
    {
      frame: end,
      rise: move.rise ?? 0,
      push: move.push ?? 0,
      side: move.side ?? 0,
      tilt: move.tilt ?? 0,
      pan: move.pan ?? 0,
      zoom: move.zoomEnd ?? move.zoomStart ?? 1,
      ease: move.ease || "sine",
    },
  ];
}

/**
 * Said in place of the estimate when the shot names its own camera. SET_HOLD was read off camera 6547's still: how
 * far a move can travel before it leaves a still depends on that still's lens, height and tilt, and no other camera's
 * hold has been measured. An estimate from 6547's numbers would be a guess that reads like a measurement.
 */
export const OWN_CAMERA_SET_NOTE =
  "This shot names its own camera. Where a move leaves the set was measured on camera 6547's still, so no estimate is given for this shot. Look at the preview.";

/** Plain words when the camera travels off the relief. Null while the move stays on the set. */
export function setWarning(move) {
  if (namesOwnCamera(move)) return OWN_CAMERA_SET_NOTE;
  const total = move.frames ?? (move.keyframes?.length ? Math.max(...move.keyframes.map((k) => k.frame)) : null);
  if (!total) return null;
  const keys = trackKeys(move);
  let leave = null;
  let worst = 1;
  for (let frame = 1; frame <= total; frame += 1) {
    const cover = framedCoverage(sampleMove(keys, frame));
    if (cover < worst) worst = cover;
    if (cover < 0.999 && leave == null) leave = frame;
  }
  if (leave == null) return null;
  const pct = Math.max(1, Math.round(worst * 100));
  return `The camera leaves the set at about frame ${leave}. At the end of the move the set covers about ${pct}% of the frame.`;
}

export function subjectNote(move) {
  if (move.fgDir) return null;
  return "His card is not set, so this render shows the set only. Add his foreground folder to put him in the picture.";
}

function holdTo(value, hold) {
  if (value == null) return value;
  if (Math.abs(value) <= hold) return value;
  return Math.sign(value) * hold;
}

function keptPct(before, after) {
  if (before == null || before === 0) return 100;
  return Math.round((100 * Math.abs(after ?? 0)) / Math.abs(before));
}

/**
 * Optional. Keeps the rise and the tilt. Zoom and the aim do the cropping.
 * Side, push, and pan are cut only when zoom is already at its limit and they still leave the set.
 */
function zoomNeeded(move) {
  const total = move.frames ?? 1;
  const z0 = move.zoomStart ?? 1;
  let needed = z0;
  const keys = trackKeys(move);
  for (let frame = 2; frame <= total; frame += 1) {
    const travel = frameCoverage(sampleMove(keys, frame));
    if (travel >= 0.999) continue;
    const weight = Math.max(unit((frame - 1) / (total - 1 || 1), move.ease || "sine"), 0.05);
    needed = Math.max(needed, z0 + (1 / travel - z0) / weight);
  }
  return needed;
}

/** Says what zoom would fill the set. Does not change the move, and does not turn a close-up on. */
export function withInsideSet(move) {
  if (namesOwnCamera(move)) return { ...move, insideReport: `${OWN_CAMERA_SET_NOTE} The move was not changed.` };
  const beforeZoom = move.zoomEnd ?? move.zoomStart ?? 1;
  const zoomEnd = Math.min(BOUNDS.zoom[1], Math.max(beforeZoom, zoomNeeded({ ...move, zoomStart: move.zoomStart ?? 1, zoomEnd: beforeZoom })));
  const parts = [
    `The rise stays${move.rise == null ? "" : ` at ${move.rise} m`} and the tilt stays${move.tilt == null ? "" : ` at ${move.tilt}°`}.`,
  ];
  if (Math.abs(zoomEnd - beforeZoom) > 0.01) {
    parts.push(`An end zoom of ${Math.round(zoomEnd * 100) / 100} would fill the frame. The move was not changed.`);
  } else {
    parts.push(`The end zoom can stay ${Math.round(beforeZoom * 100) / 100}. The move was not changed.`);
  }
  const warning = setWarning(move);
  if (warning) parts.push(warning);
  return { ...move, proposedZoomEnd: zoomEnd, insideReport: parts.join(" ") };
}

/** Marks a dolly zoom. Does not choose an end zoom. */
export function withDollyZoom(move) {
  return { ...move, dollyZoom: true };
}

/** The shot's numbers are the move. A switch does not rewrite them. */
export function appliedMove(move) {
  return move;
}

/** Per-frame change at the end of the move, or from exit_from when that frame is set. */
export function endVelocity(move) {
  const total = move.frames ?? (move.keyframes?.length ? Math.max(...move.keyframes.map((key) => key.frame)) : 1);
  const keys = trackKeys(move);
  const startFrame = move.exitFrom != null ? Math.min(move.exitFrom, Math.max(1, total - 1)) : Math.max(1, total - 4);
  const dt = Math.max(1, total - startFrame);
  const before = sampleMove(keys, startFrame);
  const after = sampleMove(keys, total);
  const rate = (name) => ((after?.[name] ?? 0) - (before?.[name] ?? 0)) / dt;
  return { rise: rate("rise"), push: rate("push"), side: rate("side"), tilt: rate("tilt"), pan: rate("pan"), frames: dt };
}

/**
 * Asked for. Copies the other shot's end speed into the start of this one, then keeps this shot's end pose and zoom.
 * A label such as whip or fly-past is not read. The numbers come from the other move.
 */
/** The front-view relief's depth at a frame, read off the keys that carry one. Null when no key does. */
export function depthAt(keyframes, frame) {
  const keyed = (keyframes ?? []).filter((key) => key.depth != null).sort((a, b) => a.frame - b.frame);
  if (!keyed.length) return null;
  if (frame <= keyed[0].frame) return keyed[0].depth;
  for (let i = 1; i < keyed.length; i += 1) {
    if (frame <= keyed[i].frame) {
      const a = keyed[i - 1];
      const b = keyed[i];
      return a.depth + ((b.depth - a.depth) * (frame - a.frame)) / (b.frame - a.frame);
    }
  }
  return keyed[keyed.length - 1].depth;
}

export function withCarriedEntry(source, into) {
  const velocity = endVelocity(source);
  const span = Math.max(1, into.entryFrames ?? velocity.frames);
  const endFrame = into.frames ?? (into.keyframes?.length ? Math.max(...into.keyframes.map((key) => key.frame)) : 1);
  const at = Math.min(endFrame, 1 + span);
  const zoomStart = into.zoomStart;
  // The entry rebuilds this shot's first keys. The front-view relief's keyed depth is not part of the camera's speed:
  // it is read off the shot's own keys at each rebuilt frame, so it is the same curve as before.
  const kept = (frame) => {
    const depth = depthAt(into.keyframes, frame);
    return depth === null ? {} : { depth: Math.round(depth * 10000) / 10000 };
  };
  const keys = [
    { frame: 1, rise: 0, push: 0, side: 0, tilt: 0, pan: 0, zoom: zoomStart, ease: "linear", ...kept(1) },
    {
      frame: at,
      rise: velocity.rise * (at - 1),
      push: velocity.push * (at - 1),
      side: velocity.side * (at - 1),
      tilt: velocity.tilt * (at - 1),
      pan: velocity.pan * (at - 1),
      zoom: zoomStart,
      ease: "linear",
      ...kept(at),
    },
  ];
  if (at < endFrame) {
    keys.push({
      frame: endFrame,
      rise: into.rise ?? 0,
      push: into.push ?? 0,
      side: into.side ?? 0,
      tilt: into.tilt ?? 0,
      pan: into.pan ?? 0,
      zoom: into.zoomEnd ?? zoomStart,
      ease: into.ease || "linear",
      ...kept(endFrame),
    });
  }
  const later = (into.keyframes ?? []).filter((key) => key.frame > at && key.frame !== endFrame);
  const report = `The entry keeps the other shot's end speed for ${at - 1} frames (pan ${Math.round(velocity.pan * 1000) / 1000}° per frame, rise ${Math.round(velocity.rise * 1000) / 1000} m per frame). Then this shot's own end pose. The zoom was not changed.`;
  return { ...into, keyframes: [...keys, ...later].sort((a, b) => a.frame - b.frame), carryReport: report };
}

export function jobInputs(move, { preview = false, quickCheck = false } = {}) {
  const keys = move.keyframes.length >= 2 ? [...move.keyframes].sort((a, b) => a.frame - b.frame) : [];
  // The front-view relief goes to the job only when this shot switched it on, picked one, and has his card.
  const depthKeys = keys.filter((k) => k.depth != null).map((k) => ({ frame: k.frame, depth: k.depth }));
  const subject3d = move.subject3dOn === true && move.subject3dId && move.fgDir ? {
    id: move.subject3dId,
    depth: move.subject3dDepth ?? 1,
    ...(move.subject3dSmooth != null ? { smooth: move.subject3dSmooth } : {}),
    ...(move.subject3dSetback != null ? { setback: move.subject3dSetback } : {}),
    ...(move.subject3dHead != null ? { head: move.subject3dHead } : {}),
    ...(move.subject3dHeadBlend != null ? { headBlend: move.subject3dHeadBlend } : {}),
    ...(depthKeys.length ? { keys: depthKeys } : {}),
  } : null;
  // The finish goes to the job only when this shot switched it on. Only the numbers the shot set are sent;
  // the worker fills the rest from FINISH_CHAIN and the job's command line records every one.
  const finish = move.finishOn === true && move.fgDir ? {
    ...Object.fromEntries(FINISH_FIELDS.filter(([field]) => move[field] != null).map(([field, key]) => [key, move[field]])),
    ...(move.finishSceneGain ? { scene_gain_rgb: move.finishSceneGain } : {}),
  } : null;
  const lock = move.lockOn === true ? {
    ...(move.lockX != null ? { x: move.lockX } : {}),
    ...(move.lockY != null ? { y: move.lockY } : {}),
    ...(move.lockFollow != null ? { follow: move.lockFollow } : {}),
    ...(move.lockFrom != null ? { from: move.lockFrom } : {}),
    ...(move.lockTo != null ? { to: move.lockTo } : {}),
    ...(move.lockBlendIn != null ? { blend_in: move.lockBlendIn } : {}),
    ...(move.lockBlendOut != null ? { blend_out: move.lockBlendOut } : {}),
    ...(move.lockEase ? { ease: move.lockEase } : {}),
    ...(move.lockAngleCap != null ? { angle_cap: move.lockAngleCap } : {}),
    ...(move.zoomStart != null ? { zoom0: move.zoomStart } : {}),
    ...(move.zoomEnd != null ? { zoom1: move.zoomEnd } : {}),
    ...(move.frames != null ? { frames: move.frames } : {}),
    ...(move.lockKeys?.length ? { keys: move.lockKeys } : {}),
  } : null;
  return {
    plate: move.plate ?? "",
    clean: move.clean ?? "",
    layers: move.layers ?? "",
    frames: move.frames ?? (keys.length ? keys[keys.length - 1].frame : ""),
    pct: move.pct ?? "",
    rise: move.rise ?? "",
    push: move.push ?? "",
    side: move.side ?? "",
    tilt: move.tilt ?? "",
    pan: move.pan ?? "",
    ease: move.ease ?? "",
    ...(move.zoomStart != null ? { zoom_start: move.zoomStart } : {}),
    ...(move.zoomEnd != null ? { zoom_end: move.zoomEnd } : {}),
    ...(move.zoomRow != null ? { zoom_row: move.zoomRow } : {}),
    ...(move.zoomCol != null ? { zoom_col: move.zoomCol } : {}),
    ...(lock ? { subject_lock: true, lock: lock } : {}),
    ...(move.prow != null ? { prow: move.prow } : {}),
    ...(move.cameraFocal != null ? { camera_focal: move.cameraFocal } : {}),
    ...(move.cameraHeight != null ? { camera_height: move.cameraHeight } : {}),
    ...(move.cameraTilt != null ? { camera_tilt: move.cameraTilt } : {}),
    // his size goes only as all four numbers (parseCrane refuses a part of it)
    ...(move.fgScale != null && hisSizeError(move) === null
      ? { fg_scale: move.fgScale, fg_pivot_x: move.fgPivotX, fg_pivot_y: move.fgPivotY, fg_pivot_z: move.fgPivotZ }
      : {}),
    ...(move.interp ? { interp: move.interp } : {}),
    ...(move.softEdge != null ? { soft_edge: move.softEdge } : {}),
    ...(move.cards ? { cards: move.cards, ...(move.cardsDistance != null ? { cards_distance: move.cardsDistance } : {}) } : {}),
    ...(move.subjectAuto ? { subject_auto: true } : {}),
    ...(move.fgDir ? { fg_dir: move.fgDir, ...(move.fgDistance != null ? { fg_distance: move.fgDistance } : {}) } : {}),
    ...(move.subjectRow != null ? { subject_row: move.subjectRow } : {}),
    ...(move.subjectCol != null ? { subject_col: move.subjectCol } : {}),
    ...(move.lockTargetRow != null ? { lock_target_row: move.lockTargetRow } : {}),
    ...(move.lockTargetCol != null ? { lock_target_col: move.lockTargetCol } : {}),
    ...(move.lockTargetU != null ? { lock_target_u: move.lockTargetU } : {}),
    ...(move.lockTargetV != null ? { lock_target_v: move.lockTargetV } : {}),
    ...(subject3d ? { subject3d } : {}),
    ...(finish ? { finish } : {}),
    ...(keys.length ? { keyframes: keys } : {}),
    ...(preview ? { preview: true } : {}),
    ...(preview && quickCheck ? { quick_check: true } : {}),
  };
}

/** The job inputs that name the shot's own camera or his size. A worker that does not read them renders camera 6547. */
export const CAMERA_INPUT_KEYS = ["camera_focal", "camera_height", "camera_tilt", "fg_scale", "fg_pivot_x", "fg_pivot_y", "fg_pivot_z"];

/**
 * True when a crane job's stored settings name the shot's own camera or his size. The worker API reads it at the
 * claim: a worker older than these fields would not pass them to the set, and the shot would be rendered with camera
 * 6547's lens, height and tilt, and him unscaled, without a word.
 */
export function jobAsksCamera(settings) {
  const s = settings && typeof settings === "object" ? settings : {};
  const inputs = s.inputs && typeof s.inputs === "object" && !Array.isArray(s.inputs) ? s.inputs : {};
  return CAMERA_INPUT_KEYS.some((key) => inputs[key] !== undefined && inputs[key] !== null && inputs[key] !== "");
}

/**
 * True when a crane job's stored settings ask for the finish on a full render. A preview is never finished. The
 * worker API reads it at the claim (a worker older than the finish would upload the unfinished file without a word).
 */
export function jobAsksFinish(settings) {
  const s = settings && typeof settings === "object" ? settings : {};
  const inputs = s.inputs && typeof s.inputs === "object" ? s.inputs : {};
  const finish = inputs.finish;
  if (!finish || typeof finish !== "object" || Array.isArray(finish)) return false;
  return inputs.preview !== true && !(s.preflight && s.preflight.preview === true);
}
