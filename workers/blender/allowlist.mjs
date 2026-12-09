// Verified Blender methods the Mac Studio worker may run.
// Argv is built here from the method and from relative paths. A job row cannot add a command.
// Song audio is never an input. finish_rap.sh and perfmatch_rap.py are not in this list:
// one muxes the song, the other grades his face and scalp.

const PATH_RE = /^[A-Za-z0-9_./+-]{1,240}$/;

export const SCRIPT_CANDIDATES = {
  relight: ["INT/relight_plate.py", "integrate/relight_plate.py"],
  grade: ["INT/apply_grade_placed.py", "integrate/apply_grade_placed.py"],
  crane: ["STUDIO/terrace/terrace_set2.py", "terrace/terrace_set2.py"],
};

/** Locked picture settings from the chain that made c16. Not a shell string. */
export const RELIGHT_FLAGS = [
  "--ratio", "6.7",
  "--bounce", "0.20",
  "--face", "0.85",
  "--rim", "1.0",
  "--rim-px", "5",
  "--rim-dir", "0.5,0.77",
  "--sun-colour", "0.85,1.0,1.14",
];

export const GRADE_FLAGS = ["--sat", "0.8", "--pillow-soft", "2.0", "--pillow-sat", "0.85"];

/** c16 crane, the locked example. The checklist names a number outside the proven range. */
export const CRANE_DEFAULTS = {
  frames: 192,
  pct: 200,
  rise: 0.3,
  push: 0.22,
  side: 0.05,
  tilt: -6,
  pan: 0.6,
  ease: "sine",
  passes: ["env", "depth"],
  cardsDistance: 6.03,
  // verified 6547 scene pass: rap/render_rap.sh:10, previz/previz_seg.sh:10, him/make_env_sunB.sh:9
  prow: 926,
  interp: "Cubic",
};

const CRANE_BOUNDS = {
  frames: [1, 600],
  pct: [50, 200],
  rise: [-1, 1],
  push: [-1, 1],
  side: [-0.5, 0.5],
  tilt: [-15, 15],
  pan: [-2, 2],
  cards_distance: [0.1, 400],
};

export function methodOf(id) {
  return id === "his-take-in-a-built-plate" || id === "meditate-crane" ? id : null;
}

/** A relative path under the Studio root, or null when it could leave that root. */
export function studioPath(root, rel) {
  if (typeof rel !== "string" || !PATH_RE.test(rel)) return null;
  if (rel.startsWith("/") || rel.split("/").includes("..")) return null;
  const base = String(root ?? "").replace(/\/$/, "");
  if (!base) return null;
  return `${base}/${rel}`;
}

export function findScript(root, candidates, exists = () => false) {
  const tried = [];
  for (const rel of candidates) {
    const abs = studioPath(root, rel);
    tried.push(abs ?? rel);
    if (abs && exists(abs)) return { path: abs, tried };
  }
  return { path: null, tried };
}

/**
 * A relative path that is on disk under the Studio root, or under this job's scratch dir.
 * The scratch dir is where a staged plate lands. Nothing outside those two folders is used.
 */
function resolveStudioOrScratch(root, scratch, rel, label, missing, exists) {
  if (typeof rel !== "string" || rel.trim() === "") {
    missing.push(`${label} is not set`);
    return null;
  }
  const trimmed = rel.trim();
  const underRoot = studioPath(root, trimmed);
  const scratchRoot = typeof scratch === "string" ? scratch.replace(/\/$/, "") : "";
  const underScratch = scratchRoot ? studioPath(scratchRoot, trimmed) : null;
  if (!underRoot) {
    missing.push(`${label} is not a relative path under the Studio root`);
    return null;
  }
  if (exists(underRoot)) return underRoot;
  if (underScratch && exists(underScratch)) return underScratch;
  const tried = [underRoot, underScratch].filter(Boolean).join(", ");
  missing.push(`${label} is not under the Studio root or the scratch dir (${tried})`);
  return null;
}

function needPath(root, rel, label, missing) {
  if (typeof rel !== "string" || rel.trim() === "") {
    missing.push(`${label} is not set`);
    return null;
  }
  const abs = studioPath(root, rel.trim());
  if (!abs) missing.push(`${label} is not a relative path under the Studio root`);
  return abs;
}

function needNumber(value, key, fallback, missing) {
  const absent = value === undefined || value === null || value === "";
  if (absent && (fallback === undefined || fallback === null)) {
    missing.push(`${key} is not set`);
    return null;
  }
  const raw = absent ? fallback : value;
  const n = typeof raw === "number" ? raw : Number(raw);
  const [min, max] = CRANE_BOUNDS[key];
  if (!Number.isFinite(n) || n < min || n > max) {
    missing.push(`${key} must be a number from ${min} to ${max}`);
    return null;
  }
  return n;
}

function needFrame(value, label, missing) {
  if (value === undefined || value === null || value === "") {
    missing.push(`${label} is not set`);
    return null;
  }
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 20000) {
    missing.push(`${label} must be a whole frame from 0 to 20000`);
    return null;
  }
  return n;
}

function fmt(n) {
  return String(n);
}

/**
 * Commands for one method. Missing scripts and missing inputs are named.
 * Nothing here launches a process.
 */
export function planCommands(methodId, { root, blender, python, outDir, exists = () => false, settings = {} } = {}) {
  if (!methodOf(methodId)) return { ok: false, error: `not a verified Blender method: ${methodId}` };
  const missing = [];
  const inputs = settings && typeof settings === "object" ? settings : {};

  if (methodId === "meditate-crane") {
    const found = findScript(root, SCRIPT_CANDIDATES.crane, exists);
    if (!found.path) missing.push(`script not on this machine: ${found.tried.join(", ")}`);
    // terrace_set2.py requires <plate> <clean> <out_dir> before its flags. The plate and the clean
    // plate are files under the Studio root, or copies staged in this job's scratch dir.
    const plate = resolveStudioOrScratch(root, outDir, inputs.plate, "plate", missing, exists);
    const clean = resolveStudioOrScratch(root, outDir, inputs.clean, "clean", missing, exists);
    const out = typeof outDir === "string" && outDir.trim() ? String(outDir).replace(/\/$/, "") : null;
    if (!out) missing.push("out_dir is not set");
    const layers = needPath(root, inputs.layers, "layers", missing);
    const frames = needNumber(inputs.frames, "frames", CRANE_DEFAULTS.frames, missing);
    const pct = needNumber(inputs.pct, "pct", CRANE_DEFAULTS.pct, missing);
    const rise = needNumber(inputs.rise, "rise", CRANE_DEFAULTS.rise, missing);
    const push = needNumber(inputs.push, "push", CRANE_DEFAULTS.push, missing);
    const side = needNumber(inputs.side, "side", CRANE_DEFAULTS.side, missing);
    const tilt = needNumber(inputs.tilt, "tilt", CRANE_DEFAULTS.tilt, missing);
    const pan = needNumber(inputs.pan, "pan", CRANE_DEFAULTS.pan, missing);
    const ease = inputs.ease === "linear" ? "linear" : "sine";
    const passes = Array.isArray(inputs.passes) && inputs.passes.length ? inputs.passes : CRANE_DEFAULTS.passes;
    const allowed = new Set(["env", "depth", "fg"]);
    const cleanPasses = passes.filter((p) => allowed.has(p));
    if (!cleanPasses.length) missing.push("passes must include env, depth, or fg");
    let fg = null;
    if (cleanPasses.includes("fg")) {
      fg = needPath(root, inputs.fg_dir, "fg_dir", missing);
    }
    // The racks card from the verified c16 scene pass: --cards <picture>:6.03
    // (rap/render_rap.sh:14, him/make_env_sunB.sh:9). Optional: only added when the job names a card.
    let cards = null;
    if (typeof inputs.cards === "string" && inputs.cards.trim() !== "") {
      const card = resolveStudioOrScratch(root, outDir, inputs.cards, "cards", missing, exists);
      const distance = needNumber(inputs.cards_distance, "cards_distance", CRANE_DEFAULTS.cardsDistance, missing);
      if (card) cards = `${card}:${fmt(distance)}`;
    }
    if (missing.length || !found.path || !plate || !clean || !out) return { ok: false, error: missing.join("; "), missing };
    // Each pass writes f_####.png into its own folder (<out>/env, <out>/depth), so the depth pass
    // cannot overwrite the scene frames the review clip is built from.
    const passDirs = {};
    const commands = cleanPasses.map((pass) => {
      const passOut = `${out}/${pass}`;
      passDirs[pass] = passOut;
      const argv = [
        blender,
        "-b",
        "--factory-startup",
        "-P",
        found.path,
        "--",
        plate,
        clean,
        passOut,
        "--layers",
        layers,
        "--frames",
        fmt(frames),
        "--pct",
        fmt(pct),
        "--rise",
        fmt(rise),
        "--push",
        fmt(push),
        "--side",
        fmt(side),
        "--tilt",
        fmt(tilt),
        "--pan",
        fmt(pan),
        "--ease",
        ease,
        "--prow",
        fmt(CRANE_DEFAULTS.prow),
        "--interp",
        CRANE_DEFAULTS.interp,
        "--pass",
        pass,
      ];
      if (cards) argv.push("--cards", cards);
      if (pass === "fg" && fg) argv.push("--fg-dir", fg);
      return argv;
    });
    const reviewDir = passDirs.env ?? passDirs[cleanPasses[0]];
    return { ok: true, commands, cwd: outDir, reviewDir, passDirs };
  }

  const relight = findScript(root, SCRIPT_CANDIDATES.relight, exists);
  const grade = findScript(root, SCRIPT_CANDIDATES.grade, exists);
  if (!relight.path) missing.push(`script not on this machine: ${relight.tried.join(", ")}`);
  if (!grade.path) missing.push(`script not on this machine: ${grade.tried.join(", ")}`);
  const model = needPath(root, inputs.model, "model", missing);
  const passes = needPath(root, inputs.passes, "passes", missing);
  const take = needPath(root, inputs.take_frames, "take_frames", missing);
  const placed = needPath(root, inputs.placed_frames, "placed_frames", missing);
  const homography = needPath(root, inputs.homography, "homography", missing);
  const fold = needPath(root, inputs.fold, "fold", missing);
  const first = needFrame(inputs.first, "first frame", missing);
  const last = needFrame(inputs.last, "last frame", missing);
  if (first !== null && last !== null && last < first) missing.push("last frame is before the first");
  if (missing.length) return { ok: false, error: missing.join("; "), missing };
  const outRel = `${String(outDir).replace(/\/$/, "")}/rel`;
  const outGrade = `${String(outDir).replace(/\/$/, "")}/static_fg_d1`;
  const py = python || "python3";
  const relightArgv = [
    py, "-I", relight.path,
    model, passes, take, placed, homography, fold,
    fmt(first), fmt(last), outRel,
    ...RELIGHT_FLAGS,
  ];
  if (Array.isArray(inputs.sun) && inputs.sun.length === 3 && inputs.sun.every((n) => Number.isFinite(Number(n)))) {
    relightArgv.push("--sun", inputs.sun.map((n) => fmt(Number(n))).join(","));
  }
  const gradeArgv = [
    py, "-I", grade.path,
    outRel, placed, homography, outGrade,
    fmt(first), fmt(last),
    ...GRADE_FLAGS,
  ];
  return { ok: true, commands: [relightArgv, gradeArgv], cwd: outDir, reviewDir: outGrade };
}
