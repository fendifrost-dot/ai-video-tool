// Versioned production documents stored as project_assets. Not an EDL.
// edit_sequences remains the cut. These are the shot list, the beat grid, the rules QC reads,
// and (via styleLearn.ts) the style profile.

export const FORMAT_VERSION = 1;
export const FORMAT_SHOT_LIST = "avt.shot_list";
export const FORMAT_BEAT_GRID = "avt.beat_grid";
export const FORMAT_PROJECT_RULES = "avt.project_rules";

export const SHOT_SUBJECTS = ["fendi_performance", "ai_broll", "no_fendi"] as const;
export type ShotSubject = (typeof SHOT_SUBJECTS)[number];
export const SHOT_STATUSES = ["open", "review", "approved", "locked"] as const;
export type ShotStatus = (typeof SHOT_STATUSES)[number];

/** Review pictures are this size. A rules file that asks for anything else is rejected. */
export const REVIEW_PREVIEW = { width: 1080, height: 1920, sar: "1:1" } as const;

/** Optional slot text. Rules stay at 80 characters; these fields are where a sentence goes. */
export const SHOT_SLOT_TEXT_MAX = 2000;

export type ShotSlot = {
  slot: string;
  length_frames: number;
  subject: ShotSubject;
  wardrobe_swap: boolean;
  rules: string[];
  status: ShotStatus;
  approver: string | null;
  /** Song frame, inclusive. Absent on lists written before 7 Dec 2026. */
  in_frame?: number;
  /** Song frame, exclusive. Absent on lists written before 7 Dec 2026. */
  out_frame?: number;
  section?: string;
  story?: string;
  on_screen?: string;
  camera?: string;
  move?: string;
  source?: string;
  made_by?: string;
  built_asset_id?: string;
};

export type ShotListDoc = {
  format: typeof FORMAT_SHOT_LIST;
  format_version: number;
  project_id: string;
  slots: ShotSlot[];
  /** The treatment asset this list was written from. Absent on older lists. */
  treatment_asset_id?: string;
};

export type Beat = { frame: number; downbeat: boolean };
export type BeatSection = { name: string; in_frame: number; out_frame: number };
export type BeatGridDoc = {
  format: typeof FORMAT_BEAT_GRID;
  format_version: number;
  song_asset_id: string;
  fps: number;
  bpm: number;
  beats: Beat[];
  sections: BeatSection[];
};

export type BlackWindow = { in_frame: number; out_frame: number };
/**
 * How a project states the mouth rule. "no_alteration" is the first wording (9 Dec 2026) and still reads.
 * "failed_lip_sync_tool_out" is the owner's own scope (10 Dec 2026): the one lip-sync tool that failed is out,
 * other routes are judged on a draft. The detail is a standing rule in the same document, not in this word.
 */
export const MOUTH_RULES = ["no_alteration", "failed_lip_sync_tool_out"] as const;
/** "no_generated_likeness" is the first wording. "his_sources_judged_by_him": a generated him is built from his own footage and pictures and he judges it. */
export const LIKENESS_RULES = ["no_generated_likeness", "his_sources_judged_by_him"] as const;
export const STANDING_RULE_LIMITS = { rules: 24, items: 12, id: 80, title: 120, text: 800, item: 160, page: 200 } as const;
/** A rule the owner gave in his own words: what is out, what is in use, the sentence, the day, and the page that holds the record. */
export type StandingRule = {
  id: string;
  title: string;
  rule: string;
  out: string[];
  in_use: string[];
  his_words: string;
  said_on: string;
  page?: string;
};
export type ProjectRulesDoc = {
  format: typeof FORMAT_PROJECT_RULES;
  format_version: number;
  project_id: string;
  face: "real_pixels_only";
  mouth: (typeof MOUTH_RULES)[number];
  likeness: (typeof LIKENESS_RULES)[number];
  /** The owner's standing rules for this project, shown on the Approved methods page. */
  standing_rules?: StandingRule[];
  preview: { width: 1080; height: 1920; sar: "1:1" };
  locked_looks: string[];
  plates: { id: string; asset_id: string }[];
  allowed_black_windows: BlackWindow[];
  /** Slugs of published skills this project pins. Creative numbers inside a shot are not stored here. */
  approved_skills?: string[];
  /** Use the pinned skill for that task. A deviation is an explicit override, not a silent change. */
  method_rule?: string;
  creative_settings?: "per_shot";
};

export type FormatResult<T> = { ok: true; value: T } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function rec(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function fail(error: string): FormatResult<never> {
  return { ok: false, error };
}

const SHOT_SLOT_TEXT = ["section", "story", "on_screen", "camera", "move", "source", "made_by"] as const;

function optionalFrame(row: Record<string, unknown>, key: "in_frame" | "out_frame", slot: string): FormatResult<number | undefined> {
  if (row[key] === undefined || row[key] === null) return { ok: true, value: undefined };
  const value = row[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    return fail(`${slot} ${key} must be a non-negative integer`);
  }
  return { ok: true, value };
}

export function parseShotList(raw: unknown): FormatResult<ShotListDoc> {
  const doc = rec(raw);
  if (!doc) return fail("shot list must be an object");
  if (doc.format !== FORMAT_SHOT_LIST) return fail(`format must be ${FORMAT_SHOT_LIST}`);
  if (doc.format_version !== FORMAT_VERSION) return fail(`format_version must be ${FORMAT_VERSION}`);
  if (typeof doc.project_id !== "string" || !UUID.test(doc.project_id)) return fail("project_id must be a uuid");
  if (doc.treatment_asset_id !== undefined && doc.treatment_asset_id !== null && (typeof doc.treatment_asset_id !== "string" || !UUID.test(doc.treatment_asset_id))) {
    return fail("treatment_asset_id must be a uuid");
  }
  if (!Array.isArray(doc.slots) || doc.slots.length === 0) return fail("slots must be a non-empty array");
  const slots: ShotSlot[] = [];
  const seen = new Set<string>();
  for (const item of doc.slots) {
    const row = rec(item);
    if (!row) return fail("each slot must be an object");
    if (typeof row.slot !== "string" || row.slot.length === 0 || row.slot.length > 80) return fail("slot name is required");
    if (seen.has(row.slot)) return fail(`duplicate slot ${row.slot}`);
    seen.add(row.slot);
    if (typeof row.length_frames !== "number" || !Number.isInteger(row.length_frames) || row.length_frames <= 0) {
      return fail(`${row.slot} length_frames must be a positive integer`);
    }
    if (typeof row.subject !== "string" || !(SHOT_SUBJECTS as readonly string[]).includes(row.subject)) {
      return fail(`${row.slot} subject must be ${SHOT_SUBJECTS.join(", ")}`);
    }
    if (typeof row.wardrobe_swap !== "boolean") return fail(`${row.slot} wardrobe_swap must be boolean`);
    if (!Array.isArray(row.rules) || row.rules.some((r) => typeof r !== "string" || r.length === 0 || r.length > 80)) {
      return fail(`${row.slot} rules must be short strings`);
    }
    if (typeof row.status !== "string" || !(SHOT_STATUSES as readonly string[]).includes(row.status)) {
      return fail(`${row.slot} status must be ${SHOT_STATUSES.join(", ")}`);
    }
    if (row.approver !== null && typeof row.approver !== "string") return fail(`${row.slot} approver must be a string or null`);
    const inn = optionalFrame(row, "in_frame", row.slot);
    if (!inn.ok) return inn;
    const out = optionalFrame(row, "out_frame", row.slot);
    if (!out.ok) return out;
    if (inn.value !== undefined && out.value !== undefined && out.value <= inn.value) {
      return fail(`${row.slot} out_frame must be greater than in_frame`);
    }
    const slot: ShotSlot = {
      slot: row.slot,
      length_frames: row.length_frames,
      subject: row.subject as ShotSubject,
      wardrobe_swap: row.wardrobe_swap,
      rules: row.rules as string[],
      status: row.status as ShotStatus,
      approver: typeof row.approver === "string" ? row.approver : null,
    };
    if (inn.value !== undefined) slot.in_frame = inn.value;
    if (out.value !== undefined) slot.out_frame = out.value;
    for (const key of SHOT_SLOT_TEXT) {
      if (row[key] === undefined || row[key] === null) continue;
      const text = row[key];
      if (typeof text !== "string" || text.length === 0 || text.length > SHOT_SLOT_TEXT_MAX) {
        return fail(`${row.slot} ${key} must be a string of at most ${SHOT_SLOT_TEXT_MAX} characters`);
      }
      slot[key] = text;
    }
    if (row.built_asset_id !== undefined && row.built_asset_id !== null) {
      if (typeof row.built_asset_id !== "string" || !UUID.test(row.built_asset_id)) {
        return fail(`${row.slot} built_asset_id must be a uuid`);
      }
      slot.built_asset_id = row.built_asset_id;
    }
    slots.push(slot);
  }
  const value: ShotListDoc = { format: FORMAT_SHOT_LIST, format_version: FORMAT_VERSION, project_id: doc.project_id, slots };
  if (typeof doc.treatment_asset_id === "string") value.treatment_asset_id = doc.treatment_asset_id;
  return { ok: true, value };
}

export function parseBeatGrid(raw: unknown): FormatResult<BeatGridDoc> {
  const doc = rec(raw);
  if (!doc) return fail("beat grid must be an object");
  if (doc.format !== FORMAT_BEAT_GRID) return fail(`format must be ${FORMAT_BEAT_GRID}`);
  if (doc.format_version !== FORMAT_VERSION) return fail(`format_version must be ${FORMAT_VERSION}`);
  if (typeof doc.song_asset_id !== "string" || !UUID.test(doc.song_asset_id)) return fail("song_asset_id must be a uuid");
  if (typeof doc.fps !== "number" || !(doc.fps > 0) || doc.fps > 120) return fail("fps must be between 0 and 120");
  if (typeof doc.bpm !== "number" || !(doc.bpm > 0) || doc.bpm > 400) return fail("bpm must be between 0 and 400");
  if (!Array.isArray(doc.beats) || doc.beats.length === 0) return fail("beats must be a non-empty array");
  const beats: Beat[] = [];
  let prev = -1;
  for (const item of doc.beats) {
    const row = rec(item);
    if (!row) return fail("each beat must be an object");
    if (typeof row.frame !== "number" || !Number.isInteger(row.frame) || row.frame < 0) return fail("beat frame must be a non-negative integer");
    if (row.frame <= prev) return fail("beats must be strictly increasing");
    prev = row.frame;
    if (typeof row.downbeat !== "boolean") return fail("downbeat must be boolean");
    beats.push({ frame: row.frame, downbeat: row.downbeat });
  }
  if (!beats.some((b) => b.downbeat)) return fail("a beat grid needs at least one downbeat");
  if (!Array.isArray(doc.sections)) return fail("sections must be an array");
  const sections: BeatSection[] = [];
  for (const item of doc.sections) {
    const row = rec(item);
    if (!row) return fail("each section must be an object");
    if (typeof row.name !== "string" || row.name.length === 0) return fail("section name is required");
    if (typeof row.in_frame !== "number" || typeof row.out_frame !== "number" || !Number.isInteger(row.in_frame) || !Number.isInteger(row.out_frame)) {
      return fail("section frames must be integers");
    }
    if (row.out_frame <= row.in_frame || row.in_frame < 0) return fail(`section ${row.name} has a bad frame range`);
    sections.push({ name: row.name, in_frame: row.in_frame, out_frame: row.out_frame });
  }
  return {
    ok: true,
    value: {
      format: FORMAT_BEAT_GRID,
      format_version: FORMAT_VERSION,
      song_asset_id: doc.song_asset_id,
      fps: doc.fps,
      bpm: doc.bpm,
      beats,
      sections,
    },
  };
}

const RULE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RULE_DAY = /^\d{4}-\d{2}-\d{2}$/;
const RULE_PAGE = /^docs\/[A-Za-z0-9_\-./]+\.md$/;

function ruleText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function ruleItems(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= STANDING_RULE_LIMITS.items && value.every((x) => ruleText(x, STANDING_RULE_LIMITS.item)) &&
    new Set(value).size === value.length;
}

/** A day that exists: 2026-02-30 is refused, where Date.parse alone would roll it over to March. */
function ruleDay(value: unknown): value is string {
  if (typeof value !== "string" || !RULE_DAY.test(value)) return false;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
}

/** A standing rule that is present must be whole: a broken one fails the save, it is never dropped silently. */
export function parseStandingRules(raw: unknown): FormatResult<StandingRule[]> {
  if (!Array.isArray(raw)) return fail("standing_rules must be an array");
  if (raw.length > STANDING_RULE_LIMITS.rules) return fail(`standing_rules holds at most ${STANDING_RULE_LIMITS.rules} rules`);
  const rules: StandingRule[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const row = rec(item);
    if (!row) return fail("each standing rule must be an object");
    if (typeof row.id !== "string" || row.id.length > STANDING_RULE_LIMITS.id || !RULE_ID.test(row.id)) return fail("a standing rule needs an id in lower-case words joined by hyphens");
    const at = `standing rule ${row.id}`;
    if (seen.has(row.id)) return fail(`${at} is listed twice`);
    seen.add(row.id);
    if (!ruleText(row.title, STANDING_RULE_LIMITS.title)) return fail(`${at} needs a title of at most ${STANDING_RULE_LIMITS.title} characters`);
    if (!ruleText(row.rule, STANDING_RULE_LIMITS.text)) return fail(`${at} needs the rule in at most ${STANDING_RULE_LIMITS.text} characters`);
    if (!ruleItems(row.out)) return fail(`${at}: out must be a list of at most ${STANDING_RULE_LIMITS.items} short lines, none repeated`);
    if (!ruleItems(row.in_use)) return fail(`${at}: in_use must be a list of at most ${STANDING_RULE_LIMITS.items} short lines, none repeated`);
    if (!ruleText(row.his_words, STANDING_RULE_LIMITS.text)) return fail(`${at} needs his words in at most ${STANDING_RULE_LIMITS.text} characters`);
    if (!ruleDay(row.said_on)) return fail(`${at}: said_on must be a day that exists, written YYYY-MM-DD`);
    if (row.page !== undefined && row.page !== null && (typeof row.page !== "string" || row.page.length > STANDING_RULE_LIMITS.page || !RULE_PAGE.test(row.page) || row.page.includes(".."))) {
      return fail(`${at}: page must be a .md path under docs/`);
    }
    rules.push({
      id: row.id,
      title: row.title,
      rule: row.rule,
      out: row.out,
      in_use: row.in_use,
      his_words: row.his_words,
      said_on: row.said_on,
      ...(typeof row.page === "string" ? { page: row.page } : {}),
    });
  }
  return { ok: true, value: rules };
}

export function parseProjectRules(raw: unknown): FormatResult<ProjectRulesDoc> {
  const doc = rec(raw);
  if (!doc) return fail("rules must be an object");
  if (doc.format !== FORMAT_PROJECT_RULES) return fail(`format must be ${FORMAT_PROJECT_RULES}`);
  if (doc.format_version !== FORMAT_VERSION) return fail(`format_version must be ${FORMAT_VERSION}`);
  if (typeof doc.project_id !== "string" || !UUID.test(doc.project_id)) return fail("project_id must be a uuid");
  if (doc.face !== "real_pixels_only") return fail("face must be real_pixels_only");
  if (!(MOUTH_RULES as readonly unknown[]).includes(doc.mouth)) return fail(`mouth must be one of ${MOUTH_RULES.join(", ")}`);
  if (!(LIKENESS_RULES as readonly unknown[]).includes(doc.likeness)) return fail(`likeness must be one of ${LIKENESS_RULES.join(", ")}`);
  let standing: StandingRule[] | undefined;
  if (doc.standing_rules !== undefined) {
    const parsed = parseStandingRules(doc.standing_rules);
    if (!parsed.ok) return parsed;
    standing = parsed.value;
  }
  const preview = rec(doc.preview);
  if (!preview || preview.width !== REVIEW_PREVIEW.width || preview.height !== REVIEW_PREVIEW.height || preview.sar !== REVIEW_PREVIEW.sar) {
    return fail("preview must be 1080x1920 SAR 1:1");
  }
  if (!Array.isArray(doc.locked_looks) || doc.locked_looks.some((x) => typeof x !== "string")) return fail("locked_looks must be strings");
  if (!Array.isArray(doc.plates)) return fail("plates must be an array");
  const plates: { id: string; asset_id: string }[] = [];
  for (const item of doc.plates) {
    const row = rec(item);
    if (!row || typeof row.id !== "string" || typeof row.asset_id !== "string" || !UUID.test(row.asset_id)) {
      return fail("each plate needs an id and an asset_id uuid");
    }
    plates.push({ id: row.id, asset_id: row.asset_id });
  }
  if (!Array.isArray(doc.allowed_black_windows)) return fail("allowed_black_windows must be an array");
  const windows: BlackWindow[] = [];
  for (const item of doc.allowed_black_windows) {
    const row = rec(item);
    if (!row || typeof row.in_frame !== "number" || typeof row.out_frame !== "number" || row.out_frame <= row.in_frame || row.in_frame < 0) {
      return fail("a black window needs in_frame < out_frame");
    }
    windows.push({ in_frame: row.in_frame, out_frame: row.out_frame });
  }
  return {
    ok: true,
    value: {
      format: FORMAT_PROJECT_RULES,
      format_version: FORMAT_VERSION,
      project_id: doc.project_id,
      face: "real_pixels_only",
      mouth: doc.mouth as ProjectRulesDoc["mouth"],
      likeness: doc.likeness as ProjectRulesDoc["likeness"],
      ...(standing ? { standing_rules: standing } : {}),
      preview: { ...REVIEW_PREVIEW },
      locked_looks: doc.locked_looks as string[],
      plates,
      allowed_black_windows: windows,
      ...(Array.isArray(doc.approved_skills) && doc.approved_skills.every((slug) => typeof slug === "string" && slug.length > 0 && slug.length <= 80)
        ? { approved_skills: doc.approved_skills as string[] }
        : {}),
      ...(typeof doc.method_rule === "string" && doc.method_rule.length > 0 && doc.method_rule.length <= 500
        ? { method_rule: doc.method_rule }
        : {}),
      ...(doc.creative_settings === "per_shot" ? { creative_settings: "per_shot" as const } : {}),
    },
  };
}

/** Song frame for a beat index. Used by the beat-to-cut builder. Frames, not a new EDL. */
export function beatFrame(doc: BeatGridDoc, index: number): number | null {
  const beat = doc.beats[index];
  return beat ? beat.frame : null;
}
