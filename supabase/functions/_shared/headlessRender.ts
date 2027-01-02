// A headless Blender render of files the owner uploaded (method "headless-render", SQL queue_headless_render).
// $0, no provider. The job row names asset ids and a structured Blender request. It never carries a shell command
// or a host path. The worker builds argv itself (workers/blender/headlessArgv.mjs).
//
// Used by edit-render-worker-api and avt-mcp. Tested in headlessRender.test.ts.

export const HEADLESS_RENDER_METHOD = "headless-render";
/** Said in `can` with every claim: AVT hands this job only to a worker whose code has headlessRender.mjs. */
export const HEADLESS_RENDER_CAN = "headless_render";
export const DEFAULT_CLOUD_WORKER = "gcp-l4-blender";

export const HEADLESS_LIMITS = Object.freeze({
  files: 64,
  scriptArgs: 64,
  argChars: 400,
  nameChars: 120,
  timeoutSeconds: 90 * 60,
  zipBytes: 2 * 1024 ** 3,
  logBytes: 2 * 1024 ** 2,
});

export const HEADLESS_ENGINES = ["CYCLES", "BLENDER_EEVEE", "BLENDER_EEVEE_NEXT", "BLENDER_WORKBENCH"] as const;
export const HEADLESS_FORMATS = ["PNG", "JPEG", "OPEN_EXR", "FFMPEG", "BMP", "TIFF"] as const;
export const HEADLESS_FILE_ROLES = ["blend", "script", "extra"] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const ARG = /^[A-Za-z0-9_./+=:@,-]{1,400}$/;
const WORKER = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

type Fail = { ok: false; error: string };
const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

export type HeadlessFile = { asset_id: string; name: string; role: (typeof HEADLESS_FILE_ROLES)[number] };
export type HeadlessBlender = {
  engine: (typeof HEADLESS_ENGINES)[number] | null;
  format: (typeof HEADLESS_FORMATS)[number] | null;
  frame: number | null;
  frame_start: number | null;
  frame_end: number | null;
  animation: boolean;
  output_name: string;
};
export type HeadlessJob = {
  files: HeadlessFile[];
  blender: HeadlessBlender;
  script_args: string[];
  timeout_seconds: number;
};

export function isHeadlessRender(row: { job_kind?: unknown; settings?: unknown } | null | undefined): boolean {
  if (!row || row.job_kind !== "blender") return false;
  return isRecord(row.settings) && row.settings.method_id === HEADLESS_RENDER_METHOD;
}

function whole(v: unknown, lo: number, hi: number): v is number {
  return Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
}

function fileNameOf(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim();
  if (!NAME.test(name) || name.includes("..")) return null;
  return name;
}

/** The structured request a job may carry. An unknown field, a host path, or a command key is refused in words. */
export function normalizeHeadlessJob(raw: unknown): { ok: true; job: HeadlessJob } | Fail {
  if (!isRecord(raw)) return { ok: false, error: "the headless render request is not an object" };
  for (const key of Object.keys(raw)) {
    if (!["files", "blender", "script_args", "timeout_seconds"].includes(key)) {
      return { ok: false, error: `the headless render has no field "${key.slice(0, 40)}": it takes files, blender, script_args and timeout_seconds` };
    }
  }
  if (raw.command !== undefined || raw.argv !== undefined || raw.shell !== undefined || raw.cmd !== undefined) {
    return { ok: false, error: "a job cannot carry a command" };
  }
  if (!Array.isArray(raw.files) || raw.files.length < 1 || raw.files.length > HEADLESS_LIMITS.files) {
    return { ok: false, error: `files has to be a list of 1 to ${HEADLESS_LIMITS.files} uploaded assets` };
  }
  const files: HeadlessFile[] = [];
  const names = new Set<string>();
  let blends = 0;
  let scripts = 0;
  for (const item of raw.files) {
    if (!isRecord(item)) return { ok: false, error: "each file has to be an object with asset_id, name and role" };
    for (const key of Object.keys(item)) {
      if (!["asset_id", "name", "role"].includes(key)) return { ok: false, error: `a file has no field "${key.slice(0, 40)}"` };
    }
    if (typeof item.asset_id !== "string" || !UUID.test(item.asset_id)) return { ok: false, error: "each file needs an asset_id" };
    const name = fileNameOf(item.name);
    if (!name) return { ok: false, error: "each file name has to be letters, digits, dot, underscore or hyphen, and stay a file name" };
    if (names.has(name)) return { ok: false, error: `two files are named ${name}` };
    names.add(name);
    if (typeof item.role !== "string" || !(HEADLESS_FILE_ROLES as readonly string[]).includes(item.role)) {
      return { ok: false, error: "each file role has to be blend, script or extra" };
    }
    if (item.role === "blend") blends += 1;
    if (item.role === "script") scripts += 1;
    files.push({ asset_id: item.asset_id.toLowerCase(), name, role: item.role as HeadlessFile["role"] });
  }
  if (blends > 1) return { ok: false, error: "a headless render takes at most one .blend file" };
  if (scripts > 1) return { ok: false, error: "a headless render takes at most one Python script" };
  if (blends + scripts < 1) return { ok: false, error: "a headless render needs a .blend file or a Python script" };

  const blenderRaw = raw.blender === undefined || raw.blender === null ? {} : raw.blender;
  if (!isRecord(blenderRaw)) return { ok: false, error: "blender has to be an object" };
  for (const key of Object.keys(blenderRaw)) {
    if (!["engine", "format", "frame", "frame_start", "frame_end", "animation", "output_name"].includes(key)) {
      return { ok: false, error: `blender has no field "${key.slice(0, 40)}"` };
    }
  }
  const blender: HeadlessBlender = {
    engine: null,
    format: null,
    frame: null,
    frame_start: null,
    frame_end: null,
    animation: false,
    output_name: "frame_",
  };
  if (blenderRaw.engine !== undefined && blenderRaw.engine !== null && blenderRaw.engine !== "") {
    if (typeof blenderRaw.engine !== "string" || !(HEADLESS_ENGINES as readonly string[]).includes(blenderRaw.engine)) {
      return { ok: false, error: `engine has to be ${HEADLESS_ENGINES.join(", ")}` };
    }
    blender.engine = blenderRaw.engine as HeadlessBlender["engine"];
  }
  if (blenderRaw.format !== undefined && blenderRaw.format !== null && blenderRaw.format !== "") {
    if (typeof blenderRaw.format !== "string" || !(HEADLESS_FORMATS as readonly string[]).includes(blenderRaw.format)) {
      return { ok: false, error: `format has to be ${HEADLESS_FORMATS.join(", ")}` };
    }
    blender.format = blenderRaw.format as HeadlessBlender["format"];
  }
  for (const key of ["frame", "frame_start", "frame_end"] as const) {
    if (blenderRaw[key] !== undefined && blenderRaw[key] !== null && blenderRaw[key] !== "") {
      if (!whole(blenderRaw[key], 0, 20000)) return { ok: false, error: `${key} has to be a whole frame from 0 to 20000` };
      blender[key] = blenderRaw[key] as number;
    }
  }
  if (blender.frame_start !== null && blender.frame_end !== null && blender.frame_end < blender.frame_start) {
    return { ok: false, error: "frame_end is before frame_start" };
  }
  if (blenderRaw.animation !== undefined && blenderRaw.animation !== null) {
    if (typeof blenderRaw.animation !== "boolean") return { ok: false, error: "animation has to be true or false" };
    blender.animation = blenderRaw.animation;
  }
  if (blenderRaw.output_name !== undefined && blenderRaw.output_name !== null && blenderRaw.output_name !== "") {
    const out = fileNameOf(blenderRaw.output_name);
    if (!out) return { ok: false, error: "output_name has to be a file name, not a path" };
    blender.output_name = out;
  }

  const script_args: string[] = [];
  if (raw.script_args !== undefined && raw.script_args !== null) {
    if (!Array.isArray(raw.script_args) || raw.script_args.length > HEADLESS_LIMITS.scriptArgs) {
      return { ok: false, error: `script_args has to be a list of at most ${HEADLESS_LIMITS.scriptArgs} strings` };
    }
    for (const arg of raw.script_args) {
      if (typeof arg !== "string" || !ARG.test(arg) || arg.includes("..") || arg.startsWith("/")) {
        return { ok: false, error: "a script argument has to be a relative name or a plain flag, with no host path and no shell character" };
      }
      script_args.push(arg);
    }
  }

  let timeout_seconds = 30 * 60;
  if (raw.timeout_seconds !== undefined && raw.timeout_seconds !== null && raw.timeout_seconds !== "") {
    if (!whole(raw.timeout_seconds, 30, HEADLESS_LIMITS.timeoutSeconds)) {
      return { ok: false, error: `timeout_seconds has to be a whole number from 30 to ${HEADLESS_LIMITS.timeoutSeconds}` };
    }
    timeout_seconds = raw.timeout_seconds;
  }

  return { ok: true, job: { files, blender, script_args, timeout_seconds } };
}

export function headlessRenderJob(settings: unknown): { ok: true; job: HeadlessJob } | Fail {
  const rec = isRecord(settings) ? settings : {};
  return normalizeHeadlessJob({
    files: rec.files,
    blender: rec.blender,
    script_args: rec.script_args,
    timeout_seconds: rec.timeout_seconds,
  });
}

export function headlessRenderPaths(userId: string, projectId: string, jobId: string) {
  const root = `${userId}/${projectId}/headless/${jobId}`;
  return { zip: `${root}/outputs.zip`, log: `${root}/blender.log` };
}

export function normalizeCloudWorkerId(raw: unknown): { ok: true; id: string } | Fail {
  if (raw === undefined || raw === null || raw === "") return { ok: true, id: DEFAULT_CLOUD_WORKER };
  if (typeof raw !== "string" || !WORKER.test(raw.trim())) {
    return { ok: false, error: "target worker id must be letters, digits, dot, underscore or hyphen, 1 to 80 characters" };
  }
  return { ok: true, id: raw.trim() };
}

export type HeadlessInput = {
  role: HeadlessFile["role"];
  assetId: string;
  name: string;
  bucket: string;
  path: string;
  sha256: string | null;
  bytes: number | null;
};

/** One uploaded file a worker may be handed. Same folder rule as a take-song-sync input. */
export function headlessInputOf(
  file: HeadlessFile,
  row: { id?: unknown; user_id?: unknown; project_id?: unknown; asset_type?: unknown; file_url?: unknown; sha256?: unknown; size_bytes?: unknown; metadata_json?: unknown } | null | undefined,
  owner: { userId: string; projectId: string },
  bucketOf: (row: { asset_type: string | null; metadata_json: unknown }) => string,
  allowedBuckets: readonly string[],
): { ok: true; input: HeadlessInput } | Fail {
  if (!row || typeof row.id !== "string") return { ok: false, error: `the file ${file.name} was not found in this project` };
  if (row.user_id !== owner.userId || row.project_id !== owner.projectId) return { ok: false, error: `the file ${file.name} is not in this account's project` };
  const path = typeof row.file_url === "string" ? row.file_url : "";
  const parts = path.split("/");
  if (
    parts.length < 3 ||
    parts[0] !== owner.userId ||
    parts[1] !== owner.projectId ||
    parts.some((part) => part === "" || part === "." || part === ".." || part !== part.trim()) ||
    /[%\\\u0000-\u001f\u007f]/.test(path)
  ) {
    return { ok: false, error: `the file ${file.name} is not in this project's folder` };
  }
  const assetType = typeof row.asset_type === "string" ? row.asset_type : null;
  const bucket = bucketOf({ asset_type: assetType, metadata_json: row.metadata_json ?? null });
  if (!allowedBuckets.includes(bucket)) return { ok: false, error: `the file ${file.name} is in a bucket a worker is not handed` };
  const meta = row.metadata_json && typeof row.metadata_json === "object" ? (row.metadata_json as Record<string, unknown>) : {};
  const hashRaw = typeof row.sha256 === "string" && row.sha256 ? row.sha256 : meta.sha256;
  const sha256 = typeof hashRaw === "string" && SHA256.test(hashRaw) ? hashRaw : null;
  const sizeRaw = row.size_bytes ?? meta.file_size_bytes ?? meta.bytes;
  const sizeNum = typeof sizeRaw === "number" ? sizeRaw : typeof sizeRaw === "string" && /^\d+$/.test(sizeRaw) ? Number(sizeRaw) : NaN;
  const bytes = Number.isSafeInteger(sizeNum) && sizeNum > 0 ? sizeNum : null;
  return { ok: true, input: { role: file.role, assetId: row.id, name: file.name, bucket, path, sha256, bytes } };
}

export type HeadlessResult = {
  zip: { sha256: string; bytes: number };
  log: { sha256: string; bytes: number } | null;
  files: string[];
  seconds: number;
};

export function acceptHeadlessRender(raw: unknown): { ok: true; value: HeadlessResult } | Fail {
  if (!isRecord(raw)) return { ok: false, error: "the worker sent no headless render" };
  const zip = isRecord(raw.zip) ? raw.zip : null;
  if (!zip || typeof zip.sha256 !== "string" || !SHA256.test(zip.sha256)) return { ok: false, error: "the worker did not say which zip it uploaded" };
  if (!whole(zip.bytes, 23, HEADLESS_LIMITS.zipBytes)) return { ok: false, error: "the output zip is empty" };
  let log: HeadlessResult["log"] = null;
  if (raw.log !== undefined && raw.log !== null) {
    if (!isRecord(raw.log) || typeof raw.log.sha256 !== "string" || !SHA256.test(raw.log.sha256) || !whole(raw.log.bytes, 1, HEADLESS_LIMITS.logBytes)) {
      return { ok: false, error: "the worker's log record is not a log a headless render may file" };
    }
    log = { sha256: raw.log.sha256, bytes: raw.log.bytes as number };
  }
  if (!Array.isArray(raw.files) || raw.files.length < 1 || raw.files.length > 2000) {
    return { ok: false, error: "the worker has to name the files it packed" };
  }
  const files: string[] = [];
  for (const name of raw.files) {
    if (typeof name !== "string" || name.includes("..") || name.startsWith("/") || name.length > 240) {
      return { ok: false, error: "a packed file name is not a relative name" };
    }
    files.push(name);
  }
  if (!files.some((name) => /\.(png|jpe?g|exr|tif|tiff|bmp|mp4|blend)$/i.test(name))) {
    return { ok: false, error: "the worker packed no picture, clip or scene file" };
  }
  const seconds = typeof raw.seconds === "number" && Number.isFinite(raw.seconds) && raw.seconds >= 0 && raw.seconds <= HEADLESS_LIMITS.timeoutSeconds + 120 ? raw.seconds : null;
  if (seconds === null) return { ok: false, error: "the worker did not say how long the render took" };
  return { ok: true, value: { zip: { sha256: zip.sha256, bytes: zip.bytes as number }, log, files, seconds } };
}
