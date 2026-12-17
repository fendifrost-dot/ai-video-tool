// What elevenlabs-audio may send, and how its answers are read. Pure: no Deno, no network.
// Contracts read from the ElevenLabs API reference on 17 Dec 2026.

export const ELEVEN_BASE = "https://api.elevenlabs.io";

/** One read of a voiceover. eleven_v3 takes 5,000 characters; longer reads are sent in parts. */
export const MAX_SPEECH_CHARS = 5000;
export const MAX_SOUND_CHARS = 1000;
export const SOUND_MIN_SECONDS = 0.5;
export const SOUND_MAX_SECONDS = 30;
/** eleven_text_to_sound_v2 is the API's default and is removed on 1 March 2027, so v3 is always named. */
export const SOUND_MODEL = "eleven_text_to_sound_v3";
/** Used only when a caller names no model. The page names the one picked from the account's own list. */
export const DEFAULT_SPEECH_MODEL = "eleven_multilingual_v2";

/** 128 works on every plan. 192 needs Creator or above. The WAV rate's plan is not stated by ElevenLabs. */
export const OUTPUT_FORMATS = {
  mp3_44100_128: { ext: "mp3", mime: "audio/mpeg", kbps: 128 },
  mp3_44100_192: { ext: "mp3", mime: "audio/mpeg", kbps: 192 },
  wav_48000: { ext: "wav", mime: "audio/wav", kbps: null },
} as const;
export type OutputFormat = keyof typeof OUTPUT_FORMATS;

export type AudioBody = {
  /** status: key check and credits. voices: the account's voices and speech models. speak: a voiceover. sound: a sound effect. */
  action: "status" | "voices" | "speak" | "sound";
  /** speak and sound: the project the file is saved in. */
  projectId?: string;
  /** speak: the words (5,000 characters). sound: what it should sound like (1,000 characters). */
  text?: string;
  /** speak: a voice_id from action "voices". */
  voiceId?: string;
  voiceName?: string;
  /** speak: a model_id from action "voices". Default eleven_multilingual_v2. */
  modelId?: string;
  /** speak: 0 (most expressive) to 1 (most even). Absent = the voice's own setting. */
  stability?: number;
  /** speak: 0.7 to 1.2. Absent = the voice's own setting. */
  speed?: number;
  /** sound: 0.5 to 30 seconds. Absent = ElevenLabs picks the length from the description. */
  durationSeconds?: number;
  /** sound: a seamless loop (room tone, rain). */
  loop?: boolean;
  /** sound: 0 to 1, how closely it follows the description. Default 0.3. */
  promptInfluence?: number;
  outputFormat?: OutputFormat;
  /** A name for the file. */
  label?: string;
  /** Answer with the request and send nothing. */
  dryRun?: boolean;
};

export type AudioKind = "voiceover" | "sound_effect";
export type AudioPlan = {
  kind: AudioKind;
  projectId: string;
  text: string;
  label: string;
  model: string;
  voiceId: string | null;
  voiceName: string | null;
  format: OutputFormat;
  /** Path and query under ELEVEN_BASE. */
  path: string;
  request: Record<string, unknown>;
  dryRun: boolean;
};
export type Planned = { ok: true; plan: AudioPlan } | { ok: false; error: string; detail: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** These go into a URL path or a JSON field; nothing that could change the path is let through. */
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

const bad = (error: string, detail: string): Planned => ({
  ok: false,
  error,
  detail: `${detail} Nothing was sent.`,
});
const trimmed = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** undefined when absent, null when present and out of range. */
function within(v: unknown, min: number, max: number): number | undefined | null {
  if (v === undefined || v === null) return undefined;
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;
}

export function planAudio(raw: unknown): Planned {
  const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (body.action !== "speak" && body.action !== "sound")
    return bad("unknown_action", "action is status, voices, speak or sound.");
  const projectId = trimmed(body.projectId);
  if (!UUID_RE.test(projectId))
    return bad("bad_project_id", "projectId is the project the file is saved in.");
  const text = trimmed(body.text);
  if (!text)
    return bad(
      "no_text",
      body.action === "speak" ? "Write the words to be spoken." : "Describe the sound.",
    );
  const format = (body.outputFormat ?? "mp3_44100_128") as OutputFormat;
  if (!Object.prototype.hasOwnProperty.call(OUTPUT_FORMATS, format))
    return bad("bad_format", `outputFormat is one of ${Object.keys(OUTPUT_FORMATS).join(", ")}.`);
  const label = (trimmed(body.label) || text.replace(/\s+/g, " ")).slice(0, 60);
  const common = { projectId, text, label, format, dryRun: body.dryRun === true };

  if (body.action === "sound") {
    if (text.length > MAX_SOUND_CHARS)
      return bad(
        "text_too_long",
        `A sound description is at most ${MAX_SOUND_CHARS} characters; this is ${text.length}.`,
      );
    const seconds = within(body.durationSeconds, SOUND_MIN_SECONDS, SOUND_MAX_SECONDS);
    if (seconds === null)
      return bad(
        "bad_duration",
        `A sound effect is ${SOUND_MIN_SECONDS} to ${SOUND_MAX_SECONDS} seconds.`,
      );
    const influence = within(body.promptInfluence, 0, 1);
    if (influence === null) return bad("bad_prompt_influence", "promptInfluence is 0 to 1.");
    return {
      ok: true,
      plan: {
        ...common,
        kind: "sound_effect",
        model: SOUND_MODEL,
        voiceId: null,
        voiceName: null,
        path: `/v1/sound-generation?output_format=${format}`,
        request: {
          text,
          model_id: SOUND_MODEL,
          loop: body.loop === true,
          ...(seconds === undefined ? {} : { duration_seconds: seconds }),
          ...(influence === undefined ? {} : { prompt_influence: influence }),
        },
      },
    };
  }

  if (text.length > MAX_SPEECH_CHARS)
    return bad(
      "text_too_long",
      `One voiceover is at most ${MAX_SPEECH_CHARS} characters; this is ${text.length}. Split it into parts.`,
    );
  const voiceId = trimmed(body.voiceId);
  if (!ID_RE.test(voiceId))
    return bad("bad_voice", 'Pick a voice (a voice_id from action "voices").');
  const model = trimmed(body.modelId) || DEFAULT_SPEECH_MODEL;
  if (!ID_RE.test(model)) return bad("bad_model", 'modelId is a model_id from action "voices".');
  const stability = within(body.stability, 0, 1);
  if (stability === null) return bad("bad_stability", "stability is 0 to 1.");
  const speed = within(body.speed, 0.7, 1.2);
  if (speed === null) return bad("bad_speed", "speed is 0.7 to 1.2.");
  const settings = {
    ...(stability === undefined ? {} : { stability }),
    ...(speed === undefined ? {} : { speed }),
  };
  return {
    ok: true,
    plan: {
      ...common,
      kind: "voiceover",
      model,
      voiceId,
      voiceName: trimmed(body.voiceName).slice(0, 80) || null,
      path: `/v1/text-to-speech/${voiceId}?output_format=${format}`,
      request: {
        text,
        model_id: model,
        ...(Object.keys(settings).length ? { voice_settings: settings } : {}),
      },
    },
  };
}

/** The reason inside an ElevenLabs refusal: {detail:{status,message}}, {detail:[{msg}]} or {detail:"…"}. */
export function elevenError(status: number, bodyText: string): { error: string; detail: string } {
  let said = "";
  let code = "";
  try {
    const d = (JSON.parse(bodyText) as { detail?: unknown }).detail;
    if (typeof d === "string") said = d;
    else if (Array.isArray(d))
      said = d
        .map((x) => String((x as { msg?: unknown })?.msg ?? ""))
        .filter(Boolean)
        .join("; ");
    else if (d && typeof d === "object") {
      said = String((d as { message?: unknown }).message ?? "");
      code = String(
        (d as { status?: unknown; code?: unknown }).status ?? (d as { code?: unknown }).code ?? "",
      );
    }
  } catch {
    // not JSON: the status alone is reported
  }
  said = said.slice(0, 300);
  const tail = said ? ` ElevenLabs said: ${said}` : "";
  if (code === "quota_exceeded")
    return {
      error: "elevenlabs_out_of_credits",
      detail: `The ElevenLabs account or this key is out of credits.${tail}`,
    };
  if (status === 401)
    return {
      error: "elevenlabs_key_refused",
      detail: `ElevenLabs refused the key, or the key may not use this feature.${tail}`,
    };
  if (status === 429)
    return {
      error: "elevenlabs_busy",
      detail: `ElevenLabs is at this plan's limit for requests at once. Try again in a moment.${tail}`,
    };
  return { error: "elevenlabs_refused", detail: `ElevenLabs answered HTTP ${status}.${tail}` };
}

export type Voice = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  labels: Record<string, string>;
  previewUrl: string | null;
};
export type SpeechModel = { id: string; name: string };

export function voicesFrom(raw: unknown): Voice[] {
  const list = (raw as { voices?: unknown } | null)?.voices;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const v = (item ?? {}) as Record<string, unknown>;
    if (typeof v.voice_id !== "string") return [];
    const labels: Record<string, string> = {};
    if (v.labels && typeof v.labels === "object")
      for (const [k, val] of Object.entries(v.labels))
        if (typeof val === "string" && val) labels[k] = val;
    return [
      {
        id: v.voice_id,
        name: typeof v.name === "string" && v.name ? v.name : v.voice_id,
        category: typeof v.category === "string" ? v.category : null,
        description: typeof v.description === "string" ? v.description : null,
        labels,
        previewUrl:
          typeof v.preview_url === "string" && v.preview_url.startsWith("https://")
            ? v.preview_url
            : null,
      },
    ];
  });
}

/** Only the models this account can speak with. */
export function speechModelsFrom(raw: unknown): SpeechModel[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const m = (item ?? {}) as Record<string, unknown>;
    if (typeof m.model_id !== "string" || m.can_do_text_to_speech !== true) return [];
    return [{ id: m.model_id, name: typeof m.name === "string" && m.name ? m.name : m.model_id }];
  });
}

/** Constant-bitrate MP3 only. A WAV's length is left for the player to read. */
export function secondsOf(format: OutputFormat, bytes: number): number | null {
  const kbps = OUTPUT_FORMATS[format].kbps;
  return kbps ? Math.round((bytes * 8) / kbps) / 1000 : null;
}
