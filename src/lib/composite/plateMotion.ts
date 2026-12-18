/**
 * The moving plate: the scene's plate still animated into a few seconds of the place with its own life — traffic,
 * lights, a passer-by — by an image-to-video model the director picks (PLATE_MODELS: Seedance, Wan, Kling, Gemini's Veo
 * on Vertex, Grok; Fendi, 8 Dec 2026: the button offers every model we have and the user picks), so a composite is a man in a place that moves, not a man pinned to a photograph. One moving plate serves
 * every shot of the scene; the composite (plan.ts) takes the newest usable one of its still.
 *
 * What is decided is pure (planPlateMotion, composePlateMotionRequest, plateMotionSettings); animatePlate submits:
 * it writes the job row FIRST, then asks the provider, and the server (jobProgress.ts) files the finished clip as a
 * plate of the scene — never on a shot, never selected.
 */
import { signedUrl } from "@/lib/storage";
import type { MediaAsset } from "@/lib/storyboard/media";
import { STORYBOARD_RUN } from "@/lib/storyboard/generate";
import { scrubEnvelope, type LiveJobRow } from "@/lib/storyboard/dress";
import { supabase } from "@/lib/supabase";
import { PROVIDER_RATES } from "@/lib/worldBatch/rates";
import { browserRunnerDeps } from "@/lib/worldBatch/browserDeps";
import type { RunnerDeps } from "@/lib/worldBatch/runner";
import { nudgeJobProgress } from "@/lib/providerJobs/progress";
import { videoPlatesOf } from "./plan";

/** The route a moving-plate job records; the server files its clip by it. */
export const PLATE_MOTION_ROUTE = "plate_motion";

/**
 * One video model the director may pick for a moving plate. Every one starts ON the still (image-to-video, the still is
 * the first frame). Prices are list figures for the estimate only; the provider's own bill is authoritative.
 */
export type PlateModel = {
  id: string;
  label: string;
  /** What the model is for, in a few words (the picker shows it). */
  look: string;
  endpoint: "video-providers-higgsfield-model" | "video-providers-veo-generate" | "video-providers-grok-generate";
  provider: "higgsfield" | "veo" | "grok";
  modelVariant: string;
  /** The clip length asked for: the windows are under 5 s and a longer take holds the plate's last frame. */
  seconds: number;
  usdPerSecond: number;
  /** How sure the price is, said with the estimate. */
  priceNote: string;
  /** Model-specific fields of the request body, given the project's frame. */
  extra: (aspect: string) => Record<string, unknown>;
};

/** A model that takes only 9:16 or 16:9 gets the nearer one: a portrait frame (9:16, 4:5) is 9:16. */
const portraitOrWide = (aspect: string) => {
  const [w, h] = aspect.split(":").map(Number);
  return w > 0 && h > 0 && w < h ? "9:16" : "16:9";
};

/**
 * The models, the first the default. Fendi, 8 Dec 2026: "I never said no Grok. That's not a rule. But for realism, Grok
 * is not the tool to use. But if we shoot a video where we want virtual reality, fantasy, something of that nature, Grok
 * will be the perfect tool." Higgsfield paths and inputs: Control Center video-providers-higgsfield-model (PR #89).
 */
export const PLATE_MODELS: readonly PlateModel[] = [
  {
    id: "seedance-2.5-i2v", label: "Seedance 2.5", look: "photoreal motion",
    endpoint: "video-providers-higgsfield-model", provider: "higgsfield", modelVariant: "seedance-2.5-i2v",
    seconds: 5, usdPerSecond: 0.6518, priceNote: "1080p list price, no audio input",
    extra: () => ({ resolution: "1080p", generate_audio: false }),
  },
  {
    id: "wan-3.0-i2v", label: "Wan 3.0", look: "realism, low cost",
    endpoint: "video-providers-higgsfield-model", provider: "higgsfield", modelVariant: "wan-3.0-i2v",
    seconds: 5, usdPerSecond: 0.0375, priceNote: "the provider's lowest listed rate; 1080p may cost more",
    extra: () => ({ resolution: "1080p", generate_audio: false }),
  },
  {
    id: "kling-4.0-i2v", label: "Kling 4.0", look: "realism",
    endpoint: "video-providers-higgsfield-model", provider: "higgsfield", modelVariant: "kling-4.0-i2v",
    seconds: 5, usdPerSecond: 0.1257, priceNote: "the provider's lowest listed rate",
    extra: () => ({ resolution: "1080p" }),
  },
  {
    id: "kling-2.5-turbo-pro-i2v", label: "Kling 2.5 Turbo Pro", look: "realism (the earlier default)",
    endpoint: "video-providers-higgsfield-model", provider: "higgsfield", modelVariant: "kling-2.5-turbo-pro-i2v",
    seconds: 5, usdPerSecond: PROVIDER_RATES.kling_usd_per_s, priceNote: "list price",
    extra: () => ({}),
  },
  {
    id: "veo-3.1", label: "Gemini Veo 3.1", look: "photoreal motion",
    endpoint: "video-providers-veo-generate", provider: "veo", modelVariant: "veo-3.1-generate-001",
    seconds: 8, usdPerSecond: 0.2, priceNote: "Google's list rate, video only, 1080p",
    extra: (aspect) => ({ aspectRatio: portraitOrWide(aspect), resolution: "1080p", generateAudio: false }),
  },
  {
    id: "veo-3.1-fast", label: "Gemini Veo 3.1 Fast", look: "photoreal motion, faster",
    endpoint: "video-providers-veo-generate", provider: "veo", modelVariant: "veo-3.1-fast-generate-001",
    seconds: 8, usdPerSecond: 0.1, priceNote: "Google's list rate, video only, 1080p",
    extra: (aspect) => ({ aspectRatio: portraitOrWide(aspect), resolution: "1080p", generateAudio: false }),
  },
  {
    id: "grok-imagine-video", label: "Grok Imagine", look: "fantasy, virtual reality, surreal",
    endpoint: "video-providers-grok-generate", provider: "grok", modelVariant: "grok-imagine-video",
    seconds: 5, usdPerSecond: 0.12, priceNote: "Control Center's placeholder estimate",
    extra: (aspect) => ({ aspectRatio: portraitOrWide(aspect) }),
  },
];
export const DEFAULT_PLATE_MODEL_ID = PLATE_MODELS[0].id;

/** The model with this id, or the default. */
export function plateModelOf(id: string | null | undefined): PlateModel {
  return PLATE_MODELS.find((m) => m.id === id) ?? PLATE_MODELS[0];
}

export const PLATE_MOTION_VERSION = "plate-motion-v5-2026-10-17";
/** The longest event the director may ask for, in characters. */
export const PLATE_EVENT_MAX = 400;

/**
 * The motion asked for. The camera is told to stay put twice (a moving camera under a static matte would tear him
 * off the place); the life is in the place, never in the centre foreground where he stands.
 *
 * v4 (16 Oct 2026): the life is "only what belongs to the place". v3 said "cars and buses pass along the street" for
 * every plate, and on the first two PLATFORM plates (the runway `d7a2c523`, the walrus `341cbcfb`) the model obliged:
 * the camera rose off the platform and a bus arrived where the train had been. A plate is a street, a platform, a
 * train car, a room — the base now names each with its own life and forbids anything the picture does not hold.
 */
const PLATE_MOTION_BASE =
  "Locked-off camera on a tripod: no camera movement, no pan, no zoom, no push-in, no rise; the framing stays exactly as in the picture. " +
  "The place comes alive at its own pace, with only what belongs to it: on a street, cars and buses pass with their headlights " +
  "and tail lights and traffic signals change; on a station platform, the train stays where it is or pulls in along its track " +
  "and passengers walk; in a room or a train car, the people there shift and the lights flicker softly; a pedestrian walks by " +
  "in the distance, a light breeze moves what can move. Nothing that is not in the picture appears: no vehicle where there is " +
  "no road, no new building, nobody new in the foreground. The centre foreground stays empty: nothing and nobody enters it. " +
  "Photoreal, the same time of day, the same light and weather as the picture; no text, no captions";
export const PLATE_MOTION_PROMPT = `${PLATE_MOTION_BASE}, no added objects.`;

/**
 * v5 (17 Oct 2026): a SCENE still — the director's own picture re-photographed with its people (worlds/scene_*) — is
 * animated as it is: the people in it are the ones who act. The first Oak Street chase was drawn from an EMPTY plate
 * of the store and the model made up its own boosters and guard; Fendi: "It doesn't have the same characters from the
 * Gemini image." Nothing here is composited under him, so the camera may move like the news camera the scene is.
 */
const CAST_MOTION_BASE =
  "The people in the picture are the ones who act, and they are the same people from the first frame to the last: the " +
  "same faces, the same clothes, the same things in their hands; nobody new appears and nobody vanishes. The camera moves " +
  "like a handheld news camera at the scene, following the action. Everything else stays the place in the picture. " +
  "Photoreal, the same time of day, the same light and weather as the picture; no text, no captions";

/**
 * The prompt for one plate: the locked-off base, plus — when the director asks for one — the EVENT: one absurd,
 * eye-catching thing that happens in the place while he performs (Fendi, 16 Oct: "we need something absurd happening
 * that catches people's attention and isn't boring"). The event is placed in the street or on the far side; the
 * centre foreground stays his.
 */
/** The event as it is kept and as it is said: one line, single spaces, at most PLATE_EVENT_MAX characters. */
export function normalizeEvent(event: string | null | undefined): string | null {
  const e = (event ?? "").trim().replace(/\s+/g, " ").slice(0, PLATE_EVENT_MAX).trim();
  return e || null;
}

export function plateMotionPrompt(event: string | null | undefined, cast = false): string {
  const e = normalizeEvent(event);
  if (cast) return e ? `${e.replace(/[.!?]+$/, "")} — it plays out fully inside these five seconds. ${CAST_MOTION_BASE}.` : `${CAST_MOTION_BASE}.`;
  if (!e) return PLATE_MOTION_PROMPT;
  // The event LEADS (v3): with it last, after a base that forbade "added objects", the model made plain traffic and
  // no horse (plate 614055fc, 16 Oct 05:31 UTC). Now it is the first sentence, and the base no longer forbids it.
  return (
    `${e.replace(/[.!?]+$/, "")} — this is the one thing in the shot that catches the eye and holds it: it plays out fully ` +
    "inside these five seconds, large and clearly visible, in the street, on the far side or in the middle distance, real as " +
    `if filmed, never in the centre foreground. ${PLATE_MOTION_BASE}.`
  );
}

export type PlateMotionPlan = {
  /** The still to animate: the plate the composite would use. */
  still: MediaAsset;
  /** The moving plates already made from it, newest first. */
  existing: MediaAsset[];
  seconds: number;
  /** The provider's model name (what the job records). */
  model: string;
  /** The model picked, with its route and price. */
  option: PlateModel;
  /** The absurd thing asked for, or null. */
  event: string | null;
  /** The still is a scene with its own people (worlds/scene_*): they act, the camera follows (v5). */
  cast: boolean;
  prompt: string;
  cost: { usd: number; text: string };
};

export function plateMotionEstimateUsd(seconds: number, option: PlateModel = PLATE_MODELS[0]): number {
  return Math.round(option.usdPerSecond * seconds * 1000) / 1000;
}

/** Whether a plate can be animated, and what that would send. Pure. */
export function planPlateMotion(f: {
  still: MediaAsset | null;
  assets: readonly MediaAsset[];
  /** What happens in the place, in the director's words — or nothing: the street's ordinary life. */
  event?: string | null;
  /** The video model the director picked (PLATE_MODELS id); the default when absent. */
  modelId?: string | null;
}): { ok: true; plan: PlateMotionPlan } | { ok: false; why: string } {
  const still = f.still;
  if (!still) return { ok: false, why: "this shot has no plate to animate — generate the place first" };
  if (!still.isImage || still.plate?.kind !== "still")
    return { ok: false, why: "only a realism plate of the scene (a still under worlds/) is animated" };
  const option = plateModelOf(f.modelId);
  const usd = plateMotionEstimateUsd(option.seconds, option);
  const cast = !!still.plate.cast;
  return {
    ok: true,
    plan: {
      still,
      existing: videoPlatesOf(f.assets, still.id),
      seconds: option.seconds,
      model: option.modelVariant,
      option,
      event: normalizeEvent(f.event),
      cast,
      prompt: plateMotionPrompt(f.event, cast),
      cost: {
        usd,
        text: `About $${usd.toFixed(3)} (${option.seconds} s of ${option.label} at $${option.usdPerSecond}/s, ${option.priceNote})`,
      },
    },
  };
}

export type PlateMotionRequest = {
  endpoint: PlateModel["endpoint"];
  provider: PlateModel["provider"];
  modelVariant: string;
  body: Record<string, unknown>;
};

/** The provider request — what goes through proxy-provider-call. Pure. */
export function composePlateMotionRequest(input: {
  prompt: string;
  stillUrl: string;
  seconds: number;
  projectId: string;
  /** The model picked; the default when absent. */
  option?: PlateModel;
  /** The project's frame (9:16, 16:9, …): models that take an aspect are told it. */
  aspect?: string;
}): PlateMotionRequest {
  const option = input.option ?? PLATE_MODELS[0];
  return {
    endpoint: option.endpoint,
    provider: option.provider,
    modelVariant: option.modelVariant,
    body: {
      promptText: input.prompt,
      mode: "image_to_video",
      modelVariant: option.modelVariant,
      referenceImageUrl: input.stillUrl,
      duration: input.seconds,
      avt_project_id: input.projectId,
      ...option.extra(input.aspect ?? "9:16"),
    },
  };
}

/** The job's settings: how the server knows to file the clip as a moving plate of the scene, and of which still. */
export function plateMotionSettings(input: { still: MediaAsset; seconds: number; prompt: string; event?: string | null; option?: PlateModel }): Record<string, unknown> {
  const option = input.option ?? PLATE_MODELS[0];
  return {
    route: PLATE_MOTION_ROUTE,
    version: PLATE_MOTION_VERSION,
    event: input.event ?? null,
    cast: !!input.still.plate?.cast,
    batchRun: STORYBOARD_RUN,
    // a plate is the scene's, not a shot's: no box claims this job (latestBoxJobs keys by batchShotId)
    batchShotId: null,
    plate: {
      still_asset_id: input.still.id,
      still_path: input.still.path,
      scene_title: input.still.plate?.sceneTitle ?? null,
      shot_label: input.still.plate?.shotLabel ?? null,
    },
    model: option.modelVariant,
    model_id: option.id,
    provider: option.provider,
    seconds: input.seconds,
    prompt: input.prompt,
  };
}

/** A moving plate of this still that is still being made (queued or running, not finished by the server). */
export function findLivePlateJob(rows: readonly LiveJobRow[], stillId: string): LiveJobRow | null {
  for (const r of rows) {
    if (!(r.status === "queued" || r.status === "running") || r.finalized_at) continue;
    const payload = (r.request_payload_json ?? {}) as { settings?: { route?: unknown; plate?: { still_asset_id?: unknown } } };
    if (payload.settings?.route !== PLATE_MOTION_ROUTE) continue;
    if (payload.settings?.plate?.still_asset_id !== stillId) continue;
    return r;
  }
  return null;
}

export type PlateMotionInput = {
  projectId: string;
  variationId: string | null;
  plan: PlateMotionPlan;
  onStage?: (text: string) => void;
  /** The project's frame, for models that take an aspect. */
  aspect?: string;
  /** Plan everything, send nothing, spend nothing: returns what would be sent. */
  dryRun?: boolean;
};

export type PlateMotionResult =
  | { dryRun: true; request: PlateMotionRequest; settings: Record<string, unknown> }
  | { dryRun: false; rowId: string; providerJobId: string; estimateUsd: number };

export type PlateMotionLookups = {
  livePlateRows: (projectId: string) => Promise<LiveJobRow[]>;
};

async function browserPlateLookups(): Promise<PlateMotionLookups> {
  return {
    livePlateRows: async (projectId) => {
      const { data, error } = await supabase
        .from("provider_jobs")
        .select("id, status, finalized_at, request_payload_json")
        .eq("project_id", projectId)
        .in("status", ["queued", "running"])
        .is("finalized_at", null)
        .eq("request_payload_json->settings->>route", PLATE_MOTION_ROUTE);
      if (error) throw new Error(`could not check for a running plate: ${error.message}`);
      return (data ?? []) as LiveJobRow[];
    },
  };
}

/** "Animate the plate": one paid image-to-video of the still, filed by the server as a moving plate of the scene. */
export async function animatePlate(
  input: PlateMotionInput,
  depsIn?: RunnerDeps,
  lookupsIn?: PlateMotionLookups,
): Promise<PlateMotionResult> {
  const say = input.onStage ?? (() => undefined);
  const { plan } = input;
  const settings = plateMotionSettings({ still: plan.still, seconds: plan.seconds, prompt: plan.prompt, event: plan.event, option: plan.option });
  if (input.dryRun) {
    return {
      dryRun: true,
      request: composePlateMotionRequest({
        prompt: plan.prompt,
        stillUrl: `<signed project-references/${plan.still.path}>`,
        seconds: plan.seconds,
        projectId: input.projectId,
        option: plan.option,
        aspect: input.aspect,
      }),
      settings,
    };
  }
  const deps = depsIn ?? (await browserRunnerDeps());
  const lookups = lookupsIn ?? (await browserPlateLookups());
  // one paid animation of a still at a time: a second press while the first runs is refused, not billed twice
  if (findLivePlateJob(await lookups.livePlateRows(input.projectId), plan.still.id))
    throw new Error("this plate is already being animated — nothing was sent");

  say("signing the plate…");
  const stillUrl = await signedUrl(plan.still.bucket as never, plan.still.path, 3600);
  const req = composePlateMotionRequest({ prompt: plan.prompt, stillUrl, seconds: plan.seconds, projectId: input.projectId, option: plan.option, aspect: input.aspect });

  // WRITE-AHEAD: the record exists before the money moves. No shotId: the clip is a plate of the scene, not a shot's clip.
  say(`sending the plate to ${plan.option.label}…`);
  const rowId = await deps.insertJob({
    project_id: input.projectId,
    ...(input.variationId ? { variation_id: input.variationId } : {}),
    provider: plan.option.provider,
    status: "queued",
    request_payload_json: {
      promptText: plan.prompt,
      mode: "image_to_video",
      modelVariant: plan.option.modelVariant,
      duration: plan.seconds,
      referenceImagePath: plan.still.path,
      settings,
    },
  });
  let env: Record<string, unknown>;
  try {
    env = await deps.callProxy(req.endpoint, req.body);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await deps.updateJob(rowId, { status: "failed", error_text: message.slice(0, 500) });
    throw new Error(message);
  }
  const providerJobId = String(env.providerJobId ?? "");
  if (!providerJobId) {
    await deps.updateJob(rowId, {
      status: "failed",
      error_text: "the provider answered without a request id",
      response_payload_json: scrubEnvelope(env),
    });
    throw new Error("the provider answered without a request id");
  }
  await deps.updateJob(rowId, {
    external_job_id: providerJobId,
    status: env.status === "running" ? "running" : "queued",
    response_payload_json: scrubEnvelope(env),
  });
  void nudgeJobProgress();
  return { dryRun: false, rowId, providerJobId, estimateUsd: plan.cost.usd };
}
