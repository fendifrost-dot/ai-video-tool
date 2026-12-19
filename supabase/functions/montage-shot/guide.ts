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
const whole = (v: number | null): number | null => (v != null && Number.isInteger(v) && v > 0 ? v : null);
const sizeOf = (width: number | null, height: number | null) => (width != null && height != null ? { width, height } : {});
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
      // the frame size only when the record carries both (the guide render files them); absent otherwise
      ...sizeOf(whole(num(row.width) ?? num(meta.width)), whole(num(row.height) ?? num(meta.height))),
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
 * Who a guide on montage-shot is for. A shot he is IN is not generated from a guide here, and he is not redrawn: his
 * filmed performance is masked in (Fendi, 10 Dec 2026: "I should be masked into the shot, not redrawn";
 * docs/rules/MASK_HIM_IN.md). The place and its people are made from the plate guide without him, and his real take
 * is laid over that plate by the mask-in job (queue_mask_in). Said in words, never ignored. Until 11 Dec 2026 this
 * answer pointed at an ALTER pass on the guide clip; that reading was the agent's and is withdrawn.
 */
export const GUIDE_NEEDS_CONTINUOUS =
  "a guide goes with continuous: { action } — one take that follows the guide's one camera path. A montage cuts between angles, so it cannot follow one. Nothing was sent.";
/** One answer for every call that puts him in a guided shot: rapping, mouth at rest, or a silent reference clip of him. */
export const GUIDE_WITH_HIM_IS_MASKED_IN =
  "a shot he is in is not generated from a guide on montage-shot, and he is not redrawn. His filmed performance is masked in: send the plate guide (the same camera move with no take card) with continuous.withHim: false and no reference, so the place and its people are made without him; then lay his real take over that plate through the guide that has his take card (Setup, Shot guides, \"Mask him in\", or queue_mask_in). The rule is docs/rules/MASK_HIM_IN.md; the run sheet is docs/recipes/GUIDE_TO_SEEDANCE.md, \"Mask him in over the plate\". A shot of an action he never filmed is recipe F, without a guide. Nothing was sent.";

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
 * Whether a guide may be sent with this call, before any lookup. `withHim`: the call puts him in the shot. A
 * reference clip is a clip of him, so it too is him in the shot. `mouthAtRest` and `performanceShot` are what the
 * call says of his mouth; the answer is the same for each, since he is masked in whatever his mouth does.
 */
export function guideRefusal(input: { continuous: boolean; withHim: boolean; reference: boolean; mouthAtRest: boolean; performanceShot: boolean }): Refusal | null {
  if (!input.continuous) return refuse(400, "guide_needs_continuous", GUIDE_NEEDS_CONTINUOUS);
  if (input.withHim || input.reference) return refuse(422, "guide_with_him_is_masked_in", GUIDE_WITH_HIM_IS_MASKED_IN);
  return null;
}

/** What a guide's record does not carry of the trace to the built set, in words; empty when it carries all of it. */
/**
 * A guide whose frame is not the shape the clip is asked in (the project's aspect). Seedance makes the clip in the
 * project's shape whatever the guide is, and the mask-in later refuses a plate of another shape than its guide, so
 * this is said before the spend. A remark, never a refusal. Nothing is said when the record has no size.
 */
export function guideShapeGaps(guide: GuideFacts, aspect: string): string[] {
  const w = guide.width ?? null;
  const h = guide.height ?? null;
  if (w == null || h == null) return [];
  const [aw, ah] = aspect.split(":").map(Number);
  if (!(aw > 0 && ah > 0)) return [];
  if (Math.abs(w / h - aw / ah) <= 0.02 * (aw / ah)) return [];
  return [
    `the guide is ${w} by ${h} and the clip is asked in ${aspect} (the project's frame): Seedance makes the clip in ${aspect}, so its framing will not follow the guide's, and a mask-in over it is refused for its shape. Render the guide in the project's shape`,
  ];
}

export function guideTraceGaps(guide: GuideFacts): string[] {
  const missing = [guide.setId == null ? "built set id" : "", guide.planRevision == null ? "plan revision" : "", guide.sha256 == null ? "sha256" : ""].filter(Boolean);
  if (missing.length === 0) return [];
  return [
    `the guide's record has no ${missing.join(", no ")}: nothing on it shows it was rendered from the built set (any project video is accepted as a guide; check it is the shot's guide render)`,
  ];
}
