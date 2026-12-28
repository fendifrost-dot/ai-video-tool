// A clip slowed down, made on the owner's Studio worker (method "clip-retime", SQL queue_clip_retime). $0, no provider.
//
// Why: a generated plate in super slow motion while his real take plays at its own speed (Fendi, 21 Dec 2026, CMEW
// V1-01: "I'll be regular speed while everything else is super slow motion"). The mask-in pairs a plate to the guide
// frame by frame and never retimes in silence, so the slow plate is made first, as its own asset, by this job.
//
// The job row names one video asset of the project (the source clip) and the retime's options. At the claim
// edit-render-worker-api reads the source's row again, signs its file for this one claim, and signs one upload link
// per file the job makes: the slowed clip and three stills (its first, middle and last frame). The worker runs one
// fixed ffmpeg command (workers/blender/clipRetime.mjs, allowlist.mjs clipRetimeCommand): the pictures stretched by
// 1/speed and brought to out_fps by motion-compensated in-betweens (mci), frame blending (blend) or repeated frames
// (repeat), with exactly the expected count of frames. The worker's report is range-checked here and held to the
// row: the source it names, the source's sha256, the options, and the output's count of frames equal to
// expectedRetimeFrames. The clip is filed as a new video asset of the project, unselected and unapproved.
//
// No network. Used by edit-render-worker-api and avt-mcp, tested in clipRetime.test.ts.

export const CLIP_RETIME_METHOD = "clip-retime";
/** Said in `can` with every claim: AVT hands a retime only to a worker whose code has clipRetime.mjs. */
export const CLIP_RETIME_CAN = "clip_retime";
export const CLIP_RETIME_VIDEO_TYPES = ["reference_video", "edited_clip", "generated_clip"] as const;
export const CLIP_RETIME_STILLS = ["first", "middle", "last"] as const;
export type RetimeStillLabel = (typeof CLIP_RETIME_STILLS)[number];
export const RETIME_METHODS = ["mci", "blend", "repeat"] as const;
export type RetimeMethod = (typeof RETIME_METHODS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const RATE = /^(\d{1,9})\/(\d{1,9})$/;

type Fail = { ok: false; error: string };

export type RetimeOptions = {
  /** The new speed as a share of the source's: 0.5 plays it at half speed, so it lasts twice as long. 0.1 to 1. */
  speed: number;
  /** How the new frames are made: mci (motion-compensated in-betweens), blend (frames blended), repeat (frames repeated). */
  method: RetimeMethod;
  /** The output's frame rate, a whole number. */
  out_fps: number;
};

export const RETIME_DEFAULTS: RetimeOptions = { speed: 0.5, method: "mci", out_fps: 24 };
export const RETIME_SPEED_RANGE = [0.1, 1] as const;
export const RETIME_FPS_RANGE = [1, 120] as const;
const OPTION_KEYS = new Set(["speed", "method", "out_fps"]);

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The options as a job may carry them. An unknown field or a value out of range is refused in words. */
export function normalizeRetimeOptions(raw: unknown): { ok: true; options: RetimeOptions } | Fail {
  if (raw === undefined || raw === null) return { ok: true, options: { ...RETIME_DEFAULTS } };
  if (!isRecord(raw)) return { ok: false, error: "the retime's options are not an object" };
  for (const key of Object.keys(raw)) if (!OPTION_KEYS.has(key)) return { ok: false, error: `the retime has no option "${key.slice(0, 40)}": it takes speed, method and out_fps` };
  const out: RetimeOptions = { ...RETIME_DEFAULTS };
  if (raw.speed !== undefined && raw.speed !== null) {
    if (!finite(raw.speed) || raw.speed < RETIME_SPEED_RANGE[0] || raw.speed > RETIME_SPEED_RANGE[1]) {
      return { ok: false, error: `speed has to be a number from ${RETIME_SPEED_RANGE[0]} to ${RETIME_SPEED_RANGE[1]} (0.5 is half speed: the clip lasts twice as long)` };
    }
    out.speed = Math.round(raw.speed * 10000) / 10000;
  }
  if (raw.method !== undefined && raw.method !== null) {
    if (typeof raw.method !== "string" || !(RETIME_METHODS as readonly string[]).includes(raw.method)) return { ok: false, error: "method has to be mci, blend or repeat" };
    out.method = raw.method as RetimeMethod;
  }
  if (raw.out_fps !== undefined && raw.out_fps !== null) {
    if (!Number.isInteger(raw.out_fps) || (raw.out_fps as number) < RETIME_FPS_RANGE[0] || (raw.out_fps as number) > RETIME_FPS_RANGE[1]) {
      return { ok: false, error: `out_fps has to be a whole number of frames a second from ${RETIME_FPS_RANGE[0]} to ${RETIME_FPS_RANGE[1]}` };
    }
    out.out_fps = raw.out_fps as number;
  }
  return { ok: true, options: out };
}

export function sameRetimeOptions(a: RetimeOptions, b: RetimeOptions): boolean {
  return a.speed === b.speed && a.method === b.method && a.out_fps === b.out_fps;
}

/**
 * The count of frames the slowed clip has: the source's length divided by the speed, at out_fps, rounded. A source
 * of 240 frames at 24 fps slowed to 0.5 and written at 24 fps has 480. Pure. The same as clipRetime.mjs.
 */
export function expectedRetimeFrames(sourceFrames: number, sourceFps: number, speed: number, outFps: number): number {
  return Math.max(1, Math.round((sourceFrames / sourceFps / speed) * outFps));
}

export function isClipRetime(row: { job_kind?: unknown; settings?: unknown } | null | undefined): boolean {
  if (!row || row.job_kind !== "blender") return false;
  return isRecord(row.settings) && row.settings.method_id === CLIP_RETIME_METHOD;
}

/** The source and the options a retime job names, read from the row and from nowhere else. */
export function clipRetimeJob(settings: unknown): { ok: true; sourceAssetId: string; options: RetimeOptions } | Fail {
  const rec = isRecord(settings) ? settings : {};
  const src = rec.source_asset_id;
  if (typeof src !== "string" || !UUID.test(src)) return { ok: false, error: "the job names no source clip" };
  const options = normalizeRetimeOptions(rec.options);
  if (!options.ok) return { ok: false, error: `the job's options do not pass their check: ${options.error}. Queue the retime again.` };
  return { ok: true, sourceAssetId: src.toLowerCase(), options: options.options };
}

/** Where a retime job's files go: under the job's own folder in project-exports. One folder per job, never reused. */
export function clipRetimePaths(userId: string, projectId: string, jobId: string) {
  const root = `${userId}/${projectId}/retimes/${jobId}`;
  return {
    clip: `${root}/retimed.mp4`,
    stills: CLIP_RETIME_STILLS.map((label) => ({ label, path: `${root}/still_${label}.jpg` })),
  };
}

/** The output frames (counted from 1) the three stills show. */
export function retimeStillFrames(frames: number): Record<RetimeStillLabel, number> {
  return { first: 1, middle: Math.max(1, Math.ceil(frames / 2)), last: frames };
}

export type ClipRetimeResult = {
  source: { assetId: string; sha256: string; verified: boolean; frames: number; packets: number; width: number; height: number; rate: string; fps: number };
  clip: { frames: number; packets: number; width: number; height: number; fps: number; sha256: string; bytes: number; codec: string; crf: number };
  stills: { label: RetimeStillLabel; frame: number; sha256: string; bytes: number }[];
  settings: RetimeOptions & { expected_frames: number; filter: string };
  versions: Record<string, string>;
  seconds: Record<string, number>;
};

const MAX_FRAMES = 1_000_000;
const MAX_SIDE = 16_384;
const MAX_CLIP_BYTES = 20 * 1024 ** 3;
const MAX_STILL_BYTES = 30 * 1024 ** 2;
const whole = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const hex = (v: unknown): v is string => typeof v === "string" && SHA256.test(v);
const words = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\p{Cc}+/gu, " ").trim().slice(0, max) : "");

/**
 * What the worker made, checked against the job. The source it names must be the row's, its bytes the ones on the
 * source's asset row when that row has a hash, and the slowed clip must have exactly the expected count of frames
 * (counted as packets and as decoded frames), at the source's size and the job's out_fps.
 */
export function acceptClipRetime(
  raw: unknown,
  expect: { sourceAssetId: string; sourceSha256: string | null; options: RetimeOptions },
): { ok: true; value: ClipRetimeResult } | Fail {
  if (!isRecord(raw)) return { ok: false, error: "the worker sent no retime" };
  const s = isRecord(raw.source) ? raw.source : null;
  const c = isRecord(raw.clip) ? raw.clip : null;
  if (!s || !c) return { ok: false, error: "the worker's retime has no source or no clip record" };
  if (typeof s.assetId !== "string" || s.assetId.toLowerCase() !== expect.sourceAssetId.toLowerCase()) return { ok: false, error: "the worker retimed another clip than the job names" };
  if (!hex(s.sha256)) return { ok: false, error: "the worker did not say which source file it retimed (no sha256)" };
  if (expect.sourceSha256 && s.sha256 !== expect.sourceSha256) return { ok: false, error: "the source file the worker retimed is not the file on the source's asset row (sha256 differs)" };
  for (const [what, rec] of [["the source", s], ["the slowed clip", c]] as const) {
    if (!whole(rec.frames, 1, MAX_FRAMES) || !whole(rec.packets, 1, MAX_FRAMES)) return { ok: false, error: `the count of frames of ${what} is not a whole number` };
    if (!whole(rec.width, 2, MAX_SIDE) || !whole(rec.height, 2, MAX_SIDE)) return { ok: false, error: `the size of ${what} is not a picture size` };
  }
  if (typeof s.rate !== "string" || !RATE.exec(s.rate) || Number(RATE.exec(s.rate)![2]) === 0) return { ok: false, error: "the source's frame rate is not a rate" };
  if (!finite(s.fps) || s.fps <= 0 || s.fps > 1000) return { ok: false, error: "the source's frame rate is not a number" };
  const want = expectedRetimeFrames(s.frames as number, s.fps, expect.options.speed, expect.options.out_fps);
  if (c.frames !== want || c.packets !== want) return { ok: false, error: `the slowed clip should have ${want} frames and has ${c.frames} (${c.packets} packets)` };
  if (c.width !== s.width || c.height !== s.height) return { ok: false, error: `the slowed clip is ${c.width} by ${c.height} and the source ${s.width} by ${s.height}` };
  if (c.fps !== expect.options.out_fps) return { ok: false, error: `the slowed clip plays at ${String(c.fps)} frames a second; the job asked for ${expect.options.out_fps}` };
  if (!hex(c.sha256) || !whole(c.bytes, 1, MAX_CLIP_BYTES)) return { ok: false, error: "the slowed clip has no hash or no size" };
  const crf = whole(c.crf, 0, 51) ? (c.crf as number) : -1;
  if (crf < 0) return { ok: false, error: "the slowed clip's encode setting (crf) is missing" };

  const wantStills = retimeStillFrames(want);
  const stillsRaw = Array.isArray(raw.stills) ? raw.stills : [];
  if (stillsRaw.length !== CLIP_RETIME_STILLS.length) return { ok: false, error: `the worker sent ${stillsRaw.length} stills; a retime has ${CLIP_RETIME_STILLS.length}` };
  const stills: ClipRetimeResult["stills"] = [];
  for (let i = 0; i < CLIP_RETIME_STILLS.length; i++) {
    const st = stillsRaw[i];
    const label = CLIP_RETIME_STILLS[i];
    if (!isRecord(st) || st.label !== label) return { ok: false, error: `still ${i + 1} is not the ${label} still` };
    if (st.frame !== wantStills[label]) return { ok: false, error: `the ${label} still shows frame ${String(st.frame)}; it should show frame ${wantStills[label]}` };
    if (!hex(st.sha256) || !whole(st.bytes, 1, MAX_STILL_BYTES)) return { ok: false, error: `the ${label} still has no hash or no size` };
    stills.push({ label, frame: wantStills[label], sha256: st.sha256, bytes: st.bytes as number });
  }

  const said = isRecord(raw.settings) ? raw.settings : {};
  const used = normalizeRetimeOptions({ speed: said.speed, method: said.method, out_fps: said.out_fps });
  if (!used.ok || !sameRetimeOptions(used.options, expect.options)) return { ok: false, error: "the settings the worker says it used are not the job's options" };
  if (said.expected_frames !== want) return { ok: false, error: "the worker aimed at another count of frames than the job's" };
  const versions: Record<string, string> = {};
  if (isRecord(raw.versions) && typeof raw.versions.ffmpeg === "string") versions.ffmpeg = words(raw.versions.ffmpeg, 80);
  const secondsRaw = isRecord(raw.seconds) ? raw.seconds : {};
  const seconds: Record<string, number> = {};
  for (const key of ["download", "probe", "retime", "stills", "total"]) {
    const v = secondsRaw[key];
    if (finite(v) && v >= 0 && v < 7 * 24 * 3600) seconds[key] = Math.round(v * 100) / 100;
  }
  if (seconds.total === undefined) return { ok: false, error: "the worker did not say how long the retime took" };

  return {
    ok: true,
    value: {
      source: { assetId: expect.sourceAssetId, sha256: s.sha256 as string, verified: s.verified === true && !!expect.sourceSha256, frames: s.frames as number, packets: s.packets as number, width: s.width as number, height: s.height as number, rate: s.rate, fps: s.fps },
      clip: { frames: want, packets: want, width: c.width as number, height: c.height as number, fps: expect.options.out_fps, sha256: c.sha256 as string, bytes: c.bytes as number, codec: words(c.codec, 20) || "h264", crf },
      stills,
      settings: { ...expect.options, expected_frames: want, filter: words(said.filter, 300) },
      versions,
      seconds,
    },
  };
}

/** The source's own hash, from its row or its metadata, when it has one. */
export function sourceRowSha256(row: { sha256?: unknown; metadata_json?: unknown } | null | undefined): string | null {
  if (!row) return null;
  if (hex(row.sha256)) return row.sha256;
  const meta = isRecord(row.metadata_json) ? row.metadata_json : {};
  return hex(meta.sha256) ? meta.sha256 : null;
}

export function clipRetimeSeconds(r: ClipRetimeResult): number {
  return Math.round((r.clip.frames / r.clip.fps) * 1000) / 1000;
}

const METHOD_WORDS: Record<RetimeMethod, string> = {
  mci: "motion-compensated in-between frames (ffmpeg minterpolate, mci)",
  blend: "blended frames (ffmpeg framerate)",
  repeat: "repeated frames (ffmpeg fps)",
};

/** The slowed clip's metadata: where it came from, what made it and how, said on the asset itself. */
export function retimeMetadata(r: ClipRetimeResult, job: { id: string; bucket: string }): Record<string, unknown> {
  return {
    bucket: job.bucket,
    sha256: r.clip.sha256,
    bytes: r.clip.bytes,
    method_id: CLIP_RETIME_METHOD,
    edit_render_id: job.id,
    retime_of: r.source.assetId,
    source_asset_id: r.source.assetId,
    source_sha256: r.source.sha256,
    source_verified: r.source.verified,
    frame_count: { source: r.source.frames, clip: r.clip.frames, expected: r.settings.expected_frames },
    frames: r.clip.frames,
    width: r.clip.width,
    height: r.clip.height,
    fps: r.clip.fps,
    source_fps: r.source.fps,
    speed: r.settings.speed,
    retime_method: r.settings.method,
    retime_method_words: METHOD_WORDS[r.settings.method],
    filter: r.settings.filter,
    encode: { codec: r.clip.codec, pix_fmt: "yuv420p", color: "bt709 tagged", crf: r.clip.crf, audio: "dropped" },
    versions: r.versions,
    seconds: r.seconds,
    cost_usd: 0,
    review_draft: true,
  };
}

export function clipRetimeNote(sourceName: string, r: ClipRetimeResult): string {
  return `${sourceName || "The clip"} at ${r.settings.speed}x speed: ${r.clip.frames} frames at ${r.clip.fps} fps (${clipRetimeSeconds(r)} s) from ${r.source.frames} at ${r.source.fps}, ${METHOD_WORDS[r.settings.method]}. $0, on the Studio. A draft: not approved, not selected.`;
}

export function clipRetimeSummary(r: ClipRetimeResult): string {
  return `retime: ${r.source.frames} frames at ${r.source.fps} fps to ${r.clip.frames} at ${r.clip.fps} fps (speed ${r.settings.speed}, ${r.settings.method}), ${r.clip.width}x${r.clip.height}, ${r.seconds.total} s${r.source.verified ? "" : "; the source's row has no sha256, so the file was not checked against it"}`;
}
