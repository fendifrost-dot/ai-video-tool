/**
 * Format Remake — a named mode.
 * A reference reel's structure (hook, build / climbing number, turn, ending)
 * rebuilt with Fendi's idea, as an avt.shot_list the #569 pipeline already accepts.
 * This module does not fetch, upload, or call Scenario.
 */

export const FORMAT_REMAKE = "avt.format_remake" as const;
export const FORMAT_REMAKE_VERSION = 1 as const;
export const FORMAT_REMAKE_MODE = "Format Remake" as const;

export const FORMAT_ROLES = ["hook", "build", "turn", "ending"] as const;
export type FormatRole = (typeof FORMAT_ROLES)[number];

/** Starter plan, scenario.com/pricing. Credits do not roll over. */
export const STARTER_MONTHLY_CU = 1500;

export const ROLE_LABEL: Record<FormatRole, string> = {
  hook: "Hook",
  build: "Build / climbing number",
  turn: "Turn",
  ending: "Ending",
};

export type ScenarioOptIn = {
  image: boolean;
  clip: boolean;
  sound: boolean;
};

export type AnalysisPath = "outline" | "song_sections" | "beat_grid" | "equal_quarters";

export type DurationSource = "outline" | "typed" | "file_metadata" | "song_analysis";

export type FormatRemakeReference =
  | { kind: "link"; url: string }
  | { kind: "upload"; fileName: string };

export type StoredSection = { name: string; start: number; end: number };

/** What the screen already has. Nothing here is fetched for this mode. */
export type FormatRemakeInput = {
  projectId: string;
  reference: FormatRemakeReference;
  /** One line. Optional when a track title or asset id is set. */
  idea?: string;
  trackTitle?: string;
  trackAssetId?: string;
  /** Seconds. Optional when an outline supplies the ending. */
  durationSeconds?: number;
  durationSource?: DurationSource;
  /** Pasted timings. When present, they win over stored analysis and equal quarters. */
  outline?: string;
  /** song_analyses.sections_json, already stored. */
  sections?: StoredSection[];
  /** song_analyses.beat_map_json `t` values, already stored. Musical beats, not the four format beats. */
  beatTimes?: number[];
  fps?: number;
  /** Missing roles and missing flags stay off: his own footage, 0 CU. */
  scenario?: Partial<Record<FormatRole, Partial<ScenarioOptIn>>>;
  clipTier?: ClipTier;
  /** CU he says he has already used this period. This mode does not look it up. */
  spentCu?: number;
  variationName?: string;
};

export type ClipTier = "draft_480p" | "p720" | "p1080";

export type FormatBeat = {
  id: string;
  role: FormatRole;
  label: string;
  startSeconds: number;
  endSeconds: number;
  /** The count the build climbs through, such as "1–3". Null on the other roles. */
  climb: string | null;
  line: string;
  /** Own performance unless this beat's clip toggle is on. A clip is a cutaway, not a generated likeness. */
  source: "own_performance" | "scenario_clip";
  scenario: ScenarioOptIn;
};

export type FormatMap = {
  format: typeof FORMAT_REMAKE;
  format_version: typeof FORMAT_REMAKE_VERSION;
  reference: FormatRemakeReference;
  idea: string | null;
  trackTitle: string | null;
  durationSeconds: number;
  fps: number;
  analysis: {
    path: AnalysisPath;
    /** What this plan read. Every path is local and $0. */
    calls: readonly string[];
    costUsd: 0;
  };
  beats: FormatBeat[];
};

export type CuLine = {
  beatId: string;
  role: FormatRole;
  imageCu: number;
  clipCu: number;
  soundCu: number;
  totalCu: number;
};

export type CuEstimate = {
  lines: CuLine[];
  totalCu: number;
  allowanceCu: typeof STARTER_MONTHLY_CU;
  plan: "starter";
  spentCu: number | null;
  /** Allowance minus spent minus this run. Null when spent was not given. */
  remainingCu: number | null;
  overAllowance: boolean;
  provenance: {
    clip: string;
    image: string;
    sound: string;
    allowance: string;
  };
};

export type ShotListApplyArgs = {
  project_id: string;
  variation_name: string;
  document: unknown;
  fps: number;
  /** False so the tool does not move the project's active variation. The tool still archives the previous variation when it runs. This screen does not run it. */
  make_active: false;
};

export type FormatRemakePlan = {
  map: FormatMap;
  /** avt.shot_list, format_version 1. parseShotList accepts it. */
  shotList: unknown;
  apply: ShotListApplyArgs;
  estimate: CuEstimate;
};

export type FormatRemakeResult<T> = { ok: true; value: T } | { ok: false; error: string };

export type ScenarioSpendRequest = {
  mode: typeof FORMAT_REMAKE_MODE;
  projectId: string;
  totalCu: number;
  beats: { id: string; role: FormatRole; image: boolean; clip: boolean; sound: boolean; estimatedCu: number }[];
};

export type SpendConfirm = {
  confirmed: true;
  /** Must equal the plan's totalCu. A stale checkbox does not spend. */
  totalCu: number;
};

export type SpendCommit = {
  ok: boolean;
  called: boolean;
  error?: string;
  reason?: string;
  request?: ScenarioSpendRequest;
};
