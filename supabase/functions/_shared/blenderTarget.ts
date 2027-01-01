/** A Blender worker id a job can be pinned to: the id the worker sends when it claims (AVT_WORKER_ID). */
export const BLENDER_WORKER_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

/** The worker id as stored, or null when none was given. Throws when the value is not a worker id. */
export function blenderWorkerIdOf(raw: unknown, field = "target_worker_id"): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") throw new Error(`${field} must be a worker id`);
  const id = raw.trim();
  if (!id) return null;
  if (!BLENDER_WORKER_ID.test(id)) {
    throw new Error(`${field} must be a worker id: letters, digits, dot, underscore or hyphen, 1 to 80 characters`);
  }
  return id;
}

/** The id this claim sent. Empty when an older worker sent none. */
export function claimWorkerIdOf(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, 80);
}

/**
 * Whether this claim may take the job. An untargeted job is open to any worker of the account, as today.
 * A targeted job is taken only by the worker whose sent id matches. A claim with no id never takes a targeted job.
 */
export function workerMayClaim(target: unknown, claimId: unknown): boolean {
  const pinned = typeof target === "string" ? target.trim() : "";
  if (!pinned) return true;
  const sent = claimWorkerIdOf(claimId);
  return sent !== "" && sent === pinned;
}
