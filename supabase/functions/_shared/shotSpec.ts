// Per-cut shot spec. Derived from AVT sources, not a hand-kept document.
// Owner corrections with a timestamp win over older source entries.
// Conflicts between sources stay visible. UNSPECIFIED means no source stated it.

export const SHOT_SPEC_FORMAT = "avt.shot_spec";
export const SHOT_SPEC_VERSION = 1;
export const UNSPECIFIED = "UNSPECIFIED";
export const SHOT_SPEC_TOOL = "avt_shot_spec_get";
export const SHOT_SPEC_STATUSES = ["draft", "approved"] as const;
export type ShotSpecStatus = (typeof SHOT_SPEC_STATUSES)[number];

export const SHOT_SPEC_FIELDS = [
  "song_time",
  "frames",
  "section",
  "slot",
  "location",
  "cast",
  "action",
  "story_intent",
  "camera",
  "environment",
  "lighting",
  "vfx_layer_order",
  "model_route",
  "sources",
  "checklist",
  "status",
] as const;
export type ShotSpecField = (typeof SHOT_SPEC_FIELDS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SpecResult<T> = { ok: true; value: T } | { ok: false; error: string };

export type ChangeLogEntry = {
  who: string;
  when: string;
  why: string;
  field?: string;
};

export type FieldSource = {
  field: string;
  source: string;
  value: string;
};

export type FieldConflict = {
  field: string;
  entries: { source: string; value: string; when?: string }[];
  winner: string;
  reason: string;
};

export type CastMember = {
  entity_id: string;
  name: string;
  race: string;
  age: string;
  wardrobe: string;
  count: number | typeof UNSPECIFIED;
  notes: string;
};

export type LocationRef = {
  entity_id: string;
  set_id: string;
  name: string;
  notes: string;
};

export type CameraSpec = {
  angle: string;
  lens: string;
  height: string;
  move: string;
  directive?: string;
};

export type ModelRoute = {
  primary: string;
  backup: string;
  never: string[];
  notes: string;
  directive?: string;
};

export type ChecklistItem = { id: string; text: string; owner_correction?: boolean };

export type OwnerRule = {
  field: string;
  text: string;
  who: string;
  when: string;
};

export type ShotSpecDoc = {
  format: typeof SHOT_SPEC_FORMAT;
  format_version: number;
  project_id: string;
  shot_list_asset_id: string;
  shot_id: string | null;
  cut_number: number;
  slot: string;
  section: string;
  song_time: { in: string; out: string; in_seconds: number; out_seconds: number };
  frames: { in_frame: number; out_frame: number; fps: number };
  location: LocationRef[];
  cast: CastMember[];
  action: string;
  story_intent: string;
  camera: CameraSpec;
  environment: string;
  lighting: string;
  vfx_layer_order: string[];
  model_route: ModelRoute;
  sources: Record<string, string>;
  field_sources: FieldSource[];
  conflicts: FieldConflict[];
  checklist: ChecklistItem[];
  owner_rules: OwnerRule[];
  status: ShotSpecStatus;
};

export type OwnerCorrection = {
  cut_number: number;
  field: string;
  value: unknown;
  who: string;
  when: string;
  why: string;
  section?: string;
  shot_list_asset_id?: string;
  slot?: string;
  shot_id?: string;
  scope_project?: boolean;
};

export function correctionApplies(spec: ShotSpecDoc, correction: OwnerCorrection): boolean {
  if (!correction.scope_project && !correction.section && !correction.shot_list_asset_id && !correction.slot && !correction.shot_id) {
    return false;
  }
  if (correction.section && correction.section !== spec.section) return false;
  if (correction.shot_list_asset_id && correction.shot_list_asset_id !== spec.shot_list_asset_id) return false;
  if (correction.slot && correction.slot !== spec.slot) return false;
  if (correction.shot_id && correction.shot_id !== spec.shot_id) return false;
  return correction.cut_number === 0 || correction.cut_number === spec.cut_number;
}

function fail(error: string): SpecResult<never> {
  return { ok: false, error };
}

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

export function songClockToSeconds(clock: string): SpecResult<number> {
  const m = /^(\d+):(\d{2}(?:\.\d+)?)$/.exec(clock.trim());
  if (!m) return fail(`song time ${clock} is not m:ss.ss`);
  const minutes = Number(m[1]);
  const seconds = Number(m[2]);
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds) || seconds >= 60) {
    return fail(`song time ${clock} is not a real clock`);
  }
  return { ok: true, value: minutes * 60 + seconds };
}

export function framesFromSong(inSeconds: number, outSeconds: number, fps = 24) {
  return { in_frame: Math.round(inSeconds * fps), out_frame: Math.round(outSeconds * fps), fps };
}

export function parseChangeLogEntry(raw: unknown): SpecResult<ChangeLogEntry> {
  if (!isRecord(raw)) return fail("change log entry must be a record with who, when and why");
  if (typeof raw.who !== "string" || !raw.who.trim()) return fail("who is required");
  if (typeof raw.when !== "string" || !raw.when.trim()) return fail("when is required");
  if (typeof raw.why !== "string" || !raw.why.trim()) return fail("why is required");
  return {
    ok: true,
    value: {
      who: raw.who.trim(),
      when: raw.when.trim(),
      why: raw.why.trim(),
      field: typeof raw.field === "string" ? raw.field : undefined,
    },
  };
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hashSpec(spec: ShotSpecDoc): Promise<string> {
  const { conflicts: _c, field_sources: _f, ...rest } = spec;
  return sha256Hex(stableStringify(rest));
}

export function parseShotSpec(raw: unknown): SpecResult<ShotSpecDoc> {
  if (!isRecord(raw)) return fail("the spec must be a JSON record");
  if (!isUuid(raw.project_id)) return fail("project_id is required");
  if (!isUuid(raw.shot_list_asset_id)) return fail("shot_list_asset_id is required");
  if (typeof raw.cut_number !== "number" || !Number.isInteger(raw.cut_number) || raw.cut_number < 1) {
    return fail("cut_number is an integer from 1");
  }
  if (!isRecord(raw.song_time) || typeof raw.song_time.in !== "string" || typeof raw.song_time.out !== "string") {
    return fail("song_time needs in and out");
  }
  const inSec = songClockToSeconds(raw.song_time.in);
  if (!inSec.ok) return inSec;
  const outSec = songClockToSeconds(raw.song_time.out);
  if (!outSec.ok) return outSec;
  const fps = isRecord(raw.frames) && typeof raw.frames.fps === "number" ? raw.frames.fps : 24;
  const status = raw.status === "approved" ? "approved" : "draft";
  const camera = isRecord(raw.camera) ? raw.camera : {};
  const model = isRecord(raw.model_route) ? raw.model_route : {};
  return {
    ok: true,
    value: {
      format: SHOT_SPEC_FORMAT,
      format_version: SHOT_SPEC_VERSION,
      project_id: raw.project_id,
      shot_list_asset_id: raw.shot_list_asset_id,
      shot_id: typeof raw.shot_id === "string" && isUuid(raw.shot_id) ? raw.shot_id : null,
      cut_number: raw.cut_number,
      slot: typeof raw.slot === "string" && raw.slot.trim() ? raw.slot.trim() : UNSPECIFIED,
      section: typeof raw.section === "string" && raw.section.trim() ? raw.section.trim() : UNSPECIFIED,
      song_time: { in: raw.song_time.in, out: raw.song_time.out, in_seconds: inSec.value, out_seconds: outSec.value },
      frames: framesFromSong(inSec.value, outSec.value, fps),
      location: Array.isArray(raw.location) ? (raw.location as LocationRef[]) : [],
      cast: Array.isArray(raw.cast) ? (raw.cast as CastMember[]) : [],
      action: typeof raw.action === "string" && raw.action.trim() ? raw.action : UNSPECIFIED,
      story_intent: typeof raw.story_intent === "string" && raw.story_intent.trim() ? raw.story_intent : UNSPECIFIED,
      camera: {
        angle: typeof camera.angle === "string" ? camera.angle : UNSPECIFIED,
        lens: typeof camera.lens === "string" ? camera.lens : UNSPECIFIED,
        height: typeof camera.height === "string" ? camera.height : UNSPECIFIED,
        move: typeof camera.move === "string" ? camera.move : UNSPECIFIED,
        ...(typeof camera.directive === "string" ? { directive: camera.directive } : {}),
      },
      environment: typeof raw.environment === "string" && raw.environment.trim() ? raw.environment : UNSPECIFIED,
      lighting: typeof raw.lighting === "string" && raw.lighting.trim() ? raw.lighting : UNSPECIFIED,
      vfx_layer_order: Array.isArray(raw.vfx_layer_order) ? raw.vfx_layer_order.map(String) : [UNSPECIFIED],
      model_route: {
        primary: typeof model.primary === "string" ? model.primary : UNSPECIFIED,
        backup: typeof model.backup === "string" ? model.backup : UNSPECIFIED,
        never: Array.isArray(model.never) ? model.never.map(String) : [],
        notes: typeof model.notes === "string" ? model.notes : UNSPECIFIED,
        ...(typeof model.directive === "string" ? { directive: model.directive } : {}),
      },
      sources: isRecord(raw.sources) ? Object.fromEntries(Object.entries(raw.sources).map(([k, v]) => [k, String(v)])) : {},
      field_sources: Array.isArray(raw.field_sources) ? (raw.field_sources as FieldSource[]) : [],
      conflicts: Array.isArray(raw.conflicts) ? (raw.conflicts as FieldConflict[]) : [],
      checklist: Array.isArray(raw.checklist) ? (raw.checklist as ChecklistItem[]) : [],
      owner_rules: Array.isArray(raw.owner_rules) ? (raw.owner_rules as OwnerRule[]) : [],
      status,
    },
  };
}

export function applyCorrections(spec: ShotSpecDoc, corrections: OwnerCorrection[]): ShotSpecDoc {
  const mine = corrections
    .filter((c) => correctionApplies(spec, c))
    .slice()
    .sort((a, b) => a.when.localeCompare(b.when));
  let next = { ...spec, conflicts: [...spec.conflicts], field_sources: [...spec.field_sources] };
  for (const correction of mine) {
    const field = correction.field;
    const previous = fieldValue(next, field);
    const incoming = typeof correction.value === "string" ? correction.value : stableStringify(correction.value);
    if (previous && previous !== UNSPECIFIED && previous !== incoming) {
      next.conflicts.push({
        field,
        entries: [
          { source: next.sources[field] ?? "derived", value: previous },
          { source: `${correction.who} ${correction.when}`, value: incoming, when: correction.when },
        ],
        winner: incoming,
        reason: `Owner correction at ${correction.when} wins over the older entry.`,
      });
    }
    next = writeField(next, field, correction.value);
    if (typeof correction.value === "string" && isStructuredField(field)) {
      next = bindDirective(next, field, correction.value);
    }
    next.owner_rules = [...(next.owner_rules ?? []), { field, text: incoming, who: correction.who, when: correction.when }];
    next.sources = { ...next.sources, [field]: `${correction.who} ${correction.when}: ${correction.why}` };
    next.field_sources.push({ field, source: `${correction.who} ${correction.when}`, value: incoming });
  }
  return next;
}

function fieldValue(spec: ShotSpecDoc, field: string): string {
  const raw = (spec as unknown as Record<string, unknown>)[field];
  if (raw == null) return UNSPECIFIED;
  return typeof raw === "string" ? raw : stableStringify(raw);
}

function isStructuredField(field: string): boolean {
  return field === "camera" || field === "model_route" || field === "cast" || field === "location" || field === "song_time" || field === "frames" || field === "vfx_layer_order";
}

function bindDirective(spec: ShotSpecDoc, field: string, text: string): ShotSpecDoc {
  if (field === "camera") return { ...spec, camera: { ...spec.camera, directive: text } };
  if (field === "model_route") return { ...spec, model_route: { ...spec.model_route, directive: text } };
  if (field === "song_time" || field === "frames") return writeField(spec, field, text);
  return spec;
}

function songTimeFromCorrection(value: unknown): ShotSpecDoc["song_time"] | null {
  if (isRecord(value) && typeof value.in === "string" && typeof value.out === "string") {
    const inSec = songClockToSeconds(value.in);
    const outSec = songClockToSeconds(value.out);
    if (!inSec.ok || !outSec.ok || outSec.value < inSec.value) return null;
    return { in: value.in, out: value.out, in_seconds: inSec.value, out_seconds: outSec.value };
  }
  if (typeof value !== "string") return null;
  const match = /(\d+:\d{2}(?:\.\d+)?)\s*(?:[-–]|to)\s*(\d+:\d{2}(?:\.\d+)?)/i.exec(value);
  if (!match) return null;
  const inSec = songClockToSeconds(match[1]);
  const outSec = songClockToSeconds(match[2]);
  if (!inSec.ok || !outSec.ok || outSec.value < inSec.value) return null;
  return { in: match[1], out: match[2], in_seconds: inSec.value, out_seconds: outSec.value };
}

function writeField(spec: ShotSpecDoc, field: string, value: unknown): ShotSpecDoc {
  if (field === "action" || field === "story_intent" || field === "environment" || field === "lighting" || field === "slot" || field === "section") {
    return { ...spec, [field]: typeof value === "string" ? value : stableStringify(value) };
  }
  if (field === "song_time") {
    const song = songTimeFromCorrection(value);
    if (!song) return spec;
    return { ...spec, song_time: song, frames: framesFromSong(song.in_seconds, song.out_seconds, spec.frames.fps) };
  }
  if (field === "frames" && isRecord(value)) {
    const fps = typeof value.fps === "number" && Number.isFinite(value.fps) && value.fps > 0 ? value.fps : spec.frames.fps;
    const inFrame = typeof value.in_frame === "number" && Number.isFinite(value.in_frame) ? value.in_frame : spec.frames.in_frame;
    const outFrame = typeof value.out_frame === "number" && Number.isFinite(value.out_frame) ? value.out_frame : spec.frames.out_frame;
    return { ...spec, frames: { in_frame: inFrame, out_frame: outFrame, fps } };
  }
  if (field === "frames" && typeof value === "string") {
    const match = /(\d+)\s*[-–]\s*(\d+)/.exec(value);
    if (!match) return spec;
    return { ...spec, frames: { in_frame: Number(match[1]), out_frame: Number(match[2]), fps: spec.frames.fps } };
  }
  if (field === "camera" && isRecord(value)) {
    return {
      ...spec,
      camera: {
        angle: typeof value.angle === "string" ? value.angle : spec.camera.angle,
        lens: typeof value.lens === "string" ? value.lens : spec.camera.lens,
        height: typeof value.height === "string" ? value.height : spec.camera.height,
        move: typeof value.move === "string" ? value.move : spec.camera.move,
        ...(typeof value.directive === "string" ? { directive: value.directive } : spec.camera.directive ? { directive: spec.camera.directive } : {}),
      },
    };
  }
  if (field === "cast" && Array.isArray(value)) return { ...spec, cast: value as CastMember[] };
  if (field === "location" && Array.isArray(value)) return { ...spec, location: value as LocationRef[] };
  if (field === "model_route" && isRecord(value)) {
    return {
      ...spec,
      model_route: {
        primary: typeof value.primary === "string" ? value.primary : spec.model_route.primary,
        backup: typeof value.backup === "string" ? value.backup : spec.model_route.backup,
        never: Array.isArray(value.never) ? value.never.map(String) : spec.model_route.never,
        notes: typeof value.notes === "string" ? value.notes : spec.model_route.notes,
      },
    };
  }
  if (field === "checklist" && Array.isArray(value)) return { ...spec, checklist: value as ChecklistItem[] };
  return spec;
}

export function planReview(args: {
  spec: ShotSpecDoc;
  clip_asset_id: unknown;
  items: unknown;
  notes: unknown;
  change: unknown;
}): SpecResult<{ clip_asset_id: string; items: { id: string; result: "pass" | "fail"; notes: string }[]; notes: string; overall: "pass" | "fail"; change: ChangeLogEntry }> {
  if (!isUuid(args.clip_asset_id)) return fail("clip_asset_id is the render or clip asset id");
  const logged = parseChangeLogEntry(args.change);
  if (!logged.ok) return logged;
  if (!Array.isArray(args.items) || args.items.length === 0) return fail("items is a list of checklist results");
  const byId = new Map(args.spec.checklist.map((item) => [item.id, item]));
  const items: { id: string; result: "pass" | "fail"; notes: string }[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < args.items.length; i++) {
    const row = args.items[i];
    if (!isRecord(row) || typeof row.id !== "string") return fail(`items[${i}] needs an id`);
    if (!byId.has(row.id)) return fail(`items[${i}].id ${row.id} is not on this cut's checklist`);
    if (seen.has(row.id)) return fail(`items[${i}].id ${row.id} is repeated`);
    seen.add(row.id);
    if (row.result !== "pass" && row.result !== "fail") return fail(`items[${i}].result is pass or fail`);
    items.push({ id: row.id, result: row.result, notes: typeof row.notes === "string" ? row.notes : "" });
  }
  const missing = args.spec.checklist.filter((item) => !seen.has(item.id)).map((item) => item.id);
  if (missing.length) return fail(`review is missing checklist items: ${missing.join(", ")}`);
  const missingOwner = args.spec.checklist.filter((item) => item.owner_correction && !seen.has(item.id)).map((item) => item.id);
  const overall = items.every((item) => item.result === "pass") ? "pass" : "fail";
  if (overall === "pass" && missingOwner.length) {
    return fail(`a pass needs every owner-correction checklist item: ${missingOwner.join(", ")}`);
  }
  return {
    ok: true,
    value: {
      clip_asset_id: args.clip_asset_id,
      items,
      notes: typeof args.notes === "string" ? args.notes : "",
      overall,
      change: logged.value,
    },
  };
}

export const SPEC_GATE_ERROR = "shot_spec_required";

export function specGateMessage(detail: string): string {
  return `SHOT_SPEC_REQUIRED: ${detail} Call ${SHOT_SPEC_TOOL} for this shot, then pass shot_spec_id and shot_spec_hash from that answer. A stale spec is refused. Nothing was sent.`;
}
