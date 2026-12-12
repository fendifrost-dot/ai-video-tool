/**
 * A mask-in (SQL `queue_mask_in`, method "mask-in").
 *
 * A mask-in is his real take, on a shot guide's one flat take card, laid over a plate (a video of the project)
 * frame by frame through the guide's camera. No model touches him and nothing of him is generated: his take is
 * sized and positioned to follow the camera, which resamples it once. It is one flat view of the take: it reads
 * only while the camera stays near the card's front. It is a draft, not the final picture.
 *
 * This file only turns a `mask_ins` row into the words the Setup page shows, and says early what the database and
 * the Studio would refuse later. The option check itself is the shared one (`_shared/maskIn.ts`, the same text the
 * worker runs). No network.
 */
import {
  MASK_IN_BOUNDS,
  MASK_IN_CARD_LINE,
  MASK_IN_CONTACT_LIMITS,
  MASK_IN_FINISH,
  MASK_IN_FPS,
  MASK_IN_HIS_PIXELS_LINE,
  MASK_IN_MATCH_FINISH,
  MASK_IN_MATCH_LINE,
  MASK_IN_MATCH_NOT_MEASURED,
  MASK_IN_MATCH_NO_PASSES,
  MASK_IN_RELIGHT_LINE,
  MASK_IN_SHADOW_BASE_GIVEN,
  MASK_IN_SHADOW_BASE_LIMITS,
  MASK_IN_SHADOW_BASE_NOT_HIM,
  MASK_IN_SHADOW_BASE_WIDTH,
  MASK_IN_SHAPES_NOT_TRACKED,
  MASK_IN_SKY,
  maskInCardOf,
  maskInHisPixels,
  maskInProofLine,
  maskInVerdict,
  validateMaskInOptions,
} from "../../../supabase/functions/_shared/maskIn.ts";
import { SUBJECT_3D_TAKE_TYPES } from "../../../supabase/functions/_shared/subject3d.ts";

/** The asset types a plate may be: the project's video assets, the same list the worker API holds (`PLATE_TYPES`). */
export const PLATE_TYPES: readonly string[] = SUBJECT_3D_TAKE_TYPES;
/** The outline finish's numbers when none is given, and how far each may go. The worker's own (`maskIn.mjs`). */
export const FINISH_DEFAULTS = MASK_IN_FINISH as Readonly<Record<string, number>>;
export const FINISH_BOUNDS = MASK_IN_BOUNDS as Readonly<Record<string, readonly number[]>>;
export const PLATE_FPS = MASK_IN_FPS as number;
/**
 * What the two matte numbers of the finish do, said beside their inputs: the whole outline, only when asked,
 * never a touch-up of one place, and a test until he judges it.
 */
export const MATTE_EDGE_WORDS =
  "Matte floor and matte ceiling firm the soft edge of his whole matte, on every frame, only when you move them: matte values at or under the floor become clear and values at or over the ceiling become solid. " +
  "Left at 0 and 1 the matte is used as it came. Use them when his take is shown larger than its own size and a thin part (an ear rim, an earring) fades into the plate. " +
  "It is not a touch-up of one place, and it does not repair a matte that is wrong in shape. A strong setting can bring out a fringe of the room he was filmed in along his collar or shoulder: check the head still. A result made with them is a test until it is judged.";

/**
 * What the five plate numbers of the finish do, said beside their inputs: the plate only, never him, only when
 * asked, where the shadow's sun comes from, what casts it, its limits, and a test until he judges it.
 */
export const PLATE_FINISH_WORDS =
  "Scene gain red, green and blue bring the plate to his white: each plate channel is multiplied in linear light before he is laid over it. Left at 1 the plate is laid as it was decoded. The chain's own numbers (0.701, 0.724, 0.679) were read off the Blender terrace plate, not off this kind of plate: no number is a rule. " +
  "Shadow lays his shadow on the plate: the share of the sun's light it takes at its darkest (0.72 was the look on an earlier shot, shadow at 0.28 of lit). Left at 0 there is none. Shadow soft is the sun's width in degrees. " +
  "The shadow is cast by the sun of the set's plan, from his front outline turned to face the sun: an approximation of his shape from the sun's side, not his true side outline, turned at most 90 degrees so his left stays his left. " +
  "It falls on one flat ground plane at the height of his contact, seen through the guide's camera. It does not climb a wall, a step or anything else, and it does not know what the plate drew on its floor. The plate followed the guide's camera only approximately, so it can sit slightly off the plate's floor. The guide's set and its stand-in people are not in that pass: under a roof or inside a hall his shadow is still drawn, so leave it off there. " +
  "The plate's own light is whatever the generator drew: his shadow can point another way than the plate's own shadows, so look at it. Nothing of the plate casts onto him and he takes no light from it. " +
  "These numbers change the plate. They do nothing to his take's pixels inside the core of his matte (when a relight is asked, the relight changes his pixels, before the card pass); at his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is. A result made with them is a test until it is judged.";

const SKY = MASK_IN_SKY as { top: number; least: number };
/**
 * What the five sky numbers of the finish do, said beside their inputs: the plate's sky only, never him, only
 * when asked, what is measured, its limits (it shifts colour and draws no clouds), and a test until he judges it.
 */
export const SKY_FINISH_WORDS =
  "Sky r, sky g and sky b bring the plate's sky toward a colour you give (red, green and blue, each 0 to 1): give all three, or none. Use them to bring one plate's sky to the sky colour of the other shots. Left empty the sky is as the plate has it. " +
  "Sky amount is how much of the shift is applied: left empty it is 1 when a colour is given, the whole shift, and 0 when none is; 0 leaves the sky as it is. Sky reach is how far from the plate's own sky colour the shift reaches: a wider reach takes in more of the plate. " +
  `The plate's own sky colour is measured once for the render, from the smooth part of the top ${SKY.top * 100}% of the plate, and the same measured colour and the same target are used on every frame. Each pixel of the plate is moved by how near its colour is to the measured sky colour, before the scene gain, before his shadow and before he is laid over it: with a scene gain on, the finished sky is the colour given times the gain, not the colour given. ` +
  "It shifts colour. It does not draw clouds, and it does not change the shape of the sky. The sky is found by its colour, not by its shape: water, a reflection or pale blue cloth of a near colour is shifted with it, and with a pale or grey sky, pale stone, white cloth and cloud are within the reach and move with it, so look at the stills and lower the reach if something else moved. " +
  "Parts of the sky further than the reach from its middle colour are not moved, and where the sky grades out of the reach a band can show: look at the sky from top to horizon. The report warns when the shift is large enough for that, and when the plate's sky is pale. " +
  `The ground and the walls keep the plate's own light, which can disagree with the new sky. A plate with almost no smooth area at its top (under ${SKY.least * 100}%) has no sky to read: nothing is changed and the report says so. A plate with a smooth wall or ceiling there and no sky would have that read as its sky, so leave this off for a shot with no sky. ` +
  "These numbers change the plate. They do nothing to his take's pixels inside the core of his matte (when a relight is asked, the relight changes his pixels, before the card pass); at his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is. A result made with them is a test until it is judged.";

const SKY_KEYS: readonly string[] = ["sky_r", "sky_g", "sky_b", "sky_amount", "sky_reach"];
/**
 * What a finish input shows in grey when it is empty: the number the render uses. A sky colour has no resting
 * number (left empty, no sky shift is asked), and the amount's is 1 once a colour is given.
 */
export function finishPlaceholder(key: string, typed: Record<string, string | undefined> = {}, match = false): string {
  // matched to the scene, an empty scene gain is worked out for the plate from its own sky and the scene's
  if (match && /^scene_gain_[rgb]$/.test(key)) return "computed";
  // and any other empty number is the set's light record's (the tool's own where the record gives none)
  if (match && ((MASK_IN_MATCH_FINISH as readonly string[]).includes(key) || key === "sky_reach")) return "scene";
  if (match && (key === "sky_r" || key === "sky_g" || key === "sky_b")) return "scene";
  if (match && key === "sky_amount") return ["sky_r", "sky_g", "sky_b"].every((k) => String(typed[k] ?? "").trim() !== "") ? "1" : "scene";
  if (key === "sky_r" || key === "sky_g" || key === "sky_b") return "none";
  // left empty the amount is 1 when a colour is given and 0 when none is: the grey number follows what is typed
  if (key === "sky_amount") return ["sky_r", "sky_g", "sky_b"].every((k) => String(typed[k] ?? "").trim() !== "") ? "1" : "0";
  return String(FINISH_DEFAULTS[key]);
}

/**
 * The finish numbers of a render, as one line. A render that asked for no sky colour says so in words instead of
 * the sky's resting numbers (a "sky r 0" would read as black); a report from before the sky numbers says nothing of it.
 */
export function finishRunWords(finish: Readonly<Record<string, number>>): string {
  const word = ([key, value]: [string, number]) => `${key.replace(/_/g, " ")} ${value}`;
  const skyAsked = (finish.sky_amount ?? 0) > 0;
  const said = Object.entries(finish).filter(([key]) => skyAsked || !SKY_KEYS.includes(key)).map(word);
  if (!skyAsked && "sky_amount" in finish) said.push("the plate's sky as it is");
  return said.join(", ");
}

/** What the contact number of the finish does, said beside its input: the plate only, an outline rule, only when asked. */
export const CONTACT_FINISH_WORDS =
  `Contact lays a soft dark band on the plate directly under the lower outline of his matte, so he does not float: 0 is off, 1 is the darkest. It works with the shadow at 0. ${(MASK_IN_CONTACT_LIMITS as readonly string[]).map((l) => `${l.charAt(0).toUpperCase()}${l.slice(1)}`).join(" ")}`;

/** What the shadow base number of the finish does, said beside its input: his shadow's factor only, under his base, only when asked. */
export const SHADOW_BASE_FINISH_WORDS =
  `Shadow base carries his shadow up to his base where his base is not level in his take (a wide seat seen in perspective), so no lit floor shows between part of his base and his shadow: 0 is off, and the number is the most rows it is carried, as a share of his shown width (${MASK_IN_SHADOW_BASE_WIDTH as string}: size it for the frame on which his matte is least wide). It needs the shadow on. In each column of his base the floor between his base and his shadow is given ${MASK_IN_SHADOW_BASE_GIVEN as string}. It changes his shadow only under the lowest pixel of his matte in a column (${MASK_IN_SHADOW_BASE_NOT_HIM as string}; his soft edge and the wrap band show the darker plate, as with his shadow itself), and is not taken from the set's light record. ${(MASK_IN_SHADOW_BASE_LIMITS as readonly string[]).map((l) => `${l.charAt(0).toUpperCase()}${l.slice(1)}`).join(" ")}`;

/** What "match to the scene" does, said beside its switch. */
export const MATCH_WORDS =
  `${MASK_IN_MATCH_LINE as string} The record is kept on this guide's built set (the set_light_save tool stores it; a set with none refuses the match in words). An empty finish number below then shows "scene". With no relight passes named, ${MASK_IN_MATCH_NO_PASSES as string}. ${MASK_IN_MATCH_NOT_MEASURED as string}`;

/** What the relight does, said beside its inputs. */
export const RELIGHT_WORDS =
  `${MASK_IN_RELIGHT_LINE as string} Left empty, his take is laid with the light it was filmed in. Give all five: the two passes by asset id (videos in this project), where the passes' crop sits in his take's picture (crop x and crop y, in pixels) and his take's lens in pixels of his take. The sun's direction is never typed: it is worked out from the sun of the set's plan and the guide's camera, and the report says it in words. His own shade is an outline rule, not geometry: look at his lap, his hands and his shoulders. The look numbers (and a head box) are given through the queue_mask_in tool, or taken from the set's light record when the render is matched to the scene.`;

/** The five relight inputs of the form, in order: the two passes by id, the crop's corner, the take's lens. */
export const RELIGHT_FIELDS: readonly { key: string; label: string; id: boolean }[] = [
  { key: "normal_asset_id", label: "Normal pass (asset id)", id: true },
  { key: "base_colour_asset_id", label: "Base colour pass (asset id)", id: true },
  { key: "crop_x", label: "Crop x (px of his take)", id: false },
  { key: "crop_y", label: "Crop y (px of his take)", id: false },
  { key: "take_focal_px", label: "Take lens (px of his take)", id: false },
];

/** A matched render's numbers and where each came from, one line; null when the render was not matched. */
export function matchRunWords(report: unknown): string | null {
  const match = rec(rec(report)?.match);
  if (!match || match.asked !== true) return null;
  const numbers = (Array.isArray(match.numbers) ? match.numbers : []).map(rec).filter((n): n is Record<string, unknown> => n !== null);
  const value = (v: unknown) => (Array.isArray(v) ? v.join(", ") : v === null || v === undefined ? "none" : String(v));
  return numbers.map((n) => `${String(n.name).replace(/_/g, " ")} ${value(n.value)} (${String(n.from)})`).join("; ");
}

/**
 * What hand-given shapes on his matte are, said beside the finish: they change the matte only, they are not
 * tracked, they are given through queue_mask_in (no drawing here yet), and a test until he judges it.
 */
export const MATTE_SHAPES_WORDS =
  "Matte shapes change his take's matte, never its colour pixels: up to 8 polygons in pixels of his take's own picture, each a cut (the matte is taken away inside it) or an add (the matte is made solid inside it), with a feather of 0 to 8 px, on the whole shot or on a range of guide frames, laid before the card pass so every later step reads the same matte. " +
  `${MASK_IN_SHAPES_NOT_TRACKED.charAt(0).toUpperCase()}${MASK_IN_SHAPES_NOT_TRACKED.slice(1)}. ` +
  "A cut can take away part of him as well as part of the room, so look at the stills. They are given as numbers through the queue_mask_in tool: drawing them on this page is not built yet. A result made with them is a test until it is judged.";

/** The shapes a mask-in's options gave his matte, in a sentence; null when it gave none. */
export function matteShapesLine(options: unknown): string | null {
  const shapes = rec(options)?.matte_shapes;
  if (!Array.isArray(shapes) || shapes.length === 0) return null;
  const cuts = shapes.filter((shape) => rec(shape)?.op === "cut").length;
  const adds = shapes.length - cuts;
  const parts = [cuts ? `${cuts} cut${cuts === 1 ? "" : "s"}` : null, adds ? `${adds} add${adds === 1 ? "" : "s"}` : null].filter(Boolean).join(" and ");
  return `${shapes.length} hand-given shape${shapes.length === 1 ? "" : "s"} on his matte (${parts}), not tracked; his take's colour pixels are not changed.`;
}

/** The words that are always beside the control: what a mask-in is, and what it is not. */
export const MASK_IN_WORDS =
  "His take on its card is laid over the plate, frame by frame, through this guide's camera. A card is one flat view: it reads only while the camera stays near its front. Nothing of the plate is drawn in front of him, and he is not relit or graded to the plate here unless the render asks for a relight below (then his own pixels are multiplied by a smooth light ratio; nothing of him is generated). The result is a draft, not the final picture.";
/** The limit line, said once beside the control: what this job does to his pixels, and what the card pass keeps of them. */
export const MASK_IN_LIMIT_LINE = `${MASK_IN_HIS_PIXELS_LINE as string} ${MASK_IN_CARD_LINE as string}`;

export type MaskInRow = {
  id: string;
  guide_id?: string | null;
  spec_revision?: number | null;
  plate_asset_id?: string | null;
  options?: unknown;
  status?: string | null;
  error?: string | null;
  job_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

/** What stands in for a render job whose row is not there any more. */
export const MASK_IN_JOB_GONE = "gone";
export type MaskInJob = { status?: string | null; progress?: number | null; error?: string | null };
export type MaskInPhase = "queued" | "rendering" | "complete" | "failed";
export type MaskInState = { phase: MaskInPhase; active: boolean; line: string };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A line with a capital first letter and a full stop. */
const sentence = (s: string): string => {
  const t = s.charAt(0).toUpperCase() + s.slice(1);
  return /[.!?]$/.test(t) ? t : `${t}.`;
};

function reasonOf(...reasons: (string | null | undefined)[]): string {
  for (const r of reasons) {
    const t = text(r)?.replace(/^Failed\.?\s*/i, "");
    if (t) return /[.!?]$/.test(t) ? t : `${t}.`;
  }
  return "The Studio gave no reason. Queue it again.";
}

/** The one line on a mask-in: where its render is, in plain words. */
export function maskInState(row: MaskInRow, job: MaskInJob | null | undefined): MaskInState {
  if (row.status === "complete") return { phase: "complete", active: false, line: "Rendered. The clip below is a draft: not selected, not judged, not the final picture." };
  if (row.status === "failed") return { phase: "failed", active: false, line: `Failed. ${reasonOf(row.error, job?.error)}` };
  // the job can stop before its mask-in's row hears of it: say so, and stop asking
  if (job?.status === MASK_IN_JOB_GONE) return { phase: "failed", active: false, line: "Its render is gone: the job is not in the queue any more. Nothing was rendered. Queue it again." };
  if (job?.status === "failed") return { phase: "failed", active: false, line: `Failed. ${reasonOf(job.error, row.error)}` };
  if (job?.status === "cancelled") return { phase: "failed", active: false, line: "Failed. The render was cancelled. Queue it again." };
  if (job?.status === "complete") return { phase: "rendering", active: true, line: "The Studio has finished; saving the result…" };
  if (row.status === "rendering" || job?.status === "rendering") {
    const p = num(job?.progress);
    return { phase: "rendering", active: true, line: `The Studio is laying him over the plate${p !== null && p > 0 ? ` (${Math.round(Math.min(1, p) * 100)}%)` : ""}…` };
  }
  return { phase: "queued", active: true, line: "Waiting for the Studio worker…" };
}

/** True while any mask-in in the list is still being rendered. */
export function anyMaskInActive(rows: readonly MaskInRow[], jobOf: (row: MaskInRow) => MaskInJob | null | undefined): boolean {
  return rows.some((row) => maskInState(row, jobOf(row)).active);
}

export function maskInBadge(phase: MaskInPhase): string {
  return phase === "queued" ? "waiting" : phase === "complete" ? "rendered" : phase;
}

/** Why a guide cannot be masked in, or null: a mask-in lays the guide's one take card, and needs exactly one. */
export function maskInGuideRefusal(people: unknown): string | null {
  const card = maskInCardOf({ people }) as { ok: boolean; error?: string };
  if (card.ok) return null;
  const why = String(card.error ?? "");
  return why.charAt(0).toUpperCase() + why.slice(1);
}

export type CheckedMaskIn = { ok: true; plateAssetId: string; options: Record<string, unknown> } | { ok: false; errors: string[] };

/**
 * What the form holds, checked before the door is asked. `plateId` is typed; `frameMap` is "" (the plate is 24
 * frames a second), "index" or "nearest"; `finish` holds only the numbers that were changed, as typed;
 * `takeFrameMap` is "" (his take is 24 frames a second, or the job stops and says so) or "index".
 */
export function checkMaskIn(plateId: string, frameMap: string, finish: Readonly<Record<string, string>>, takeFrameMap = "", more: { match?: boolean; relight?: Readonly<Record<string, string>> } = {}): CheckedMaskIn {
  const errors: string[] = [];
  const id = plateId.trim().toLowerCase();
  if (!id) errors.push("Give the plate: the id of a video in this project.");
  else if (!UUID.test(id)) errors.push("The plate is named by its asset id (a uuid), not by a file name, a path or a link.");
  const numbers: Record<string, number> = {};
  for (const [key, raw] of Object.entries(finish)) {
    if (raw.trim() === "") continue;
    const n = Number(raw);
    if (!Number.isFinite(n)) errors.push(`${key} must be a number.`);
    else numbers[key] = n;
  }
  // the relight: asked only when one of its five inputs is typed, and then all five are needed (the shared check says which is missing)
  const typed = Object.entries(more.relight ?? {}).filter(([, raw]) => String(raw ?? "").trim() !== "");
  const relight: Record<string, unknown> = {};
  for (const [key, raw] of typed) {
    const field = RELIGHT_FIELDS.find((f) => f.key === key);
    if (!field) continue;
    if (field.id) relight[key] = raw.trim().toLowerCase();
    else if (!Number.isFinite(Number(raw))) errors.push(`${field.label} must be a number.`);
    else relight[key] = Number(raw);
  }
  const options: Record<string, unknown> = {
    ...(frameMap ? { frame_map: frameMap } : {}),
    ...(takeFrameMap ? { take_frame_map: takeFrameMap } : {}),
    ...(Object.keys(numbers).length ? { finish: numbers } : {}),
    ...(typed.length ? { relight } : {}),
    ...(more.match ? { match: true } : {}),
  };
  const checked = validateMaskInOptions(options) as { ok: boolean; errors: string[] };
  for (const line of checked.errors) errors.push(/[.!?]$/.test(line) ? line : `${line}.`);
  return errors.length ? { ok: false, errors } : { ok: true, plateAssetId: id, options };
}

/** Why a plate cannot be used, or null. `asset` is this project's row with the id the form names, or null. */
export function plateRefusal(plateId: string, asset: { id?: unknown; asset_type?: unknown } | null | undefined): string | null {
  if (!asset) return `The mask-in was not queued. The plate (${plateId}) was not found in this project. A plate is a video in this project: upload the file to the project, then name its id.`;
  const type = String(asset.asset_type ?? "");
  if (!PLATE_TYPES.includes(type)) return `The mask-in was not queued. The plate (${plateId}) is not a video (it is ${type ? type.replace(/_/g, " ") : "an asset with no type"}). A plate is a video in this project.`;
  return null;
}

/** What a stored mask-in shows: the proof, the words of its report, and where its clip and outline still are kept. */
export type MaskInRender = {
  frames: number | null;
  width: number | null;
  height: number | null;
  /** One sentence: how many frames, and the proof. */
  headline: string;
  /** One sentence each. Every one is a thing to know that changed nothing. */
  warnings: string[];
  /**
   * The most the written pre-grain frames, read back from disk, differ from the card pass's frames on the deep core
   * of his matte (alpha 1, eroded past the outline finish's reach), in levels of 255. 0 on every stored render.
   */
  proofLevels: number | null;
  proofPixels: number | null;
  /** The proof in one sentence: exactly what was compared, and what it does not cover. */
  proofLine: string;
  /** What this job did to his pixels, as sentences: no model, resampled once, what the outline step changed, what follows. */
  hisPixels: string[];
  /** How many frame pixels one pixel of his take covers on the first and last frame and where his face is widest. Null when not reported. */
  shown: string | null;
  /** How the plate was paired and resized, as sentences. */
  plate: string[];
  /** His face's width in pixels on the first and last frame and at its widest. */
  face: { first: number | null; last: number | null; widest: number | null; widestFrame: number | null };
  /** The finish numbers as they were run. */
  finish: Record<string, number>;
  /** A matched render's numbers and where each came from, one line. Null when the render was not matched. */
  match: string | null;
  clip: { bucket: string; path: string } | null;
  /** His head at the frame where his face is widest, cut from the frame and not resized: the outline check. */
  headStill: { bucket: string; path: string; frame: number | null } | null;
  /** The same crop with every pixel the outline step touched marked: a check picture, not a frame of the clip. */
  outlineStill: { bucket: string; path: string; frame: number | null; pixels: number | null; pixelsInside: number | null } | null;
  songCopyAssetId: string | null;
};

/**
 * What the stored render shows, or null when the mask-in has not been rendered. The warnings are worked out here
 * from the report's numbers, the same way AVT worked them out when it stored the render.
 */
export function maskInRender(row: { status?: unknown; clip_path?: unknown; report?: unknown } | null | undefined): MaskInRender | null {
  const report = rec(row?.report);
  if (!report || row?.status !== "complete") return null;
  const verdict = maskInVerdict(report) as { headline: string; lines: string[] };
  const outputs = rec(report.outputs);
  const bucket = text(outputs?.bucket) ?? "project-exports";
  const path = text(row?.clip_path) ?? text(rec(outputs?.clip)?.path);
  const proof = rec(report.proof);
  const face = rec(rec(report.person)?.face);
  const stills = (Array.isArray(outputs?.stills) ? outputs.stills : []).map(rec);
  const head = stills.find((s) => s?.label === "head_closest");
  const marked = stills.find((s) => s?.label === "head_outline_touched");
  const touched = rec(rec(report.head_still)?.outline_touched);
  const settings = rec(rec(report.finish)?.settings) ?? {};
  const his = (rec(report.his_pixels) ?? (maskInHisPixels as (r: unknown) => Record<string, unknown>)(report)) as Record<string, unknown>;
  const times = num(his.resampled_times) ?? 1;
  const hisPixels = [
    `${sentence(text(his.model) ?? "no model touches him and nothing of him is generated")} His take is resampled ${times === 1 ? "once" : `${times} times`} by this job (${text(his.resampled_by) ?? "the card pass"}).`,
    // which matte, said only when this render firmed its soft edge or laid shapes on it: left alone, the matte is as it came
    ...(rec(rec(report.matte)?.firmed)?.applied === true || rec(rec(report.matte)?.shapes)?.applied === true ? [text(his.matte)] : []).filter((s): s is string => s !== null).map(sentence),
    // what was done to the plate, said only when this render changed it: left alone, the plate is as it was decoded
    // his take's light, said only when this render asked for a relight: that it ran on his own pixels, or that it did not
    ...(rec(report.relight)?.asked === true ? [text(his.light)] : []).filter((s): s is string => s !== null).map(sentence),
    ...(rec(report.scene_gain)?.applied === true || rec(report.shadow)?.applied === true || rec(report.sky)?.asked === true || rec(report.contact)?.applied === true ? [text(his.plate)] : []).filter((s): s is string => s !== null).map(sentence),
    ...[text(his.changed_by_the_finish), text(his.then)].filter((s): s is string => s !== null).map(sentence),
  ];
  const scale = rec(rec(report.card_resample)?.shown_px_per_take_px);
  const at = (v: unknown) => (num(v) === null ? "not measured" : `${(num(v) as number).toFixed(2)}`);
  const shown = scale
    ? `One pixel of his take covers ${at(scale.first)} frame pixels on the first frame, ${at(scale.last)} on the last${num(scale.at_widest_face) !== null ? `, and ${at(scale.at_widest_face)} where his face is widest${num(scale.widest_face_frame) !== null ? ` (frame ${num(scale.widest_face_frame)})` : ""}` : ""}. The picture is ${num(report.width) ?? "?"} by ${num(report.height) ?? "?"}, the guide's size, and no larger.`
    : null;
  return {
    frames: num(report.frames),
    width: num(report.width),
    height: num(report.height),
    headline: verdict.headline,
    warnings: verdict.lines.map(String),
    proofLevels: num(proof?.levels),
    proofPixels: num(proof?.pixels),
    proofLine: (maskInProofLine as (r: unknown) => string)(report),
    hisPixels,
    shown,
    plate: (Array.isArray(rec(report.plate)?.said) ? (rec(report.plate)?.said as unknown[]) : []).map((s) => text(s)).filter((s): s is string => s !== null),
    face: { first: num(face?.first), last: num(face?.last), widest: num(face?.widest), widestFrame: num(face?.widest_frame) },
    finish: Object.fromEntries(Object.entries(settings).filter((e): e is [string, number] => num(e[1]) !== null)),
    match: matchRunWords(report),
    clip: path ? { bucket, path } : null,
    headStill: text(head?.path) ? { bucket, path: text(head?.path) as string, frame: num(head?.frame) } : null,
    outlineStill: text(marked?.path) ? { bucket, path: text(marked?.path) as string, frame: num(marked?.frame), pixels: num(touched?.pixels), pixelsInside: num(touched?.pixels_inside) } : null,
    songCopyAssetId: text(outputs?.song_copy_asset_id),
  };
}

/** His face's width, in a sentence. Null when the report gives none. */
export function faceWords(face: MaskInRender["face"]): string | null {
  if (face.first === null && face.last === null && face.widest === null) return null;
  const px = (n: number | null) => (n === null ? "not measured" : `${Math.round(n)} px`);
  return `His face is ${px(face.first)} wide on the first frame, ${px(face.last)} on the last${face.widest !== null ? `, and ${px(face.widest)} at its widest${face.widestFrame !== null ? ` (frame ${face.widestFrame})` : ""}` : ""}.`;
}
