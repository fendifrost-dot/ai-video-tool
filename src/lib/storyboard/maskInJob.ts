/**
 * A mask-in (SQL `queue_mask_in`, method "mask-in").
 *
 * A mask-in is his real take, on a shot guide's one flat take card, laid over a plate (a video of the project)
 * frame by frame through the guide's camera. His pixels are laid, not redrawn. It is one flat view of the take: it
 * reads only while the camera stays near the card's front. It is a draft, not the final picture.
 *
 * This file only turns a `mask_ins` row into the words the Setup page shows, and says early what the database and
 * the Studio would refuse later. The option check itself is the shared one (`_shared/maskIn.ts`, the same text the
 * worker runs). No network.
 */
import { MASK_IN_BOUNDS, MASK_IN_FINISH, MASK_IN_FPS, maskInCardOf, maskInVerdict, validateMaskInOptions } from "../../../supabase/functions/_shared/maskIn.ts";
import { SUBJECT_3D_TAKE_TYPES } from "../../../supabase/functions/_shared/subject3d.ts";

/** The asset types a plate may be: the project's video assets, the same list the worker API holds (`PLATE_TYPES`). */
export const PLATE_TYPES: readonly string[] = SUBJECT_3D_TAKE_TYPES;
/** The outline finish's numbers when none is given, and how far each may go. The worker's own (`maskIn.mjs`). */
export const FINISH_DEFAULTS = MASK_IN_FINISH as Readonly<Record<string, number>>;
export const FINISH_BOUNDS = MASK_IN_BOUNDS as Readonly<Record<string, readonly number[]>>;
export const PLATE_FPS = MASK_IN_FPS as number;

/** The words that are always beside the control: what a mask-in is, and what it is not. */
export const MASK_IN_WORDS =
  "His take on its card is laid over the plate, frame by frame, through this guide's camera. His pixels are laid, not redrawn. A card is one flat view: it reads only while the camera stays near its front. Nothing of the plate is drawn in front of him, and he is not relit or graded to the plate here. The result is a draft, not the final picture.";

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
 * frames a second), "index" or "nearest"; `finish` holds only the numbers that were changed, as typed.
 */
export function checkMaskIn(plateId: string, frameMap: string, finish: Readonly<Record<string, string>>): CheckedMaskIn {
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
  const options: Record<string, unknown> = { ...(frameMap ? { frame_map: frameMap } : {}), ...(Object.keys(numbers).length ? { finish: numbers } : {}) };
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
  /** The most the composite differs from his card inside the solid core of his matte, in levels of 255. 0 on every stored render. */
  proofLevels: number | null;
  proofPixels: number | null;
  /** How the plate was paired and resized, as sentences. */
  plate: string[];
  /** His face's width in pixels on the first and last frame and at its widest. */
  face: { first: number | null; last: number | null; widest: number | null; widestFrame: number | null };
  /** The finish numbers as they were run. */
  finish: Record<string, number>;
  clip: { bucket: string; path: string } | null;
  /** His head at the frame where his face is widest, cut from the frame and not resized: the outline check. */
  headStill: { bucket: string; path: string; frame: number | null } | null;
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
  const head = (Array.isArray(outputs?.stills) ? outputs.stills : []).map(rec).find((s) => s?.label === "head_closest");
  const settings = rec(rec(report.finish)?.settings) ?? {};
  return {
    frames: num(report.frames),
    width: num(report.width),
    height: num(report.height),
    headline: verdict.headline,
    warnings: verdict.lines.map(String),
    proofLevels: num(proof?.levels),
    proofPixels: num(proof?.pixels),
    plate: (Array.isArray(rec(report.plate)?.said) ? (rec(report.plate)?.said as unknown[]) : []).map((s) => text(s)).filter((s): s is string => s !== null),
    face: { first: num(face?.first), last: num(face?.last), widest: num(face?.widest), widestFrame: num(face?.widest_frame) },
    finish: Object.fromEntries(Object.entries(settings).filter((e): e is [string, number] => num(e[1]) !== null)),
    clip: path ? { bucket, path } : null,
    headStill: text(head?.path) ? { bucket, path: text(head?.path) as string, frame: num(head?.frame) } : null,
    songCopyAssetId: text(outputs?.song_copy_asset_id),
  };
}

/** His face's width, in a sentence. Null when the report gives none. */
export function faceWords(face: MaskInRender["face"]): string | null {
  if (face.first === null && face.last === null && face.widest === null) return null;
  const px = (n: number | null) => (n === null ? "not measured" : `${Math.round(n)} px`);
  return `His face is ${px(face.first)} wide on the first frame, ${px(face.last)} on the last${face.widest !== null ? `, and ${px(face.widest)} at its widest${face.widestFrame !== null ? ` (frame ${face.widestFrame})` : ""}` : ""}.`;
}
