// Cut tools for avt-mcp. They read and write edit_* only. A render plan costs 0 and does not call a provider.
// avt_edit_render resolves each clip and the song to this project's storage and reports the real inputs.
import {
  assertPlanSafe,
  sequenceFromRows,
  sequenceToRows,
  type EditSequence,
  type RenderAspect,
  type RenderKind,
} from "../_shared/editModel.ts";
import {
  SIGN_TTL_SECONDS,
  alignSigned,
  assertMediaUrls,
  loadStoredAssets,
  mediaSummary,
  planForSequence,
} from "../_shared/editMedia.ts";
import {
  PROVENANCE_VERSION,
  applyPerformanceProvenance,
  loadProvenance,
  provenanceCounts,
} from "../_shared/performanceProvenance.ts";
import { lockedClipMutation, preserveLocks, remapReason, renderLockReason } from "./storeContract.ts";

type Row = Record<string, unknown>;
type Result<T> = { data: T; error: { message: string } | null };

/** The slice of the PostgREST builder these tools use. The caller passes the user-scoped client. */
interface Filter extends PromiseLike<Result<Row[] | null>> {
  select(columns: string): Filter;
  eq(column: string, value: string): Filter;
  order(column: string, options: { ascending: boolean }): Filter;
  limit(count: number): Filter;
  maybeSingle(): Promise<Result<Row | null>>;
  single(): Promise<Result<Row>>;
  in(column: string, values: readonly string[]): Filter;
  upsert(values: unknown): Promise<{ error: { message: string } | null }>;
  insert(values: unknown): Filter;
}

type Db = {
  from: (table: string) => Filter;
  auth: { getUser: () => Promise<{ data: { user: { id: string } | null } }> };
  storage: {
    from(bucket: string): {
      createSignedUrls(
        paths: string[],
        expiresIn: number,
      ): Promise<{
        data: { path: string | null; signedUrl: string | null; error: string | null }[] | null;
        error: { message: string } | null;
      }>;
    };
  };
};

export async function editList(db: Db, projectId: string) {
  const { data, error } = await db
    .from("edit_sequences")
    .select("id, name, version_number, fps, width, height, updated_at")
    .eq("project_id", projectId)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return data ?? [];
}

async function readSequence(db: Db, sequenceId: string) {
  const { data: sequence, error } = await db
    .from("edit_sequences")
    .select("*")
    .eq("id", sequenceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!sequence) throw new Error("sequence not found");
  const { data: clips, error: cErr } = await db
    .from("edit_clips")
    .select("*")
    .eq("sequence_id", sequenceId);
  if (cErr) throw new Error(cErr.message);
  const { data: markers, error: mErr } = await db
    .from("edit_markers")
    .select("*")
    .eq("sequence_id", sequenceId);
  if (mErr) throw new Error(mErr.message);
  return sequenceFromRows(sequence, clips ?? [], markers ?? []);
}

/** Each picture clip's performance label from its asset lineage (changes `mouth` only). */
async function withProvenance(db: Db, seq: EditSequence) {
  const ids = seq.clips.filter((c) => c.track === "V1" && c.assetId).map((c) => c.assetId!);
  const { assets, jobs } = await loadProvenance(db, ids);
  return applyPerformanceProvenance(seq, assets, jobs);
}

export async function editGet(db: Db, sequenceId: string) {
  const stored = await readSequence(db, sequenceId);
  const { sequence, byClip } = await withProvenance(db, stored);
  return {
    ...sequence,
    provenance: {
      version: PROVENANCE_VERSION,
      counts: provenanceCounts(byClip),
      clips: Object.fromEntries(
        Object.entries(byClip).map(([id, p]) => [id, { mouth: p.mouth, reason: p.reason, history: p.history }]),
      ),
    },
  };
}

export async function editSave(db: Db, sequence: EditSequence, commit: boolean, unlock = false) {
  const { data } = await db.auth.getUser();
  if (!data.user) throw new Error("not signed in");
  let prior: EditSequence | null = null;
  try {
    prior = await readSequence(db, sequence.id);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "sequence not found") throw error;
  }
  const kept = preserveLocks(prior, sequence, unlock);
  if (!kept.ok) throw new Error(kept.error);
  if (prior) {
    for (const clip of kept.value.clips) {
      const before = prior.clips.find((row) => row.id === clip.id);
      const reason = lockedClipMutation(before as unknown as Record<string, unknown>, clip as unknown as Record<string, unknown>, unlock);
      if (reason) throw new Error(reason);
    }
  }
  const remap = remapReason(kept.value.clips);
  if (remap) throw new Error(remap);
  // the label is read from the assets, not taken from the caller
  const { sequence: labelled } = await withProvenance(db, kept.value);
  const rows = sequenceToRows(labelled, data.user.id);
  for (const clip of rows.clips as Array<Record<string, unknown>>) {
    const source = labelled.clips.find((row) => row.id === clip.id) as unknown as Record<string, unknown> | undefined;
    if (!source) continue;
    if (typeof source.shot_spec_id === "string") clip.shot_spec_id = source.shot_spec_id;
    if (typeof source.shot_spec_hash === "string") clip.shot_spec_hash = source.shot_spec_hash;
    if (typeof source.preflight_id === "string") clip.preflight_id = source.preflight_id;
    if (source.spec_preflight_missing === true) clip.spec_preflight_missing = true;
  }
  const { error } = await db.from("edit_sequences").upsert(rows.sequence);
  if (error) throw new Error(error.message);
  if (rows.clips.length) {
    const { error: cErr } = await db.from("edit_clips").upsert(rows.clips);
    if (cErr) throw new Error(cErr.message);
  }
  if (rows.markers.length) {
    const { error: mErr } = await db.from("edit_markers").upsert(rows.markers);
    if (mErr) throw new Error(mErr.message);
  }
  if (commit) {
    const { error: vErr } = await db.from("edit_sequence_versions").insert({
      sequence_id: rows.sequence.id,
      user_id: data.user.id,
      version_number: sequence.version,
      summary: "committed from avt_edit_save",
      snapshot: labelled,
    });
    if (vErr) throw new Error(vErr.message);
  }
  return { id: rows.sequence.id, clips: rows.clips.length, committed: commit };
}

export async function editRender(
  db: Db,
  args: { sequenceId: string; dryRun: boolean; kind?: RenderKind; aspect?: RenderAspect; unlock?: boolean },
) {
  const seq = await readSequence(db, args.sequenceId);
  const locked = renderLockReason(
    seq.locked === true,
    seq.clips.filter((clip) => clip.locked === true && clip.enabled).map((clip) => clip.id),
    args.unlock === true,
  );
  if (locked) throw new Error(locked);
  const remap = remapReason(seq.clips);
  if (remap) throw new Error(remap);
  const rows = await loadStoredAssets(db, seq);
  const plan = await planForSequence(
    seq,
    rows,
    async (bucket, paths) => {
      const { data, error } = await db.storage
        .from(bucket)
        .createSignedUrls(paths, SIGN_TTL_SECONDS);
      if (error || !data) return alignSigned(paths, null);
      return alignSigned(paths, data);
    },
    { kind: args.kind ?? "proxy", aspect: args.aspect ?? "9:16" },
  );
  assertPlanSafe(plan);
  assertMediaUrls(plan);
  const media = mediaSummary(plan);
  if (args.dryRun) return { dryRun: true, costUsd: 0, media, plan };
  const { data } = await db.auth.getUser();
  if (!data.user) throw new Error("not signed in");
  const { data: row, error } = await db
    .from("edit_renders")
    .insert({
      sequence_id: args.sequenceId,
      user_id: data.user.id,
      kind: plan.kind,
      status: "queued",
      plan,
      cost_usd: 0,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { dryRun: false, costUsd: 0, renderId: row.id, media, plan };
}
