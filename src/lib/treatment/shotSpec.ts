/**
 * Shot Specification — the generalized contract for a single shot.
 *
 * A Shot Spec is simultaneously:
 *   • human-readable — every creative field renders onto a treatment card, and
 *   • machine-executable — every production field feeds the render / generation
 *     pipeline and QA gates.
 *
 * Design rules (see docs/ux/SHOT_SPECIFICATION.md):
 *   1. NOTHING project-specific is baked into the schema. There are no YSL,
 *      wardrobe-brand, or artist fields. A "look" is a free string + references;
 *      a project's creative brief lives on the project, not in this contract.
 *   2. Every enum that also exists in the `shots` DB table uses the SAME literal
 *      set so the mappers below are lossless for those fields.
 *   3. Everything is optional except identity + timeline + purpose, so a spec
 *      can start as a rough treatment beat and accrete production detail.
 *   4. Validation mirrors the repo's Zod style (see other lib schemas). Parsing
 *      applies safe defaults rather than dropping data.
 *
 * This module owns TypeScript types (via z.infer) AND runtime validation.
 */

import { z } from "zod";
import type { Shot } from "@/integrations/supabase/aliases";

// ============================================================================
// Enum literals — kept in sync with src/integrations/supabase/types.ts so the
// row mappers do not silently coerce. Duplicated intentionally: the DB enums
// are generated and we must not import runtime values from a .d-style file.
// ============================================================================

/** How a shot's pixels are sourced. Orthogonal to what it depicts. */
export const SHOT_KINDS = ["performance", "broll", "generated"] as const;
export type ShotKind = (typeof SHOT_KINDS)[number];

/**
 * Editorial classification — mirrors DB enum `shot_type`. `kind` describes
 * sourcing; `shotType` describes editorial role. Both are useful and neither
 * fully implies the other.
 */
export const SHOT_TYPES = [
  "performance",
  "b_roll",
  "narrative",
  "vfx",
  "transition",
  "lyric_visual",
] as const;
export type ShotTypeLiteral = (typeof SHOT_TYPES)[number];

/** Mirrors DB enum `shot_status`, plus `draft` for pre-planning treatment beats. */
export const SHOT_STATUSES = [
  "draft",
  "planned",
  "generated",
  "approved",
  "rejected",
  "needs_regen",
] as const;
export type ShotStatusLiteral = (typeof SHOT_STATUSES)[number];

/** Mirrors DB enum `shot_transition_type`. */
export const TRANSITION_TYPES = [
  "cut",
  "crossfade",
  "fade_black",
  "fade_white",
  "whip_pan",
  "glitch",
  "flash",
] as const;
export type TransitionType = (typeof TRANSITION_TYPES)[number];

/** Mirrors DB enum `provider_name` — the tool/engine that renders the shot. */
export const RENDER_ENGINES = [
  "runway",
  "veo",
  "gemini",
  "grok",
  "higgsfield",
  "pika",
  "fal",
  "openai",
  "firefly",
  "frame_io",
  "manual",
  "other",
] as const;
export type RenderEngine = (typeof RENDER_ENGINES)[number];

/** Mirrors DB enum `shot_priority`. */
export const SHOT_PRIORITIES = ["low", "normal", "high", "hero"] as const;
export type ShotPriorityLiteral = (typeof SHOT_PRIORITIES)[number];

// --- Vocabularies with no DB column (live only inside the spec JSON) ---------

export const FRAMINGS = [
  "extreme_wide",
  "wide",
  "medium_wide",
  "medium",
  "medium_close",
  "close_up",
  "extreme_close_up",
  "insert",
] as const;
export type Framing = (typeof FRAMINGS)[number];

export const CAMERA_ANGLES = [
  "eye_level",
  "high",
  "low",
  "birds_eye",
  "worms_eye",
  "dutch",
  "over_shoulder",
  "pov",
] as const;
export type CameraAngle = (typeof CAMERA_ANGLES)[number];

export const CAMERA_MOTIONS = [
  "static",
  "pan",
  "tilt",
  "dolly",
  "truck",
  "pedestal",
  "handheld",
  "steadicam",
  "gimbal",
  "crane",
  "jib",
  "zoom",
  "orbit",
  "whip_pan",
  "drone",
] as const;
export type CameraMotion = (typeof CAMERA_MOTIONS)[number];

export const REFERENCE_KINDS = ["image", "video", "url", "frame", "asset", "note"] as const;
export type ReferenceKind = (typeof REFERENCE_KINDS)[number];

export const PROVENANCE_SOURCES = ["human", "ai", "import", "derived"] as const;
export type ProvenanceSource = (typeof PROVENANCE_SOURCES)[number];

// ============================================================================
// Leaf schemas
// ============================================================================

/** A half-open time range in seconds on some timeline (final edit or source). */
export const TimeRangeSchema = z
  .object({
    start: z.number().min(0),
    end: z.number().min(0),
  })
  .refine((r) => r.end >= r.start, { message: "end must be >= start" });
export type TimeRange = z.infer<typeof TimeRangeSchema>;

export const ReferenceSchema = z.object({
  kind: z.enum(REFERENCE_KINDS).default("note"),
  /** URI / storage path / external link. Null for pure notes. */
  uri: z.string().nullable().default(null),
  /** Stable asset id when the reference points at a managed asset. */
  assetId: z.string().nullable().default(null),
  note: z.string().default(""),
});
export type Reference = z.infer<typeof ReferenceSchema>;

/**
 * Where a shot's footage comes from when it is NOT freshly generated.
 * `kind: "generated"` means the pixels are authored by the generation block
 * below and there is no captured/stock source.
 */
export const SourceMediaSchema = z.object({
  kind: z.enum(["captured", "stock", "generated", "none"]).default("none"),
  /** Managed asset id, if the source is a tracked asset. */
  mediaId: z.string().nullable().default(null),
  uri: z.string().nullable().default(null),
  /** In/out point within the source media (seconds). */
  range: TimeRangeSchema.nullable().default(null),
  note: z.string().default(""),
});
export type SourceMedia = z.infer<typeof SourceMediaSchema>;

/** Wardrobe / styling. Generalized: a look is a name + description + refs. */
export const LookSchema = z.object({
  /** Free-form look name, e.g. "Look A / opening". Never a hardcoded brand. */
  name: z.string().default(""),
  description: z.string().default(""),
  /** Optional pointer to a managed look/wardrobe asset (e.g. artist_looks.id). */
  lookId: z.string().nullable().default(null),
  references: z.array(ReferenceSchema).default([]),
  /**
   * Where this wardrobe comes from, when a writer said: "treatment" = the treatment dresses the artist in it for this
   * shot; "footage" = it is what he was filmed in. Empty = nobody said. A performance shot whose wardrobe is the
   * treatment's is one the footage on file may not be able to deliver — the storyboard says so rather than restaging
   * him in the footage's clothes and calling it the shot.
   */
  source: z.enum(["", "footage", "treatment"]).default(""),
  /**
   * The exact garments this shot is dressed in: ids of the artist's wardrobe pictures (character_features rows of a
   * wardrobe_* type). Each is sent to a generator that takes reference images, as a picture — never as a summary.
   * Empty = no garment is held exactly (the words above are then an interpretation, and the storyboard says so).
   */
  garments: z.array(z.string()).default([]),
  /**
   * Which outfit of this video the shot wears (continuity_entities of kind `outfit`, by key — src/lib/wardrobe/outfits.ts):
   *   inherit    the outfit of the scene the shot falls in (the default: a shot wears what its scene wears)
   *   exception  this shot wears `outfitKey` whatever its scene says — a deliberate exception
   *   none       this shot wears no outfit on purpose (nobody dressed, or he is not in it)
   * The outfit's pieces are the garment pictures sent; `garments` above, when set, are this shot's own pieces instead.
   */
  outfitMode: z.enum(["inherit", "exception", "none"]).default("inherit"),
  outfitKey: z.string().nullable().default(null),
});
export type Look = z.infer<typeof LookSchema>;
export type OutfitMode = Look["outfitMode"];

export const EnvironmentSchema = z.object({
  description: z.string().default(""),
  location: z.string().default(""),
  timeOfDay: z.string().default(""),
  references: z.array(ReferenceSchema).default([]),
});
export type Environment = z.infer<typeof EnvironmentSchema>;

export const LensSchema = z.object({
  focalLengthMm: z.number().positive().nullable().default(null),
  aperture: z.string().default(""),
  description: z.string().default(""),
});
export type Lens = z.infer<typeof LensSchema>;

export const CameraMotionSchema = z.object({
  type: z.enum(CAMERA_MOTIONS).default("static"),
  description: z.string().default(""),
});
export type CameraMotionSpec = z.infer<typeof CameraMotionSchema>;

export const LightingSchema = z.object({
  style: z.string().default(""),
  description: z.string().default(""),
  references: z.array(ReferenceSchema).default([]),
});
export type Lighting = z.infer<typeof LightingSchema>;

export const FxSchema = z.object({
  type: z.string(),
  description: z.string().default(""),
  /** 0-1 relative strength, when meaningful. */
  intensity: z.number().min(0).max(1).nullable().default(null),
});
export type Fx = z.infer<typeof FxSchema>;

export const TransitionSchema = z.object({
  type: z.enum(TRANSITION_TYPES).default("cut"),
  durationSeconds: z.number().min(0).nullable().default(null),
  /**
   * Name of a preset in config/transition_presets.json (the assembler's vocabulary, timed in beats on the project's
   * grid). `type` stays the DB family nearest to it; the preset is the truth when both are present.
   */
  preset: z.string().nullable().default(null),
});
export type Transition = z.infer<typeof TransitionSchema>;

export const PrevisSchema = z.object({
  status: z.enum(["none", "sketch", "rendered", "approved"]).default("none"),
  uri: z.string().nullable().default(null),
  notes: z.string().default(""),
});
export type Previs = z.infer<typeof PrevisSchema>;

// ============================================================================
// Change inside a shot — timed events (Fendi, 2026-10-03)
//
// A shot's base fields describe ONE state. Directing needs change within the shot: the lights die on a word, the
// camera starts to push a beat later. An event is one moment inside the shot and what changes at it. It is small on
// purpose: a time, what the time hangs on, and at most one short phrase per kind of change — never a paragraph.
// Nothing here knows a project.
// ============================================================================

/** What an event's time hangs on. "time" = the offset as typed; "lyric" = the moment these words are sung; "beat" = the nth beat inside the shot. */
export const SHOT_EVENT_TRIGGERS = ["time", "lyric", "beat"] as const;
export type ShotEventTrigger = (typeof SHOT_EVENT_TRIGGERS)[number];

/**
 * An effect is a change the EDIT makes to the picture, exactly and on the clock, whatever footage the shot shows:
 * Review plays it and a render applies the same arithmetic (src/lib/storyboard/events.ts `pictureAt`). The other
 * kinds of change (visual, camera, lighting, action) have to be IN the footage.
 */
export const SHOT_EVENT_EFFECTS = ["dim", "blackout", "lights_up", "flash", "fade_out"] as const;
export type ShotEventEffectType = (typeof SHOT_EVENT_EFFECTS)[number];

/** The longest a single phrase of an event may be: a beat is a few words, not a scene. */
export const SHOT_EVENT_PHRASE_MAX = 140;
export const SHOT_EVENTS_MAX = 12;

export const ShotEventSchema = z.object({
  /** Stable inside the shot ("e1"): names the event to people and to a provider's reply. */
  id: z.string().min(1),
  /** Seconds from the shot's own start. For a lyric or beat trigger this is the fallback when it cannot be found. */
  at: z.number().min(0),
  trigger: z
    .object({
      kind: z.enum(SHOT_EVENT_TRIGGERS).default("time"),
      /** The words (lyric) or the beat number (beat). Empty for "time". */
      ref: z.string().default(""),
    })
    .default({}),
  /** What changes in the picture. */
  visual: z.string().max(SHOT_EVENT_PHRASE_MAX).default(""),
  /** What the camera starts doing. */
  camera: z.string().max(SHOT_EVENT_PHRASE_MAX).default(""),
  /** What the light does. */
  lighting: z.string().max(SHOT_EVENT_PHRASE_MAX).default(""),
  /** What the subject does. */
  action: z.string().max(SHOT_EVENT_PHRASE_MAX).default(""),
  /** A lighting state the project keeps as a continuity entity, switched to at this moment (its key). */
  lightingState: z.string().nullable().default(null),
  effect: z
    .object({
      type: z.enum(SHOT_EVENT_EFFECTS),
      /** How long the change takes, seconds. Null = the effect's own default. */
      seconds: z.number().positive().max(10).nullable().default(null),
      /** How much light is left, 0–1 (dim). Null = the effect's own default. */
      level: z.number().min(0).max(1).nullable().default(null),
    })
    .nullable()
    .default(null),
});
export type ShotEvent = z.infer<typeof ShotEventSchema>;

// ============================================================================
// Links between shots (2026-10-07)
//
// A treatment ties shots together: a picture seen on a screen IS another shot's picture; a cut keeps the subject in
// the same place of the frame in a new place; a door opens onto what the next shot reveals. Written once, by key, on
// the shot that owes the relationship. The board reads every link from BOTH ends (storyboard/links.ts), so the other
// shot never has to repeat it. Nothing here knows a project.
// ============================================================================

/**
 * screen_shows   — a screen/monitor/reflection in THIS shot shows the picture of `shot`.
 * match_position — the subject holds the frame position and pose it had in `shot`; the place around it changes.
 * reveals        — THIS shot reveals what `shot` was hiding or opening onto (an interior → its exterior).
 * continues      — THIS shot continues the action of `shot` across the cut (same people, same move).
 */
export const SHOT_LINK_KINDS = ["screen_shows", "match_position", "reveals", "continues"] as const;
export type ShotLinkKind = (typeof SHOT_LINK_KINDS)[number];

export const ShotLinkSchema = z.object({
  kind: z.enum(SHOT_LINK_KINDS),
  /** The other shot's key (spec id / spec_key) on the same board. */
  shot: z.string().min(1),
  /** What the relationship is, in the writer's or director's words ("the monitor on the left"). */
  note: z.string().max(240).default(""),
});
export type ShotLink = z.infer<typeof ShotLinkSchema>;

/**
 * How a shot gets made — the production method, chosen per shot (storyboard/route.ts decides whether the app can do
 * it). `""` = nobody said; the route is then read from the shot type as it always was.
 */
export const PRODUCTION_METHODS = ["footage", "restage", "generate", "edit_footage", "composite", "multi_shot"] as const;
export type ProductionMethod = (typeof PRODUCTION_METHODS)[number];

export const ProductionSchema = z.object({
  method: z.enum(["", ...PRODUCTION_METHODS]).default(""),
  /** Why — the effect or the constraint that decides it ("the grill rotates inside his real mouth"). */
  note: z.string().max(400).default(""),
  /** A row from the verified-methods list. Empty means the menu is still "from the shot type". */
  verifiedMethodId: z.string().max(80).optional(),
});
export type Production = z.infer<typeof ProductionSchema>;

/**
 * What a shot points at instead of describing again: the project's continuity entities (a place, the props, a
 * lighting state) by their key (continuity_entities.key). The wardrobe look is `wardrobe.lookId`, as it always was.
 * Keys only — the canonical description and reference picture live on the entity, once.
 */
export const ContinuityRefsSchema = z.object({
  location: z.string().nullable().default(null),
  props: z.array(z.string()).default([]),
  /**
   * The recurring people of this shot, by the key of their `character` entity. montage-shot sends each one's anchor
   * picture with words for the same person in every shot (docs/rules/CHARACTER_CONTINUITY.md). Optional so a spec
   * that never named any reads back unchanged.
   */
  characters: z.array(z.string()).optional(),
  lighting: z.string().nullable().default(null),
  /** What this shot owes another shot of the same board (see SHOT_LINK_KINDS). */
  links: z.array(z.lazy(() => ShotLinkSchema)).default([]),
});
export type ContinuityRefs = z.infer<typeof ContinuityRefsSchema>;

/**
 * One person in this shot. `key` names a `character` continuity entity; everything else is this
 * shot's direction and is deliberately NOT stored on the entity — the same character stands
 * differently in every shot, and a description that moved to the entity would follow them
 * everywhere.
 */
export const CastRefSchema = z.object({
  key: z.string().min(1),
  /** What they are doing. */
  action: z.string().default(""),
  /** Where they are in the frame or the scene. */
  placement: z.string().default(""),
  /** How this shot frames them specifically (a wide shot can hold a close cast member). */
  framing: z.string().default(""),
  /** Overrides the character's own identity mode for this shot only. Null = use theirs. */
  identityMode: z.enum(["preserve", "recurring", "invent"]).nullable().default(null),
});
export type CastRef = z.infer<typeof CastRefSchema>;

/**
 * Who is in this shot.
 *
 * `open` and `none` exist so that SILENCE IS NEVER AMBIGUOUS. An empty `members` with neither flag
 * set means nobody has decided yet, and the app says so; `open` means the director chose to let the
 * model cast it; `none` means there are no people. Those are three different things and were one
 * before this existed. The default is all-empty and all-false: nothing is auto-cast, and in
 * particular the artist is never added to a shot on their behalf.
 */
export const CastSchema = z.object({
  members: z.array(CastRefSchema).default([]),
  open: z.boolean().default(false),
  none: z.boolean().default(false),
});
export type CastRefs = z.infer<typeof CastSchema>;

/**
 * Generation requirements — what a generative engine needs to author this shot.
 * `required: false` means the shot is captured/stock and does not need genAI.
 */
export const GenerationRequirementsSchema = z.object({
  required: z.boolean().default(false),
  engine: z.enum(RENDER_ENGINES).nullable().default(null),
  model: z.string().default(""),
  prompt: z.string().default(""),
  negativePrompt: z.string().default(""),
  seed: z.number().int().nullable().default(null),
  /** Free-form extra requirements (fps, resolution, keyframe cadence, …). */
  parameters: z.record(z.string(), z.unknown()).default({}),
  notes: z.string().default(""),
});
export type GenerationRequirements = z.infer<typeof GenerationRequirementsSchema>;

/**
 * Reconstruction requirements — preservation/compositing constraints, e.g. the
 * locked keyframe + propagation path (see docs/VIDEO_SWAP_ARCHITECTURE.md).
 * Reproducibility metadata belongs here so a shot can be rebuilt deterministically.
 */
export const ReconstructionRequirementsSchema = z.object({
  required: z.boolean().default(false),
  /** e.g. "keyframe_propagation" | "masked_composite" | "faceswap" | custom. */
  mode: z.string().default(""),
  maskVersion: z.string().nullable().default(null),
  /** Hash/version of the reference asset used, for provenance. */
  referenceAssetHash: z.string().nullable().default(null),
  /** Preserve identity/scene/logo regions — pins from the locked swap arch. */
  preserve: z.array(z.string()).default([]),
  notes: z.string().default(""),
});
export type ReconstructionRequirements = z.infer<typeof ReconstructionRequirementsSchema>;

/** A single QA gate the finished shot must satisfy. */
export const QaRequirementSchema = z.object({
  check: z.string(),
  mustPass: z.boolean().default(true),
  notes: z.string().default(""),
});
export type QaRequirement = z.infer<typeof QaRequirementSchema>;

export const ProvenanceSchema = z.object({
  source: z.enum(PROVENANCE_SOURCES).default("human"),
  createdAt: z.string().default(""),
  updatedAt: z.string().nullable().default(null),
  author: z.string().nullable().default(null),
  /** Model id when source is "ai" / "derived". */
  model: z.string().nullable().default(null),
  notes: z.string().default(""),
  /**
   * The fingerprint of the treatment text this spec was written from (treatmentDoc.fingerprint). Empty on a spec
   * written before this was kept, and on one nobody wrote from a treatment. It is what lets a shot say "I am from an
   * earlier treatment" on its own, whatever the rest of the board has been through since.
   */
  treatment: z.string().default(""),
});
export type Provenance = z.infer<typeof ProvenanceSchema>;

// ============================================================================
// Top-level Shot Spec
// ============================================================================

export const SHOT_SPEC_VERSION = 1 as const;

export const ShotSpecSchema = z.object({
  version: z.literal(SHOT_SPEC_VERSION).default(SHOT_SPEC_VERSION),

  // --- identity -------------------------------------------------------------
  /** Stable machine id (uuid or grid key). Required. */
  id: z.string().min(1),
  /** Optional short human label, e.g. "Rooftop wide". */
  title: z.string().default(""),
  /** Ordinal on the timeline; null until sequenced. */
  order: z.number().int().nullable().default(null),

  // --- intent + classification ---------------------------------------------
  /** One-line human purpose — why this shot exists. Required. */
  purpose: z.string().min(1),
  kind: z.enum(SHOT_KINDS).default("performance"),
  shotType: z.enum(SHOT_TYPES).default("performance"),
  priority: z.enum(SHOT_PRIORITIES).default("normal"),

  // --- timing + source ------------------------------------------------------
  /** Range on the FINAL edit timeline (seconds). */
  timeline: TimeRangeSchema,
  source: SourceMediaSchema.default({}),

  // --- creative -------------------------------------------------------------
  wardrobe: LookSchema.default({}),
  environment: EnvironmentSchema.default({}),
  framing: z.enum(FRAMINGS).nullable().default(null),
  cameraAngle: z.enum(CAMERA_ANGLES).nullable().default(null),
  lens: LensSchema.default({}),
  cameraMotion: CameraMotionSchema.default({}),
  lighting: LightingSchema.default({}),
  performanceDirection: z.string().default(""),
  fx: z.array(FxSchema).default([]),
  transitionIn: TransitionSchema.default({}),
  transitionOut: TransitionSchema.default({}),
  references: z.array(ReferenceSchema).default([]),
  previs: PrevisSchema.default({}),

  // --- production requirements ---------------------------------------------
  generation: GenerationRequirementsSchema.default({}),
  reconstruction: ReconstructionRequirementsSchema.default({}),
  qa: z.array(QaRequirementSchema).default([]),

  /**
   * Named elements the shot MUST contain — the director's non-negotiables for this
   * box ("the gator boots", "the car carried on four shoulders"). Free strings on
   * purpose: nothing here knows a project. Filled by a manual override or by
   * regenerating the box from its lyrics.
   */
  requiredElements: z.array(z.string()).default([]),

  // --- lifecycle ------------------------------------------------------------
  status: z.enum(SHOT_STATUSES).default("draft"),
  provenance: ProvenanceSchema.default({}),

  /**
   * Whether this spec is still what the generator produced, or carries a manual
   * override (see src/lib/treatment/overrides.ts).
   *
   * NAMING NOTE: the 2026-10-02 B3 brief called this field `source`, but `source`
   * is already taken on this schema by SourceMediaSchema (where the pixels come
   * from) and the row mappers read it. Overwriting it would silently break
   * shotSpecToShotRow. `origin` is the same idea under a free name.
   */
  origin: z.enum(["generated", "override"]).default("generated"),
  /**
   * The picture the shot opens on, when an override states it (shot_overrides.frame). Empty on a generated card. The
   * compiler draws the still from this and keeps the direction for the motion; it is a separate field from
   * environment.description because a generated card has one of those too, and that one describes the old scene.
   */
  openingFrame: z.string().default(""),

  /**
   * Change inside the shot: timed events, in order. Empty = the shot is one state. The base fields above are the
   * state the shot OPENS in; each event says what changes from its moment on.
   */
  events: z.array(ShotEventSchema).max(SHOT_EVENTS_MAX).default([]),
  /** The continuity entities this shot points at (place, props, lighting state), by key — and its links to other shots. */
  continuity: ContinuityRefsSchema.default({}),
  /** Who is in this shot, by character key, with this shot's direction for each. */
  cast: CastSchema.default({}),
  /** How this shot is made (storyboard/route.ts). */
  production: ProductionSchema.default({}),
});
export type ShotSpec = z.infer<typeof ShotSpecSchema>;

/** Parsed input type — everything except id/purpose/timeline may be omitted. */
export type ShotSpecInput = z.input<typeof ShotSpecSchema>;

// ============================================================================
// Validation / (de)serialization
// ============================================================================

/** Strict parse — throws (ZodError) on invalid input. */
export function parseShotSpec(value: unknown): ShotSpec {
  return ShotSpecSchema.parse(value);
}

/** Safe parse — returns null instead of throwing. Use for untrusted JSON. */
export function safeParseShotSpec(value: unknown): ShotSpec | null {
  const r = ShotSpecSchema.safeParse(value);
  return r.success ? r.data : null;
}

/** Canonical serialization: parse (to apply defaults) then stringify. */
export function serializeShotSpec(spec: ShotSpecInput): string {
  return JSON.stringify(parseShotSpec(spec));
}

/** Round-trip helper: parse a JSON string into a validated ShotSpec. */
export function deserializeShotSpec(json: string): ShotSpec {
  return parseShotSpec(JSON.parse(json));
}

// ============================================================================
// Mappers: ShotSpec ↔ `shots` table row
//
// The `shots` table predates this contract and is far narrower. These mappers
// are the documented, lossy bridge. Fields with no column round-trip through
// the treatment_json Shot Spec, NOT the row. Gaps are listed in
// docs/ux/SHOT_SPECIFICATION.md § "Row mapping gaps" and mirrored here.
// ============================================================================

/** Fields on a ShotSpec that have NO home in the `shots` row (lossy on export). */
export const ROW_UNMAPPED_FIELDS = [
  "transitionIn.preset",
  "transitionOut.preset",
  "framing",
  "cameraAngle",
  "lens",
  "fx",
  "references",
  "previs",
  "generation",
  "reconstruction",
  "qa",
  "source.range (partially → trim_in/out)",
  "wardrobe.references / environment.references / lighting.references",
  "events",
  "continuity",
  "cast",
  "production",
  "wardrobe.garments",
] as const;

const SPEC_STATUS_TO_ROW: Record<ShotStatusLiteral, Shot["status"]> = {
  draft: "planned",
  planned: "planned",
  generated: "generated",
  approved: "approved",
  rejected: "rejected",
  needs_regen: "needs_regen",
};

const ROW_STATUS_TO_SPEC: Record<string, ShotStatusLiteral> = {
  planned: "planned",
  generated: "generated",
  approved: "approved",
  rejected: "rejected",
  needs_regen: "needs_regen",
};

/** `kind` describes sourcing; the row's `shot_type` is editorial. We prefer the
 * spec's explicit `shotType`, falling back to a mapping from `kind`. */
const KIND_TO_SHOT_TYPE: Record<ShotKind, ShotTypeLiteral> = {
  performance: "performance",
  broll: "b_roll",
  generated: "vfx",
};

function joinNonEmpty(parts: Array<string | null | undefined>, sep = " · "): string {
  return parts
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join(sep);
}

/**
 * ShotSpec → partial `shots` row (Update/Insert shape). Only the columns this
 * contract can populate are returned; callers merge with project_id/user_id/
 * shot_number. Creative fields with no column are folded into `camera_direction`
 * and `notes` so nothing silently vanishes on export.
 */
export function shotSpecToShotRow(spec: ShotSpec): Partial<Shot> {
  const duration =
    spec.timeline.end > spec.timeline.start
      ? Math.round((spec.timeline.end - spec.timeline.start) * 100) / 100
      : null;

  // Fold camera framing/angle/lens (no columns) into the free-text direction.
  const cameraDirection = joinNonEmpty([
    spec.cameraMotion.type !== "static" ? spec.cameraMotion.type : "",
    spec.cameraMotion.description,
    spec.framing ? `framing:${spec.framing}` : "",
    spec.cameraAngle ? `angle:${spec.cameraAngle}` : "",
    spec.lens.description,
  ]);

  const engine = spec.generation.engine;
  const recommendedTool: Shot["recommended_tool"] =
    spec.generation.required && engine ? engine : null;

  return {
    scene_description: spec.purpose || null,
    shot_type: spec.shotType ?? KIND_TO_SHOT_TYPE[spec.kind],
    priority: spec.priority,
    status: SPEC_STATUS_TO_ROW[spec.status],
    timestamp_start: spec.timeline.start,
    timestamp_end: spec.timeline.end,
    duration_seconds: duration,
    trim_in_seconds: spec.source.range?.start ?? null,
    trim_out_seconds: spec.source.range?.end ?? null,
    wardrobe: joinNonEmpty([spec.wardrobe.name, spec.wardrobe.description], " — ") || null,
    environment:
      joinNonEmpty([
        spec.environment.description,
        spec.environment.location,
        spec.environment.timeOfDay,
      ]) || null,
    lighting: joinNonEmpty([spec.lighting.style, spec.lighting.description], " — ") || null,
    camera_direction: cameraDirection || null,
    recommended_tool: recommendedTool,
    locked_look_id: spec.wardrobe.lookId ?? null,
    notes: joinNonEmpty([spec.performanceDirection, spec.title], "\n") || null,
    transition_in_type: spec.transitionIn.type,
    transition_out_type: spec.transitionOut.type,
    transition_duration:
      spec.transitionOut.durationSeconds ?? spec.transitionIn.durationSeconds ?? null,
  };
}

/**
 * `shots` row → ShotSpec. Best-effort: columns absent from the contract map to
 * defaults; the row cannot carry fx/refs/generation/etc., so those come back
 * empty. `id` uses the row id, `purpose` uses scene_description (or a placeholder
 * so the result still validates).
 */
export function shotRowToShotSpec(row: Partial<Shot> & { id: string }): ShotSpec {
  const start = row.timestamp_start ?? 0;
  const end =
    row.timestamp_end ?? (row.duration_seconds != null ? start + row.duration_seconds : start);

  const shotType: ShotTypeLiteral = SHOT_TYPES.includes(row.shot_type as ShotTypeLiteral)
    ? (row.shot_type as ShotTypeLiteral)
    : "performance";

  const kind: ShotKind =
    shotType === "performance" ? "performance" : shotType === "b_roll" ? "broll" : "generated";

  const input: ShotSpecInput = {
    id: row.id,
    title: "",
    purpose: (row.scene_description ?? "").trim() || "(imported shot — no description)",
    kind,
    shotType,
    priority: SHOT_PRIORITIES.includes(row.priority as ShotPriorityLiteral)
      ? (row.priority as ShotPriorityLiteral)
      : "normal",
    timeline: { start, end: Math.max(start, end) },
    source: {
      kind: "captured",
      range:
        row.trim_in_seconds != null || row.trim_out_seconds != null
          ? { start: row.trim_in_seconds ?? 0, end: row.trim_out_seconds ?? Math.max(start, end) }
          : null,
    },
    wardrobe: { description: row.wardrobe ?? "", lookId: row.locked_look_id ?? null },
    environment: { description: row.environment ?? "" },
    lighting: { description: row.lighting ?? "" },
    cameraMotion: { description: row.camera_direction ?? "" },
    performanceDirection: row.notes ?? "",
    transitionIn: {
      type: TRANSITION_TYPES.includes(row.transition_in_type as TransitionType)
        ? (row.transition_in_type as TransitionType)
        : "cut",
    },
    transitionOut: {
      type: TRANSITION_TYPES.includes(row.transition_out_type as TransitionType)
        ? (row.transition_out_type as TransitionType)
        : "cut",
      durationSeconds: row.transition_duration ?? null,
    },
    generation: {
      required: !!row.recommended_tool && row.recommended_tool !== "manual",
      engine: RENDER_ENGINES.includes(row.recommended_tool as RenderEngine)
        ? (row.recommended_tool as RenderEngine)
        : null,
    },
    status: ROW_STATUS_TO_SPEC[row.status ?? "planned"] ?? "planned",
    provenance: {
      source: "import",
      createdAt: row.created_at ?? "",
      updatedAt: row.updated_at ?? null,
    },
  };

  return parseShotSpec(input);
}
