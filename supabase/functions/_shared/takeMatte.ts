// A take's matte, made on the owner's Studio worker (method "take-matte", SQL queue_take_matte). $0, no provider.
//
// The job row names one video asset of the project (the take) and the options of the matte. At the claim
// edit-render-worker-api reads the take's row again, signs its file for this one claim, and signs one upload link
// per file the job makes: the matte and three stills (the take's first, middle and last frame, take and matte side
// by side). The worker runs SAM 3 for the first frame's mask and MatAnyone2 over every frame (workers/blender/
// takeMatte.mjs, take_matte.py) and sends back what it made. Everything the API trusts comes from the row or from
// the database; the worker's report is range-checked here and held to the row: the take it names, the take's
// sha256, the options, and the matte's count of frames equal to the take's. The matte is filed as a new video
// asset of the project, unselected and unapproved, with the three stills as reference pictures.
//
// No network. Used by edit-render-worker-api and avt-mcp, tested in takeMatte.test.ts.

export const TAKE_MATTE_METHOD = "take-matte";
/** Said in `can` with every claim: AVT hands a take matte only to a worker whose code has takeMatte.mjs. */
export const TAKE_MATTE_CAN = "take_matte";
/** The asset types a take (and so its matte's source) can be: the three a take card accepts. */
export const TAKE_MATTE_VIDEO_TYPES = ["reference_video", "edited_clip", "generated_clip"] as const;
export const TAKE_MATTE_STILLS = ["first", "middle", "last"] as const;
export type MatteStillLabel = (typeof TAKE_MATTE_STILLS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const RATE = /^(\d{1,9})\/(\d{1,9})$/;

type Fail = { ok: false; error: string };

export type MatteOptions = {
  /** SAM 3's text prompt for the first frame. */
  prompt: string;
  /** A point on him in the first frame, as shares of the frame as a player shows it: [x right, y down], 0 to 1. */
  point: [number, number] | null;
  /** A box round him in the first frame, as shares: [x0, y0, x1, y1], 0 to 1, x0 < x1, y0 < y1. */
  box: [number, number, number, number] | null;
  /** MatAnyone2's own max_size: when the take's shorter side is over it, the frames are brought down to it for the matting. */
  max_size: number | null;
  /** MatAnyone2's kernels on the first-frame mask, in pixels of the take (its own defaults are 10 and 10). */
  erode: number;
  dilate: number;
  /**
   * More SAM 3 prompts for the first frame, each joined to him: for each, the instance that touches his mask most is
   * added to it, so MatAnyone2 tracks him and that thing as one (his stool, a chair he sits on). Only present when given.
   */
  also?: string[];
};

export const MATTE_DEFAULTS: MatteOptions = { prompt: "person", point: null, box: null, max_size: null, erode: 10, dilate: 10 };
export const MATTE_MAX_SIZE_RANGE = [256, 4096] as const;
export const MATTE_KERNEL_MAX = 50;
const OPTION_KEYS = new Set(["prompt", "point", "box", "max_size", "erode", "dilate", "also"]);
export const MATTE_ALSO_MAX = 3;

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const share = (v: unknown): v is number => finite(v) && v >= 0 && v <= 1;

/**
 * The options as a job may carry them. Unset fields take MatAnyone2's and SAM 3's own defaults. An unknown field,
 * a value out of range, or both a point and a box is refused in words: the matte of a take is cut once, and a
 * field that would be quietly dropped is a setting the person thinks was used.
 */
export function normalizeMatteOptions(raw: unknown): { ok: true; options: MatteOptions } | Fail {
  if (raw === undefined || raw === null) return { ok: true, options: { ...MATTE_DEFAULTS } };
  if (!isRecord(raw)) return { ok: false, error: "the matte's options are not an object" };
  for (const key of Object.keys(raw)) if (!OPTION_KEYS.has(key)) return { ok: false, error: `the matte has no option "${key.slice(0, 40)}": it takes prompt, point, box, max_size, erode, dilate and also` };
  const out: MatteOptions = { ...MATTE_DEFAULTS };
  if (raw.prompt !== undefined && raw.prompt !== null) {
    if (typeof raw.prompt !== "string") return { ok: false, error: "prompt is not text" };
    const prompt = raw.prompt.trim().replace(/\s+/g, " ");
    if (!/^[A-Za-z][A-Za-z '-]{0,59}$/.test(prompt)) return { ok: false, error: "prompt has to be 1 to 60 letters, spaces, hyphens or apostrophes, such as \"person\" or \"man in a robe\"" };
    out.prompt = prompt.toLowerCase();
  }
  if (raw.point !== undefined && raw.point !== null) {
    if (!Array.isArray(raw.point) || raw.point.length !== 2 || !raw.point.every(share)) return { ok: false, error: "point has to be [x, y], each a share of the frame from 0 to 1 (x right, y down)" };
    out.point = [raw.point[0], raw.point[1]];
  }
  if (raw.box !== undefined && raw.box !== null) {
    const b = raw.box;
    if (!Array.isArray(b) || b.length !== 4 || !b.every(share) || !(b[0] < b[2]) || !(b[1] < b[3])) {
      return { ok: false, error: "box has to be [x0, y0, x1, y1], each a share of the frame from 0 to 1, with x0 < x1 and y0 < y1" };
    }
    out.box = [b[0], b[1], b[2], b[3]];
  }
  if (out.point && out.box) return { ok: false, error: "give a point or a box, not both" };
  if (raw.max_size !== undefined && raw.max_size !== null) {
    const m = raw.max_size;
    if (!Number.isInteger(m) || (m as number) < MATTE_MAX_SIZE_RANGE[0] || (m as number) > MATTE_MAX_SIZE_RANGE[1]) {
      return { ok: false, error: `max_size has to be a whole number of pixels from ${MATTE_MAX_SIZE_RANGE[0]} to ${MATTE_MAX_SIZE_RANGE[1]} (the take's shorter side is brought down to it for the matting), or left out for full size` };
    }
    out.max_size = m as number;
  }
  for (const key of ["erode", "dilate"] as const) {
    const v = raw[key];
    if (v === undefined || v === null) continue;
    if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > MATTE_KERNEL_MAX) return { ok: false, error: `${key} has to be a whole number of pixels from 0 to ${MATTE_KERNEL_MAX}` };
    out[key] = v as number;
  }
  if (raw.also !== undefined && raw.also !== null) {
    if (!Array.isArray(raw.also) || raw.also.length > MATTE_ALSO_MAX) return { ok: false, error: `also has to be a list of up to ${MATTE_ALSO_MAX} prompts, such as ["stool"]` };
    const also: string[] = [];
    for (const item of raw.also) {
      if (typeof item !== "string") return { ok: false, error: "each prompt in also has to be text" };
      const p = item.trim().replace(/\s+/g, " ");
      if (!/^[A-Za-z][A-Za-z '-]{0,59}$/.test(p)) return { ok: false, error: "each prompt in also has to be 1 to 60 letters, spaces, hyphens or apostrophes, such as \"stool\"" };
      also.push(p.toLowerCase());
    }
    if (also.length) out.also = also;
  }
  return { ok: true, options: out };
}

export function sameOptions(a: MatteOptions, b: MatteOptions): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function isTakeMatte(row: { job_kind?: unknown; settings?: unknown } | null | undefined): boolean {
  if (!row || row.job_kind !== "blender") return false;
  return isRecord(row.settings) && row.settings.method_id === TAKE_MATTE_METHOD;
}

/** The take and the options a matte job names, read from the row and from nowhere else. */
export function takeMatteJob(settings: unknown): { ok: true; takeAssetId: string; options: MatteOptions } | Fail {
  const rec = isRecord(settings) ? settings : {};
  const take = rec.take_asset_id;
  if (typeof take !== "string" || !UUID.test(take)) return { ok: false, error: "the job names no take" };
  const options = normalizeMatteOptions(rec.options);
  if (!options.ok) return { ok: false, error: `the job's options do not pass their check: ${options.error}. Queue the matte again.` };
  return { ok: true, takeAssetId: take.toLowerCase(), options: options.options };
}

/** Where a matte job's files go: under the job's own folder in project-exports. One folder per job, never reused. */
export function takeMattePaths(userId: string, projectId: string, jobId: string) {
  const root = `${userId}/${projectId}/mattes/${jobId}`;
  return {
    matte: `${root}/matte.mp4`,
    stills: TAKE_MATTE_STILLS.map((label) => ({ label, path: `${root}/still_${label}.jpg` })),
  };
}

/** The take frames (counted from 1) the three stills show. */
export function stillFrames(frames: number): Record<MatteStillLabel, number> {
  return { first: 1, middle: Math.max(1, Math.ceil(frames / 2)), last: frames };
}

export type TakeMatteResult = {
  take: { assetId: string; sha256: string; verified: boolean; frames: number; packets: number; width: number; height: number; rate: string; fps: number | null };
  matte: { frames: number; packets: number; width: number; height: number; sha256: string; bytes: number; codec: string; crf: number };
  stills: { label: MatteStillLabel; frame: number; sha256: string; bytes: number }[];
  model: {
    matanyone2: { file: string; sha256: string };
    sam3: { file: string; sha256: string }[];
    device: string;
    warmup: number;
    versions: Record<string, string>;
  };
  firstFrame: { instances: number; picked: string; score: number | null; areaShare: number | null };
  settings: MatteOptions & { max_size_used: number | null; processing: { width: number; height: number } };
  seconds: Record<string, number>;
};

const MAX_FRAMES = 1_000_000;
const MAX_SIDE = 16_384;
const MAX_MATTE_BYTES = 20 * 1024 ** 3;
const MAX_STILL_BYTES = 30 * 1024 ** 2;
const whole = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const hex = (v: unknown): v is string => typeof v === "string" && SHA256.test(v);
const words = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\p{Cc}+/gu, " ").trim().slice(0, max) : "");

/**
 * What the worker made, checked against the job. The take it names must be the row's, its bytes the ones on the
 * take's asset row when that row has a hash, and the matte must have the take's count of frames, counted twice
 * on each file (packets and decoded frames, all four equal), at the take's own size. The options it says it used
 * must be the row's. Anything else in the body is dropped.
 */
export function acceptTakeMatte(
  raw: unknown,
  expect: { takeAssetId: string; takeSha256: string | null; options: MatteOptions },
): { ok: true; value: TakeMatteResult } | Fail {
  if (!isRecord(raw)) return { ok: false, error: "the worker sent no matte" };
  const t = isRecord(raw.take) ? raw.take : null;
  const m = isRecord(raw.matte) ? raw.matte : null;
  if (!t || !m) return { ok: false, error: "the worker's matte has no take or no matte record" };
  if (typeof t.assetId !== "string" || t.assetId.toLowerCase() !== expect.takeAssetId.toLowerCase()) return { ok: false, error: "the worker matted another take than the job names" };
  if (!hex(t.sha256)) return { ok: false, error: "the worker did not say which take file it matted (no sha256)" };
  if (expect.takeSha256 && t.sha256 !== expect.takeSha256) return { ok: false, error: "the take file the worker matted is not the file on the take's asset row (sha256 differs)" };
  for (const [what, rec] of [["the take", t], ["the matte", m]] as const) {
    if (!whole(rec.frames, 1, MAX_FRAMES) || !whole(rec.packets, 1, MAX_FRAMES)) return { ok: false, error: `the count of frames of ${what} is not a whole number` };
    if (!whole(rec.width, 2, MAX_SIDE) || !whole(rec.height, 2, MAX_SIDE)) return { ok: false, error: `the size of ${what} is not a picture size` };
  }
  const takeFrames = t.frames as number;
  if (t.packets !== takeFrames) return { ok: false, error: `the take counts ${t.packets} packets and plays ${takeFrames} frames: a matte cannot be paired to it frame by frame` };
  if (m.frames !== takeFrames || m.packets !== takeFrames) {
    return { ok: false, error: `the take has ${takeFrames} frames and its matte has ${m.frames} (${m.packets} packets): a matte must have the take's count of frames` };
  }
  if (m.width !== t.width || m.height !== t.height) return { ok: false, error: `the matte is ${m.width} by ${m.height} and the take ${t.width} by ${t.height}` };
  if (typeof t.rate !== "string" || !RATE.exec(t.rate) || Number(RATE.exec(t.rate)![2]) === 0) return { ok: false, error: "the take's frame rate is not a rate" };
  const fps = finite(t.fps) && t.fps > 0 && t.fps <= 1000 ? t.fps : null;
  if (!hex(m.sha256) || !whole(m.bytes, 1, MAX_MATTE_BYTES)) return { ok: false, error: "the matte file has no hash or no size" };
  const codec = words(m.codec, 20) || "h264";
  const crf = whole(m.crf, 0, 51) ? (m.crf as number) : -1;
  if (crf < 0) return { ok: false, error: "the matte's encode setting (crf) is missing" };

  const want = stillFrames(takeFrames);
  const stillsRaw = Array.isArray(raw.stills) ? raw.stills : [];
  if (stillsRaw.length !== TAKE_MATTE_STILLS.length) return { ok: false, error: `the worker sent ${stillsRaw.length} stills; a matte has ${TAKE_MATTE_STILLS.length}` };
  const stills: TakeMatteResult["stills"] = [];
  for (let i = 0; i < TAKE_MATTE_STILLS.length; i++) {
    const s = stillsRaw[i];
    const label = TAKE_MATTE_STILLS[i];
    if (!isRecord(s) || s.label !== label) return { ok: false, error: `still ${i + 1} is not the ${label} still` };
    if (s.frame !== want[label]) return { ok: false, error: `the ${label} still shows frame ${String(s.frame)}; it should show frame ${want[label]}` };
    if (!hex(s.sha256) || !whole(s.bytes, 1, MAX_STILL_BYTES)) return { ok: false, error: `the ${label} still has no hash or no size` };
    stills.push({ label, frame: want[label], sha256: s.sha256, bytes: s.bytes as number });
  }

  const model = isRecord(raw.model) ? raw.model : {};
  const mat = isRecord(model.matanyone2) ? model.matanyone2 : {};
  if (!hex(mat.sha256)) return { ok: false, error: "the worker did not say which MatAnyone2 weights it used" };
  const samRaw = Array.isArray(model.sam3) ? model.sam3 : [];
  const sam3 = samRaw.filter(isRecord).filter((s) => hex(s.sha256)).slice(0, 4).map((s) => ({ file: words(s.file, 80) || "model.safetensors", sha256: s.sha256 as string }));
  if (sam3.length === 0) return { ok: false, error: "the worker did not say which SAM 3 weights it used" };
  const device = words(model.device, 10);
  if (!["mps", "cuda", "cpu"].includes(device)) return { ok: false, error: "the worker did not say where it ran the models" };
  const versions: Record<string, string> = {};
  if (isRecord(model.versions)) for (const key of ["torch", "transformers", "python"]) if (typeof model.versions[key] === "string") versions[key] = words(model.versions[key], 40);

  const said = isRecord(raw.settings) ? raw.settings : {};
  const { max_size_used: usedRaw, processing: procRaw, ...asked } = said;
  const used = normalizeMatteOptions(asked);
  if (!used.ok || !sameOptions(used.options, expect.options)) return { ok: false, error: "the settings the worker says it used are not the job's options" };
  const usedMax = usedRaw === null || usedRaw === undefined ? null : usedRaw;
  if (usedMax !== null && (!whole(usedMax, MATTE_MAX_SIZE_RANGE[0], MATTE_MAX_SIZE_RANGE[1]) || usedMax !== expect.options.max_size)) return { ok: false, error: "the worker brought the take down to a size the job did not ask for" };
  const proc = isRecord(procRaw) ? procRaw : {};
  if (!whole(proc.width, 2, MAX_SIDE) || !whole(proc.height, 2, MAX_SIDE) || (proc.width as number) > (t.width as number) || (proc.height as number) > (t.height as number)) {
    return { ok: false, error: "the size the matting ran at is not a size of the take" };
  }
  if (usedMax === null && (proc.width !== t.width || proc.height !== t.height)) return { ok: false, error: "the matting ran smaller than the take with no max_size to say so" };

  const ff = isRecord(raw.firstFrame) ? raw.firstFrame : {};
  if (!whole(ff.instances, 1, 1000)) return { ok: false, error: "the worker did not say what SAM 3 found on the first frame" };
  const secondsRaw = isRecord(raw.seconds) ? raw.seconds : {};
  const seconds: Record<string, number> = {};
  for (const key of ["download", "probe", "hash", "sam3", "matanyone2", "encode", "stills", "total"]) {
    const v = secondsRaw[key];
    if (finite(v) && v >= 0 && v < 7 * 24 * 3600) seconds[key] = Math.round(v * 100) / 100;
  }
  if (seconds.total === undefined) return { ok: false, error: "the worker did not say how long the matte took" };

  return {
    ok: true,
    value: {
      take: { assetId: expect.takeAssetId, sha256: t.sha256 as string, verified: t.verified === true && !!expect.takeSha256, frames: takeFrames, packets: t.packets as number, width: t.width as number, height: t.height as number, rate: t.rate, fps },
      matte: { frames: m.frames as number, packets: m.packets as number, width: m.width as number, height: m.height as number, sha256: m.sha256 as string, bytes: m.bytes as number, codec, crf },
      stills,
      model: { matanyone2: { file: words(mat.file, 80) || "matanyone2.pth", sha256: mat.sha256 as string }, sam3, device, warmup: whole(model.warmup, 0, 100) ? (model.warmup as number) : 10, versions },
      firstFrame: {
        instances: ff.instances as number,
        picked: words(ff.picked, 120),
        score: finite(ff.score) && ff.score >= 0 && ff.score <= 1 ? ff.score : null,
        areaShare: finite(ff.areaShare) && ff.areaShare >= 0 && ff.areaShare <= 1 ? ff.areaShare : null,
      },
      settings: { ...expect.options, max_size_used: usedMax as number | null, processing: { width: proc.width as number, height: proc.height as number } },
      seconds,
    },
  };
}

/** The take's own hash, from its row or its metadata, when it has one. */
export function takeRowSha256(row: { sha256?: unknown; metadata_json?: unknown } | null | undefined): string | null {
  if (!row) return null;
  if (hex(row.sha256)) return row.sha256;
  const meta = isRecord(row.metadata_json) ? row.metadata_json : {};
  return hex(meta.sha256) ? meta.sha256 : null;
}

export function takeMatteSeconds(r: TakeMatteResult): number | null {
  return r.take.fps ? Math.round((r.take.frames / r.take.fps) * 1000) / 1000 : null;
}

/** The matte asset's metadata: where it came from, what made it and how, said on the asset itself. */
export function matteMetadata(
  r: TakeMatteResult,
  job: { id: string; bucket: string },
): Record<string, unknown> {
  return {
    bucket: job.bucket,
    sha256: r.matte.sha256,
    bytes: r.matte.bytes,
    method_id: TAKE_MATTE_METHOD,
    edit_render_id: job.id,
    matte_of: r.take.assetId,
    source_take_asset_id: r.take.assetId,
    source_take_sha256: r.take.sha256,
    source_take_verified: r.take.verified,
    frame_count: { take: r.take.frames, matte: r.matte.frames, take_packets: r.take.packets, matte_packets: r.matte.packets },
    frames: r.matte.frames,
    width: r.matte.width,
    height: r.matte.height,
    rate: r.take.rate,
    fps: r.take.fps,
    encode: { codec: r.matte.codec, pix_fmt: "gray", color_range: "pc", crf: r.matte.crf },
    convention: "grey picture, white where he is; made from this very take file, one matte frame per take frame",
    model: {
      first_frame: { name: "SAM 3", weights: r.model.sam3 },
      matting: { name: "MatAnyone2", weights: r.model.matanyone2, warmup: r.model.warmup },
      device: r.model.device,
      versions: r.model.versions,
    },
    first_frame: r.firstFrame,
    settings: r.settings,
    seconds: r.seconds,
    cost_usd: 0,
    review_draft: true,
  };
}

export function takeMatteNote(takeName: string, r: TakeMatteResult): string {
  const size = r.settings.max_size_used ? `matted at ${r.settings.processing.width}x${r.settings.processing.height} (max_size ${r.settings.max_size_used}), brought back to the take's size` : "matted at the take's full size";
  return `Matte of ${takeName || "the take"}: ${r.matte.frames} frames, ${r.matte.width}x${r.matte.height}, SAM 3 first frame ("${r.settings.prompt}") + MatAnyone2, ${size}. $0, on the Studio. A draft: not approved, not selected.`;
}

export function takeMatteSummary(r: TakeMatteResult): string {
  return `matte: ${r.matte.frames} frames (the take's ${r.take.frames}), ${r.matte.width}x${r.matte.height}, ${r.settings.max_size_used ? `matted at ${r.settings.processing.width}x${r.settings.processing.height}` : "full size"}, first frame: ${r.firstFrame.picked || "SAM 3"} of ${r.firstFrame.instances}, ${r.seconds.total} s on ${r.model.device}${r.take.verified ? "" : "; the take's row has no sha256, so the file was not checked against it"}`;
}
