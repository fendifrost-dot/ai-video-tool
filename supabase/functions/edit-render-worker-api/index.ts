// AVT edge function — edit-render-worker-api
//
// The narrow door for the durable edit-render worker (workers/edit-render). The worker host holds only a
// worker secret, never the service-role key. Actions:
//   claim    → `kinds` (default ["edit"]) says which job kinds this worker can run. `workerId` is the id the
//              worker sends (AVT_WORKER_ID). A job with target_worker_id is handed only to the claim whose
//              workerId matches; a claim that sends no id never takes a targeted job. Untargeted jobs as before.
//              For the edit queue alone the claim is exactly as before. A PUT-BACK job (job_kind "putback": scripts/edit/body_only_swap.py run
//              unchanged by the worker, _shared/putback.ts) is handed only when (1) its settings are a known preset
//              and nothing else, (2) its user is the owner of the worker that asks, and (3) its two input assets
//              belong to that same user and project; the two files are signed here. Anything else fails the row.
//              The edit queue:
//   claim    → claims the oldest queued edit_renders row (SKIP LOCKED, reaps stale rows first), re-signs every
//              plan input from its bucket/path (the URLs stored in the plan may have expired), and hands back a
//              signed upload URL for project-exports/{user_id}/{project_id}/renders/{render_id}.mp4
//   complete → checks the uploaded MP4 exists, files it as a project asset, marks the row complete. A put-back is
//              filed only with its proof record, checked again here: max |out-original| on face/hair/skin must be 0.
//              It is filed unselected and unapproved: only the director's words approve a result.
//   progress → appends one line to the job log, stores progress, and refreshes heartbeat_at.
//              The reaper uses that heartbeat, not the original claim time. A Blender worker sends
//              claim, a heartbeat about every 30 seconds, and done.
//   fail     → marks the row failed with a reason
// A FRONT-VIEW RELIEF build (named a "3D subject" until 10 Dec 2026; not a full 3D model; method "subject-3d-build",
// SQL queue_subject_3d_build, _shared/subject3d.ts): the claim signs
// the front take and the other views named on the row, each with its place on the song (performance_syncs), plus an
// upload URL for the report sheet; `complete` takes { subject } (the profile, range-checked), files the sheet as a
// project asset and fills in the subjects_3d row. A failed build marks that row failed too.
// A BUILT SET (method "set-build", SQL queue_set_build, _shared/builtSet.ts): a set modelled as real geometry from
// the plan on its built_sets row. The claim reads the plan from that row, checks it again (_shared/setPlan.ts) and
// hands it over with upload URLs for the scene file, the report, one still per named view and one clip per orbit;
// `complete` takes { set } (the report's counts, checked against the plan), files the stills and clips as project
// assets and writes blend_path, the report and complete or incomplete on the row. Incomplete means a rendered frame
// shows void (a pixel where the camera saw no object and no sky) or was taken from inside an object. A failed build
// marks that row failed too. A plan's pbr materials name TEXTURE FILES by their path in the project-references
// bucket: the claim signs a read link for each, and only for a path inside the job's own user's folder for the
// job's own project (<user id>/<project id>/...), at most 64 a plan; any other path, or a file that is not there,
// stops the job and is named. A set whose plan names textures is filed only when the report says each was drawn
// from its files.
// A CRANE job (method "meditate-crane", _shared/craneSong.ts) is also handed the project's song, signed for this one
// claim, with its shot's start on the song, and a second upload URL. The worker lays the song under a copy of the same
// pictures. The silent file stays the job's output. `complete` files the copy as a second asset when the worker sends
// { songCopy }. A song copy that cannot be handed over, made or filed never fails the job: the log says why.
// A MASK-IN (method "mask-in", SQL queue_mask_in, _shared/maskInJob.ts): his real take, on its one flat card, laid
// over a plate through a saved shot guide's camera. The claim reads the mask-in's own row (the guide, the spec
// revision, the plate, the options), the guide's spec from the guide's own row, and signs the card's take, its
// matte and the plate, each read as the job's own user's in the job's own project, plus one upload URL per file.
// `complete` takes { maskIn } (the report, held to the guide's spec and the row's options, with the proof: on the
// deep core of his matte the written pre-grain frames differ from the card pass's frames by 0), writes to the
// mask_ins row first (a row that is gone stops it with nothing filed), files the clip and five stills on the
// guide's shot as reference, and fills in the mask_ins row. A failed job marks that row failed too.
// A TAKE MATTE (method "take-matte", SQL queue_take_matte, _shared/takeMatte.ts): the claim reads the take's row again,
// signs its file and one upload URL each for the matte and its three stills; `complete` takes { matte } (the worker's
// record, held to the row: the take, its sha256, the options, and the matte's frames equal to the take's), reads each
// file back from Storage for its size, and files the matte as a new video asset (source_take_asset_id = the take,
// unselected and unapproved) and the three stills as reference pictures.
// A CLIP RETIME (method "clip-retime", SQL queue_clip_retime, _shared/clipRetime.ts): the claim reads the source's row
// again, signs its file and one upload URL each for the slowed clip and its three stills; `complete` takes { retime }
// (held to the row: the source, its sha256, the options, the expected count of frames), reads each file back from
// Storage for its size, and files the slowed clip as a new video asset (unselected and unapproved) with three stills.
// No provider is ever called; cost stays 0. Auth: x-worker-secret (SHA-256 matched against edit_render_workers).
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {
  EDIT_MEDIA_BUCKETS,
  SIGN_TTL_SECONDS,
  alignSigned,
  bucketOfStoredAsset,
  signAssets,
} from "../_shared/editMedia.ts";
import { acceptNativeReport, isNativeKind, locateNativeInput, nativeOutputPath, planNativeJob } from "../_shared/nativeJobs.ts";
import { acceptPutbackRecord, claimKinds, isWholeFrameDress, planPutback, putbackInputItems, putbackNote, putbackOutputPath, swapBinding } from "../_shared/putback.ts";
import { sameWorkerStillOwns } from "../_shared/renderClaim.ts";
import { claimWorkerIdOf, workerMayClaim } from "../_shared/blenderTarget.ts";
import { acceptSyncMeasurement, isTakeSync, storeSync, syncInputOf, takeSyncAssets, type SyncInput } from "../_shared/takeSync.ts";
import {
  TAKE_MATTE_CAN,
  TAKE_MATTE_VIDEO_TYPES,
  acceptTakeMatte,
  isTakeMatte,
  matteMetadata,
  stillFrames,
  takeMatteJob,
  takeMatteNote,
  takeMattePaths,
  takeMatteSeconds,
  takeMatteSummary,
  takeRowSha256,
} from "../_shared/takeMatte.ts";
import {
  CLIP_RETIME_CAN,
  CLIP_RETIME_VIDEO_TYPES,
  acceptClipRetime,
  clipRetimeJob,
  clipRetimeNote,
  clipRetimePaths,
  clipRetimeSeconds,
  clipRetimeSummary,
  isClipRetime,
  retimeMetadata,
  retimeStillFrames,
  sourceRowSha256,
} from "../_shared/clipRetime.ts";
import {
  HEADLESS_RENDER_CAN,
  acceptHeadlessRender,
  headlessInputOf,
  headlessRenderJob,
  headlessRenderPaths,
  isHeadlessRender,
} from "../_shared/headlessRender.ts";
import { jobAsksCamera, jobAsksFinish } from "../_shared/crane/move.ts";
import { fileSongCopy, isCraneJob, songForClaim } from "../_shared/craneSong.ts";
import {
  SHOT_GUIDE_CAN,
  SHOT_GUIDE_LEAVE_OUT_CAN,
  SHOT_GUIDE_METHOD,
  SHOT_GUIDE_PROPS_CAN,
  type GuideTakeFile,
  guideTakeAssetIds,
  guideTakeInputs,
  acceptShotGuide,
  guideAlreadyFiled,
  guideCarriesLeaveOut,
  guideCarriesProps,
  guideLeavesOut,
  guideMatchesJob,
  isShotGuide,
  setForGuide,
  shotGuideJob,
  shotGuideNote,
  shotGuidePaths,
  shotGuideSummary,
} from "../_shared/shotGuideJob.ts";
import { GUIDE_FPS } from "../_shared/shotGuide.ts";
import {
  MASK_IN_CAN,
  MASK_IN_METHOD,
  acceptMaskIn,
  maskInNeedsSet,
  maskInOccluderFile,
  maskInRelightFiles,
  maskInSceneSet,
  guideForMaskIn,
  isMaskIn,
  maskInAlreadyFiled,
  maskInFiles,
  maskInJob,
  maskInMatchesJob,
  maskInNote,
  maskInPaths,
  maskInSummary,
  takeDerivedOf,
} from "../_shared/maskInJob.ts";
import {
  SUBJECT_3D_METHOD,
  SUBJECT_3D_TAKE_TYPES,
  acceptSubject3d,
  isSubject3dBuild,
  latestSyncs,
  shotSubject3dId,
  storedProfile,
  subject3dAssets,
  subject3dSummary,
  subjectMatchesJob,
  subjectSheetPath,
  totalBytesOf,
  type Subject3dInput,
} from "../_shared/subject3d.ts";
import {
  ORBIT_FPS,
  SET_BUILD_CAN,
  SET_BUILD_METHOD,
  SET_IMAGES_CAN,
  SET_TEXTURES_CAN,
  TEXTURE_BUCKET,
  TEXTURE_MAX_BYTES,
  acceptSetBuild,
  isSetBuild,
  setAlreadyFiled,
  setBuildJob,
  setBuildPaths,
  setBuildSummary,
  setImageAssets,
  setMatchesJob,
  setTextureFiles,
  textureBudget,
} from "../_shared/builtSet.ts";
import { imageAssetIds } from "../_shared/setPlan.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OUTPUT_BUCKET = "project-exports";

function blenderShotId(row: { settings?: { shot_id?: unknown } | null }): string | null {
  const id = row.settings?.shot_id;
  return typeof id === "string" && UUID.test(id) ? id : null;
}

/** A clip length. Null and 0 are not a duration: Number(null) is 0, and that used to be stored. */
function clipDuration(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "string" && raw.trim() === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

type Item = { assetId: string; bucket: string; path: string };

serve(async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });
  const secret = req.headers.get("x-worker-secret") ?? "";
  if (secret.length < 32) return json(401, { ok: false, error: "missing_worker_secret" });
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !serviceKey) return json(500, { ok: false, error: "server_misconfigured" });
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });

  const hash = await sha256Hex(secret);
  const { data: worker } = await db
    .from("edit_render_workers")
    .select("id,label,revoked_at")
    .eq("secret_hash", hash)
    .maybeSingle();
  if (!worker || worker.revoked_at) return json(401, { ok: false, error: "bad_worker_secret" });
  await db
    .from("edit_render_workers")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", worker.id);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json(400, { ok: false, error: "invalid_json" });
  }
  // the worker row's own id is in the name a claimed job carries: two workers with one label are not one worker
  const workerId = `${worker.label}:${worker.id}:${String(body.workerId ?? "").slice(0, 80)}`;
  // the id the worker itself sent (AVT_WORKER_ID). Empty when an older worker sent none: that claim never takes a targeted job
  const claimId = claimWorkerIdOf(body.workerId);

  const failRow = async (id: string, why: string) => {
    await db.from("edit_renders").update({ status: "failed", error: why.slice(0, 2000), finished_at: new Date().toISOString() }).eq("id", id);
  };

  // A front-view relief build has a second row, the subject itself. When its job fails, the subject says so too, or it
  // would read "building" for ever. Only the subject that names this job back is touched (a job row can be written
  // by a client; a subject row cannot), and a finished subject is never set back.
  const failSubject = async (jobRow: { id: string; user_id?: unknown; settings?: unknown }, why: string) => {
    const named = subject3dAssets(jobRow.settings);
    if (!named.ok || typeof jobRow.user_id !== "string") return;
    await db
      .from("subjects_3d")
      .update({ status: "failed", error: why.slice(0, 2000), updated_at: new Date().toISOString() })
      .eq("id", named.subjectId)
      .eq("user_id", jobRow.user_id)
      .eq("build_render_id", jobRow.id)
      .neq("status", "ready");
  };

  // A set build has a second row too, the set. When its job fails the set says so, or it would read "building"
  // for ever. Only the set that names this job back is touched, and only while it is waiting or building: a set
  // that is already built, or whose plan was saved again, is left as it is.
  const failSet = async (jobRow: { id: string; user_id?: unknown; settings?: unknown }, why: string) => {
    const named = setBuildJob(jobRow.settings);
    if (!named.ok || typeof jobRow.user_id !== "string") return;
    await db
      .from("built_sets")
      .update({ status: "failed", error: why.slice(0, 2000), updated_at: new Date().toISOString() })
      .eq("id", named.setId)
      .eq("user_id", jobRow.user_id)
      .eq("last_job_id", jobRow.id)
      .in("status", ["queued", "building"]);
  };

  // A shot guide has a second row too, the guide. The same rule: only the guide that names this job back, and
  // only while it is waiting or rendering.
  const failGuide = async (jobRow: { id: string; user_id?: unknown; settings?: unknown }, why: string) => {
    const named = shotGuideJob(jobRow.settings);
    if (!named.ok || typeof jobRow.user_id !== "string") return;
    await db
      .from("shot_guides")
      .update({ status: "failed", error: why.slice(0, 2000), updated_at: new Date().toISOString() })
      .eq("id", named.guideId)
      .eq("user_id", jobRow.user_id)
      .eq("last_job_id", jobRow.id)
      .in("status", ["queued", "rendering"]);
  };

  // A mask-in has a second row too, the mask-in. The same rule: only the row that names this job back, and only
  // while it is waiting or rendering.
  const failMaskIn = async (jobRow: { id: string; user_id?: unknown; settings?: unknown }, why: string) => {
    const named = maskInJob(jobRow.settings);
    if (!named.ok || typeof jobRow.user_id !== "string") return;
    await db
      .from("mask_ins")
      .update({ status: "failed", error: why.slice(0, 2000), updated_at: new Date().toISOString() })
      .eq("id", named.maskInId)
      .eq("user_id", jobRow.user_id)
      .eq("job_id", jobRow.id)
      .in("status", ["queued", "rendering"]);
  };

  // WHOSE jobs this worker runs. A job is work done on the worker's own machine — an edit job's plan can carry a
  // command line — so a worker runs only the jobs of the account it belongs to, never a visitor's (found 19 Nov
  // 2026: the claim handed any signed-in visitor's row to the always-on worker; RISK_REGISTER SEC-6). The owner is
  // the worker row's `owner_user_id` (a table no client can read or write; set by hand, SQL 20261120100000). Until
  // that column is there, EDIT_WORKER_OWNERS (a comma list of user ids, an edge secret) says it. With neither, the
  // worker is handed NOTHING: there is no "any real account" fallback (sign-up is open).
  const { data: ownerRow } = await db.from("edit_render_workers").select("owner_user_id").eq("id", worker.id).maybeSingle();
  const ownerId: string | null = typeof ownerRow?.owner_user_id === "string" && UUID.test(ownerRow.owner_user_id) ? ownerRow.owner_user_id : null;
  const allowed = (Deno.env.get("EDIT_WORKER_OWNERS") ?? "").split(",").map((v) => v.trim().toLowerCase()).filter((v) => UUID.test(v));
  const serves = (userId: unknown): boolean => {
    if (typeof userId !== "string" || !UUID.test(userId)) return false;
    if (ownerId) return userId.toLowerCase() === ownerId.toLowerCase();
    return allowed.includes(userId.toLowerCase());
  };
  const ownsProject = async (userId: string, projectId: string): Promise<boolean> => {
    if (!UUID.test(projectId)) return false;
    const { data } = await db.from("video_projects").select("id").eq("id", projectId).eq("user_id", userId).maybeSingle();
    return !!data;
  };

  if (body.action === "claim") {
    let kinds = claimKinds(body.kinds);
    // a worker with no owner on record and no allow-list is handed nothing at all
    if (!ownerId && allowed.length === 0) return json(200, { ok: true, render: null, note: "this worker has no owner on record: it is handed nothing until one is set" });
    // a put-back is handed only to a worker with an owner on record
    if (!ownerId) kinds = kinds.filter((k) => k !== "putback");
    if (kinds.length === 0) return json(200, { ok: true, render: null, note: "this worker has no owner on record: it is handed no put-back" });
    // with an owner on record the claim itself takes only that user's rows (another user's row never leaves the
    // queue through this worker). Before SQL 20261120100000 that function is not there: the old claim is used and
    // the row is checked below.
    let claimed = ownerId ? await db.rpc("claim_edit_render_kinds", { p_worker: workerId, p_kinds: kinds, p_owner: ownerId, p_claim_id: claimId || null }) : null;
    if (claimed?.error && /p_claim_id|claim_edit_render_kinds/.test(claimed.error.message ?? "") && /p_claim_id|could not find|does not exist|schema cache/i.test(claimed.error.message ?? "")) {
      claimed = ownerId ? await db.rpc("claim_edit_render_kinds", { p_worker: workerId, p_kinds: kinds, p_owner: ownerId }) : null;
    }
    if (!claimed || (claimed.error && /claim_edit_render_kinds/.test(claimed.error.message ?? ""))) {
      if (kinds.includes("edit")) claimed = await db.rpc("claim_edit_render", { p_worker: workerId });
      else return json(200, { ok: true, render: null, note: "the by-kind claim is not installed" });
    }
    const { data: rows, error } = claimed;
    if (error) return json(500, { ok: false, error: "claim_failed", message: error.message });
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return json(200, { ok: true, render: null });
    // Defense if this function is live before the claim SQL is: put a targeted job back rather than fail it
    // on an older worker. A claim that sent no id never keeps a targeted job.
    const rowSettings = row.settings && typeof row.settings === "object" && !Array.isArray(row.settings) ? row.settings as Record<string, unknown> : null;
    if (!workerMayClaim(row.target_worker_id ?? rowSettings?.target_worker_id, claimId)) {
      await db.from("edit_renders").update({ status: "queued", worker_id: null, claimed_at: null, heartbeat_at: null, started_at: null, error: null }).eq("id", row.id);
      return json(200, { ok: true, render: null, note: "this job is pinned to another worker" });
    }
    if (!serves(row.user_id)) {
      await failRow(row.id, "this worker does not run jobs for this account");
      if (isSubject3dBuild(row)) await failSubject(row, "this worker does not run jobs for this account");
      if (isSetBuild(row)) await failSet(row, "this worker does not run jobs for this account");
      if (isShotGuide(row)) await failGuide(row, "this worker does not run jobs for this account");
      if (isMaskIn(row)) await failMaskIn(row, "this worker does not run jobs for this account");
      return json(200, { ok: true, render: null, skipped: row.id });
    }

    if (row.job_kind === "putback") {
      const jobProject = typeof row.project_id === "string" ? row.project_id : "";
      const planned = planPutback(row.settings, row.input_asset_ids);
      if (!planned.ok) {
        await failRow(row.id, planned.error);
        return json(200, { ok: true, render: null, skipped: row.id });
      }
      // checked again on the row that came back: its user owns this worker, and owns the project it names
      if (!ownerId || ownerId !== row.user_id || !(await ownsProject(row.user_id, jobProject))) {
        await failRow(row.id, "a put-back runs only on a worker of the job's own user, for a project of theirs");
        return json(200, { ok: true, render: null, skipped: row.id });
      }
      // a finished put-back set back to queued is not run again over the file an asset already points at
      if (row.output_asset_id) {
        await failRow(row.id, "this put-back already filed its clip; queue a new one to run it again");
        return json(200, { ok: true, render: null, skipped: row.id });
      }
      const { data: assets } = await db
        .from("project_assets")
        .select("id, user_id, project_id, asset_type, file_url, metadata_json")
        .in("id", [planned.value.originalAssetId, planned.value.swapAssetId])
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject);
      const items = putbackInputItems(planned.value, (assets ?? []) as Record<string, unknown>[], { userId: row.user_id, projectId: jobProject }, (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }), EDIT_MEDIA_BUCKETS);
      if (!items.ok) {
        await failRow(row.id, items.error);
        return json(200, { ok: true, render: null, skipped: row.id });
      }
      const signedInputs = await signAssets([items.value.original, items.value.swap], async (bucket, paths) => {
        const { data } = await db.storage.from(bucket).createSignedUrls(paths, SIGN_TTL_SECONDS);
        return alignSigned(paths, data ?? null);
      });
      const originalUrl = signedInputs[items.value.original.assetId];
      const swapUrl = signedInputs[items.value.swap.assetId];
      // one object per attempt, never overwritten: a retry does not replace bytes an earlier attempt uploaded
      const outPath = putbackOutputPath(row.user_id, jobProject, row.id, Number(row.attempts) || 1);
      const { data: up, error: upErr } = await db.storage.from(OUTPUT_BUCKET).createSignedUploadUrl(outPath, { upsert: false });
      if (!originalUrl || !swapUrl || upErr || !up) {
        // signing can fail for a passing reason: the job goes back to the queue — twice. A file that is gone would
        // otherwise come back for ever as the oldest row and block every put-back behind it
        if ((Number(row.attempts) || 1) < 3) {
          await db.from("edit_renders").update({ status: "queued", worker_id: null, claimed_at: null, error: "the put-back's files could not be signed; queued again" }).eq("id", row.id);
          return json(200, { ok: true, render: null, requeued: row.id });
        }
        await failRow(row.id, "the put-back's files could not be signed three times: one of the two files is missing from storage");
        return json(200, { ok: true, render: null, skipped: row.id });
      }
      return json(200, {
        ok: true,
        render: row,
        inputs: { original: { assetId: items.value.original.assetId, signedUrl: originalUrl }, swap: { assetId: items.value.swap.assetId, signedUrl: swapUrl } },
        upload: { path: outPath, signedUrl: up.signedUrl, token: up.token },
      });
    }

    // vfx, beat_cut, lens_look, qc, and cinetic. Inputs are this project's files, signed here.
    // A picture goes to a new object (upsert false). A report has no upload.
    if (isNativeKind(row.job_kind)) {
      const jobProject = typeof row.project_id === "string" ? row.project_id : "";
      const planned = planNativeJob(String(row.job_kind), (row.settings ?? {}) as Record<string, unknown>, Array.isArray(row.input_asset_ids) ? (row.input_asset_ids as string[]) : []);
      if (!planned.ok) {
        await failRow(row.id, planned.error);
        return json(200, { ok: true, render: null, skipped: row.id });
      }
      if (!(await ownsProject(row.user_id, jobProject))) {
        await failRow(row.id, "the job names a project that is not its user's");
        return json(200, { ok: true, render: null, skipped: row.id });
      }
      const ids = Array.isArray(row.input_asset_ids) ? (row.input_asset_ids as string[]) : [];
      const inputs: { role: string; assetId: string; signedUrl: string }[] = [];
      if (ids.length) {
        const { data: assets, error: assetsErr } = await db
          .from("project_assets")
          .select("id,user_id,project_id,asset_type,file_url,metadata_json,footage_role")
          .in("id", ids)
          .eq("user_id", row.user_id)
          .eq("project_id", jobProject);
        if (assetsErr) {
          await failRow(row.id, `the inputs could not be read (${assetsErr.message})`);
          return json(200, { ok: true, render: null, skipped: row.id });
        }
        const found = (assets ?? []) as Record<string, unknown>[];
        for (let index = 0; index < planned.value.roles.length; index++) {
          const role = planned.value.roles[index];
          const asset = found.find((item) => typeof item.id === "string" && item.id.toLowerCase() === String(ids[index]).toLowerCase());
          const located = locateNativeInput(role, asset, { userId: row.user_id, projectId: jobProject }, (item) => bucketOfStoredAsset(item as { asset_type: string | null; metadata_json: unknown }), EDIT_MEDIA_BUCKETS);
          if (!located.ok) {
            await failRow(row.id, located.error);
            return json(200, { ok: true, render: null, skipped: row.id });
          }
          const { data: signedOne } = await db.storage.from(located.value.bucket).createSignedUrl(located.value.path, SIGN_TTL_SECONDS);
          if (!signedOne?.signedUrl) {
            await failRow(row.id, `the ${role} file could not be signed`);
            return json(200, { ok: true, render: null, skipped: row.id });
          }
          inputs.push({ role, assetId: located.value.assetId, signedUrl: signedOne.signedUrl });
        }
      }
      let upload: { path: string; signedUrl: string; token: string } | null = null;
      if (planned.value.video) {
        const path = nativeOutputPath(row.user_id, jobProject, row.id, Number(row.attempts) || 1);
        const { data: up, error: upErr } = await db.storage.from(OUTPUT_BUCKET).createSignedUploadUrl(path, { upsert: false });
        if (upErr || !up) {
          await failRow(row.id, "the output could not be signed");
          return json(200, { ok: true, render: null, skipped: row.id });
        }
        upload = { path, signedUrl: up.signedUrl, token: up.token };
      }
      return json(200, { ok: true, render: row, inputs, upload });
    }

    // A take sync (SQL queue_take_sync) names two assets and nothing else. The two files are read again from
    // their rows here, must be this account's in this project's folder, and are signed for this one claim.
    // There is no upload: the result is a measurement, written by `complete` below.
    if (isTakeSync(row)) {
      const jobProject = (row.project_id as string) || "";
      const stop = async (why: string) => {
        await failRow(row.id, why);
        return json(200, { ok: true, render: null, skipped: row.id });
      };
      if (!(await ownsProject(row.user_id, jobProject))) return await stop("the job names a project that is not its user's");
      const named = takeSyncAssets(row.settings);
      if (!named.ok) return await stop(named.error);
      const { data: assets, error: assetsErr } = await db
        .from("project_assets")
        .select("id,user_id,project_id,asset_type,file_url,sha256,size_bytes,metadata_json")
        .in("id", [named.takeAssetId, named.songAssetId])
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject);
      // a read that failed is not "the asset was not found"
      if (assetsErr) return await stop(`the take and the song could not be read (${assetsErr.message}). Queue it again.`);
      const rowOf = (id: string) => ((assets ?? []) as Record<string, unknown>[]).find((a) => typeof a.id === "string" && a.id.toLowerCase() === id.toLowerCase()) ?? null;
      const inputs: (SyncInput & { signedUrl: string })[] = [];
      for (const [role, id] of [["take", named.takeAssetId], ["song", named.songAssetId]] as const) {
        const located = syncInputOf(role, rowOf(id), { userId: row.user_id, projectId: jobProject }, (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }), EDIT_MEDIA_BUCKETS);
        if (!located.ok) return await stop(located.error);
        const { data: signedOne } = await db.storage.from(located.input.bucket).createSignedUrl(located.input.path, SIGN_TTL_SECONDS);
        if (!signedOne?.signedUrl) return await stop(`the ${role} file could not be signed: it may not be in Storage`);
        inputs.push({ ...located.input, signedUrl: signedOne.signedUrl });
      }
      return json(200, { ok: true, render: row, inputs, upload: null });
    }

    // A take matte (SQL queue_take_matte) names one take and the matte's options, and nothing else. The take is read
    // again from its row here, must be this account's video in this project's folder, and is signed for this one
    // claim. The uploads are one folder of this job's own: the matte and three stills.
    if (isTakeMatte(row)) {
      const jobProject = (row.project_id as string) || "";
      const stop = async (why: string) => {
        await failRow(row.id, why);
        return json(200, { ok: true, render: null, skipped: row.id });
      };
      if (!(Array.isArray(body.can) && body.can.includes(TAKE_MATTE_CAN))) {
        return await stop("This job makes a take's matte and the Studio worker is older than that. Update the worker on the Studio (pull and restart), then queue the matte again.");
      }
      if (!(await ownsProject(row.user_id, jobProject))) return await stop("the job names a project that is not its user's");
      const named = takeMatteJob(row.settings);
      if (!named.ok) return await stop(named.error);
      const { data: takeRow, error: takeErr } = await db
        .from("project_assets")
        .select("id,user_id,project_id,asset_type,file_url,sha256,size_bytes,metadata_json")
        .eq("id", named.takeAssetId)
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject)
        .maybeSingle();
      // a read that failed is not "the take was not found"
      if (takeErr) return await stop(`the take could not be read (${takeErr.message}). Queue the matte again.`);
      if (takeRow && !(TAKE_MATTE_VIDEO_TYPES as readonly string[]).includes(String(takeRow.asset_type))) return await stop(`the take has to be a video asset, not ${String(takeRow.asset_type)}`);
      const located = syncInputOf("take", takeRow as Record<string, unknown> | null, { userId: row.user_id, projectId: jobProject }, (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }), EDIT_MEDIA_BUCKETS);
      if (!located.ok) return await stop(located.error);
      const { data: signedOne } = await db.storage.from(located.input.bucket).createSignedUrl(located.input.path, SIGN_TTL_SECONDS);
      if (!signedOne?.signedUrl) return await stop("the take file could not be signed: it may not be in Storage");
      const paths = takeMattePaths(row.user_id, jobProject, row.id);
      const sign = async (path: string) => {
        const { data, error } = await db.storage.from(OUTPUT_BUCKET).createSignedUploadUrl(path, { upsert: true });
        return !error && data ? { path, signedUrl: data.signedUrl, token: data.token } : null;
      };
      const matteUp = await sign(paths.matte);
      if (!matteUp) return await stop("the matte's upload could not be signed. Queue the matte again.");
      const stillUps = [];
      for (const still of paths.stills) {
        const up = await sign(still.path);
        if (!up) return await stop(`the upload for the ${still.label} still could not be signed. Queue the matte again.`);
        stillUps.push({ label: still.label, ...up });
      }
      return json(200, {
        ok: true,
        render: row,
        upload: null,
        inputs: [{ ...located.input, signedUrl: signedOne.signedUrl }],
        options: named.options,
        uploads: { matte: matteUp, stills: stillUps },
      });
    }

    // A clip retime (SQL queue_clip_retime) names one source clip and the retime's options, and nothing else. The
    // source is read again from its row here, must be this account's video in this project's folder, and is signed
    // for this one claim. The uploads are one folder of this job's own: the slowed clip and three stills.
    if (isClipRetime(row)) {
      const jobProject = (row.project_id as string) || "";
      const stop = async (why: string) => {
        await failRow(row.id, why);
        return json(200, { ok: true, render: null, skipped: row.id });
      };
      if (!(Array.isArray(body.can) && body.can.includes(CLIP_RETIME_CAN))) {
        return await stop("This job slows a clip down and the Studio worker is older than that. Update the worker on the Studio (pull and restart), then queue the retime again.");
      }
      if (!(await ownsProject(row.user_id, jobProject))) return await stop("the job names a project that is not its user's");
      const named = clipRetimeJob(row.settings);
      if (!named.ok) return await stop(named.error);
      const { data: srcRow, error: srcErr } = await db
        .from("project_assets")
        .select("id,user_id,project_id,asset_type,file_url,sha256,size_bytes,metadata_json")
        .eq("id", named.sourceAssetId)
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject)
        .maybeSingle();
      if (srcErr) return await stop(`the source clip could not be read (${srcErr.message}). Queue the retime again.`);
      if (srcRow && !(CLIP_RETIME_VIDEO_TYPES as readonly string[]).includes(String(srcRow.asset_type))) return await stop(`the source has to be a video asset, not ${String(srcRow.asset_type)}`);
      const located = syncInputOf("take", srcRow as Record<string, unknown> | null, { userId: row.user_id, projectId: jobProject }, (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }), EDIT_MEDIA_BUCKETS);
      if (!located.ok) return await stop(located.error.replace(/\bthe take\b/g, "the source clip"));
      const { data: signedOne } = await db.storage.from(located.input.bucket).createSignedUrl(located.input.path, SIGN_TTL_SECONDS);
      if (!signedOne?.signedUrl) return await stop("the source file could not be signed: it may not be in Storage");
      const paths = clipRetimePaths(row.user_id, jobProject, row.id);
      const sign = async (path: string) => {
        const { data, error } = await db.storage.from(OUTPUT_BUCKET).createSignedUploadUrl(path, { upsert: true });
        return !error && data ? { path, signedUrl: data.signedUrl, token: data.token } : null;
      };
      const clipUp = await sign(paths.clip);
      if (!clipUp) return await stop("the slowed clip's upload could not be signed. Queue the retime again.");
      const stillUps = [];
      for (const still of paths.stills) {
        const up = await sign(still.path);
        if (!up) return await stop(`the upload for the ${still.label} still could not be signed. Queue the retime again.`);
        stillUps.push({ label: still.label, ...up });
      }
      return json(200, {
        ok: true,
        render: row,
        upload: null,
        inputs: [{ ...located.input, role: "source", signedUrl: signedOne.signedUrl }],
        options: named.options,
        uploads: { clip: clipUp, stills: stillUps },
      });
    }

    // A headless render (SQL queue_headless_render) names uploaded files and a structured Blender request.
    // Each file is read again from its row, must sit in this project's folder, and is signed for this claim.
    if (isHeadlessRender(row)) {
      const jobProject = (row.project_id as string) || "";
      const stop = async (why: string) => {
        await failRow(row.id, why);
        return json(200, { ok: true, render: null, skipped: row.id });
      };
      if (!(Array.isArray(body.can) && body.can.includes(HEADLESS_RENDER_CAN))) {
        return await stop("This job is a headless Blender render and the worker is older than that. Pull and restart gcp-l4-blender, then queue the render again.");
      }
      if (!(await ownsProject(row.user_id, jobProject))) return await stop("the job names a project that is not its user's");
      const named = headlessRenderJob(row.settings);
      if (!named.ok) return await stop(named.error);
      const ids = named.job.files.map((file) => file.asset_id);
      const { data: assets, error: assetsErr } = await db
        .from("project_assets")
        .select("id,user_id,project_id,asset_type,file_url,sha256,size_bytes,metadata_json")
        .in("id", ids)
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject);
      if (assetsErr) return await stop(`the files could not be read (${assetsErr.message}). Queue the render again.`);
      const rowOf = (id: string) => ((assets ?? []) as Record<string, unknown>[]).find((a) => typeof a.id === "string" && a.id.toLowerCase() === id.toLowerCase()) ?? null;
      const inputs = [];
      for (const file of named.job.files) {
        const located = headlessInputOf(file, rowOf(file.asset_id), { userId: row.user_id, projectId: jobProject }, (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }), EDIT_MEDIA_BUCKETS);
        if (!located.ok) return await stop(located.error);
        const { data: signedOne } = await db.storage.from(located.input.bucket).createSignedUrl(located.input.path, SIGN_TTL_SECONDS);
        if (!signedOne?.signedUrl) return await stop(`the file ${file.name} could not be signed: it may not be in Storage`);
        inputs.push({ ...located.input, signedUrl: signedOne.signedUrl });
      }
      const paths = headlessRenderPaths(row.user_id, jobProject, row.id);
      const sign = async (path: string) => {
        const { data, error } = await db.storage.from(OUTPUT_BUCKET).createSignedUploadUrl(path, { upsert: true });
        return !error && data ? { path, signedUrl: data.signedUrl, token: data.token } : null;
      };
      const zipUp = await sign(paths.zip);
      if (!zipUp) return await stop("the output zip upload could not be signed. Queue the render again.");
      const logUp = await sign(paths.log);
      if (!logUp) return await stop("the log upload could not be signed. Queue the render again.");
      return json(200, {
        ok: true,
        render: row,
        upload: null,
        inputs,
        job: named.job,
        uploads: { zip: zipUp, log: logUp },
      });
    }

    // A front-view relief build (SQL queue_subject_3d_build) names a subject, one front take and 1 to 6 other views, and
    // nothing else. The takes are read again from their rows here, must be this account's in this project's folder,
    // and each must already sit on the song: the worker finds the same instant in every take from those numbers.
    // The files are signed for this one claim. The one upload is the report sheet.
    if (isSubject3dBuild(row)) {
      const jobProject = (row.project_id as string) || "";
      const stop = async (why: string) => {
        await failRow(row.id, why);
        await failSubject(row, why);
        return json(200, { ok: true, render: null, skipped: row.id });
      };
      if (!(await ownsProject(row.user_id, jobProject))) return await stop("the job names a project that is not its user's");
      const named = subject3dAssets(row.settings);
      if (!named.ok) return await stop(named.error);
      const { data: subject, error: subjectErr } = await db
        .from("subjects_3d")
        .select("id,name,status,front_asset_id,view_asset_ids,build_render_id")
        .eq("id", named.subjectId)
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject)
        .maybeSingle();
      // a read that failed is not "the subject was not found"
      if (subjectErr) return await stop(`the subject could not be read (${subjectErr.message}). Queue it again.`);
      const bound = subjectMatchesJob(subject, row.id, named);
      if (!bound.ok) return await stop(bound.error);
      const takeIds = [named.frontAssetId, ...named.viewAssetIds];
      const { data: assets, error: assetsErr } = await db
        .from("project_assets")
        .select("id,user_id,project_id,asset_type,file_url,sha256,size_bytes,metadata_json")
        .in("id", takeIds)
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject);
      if (assetsErr) return await stop(`the takes could not be read (${assetsErr.message}). Queue it again.`);
      const rowOf = (id: string) => ((assets ?? []) as Record<string, unknown>[]).find((a) => typeof a.id === "string" && a.id.toLowerCase() === id.toLowerCase()) ?? null;
      const { data: syncRows, error: syncErr } = await db
        .from("performance_syncs")
        .select("performance_asset_id,offset_seconds,drift_ppm,status,updated_at,created_at")
        .eq("project_id", jobProject)
        .in("performance_asset_id", takeIds)
        .order("updated_at", { ascending: false });
      if (syncErr) return await stop(`the takes' places on the song could not be read (${syncErr.message}). Queue it again.`);
      const located: Omit<Subject3dInput, "offsetSeconds" | "driftPpm" | "syncStatus">[] = [];
      for (const id of takeIds) {
        const role = id === named.frontAssetId ? "front" : "view";
        const asset = rowOf(id);
        const found = syncInputOf("take", asset, { userId: row.user_id, projectId: jobProject }, (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }), EDIT_MEDIA_BUCKETS);
        if (!found.ok) return await stop(`${found.error} (${role}, asset ${id})`);
        if (!(SUBJECT_3D_TAKE_TYPES as readonly string[]).includes(String(asset?.asset_type ?? ""))) return await stop(`the ${role} take is not a video asset (asset ${id})`);
        located.push({ ...found.input, role });
      }
      const { syncOf, missing } = latestSyncs((syncRows ?? []) as Record<string, unknown>[], takeIds);
      if (missing.length > 0) {
        const names = missing.map((id) => `${located.find((l) => l.assetId.toLowerCase() === id.toLowerCase())?.name ?? "take"} (${id})`).join(", ");
        return await stop(`${missing.length} of the takes are not lined up to the song yet: ${names}. Line each take up on Setup first.`);
      }
      const inputs: (Subject3dInput & { signedUrl: string })[] = [];
      for (const take of located) {
        const { data: signedOne } = await db.storage.from(take.bucket).createSignedUrl(take.path, SIGN_TTL_SECONDS);
        if (!signedOne?.signedUrl) return await stop(`the ${take.role} file ${take.name} could not be signed: it may not be in Storage`);
        const sync = syncOf.get(take.assetId.toLowerCase());
        if (!sync) return await stop(`the ${take.role} take ${take.name} is not lined up to the song yet. Line each take up on Setup first.`);
        inputs.push({ ...take, signedUrl: signedOne.signedUrl, offsetSeconds: sync.offsetSeconds, driftPpm: sync.driftPpm, syncStatus: sync.status });
      }
      // one sheet per subject. A retry of the same build writes over its own earlier attempt; a subject that is
      // already built was refused above, so a sheet an asset points at is never replaced.
      const sheetPath = subjectSheetPath(row.user_id, jobProject, named.subjectId);
      const { data: up, error: upErr } = await db.storage.from(OUTPUT_BUCKET).createSignedUploadUrl(sheetPath, { upsert: true });
      if (upErr || !up) return await stop("the report sheet's upload could not be signed. Queue it again.");
      const { error: buildingErr } = await db
        .from("subjects_3d")
        .update({ status: "building", error: null, updated_at: new Date().toISOString() })
        .eq("id", named.subjectId)
        .eq("user_id", row.user_id)
        .eq("build_render_id", row.id);
      if (buildingErr) return await stop(`the subject could not be marked as building (${buildingErr.message}). Queue it again.`);
      return json(200, {
        ok: true,
        render: row,
        inputs,
        upload: { path: sheetPath, signedUrl: up.signedUrl, token: up.token },
        subject: { id: named.subjectId, name: bound.name },
      });
    }

    // A set build (SQL queue_set_build) names a set and a plan revision, and nothing else. The plan is read here
    // from the set's own row, which only the SQL door writes, and is checked again before it leaves. The worker
    // gets the plan and one upload URL per file it will make: the scene, the report, a still for each named view
    // and a clip for each orbit, all under one folder that belongs to this job.
    if (isSetBuild(row)) {
      const jobProject = (row.project_id as string) || "";
      const stop = async (why: string) => {
        await failRow(row.id, why);
        await failSet(row, why);
        return json(200, { ok: true, render: null, skipped: row.id });
      };
      // A worker started before this job existed has no script for it and would fail it with a line about an
      // unknown method. Say what to do instead.
      if (!(Array.isArray(body.can) && body.can.includes(SET_BUILD_CAN))) {
        return await stop("This job builds a set and the Studio worker is older than that. Update the worker on the Studio (pull and restart), then build the set again.");
      }
      if (!(await ownsProject(row.user_id, jobProject))) return await stop("the job names a project that is not its user's");
      const named = setBuildJob(row.settings);
      if (!named.ok) return await stop(named.error);
      const { data: set, error: setErr } = await db
        .from("built_sets")
        .select("id,name,status,plan,plan_revision,last_job_id,built_revision,blend_path")
        .eq("id", named.setId)
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject)
        .maybeSingle();
      // a read that failed is not "the set was not found"
      if (setErr) return await stop(`the set could not be read (${setErr.message}). Build it again.`);
      const bound = setMatchesJob(set, row.id, named);
      if (!bound.ok) return await stop(bound.error);
      // TEXTURE FILES. A pbr material names picture files by their path in Storage. This function signs with the
      // service role, so it is the only thing standing between a plan and any file in the bucket: a texture is
      // signed only when its path lies in this job's own user's folder for this job's own project
      // (setTextureFiles, on the job row's user and project). The link is read-only, for that one file, and
      // lasts as long as the other inputs' links do. A file that is not there stops the build and is named.
      const wanted = setTextureFiles(bound.plan, { userId: row.user_id, projectId: jobProject });
      if (!wanted.ok) return await stop(wanted.error);
      if (wanted.paths.length > 0 && !(Array.isArray(body.can) && body.can.includes(SET_TEXTURES_CAN))) {
        return await stop("This set's plan names texture files and the Studio worker is older than that. Update the worker on the Studio (pull and restart), then build the set again.");
      }
      // IMAGE ASSETS. An image material or a camera projection names a project asset by id. The row is read
      // with this job's user; the path may sit outside this project's folder when the same user owns it.
      const imageIds = imageAssetIds(bound.plan);
      if (imageIds.length > 0 && !(Array.isArray(body.can) && body.can.includes(SET_IMAGES_CAN))) {
        return await stop("This set's plan names image assets and the Studio worker is older than that. Update the worker on the Studio (pull and restart), then build the set again.");
      }
      let imageRows: Record<string, unknown>[] = [];
      if (imageIds.length > 0) {
        const { data: foundImages, error: imageErr } = await db
          .from("project_assets")
          .select("id, user_id, project_id, asset_type, file_url, metadata_json")
          .eq("user_id", row.user_id)
          .in("id", imageIds);
        if (imageErr) return await stop(`the plan's image assets could not be read (${imageErr.message}). Build the set again.`);
        imageRows = (foundImages ?? []) as Record<string, unknown>[];
      }
      const imagesWanted = setImageAssets(bound.plan, imageRows, { userId: row.user_id, projectId: jobProject }, (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }));
      if (!imagesWanted.ok) return await stop(imagesWanted.error);
      // What the files weigh, from Storage's own record of each, before a link is signed and so before anything
      // is downloaded: every file is packed into set.blend, and a build that ends in a scene file AVT cannot
      // take is stopped here, not after the whole build (textureBudget; the worker counts again as it reads).
      const sizes: Record<string, number> = {};
      for (const path of wanted.paths) {
        const cut = path.lastIndexOf("/");
        const name = path.slice(cut + 1);
        const { data: listed, error: listErr } = await db.storage.from(TEXTURE_BUCKET).list(path.slice(0, cut), { search: name, limit: 1000 });
        // a look-up that failed is not "the file is not there"
        if (listErr) return await stop(`texture file ${path} could not be looked up in the ${TEXTURE_BUCKET} bucket (${listErr.message}). Build the set again.`);
        const found = Array.isArray(listed) ? listed.find((o: { name: string }) => o.name === name) : null;
        if (!found) {
          return await stop(`texture file ${path} was not found in the ${TEXTURE_BUCKET} bucket. Put the file in the project's folder at that path, then build the set again.`);
        }
        sizes[path] = Number(found.metadata?.size ?? found.metadata?.contentLength ?? NaN);
      }
      const budget = textureBudget(bound.plan, sizes);
      if (!budget.ok) return await stop(budget.error);
      const textures: { path: string; signedUrl: string }[] = [];
      for (const path of wanted.paths) {
        const { data, error } = await db.storage.from(TEXTURE_BUCKET).createSignedUrl(path, SIGN_TTL_SECONDS);
        if (error || !data?.signedUrl) {
          return await stop(`texture file ${path} was not found in the ${TEXTURE_BUCKET} bucket. Put the file in the project's folder at that path, then build the set again.`);
        }
        textures.push({ path, signedUrl: data.signedUrl });
      }
      const images: { assetId: string; path: string; signedUrl: string }[] = [];
      for (const asset of imagesWanted.assets) {
        const cut = asset.path.lastIndexOf("/");
        const name = asset.path.slice(cut + 1);
        const { data: listed, error: listErr } = await db.storage.from(asset.bucket).list(asset.path.slice(0, cut), { search: name, limit: 1000 });
        if (listErr) return await stop(`image asset ${asset.assetId} could not be looked up in Storage (${listErr.message}). Build the set again.`);
        const found = Array.isArray(listed) ? listed.find((o: { name: string }) => o.name === name) : null;
        if (!found) return await stop(`image asset ${asset.assetId} was not found in Storage. Upload the picture again, then build the set again.`);
        const bytes = Number(found.metadata?.size ?? found.metadata?.contentLength ?? NaN);
        if (!Number.isInteger(bytes) || bytes < 1) return await stop(`image asset ${asset.assetId} has no size in Storage. Upload it again, then build the set again.`);
        if (bytes > TEXTURE_MAX_BYTES) return await stop(`image asset ${asset.assetId} is ${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB; ${Math.round(TEXTURE_MAX_BYTES / (1024 * 1024))} MB is the most a texture file may be. Use a smaller picture, then build the set again.`);
        const { data, error } = await db.storage.from(asset.bucket).createSignedUrl(asset.path, SIGN_TTL_SECONDS);
        if (error || !data?.signedUrl) return await stop(`image asset ${asset.assetId} was not found in Storage. Upload the picture again, then build the set again.`);
        images.push({ assetId: asset.assetId, path: asset.path, signedUrl: data.signedUrl });
      }
      const paths = setBuildPaths(row.user_id, jobProject, named.setId, row.id, bound.plan);
      const sign = async (path: string) => {
        const { data, error } = await db.storage.from(OUTPUT_BUCKET).createSignedUploadUrl(path, { upsert: true });
        return !error && data ? { path, signedUrl: data.signedUrl, token: data.token } : null;
      };
      const blendUp = await sign(paths.blend);
      const reportUp = await sign(paths.report);
      if (!blendUp || !reportUp) return await stop("the set's uploads could not be signed. Build it again.");
      const viewUps = [];
      for (const view of paths.views) {
        const up = await sign(view.path);
        if (!up) return await stop(`the upload for view ${view.name} could not be signed. Build it again.`);
        viewUps.push({ name: view.name, ...up });
      }
      const orbitUps = [];
      for (const orbit of paths.orbits) {
        const up = await sign(orbit.path);
        if (!up) return await stop(`the upload for orbit ${orbit.name} could not be signed. Build it again.`);
        orbitUps.push({ name: orbit.name, ...up });
      }
      const { data: building, error: buildingErr } = await db
        .from("built_sets")
        .update({ status: "building", error: null, updated_at: new Date().toISOString() })
        .eq("id", named.setId)
        .eq("user_id", row.user_id)
        .eq("last_job_id", row.id)
        .eq("plan_revision", named.planRevision)
        .select("id");
      if (buildingErr) return await stop(`the set could not be marked as building (${buildingErr.message}). Build it again.`);
      if (!Array.isArray(building) || building.length !== 1) return await stop("the plan was saved again, or the set was deleted, as this build started. Build the set again.");
      return json(200, {
        ok: true,
        render: row,
        upload: null,
        set: { id: named.setId, name: bound.name, plan: bound.plan, planRevision: named.planRevision, preview: named.preview },
        uploads: { blend: blendUp, report: reportUp, views: viewUps, orbits: orbitUps },
        textures,
        images,
        textureMaxBytes: TEXTURE_MAX_BYTES,
      });
    }

    // A SHOT GUIDE's spec is read from the guide's own row and the plan from the set's own row, both of which only
    // the SQL doors write, and each is checked again before it leaves. The set is read with the job's own user and
    // project, so a guide cannot be rendered through another account's set, and the plan has to be at the revision
    // the guide was written for. The worker gets the spec, the plan and one upload URL per file it will make, all
    // under one folder that belongs to this job.
    // Its input files from Storage are the song and, for each TAKE CARD, two assets the guide names by id: the
    // take and its matte. Each is read with the job's own user and project, checked the way every worker job's
    // take is (guideTakeInputs: syncInputOf, and a video asset), and signed for this one claim. Another account's
    // asset, another project's, or one that is not a video stops the job. A signed link is handed to the worker
    // and written nowhere: not to a row, not to the log.
    if (isShotGuide(row)) {
      const jobProject = (row.project_id as string) || "";
      const stop = async (why: string) => {
        await failRow(row.id, why);
        await failGuide(row, why);
        return json(200, { ok: true, render: null, skipped: row.id });
      };
      if (!(Array.isArray(body.can) && body.can.includes(SHOT_GUIDE_CAN))) {
        return await stop("This job renders a shot guide and the Studio worker is older than that. Update the worker on the Studio (pull and restart), then queue the guide again.");
      }
      if (!(await ownsProject(row.user_id, jobProject))) return await stop("the job names a project that is not its user's");
      const named = shotGuideJob(row.settings);
      if (!named.ok) return await stop(named.error);
      const { data: guide, error: guideErr } = await db
        .from("shot_guides")
        .select("id,name,status,spec,spec_revision,last_job_id,rendered_revision,clip_path,shot_id,set_id")
        .eq("id", named.guideId)
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject)
        .maybeSingle();
      // a read that failed is not "the guide was not found"
      if (guideErr) return await stop(`the guide could not be read (${guideErr.message}). Queue it again.`);
      const bound = guideMatchesJob(guide, row.id, named);
      if (!bound.ok) return await stop(bound.error);
      // the shot and the set are the guide row's own, and each is read again as this job's user's in this project
      const { data: shot, error: shotErr } = await db.from("shots").select("id").eq("id", bound.shotId).eq("user_id", row.user_id).eq("project_id", jobProject).maybeSingle();
      if (shotErr) return await stop(`the guide's shot could not be read (${shotErr.message}). Queue the guide again.`);
      if (!shot) return await stop("the shot this guide is for was not found in this project: it may have been deleted");
      const { data: set, error: setErr } = await db.from("built_sets").select("id,name,plan,plan_revision").eq("id", bound.setId).eq("user_id", row.user_id).eq("project_id", jobProject).maybeSingle();
      if (setErr) return await stop(`the guide's built set could not be read (${setErr.message}). Queue the guide again.`);
      const from = setForGuide(set, bound.spec);
      if (!from.ok) return await stop(from.error);
      // What the guide leaves out of its set (spec.set.leave_out) is held to the plan here, where the plan is at
      // hand: a name the plan does not have stops the job and is listed, before a worker is handed anything.
      const leftOut = guideLeavesOut(from.plan, bound.spec);
      if (!leftOut.ok) return await stop(leftOut.error);
      // A worker older than the field refuses a spec that carries it, an empty list included.
      if (guideCarriesLeaveOut(bound.spec) && !(Array.isArray(body.can) && body.can.includes(SHOT_GUIDE_LEAVE_OUT_CAN))) {
        return await stop("This guide carries a list of set objects to leave out (set.leave_out) and the Studio worker is older than that field. Update the worker on the Studio (pull and restart), then queue the guide again.");
      }
      // A worker older than props refuses a spec that carries them, an empty list included.
      if (guideCarriesProps(bound.spec) && !(Array.isArray(body.can) && body.can.includes(SHOT_GUIDE_PROPS_CAN))) {
        return await stop("This guide carries props (plain solids that stand or move along a path) and the Studio worker is older than that field. Update the worker on the Studio (pull and restart), then queue the guide again.");
      }
      const takeIds = guideTakeAssetIds(bound.spec);
      const takes: { card: string; take: GuideTakeFile & { signedUrl: string }; matte: GuideTakeFile & { signedUrl: string } }[] = [];
      if (takeIds.length > 0) {
        const { data: takeAssets, error: takeAssetsErr } = await db
          .from("project_assets")
          .select("id,user_id,project_id,asset_type,file_url,sha256,size_bytes,metadata_json")
          .in("id", takeIds)
          .eq("user_id", row.user_id)
          .eq("project_id", jobProject);
        if (takeAssetsErr) return await stop(`the guide's takes could not be read (${takeAssetsErr.message}). Queue the guide again.`);
        const located = guideTakeInputs(bound.spec, takeAssets, { userId: row.user_id, projectId: jobProject }, (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }), EDIT_MEDIA_BUCKETS);
        if (!located.ok) return await stop(located.error);
        for (const card of located.takes) {
          const signedFor = async (file: GuideTakeFile) => {
            const { data: one } = await db.storage.from(file.bucket).createSignedUrl(file.path, SIGN_TTL_SECONDS);
            return one?.signedUrl ? { ...file, signedUrl: one.signedUrl as string } : null;
          };
          const take = await signedFor(card.take);
          const matte = await signedFor(card.matte);
          if (!take || !matte) return await stop(`${card.card}: its ${take ? "matte" : "take"} (asset ${(take ? card.matte : card.take).assetId}) could not be signed: the file may not be in Storage`);
          takes.push({ card: card.card, take, matte });
        }
      }
      const paths = shotGuidePaths(row.user_id, jobProject, named.guideId, row.id, bound.spec.frames as number);
      const sign = async (path: string) => {
        const { data, error } = await db.storage.from(OUTPUT_BUCKET).createSignedUploadUrl(path, { upsert: true });
        return !error && data ? { path, signedUrl: data.signedUrl, token: data.token } : null;
      };
      const clipUp = await sign(paths.clip);
      const reportUp = await sign(paths.report);
      if (!clipUp || !reportUp) return await stop("the guide's uploads could not be signed. Queue it again.");
      const stillUps = [];
      for (const still of paths.stills) {
        const up = await sign(still.path);
        if (!up) return await stop(`the upload for the ${still.label} still could not be signed. Queue the guide again.`);
        stillUps.push({ label: still.label, frame: still.frame, ...up });
      }
      const { data: rendering, error: renderingErr } = await db
        .from("shot_guides")
        .update({ status: "rendering", error: null, updated_at: new Date().toISOString() })
        .eq("id", named.guideId)
        .eq("user_id", row.user_id)
        .eq("last_job_id", row.id)
        .eq("spec_revision", named.specRevision)
        .select("id");
      if (renderingErr) return await stop(`the guide could not be marked as rendering (${renderingErr.message}). Queue it again.`);
      if (!Array.isArray(rendering) || rendering.length !== 1) return await stop("the guide was saved again, or deleted, as this render started. Queue the guide again.");
      // The song for the review copy, or one line saying why not. The shot is the guide row's, never the job row's
      // own word for it. This step cannot fail the claim.
      const guideRow = { ...row, settings: { ...((row.settings as Record<string, unknown> | null) ?? {}), shot_id: bound.shotId } };
      const song = await songForClaim(db, guideRow, jobProject, body.can, {
        bucketOf: (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }),
        allowedBuckets: EDIT_MEDIA_BUCKETS,
        signRead: async (bucket, path) => {
          const { data } = await db.storage.from(bucket).createSignedUrl(path, SIGN_TTL_SECONDS);
          return data?.signedUrl ?? null;
        },
        signUpload: async (path) => {
          const { data, error } = await db.storage.from(OUTPUT_BUCKET).createSignedUploadUrl(path, { upsert: true });
          return !error && data ? { signedUrl: data.signedUrl, token: data.token } : null;
        },
      });
      return json(200, {
        ok: true,
        render: row,
        upload: null,
        guide: { id: named.guideId, name: bound.name, spec: bound.spec, specRevision: named.specRevision, shotId: bound.shotId },
        set: { id: bound.setId, name: from.name, plan: from.plan, planRevision: from.planRevision },
        uploads: { clip: clipUp, report: reportUp, stills: stillUps },
        takes,
        ...song,
      });
    }

    // A MASK-IN's work is read from the mask-in's own row, which only the SQL door writes: the guide, the spec
    // revision it was queued at, the plate and the options. The job row supplies the mask-in's id and nothing else
    // that is trusted, and the mask-in has to name the job back. The guide's spec is read from the guide's own
    // row, has to be at that revision still, and is checked again. Its input files from Storage are the song and
    // three assets: the card's take and its matte, which the guide names, and the plate, which the mask-in names.
    // Each is read with the job's own user and project, checked the way every worker job's take is (maskInFiles:
    // syncInputOf, and a video asset), and signed for this one claim. Another account's asset, another project's,
    // or one that is not a video stops the job. A signed link is handed to the worker and written nowhere.
    if (isMaskIn(row)) {
      const jobProject = (row.project_id as string) || "";
      const stop = async (why: string) => {
        await failRow(row.id, why);
        await failMaskIn(row, why);
        return json(200, { ok: true, render: null, skipped: row.id });
      };
      if (!(Array.isArray(body.can) && body.can.includes(MASK_IN_CAN))) {
        return await stop("This job masks him in over a plate and the Studio worker is older than that. Update the worker on the Studio (pull and restart), then queue the mask-in again.");
      }
      if (!(await ownsProject(row.user_id, jobProject))) return await stop("the job names a project that is not its user's");
      const named = maskInJob(row.settings);
      if (!named.ok) return await stop(named.error);
      const { data: mask, error: maskErr } = await db
        .from("mask_ins")
        .select("id,status,job_id,guide_id,shot_id,spec_revision,plate_asset_id,options,clip_path")
        .eq("id", named.maskInId)
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject)
        .maybeSingle();
      // a read that failed is not "the mask-in was not found"
      if (maskErr) return await stop(`the mask-in could not be read (${maskErr.message}). Queue it again.`);
      const bound = maskInMatchesJob(mask, row.id);
      if (!bound.ok) return await stop(bound.error);
      const { data: guide, error: guideErr } = await db
        .from("shot_guides")
        .select("id,name,spec,spec_revision,shot_id")
        .eq("id", bound.guideId)
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject)
        .maybeSingle();
      if (guideErr) return await stop(`the mask-in's guide could not be read (${guideErr.message}). Queue the mask-in again.`);
      const from = guideForMaskIn(guide, bound);
      if (!from.ok) return await stop(from.error);
      // A mask-in draws no set, so what its guide leaves out of the set (spec.set.leave_out) means nothing to it
      // and is not held to the plan here. But the worker checks the whole guide, and an older worker's check
      // refuses the field, an empty list included: such a guide goes only to a worker that knows it.
      if (guideCarriesLeaveOut(from.spec) && !(Array.isArray(body.can) && body.can.includes(SHOT_GUIDE_LEAVE_OUT_CAN))) {
        return await stop("This mask-in's guide carries a list of set objects to leave out (set.leave_out), and the Studio worker is older than that field. Update the worker on the Studio (pull and restart), then queue the mask-in again.");
      }
      // A mask-in draws no prop either, but an older worker's check of the whole guide refuses the props field.
      if (guideCarriesProps(from.spec) && !(Array.isArray(body.can) && body.can.includes(SHOT_GUIDE_PROPS_CAN))) {
        return await stop("This mask-in's guide carries props (plain solids that stand or move along a path), and the Studio worker is older than that field. Update the worker on the Studio (pull and restart), then queue the mask-in again.");
      }
      const { data: shot, error: shotErr } = await db.from("shots").select("id").eq("id", bound.shotId).eq("user_id", row.user_id).eq("project_id", jobProject).maybeSingle();
      if (shotErr) return await stop(`the guide's shot could not be read (${shotErr.message}). Queue the mask-in again.`);
      if (!shot) return await stop("the shot this mask-in is for was not found in this project: it may have been deleted");
      // his shadow is cast by the sun of the guide's set plan, a relight reads that sun, and a match to the scene
      // reads the set's light record: the set is read only when the mask-in asks for one of them, and the worker is
      // handed its id, name, revision, sun and light record alone, not the plan
      let builtSet: unknown = null;
      if (maskInNeedsSet(bound.options)) {
        const setId = ((from.spec.set as { id?: unknown } | undefined)?.id as string) ?? "";
        const { data: set, error: setErr } = await db.from("built_sets").select("id,name,plan,plan_revision,light_match").eq("id", setId).eq("user_id", row.user_id).eq("project_id", jobProject).maybeSingle();
        if (setErr) return await stop(`the guide's built set could not be read (${setErr.message}). Queue the mask-in again.`);
        builtSet = set;
      }
      const scene = maskInSceneSet(builtSet as Parameters<typeof maskInSceneSet>[0], from.spec, bound);
      if (!scene.ok) return await stop(scene.error);
      const relightAsked = scene.options.relight ?? null;
      const occluderAsked = scene.options.occluder ?? null;
      const fileIds = [...new Set([from.person.take_asset_id as string, from.person.matte_asset_id as string, bound.plateAssetId, ...(relightAsked ? [relightAsked.normal_asset_id, relightAsked.base_colour_asset_id] : []), ...(occluderAsked ? [occluderAsked.matte_asset_id] : [])].map((id) => id.toLowerCase()))];
      const { data: fileAssets, error: fileAssetsErr } = await db
        .from("project_assets")
        .select("id,user_id,project_id,asset_type,file_url,sha256,size_bytes,metadata_json,parent_asset_id")
        .in("id", fileIds)
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject);
      if (fileAssetsErr) return await stop(`the mask-in's take, matte and plate could not be read (${fileAssetsErr.message}). Queue the mask-in again.`);
      const located = maskInFiles(from.person, bound.plateAssetId, fileAssets, { userId: row.user_id, projectId: jobProject }, (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }), EDIT_MEDIA_BUCKETS);
      if (!located.ok) return await stop(located.error);
      const signedFor = async <F extends { bucket: string; path: string }>(file: F) => {
        const { data: one } = await db.storage.from(file.bucket).createSignedUrl(file.path, SIGN_TTL_SECONDS);
        return one?.signedUrl ? { ...file, signedUrl: one.signedUrl as string } : null;
      };
      // only when the mask-in names a relight's two passes: located with the same checks as the take, then signed
      let relightPasses: { normal: unknown; baseColour: unknown } | null = null;
      if (relightAsked) {
        const passes = maskInRelightFiles(relightAsked, fileAssets, { userId: row.user_id, projectId: jobProject }, (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }), EDIT_MEDIA_BUCKETS);
        if (!passes.ok) return await stop(passes.error);
        const normal = await signedFor(passes.normal);
        const baseColour = await signedFor(passes.base_colour);
        if (!normal || !baseColour) return await stop(`the relight's ${!normal ? "normal" : "base colour"} pass (asset ${!normal ? passes.normal.assetId : passes.base_colour.assetId}) could not be signed: the file may not be in Storage`);
        relightPasses = { normal, baseColour };
      }
      // only when the mask-in names an occluder: its matte of the plate, located with the same checks as the take, then signed
      let occluderFile: unknown = null;
      if (occluderAsked) {
        const found = maskInOccluderFile(occluderAsked, bound.plateAssetId, fileAssets, { userId: row.user_id, projectId: jobProject }, (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }), EDIT_MEDIA_BUCKETS);
        if (!found.ok) return await stop(found.error);
        occluderFile = await signedFor(found.occluder);
        if (!occluderFile) return await stop(`the occluder matte (asset ${found.occluder.assetId}) could not be signed: the file may not be in Storage`);
      }
      const take = await signedFor(located.take);
      const matte = await signedFor(located.matte);
      const plate = await signedFor(located.plate);
      // whether the card's take is itself a copy made from another asset, read off the row this claim already read
      const takeId = (from.person.take_asset_id as string).toLowerCase();
      const takeDerived = takeDerivedOf(((fileAssets ?? []) as { id?: unknown; parent_asset_id?: unknown; metadata_json?: unknown }[]).find((r) => typeof r.id === "string" && r.id.toLowerCase() === takeId));
      if (!take || !matte || !plate) {
        const missing = !take ? located.take : !matte ? located.matte : located.plate;
        return await stop(`the ${missing.role} (asset ${missing.assetId}) could not be signed: the file may not be in Storage`);
      }
      const paths = maskInPaths(row.user_id, jobProject, bound.guideId, row.id, from.spec.frames as number);
      const sign = async (path: string) => {
        const { data, error } = await db.storage.from(OUTPUT_BUCKET).createSignedUploadUrl(path, { upsert: true });
        return !error && data ? { path, signedUrl: data.signedUrl, token: data.token } : null;
      };
      const clipUp = await sign(paths.clip);
      const reportUp = await sign(paths.report);
      if (!clipUp || !reportUp) return await stop("the mask-in's uploads could not be signed. Queue it again.");
      const stillUps = [];
      for (const still of paths.stills) {
        const up = await sign(still.path);
        if (!up) return await stop(`the upload for the ${still.label} still could not be signed. Queue the mask-in again.`);
        stillUps.push({ label: still.label, frame: still.frame, ...up });
      }
      const { data: rendering, error: renderingErr } = await db
        .from("mask_ins")
        .update({ status: "rendering", error: null, updated_at: new Date().toISOString() })
        .eq("id", named.maskInId)
        .eq("user_id", row.user_id)
        .eq("job_id", row.id)
        .in("status", ["queued", "rendering"])
        .select("id");
      if (renderingErr) return await stop(`the mask-in could not be marked as rendering (${renderingErr.message}). Queue it again.`);
      if (!Array.isArray(rendering) || rendering.length !== 1) return await stop("the mask-in was deleted as this render started. Queue it again.");
      // The song for the review copy, or one line saying why not. The shot is the mask-in row's, never the job
      // row's own word for it. This step cannot fail the claim.
      const maskRow = { ...row, settings: { ...((row.settings as Record<string, unknown> | null) ?? {}), shot_id: bound.shotId } };
      const song = await songForClaim(db, maskRow, jobProject, body.can, {
        bucketOf: (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }),
        allowedBuckets: EDIT_MEDIA_BUCKETS,
        signRead: async (bucket, path) => {
          const { data } = await db.storage.from(bucket).createSignedUrl(path, SIGN_TTL_SECONDS);
          return data?.signedUrl ?? null;
        },
        signUpload: async (path) => {
          const { data, error } = await db.storage.from(OUTPUT_BUCKET).createSignedUploadUrl(path, { upsert: true });
          return !error && data ? { signedUrl: data.signedUrl, token: data.token } : null;
        },
      });
      return json(200, {
        ok: true,
        render: row,
        upload: null,
        guide: { id: bound.guideId, name: from.name, spec: from.spec, specRevision: bound.specRevision, shotId: bound.shotId },
        // `given` (only on a match to the scene) is the row's options as the render gave them: the worker works the
        // match out from them with the same function as here, and has to know which numbers the render gave
        maskIn: { id: named.maskInId, plateAssetId: bound.plateAssetId, options: bound.options, ...(scene.match ? { given: bound.given } : {}) },
        ...(scene.set ? { set: scene.set } : {}),
        ...(relightPasses ? { relight: relightPasses } : {}),
        ...(occluderFile ? { occluder: occluderFile } : {}),
        plate,
        takes: [{ card: from.person.name as string, take: takeDerived ? { ...take, derived: takeDerived } : take, matte }],
        uploads: { clip: clipUp, report: reportUp, stills: stillUps },
        ...song,
      });
    }

    const plan = (row.plan ?? {}) as {
      inputs?: { items?: Item[] };
      sequence?: { projectId?: string };
    };
    const projectId = plan.sequence?.projectId || (row.project_id as string) || "";
    // the project a row names must be its own user's: no file of another account is signed for a worker
    if (!(await ownsProject(row.user_id, projectId))) {
      await failRow(row.id, "the job names a project that is not its user's");
      return json(200, { ok: true, render: null, skipped: row.id });
    }
    const items = (plan.inputs?.items ?? []).filter(
      (i) =>
        (EDIT_MEDIA_BUCKETS as readonly string[]).includes(i.bucket) &&
        typeof i.path === "string" &&
        i.path.split("/")[1] === projectId,
    );
    const signed = await signAssets(items, async (bucket, paths) => {
      const { data } = await db.storage.from(bucket).createSignedUrls(paths, SIGN_TTL_SECONDS);
      return alignSigned(paths, data ?? null);
    });
    // A shot that switches the front-view relief on names one by id. Its profile is read here from that account's own
    // row in this project, checked again, and handed to the worker with the claim. A path or a profile carried in
    // the job is never used. A subject that is gone or not built stops the job with the reason, so the shot is
    // never rendered flat without saying so.
    // A worker started before the finish existed would ignore it and upload the unfinished render, and the shot
    // would then call that file finished. The same guard as the front-view relief below.
    if (jobAsksFinish(row.settings) && !(Array.isArray(body.can) && body.can.includes("finish"))) {
      await failRow(row.id, "This shot has the finish on and the Studio worker is older than that. Update the worker on the Studio (pull and restart), then render the shot again.");
      return json(200, { ok: true, render: null, skipped: row.id });
    }
    // A worker started before a shot could name its own camera or his size would not pass them to the set, and the
    // shot would be rendered with camera 6547's lens, height and tilt, and him unscaled. The same guard again.
    if (jobAsksCamera(row.settings) && !(Array.isArray(body.can) && body.can.includes("camera"))) {
      await failRow(row.id, "This shot names its own camera or his size and the Studio worker is older than that. Update the worker on the Studio (pull and restart), then render the shot again.");
      return json(200, { ok: true, render: null, skipped: row.id });
    }
    let subject3d: { id: string; profile: { front: number[]; back: number[] } } | null = null;
    const wanted = shotSubject3dId(row.settings);
    if (wanted.asked) {
      // A worker started before this feature would ignore the subject and render him flat without a word.
      const can = Array.isArray(body.can) ? body.can : [];
      if (!can.includes("subject3d")) {
        await failRow(row.id, "This shot uses a front-view relief and the Studio worker is older than that. Update the worker on the Studio (pull and restart), then render the shot again.");
        return json(200, { ok: true, render: null, skipped: row.id });
      }
      if (!("id" in wanted)) {
        await failRow(row.id, wanted.error);
        return json(200, { ok: true, render: null, skipped: row.id });
      }
      const { data: subjectRow, error: subjectErr } = await db
        .from("subjects_3d")
        .select("id,status,profile")
        .eq("id", wanted.id)
        .eq("user_id", row.user_id)
        .eq("project_id", projectId)
        .maybeSingle();
      const stored = subjectErr ? { ok: false as const, error: `The front-view relief could not be read (${subjectErr.message}). Queue the shot again.` } : storedProfile(subjectRow);
      if (!stored.ok) {
        await failRow(row.id, stored.error);
        return json(200, { ok: true, render: null, skipped: row.id });
      }
      subject3d = { id: wanted.id, profile: stored.profile };
    }
    let upload: { path: string; signedUrl: string; token: string } | null = null;
    if (UUID.test(projectId)) {
      const path = `${row.user_id}/${projectId}/renders/${row.id}.mp4`;
      const { data: up, error: upErr } = await db.storage
        .from(OUTPUT_BUCKET)
        .createSignedUploadUrl(path, { upsert: true });
      if (!upErr && up) upload = { path, signedUrl: up.signedUrl, token: up.token };
    }
    if (!upload) {
      await db
        .from("edit_renders")
        .update({
          status: "failed",
          error: "no upload path (plan has no project)",
          finished_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      return json(200, { ok: true, render: null, skipped: row.id });
    }
    // A crane job is also handed the song for its review copy, or one line saying why not. Both come from the shot's
    // row and the project's song, never from the job. This step cannot fail the claim.
    const song = await songForClaim(db, row, projectId, body.can, {
      bucketOf: (r) => bucketOfStoredAsset(r as { asset_type: string | null; metadata_json: unknown }),
      allowedBuckets: EDIT_MEDIA_BUCKETS,
      signRead: async (bucket, path) => {
        const { data } = await db.storage.from(bucket).createSignedUrl(path, SIGN_TTL_SECONDS);
        return data?.signedUrl ?? null;
      },
      signUpload: async (path) => {
        const { data, error } = await db.storage.from(OUTPUT_BUCKET).createSignedUploadUrl(path, { upsert: true });
        return !error && data ? { signedUrl: data.signedUrl, token: data.token } : null;
      },
    });
    return json(200, { ok: true, render: row, signed, upload, ...(subject3d ? { subject3d } : {}), ...song });
  }

  const renderId = String(body.renderId ?? "");
  if (!UUID.test(renderId)) return json(400, { ok: false, error: "render_id_required" });
  const { data: row } = await db.from("edit_renders").select("*").eq("id", renderId).maybeSingle();
  if (!row) return json(404, { ok: false, error: "render_not_found" });
  if (!sameWorkerStillOwns(row, workerId))
    return json(409, { ok: false, error: "not_claimed_by_this_worker", status: row.status });

  if (body.action === "progress") {
    const line = String(body.line ?? "").replace(/[\r\n]+/g, " ").slice(0, 400);
    const previous = String(row.log_text ?? "");
    const log = `${previous}${previous && line ? "\n" : ""}${line}`.slice(-8000);
    const progress = typeof body.progress === "number" && Number.isFinite(body.progress) ? Math.min(1, Math.max(0, body.progress)) : row.progress;
    const { error } = await db.from("edit_renders").update({ log_text: log, progress, heartbeat_at: new Date().toISOString() }).eq("id", renderId);
    return json(error ? 500 : 200, { ok: !error });
  }

  if (body.action === "fail") {
    const line = "stage: failed";
    const previous = String(row.log_text ?? "");
    const log = `${previous}${previous ? "\n" : ""}${line}`.slice(-8000);
    const why = String(body.error ?? "Failed.").slice(0, 2000);
    const { error } = await db
      .from("edit_renders")
      .update({
        status: "failed",
        progress: 0,
        log_text: log,
        error: why,
        finished_at: new Date().toISOString(),
      })
      .eq("id", renderId);
    // the subject this job was building carries the same reason
    if (!error && isSubject3dBuild(row)) await failSubject(row, why);
    // and so does the set this job was building
    if (!error && isSetBuild(row)) await failSet(row, why);
    // and the guide this job was rendering
    if (!error && isShotGuide(row)) await failGuide(row, why);
    // and the mask-in this job was rendering
    if (!error && isMaskIn(row)) await failMaskIn(row, why);
    return json(error ? 500 : 200, { ok: !error });
  }

  // A take sync finishes with a measurement, not a file. The row's own two assets are the take and the song; the
  // worker's body supplies only the numbers, range-checked. A sync a person set or confirmed is never replaced.
  if (body.action === "complete" && isTakeSync(row)) {
    const jobProject = (row.project_id as string) || "";
    if (!serves(row.user_id) || !(await ownsProject(row.user_id, jobProject))) {
      await failRow(renderId, "this worker does not run jobs for this account or project");
      return json(403, { ok: false, error: "not_this_workers_job" });
    }
    const named = takeSyncAssets(row.settings);
    const measured = acceptSyncMeasurement(body.sync);
    if (!named.ok || !measured.ok) {
      const why = !named.ok ? named.error : (measured as { error: string }).error;
      await failRow(renderId, `Failed. ${why}`);
      return json(400, { ok: false, error: "sync_not_accepted", message: why });
    }
    // the row could have been edited since the claim: both assets are read again, and must still be this account's
    // in this project, before a sync is written for them
    const { data: stillTheirs, error: stillErr } = await db
      .from("project_assets")
      .select("id")
      .in("id", [named.takeAssetId, named.songAssetId])
      .eq("user_id", row.user_id)
      .eq("project_id", jobProject);
    if (stillErr) return json(500, { ok: false, error: "asset_read_failed", message: stillErr.message });
    if ((stillTheirs ?? []).length !== 2) {
      await failRow(renderId, "Failed. The take or the song is no longer an asset of this project.");
      return json(400, { ok: false, error: "sync_not_accepted", message: "the take or the song is not an asset of this project" });
    }
    const stored = await storeSync(db, { id: row.id, userId: row.user_id, projectId: jobProject }, named, measured.value);
    if (!stored.ok) return json(500, { ok: false, error: "sync_write_failed", message: stored.error });
    const decision = { write: stored.stored, why: stored.why ?? "" };
    const syncId = stored.syncId;
    const summary = `sync: offset ${measured.value.offsetSeconds.toFixed(4)} s, drift ${measured.value.driftPpm.toFixed(1)} ppm, ${measured.value.confidence.windowsConsistent}/${measured.value.confidence.windowsTotal} windows agree${measured.value.confidence.rhythmWindowsTotal ? `, by rhythm ${measured.value.confidence.rhythmWindowsConsistent}/${measured.value.confidence.rhythmWindowsTotal}` : ""}${measured.value.confident ? "" : " (NOT confident)"}${decision.write ? "" : `; not stored: ${decision.why}`}`;
    const previous = String(row.log_text ?? "");
    const { error } = await db
      .from("edit_renders")
      .update({
        status: "complete",
        progress: 1,
        log_text: `${previous}${previous ? "\n" : ""}${summary}`.slice(-8000),
        settings: { ...((row.settings as Record<string, unknown> | null) ?? {}), result: { ...measured.value, stored: decision.write, sync_id: syncId, not_stored_reason: decision.write ? null : decision.why } },
        finished_at: new Date().toISOString(),
        error: null,
      })
      .eq("id", renderId);
    return json(error ? 500 : 200, { ok: !error, syncId, stored: decision.write, note: decision.write ? null : decision.why });
  }

  // A take matte finishes with four files under the job's own folder: the matte and three stills. The take and the
  // options are the row's own; the worker's record is held to them (acceptTakeMatte: the take it names, the take's
  // sha256 on its row, the matte's frames equal to the take's, the options as queued). Each file is read back from
  // Storage for its size, then the matte is filed as a new video asset, unselected and unapproved, and the stills
  // as reference pictures under it. `complete` sent twice files nothing twice: an asset is found by its path first.
  if (body.action === "complete" && isTakeMatte(row)) {
    const jobProject = (row.project_id as string) || "";
    const refuse = async (why: string) => {
      await failRow(renderId, `Failed. ${why}`);
      return json(400, { ok: false, error: "matte_not_accepted", message: why });
    };
    if (!serves(row.user_id) || !(await ownsProject(row.user_id, jobProject))) {
      await failRow(renderId, "this worker does not run jobs for this account or project");
      return json(403, { ok: false, error: "not_this_workers_job" });
    }
    const named = takeMatteJob(row.settings);
    if (!named.ok) return await refuse(named.error);
    // the take could have been deleted, or replaced, since the claim: read again before anything is filed
    const { data: takeRow, error: takeErr } = await db
      .from("project_assets")
      .select("id,file_url,sha256,metadata_json")
      .eq("id", named.takeAssetId)
      .eq("user_id", row.user_id)
      .eq("project_id", jobProject)
      .maybeSingle();
    if (takeErr) return json(500, { ok: false, error: "asset_read_failed", message: takeErr.message });
    if (!takeRow) return await refuse("the take is no longer an asset of this project. Nothing was filed.");
    if (body.matte === undefined || body.matte === null) return await refuse("the worker sent no matte");
    const accepted = acceptTakeMatte(body.matte, { takeAssetId: named.takeAssetId, takeSha256: takeRowSha256(takeRow), options: named.options });
    if (!accepted.ok) return await refuse(accepted.error);
    const result = accepted.value;
    const paths = takeMattePaths(row.user_id, jobProject, row.id);

    const storedBytes = async (path: string): Promise<number | null> => {
      try {
        const { data: check, error: checkErr } = await db.storage.from(OUTPUT_BUCKET).createSignedUrl(path, 60);
        if (checkErr || !check) return null;
        const head = await fetch(check.signedUrl, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(15_000) });
        const total = head.ok ? totalBytesOf(head.status, head.headers.get("content-range"), head.headers.get("content-length")) : null;
        await head.body?.cancel().catch(() => {});
        return total;
      } catch {
        return null;
      }
    };
    const uploaded = [
      { what: "the matte", path: paths.matte, bytes: result.matte.bytes },
      ...paths.stills.map((s, i) => ({ what: `the ${s.label} still`, path: s.path, bytes: result.stills[i].bytes })),
    ];
    for (const file of uploaded) {
      const stored = await storedBytes(file.path);
      if (stored !== file.bytes) return await refuse(`${file.what} in Storage is ${stored === null ? "missing or of unknown size" : `${stored} bytes`}; the worker said ${file.bytes}`);
    }

    const fileAsset = async (path: string, insert: Record<string, unknown>): Promise<{ id: string } | { error: string }> => {
      // `complete` can be sent twice (an answer lost on the way back): the asset filed the first time is used again
      const { data: filed, error: filedErr } = await db.from("project_assets").select("id").eq("project_id", jobProject).eq("user_id", row.user_id).eq("file_url", path).order("created_at", { ascending: true }).limit(1);
      if (filedErr) return { error: filedErr.message };
      if (Array.isArray(filed) && typeof filed[0]?.id === "string") return { id: filed[0].id };
      // not on a shot, not selected, not approved: a matte is named by a take card by its id
      const { data: asset, error: assetErr } = await db.from("project_assets").insert({ project_id: jobProject, user_id: row.user_id, footage_role: "reference", origin: "edit", file_url: path, source_take_asset_id: named.takeAssetId, ...insert }).select("id").single();
      if (assetErr || !asset) return { error: assetErr?.message ?? "no asset row came back" };
      return { id: asset.id as string };
    };
    const takeName = String(takeRow.file_url ?? "").split("/").pop()?.slice(0, 80) ?? "";
    const meta = matteMetadata(result, { id: row.id, bucket: OUTPUT_BUCKET });
    const seconds = takeMatteSeconds(result);
    const matteAsset = await fileAsset(paths.matte, {
      asset_type: "edited_clip",
      parent_asset_id: named.takeAssetId,
      sha256: result.matte.sha256,
      size_bytes: result.matte.bytes,
      width: result.matte.width,
      height: result.matte.height,
      frame_count: result.matte.frames,
      fps: result.take.fps,
      duration_seconds: seconds,
      codec: result.matte.codec,
      notes: takeMatteNote(takeName, result),
      metadata_json: meta,
    });
    if ("error" in matteAsset) return json(500, { ok: false, error: "asset_failed", message: matteAsset.error });
    const frames = stillFrames(result.matte.frames);
    const stillOutputs: { label: string; frame: number; path: string; asset_id: string }[] = [];
    for (let i = 0; i < paths.stills.length; i++) {
      const still = result.stills[i];
      const made = await fileAsset(paths.stills[i].path, {
        asset_type: "reference_image",
        parent_asset_id: matteAsset.id,
        sha256: still.sha256,
        size_bytes: still.bytes,
        notes: `Matte check of ${takeName || "the take"}: frame ${frames[still.label]} of ${result.matte.frames}, the take on the left and its matte on the right ($0, on the Studio).`,
        metadata_json: { bucket: OUTPUT_BUCKET, sha256: still.sha256, bytes: still.bytes, still: still.label, frame: still.frame, matte_asset_id: matteAsset.id, source_take_asset_id: named.takeAssetId, method_id: meta.method_id, edit_render_id: row.id, side_by_side: "take | matte", cost_usd: 0 },
      });
      if ("error" in made) return json(500, { ok: false, error: "asset_failed", message: made.error });
      stillOutputs.push({ label: still.label, frame: still.frame, path: paths.stills[i].path, asset_id: made.id });
    }
    // the matte names its stills too, so a reader of the matte finds them
    const { error: metaErr } = await db.from("project_assets").update({ metadata_json: { ...meta, stills: stillOutputs } }).eq("id", matteAsset.id).eq("user_id", row.user_id);
    if (metaErr) return json(500, { ok: false, error: "asset_failed", message: metaErr.message });
    const assetIds = [matteAsset.id, ...stillOutputs.map((s) => s.asset_id)];
    const summary = takeMatteSummary(result);
    const previous = String(row.log_text ?? "");
    const { error } = await db
      .from("edit_renders")
      .update({
        status: "complete",
        progress: 1,
        output_bucket: OUTPUT_BUCKET,
        output_path: paths.matte,
        output_asset_id: matteAsset.id,
        output_asset_ids: assetIds,
        duration_seconds: seconds,
        log_text: `${previous}${previous ? "\n" : ""}${summary}`.slice(-8000),
        settings: { ...((row.settings as Record<string, unknown> | null) ?? {}), result: { matte_asset_id: matteAsset.id, still_asset_ids: stillOutputs.map((s) => s.asset_id), frames: result.matte.frames, take_frames: result.take.frames, width: result.matte.width, height: result.matte.height, take_sha256: result.take.sha256, take_verified: result.take.verified, matte_sha256: result.matte.sha256, max_size_used: result.settings.max_size_used, processing: result.settings.processing, seconds: result.seconds } },
        finished_at: new Date().toISOString(),
        error: null,
      })
      .eq("id", renderId);
    return json(error ? 500 : 200, { ok: !error, matteAssetId: matteAsset.id, assetIds, words: summary });
  }

  // A clip retime finishes with four files under the job's own folder: the slowed clip and three stills. The source and
  // the options are the row's own; the worker's record is held to them (acceptClipRetime). Each file is read back from
  // Storage for its size, then the clip is filed as a new video asset, unselected and unapproved, and the stills as
  // reference pictures under it. `complete` sent twice files nothing twice: an asset is found by its path first.
  if (body.action === "complete" && isClipRetime(row)) {
    const jobProject = (row.project_id as string) || "";
    const refuse = async (why: string) => {
      await failRow(renderId, `Failed. ${why}`);
      return json(400, { ok: false, error: "retime_not_accepted", message: why });
    };
    if (!serves(row.user_id) || !(await ownsProject(row.user_id, jobProject))) {
      await failRow(renderId, "this worker does not run jobs for this account or project");
      return json(403, { ok: false, error: "not_this_workers_job" });
    }
    const named = clipRetimeJob(row.settings);
    if (!named.ok) return await refuse(named.error);
    const { data: srcRow, error: srcErr } = await db
      .from("project_assets")
      .select("id,file_url,sha256,metadata_json")
      .eq("id", named.sourceAssetId)
      .eq("user_id", row.user_id)
      .eq("project_id", jobProject)
      .maybeSingle();
    if (srcErr) return json(500, { ok: false, error: "asset_read_failed", message: srcErr.message });
    if (!srcRow) return await refuse("the source clip is no longer an asset of this project. Nothing was filed.");
    if (body.retime === undefined || body.retime === null) return await refuse("the worker sent no retime");
    const accepted = acceptClipRetime(body.retime, { sourceAssetId: named.sourceAssetId, sourceSha256: sourceRowSha256(srcRow), options: named.options });
    if (!accepted.ok) return await refuse(accepted.error);
    const result = accepted.value;
    const paths = clipRetimePaths(row.user_id, jobProject, row.id);

    const storedBytes = async (path: string): Promise<number | null> => {
      try {
        const { data: check, error: checkErr } = await db.storage.from(OUTPUT_BUCKET).createSignedUrl(path, 60);
        if (checkErr || !check) return null;
        const head = await fetch(check.signedUrl, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(15_000) });
        const total = head.ok ? totalBytesOf(head.status, head.headers.get("content-range"), head.headers.get("content-length")) : null;
        await head.body?.cancel().catch(() => {});
        return total;
      } catch {
        return null;
      }
    };
    const uploaded = [
      { what: "the slowed clip", path: paths.clip, bytes: result.clip.bytes },
      ...paths.stills.map((s, i) => ({ what: `the ${s.label} still`, path: s.path, bytes: result.stills[i].bytes })),
    ];
    for (const file of uploaded) {
      const stored = await storedBytes(file.path);
      if (stored !== file.bytes) return await refuse(`${file.what} in Storage is ${stored === null ? "missing or of unknown size" : `${stored} bytes`}; the worker said ${file.bytes}`);
    }

    const fileAsset = async (path: string, insert: Record<string, unknown>): Promise<{ id: string } | { error: string }> => {
      const { data: filed, error: filedErr } = await db.from("project_assets").select("id").eq("project_id", jobProject).eq("user_id", row.user_id).eq("file_url", path).order("created_at", { ascending: true }).limit(1);
      if (filedErr) return { error: filedErr.message };
      if (Array.isArray(filed) && typeof filed[0]?.id === "string") return { id: filed[0].id };
      // not selected, not approved: a draft for a person to judge
      const { data: asset, error: assetErr } = await db.from("project_assets").insert({ project_id: jobProject, user_id: row.user_id, footage_role: "reference", origin: "edit", file_url: path, ...insert }).select("id").single();
      if (assetErr || !asset) return { error: assetErr?.message ?? "no asset row came back" };
      return { id: asset.id as string };
    };
    const srcName = String(srcRow.file_url ?? "").split("/").pop()?.slice(0, 80) ?? "";
    const meta = retimeMetadata(result, { id: row.id, bucket: OUTPUT_BUCKET });
    const seconds = clipRetimeSeconds(result);
    const clipAsset = await fileAsset(paths.clip, {
      asset_type: "edited_clip",
      parent_asset_id: named.sourceAssetId,
      sha256: result.clip.sha256,
      size_bytes: result.clip.bytes,
      width: result.clip.width,
      height: result.clip.height,
      frame_count: result.clip.frames,
      fps: result.clip.fps,
      duration_seconds: seconds,
      codec: result.clip.codec,
      notes: clipRetimeNote(srcName, result),
      metadata_json: meta,
    });
    if ("error" in clipAsset) return json(500, { ok: false, error: "asset_failed", message: clipAsset.error });
    const frames = retimeStillFrames(result.clip.frames);
    const stillOutputs: { label: string; frame: number; path: string; asset_id: string }[] = [];
    for (let i = 0; i < paths.stills.length; i++) {
      const still = result.stills[i];
      const made = await fileAsset(paths.stills[i].path, {
        asset_type: "reference_image",
        parent_asset_id: clipAsset.id,
        sha256: still.sha256,
        size_bytes: still.bytes,
        notes: `Retime check of ${srcName || "the clip"}: frame ${frames[still.label]} of ${result.clip.frames} at ${result.settings.speed}x speed ($0, on the Studio).`,
        metadata_json: { bucket: OUTPUT_BUCKET, sha256: still.sha256, bytes: still.bytes, still: still.label, frame: still.frame, retime_asset_id: clipAsset.id, source_asset_id: named.sourceAssetId, method_id: meta.method_id, edit_render_id: row.id, cost_usd: 0 },
      });
      if ("error" in made) return json(500, { ok: false, error: "asset_failed", message: made.error });
      stillOutputs.push({ label: still.label, frame: still.frame, path: paths.stills[i].path, asset_id: made.id });
    }
    const { error: metaErr } = await db.from("project_assets").update({ metadata_json: { ...meta, stills: stillOutputs } }).eq("id", clipAsset.id).eq("user_id", row.user_id);
    if (metaErr) return json(500, { ok: false, error: "asset_failed", message: metaErr.message });
    const assetIds = [clipAsset.id, ...stillOutputs.map((s) => s.asset_id)];
    const summary = clipRetimeSummary(result);
    const previous = String(row.log_text ?? "");
    const { error } = await db
      .from("edit_renders")
      .update({
        status: "complete",
        progress: 1,
        output_bucket: OUTPUT_BUCKET,
        output_path: paths.clip,
        output_asset_id: clipAsset.id,
        output_asset_ids: assetIds,
        duration_seconds: seconds,
        log_text: `${previous}${previous ? "\n" : ""}${summary}`.slice(-8000),
        settings: { ...((row.settings as Record<string, unknown> | null) ?? {}), result: { retime_asset_id: clipAsset.id, still_asset_ids: stillOutputs.map((s) => s.asset_id), frames: result.clip.frames, source_frames: result.source.frames, fps: result.clip.fps, speed: result.settings.speed, method: result.settings.method, width: result.clip.width, height: result.clip.height, source_sha256: result.source.sha256, source_verified: result.source.verified, clip_sha256: result.clip.sha256, seconds: result.seconds } },
        finished_at: new Date().toISOString(),
        error: null,
      })
      .eq("id", renderId);
    return json(error ? 500 : 200, { ok: !error, retimeAssetId: clipAsset.id, assetIds, words: summary });
  }

  // A headless render finishes with a zip of the output folder and a log. The zip is filed as a project asset.
  if (body.action === "complete" && isHeadlessRender(row)) {
    const jobProject = (row.project_id as string) || "";
    const refuse = async (why: string) => {
      await failRow(renderId, `Failed. ${why}`);
      return json(400, { ok: false, error: "headless_not_accepted", message: why });
    };
    if (!serves(row.user_id) || !(await ownsProject(row.user_id, jobProject))) {
      await failRow(renderId, "this worker does not run jobs for this account or project");
      return json(403, { ok: false, error: "not_this_workers_job" });
    }
    const named = headlessRenderJob(row.settings);
    if (!named.ok) return await refuse(named.error);
    if (body.headless === undefined || body.headless === null) return await refuse("the worker sent no headless render");
    const accepted = acceptHeadlessRender(body.headless);
    if (!accepted.ok) return await refuse(accepted.error);
    const result = accepted.value;
    const paths = headlessRenderPaths(row.user_id, jobProject, row.id);
    const storedBytes = async (path: string): Promise<number | null> => {
      try {
        const { data: check, error: checkErr } = await db.storage.from(OUTPUT_BUCKET).createSignedUrl(path, 60);
        if (checkErr || !check) return null;
        const head = await fetch(check.signedUrl, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(15_000) });
        const total = head.ok ? totalBytesOf(head.status, head.headers.get("content-range"), head.headers.get("content-length")) : null;
        await head.body?.cancel().catch(() => {});
        return total;
      } catch {
        return null;
      }
    };
    const zipBytes = await storedBytes(paths.zip);
    if (zipBytes !== result.zip.bytes) return await refuse(`the zip in Storage is ${zipBytes === null ? "missing or of unknown size" : `${zipBytes} bytes`}; the worker said ${result.zip.bytes}`);
    if (result.log) {
      const logBytes = await storedBytes(paths.log);
      if (logBytes !== result.log.bytes) return await refuse("the log in Storage is missing or of a different size");
    }
    const { data: existing } = await db.from("project_assets").select("id").eq("project_id", jobProject).eq("user_id", row.user_id).eq("file_url", paths.zip).order("created_at", { ascending: true }).limit(1);
    let assetId = Array.isArray(existing) && typeof existing[0]?.id === "string" ? existing[0].id as string : null;
    if (!assetId) {
      const { data: asset, error: assetErr } = await db.from("project_assets").insert({
        project_id: jobProject,
        user_id: row.user_id,
        asset_type: "other",
        footage_role: "reference",
        origin: "edit",
        file_url: paths.zip,
        sha256: result.zip.sha256,
        size_bytes: result.zip.bytes,
        notes: `Headless Blender render on the cloud worker ($0, not selected). Files: ${result.files.slice(0, 20).join(", ")}`,
        metadata_json: { bucket: OUTPUT_BUCKET, sha256: result.zip.sha256, bytes: result.zip.bytes, method_id: "headless-render", edit_render_id: row.id, files: result.files, cost_usd: 0 },
      }).select("id").single();
      if (assetErr || !asset) return json(500, { ok: false, error: "asset_failed", message: assetErr?.message ?? "no asset row came back" });
      assetId = asset.id as string;
    }
    const summary = `headless render: ${result.files.length} files, ${result.zip.bytes} bytes, ${result.seconds} s`;
    const previous = String(row.log_text ?? "");
    const { error } = await db
      .from("edit_renders")
      .update({
        status: "complete",
        progress: 1,
        output_bucket: OUTPUT_BUCKET,
        output_path: paths.zip,
        output_asset_id: assetId,
        output_asset_ids: [assetId],
        duration_seconds: result.seconds,
        log_text: `${previous}${previous ? "\n" : ""}${summary}`.slice(-8000),
        settings: { ...((row.settings as Record<string, unknown> | null) ?? {}), result: { zip_asset_id: assetId, zip_sha256: result.zip.sha256, zip_bytes: result.zip.bytes, files: result.files, seconds: result.seconds, log_path: result.log ? paths.log : null } },
        finished_at: new Date().toISOString(),
        error: null,
      })
      .eq("id", renderId);
    return json(error ? 500 : 200, { ok: !error, zipAssetId: assetId, words: summary });
  }

  // A front-view relief build finishes with a profile and one file, the report sheet. The subject and its takes are the
  // row's own; the worker's body supplies only the measurement, range-checked, and the sheet's hash and size. The
  // sheet is looked for in Storage at the path this API signed, and has to be the size the worker says it uploaded.
  if (body.action === "complete" && isSubject3dBuild(row)) {
    const jobProject = (row.project_id as string) || "";
    const refuse = async (why: string) => {
      await failRow(renderId, `Failed. ${why}`);
      await failSubject(row, why);
      return json(400, { ok: false, error: "subject_not_accepted", message: why });
    };
    if (!serves(row.user_id) || !(await ownsProject(row.user_id, jobProject))) {
      await failRow(renderId, "this worker does not run jobs for this account or project");
      await failSubject(row, "this worker does not run jobs for this account or project");
      return json(403, { ok: false, error: "not_this_workers_job" });
    }
    const named = subject3dAssets(row.settings);
    if (!named.ok) return await refuse(named.error);
    if (body.subject === undefined || body.subject === null) return await refuse("the worker sent no subject");
    const accepted = acceptSubject3d(body.subject, named);
    if (!accepted.ok) return await refuse(accepted.error);
    // the subject could have been deleted, or the row edited, since the claim: read again before anything is filed
    const { data: subject, error: subjectErr } = await db
      .from("subjects_3d")
      .select("id,name,status,front_asset_id,view_asset_ids,build_render_id,report_asset_id")
      .eq("id", named.subjectId)
      .eq("user_id", row.user_id)
      .eq("project_id", jobProject)
      .maybeSingle();
    if (subjectErr) return json(500, { ok: false, error: "subject_read_failed", message: subjectErr.message });
    const path = subjectSheetPath(row.user_id, jobProject, named.subjectId);
    // `complete` sent again after the subject was filled in but before the job row was closed (the last write
    // failed, or its answer was lost): the subject is this job's and is ready, so only the job row is closed.
    // Nothing is measured, filed or overwritten a second time.
    if (subject?.status === "ready" && typeof subject.build_render_id === "string" && subject.build_render_id.toLowerCase() === String(row.id).toLowerCase()) {
      const { error } = await db
        .from("edit_renders")
        .update({ status: "complete", progress: 1, output_bucket: OUTPUT_BUCKET, output_path: path, output_asset_id: subject.report_asset_id ?? null, finished_at: new Date().toISOString(), error: null })
        .eq("id", renderId);
      return json(error ? 500 : 200, { ok: !error, subjectId: named.subjectId, assetId: subject.report_asset_id ?? null, path, already: true });
    }
    const bound = subjectMatchesJob(subject, row.id, named);
    if (!bound.ok) return await refuse(bound.error);

    const { data: check, error: checkErr } = await db.storage.from(OUTPUT_BUCKET).createSignedUrl(path, 60);
    if (checkErr || !check) return json(400, { ok: false, error: "upload_missing" });
    const head = await fetch(check.signedUrl, { headers: { Range: "bytes=0-0" } });
    const stored = head.ok ? totalBytesOf(head.status, head.headers.get("content-range"), head.headers.get("content-length")) : null;
    await head.body?.cancel().catch(() => {});
    if (!head.ok) return json(400, { ok: false, error: "upload_missing", status: head.status });
    if (stored !== accepted.value.sheet.bytes) {
      return await refuse(`the report sheet in Storage is ${stored === null ? "of unknown size" : `${stored} bytes`}; the worker said ${accepted.value.sheet.bytes}`);
    }

    const result = accepted.value;
    const sheetMeta = {
      bucket: OUTPUT_BUCKET,
      sha256: result.sheet.sha256,
      bytes: result.sheet.bytes,
      subject_id: named.subjectId,
      method_id: SUBJECT_3D_METHOD,
      edit_render_id: row.id,
      cost_usd: 0,
    };
    const sheetNote = `Front-view relief report sheet${bound.name ? `: ${bound.name}` : ""} ($0, measured from his takes on the Studio)`;
    // `complete` can be sent twice (an answer lost on the way back): the sheet filed the first time is used again
    const { data: filed, error: filedErr } = await db
      .from("project_assets")
      .select("id")
      .eq("project_id", jobProject)
      .eq("user_id", row.user_id)
      .eq("file_url", path)
      .order("created_at", { ascending: true })
      .limit(1);
    if (filedErr) return json(500, { ok: false, error: "asset_failed", message: filedErr.message });
    let assetId: string | null = Array.isArray(filed) && typeof filed[0]?.id === "string" ? filed[0].id : null;
    if (assetId) {
      const { error: metaErr } = await db
        .from("project_assets")
        .update({ sha256: result.sheet.sha256, size_bytes: result.sheet.bytes, notes: sheetNote, metadata_json: sheetMeta })
        .eq("id", assetId);
      if (metaErr) return json(500, { ok: false, error: "asset_failed", message: metaErr.message });
    } else {
      const { data: asset, error: assetErr } = await db
        .from("project_assets")
        .insert({
          project_id: jobProject,
          user_id: row.user_id,
          // a picture to read, not a take and not a shot's media: no shot, no duration
          asset_type: "reference_image",
          footage_role: "reference",
          file_url: path,
          sha256: result.sheet.sha256,
          size_bytes: result.sheet.bytes,
          notes: sheetNote,
          metadata_json: sheetMeta,
        })
        .select("id")
        .single();
      if (assetErr || !asset) return json(500, { ok: false, error: "asset_failed", message: assetErr?.message ?? "no asset row came back" });
      assetId = asset.id as string;
    }

    const now = new Date().toISOString();
    const { data: ready, error: readyErr } = await db
      .from("subjects_3d")
      .update({
        status: "ready",
        profile: result.profile,
        // the per-take records are kept with the report; the checked ones win over anything the report calls `views`
        report: { ...result.report, views: result.views },
        report_asset_id: assetId,
        error: null,
        updated_at: now,
      })
      .eq("id", named.subjectId)
      .eq("user_id", row.user_id)
      .eq("build_render_id", row.id)
      .select("id");
    if (readyErr) return json(500, { ok: false, error: "subject_write_failed", message: readyErr.message });
    if (!Array.isArray(ready) || ready.length !== 1) return await refuse("the subject was deleted while it was being built");

    const summary = subject3dSummary(bound.name.slice(0, 80), result);
    const previous = String(row.log_text ?? "");
    const { error } = await db
      .from("edit_renders")
      .update({
        status: "complete",
        progress: 1,
        output_bucket: OUTPUT_BUCKET,
        output_path: path,
        output_asset_id: assetId,
        log_text: `${previous}${previous ? "\n" : ""}${summary}`.slice(-8000),
        settings: { ...((row.settings as Record<string, unknown> | null) ?? {}), result: { subject_id: named.subjectId, views: result.views.length, sheet_sha256: result.sheet.sha256 } },
        finished_at: now,
        error: null,
      })
      .eq("id", renderId);
    return json(error ? 500 : 200, { ok: !error, subjectId: named.subjectId, assetId, path, views: result.views.length });
  }

  // A set build finishes with a report and files: the scene, the report, a still per view, a clip per orbit. The
  // set and its plan are the row's own; the worker's body supplies only counts, checked against the plan, and each
  // file's hash and size. Every file is looked for in Storage at the path this API signed and has to be the size
  // the worker says it uploaded. Whether the set is complete is worked out here from the counts.
  if (body.action === "complete" && isSetBuild(row)) {
    const jobProject = (row.project_id as string) || "";
    const refuse = async (why: string) => {
      await failRow(renderId, `Failed. ${why}`);
      await failSet(row, why);
      return json(400, { ok: false, error: "set_not_accepted", message: why });
    };
    if (!serves(row.user_id) || !(await ownsProject(row.user_id, jobProject))) {
      await failRow(renderId, "this worker does not run jobs for this account or project");
      await failSet(row, "this worker does not run jobs for this account or project");
      return json(403, { ok: false, error: "not_this_workers_job" });
    }
    const named = setBuildJob(row.settings);
    if (!named.ok) return await refuse(named.error);
    // the set could have been deleted, or its plan saved again, since the claim: read again before anything is filed
    const { data: set, error: setErr } = await db
      .from("built_sets")
      .select("id,name,status,plan,plan_revision,last_job_id,built_revision,blend_path,report")
      .eq("id", named.setId)
      .eq("user_id", row.user_id)
      .eq("project_id", jobProject)
      .maybeSingle();
    if (setErr) return json(500, { ok: false, error: "set_read_failed", message: setErr.message });
    // `complete` sent again after the set was filled in but before the job row was closed: only the job row is
    // closed. Nothing is counted, filed or overwritten a second time.
    if (setAlreadyFiled(set, row.id, named)) {
      const ids = ((set?.report as { outputs?: { asset_ids?: unknown } } | null)?.outputs?.asset_ids ?? []) as unknown;
      const assetIds = Array.isArray(ids) ? ids.filter((v): v is string => typeof v === "string" && UUID.test(v)) : [];
      const { error } = await db
        .from("edit_renders")
        .update({ status: "complete", progress: 1, output_bucket: OUTPUT_BUCKET, output_path: set?.blend_path as string, output_asset_id: assetIds[0] ?? null, output_asset_ids: assetIds, finished_at: new Date().toISOString(), error: null })
        .eq("id", renderId);
      return json(error ? 500 : 200, { ok: !error, setId: named.setId, status: set?.status, already: true });
    }
    const bound = setMatchesJob(set, row.id, named);
    if (!bound.ok) return await refuse(bound.error);
    if (body.set === undefined || body.set === null) return await refuse("the worker sent no set");
    const accepted = acceptSetBuild(body.set, bound.plan);
    if (!accepted.ok) return await refuse(accepted.error);
    const result = accepted.value;
    const paths = setBuildPaths(row.user_id, jobProject, named.setId, row.id, bound.plan);

    const storedBytes = async (path: string): Promise<number | null> => {
      const { data: check, error: checkErr } = await db.storage.from(OUTPUT_BUCKET).createSignedUrl(path, 60);
      if (checkErr || !check) return null;
      const head = await fetch(check.signedUrl, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(15_000) });
      const total = head.ok ? totalBytesOf(head.status, head.headers.get("content-range"), head.headers.get("content-length")) : null;
      await head.body?.cancel().catch(() => {});
      return total;
    };
    const uploaded: { what: string; path: string; bytes: number }[] = [
      { what: "the scene file", path: paths.blend, bytes: result.files.blend.bytes },
      { what: "the report file", path: paths.report, bytes: result.files.report.bytes },
      ...paths.views.map((v, i) => ({ what: `the still for view ${v.name}`, path: v.path, bytes: result.files.views[i].bytes })),
      ...paths.orbits.map((o, i) => ({ what: `the clip for orbit ${o.name}`, path: o.path, bytes: result.files.orbits[i].bytes })),
    ];
    for (const file of uploaded) {
      let stored: number | null = null;
      try {
        stored = await storedBytes(file.path);
      } catch {
        stored = null;
      }
      if (stored !== file.bytes) return await refuse(`${file.what} in Storage is ${stored === null ? "missing or of unknown size" : `${stored} bytes`}; the worker said ${file.bytes}`);
    }

    // The stills and clips are filed as project assets, so they show in the project like any other review file.
    // They are check pictures of a set: not a take, not a shot's media, not selected and not approved.
    const setName = bound.name.slice(0, 80);
    const size = named.preview ? "preview size" : "full size";
    const fileAsset = async (path: string, insert: Record<string, unknown>): Promise<{ id: string } | { error: string }> => {
      // `complete` can be sent twice (an answer lost on the way back): the asset filed the first time is used again
      const { data: filed, error: filedErr } = await db.from("project_assets").select("id").eq("project_id", jobProject).eq("user_id", row.user_id).eq("file_url", path).order("created_at", { ascending: true }).limit(1);
      if (filedErr) return { error: filedErr.message };
      if (Array.isArray(filed) && typeof filed[0]?.id === "string") return { id: filed[0].id };
      const { data: asset, error: assetErr } = await db.from("project_assets").insert({ project_id: jobProject, user_id: row.user_id, footage_role: "reference", file_url: path, ...insert }).select("id").single();
      if (assetErr || !asset) return { error: assetErr?.message ?? "no asset row came back" };
      return { id: asset.id as string };
    };
    const metaOf = (file: { sha256: string; bytes: number }, extra: Record<string, unknown>) => ({
      bucket: OUTPUT_BUCKET,
      sha256: file.sha256,
      bytes: file.bytes,
      set_id: named.setId,
      plan_revision: named.planRevision,
      preview: named.preview,
      method_id: SET_BUILD_METHOD,
      edit_render_id: row.id,
      review_draft: true,
      cost_usd: 0,
      ...extra,
    });
    const viewOutputs: { name: string; path: string; asset_id: string }[] = [];
    for (let i = 0; i < paths.views.length; i++) {
      const file = result.files.views[i];
      const made = await fileAsset(paths.views[i].path, {
        asset_type: "reference_image",
        sha256: file.sha256,
        size_bytes: file.bytes,
        notes: `Built set check still: ${setName || "a set"}, view ${file.name}, plan revision ${named.planRevision}, ${size} ($0, rendered on the Studio, not judged)`,
        metadata_json: metaOf(file, { view: file.name }),
      });
      if ("error" in made) return json(500, { ok: false, error: "asset_failed", message: made.error });
      viewOutputs.push({ name: file.name, path: paths.views[i].path, asset_id: made.id });
    }
    const orbitOutputs: { name: string; path: string; asset_id: string; frames: number }[] = [];
    for (let i = 0; i < paths.orbits.length; i++) {
      const file = result.files.orbits[i];
      const seconds = file.frames / ORBIT_FPS;
      const made = await fileAsset(paths.orbits[i].path, {
        asset_type: "edited_clip",
        sha256: file.sha256,
        size_bytes: file.bytes,
        duration_seconds: seconds,
        notes: `Built set check clip: ${setName || "a set"}, orbit ${file.name}, plan revision ${named.planRevision}, ${size}, silent ($0, rendered on the Studio, not judged)`,
        metadata_json: metaOf(file, { orbit: file.name, duration_seconds: seconds }),
      });
      if ("error" in made) return json(500, { ok: false, error: "asset_failed", message: made.error });
      orbitOutputs.push({ name: file.name, path: paths.orbits[i].path, asset_id: made.id, frames: file.frames });
    }
    const assetIds = [...orbitOutputs, ...viewOutputs].map((o) => o.asset_id);

    const now = new Date().toISOString();
    const status = result.complete ? "complete" : "incomplete";
    const report = {
      ...result.report,
      outputs: {
        bucket: OUTPUT_BUCKET,
        blend: { path: paths.blend, ...result.files.blend },
        report: { path: paths.report, ...result.files.report },
        views: viewOutputs,
        orbits: orbitOutputs,
        asset_ids: assetIds,
        preview: named.preview,
        job_id: row.id,
      },
    };
    const { data: done, error: doneErr } = await db
      .from("built_sets")
      .update({ status, blend_path: paths.blend, report, built_revision: named.planRevision, error: null, updated_at: now })
      .eq("id", named.setId)
      .eq("user_id", row.user_id)
      .eq("last_job_id", row.id)
      .eq("plan_revision", named.planRevision)
      .select("id");
    if (doneErr) return json(500, { ok: false, error: "set_write_failed", message: doneErr.message });
    if (!Array.isArray(done) || done.length !== 1) return await refuse("the plan was saved again, or the set was deleted, while it was being built. Build the set again.");

    const summary = setBuildSummary(setName, result);
    const previous = String(row.log_text ?? "");
    const { error } = await db
      .from("edit_renders")
      .update({
        status: "complete",
        progress: 1,
        output_bucket: OUTPUT_BUCKET,
        // the orbit clip is what a person plays; a set with no orbit shows its first still; with neither, the scene file
        output_path: orbitOutputs[0]?.path ?? viewOutputs[0]?.path ?? paths.blend,
        output_asset_id: assetIds[0] ?? null,
        output_asset_ids: assetIds,
        log_text: `${previous}${previous ? "\n" : ""}${summary}`.slice(-8000),
        settings: { ...((row.settings as Record<string, unknown> | null) ?? {}), result: { set_id: named.setId, status, void_pixels: result.voidPixels, frames: result.frames, blend_sha256: result.files.blend.sha256 } },
        finished_at: now,
        error: null,
      })
      .eq("id", renderId);
    return json(error ? 500 : 200, { ok: !error, setId: named.setId, status, complete: result.complete, words: result.words, blendPath: paths.blend, assetIds });
  }

  // A MASK-IN's result is a clip, a report and five stills under the job's own folder. The report is held to the
  // guide's own spec and the mask-in's own row, both read again (acceptMaskIn), and it has to carry the proof at
  // 0. Each file is read back from Storage for its size. Then the mask-in's own row is written to BEFORE anything
  // is filed (a row that was deleted, or handed to another job, stops here with nothing filed), the clip and
  // stills are filed on the guide's shot as reference (not a take, not selected, not judged), and the row is
  // filled in. If the row goes in the moment the files are being filed, the refusal says what was left on the shot.
  if (body.action === "complete" && isMaskIn(row)) {
    const jobProject = (row.project_id as string) || "";
    const refuse = async (why: string) => {
      await failRow(renderId, `Failed. ${why}`);
      await failMaskIn(row, why);
      return json(400, { ok: false, error: "mask_in_not_accepted", message: why });
    };
    if (!serves(row.user_id) || !(await ownsProject(row.user_id, jobProject))) {
      await failRow(renderId, "this worker does not run jobs for this account or project");
      await failMaskIn(row, "this worker does not run jobs for this account or project");
      return json(403, { ok: false, error: "not_this_workers_job" });
    }
    const named = maskInJob(row.settings);
    if (!named.ok) return await refuse(named.error);
    // the mask-in could have been deleted since the claim: read again before anything is filed
    const { data: mask, error: maskErr } = await db
      .from("mask_ins")
      .select("id,status,job_id,guide_id,shot_id,spec_revision,plate_asset_id,options,clip_path,report")
      .eq("id", named.maskInId)
      .eq("user_id", row.user_id)
      .eq("project_id", jobProject)
      .maybeSingle();
    if (maskErr) return json(500, { ok: false, error: "mask_in_read_failed", message: maskErr.message });
    // `complete` sent again after the mask-in was filled in but before the job row was closed: only the job row
    // is closed. Nothing is counted, filed or overwritten a second time.
    if (maskInAlreadyFiled(mask, row.id)) {
      const ids = ((mask?.report as { outputs?: { asset_ids?: unknown } } | null)?.outputs?.asset_ids ?? []) as unknown;
      const assetIds = Array.isArray(ids) ? ids.filter((v): v is string => typeof v === "string" && UUID.test(v)) : [];
      const { error } = await db
        .from("edit_renders")
        .update({ status: "complete", progress: 1, output_bucket: OUTPUT_BUCKET, output_path: mask?.clip_path as string, output_asset_id: assetIds[0] ?? null, output_asset_ids: assetIds, finished_at: new Date().toISOString(), error: null })
        .eq("id", renderId);
      return json(error ? 500 : 200, { ok: !error, maskInId: named.maskInId, status: "complete", already: true });
    }
    const bound = maskInMatchesJob(mask, row.id);
    if (!bound.ok) return await refuse(bound.error);
    // the guide could have been saved again, or deleted, while the job ran: it has to be the spec the job was handed
    const { data: guide, error: guideErr } = await db
      .from("shot_guides")
      .select("id,name,spec,spec_revision,shot_id")
      .eq("id", bound.guideId)
      .eq("user_id", row.user_id)
      .eq("project_id", jobProject)
      .maybeSingle();
    if (guideErr) return json(500, { ok: false, error: "guide_read_failed", message: guideErr.message });
    const from = guideForMaskIn(guide, bound);
    if (!from.ok) return await refuse(from.error);
    const { data: shot, error: shotErr } = await db.from("shots").select("id").eq("id", bound.shotId).eq("user_id", row.user_id).eq("project_id", jobProject).maybeSingle();
    if (shotErr) return json(500, { ok: false, error: "shot_read_failed", message: shotErr.message });
    if (!shot) return await refuse("the shot this mask-in is for was not found in this project: it may have been deleted");
    if (body.maskIn === undefined || body.maskIn === null) return await refuse("the worker sent no mask-in");
    // a shadow and a relight are held to the sun of the set's plan as it is now, and a match to the set's light
    // record as it is now, both read again: what the job was handed
    let builtSet: unknown = null;
    if (maskInNeedsSet(bound.options)) {
      const setId = ((from.spec.set as { id?: unknown } | undefined)?.id as string) ?? "";
      const { data: set, error: setErr } = await db.from("built_sets").select("id,name,plan,plan_revision,light_match").eq("id", setId).eq("user_id", row.user_id).eq("project_id", jobProject).maybeSingle();
      if (setErr) return json(500, { ok: false, error: "set_read_failed", message: setErr.message });
      builtSet = set;
    }
    const scene = maskInSceneSet(builtSet as Parameters<typeof maskInSceneSet>[0], from.spec, bound);
    if (!scene.ok) return await refuse(scene.error);
    const accepted = acceptMaskIn(body.maskIn, from.spec, { ...bound, options: scene.options, sun: scene.sun, match: scene.match });
    if (!accepted.ok) return await refuse(accepted.error);
    const result = accepted.value;
    const paths = maskInPaths(row.user_id, jobProject, bound.guideId, row.id, result.frames);

    const storedBytes = async (path: string): Promise<number | null> => {
      const { data: check, error: checkErr } = await db.storage.from(OUTPUT_BUCKET).createSignedUrl(path, 60);
      if (checkErr || !check) return null;
      const head = await fetch(check.signedUrl, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(15_000) });
      const total = head.ok ? totalBytesOf(head.status, head.headers.get("content-range"), head.headers.get("content-length")) : null;
      await head.body?.cancel().catch(() => {});
      return total;
    };
    const uploaded: { what: string; path: string; bytes: number }[] = [
      { what: "the mask-in's clip", path: paths.clip, bytes: result.files.clip.bytes },
      { what: "the report file", path: paths.report, bytes: result.files.report.bytes },
      ...paths.stills.map((s, i) => ({ what: `the ${s.label} still`, path: s.path, bytes: result.files.stills[i].bytes })),
    ];
    for (const file of uploaded) {
      let stored: number | null = null;
      try {
        stored = await storedBytes(file.path);
      } catch {
        stored = null;
      }
      if (stored !== file.bytes) return await refuse(`${file.what} in Storage is ${stored === null ? "missing or of unknown size" : `${stored} bytes`}; the worker said ${file.bytes}`);
    }

    // The mask-in's row, written to before a file is filed on the shot. It names this job and is waiting or
    // rendering, or nothing is filed: a row deleted since the claim cannot leave a clip and stills on the shot.
    const { data: holding, error: holdingErr } = await db
      .from("mask_ins")
      .update({ status: "rendering", error: null, updated_at: new Date().toISOString() })
      .eq("id", named.maskInId)
      .eq("user_id", row.user_id)
      .eq("job_id", row.id)
      .in("status", ["queued", "rendering"])
      .select("id");
    if (holdingErr) return json(500, { ok: false, error: "mask_in_write_failed", message: holdingErr.message });
    if (!Array.isArray(holding) || holding.length !== 1) return await refuse("the mask-in was deleted, or handed to another job, while it was being rendered. Nothing was filed. Queue it again.");

    const guideName = from.name.slice(0, 80);
    const fileAsset = async (path: string, insert: Record<string, unknown>): Promise<{ id: string } | { error: string }> => {
      // `complete` can be sent twice (an answer lost on the way back): the asset filed the first time is used again
      const { data: filed, error: filedErr } = await db.from("project_assets").select("id").eq("project_id", jobProject).eq("user_id", row.user_id).eq("file_url", path).order("created_at", { ascending: true }).limit(1);
      if (filedErr) return { error: filedErr.message };
      if (Array.isArray(filed) && typeof filed[0]?.id === "string") return { id: filed[0].id };
      // on the shot, as reference: it shows on the shot's board and is never the shot's selected take
      const { data: asset, error: assetErr } = await db.from("project_assets").insert({ project_id: jobProject, user_id: row.user_id, footage_role: "reference", shot_id: bound.shotId, file_url: path, ...insert }).select("id").single();
      if (assetErr || !asset) return { error: assetErr?.message ?? "no asset row came back" };
      return { id: asset.id as string };
    };
    const metaOf = (file: { sha256: string; bytes: number }, extra: Record<string, unknown>) => ({
      bucket: OUTPUT_BUCKET,
      sha256: file.sha256,
      bytes: file.bytes,
      mask_in_id: named.maskInId,
      guide_id: bound.guideId,
      spec_revision: bound.specRevision,
      shot_id: bound.shotId,
      plate_asset_id: bound.plateAssetId,
      take_asset_id: from.person.take_asset_id,
      matte_asset_id: from.person.matte_asset_id,
      method_id: MASK_IN_METHOD,
      edit_render_id: row.id,
      review_draft: true,
      mask_in: true,
      proof_levels: 0,
      cost_usd: 0,
      ...extra,
    });
    const seconds = result.frames / GUIDE_FPS;
    const clipAsset = await fileAsset(paths.clip, {
      asset_type: "edited_clip",
      sha256: result.files.clip.sha256,
      size_bytes: result.files.clip.bytes,
      duration_seconds: seconds,
      notes: maskInNote(guideName, "clip, silent", result),
      metadata_json: metaOf(result.files.clip, { duration_seconds: seconds, frames: result.frames, width: result.width, height: result.height }),
    });
    if ("error" in clipAsset) return json(500, { ok: false, error: "asset_failed", message: clipAsset.error });
    const stillOutputs: { label: string; frame: number; path: string; asset_id: string }[] = [];
    for (let i = 0; i < paths.stills.length; i++) {
      const file = result.files.stills[i];
      const made = await fileAsset(paths.stills[i].path, {
        asset_type: "reference_image",
        sha256: file.sha256,
        size_bytes: file.bytes,
        notes: maskInNote(
          guideName,
          file.label === "head_closest"
            ? `his head at the closest frame, frame ${file.frame}, cut from the frame and not resized`
            : file.label === "head_outline_touched"
              ? `his head at the closest frame, frame ${file.frame}, with every pixel the outline step touched marked magenta (a check picture, not a frame of the clip)`
              : `still, frame ${file.frame}`,
          result,
        ),
        metadata_json: metaOf(file, { still: file.label, frame: file.frame }),
      });
      if ("error" in made) return json(500, { ok: false, error: "asset_failed", message: made.error });
      stillOutputs.push({ label: file.label, frame: file.frame, path: paths.stills[i].path, asset_id: made.id });
    }
    // The song review copy, when the worker made one: a second clip beside the silent one. Whatever happens here,
    // the job completes. The shot is the mask-in row's.
    const songCopy =
      body.songCopy !== undefined && body.songCopy !== null
        ? await fileSongCopy(db, { id: row.id, userId: row.user_id, projectId: jobProject, settings: { ...((row.settings as Record<string, unknown> | null) ?? {}), shot_id: bound.shotId } }, body.songCopy, clipAsset.id, {
            bucket: OUTPUT_BUCKET,
            storedBytes: async (songPath) => {
              try {
                return await storedBytes(songPath);
              } catch {
                return null;
              }
            },
          })
        : { assetId: null, line: null };
    const assetIds = [clipAsset.id, ...(songCopy.assetId ? [songCopy.assetId] : []), ...stillOutputs.map((s) => s.asset_id)];

    const now = new Date().toISOString();
    const report = {
      ...result.report,
      outputs: {
        bucket: OUTPUT_BUCKET,
        clip: { path: paths.clip, asset_id: clipAsset.id, ...result.files.clip },
        report: { path: paths.report, ...result.files.report },
        stills: stillOutputs,
        song_copy_asset_id: songCopy.assetId,
        asset_ids: assetIds,
        job_id: row.id,
      },
    };
    const { data: done, error: doneErr } = await db
      .from("mask_ins")
      .update({ status: "complete", clip_path: paths.clip, report, error: null, updated_at: now })
      .eq("id", named.maskInId)
      .eq("user_id", row.user_id)
      .eq("job_id", row.id)
      .in("status", ["queued", "rendering"])
      .select("id");
    if (doneErr) return json(500, { ok: false, error: "mask_in_write_failed", message: doneErr.message });
    if (!Array.isArray(done) || done.length !== 1) {
      // The row went in the moment its files were being filed (it was there when this job wrote to it above). This
      // function deletes no asset: what was filed stays on the shot as reference, and the sentence says so.
      return await refuse(
        `the mask-in was deleted, or handed to another job, while its files were being filed. ${assetIds.length} files of this job were already filed on the shot as reference (a clip and its stills): remove them on the shot's board if they are not wanted. Queue it again.`,
      );
    }

    const summary = maskInSummary(guideName, result);
    const previous = String(row.log_text ?? "");
    const lines = [summary, ...(songCopy.line ? [songCopy.line] : [])].join("\n");
    const { error } = await db
      .from("edit_renders")
      .update({
        status: "complete",
        progress: 1,
        output_bucket: OUTPUT_BUCKET,
        output_path: paths.clip,
        output_asset_id: clipAsset.id,
        output_asset_ids: assetIds,
        duration_seconds: seconds,
        log_text: `${previous}${previous ? "\n" : ""}${lines}`.slice(-8000),
        settings: { ...((row.settings as Record<string, unknown> | null) ?? {}), result: { mask_in_id: named.maskInId, frames: result.frames, width: result.width, height: result.height, warnings: result.warnings.length, proof_levels: 0, proof_pixels: result.proofPixels, clip_sha256: result.files.clip.sha256 } },
        finished_at: now,
        error: null,
      })
      .eq("id", renderId);
    return json(error ? 500 : 200, {
      ok: !error,
      maskInId: named.maskInId,
      status: "complete",
      words: result.headline,
      warnings: result.warnings,
      clipPath: paths.clip,
      assetIds,
      ...(songCopy.assetId ? { songCopyAssetId: songCopy.assetId } : {}),
      ...(songCopy.line ? { songCopyNote: songCopy.line } : {}),
    });
  }

  // A SHOT GUIDE's result is a clip, a report and three stills under the job's own folder. The report is held to
  // the guide's own spec, read again from its row (acceptShotGuide), each file is read back from Storage for its
  // size, and the clip and stills are filed on the guide's shot as reference: not a take, not selected, not judged.
  if (body.action === "complete" && isShotGuide(row)) {
    const jobProject = (row.project_id as string) || "";
    const refuse = async (why: string) => {
      await failRow(renderId, `Failed. ${why}`);
      await failGuide(row, why);
      return json(400, { ok: false, error: "guide_not_accepted", message: why });
    };
    if (!serves(row.user_id) || !(await ownsProject(row.user_id, jobProject))) {
      await failRow(renderId, "this worker does not run jobs for this account or project");
      await failGuide(row, "this worker does not run jobs for this account or project");
      return json(403, { ok: false, error: "not_this_workers_job" });
    }
    const named = shotGuideJob(row.settings);
    if (!named.ok) return await refuse(named.error);
    // the guide could have been deleted, or saved again, since the claim: read again before anything is filed
    const { data: guide, error: guideErr } = await db
      .from("shot_guides")
      .select("id,name,status,spec,spec_revision,last_job_id,rendered_revision,clip_path,shot_id,set_id,report")
      .eq("id", named.guideId)
      .eq("user_id", row.user_id)
      .eq("project_id", jobProject)
      .maybeSingle();
    if (guideErr) return json(500, { ok: false, error: "guide_read_failed", message: guideErr.message });
    // `complete` sent again after the guide was filled in but before the job row was closed: only the job row is
    // closed. Nothing is counted, filed or overwritten a second time.
    if (guideAlreadyFiled(guide, row.id, named)) {
      const ids = ((guide?.report as { outputs?: { asset_ids?: unknown } } | null)?.outputs?.asset_ids ?? []) as unknown;
      const assetIds = Array.isArray(ids) ? ids.filter((v): v is string => typeof v === "string" && UUID.test(v)) : [];
      const { error } = await db
        .from("edit_renders")
        .update({ status: "complete", progress: 1, output_bucket: OUTPUT_BUCKET, output_path: guide?.clip_path as string, output_asset_id: assetIds[0] ?? null, output_asset_ids: assetIds, finished_at: new Date().toISOString(), error: null })
        .eq("id", renderId);
      return json(error ? 500 : 200, { ok: !error, guideId: named.guideId, status: "complete", already: true });
    }
    const bound = guideMatchesJob(guide, row.id, named);
    if (!bound.ok) return await refuse(bound.error);
    // the plan the guide was rendered through has to be the plan the set still holds
    const { data: set, error: setErr } = await db.from("built_sets").select("id,name,plan,plan_revision").eq("id", bound.setId).eq("user_id", row.user_id).eq("project_id", jobProject).maybeSingle();
    if (setErr) return json(500, { ok: false, error: "set_read_failed", message: setErr.message });
    const from = setForGuide(set, bound.spec);
    if (!from.ok) return await refuse(from.error);
    const { data: shot, error: shotErr } = await db.from("shots").select("id").eq("id", bound.shotId).eq("user_id", row.user_id).eq("project_id", jobProject).maybeSingle();
    if (shotErr) return json(500, { ok: false, error: "shot_read_failed", message: shotErr.message });
    if (!shot) return await refuse("the shot this guide is for was not found in this project: it may have been deleted");
    if (body.guide === undefined || body.guide === null) return await refuse("the worker sent no guide");
    const accepted = acceptShotGuide(body.guide, bound.spec);
    if (!accepted.ok) return await refuse(accepted.error);
    const result = accepted.value;
    const paths = shotGuidePaths(row.user_id, jobProject, named.guideId, row.id, result.frames);

    const storedBytes = async (path: string): Promise<number | null> => {
      const { data: check, error: checkErr } = await db.storage.from(OUTPUT_BUCKET).createSignedUrl(path, 60);
      if (checkErr || !check) return null;
      const head = await fetch(check.signedUrl, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(15_000) });
      const total = head.ok ? totalBytesOf(head.status, head.headers.get("content-range"), head.headers.get("content-length")) : null;
      await head.body?.cancel().catch(() => {});
      return total;
    };
    const uploaded: { what: string; path: string; bytes: number }[] = [
      { what: "the guide's clip", path: paths.clip, bytes: result.files.clip.bytes },
      { what: "the report file", path: paths.report, bytes: result.files.report.bytes },
      ...paths.stills.map((s, i) => ({ what: `the ${s.label} still`, path: s.path, bytes: result.files.stills[i].bytes })),
    ];
    for (const file of uploaded) {
      let stored: number | null = null;
      try {
        stored = await storedBytes(file.path);
      } catch {
        stored = null;
      }
      if (stored !== file.bytes) return await refuse(`${file.what} in Storage is ${stored === null ? "missing or of unknown size" : `${stored} bytes`}; the worker said ${file.bytes}`);
    }

    const guideName = bound.name.slice(0, 80);
    const fileAsset = async (path: string, insert: Record<string, unknown>): Promise<{ id: string } | { error: string }> => {
      // `complete` can be sent twice (an answer lost on the way back): the asset filed the first time is used again
      const { data: filed, error: filedErr } = await db.from("project_assets").select("id").eq("project_id", jobProject).eq("user_id", row.user_id).eq("file_url", path).order("created_at", { ascending: true }).limit(1);
      if (filedErr) return { error: filedErr.message };
      if (Array.isArray(filed) && typeof filed[0]?.id === "string") return { id: filed[0].id };
      // on the shot, as reference: it shows on the shot's board and is never the shot's selected take
      const { data: asset, error: assetErr } = await db.from("project_assets").insert({ project_id: jobProject, user_id: row.user_id, footage_role: "reference", shot_id: bound.shotId, file_url: path, ...insert }).select("id").single();
      if (assetErr || !asset) return { error: assetErr?.message ?? "no asset row came back" };
      return { id: asset.id as string };
    };
    const metaOf = (file: { sha256: string; bytes: number }, extra: Record<string, unknown>) => ({
      bucket: OUTPUT_BUCKET,
      sha256: file.sha256,
      bytes: file.bytes,
      guide_id: named.guideId,
      spec_revision: named.specRevision,
      set_id: bound.setId,
      plan_revision: from.planRevision,
      shot_id: bound.shotId,
      method_id: SHOT_GUIDE_METHOD,
      edit_render_id: row.id,
      review_draft: true,
      shot_guide: true,
      cost_usd: 0,
      ...extra,
    });
    const seconds = result.frames / GUIDE_FPS;
    const clipAsset = await fileAsset(paths.clip, {
      asset_type: "edited_clip",
      sha256: result.files.clip.sha256,
      size_bytes: result.files.clip.bytes,
      duration_seconds: seconds,
      notes: shotGuideNote(guideName, "clip, silent", result),
      metadata_json: metaOf(result.files.clip, { duration_seconds: seconds, frames: result.frames, width: result.width, height: result.height }),
    });
    if ("error" in clipAsset) return json(500, { ok: false, error: "asset_failed", message: clipAsset.error });
    const stillOutputs: { label: string; frame: number; path: string; asset_id: string }[] = [];
    for (let i = 0; i < paths.stills.length; i++) {
      const file = result.files.stills[i];
      const made = await fileAsset(paths.stills[i].path, {
        asset_type: "reference_image",
        sha256: file.sha256,
        size_bytes: file.bytes,
        notes: shotGuideNote(guideName, `still, frame ${file.frame}`, result),
        metadata_json: metaOf(file, { still: file.label, frame: file.frame }),
      });
      if ("error" in made) return json(500, { ok: false, error: "asset_failed", message: made.error });
      stillOutputs.push({ label: file.label, frame: file.frame, path: paths.stills[i].path, asset_id: made.id });
    }
    // The song review copy, when the worker made one: a second clip beside the silent one. Whatever happens here,
    // the job completes. The shot is the guide row's.
    const songCopy =
      body.songCopy !== undefined && body.songCopy !== null
        ? await fileSongCopy(db, { id: row.id, userId: row.user_id, projectId: jobProject, settings: { ...((row.settings as Record<string, unknown> | null) ?? {}), shot_id: bound.shotId } }, body.songCopy, clipAsset.id, {
            bucket: OUTPUT_BUCKET,
            storedBytes: async (songPath) => {
              try {
                return await storedBytes(songPath);
              } catch {
                return null;
              }
            },
          })
        : { assetId: null, line: null };
    const assetIds = [clipAsset.id, ...(songCopy.assetId ? [songCopy.assetId] : []), ...stillOutputs.map((s) => s.asset_id)];

    const now = new Date().toISOString();
    const report = {
      ...result.report,
      outputs: {
        bucket: OUTPUT_BUCKET,
        clip: { path: paths.clip, asset_id: clipAsset.id, ...result.files.clip },
        report: { path: paths.report, ...result.files.report },
        stills: stillOutputs,
        song_copy_asset_id: songCopy.assetId,
        asset_ids: assetIds,
        job_id: row.id,
      },
    };
    const { data: done, error: doneErr } = await db
      .from("shot_guides")
      .update({ status: "complete", clip_path: paths.clip, report, rendered_revision: named.specRevision, error: null, updated_at: now })
      .eq("id", named.guideId)
      .eq("user_id", row.user_id)
      .eq("last_job_id", row.id)
      .eq("spec_revision", named.specRevision)
      .select("id");
    if (doneErr) return json(500, { ok: false, error: "guide_write_failed", message: doneErr.message });
    if (!Array.isArray(done) || done.length !== 1) return await refuse("the guide was saved again, or deleted, while it was being rendered. Queue the guide again.");

    const summary = shotGuideSummary(guideName, result);
    const previous = String(row.log_text ?? "");
    const lines = [summary, ...(songCopy.line ? [songCopy.line] : [])].join("\n");
    const { error } = await db
      .from("edit_renders")
      .update({
        status: "complete",
        progress: 1,
        output_bucket: OUTPUT_BUCKET,
        output_path: paths.clip,
        output_asset_id: clipAsset.id,
        output_asset_ids: assetIds,
        duration_seconds: seconds,
        log_text: `${previous}${previous ? "\n" : ""}${lines}`.slice(-8000),
        settings: { ...((row.settings as Record<string, unknown> | null) ?? {}), result: { guide_id: named.guideId, frames: result.frames, width: result.width, height: result.height, warnings: result.warnings.length, void_pixels: result.voidPixels, clip_sha256: result.files.clip.sha256 } },
        finished_at: now,
        error: null,
      })
      .eq("id", renderId);
    return json(error ? 500 : 200, {
      ok: !error,
      guideId: named.guideId,
      status: "complete",
      words: result.headline,
      warnings: result.warnings,
      clipPath: paths.clip,
      assetIds,
      ...(songCopy.assetId ? { songCopyAssetId: songCopy.assetId } : {}),
      ...(songCopy.line ? { songCopyNote: songCopy.line } : {}),
    });
  }

  if (body.action === "complete" && (row.job_kind === "qc" || row.job_kind === "beat_cut" || row.job_kind === "lens_look" || row.job_kind === "cinetic")) {
    const planned = planNativeJob(String(row.job_kind), (row.settings ?? {}) as Record<string, unknown>, Array.isArray(row.input_asset_ids) ? (row.input_asset_ids as string[]) : []);
    if (planned.ok && planned.value.reportOnly) {
      const jobProject = (row.project_id as string) || "";
      if (!serves(row.user_id) || !(await ownsProject(row.user_id, jobProject))) {
        await failRow(renderId, "this worker does not run jobs for this account or project");
        return json(403, { ok: false, error: "not_this_workers_job" });
      }
      const accepted = row.job_kind === "beat_cut"
        ? acceptNativeReport("beat_cut", body as Record<string, unknown>)
        : row.job_kind === "qc"
          ? acceptNativeReport("qc", body as Record<string, unknown>)
          : body.report && typeof body.report === "object" && !Array.isArray(body.report) && typeof body.sha256 === "string"
            ? { ok: true as const, value: { sha256: body.sha256, result: body.report as Record<string, unknown> } }
            : { ok: false as const, error: row.job_kind === "cinetic" ? "a cinetic pace job finishes with its report" : "a lens look with no picture finishes with its report" };
      if (!accepted.ok) {
        await failRow(renderId, accepted.error);
        return json(400, { ok: false, error: "report_refused", message: accepted.error });
      }
      const previous = String(row.log_text ?? "");
      const line = row.job_kind === "qc"
        ? `qc ${accepted.value.result.pass === true ? "pass" : "fail"}`
        : row.job_kind === "beat_cut"
          ? "beat_cut; song audio untouched"
          : row.job_kind === "cinetic"
            ? "cinetic pace; picture untouched"
            : "lens_look report";
      const settings = { ...((row.settings as Record<string, unknown> | null) ?? {}), result: accepted.value.result };
      const { error } = await db.from("edit_renders").update({
        status: "complete",
        progress: 1,
        log_text: `${previous}${previous ? "\n" : ""}${line}`.slice(-8000),
        settings,
        finished_at: new Date().toISOString(),
        error: null,
      }).eq("id", renderId);
      return json(error ? 500 : 200, { ok: !error, sha256_match: !error, sha256: accepted.value.sha256, reportOnly: true });
    }
  }

  if (body.action === "complete") {
    const sha256 = typeof body.sha256 === "string" ? body.sha256 : "";
    if (!/^[0-9a-f]{64}$/.test(sha256)) return json(400, { ok: false, error: "sha256_required" });
    const isPutback = row.job_kind === "putback";
    const nativeVideo = row.job_kind === "vfx" || row.job_kind === "lens_look" || row.job_kind === "cinetic";
    // a put-back's project is the row's own column, the same one the claim signed for; an edit's is its sequence's
    const projectId = isPutback || nativeVideo
      ? ((row.project_id as string) || "")
      : (row.plan as { sequence?: { projectId?: string } })?.sequence?.projectId || (row.project_id as string) || "";
    // the same checks as at the claim: this worker runs this account's jobs, and the project is that account's
    if (!serves(row.user_id) || !(await ownsProject(row.user_id, projectId)) || (isPutback && ownerId !== row.user_id)) {
      await failRow(renderId, "this worker does not run jobs for this account or project");
      return json(403, { ok: false, error: "not_this_workers_job" });
    }
    const path = isPutback
      ? putbackOutputPath(row.user_id, projectId, row.id, Number(row.attempts) || 1)
      : nativeVideo
        ? nativeOutputPath(row.user_id, projectId, row.id, Number(row.attempts) || 1)
        : `${row.user_id}/${projectId}/renders/${row.id}.mp4`;
    const { data: check, error: checkErr } = await db.storage
      .from(OUTPUT_BUCKET)
      .createSignedUrl(path, 60);
    if (checkErr || !check) return json(400, { ok: false, error: "upload_missing" });
    const head = await fetch(check.signedUrl, { headers: { Range: "bytes=0-0" } });
    if (!head.ok) return json(400, { ok: false, error: "upload_missing", status: head.status });
    const duration = clipDuration(body.durationSeconds);
    // a put-back is filed only with its proof, checked again here; without it the row fails and no asset is made
    let putback: Record<string, unknown> | null = null;
    if (row.job_kind === "putback") {
      const planned = planPutback(row.settings, row.input_asset_ids);
      const record = planned.ok ? acceptPutbackRecord(body.putback, planned.value) : planned;
      if (!planned.ok || !record.ok) {
        const why = !record.ok ? record.error : "the job's own plan no longer reads";
        await failRow(renderId, why);
        return json(400, { ok: false, error: "putback_not_proven", message: why });
      }
      // what the two inputs are, read again from their rows: how the swap is tied to the window, and whether the
      // "original" is itself a whole-frame Dress output (then the face kept is the generator's, and the note says so)
      const { data: inputRows } = await db.from("project_assets").select("id, file_url, metadata_json").in("id", [planned.value.originalAssetId, planned.value.swapAssetId]);
      const rowOf = (id: string) => (inputRows ?? []).find((r: { id: string }) => r.id === id) as { file_url?: string | null; metadata_json?: unknown } | undefined;
      const metaOf = (id: string) => rowOf(id)?.metadata_json;
      putback = {
        ...record.value,
        binding: swapBinding(metaOf(planned.value.swapAssetId), planned.value.originalAssetId, { path: rowOf(planned.value.originalAssetId)?.file_url ?? null, metadata: metaOf(planned.value.originalAssetId) }),
        original_is_whole_frame_dress: isWholeFrameDress(metaOf(planned.value.originalAssetId)),
      };
    }
    const { data: asset, error: assetErr } = await db
      .from("project_assets")
      .insert({
        project_id: projectId,
        user_id: row.user_id,
        asset_type: "edited_clip",
        file_url: path,
        // a Blender result is a review draft. It is not the performance take.
        // The shot column is what files it on the board. The id is also kept in metadata.
        ...(row.job_kind === "blender" ? { footage_role: "reference", shot_id: blenderShotId(row) } : {}),
        // the clip length on the asset row itself, not only in metadata_json
        duration_seconds: Number.isFinite(duration) ? duration : null,
        notes: putback
          ? putbackNote(putback)
          : row.job_kind === "blender"
            ? `Blender review draft, method ${String((row.settings as { method_id?: string } | null)?.method_id ?? "")} ($0, not selected)`
            : nativeVideo
              ? `${row.job_kind} (free, worker). The song audio was not moved. Film grain passes: ${Number((body.probe as { grain_passes?: number } | null)?.grain_passes ?? 0)}. Not selected.`
              : `Timeline ${row.kind} render (free, ffmpeg worker)`,
        metadata_json: {
          bucket: OUTPUT_BUCKET,
          edit_render_id: row.id,
          sequence_id: row.sequence_id,
          duration_seconds: Number.isFinite(duration) ? duration : null,
          bytes: Number(body.bytes) || null,
          sha256,
          // a put-back's probe is its checked record's `output`; the worker's raw summary is not kept beside it
          probe: putback ? (putback.output ?? null) : (body.probe ?? null),
          cost_usd: 0,
          ...(row.job_kind === "blender"
            ? {
                method_id: (row.settings as { method_id?: string } | null)?.method_id ?? null,
                shot_id: (row.settings as { shot_id?: string } | null)?.shot_id ?? null,
                shot_spec_id: (row.settings as { shot_spec_id?: string } | null)?.shot_spec_id ?? null,
                shot_spec_hash: (row.settings as { shot_spec_hash?: string } | null)?.shot_spec_hash ?? null,
                preflight_id: (row.settings as { preflight_id?: string } | null)?.preflight_id ?? null,
                review_draft: true,
              }
            : {}),
          // what it was made from, in the shape the provenance walk reads (_shared/performanceProvenance.ts): the
          // take's window, by the put-back, so his performance is still the take's
          // (method "dressed" is that walk's word for a face-preserving wardrobe change; `putback: true` says this
          // one is the put-back itself, not the whole-frame Dress output)
          ...(putback ? { putback, derived_from: { asset_id: putback.original_asset_id, method: "dressed", putback: true, swap_asset_id: putback.swap_asset_id, job_id: row.id } } : {}),
        },
      })
      .select("id")
      .single();
    if (assetErr) return json(500, { ok: false, error: "asset_failed", message: assetErr.message });
    // A crane job's song review copy, when the worker made one: a second asset beside the silent file. The silent
    // file stays the job's output (output_path, output_asset_id), so the shot panel plays what it played before.
    // Whatever happens here, the job completes.
    const songCopy =
      isCraneJob(row) && body.songCopy !== undefined && body.songCopy !== null
        ? await fileSongCopy(db, { id: row.id, userId: row.user_id, projectId, settings: row.settings }, body.songCopy, asset.id, {
            bucket: OUTPUT_BUCKET,
            storedBytes: async (songPath) => {
              const { data: signedSong, error: signedSongErr } = await db.storage.from(OUTPUT_BUCKET).createSignedUrl(songPath, 60);
              if (signedSongErr || !signedSong) return null;
              // bounded: this read sits before the job row is closed, and a stalled read must not cost the silent file
              const res = await fetch(signedSong.signedUrl, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(10_000) });
              const total = res.ok ? totalBytesOf(res.status, res.headers.get("content-range"), res.headers.get("content-length")) : null;
              await res.body?.cancel().catch(() => {});
              return total;
            },
          })
        : { assetId: null, line: null };
    const logBefore = String(row.log_text ?? "");
    const { error } = await db
      .from("edit_renders")
      .update({
        status: "complete",
        progress: 1,
        output_bucket: OUTPUT_BUCKET,
        output_path: path,
        output_asset_id: asset.id,
        ...(songCopy.assetId ? { output_asset_ids: [asset.id, songCopy.assetId] } : {}),
        ...(songCopy.line ? { log_text: `${logBefore}${logBefore ? "\n" : ""}${songCopy.line}`.slice(-8000) } : {}),
        duration_seconds: Number.isFinite(duration) ? duration : null,
        finished_at: new Date().toISOString(),
        error: null,
      })
      .eq("id", renderId);
    return json(error ? 500 : 200, {
      ok: !error,
      assetId: asset.id,
      path,
      sha256_match: true,
      sha256,
      ...(songCopy.assetId ? { songCopyAssetId: songCopy.assetId } : {}),
      ...(songCopy.line ? { songCopyNote: songCopy.line } : {}),
    });
  }
  return json(400, { ok: false, error: "unknown_action" });
});
