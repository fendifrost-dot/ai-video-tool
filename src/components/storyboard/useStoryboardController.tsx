/**
 * Everything the storyboard page does, in one place: the box records, the footage on them, and the actions on a
 * box. The card and the full-screen view are two presentations of the SAME records through this one controller, so
 * an edit made in one is the edit seen in the other.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { lyricsForShot, lyricStateForShot, type LyricLine, type ShotLyric } from "@/lib/lyrics/lyricsForShot";
import { projectAssetsKeys } from "@/lib/queries/projectAssets";
import { projectsKeys } from "@/lib/queries/projects";
import { useBoxJobs, type BoxJobStatus } from "@/lib/queries/boxJobs";
import {
  removeMergedBox,
  storyboardKeys,
  useApplyAssignmentOps,
  useAssignments,
  useProjectMedia,
  useStoryboardBoxes,
  useTakeSyncs,
  useWriteBoxes,
} from "@/lib/queries/storyboard";
import { useTreatmentInputs } from "@/lib/queries/treatmentInputs";
import { useWardrobe } from "@/lib/queries/wardrobe";
import { baseCapOf, NO_STILL_REFERENCE_SUPPORT, stillCostNote, stillTierFor, useStillReferenceSupport } from "@/lib/queries/stillReferences";
import { linkPictureNeeds, linkPromptLines, linksOfBox, type ResolvedLink } from "@/lib/storyboard/links";
import { planStillReferences, referenceSummary, screensPictured, undeliveredProblem, type ReferenceProblem, type StillReference } from "@/lib/storyboard/references";
import { useCharacterFeatures } from "@/lib/queries/characterFeatures";
import { actionIsPerforming, productionRoute, routeLine, type ProductionRoute, unmetRequirement, type UnmetRequirement } from "@/lib/storyboard/route";
import type { StillReferencesOnJob } from "@/lib/worldBatch/runner";
import { useContinuityEntities, useContinuityMutations } from "@/lib/queries/continuity";
import { useSceneMutations, useScenes, type SceneWrite } from "@/lib/queries/scenes";
import { effectiveGarments, isOutfit, jobOutfitRecord, outfitFlags, outfitRecordOf, resolveOutfit, scenesFromWriter, type Outfit, type OutfitFlag, type OutfitRecord, type ProposedScene, type Scene, type ShotOutfit } from "@/lib/wardrobe/outfits";
import {
  canonicalWords,
  continuitySource,
  entityPictureRefusal,
  entityUsage as usageOfEntities,
  indexEntities,
  resolveContinuity,
  withReference,
  type ContinuityEntity,
  type EntityKind,
  type EntityPatch,
  type LookRef,
  type ShotContinuity,
} from "@/lib/continuity/entities";
import { castProblems, resolveCast, type CastFacts, type CastProblem, type ShotCast } from "@/lib/casting/cast";
import type { ContinuityOverride, CastOverride } from "@/lib/treatment/overrides";
import { useEventClock } from "@/lib/queries/eventClock";
import { providerJobsKeys } from "@/lib/providerJobs/queries";
import {
  BLANK_OVERRIDE,
  applyOverride,
  boxIsStale,
  wardrobeGap,
  directorSet,
  editedOverride,
  machineContext,
  neighbourSummaries,
  planMerge,
  planSplit,
  planSplitAtBeats,
  rewrittenOverride,
  withReframe,
  writeOf,
  type BoxOverride,
  type StoryboardBox,
} from "@/lib/storyboard/boxes";
import { resolveEvents, type EventClock, type ResolvedEvent, type ShotEvent } from "@/lib/storyboard/events";
import type { ShotReframe } from "@/lib/storyboard/reframe";
import { ALTERNATIVE_LABEL, beatLines, type TemporalPlan } from "@/lib/storyboard/temporal";
import type { AskedChange } from "@/lib/storyboard/beatCheck";
import { measureClip as measureClipFile, saveBeatCheck } from "@/lib/queries/beatCheck";
import { measureAgainstTake, saveTakeCheck } from "@/lib/queries/takeCheck";
import { asksByAsset, saveJudgement } from "@/lib/queries/acceptance";
import { acceptanceOf as acceptanceFor, reviewedByAsset, type Acceptance, type Requirement } from "@/lib/storyboard/acceptance";
import { readStoredReview } from "@/lib/storyboard/astraSection";
import { analyzeTake, saveFootageAnalysis } from "@/lib/queries/footageAnalysis";
import {
  pickAnalysis,
  type Staleness,
  type StoredFootageAnalysis,
} from "@/lib/storyboard/footageRecord";
import { settingsOf } from "@/lib/worldBatch";
import { ensureStoryboardMaterialized, type MaterializeResult } from "@/lib/storyboard/build";
import { aspectOfProject, stillRequestAspect, type ProjectAspect } from "@/lib/project/aspect";
import { boxPromptConflicts, boxShot, clipEstimateUsd, clipTemporalPlan, entityShot, generateBoxClip, generateBoxImage, generateEntityReference, imageEstimateUsd, imageTemporalPlan, madeFromBox, previewStillRequest } from "@/lib/storyboard/generate";
import { findLiveDressJob, planDress, DRESS_MIN_SOURCE_SECONDS, type DressPlan, type DressStaleness } from "@/lib/storyboard/dress";
import { dressBox, dressPieceOf } from "@/lib/storyboard/dressSubmit";
import { dressedTakeState, workflowStatus, type WorkflowStep } from "@/lib/storyboard/workflow";
import { conflictNote } from "@/lib/storyboard/promptAudit";
import { restageBox, restageEstimateUsd, restageSeconds, restageSource, restageTemporalPlan } from "@/lib/storyboard/restage";
import { MONTAGE_LINES_MAX, castLine, defaultMontageLines, montagePrompt, montageRecord, planMontageScenes, thingOfLabel } from "@/lib/storyboard/montage";
import { compositeBox } from "@/lib/composite/compositeSubmit";
import { compositesOn, planComposite, platesOfScene, stillsOfScene, type CompositePlan } from "@/lib/composite/plan";
import { animatePlate as submitPlateMotion, DEFAULT_PLATE_MODEL_ID, findLivePlateJob, planPlateMotion, PLATE_EVENT_MAX, type PlateMotionPlan } from "@/lib/composite/plateMotion";
import { planFootageEdit, slippedSync, type FootageEditAction } from "@/lib/storyboard/footageEdit";
import {
  boxMedia,
  imageForClip,
  planAssign,
  planDeselect,
  planMove,
  planMoveAll,
  planSelect,
  roleForAsset,
  sourceOfDerived,
  type Assignment,
  type AssignmentRole,
  type TakeSync,
  type BoxMedia,
  type BoxMediaItem,
  type MediaAsset,
  showsOriginalTake,
} from "@/lib/storyboard/media";
import { displayedOutfitOutdated } from "@/lib/storyboard/outfitProvenance";
import { energyForWindow } from "@/lib/storyboard/rewrite";
import { buildClipGrid, type ClipEnergy } from "@/lib/treatment/grid";
import { DEFAULT_MOTION_TEMPLATE, regenerateShotFromLyrics, type RegenerateMode } from "@/lib/treatment/regenerateFromLyrics";
import { directorNotes, fingerprint, hasTreatment, parseTreatmentDoc } from "@/lib/treatment/treatmentDoc";
import { mediaRefKey, playbackRef, useSignedRefs, type MediaRef } from "./signedUrls";
import { signedUrl } from "@/lib/storage";
import { readWriterModel } from "@/lib/treatment/writerModels";

const mmss = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

export type ConfirmRequest = {
  title: string;
  body: string;
  confirmLabel: string;
  testId: string;
  /** Pressed: with what the director typed into `input`, when the dialog has one. */
  onConfirm: (typed?: string) => void | Promise<void>;
  /**
   * The picture the paid work is made from, shown before the press. A shot can hold several images (and one put on
   * it from another shot): "this shot's image" in words does not say which — the first live section restaged a take
   * into a runway whose centre line the model then drew straight through him, and nothing had shown that picture.
   */
  picture?: { url?: string; caption: string };
  /** A second thing the director can choose instead (its own button, beside the first). */
  secondary?: { label: string; testId: string; onConfirm: (typed?: string) => void | Promise<void> };
  /** A line the director may write before the press (what happens in the place); handed to onConfirm. */
  input?: { label: string; placeholder?: string; initial?: string; maxLength?: number; testId: string };
};

export type ClipRequest = { mode: "timed_script" | "ordered" | "single"; asked: AskedChange[]; prompt: string; route: string | null; submittedAt: string };

export type BoxEstimates = {
  image: number;
  clip: number;
  clipDrawsImage: boolean;
  /** Set on a performance shot with a take in sync: its clip is the take itself, restaged in the shot's scene. */
  restage?: { seconds: number; takeName: string; takeIn: number; takeOut: number } | null;
  /** Why this shot's clip cannot be made right now (a performance shot too long to restage). */
  clipBlocked?: string | null;
} | null;

/** Step 5 on one shot: whether its scene's outfit asks for a swap, what a dress would send, and the dressed takes on it. */
export type DressState = {
  /** A performance shot with a take in sync whose scene's outfit has pieces to put on him. */
  needed: boolean;
  /** What "Dress this shot" would send (window with handles, pictures, words, exact cost), or null with `why`. */
  plan: DressPlan | null;
  why: string | null;
  /** The dressed takes on this shot, each current or stale (it only flags: nothing is redone by itself). */
  dressed: { asset: MediaAsset; staleness: DressStaleness }[];
  /** A dress of this shot is running now: a second one is not offered (one paid swap at a time). */
  inFlight: boolean;
};

/** Step 6 on one shot: what "Composite over plate" would do (the dressed take, the plate, the matte's cost), and the composites on it. */
export type CompositeState = {
  plan: CompositePlan | null;
  why: string | null;
  /** The composites already on this shot, newest first. */
  composited: MediaAsset[];
  /** "Animate the plate": the still the composite would use turned into a moving plate (plateMotion.ts). */
  plateMotion: {
    plan: PlateMotionPlan | null;
    why: string | null;
    /** The still is being animated now: a second animation is not offered (one paid clip at a time). */
    inFlight: boolean;
  };
};

export type StoryboardController = {
  projectId: string;
  loading: boolean;
  error: string | null;
  boxes: StoryboardBox[];
  /** 1-based position of a box in song order. A label for people — never an identity. */
  numberOf: (boxId: string) => number;
  mediaOf: (boxId: string) => BoxMedia;
  /** The signed link to play/show an asset (undefined until signed). */
  urlFor: (asset: MediaAsset) => string | undefined;
  lyricsOf: (box: StoryboardBox) => { lines: ShotLyric[]; state: "lyrics" | "instrumental" | "unknown" };
  /** Every timed lyric line of the song, whole (the Lyric sync panel lines a take up against them). */
  songLines?: readonly LyricLine[];
  /** The song itself, to play under a take while it is lined up (project-audio). Null before one is uploaded. */
  song?: MediaRef | null;
  energyOf: (box: StoryboardBox) => ClipEnergy | null;
  jobOf: (box: StoryboardBox) => BoxJobStatus | null;
  busyOf: (boxId: string) => string | null;
  estimatesOf: (box: StoryboardBox) => BoxEstimates;
  /** Why a box cannot be rewritten right now, or null. */
  rewriteBlockedReason: (box: StoryboardBox) => string | null;
  /** The library: everything that can be put on a box, and what it would be there. */
  library: { asset: MediaAsset; role: AssignmentRole }[];
  /** What the one-time move from the old storyboard did, when it ran in this session. */
  migrated: MaterializeResult | null;
  hasTreatment: boolean;
  /** True when this shot was written from another text than the treatment that stands now (boxes.ts `boxIsStale`). */
  staleOf: (box: StoryboardBox) => boolean;
  /** What the treatment asks him to wear in this shot that the footage or the image model cannot deliver (boxes.ts `wardrobeGap`), or null. */
  wardrobeGapOf: (box: StoryboardBox) => string | null;
  /** The project's frame: what every stage is shaped as and what images and clips are asked for. */
  aspect: ProjectAspect;

  saveEdit: (box: StoryboardBox, next: BoxOverride) => Promise<void>;
  resetBox: (box: StoryboardBox) => Promise<void>;
  rewrite: (box: StoryboardBox, mode?: RegenerateMode) => Promise<void>;
  restoreVersion: (box: StoryboardBox, entry: { direction?: string; purpose?: string; frame?: string; events?: ShotEvent[] }) => Promise<void>;
  /** The shot's timed events, placed on the song (a lyric or beat trigger looked up in the lyric timing / beat map). */
  eventsOf: (box: StoryboardBox) => ResolvedEvent[];
  /** What a lyric or beat trigger can hang on: the project's timed lines and the song's beats. */
  clock: EventClock;
  /** Save the shot's timed events (the director's list is exactly the shot's events). */
  saveEvents: (box: StoryboardBox, events: ShotEvent[]) => Promise<void>;
  /** Save the punch-in the edit puts on the shot's media (null = as filmed). Review shows it; a render applies it. */
  saveReframe: (box: StoryboardBox, reframe: ShotReframe | null) => Promise<void>;
  /** Cut the shot at its beats: every state becomes a shot of its own. */
  splitAtBeats: (box: StoryboardBox) => Promise<void>;
  /** What generating a clip (or restaging) does with this shot's timed events. */
  clipPlanOf: (box: StoryboardBox) => TemporalPlan;
  /**
   * How a generated clip was asked for: the script's lines as data (empty = it was asked for as one state), whether
   * the times were promised ("timed_script") or only the order, and the exact words the provider was given. Null for
   * footage the app did not generate.
   */
  requestOf: (asset: MediaAsset) => ClipRequest | null;
  /** Measure a clip against its script (or re-measure it) and keep the result on the clip. */
  measureClip: (asset: MediaAsset) => Promise<void>;
  /** A clip being measured right now. */
  measuringOf: (assetId: string) => boolean;
  /** The take a restaged clip was made from, and the stretch of it (on the take's own clock) — from the job that made the clip. */
  takeOf: (asset: MediaAsset) => { take: MediaAsset; window: [number, number] } | null;
  /** Hold a restaged clip against its take (lips, framing) and keep the result on the clip. */
  checkAgainstTake: (asset: MediaAsset) => Promise<void>;
  /** What a check in flight is doing, when one is. */
  checkingOf: (assetId: string) => string | null;
  /**
   * Read a TAKE for what it is — framing, movement, light, focus, how hard he is to cut out — and what a background
   * would have to be to sit with it (storyboard/footage.ts, storyboard/compatibility.ts). Advisory: it writes a
   * record on the take and changes nothing else.
   */
  analyzeFootage: (asset: MediaAsset) => Promise<void>;
  /** The reading kept for this take and the stretch in hand, with whether it may still be believed. */
  footageAnalysisOf: (
    asset: MediaAsset,
  ) => { analysis: StoredFootageAnalysis; staleness: Staleness } | null;
  /** What a reading in flight is doing, when one is. */
  analyzingOf: (assetId: string) => string | null;
  /**
   * A generated clip held against everything it was asked for: what was measured, what a person judged by looking,
   * and what nothing has looked at yet. Null for footage the app did not generate.
   */
  acceptanceOf: (asset: MediaAsset) => Acceptance | null;
  /** Record what was decided by looking at the clip (or, with `finding` null, take that back). */
  judge: (asset: MediaAsset, requirement: Requirement, finding: "meets" | "fails" | null, note: string) => Promise<void>;
  /** The project's continuity entities: places, props and lighting states, each described once. */
  entities: ContinuityEntity[];
  /** The artist's wardrobe looks — the existing Look records a shot can point at. */
  looks: LookRef[];
  /** What a shot's continuity references resolve to. */
  continuityOf: (box: StoryboardBox) => ShotContinuity;
  /** Which shots (by number) point at each entity, by its key. */
  entityUsage: ReadonlyMap<string, number[]>;
  /** An entity's reference pictures, the approved one first. */
  picturesOf: (entity: ContinuityEntity) => MediaAsset[];
  entityBusyOf: (entityId: string) => string | null;
  createEntity: (kind: EntityKind, name: string, cast?: CastFacts) => Promise<ContinuityEntity | null>;
  saveEntity: (entity: ContinuityEntity, patch: EntityPatch) => Promise<void>;
  /** Draw reference pictures of an entity from its canonical description (asks first: it costs money). */
  generateEntityPicture: (entity: ContinuityEntity) => void;
  /** Make the image this shot shows the approved picture of an entity. */
  useShotImageFor: (box: StoryboardBox, entity: ContinuityEntity) => Promise<void>;
  /** Point the shot at entities (or take a reference away) — and its links, garments and production method. */
  saveContinuity: (box: StoryboardBox, refs: ContinuityOverride) => Promise<void>;
  /** Who is in this shot, resolved against this variation's characters. */
  castOf: (box: StoryboardBox) => ShotCast;

  // --- what he wears (wardrobe/outfits.ts) ---------------------------------------------------------------------------
  /** This video's outfits: entities of kind `outfit`, archived ones left out. */
  outfits: Outfit[];
  /** This video's scenes: the stretches of the song that wear one outfit, in song order. */
  scenes: Scene[];
  /** What a shot wears: its scene's outfit, its own exception, or none — and where that came from. */
  outfitOf: (box: StoryboardBox) => ShotOutfit;
  /** The exact pieces a shot is dressed in (the outfit's, or the shot's own), with their labels; a missing piece has none. */
  piecesOf: (box: StoryboardBox) => { id: string; label: string | null; from: "shot" | "outfit" | "none" }[];
  /** What stands between a shot and being dressed as the treatment asks (missing selection, contradiction, missing piece). */
  outfitFlagsOf: (box: StoryboardBox) => OutfitFlag[];
  /**
   * The gap between what the shot PLAYS and what it REQUIRES — null when there is none. A performance shot whose
   * scene redresses him, playing the inherited take, is reported here rather than reading as finished.
   */
  unmetOf: (box: StoryboardBox) => UnmetRequirement | null;
  /** Why the shot's selected image no longer matches what it wears (the outfit changed since), or null. */
  outfitOutdatedOf: (box: StoryboardBox) => string | null;
  /** The scenes the writer's own wardrobe words imply, resolved against the outfits — for the director to adopt. */
  proposedScenes: ProposedScene[];
  createOutfit: (name: string, garmentFeatureIds: string[], description?: string) => Promise<Outfit | null>;
  createScene: (scene: SceneWrite) => Promise<void>;
  saveScene: (scene: Scene, patch: Partial<SceneWrite>) => Promise<void>;
  removeScene: (scene: Scene) => Promise<void>;
  /** Adopt the proposed scenes that resolved to one outfit (the unresolved ones wait for an outfit of that name). */
  adoptProposedScenes: (proposed: readonly ProposedScene[]) => Promise<void>;
  sceneBusy: boolean;
  /** What is wrong with this shot's casting, before anything is generated. */
  castProblemsOf: (box: StoryboardBox) => CastProblem[];
  /** Put people in the shot, or take them out. An empty members list means nobody is cast. */
  saveCast: (box: StoryboardBox, cast: CastOverride) => Promise<void>;
  /** The artist's wardrobe pictures a shot can be dressed in exactly (character_features of a wardrobe_* type). */
  wardrobe: { id: string; label: string; featureType: string }[];
  /** Every link that touches this shot, from both ends (links.ts). */
  linksOf: (box: StoryboardBox) => ResolvedLink[];
  /** How this shot gets made, and whether the storyboard can make it (route.ts). */
  routeOf: (box: StoryboardBox) => ProductionRoute;
  /** The reference pictures its still is drawn with, what does not fit, and what is missing (references.ts). */
  /**
   * The pictures a shot's still is drawn with. `baseCap`: how many the usual image model takes; `model`: the model
   * THIS still is drawn on when it goes with more than that (null when it is the usual one, or nothing is sent).
   * `pictured`: the keys of the linked shots whose picture goes with the request as what a screen shows.
   */
  referencesOf: (box: StoryboardBox) => StillReferencesOnJob & { problems: ReferenceProblem[]; cap: number; baseCap: number; model: string | null; pictured: ReadonlySet<string> };
  /** The exact still request this shot would send — built, not sent. */
  stillRequestOf: (box: StoryboardBox) => ReturnType<typeof previewStillRequest> | null;
  toggleLock: (box: StoryboardBox) => Promise<void>;
  split: (box: StoryboardBox, atSeconds: number) => Promise<void>;
  mergeWithNext: (box: StoryboardBox) => void;
  assign: (box: StoryboardBox, asset: MediaAsset, role?: AssignmentRole) => Promise<void>;
  select: (item: BoxMediaItem, box: StoryboardBox) => Promise<void>;
  showBaseLayer: (box: StoryboardBox) => Promise<void>;
  /** This variation's own cut of one take on one shot: trim it, leave it out, put it back, or back to the sync. */
  editFootage: (box: StoryboardBox, assetId: string, action: FootageEditAction) => Promise<void>;
  /** The variation's own assignment row behind a media item, for reading the cut it carries. */
  assignmentOf: (assignmentId: string) => Assignment | null;
  /** The PROJECT's sync for a take — shared by every variation, and never written from a footage edit. */
  syncOf: (assetId: string) => TakeSync | null;
  takeOff: (item: BoxMediaItem) => Promise<void>;
  moveTo: (item: BoxMediaItem, toBoxId: string) => Promise<void>;
  generateImage: (box: StoryboardBox) => void;
  generateClip: (box: StoryboardBox) => void;
  /** Step 5 on this shot (dress.ts). */
  dressOf: (box: StoryboardBox) => DressState;
  /** Swap the scene's outfit onto the shot's window of the take (asks first: it costs money). */
  dressShot: (box: StoryboardBox) => void;
  /** Step 6 on this shot (composite/plan.ts). */
  compositeOf: (box: StoryboardBox) => CompositeState;
  /** "Animate the plate": the scene's plate still into a short moving plate every composite of the scene then uses. */
  animatePlate: (box: StoryboardBox) => void;
  /** The video model "Animate the plate" uses (PLATE_MODELS id): the director picks it (Fendi, 8 Dec 2026). */
  plateModelId: string;
  setPlateModelId: (id: string) => void;
  /**
   * The performance shot re-shot as a fast-cut montage of angles and cutaways in the place of its plate — ONE
   * reference-to-video call, the dressed take as the performer, filed on the shot unselected (storyboard/montage.ts).
   */
  montageShot: (box: StoryboardBox) => void;
  /** Cut the dressed take out and lay it over the scene's plate, in this browser (asks first: the matte costs money). */
  compositeShot: (box: StoryboardBox) => void;
  /** The six workflow steps of this video, counted (workflow.ts). Read-only. */
  workflow: WorkflowStep[];

  focusId: string | null;
  openFocus: (boxId: string | null) => void;
  pickerFor: string | null;
  openPicker: (boxId: string | null) => void;
  confirm: ConfirmRequest | null;
  askConfirm: (req: ConfirmRequest | null) => void;
};

/** Said before anything is generated from a shot that was written from another treatment than the one that stands. */
export const STALE_SHOT_WARNING =
  "NOTE: this shot was written from an earlier version of the treatment and has not been rewritten since — what is generated follows the old scene, not the treatment as it stands.";

const Ctx = createContext<StoryboardController | null>(null);
const EMPTY_LINES: readonly LyricLine[] = [];

export function StoryboardProvider({ value, children }: { value: StoryboardController; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStoryboard(): StoryboardController {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStoryboard needs a StoryboardProvider above it");
  return v;
}

const usd = (n: number) => `$${n.toFixed(2)}`;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const EMPTY_MEDIA: BoxMedia = { items: [], showing: null };

export function useStoryboardController(projectId: string): StoryboardController {
  const qc = useQueryClient();
  const inputs = useTreatmentInputs(projectId);
  const { project, lyricLines, analysis } = inputs;
  const boxesQuery = useStoryboardBoxes(projectId);
  const assignmentsQuery = useAssignments(projectId);
  const syncsQuery = useTakeSyncs(projectId);
  const media = useProjectMedia(projectId);
  const jobs = useBoxJobs(projectId);
  const writeBoxes = useWriteBoxes(projectId);
  const applyOps = useApplyAssignmentOps(projectId);
  const entitiesQuery = useContinuityEntities(projectId);
  const entityMutations = useContinuityMutations(projectId);

  const boxes = useMemo(() => boxesQuery.data ?? [], [boxesQuery.data]);
  const songPath = media.song?.file_url ?? null;
  const songRef = useMemo<MediaRef | null>(() => (songPath ? { bucket: "project-audio", path: songPath } : null), [songPath]);
  const assignments = useMemo(() => assignmentsQuery.data ?? [], [assignmentsQuery.data]);
  const syncs = useMemo(() => syncsQuery.data ?? [], [syncsQuery.data]);
  const doc = useMemo(() => parseTreatmentDoc(project?.treatment_json), [project?.treatment_json]);
  const treatmentStamp = useMemo(() => (hasTreatment(doc) ? fingerprint(doc.text) : undefined), [doc]);
  /** Whether a shot was written from another text than the treatment that stands now. */
  const staleOf = useCallback((box: StoryboardBox) => boxIsStale(box, doc), [doc]);
  /** What a generation is told about a shot the treatment has moved on from: it costs money and follows the old scene. */
  const staleNote = useCallback((box: StoryboardBox) => (boxIsStale(box, doc) ? ` ${STALE_SHOT_WARNING}` : ""), [doc]);
  const aspect = aspectOfProject(project);

  const [busy, setBusy] = useState<Record<string, string>>({});
  const [focusId, setFocusId] = useState<string | null>(null);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [migrated, setMigrated] = useState<MaterializeResult | null>(null);
  const [entityBusy, setEntityBusy] = useState<Record<string, string>>({});

  const setBusyFor = useCallback((id: string, text: string | null) => {
    setBusy((b) => {
      if (text) return { ...b, [id]: text };
      const { [id]: _gone, ...rest } = b;
      return rest;
    });
  }, []);

  // --- the one-time move from the old storyboard (treatment_json + shot_overrides) onto box records ---------------
  // once per variation: another video of the same project has its own board to move or not
  const ensured = useRef<string | null>(null);
  useEffect(() => {
    const variationId = project?.active_variation_id ?? null;
    if (!project || !variationId || ensured.current === variationId || boxesQuery.isLoading || boxesQuery.data === undefined) return;
    if (boxesQuery.data.length > 0) {
      ensured.current = variationId;
      return;
    }
    ensured.current = variationId;
    void ensureStoryboardMaterialized({ projectId, variationId, treatmentJson: project.treatment_json, lyricLines })
      .then((r) => {
        if (!r) return;
        setMigrated(r);
        void qc.invalidateQueries({ queryKey: storyboardKeys.boxes(projectId) });
        void qc.invalidateQueries({ queryKey: storyboardKeys.assignments(projectId) });
        void qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) });
      })
      .catch((e) => toast.error(`The storyboard could not be opened: ${message(e)}`));
  }, [project, boxesQuery.isLoading, boxesQuery.data, projectId, lyricLines, qc]);

  // --- derived --------------------------------------------------------------------------------------------------
  const numberById = useMemo(() => new Map(boxes.map((b, i) => [b.id, i + 1])), [boxes]);
  const mediaByBox = useMemo(() => {
    const out = new Map<string, BoxMedia>();
    for (const b of boxes) out.set(b.id, boxMedia({ box: b, assignments, assets: media.byId, syncs }));
    return out;
  }, [boxes, assignments, media.byId, syncs]);


  // --- continuity: the entities, and what each shot's references resolve to -----------------------------------------
  const entities = useMemo(() => entitiesQuery.data ?? [], [entitiesQuery.data]);
  const entityIndex = useMemo(() => indexEntities(entities), [entities]);
  const looks = useMemo<LookRef[]>(() => inputs.looks.map((l) => ({ id: l.id, name: l.name, description: l.description ?? null })), [inputs.looks]);
  const continuityOf = useCallback((box: StoryboardBox) => resolveContinuity(box.spec, entityIndex, looks), [entityIndex, looks]);

  // --- what he wears: the outfits, the scenes, and what each shot resolves to (wardrobe/outfits.ts) -----------------
  const scenesQuery = useScenes(projectId);
  const sceneMutations = useSceneMutations(projectId);
  const scenes = useMemo<Scene[]>(() => scenesQuery.data ?? [], [scenesQuery.data]);
  const outfits = useMemo<Outfit[]>(() => entities.filter(isOutfit).filter((o) => !o.archived), [entities]);
  const outfitOf = useCallback((box: StoryboardBox) => resolveOutfit(box.spec, { start: box.start }, scenes, entityIndex), [scenes, entityIndex]);
  const wardrobeGapOf = useCallback(
    (box: StoryboardBox) => {
      // the real take under this shot says what he was filmed in
      const take = (mediaByBox.get(box.id) ?? EMPTY_MEDIA).items.find((i) => i.base || (i.role === "performance" && !i.asset.derivedFrom));
      return wardrobeGap(box.spec, take?.asset.shows ?? null, effectiveGarments(box.spec, outfitOf(box)).ids.length);
    },
    [mediaByBox, outfitOf],
  );
  const proposedScenes = useMemo(() => scenesFromWriter(boxes, outfits), [boxes, outfits]);

  // --- cast: who is in each shot ------------------------------------------------------------------------------------
  const castOf = useCallback((box: StoryboardBox) => resolveCast(box.spec, entityIndex), [entityIndex]);
  const castProblemsOf = useCallback((box: StoryboardBox) => castProblems(castOf(box)), [castOf]);

  // --- links between shots, the artist's wardrobe, and what the still generator takes ------------------------------
  const board = useMemo(() => boxes.map((b, i) => ({ ...b, shotNumber: i + 1 })), [boxes]);
  const linksOf = useCallback((box: StoryboardBox) => linksOfBox(box, board), [board]);
  const wardrobeQuery = useWardrobe(project?.artist_id ?? undefined);
  // the artist's own identity pictures (Character DNA, character_features `face`): what a shot that casts the artist
  // is drawn against when the character record has no approved picture of its own — the artist record is the authority
  const featuresQuery = useCharacterFeatures(project?.artist_id ?? undefined);
  const artistFace = useMemo(() => {
    const faces = (featuresQuery.data ?? []).filter((f) => f.feature_type === "face" && !!f.storage_path);
    const pick = faces.find((f) => f.label === "neutral" && f.is_primary) ?? faces.find((f) => f.is_primary) ?? faces[0];
    return pick ? { id: pick.id, artistId: project?.artist_id ?? "" } : null;
  }, [featuresQuery.data, project?.artist_id]);
  /** The identity pictures of the people cast in a shot (casting/cast.ts decides who must be matched). */
  const castReferencesOf = useCallback(
    (box: StoryboardBox): StillReference[] => {
      const out: StillReference[] = [];
      for (const m of castOf(box).members) {
        if (m.mode === "invent") continue;
        const own = m.entity.approvedAssetId ?? m.entity.referenceAssetIds[0] ?? null;
        if (own) out.push({ source: "project_asset", id: own, role: "cast", label: m.entity.name });
        else if (m.entity.cast.role === "primary_artist" && m.entity.cast.artistId && artistFace && m.entity.cast.artistId === artistFace.artistId)
          out.push({ source: "character_feature", id: artistFace.id, role: "cast", label: m.entity.name });
      }
      return out;
    },
    [castOf, artistFace],
  );
  const wardrobe = useMemo(() => (wardrobeQuery.data ?? []).map((w) => ({ id: w.id, label: w.label, featureType: w.feature_type })), [wardrobeQuery.data]);
  const wardrobeIds = useMemo(() => new Set(wardrobe.map((w) => w.id)), [wardrobe]);
  // so a dropped piece is named in the flag ("leaves out Glasses — Cazal MOD octagonal"), not shown as a uuid
  const wardrobeLabels = useMemo(() => new Map(wardrobe.map((w) => [w.id, w.label])), [wardrobe]);
  const piecesOf = useCallback(
    (box: StoryboardBox) => {
      const g = effectiveGarments(box.spec, outfitOf(box));
      const labels = new Map(wardrobe.map((w) => [w.id, w.label]));
      return g.ids.map((id) => ({ id, label: labels.get(id) ?? null, from: g.from }));
    },
    [outfitOf, wardrobe],
  );
  const outfitFlagsOf = useCallback(
    // while the wardrobe is still loading, no piece is reported missing
    (box: StoryboardBox) => outfitFlags(box.spec, outfitOf(box), wardrobeQuery.data === undefined ? new Set(effectiveGarments(box.spec, outfitOf(box)).ids) : wardrobeIds, outfits, wardrobeLabels),
    [outfitOf, wardrobeIds, wardrobeQuery.data, outfits, wardrobeLabels],
  );
  const sceneRun = useCallback(async (work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (e) {
      toast.error(message(e));
    }
  }, []);
  const createScene = useCallback((scene: SceneWrite) => sceneRun(() => sceneMutations.create.mutateAsync(scene)), [sceneRun, sceneMutations.create]);
  const saveScene = useCallback((scene: Scene, patch: Partial<SceneWrite>) => sceneRun(() => sceneMutations.update.mutateAsync({ id: scene.id, patch })), [sceneRun, sceneMutations.update]);
  const removeScene = useCallback((scene: Scene) => sceneRun(() => sceneMutations.remove.mutateAsync(scene.id)), [sceneRun, sceneMutations.remove]);
  const adoptProposedScenes = useCallback(
    (proposed: readonly ProposedScene[]) =>
      sceneRun(() => sceneMutations.createMany.mutateAsync(proposed.map((p) => ({ name: p.name, start: p.start, end: p.end, outfitKey: p.outfitKey, notes: p.outfitKey ? `from the treatment's words: “${p.phrase}”` : `from the treatment's words: “${p.phrase}” — no outfit of that name yet` })))),
    [sceneRun, sceneMutations.createMany],
  );
  const supportData = useStillReferenceSupport(projectId).data;
  const referenceSupport = useMemo(() => supportData ?? NO_STILL_REFERENCE_SUPPORT, [supportData]);
  const routeOf = useCallback(
    (box: StoryboardBox) => {
      // the artist in this shot with his real identity, and what he does here: a take-based route can only show him performing
      const him = castOf(box).members.find((m) => m.mode === "preserve");
      const artist = him ? { performs: box.spec.shotType === "performance" || actionIsPerforming(him.ref.action), action: him.ref.action } : null;
      return productionRoute(box.spec, { hasTake: restageSource((mediaByBox.get(box.id) ?? EMPTY_MEDIA).items, syncs).ok, links: linksOf(box), artist });
    },
    [mediaByBox, syncs, linksOf, castOf],
  );

  const unmetOf = useCallback(
    (box: StoryboardBox) => {
      const m = mediaByBox.get(box.id) ?? EMPTY_MEDIA;
      return unmetRequirement(routeOf(box), { onBaseTake: showsOriginalTake(m.showing), empty: !m.showing });
    },
    [mediaByBox, routeOf],
  );
  const entityUsage = useMemo(() => usageOfEntities(boxes.map((b, i) => ({ number: i + 1, spec: b.spec }))), [boxes]);
  const picturesOf = useCallback(
    (entity: ContinuityEntity): MediaAsset[] => {
      const ids = [entity.approvedAssetId, ...entity.referenceAssetIds].filter((x, i, all): x is string => !!x && all.indexOf(x) === i);
      return ids.map((id) => media.byId.get(id)).filter((a): a is MediaAsset => !!a);
    },
    [media.byId],
  );

  const refs = useMemo(() => {
    const seen = new Map<string, { bucket: string; path: string }>();
    for (const m of mediaByBox.values()) for (const i of m.items) {
      const r = playbackRef(i.asset);
      seen.set(mediaRefKey(r), r);
    }
    // an entity's reference pictures are shown too
    for (const e of entities) for (const a of picturesOf(e)) {
      const r = playbackRef(a);
      seen.set(mediaRefKey(r), r);
    }
    return [...seen.values()];
  }, [mediaByBox, entities, picturesOf]);
  const urls = useSignedRefs(refs);
  const urlFor = useCallback((asset: MediaAsset) => urls[mediaRefKey(playbackRef(asset))], [urls]);

  const beatGrid = useMemo(() => (analysis ? buildClipGrid({ analysis }) : []), [analysis]);
  // what a timed event's trigger is looked up in: the lyric timing and the song's beats
  const clock = useEventClock(projectId);
  const eventsOf = useCallback((box: StoryboardBox) => resolveEvents(box.spec.events, { start: box.start, end: box.end }, clock), [clock]);

  const library = useMemo(
    () =>
      media.list
        .map((asset) => ({ asset, role: roleForAsset(asset) }))
        .filter((x): x is { asset: MediaAsset; role: AssignmentRole } => !!x.role)
        .sort((a, b) => b.asset.createdAt.localeCompare(a.asset.createdAt)),
    [media.list],
  );


  const rewriteBlockedReason = useCallback(
    (box: StoryboardBox) => {
      if (!inputs.heroDescription) return "Set the artist's identity profile first — the scene is written around him";
      if (!project?.visual_style?.trim()) return "Set the visual direction on the Treatment page first — it is the world the scene is staged in";
      const hasLyrics = lyricsForShot(lyricLines ?? [], { start: box.start, end: box.end }).length > 0;
      if (!hasLyrics && !hasTreatment(doc)) return "No words are sung here and there is no treatment yet — write the treatment first";
      return null;
    },
    [inputs.heroDescription, project?.visual_style, lyricLines, doc],
  );

  // --- box text -------------------------------------------------------------------------------------------------
  const run = useCallback(
    async (box: StoryboardBox, label: string, fn: () => Promise<void>) => {
      setBusyFor(box.id, label);
      try {
        await fn();
      } catch (e) {
        toast.error(message(e));
      } finally {
        setBusyFor(box.id, null);
      }
    },
    [setBusyFor],
  );

  const saveEdit = useCallback(
    (box: StoryboardBox, next: BoxOverride) =>
      run(box, "saving…", async () => {
        const at = new Date().toISOString();
        // a scene he writes by hand is written under the treatment that stands now (applyOverride stamps it only
        // when the scene itself changed)
        await writeBoxes.mutateAsync({ updates: [{ id: box.id, write: applyOverride(box, editedOverride(box.override, next), at, "edit", treatmentStamp) }] });
        toast.success("Saved");
      }),
    [run, writeBoxes, treatmentStamp],
  );

  const resetBox = useCallback(
    (box: StoryboardBox) =>
      run(box, "resetting…", async () => {
        await writeBoxes.mutateAsync({ updates: [{ id: box.id, write: applyOverride(box, null, new Date().toISOString(), "reset") }] });
        toast.success("Back to the generated scene");
      }),
    [run, writeBoxes],
  );

  const rewrite = useCallback(
    (box: StoryboardBox, mode?: RegenerateMode) =>
      run(box, "rewriting the scene…", async () => {
        const blocked = rewriteBlockedReason(box);
        if (blocked) {
          toast.info(blocked);
          return;
        }
        const m = mediaByBox.get(box.id) ?? EMPTY_MEDIA;
        const take = m.items.find((i) => i.role === "performance" && i.sourceIn != null && i.sourceOut != null);
        const his = directorSet(box.override);
        // the scene is rewritten INSIDE the entities the shot points at, in their canonical words
        const held = continuityOf(box);
        const state = machineContext({
          box,
          performance: take ? { takeName: take.asset.name, range: { start: take.sourceIn!, end: take.sourceOut! }, shows: take.asset.shows ?? null, filmedIn: take.asset.filmedIn ?? null } : null,
          media: m.items.filter((i) => !i.base).map((i) => ({ role: i.role, name: i.asset.name, selected: i.selected })),
          look: { name: (held.look ?? inputs.looks[0])?.name ?? null, description: held.look?.description ?? box.spec.wardrobe.description },
          continuity: {
            location: held.location ? { name: held.location.name, words: canonicalWords(held.location) } : null,
            props: held.props.map((p) => ({ name: p.name, words: canonicalWords(p) })),
            lighting: held.lighting ? { name: held.lighting.name, words: canonicalWords(held.lighting) } : null,
          },
          constraints: [directorNotes(project?.notes, doc.notes)],
        });
        const r = await regenerateShotFromLyrics({
          projectId,
          model: readWriterModel(),
          spec: box.spec,
          mode,
          lyricLines,
          template: DEFAULT_MOTION_TEMPLATE,
          templateContext: inputs.templateContext,
          heroDescription: inputs.heroDescription,
          environment: project?.visual_style ?? "",
          style: project?.mood || null,
          section: box.section,
          treatment: doc.text,
          neighbours: neighbourSummaries(boxes, box.id),
          projectState: state as unknown as Record<string, unknown>,
          directorFixed: {
            framing: his.has("framing") ? (box.override?.framing ?? null) : null,
            cameraMotion: his.has("cameraMotion") ? [box.override?.cameraMotion?.type, box.override?.cameraMotion?.description].filter(Boolean).join(" — ") || null : null,
          },
        });
        const next = rewrittenOverride(box.override, {
          direction: r.direction || null,
          frame: r.frame || null,
          cameraMotion: r.cameraMotion.type || r.cameraMotion.description ? { type: r.cameraMotion.type, description: r.cameraMotion.description || null } : null,
          framing: r.framing,
          transitionIn: r.transitionIn.preset ? { preset: r.transitionIn.preset } : null,
          requiredElements: r.requiredElements.length ? r.requiredElements : null,
          // the rewrite writes the shot's timed beats too (an empty list = this scene is one state); beats the
          // director set by hand are his and are kept (rewrittenOverride)
          events: r.events,
        });
        const at = new Date().toISOString();
        await writeBoxes.mutateAsync({ updates: [{ id: box.id, write: applyOverride(box, next, at, "rewrite", fingerprint(doc.text)) }] });
        toast.success("Scene rewritten — the earlier version is under Versions");
      }),
    [run, rewriteBlockedReason, mediaByBox, inputs, doc, project, projectId, lyricLines, boxes, writeBoxes, continuityOf],
  );

  const saveEvents = useCallback(
    (box: StoryboardBox, events: ShotEvent[]) =>
      run(box, "saving…", async () => {
        const next: BoxOverride = { ...(box.override ?? BLANK_OVERRIDE), events };
        await writeBoxes.mutateAsync({ updates: [{ id: box.id, write: applyOverride(box, editedOverride(box.override, next), new Date().toISOString(), "edit") }] });
        toast.success(events.length ? "Timed beats saved" : "Timed beats removed — the shot is one state");
      }),
    [run, writeBoxes],
  );

  const saveReframe = useCallback(
    (box: StoryboardBox, reframe: ShotReframe | null) =>
      run(box, "saving…", async () => {
        // an edit of the footage, not of the scene: the box keeps its lock and its scene versions
        const override = withReframe(box.override, reframe);
        await writeBoxes.mutateAsync({ updates: [{ id: box.id, write: writeOf(box, { override }) }] });
        toast.success(override?.reframe ? "Frame saved" : "Back to the whole picture");
      }),
    [run, writeBoxes],
  );

  const restoreVersion = useCallback(
    (box: StoryboardBox, entry: { direction?: string; purpose?: string; frame?: string; events?: ShotEvent[] }) =>
      run(box, "restoring…", async () => {
        const next: BoxOverride = {
          ...(box.override ?? BLANK_OVERRIDE),
          direction: entry.direction || entry.purpose || null,
          frame: entry.frame ?? null,
          // a version is the scene AND the beats it had (a version from before beats existed leaves them as they are)
          ...(entry.events ? { events: entry.events } : {}),
        };
        await writeBoxes.mutateAsync({ updates: [{ id: box.id, write: applyOverride(box, editedOverride(box.override, next), new Date().toISOString(), "edit") }] });
        toast.success("Earlier version restored");
      }),
    [run, writeBoxes],
  );

  const toggleLock = useCallback(
    (box: StoryboardBox) =>
      run(box, "saving…", async () => {
        await writeBoxes.mutateAsync({ updates: [{ id: box.id, write: writeOf(box, { locked: !box.locked }) }] });
      }),
    [run, writeBoxes],
  );

  // --- split / merge --------------------------------------------------------------------------------------------
  const split = useCallback(
    (box: StoryboardBox, atSeconds: number) =>
      run(box, "splitting…", async () => {
        const plan = planSplit(box, atSeconds, boxes.map((b) => b.key), new Date().toISOString(), clock);
        const res = await writeBoxes.mutateAsync({ updates: [{ id: box.id, write: plan.first }], inserts: [plan.second] });
        // the take plays in both halves (its range follows each window); other footage stays on the first half
        const newId = res.inserted[0];
        const takeRows = assignments.filter((a) => a.shotId === box.id && a.role === "performance");
        if (newId) {
          for (const a of takeRows) {
            await applyOps.mutateAsync(planAssign({ assignments: [], shotId: newId, assetId: a.assetId, role: "performance", select: a.isPrimary }));
          }
        }
        toast.success("Split into two shots");
      }),
    [run, boxes, writeBoxes, assignments, applyOps, clock],
  );

  const splitAtBeats = useCallback(
    (box: StoryboardBox) =>
      run(box, "splitting at the beats…", async () => {
        const plan = planSplitAtBeats(box, boxes.map((b) => b.key), new Date().toISOString(), clock);
        const res = await writeBoxes.mutateAsync({ updates: [{ id: box.id, write: plan.first }], inserts: plan.rest });
        // the take plays in every piece (its range follows each window); other footage stays on the first piece
        const takeRows = assignments.filter((a) => a.shotId === box.id && a.role === "performance" && !media.byId.get(a.assetId)?.derivedFrom);
        for (const newId of res.inserted) {
          for (const a of takeRows) await applyOps.mutateAsync(planAssign({ assignments: [], shotId: newId, assetId: a.assetId, role: "performance", select: a.isPrimary }));
        }
        toast.success(`Split into ${plan.rest.length + 1} shots at ${plan.cuts.map((c) => `${c.toFixed(1)} s`).join(", ")}${plan.kept ? ` — ${plan.kept} beat${plan.kept === 1 ? "" : "s"} too close to a cut stayed as beats` : ""}`);
      }),
    [run, boxes, writeBoxes, assignments, applyOps, clock, media.byId],
  );

  const mergeWithNext = useCallback(
    (box: StoryboardBox) => {
      const i = boxes.findIndex((b) => b.id === box.id);
      const next = i >= 0 ? boxes[i + 1] : undefined;
      if (!next) {
        toast.info("This is the last shot — there is nothing after it to merge with");
        return;
      }
      setConfirm({
        title: `Merge shot ${i + 1} with shot ${i + 2}?`,
        body: `Shot ${i + 1} takes the whole window. Shot ${i + 2}'s footage moves onto it and its scene is kept under Versions.`,
        confirmLabel: "Merge",
        testId: "confirm-merge",
        onConfirm: () =>
          run(box, "merging…", async () => {
            const write = planMerge(box, next, new Date().toISOString(), clock);
            await applyOps.mutateAsync(planMoveAll(assignments, next.id, box.id));
            await removeMergedBox(projectId, next.id, box.id);
            await writeBoxes.mutateAsync({ updates: [{ id: box.id, write }] });
            if (focusId === next.id) setFocusId(box.id);
            void qc.invalidateQueries({ queryKey: storyboardKeys.assignments(projectId) });
            void qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) });
            toast.success("Merged");
          }),
      });
    },
    [boxes, run, applyOps, assignments, projectId, writeBoxes, focusId, qc, clock],
  );

  // --- footage --------------------------------------------------------------------------------------------------
  const assign = useCallback(
    (box: StoryboardBox, asset: MediaAsset, role?: AssignmentRole) =>
      run(box, "adding…", async () => {
        const r = role ?? roleForAsset(asset);
        if (!r) throw new Error("That file cannot be put on a shot");
        // an image put on a performance shot is the place his take can be restaged in: the take keeps showing
        const select = !(box.spec.shotType === "performance" && r === "generated_image");
        await applyOps.mutateAsync(planAssign({ assignments, shotId: box.id, assetId: asset.id, role: r, select }));
      }),
    [run, applyOps, assignments],
  );

  const select = useCallback(
    (item: BoxMediaItem, box: StoryboardBox) =>
      run(box, "switching…", async () => {
        // the base layer has no row until it is chosen: choosing it puts the take on the box
        const ops = item.assignmentId
          ? planSelect(assignments, item.assignmentId)
          : planAssign({ assignments, shotId: box.id, assetId: item.asset.id, role: item.role });
        await applyOps.mutateAsync(ops);
      }),
    [run, applyOps, assignments],
  );

  const showBaseLayer = useCallback(
    (box: StoryboardBox) => run(box, "switching…", async () => void (await applyOps.mutateAsync(planDeselect(assignments, box.id)))),
    [run, applyOps, assignments],
  );

  /**
   * An edit THIS VARIATION owns. The rows it writes are variation-scoped, so nothing here can reach Paris Black
   * Runway or another candidate; and nothing here touches `performance_syncs`, which is the project's and stays
   * the authority for where the recording sits on the song.
   */
  const assignmentOf = useCallback((id: string) => assignments.find((a) => a.id === id) ?? null, [assignments]);
  const syncOf = useCallback((assetId: string) => syncs.find((x) => x.performanceAssetId === assetId) ?? null, [syncs]);

  const editFootage = useCallback(
    (box: StoryboardBox, assetId: string, action: FootageEditAction) =>
      run(box, action.do === "exclude" ? "leaving it out…" : action.do === "trim" ? "trimming…" : action.do === "slip" ? "moving it…" : "putting it back…", async () => {
        const { ops, refused } = planFootageEdit({ assignments, box, assetId, action });
        if (refused) {
          toast.error(refused);
          return;
        }
        if (ops.length) await applyOps.mutateAsync(ops);
      }),
    [run, applyOps, assignments],
  );

  const takeOff = useCallback(
    async (item: BoxMediaItem) => {
      if (!item.assignmentId) return;
      try {
        await applyOps.mutateAsync([{ op: "delete", id: item.assignmentId }]);
        toast.success("Taken off this shot — the file is still in the project");
      } catch (e) {
        toast.error(message(e));
      }
    },
    [applyOps],
  );

  const moveTo = useCallback(
    async (item: BoxMediaItem, toBoxId: string) => {
      if (!item.assignmentId) return;
      try {
        await applyOps.mutateAsync(planMove(assignments, item.assignmentId, toBoxId));
        toast.success(`Moved to shot ${numberById.get(toBoxId) ?? ""}`.trim());
      } catch (e) {
        toast.error(message(e));
      }
    },
    [applyOps, assignments, numberById],
  );

  // --- generation -----------------------------------------------------------------------------------------------
  /** The image a clip (or a restaging) of this shot is made from, when the shot has one. */
  const selectedStill = useCallback(
    (box: StoryboardBox): MediaAsset | null => {
      const pick = imageForClip((mediaByBox.get(box.id) ?? EMPTY_MEDIA).items);
      return pick && pick.asset.bucket === "project-references" ? pick.asset : null;
    },
    [mediaByBox],
  );
  /** The outfit a picture's own job recorded it wearing; null when it has no such record (unknown, or none). */
  const stillOutfitOf = useCallback(
    (asset: MediaAsset): OutfitRecord | null => {
      const job = jobs.jobs.find((j) => j.result_asset_id === asset.id);
      return job ? outfitRecordOf(settingsOf(job) as Record<string, unknown> | null) : null;
    },
    [jobs.jobs],
  );
  const selectedStillPath = useCallback((box: StoryboardBox): string | null => selectedStill(box)?.path ?? null, [selectedStill]);
  /**
   * The place a performance shot is restaged into. A shot set in one of the project's locations uses THAT location's
   * approved picture — the same picture for every shot set there — before any image of its own.
   */
  const placeStill = useCallback(
    (box: StoryboardBox): { asset: MediaAsset; of: { key: string; name: string } | null } | null => {
      const source = continuitySource(continuityOf(box), { forPlate: true });
      const canonical = source.placeAssetId ? media.byId.get(source.placeAssetId) : null;
      if (canonical && canonical.bucket === "project-references") return { asset: canonical, of: source.placeOf };
      const own = selectedStill(box);
      return own ? { asset: own, of: null } : null;
    },
    [continuityOf, media.byId, selectedStill],
  );

  const referencesOf = useCallback(
    (box: StoryboardBox) => {
      const needs = linkPictureNeeds(linksOf(box)).map((n) => {
        const other = n.link.other ? boxes.find((b) => b.key === n.link.otherKey) : null;
        const still = other ? selectedStill(other) : null;
        return { ...n, still: still ? { assetId: still.id } : null };
      });
      const onFile = new Map(wardrobe.map((w) => [w.id, w]));
      // while the wardrobe is still loading a garment is not reported missing
      const loaded = wardrobeQuery.data !== undefined;
      // the exact pieces: the outfit the shot wears (its scene's, or its own exception), or the shot's own garments
      const pieces = effectiveGarments(box.spec, outfitOf(box)).ids;
      const plan = planStillReferences({
        isPerformance: box.spec.shotType === "performance",
        continuity: continuityOf(box),
        linkNeeds: needs,
        garments: pieces.map((id) => ({ id, onFile: onFile.has(id) ? { id, label: onFile.get(id)!.label } : loaded ? null : { id, label: id } })),
        extra: castReferencesOf(box),
        cap: referenceSupport.max,
        baseCap: baseCapOf(referenceSupport),
      });
      const baseCap = baseCapOf(referenceSupport);
      const tier = referenceSupport.accepted && plan.sent.length > baseCap ? stillTierFor(referenceSupport, plan.sent.length) : null;
      // the screens whose picture itself goes with the request: the still's prompt leaves those shots' words out
      const pictured = screensPictured(needs, plan.sent, referenceSupport.accepted);
      return { sent: plan.sent, notSent: plan.notSent, legend: plan.legend, delivered: referenceSupport.accepted, problems: plan.problems, cap: plan.cap, baseCap, model: tier?.model ?? null, pictured };
    },
    [linksOf, boxes, selectedStill, wardrobe, wardrobeQuery.data, continuityOf, referenceSupport, castReferencesOf, outfitOf],
  );
  const linkLinesOf = useCallback((box: StoryboardBox) => linkPromptLines(linksOf(box)), [linksOf]);
  /** The link sentences of the IMAGE's prompt: a screen whose picture goes with the request is not also described in words. */
  // made from the SAME references the request is sent with, so the words and the pictures cannot disagree
  const stillLinkLinesOf = useCallback(
    (box: StoryboardBox, references: { pictured: ReadonlySet<string> }) => linkPromptLines(linksOf(box), { pictured: references.pictured }),
    [linksOf],
  );
  const stillRequestOf = useCallback(
    (box: StoryboardBox) => {
      try {
        const references = referencesOf(box);
        return previewStillRequest(box, lyricLines, { aspect, continuity: continuityOf(box), cast: castOf(box), linkLines: stillLinkLinesOf(box, references), references, outfit: outfitOf(box) });
      } catch {
        return null;
      }
    },
    [lyricLines, aspect, continuityOf, castOf, stillLinkLinesOf, referencesOf, outfitOf],
  );
  /** What the confirmation says about the shot's route, links and pictures — and whether it may go at all. */
  const generationNotes = useCallback(
    (box: StoryboardBox): { text: string; blocked: string | null; conflicts: string } => {
      const r = referencesOf(box);
      const o = outfitFlagsOf(box);
      // a shot that needs a screen picture, an exact garment or an identity is not drawn from words when the pictures cannot go;
      // an outfit whose piece the wardrobe no longer has, or a key this video has no outfit for, stops it the same way
      const blocking = r.problems.find((p) => p.level === "blocking") ?? o.find((f) => f.level === "blocking") ?? undeliveredProblem(r.sent, r.delivered);
      const pictures = r.sent.length || r.notSent.length ? ` ${referenceSummary({ sent: r.delivered ? r.sent : [], notSent: r.delivered ? r.notSent : [...r.notSent, ...r.sent.map((ref) => ({ ref, why: "the image generator does not take reference pictures yet" }))] })}` : "";
      const worn = outfitOf(box);
      const wears = worn.outfit ? ` He wears “${worn.outfit.name}” v${worn.outfit.outfit.version} (${worn.source === "scene" ? `the scene “${worn.scene?.name}”` : "set on this shot"}).` : "";
      // a name this shot's own words refuse, asked for by a place, a person or the outfit it is drawn with: said here,
      // before the spend, for the director to decide (promptAudit.ts)
      const conflicts = boxPromptConflicts(box, { continuity: continuityOf(box), cast: castOf(box), outfit: worn }).map(conflictNote).map((t) => ` NOTE: ${t}`).join("");
      const warnings = [...r.problems.filter((p) => p.level === "warning").map((p) => p.text), ...o.filter((f) => f.level === "warning").map((f) => f.text)].map((t) => ` NOTE: ${t}`).join("");
      // `conflicts` is also given apart: a clip that draws the shot's image first pays for the same prompt, and its
      // confirmation says so too
      return { text: ` ${routeLine(routeOf(box))}${wears}${pictures}${warnings}${conflicts}`, blocked: blocking ? `${blocking.text} ${blocking.fix}` : null, conflicts };
    },
    [referencesOf, routeOf, outfitFlagsOf, outfitOf, continuityOf, castOf],
  );

  const estimatesOf = useCallback(
    (box: StoryboardBox): BoxEstimates => {
      try {
        const continuity = continuityOf(box);
        const cast = castOf(box);
        const isPerformance = box.spec.shotType === "performance";
        const still = isPerformance ? (placeStill(box)?.asset.path ?? null) : selectedStillPath(box);
        // a still that goes with pictures is priced by the model that takes them (the generator's own numbers): past
        // the usual model's limit it is another model at another rate
        const refs = referencesOf(box);
        const pictures = refs.delivered ? refs.sent.length : 0;
        const shot = boxShot(box, lyricLines, { aspect, continuity, cast });
        const image = imageEstimateUsd(shot, { pictures, support: referenceSupport });
        // what the clip estimate (which prices a still it draws at the plain rate) must add when it draws this one
        const imageOver = image - imageEstimateUsd(shot);
        // a performance shot with a take in sync: the clip is the take, restaged in this shot's scene
        if (box.spec.shotType === "performance") {
          const src = restageSource((mediaByBox.get(box.id) ?? EMPTY_MEDIA).items, syncs);
          if (src.ok) {
            const seconds = restageSeconds(src.source.takeOut - src.source.takeIn);
            const restage = { seconds: seconds ?? 0, takeName: src.source.take.name, takeIn: src.source.takeIn, takeOut: src.source.takeOut };
            if (!seconds) return { image, clip: 0, clipDrawsImage: !still, restage, clipBlocked: `A shot of ${(box.end - box.start).toFixed(1)} s is too long to restage in one piece — split it first` };
            return { image, clip: restageEstimateUsd(seconds) + (still ? 0 : image), clipDrawsImage: !still, restage };
          }
        }
        return { image, clip: clipEstimateUsd(boxShot(box, lyricLines, { stillPath: still, aspect, continuity, cast })) + (still ? 0 : imageOver), clipDrawsImage: !still };
      } catch {
        return null;
      }
    },
    [selectedStillPath, placeStill, continuityOf, lyricLines, aspect, mediaByBox, syncs, referencesOf, referenceSupport],
  );

  // where the image model has no picture of the project's shape, say what is asked for instead, before the spend
  const asked = stillRequestAspect(aspect);
  const shapeNote = asked.exact ? "" : ` The image model has no ${aspect}: the picture is drawn at ${asked.aspect} and shown whole inside the ${aspect} frame, not cropped.`;

  const afterGeneration = useCallback(() => {
    void qc.invalidateQueries({ queryKey: storyboardKeys.assignments(projectId) });
    void qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) });
    void qc.invalidateQueries({ queryKey: providerJobsKeys.forProject(projectId) });
  }, [qc, projectId]);

  const generateImage = useCallback(
    (box: StoryboardBox) => {
      const est = estimatesOf(box);
      if (!est) {
        toast.info("This shot has no scene to draw yet — write or regenerate its scene first");
        return;
      }
      const notes = generationNotes(box);
      if (notes.blocked) {
        toast.info(notes.blocked);
        return;
      }
      const imagePlan = imageTemporalPlan(box, clock);
      const continuity = continuityOf(box);
      const references = referencesOf(box);
      const linkLines = stillLinkLinesOf(box, references);
      const source = continuitySource(continuity, { forPlate: !!est.restage });
      const held = source.lines.length
        ? ` It is drawn from the project's own description of ${[continuity.location?.name, ...continuity.props.map((p) => p.name), continuity.lighting?.name].filter(Boolean).join(", ")} — the same words every shot that points there is drawn from.${source.notes.length ? ` ${source.notes.join(" ")}` : ""}`
        : "";
      const old = staleNote(box);
      const opening = imagePlan.mode === "opening_state" ? ` This shot changes ${imagePlan.beats === 1 ? "once" : `${imagePlan.beats} times`} while it plays: the image is the frame it OPENS on, before its beats.` : "";
      setConfirm({
        title: `Generate an image for shot ${numberById.get(box.id) ?? ""}?`,
        body: est.restage
          ? `About ${usd(est.image)} at list price${stillCostNote(referenceSupport, references.delivered ? references.sent.length : 0)}. This is a performance shot: the image is the PLACE from this shot's scene, drawn empty — your take keeps showing, and "Restage" puts your real performance in this place.${held}${opening}${shapeNote}${old}${notes.text}`
          : `About ${usd(est.image)} at list price${stillCostNote(referenceSupport, references.delivered ? references.sent.length : 0)}. The image is drawn from this shot's scene and put on this shot only.${held}${opening}${shapeNote}${old}${notes.text}`,
        confirmLabel: `Generate image · ${usd(est.image)}`,
        testId: "confirm-generate-image",
        onConfirm: () =>
          run(box, "drawing the image…", async () => {
            const r = await generateBoxImage({ projectId, box, lyricLines, aspect, select: !est.restage, continuity, cast: castOf(box), linkLines, references, outfit: outfitOf(box) });
            afterGeneration();
            toast.success(r.rejected > 0 ? `Image ready (${r.rejected} of ${r.candidates} came back as stacked panels and was left out)` : "Image ready");
          }).finally(afterGeneration),
      });
    },
    [estimatesOf, numberById, run, projectId, lyricLines, afterGeneration, aspect, shapeNote, clock, continuityOf, staleNote, generationNotes, stillLinkLinesOf, referencesOf, referenceSupport],
  );

  const clipPlanOf = useCallback(
    (box: StoryboardBox): TemporalPlan => {
      const isRestage = box.spec.shotType === "performance" && restageSource((mediaByBox.get(box.id) ?? EMPTY_MEDIA).items, syncs).ok;
      return isRestage ? restageTemporalPlan(box, clock) : clipTemporalPlan(box, clock);
    },
    [clock, mediaByBox, syncs],
  );

  const generateClip = useCallback(
    (box: StoryboardBox) => {
      const est = estimatesOf(box);
      if (!est) {
        toast.info("This shot has no scene to generate from yet — write or regenerate its scene first");
        return;
      }
      if (est.clipBlocked) {
        toast.info(est.clipBlocked);
        return;
      }
      // a method the director or the writer chose that the storyboard cannot make is reported, never swapped
      const route = routeOf(box);
      if (!route.inferred && route.verdict !== "storyboard") {
        toast.info(routeLine(route));
        return;
      }
      const notes = generationNotes(box);
      if (notes.blocked && !(est.restage && placeStill(box))) {
        toast.info(notes.blocked);
        return;
      }
      const continuity = continuityOf(box);
      const linkLines = linkLinesOf(box);
      const references = referencesOf(box);
      const stillLinkLines = stillLinkLinesOf(box, references);
      // a performance shot set in one of the project's locations is restaged into that location's approved picture
      const place = est.restage ? placeStill(box) : null;
      const stillAsset = est.restage ? (place?.asset ?? null) : selectedStill(box);
      const still = stillAsset?.path ?? null;
      const picture = (caption: string) =>
        stillAsset ? { url: urlFor(stillAsset), caption: place?.of ? `The approved picture of ${place.of.name} — the place of every shot set there` : `${caption} — ${stillAsset.name}` } : undefined;
      if (est.restage) {
        const r = est.restage;
        const src = restageSource((mediaByBox.get(box.id) ?? EMPTY_MEDIA).items, syncs);
        if (!src.ok) {
          toast.info(src.why);
          return;
        }
        const restagePlan = restageTemporalPlan(box, clock);
        const timed =
          restagePlan.mode === "timed_script"
            ? ` This shot changes while it plays — ${beatLines(resolveEvents(box.spec.events, { start: box.start, end: box.end }, clock)).join(" · ")}. The model is given these beats as a script with times. ${restagePlan.timing}`
            : "";
        setConfirm({
          title: `Restage your take for shot ${numberById.get(box.id) ?? ""}?`,
          body:
            `About ${usd(est.clip)} by the provider's own pricing rule. Your real performance from ${r.takeName} (${mmss(r.takeIn)}–${mmss(r.takeOut)} of the take) is re-shot inside this shot's scene: ` +
            `${r.seconds} s of the take go to the video model with ${place?.of ? `the approved picture of ${place.of.name} as the place — the same picture every shot set there is restaged into` : "this shot's image as the place"}` +
            (est.clipDrawsImage ? " (the shot has no image yet, so one is drawn first)" : "") +
            ". He keeps his face and what he wears in the take. The result stays on the song clock and lands on this shot only; it takes several minutes." +
            timed +
            (est.clipDrawsImage ? shapeNote : "") +
            staleNote(box) +
            (wardrobeGapOf(box) ? ` NOTE: ${wardrobeGapOf(box)}` : "") +
            (est.clipDrawsImage ? `${stillCostNote(referenceSupport, references.delivered ? references.sent.length : 0)}${notes.conflicts}` : ""),
          confirmLabel: `Restage take · ${usd(est.clip)}`,
          testId: "confirm-generate-clip",
          picture: picture("The place he is put in"),
          onConfirm: () =>
            run(box, "restaging the take…", async () => {
              let stillPath = still;
              if (!stillPath) {
                setBusyFor(box.id, "drawing the place first…");
                const img = await generateBoxImage({ projectId, box, lyricLines, aspect, select: false, continuity, cast: castOf(box), linkLines: stillLinkLines, references, outfit: outfitOf(box) });
                afterGeneration();
                stillPath = img.picked;
              }
              await restageBox({ projectId, box, lyricLines, source: src.source, stillPath, maxSeconds: r.seconds, aspect, temporal: restagePlan, continuity, onStage: (t) => setBusyFor(box.id, t) });
              afterGeneration();
              toast.success("The take is being restaged — it will appear on this shot when it is done");
            }).finally(afterGeneration),
        });
        return;
      }
      const submitClip = (temporal: TemporalPlan) =>
        run(box, still ? "sending the clip to render…" : "drawing the image first…", async () => {
          // The image is its own job with its own record (not a step hidden inside the clip's submit): if this page
          // closes while it is drawn, the picture is still filed on the shot by the server.
          let stillPath = still;
          // the clip wears what its picture wears: an existing picture's own record (null when unknown), a fresh one's as drawn
          let stillOutfit = stillAsset ? stillOutfitOf(stillAsset) : null;
          if (!stillPath) {
            const img = await generateBoxImage({ projectId, box, lyricLines, aspect, select: true, continuity, cast: castOf(box), linkLines: stillLinkLines, references, outfit: outfitOf(box) });
            afterGeneration();
            stillPath = img.picked;
            stillOutfit = img.outfit;
            setBusyFor(box.id, "sending the clip to render…");
          }
          await generateBoxClip({ projectId, box, lyricLines, stillPath, aspect, temporal, continuity, cast: castOf(box), linkLines, outfit: outfitOf(box), stillOutfit });
          afterGeneration();
          toast.success(temporal.mode === "ordered" ? "Clip is rendering with the beats in order — its timing is the model's own" : "Clip is rendering — it will appear on this shot when it is done");
        }).finally(afterGeneration);
      const clipPlan = clipTemporalPlan(box, clock);
      if (clipPlan.mode === "refused" && clipPlan.alternatives.length === 0) {
        // nothing can be asked of any model until the beat says what changes
        toast.info(clipPlan.reason);
        return;
      }
      if (clipPlan.mode === "refused") {
        // a shot that changes is never handed to a model that draws one state as if it were one state
        setConfirm({
          title: `Shot ${numberById.get(box.id) ?? ""} changes while it plays`,
          body:
            `${clipPlan.reason} So a clip of the whole shot is not generated. What can be done instead: ` +
            clipPlan.alternatives.map((a) => ALTERNATIVE_LABEL[a]).join(". ") +
            `. (An effect is set on the beat itself, under Timed beats.) "In order" costs about ${usd(est.clip)} at list price and makes no promise about when each beat happens.` +
            (est.clipDrawsImage ? `${stillCostNote(referenceSupport, references.delivered ? references.sent.length : 0)}${notes.conflicts}` : ""),
          confirmLabel: "Split at the beats",
          testId: "confirm-split-beats",
          onConfirm: () => splitAtBeats(box),
          secondary: { label: `Generate in order · ${usd(est.clip)}`, testId: "confirm-generate-ordered", onConfirm: () => submitClip(clipTemporalPlan(box, clock, { allowOrdered: true })) },
        });
        return;
      }
      setConfirm({
        title: `Generate a clip for shot ${numberById.get(box.id) ?? ""}?`,
        body:
          `About ${usd(est.clip)} at list price` +
          (est.clipDrawsImage ? " — this shot has no image yet, so one is drawn first and the clip is made from it." : " — made from this shot's image.") +
          " The clip takes a few minutes and lands on this shot only." +
          (clipPlan.mode === "single" && clipPlan.effects > 0 ? ` Its ${clipPlan.effects === 1 ? "effect is" : `${clipPlan.effects} effects are`} made by the edit when the shot plays, not drawn into the clip.` : "") +
          (est.clipDrawsImage ? shapeNote : "") +
          staleNote(box) +
          (est.clipDrawsImage ? `${stillCostNote(referenceSupport, references.delivered ? references.sent.length : 0)}${notes.conflicts}` : ""),
        confirmLabel: `Generate clip · ${usd(est.clip)}`,
        testId: "confirm-generate-clip",
        picture: picture("The clip is made from this image"),
        onConfirm: () => submitClip(clipPlan),
      });
    },
    [estimatesOf, selectedStill, placeStill, continuityOf, urlFor, numberById, run, projectId, lyricLines, afterGeneration, aspect, shapeNote, mediaByBox, syncs, setBusyFor, clock, splitAtBeats, staleNote, wardrobeGapOf, routeOf, generationNotes, linkLinesOf, stillLinkLinesOf, referencesOf, stillOutfitOf],
  );

  // --- is what the shot shows still what it wears? (the outfit may have changed since the picture was made) ---------
  const outfitOutdatedOf = useCallback(
    (box: StoryboardBox) => {
      // what the box actually shows — a clip as much as a picture — judged by its own record and the picture it came from
      const resolved = outfitOf(box);
      const showing = (mediaByBox.get(box.id) ?? EMPTY_MEDIA).showing;
      return displayedOutfitOutdated({ showing: showing?.asset ?? null, resolved, pieces: effectiveGarments(box.spec, resolved).ids, jobs: jobs.jobs, assets: media.list });
    },
    [mediaByBox, jobs.jobs, outfitOf, media.list],
  );

  // --- what a clip was asked for, and whether it did it --------------------------------------------------------------
  const requestOf = useCallback(
    (asset: MediaAsset): ClipRequest | null => {
      const job = jobs.jobs.find((j) => j.result_asset_id === asset.id);
      const settings = job ? settingsOf(job) : null;
      if (!job || !settings) return null;
      const payload = (job.request_payload_json ?? {}) as { promptText?: unknown };
      const t = settings.temporal ?? null;
      return {
        mode: t?.mode ?? "single",
        asked: (t?.asked ?? []).map((b) => ({ id: b.id, offset: b.offset, kinds: b.kinds ?? [], says: b.says ?? "" })),
        prompt: typeof payload.promptText === "string" ? payload.promptText : "",
        route: settings.route ?? null,
        submittedAt: job.created_at,
      };
    },
    [jobs.jobs],
  );
  const [measuring, setMeasuring] = useState<Record<string, boolean>>({});
  const measureClip = useCallback(
    async (asset: MediaAsset) => {
      const url = urlFor(asset);
      const request = requestOf(asset);
      if (!url || !request || !asset.isVideo) return;
      setMeasuring((m) => ({ ...m, [asset.id]: true }));
      try {
        const check = await measureClipFile(asset, url, request.asked);
        await saveBeatCheck(asset.id, check);
        await qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) });
      } catch (e) {
        toast.error(`The clip could not be measured: ${message(e)}`);
      } finally {
        setMeasuring((m) => {
          const { [asset.id]: _gone, ...rest } = m;
          return rest;
        });
      }
    },
    [urlFor, requestOf, qc, projectId],
  );

  // --- a restaged clip against the take it was made from ----------------------------------------------------------------
  const takeOf = useCallback(
    (asset: MediaAsset): { take: MediaAsset; window: [number, number] } | null => {
      const job = jobs.jobs.find((j) => j.result_asset_id === asset.id);
      const from = sourceOfDerived(asset, job ? settingsOf(job) : null);
      const take = from ? media.byId.get(from.assetId) : null;
      return from && take && take.isVideo ? { take, window: from.window } : null;
    },
    [jobs.jobs, media.byId],
  );
  const [checking, setChecking] = useState<Record<string, string>>({});
  const checkAgainstTake = useCallback(
    async (asset: MediaAsset) => {
      const from = takeOf(asset);
      const clipUrl = urlFor(asset);
      const takeUrl = from ? urlFor(from.take) : undefined;
      if (!from || !asset.isVideo) return;
      if (!clipUrl || !takeUrl) {
        toast.info("The files are still being opened — try again in a moment");
        return;
      }
      const stage = (t: string) => setChecking((m) => ({ ...m, [asset.id]: t }));
      stage("loading the face reader…");
      try {
        const check = await measureAgainstTake({ clip: playbackRef(asset), clipUrl, take: playbackRef(from.take), takeUrl, window: from.window, onStage: stage });
        await saveTakeCheck(asset.id, check);
        await qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) });
      } catch (e) {
        toast.error(`The clip could not be held against its take: ${message(e)}`);
      } finally {
        setChecking((m) => {
          const { [asset.id]: _gone, ...rest } = m;
          return rest;
        });
      }
    },
    [takeOf, urlFor, qc, projectId],
  );

  // --- what a take IS, before anything is generated against it -------------------------------------------------------------
  const [analyzing, setAnalyzing] = useState<Record<string, string>>({});
  const analyzeFootage = useCallback(
    async (asset: MediaAsset) => {
      const url = urlFor(asset);
      if (!asset.isVideo) return;
      if (!url) {
        toast.info("The file is still being opened — try again in a moment");
        return;
      }
      const stage = (t: string) => setAnalyzing((m) => ({ ...m, [asset.id]: t }));
      stage("opening the take…");
      try {
        const next = await analyzeTake({
          asset: { id: asset.id, ...playbackRef(asset) },
          url,
          onStage: stage,
        });
        await saveFootageAnalysis(asset.id, next);
        await qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) });
      } catch (e) {
        toast.error(`The take could not be read: ${message(e)}`);
      } finally {
        setAnalyzing((m) => {
          const { [asset.id]: _gone, ...rest } = m;
          return rest;
        });
      }
    },
    [urlFor, qc, projectId],
  );

  const footageAnalysisOf = useCallback((asset: MediaAsset) => {
    const kept = asset.footageAnalyses ?? [];
    if (!kept.length) return null;
    const ref = playbackRef(asset);
    // the whole file, until a shot's own stretch is plumbed through — a narrower reading still shows, marked stale
    const first = kept[0];
    return pickAnalysis(kept, {
      fingerprint: {
        bucket: ref.bucket,
        path: ref.path,
        bytes: first.fingerprint.bytes,
        seconds: first.fingerprint.seconds,
        width: first.fingerprint.width,
        height: first.fingerprint.height,
      },
      range: first.analysis.range,
    });
  }, []);

  // --- whether a clip does what it was asked to ---------------------------------------------------------------------------
  // what each generated clip was asked for (off the job that made it), and what the last second opinion found on it
  const asks = useMemo(() => asksByAsset(jobs.jobs), [jobs.jobs]);
  const reviewed = useMemo(() => reviewedByAsset(readStoredReview(project?.treatment_json), assignments, media.byId, asks), [project?.treatment_json, assignments, media.byId, asks]);
  const acceptanceOf = useCallback(
    (asset: MediaAsset): Acceptance | null => {
      if (!asset.isVideo) return null;
      const ask = asks.get(asset.id);
      return ask ? acceptanceFor({ ask, beatCheck: asset.beatCheck ?? null, takeCheck: asset.takeCheck ?? null, record: asset.acceptance ?? null, reviewed: reviewed.get(asset.id) ?? null }) : null;
    },
    [asks, reviewed],
  );
  const judge = useCallback(
    async (asset: MediaAsset, requirement: Requirement, finding: "meets" | "fails" | null, note: string) => {
      try {
        await saveJudgement(asset.id, requirement, finding, note);
        await qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) });
      } catch (e) {
        toast.error(`The judgement could not be kept: ${message(e)}`);
      }
    },
    [qc, projectId],
  );

  // --- continuity entities ----------------------------------------------------------------------------------------
  const entityRun = useCallback(async (entityId: string, text: string, work: () => Promise<void>) => {
    setEntityBusy((b) => ({ ...b, [entityId]: text }));
    try {
      await work();
    } catch (e) {
      toast.error(message(e));
    } finally {
      setEntityBusy((b) => {
        const { [entityId]: _gone, ...rest } = b;
        return rest;
      });
    }
  }, []);

  const createOutfit = useCallback(
    async (name: string, garmentFeatureIds: string[], description?: string) => {
      try {
        const e = await entityMutations.create.mutateAsync({ kind: "outfit", name, description, outfit: { garmentFeatureIds }, takenKeys: entities.map((x) => x.key) });
        return isOutfit(e) ? e : null;
      } catch (e) {
        toast.error(message(e));
        return null;
      }
    },
    [entityMutations.create, entities],
  );

  const createEntity = useCallback(
    async (kind: EntityKind, name: string, cast?: CastFacts) => {
      try {
        return await entityMutations.create.mutateAsync({ kind, name, cast, takenKeys: entities.map((e) => e.key) });
      } catch (e) {
        toast.error(message(e));
        return null;
      }
    },
    [entityMutations.create, entities],
  );


  const saveCast = useCallback(
    (box: StoryboardBox, cast: CastOverride) =>
      run(box, "saving…", async () => {
        const next: BoxOverride = { ...(box.override ?? BLANK_OVERRIDE), cast: { ...(box.override?.cast ?? {}), ...cast } };
        await writeBoxes.mutateAsync({ updates: [{ id: box.id, write: applyOverride(box, editedOverride(box.override, next), new Date().toISOString(), "edit") }] });
      }),
    [run, writeBoxes],
  );

  const saveEntity = useCallback(
    (entity: ContinuityEntity, patch: EntityPatch) =>
      entityRun(entity.id, "saving…", async () => {
        await entityMutations.update.mutateAsync({ id: entity.id, patch });
      }),
    [entityRun, entityMutations.update],
  );

  const generateEntityPicture = useCallback(
    (entity: ContinuityEntity) => {
      const refusal = entityPictureRefusal(entity);
      if (refusal) {
        toast.info(refusal);
        return;
      }
      let estimate = 0;
      try {
        estimate = imageEstimateUsd(entityShot(entity, aspect));
      } catch (e) {
        toast.info(message(e));
        return;
      }
      const used = entityUsage.get(entity.key)?.length ?? 0;
      setConfirm({
        title: `Draw reference pictures of ${entity.name}?`,
        body:
          `About ${usd(estimate)} at list price. ${entity.kind === "location" ? "The place is drawn empty, from its description here" : entity.kind === "character" ? "The person is drawn alone, from the description here" : "The object is drawn alone, from its description here"}, and the pictures are kept with ${entity.name}. ` +
          `Nothing is approved for you: choose the one that is right.` +
          (entity.kind === "location"
            ? ` The approved picture is the place every performance shot set in ${entity.name} is restaged into${used ? ` (${used} shot${used === 1 ? "" : "s"} now)` : ""}.`
            : entity.kind === "character"
              ? ` The approved picture is sent with every shot ${entity.name} is cast in${used ? ` (${used} shot${used === 1 ? "" : "s"} now)` : ""}, so they look the same in each.`
              : " The image model reads a prop's description, not its picture: the picture is the reference for your eye."),
        confirmLabel: `Draw pictures · ${usd(estimate)}`,
        testId: "confirm-entity-picture",
        onConfirm: () =>
          entityRun(entity.id, "drawing…", async () => {
            const r = await generateEntityReference({ projectId, entity, aspect });
            afterGeneration();
            if (r.assetIds.length === 0) throw new Error("No picture came back whole.");
            await entityMutations.update.mutateAsync({ id: entity.id, patch: { referenceAssetIds: [...new Set([...entity.referenceAssetIds, ...r.assetIds])] } });
            toast.success(`${r.assetIds.length} picture${r.assetIds.length === 1 ? "" : "s"} of ${entity.name} ready — approve the one that is right`);
          }),
      });
    },
    [aspect, entityUsage, entityRun, projectId, afterGeneration, entityMutations.update],
  );

  const useShotImageFor = useCallback(
    (box: StoryboardBox, entity: ContinuityEntity) =>
      entityRun(entity.id, "saving…", async () => {
        const image = selectedStill(box);
        if (!image) throw new Error("This shot has no image of its own to use.");
        await entityMutations.update.mutateAsync({ id: entity.id, patch: withReference(entity, image.id, true) });
        toast.success(`This shot's image is now the approved picture of ${entity.name}`);
      }),
    [entityRun, selectedStill, entityMutations.update],
  );

  const saveContinuity = useCallback(
    (box: StoryboardBox, refs: ContinuityOverride) =>
      run(box, "saving…", async () => {
        const next: BoxOverride = { ...(box.override ?? BLANK_OVERRIDE), continuity: { ...(box.override?.continuity ?? {}), ...refs } };
        await writeBoxes.mutateAsync({ updates: [{ id: box.id, write: applyOverride(box, editedOverride(box.override, next), new Date().toISOString(), "edit") }] });
      }),
    [run, writeBoxes],
  );

  // --- step 5: the scene's outfit on his real take, for the shot's window only (dress.ts) -----------------------------
  const wardrobePieces = useMemo(() => new Map((wardrobeQuery.data ?? []).map((w) => [w.id, dressPieceOf(w)])), [wardrobeQuery.data]);
  const outfitNow = useCallback((box: StoryboardBox) => {
    const o = outfitOf(box).outfit;
    return o ? { id: o.id, key: o.key, name: o.name, version: o.outfit.version } : null;
  }, [outfitOf]);
  const dressOf = useCallback(
    (box: StoryboardBox): DressState => {
      const items = (mediaByBox.get(box.id) ?? EMPTY_MEDIA).items;
      // the outfit resolved as the shot wears it: its scene's, or the shot's own exception (resolveOutfit)
      const now = outfitNow(box);
      const inFlight = !!findLiveDressJob(jobs.jobs, { shotId: box.id, shotKey: box.key });
      // the plan first — what a dress would send NOW — so each dressed take is held against it, not only the outfit's version
      const hasTake = items.some((i) => i.role === "performance" && i.kind === "video" && !i.asset.derivedFrom && i.sourceIn != null);
      const ids = effectiveGarments(box.spec, outfitOf(box)).ids;
      const needed = box.spec.shotType === "performance" && hasTake && !!now && ids.length > 0;
      const src = restageSource(items, syncs);
      const pieces = wardrobeQuery.data === undefined ? null : ids.map((id) => wardrobePieces.get(id)).filter((p): p is NonNullable<typeof p> => !!p);
      const planned = src.ok && pieces ? planDress({ shotIn: src.source.takeIn, shotOut: src.source.takeOut, takeSeconds: src.source.take.durationSeconds, pieces }) : null;
      const plan = planned?.ok ? planned.plan : null;
      const dressed = items
        .filter((i) => i.role === "performance" && i.asset.derivedFrom?.method === "dressed")
        .map((i) => {
          const parentId = i.asset.derivedFrom!.assetId;
          return {
            asset: i.asset,
            staleness: dressedTakeState({
              record: i.asset.derivedFrom!.dress,
              box,
              outfit: now,
              // held against the parent as THIS shot plays it: its sync, shifted by any hand slip (restageSource does the same)
              parentSync: (() => {
                const s = syncs.find((x) => x.performanceAssetId === parentId) ?? null;
                return s ? slippedSync(s, items.find((x) => x.asset.id === parentId)?.edit?.slip ?? 0) : null;
              })(),
              parentSeconds: media.byId.get(parentId)?.durationSeconds ?? null,
              now: { sourceAssetId: src.ok ? src.source.take.id : null, ...(plan ? { references: plan.references, prompt: plan.prompt } : {}) },
            }),
          };
        });
      const no = (why: string): DressState => ({ needed, plan: null, why, dressed, inFlight });
      if (box.spec.shotType !== "performance") return no("only a performance shot is dressed: it is his real take");
      if (!now) return no("this shot's scene wears no outfit");
      if (ids.length === 0) return no(`“${now.name}” has no pieces to put on him`);
      if (!src.ok) return no(src.why);
      if (!pieces) return no("the wardrobe is still loading");
      if (!planned || !planned.ok) return no(planned ? planned.why : "this shot cannot be planned");
      const missing = ids.filter((id) => !wardrobePieces.has(id)).map((id) => ({ pieceId: id, label: id, why: "it is no longer in the wardrobe" }));
      return { needed, plan: { ...planned.plan, notSent: [...planned.plan.notSent, ...missing] }, why: null, dressed, inFlight };
    },
    [mediaByBox, outfitNow, syncs, media.byId, outfitOf, wardrobeQuery.data, wardrobePieces, jobs.jobs],
  );
  const dressShot = useCallback(
    (box: StoryboardBox) => {
      const state = dressOf(box);
      const plan = state.plan;
      if (state.inFlight) {
        toast.info("this shot is already being dressed — the result lands on it as an alternate when it is done. A second swap is not sent.");
        return;
      }
      if (!plan) {
        toast.info(state.why ?? "this shot cannot be dressed");
        return;
      }
      const src = restageSource((mediaByBox.get(box.id) ?? EMPTY_MEDIA).items, syncs);
      const outfit = outfitNow(box);
      if (!src.ok || !outfit) return;
      const resolved = outfitOf(box);
      const w = plan.window;
      const input = {
        projectId,
        variationId: box.variationId ?? null,
        shot: { id: box.id, key: box.key },
        take: src.source.take,
        sync: src.source.sync,
        plan,
        outfit,
        sceneId: resolved.scene?.id ?? null,
        maxBilledSeconds: plan.cost.billedSeconds,
        madeFrom: madeFromBox(box),
      };
      const pictures = [...new Set(plan.references.map((r) => r.label))].join(", ");
      const stale = state.dressed.filter((d) => d.staleness.state === "stale");
      setConfirm({
        title: `Dress shot ${numberById.get(box.id) ?? ""} in “${outfit.name}”?`,
        body:
          `${plan.cost.text} at list price — the swap bills every started second of the source, at least ${DRESS_MIN_SOURCE_SECONDS} s. ` +
          `Only ${w.seconds.toFixed(2)} s of ${src.source.take.name} go: the shot (${mmss(w.shotIn)}–${mmss(w.shotOut)} of the take) with ${w.head.toFixed(2)} s before it and ${w.tail.toFixed(2)} s after, so the swap's soft last half-second falls outside the shot. ` +
          `Pictures, in order: ${plan.references.length} of ${pictures}.` +
          (plan.notSent.length ? ` Not sent: ${plan.notSent.map((n) => `${n.label} (${n.why})`).join("; ")}.` : "") +
          (w.notes.length ? ` NOTE: ${w.notes.join("; ")}.` : "") +
          " The result is put back to the cut's exact length and lands on this shot as an alternate — what the shot shows does not change until you select it. It takes several minutes and finishes even if you close this page. While it runs, this shot cannot be dressed again." +
          (stale.length ? ` This shot already has ${stale.length} stale dressed take${stale.length === 1 ? "" : "s"} (${stale[0].staleness.reasons[0]?.text ?? "stale"}).` : ""),
        confirmLabel: `Dress shot · $${plan.cost.usd.toFixed(3)}`,
        testId: "confirm-dress-shot",
        onConfirm: () =>
          run(box, "dressing the take…", async () => {
            await dressBox({ ...input, onStage: (t) => setBusyFor(box.id, t) });
            afterGeneration();
            toast.success("The take is being dressed — it lands on this shot as an alternate when it is done");
          }).finally(afterGeneration),
        secondary: {
          label: "Dry run (sends nothing)",
          testId: "confirm-dress-dryrun",
          onConfirm: async () => {
            const r = await dressBox({ ...input, dryRun: true });
            console.info("Dress dry run — nothing was cut, uploaded, recorded or sent:", r);
            toast.success("Dry run: the exact request is in the browser console. Nothing was sent.");
          },
        },
      });
    },
    [dressOf, mediaByBox, syncs, outfitNow, outfitOf, projectId, numberById, run, setBusyFor, afterGeneration],
  );
  // --- a performance shot as a fast-cut montage, in one call (storyboard/montage.ts) --------------------------------
  const montageShot = useCallback(
    (box: StoryboardBox) => {
      const est = estimatesOf(box);
      if (!est?.restage) {
        toast.info("Only a performance shot with a take in sync is shot as a montage");
        return;
      }
      if (est.clipBlocked) {
        toast.info(est.clipBlocked);
        return;
      }
      const r = est.restage;
      const items = (mediaByBox.get(box.id) ?? EMPTY_MEDIA).items;
      // the DRESSED take when there is one: the montage wears what the video wears
      const src = restageSource(items, syncs, { preferDressed: true });
      if (!src.ok) {
        toast.info(src.why);
        return;
      }
      // the place is the scene's plate (the still every composite of the scene goes over — with the event in it when
      // one was drawn in), else the place a restaging is put in
      const scene = outfitOf(box).scene;
      // the scene's people: a still with them in it (worlds/scene_*) is the montage's cast — and its place when the
      // scene has no empty plate (Fendi, 17 Oct 2026: "It doesn't have the same characters from the Gemini image")
      const cast = stillsOfScene(media.list, scene?.name ?? null).find((a) => a.plate?.cast) ?? null;
      const plate = platesOfScene(media.list, scene?.name ?? null)[0] ?? cast;
      const place = plate ? { asset: plate, of: scene ? { key: scene.id, name: scene.name } : null } : placeStill(box);
      if (!place) {
        toast.info("this shot has no plate or place picture to shoot the montage in — generate the place first");
        return;
      }
      const thing = thingOfLabel(plate?.plate?.shotLabel);
      const continuity = continuityOf(box);
      const restagePlan = restageTemporalPlan(box, clock);
      const dressed = !!src.source.take.derivedFrom;
      const plan = (typed?: string) => {
        const lines = (typed ?? defaultMontageLines(thing)).slice(0, MONTAGE_LINES_MAX);
        const scenes = planMontageScenes(lines, r.seconds);
        if (!scenes.ok) throw new Error(`${scenes.why}. Nothing was generated.`);
        // after the place (@Image1): the scene's people — not sent twice when they are the place. No shoe picture: every
        // shot of him is waist-up (WAIST_UP; Fendi, 17 Oct 2026: the shoes "look huge and not recreated correctly")
        const castIsPlace = !!cast && cast.id === place.asset.id;
        const castApart = cast && !castIsPlace && cast.bucket === "project-references" ? cast : null;
        const extraImages = castApart ? [{ bucket: "project-references" as const, path: castApart.path }] : [];
        const castImage = castApart ? 1 + extraImages.length : 1;
        const angle = [montagePrompt(scenes.scenes), castApart || castIsPlace ? castLine(castImage) : ""].filter(Boolean).join(" ");
        return {
          lines,
          scenes: scenes.scenes,
          variant: { angle, idSuffix: "montage", alternate: true as const, record: montageRecord(scenes.scenes, thing, null, { cast: castApart || castIsPlace ? cast : null }), ...(extraImages.length ? { extraImages } : {}) },
        };
      };
      const picture = { url: urlFor(place.asset), caption: `The place the montage is shot in: ${place.asset.name}` };
      setConfirm({
        title: `Shoot shot ${numberById.get(box.id) ?? ""} as a montage?`,
        input: {
          label: "The scenes, in order, one per line — a second or so each; a line may carry its own seconds (\"2.0-2.7 s: …\")",
          initial: defaultMontageLines(thing),
          maxLength: MONTAGE_LINES_MAX,
          testId: "confirm-montage-scenes",
        },
        body:
          `About ${usd(est.clip)} by the provider's own pricing rule — one reference-to-video call for the whole sequence. ` +
          `${r.seconds} s of ${dressed ? "the DRESSED take" : "your take"} (${r.takeName}, ${mmss(r.takeIn)}–${mmss(r.takeOut)}) go to the model as the performer, with ${plate ? "the scene's plate" : "the place picture"} as where it happens` +
          " — no shoe picture: every shot of him is framed from the waist up. " +
          "The model is asked for Thuggpapi's shape: one style line (shaky handheld, quick optical zooms, 35 mm grain, fast cuts, deadpan), then the scenes in order with their seconds, your mouth in sync with the take whenever you are on screen. " +
          "The result lands on this shot UNSELECTED, beside what is there. It takes several minutes and finishes even if you close this page." +
          staleNote(box),
        picture,
        confirmLabel: `Shoot the montage · ${usd(est.clip)}`,
        testId: "confirm-montage",
        onConfirm: (typed) =>
          run(box, "shooting the montage…", async () => {
            const p = plan(typed);
            await restageBox({ projectId, box, lyricLines, source: src.source, stillPath: place.asset.path, maxSeconds: r.seconds, aspect, temporal: restagePlan, continuity, variant: p.variant, onStage: (t) => setBusyFor(box.id, t) });
            afterGeneration();
            toast.success("The montage is being shot — it lands on this shot unselected when it is done");
          }).finally(afterGeneration),
        secondary: {
          label: "Dry run (sends nothing)",
          testId: "confirm-montage-dryrun",
          onConfirm: async (typed) => {
            try {
              const p = plan(typed);
              console.info("Montage dry run — nothing was sent, spent or written:", { source: { take: src.source.take.id, dressed, takeIn: src.source.takeIn, takeOut: src.source.takeOut }, place: place.asset.path, shoes: null, seconds: r.seconds, lines: p.lines, scenes: p.scenes, angle: p.variant.angle, record: p.variant.record });
              toast.success("Dry run: the exact request is in the browser console. Nothing was sent.");
            } catch (e) {
              toast.error(message(e));
            }
          },
        },
      });
    },
    [estimatesOf, mediaByBox, syncs, outfitOf, media.list, placeStill, continuityOf, clock, numberById, urlFor, projectId, lyricLines, aspect, run, setBusyFor, afterGeneration, wardrobeQuery.data],
  );
  // --- step 6: the dressed take over the scene's plate, made in this browser (composite/) --------------------------
  const [plateModelId, setPlateModelId] = useState<string>(DEFAULT_PLATE_MODEL_ID);
  const compositeOf = useCallback(
    (box: StoryboardBox): CompositeState => {
      const items = (mediaByBox.get(box.id) ?? EMPTY_MEDIA).items;
      const composited = compositesOn(items);
      const scene = outfitOf(box).scene;
      const place = continuitySource(continuityOf(box), { forPlate: true }).placeAssetId;
      const planned = planComposite({ items, assets: media.list, sceneName: scene?.name ?? null, placeAssetId: place, performance: box.spec.shotType === "performance" });
      // the still to animate is the composite's plate — or, before there is a dressed take (or in a scene he is not in),
      // the scene's newest still: an empty plate, or a scene still with its own people (they act, plateMotion v5)
      const still = planned.ok ? planned.plan.plate : (stillsOfScene(media.list, scene?.name ?? null)[0] ?? null);
      const motion = planPlateMotion({ still, assets: media.list, modelId: plateModelId });
      const plateMotion = {
        plan: motion.ok ? motion.plan : null,
        why: motion.ok ? null : motion.why,
        inFlight: !!still && !!findLivePlateJob(jobs.jobs, still.id),
      };
      return planned.ok ? { plan: planned.plan, why: null, composited, plateMotion } : { plan: null, why: planned.why, composited, plateMotion };
    },
    [mediaByBox, outfitOf, continuityOf, media.list, jobs.jobs, plateModelId],
  );
  const animatePlate = useCallback(
    (box: StoryboardBox) => {
      const state = compositeOf(box).plateMotion;
      if (state.inFlight) {
        toast.info("this plate is already being animated — the moving plate lands on the scene when it is done. A second clip is not sent.");
        return;
      }
      const plan = state.plan;
      if (!plan) {
        toast.info(state.why ?? "this shot's plate cannot be animated");
        return;
      }
      // the plan is remade at the press with what the director typed: the event is part of the prompt and the record
      const withEvent = (typed?: string) => {
        const again = planPlateMotion({ still: plan.still, assets: media.list, event: typed ?? null, modelId: plan.option.id });
        return again.ok ? again.plan : plan;
      };
      const input = { projectId, variationId: box.variationId ?? null, aspect };
      void signedUrl(plan.still.bucket as never, plan.still.path, 600)
        .catch(() => undefined)
        .then((url) =>
          setConfirm({
            title: `Animate the ${plan.cast ? "scene" : "plate"} of shot ${numberById.get(box.id) ?? ""}?`,
            input: plan.cast
              ? {
                  label: "What the people in the picture do (optional — they are the cast; nobody new appears)",
                  placeholder: "e.g. they sprint out of the store and down the street, the guard right behind them",
                  maxLength: PLATE_EVENT_MAX,
                  testId: "confirm-animate-plate-event",
                }
              : {
              label: "Something absurd that happens in the place (optional — one eye-catching thing in the street or the distance; the centre stays yours)",
              placeholder: "e.g. a riderless white horse gallops down the expressway between the cars",
              maxLength: PLATE_EVENT_MAX,
              testId: "confirm-animate-plate-event",
            },
            body: plan.cast
              ? `${plan.cost.text}. The scene still (${plan.still.name}) goes to ${plan.option.label} (${plan.option.look}). It is your picture with its own people: they are the ones who act, the same faces and clothes from the first frame to the last, and the camera follows like a news camera. ` +
                `The ${plan.seconds} s clip is filed on the scene; it lands on no shot and selects nothing. It takes a few minutes and finishes even if you close this page.`
              :
              `${plan.cost.text}. The plate still (${plan.still.name}) is sent to ${plan.option.label} (${plan.option.look}) with a locked-off camera: the street's traffic, lights and passers-by move, the framing does not. ` +
              `The ${plan.seconds} s clip is filed as a moving plate of the scene — every composite of this scene made after it goes over it instead of the still (a take longer than the clip holds its last frame). ` +
              "It lands on no shot and selects nothing. It takes a few minutes and finishes even if you close this page." +
              (plan.existing.length ? ` This plate already has ${plan.existing.length} moving plate${plan.existing.length === 1 ? "" : "s"}; the newest is used.` : ""),
            picture: { url, caption: `The plate to animate: ${plan.still.name}` },
            confirmLabel: `Animate the plate with ${plan.option.label} · $${plan.cost.usd.toFixed(3)}`,
            testId: "confirm-animate-plate",
            onConfirm: (typed) =>
              run(box, "animating the plate…", async () => {
                await submitPlateMotion({ ...input, plan: withEvent(typed), onStage: (t) => setBusyFor(box.id, t) });
                afterGeneration();
                toast.success("The plate is being animated — composites of this scene use it when it is done");
              }).finally(afterGeneration),
            secondary: {
              label: "Dry run (sends nothing)",
              testId: "confirm-animate-plate-dryrun",
              onConfirm: async (typed) => {
                const r = await submitPlateMotion({ ...input, plan: withEvent(typed), dryRun: true });
                console.info("Animate-plate dry run — nothing was sent, spent or written:", r);
                toast.success("Dry run: the exact request is in the browser console. Nothing was sent.");
              },
            },
          }),
        );
    },
    [compositeOf, projectId, numberById, run, setBusyFor, afterGeneration, media.list, aspect],
  );
  const compositeShot = useCallback(
    (box: StoryboardBox) => {
      const state = compositeOf(box);
      const plan = state.plan;
      if (!plan) {
        toast.info(state.why ?? "this shot cannot be composited");
        return;
      }
      const input = { projectId, variationId: box.variationId ?? null, shot: { id: box.id, key: box.key }, plan };
      void signedUrl(plan.plate.bucket as never, plan.plate.path, 600)
        .catch(() => undefined)
        .then((url) =>
          setConfirm({
            title: `Composite shot ${numberById.get(box.id) ?? ""} over the plate?`,
            body:
              `${plan.cost.text}. The matte is the only paid step; the composite itself is made in this browser and costs nothing. ` +
              `His pixels are the dressed take's own (${plan.dressed.name}, ${plan.seconds.toFixed(2)} s): he is cut out, lit to the plate and laid over it with the recipe ${plan.recipe.version}, under a handheld camera (${plan.camera.version}) that moves him and the place together. ` +
              `The plate is ${plan.plateFrom === "scene" ? "the scene's newest realism plate" : "the location's approved picture"} (${plan.plate.name})${plan.otherPlates.length ? `; ${plan.otherPlates.length} older plate${plan.otherPlates.length === 1 ? "" : "s"} of the scene exist` : ""}` +
              (plan.plateVideo ? ` — and it moves: he goes over its moving plate (${plan.plateVideo.name}). ` : ". The plate is a still: nothing in the place moves until it is animated (Animate the plate). ") +
              "It lands on this shot — and on every shot the dressed take covers — as an unselected alternate; what the shot shows does not change until you select it. " +
              "Keep this page open: after the matte comes back (a minute or two) the frames are composited here, which takes a little while for a long window." +
              (state.composited.length ? ` This shot already has ${state.composited.length} composite${state.composited.length === 1 ? "" : "s"}.` : ""),
            picture: { url, caption: `The plate: ${plan.plate.name}` },
            confirmLabel: `Composite · $${plan.cost.usd.toFixed(3)}`,
            testId: "confirm-composite-shot",
            onConfirm: () =>
              run(box, "asking for the matte…", async () => {
                await compositeBox({ ...input, onStage: (t) => setBusyFor(box.id, t) });
                afterGeneration();
                toast.success("The composite is on this shot as an alternate");
              }).finally(afterGeneration),
            secondary: {
              label: "Dry run (sends nothing)",
              testId: "confirm-composite-dryrun",
              onConfirm: async () => {
                const r = await compositeBox({ ...input, dryRun: true });
                console.info("Composite dry run — nothing was sent, spent or written:", r);
                toast.success("Dry run: the exact request is in the browser console. Nothing was sent.");
              },
            },
          }),
        );
    },
    [compositeOf, projectId, numberById, run, setBusyFor, afterGeneration],
  );
  const workflow = useMemo(
    () =>
      workflowStatus({
        hasTreatment: hasTreatment(doc),
        outfits: outfits.length,
        scenes: scenes.map((s) => ({ assigned: !!s.outfitKey && outfits.some((o) => o.key === s.outfitKey) })),
        shots: boxes.map((b) => {
          const m = mediaByBox.get(b.id) ?? EMPTY_MEDIA;
          const d = dressOf(b);
          return {
            performance: b.spec.shotType === "performance",
            hasTake: m.items.some((i) => i.role === "performance" && i.kind === "video" && !i.asset.derivedFrom && i.sourceIn != null),
            hasSelectedClip: !!m.showing && !m.showing.base && m.showing.kind === "video",
            needsDress: d.needed,
            dressed: d.dressed.map((x) => ({ stale: x.staleness.state === "stale" })),
            composited: m.items.some((i) => i.role === "performance" && i.asset.derivedFrom?.method === "composite"),
          };
        }),
      }),
    [doc, outfits, scenes, boxes, mediaByBox, dressOf],
  );

  const loading = boxesQuery.isLoading || inputs.projectQuery.isLoading;
  const error = boxesQuery.error ? message(boxesQuery.error) : null;

  // keep the project (treatment text) fresh when another page of the workflow changed it
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: projectsKeys.detail(projectId) });
  }, [qc, projectId]);

  return {
    projectId,
    loading,
    error,
    boxes,
    numberOf: (id) => numberById.get(id) ?? 0,
    mediaOf: (id) => mediaByBox.get(id) ?? EMPTY_MEDIA,
    urlFor,
    lyricsOf: (box) => ({
      lines: lyricLines ? lyricsForShot(lyricLines, { start: box.start, end: box.end }) : [],
      state: lyricLines ? lyricStateForShot(lyricLines, { start: box.start, end: box.end }) : "unknown",
    }),
    songLines: lyricLines ?? EMPTY_LINES,
    song: songRef,
    energyOf: (box) => (beatGrid.length ? energyForWindow(box, beatGrid) : null),
    jobOf: (box) => jobs.byKey[box.key] ?? null,
    busyOf: (id) => busy[id] ?? null,
    estimatesOf,
    rewriteBlockedReason,
    library,
    migrated,
    hasTreatment: hasTreatment(doc),
    staleOf,
    wardrobeGapOf,
    aspect,
    saveEdit,
    resetBox,
    rewrite,
    restoreVersion,
    eventsOf,
    clock,
    saveEvents,
    saveReframe,
    splitAtBeats,
    clipPlanOf,
    requestOf,
    measureClip,
    measuringOf: (id) => !!measuring[id],
    takeOf,
    checkAgainstTake,
    checkingOf: (id) => checking[id] ?? null,
    analyzeFootage,
    footageAnalysisOf,
    analyzingOf: (id) => analyzing[id] ?? null,
    acceptanceOf,
    judge,
    entities,
    looks,
    continuityOf,
    entityUsage,
    picturesOf,
    entityBusyOf: (id) => entityBusy[id] ?? null,
    createEntity,
    saveEntity,
    outfits,
    scenes,
    outfitOf,
    piecesOf,
    outfitFlagsOf,
    unmetOf,
    outfitOutdatedOf,
    proposedScenes,
    createOutfit,
    createScene,
    saveScene,
    removeScene,
    adoptProposedScenes,
    sceneBusy: sceneMutations.create.isPending || sceneMutations.update.isPending || sceneMutations.remove.isPending || sceneMutations.createMany.isPending,
    generateEntityPicture,
    useShotImageFor,
    saveContinuity,
    castOf,
    castProblemsOf,
    saveCast,
    wardrobe,
    linksOf,
    routeOf,
    referencesOf,
    stillRequestOf,
    toggleLock,
    split,
    mergeWithNext,
    assign,
    select,
    showBaseLayer,
    editFootage,
    assignmentOf,
    syncOf,
    takeOff,
    moveTo,
    generateImage,
    generateClip,
    dressOf,
    dressShot,
    compositeOf,
    compositeShot,
    animatePlate,
    plateModelId,
    setPlateModelId,
    montageShot,
    workflow,
    focusId,
    openFocus: setFocusId,
    pickerFor,
    openPicker: setPickerFor,
    confirm,
    askConfirm: setConfirm,
  };
}

export { invalidateStoryboard };
function invalidateStoryboard(qc: ReturnType<typeof useQueryClient>, projectId: string) {
  void qc.invalidateQueries({ queryKey: storyboardKeys.boxes(projectId) });
  void qc.invalidateQueries({ queryKey: storyboardKeys.assignments(projectId) });
}
