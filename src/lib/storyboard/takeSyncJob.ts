/**
 * A take lined up to the song by the Studio worker (SQL `queue_take_sync`, method "take-song-sync").
 *
 * The browser's own "Match by audio" cannot read a 4K original: the file is too large to decode in a page. The
 * Studio job measures the same thing from the file itself and stores one `performance_syncs` row with status
 * "auto", which the director then confirms on this page like any other measurement.
 *
 * This file only turns a job row into the words the page shows. No network.
 */

export type StudioSyncJob = {
  status?: string | null;
  progress?: number | null;
  error?: string | null;
  settings?: unknown;
};

export type StudioSyncState =
  | { done: false; busy: string }
  | { done: true; ok: boolean; note: string; offsetSeconds: number | null };

type Result = {
  offsetSeconds?: unknown;
  confident?: unknown;
  confidence?: { windowsTotal?: unknown; windowsConsistent?: unknown };
  stored?: unknown;
  not_stored_reason?: unknown;
  takeVerified?: unknown;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function studioSyncState(job: StudioSyncJob | null | undefined): StudioSyncState {
  if (!job) return { done: false, busy: "Waiting for the Studio worker…" };
  if (job.status === "failed") return { done: true, ok: false, note: job.error?.trim() || "The Studio job failed.", offsetSeconds: null };
  if (job.status === "cancelled") return { done: true, ok: false, note: "The Studio job was cancelled.", offsetSeconds: null };
  if (job.status === "complete") {
    const settings = job.settings && typeof job.settings === "object" ? (job.settings as { result?: Result }) : {};
    const result = settings.result ?? {};
    const offset = num(result.offsetSeconds);
    const agree = num(result.confidence?.windowsConsistent);
    const total = num(result.confidence?.windowsTotal);
    if (offset === null) return { done: true, ok: false, note: "The Studio job finished without a measurement.", offsetSeconds: null };
    const parts = agree !== null && total !== null ? `${agree} of ${total} parts of the take agree` : "the take lined up";
    const unchecked = result.takeVerified === false ? " The take file has no stored checksum, so the Studio could not check it against its record." : "";
    if (result.stored === false) {
      return {
        done: true,
        ok: false,
        note: `Measured on the Studio (${offset.toFixed(3)} s, ${parts}), but not saved: ${String(result.not_stored_reason ?? "this take already has a sync a person set")}.${unchecked}`,
        offsetSeconds: offset,
      };
    }
    return {
      done: true,
      ok: true,
      note:
        result.confident === true
          ? `Measured on the Studio: ${parts}. Check the preview, then confirm.${unchecked}`
          : `Measured on the Studio, but only ${parts}. Check the preview carefully before confirming.${unchecked}`,
      offsetSeconds: offset,
    };
  }
  if (job.status === "rendering") {
    const p = num(job.progress);
    return { done: false, busy: `The Studio is measuring this take${p !== null && p > 0 ? ` (${Math.round(p * 100)}%)` : ""}…` };
  }
  return { done: false, busy: "Waiting for the Studio worker…" };
}
