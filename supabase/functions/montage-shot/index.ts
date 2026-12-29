// AVT edge function — montage-shot
//
// The storyboard's "Montage" button, as a server call: a performance shot re-shot as a fast-cut sequence of angles
// and cutaways in the place of its scene's plate, in ONE Seedance 2.5 reference-to-video call through Control
// Center, filed on the shot UNSELECTED when the job runner finishes it (provider-jobs-tick → _shared/jobProgress.ts,
// settings.alternate). Built 16 Oct 2026 for the MCP (avt_montage / avt_call): Fendi — "the montage is the go-to
// for all performance shots … you do not need the browser; whatever you need the browser for, build it into the
// MCP."
//
// What it does, in order (the pure half is plan.ts; the words are _shared/montagePrompt.ts, a copy of the app's
// held to it by a test):
//   1. the shot (by id, or by spec key on the project's active variation) — its window on the song, its events;
//   2. its DRESSED take: the newest non-rejected clip on the shot whose derived_from.method is "dressed" (the
//      selected one first) and that take's place on the song (performance_syncs) — the montage wears what the video
//      wears. A shot with no dressed take is refused: dress it first. Or, `reference: { assetId }`, a SILENT clip
//      of him in the shot's outfit (a non-rapping stretch of a take, cut to the shot's length, filed as a video asset), placed
//      with its first frame on the shot's first frame: b-roll with him copies that clip's movement and his mouth
//      stays shut on its own (Fendi, 24 Oct 2026);
//   3. the place: the newest usable plate still (metadata lane world_still) of the scene the shot falls in
//      (variation_scenes by its start), else refused — generate the place first. No shoe picture is sent: every
//      shot of him is waist-up (Fendi, 17 Oct 2026) unless the call says framing: "whole_body" (rule 7 as amended
//      27 Nov 2026);
//   4. the scenes (the director's lines, one per line, each optionally timed "2.0-2.7 s: …"; absent = the dialog's
//      prefill), the prompt, the estimate;
//   5. the provider_jobs row FIRST (write-ahead, status queued), then proxy-provider-call → CC
//      video-providers-higgsfield-model (reference_to_video, seedance-2.5-reference, 720p by default, the project's
//      frame), then
//      the row's external_job_id. The tick runner polls the job, saves the clip and files it on the shot unselected
//      as a take in sync (its first frame = the dressed take's first frame on the song).
//
// `guide: { assetId }` with `continuous` (method guide-to-seedance, untested): a shot he is NOT in, generated from
// a guide clip: @Video1 = the guide (camera path, blocking), @Image1 = the place (the look). See Body.
//
// Continuity (a continuous take, guided or not): the shot's spec.continuity.location, .characters and .props (the
// board's override_json.continuity first, each list on its own) are sent as each entity's anchor picture with its
// words, after the caller's own pictures and within the cap of 8. A character is worded as the same person in every
// shot (face, skin tone, build, hair, clothes, weapon). The answer lists continuity.used and continuity.skipped with
// the reason; nothing is dropped silently. docs/rules/SCENE_CONTINUITY.md, docs/rules/CHARACTER_CONTINUITY.md.
//
// Cost: one Seedance 2.5 call, 720p, the dressed take's whole length (4 s → about $2.22 list; the API has charged
// ≈ $1.55 for it). dryRun: true answers with the exact prompt, request and job settings and sends nothing.
// continuous.resolution "1080p" (a continuous take only): about 2.5 times the 720p estimate, a price never charged
// and so NOT verified (the answer says so: estimateNote).
//
// Auth: the caller's user JWT (verify_jwt) and getUser(); anonymous sessions are refused. Everything is read and
// written as the caller (RLS), so a shot that is not theirs is simply not found. The source and the plate are
// signed as the caller for 24 h, as the browser signs them.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {
  clipAspect,
  planBrollMontage,
  planContinuous,
  planGuided,
  planMontage,
  type CastFacts,
  type GuideFacts,
  type PlateFacts,
  type ShotFacts,
  type TakeFacts,
  type MontageFace,
  type UsedReference,
} from "./plan.ts";
import type { FaceWords } from "../_shared/montagePrompt.ts";
import { continuousSeconds, continuousSongStart, lyricsInTake, type TakeLyric } from "../_shared/continuousPrompt.ts";
import { sliceVocals } from "../_shared/vocalSlice.ts";
import { GUIDE_METHOD_ID } from "../_shared/guidePrompt.ts";
import { GUIDE_UNPROVEN, guideClipOf, guidePreflight, guideRefusal, guideShapeGaps, guideTraceGaps } from "./guide.ts";
import { blockWithoutCurrentSpec, specFieldsFromBody, specGateCallFromBody } from "../_shared/shotSpecGate.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY_RE = /^[A-Za-z0-9_.-]{1,20}$/;
const SIGN_TTL = 86400;

type Body = {
  projectId: string;
  /** The shot row (shots.id) — or its spec key (c042) on the project's active variation, or on variationId. */
  shotId?: string;
  shotKey?: string;
  variationId?: string;
  /** The scenes, in order, one per line; a line may carry its own seconds ("2.0-2.7 s: …"). Absent = the dialog's prefill. */
  lines?: string;
  /** Answer with the exact request and send nothing. */
  dryRun?: boolean;
  /** Which verified method the caller says this is. Recorded on the job. Not a gate. */
  methodId?: string;
  /** The checklist the caller already showed. Recorded on the job. Not a gate. */
  preflight?: { acknowledged?: boolean; methodId?: string; deviations?: string[]; expectedUsd?: number; advisory?: string | null };
  /** "still": the montage with his mouth shut in every shot he is in — the same scenes, no mouth movement (b-roll with him; Fendi, 23 Oct 2026). */
  mouth?: "still";
  /**
   * A SILENT clip of him as @Video1 instead of the shot's dressed take: a stretch of a take where he is not rapping,
   * in the shot's outfit, at least the shot's length (one of the caller's project assets, a video). The montage
   * copies its movement, so his mouth stays shut on its own instead of being told to — every still-mouth re-shoot
   * of a rapping take came out stiff (Fendi, 24 Oct 2026: "non rapping footage should have been used for all b roll
   * shots"). The clip's first frame is placed on the shot's first frame (its own song time does not matter). The prompt
   * then copies the performance whole, mouth included (no "rapping", no still-mouth block), unless `mouth: "still"` is given too.
   */
  reference?: { assetId: string };
  /**
   * A GUIDE clip, with `continuous: { action }`, for a shot he is NOT in: one of the project's video assets (the 3D
   * scene's render of the shot) as @Video1 = camera path and blocking, look not copied. A shot he is in is refused:
   * ALTER, avt_alter_plan "new-location". docs/recipes/GUIDE_TO_SEEDANCE.md. The rest is at the end of this type.
   */
  guide?: { assetId: string };
  /**
   * With `reference` only: "loose" copies the silent clip LOOSELY — his identity and wardrobe locked to @Video1, his
   * posture and gestures following it, his face his own and alive, nothing pinned "exactly" (montagePrompt
   * MONTAGE_LOOSE). Fendi, 25 Oct 2026: every re-render that pinned every channel to a silent clip came out stiff and
   * robotic; the fluid 16 Oct original locked only the mouth. Default: the exact copy (MONTAGE_SILENT).
   */
  sync?: "loose";
  /**
   * His face pictures from the tool as extra references (after the place, the shoes and the cast): `true` sends the
   * artist's primary `character_features` face pictures labelled neutral, three_quarter_left and three_quarter_right
   * (the artist = the project's primary_artist cast entity); `{ featureIds }` names the face pictures instead (at most
   * 4). The prompt then says who he is from photographs (montagePrompt faceLine) — Fendi, 26 Oct 2026, on a render
   * whose face was not his: "you have so many images of my face in my tool you should be referencing".
   */
  face?: boolean | { featureIds: string[] };
  /* (Fendi, 26 Oct 2026: "a defining moment that we should be using all of our reference images to get character
   * continuity correct every time") — the pictures are ON by default on every shot he is in; `face: false` opts out. */
  /**
   * With `sync: "loose"` only: how much he moves — "still", "calm" or "lively" (montagePrompt MONTAGE_MOTION), said in
   * physical terms for the body; the face stays the exact copy. Fendi, 26 Oct 2026, on the first render whose face and
   * body held: "absolutely no movement … we need more control over character movement".
   */
  motion?: "still" | "calm" | "lively";
  /**
   * A montage with him only: "whole_body" frames him head to foot, at the size his distance in the place says
   * (montagePrompt WHOLE_BODY), in place of the three waist-up sentences every montage otherwise carries (NEVER_WIDER,
   * NO_FEET, WAIST_UP; Fendi, 17 Oct 2026: "Stop the full body shots"). Shot rule 7 as he amended it on 27 Nov 2026:
   * whole body is allowed when he is the size his distance in the scene says. Off unless asked; give @Video1 a clip
   * that shows him whole. Refused on a continuous take and on a shot he is not in (it would do nothing there).
   */
  framing?: "whole_body";
  /**
   * One continuous take instead of a montage (_shared/continuousPrompt.ts): one named camera move, no cuts, as long as
   * the lane allows. `withHim` false = a shot of the place or a detail (no take), even on a performance shot.
   * `images`: pictures after the place (@Image2 …) — a project asset (assetId) or a wardrobe picture (featureId) — and
   * what each is, in words.
   */
  continuous?: {
    camera: string;
    action: string;
    endMotion: string;
    seconds?: number;
    withHim?: boolean;
    images?: { assetId?: string; featureId?: string; as: string }[];
    /** "still": he is in it but never moves his mouth — no lyric lines, no vocals under it (b-roll with him; Fendi, 23 Oct 2026). */
    mouth?: "still";
    /** "720p" (default) or "1080p" (about 2.5x by the list rule; never charged yet). With `guide` also "480p". */
    resolution?: "720p" | "1080p" | "480p";
  };
  /* `guide` (declared above, after `reference`), in full. Sent as the ONE reference video, @Video1: the camera path,
   * the framing through the move, where each figure is and how it travels come from it; nothing of its look is copied
   * (it is a previs). The look is the place still's (@Image1) and `continuous.images` (@Image2 …). With a guide,
   * `continuous.action` says what is in the shot and what each figure does. The light: when the shot row names a
   * lighting entity its words are added as "The light: …"; nothing else is added (never the continuous take's
   * winter-dusk line), so a shot with no lighting entity gets the light only if the action says it. `camera` and
   * `endMotion` are optional. `seconds` is a number, default the guide's length; outside 4 to 15 it is sent at the
   * nearest of those and the dry run says what was asked and what is sent; text is refused. `resolution` is "480p",
   * "720p" (default) or "1080p". The guide's seconds are billed as a video input (the dry run shows the arithmetic
   * under `cost`). Recorded on the job as method `guide-to-seedance` with the guide's asset id, sha256, built set id
   * and plan revision (`settings.guide`); a guide whose record carries none of those is still sent and the checklist
   * says so. Untested: no result is approved (VERIFIED_METHODS.md, "Needs confirmation"). Refused, in words: a guide
   * without `continuous`; a guide on a shot he is in, or with `reference` (he is masked in, never redrawn: the plate guide
   * goes out with `continuous.withHim: false`, then his real take is laid over the plate by the mask-in job); an
   * asset that is not this project's, not a video, rejected, longer than 15 s or with no length on its record. */
};

type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v)
    ? v
    : typeof v === "string" && v.trim() && Number.isFinite(Number(v))
      ? Number(v)
      : null;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !anonKey) return json(500, { ok: false, error: "server_misconfigured" });

  const authHeader = req.headers.get("authorization") ?? "";
  if (!authHeader.toLowerCase().startsWith("bearer "))
    return json(401, { ok: false, error: "missing_bearer" });
  const user = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userErr } = await user.auth.getUser();
  if (userErr || !userData?.user) return json(401, { ok: false, error: "unauthenticated" });
  if ((userData.user as { is_anonymous?: boolean }).is_anonymous === true)
    return json(403, {
      ok: false,
      error: "sign_in_required",
      detail: "Sign in to shoot a montage.",
    });
  const userId = userData.user.id;

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, error: "invalid_json" });
  }
  const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
  if (!UUID_RE.test(projectId)) return json(400, { ok: false, error: "missing_project_id" });
  const dryRun = body.dryRun === true;
  const lines = typeof body.lines === "string" ? body.lines : null;
  {
    const specBlocked = await blockWithoutCurrentSpec(user, specGateCallFromBody(body as unknown as Record<string, unknown>, projectId, typeof body.shotId === "string" ? body.shotId : null));
    if (specBlocked) return json(specBlocked.status, specBlocked.body);
  }

  // 1. the project (its frame, its board) and the shot
  const { data: project, error: projErr } = await user
    .from("video_projects")
    .select("id, aspect_ratio, active_variation_id")
    .eq("id", projectId)
    .maybeSingle();
  if (projErr)
    return json(500, { ok: false, error: "project_lookup_failed", detail: projErr.message });
  if (!project) return json(404, { ok: false, error: "project_not_found" });

  let shotRow: Row | null = null;
  const shotId = typeof body.shotId === "string" ? body.shotId.trim() : "";
  const shotKey = typeof body.shotKey === "string" ? body.shotKey.trim() : "";
  const select =
    "id, spec_key, shot_type, timestamp_start, timestamp_end, variation_id, project_id, spec_json, generated_json, override_json, updated_at";
  if (shotId) {
    if (!UUID_RE.test(shotId)) return json(400, { ok: false, error: "bad_shot_id" });
    const { data, error } = await user
      .from("shots")
      .select(select)
      .eq("id", shotId)
      .eq("project_id", projectId)
      .maybeSingle();
    if (error) return json(500, { ok: false, error: "shot_lookup_failed", detail: error.message });
    shotRow = (data as Row | null) ?? null;
  } else if (shotKey) {
    if (!KEY_RE.test(shotKey)) return json(400, { ok: false, error: "bad_shot_key" });
    const variationId =
      typeof body.variationId === "string" && UUID_RE.test(body.variationId)
        ? body.variationId
        : str(project.active_variation_id);
    if (!variationId)
      return json(400, {
        ok: false,
        error: "no_variation",
        detail: "the project has no active variation; give variationId",
      });
    const { data, error } = await user
      .from("shots")
      .select(select)
      .eq("project_id", projectId)
      .eq("variation_id", variationId)
      .eq("spec_key", shotKey)
      .limit(1);
    if (error) return json(500, { ok: false, error: "shot_lookup_failed", detail: error.message });
    shotRow = (data?.[0] as Row | undefined) ?? null;
  } else {
    return json(400, {
      ok: false,
      error: "missing_shot",
      detail: "give shotId, or shotKey (c042) with the board's variationId",
    });
  }
  if (!shotRow) return json(404, { ok: false, error: "shot_not_found" });
  // the spec the board works from (override_json holds only the director's partial edits, never a whole spec)
  const spec = ((shotRow.spec_json as Row | null) ??
    (shotRow.generated_json as Row | null) ??
    {}) as Row;
  const specEvents = Array.isArray((shotRow.spec_json as Row | null)?.events)
    ? ((shotRow.spec_json as Row).events as unknown[])
    : [];
  const start = num(shotRow.timestamp_start);
  const end = num(shotRow.timestamp_end);
  if (start == null || end == null) return json(422, { ok: false, error: "shot_has_no_window" });
  const shotType = str(shotRow.shot_type) ?? str(spec.shotType);
  // a shot he is not in is a montage of the place and its people, with no take (plan.ts planBrollMontage)
  const continuous = body.continuous && typeof body.continuous === "object" ? body.continuous : null;
  const mouthStill = !!continuous && continuous.mouth === "still";
  const broll = continuous ? continuous.withHim === false || (continuous.withHim !== true && !!shotType && shotType !== "performance") : !!shotType && shotType !== "performance";
  const provenance = ((shotRow.generated_json as Row | null)?.provenance as Row | null) ?? null;
  const shot: ShotFacts = {
    id: String(shotRow.id),
    key: String(shotRow.spec_key),
    start,
    end,
    variationId: str(shotRow.variation_id),
    events: specEvents,
    madeFrom: {
      treatment: str(provenance?.treatment),
      sceneWrittenAt: str(provenance?.createdAt),
      shotUpdatedAt: str(shotRow.updated_at),
    },
  };

  // 2. the dressed take on the shot (a performance shot only)
  let take: TakeFacts | null = null;
  const reference = body.reference && typeof body.reference === "object" ? body.reference : null;
  const loose = body.sync === "loose";
  const faceWanted = body.face !== false;
  const motion = body.motion === "still" || body.motion === "calm" || body.motion === "lively" ? body.motion : undefined;
  if (body.motion !== undefined && !motion)
    return json(400, { ok: false, error: "bad_motion", detail: "motion is \"still\", \"calm\" or \"lively\"" });
  if (motion && !loose)
    return json(400, { ok: false, error: "motion_needs_loose", detail: "motion goes with sync: \"loose\"" });
  if (loose && (!reference || body.mouth === "still"))
    return json(400, { ok: false, error: "loose_needs_silent_reference", detail: "sync: \"loose\" goes with reference: { assetId } and without mouth: \"still\"" });
  const framing = body.framing === "whole_body" ? ("whole_body" as const) : undefined;
  if (body.framing !== undefined && !framing)
    return json(400, { ok: false, error: "bad_framing", detail: "framing is \"whole_body\", or left out for waist up" });
  if (framing && (continuous || broll))
    return json(400, { ok: false, error: "framing_needs_montage_with_him", detail: "framing: \"whole_body\" is for a montage with him in it: not a continuous take, not a shot he is not in" });
  // a guide clip (Body.guide): carried only by a continuous take of a shot he is not in; anything else is told why
  // in words, before any lookup (guide.ts), and the clip is read as the caller, by id and project
  let guide: GuideFacts | null = null;
  if (body.guide !== undefined && body.guide !== null) {
    // kept for the refusal's signature; the answer no longer depends on his mouth (he is masked in either way)
    const mouthAtRest = mouthStill || body.mouth === "still";
    const no = guideRefusal({ continuous: !!continuous, withHim: !broll, reference: !!reference, mouthAtRest, performanceShot: shotType === "performance" });
    if (no) return json(no.status, { ok: false, error: no.error, detail: no.detail });
    const found = await guideClipOf(
      async (id, pid) => {
        const { data, error } = await user
          .from("project_assets")
          .select("id, project_id, file_url, approval_status, sha256, duration_seconds, metadata_json")
          .eq("id", id)
          .eq("project_id", pid)
          .maybeSingle();
        return { data, error };
      },
      projectId,
      body.guide,
    );
    if (!found.ok) return json(found.status, { ok: false, error: found.error, detail: found.detail });
    guide = found.guide;
  }
  if (!broll) {
    const found = reference
      ? await referenceClipOf(user, projectId, shot.start, reference.assetId)
      : await dressedTakeOf(user, projectId, shot.id);
    if (!found.ok) return json(found.status, found.body);
    take = found.take;
  }

  // 3. the scene the shot falls in, and the newest usable plate still filed for it
  const sceneQuery = user
    .from("variation_scenes")
    .select("id, name, start_seconds, end_seconds, outfit_key")
    .eq("project_id", projectId)
    .lte("start_seconds", shot.start)
    .gt("end_seconds", shot.start)
    .order("updated_at", { ascending: false });
  const { data: sceneRows, error: sceneErr } = await (shot.variationId
    ? sceneQuery.eq("variation_id", shot.variationId)
    : sceneQuery);
  if (sceneErr)
    return json(500, { ok: false, error: "scene_lookup_failed", detail: sceneErr.message });
  const scene = (sceneRows?.[0] as Row | undefined) ?? null;
  if (!scene)
    return json(422, {
      ok: false,
      error: "no_scene",
      detail: `no scene of this board covers ${shot.start} s — the plate is the scene's`,
    });
  const { data: plateRows, error: plateErr } = await user
    .from("project_assets")
    .select("id, file_url, created_at, metadata_json")
    .eq("project_id", projectId)
    .eq("metadata_json->>lane", "world_still")
    .eq("metadata_json->>scene_title", String(scene.name))
    .order("created_at", { ascending: false })
    .limit(20);
  if (plateErr)
    return json(500, { ok: false, error: "plate_lookup_failed", detail: plateErr.message });
  // the place is an EMPTY plate (worlds/plate_*); a still with the scene's own people in it (worlds/scene_*) is its
  // cast — and the place too when the scene has no usable empty plate (its people are then @Image1's)
  const usable = ((plateRows ?? []) as Row[]).filter(
    (p) => ((p.metadata_json ?? {}) as Row).usable !== false,
  );
  const castRow = usable.find((p) => /\/worlds\/scene_/.test(String(p.file_url))) ?? null;
  const plateRow =
    usable.find((p) => /\/worlds\/plate_/.test(String(p.file_url))) ??
    castRow ??
    usable.find((p) => !/\.(mp4|mov|webm)$/i.test(String(p.file_url))) ??
    null;
  if (!plateRow)
    return json(422, {
      ok: false,
      error: "no_plate",
      detail: `scene "${scene.name}" has no usable plate to shoot the montage in — generate the place first`,
    });
  const plateMeta = (plateRow.metadata_json ?? {}) as Row;
  const plate: PlateFacts = {
    id: String(plateRow.id),
    bucket: str(plateMeta.bucket) ?? "project-references",
    path: String(plateRow.file_url),
    shotLabel: str(plateMeta.shot_label),
    sceneTitle: str(plateMeta.scene_title),
  };
  const cast: CastFacts | null = castRow
    ? {
        id: String(castRow.id),
        bucket: str(((castRow.metadata_json ?? {}) as Row).bucket) ?? "project-references",
        path: String(castRow.file_url),
      }
    : null;
  const assigned = await referenceAssignmentsOf(user, projectId, shot.id);
  if (!assigned.ok) return json(assigned.status, assigned.body);
  const assignedPlate = assigned.references.find((r) => r.kind === "plate");
  if (assignedPlate && assignedPlate.id !== plate.id) {
    plate.id = assignedPlate.id;
    plate.bucket = assignedPlate.bucket;
    plate.path = assignedPlate.path;
    plate.sceneTitle = assignedPlate.label;
  }

  // his face pictures (Body.face): the artist's character_features of feature_type "face", bucket artist-assets
  // (compose-look-proxy's rule: non-wardrobe features live there)
  let faces: MontageFace[] = [];
  let faceWords: FaceWords | null = null;
  if (faceWanted && take) {
    const found = await facesOf(user, projectId, str(shotRow?.variation_id) ?? null, body.face && typeof body.face === "object" ? (body.face as { featureIds?: unknown }).featureIds : null);
    if (!found.ok) return json(found.status, found.body);
    faces = found.faces;
    faceWords = found.words;
  }

  // no shoe picture is sent (Fendi, 17 Oct 2026: "Stop the full body shots … the shoes are an issue … they look huge
  // and not recreated correctly"): every shot of him is waist-up (WAIST_UP), and a shoe picture beside the place made
  // the model frame his feet. Shoes that matter are fixed on the footage itself (region swap).

  // the light the shot opens in, when it points at a lighting entity (the place itself is the picture)
  let light: string | null = null;
  const lightingKey = str((spec.continuity as Row | null)?.lighting);
  if (lightingKey) {
    const { data: ent } = await user
      .from("continuity_entities")
      .select("description, constraints")
      .eq("project_id", projectId)
      .eq("key", lightingKey)
      .limit(1);
    const e = (ent?.[0] as Row | undefined) ?? null;
    const sentence = (s: unknown) =>
      typeof s === "string" && s.trim() ? s.trim().replace(/[.\s]+$/, "") + "." : "";
    const words = e
      ? [sentence(e.description), sentence(e.constraints)].filter(Boolean).join(" ")
      : "";
    light = words || null;
  }

  // the song's beats (the newest analysis): untimed lines are cut on them
  const { data: analysisRows } = await user
    .from("song_analyses")
    .select("beat_map_json, analyzed_at")
    .eq("project_id", projectId)
    .order("analyzed_at", { ascending: false })
    .limit(1);
  const beatMap = (analysisRows?.[0] as Row | undefined)?.beat_map_json;
  const beats = Array.isArray(beatMap)
    ? (beatMap as Row[]).map((b) => num(b?.t)).filter((t): t is number => t != null)
    : [];

  // 4. the request
  // a continuous take's pictures after the place: the caller's own assets or wardrobe pictures, read as the caller (RLS)
  const contImages: { bucket: string; path: string; as: string }[] = [];
  for (const im of continuous?.images ?? []) {
    const as = typeof im?.as === "string" ? im.as.trim() : "";
    if (!as) return json(400, { ok: false, error: "image_without_words", detail: "say what each picture is (as)" });
    if (typeof im.assetId === "string" && UUID_RE.test(im.assetId)) {
      const { data: a } = await user.from("project_assets").select("id, file_url, metadata_json").eq("id", im.assetId).eq("project_id", projectId).maybeSingle();
      if (!a) return json(404, { ok: false, error: "image_not_found", detail: im.assetId });
      contImages.push({ bucket: str(((a.metadata_json ?? {}) as Row).bucket) ?? "project-references", path: String(a.file_url), as });
    } else if (typeof im.featureId === "string" && UUID_RE.test(im.featureId)) {
      const { data: f } = await user.from("character_features").select("id, storage_path").eq("id", im.featureId).maybeSingle();
      if (!f || !str(f.storage_path)) return json(404, { ok: false, error: "image_not_found", detail: im.featureId });
      contImages.push({ bucket: "wardrobe-refs", path: String(f.storage_path), as });
    } else return json(400, { ok: false, error: "bad_image", detail: "each picture is { assetId } or { featureId }, with as" });
  }
  if (contImages.length > 8) return json(400, { ok: false, error: "too_many_images", detail: "at most 8 pictures after the place" });
  // the scene's continuity (Fendi, 13 Dec 2026: "What's the purpose of building a scene if we weren't going to make
  // sure scene continuity wasn't respected"): every location and prop the shot points at (spec.continuity, the board's
  // override first) rides along after the caller's pictures, as its own picture with its own words, so the racks, the
  // cushion or the gate are sent as the same objects in every shot. Before this, only the lighting entity was read and
  // Seedance redrew the weapon racks differently from shot to shot (Meditate C6, C7, C19, D3 against C5 and C13a).
  // The characters too (spec.continuity.characters, the override first; Fendi, 13 Dec 2026: "You can't say you are using
  // character continuation and not using it"): each recurring person rides as the anchor picture of their entity, worded
  // as the same person in every shot. They count against the same cap; one that does not fit is listed as skipped.
  const continuityUsed: ContinuityPicture[] = [];
  const continuitySkipped: { key: string; why: string }[] = [];
  if (continuous) {
    const keys = continuityKeysOf(spec, shotRow.override_json);
    if (keys.length > 0) {
      const found = await continuityPicturesOf(user, projectId, shot.variationId ?? null, keys);
      if (!found.ok) return json(found.status, found.body);
      for (const c of found.used) {
        if (contImages.length >= 8) {
          continuitySkipped.push({ key: c.key, why: "no room: at most 8 pictures after the place" });
          continue;
        }
        contImages.push({ bucket: c.bucket, path: c.path, as: c.as });
        continuityUsed.push(c);
      }
      continuitySkipped.push(...found.skipped);
    }
  }
  if (continuous && faces.length > 0) {
    // his face pictures ride along, after the caller's pictures, as many as the cap leaves room for (the face set first)
    for (const f of faces.slice(0, Math.max(0, 8 - contImages.length)))
      contImages.push({ bucket: f.bucket, path: f.path, as: f.kind === "glasses" ? "his glasses: he wears exactly these frames, never another pair" : `a photograph of his face (${f.label.replace(/_/g, " ")}): he is this man, feature for feature, his mouth at rest as in it` });
  }
  // a continuous take with him: he raps the lyric lines that fall in it, over the song's vocals (@Audio1) — Fendi, 17 Oct
  // 2026: "Skip AI lip sync completely … him actually rapping the lyrics on camera … say the actual lyric line"
  let takeLyrics: TakeLyric[] = [];
  let vocals: { id: string; bucket: string; path: string; bytes: number | null } | null = null;
  let songWindow: [number, number] | null = null;
  if (continuous && take && !mouthStill) {
    const secs = continuousSeconds(continuous.seconds);
    const at = continuousSongStart(shot.start, shot.end, secs);
    songWindow = [at, Math.round((at + secs) * 1000) / 1000];
    const { data: lyricRows, error: lyricErr } = await user
      .from("lyric_lines")
      .select("start_seconds, end_seconds, text")
      .eq("project_id", projectId)
      .lt("start_seconds", songWindow[1])
      .gt("end_seconds", songWindow[0])
      .order("start_seconds", { ascending: true })
      .limit(40);
    if (lyricErr) return json(500, { ok: false, error: "lyrics_lookup_failed", detail: lyricErr.message });
    takeLyrics = lyricsInTake((lyricRows ?? []) as Row[] as { start_seconds: unknown; end_seconds: unknown; text: unknown }[], at, secs);
    // the newest vocals stem of the project (lipsync-shot separates it once per song)
    const { data: stems } = await user
      .from("project_assets")
      .select("id, file_url, metadata_json")
      .eq("project_id", projectId)
      .eq("asset_type", "other")
      .eq("metadata_json->>stem", "vocals")
      .order("created_at", { ascending: false })
      .limit(1);
    const stem = (stems?.[0] as Row | undefined) ?? null;
    if (stem) {
      const meta = (stem.metadata_json ?? {}) as Row;
      vocals = { id: String(stem.id), bucket: str(meta.bucket) ?? "project-audio", path: String(stem.file_url), bytes: num(meta.size_bytes) };
    }
  }
  const planned = continuous && guide
    ? planGuided({
        projectId,
        userId,
        aspect: project.aspect_ratio,
        shot,
        plate,
        guide,
        action: String(continuous.action ?? ""),
        camera: typeof continuous.camera === "string" ? continuous.camera : null,
        endMotion: typeof continuous.endMotion === "string" ? continuous.endMotion : null,
        seconds: continuous.seconds,
        resolution: continuous.resolution,
        images: contImages,
        light,
      })
    : continuous
    ? planContinuous({
        projectId,
        userId,
        aspect: project.aspect_ratio,
        shot,
        take,
        plate,
        camera: String(continuous.camera ?? ""),
        action: String(continuous.action ?? ""),
        endMotion: String(continuous.endMotion ?? ""),
        seconds: continuous.seconds,
        resolution: continuous.resolution,
        images: contImages,
        light,
        lyrics: takeLyrics,
        audio: !!vocals,
        ...(mouthStill ? { mouth: "still" as const } : {}),
      })
    : take
    ? planMontage({
        projectId,
        userId,
        aspect: project.aspect_ratio,
        shot,
        take,
        plate,
        lines,
        light,
        footwear: null,
        cast,
        faces,
        faceWords,
        beats,
        // a silent reference clip: the performance copied whole, nothing suppressed (montagePrompt MONTAGE_SILENT)
        ...(body.mouth === "still" ? { mouth: "still" as const } : reference ? { mouth: "silent" as const } : {}),
        ...(loose ? { sync: "loose" as const } : {}),
        ...(motion ? { motion } : {}),
        ...(framing ? { framing } : {}),
      })
    : planBrollMontage({
        projectId,
        userId,
        aspect: project.aspect_ratio,
        shot,
        plate,
        cast,
        lines,
        light,
        beats,
        references: assigned.references,
        // broll-without-him is one shot of the place. The found-footage montage and its internal cuts do not apply.
        singleShot: body.methodId === "broll-without-him",
        camera: str((spec.cameraMotion as Row | null)?.description),
        purpose: str(spec.purpose),
        treatment: str(spec.performanceDirection),
      });
  if (!planned.ok)
    return json(planned.status, { ok: false, error: planned.error, detail: planned.detail });
  const plan = planned.plan;
  if (reference && take)
    (plan.payload.settings as Row).reference = { assetId: take.id, silent: true, placedAtSongSeconds: shot.start };
  const settingsRow = plan.payload.settings as Row;
  // a guided take is recorded as what it is (planGuided sets guide-to-seedance); what the caller named is kept beside it
  if (body.methodId && !guide) settingsRow.method_id = body.methodId;
  if (body.methodId === "recipe-f-silent-broll" && !guide) settingsRow.method_version = 1;
  const preflight = guide
    ? guidePreflight(body.methodId, body.preflight, [...(plan.deviations ?? []), ...guideTraceGaps(guide), ...guideShapeGaps(guide, clipAspect(project.aspect_ratio))], plan.estimateUsd)
    : plan.references
    ? { ...(body.preflight ?? {}), references: plan.references }
    : body.preflight ?? null;
  if (preflight) settingsRow.preflight = preflight;
  if (continuityUsed.length > 0)
    settingsRow.continuity = continuityUsed.map((c) => ({ key: c.key, assetId: c.assetId }));
  const advisory = guide
    ? `${GUIDE_METHOD_ID} is under "Needs confirmation" in VERIFIED_METHODS.md: no result made this way has been approved. The call proceeds.`
    : broll && body.methodId === "recipe-f-silent-broll"
    ? "The verified method for a shot he is not performing in is the place montage, without him. This call is recipe-f-silent-broll. On this shot type the function does not use a silent clip. The call proceeds."
    : null;
  const facts = {
    mode: guide ? "guided" : continuous ? "continuous" : "montage",
    ...(guide
      ? {
          guide: { assetId: guide.id, path: guide.path, seconds: guide.seconds, sha256: guide.sha256, setId: guide.setId, planRevision: guide.planRevision, editRenderId: guide.editRenderId, madeBy: guide.madeBy },
          // every reference of the request by the name the prompt calls it, in the order it is sent
          labels: plan.labels ?? [],
          cost: { ...(plan.cost ?? {}), rule: "tokens = ceil(pixels x (inputVideoSeconds + outputSeconds) x 24 / 1024); usd = tokens / 1000 x usdPer1000Tokens x videoInputFactor" },
          unproven: GUIDE_UNPROVEN,
        }
      : {}),
    ...(continuous ? { pictures: contImages.map((i) => ({ path: i.path, as: i.as })) } : {}),
    ...(continuityUsed.length > 0 || continuitySkipped.length > 0
      ? {
          continuity: {
            used: continuityUsed.map((c) => ({ key: c.key, kind: c.kind, name: c.name, assetId: c.assetId, path: c.path })),
            skipped: continuitySkipped,
          },
        }
      : {}),
    ...(continuous && take ? { lyrics: takeLyrics, vocals: vocals ? { assetId: vocals.id, songWindow } : null } : {}),
    shot: { id: shot.id, key: shot.key, start: shot.start, end: shot.end },
    take: take
      ? {
          id: take.id,
          path: take.path,
          seconds: take.seconds,
          songStart: take.sync.offsetSeconds,
          ...(reference ? { reference: loose ? "silent clip, placed on the shot's first frame, copied loosely" : "silent clip, placed on the shot's first frame" } : {}),
          ...(faces.length > 0 ? { faces: faces.map((f) => ({ id: f.id, label: f.label, path: f.path })), faceWords } : {}),
          ...(motion ? { motion } : {}),
          ...(framing ? { framing } : {}),
        }
      : null,
    broll,
    scene: { id: String(scene.id), name: String(scene.name) },
    plate: { id: plate.id, path: plate.path },
    shoes: null,
    cast: plan.cast ? { id: plan.cast.id, path: plan.cast.path, isPlace: plan.cast.id === plate.id } : null,
    seconds: plan.seconds,
    songStart: plan.songStart,
    lead: plan.lead,
    scenes: plan.scenes,
    cutOnBeats: ((plan.payload.settings as Row).variant as Row | undefined)?.cutOn ?? null,
    thing: plan.thing,
    estimateUsd: plan.estimateUsd,
    ...(advisory ? { advisory } : {}),
    references: plan.references ?? null,
    preflight,
    ...(plan.body.resolution === "1080p"
      ? { estimateNote: "1080p: the published token rule, never yet charged; an estimate, not a verified price" }
      : guide && plan.body.resolution === "480p"
      ? { estimateNote: "480p: the published token rule, never yet charged; an estimate, not a verified price" }
      : {}),
    prompt: plan.prompt,
  };
  if (dryRun)
    return json(200, {
      ok: true,
      dryRun: true,
      ...facts,
      request: plan.body,
      settings: plan.payload.settings,
      note: "nothing was sent, spent or written",
    });

  // 5. sign the files as the caller, record the job, then spend
  // @Image1 the place, then the pictures after it in the order the prompt names them (his shoes, the scene's people)
  const extra = ((plan.payload.settings as Row).extraImages ?? []) as { bucket: string; path: string }[];
  // the one reference video: his take, or (a guided take, which has no take) the guide clip — never both
  const video = take ?? guide;
  const [srcSigned, stillSigned, ...extraSigned] = await Promise.all([
    video ? user.storage.from(video.bucket).createSignedUrl(video.path, SIGN_TTL) : null,
    user.storage.from(plate.bucket).createSignedUrl(plate.path, SIGN_TTL),
    ...extra.map((x) => user.storage.from(x.bucket).createSignedUrl(x.path, SIGN_TTL)),
  ]);
  if (srcSigned && (srcSigned.error || !srcSigned.data?.signedUrl))
    return json(500, { ok: false, error: "source_sign_failed", detail: srcSigned.error?.message });
  if (!stillSigned || stillSigned.error || !stillSigned.data?.signedUrl)
    return json(500, { ok: false, error: "plate_sign_failed", detail: stillSigned?.error?.message });
  const badExtra = extraSigned.find((x) => !x || x.error || !x.data?.signedUrl);
  if (badExtra !== undefined)
    return json(500, { ok: false, error: "picture_sign_failed", detail: badExtra?.error?.message });
  // the slice of the vocals under the take, stored next to the project's audio and sent as @Audio1
  let audioSignedUrl: string | null = null;
  if (vocals && songWindow) {
    const stemSigned = await user.storage.from(vocals.bucket).createSignedUrl(vocals.path, 600);
    if (stemSigned.error || !stemSigned.data?.signedUrl)
      return json(500, { ok: false, error: "vocals_sign_failed", detail: stemSigned.error?.message });
    const sliced = await sliceVocals(stemSigned.data.signedUrl, vocals.bytes, songWindow);
    if (!sliced.ok) return json(sliced.status, { ok: false, error: sliced.error, detail: sliced.detail });
    const audioPath = `${userId}/${projectId}/continuous/${shot.key}_${Date.now()}.wav`;
    const up = await user.storage.from("project-audio").upload(audioPath, sliced.wav, { contentType: "audio/wav", upsert: false });
    if (up.error) return json(500, { ok: false, error: "slice_store_failed", detail: up.error.message });
    const audioSigned = await user.storage.from("project-audio").createSignedUrl(audioPath, SIGN_TTL);
    if (audioSigned.error || !audioSigned.data?.signedUrl)
      return json(500, { ok: false, error: "slice_sign_failed", detail: audioSigned.error?.message });
    audioSignedUrl = audioSigned.data.signedUrl;
    (plan.payload.settings as Row).vocals = { assetId: vocals.id, audioPath, songWindow };
  }
  const requestBody = {
    ...plan.body,
    ...(srcSigned ? { referenceVideoUrls: [srcSigned.data!.signedUrl] } : {}),
    ...(audioSignedUrl ? { referenceAudioUrls: [audioSignedUrl] } : {}),
    referenceImageUrls: [stillSigned.data.signedUrl, ...extraSigned.map((x) => x!.data!.signedUrl)],
  };

  const { data: job, error: jobErr } = await user
    .from("provider_jobs")
    .insert({
      user_id: userId,
      project_id: projectId,
      ...(shot.variationId ? { variation_id: shot.variationId } : {}),
      provider: "higgsfield",
      status: "queued",
      request_payload_json: { ...plan.payload, ...specFieldsFromBody(body as unknown as Record<string, unknown>) },
    })
    .select("id")
    .single();
  if (jobErr || !job)
    return json(500, {
      ok: false,
      error: "job_record_failed",
      detail: jobErr?.message ?? "no row returned",
    });
  const rowId = String(job.id);

  let env: Row;
  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/proxy-provider-call`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anonKey, Authorization: authHeader },
      body: JSON.stringify({
        endpoint: "video-providers-higgsfield-model",
        method: "POST",
        body: requestBody,
      }),
    });
    const text = await res.text();
    try {
      env = JSON.parse(text) as Row;
    } catch {
      env = { ok: false, errorMessage: text.slice(0, 500) };
    }
    if (!res.ok || env.ok === false)
      throw new Error(String(env.errorMessage ?? env.error ?? env.detail ?? `HTTP ${res.status}`));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await user
      .from("provider_jobs")
      .update({ status: "failed", error_text: message.slice(0, 500) })
      .eq("id", rowId);
    return json(502, { ok: false, error: "provider_refused", detail: message, jobId: rowId });
  }
  const providerJobId = String(env.providerJobId ?? env.jobId ?? "");
  if (!providerJobId) {
    await user
      .from("provider_jobs")
      .update({
        status: "failed",
        error_text: "the provider answered without a job id",
        response_payload_json: env,
      })
      .eq("id", rowId);
    return json(502, { ok: false, error: "no_provider_job_id", jobId: rowId });
  }
  const { error: upErr } = await user
    .from("provider_jobs")
    .update({
      external_job_id: providerJobId,
      status: env.status === "running" ? "running" : "queued",
      response_payload_json: env,
    })
    .eq("id", rowId);
  if (upErr) {
    // the job is live and paid for: never report this as a failed submit, and never lose the id
    return json(200, {
      ok: true,
      ...facts,
      jobId: rowId,
      providerJobId,
      warning: `accepted by the provider as ${providerJobId}, but its record could not be updated — ${upErr.message}`,
    });
  }
  return json(200, {
    ok: true,
    ...facts,
    jobId: rowId,
    providerJobId,
    filedAs: "an alternate on the shot, unselected, once provider-jobs-tick finishes it (minutes)",
  });
});

type Found =
  | { ok: true; take: TakeFacts }
  | { ok: false; status: number; body: Record<string, unknown> };

const FACE_LABELS_DEFAULT = ["neutral", "three_quarter_left", "three_quarter_right", "side_profile_left", "side_profile_right"];
const FACE_BUCKET = "artist-assets";
const GLASSES_LABEL = "Glasses — Cazal MOD octagonal (multi-angle)";
const FACES_MAX = 6;

/**
 * His face pictures (Body.face): the project's primary-artist cast entity names the artist; that artist's primary
 * `character_features` of feature_type "face" (the default labels, or the ids given) are the pictures, in artist-assets.
 */
async function facesOf(
  user: import("https://esm.sh/@supabase/supabase-js@2.45.0").SupabaseClient,
  projectId: string,
  variationId: string | null,
  featureIds: unknown,
): Promise<{ ok: true; faces: MontageFace[]; words: FaceWords | null } | { ok: false; status: number; body: Record<string, unknown> }> {
  const fail = (status: number, body: Record<string, unknown>) => ({ ok: false as const, status, body: { ok: false, ...body } });
  const ids = Array.isArray(featureIds) ? featureIds.filter((x): x is string => typeof x === "string" && UUID_RE.test(x)) : null;
  if (featureIds != null && (!ids || ids.length === 0 || ids.length !== (featureIds as unknown[]).length))
    return fail(400, { error: "bad_face", detail: "face.featureIds must be character_features ids" });
  if (ids && ids.length > FACES_MAX) return fail(400, { error: "too_many_faces", detail: `at most ${FACES_MAX} face pictures` });
  let q = user.from("character_features").select("id, artist_id, feature_type, label, storage_path, is_primary");
  let artistId: string | null = null;
  if (ids) q = q.in("id", ids);
  else {
    const { data: ents, error: entErr } = await user
      .from("continuity_entities")
      .select("artist_id, variation_id")
      .eq("project_id", projectId)
      .eq("kind", "character")
      .eq("cast_role", "primary_artist")
      .not("artist_id", "is", null);
    if (entErr) return fail(500, { error: "face_lookup_failed", detail: entErr.message });
    const rows = (ents ?? []) as Row[];
    const ent = rows.find((e) => variationId && String(e.variation_id) === variationId) ?? rows[0] ?? null;
    if (!ent) return fail(422, { error: "no_artist", detail: "the project has no primary-artist cast entity with an artist record" });
    artistId = String(ent.artist_id);
    q = q.eq("artist_id", artistId).in("label", [...FACE_LABELS_DEFAULT, GLASSES_LABEL]);
  }
  const { data, error } = await q;
  if (error) return fail(500, { error: "face_lookup_failed", detail: error.message });
  const feats = ((data ?? []) as Row[]).filter((f) => str(f.storage_path) && (f.feature_type === "face" || (!ids && f.feature_type === "wardrobe_accessory" && f.label === GLASSES_LABEL)));
  if (feats.length === 0) return fail(422, { error: "no_face_pictures", detail: "no face pictures (character_features feature_type face) found for him" });
  const order = ids ?? [...FACE_LABELS_DEFAULT, GLASSES_LABEL];
  feats.sort((a, b) => order.indexOf(String(ids ? a.id : a.label)) - order.indexOf(String(ids ? b.id : b.label)));
  const faces: MontageFace[] = feats.slice(0, FACES_MAX).map((f) => ({
    id: String(f.id),
    // compose-look-proxy's rule: wardrobe_* features live in wardrobe-refs, the rest in artist-assets
    bucket: String(f.feature_type).startsWith("wardrobe_") ? "wardrobe-refs" : FACE_BUCKET,
    path: String(f.storage_path),
    label: f.feature_type === "face" ? String(f.label ?? "face") : "glasses",
    kind: f.feature_type === "face" ? ("face" as const) : ("glasses" as const),
  }));
  // his written identity: the artist record's face and eyewear lines and its continuity rules
  let words: FaceWords | null = null;
  const aid = artistId ?? str((feats[0] as Row).artist_id);
  if (aid) {
    const { data: artist } = await user.from("artists").select("identity_profile_json, continuity_rules").eq("id", aid).maybeSingle();
    const prof = ((artist as Row | null)?.identity_profile_json ?? {}) as Row;
    const rules = str((artist as Row | null)?.continuity_rules);
    words = {
      face: str(prof.face),
      eyewear: str(prof.eyewear),
      rules: rules ? rules.split(/\r?\n/).map((r) => r.trim()).filter(Boolean).slice(0, 4).join("; ") : null,
    };
  }
  return { ok: true, faces, words };
}

/**
 * A silent clip of him as the source (Body.reference): one of the caller's video assets, its length from its record,
 * placed with its first frame on the shot's first frame (offset = the shot's start, no drift). The planner then
 * checks it covers the shot like any take.
 */
async function referenceClipOf(
  user: import("https://esm.sh/@supabase/supabase-js@2.45.0").SupabaseClient,
  projectId: string,
  shotStart: number,
  assetId: unknown,
): Promise<Found> {
  const fail = (status: number, body: Record<string, unknown>): Found => ({ ok: false, status, body: { ok: false, ...body } });
  const id = typeof assetId === "string" ? assetId.trim() : "";
  if (!UUID_RE.test(id)) return fail(400, { error: "bad_reference", detail: "reference.assetId must be a project_assets id" });
  const { data: row, error } = await user
    .from("project_assets")
    .select("id, file_url, approval_status, metadata_json")
    .eq("id", id)
    .eq("project_id", projectId)
    .maybeSingle();
  if (error) return fail(500, { error: "reference_lookup_failed", detail: error.message });
  if (!row) return fail(404, { error: "reference_not_found", detail: "no asset of this project has that id" });
  const meta = ((row as Row).metadata_json ?? {}) as Row;
  const path = String((row as Row).file_url ?? "");
  const mime = str(meta.mime_type) ?? "";
  if (!(mime.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(path)))
    return fail(422, { error: "reference_not_video", detail: "the reference must be a video clip" });
  if ((row as Row).approval_status === "rejected")
    return fail(422, { error: "reference_rejected", detail: "the reference clip is marked rejected" });
  const seconds = num(meta.duration_seconds);
  if (seconds == null)
    return fail(422, { error: "reference_length_unknown", detail: "the reference clip's length is not on its record" });
  return {
    ok: true,
    take: {
      id: String((row as Row).id),
      bucket: str(meta.bucket) ?? "project-clips",
      path,
      seconds,
      shows: str(meta.shows),
      sync: { offsetSeconds: shotStart, driftPpm: 0 },
    },
  };
}

/**
 * Reference-role assignments on this shot: cast stills and plates. A read only.
 * A plate path (or a note that says plate) is the place; every other still is a cast picture.
 */
type ContinuityPicture = { key: string; kind: string; name: string; assetId: string; bucket: string; path: string; as: string };

/**
 * The location, character and prop keys a shot points at: the board's override first, else the spec's, for each list
 * on its own. In order (the place, then the characters, then the props), no repeats. The characters come before the
 * props so that a full cap drops a prop before a person (Fendi, 13 Dec 2026: "You can't say you are using character
 * continuation and not using it").
 */
function continuityKeysOf(spec: Row, override: unknown): string[] {
  const o = (override && typeof override === "object" ? (override as Row).continuity : null) as Row | null;
  const s = (spec.continuity && typeof spec.continuity === "object" ? spec.continuity : null) as Row | null;
  const list = (name: string): unknown[] =>
    Array.isArray(o?.[name]) ? (o?.[name] as unknown[]) : Array.isArray(s?.[name]) ? (s?.[name] as unknown[]) : [];
  const location = str(o?.location) ?? str(s?.location);
  const keys = [location, ...list("characters"), ...list("props")]
    .filter((k): k is string => typeof k === "string" && !!k.trim())
    .map((k) => k.trim());
  return [...new Set(keys)];
}

/** The words a continuity picture is sent with. A character is worded for a person, a place or a prop for objects. */
function continuityWords(kind: string, name: string, description: string | null, constraints: string | null): string {
  const sentence = (t: string | null) => (t && t.trim() ? t.trim().replace(/\s+/g, " ").replace(/[.\s]+$/, "") : "");
  const facts = [sentence(description), sentence(constraints)].filter(Boolean).join("; ");
  if (kind === "character")
    return `${name}, the same person in every shot of this video${facts ? ` (${facts})` : ""}: the same face, skin tone, build, hair, clothes and weapon as this picture shows, in every frame; never swapped for another person`;
  const what = kind === "location" ? `the place, ${name}` : `the ${name}`;
  return `${what}, the same in every shot of this video${facts ? ` (${facts})` : ""}: exactly as this picture shows it, the same objects, the same number of them, in the same order and size; nothing swapped, added or left out unless the action says one is taken`;
}

/**
 * The picture of each location, character or prop entity the shot points at: its approved asset, else the first of
 * its references. An entity with no picture, an archived one, a lighting entity or the primary artist (his likeness
 * comes from his face pictures and his takes, never from a still on an entity) is listed as skipped with the reason,
 * never silently dropped. A variation's own entity wins over a project-wide one of the same key.
 */
async function continuityPicturesOf(
  user: import("https://esm.sh/@supabase/supabase-js@2.45.0").SupabaseClient,
  projectId: string,
  variationId: string | null,
  keys: string[],
): Promise<
  | { ok: true; used: ContinuityPicture[]; skipped: { key: string; why: string }[] }
  | { ok: false; status: number; body: Record<string, unknown> }
> {
  const { data: rows, error } = await user
    .from("continuity_entities")
    .select("key, kind, name, description, constraints, approved_asset_id, reference_asset_ids, variation_id, archived, cast_role")
    .eq("project_id", projectId)
    .in("key", keys);
  if (error) return { ok: false, status: 500, body: { ok: false, error: "continuity_lookup_failed", detail: error.message } };
  const used: ContinuityPicture[] = [];
  const skipped: { key: string; why: string }[] = [];
  const chosen: { key: string; row: Row; assetId: string }[] = [];
  for (const key of keys) {
    const candidates = ((rows ?? []) as Row[]).filter(
      (r) => r.key === key && r.archived !== true && (r.variation_id == null || r.variation_id === variationId),
    );
    const row = candidates.find((r) => r.variation_id === variationId) ?? candidates[0] ?? null;
    if (!row) {
      skipped.push({ key, why: "no continuity entity of this project has this key" });
      continue;
    }
    if (row.kind !== "location" && row.kind !== "prop" && row.kind !== "character") {
      skipped.push({ key, why: `a ${String(row.kind)} entity: only locations, characters and props are sent as pictures here` });
      continue;
    }
    if (row.kind === "character" && row.cast_role === "primary_artist") {
      skipped.push({ key, why: "the primary artist: his likeness comes from his face pictures and his takes, never from an entity's still" });
      continue;
    }
    const refs = Array.isArray(row.reference_asset_ids) ? (row.reference_asset_ids as unknown[]) : [];
    const assetId = [row.approved_asset_id, ...refs].map((x) => (typeof x === "string" ? x : "")).find((x) => UUID_RE.test(x));
    if (!assetId) {
      skipped.push({ key, why: "the entity has no picture: set its approved asset or a reference" });
      continue;
    }
    chosen.push({ key, row, assetId });
  }
  if (chosen.length === 0) return { ok: true, used, skipped };
  const { data: assets, error: assetErr } = await user
    .from("project_assets")
    .select("id, file_url, metadata_json")
    .in("id", chosen.map((c) => c.assetId))
    .eq("project_id", projectId);
  if (assetErr) return { ok: false, status: 500, body: { ok: false, error: "continuity_lookup_failed", detail: assetErr.message } };
  const byId = new Map(((assets ?? []) as Row[]).map((a) => [String(a.id), a]));
  for (const c of chosen) {
    const a = byId.get(c.assetId);
    if (!a || /\.(mp4|mov|webm)$/i.test(String(a.file_url))) {
      skipped.push({ key: c.key, why: a ? "its picture is a clip, not a still" : "its picture is not an asset of this project" });
      continue;
    }
    const kind = String(c.row.kind);
    const name = str(c.row.name) ?? c.key;
    used.push({
      key: c.key,
      kind,
      name,
      assetId: c.assetId,
      bucket: str(((a.metadata_json ?? {}) as Row).bucket) ?? "project-references",
      path: String(a.file_url),
      as: continuityWords(kind, name, str(c.row.description), str(c.row.constraints)),
    });
  }
  return { ok: true, used, skipped };
}

async function referenceAssignmentsOf(
  user: import("https://esm.sh/@supabase/supabase-js@2.45.0").SupabaseClient,
  projectId: string,
  shotId: string,
): Promise<{ ok: true; references: UsedReference[] } | { ok: false; status: number; body: Record<string, unknown> }> {
  const fail = (status: number, error: string, detail: string) => ({
    ok: false as const,
    status,
    body: { ok: false, error, detail },
  });
  const { data: rows, error } = await user
    .from("shot_asset_assignments")
    .select("asset_id, notes, sort_order")
    .eq("shot_id", shotId)
    .eq("role", "reference")
    .order("sort_order", { ascending: true });
  if (error) return fail(500, "references_lookup_failed", error.message);
  const ids = ((rows ?? []) as Row[]).map((r) => String(r.asset_id)).filter((id) => UUID_RE.test(id));
  if (ids.length === 0) return { ok: true, references: [] };
  const { data: assets, error: assetErr } = await user
    .from("project_assets")
    .select("id, file_url, notes, metadata_json")
    .in("id", ids)
    .eq("project_id", projectId);
  if (assetErr) return fail(500, "references_lookup_failed", assetErr.message);
  const byId = new Map(((assets ?? []) as Row[]).map((a) => [String(a.id), a]));
  const references: UsedReference[] = [];
  for (const row of (rows ?? []) as Row[]) {
    const asset = byId.get(String(row.asset_id));
    if (!asset) continue;
    const path = String(asset.file_url ?? "");
    if (/\.(mp4|mov|webm)$/i.test(path)) continue;
    const note = str(row.notes) ?? str(asset.notes) ?? "";
    const kind: UsedReference["kind"] = /\/plate_|\/worlds\/plate|\bplate\b/i.test(`${path} ${note}`) ? "plate" : "cast";
    const file = path.split("/").pop()?.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ") ?? "reference";
    references.push({
      id: String(asset.id),
      bucket: str(((asset.metadata_json ?? {}) as Row).bucket) ?? "project-references",
      path,
      kind,
      label: note || file,
    });
  }
  return { ok: true, references };
}

/** The dressed take on the shot, the selected one first, else the newest; and its place on the song. */
// NOTE: `ReturnType<typeof createClient>` resolves the schema param to `never` under
// Deno check, while instantiated clients carry `<any, "public", any>` — use the bare
// `SupabaseClient` default generics, same pattern as `_shared/jacketInpaintPipeline.ts`.
async function dressedTakeOf(
  user: import("https://esm.sh/@supabase/supabase-js@2.45.0").SupabaseClient,
  projectId: string,
  shotId: string,
): Promise<Found> {
  const fail = (status: number, body: Record<string, unknown>): Found => ({
    ok: false,
    status,
    body: { ok: false, ...body },
  });
  const { data: dressedRows, error: dressedErr } = await user
    .from("project_assets")
    .select("id, file_url, approval_status, created_at, metadata_json")
    .eq("shot_id", shotId)
    .eq("metadata_json->derived_from->>method", "dressed")
    .neq("approval_status", "rejected")
    .order("created_at", { ascending: false })
    .limit(20);
  if (dressedErr) return fail(500, { error: "take_lookup_failed", detail: dressedErr.message });
  // a take marked usable:false (the wrong clothes) is never re-shot, even when it is the newest
  const dressed = ((dressedRows ?? []) as Row[]).filter(
    (d) => ((d.metadata_json ?? {}) as Row).usable !== false,
  );
  if (dressed.length === 0)
    return fail(422, {
      error: "no_dressed_take",
      detail:
        "this shot has no usable dressed take to re-shoot — dress it first (the montage wears what the video wears)",
    });
  const { data: assignments } = await user
    .from("shot_asset_assignments")
    .select("asset_id, is_primary")
    .eq("shot_id", shotId)
    .eq("is_primary", true);
  const primary = new Set(((assignments ?? []) as Row[]).map((a) => String(a.asset_id)));
  const takeRow = dressed.find((d) => primary.has(String(d.id))) ?? dressed[0];
  const takeMeta = (takeRow.metadata_json ?? {}) as Row;
  const takeSeconds = num(takeMeta.duration_seconds);
  if (takeSeconds == null)
    return fail(422, {
      error: "take_length_unknown",
      detail: "the dressed take's length is not on its record",
    });
  const { data: syncRows, error: syncErr } = await user
    .from("performance_syncs")
    .select("offset_seconds, drift_ppm, status")
    .eq("project_id", projectId)
    .eq("performance_asset_id", String(takeRow.id))
    .in("status", ["confirmed", "manual"])
    .order("updated_at", { ascending: false })
    .limit(1);
  if (syncErr) return fail(500, { error: "sync_lookup_failed", detail: syncErr.message });
  const sync = (syncRows?.[0] as Row | undefined) ?? null;
  const offset = sync ? num(sync.offset_seconds) : null;
  if (offset == null)
    return fail(422, {
      error: "take_not_in_sync",
      detail: "the dressed take's match to the song could not be found",
    });
  return {
    ok: true,
    take: {
      id: String(takeRow.id),
      bucket: str(takeMeta.bucket) ?? "project-clips",
      path: String(takeRow.file_url),
      seconds: takeSeconds,
      shows: str(takeMeta.shows),
      sync: { offsetSeconds: offset, driftPpm: num(sync?.drift_ppm) ?? 0 },
    },
  };
}
