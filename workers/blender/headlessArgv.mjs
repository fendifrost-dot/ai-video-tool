// Headless Blender argv for method "headless-render". The job row never supplies a command: this module
// builds argv from structured fields and from paths the worker made itself. The Mac CLI uses the same
// parser so a `blender -b ...` call becomes that structured request.

export const HEADLESS_RENDER_METHOD = "headless-render";
export const HEADLESS_RENDER_CAN = "headless_render";
export const DEFAULT_CLOUD_WORKER = "gcp-l4-blender";

export const HEADLESS_ENGINES = ["CYCLES", "BLENDER_EEVEE", "BLENDER_EEVEE_NEXT", "BLENDER_WORKBENCH"];
export const HEADLESS_FORMATS = ["PNG", "JPEG", "OPEN_EXR", "FFMPEG", "BMP", "TIFF"];
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const ARG = /^[A-Za-z0-9_./+=:@,-]{1,400}$/;

const FLAG_TAKES_VALUE = new Set([
  "-o", "--render-output",
  "-f", "--render-frame",
  "-s", "--frame-start",
  "-e", "--frame-end",
  "-j", "--frame-jump",
  "-F", "--render-format",
  "-E", "--engine",
  "-t", "--threads",
  "-S", "--scene",
  "-P", "--python",
  "--python-text",
  "--python-expr",
  "--python-exit-code",
]);

const ALLOWED_FLAGS = new Set([
  "-b", "--background",
  "--factory-startup",
  "--disable-autoexec",
  "-noaudio",
  "--enable-autoexec",
  "-y",
  "-o", "--render-output",
  "-f", "--render-frame",
  "-a", "--render-anim",
  "-s", "--frame-start",
  "-e", "--frame-end",
  "-F", "--render-format",
  "-E", "--engine",
  "-t", "--threads",
  "-P", "--python",
  "--python-exit-code",
  "-noaudio",
]);

const REFUSED_FLAGS = new Set([
  "--python-expr",
  "--python-text",
  "--addons",
  "-y",
  "--enable-autoexec",
]);

function fail(error) {
  return { ok: false, error };
}

function whole(value, lo, hi) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isInteger(n) && n >= lo && n <= hi ? n : null;
}

function baseName(path) {
  const text = String(path ?? "").replace(/\\/g, "/");
  const parts = text.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

function safeName(path) {
  const name = baseName(path).replace(/[^A-Za-z0-9._-]/g, "_");
  if (!NAME.test(name) || name.includes("..")) return null;
  return name;
}

function outputNameOf(raw) {
  const text = String(raw ?? "").replace(/\\/g, "/").replace(/^\/\//, "");
  const name = baseName(text.replace(/#+$/g, "").replace(/_+$/g, (m) => m) || "frame_");
  const cleaned = (name || "frame_").replace(/#/g, "");
  return safeName(cleaned.endsWith("_") || cleaned.length ? cleaned : "frame_") ?? "frame_";
}

/**
 * Parse a headless Blender command line into the structured request AVT stores.
 * `exists(path)` says whether a token is a local file the CLI should upload.
 * Paths in the result are the original local paths; the CLI uploads them and replaces names.
 */
export function parseBlenderArgv(argv, { exists = () => false } = {}) {
  if (!Array.isArray(argv) || argv.length === 0) return fail("no Blender arguments");
  const tokens = argv[0] === "blender" || String(argv[0]).endsWith("/blender") || String(argv[0]).endsWith("/Blender") ? argv.slice(1) : argv.slice();
  let background = false;
  let blend = null;
  let script = null;
  let output = null;
  let outputLocal = null;
  const blender = {
    engine: null,
    format: null,
    frame: null,
    frame_start: null,
    frame_end: null,
    animation: false,
    output_name: "frame_",
  };
  const extras = [];
  const scriptArgs = [];
  let afterDash = false;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (afterDash) {
      scriptArgs.push(tok);
      continue;
    }
    if (tok === "--") {
      afterDash = true;
      continue;
    }
    if (tok === "-b" || tok === "--background") {
      background = true;
      continue;
    }
    if (tok === "--factory-startup" || tok === "--disable-autoexec" || tok === "-noaudio") continue;
    if (REFUSED_FLAGS.has(tok)) return fail(`Blender flag ${tok} is not allowed on the cloud worker`);
    if (tok === "-a" || tok === "--render-anim") {
      blender.animation = true;
      continue;
    }
    if (FLAG_TAKES_VALUE.has(tok)) {
      const value = tokens[++i];
      if (value === undefined) return fail(`Blender flag ${tok} needs a value`);
      if (tok === "-o" || tok === "--render-output") {
        outputLocal = value;
        blender.output_name = outputNameOf(value);
        output = value;
        continue;
      }
      if (tok === "-f" || tok === "--render-frame") {
        if (value.includes("..") || value.includes(",")) return fail("a frame list is not supported; pass one frame, or -a with -s and -e");
        const n = whole(value, 0, 20000);
        if (n === null) return fail("the frame has to be a whole number from 0 to 20000");
        blender.frame = n;
        continue;
      }
      if (tok === "-s" || tok === "--frame-start") {
        const n = whole(value, 0, 20000);
        if (n === null) return fail("frame start has to be a whole number from 0 to 20000");
        blender.frame_start = n;
        continue;
      }
      if (tok === "-e" || tok === "--frame-end") {
        const n = whole(value, 0, 20000);
        if (n === null) return fail("frame end has to be a whole number from 0 to 20000");
        blender.frame_end = n;
        continue;
      }
      if (tok === "-F" || tok === "--render-format") {
        const fmt = String(value).toUpperCase();
        if (!HEADLESS_FORMATS.includes(fmt)) return fail(`format has to be ${HEADLESS_FORMATS.join(", ")}`);
        blender.format = fmt;
        continue;
      }
      if (tok === "-E" || tok === "--engine") {
        if (!HEADLESS_ENGINES.includes(value)) return fail(`engine has to be ${HEADLESS_ENGINES.join(", ")}`);
        blender.engine = value;
        continue;
      }
      if (tok === "-P" || tok === "--python") {
        script = value;
        continue;
      }
      if (tok === "--python-exit-code" || tok === "-t" || tok === "--threads" || tok === "-S" || tok === "--scene" || tok === "-j" || tok === "--frame-jump") {
        continue;
      }
    }
    if (tok.startsWith("-")) {
      if (!ALLOWED_FLAGS.has(tok)) return fail(`Blender flag ${tok} is not allowed on the cloud worker`);
      continue;
    }
    if (tok.endsWith(".blend") || exists(tok)) {
      if (tok.endsWith(".py")) extras.push(tok);
      else if (!blend) blend = tok;
      else extras.push(tok);
      continue;
    }
    if (exists(tok)) extras.push(tok);
  }

  if (!background) return fail("only a headless Blender render (-b / --background) goes to the cloud worker");
  if (!blend && !script) return fail("a headless render needs a .blend file or a Python script (-P)");

  const files = [];
  const seen = new Set();
  const addFile = (path, role) => {
    const name = safeName(path);
    if (!name) return fail(`file name is not usable: ${path}`);
    if (seen.has(name)) return { ok: true };
    seen.add(name);
    files.push({ path, name, role });
    return { ok: true };
  };
  if (blend) {
    const added = addFile(blend, "blend");
    if (!added.ok) return added;
  }
  if (script) {
    const added = addFile(script, "script");
    if (!added.ok) return added;
  }
  for (const path of extras) {
    if (!exists(path) && !path.startsWith("/") && !path.startsWith("./")) continue;
    const added = addFile(path, "extra");
    if (!added.ok) return added;
  }

  const rewrittenArgs = [];
  for (const arg of scriptArgs) {
    if (exists(arg)) {
      const added = addFile(arg, "extra");
      if (!added.ok) return added;
      rewrittenArgs.push(`in/${safeName(arg)}`);
      continue;
    }
    if (arg.startsWith("/") || arg.startsWith("./") || arg.includes("/")) {
      // Keep a relative output path such as out/cube. An absolute Mac path becomes a name under out/.
      if (!arg.startsWith("/") && !arg.includes("..") && ARG.test(arg)) {
        rewrittenArgs.push(arg.replace(/^\.\//, ""));
        continue;
      }
      rewrittenArgs.push(safeName(arg) ? `out/${safeName(arg)}` : "out/frame");
      continue;
    }
    rewrittenArgs.push(arg);
  }

  return {
    ok: true,
    background: true,
    blend,
    script,
    outputLocal: outputLocal ?? output,
    files,
    blender,
    script_args: rewrittenArgs,
  };
}

/** Worker argv. Paths are absolute paths the worker made. Nothing from a job row is a host path. */
export function headlessBlenderCommand({ blender, blendFile = null, scriptFile = null, outDir, job }) {
  if (typeof blender !== "string" || !blender.startsWith("/")) throw new Error("the headless render needs an absolute blender path");
  if (typeof outDir !== "string" || !outDir.startsWith("/")) throw new Error("the headless render needs an absolute output folder");
  if (blendFile !== null && (typeof blendFile !== "string" || !blendFile.startsWith("/"))) throw new Error("the headless render needs an absolute blend path");
  if (scriptFile !== null && (typeof scriptFile !== "string" || !scriptFile.startsWith("/"))) throw new Error("the headless render needs an absolute script path");
  const spec = job?.blender ?? {};
  const argv = [
    blender,
    "--python-exit-code", "1",
    "-b",
    "--factory-startup",
    "--disable-autoexec",
  ];
  if (blendFile) argv.push(blendFile);
  if (scriptFile) argv.push("-P", scriptFile);
  const outputName = typeof spec.output_name === "string" && NAME.test(spec.output_name) ? spec.output_name : "frame_";
  argv.push("-o", `${outDir.replace(/\/$/, "")}/${outputName}`);
  if (spec.engine) argv.push("-E", spec.engine);
  if (spec.format) argv.push("-F", spec.format);
  if (spec.animation) {
    argv.push("-a");
    if (spec.frame_start !== null && spec.frame_start !== undefined) argv.push("-s", String(spec.frame_start));
    if (spec.frame_end !== null && spec.frame_end !== undefined) argv.push("-e", String(spec.frame_end));
  } else if (spec.frame !== null && spec.frame !== undefined) {
    argv.push("-f", String(spec.frame));
  } else if (blendFile && !scriptFile) {
    argv.push("-f", "1");
  }
  const args = Array.isArray(job?.script_args) ? job.script_args : [];
  if (args.length) {
    argv.push("--");
    for (const arg of args) {
      if (typeof arg !== "string" || !ARG.test(arg) || arg.includes("..") || arg.startsWith("/")) {
        throw new Error("a script argument is not a relative name or a plain flag");
      }
      argv.push(arg);
    }
  }
  return argv;
}

export function validateHeadlessJob(raw) {
  if (raw === undefined || raw === null || typeof raw !== "object" || Array.isArray(raw)) return fail("the headless render request is not an object");
  for (const key of Object.keys(raw)) {
    if (!["files", "blender", "script_args", "timeout_seconds"].includes(key)) return fail(`the headless render has no field "${String(key).slice(0, 40)}"`);
  }
  if (!Array.isArray(raw.files) || raw.files.length < 1 || raw.files.length > 64) return fail("files has to be a list of 1 to 64 uploaded assets");
  const files = [];
  const names = new Set();
  let blends = 0;
  let scripts = 0;
  for (const item of raw.files) {
    if (!item || typeof item !== "object") return fail("each file has to be an object with asset_id, name and role");
    if (typeof item.asset_id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.asset_id)) return fail("each file needs an asset_id");
    if (typeof item.name !== "string" || !NAME.test(item.name) || item.name.includes("..")) return fail("each file name has to stay a file name");
    if (names.has(item.name)) return fail(`two files are named ${item.name}`);
    names.add(item.name);
    if (!["blend", "script", "extra"].includes(item.role)) return fail("each file role has to be blend, script or extra");
    if (item.role === "blend") blends += 1;
    if (item.role === "script") scripts += 1;
    files.push({ asset_id: item.asset_id.toLowerCase(), name: item.name, role: item.role });
  }
  if (blends > 1 || scripts > 1) return fail("a headless render takes at most one .blend and one Python script");
  if (blends + scripts < 1) return fail("a headless render needs a .blend file or a Python script");
  const blenderIn = raw.blender && typeof raw.blender === "object" && !Array.isArray(raw.blender) ? raw.blender : {};
  const blender = { engine: null, format: null, frame: null, frame_start: null, frame_end: null, animation: false, output_name: "frame_" };
  if (blenderIn.engine) {
    if (!HEADLESS_ENGINES.includes(blenderIn.engine)) return fail("engine is not a Blender engine this worker runs");
    blender.engine = blenderIn.engine;
  }
  if (blenderIn.format) {
    if (!HEADLESS_FORMATS.includes(blenderIn.format)) return fail("format is not a Blender format this worker writes");
    blender.format = blenderIn.format;
  }
  for (const key of ["frame", "frame_start", "frame_end"]) {
    if (blenderIn[key] !== undefined && blenderIn[key] !== null && blenderIn[key] !== "") {
      const n = whole(blenderIn[key], 0, 20000);
      if (n === null) return fail(`${key} has to be a whole frame from 0 to 20000`);
      blender[key] = n;
    }
  }
  if (blender.frame_start !== null && blender.frame_end !== null && blender.frame_end < blender.frame_start) return fail("frame_end is before frame_start");
  if (blenderIn.animation === true) blender.animation = true;
  if (blenderIn.output_name) {
    if (!NAME.test(blenderIn.output_name)) return fail("output_name has to be a file name");
    blender.output_name = blenderIn.output_name;
  }
  const script_args = [];
  if (raw.script_args) {
    if (!Array.isArray(raw.script_args) || raw.script_args.length > 64) return fail("script_args has to be a list of at most 64 strings");
    for (const arg of raw.script_args) {
      if (typeof arg !== "string" || !ARG.test(arg) || arg.includes("..") || arg.startsWith("/")) return fail("a script argument has to be a relative name or a plain flag");
      script_args.push(arg);
    }
  }
  let timeout_seconds = 1800;
  if (raw.timeout_seconds !== undefined && raw.timeout_seconds !== null) {
    const n = whole(raw.timeout_seconds, 30, 5400);
    if (n === null) return fail("timeout_seconds has to be a whole number from 30 to 5400");
    timeout_seconds = n;
  }
  return { ok: true, job: { files, blender, script_args, timeout_seconds } };
}
