// montage-shot — the pure half: from what the database says about a shot (its window, its dressed take and that
// take's place on the song, its scene's plate) to the exact request the storyboard's own "Montage" button sends
// (src/lib/storyboard/restage.ts restageShot + src/lib/worldBatch/runner.ts submitShot, route seedance_ref). No
// network or database here; plan.test.ts holds it to the browser's numbers.

import {
  DEFAULT_LOOK_PRESET_ID,
  FRAME_ALLOWANCE,
  MONTAGE_LINES_MAX,
  RESTAGE_MAX_SECONDS,
  RESTAGE_MIN_SECONDS,
  RESTAGE_RESOLUTION,
  SEEDANCE_TOKENS,
  DEFAULT_LOOK_SUFFIX,
  brollCameraLanguage,
  brollMontagePrompt,
  castLine,
  defaultMontageLines,
  faceLine,
  footwearLine,
  montagePrompt,
  montageRecord,
  planBeatLockedScenes,
  planMontageScenes,
  planShotMontageScenes,
  singleShotBrollPrompt,
  restageKeep,
  restageSeconds,
  seedanceAnglePrompt,
  seedanceUsd,
  thingOfLabel,
  type FaceWords,
  type MontageFace,
  type MontageFootwear,
  type MontageFraming,
  type MontageMotion,
  type MontageScene,
} from "../_shared/montagePrompt.ts";
import { CONTINUOUS_LINE_MAX, CONTINUOUS_VERSION, continuousPrompt, continuousSeconds, continuousSongStart, type TakeLyric } from "../_shared/continuousPrompt.ts";
import { GUIDE_LABEL, GUIDE_METHOD_ID, GUIDE_VERSION, guidePrompt } from "../_shared/guidePrompt.ts";

export type { MontageFace } from "../_shared/montagePrompt.ts";

/** The run every storyboard button files under (src/lib/storyboard/generate.ts STORYBOARD_RUN). */
export const STORYBOARD_RUN = "storyboard";
export const MONTAGE_ID_SUFFIX = "montage";
export const SEEDANCE_MODEL = "seedance-2.5-reference";
export const PROJECT_ASPECTS = ["9:16", "16:9", "1:1", "4:5"] as const;
export type ProjectAspect = (typeof PROJECT_ASPECTS)[number];
/** The frame the clip is asked for in (restage.ts clipAspect → project/aspect.ts stillRequestAspect): the project's, 4:5 going to the nearest the model has (3:4). */
export function clipAspect(aspect: unknown): "9:16" | "16:9" | "1:1" | "3:4" {
  if (aspect === "16:9" || aspect === "1:1") return aspect;
  if (aspect === "4:5") return "3:4";
  return "9:16";
}

export type ShotFacts = {
  id: string;
  key: string;
  /** The shot's window on the song, seconds. */
  start: number;
  end: number;
  variationId: string | null;
  /** The shot's timed events (spec_json.events). A shot with any is not shot from here: the browser builds its timed script. */
  events: readonly unknown[];
  /** What the writer wrote it from, as the job records it (madeFrom). */
  madeFrom?: {
    treatment: string | null;
    sceneWrittenAt: string | null;
    shotUpdatedAt: string | null;
  } | null;
};

export type TakeFacts = {
  id: string;
  bucket: string;
  path: string;
  /** The file's length, seconds (metadata_json.duration_seconds). */
  seconds: number;
  /** What he wears in it, in the director's words (metadata_json.shows), when Setup has it. */
  shows: string | null;
  /** The take's place on the song: its first frame's song time, and the drift. */
  sync: { offsetSeconds: number; driftPpm: number };
};

export type PlateFacts = {
  id: string;
  bucket: string;
  path: string;
  shotLabel: string | null;
  sceneTitle: string | null;
};

/** A scene still with the scene's own people in it (worlds/scene_*): the montage's cast. May be the place itself. */
export type CastFacts = {
  id: string;
  bucket: string;
  path: string;
};

export type MontageInput = {
  projectId: string;
  userId: string;
  aspect: unknown;
  shot: ShotFacts;
  take: TakeFacts;
  plate: PlateFacts;
  /** The director's scenes, one per line (the dialog's field); absent = the dialog's prefill. */
  lines?: string | null;
  /** The light the shot opens in, in the continuity entity's words, when the shot points at one. */
  light?: string | null;
  /** His shoes: the outfit's footwear picture (montageFootwear), sent as @Image2 after the place. */
  footwear?: MontageFootwear | null;
  /** The people of the scene: a still with them in it, sent after the place and the shoes (or the place itself). */
  cast?: CastFacts | null;
  /** The song's beats, song seconds (song_analyses.beat_map_json): untimed lines are cut on them. */
  beats?: readonly number[] | null;
  /**
   * "still": the same montage with his mouth shut in every shot he is in (montagePrompt MONTAGE_MOUTH_STILL; b-roll with him, Fendi, 23 Oct 2026).
   * "silent": the take is a SILENT clip (montage-shot `reference`): the performance is copied whole, mouth included, nothing suppressed (24 Oct 2026).
   */
  mouth?: "still" | "silent";
  /** With mouth "silent" only: the clip copied LOOSELY (montagePrompt MONTAGE_LOOSE) — identity and wardrobe locked, the body followed, nothing pinned (25 Oct 2026). Default: the exact copy. */
  sync?: "exact" | "loose";
  /** His face pictures from the tool, sent after the place, the shoes and the cast (montagePrompt faceLine; 26 Oct 2026). */
  faces?: readonly MontageFace[] | null;
  /** His written identity from the artist record, said after the pictures (montagePrompt faceLine). */
  faceWords?: FaceWords | null;
  /** With sync "loose" only: how much he moves (montagePrompt MONTAGE_MOTION) — still, calm or lively (26 Oct 2026). */
  motion?: MontageMotion | null;
  /** "whole_body": he is framed head to foot, at the size his distance says (montagePrompt WHOLE_BODY; shot rule 7 as amended 27 Nov 2026). Absent: waist up, as ever. */
  framing?: MontageFraming | null;
};

export type MontagePlan = {
  seconds: number;
  /** The clip's first frame on the song: the dressed take's own, since the whole take is the source. */
  songStart: number;
  /** How far into the source the shot's first frame is (the dressed take's head handle): the scenes' seconds count from the file's first frame, not the shot's. */
  lead: number;
  scenes: MontageScene[];
  thing: string | null;
  footwear: MontageFootwear | null;
  cast: CastFacts | null;
  prompt: string;
  estimateUsd: number;
  /** Reference stills this plan sends. Set on a B-roll plan; the dry run copies them onto the preflight. */
  references?: UsedReference[];
  /** A guided take only: every reference the request carries, by the name the prompt calls it, and its role. */
  labels?: RequestLabel[];
  /** A guided take only: the estimate's arithmetic, piece by piece. */
  cost?: SeedanceArithmetic;
  /** A guided take only: where the request differs from the guide's length and from the sizes that have been charged. Recorded, never a gate. */
  deviations?: string[];
  /** The provider request, less the signed URLs (the I/O half signs and adds them: the take, the plate, the shoes). */
  body: Record<string, unknown>;
  /** request_payload_json of the provider_jobs row: what jobProgress.ts reads to file the clip on its shot, unselected. */
  payload: Record<string, unknown>;
};

export type Refusal = { ok: false; status: number; error: string; detail: string };
const refuse = (status: number, error: string, detail: string): Refusal => ({
  ok: false,
  status,
  error,
  detail,
});

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Song time of a frame of the take (src/lib/sync/performanceSync.ts performanceToSong). */
export function performanceToSong(t: number, sync: TakeFacts["sync"]): number {
  return sync.offsetSeconds + t * (1 + sync.driftPpm / 1e6);
}
export function songToPerformance(s: number, sync: TakeFacts["sync"]): number {
  return (s - sync.offsetSeconds) / (1 + sync.driftPpm / 1e6);
}

/**
 * The montage as the browser would send it, or why not. The source is the WHOLE dressed take — a dress is already
 * the shot's stretch of the take with its handles, and no encoder runs here to cut it closer — so the clip opens
 * where the dressed take opens (its head handle before the shot) exactly like the browser's "no encoder" branch
 * (restageBox: trimVideo, lead), and jobProgress.ts files it on the song at that frame.
 */
export function planMontage(input: MontageInput): { ok: true; plan: MontagePlan } | Refusal {
  const { shot, take, plate } = input;
  if (shot.events.length > 0) {
    return refuse(
      422,
      "shot_has_timed_events",
      "this shot has timed events, which the montage lane hands to the model as a timed script built in the app — shoot its montage from the storyboard for now",
    );
  }
  const shotSeconds = shot.end - shot.start;
  if (!(shotSeconds > 0))
    return refuse(422, "shot_has_no_length", "the shot's window on the song is empty");
  const takeIn = songToPerformance(shot.start, take.sync);
  const takeOut = songToPerformance(shot.end, take.sync);
  if (takeIn < -FRAME_ALLOWANCE)
    return refuse(
      422,
      "take_starts_after_shot",
      `the dressed take begins ${(-takeIn).toFixed(2)} s after this shot does — it covers only part of the shot`,
    );
  if (takeOut > take.seconds + 0.05)
    return refuse(
      422,
      "take_ends_before_shot",
      `the dressed take ends ${(takeOut - take.seconds).toFixed(2)} s before this shot does — it covers only part of the shot`,
    );
  const need = restageSeconds(shotSeconds);
  if (!need)
    return refuse(
      422,
      "shot_too_long",
      `a shot of ${shotSeconds.toFixed(1)} s is too long to restage in one piece — split it first`,
    );
  // the whole file, whole seconds: what the model is given and what it renders
  const seconds = Math.round(take.seconds);
  if (seconds < RESTAGE_MIN_SECONDS)
    return refuse(
      422,
      "take_too_short",
      `the dressed take is ${take.seconds.toFixed(2)} s; the model needs ${RESTAGE_MIN_SECONDS} s`,
    );
  if (seconds > RESTAGE_MAX_SECONDS)
    return refuse(
      422,
      "take_too_long",
      `the dressed take is ${take.seconds.toFixed(2)} s; at most ${RESTAGE_MAX_SECONDS} s go to the model in one piece`,
    );
  if (takeIn + shotSeconds > seconds + FRAME_ALLOWANCE)
    return refuse(
      422,
      "take_ends_before_shot",
      `the shot runs past the ${seconds} s the model is given`,
    );
  const thing = thingOfLabel(plate.shotLabel);
  // a silent reference: the prefill's "rapping" would ask for the lip movement the clip does not have
  const lines = (input.lines?.trim()
    ? input.lines
    : input.mouth === "silent"
      ? defaultMontageLines(thing).replace(/, rapping/g, "")
      : defaultMontageLines(thing)
  ).slice(0, MONTAGE_LINES_MAX);
  const lead = Math.max(0, takeIn);
  const songStart = r3(performanceToSong(0, take.sync));
  // the lines share the part of the clip the edit plays, cut on the song's beats (montagePrompt.ts planBeatLockedScenes)
  const clipZero = performanceToSong(0, take.sync);
  const locked = planBeatLockedScenes(lines, {
    renderSeconds: seconds,
    shotIn: lead,
    shotOut: lead + shotSeconds,
    beats: (input.beats ?? []).map((t) => t - clipZero),
  });
  const planned = locked ?? planMontageScenes(lines, seconds);
  if (!planned.ok) return refuse(422, "scenes_refused", `${planned.why}. Nothing was generated.`);
  const cutOn = locked && locked.ok ? { beats: locked.locked, cuts: locked.scenes.length - 1 } : null;
  const light = input.light?.trim() ? `The light: ${input.light.trim()}` : "";
  const footwear = input.footwear ?? null;
  const cast = input.cast ?? null;
  const faces = input.faces ?? [];
  const pictures = picturesAfterPlace(plate, footwear, cast, faces);
  // the app's order: the montage, its shoes and its people are the variant's sentence, the light follows it
  // (restage.ts restageShot)
  const still = input.mouth === "still" || input.mouth === "silent" ? input.mouth : undefined;
  if (input.sync === "loose" && still !== "silent")
    return refuse(422, "loose_needs_silent_reference", "sync: \"loose\" copies a SILENT reference clip loosely; give reference: { assetId } and no mouth: \"still\"");
  const sync = still === "silent" && input.sync === "loose" ? ("loose" as const) : ("exact" as const);
  if (input.motion && sync !== "loose")
    return refuse(422, "motion_needs_loose", "motion goes with sync: \"loose\" — the exact copy takes its movement from the clip");
  const motion = sync === "loose" ? input.motion ?? undefined : undefined;
  const framing = input.framing === "whole_body" ? input.framing : undefined;
  const angle = [
    montagePrompt(planned.scenes, still, sync, motion, framing),
    footwearLine(footwear),
    cast ? castLine(pictures.castImage) : "",
    faceLine(pictures.faceImage, faces, input.faceWords ?? null),
    light,
  ]
    .filter(Boolean)
    .join(" ");
  const prompt = seedanceAnglePrompt(angle, restageKeep({ shows: take.shows }), undefined, still, sync, motion);
  const estimateUsd = Number(seedanceUsd(RESTAGE_RESOLUTION, seconds).toFixed(3));
  const aspect = clipAspect(input.aspect);
  const batchShotId = `${shot.key}_${MONTAGE_ID_SUFFIX}`;
  const sourceWindow: [number, number] = [0, r3(seconds)];
  const body = {
    promptText: prompt,
    mode: "reference_to_video",
    modelVariant: SEEDANCE_MODEL,
    duration: Math.max(4, Math.min(30, seconds)),
    resolution: RESTAGE_RESOLUTION,
    aspectRatio: aspect,
    generate_audio: false,
    avt_user_id: input.userId,
    avt_project_id: input.projectId,
  };
  const settings = {
    batchRun: STORYBOARD_RUN,
    batchShotId,
    route: "seedance_ref",
    kind: "angle",
    estimateUsd,
    lookPreset: DEFAULT_LOOK_PRESET_ID,
    sourcePath: take.path,
    stillPath: plate.path,
    ...(pictures.extra.length > 0 ? { extraImages: pictures.extra } : {}),
    sourceWindow,
    masterStart: songStart,
    sourceAssetId: take.id,
    sourceSeconds: seconds,
    alternate: true as const,
    variant: montageRecord(planned.scenes, thing, footwear, { cast, cutOn, mouth: still, sync, faces, motion, framing }),
    ...(shot.madeFrom ? { madeFrom: shot.madeFrom } : {}),
    submittedBy: "montage-shot",
    lead: r3(lead),
  };
  const payload = {
    promptText: prompt,
    mode: "reference_to_video",
    modelVariant: SEEDANCE_MODEL,
    duration: body.duration,
    aspectRatio: aspect,
    referenceImagePath: plate.path,
    shotId: shot.id,
    settings,
  };
  return {
    ok: true,
    plan: {
      seconds,
      songStart,
      lead: r3(lead),
      scenes: planned.scenes,
      thing,
      footwear,
      cast,
      prompt,
      estimateUsd,
      body,
      payload,
    },
  };
}

/**
 * The pictures sent after the place, in order — his shoes (@Image2), then the scene's people — and the number the
 * prompt calls the people by. A cast still that IS the place is not sent twice: its people are @Image1's.
 */
export function picturesAfterPlace(
  plate: Pick<PlateFacts, "id">,
  footwear: MontageFootwear | null,
  cast: CastFacts | null,
  faces: readonly Pick<MontageFace, "bucket" | "path">[] = [],
): { extra: { bucket: string; path: string }[]; castImage: number; faceImage: number } {
  const extra: { bucket: string; path: string }[] = [];
  if (footwear) extra.push({ bucket: footwear.bucket, path: footwear.path });
  let castImage = 1;
  if (cast && cast.id !== plate.id) {
    extra.push({ bucket: cast.bucket, path: cast.path });
    castImage = 1 + extra.length;
  }
  // his face pictures come last: @Image numbers after the shoes and the cast
  const faceImage = 2 + extra.length;
  for (const f of faces) extra.push({ bucket: f.bucket, path: f.path });
  return { extra, castImage, faceImage };
}

/** A reference-role assignment on the shot: a cast still or a plate. Shown on the dry-run preflight. */
export type UsedReference = {
  id: string;
  bucket: string;
  path: string;
  kind: "plate" | "cast";
  label: string;
};

export type BrollInput = {
  projectId: string;
  userId: string;
  aspect: unknown;
  shot: ShotFacts;
  plate: PlateFacts;
  cast?: CastFacts | null;
  lines?: string | null;
  light?: string | null;
  /** The song's beats, song seconds: the lines are cut on them. */
  beats?: readonly number[] | null;
  /**
   * One generation of this shot, not a fast-cut montage. The camera comes from the treatment.
   * There is no internal cut. method broll-without-him sets this.
   */
  singleShot?: boolean;
  /** spec cameraMotion.description */
  camera?: string | null;
  /** spec purpose */
  purpose?: string | null;
  /** spec performanceDirection, the action of the take */
  treatment?: string | null;
  /** shot_asset_assignments role "reference" */
  references?: readonly UsedReference[];
};

/** The plate plus every reference the shot assigned, each id once, for the dry-run preflight. */
export function referencesForPreflight(plate: PlateFacts, references: readonly UsedReference[] = []): UsedReference[] {
  const out: UsedReference[] = [];
  const seen = new Set<string>();
  const add = (r: UsedReference) => {
    if (seen.has(r.id)) return;
    seen.add(r.id);
    out.push(r);
  };
  add({
    id: plate.id,
    bucket: plate.bucket,
    path: plate.path,
    kind: "plate",
    label: plate.sceneTitle || plate.shotLabel || "the plate",
  });
  for (const r of references) add(r);
  return out;
}

/**
 * A montage of a shot he is not in (b-roll): the same fast cuts from the place and its people, with no take — Fendi,
 * 17 Oct 2026: "These all need to be montage shots so a continuous running out of the store is unacceptable". The
 * model renders whole seconds, at least 4: the lines share the shot's own seconds and the last holds to the end of
 * the render. Filed on the shot unselected, its first frame at the shot's start.
 */
export function planBrollMontage(input: BrollInput): { ok: true; plan: MontagePlan } | Refusal {
  const { shot, plate } = input;
  if (shot.events.length > 0)
    return refuse(
      422,
      "shot_has_timed_events",
      "this shot has timed events, which the montage lane hands to the model as a timed script built in the app — shoot its montage from the storyboard for now",
    );
  const shotSeconds = shot.end - shot.start;
  if (!(shotSeconds > 0))
    return refuse(422, "shot_has_no_length", "the shot's window on the song is empty");
  const seconds = restageSeconds(shotSeconds, 0);
  if (!seconds)
    return refuse(
      422,
      "shot_too_long",
      `a shot of ${shotSeconds.toFixed(1)} s is too long to shoot in one piece — split it first`,
    );
  const thing = thingOfLabel(plate.shotLabel);
  const treatment = input.treatment?.trim() || "";
  const linesRaw = input.lines?.trim() || "";
  if (!input.singleShot && !linesRaw)
    return refuse(
      422,
      "lines_required",
      "a shot he is not in has no prefill: write its scenes, one per line (what the place and its people do, cut by cut)",
    );
  if (input.singleShot && !treatment && !linesRaw && !input.purpose?.trim())
    return refuse(
      422,
      "lines_required",
      "this shot has no treatment and no scene line — nothing was generated",
    );
  const cast = input.cast ?? null;
  const pictures = picturesAfterPlace(plate, null, cast);
  const extra = [...pictures.extra];
  const pictureLines: string[] = [];
  let imageN = 1 + extra.length;
  for (const ref of input.references ?? []) {
    if (ref.kind === "plate" || ref.id === plate.id || ref.path === plate.path) continue;
    if (extra.some((e) => e.path === ref.path)) continue;
    extra.push({ bucket: ref.bucket, path: ref.path });
    imageN += 1;
    pictureLines.push(`@Image${imageN} is ${ref.label}.`);
  }
  const references = referencesForPreflight(plate, input.references ?? []);
  const light = input.light?.trim() ? `The light: ${input.light.trim()}` : "";
  let plannedScenes: MontageScene[];
  let cutOn: { beats: number; cuts: number } | null = null;
  let prompt: string;
  if (input.singleShot) {
    const lang = brollCameraLanguage({
      purpose: input.purpose,
      camera: input.camera,
      treatment: treatment || linesRaw,
    });
    const pastedCuts = /\bHARD CUT\b/i.test(linesRaw);
    const action = (pastedCuts ? treatment || input.purpose || "" : treatment || linesRaw || input.purpose || "")
      .replace(/\bHARD CUT to\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    plannedScenes = [{ from: 0, to: seconds, text: action || lang.camera }];
    prompt = [
      singleShotBrollPrompt({
        seconds,
        camera: lang.camera,
        action,
        pictures: pictureLines,
        castImage: cast && pictures.castImage !== 1 ? pictures.castImage : null,
      }),
      light,
    ]
      .filter(Boolean)
      .join(" ");
  } else {
    const lines = linesRaw.slice(0, MONTAGE_LINES_MAX);
    const locked = planBeatLockedScenes(lines, {
      renderSeconds: seconds,
      shotIn: 0,
      shotOut: shotSeconds,
      beats: (input.beats ?? []).map((t) => t - shot.start),
    });
    const planned = locked ?? planShotMontageScenes(lines, shotSeconds, seconds);
    if (!planned.ok) return refuse(422, "scenes_refused", `${planned.why}. Nothing was generated.`);
    plannedScenes = planned.scenes;
    cutOn = locked && locked.ok ? { beats: locked.locked, cuts: locked.scenes.length - 1 } : null;
    prompt = [
      brollMontagePrompt(planned.scenes, cast ? pictures.castImage : null),
      ...pictureLines,
      light,
      DEFAULT_LOOK_SUFFIX,
    ]
      .filter(Boolean)
      .join(" ");
  }
  const estimateUsd = Number(seedanceUsd(RESTAGE_RESOLUTION, seconds, 0).toFixed(3));
  const aspect = clipAspect(input.aspect);
  const body = {
    promptText: prompt,
    mode: "reference_to_video",
    modelVariant: SEEDANCE_MODEL,
    duration: seconds,
    resolution: RESTAGE_RESOLUTION,
    aspectRatio: aspect,
    generate_audio: false,
    avt_user_id: input.userId,
    avt_project_id: input.projectId,
  };
  const settings = {
    batchRun: STORYBOARD_RUN,
    batchShotId: `${shot.key}_${MONTAGE_ID_SUFFIX}`,
    route: "seedance_ref",
    kind: "world",
    estimateUsd,
    lookPreset: DEFAULT_LOOK_PRESET_ID,
    stillPath: plate.path,
    ...(extra.length > 0 ? { extraImages: extra } : {}),
    masterStart: r3(shot.start),
    alternate: true as const,
    variant: montageRecord(plannedScenes, thing, null, { cast, broll: true, cutOn }),
    ...(shot.madeFrom ? { madeFrom: shot.madeFrom } : {}),
    submittedBy: "montage-shot",
    lead: 0,
  };
  const payload = {
    promptText: prompt,
    mode: "reference_to_video",
    modelVariant: SEEDANCE_MODEL,
    duration: seconds,
    aspectRatio: aspect,
    referenceImagePath: plate.path,
    shotId: shot.id,
    settings,
  };
  return {
    ok: true,
    plan: {
      seconds,
      songStart: r3(shot.start),
      lead: 0,
      scenes: plannedScenes,
      thing,
      footwear: null,
      cast,
      prompt,
      estimateUsd,
      references,
      body,
      payload,
    },
  };
}

// which pieces a shot wears lives with the dress words (dress-clip uses it too)
export { wornPieces } from "../_shared/dressWords.ts";

export type ContinuousInput = {
  projectId: string;
  userId: string;
  aspect: unknown;
  shot: ShotFacts;
  /** His dressed take, when he is in the shot (the identity and wardrobe reference, @Video1). */
  take: TakeFacts | null;
  plate: PlateFacts;
  camera: string;
  action: string;
  endMotion: string;
  seconds?: unknown;
  /** The pictures after the place (@Image2 …), signed by the I/O half, and what each is. */
  images?: { bucket: string; path: string; as: string }[];
  light?: string | null;
  /** The lyric lines he raps, seconds from the take's first frame (continuousPrompt lyricsInTake). */
  lyrics?: TakeLyric[];
  /** The slice of the song's vocals under the take goes as @Audio1 (the I/O half cuts, stores and signs it). */
  audio?: boolean;
  /** "still": he is in it with his mouth shut — no lyrics, no vocals (continuousPrompt MOUTH_STILL; b-roll with him). */
  mouth?: "still";
  /**
   * The size the clip is rendered at: "720p" (the default, RESTAGE_RESOLUTION) or "1080p". A plate that his 4K take is
   * composited over at 1080 wide is soft at 720p (Meditate, 27 Nov 2026: "resolution mismatches"). By the published
   * token rule 1080p is about 2.5 times the price (seedanceUsd), but only 720p has ever been charged
   * (config/provider_rates.json): the 1080p figure is an estimate, not a verified price. It is asked for by name,
   * never by default (the montage and the b-roll montage stay at RESTAGE_RESOLUTION). Anything else is refused.
   */
  resolution?: unknown;
};

/**
 * One continuous take on a shot (montage-shot's `continuous` mode; _shared/continuousPrompt.ts says why): one Seedance
 * call, as long as the lane allows, no scenes and no beat cuts. With him, his dressed take is @Video1 and the clip is
 * filed as a take in sync — he raps the lyric lines over the song's vocals (@Audio1) and the editor judges and slips it by hand,
 * nothing repaints it afterwards; without him it is filed as a clip.
 * Its first frame is placed on the song so the shot's window sits in the middle of it — handles both sides.
 */
export function planContinuous(input: ContinuousInput): { ok: true; plan: MontagePlan } | Refusal {
  const { shot, take, plate } = input;
  const withHim = !!take;
  const still = withHim && input.mouth === "still";
  for (const [name, v] of [["camera", input.camera], ["action", input.action], ["endMotion", input.endMotion]] as const)
    if (typeof v !== "string" || !v.trim()) return refuse(400, `missing_${name}`, `say the ${name === "endMotion" ? "motion it ends on" : name} in words`);
  for (const [name, v] of [["camera", input.camera], ["action", input.action], ["endMotion", input.endMotion], ...(input.images ?? []).map((im, k) => [`picture ${k + 2}`, im.as] as const)] as const)
    if (String(v).replace(/\s+/g, " ").trim().length > CONTINUOUS_LINE_MAX)
      return refuse(400, "line_too_long", `the ${name} is longer than ${CONTINUOUS_LINE_MAX} characters — say it shorter (it is never cut)`);
  if (!(shot.end - shot.start > 0)) return refuse(422, "shot_has_no_length", "the shot's window on the song is empty");
  if (take && take.seconds > RESTAGE_MAX_SECONDS)
    return refuse(422, "take_too_long", `the dressed take is ${take.seconds.toFixed(2)} s; at most ${RESTAGE_MAX_SECONDS} s go to the model as a reference`);
  const resolution = input.resolution === undefined || input.resolution === null ? RESTAGE_RESOLUTION : input.resolution;
  if (resolution !== "720p" && resolution !== "1080p")
    return refuse(400, "bad_resolution", `resolution is "720p" (the default) or "1080p"`);
  const seconds = continuousSeconds(input.seconds);
  const songStart = continuousSongStart(shot.start, shot.end, seconds);
  const images = input.images ?? [];
  const prompt = continuousPrompt({
    seconds,
    camera: input.camera,
    action: input.action,
    endMotion: input.endMotion,
    withHim,
    keep: take ? restageKeep({ shows: take.shows }) : undefined,
    images: images.map((i) => ({ as: i.as })),
    light: input.light ?? null,
    lyrics: withHim && !still ? input.lyrics ?? [] : [],
    audio: withHim && !still && !!input.audio,
    ...(still ? { mouth: "still" as const } : {}),
  });
  const estimateUsd = Number(seedanceUsd(resolution, seconds, take ? Math.round(take.seconds) : 0).toFixed(3));
  const aspect = clipAspect(input.aspect);
  const body = {
    promptText: prompt,
    mode: "reference_to_video",
    modelVariant: SEEDANCE_MODEL,
    duration: seconds,
    resolution,
    aspectRatio: aspect,
    generate_audio: false,
    avt_user_id: input.userId,
    avt_project_id: input.projectId,
  };
  const variant = {
    version: CONTINUOUS_VERSION,
    seconds,
    camera: input.camera.trim(),
    action: input.action.trim(),
    endMotion: input.endMotion.trim(),
    withHim,
    images: images.map((i) => ({ path: i.path, as: i.as })),
    ...(resolution !== RESTAGE_RESOLUTION ? { resolution } : {}),
    ...(withHim ? (still ? { mouth: "still" as const } : { lyrics: input.lyrics ?? [], audio: !!input.audio }) : {}),
  };
  const settings = {
    batchRun: STORYBOARD_RUN,
    batchShotId: `${shot.key}_continuous`,
    route: "seedance_ref",
    kind: withHim ? "angle" : "world",
    estimateUsd,
    lookPreset: DEFAULT_LOOK_PRESET_ID,
    ...(take ? { sourcePath: take.path, sourceWindow: [0, r3(take.seconds)], sourceAssetId: take.id, sourceSeconds: r3(take.seconds) } : {}),
    stillPath: plate.path,
    ...(images.length > 0 ? { extraImages: images.map((i) => ({ bucket: i.bucket, path: i.path })) } : {}),
    masterStart: songStart,
    alternate: true as const,
    variant,
    ...(shot.madeFrom ? { madeFrom: shot.madeFrom } : {}),
    submittedBy: "montage-shot",
    lead: 0,
  };
  const payload = {
    promptText: prompt,
    mode: "reference_to_video",
    modelVariant: SEEDANCE_MODEL,
    duration: seconds,
    aspectRatio: aspect,
    referenceImagePath: plate.path,
    shotId: shot.id,
    settings,
  };
  return { ok: true, plan: { seconds, songStart, lead: 0, scenes: [], thing: null, footwear: null, cast: null, prompt, estimateUsd, body, payload } };
}

/** One reference of a request, by the name the prompt calls it. */
export type RequestLabel = {
  label: string;
  kind: "video" | "image";
  role: string;
  assetId?: string;
  path: string;
  /** A video only: its length on its record, and the whole seconds the estimate bills for it. */
  seconds?: number;
  billedSeconds?: number;
};

/** A guide clip: one of the caller's project video assets, and what its record says about where it came from. */
export type GuideFacts = {
  id: string;
  bucket: string;
  path: string;
  /** The file's length, seconds (the asset's duration_seconds, or metadata_json.duration_seconds). */
  seconds: number;
  /** The file's sha256 when its record carries one. */
  sha256: string | null;
  /** The built set the guide was rendered from, and that set's plan revision, when the record carries them. */
  setId: string | null;
  planRevision: number | null;
  /** The AVT job that rendered it, and that job's method, when the record carries them. */
  editRenderId: string | null;
  madeBy: string | null;
  /** The clip's frame size when its record carries one (the guide render files width and height). */
  width?: number | null;
  height?: number | null;
};

/** Seedance 2.5 list price, piece by piece (montagePrompt seedanceUsd is the rule; this shows its working). */
export type SeedanceArithmetic = {
  resolution: keyof typeof SEEDANCE_TOKENS.pixels;
  outputSeconds: number;
  /** Every input video's whole seconds, added up: the rule bills input and generated seconds alike. */
  inputVideoSeconds: number;
  pixels: number;
  tokens: number;
  usdPer1000Tokens: number;
  /** 0.6 when a video input is sent, 1 when none is. */
  videoInputFactor: number;
  usd: number;
};

/** The working of seedanceUsd for one request. `usd` is seedanceUsd's own answer, so the two cannot drift. */
export function seedanceArithmetic(
  resolution: keyof typeof SEEDANCE_TOKENS.pixels,
  outputSeconds: number,
  inputVideoSeconds: number,
): SeedanceArithmetic {
  const t = SEEDANCE_TOKENS;
  return {
    resolution,
    outputSeconds,
    inputVideoSeconds,
    pixels: t.pixels[resolution],
    tokens: Math.ceil((t.pixels[resolution] * (inputVideoSeconds + outputSeconds) * t.frames_per_second) / t.divisor),
    usdPer1000Tokens: t.usd_per_1000_tokens[resolution],
    videoInputFactor: inputVideoSeconds > 0 ? t.video_input_factor : 1,
    usd: Number(seedanceUsd(resolution, outputSeconds, inputVideoSeconds).toFixed(3)),
  };
}

/** The seconds a guided take may ask for: the model's shortest clip to the longest this lane asks for. */
export const GUIDE_MIN_SECONDS = RESTAGE_MIN_SECONDS;
export const GUIDE_MAX_SECONDS = 15;
export const GUIDE_RESOLUTIONS = ["480p", "720p", "1080p"] as const;
export type GuideResolution = (typeof GUIDE_RESOLUTIONS)[number];

export type GuidedInput = {
  projectId: string;
  userId: string;
  aspect: unknown;
  shot: ShotFacts;
  plate: PlateFacts;
  guide: GuideFacts;
  /** What is in the shot and what each figure does; and the light, when the shot names no lighting entity (see `light`). */
  action: string;
  /** The move and the last frames in words, optional: the guide carries both. */
  camera?: string | null;
  endMotion?: string | null;
  /** Seconds to render, a number; absent = the guide's own length. Sent whole, 4 to 15; text is refused. */
  seconds?: unknown;
  /** "480p", "720p" (the default) or "1080p": the caller picks. */
  resolution?: unknown;
  /** The pictures after the place (@Image2 …), signed by the I/O half, and what each is. */
  images?: { bucket: string; path: string; as: string }[];
  /** The shot's own light, from its lighting entity: the only light this path adds, and only when the shot names one. */
  light?: string | null;
};

const oneLine = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

/**
 * A shot he does not perform in, generated from a guide clip (montage-shot's `guide`; _shared/guidePrompt.ts says
 * why): one Seedance 2.5 reference-to-video call with ONE reference video, the guide, as @Video1 (the camera path,
 * the framing, where each figure is and how it travels) and the place's still as @Image1 (the look). Filed on the
 * shot unselected, as a clip, like a continuous take without him. The guide's seconds are billed as a video input.
 */
/** How much of a caller's own value a refusal repeats back. */
const ECHO_MAX = 40;

export function planGuided(input: GuidedInput): { ok: true; plan: MontagePlan } | Refusal {
  const { shot, plate, guide } = input;
  if (typeof input.action !== "string" || !input.action.trim())
    return refuse(400, "missing_action", "say what is in the shot and what each figure does, in words (and the light, unless the shot row names a lighting entity: only that one is added)");
  const words: [string, unknown][] = [
    ["action", input.action],
    ["camera", input.camera],
    ["motion it ends on", input.endMotion],
    ...(input.images ?? []).map((im, k): [string, unknown] => [`picture ${k + 2}`, im.as]),
  ];
  for (const [name, v] of words)
    if (oneLine(v).length > CONTINUOUS_LINE_MAX)
      return refuse(400, "line_too_long", `the ${name} is longer than ${CONTINUOUS_LINE_MAX} characters — say it shorter (it is never cut)`);
  if (!(shot.end - shot.start > 0)) return refuse(422, "shot_has_no_length", "the shot's window on the song is empty");
  if (!(Number.isFinite(guide.seconds) && guide.seconds > 0))
    return refuse(422, "guide_length_unknown", "the guide clip's length is not on its record");
  // whole seconds, as a take's are counted (planContinuous); never 0, which would price the call as having no video input
  const guideSeconds = Math.max(1, Math.round(guide.seconds));
  if (guideSeconds > GUIDE_MAX_SECONDS)
    return refuse(422, "guide_too_long", `the guide is ${guide.seconds.toFixed(2)} s; at most ${GUIDE_MAX_SECONDS} s are rendered in one piece and every second of the guide is billed — cut the guide to the shot`);
  const resolution = input.resolution === undefined || input.resolution === null ? RESTAGE_RESOLUTION : input.resolution;
  if (!GUIDE_RESOLUTIONS.includes(resolution as GuideResolution))
    return refuse(400, "bad_resolution", `resolution is "480p", "720p" (the default) or "1080p"`);
  const size = resolution as GuideResolution;
  if (input.seconds !== undefined && input.seconds !== null && !(typeof input.seconds === "number" && Number.isFinite(input.seconds))) {
    // the caller's value is echoed so he sees what was read, but never whole: it can be any length
    const given = typeof input.seconds === "number" ? String(input.seconds) : (JSON.stringify(input.seconds) ?? String(input.seconds));
    const shown = given.length > ECHO_MAX ? `${given.slice(0, ECHO_MAX)}…` : given;
    return refuse(400, "bad_seconds", `seconds is a number (${GUIDE_MIN_SECONDS} to ${GUIDE_MAX_SECONDS}), or left out for the guide's own length; ${shown} is not one. Nothing was sent.`);
  }
  const named = typeof input.seconds === "number";
  const asked = named ? Math.round(input.seconds as number) : guideSeconds;
  const seconds = Math.min(GUIDE_MAX_SECONDS, Math.max(GUIDE_MIN_SECONDS, asked));
  const songStart = continuousSongStart(shot.start, shot.end, seconds);
  const images = input.images ?? [];
  const camera = oneLine(input.camera);
  const endMotion = oneLine(input.endMotion);
  const prompt = guidePrompt({
    seconds,
    action: input.action,
    camera,
    endMotion,
    images: images.map((i) => ({ as: i.as })),
    light: input.light ?? null,
  });
  const cost = seedanceArithmetic(size, seconds, guideSeconds);
  const estimateUsd = cost.usd;
  const deviations: string[] = [];
  // what was asked is never passed off as what is sent: a clamp or a rounding of the caller's own number is said
  if (named && seconds !== input.seconds)
    deviations.push(`${input.seconds} s was asked; ${seconds} s is sent: this lane renders whole seconds, ${GUIDE_MIN_SECONDS} to ${GUIDE_MAX_SECONDS}, in one piece`);
  if (seconds !== guideSeconds)
    deviations.push(`the clip is sent at ${seconds} s and the guide is ${guide.seconds.toFixed(2)} s: the move may come back stretched or cut short (a 4 s take asked at 5 s came back stretched, 2 Oct 2026)`);
  if (guideSeconds > RESTAGE_MAX_SECONDS)
    deviations.push(`the guide is ${guide.seconds.toFixed(2)} s: longer than the ${RESTAGE_MAX_SECONDS} s this repo has ever sent as a reference video; untested`);
  if (size !== RESTAGE_RESOLUTION)
    deviations.push(`${size}: the published token rule, never yet charged on this route; an estimate, not a verified price`);
  const aspect = clipAspect(input.aspect);
  const body = {
    promptText: prompt,
    mode: "reference_to_video",
    modelVariant: SEEDANCE_MODEL,
    duration: seconds,
    resolution: size,
    aspectRatio: aspect,
    generate_audio: false,
    avt_user_id: input.userId,
    avt_project_id: input.projectId,
  };
  const labels: RequestLabel[] = [
    {
      label: GUIDE_LABEL,
      kind: "video",
      role: "the guide: the camera path, the framing, where each figure is and how it travels, the timing; nothing of its look",
      assetId: guide.id,
      path: guide.path,
      seconds: guide.seconds,
      billedSeconds: guideSeconds,
    },
    { label: "@Image1", kind: "image", role: "the place: the look of every frame", assetId: plate.id, path: plate.path },
    ...images.map((im, k): RequestLabel => ({ label: `@Image${k + 2}`, kind: "image", role: oneLine(im.as), path: im.path })),
  ];
  const variant = {
    version: GUIDE_VERSION,
    seconds,
    action: input.action.trim(),
    ...(camera ? { camera } : {}),
    ...(endMotion ? { endMotion } : {}),
    withHim: false as const,
    images: images.map((i) => ({ path: i.path, as: i.as })),
    ...(size !== RESTAGE_RESOLUTION ? { resolution: size } : {}),
  };
  const settings = {
    batchRun: STORYBOARD_RUN,
    batchShotId: `${shot.key}_guided`,
    route: "seedance_ref",
    kind: "world",
    estimateUsd,
    lookPreset: DEFAULT_LOOK_PRESET_ID,
    stillPath: plate.path,
    ...(images.length > 0 ? { extraImages: images.map((i) => ({ bucket: i.bucket, path: i.path })) } : {}),
    masterStart: songStart,
    alternate: true as const,
    variant,
    ...(shot.madeFrom ? { madeFrom: shot.madeFrom } : {}),
    submittedBy: "montage-shot",
    lead: 0,
    method_id: GUIDE_METHOD_ID,
    // the trace from a generated shot back to its guide. Never sourceAssetId: that would file the clip as his performance.
    guide: {
      assetId: guide.id,
      label: GUIDE_LABEL,
      bucket: guide.bucket,
      path: guide.path,
      seconds: guide.seconds,
      billedSeconds: guideSeconds,
      sha256: guide.sha256,
      setId: guide.setId,
      planRevision: guide.planRevision,
      editRenderId: guide.editRenderId,
      madeBy: guide.madeBy,
    },
  };
  const payload = {
    promptText: prompt,
    mode: "reference_to_video",
    modelVariant: SEEDANCE_MODEL,
    duration: seconds,
    aspectRatio: aspect,
    referenceImagePath: plate.path,
    shotId: shot.id,
    settings,
  };
  return {
    ok: true,
    plan: { seconds, songStart, lead: 0, scenes: [], thing: null, footwear: null, cast: null, prompt, estimateUsd, labels, cost, deviations, body, payload },
  };
}
