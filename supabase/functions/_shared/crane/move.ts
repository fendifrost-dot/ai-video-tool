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

export function keysArgument(keyframes) {
  return [...keyframes]
    .sort((a, b) => a.frame - b.frame)
    .map((k) =>
      [k.frame, k.rise, k.push, k.side, k.tilt, k.pan, k.zoom ?? "", EASE_LETTER[k.ease] ?? "e"].join(","),
    )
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
  return { rise: k.rise, push: k.push, side: k.side, tilt: k.tilt, pan: k.pan, zoom: k.zoom };
}

/** Turn the close-up option on and fill only the numbers that are still empty. Does not shrink a move. */
export function withCloseUp(move) {
  return {
    ...move,
    closeUp: true,
    push: move.push === null ? 2.4 : move.push,
    zoomStart: move.zoomStart === null ? 1 : move.zoomStart,
    zoomEnd: move.zoomEnd === null ? 3 : move.zoomEnd,
  };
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

export function jobInputs(move, { preview = false } = {}) {
  const keys = move.keyframes.length >= 2 ? [...move.keyframes].sort((a, b) => a.frame - b.frame) : [];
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
    ...(move.prow != null ? { prow: move.prow } : {}),
    ...(move.interp ? { interp: move.interp } : {}),
    ...(move.cards ? { cards: move.cards, cards_distance: move.cardsDistance ?? 6.03 } : {}),
    ...(keys.length ? { keyframes: keys } : {}),
    ...(preview ? { preview: true } : {}),
  };
}
