import { FORMAT_REMAKE, FORMAT_REMAKE_VERSION, FORMAT_ROLES, type FormatRemakeResult, type FormatRole } from "./types";

const ROLE_WORDS: Record<string, FormatRole> = {
  hook: "hook",
  build: "build",
  "climbing number": "build",
  climbing: "build",
  turn: "turn",
  ending: "ending",
};

function fail(error: string): FormatRemakeResult<never> {
  return { ok: false, error };
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Seconds, or m:ss. */
export function parseClock(raw: string): number | null {
  const text = raw.trim();
  const clock = text.match(/^(\d+):(\d+(?:\.\d+)?)$/);
  if (clock) {
    const minutes = Number(clock[1]);
    const seconds = Number(clock[2]);
    if (seconds >= 60) return null;
    return round3(minutes * 60 + seconds);
  }
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  return round3(value);
}

export type OutlineBeat = { role: FormatRole; startSeconds: number; endSeconds: number };

/**
 * One beat per line: `0-2 hook`, `0.5–6.0 climbing number`, `00:00-00:02 turn`.
 * A JSON object `{ "beats": [{ "role", "startSeconds", "endSeconds" }] }` is accepted too.
 */
export function parseOutline(text: string): FormatRemakeResult<OutlineBeat[]> {
  const trimmed = text.trim();
  if (!trimmed) return fail("outline is empty");
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return parseOutlineJson(trimmed);
  const lines = trimmed.split(/\n/).map((line) => line.trim()).filter(Boolean);
  const beats: OutlineBeat[] = [];
  for (const line of lines) {
    const match = line.match(
      /^(\d+(?::\d+(?:\.\d+)?)?(?:\.\d+)?)\s*[-–—]\s*(\d+(?::\d+(?:\.\d+)?)?(?:\.\d+)?)\s+([a-z][a-z ]*[a-z])\b/i,
    );
    if (!match) return fail(`could not read a beat from "${line}"`);
    const startSeconds = parseClock(match[1]);
    const endSeconds = parseClock(match[2]);
    if (startSeconds === null || endSeconds === null) return fail(`bad timing in "${line}"`);
    const role = ROLE_WORDS[match[3].toLowerCase().replace(/\s+/g, " ")];
    if (!role) return fail(`"${match[3]}" is not hook, build, climbing number, turn, or ending`);
    beats.push({ role, startSeconds, endSeconds });
  }
  return validateOutlineBeats(beats);
}

function parseOutlineJson(text: string): FormatRemakeResult<OutlineBeat[]> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail("outline JSON did not parse");
  }
  const body = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? (raw as { beats?: unknown }).beats : raw;
  if (!Array.isArray(body)) return fail("outline JSON needs a beats array");
  const beats: OutlineBeat[] = [];
  for (const item of body) {
    if (!item || typeof item !== "object") return fail("each outline beat must be an object");
    const row = item as { role?: unknown; startSeconds?: unknown; endSeconds?: unknown };
    if (typeof row.role !== "string" || !FORMAT_ROLES.includes(row.role as FormatRole)) {
      return fail("each outline beat needs a role of hook, build, turn, or ending");
    }
    if (typeof row.startSeconds !== "number" || typeof row.endSeconds !== "number") {
      return fail("each outline beat needs startSeconds and endSeconds");
    }
    beats.push({ role: row.role as FormatRole, startSeconds: round3(row.startSeconds), endSeconds: round3(row.endSeconds) });
  }
  return validateOutlineBeats(beats);
}

export function validateOutlineBeats(beats: OutlineBeat[]): FormatRemakeResult<OutlineBeat[]> {
  if (beats.length !== FORMAT_ROLES.length) return fail("a format map needs exactly four beats: hook, build, turn, ending");
  for (let index = 0; index < FORMAT_ROLES.length; index += 1) {
    const beat = beats[index];
    if (beat.role !== FORMAT_ROLES[index]) {
      return fail(`beat ${index + 1} must be ${FORMAT_ROLES[index]}`);
    }
    if (!(beat.startSeconds >= 0) || !(beat.endSeconds > beat.startSeconds)) {
      return fail(`${beat.role} needs a start before its end`);
    }
    if (index === 0 && beat.startSeconds !== 0) return fail("the hook has to start at 0");
    if (index > 0 && Math.abs(beat.startSeconds - beats[index - 1].endSeconds) > 0.001) {
      return fail(`${beat.role} has to start where ${beats[index - 1].role} ends`);
    }
  }
  return { ok: true, value: beats };
}

export function isFormatRemakeDocument(raw: unknown): boolean {
  return Boolean(raw && typeof raw === "object" && (raw as { format?: unknown }).format === FORMAT_REMAKE && (raw as { format_version?: unknown }).format_version === FORMAT_REMAKE_VERSION);
}
