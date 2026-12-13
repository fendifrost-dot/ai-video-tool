/**
 * Per-box manual override of the generated treatment (Fendi, 2026-10-02:
 * "a manual override of the generated treatment inside each storyboard box").
 *
 * The one rule that shapes everything here: AN OVERRIDE STATES ONLY WHAT THE
 * DIRECTOR CHANGED. A field left null is not "set this to nothing" — it is
 * "I did not touch this", and the generated value, or the coverage planner's
 * default, keeps it. That is why `applyShotOverrides` runs BEFORE
 * `applyCoverageDefaults` in the storyboard: an explicit override wins outright,
 * and a field the director cleared falls back to the planner rather than to a
 * blank card.
 *
 * Keyed by ShotSpec id, not by a `shots` row, because the storyboard renders from
 * `video_projects.treatment_json` → `structuredTreatmentToShotSpecs`. A box may
 * have no shots row at all until the treatment is committed.
 *
 * Pure module: no react, no supabase, no project knowledge.
 */

import {
  CAMERA_MOTIONS,
  FRAMINGS,
  TRANSITION_TYPES,
  type CameraMotion,
  type Framing,
  type ShotSpec,
  type TransitionType,
} from "./shotSpec";
import { DEFAULT_TRANSITION_PRESETS, transitionInFromPreset } from "./transitions";
import { sanitizeEvents } from "@/lib/storyboard/events";
import type { CastRef, ShotEvent } from "./shotSpec";
import { PRODUCTION_METHODS, SHOT_LINK_KINDS, type ShotLink } from "./shotSpec";

/**
 * The continuity entities a director pointed a shot at. A key that is ABSENT was not touched; an empty string (or an
 * empty list) says "none" on purpose — it takes away a reference the generator made.
 */
export type ContinuityOverride = {
  /** continuity_entities.key of the place. */
  location?: string;
  /** continuity_entities.key of each prop. */
  props?: string[];
  /** continuity_entities.key of each recurring character (kind `character`), sent as pictures by montage-shot. */
  characters?: string[];
  /** continuity_entities.key of the lighting state the shot opens in. */
  lighting?: string;
  /** The wardrobe look: an existing Look record (artist_looks.id). Applied to the shot's wardrobe.lookId — looks are not duplicated as entities. */
  look?: string;
  /** The shot's links to other shots of the board. A list — even an empty one — is exactly the shot's links. */
  links?: { kind: string; shot: string; note?: string }[];
  /** The exact garments (character_features ids). A list — even an empty one — is exactly the shot's garments. */
  garments?: string[];
  /** Which outfit the shot wears (shotSpec wardrobe.outfitMode / outfitKey): inherit its scene's, an exception, or none. */
  outfit?: { mode?: string; key?: string | null };
  /** How the shot is made (shotSpec PRODUCTION_METHODS; "" = not said). */
  production?: { method?: string; note?: string; verifiedMethodId?: string };
};

function statesContinuity(c: ContinuityOverride | null | undefined): boolean {
  return (
    !!c &&
    (typeof c.location === "string" || Array.isArray(c.props) || Array.isArray(c.characters) || typeof c.lighting === "string" || typeof c.look === "string" || Array.isArray(c.links) || Array.isArray(c.garments) || !!c.outfit || !!c.production)
  );
}

/**
 * A cast override states something when it names a list or either flag. An ABSENT cast is "not
 * touched"; a cast with an empty `members` list IS a statement — the director removed everyone —
 * and must not be mistaken for silence, which is why this tests for the key, not for length.
 */
function statesCast(c: CastOverride | null | undefined): boolean {
  return (
    !!c && (Array.isArray(c.members) || typeof c.open === "boolean" || typeof c.none === "boolean")
  );
}

/**
 * Who the director put in a shot. Mirrors ContinuityOverride: an absent key was not touched.
 * `members` are full CastRefs rather than bare keys, because each one carries this shot's own
 * direction (action, placement, framing) which belongs to the shot, not to the character.
 */
export type CastOverride = {
  members?: CastRef[];
  open?: boolean;
  none?: boolean;
};

/** One row of `shot_overrides`, in app shape. Null = not overridden. */
export type ShotOverride = {
  specId: string;
  direction: string | null;
  /**
   * What the picture shows when the shot opens — place, people, objects, light. The still is drawn from this;
   * `direction` is what then happens. Optional so rows written before the column existed read as "not set".
   */
  frame?: string | null;
  cameraMotion: { type?: string | null; description?: string | null } | null;
  framing: string | null;
  transitionIn: {
    type?: string | null;
    /** A config/transition_presets.json name — the truth when present (see transitions.ts). */
    preset?: string | null;
    durationSeconds?: number | null;
  } | null;
  requiredElements: string[] | null;
  notes: string | null;
  /**
   * The timed events inside the shot. Absent or null = not changed (the generated events stand); a list — even an
   * empty one — is exactly the shot's events.
   */
  events?: ShotEvent[] | null;
  /** The continuity entities the shot points at. Absent or null = not changed. */
  continuity?: ContinuityOverride | null;
  /** Who is in the shot. Absent or null = not changed; an empty members list = nobody is cast. */
  cast?: CastOverride | null;
  updatedAt?: string;
};

/** The fields a director can override, in the order the card shows them. */
export const OVERRIDABLE_FIELDS = [
  "direction",
  "frame",
  "cameraMotion",
  "framing",
  "transitionIn",
  "requiredElements",
  "notes",
  "events",
  "continuity",
] as const;
export type OverridableField = (typeof OVERRIDABLE_FIELDS)[number];

/**
 * An override column is free-form (text / jsonb), so it can hold a value this
 * build does not know — a vocabulary that moved on, or a hand-edited row. An
 * unknown value is DROPPED rather than written onto the spec: a storyboard that
 * blanks a card because someone typed `framing: "cowboy"` is worse than one that
 * shows the generated framing.
 */
function asFraming(v: unknown): Framing | null {
  return typeof v === "string" && (FRAMINGS as readonly string[]).includes(v)
    ? (v as Framing)
    : null;
}
/** The phrase the coverage planner's `classifyMotion` reads back to each typed move (see coverage.ts MOTION_WORDS). */
export const TYPE_PHRASE: Record<CameraMotion, string> = {
  static: "locked frame",
  pan: "pan",
  tilt: "tilt up",
  dolly: "dolly in",
  truck: "truck",
  pedestal: "pedestal",
  handheld: "handheld",
  steadicam: "steadicam, handheld drift",
  gimbal: "gimbal, handheld drift",
  crane: "crane",
  jib: "jib",
  zoom: "zoom",
  orbit: "orbit",
  whip_pan: "whip pan",
  drone: "drone",
};

function asCameraMotion(v: unknown): CameraMotion | null {
  return typeof v === "string" && (CAMERA_MOTIONS as readonly string[]).includes(v)
    ? (v as CameraMotion)
    : null;
}
function asTransitionType(v: unknown): TransitionType | null {
  return typeof v === "string" && (TRANSITION_TYPES as readonly string[]).includes(v)
    ? (v as TransitionType)
    : null;
}

/** True when the override actually states something. An all-null row changes nothing. */
export function isEmptyOverride(o: ShotOverride | null | undefined): boolean {
  if (!o) return true;
  const motion = o.cameraMotion;
  const transition = o.transitionIn;
  return (
    !o.direction?.trim() &&
    !o.frame?.trim() &&
    !motion?.type &&
    !motion?.description?.trim() &&
    !o.framing &&
    !transition?.type &&
    !transition?.preset &&
    transition?.durationSeconds == null &&
    !(o.requiredElements && o.requiredElements.length > 0) &&
    !o.notes?.trim() &&
    !Array.isArray(o.events) &&
    !statesContinuity(o.continuity) &&
    !statesCast(o.cast)
  );
}

/** Apply one override to one spec, replacing only the fields it states. */
export function applyShotOverride(
  spec: ShotSpec,
  override: ShotOverride | null | undefined,
): ShotSpec {
  if (isEmptyOverride(override) || !override) return spec;
  let next: ShotSpec = spec;
  // Tag the card only once something was actually APPLIED. A row whose every value
  // this build cannot interpret (see the guards above) leaves the card reading
  // "generated", because that is what the director is looking at.
  let touched = false;

  if (override.direction?.trim()) {
    next = { ...next, performanceDirection: override.direction.trim() };
    touched = true;
  }

  if (override.frame?.trim()) {
    // The frame replaces the generated environment's description: it IS the scene now, and everything that reads
    // "where are we and what is in the picture" (the card, the compiler) reads it from there.
    next = {
      ...next,
      openingFrame: override.frame.trim(),
      environment: { ...next.environment, description: override.frame.trim() },
    };
    touched = true;
  }

  const motionType = asCameraMotion(override.cameraMotion?.type);
  const motionDesc = override.cameraMotion?.description?.trim();
  if (motionType || motionDesc) {
    next = {
      ...next,
      cameraMotion: {
        // A stated type replaces the generated one; a stated description alone keeps
        // the type but says how, which is how a director usually talks.
        type: motionType ?? next.cameraMotion.type,
        // The coverage planner reads the PROSE first (the generators write cameras as text), so a type stated
        // without a description must not keep the generated prose — that prose names the generated move and
        // would win. The type's own phrase goes in instead; it classifies back to the same move.
        description:
          motionDesc ?? (motionType ? TYPE_PHRASE[motionType] : next.cameraMotion.description),
      },
    };
    touched = true;
  }

  const framing = asFraming(override.framing);
  if (framing) {
    next = { ...next, framing };
    touched = true;
  }

  // A preset is the precise thing the assembler renders; `type` is the DB family nearest
  // to it. Taking the preset therefore also takes its family, so the card and the cut
  // cannot disagree.
  const presetName = override.transitionIn?.preset?.trim();
  const fromPreset =
    presetName && DEFAULT_TRANSITION_PRESETS[presetName]
      ? transitionInFromPreset(presetName)
      : null;
  const transitionType = fromPreset?.type ?? asTransitionType(override.transitionIn?.type);
  const transitionDuration = override.transitionIn?.durationSeconds;
  if (transitionType || transitionDuration != null) {
    next = {
      ...next,
      transitionIn: {
        type: transitionType ?? next.transitionIn.type,
        preset: fromPreset ? presetName! : next.transitionIn.preset,
        durationSeconds:
          transitionDuration != null ? transitionDuration : next.transitionIn.durationSeconds,
      },
    };
    touched = true;
  }

  if (override.requiredElements && override.requiredElements.length > 0) {
    next = { ...next, requiredElements: [...override.requiredElements] };
    touched = true;
  }

  if (override.notes?.trim()) {
    // The director's own note about the box. It belongs with the authorship record,
    // not glued onto the direction the generators read.
    next = {
      ...next,
      provenance: { ...next.provenance, source: "human", notes: override.notes.trim() },
    };
    touched = true;
  }

  if (Array.isArray(override.events)) {
    // the director's list IS the shot's events (an empty list = the shot is one state again)
    next = {
      ...next,
      events: sanitizeEvents(override.events, Math.max(0, next.timeline.end - next.timeline.start)),
    };
    touched = true;
  }

  if (statesCast(override.cast)) {
    const c = override.cast!;
    next = {
      ...next,
      cast: {
        members: Array.isArray(c.members) ? c.members : next.cast.members,
        open: typeof c.open === "boolean" ? c.open : next.cast.open,
        none: typeof c.none === "boolean" ? c.none : next.cast.none,
      },
    };
    touched = true;
  }

  if (statesContinuity(override.continuity)) {
    const c = override.continuity!;
    next = {
      ...next,
      continuity: {
        location: typeof c.location === "string" ? c.location.trim() || null : next.continuity.location,
        props: Array.isArray(c.props) ? c.props.filter((x) => typeof x === "string" && x.trim()) : next.continuity.props,
        ...(Array.isArray(c.characters)
          ? { characters: c.characters.filter((x) => typeof x === "string" && x.trim()) }
          : next.continuity.characters !== undefined
            ? { characters: next.continuity.characters }
            : {}),
        lighting: typeof c.lighting === "string" ? c.lighting.trim() || null : next.continuity.lighting,
        links: Array.isArray(c.links) ? overrideLinks(c.links, next.id) : next.continuity.links,
      },
      // the look is the existing Look record the shot's wardrobe already points at; the garments are its exact pieces
      wardrobe: {
        ...next.wardrobe,
        ...(typeof c.look === "string" ? { lookId: c.look.trim() || null } : {}),
        ...(Array.isArray(c.garments) ? { garments: [...new Set(c.garments.filter((g) => typeof g === "string" && g.trim()).map((g) => g.trim()))] } : {}),
        ...(c.outfit ? outfitChoice(c.outfit, next.wardrobe) : {}),
      },
      ...(c.production ? { production: overrideProduction(c.production, next.production) } : {}),
    };
    touched = true;
  }

  return touched ? { ...next, origin: "override" } : spec;
}

/** The director's outfit choice on a shot, cleaned: a known mode; a key only with `exception` (an inherited or absent outfit names none). */
function outfitChoice(o: { mode?: string; key?: string | null }, was: ShotSpec["wardrobe"]): Pick<ShotSpec["wardrobe"], "outfitMode" | "outfitKey"> {
  const mode = o.mode === "inherit" || o.mode === "exception" || o.mode === "none" ? o.mode : was.outfitMode;
  const key = typeof o.key === "string" && o.key.trim() ? o.key.trim() : null;
  return { outfitMode: mode, outfitKey: mode === "exception" ? (key ?? was.outfitKey) : null };
}

/** A director's links, cleaned: known kinds, another shot's key, at most one link of a kind to a shot. */
function overrideLinks(raw: readonly { kind: string; shot: string; note?: string }[], self: string): ShotLink[] {
  const out: ShotLink[] = [];
  for (const l of raw) {
    const kind = SHOT_LINK_KINDS.find((k) => k === l?.kind);
    const shot = typeof l?.shot === "string" ? l.shot.trim() : "";
    if (!kind || !shot || shot === self || out.some((o) => o.kind === kind && o.shot === shot)) continue;
    out.push({ kind, shot, note: typeof l.note === "string" ? l.note.trim().slice(0, 240) : "" });
  }
  return out;
}

function overrideProduction(raw: { method?: string; note?: string; verifiedMethodId?: string }, current: ShotSpec["production"]): ShotSpec["production"] {
  const method = typeof raw.method === "string" ? (raw.method === "" ? "" : PRODUCTION_METHODS.find((m) => m === raw.method)) : current.method;
  const verifiedMethodId = typeof raw.verifiedMethodId === "string" ? raw.verifiedMethodId.trim().slice(0, 80) : current.verifiedMethodId;
  return {
    method: method ?? current.method,
    note: typeof raw.note === "string" ? raw.note.trim().slice(0, 400) : current.note,
    ...(verifiedMethodId ? { verifiedMethodId } : {}),
  };
}

/** Apply a whole map of overrides (keyed by spec id) to a list of specs. */
export function applyShotOverrides(
  specs: ShotSpec[],
  overrides: Record<string, ShotOverride> | null | undefined,
): ShotSpec[] {
  if (!overrides || Object.keys(overrides).length === 0) return specs;
  return specs.map((spec) => applyShotOverride(spec, overrides[spec.id]));
}

/**
 * The direction a downstream consumer must read — the compiler, the render-prompt
 * builder, B4's regeneration. Always this, never `spec.performanceDirection` from
 * the raw generated treatment, so an override is honoured everywhere by default
 * rather than everywhere someone remembered.
 */
export function effectiveTreatment(spec: ShotSpec): string {
  return spec.performanceDirection;
}

/** True when the card should wear the "overridden" tag. */
export function isOverridden(spec: ShotSpec): boolean {
  return spec.origin === "override";
}
