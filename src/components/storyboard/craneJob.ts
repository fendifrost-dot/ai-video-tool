// What the crane box says and shows for a Studio job on this shot.
//
// The box used to watch a job for six minutes and forget it when the page closed. A full render takes longer
// than that (T1, 192 frames at 4K: 14 minutes, 9 Dec 2026), so a finished full render never appeared, and a
// finished preview was gone after a reload. The box now reads the shot's latest crane job when it opens, shows
// its file when there is one, and keeps watching a job that is still going.

import { jobAsksFinish } from "../../../supabase/functions/_shared/crane/move";

export type CraneJobRow = {
  id: string;
  status: string;
  output_bucket: string | null;
  output_path: string | null;
  error: string | null;
  created_at?: string | null;
  settings?: unknown;
};

export type CraneJobView =
  | { kind: "none" }
  | { kind: "waiting"; jobId: string; note: string }
  | { kind: "failed"; note: string }
  | { kind: "ready"; bucket: string; path: string; note: string };

/** True when the job was queued as the small 540×960 preview (queue_blender_job keeps the preflight on the row). */
export function isPreviewJob(row: Pick<CraneJobRow, "settings">): boolean {
  const settings = row.settings as { preflight?: { preview?: unknown } } | null | undefined;
  return settings?.preflight?.preview === true;
}

/**
 * True when the job was a full render queued with the finish on (a preview is never finished). A finish job is only
 * ever handed to a worker that says it can finish, and that worker fails the job if the finish writes no file, so a
 * complete job that asked for the finish has it.
 */
export function isFinishedJob(row: Pick<CraneJobRow, "settings">): boolean {
  return jobAsksFinish(row.settings);
}

const ENDED = new Set(["complete", "failed", "cancelled", "canceled"]);

/**
 * `found` is true when the job was read on opening the shot (so the note says which job it is), false when the
 * page queued it itself a moment ago.
 */
export function craneJobView(row: CraneJobRow | null | undefined, found = false): CraneJobView {
  if (!row) return { kind: "none" };
  const what = isPreviewJob(row) ? "Preview" : "Full render";
  if (row.status === "complete" && row.output_bucket && row.output_path) {
    const which = found ? `This shot's last crane job, ${row.id.slice(0, 8)}. ` : "";
    return {
      kind: "ready",
      bucket: row.output_bucket,
      path: row.output_path,
      note: `${which}${what} is ready${isFinishedJob(row) ? ", with the finish (scene to his white, lens, outline, vignette, grain; not relit or graded)" : ""}. Silent review draft. Not the selected take.`,
    };
  }
  if (row.status === "failed") {
    const which = found ? `This shot's last crane job, ${row.id.slice(0, 8)}, failed: ` : "";
    return { kind: "failed", note: `${which}${row.error || "The Studio job failed."}` };
  }
  if (ENDED.has(row.status)) return { kind: "none" };
  const state =
    row.status === "rendering" ? "is still rendering on the Studio" : "is waiting for the Studio";
  return { kind: "waiting", jobId: row.id, note: `${what} ${state}. Job ${row.id}. $0.` };
}

/**
 * How long to wait before the next look at a running job: every 4 s for the first six minutes (a preview is done by
 * then), every 15 s after that. `null` after three hours: the page stops asking, and opening the shot again reads
 * the job afresh.
 */
export function nextPollMs(elapsedMs: number): number | null {
  if (elapsedMs >= 3 * 60 * 60 * 1000) return null;
  return elapsedMs < 6 * 60 * 1000 ? 4000 : 15000;
}

/** A read of the job that fails this many times in a row ends the watch. One dropped connection does not. */
export const MAX_MISSED_READS = 8;
