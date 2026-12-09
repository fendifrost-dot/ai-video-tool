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
  zoom_start: [0.05, 12],
  zoom_end: [0.05, 12],
  zoom_row: [0, 8000],
  zoom_col: [0, 8000],
  prow: [0, 8000],
  cards_distance: [0.1, 400],
  step: [1, 24],
  fg_distance: [0.1, 40],
};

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
    interp: null,
    cards: null,
    cardsDistance: null,
    fgDir: null,
    fgDistance: null,
    subjectRow: null,
    subjectCol: null,
    plate: null,
    clean: null,
    layers: null,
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

function readNumber(raw, key, label, errors) {
  const n = num(raw);
  if (n === null) return null;
  if (!inBounds(n, key)) {
    const [min, max] = BOUNDS[key];
    errors.push(`${label} must be from ${min} to ${max}`);
    return null;
  }
  return n;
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
  move.prow = readNumber(src.prow, "prow", "Camera row", errors);
  move.interp = typeof src.interp === "string" && src.interp.trim() ? src.interp.trim() : null;
  if (move.interp && !["Cubic", "Linear", "Closest"].includes(move.interp)) {
    errors.push("resampling must be Cubic, Linear, or Closest");
    move.interp = null;
  }
  move.cards = typeof src.cards === "string" ? src.cards.trim() : null;
  if (move.cards === "") move.cards = null;
  move.cardsDistance = readNumber(src.cardsDistance ?? src.cards_distance, "cards_distance", "How far the card is", errors);
  move.fgDir = typeof (src.fgDir ?? src.fg_dir) === "string" ? String(src.fgDir ?? src.fg_dir).trim() : null;
  if (move.fgDir === "") move.fgDir = null;
  move.fgDistance = readNumber(src.fgDistance ?? src.fg_distance, "fg_distance", "How far he sits", errors);
  move.subjectRow = readNumber(src.subjectRow ?? src.subject_row, "zoom_row", "His row on the plate", errors);
  move.subjectCol = readNumber(src.subjectCol ?? src.subject_col, "zoom_col", "His column on the plate", errors);
  move.plate = typeof src.plate === "string" ? src.plate.trim() : null;
  move.clean = typeof src.clean === "string" ? src.clean.trim() : null;
  move.layers = typeof src.layers === "string" ? src.layers.trim() : null;
  const keys = Array.isArray(src.keyframes) ? src.keyframes : [];
  move.keyframes = keys.map((k, i) => readKeyframe(k, i, errors)).filter(Boolean);
  return { ok: errors.length === 0, move, errors };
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
  if (frame === null || rise === null || push === null || side === null || tilt === null || pan === null) return null;
  return { frame, rise, push, side, tilt, pan, zoom, ease };
}

export function queueErrors(move) {
  const errors = [];
  if (!move.plate) errors.push("Plate is not set");
  if (!move.clean) errors.push("Clean plate is not set");
  if (!move.layers) errors.push("Layers folder is not set");
  if (move.keyframes.length >= 2) {
    const frames = move.keyframes.map((k) => k.frame);
    if (new Set(frames).size !== frames.length) errors.push("two keyframes share a frame");
    return errors;
  }
  for (const [key, label] of [
    ["frames", "Length in frames"],
    ["pct", "Picture size"],
    ["rise", "Rise"],
    ["push", "Push"],
    ["side", "Side move"],
    ["tilt", "Tilt"],
    ["pan", "Pan"],
  ]) {
    if (move[key] === null || move[key] === undefined) errors.push(`${label} is not set`);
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
export const DEFAULT_CAMERA = { focalPx: 3128.9, principalCol: 1080, principalRow: 1852, distance: 2.25, height: 1 };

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

/**
 * Blender camera: X right, Y up, looks along +Y after a 90° X rotation (the terrace camera).
 * Push moves the camera toward the card. Rise lifts it. A negative tilt pitches down.
 * Returns the card centre in plate pixels, or null when the card is behind the lens.
 */
export function projectSubject(move, pose) {
  if (move.subjectCol == null || move.subjectRow == null) return null;
  const f = move.focalPx ?? DEFAULT_CAMERA.focalPx;
  const cx = move.principalCol ?? DEFAULT_CAMERA.principalCol;
  const cy = move.principalRow ?? DEFAULT_CAMERA.principalRow;
  const distance = move.fgDistance ?? DEFAULT_CAMERA.distance;
  const camH = move.cameraHeight ?? DEFAULT_CAMERA.height;
  const sx = ((move.subjectCol - cx) * distance) / f;
  const sy = -((move.subjectRow - cy) * distance) / f;
  const rest = rotX(Math.PI / 2);
  const world = matVec(rest, [sx, sy, -distance]);
  world[2] += camH;
  const tilt = ((pose.tilt || 0) * Math.PI) / 180;
  const pan = ((pose.pan || 0) * Math.PI) / 180;
  const rotation = matMul(rotZ(pan), rotX(Math.PI / 2 + tilt));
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

/** Nearest pixel on the plate. clamped is true when the card centre itself is outside the picture. */
export function clampAim(row, col, plate = PLATE) {
  const nextRow = Math.min(plate.height - 1, Math.max(0, row));
  const nextCol = Math.min(plate.width - 1, Math.max(0, col));
  return {
    row: nextRow,
    col: nextCol,
    clamped: nextRow !== row || nextCol !== col,
  };
}

/** Keys whose zoom aim follows his card. Null when close-up has no subject position. */
export function trackingKeys(move) {
  if (!move.closeUp || move.subjectRow == null || move.subjectCol == null) return null;
  const base = trackKeys(move);
  const total = move.frames ?? base[base.length - 1].frame;
  const step = Math.max(1, Math.round(total / 24));
  const frames = [];
  for (let frame = 1; frame <= total; frame += step) frames.push(frame);
  if (frames[frames.length - 1] !== total) frames.push(total);
  return frames.map((frame) => {
    const at = sampleMove(base, frame) ?? { rise: 0, push: 0, side: 0, tilt: 0, pan: 0, zoom: 1 };
    const aim = projectSubject(move, at);
    const rawRow = aim ? aim.row : move.subjectRow;
    const rawCol = aim ? aim.col : move.subjectCol;
    const clamped = clampAim(rawRow, rawCol, plateOf(move));
    return {
      frame,
      rise: at.rise,
      push: at.push,
      side: at.side,
      tilt: at.tilt,
      pan: at.pan,
      zoom: at.zoom ?? move.zoomEnd ?? move.zoomStart ?? 1,
      zoomRow: Math.round(clamped.row),
      zoomCol: Math.round(clamped.col),
      aimClamped: clamped.clamped,
      ease: move.ease || "sine",
    };
  });
}

export function aimWarning(keys) {
  if (!keys?.some((k) => k.aimClamped)) return null;
  const first = keys.find((k) => k.aimClamped);
  return `His card leaves the picture at about frame ${first.frame}. The zoom aim was kept on the frame instead of failing the job.`;
}

/** Turn the close-up option on and fill only the numbers that are still empty. Does not shrink a move. Aims the zoom at his card when that position is set. */
export function withCloseUp(move) {
  return {
    ...move,
    closeUp: true,
    push: move.push === null ? 2.4 : move.push,
    zoomStart: move.zoomStart === null ? 1 : move.zoomStart,
    zoomEnd: move.zoomEnd === null ? 3 : move.zoomEnd,
    zoomRow: move.zoomRow === null ? move.subjectRow : move.zoomRow,
    zoomCol: move.zoomCol === null ? move.subjectCol : move.zoomCol,
  };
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

/** Plain words when the camera travels off the relief. Null while the move stays on the set. */
export function setWarning(move) {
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

export function withInsideSet(move) {
  const aimed = withCloseUp({ ...move, closeUp: true });
  const beforeZoom = aimed.zoomEnd ?? 1;
  let zoomEnd = Math.min(12, Math.max(beforeZoom, zoomNeeded(aimed)));
  let next = { ...aimed, zoomEnd };
  let warning = setWarning(next);
  let cutTravel = false;
  if (warning && zoomEnd >= 12) {
    next = {
      ...next,
      side: holdTo(aimed.side, SET_HOLD.side),
      push: holdTo(aimed.push, SET_HOLD.push),
      pan: holdTo(aimed.pan, SET_HOLD.pan),
    };
    cutTravel = next.side !== aimed.side || next.push !== aimed.push || next.pan !== aimed.pan;
    zoomEnd = Math.min(12, Math.max(zoomEnd, zoomNeeded(next)));
    next = { ...next, zoomEnd };
    warning = setWarning(next);
  }
  const parts = [
    `Kept the rise${aimed.rise == null ? "" : ` at ${aimed.rise} m`} and the tilt${aimed.tilt == null ? "" : ` at ${aimed.tilt}°`} (${keptPct(aimed.rise, next.rise)}% of the rise, ${keptPct(aimed.tilt, next.tilt)}% of the tilt).`,
  ];
  if (Math.abs(zoomEnd - beforeZoom) > 0.01) {
    parts.push(`Raised the end zoom from ${Math.round(beforeZoom * 100) / 100} to ${Math.round(zoomEnd * 100) / 100} so the set fills the frame.`);
  } else {
    parts.push(`The end zoom stays ${Math.round(zoomEnd * 100) / 100}.`);
  }
  if (cutTravel) parts.push("Side, push, or pan was shortened because zoom at 12 still left the set.");
  if (warning) parts.push(`Could not keep the whole set in frame. ${warning}`);
  else parts.push("The set stays in frame on every frame.");
  return { ...next, insideReport: parts.join(" ") };
}

/** Lens widens as the camera pushes in, or tightens as it pulls back, when the end zoom is still empty. */
export function withDollyZoom(move) {
  const push = move.push ?? 0;
  const zoomEnd = move.zoomEnd === null ? (push >= 0 ? 0.65 : 1.8) : move.zoomEnd;
  return {
    ...move,
    dollyZoom: true,
    zoomStart: move.zoomStart === null ? 1 : move.zoomStart,
    zoomEnd,
  };
}

/** Close-up wins when both switches are on. Fills only empty numbers. */
export function appliedMove(move) {
  if (move.closeUp) return withCloseUp(move);
  if (move.dollyZoom) return withDollyZoom(move);
  return move;
}

export function jobInputs(move, { preview = false, quickCheck = false } = {}) {
  // The close-up aim is solved in Blender from his card, one frame at a time.
  // A hand-solved zoom row is not sent. That solve walked onto the floor.
  const lock = Boolean(move.closeUp && move.subjectRow != null && move.subjectCol != null);
  const keys = move.keyframes.length >= 2
    ? [...move.keyframes]
        .sort((a, b) => a.frame - b.frame)
        .map((key) => (lock ? { ...key, zoomRow: null, zoomCol: null } : key))
    : [];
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
    ...(!lock && move.zoomRow != null ? { zoom_row: move.zoomRow } : {}),
    ...(!lock && move.zoomCol != null ? { zoom_col: move.zoomCol } : {}),
    ...(lock ? { subject_lock: true } : {}),
    ...(move.prow != null ? { prow: move.prow } : {}),
    ...(move.interp ? { interp: move.interp } : {}),
    ...(move.cards ? { cards: move.cards, cards_distance: move.cardsDistance ?? 6.03 } : {}),
    ...(move.fgDir ? { fg_dir: move.fgDir, ...(move.fgDistance != null ? { fg_distance: move.fgDistance } : {}) } : {}),
    ...(move.subjectRow != null ? { subject_row: move.subjectRow } : {}),
    ...(move.subjectCol != null ? { subject_col: move.subjectCol } : {}),
    ...(keys.length ? { keyframes: keys } : {}),
    ...(preview ? { preview: true } : {}),
    ...(preview && quickCheck ? { quick_check: true } : {}),
  };
}
