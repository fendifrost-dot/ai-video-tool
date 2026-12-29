/**
 * The storyboard's reads and writes: box records (`shots`), footage assignments (`shot_asset_assignments`), take
 * syncs (`performance_syncs`) and what a piece of footage is (`project_assets.footage_role`).
 *
 * Every rule lives in src/lib/storyboard/** as a plan; this file only carries a plan to the database. One write path
 * per thing, so a box written by the generator, by the director, by a split or by a migration is the same kind of row.
 */
import { parseBeatCheck } from "@/lib/storyboard/beatCheck";
import { parseTakeCheck } from "@/lib/storyboard/takeCheck";
import { parseAcceptance } from "@/lib/storyboard/acceptance";
import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { Json, ProjectAsset, TablesInsert, TablesUpdate } from "@/integrations/supabase/aliases";
import { bucketForAssetType, projectAssetsKeys, useProjectAssets } from "@/lib/queries/projectAssets";
import { useProject, useProjectAudio } from "@/lib/queries/projects";
import { shotsKeys } from "@/lib/queries/shots";
import { resolveScrubSource } from "@/lib/video/scrubProxy";
import { parseFootageAnalyses } from "@/lib/queries/footageAnalysis";
import { boxesFromRows, type BoxRow, type BoxWrite, type StoryboardBox } from "@/lib/storyboard/boxes";
import { measuredBeatMap, planConformToBeats } from "@/lib/storyboard/conform";
import { dressRecordOf } from "@/lib/storyboard/dress";
import { claimsEffectsPreview, parseEffectsPreview } from "@/lib/storyboard/effectsPreview";
import { filedSeedanceSeconds } from "@/lib/storyboard/seedanceDuration";
import type { SongAnalysis } from "@/lib/songAnalysis/types";
import {
  isImagePath,
  isVideoPath,
  type Assignment,
  type AssignmentOp,
  type AssignmentRole,
  type FootageRole,
  type MediaAsset,
  type TakeSync,
} from "@/lib/storyboard/media";

/**
 * Boxes and assignments belong to one video variation (queries/variations.ts); syncs are the project's (a take's
 * place on the song does not depend on which video it is cut into). A key with a variation is the only one a
 * per-variation query uses; the project-wide key prefixes it, so invalidating by project reaches every variation.
 */
export const storyboardKeys = {
  boxes: (projectId: string, variationId?: string | null) => (variationId ? (["storyboard", "boxes", projectId, variationId] as const) : (["storyboard", "boxes", projectId] as const)),
  assignments: (projectId: string, variationId?: string | null) => (variationId ? (["storyboard", "assignments", projectId, variationId] as const) : (["storyboard", "assignments", projectId] as const)),
  syncs: (projectId: string) => ["storyboard", "syncs", projectId] as const,
};

/** The active variation's id, for the hooks here: read off the project row (projects.ts useProject lays it on). */
export function useActiveVariationId(projectId: string | undefined): string | null {
  const project = useProject(projectId);
  return project.data?.active_variation_id ?? null;
}

const BOX_COLUMNS =
  "id, project_id, variation_id, shot_number, song_section, timestamp_start, timestamp_end, shot_type, scene_description, notes, spec_key, generated_json, override_json, locked, box_origin, history_json, created_at, updated_at";

async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Not signed in");
  return data.user.id;
}

// ---------------------------------------------------------------------------
// Boxes
// ---------------------------------------------------------------------------

export async function fetchBoxes(projectId: string, variationId: string): Promise<StoryboardBox[]> {
  const { data, error } = await supabase
    .from("shots")
    .select(BOX_COLUMNS)
    .eq("project_id", projectId)
    .eq("variation_id", variationId)
    .not("spec_key", "is", null)
    .order("timestamp_start", { ascending: true });
  if (error) throw error;
  return boxesFromRows((data ?? []) as unknown as BoxRow[]);
}

/**
 * Move every board of the project onto its song's measured beat (see `lib/storyboard/conform.ts`). Every variation
 * is conformed, not only the active one: a board is the song's, whichever cut of it is being looked at. Returns what
 * moved; nothing is written when the analysis has no measured beat map.
 */
export async function conformProjectBoardsToBeats(
  projectId: string,
  analysis: Pick<SongAnalysis, "analysis_provider" | "beat_map_json" | "duration_seconds">,
): Promise<{ boards: number; moved: number; maxShift: number; edgesKept: number }> {
  const measured = measuredBeatMap(analysis);
  if (!measured) return { boards: 0, moved: 0, maxShift: 0, edgesKept: 0 };
  // one board at a time (a project-wide select would be cut at the API's row limit and tear a board apart)
  const { data: variations, error: vErr } = await supabase.from("video_variations").select("id").eq("project_id", projectId);
  if (vErr) throw vErr;
  const at = new Date().toISOString();
  let boards = 0;
  let moved = 0;
  let maxShift = 0;
  let edgesKept = 0;
  for (const { id: variationId } of variations ?? []) {
    const plan = planConformToBeats(await fetchBoxes(projectId, variationId), measured, analysis.duration_seconds ?? null, at);
    edgesKept += plan.edgesKept;
    if (plan.updates.length === 0) continue;
    // narrow writes: the window and the history only (the board always reads a shot's window from these columns),
    // pinned to the project and the board
    for (const u of plan.updates) {
      const { error: uErr } = await supabase
        .from("shots")
        .update({ timestamp_start: u.start, timestamp_end: u.end, history_json: u.history as unknown as NonNullable<Json>, updated_at: new Date().toISOString() })
        .eq("id", u.id)
        .eq("project_id", projectId)
        .eq("variation_id", variationId);
      if (uErr) throw new Error(`moved ${moved} shot(s), then could not move the next one: ${uErr.message}. Press "Snap boards to the beat" to finish.`);
      moved++;
    }
    boards++;
    maxShift = Math.max(maxShift, plan.maxShift);
  }
  return { boards, moved, maxShift, edgesKept };
}

/** The storyboard: every box record of the project's ACTIVE variation, in song order. */
export function useStoryboardBoxes(projectId: string | undefined) {
  const variationId = useActiveVariationId(projectId);
  return useQuery<StoryboardBox[]>({
    queryKey: storyboardKeys.boxes(projectId ?? "_none_", variationId ?? "_none_"),
    queryFn: () => fetchBoxes(projectId!, variationId!),
    enabled: !!projectId && !!variationId,
    staleTime: 15_000,
  });
}

function toUpdate(write: BoxWrite): TablesUpdate<"shots"> {
  return {
    ...write,
    shot_type: write.shot_type as never,
    generated_json: write.generated_json as unknown as Json,
    override_json: (write.override_json ?? null) as unknown as Json,
    spec_json: write.spec_json as unknown as Json,
    history_json: write.history_json as unknown as NonNullable<Json>,
    updated_at: new Date().toISOString(),
  };
}

/** Rows for every shot of the variation, as the materialise plan needs them (boxes and legacy shot-list rows alike). */
export async function fetchShotIndex(projectId: string, variationId: string) {
  const { data, error } = await supabase.from("shots").select("id, spec_key, notes, shot_number").eq("project_id", projectId).eq("variation_id", variationId);
  if (error) throw error;
  return data ?? [];
}

/** Apply box writes: in-place updates by record id, and inserts with fresh shot numbers (a label, not an identity). */
export async function writeBoxes(
  projectId: string,
  plan: { updates?: { id: string; write: BoxWrite }[]; inserts?: BoxWrite[] },
  variationId: string,
): Promise<{ updated: number; inserted: string[] }> {
  let updated = 0;
  for (const u of plan.updates ?? []) {
    const { error } = await supabase.from("shots").update(toUpdate(u.write)).eq("id", u.id).eq("project_id", projectId);
    if (error) throw new Error(`could not save box ${u.write.spec_key}: ${error.message}`);
    updated++;
  }
  const inserted: string[] = [];
  if (plan.inserts?.length) {
    const userId = await requireUserId();
    const { data: priors, error: pErr } = await supabase.from("shots").select("shot_number").eq("project_id", projectId).eq("variation_id", variationId);
    if (pErr) throw pErr;
    let n = (priors ?? []).reduce((m, r) => Math.max(m, r.shot_number ?? 0), 0);
    const rows = plan.inserts.map((w) => {
      n += 1;
      return { ...(toUpdate(w) as object), project_id: projectId, variation_id: variationId, user_id: userId, shot_number: n, status: "planned" } as TablesInsert<"shots">;
    });
    const { data, error } = await supabase.from("shots").insert(rows).select("id");
    if (error) throw new Error(`could not create the boxes: ${error.message}`);
    for (const r of data ?? []) inserted.push(r.id);
  }
  return { updated, inserted };
}

export function useWriteBoxes(projectId: string) {
  const qc = useQueryClient();
  const variationId = useActiveVariationId(projectId);
  return useMutation({
    mutationFn: (plan: { updates?: { id: string; write: BoxWrite }[]; inserts?: BoxWrite[] }) => {
      if (!variationId) throw new Error("the project's video variation is not loaded yet");
      return writeBoxes(projectId, plan, variationId);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: storyboardKeys.boxes(projectId) });
      void qc.invalidateQueries({ queryKey: shotsKeys.forProject(projectId) });
    },
  });
}

/**
 * Remove a box record — only ever the later half of a merge, after its footage has moved to the survivor. Assets
 * that pointed at it are re-pointed first, so nothing loses its home.
 */
export async function removeMergedBox(projectId: string, removedId: string, survivorId: string): Promise<void> {
  const { error: aErr } = await supabase.from("project_assets").update({ shot_id: survivorId }).eq("project_id", projectId).eq("shot_id", removedId);
  if (aErr) throw new Error(`could not move the box's files: ${aErr.message}`);
  const { error } = await supabase.from("shots").delete().eq("id", removedId);
  if (error) throw new Error(`could not remove the merged box: ${error.message}`);
}

// ---------------------------------------------------------------------------
// Assignments
// ---------------------------------------------------------------------------

type AssignmentRow = {
  id: string;
  project_id: string;
  shot_id: string;
  asset_id: string;
  role: string;
  source_in_seconds: number | null;
  source_out_seconds: number | null;
  is_primary: boolean;
  sort_order: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  // this variation's own footage edit (20261008 migration); optional so a row read before it applies still parses
  trim_head_seconds?: number | null;
  trim_tail_seconds?: number | null;
  excluded?: boolean | null;
  // this variation's hand alignment of a take (20261017210000 migration)
  slip_seconds?: number | null;
};

function assignmentFromRow(r: AssignmentRow): Assignment {
  return {
    id: r.id,
    projectId: r.project_id,
    shotId: r.shot_id,
    assetId: r.asset_id,
    role: r.role as AssignmentRole,
    sourceIn: r.source_in_seconds,
    sourceOut: r.source_out_seconds,
    trimHead: r.trim_head_seconds ?? 0,
    trimTail: r.trim_tail_seconds ?? 0,
    excluded: r.excluded ?? false,
    slip: r.slip_seconds ?? 0,
    isPrimary: r.is_primary,
    sortOrder: r.sort_order,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function fetchAssignments(projectId: string, variationId: string): Promise<Assignment[]> {
  const { data, error } = await supabase.from("shot_asset_assignments").select("*").eq("project_id", projectId).eq("variation_id", variationId);
  if (error) throw error;
  return ((data ?? []) as AssignmentRow[]).map(assignmentFromRow);
}

export function useAssignments(projectId: string | undefined) {
  const variationId = useActiveVariationId(projectId);
  return useQuery<Assignment[]>({
    queryKey: storyboardKeys.assignments(projectId ?? "_none_", variationId ?? "_none_"),
    queryFn: () => fetchAssignments(projectId!, variationId!),
    enabled: !!projectId && !!variationId,
    staleTime: 15_000,
  });
}

/**
 * Carry an assignment plan to the table. Unselects run first so a box never shows two selected items mid-way.
 * An inserted row's variation is its shot's: the database fills it (trigger shot_asset_assignments_fill_variation);
 * `variationId` sets it up front when the caller knows it, for stand-in backends without triggers.
 */
export async function applyAssignmentOps(projectId: string, ops: readonly AssignmentOp[], variationId?: string | null): Promise<void> {
  const now = new Date().toISOString();
  const ordered = [
    ...ops.filter((o) => o.op === "update" && o.patch.is_primary === false),
    ...ops.filter((o) => o.op === "delete"),
    ...ops.filter((o) => o.op === "update" && o.patch.is_primary !== false),
    ...ops.filter((o) => o.op === "insert"),
  ];
  for (const o of ordered) {
    if (o.op === "update") {
      const { error } = await supabase.from("shot_asset_assignments").update({ ...o.patch, updated_at: now }).eq("id", o.id);
      if (error) throw new Error(`could not update the box's footage: ${error.message}`);
    } else if (o.op === "delete") {
      const { error } = await supabase.from("shot_asset_assignments").delete().eq("id", o.id);
      if (error) throw new Error(`could not take the footage off the box: ${error.message}`);
    } else {
      const specs = supabase as unknown as { from: (table: string) => any };
      const { data: spec, error: specError } = await specs
        .from("shot_specs")
        .select("id, spec_hash, stale")
        .eq("shot_id", o.shotId)
        .eq("stale", false)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (specError || !spec) {
        throw new Error("SHOT_SPEC_REQUIRED: call avt_shot_spec_get and pass the current shot_spec_id and shot_spec_hash before this clip lands on a shot");
      }
      const { error } = await supabase.from("shot_asset_assignments").upsert(
        ({
          project_id: projectId,
          ...(variationId ? { variation_id: variationId } : {}),
          shot_id: o.shotId,
          asset_id: o.assetId,
          role: o.role,
          is_primary: o.isPrimary,
          source_in_seconds: o.sourceIn,
          source_out_seconds: o.sourceOut,
          sort_order: o.sortOrder,
          ...(o.trim_head_seconds != null ? { trim_head_seconds: o.trim_head_seconds } : {}),
          ...(o.trim_tail_seconds != null ? { trim_tail_seconds: o.trim_tail_seconds } : {}),
          ...(o.excluded != null ? { excluded: o.excluded } : {}),
          ...(o.slip_seconds ? { slip_seconds: o.slip_seconds } : {}),
          updated_at: now,
          shot_spec_id: spec.id,
          shot_spec_hash: spec.spec_hash,
          spec_preflight_missing: true,
        }) as never,
        { onConflict: "shot_id,asset_id,role" },
      );
      if (error) throw new Error(`could not put the footage on the box: ${error.message}`);
    }
  }
}

export function useApplyAssignmentOps(projectId: string) {
  const qc = useQueryClient();
  const variationId = useActiveVariationId(projectId);
  return useMutation({
    mutationFn: (ops: readonly AssignmentOp[]) => applyAssignmentOps(projectId, ops, variationId),
    onSettled: () => void qc.invalidateQueries({ queryKey: storyboardKeys.assignments(projectId) }),
  });
}

// ---------------------------------------------------------------------------
// Take syncs
// ---------------------------------------------------------------------------

type SyncRow = {
  id: string;
  project_id: string;
  song_asset_id: string | null;
  performance_asset_id: string | null;
  offset_seconds: number;
  drift_ppm: number;
  method: string;
  status: string;
  confidence_json: unknown;
  notes: string | null;
  updated_at: string;
};

function syncFromRow(r: SyncRow): TakeSync | null {
  if (!r.performance_asset_id) return null;
  return {
    id: r.id,
    projectId: r.project_id,
    songAssetId: r.song_asset_id,
    performanceAssetId: r.performance_asset_id,
    offsetSeconds: Number(r.offset_seconds),
    driftPpm: Number(r.drift_ppm),
    method: r.method,
    status: r.status as TakeSync["status"],
    confidence: (r.confidence_json && typeof r.confidence_json === "object" && "windowsTotal" in (r.confidence_json as object)
      ? r.confidence_json
      : undefined) as TakeSync["confidence"],
    notes: r.notes ?? undefined,
    updatedAt: r.updated_at,
  };
}

export async function fetchTakeSyncs(projectId: string): Promise<TakeSync[]> {
  const { data, error } = await supabase.from("performance_syncs").select("*").eq("project_id", projectId);
  if (error) throw error;
  return ((data ?? []) as SyncRow[]).map(syncFromRow).filter((s): s is TakeSync => !!s);
}

export function useTakeSyncs(projectId: string | undefined) {
  return useQuery<TakeSync[]>({
    queryKey: storyboardKeys.syncs(projectId ?? "_none_"),
    queryFn: () => fetchTakeSyncs(projectId!),
    enabled: !!projectId,
    staleTime: 30_000,
  });
}

export type SaveTakeSyncInput = {
  performanceAssetId: string;
  songAssetId: string | null;
  offsetSeconds: number;
  driftPpm?: number;
  method: string;
  status: TakeSync["status"];
  confidence?: unknown;
  notes?: string | null;
};

/** One sync per take: saving again replaces it. The storyboard never re-measures; it reads this. */
export function useSaveTakeSync(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: SaveTakeSyncInput) => {
      const { error } = await supabase.from("performance_syncs").upsert(
        {
          project_id: projectId,
          performance_asset_id: input.performanceAssetId,
          song_asset_id: input.songAssetId,
          offset_seconds: input.offsetSeconds,
          drift_ppm: input.driftPpm ?? 0,
          method: input.method,
          status: input.status,
          confidence_json: (input.confidence ?? {}) as NonNullable<Json>,
          notes: input.notes ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "project_id,performance_asset_id" },
      );
      if (error) throw new Error(`could not save the take's sync: ${error.message}`);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: storyboardKeys.syncs(projectId) }),
  });
}

// ---------------------------------------------------------------------------
// Assets as media
// ---------------------------------------------------------------------------

type Meta = { bucket?: string; mime_type?: string; original_filename?: string; duration_seconds?: number | string; provider_job_id?: string };

export function bucketOfAsset(a: Pick<ProjectAsset, "asset_type" | "metadata_json">): string {
  const meta = (a.metadata_json ?? {}) as Meta;
  if (typeof meta.bucket === "string" && meta.bucket) return meta.bucket;
  if (a.asset_type === "audio") return "project-audio";
  return bucketForAssetType(a.asset_type);
}

export function mediaAssetOf(a: ProjectAsset): MediaAsset {
  const meta = (a.metadata_json ?? {}) as Meta;
  const bucket = bucketOfAsset(a);
  const mime = meta.mime_type ?? null;
  const isVideo = a.asset_type !== "audio" && isVideoPath(a.file_url, mime);
  const isImage = isImagePath(a.file_url, mime);
  const scrub = isVideo ? resolveScrubSource(bucket, a.file_url, a.metadata_json) : null;
  const derivedFrom = derivedOf(a.metadata_json);
  const rawDuration = Number(meta.duration_seconds);
  const duration = filedSeedanceSeconds({
    asked: null,
    method: derivedFrom?.method ?? null,
    stored: Number.isFinite(rawDuration) ? rawDuration : null,
  });
  const footageRole = (a as { footage_role?: string | null }).footage_role ?? null;
  return {
    id: a.id,
    assetType: a.asset_type,
    footageRole: footageRole === "performance" || footageRole === "b_roll" || footageRole === "reference" ? footageRole : null,
    bucket,
    path: a.file_url,
    playback: scrub?.isProxy ? { bucket: scrub.bucket, path: scrub.path } : null,
    name: meta.original_filename ?? a.notes ?? a.file_url.split("/").pop() ?? a.id,
    mime,
    isVideo,
    isImage,
    durationSeconds: duration != null && duration > 0 ? duration : null,
    shotId: a.shot_id,
    sourceTool: a.source_tool,
    providerJobId: meta.provider_job_id ?? null,
    createdAt: a.created_at,
    approvalStatus: (a as { approval_status?: string | null }).approval_status ?? null,
    plate: plateOf(a.file_url, a.metadata_json),
    derivedFrom,
    shows: textOf(a.metadata_json, "shows"),
    filmedIn: textOf(a.metadata_json, "filmed_in"),
    beatCheck: parseBeatCheck((a.metadata_json as { beat_check?: unknown } | null)?.beat_check),
    takeCheck: parseTakeCheck((a.metadata_json as { take_check?: unknown } | null)?.take_check),
    footageAnalyses: parseFootageAnalyses((a.metadata_json as { footage_analysis?: unknown } | null)?.footage_analysis),
    acceptance: parseAcceptance((a.metadata_json as { acceptance?: unknown } | null)?.acceptance),
    effectsPreview: parseEffectsPreview(a.metadata_json),
    isEffectsPreview: claimsEffectsPreview(a.metadata_json),
  };
}

/**
 * A plate's facts: a world still filed under worlds/plate_* carries the scene it is the place of; a moving plate
 * (lane world_plate_video, filed by the server from a plate_motion job) carries the same and the still it was made from.
 * A still under worlds/scene_* is the director's picture with its people (cast: true) — animated as it is, never a
 * background to put him over.
 */
function plateOf(path: string, meta: unknown): MediaAsset["plate"] {
  const m = meta as { lane?: unknown; scene_title?: unknown; shot_label?: unknown; usable?: unknown; plate_motion?: { still_asset_id?: unknown } | null } | null;
  if (!m) return null;
  const facts = { sceneTitle: typeof m.scene_title === "string" ? m.scene_title : null, shotLabel: typeof m.shot_label === "string" ? m.shot_label : null, usable: m.usable !== false && m.usable !== "false" };
  if (m.lane === "world_plate_video") {
    const still = m.plate_motion?.still_asset_id;
    return { kind: "video", ...facts, stillAssetId: typeof still === "string" ? still : null };
  }
  if (m.lane !== "world_still" || !/\/worlds\/(plate|scene)_/.test(path)) return null;
  return { kind: "still", ...facts, stillAssetId: null, cast: /\/worlds\/scene_/.test(path) };
}

function textOf(meta: unknown, key: string): string | null {
  const v = (meta as Record<string, unknown> | null)?.[key];
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function derivedOf(meta: unknown): MediaAsset["derivedFrom"] {
  const d = (meta as { derived_from?: { asset_id?: unknown; song_start?: unknown; source_window?: unknown; method?: unknown; dress?: unknown } } | null)?.derived_from;
  if (!d || typeof d.asset_id !== "string") return null;
  const w = d.source_window;
  const sourceWindow: [number, number] | null = Array.isArray(w) && w.length === 2 && typeof w[0] === "number" && typeof w[1] === "number" && w[1] > w[0] ? [w[0], w[1]] : null;
  // a record written before the method was kept is a restaging: that was the only way a take was made from a take
  const method = d.method === "composite" ? "composite" : d.method === "dressed" ? "dressed" : d.method === "montage" ? "montage" : "restaged";
  return { assetId: d.asset_id, songStart: typeof d.song_start === "number" ? d.song_start : null, sourceWindow, method, ...(method === "dressed" ? { dress: dressRecordOf(d.dress) } : {}) };
}

/** Say what a piece of footage shows: what he wears, and where it was filmed. Kept on the asset; the file is not touched. */
export function useSetFootageShows(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ assetId, shows, filmedIn = "" }: { assetId: string; shows: string; filmedIn?: string }) => {
      const { data, error } = await supabase.from("project_assets").select("metadata_json").eq("id", assetId).single();
      if (error) throw new Error(`could not read the footage: ${error.message}`);
      const meta = { ...((data?.metadata_json ?? {}) as Record<string, unknown>) };
      for (const [key, value] of [["shows", shows], ["filmed_in", filmedIn]] as const) {
        if (value.trim()) meta[key] = value.trim();
        else delete meta[key];
      }
      const { error: upErr } = await supabase.from("project_assets").update({ metadata_json: meta as never }).eq("id", assetId);
      if (upErr) throw new Error(`could not save the description: ${upErr.message}`);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) }),
  });
}

/** Every asset of the project as media, by id, plus the song. */
export function useProjectMedia(projectId: string | undefined) {
  const assetsQuery = useProjectAssets(projectId);
  // the song is its own query: the asset list leaves the audio asset out
  const songQuery = useProjectAudio(projectId);
  const media = useMemo(() => {
    const all = (assetsQuery.data ?? []).map(mediaAssetOf);
    return { list: all, byId: new Map(all.map((a) => [a.id, a])) };
  }, [assetsQuery.data]);
  return {
    ...media,
    song: songQuery.data ?? null,
    isLoading: assetsQuery.isLoading || songQuery.isLoading,
    error: assetsQuery.error ?? songQuery.error,
    refetch: assetsQuery.refetch,
  };
}

/** Say what a piece of footage is (or clear it). The file is not touched. */
export function useSetFootageRole(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ assetId, role }: { assetId: string; role: FootageRole | null }) => {
      const { error } = await supabase.from("project_assets").update({ footage_role: role }).eq("id", assetId);
      if (error) throw new Error(`could not mark the footage: ${error.message}`);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) }),
  });
}
