// Moving a submitted provider job to its end — the pure half.
//
// A job the batch runner submitted (the storyboard, Runs, a continuity picture) is moved by the SERVER from the
// moment its row exists: ask the provider → save the clip → put it on its shot (a restaged take is filed as a take in
// sync first) → finished. The browser shows the rows and may ask for a tick; it does none of this itself, so a job
// finishes whether or not any page is open.
//
// This file is the whole decision: what one job needs next and in what order. It reaches nothing itself — the
// provider, the storage and the tables come in as `deps` — so the same code runs in the edge function
// (provider-jobs-tick) and under test with an in-memory store and no browser at all.
//
// Pure: no Deno, no network, no project knowledge.

import { CONFORM_TOLERANCE, retimeRatioPlausible } from "./dressConform.ts";
import { seedanceFileSeconds } from "./seedanceDuration.ts";

export type ProgressJob = {
  id: string;
  user_id: string;
  project_id: string;
  provider: string;
  status: string;
  external_job_id: string | null;
  error_text: string | null;
  result_asset_id: string | null;
  request_payload_json: Record<string, unknown> | null;
  response_payload_json: Record<string, unknown> | null;
  created_at: string;
  finalized_at: string | null;
  progress_failures: number;
  progress_note: string | null;
};

export type AssignmentRow = { id: string; shot_id: string; asset_id: string; role: string; is_primary: boolean; sort_order: number };

/** One change to the footage on a shot. The same three operations the app's own assignment plan makes. */
export type AssignmentOp =
  | { op: "update"; id: string; is_primary: boolean }
  | { op: "insert"; shot_id: string; asset_id: string; role: string; is_primary: boolean; sort_order: number };

export type ProgressDeps = {
  now: () => Date;
  /** Where the provider says the job stands (Control Center's status envelope). */
  providerStatus: (job: ProgressJob) => Promise<Record<string, unknown>>;
  /** Download the finished clip, store it, record it as a project asset, link it to the job. Returns the asset id. */
  saveClip: (job: ProgressJob) => Promise<string>;
  updateJob: (id: string, patch: Partial<ProgressJob>) => Promise<void>;
  shotExists: (projectId: string, shotId: string) => Promise<boolean>;
  assignmentsOf: (shotId: string) => Promise<AssignmentRow[]>;
  applyAssignments: (job: ProgressJob, ops: AssignmentOp[]) => Promise<void>;
  /** A project asset's metadata (null when the asset is gone). */
  assetMeta: (assetId: string) => Promise<Record<string, unknown> | null>;
  updateAsset: (assetId: string, patch: { footage_role?: string; metadata_json?: Record<string, unknown> }) => Promise<void>;
  /** The sync row of an asset in a project, if it has one. */
  syncOf: (projectId: string, assetId: string) => Promise<{ song_asset_id: string | null; drift_ppm: number | null; status: string | null } | null>;
  /** Keep pictures drawn for a continuity entity with that entity (nothing is approved). Absent = not supported here. */
  addEntityPictures?: (job: ProgressJob, entityId: string, assetIds: string[]) => Promise<void>;
  insertSync: (row: { user_id: string; project_id: string; song_asset_id: string | null; performance_asset_id: string; offset_seconds: number; drift_ppm: number; method: string; status: string; notes: string }) => Promise<void>;
  /**
   * Why a dressed job may not be filed — every record it names read back and held against its user and project
   * (dressOwnership.ts). Empty = its own. Runs before anything is downloaded.
   */
  dressOwnership: (job: ProgressJob, dressed: DressedFrom, shotId: string | null) => Promise<string[]>;
};

/** A submit that has not reported a provider job id after this long never will. */
export const UNREPORTED_AFTER_MS = 10 * 60_000;
/** A render the provider has not finished after this long is given up on (the provider's own record is kept). */
export const RENDER_GIVE_UP_AFTER_MS = 6 * 60 * 60_000;
/** How long an image request's own page is given to finish the job before the server does. */
export const STILL_GRACE_MS = 2 * 60_000;
/** Steps that fail this many times are given up on, with the reason on the job. */
export const MAX_FAILURES = 6;

/** What a row's note begins with while a download that was counted before it began has not returned. */
export const DOWNLOAD_NOTE = "download attempt";

/** True for a row whose last download never came back: the function that held it was killed, or is still running. */
export function downloadNeverReturned(job: Pick<ProgressJob, "progress_note">): boolean {
  return typeof job.progress_note === "string" && job.progress_note.startsWith(DOWNLOAD_NOTE);
}

export const DERIVED_SYNC_METHOD = "derived";

type Settings = Record<string, unknown>;
const payloadOf = (job: ProgressJob) => (job.request_payload_json ?? {}) as Record<string, unknown>;
export const settingsOf = (job: ProgressJob): Settings => ((payloadOf(job).settings ?? {}) as Settings);
export const isStillJob = (job: ProgressJob) => payloadOf(job).mode === "still_only";
export const shotIdOf = (job: ProgressJob): string | null => (typeof payloadOf(job).shotId === "string" && payloadOf(job).shotId ? (payloadOf(job).shotId as string) : null);

/** The same reading of a status envelope the runner uses (src/lib/worldBatch/runner.ts statusFromEnvelope). */
export function statusFromEnvelope(env: Record<string, unknown> | null | undefined): "running" | "succeeded" | "failed" {
  // A Vertex Veo poll says succeeded before a public URL exists: the file is in Cloud Storage
  // or inline on the operation, and ingest downloads it with the service account.
  // A Gemini Omni poll is the same: the clip is inline on the interaction and ingest reads it with the key.
  if (env?.vertexVeo === true || env?.geminiOmni === true) {
    const vertexStatus = typeof env.status === "string" ? env.status.toLowerCase() : "";
    if (["failed", "canceled", "cancelled", "error"].includes(vertexStatus)) return "failed";
    if (vertexStatus === "succeeded") return "succeeded";
    return "running";
  }
  const url = env?.resultUrl;
  if (typeof url === "string" && url.startsWith("http")) return "succeeded";
  const s = typeof env?.status === "string" ? env.status.toLowerCase() : "";
  if (["failed", "canceled", "cancelled", "nsfw", "error"].includes(s)) return "failed";
  return "running";
}

/**
 * The same reading the runner makes (src/lib/worldBatch/runner.ts failureReason — a test holds the two equal).
 * Why a job failed, in the provider's own words where it gave any. The envelope's own errorMessage first; then what
 * the provider itself said, which the proxy passes through under providerMetadata — a restaging refused for a low
 * balance was recorded as "failed" and nothing else while the provider's sentence sat unread in the response
 * (the fresh section). The status word alone is the last resort.
 */
export function failureReason(env: Record<string, unknown> | null | undefined): string {
  const text = (v: unknown): string => {
    if (typeof v === "string") return v.trim();
    const m = v && typeof v === "object" ? (v as { message?: unknown }).message : null;
    return typeof m === "string" ? m.trim() : "";
  };
  const meta = (env?.providerMetadata && typeof env.providerMetadata === "object" ? env.providerMetadata : {}) as Record<string, unknown>;
  const said = [env?.errorMessage, env?.error, meta.error, meta.detail, meta.message, meta.failure_reason].map(text).find(Boolean);
  if (said) return said.slice(0, 500);
  const status = typeof env?.status === "string" ? env.status.trim() : "";
  return status && !["failed", "error"].includes(status.toLowerCase()) ? `the provider reported: ${status}` : "the provider reported a failure and did not say why";
}

/** A restaged take: the job was given a cut of a take, and its clip keeps that take's place on the song. */
export function restagedFrom(job: ProgressJob): { sourceAssetId: string; songStart: number; sourceWindow: unknown; seconds: number | null } | null {
  const s = settingsOf(job);
  // a lip-sync re-take (lipsync-shot) keeps its clip's place on the song exactly as a restaging does
  if ((s.route !== "seedance_ref" && s.route !== "lipsync") || typeof s.sourceAssetId !== "string" || !s.sourceAssetId || typeof s.masterStart !== "number") return null;
  // the clip's own length is what was ASKED FOR (payload.duration), not the source's: a continuous take is 10 s made
  // from a 4 s take, and filing it as 4 s told the board it ran out 6 s early. A lip-sync keeps its clip's length.
  const asked = (job.request_payload_json as { duration?: unknown } | null | undefined)?.duration;
  const seconds = s.route === "seedance_ref" && typeof asked === "number" && asked > 0 ? asked : typeof s.sourceSeconds === "number" ? s.sourceSeconds : null;
  return { sourceAssetId: s.sourceAssetId, songStart: s.masterStart, sourceWindow: s.sourceWindow ?? null, seconds };
}

/** A dress of a region of its clip (dress-clip with a crop): the box and where it goes back. Null for a whole clip. */
export function cropSwapOf(dressed: DressedFrom): { path: string; clip_path: string | null; rect: { x: number; y: number; w: number; h: number }; window: [number, number] | null } | null {
  const c = dressed.record.crop as Record<string, unknown> | undefined;
  if (!c || typeof c !== "object" || typeof c.path !== "string") return null;
  const r = c.rect as Record<string, unknown> | undefined;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const rect = r ? { x: n(r.x), y: n(r.y), w: n(r.w), h: n(r.h) } : null;
  if (!rect || rect.x == null || rect.y == null || rect.w == null || rect.h == null) return null;
  const w = c.window;
  const window = Array.isArray(w) && w.length === 2 && n(w[0]) != null && n(w[1]) != null ? ([w[0], w[1]] as [number, number]) : null;
  return { path: c.path, clip_path: typeof c.clipPath === "string" ? c.clipPath : null, rect: { x: rect.x, y: rect.y, w: rect.w, h: rect.h }, window };
}

/** The route a dressed job records (src/lib/storyboard/dress.ts DRESS_ROUTE). */
export const DRESSED_ROUTE = "genjutsu_swap";
/** What a provider request id may look like before it is used in a storage key (src/lib/storyboard/dress.ts DRESS_ID_RE). */
export const DRESSED_ID_RE = /^[A-Za-z0-9_-]+$/;

/** A dressed job refused for good: failed with the reason, never retried, never filed. */
export class DressRefused extends Error {}

export type DressedFrom = {
  sourceAssetId: string;
  songStart: number;
  window: [number, number];
  sourceSeconds: number;
  /** The whole dress record, kept on the dressed take as its upstream inputs. */
  record: Record<string, unknown>;
};

/**
 * A dressed take: the job was given a cut of a take (with handles) and the scene's outfit, and its clip keeps that
 * cut's place on the song. Null for any other job, or a dress record that is not whole.
 */
export function dressedFrom(job: ProgressJob): DressedFrom | null {
  const s = settingsOf(job);
  const d = s.dress as Record<string, unknown> | undefined;
  if (s.route !== DRESSED_ROUTE || !d || typeof d !== "object") return null;
  const w = d.window;
  if (typeof d.sourceAssetId !== "string" || !d.sourceAssetId || typeof d.songStart !== "number" || typeof d.sourceSeconds !== "number" || !(d.sourceSeconds > 0)) return null;
  if (!Array.isArray(w) || w.length !== 2 || typeof w[0] !== "number" || typeof w[1] !== "number" || !(w[1] > w[0])) return null;
  return { sourceAssetId: d.sourceAssetId, songStart: d.songStart, window: [w[0], w[1]], sourceSeconds: d.sourceSeconds, record: d };
}

const PLAYABLE = new Set(["performance", "b_roll", "generated_clip", "generated_image"]);

/**
 * Put an asset on a shot. The same plan the app makes (src/lib/storyboard/media.ts planAssign — a test holds the
 * two equal): selected media is one per shot; putting the same asset on twice changes nothing.
 */
export function assignPlan(input: { assignments: readonly AssignmentRow[]; shotId: string; assetId: string; role: string; select: boolean }): AssignmentOp[] {
  const select = input.select && PLAYABLE.has(input.role);
  const onShot = input.assignments.filter((a) => a.shot_id === input.shotId);
  const ops: AssignmentOp[] = [];
  if (select) for (const a of onShot) if (a.is_primary && !(a.asset_id === input.assetId && a.role === input.role)) ops.push({ op: "update", id: a.id, is_primary: false });
  const same = onShot.find((a) => a.asset_id === input.assetId && a.role === input.role);
  if (same) {
    if (select && !same.is_primary) ops.push({ op: "update", id: same.id, is_primary: true });
    return ops;
  }
  ops.push({ op: "insert", shot_id: input.shotId, asset_id: input.assetId, role: input.role, is_primary: select, sort_order: onShot.reduce((m, a) => Math.max(m, a.sort_order), 0) + 1 });
  return ops;
}

export type StepReport = {
  jobId: string;
  /** What was done for the job in this pass, in order. */
  did: string[];
  /** finished = nothing more will be done; waiting = the provider (or a grace period) is still running; retry = a step failed and will be tried again. */
  state: "finished" | "waiting" | "retry";
  note?: string;
};

const words = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 400);

/**
 * Move one job as far as it can go now. Every step is safe to repeat: a job that was interrupted anywhere is picked
 * up at the step it had reached, read from its own row.
 */
export async function advanceJob(input: ProgressJob, deps: ProgressDeps): Promise<StepReport> {
  let job = input;
  const did: string[] = [];
  const set = async (patch: Partial<ProgressJob>) => {
    await deps.updateJob(job.id, patch);
    job = { ...job, ...patch };
  };
  const finish = async (note?: string): Promise<StepReport> => {
    await set({ finalized_at: deps.now().toISOString(), ...(note ? { progress_note: note } : {}) });
    did.push("finished");
    return { jobId: job.id, did, state: "finished", ...(note ? { note } : {}) };
  };
  const age = deps.now().getTime() - Date.parse(job.created_at);
  /** True while a download that was counted before it began has not returned: its failure is not counted twice. */
  let counted = false;

  try {
    if (job.finalized_at) return { jobId: job.id, did, state: "finished" };

    // 1. a job the provider has not finished
    if (job.status === "queued" || job.status === "running") {
      if (isStillJob(job)) return await advanceStill(job, deps, did, set, finish, age);
      if (!job.external_job_id) {
        if (age < UNREPORTED_AFTER_MS) return { jobId: job.id, did, state: "waiting", note: "the submit has not reported a provider job yet" };
        await set({ status: "failed", error_text: "the submit never reported a provider job — nothing was recorded as sent" });
        did.push("failed: never reported");
        return await finish();
      }
      const env = await deps.providerStatus(job);
      const state = statusFromEnvelope(env);
      did.push(`provider: ${state}`);
      if (state === "running") {
        if (age > RENDER_GIVE_UP_AFTER_MS) {
          await set({ status: "failed", error_text: `the provider had not finished after ${Math.round(RENDER_GIVE_UP_AFTER_MS / 3_600_000)} hours`, response_payload_json: env });
          return await finish();
        }
        return { jobId: job.id, did, state: "waiting" };
      }
      if (state === "failed") {
        await set({ status: "failed", error_text: failureReason(env), response_payload_json: env });
        return await finish();
      }
      await set({ status: "succeeded", response_payload_json: env });
    }

    if (job.status !== "succeeded") return await finish(); // failed or cancelled: nothing to save
    if (isStillJob(job)) return await finish(); // an image job the page itself finished

    // 2. the clip is rendered: save it
    const dressedEarly = dressedFrom(job);
    if (!job.result_asset_id) {
      if (!job.external_job_id) return await finish("rendered, but there is no provider job id to fetch it by");
      if (dressedEarly) {
        // a dressed job's row was written by the browser: what it names is checked before a byte is fetched
        if (!DRESSED_ID_RE.test(job.external_job_id)) {
          await set({ status: "failed", error_text: "the provider request id is not a plain id — the dressed clip was not fetched", progress_note: "refused: request id" });
          return await finish();
        }
        const why = await deps.dressOwnership(job, dressedEarly, shotIdOf(job));
        if (why.length) {
          const note = `refused: ${why.join("; ")}`;
          await set({ status: "failed", error_text: `this dressed job names records that are not its own — nothing was fetched or filed (${why[0]})`.slice(0, 500), progress_note: note });
          did.push("refused: ownership");
          return await finish();
        }
      }
      // The attempt is counted BEFORE the download, for EVERY job, so a function killed mid-download (memory, time)
      // still leaves a mark: a killed function reaches neither the catch below nor the release, and the row keeps
      // its "download attempt" note. A download that returns takes the count back; one that throws is counted once,
      // in the catch, with its reason. (Until 11 Dec 2026 only a dressed job was counted here: a plain job whose
      // save killed the function was claimed again each time its 4-minute lease ran out, for its whole 7-day
      // window, and the jobs claimed behind it in the same call never ran. A paid plate was among them.)
      const attempts = (job.progress_failures ?? 0) + 1;
      // The count is shared with other failures (a provider that did not answer), so the count alone does not close
      // a row here: the note left by a download that never returned does.
      if (attempts >= MAX_FAILURES && downloadNeverReturned(job)) {
        const tries = attempts - 1;
        if (dressedEarly) {
          await set({ status: "failed", error_text: `the dressed clip could not be downloaded in ${tries} attempts`.slice(0, 500), progress_note: "given up: download attempts" });
        } else {
          // the provider finished it and it is paid for: the status stays as it is, and the row says where the clip is
          await set({
            error_text: job.error_text ?? `the clip was rendered, but saving it never returned and the row reached ${tries} failed tries; it is still with the provider under request ${job.external_job_id}`.slice(0, 500),
            progress_note: "given up: download attempts",
          });
        }
        did.push("given up: download attempts");
        return await finish();
      }
      await set({ progress_failures: attempts, progress_note: `${DOWNLOAD_NOTE} ${attempts}` });
      counted = true;
      const assetId = await deps.saveClip(job);
      job = { ...job, result_asset_id: assetId };
      await set({ progress_failures: attempts - 1, progress_note: null });
      counted = false;
      did.push("saved");
    }

    // 3. put it on its shot, once
    const shotId = shotIdOf(job);
    const settings = settingsOf(job);
    // a moving plate belongs to its scene, not to a shot: filed as a plate of the still it was made from, never assigned
    const plateMotion = plateMotionFrom(job);
    if (plateMotion) {
      if (settings.attachedAt) return await finish();
      await filePlateVideo(job, plateMotion, deps);
      did.push("filed as a moving plate of the scene");
      await set({ request_payload_json: { ...payloadOf(job), settings: { ...settings, attachedAt: deps.now().toISOString(), attachedBy: "server" } } });
      return await finish();
    }
    if (!shotId) return await finish(); // a Runs batch: saved to the library is the end
    if (settings.attachedAt) return await finish();
    if (!(await deps.shotExists(job.project_id, shotId))) {
      return await finish("the shot this was made for no longer exists — the clip is in the project's library");
    }
    const restaged = restagedFrom(job);
    const dressed = restaged ? null : dressedFrom(job);
    // a swapped REGION (dress-clip with a crop): the enlarged crop, not a clip of the shot — saved to the library
    // and marked, for the browser to put back over the clip it was cut from (src/lib/regionSwap); never placed
    const crop = dressed ? cropSwapOf(dressed) : null;
    if (dressed && crop) {
      const meta = (await deps.assetMeta(job.result_asset_id!)) ?? {};
      await deps.updateAsset(job.result_asset_id!, {
        metadata_json: { ...meta, crop_swap: { ...crop, of_asset_id: dressed.sourceAssetId, song_start: dressed.songStart, job_id: job.id } },
      });
      did.push("saved as a swapped region, not placed — put it back over its clip in the browser");
      await set({ request_payload_json: { ...payloadOf(job), settings: { ...settings, attachedAt: deps.now().toISOString(), attachedBy: "server" } } });
      return await finish("a swapped region: put it back over its clip on the Swap page");
    }
    if (restaged) {
      await fileRestagedClip(job, restaged, deps);
      did.push("filed as a take in sync");
    }
    if (dressed) {
      try {
        await fileDressedClip(job, dressed, deps);
      } catch (e) {
        if (!(e instanceof DressRefused)) throw e;
        // paid for and saved, but not fit to place on the song: failed with the reason, kept in the library
        await set({ status: "failed", error_text: e.message.slice(0, 500), progress_note: `refused: ${e.message}`.slice(0, 500) });
        did.push("refused: not filed");
        return await finish();
      }
      did.push("filed as a dressed take in sync");
    }
    // a dressed take is an ALTERNATE: it goes on its shot unselected, so nothing the director chose is replaced —
    // as is a restaging that asked to be one (settings.alternate: a montage or an extra angle, src/lib/storyboard/montage.ts)
    const alternate = !!dressed || settings.alternate === true;
    const ops = assignPlan({ assignments: await deps.assignmentsOf(shotId), shotId, assetId: job.result_asset_id!, role: restaged || dressed ? "performance" : "generated_clip", select: !alternate });
    await deps.applyAssignments(job, ops);
    did.push(alternate ? "on its shot, unselected" : "on its shot");
    await set({ request_payload_json: { ...payloadOf(job), settings: { ...settings, attachedAt: deps.now().toISOString(), attachedBy: "server" } } });
    return await finish();
  } catch (e) {
    // a download counted before it began is already on the row: a thrown download is that same attempt, not a second
    const failures = (job.progress_failures ?? 0) + (counted ? 0 : 1);
    const note = words(e);
    if (failures >= MAX_FAILURES) {
      // given up on, said plainly: what is paid for stays on record (the job, the provider's reply, a saved clip)
      await deps.updateJob(job.id, { progress_failures: failures, progress_note: note, finalized_at: deps.now().toISOString(), error_text: job.error_text ?? `not finished after ${failures} tries: ${note}`.slice(0, 500) }).catch(() => undefined);
      return { jobId: job.id, did: [...did, "given up"], state: "finished", note };
    }
    await deps.updateJob(job.id, { progress_failures: failures, progress_note: note }).catch(() => undefined);
    return { jobId: job.id, did, state: "retry", note };
  }
}

/**
 * An image job. The image request is one server call that files the pictures itself and writes them on the job; the
 * page that asked then checks them and puts them on the shot. When that page is gone, the server finishes the job:
 * the pictures go on the shot unselected and the job says they have not been checked — the check runs when the
 * storyboard is next opened. A picture is never selected for a shot without the check.
 */
async function advanceStill(
  job: ProgressJob,
  deps: ProgressDeps,
  did: string[],
  set: (patch: Partial<ProgressJob>) => Promise<void>,
  finish: (note?: string) => Promise<StepReport>,
  age: number,
): Promise<StepReport> {
  const recorded = (job.response_payload_json ?? {}) as { stills?: { path?: string; assetId?: string }[]; actualCostUsd?: number; recordedAt?: string };
  const stills = (recorded.stills ?? []).filter((s): s is { path: string; assetId: string } => typeof s?.path === "string" && typeof s?.assetId === "string");
  if (stills.length === 0) {
    if (age < UNREPORTED_AFTER_MS) return { jobId: job.id, did, state: "waiting", note: "the image request is still running" };
    await set({ status: "failed", error_text: "the image request did not finish — no picture was recorded" });
    did.push("failed: no picture recorded");
    return await finish();
  }
  const since = deps.now().getTime() - Date.parse(recorded.recordedAt ?? job.created_at);
  if (since < STILL_GRACE_MS) return { jobId: job.id, did, state: "waiting", note: "the page that asked for the image is finishing it" };

  const shotId = shotIdOf(job);
  const settings = settingsOf(job);
  if (shotId && (await deps.shotExists(job.project_id, shotId))) {
    for (const s of stills) {
      const ops = assignPlan({ assignments: await deps.assignmentsOf(shotId), shotId, assetId: s.assetId, role: "generated_image", select: false });
      await deps.applyAssignments(job, ops);
    }
    did.push("pictures on the shot, unselected");
  }
  // pictures drawn for a continuity entity are kept with it (the director still approves one by eye)
  const entityId = payloadOf(job).entityId;
  if (typeof entityId === "string" && entityId && deps.addEntityPictures) {
    await deps.addEntityPictures(job, entityId, stills.map((s) => s.assetId));
    did.push("pictures kept with their entity");
  }
  await set({
    status: "succeeded",
    result_asset_id: stills[0].assetId,
    request_payload_json: {
      ...payloadOf(job),
      settings: { ...settings, stillPath: null, stillCandidates: stills.map((s) => s.path), stillCostUsd: recorded.actualCostUsd ?? null, panelCheck: "pending", attachedBy: "server" },
    },
  });
  return await finish("the pictures were not checked for stacked panels — the check runs when the storyboard is opened");
}

/** The route a moving-plate job records (src/lib/composite/plateMotion.ts PLATE_MOTION_ROUTE). */
export const PLATE_MOTION_ROUTE = "plate_motion";
/** What filing a moving plate needs of its job: the still it animates and the scene that still is the place of. */
export type PlateMotionFrom = { stillAssetId: string; stillPath: string | null; sceneTitle: string | null; shotLabel: string | null; model: string | null; seconds: number | null; prompt: string | null; version: string | null; event: string | null };

/** A moving-plate job (the plate still animated into a clip of the place). Null for any other job or a record that names no still. */
export function plateMotionFrom(job: ProgressJob): PlateMotionFrom | null {
  const s = settingsOf(job);
  if (s.route !== PLATE_MOTION_ROUTE) return null;
  const p = s.plate as Record<string, unknown> | undefined;
  if (!p || typeof p.still_asset_id !== "string" || !p.still_asset_id) return null;
  // the settings are the browser's own words: strings are bounded before they are copied onto the asset's record,
  // and a length is a length (a clip is seconds long, not negative, not a day)
  const str = (v: unknown, max = 400) => (typeof v === "string" && v ? v.slice(0, max) : null);
  return {
    stillAssetId: p.still_asset_id.slice(0, 64),
    stillPath: str(p.still_path, 1024),
    sceneTitle: str(p.scene_title),
    shotLabel: str(p.shot_label),
    model: str(s.model, 120),
    seconds: typeof s.seconds === "number" && s.seconds > 0 && s.seconds <= 600 ? s.seconds : null,
    prompt: str(s.prompt, 4000),
    version: str(s.version, 120),
    event: str(s.event, 400),
  };
}

/**
 * A finished moving plate is a plate of its scene: its asset carries the lane the storyboard reads plates by
 * (world_plate_video), the scene it is the place of, and the still it was made from. It gets no footage role, no
 * sync and no shot: a composite (src/lib/composite/plan.ts) takes it by the still's id. Idempotent.
 */
export async function filePlateVideo(job: ProgressJob, plate: PlateMotionFrom, deps: ProgressDeps): Promise<void> {
  const assetId = job.result_asset_id!;
  const meta = await deps.assetMeta(assetId);
  if (!meta) throw new Error("could not read the moving plate's record");
  const next: Record<string, unknown> = {
    ...meta,
    lane: "world_plate_video",
    usable: true,
    scene_title: plate.sceneTitle,
    shot_label: plate.shotLabel,
    plate_motion: {
      version: plate.version,
      still_asset_id: plate.stillAssetId,
      still_path: plate.stillPath,
      model: plate.model,
      seconds: plate.seconds,
      prompt: plate.prompt,
      event: plate.event,
      provider_job_id: job.id,
    },
  };
  if (!(Number(next.duration_seconds) > 0) && plate.seconds) next.duration_seconds = plate.seconds;
  await deps.updateAsset(assetId, { metadata_json: next });
}

/**
 * A finished restaging becomes a take of its own: marked as performance footage cut from its source, with a sync
 * whose offset is the song time of its first frame. Idempotent. (The server's copy of what the app did in
 * src/lib/storyboard/restage.ts fileRestagedClip.)
 */
export async function fileRestagedClip(job: ProgressJob, restaged: NonNullable<ReturnType<typeof restagedFrom>>, deps: ProgressDeps): Promise<void> {
  const assetId = job.result_asset_id!;
  const meta = await deps.assetMeta(assetId);
  if (!meta) throw new Error("could not read the restaged clip");
  // how it was made, so the board can name it: a montage (settings.variant from montage.ts) or a plain restaging
  const variant = settingsOf(job).variant as { version?: unknown } | null | undefined;
  // a lip-synced clip is still what it was made from on the board (a montage stays a montage), with what was done
  const lipsync = settingsOf(job).lipsync as { sourceMethod?: unknown } | null | undefined;
  const recipeF = settingsOf(job).method_id === "recipe-f-silent-broll";
  const method = recipeF
    ? "silent_broll"
    : lipsync && typeof lipsync === "object"
    ? (lipsync.sourceMethod === "montage" ? "montage" : "restaged")
    : typeof variant?.version === "string" && variant.version.startsWith("montage") ? "montage" : "restaged";
  const next: Record<string, unknown> = {
    ...meta,
    derived_from: { asset_id: restaged.sourceAssetId, source_window: restaged.sourceWindow, song_start: restaged.songStart, method, ...(lipsync && typeof lipsync === "object" ? { lipsync } : {}) },
    ...(recipeF
      ? {
          method_id: "recipe-f-silent-broll",
          silent_window: { silent: true, duration_seconds: restaged.seconds, outfit: null },
        }
      : {}),
  };
  // Seedance's "4 s" file is 97 frames. Store that length; a whole-second placeholder is the request, not the file.
  const filedSeconds =
    settingsOf(job).route === "seedance_ref" && restaged.seconds ? seedanceFileSeconds(restaged.seconds) : restaged.seconds;
  const stored = Number(next.duration_seconds);
  if (!(stored > 0) && filedSeconds) next.duration_seconds = filedSeconds;
  else if (settingsOf(job).route === "seedance_ref" && filedSeconds && stored === restaged.seconds && filedSeconds !== stored)
    next.duration_seconds = filedSeconds;
  await deps.updateAsset(assetId, { footage_role: recipeF ? "broll" : "performance", metadata_json: next });
  // Recipe F is not a performance take. It stays off that pool until someone selects it.
  if (recipeF) return;
  if (await deps.syncOf(job.project_id, assetId)) return;
  const source = await deps.syncOf(job.project_id, restaged.sourceAssetId);
  const usable = source && (source.status === "confirmed" || source.status === "manual") ? source : null;
  await deps.insertSync({
    user_id: job.user_id,
    project_id: job.project_id,
    song_asset_id: usable?.song_asset_id ?? null,
    performance_asset_id: assetId,
    offset_seconds: restaged.songStart,
    drift_ppm: usable?.drift_ppm ?? 0,
    method: DERIVED_SYNC_METHOD,
    status: "confirmed",
    notes: lipsync && typeof lipsync === "object"
      ? "lip-synced to the song's vocals: every frame kept, so its first frame sits where its source's does on the song"
      : "restaged from the take: its first frame sits where the cut began on the song",
  });
}

/**
 * A finished dress becomes a take of its own: performance footage made from its parent take, conformed to the cut it
 * was made from (the server's saveClip did that before storing it, and wrote the measurements on the asset), with a
 * sync whose offset is the song time of the cut's first frame — so it maps onto the song exactly like the parent over
 * that window. Idempotent. A clip that was not conformed is never filed as in sync.
 */
export async function fileDressedClip(job: ProgressJob, dressed: DressedFrom, deps: ProgressDeps): Promise<void> {
  const assetId = job.result_asset_id!;
  const meta = await deps.assetMeta(assetId);
  if (!meta) throw new Error("could not read the dressed clip");
  // the invariant: nothing is placed on the song that was not conformed to the cut it came from
  if (typeof meta.conform_error === "string" && meta.conform_error) {
    throw new DressRefused(`the dressed clip is saved raw in the project's library and not placed on the song: ${meta.conform_error}`);
  }
  const conformed = Number(meta.conformed_duration);
  if (!(conformed > 0) || Math.abs(conformed - dressed.sourceSeconds) > CONFORM_TOLERANCE) {
    throw new Error(`the dressed clip was saved without being conformed to its ${dressed.sourceSeconds.toFixed(3)} s source — it is not filed in sync`);
  }
  const ratio = Number(meta.retime_ratio);
  if (!retimeRatioPlausible(ratio)) {
    throw new DressRefused(`the dressed clip needed a retime of ${Number.isFinite(ratio) ? ratio.toFixed(3) : "unknown"} (expected about 1.08): the provider may have trimmed or dropped frames — it is saved, not placed on the song`);
  }
  const next: Record<string, unknown> = {
    ...meta,
    duration_seconds: conformed,
    derived_from: {
      asset_id: dressed.sourceAssetId,
      source_window: dressed.window,
      song_start: dressed.songStart,
      // a montage whose pieces were swapped (dress-clip) is still the montage on the board
      method: dressed.record.sourceMethod === "montage" ? "montage" : "dressed",
      job_id: job.id,
      retime_ratio: ratio,
      dress: dressed.record,
    },
  };
  await deps.updateAsset(assetId, { footage_role: "performance", metadata_json: next });
  if (await deps.syncOf(job.project_id, assetId)) return;
  const source = await deps.syncOf(job.project_id, dressed.sourceAssetId);
  const usable = source && (source.status === "confirmed" || source.status === "manual") ? source : null;
  await deps.insertSync({
    user_id: job.user_id,
    project_id: job.project_id,
    song_asset_id: usable?.song_asset_id ?? null,
    performance_asset_id: assetId,
    offset_seconds: dressed.songStart,
    drift_ppm: usable?.drift_ppm ?? 0,
    method: DERIVED_SYNC_METHOD,
    status: "confirmed",
    notes: "dressed from the take: its first frame sits where the cut (with handles) began on the song",
  });
}

/**
 * Move every job handed over, one after another, until the time allowed runs out. A job that throws never stops the
 * others. A job that kills the function does, so a row suspected of that is tried last.
 */
export async function advanceJobs(jobs: readonly ProgressJob[], deps: ProgressDeps, opts: { budgetMs?: number; release?: (job: ProgressJob) => Promise<void> } = {}): Promise<StepReport[]> {
  const started = deps.now().getTime();
  const reports: StepReport[] = [];
  // A row whose last download never returned may kill this function again. It goes last, so the jobs claimed with
  // it are moved and handed back before it is tried; otherwise they would sit out the claim's lease behind it.
  const ordered = [...jobs.filter((j) => !downloadNeverReturned(j)), ...jobs.filter((j) => downloadNeverReturned(j))];
  for (const job of ordered) {
    if (opts.budgetMs && deps.now().getTime() - started > opts.budgetMs) {
      await opts.release?.(job).catch(() => undefined);
      continue;
    }
    const report = await advanceJob(job, deps);
    reports.push(report);
    // a job that is not finished is handed back at once, so the next tick can take it
    if (report.state !== "finished") await opts.release?.(job).catch(() => undefined);
  }
  return reports;
}
