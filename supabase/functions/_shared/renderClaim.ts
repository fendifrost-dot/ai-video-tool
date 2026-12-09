/** The worker that claimed a job may still finish it after the reaper put it back on the queue, until someone else claims it. */
export function sameWorkerStillOwns(
  row: { status?: string | null; worker_id?: string | null; last_worker_id?: string | null },
  workerId: string,
) {
  if (!workerId) return false;
  if (row.worker_id === workerId && (row.status === "rendering" || row.status === "queued")) return true;
  const unclaimed = row.worker_id == null || row.worker_id === "";
  return unclaimed && row.last_worker_id === workerId && row.status === "queued";
}
