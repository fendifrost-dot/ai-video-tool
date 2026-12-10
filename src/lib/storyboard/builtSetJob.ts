/**
 * A built set (SQL `save_built_set_plan` and `queue_set_build`, method "set-build").
 *
 * A built set is a film set modelled as real geometry from a plan stored with the project: every wall, post, flag
 * and mountain is an object, so a camera can stand anywhere. The build is a job on the Studio; it leaves the scene
 * file, a check still from each named view, a check clip of each orbit, and a report that counts on every
 * rendered frame the pixels where the camera saw no object and no sky (void).
 *
 * This file only turns a `built_sets` row into the words and pictures the Setup page shows. No network.
 */
import { voidVerdict } from "../../../supabase/functions/_shared/setPlan.ts";

export type BuiltSetRow = {
  id: string;
  name?: string | null;
  status?: string | null;
  plan?: unknown;
  plan_revision?: number | null;
  /** The plan revision the stored build is of. Null until a build has finished. */
  built_revision?: number | null;
  /** The `edit_renders` job that builds it, or built it last. */
  last_job_id?: string | null;
  blend_path?: string | null;
  report?: unknown;
  error?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type BuiltSetJob = {
  status?: string | null;
  progress?: number | null;
  error?: string | null;
};

export type BuiltSetPhase = "draft" | "queued" | "building" | "complete" | "incomplete" | "failed";

export type BuiltSetState = {
  phase: BuiltSetPhase;
  /** True while the page should keep asking: the build has not ended. */
  active: boolean;
  line: string;
};

/** A check picture a build left: where it is kept, and what it shows. */
export type BuiltSetPicture = { name: string; bucket: string; path: string; frames?: number };

export type BuiltSetBuild = {
  /** The plan revision these results are of. */
  revision: number;
  /** True only when no rendered frame showed void and none was taken from inside an object. */
  complete: boolean;
  /** One sentence each: which views and orbit frames show void, what was left out. */
  lines: string[];
  frames: number;
  voidPixels: number;
  objects: number | null;
  preview: boolean | null;
  views: BuiltSetPicture[];
  orbits: BuiltSetPicture[];
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function reasonOf(...reasons: (string | null | undefined)[]): string {
  for (const r of reasons) {
    const t = text(r)?.replace(/^Failed\.?\s*/i, "");
    if (t) return /[.!?]$/.test(t) ? t : `${t}.`;
  }
  return "The Studio gave no reason. Build it again.";
}

function picturesOf(raw: unknown, bucket: string): BuiltSetPicture[] {
  const out: BuiltSetPicture[] = [];
  for (const item of list(raw)) {
    const r = rec(item);
    const name = text(r?.name);
    const path = text(r?.path);
    if (!name || !path) continue;
    const frames = num(r?.frames);
    out.push({ name, bucket, path, ...(frames !== null ? { frames } : {}) });
  }
  return out;
}

/**
 * What the stored build shows, or null when the set has never been built. The verdict is worked out here from
 * the report's counts, the same way AVT worked it out when it stored the build; the report's own words are not
 * read.
 */
export function builtSetBuild(set: BuiltSetRow | null | undefined): BuiltSetBuild | null {
  const report = rec(set?.report);
  const revision = num(set?.built_revision);
  if (!report || revision === null) return null;
  const verdict = voidVerdict(report);
  const outputs = rec(report.outputs);
  const bucket = text(outputs?.bucket) ?? "project-exports";
  return {
    revision,
    complete: verdict.complete === true,
    // nothing rendered: say so first, whatever else the report has to say
    lines: verdict.complete === true ? [verdict.words] : verdict.complete === null ? [verdict.words, ...verdict.lines] : verdict.lines.length ? verdict.lines : [verdict.words],
    frames: verdict.frames,
    voidPixels: verdict.voidPixels,
    objects: num(rec(report.scene)?.objects),
    preview: typeof outputs?.preview === "boolean" ? outputs.preview : null,
    views: picturesOf(outputs?.views, bucket),
    orbits: picturesOf(outputs?.orbits, bucket),
  };
}

const revisionOf = (set: BuiltSetRow) => num(set.plan_revision) ?? 1;

/** The one line under a set's name: where its build is, in plain words. */
export function builtSetState(set: BuiltSetRow | null | undefined, job: BuiltSetJob | null | undefined): BuiltSetState {
  if (!set) return { phase: "draft", active: false, line: "No plan yet." };
  const revision = revisionOf(set);
  if (set.status === "complete") return { phase: "complete", active: false, line: "Built. No rendered frame shows void, and none was taken from inside an object." };
  if (set.status === "incomplete") return { phase: "incomplete", active: false, line: "Built, and incomplete. The lines below say where." };
  if (set.status === "failed") return { phase: "failed", active: false, line: `Failed. ${reasonOf(set.error, job?.error)}` };
  if (set.status === "queued" || set.status === "building") {
    // the job can stop before its set row hears of it: say so, and stop asking
    if (job?.status === "failed") return { phase: "failed", active: false, line: `Failed. ${reasonOf(job.error, set.error)}` };
    if (job?.status === "cancelled") return { phase: "failed", active: false, line: "Failed. The build was cancelled. Build it again." };
    if (job?.status === "complete") return { phase: "building", active: true, line: "The Studio has finished building; saving the result…" };
    if (set.status === "building" || job?.status === "rendering") {
      const p = num(job?.progress);
      return { phase: "building", active: true, line: `The Studio is building the set${p !== null && p > 0 ? ` (${Math.round(Math.min(1, p) * 100)}%)` : ""}…` };
    }
    return { phase: "queued", active: true, line: "Waiting for the Studio worker…" };
  }
  const built = num(set.built_revision);
  if (built !== null && built !== revision) return { phase: "draft", active: false, line: `Plan revision ${revision} is saved and not built yet. The build below is of revision ${built}.` };
  return { phase: "draft", active: false, line: `Plan revision ${revision} is saved and not built yet.` };
}

/** True while any set in the list is still being built. */
export function anyBuiltSetActive(sets: readonly BuiltSetRow[], jobOf: (set: BuiltSetRow) => BuiltSetJob | null | undefined): boolean {
  return sets.some((s) => builtSetState(s, jobOf(s)).active);
}

/** The word on a set's badge. */
export function builtSetBadge(phase: BuiltSetPhase): string {
  // "complete" in the row means only that no check frame showed void; the badge says that and no more
  return phase === "queued" ? "waiting" : phase === "draft" ? "not built" : phase === "complete" ? "no void seen" : phase;
}
