// AVT edge function — edit-render-worker-api
//
// The narrow door for the durable edit-render worker (workers/edit-render). The worker host holds only a
// worker secret, never the service-role key. Actions:
//   claim    → `kinds` (default ["edit"]) says which job kinds this worker can run. For the edit queue alone the
//              claim is exactly as before. A PUT-BACK job (job_kind "putback": scripts/edit/body_only_swap.py run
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
import { acceptPutbackRecord, claimKinds, isWholeFrameDress, planPutback, putbackInputItems, putbackNote, putbackOutputPath, swapBinding } from "../_shared/putback.ts";
import { sameWorkerStillOwns } from "../_shared/renderClaim.ts";
import { acceptSyncMeasurement, isTakeSync, syncInputOf, syncRow, syncRowDecision, takeSyncAssets, type SyncInput } from "../_shared/takeSync.ts";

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

  const failRow = async (id: string, why: string) => {
    await db.from("edit_renders").update({ status: "failed", error: why.slice(0, 2000), finished_at: new Date().toISOString() }).eq("id", id);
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
    let claimed = ownerId ? await db.rpc("claim_edit_render_kinds", { p_worker: workerId, p_kinds: kinds, p_owner: ownerId }) : null;
    if (!claimed || (claimed.error && /claim_edit_render_kinds/.test(claimed.error.message ?? ""))) {
      if (kinds.includes("edit")) claimed = await db.rpc("claim_edit_render", { p_worker: workerId });
      else return json(200, { ok: true, render: null, note: "the by-kind claim is not installed" });
    }
    const { data: rows, error } = claimed;
    if (error) return json(500, { ok: false, error: "claim_failed", message: error.message });
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return json(200, { ok: true, render: null });
    if (!serves(row.user_id)) {
      await failRow(row.id, "this worker does not run jobs for this account");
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
      const { data: assets } = await db
        .from("project_assets")
        .select("id,user_id,project_id,asset_type,file_url,sha256,size_bytes,metadata_json")
        .in("id", [named.takeAssetId, named.songAssetId])
        .eq("user_id", row.user_id)
        .eq("project_id", jobProject);
      const rowOf = (id: string) => ((assets ?? []) as Record<string, unknown>[]).find((a) => a.id === id) ?? null;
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
    return json(200, { ok: true, render: row, signed, upload });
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
    const { error } = await db
      .from("edit_renders")
      .update({
        status: "failed",
        progress: 0,
        log_text: log,
        error: String(body.error ?? "Failed.").slice(0, 2000),
        finished_at: new Date().toISOString(),
      })
      .eq("id", renderId);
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
    const { data: stillTheirs } = await db
      .from("project_assets")
      .select("id")
      .in("id", [named.takeAssetId, named.songAssetId])
      .eq("user_id", row.user_id)
      .eq("project_id", jobProject);
    if ((stillTheirs ?? []).length !== 2) {
      await failRow(renderId, "Failed. The take or the song is no longer an asset of this project.");
      return json(400, { ok: false, error: "sync_not_accepted", message: "the take or the song is not an asset of this project" });
    }
    const { data: existing } = await db
      .from("performance_syncs")
      .select("id,status,method")
      .eq("project_id", jobProject)
      .eq("performance_asset_id", named.takeAssetId)
      .maybeSingle();
    const decision = syncRowDecision(existing as { status?: unknown; method?: unknown } | null);
    let syncId: string | null = null;
    if (decision.write) {
      const { data: written, error: writeErr } = await db
        .from("performance_syncs")
        .upsert({ ...syncRow({ id: row.id, userId: row.user_id, projectId: jobProject }, named, measured.value), updated_at: new Date().toISOString() }, { onConflict: "project_id,performance_asset_id" })
        .select("id")
        .single();
      if (writeErr) return json(500, { ok: false, error: "sync_write_failed", message: writeErr.message });
      syncId = written?.id ?? null;
    }
    const summary = `sync: offset ${measured.value.offsetSeconds.toFixed(4)} s, drift ${measured.value.driftPpm.toFixed(1)} ppm, ${measured.value.confidence.windowsConsistent}/${measured.value.confidence.windowsTotal} windows agree${measured.value.confident ? "" : " (NOT confident)"}${decision.write ? "" : `; not stored: ${decision.why}`}`;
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

  if (body.action === "complete") {
    const sha256 = typeof body.sha256 === "string" ? body.sha256 : "";
    if (!/^[0-9a-f]{64}$/.test(sha256)) return json(400, { ok: false, error: "sha256_required" });
    const isPutback = row.job_kind === "putback";
    // a put-back's project is the row's own column, the same one the claim signed for; an edit's is its sequence's
    const projectId = isPutback
      ? ((row.project_id as string) || "")
      : (row.plan as { sequence?: { projectId?: string } })?.sequence?.projectId || (row.project_id as string) || "";
    // the same checks as at the claim: this worker runs this account's jobs, and the project is that account's
    if (!serves(row.user_id) || !(await ownsProject(row.user_id, projectId)) || (isPutback && ownerId !== row.user_id)) {
      await failRow(renderId, "this worker does not run jobs for this account or project");
      return json(403, { ok: false, error: "not_this_workers_job" });
    }
    const path = isPutback ? putbackOutputPath(row.user_id, projectId, row.id, Number(row.attempts) || 1) : `${row.user_id}/${projectId}/renders/${row.id}.mp4`;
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
    const { error } = await db
      .from("edit_renders")
      .update({
        status: "complete",
        progress: 1,
        output_bucket: OUTPUT_BUCKET,
        output_path: path,
        output_asset_id: asset.id,
        duration_seconds: Number.isFinite(duration) ? duration : null,
        finished_at: new Date().toISOString(),
        error: null,
      })
      .eq("id", renderId);
    return json(error ? 500 : 200, { ok: !error, assetId: asset.id, path, sha256_match: true, sha256 });
  }
  return json(400, { ok: false, error: "unknown_action" });
});
