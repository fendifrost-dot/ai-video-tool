import { useMemo } from "react";
import { wellFormedObjectPath } from "../../../supabase/functions/_shared/storageAccess";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Json, ProjectAsset, Shot, Tables } from "@/integrations/supabase/aliases";
import { getSessionWithTimeout } from "@/lib/authSession";
import { bucketForAssetType, projectAssetsKeys } from "@/lib/queries/projectAssets";
import { useProject } from "@/lib/queries/projects";
import { useProjectShots } from "@/lib/queries/shots";
import { storyboardKeys } from "@/lib/queries/storyboard";
import { isVideoPath } from "@/lib/storyboard/media";
import {
  buildStoragePath,
  deleteFromBucket,
  makeUploadFilename,
  signedUrl,
  uploadBytesToBucket,
  uploadResumableToBucket,
} from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL, STREAM_THRESHOLD_BYTES } from "@/lib/uploadLimits";

type MatchBucket = "project-clips" | "project-references" | "project-exports";

export type MatchSource = {
  /** One file can be the chosen take on two shots with different looks. */
  id: string;
  assetId: string;
  projectId: string;
  userId: string;
  shotId: string | null;
  shotNumber: number | null;
  name: string;
  label: string;
  performance: boolean;
  duration: number | null;
  bucket: MatchBucket;
  path: string;
  eligible: boolean;
};

// Fetch only the few metadata fields needed here. Full records can contain entire shot lists and frame analyses.
const COLUMNS =
  "id,user_id,project_id,shot_id,asset_type,file_url,approval_status,footage_role,notes,duration_seconds,tags,bucket:metadata_json->>bucket,mime:metadata_json->>mime_type,filename:metadata_json->>original_filename,seconds:metadata_json->>duration_seconds,preview:metadata_json->effects_preview";
type Clip = Pick<
  ProjectAsset,
  | "id"
  | "user_id"
  | "project_id"
  | "shot_id"
  | "asset_type"
  | "file_url"
  | "approval_status"
  | "footage_role"
  | "notes"
  | "duration_seconds"
  | "tags"
> & {
  bucket: string | null;
  mime: string | null;
  filename: string | null;
  seconds: string | null;
  preview: Json | null;
};
type BoardShot = Pick<Shot, "id" | "project_id" | "variation_id" | "shot_number" | "status">;
type Primary = Pick<
  Tables<"shot_asset_assignments">,
  "shot_id" | "asset_id" | "role" | "project_id" | "variation_id" | "excluded" | "is_primary"
>;

const catalogKey = (projectId: string) =>
  [...projectAssetsKeys.forProject(projectId), "shot-match"] as const;

async function fetchClips(projectId: string, signal: AbortSignal): Promise<Clip[]> {
  const clips: Clip[] = [];
  // Cursor paging keeps oldest takes available on projects beyond the API's row cap.
  for (;;) {
    let query = supabase
      .from("project_assets")
      .select(COLUMNS)
      .eq("project_id", projectId)
      .in("approval_status", ["approved", "pending"])
      .neq("asset_type", "audio")
      .order("id")
      .limit(500);
    if (clips.length) query = query.gt("id", clips[clips.length - 1].id);
    const { data, error } = await query.abortSignal(signal);
    if (error) throw new Error(error.message);
    clips.push(...data);
    if (data.length < 500) return clips;
  }
}

function bucketOf(clip: Clip): MatchBucket | null {
  const bucket = clip.bucket || bucketForAssetType(clip.asset_type);
  return bucket === "project-clips" ||
    bucket === "project-references" ||
    bucket === "project-exports"
    ? bucket
    : null;
}

function usable(clip: Clip) {
  return (
    (clip.approval_status === "approved" || clip.approval_status === "pending") &&
    !clip.tags?.includes("superseded") &&
    !clip.preview &&
    clip.asset_type !== "audio" &&
    isVideoPath(clip.file_url, clip.mime)
  );
}

/**
 * Clip approvals are project-wide, including approved uploads with no shot.
 * A shot approval applies only to the chosen video on that board, never every pending option for the shot.
 * Other project videos (including unapproved camera takes) can supply a look without becoming targets.
 */
export function matchSources(
  projectId: string,
  variationId: string | null,
  clips: Clip[],
  shots: BoardShot[],
  primaries: Primary[],
) {
  const board = new Map(
    shots
      .filter((s) => s.project_id === projectId && s.variation_id === variationId)
      .map((s) => [s.id, s]),
  );
  const approved = new Map<string, Set<string>>();
  for (const a of primaries) {
    if (
      a.project_id !== projectId ||
      a.variation_id !== variationId ||
      !a.is_primary ||
      a.excluded ||
      a.role === "reference" ||
      board.get(a.shot_id)?.status !== "approved"
    )
      continue;
    const ids = approved.get(a.asset_id) ?? new Set<string>();
    ids.add(a.shot_id);
    approved.set(a.asset_id, ids);
  }
  const options: MatchSource[] = [];
  for (const clip of clips) {
    if (clip.project_id !== projectId || !usable(clip)) continue;
    const bucket = bucketOf(clip);
    if (!bucket) continue;
    const name = (
      clip.filename?.trim() ||
      clip.notes?.trim() ||
      clip.file_url.split("/").pop() ||
      clip.id
    ).slice(0, 100);
    const seconds = Number(clip.duration_seconds ?? clip.seconds);
    const chosen = approved.get(clip.id);
    const shotIds = new Set<string | null>(chosen);
    if (!shotIds.size || (clip.shot_id && clip.approval_status === "approved"))
      shotIds.add(clip.shot_id);
    for (const shotId of shotIds) {
      const shotNumber = shotId ? (board.get(shotId)?.shot_number ?? null) : null;
      const performance = clip.footage_role === "performance";
      const prefix = shotNumber == null ? "" : `Shot ${shotNumber} · `;
      options.push({
        id: shotId ? `${clip.id}:${shotId}` : clip.id,
        assetId: clip.id,
        projectId,
        userId: clip.user_id,
        shotId,
        shotNumber,
        name,
        label: `${prefix}${performance ? "Performance · " : ""}${name}`,
        performance,
        duration: seconds > 0 && Number.isFinite(seconds) ? seconds : null,
        bucket,
        path: clip.file_url,
        eligible: clip.approval_status === "approved" || !!(shotId && chosen?.has(shotId)),
      });
    }
  }
  // Multiple generations often arrive with the same filename, even on a single shot.
  const labels = new Map<string, number>();
  for (const item of options) labels.set(item.label, (labels.get(item.label) ?? 0) + 1);
  for (const item of options) {
    if (labels.get(item.label)! > 1) item.label += " · " + item.assetId.slice(0, 8);
  }
  const collator = new Intl.Collator(undefined, { numeric: true });
  options.sort(
    (a, b) =>
      (a.shotNumber ?? Infinity) - (b.shotNumber ?? Infinity) || collator.compare(a.name, b.name),
  );
  // The reference is measured once per original, irrespective of how many shots use it.
  const references = [...new Map(options.map((s) => [s.assetId, s])).values()];
  return { references, targets: options.filter((s) => s.eligible) };
}

export function useMatchSources(projectId: string) {
  const project = useProject(projectId);
  const variationId = project.data?.active_variation_id ?? null;
  const shots = useProjectShots(projectId);
  const clips = useQuery({
    queryKey: catalogKey(projectId),
    queryFn: ({ signal }) => fetchClips(projectId, signal),
    enabled: !!projectId,
  });
  // A primary is unique per shot, and the current board has at most 400 slots.
  const primaries = useQuery({
    queryKey: [...storyboardKeys.assignments(projectId, variationId), "shot-match"],
    enabled: !!projectId && !!variationId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shot_asset_assignments")
        .select("project_id,variation_id,asset_id,shot_id,is_primary,excluded,role")
        .eq("project_id", projectId)
        .eq("variation_id", variationId!)
        .eq("is_primary", true);
      if (error) throw new Error(error.message);
      return data;
    },
  });
  const catalog = useMemo(
    () =>
      matchSources(
        projectId,
        variationId,
        clips.data ?? [],
        shots.data ?? [],
        primaries.data ?? [],
      ),
    [projectId, variationId, clips.data, shots.data, primaries.data],
  );
  return {
    ...catalog,
    variationId,
    isLoading: project.isLoading || clips.isLoading || shots.isLoading || primaries.isLoading,
    error: project.error ?? clips.error ?? shots.error ?? primaries.error,
  };
}

/** Short-lived, in-memory URL only. Never store one in group or asset metadata. */
export async function matchMediaUrl(source: MatchSource, signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted();
  const { user } = await getSessionWithTimeout();
  const denied = new Error("This video is outside this project’s private media library.");
  if (
    user.id !== source.userId ||
    !wellFormedObjectPath(source.path) ||
    /\p{Cc}/u.test(source.path)
  )
    throw denied;
  const parts = source.path.split("/");
  if (parts.length < 3 || parts[1] !== source.projectId) throw denied;
  // Older uploads sometimes live under an anonymous session's folder. Check the caller's
  // existing read grant on that exact folder and project before asking Storage to sign it.
  if (parts[0] !== user.id) {
    const { data, error } = await supabase.rpc("storage_legacy_folder_access", {
      bucket: source.bucket,
      object_name: source.path,
    });
    if (error || data !== true) throw denied;
  }
  signal?.throwIfAborted();
  return signedUrl(source.bucket, source.path);
}

/** Read the private original, never the smaller playback proxy. */
export async function fetchMatchSource(source: MatchSource, signal?: AbortSignal): Promise<Blob> {
  const url = await matchMediaUrl(source, signal);
  signal?.throwIfAborted();
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Could not read the original clip (HTTP ${response.status}).`);
  const blob = await response.blob();
  if (!blob.size) throw new Error("The original clip is empty.");
  return blob;
}

type FileMatch = {
  source: MatchSource;
  blob: Blob;
  groupName: string;
  recipe: unknown;
  media?: { width: number; height: number; duration: number };
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
};

/** A batch may run for a while. Refuse an approval withdrawn or an original replaced since selection. */
async function checkTarget(source: MatchSource) {
  const { data: clip, error } = await supabase
    .from("project_assets")
    .select(COLUMNS)
    .eq("project_id", source.projectId)
    .eq("user_id", source.userId)
    .eq("id", source.assetId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const changed = new Error("This clip or its approval has changed. Refresh and select it again.");
  if (!clip || !usable(clip) || bucketOf(clip) !== source.bucket || clip.file_url !== source.path)
    throw changed;
  if (clip.approval_status === "approved" && clip.shot_id === source.shotId) return;
  // Approval came from the shot, or the same file is being used again on a different shot.
  if (!source.shotId) throw changed;
  const { data: shot, error: shotError } = await supabase
    .from("shots")
    .select("variation_id,status")
    .eq("project_id", source.projectId)
    .eq("id", source.shotId)
    .maybeSingle();
  if (shotError) throw new Error(shotError.message);
  if (!shot?.variation_id || shot.status !== "approved") throw changed;
  const { data: primary, error: assignmentError } = await supabase
    .from("shot_asset_assignments")
    .select("id")
    .eq("project_id", source.projectId)
    .eq("variation_id", shot.variation_id)
    .eq("shot_id", source.shotId)
    .eq("asset_id", source.assetId)
    .eq("is_primary", true)
    .eq("excluded", false)
    .neq("role", "reference")
    .maybeSingle();
  if (assignmentError) throw new Error(assignmentError.message);
  if (!primary) throw changed;
}

// A legacy shot may have no spec, or several cuts with different specs. Without a unique current spec,
// keep a review copy in the project library only. Its source shot is provenance, never an assignment.
async function shotSpec(projectId: string, shotId: string | null) {
  if (!shotId) return null;
  const { data, error } = await supabase
    .from("shot_specs")
    .select("id,spec_hash")
    .eq("project_id", projectId)
    .eq("shot_id", shotId)
    .eq("stale", false)
    .limit(2);
  if (error) throw new Error(error.message);
  if (data.length !== 1 || !data[0].spec_hash) return null;
  return { shot_spec_id: data[0].id, shot_spec_hash: data[0].spec_hash };
}

/** A new review copy per render. Never write to the source, approval, primary assignments or cut. */
export async function fileMatch(projectId: string, input: FileMatch): Promise<ProjectAsset> {
  const { source, blob, groupName, recipe, media, signal, onProgress } = input;
  signal?.throwIfAborted();
  if (source.projectId !== projectId || !source.eligible)
    throw new Error("Select an approved target in this project.");
  if (!blob.size || blob.size > MAX_UPLOAD_BYTES)
    throw new Error(`The matched clip must be between 1 byte and ${MAX_UPLOAD_LABEL}.`);
  const { user } = await getSessionWithTimeout();
  if (user.id !== source.userId)
    throw new Error("Sign back in with the account that opened this clip.");

  await checkTarget(source);
  const spec = await shotSpec(projectId, source.shotId);
  const name = `${groupName} · ${source.name.replace(/\.[^.]+$/, "")}.mp4`;
  const filename = makeUploadFilename(name);
  const path = buildStoragePath(user.id, projectId, "matched", filename);
  const duration = media?.duration ?? source.duration;
  const metadata = {
    bucket: "project-clips",
    original_filename: name,
    mime_type: "video/mp4",
    size_bytes: blob.size,
    duration_seconds: duration,
    width: media?.width,
    height: media?.height,
    ...spec,
    shot_match: {
      version: 1,
      source_asset_id: source.assetId,
      source_shot_id: source.shotId,
      group: groupName,
      recipe,
    },
  };
  signal?.throwIfAborted();
  if (blob.size > STREAM_THRESHOLD_BYTES) {
    await uploadResumableToBucket(
      "project-clips",
      path,
      new File([blob], filename, { type: "video/mp4" }),
      { onProgress },
    );
  } else {
    await uploadBytesToBucket("project-clips", path, blob, "video/mp4");
  }
  if (signal?.aborted) {
    await deleteFromBucket("project-clips", path);
    signal.throwIfAborted();
  }
  const { data, error, status } = await supabase
    .from("project_assets")
    .insert({
      user_id: user.id,
      project_id: projectId,
      shot_id: spec ? source.shotId : null,
      parent_asset_id: source.assetId,
      asset_type: "edited_clip",
      origin: "edit",
      source_tool: "manual",
      approval_status: "pending",
      tags: ["review"],
      file_url: path,
      size_bytes: blob.size,
      duration_seconds: duration,
      width: media?.width,
      height: media?.height,
      notes: `Color and grain · ${name}`,
      metadata_json: metadata as NonNullable<Json>,
    })
    .select("*")
    .single();
  if (error) {
    // A dropped connection may hide a successful commit. Only clean up a definitively refused insert.
    if (status >= 400 && status < 500)
      await deleteFromBucket("project-clips", path).catch(() => undefined);
    throw new Error(`Could not file the matched clip. ${error.message}`);
  }
  onProgress?.(1);
  return data;
}

export function useFileMatch(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    // Completed mutation variables include the MP4. Release each previous item as the batch advances.
    gcTime: 0,
    mutationFn: (input: FileMatch) => fileMatch(projectId, input),
    onSuccess: (asset) => {
      // Use the actual returned row for a new reference. Avoid a full catalog fetch per batch item.
      const metadata = asset.metadata_json as { original_filename: string };
      qc.setQueryData<Clip[]>(catalogKey(asset.project_id), (prev) =>
        !prev || prev.some((c) => c.id === asset.id)
          ? prev
          : [
              ...prev,
              {
                ...asset,
                bucket: "project-clips",
                mime: "video/mp4",
                filename: metadata.original_filename,
                seconds: null,
                preview: null,
              },
            ],
      );
      void qc.invalidateQueries({
        queryKey: projectAssetsKeys.forProject(asset.project_id),
        exact: true,
      });
      if (asset.shot_id)
        void qc.invalidateQueries({ queryKey: projectAssetsKeys.forShot(asset.shot_id) });
    },
  });
}
