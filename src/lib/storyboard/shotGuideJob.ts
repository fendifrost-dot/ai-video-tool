/**
 * A shot guide (SQL `save_shot_guide` and `queue_shot_guide`, method "shot-guide").
 *
 * A shot guide is one shot's camera move and blocking, rendered from a built set as a guide clip. It is the layout
 * for a shot, not the final picture: the picture is generated from it later, by a paid step that is not here.
 *
 * This file only turns a `shot_guides` row into the words the Setup page shows, and says early what the database
 * and the Studio would refuse later. The spec check itself is the shared one (`_shared/shotGuide.ts`, the same text
 * the worker runs). No network.
 */
import { guideRangeWords, guideVerdict, leftOutWords, takeCardsOf, validateGuide } from "../../../supabase/functions/_shared/shotGuide.ts";
import { SUBJECT_3D_TAKE_TYPES } from "../../../supabase/functions/_shared/subject3d.ts";

/** The asset types a take card's take and matte may be: the same list the worker API holds (`GUIDE_TAKE_TYPES`). */
export const GUIDE_TAKE_TYPES: readonly string[] = SUBJECT_3D_TAKE_TYPES;

export type ShotGuideRow = {
  id: string;
  name?: string | null;
  status?: string | null;
  shot_id?: string | null;
  set_id?: string | null;
  spec_revision?: number | null;
  /** The spec revision the stored clip and report were rendered from. Null until a render has been accepted. */
  rendered_revision?: number | null;
  /** The `edit_renders` job that renders it, or rendered it last. */
  last_job_id?: string | null;
  error?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  /** Read off the spec by the list: the plan revision of the built set the guide was written for. */
  set_plan_revision?: unknown;
  /** Read off the spec by the list: the guide's people. Only their kinds are used. */
  people?: unknown;
};

/** What stands in for a render job whose row is not there any more. */
export const JOB_GONE = "gone";

export type ShotGuideJob = {
  /** The job row's own status, or `JOB_GONE` when the guide names a job that could not be found. */
  status?: string | null;
  progress?: number | null;
  error?: string | null;
};

export type ShotGuidePhase = "draft" | "queued" | "rendering" | "complete" | "failed";

export type ShotGuideState = {
  phase: ShotGuidePhase;
  /** True while the page should keep asking: the render has not ended. */
  active: boolean;
  line: string;
};

/** What a stored render shows: the words of its report, and where its clip is kept. */
export type ShotGuideRender = {
  /** The spec revision this render is of. */
  revision: number;
  frames: number | null;
  width: number | null;
  height: number | null;
  /** One sentence: how many frames were rendered and how many things there are to know. */
  headline: string;
  /** One sentence each. Every one is a warning that changed nothing. */
  warnings: string[];
  /** One sentence each: what the render could not measure or left out. Not a warning about the move. */
  notes: string[];
  /** The silent guide clip. */
  clip: { bucket: string; path: string } | null;
  /** The asset row of the copy with the song under it, when the render made one. */
  songCopyAssetId: string | null;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const lower = (v: unknown) => String(v ?? "").toLowerCase();

function reasonOf(...reasons: (string | null | undefined)[]): string {
  for (const r of reasons) {
    const t = text(r)?.replace(/^Failed\.?\s*/i, "");
    if (t) return /[.!?]$/.test(t) ? t : `${t}.`;
  }
  return "The Studio gave no reason. Render it again.";
}

const revisionOf = (guide: ShotGuideRow) => num(guide.spec_revision) ?? 1;

/** The one line under a guide's name: where its render is, in plain words. */
export function shotGuideState(guide: ShotGuideRow | null | undefined, job: ShotGuideJob | null | undefined): ShotGuideState {
  if (!guide) return { phase: "draft", active: false, line: "No guide yet." };
  const revision = revisionOf(guide);
  if (guide.status === "complete") return { phase: "complete", active: false, line: `Rendered at spec revision ${num(guide.rendered_revision) ?? revision}. The clip below is the guide, not the final picture.` };
  if (guide.status === "failed") return { phase: "failed", active: false, line: `Failed. ${reasonOf(guide.error, job?.error)}` };
  if (guide.status === "queued" || guide.status === "rendering") {
    // the job can stop before its guide row hears of it: say so, and stop asking
    if (job?.status === JOB_GONE) return { phase: "failed", active: false, line: "Its render is gone: the job is not in the queue any more. Nothing was rendered. Render it again." };
    if (job?.status === "failed") return { phase: "failed", active: false, line: `Failed. ${reasonOf(job.error, guide.error)}` };
    if (job?.status === "cancelled") return { phase: "failed", active: false, line: "Failed. The render was cancelled. Render it again." };
    if (job?.status === "complete") return { phase: "rendering", active: true, line: "The Studio has finished rendering; saving the result…" };
    if (guide.status === "rendering" || job?.status === "rendering") {
      const p = num(job?.progress);
      return { phase: "rendering", active: true, line: `The Studio is rendering the guide${p !== null && p > 0 ? ` (${Math.round(Math.min(1, p) * 100)}%)` : ""}…` };
    }
    return { phase: "queued", active: true, line: "Waiting for the Studio worker…" };
  }
  const rendered = num(guide.rendered_revision);
  if (rendered !== null && rendered !== revision) return { phase: "draft", active: false, line: `Spec revision ${revision} is saved and not rendered yet. The clip below is of revision ${rendered}.` };
  return { phase: "draft", active: false, line: `Spec revision ${revision} is saved and not rendered yet.` };
}

/** True while any guide in the list is still being rendered. */
export function anyShotGuideActive(guides: readonly ShotGuideRow[], jobOf: (guide: ShotGuideRow) => ShotGuideJob | null | undefined): boolean {
  return guides.some((g) => shotGuideState(g, jobOf(g)).active);
}

/** The word on a guide's badge. "complete" in the row means only that a render was accepted; the badge says that. */
export function shotGuideBadge(phase: ShotGuidePhase): string {
  return phase === "queued" ? "waiting" : phase === "draft" ? "not rendered" : phase === "complete" ? "rendered" : phase;
}

/** True when the guide's people include the performer's take on a card. */
export function hasTakeCard(people: unknown): boolean {
  return takeCardsOf({ people }).length > 0;
}

const framesIn = (ranges: unknown): number => (Array.isArray(ranges) ? ranges : []).reduce((sum: number, r) => sum + (Array.isArray(r) && typeof r[0] === "number" && typeof r[1] === "number" ? r[1] - r[0] + 1 : 0), 0);

/** What a render could not measure, and what it left out. The report's numbers and names, in sentences. */
function renderNotes(report: Record<string, unknown>): string[] {
  const frames = num(report.frames) ?? 0;
  const notes: string[] = [];
  for (const raw of Array.isArray(report.people) ? report.people : []) {
    const person = rec(raw);
    const unmeasured = rec(person?.face)?.unmeasured_frames;
    const count = framesIn(unmeasured);
    if (!person || person.kind !== "take_card" || !count) continue;
    notes.push(`${String(person.name)}: the face's width could not be measured on ${count} of ${frames} frames (${guideRangeWords(unmeasured)}). Nothing says whether the face is under 96 pixels there.`);
  }
  const left = (Array.isArray(rec(report.set)?.textures_left_out) ? (rec(report.set)?.textures_left_out as unknown[]) : []).map((n) => text(n)).filter((n): n is string => n !== null);
  if (left.length) notes.push(`A guide reads no texture file. ${left.length === 1 ? "This material is" : "These materials are"} drawn as a flat colour: ${left.join(", ")}.`);
  // what the guide asked to be left out of its set, for this render only: said from the report's names and its count
  const leftOut = rec(rec(report.set)?.left_out);
  const names = (Array.isArray(leftOut?.names) ? (leftOut?.names as unknown[]) : []).map((n) => text(n)).filter((n): n is string => n !== null);
  if (names.length) notes.push(leftOutWords(names, num(leftOut?.objects)) as string);
  return notes;
}

/**
 * What the stored render shows, or null when the guide has never been rendered. The warnings are worked out here
 * from the report's numbers, the same way AVT worked them out when it stored the render; the report's own
 * sentences are not read.
 */
export function shotGuideRender(row: { rendered_revision?: unknown; clip_path?: unknown; report?: unknown } | null | undefined): ShotGuideRender | null {
  const report = rec(row?.report);
  const revision = num(row?.rendered_revision);
  if (!report || revision === null) return null;
  const verdict = guideVerdict(report) as { headline: string; lines: string[] };
  const outputs = rec(report.outputs);
  const path = text(row?.clip_path) ?? text(rec(outputs?.clip)?.path);
  return {
    revision,
    frames: num(report.frames),
    width: num(report.width),
    height: num(report.height),
    headline: verdict.headline,
    warnings: verdict.lines.map(String),
    notes: renderNotes(report),
    clip: path ? { bucket: text(outputs?.bucket) ?? "project-exports", path } : null,
    songCopyAssetId: text(outputs?.song_copy_asset_id),
  };
}

export type CheckedGuide = { ok: true; spec: Record<string, unknown>; summary: string; takeCard: boolean } | { ok: false; errors: string[] };

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** The spec text as the editor reads it: JSON first, then the same check the server and the Studio run. Every sentence is kept. */
export function checkGuideText(source: string): CheckedGuide {
  if (!source.trim()) return { ok: false, errors: ["Paste the guide here: JSON, guide format version 1."] };
  let spec: unknown;
  try {
    spec = JSON.parse(source);
  } catch (e) {
    return { ok: false, errors: [`This is not JSON yet: ${e instanceof Error ? e.message : String(e)}.`] };
  }
  const checked = validateGuide(spec) as { ok: boolean; errors: string[]; counts: Record<string, number> };
  if (!checked.ok) return { ok: false, errors: checked.errors.map((line) => (/[.!?]$/.test(line) ? line : `${line}.`)) };
  const c = checked.counts;
  const kinds = [...(c.take_cards ? [many(c.take_cards, "take card", "take cards")] : []), ...(c.stand_ins ? [many(c.stand_ins, "stand-in", "stand-ins")] : [])];
  const people = c.people ? `${many(c.people, "person", "people")} (${kinds.join(", ")})` : "no people";
  const summary = `The spec passes: ${many(c.frames, "frame", "frames")} (${c.seconds} s) at ${c.width} by ${c.height}, ${many(c.keys, "camera key", "camera keys")}, ${people}.`;
  return { ok: true, spec: spec as Record<string, unknown>, summary, takeCard: c.take_cards > 0 };
}

/** The ids of the assets a checked guide's take cards name: each card's take and its matte, once each. */
export function takeCardAssetIds(spec: Record<string, unknown>): string[] {
  const cards = takeCardsOf(spec) as Record<string, unknown>[];
  return [...new Set(cards.flatMap((card) => [lower(card.take_asset_id), lower(card.matte_asset_id)]))];
}

/**
 * Why a guide's take cards cannot be saved, or null. `assets` are the rows of this project that carry the ids the
 * cards name. Said here so it is not first heard from a failed render: the check that decides what a worker is
 * handed is made again when the job is claimed.
 */
export function takeCardRefusal(spec: Record<string, unknown>, assets: readonly { id?: unknown; asset_type?: unknown }[]): string | null {
  const typeOf = new Map<string, string>(assets.map((a) => [lower(a.id), String(a.asset_type ?? "")]));
  for (const card of takeCardsOf(spec) as Record<string, unknown>[]) {
    for (const role of ["take", "matte"] as const) {
      const id = lower(card[`${role}_asset_id`]);
      const type = typeOf.get(id);
      if (type === undefined) return `The guide was not saved. Card ${String(card.name)}: its ${role} (${role}_asset_id ${id}) was not found in this project. A take card's take and its matte are each a video in this project: upload the file to the project, then name its id.`;
      if (!GUIDE_TAKE_TYPES.includes(type)) return `The guide was not saved. Card ${String(card.name)}: its ${role} (${role}_asset_id ${id}) is not a video (it is ${type ? type.replace(/_/g, " ") : "an asset with no type"}). A take card's take and its matte are each a video in this project.`;
    }
  }
  return null;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;

/** A shot by where it sits on the song, and the start of its id. Not its number: a card's number on the storyboard is its place by time. */
export function shotLabel(shotId: string | null | undefined, shot: { timestamp_start?: unknown; timestamp_end?: unknown } | null | undefined): string {
  const short = (shotId ?? "").slice(0, 8) || "unknown";
  const start = num(shot?.timestamp_start);
  const end = num(shot?.timestamp_end);
  if (start === null || end === null) return `Shot ${short}`;
  return `Shot ${short}, song ${clock(start)} to ${clock(end)}`;
}
