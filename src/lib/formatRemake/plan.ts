import { FORMAT_SHOT_LIST, FORMAT_VERSION, parseShotList, type ShotListDoc, type ShotSlot } from "../../../supabase/functions/_shared/assetFormats.ts";
import { parseOutline, round3, validateOutlineBeats, type OutlineBeat } from "./parse";
import { CU_PROVENANCE, estimateBeatCu, remainingAfter } from "./rates";
import {
  FORMAT_REMAKE,
  FORMAT_REMAKE_MODE,
  FORMAT_REMAKE_VERSION,
  FORMAT_ROLES,
  ROLE_LABEL,
  STARTER_MONTHLY_CU,
  type AnalysisPath,
  type ClipTier,
  type DurationSource,
  type FormatBeat,
  type FormatMap,
  type FormatRemakeInput,
  type FormatRemakePlan,
  type FormatRemakeResult,
  type FormatRole,
  type ScenarioOptIn,
  type ScenarioSpendRequest,
  type SpendCommit,
  type SpendConfirm,
  type StoredSection,
} from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_REEL_SECONDS = 300;
const MIN_SNAP_GAP = 0.25;

const ANALYSIS_CALLS: Record<AnalysisPath, readonly string[]> = {
  outline: ["Pasted timings only. The reference link is not fetched. No audio read. No Scenario. $0."],
  song_sections: [
    "song_analyses.sections_json already stored on the project (the song analysis card, Web Audio, $0). No new detector. The reference link is not fetched. No Scenario.",
  ],
  beat_grid: [
    "song_analyses.beat_map_json already stored on the project (the song analysis card or scripts/asset-store/beat_grid.py, $0). Boundaries snap to those musical beats. No new detector. The reference link is not fetched. No Scenario.",
  ],
  equal_quarters: [
    "Duration only, split into four equal parts. No beat detector. The reference link is not fetched. No Scenario. $0.",
  ],
};

function fail(error: string): FormatRemakeResult<never> {
  return { ok: false, error };
}

export function beatId(role: FormatRole): string {
  return `fr0${FORMAT_ROLES.indexOf(role) + 1}-${role}`;
}

function off(): ScenarioOptIn {
  return { image: false, clip: false, sound: false };
}

function readOptIn(raw: Partial<ScenarioOptIn> | undefined, role: FormatRole): FormatRemakeResult<ScenarioOptIn> {
  const opt = off();
  if (!raw) return { ok: true, value: opt };
  for (const key of ["image", "clip", "sound"] as const) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] !== "boolean") return fail(`${role} Scenario ${key} must be true or false`);
    opt[key] = raw[key];
  }
  return { ok: true, value: opt };
}

function ideaOf(input: FormatRemakeInput): FormatRemakeResult<string> {
  const idea = input.idea?.trim() ?? "";
  const title = input.trackTitle?.trim() ?? "";
  if (idea.length > 280) return fail("the idea has to be one line (280 characters)");
  if (title.length > 120) return fail("the track title is too long");
  if (idea) return { ok: true, value: idea };
  if (title) return { ok: true, value: `his track ${title}` };
  if (input.trackAssetId) return { ok: true, value: "his track" };
  return fail("add a one-line idea or a track");
}

function referenceOf(input: FormatRemakeInput): FormatRemakeResult<FormatRemakeInput["reference"]> {
  if (input.reference.kind === "link") {
    const url = input.reference.url.trim();
    if (url.length === 0 || url.length > 2000) return fail("the reference link is missing");
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return fail("the reference link is not a URL");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return fail("the reference link has to be http or https");
    return { ok: true, value: { kind: "link", url } };
  }
  const base = input.reference.fileName.trim().split(/[/\\]/).pop() ?? "";
  if (!base || base.length > 180) return fail("the upload needs a file name");
  return { ok: true, value: { kind: "upload", fileName: base } };
}

function durationCalls(path: AnalysisPath, source: DurationSource | undefined): readonly string[] {
  const calls = [...ANALYSIS_CALLS[path]];
  if (source === "file_metadata") {
    calls.push("Duration read from the file in the browser (media element metadata). The file is not uploaded. $0.");
  }
  return calls;
}

function snapToBeats(duration: number, beatTimes: number[]): OutlineBeat[] | null {
  const times = beatTimes.filter((t) => Number.isFinite(t) && t >= 0 && t <= duration);
  if (times.length < 8) return null;
  const targets = [0, duration * 0.15, duration * 0.55, duration * 0.8, duration];
  const bounds = targets.map((target, index) => {
    if (index === 0) return 0;
    if (index === targets.length - 1) return duration;
    let best = times[0];
    let bestDist = Math.abs(times[0] - target);
    for (const time of times) {
      const dist = Math.abs(time - target);
      if (dist < bestDist) {
        best = time;
        bestDist = dist;
      }
    }
    return round3(best);
  });
  bounds[0] = 0;
  bounds[bounds.length - 1] = round3(duration);
  for (let index = 1; index < bounds.length; index += 1) {
    if (bounds[index] - bounds[index - 1] < MIN_SNAP_GAP) return null;
  }
  return FORMAT_ROLES.map((role, index) => ({
    role,
    startSeconds: bounds[index],
    endSeconds: bounds[index + 1],
  }));
}

const SECTION_ROLE: { role: FormatRole; pattern: RegExp }[] = [
  { role: "hook", pattern: /hook|intro|open/i },
  { role: "build", pattern: /build|verse|climb|riser|pre-?chorus|pre\b/i },
  { role: "turn", pattern: /turn|drop|chorus|bridge|twist/i },
  { role: "ending", pattern: /end|outro|close|payoff/i },
];

function roleFromSectionName(name: string): FormatRole | null {
  for (const entry of SECTION_ROLE) {
    if (entry.pattern.test(name)) return entry.role;
  }
  return null;
}

function sectionsToBeats(sections: StoredSection[], duration: number): OutlineBeat[] | null {
  const spans: Partial<Record<FormatRole, { start: number; end: number }>> = {};
  for (const section of sections) {
    if (typeof section.name !== "string" || !Number.isFinite(section.start) || !Number.isFinite(section.end)) continue;
    const role = roleFromSectionName(section.name);
    if (!role) continue;
    const start = round3(section.start);
    const end = round3(section.end);
    const current = spans[role];
    spans[role] = current
      ? { start: Math.min(current.start, start), end: Math.max(current.end, end) }
      : { start, end };
  }
  const beats: OutlineBeat[] = [];
  for (const role of FORMAT_ROLES) {
    const span = spans[role];
    if (!span) return null;
    beats.push({ role, startSeconds: span.start, endSeconds: span.end });
  }
  const checked = validateOutlineBeats(beats);
  if (!checked.ok) return null;
  if (Math.abs(beats[beats.length - 1].endSeconds - duration) > 0.05) return null;
  return checked.value;
}

function equalQuarters(duration: number): OutlineBeat[] {
  return FORMAT_ROLES.map((role, index) => ({
    role,
    startSeconds: round3((duration * index) / 4),
    endSeconds: round3((duration * (index + 1)) / 4),
  }));
}

function structureOf(input: FormatRemakeInput, durationHint: number | undefined): FormatRemakeResult<{ beats: OutlineBeat[]; path: AnalysisPath; duration: number; source: DurationSource }> {
  const outline = input.outline?.trim() ?? "";
  if (outline) {
    const parsed = parseOutline(outline);
    if (!parsed.ok) return parsed;
    const duration = parsed.value[parsed.value.length - 1].endSeconds;
    if (duration > MAX_REEL_SECONDS) return fail("format remake is for a short reel (5 minutes or less)");
    if (durationHint !== undefined && Math.abs(durationHint - duration) > 0.05) {
      return fail(`the outline ends at ${duration}s and the duration says ${durationHint}s`);
    }
    return { ok: true, value: { beats: parsed.value, path: "outline", duration, source: "outline" } };
  }
  if (durationHint === undefined || !(durationHint > 0)) {
    return fail("add a duration, paste the four timings, or use a stored song analysis");
  }
  if (durationHint > MAX_REEL_SECONDS) return fail("format remake is for a short reel (5 minutes or less)");
  const duration = round3(durationHint);
  const source: DurationSource = input.durationSource ?? "typed";
  const fromSections = input.sections?.length ? sectionsToBeats(input.sections, duration) : null;
  if (fromSections) return { ok: true, value: { beats: fromSections, path: "song_sections", duration, source } };
  const fromBeats = input.beatTimes?.length ? snapToBeats(duration, input.beatTimes) : null;
  if (fromBeats) return { ok: true, value: { beats: fromBeats, path: "beat_grid", duration, source } };
  return { ok: true, value: { beats: equalQuarters(duration), path: "equal_quarters", duration, source } };
}

function climbLabel(start: number, end: number, beatTimes: number[] | undefined): string {
  const hits = (beatTimes ?? []).filter((t) => t >= start && t < end);
  const count = hits.length >= 2 ? Math.min(12, hits.length) : 3;
  return `1–${count}`;
}

function lineFor(role: FormatRole, idea: string, climb: string | null, clip: boolean): string {
  const own = clip ? "Cutaway only. No generated likeness." : "His own performance footage.";
  if (role === "hook") return `Hook: open on ${idea}. ${own}`;
  if (role === "build") return `Climbing number ${climb}: ${idea}. ${own}`;
  if (role === "turn") return `Turn: the twist of ${idea}. ${own}`;
  return `Ending: land ${idea}. ${own}`;
}

function framesFor(beats: OutlineBeat[], fps: number): { inFrame: number; outFrame: number; length: number }[] {
  const rows = beats.map((beat) => ({
    inFrame: Math.round(beat.startSeconds * fps),
    outFrame: Math.round(beat.endSeconds * fps),
  }));
  for (let index = 0; index < rows.length; index += 1) {
    if (index > 0 && rows[index].inFrame < rows[index - 1].outFrame) rows[index].inFrame = rows[index - 1].outFrame;
    if (rows[index].outFrame <= rows[index].inFrame) rows[index].outFrame = rows[index].inFrame + 1;
  }
  return rows.map((row) => ({ ...row, length: row.outFrame - row.inFrame }));
}

/**
 * Build the format map, the avt.shot_list, the apply payload, and the CU estimate.
 * Synchronous. Does not fetch the reference, read audio, or call Scenario.
 */
export function planFormatRemake(input: FormatRemakeInput): FormatRemakeResult<FormatRemakePlan> {
  if (typeof input.projectId !== "string" || !UUID.test(input.projectId)) return fail("project_id must be a uuid");
  const reference = referenceOf(input);
  if (!reference.ok) return reference;
  const idea = ideaOf(input);
  if (!idea.ok) return idea;
  if (input.trackAssetId !== undefined && input.trackAssetId !== "" && !UUID.test(input.trackAssetId)) {
    return fail("track asset id must be a uuid");
  }
  const fps = input.fps === undefined ? 24 : input.fps;
  if (typeof fps !== "number" || !(fps > 0) || fps > 120) return fail("fps must be between 0 and 120");
  const tier: ClipTier = input.clipTier ?? "draft_480p";
  if (tier !== "draft_480p" && tier !== "p720" && tier !== "p1080") return fail("clip tier must be draft_480p, p720, or p1080");
  let spentCu: number | null = null;
  if (input.spentCu !== undefined) {
    if (typeof input.spentCu !== "number" || !Number.isInteger(input.spentCu) || input.spentCu < 0) {
      return fail("spent CU must be a whole number, 0 or more");
    }
    spentCu = input.spentCu;
  }
  const variation = (input.variationName ?? "Format Remake").trim();
  if (!variation || variation.length > 120) return fail("variation name is required");

  const opts: Record<FormatRole, ScenarioOptIn> = { hook: off(), build: off(), turn: off(), ending: off() };
  for (const role of FORMAT_ROLES) {
    const read = readOptIn(input.scenario?.[role], role);
    if (!read.ok) return read;
    opts[role] = read.value;
  }

  const durationHint = input.durationSeconds === undefined ? undefined : input.durationSeconds;
  if (durationHint !== undefined && (typeof durationHint !== "number" || !Number.isFinite(durationHint))) {
    return fail("duration must be a number of seconds");
  }
  const structure = structureOf(input, durationHint);
  if (!structure.ok) return structure;

  const frames = framesFor(structure.value.beats, fps);
  const beats: FormatBeat[] = structure.value.beats.map((beat) => {
    const opt = opts[beat.role];
    const climb = beat.role === "build" ? climbLabel(beat.startSeconds, beat.endSeconds, input.beatTimes) : null;
    return {
      id: beatId(beat.role),
      role: beat.role,
      label: ROLE_LABEL[beat.role],
      startSeconds: beat.startSeconds,
      endSeconds: beat.endSeconds,
      climb,
      line: lineFor(beat.role, idea.value, climb, opt.clip),
      source: opt.clip ? "scenario_clip" : "own_performance",
      scenario: opt,
    };
  });

  const map: FormatMap = {
    format: FORMAT_REMAKE,
    format_version: FORMAT_REMAKE_VERSION,
    reference: reference.value,
    idea: input.idea?.trim() ? input.idea.trim() : null,
    trackTitle: input.trackTitle?.trim() ? input.trackTitle.trim() : null,
    durationSeconds: structure.value.duration,
    fps,
    analysis: {
      path: structure.value.path,
      calls: durationCalls(structure.value.path, structure.value.source),
      costUsd: 0,
    },
    beats,
  };

  const slots: ShotSlot[] = beats.map((beat, index) => {
    const frame = frames[index];
    const rules = beat.scenario.clip ? ["SCENARIO_CLIP", "NO_LIKENESS"] : ["OWN_FOOTAGE"];
    if (beat.scenario.image) rules.push("SCENARIO_IMAGE");
    if (beat.scenario.sound) rules.push("SCENARIO_SOUND");
    const sourceBits: string[] = [beat.source];
    if (beat.scenario.image) sourceBits.push("scenario_image");
    if (beat.scenario.sound) sourceBits.push("scenario_sound");
    return {
      slot: beat.id,
      length_frames: frame.length,
      subject: beat.scenario.clip ? "no_fendi" : "fendi_performance",
      wardrobe_swap: false,
      rules,
      status: "open",
      approver: null,
      in_frame: frame.inFrame,
      out_frame: frame.outFrame,
      section: beat.label,
      story: beat.line,
      on_screen: beat.line,
      camera: beat.scenario.clip ? "cutaway, no person generated" : "locked on his performance",
      move: "hold",
      source: sourceBits.join("+"),
      made_by: "format_remake",
    };
  });

  const shotList: ShotListDoc = {
    format: FORMAT_SHOT_LIST,
    format_version: FORMAT_VERSION,
    project_id: input.projectId,
    slots,
  };
  const parsed = parseShotList(shotList);
  if (!parsed.ok) return fail(parsed.error);

  const lines = beats.map((beat) => {
    const cu = estimateBeatCu(beat.endSeconds - beat.startSeconds, beat.scenario, tier);
    return { beatId: beat.id, role: beat.role, ...cu };
  });
  const totalCu = lines.reduce((sum, line) => sum + line.totalCu, 0);
  const balance = remainingAfter(totalCu, spentCu);

  const plan: FormatRemakePlan = {
    map,
    shotList: parsed.value,
    apply: {
      project_id: input.projectId,
      variation_name: variation,
      document: parsed.value,
      fps,
      make_active: false,
    },
    estimate: {
      lines,
      totalCu,
      allowanceCu: STARTER_MONTHLY_CU,
      plan: "starter",
      spentCu,
      remainingCu: balance.remainingCu,
      overAllowance: balance.overAllowance,
      provenance: CU_PROVENANCE,
    },
  };
  return { ok: true, value: plan };
}

export function scenarioRequest(plan: FormatRemakePlan): ScenarioSpendRequest {
  return {
    mode: FORMAT_REMAKE_MODE,
    projectId: plan.apply.project_id,
    totalCu: plan.estimate.totalCu,
    beats: plan.map.beats.map((beat) => ({
      id: beat.id,
      role: beat.role,
      image: beat.scenario.image,
      clip: beat.scenario.clip,
      sound: beat.scenario.sound,
      estimatedCu: plan.estimate.lines.find((line) => line.beatId === beat.id)?.totalCu ?? 0,
    })),
  };
}

/**
 * The only function that may invoke a Scenario caller.
 * It invokes one only when the estimated total is above 0 and confirm.totalCu matches that total.
 * With no caller — the case the screen uses — it sends nothing, even after confirm.
 * This function itself performs no I/O.
 */
export function commitScenarioSpend(
  plan: FormatRemakePlan,
  confirm: SpendConfirm | null | undefined,
  caller?: (request: ScenarioSpendRequest) => void,
): SpendCommit {
  if (plan.estimate.totalCu === 0) {
    return { ok: true, called: false, reason: "no Scenario opt-in; every beat stays on his own footage" };
  }
  if (!confirm || confirm.confirmed !== true || confirm.totalCu !== plan.estimate.totalCu) {
    return { ok: false, called: false, error: "Scenario spend needs an explicit confirm of this run's total CU" };
  }
  const request = scenarioRequest(plan);
  if (typeof caller !== "function") {
    return {
      ok: true,
      called: false,
      request,
      reason: "confirmed, and nothing was sent — AVT has no Scenario generation caller on this mode",
    };
  }
  caller(request);
  return { ok: true, called: true, request, reason: "the injected caller ran; this function did not perform I/O" };
}

/** Read a song_analyses row the project already has. Drops malformed entries. Does not fetch. */
export function readStoredAnalysis(raw: unknown): {
  sections: StoredSection[];
  beatTimes: number[];
  durationSeconds: number | null;
  bpm: number | null;
} {
  const row = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const sections: StoredSection[] = [];
  if (Array.isArray(row.sections_json)) {
    for (const item of row.sections_json) {
      if (!item || typeof item !== "object") continue;
      const section = item as { name?: unknown; start?: unknown; end?: unknown };
      if (typeof section.name !== "string" || typeof section.start !== "number" || typeof section.end !== "number") continue;
      sections.push({ name: section.name, start: section.start, end: section.end });
    }
  }
  const beatTimes: number[] = [];
  if (Array.isArray(row.beat_map_json)) {
    for (const item of row.beat_map_json) {
      if (!item || typeof item !== "object") continue;
      const beat = item as { t?: unknown };
      if (typeof beat.t === "number" && Number.isFinite(beat.t)) beatTimes.push(beat.t);
    }
  }
  return {
    sections,
    beatTimes,
    durationSeconds: typeof row.duration_seconds === "number" && row.duration_seconds > 0 ? row.duration_seconds : null,
    bpm: typeof row.bpm === "number" ? row.bpm : null,
  };
}
