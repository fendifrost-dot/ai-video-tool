// montage-shot — the guide clip (Body.guide): one of the caller's project video assets, checked the way
// `reference.assetId` is (index.ts referenceClipOf): read as the caller, by id AND project, so a clip of another
// project or another owner is simply not found. No network or database here: index.ts hands in the read.
//
// What comes back also carries the trace a generated shot keeps to its guide: the file's sha256, and the built set
// and plan revision the guide was rendered from, when the record has them. Those keys are the ones the worker's
// built-set outputs are filed with today (edit-render-worker-api: metadata_json.set_id, plan_revision,
// edit_render_id, method_id, sha256). A record without them is still a guide; the trace is then the id and the path.

import { GUIDE_METHOD_ID, GUIDE_REGISTRY_STATUS } from "../_shared/guidePrompt.ts";
import type { GuideFacts, Refusal } from "./plan.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA_RE = /^[0-9a-f]{64}$/i;
const VIDEO_FILE_RE = /\.(mp4|mov|webm)$/i;

type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null;
const refuse = (status: number, error: string, detail: string): Refusal => ({ ok: false, status, error, detail });

/** What the caller asked for, as an id — or why it is not one. */
export function guideIdOf(guide: unknown): { ok: true; id: string } | Refusal {
  const id = guide && typeof guide === "object" && typeof (guide as Row).assetId === "string" ? ((guide as Row).assetId as string).trim() : "";
  if (!UUID_RE.test(id)) return refuse(400, "bad_guide", "guide is { assetId }: the id of one of this project's video assets (a guide clip)");
  return { ok: true, id };
}

/**
 * The guide from its asset row, or why it cannot be one. `row` is what the caller's own read returned for that id
 * in that project (null when nothing came back: not theirs, not this project's, or not there).
 */
export function guideFromRow(row: Row | null | undefined, projectId: string): { ok: true; guide: GuideFacts } | Refusal {
  // a row of another project is treated as absent even if a read returned it
  if (!row || (row.project_id !== undefined && String(row.project_id) !== projectId))
    return refuse(404, "guide_not_found", "no asset of this project has that id");
  const meta = (row.metadata_json && typeof row.metadata_json === "object" ? row.metadata_json : {}) as Row;
  const path = String(row.file_url ?? "");
  const mime = str(meta.mime_type) ?? "";
  if (!(mime.startsWith("video/") || VIDEO_FILE_RE.test(path)))
    return refuse(422, "guide_not_video", "the guide must be a video clip: a picture carries no camera path and no movement");
  if (row.approval_status === "rejected") return refuse(422, "guide_rejected", "the guide clip is marked rejected");
  const seconds = num(row.duration_seconds) ?? num(meta.duration_seconds);
  if (seconds == null || !(seconds > 0)) return refuse(422, "guide_length_unknown", "the guide clip's length is not on its record");
  const sha = str(row.sha256) ?? str(meta.sha256);
  const setId = str(meta.set_id) ?? str(meta.built_set_id);
  const revision = num(meta.plan_revision);
  const job = str(meta.edit_render_id);
  return {
    ok: true,
    guide: {
      id: String(row.id),
      bucket: str(meta.bucket) ?? "project-clips",
      path,
      seconds,
      sha256: sha && SHA_RE.test(sha) ? sha.toLowerCase() : null,
      setId: setId && UUID_RE.test(setId) ? setId : null,
      planRevision: revision != null && Number.isInteger(revision) && revision >= 1 ? revision : null,
      editRenderId: job && UUID_RE.test(job) ? job : null,
      madeBy: str(meta.method_id),
    },
  };
}

export type GuideRead = (id: string, projectId: string) => Promise<{ data: unknown; error: { message: string } | null }>;

/** Body.guide to a guide: the id checked, the row read as the caller, the row checked. */
export async function guideClipOf(read: GuideRead, projectId: string, guide: unknown): Promise<{ ok: true; guide: GuideFacts } | Refusal> {
  const named = guideIdOf(guide);
  if (!named.ok) return named;
  const { data, error } = await read(named.id, projectId);
  if (error) return refuse(500, "guide_lookup_failed", error.message);
  return guideFromRow((data as Row | null) ?? null, projectId);
}

/**
 * Who a guide on montage-shot is for. A shot he is IN is not generated from a guide here: he is kept by ALTER, with
 * the guide clip as the clip that is edited (decided 10 Dec 2026: how he appears in a generated shot already has a
 * method in AVT, so no second one is built here; docs/rules/BLENDER_SCENE_THEN_SEEDANCE.md; the run sheet is
 * docs/recipes/GUIDE_TO_SEEDANCE.md). Said in words, never ignored.
 *
 * ALTER's `performance` is about his MOUTH, not about his being in the shot: true only when he raps in it (the mouth
 * rule goes in the prompt and the mouth gate judges the draft); false when his mouth is at rest. So the answer names
 * the one this call asked for, and names both when the call does not say.
 */
export const GUIDE_NEEDS_CONTINUOUS =
  "a guide goes with continuous: { action } — one take that follows the guide's one camera path. A montage cuts between angles, so it cannot follow one. Nothing was sent.";
const ALTER_HEAD =
  "a shot he is in is not generated from a guide on montage-shot. He is kept by ALTER: the guide clip, with his real take on its card, is the clip that is edited. Plan it with avt_alter_plan (preset \"new-location\", video_url = the guide clip, the place as the target frame, his face pictures) and ";
const ALTER_TAIL =
  " The run sheet is docs/recipes/GUIDE_TO_SEEDANCE.md, \"Guide to ALTER\". For a shot of the place or its people without him, say continuous.withHim: false and give no reference. Nothing was sent.";
/** He raps in the shot this call asked for. */
export const GUIDE_WITH_HIM_RAPPING_GOES_TO_ALTER =
  `${ALTER_HEAD}performance: true, because this call has him rapping in the shot. (performance: true only when he raps in it; when his mouth is at rest it is performance: false.)${ALTER_TAIL}`;
/** He is in the shot this call asked for with his mouth at rest: mouth: "still", or a silent reference clip. */
export const GUIDE_WITH_HIM_AT_REST_GOES_TO_ALTER =
  `${ALTER_HEAD}performance: false, because this call has him in the shot with his mouth at rest (mouth: \"still\", or a silent reference clip). performance: true is only for a shot he raps in: it would put the rapping mouth rule and the mouth gate on a mouth that does not move.${ALTER_TAIL}`;
/**
 * He is put into a shot that is not a performance shot, and the call says nothing of his mouth. The call does not
 * settle it (the same call without a guide has him rap the lyric lines), so neither value is picked: both are named,
 * with which is which, and what the wrong one costs.
 */
export const GUIDE_WITH_HIM_MOUTH_UNSAID_GOES_TO_ALTER =
  `${ALTER_HEAD}say performance for his mouth in the guide's take: performance: true if he raps in it, performance: false if his mouth is at rest in it. This call puts him in a shot that is not a performance shot and says nothing of his mouth, so neither is picked here. The wrong one costs: performance: false on a rapping take leaves the mouth rule out of the prompt and turns the mouth gate off; performance: true on a mouth at rest puts both on a mouth that does not move.${ALTER_TAIL}`;

/** What no test in this repo can show: each is learned on the first paid draft, and said in every dry run until then. */
export const GUIDE_UNPROVEN: readonly string[] = [
  "whether Seedance follows the guide's camera path, framing and blocking while taking nothing of its look: no result made this way has been approved",
  "what Higgsfield charges with a guide as the one video reference: the estimate is the published token rule; the only charges so far are 720p with a take as long as the output",
  "whether Control Center forwards a size other than 720p on seedance-2.5-reference: its source is not in this repo (1080p was read there on 27 Nov 2026; 480p was not)",
  "the size and frame count of the clip that comes back: nothing at ingest records them, so probe the first file",
];

/**
 * The checklist stored on a guided take's job (settings.preflight) and returned: the method this call IS, where that
 * method stands in the registry, what the caller's own checklist said (its expected price included, as said; none
 * is written for a caller who gave none), and every difference. Never a gate.
 */
export function guidePreflight(callerMethod: unknown, given: unknown, deviations: readonly string[], estimateUsd: number): Record<string, unknown> {
  const said = (given && typeof given === "object" && !Array.isArray(given) ? given : {}) as Row;
  const named = (str(callerMethod) ?? str(said.methodId))?.trim().slice(0, 80) ?? null;
  const expected = typeof said.expectedUsd === "number" && Number.isFinite(said.expectedUsd) ? said.expectedUsd : null;
  return {
    ...said,
    methodId: GUIDE_METHOD_ID,
    registry: GUIDE_REGISTRY_STATUS,
    deviations: [
      ...(Array.isArray(said.deviations) ? said.deviations.filter((d): d is string => typeof d === "string") : []),
      ...deviations,
      ...(named && named !== GUIDE_METHOD_ID ? [`the caller named method ${named}; this call is ${GUIDE_METHOD_ID}`] : []),
      ...(expected != null && Math.abs(expected - estimateUsd) > 0.005 ? [`the caller expected $${expected.toFixed(3)}; the list estimate is $${estimateUsd.toFixed(3)}`] : []),
    ],
    estimateUsd,
  };
}

/**
 * Whether a guide may be sent with this call, before any lookup. `withHim`: the call puts him in the shot.
 * `mouthAtRest`: the call asks for his mouth at rest (mouth: "still"). A reference clip is a silent clip of him, so
 * it too is him with his mouth at rest. `performanceShot`: the shot row is a performance shot, where he raps unless
 * the call says otherwise. Him in any other shot with nothing said of his mouth is not settled by the call, and the
 * answer picks neither value.
 */
export function guideRefusal(input: { continuous: boolean; withHim: boolean; reference: boolean; mouthAtRest: boolean; performanceShot: boolean }): Refusal | null {
  if (!input.continuous) return refuse(400, "guide_needs_continuous", GUIDE_NEEDS_CONTINUOUS);
  if (input.withHim || input.reference) {
    const said =
      input.mouthAtRest || input.reference
        ? GUIDE_WITH_HIM_AT_REST_GOES_TO_ALTER
        : input.performanceShot
          ? GUIDE_WITH_HIM_RAPPING_GOES_TO_ALTER
          : GUIDE_WITH_HIM_MOUTH_UNSAID_GOES_TO_ALTER;
    return refuse(422, "guide_with_him_goes_to_alter", said);
  }
  return null;
}

/** What a guide's record does not carry of the trace to the built set, in words; empty when it carries all of it. */
export function guideTraceGaps(guide: GuideFacts): string[] {
  const missing = [guide.setId == null ? "built set id" : "", guide.planRevision == null ? "plan revision" : "", guide.sha256 == null ? "sha256" : ""].filter(Boolean);
  if (missing.length === 0) return [];
  return [
    `the guide's record has no ${missing.join(", no ")}: nothing on it shows it was rendered from the built set (any project video is accepted as a guide; check it is the shot's guide render)`,
  ];
}
