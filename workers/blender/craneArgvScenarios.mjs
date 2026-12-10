// Crane jobs whose commands are pinned in __fixtures__/crane_argv_before_camera_fields.json.
// The fixture is what main (b0b72a53, the commit before the per-shot camera and his size) planned for each of
// these. None of them names a focal, a height, a tilt or a size, so the planner must still build the same commands.
// One of them has no camera row on purpose: main planned it (and the set then built at row 960); the planner now
// refuses it. cameraFields.test.ts pins both that refusal and that every other scenario is unchanged.
// To rebuild the fixture, run this file with node from a checkout of that commit:
//   node workers/blender/craneArgvScenarios.mjs > workers/blender/__fixtures__/crane_argv_before_camera_fields.json
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const base = {
  layers: "STUDIO/terrace/layers_6547_c16",
  plate: "STUDIO/terrace/plates/c16.png",
  clean: "STUDIO/terrace/plates/c16_clean.png",
  frames: 192,
  pct: 200,
  rise: 0.3,
  push: 0.22,
  side: 0.05,
  tilt: -6,
  pan: 0.6,
  ease: "sine",
  prow: 926,
  interp: "Cubic",
};
const fg = { fg_dir: "STUDIO/terrace/fg_c16", fg_distance: 2.2461 };
const lock = { subject_lock: true, lock: { x: 0.5, y: 0.45, follow: 100, from: 1, to: 192 }, subject_row: 2110, subject_col: 995 };
const keys = [
  { frame: 1, rise: 0, push: 0, side: 0, tilt: 0, pan: 0, zoom: 1, ease: "sine" },
  { frame: 94, rise: 0.099, push: 0.7, side: 0, tilt: -2, pan: 0, zoom: 1.5, ease: "sine", depth: 0.5 },
  { frame: 192, rise: -0.012, push: 1.3, side: 0, tilt: 0, pan: 0, zoom: 2, ease: "ease-out", depth: 1 },
];

export const SCENARIOS = {
  "scene and distance, full size": base,
  "no camera row, no resampling": { ...base, prow: "", interp: "" },
  "snap ease, lens zoom, racks card, soft edge": { ...base, ease: "snap", zoom_start: 1, zoom_end: 2, zoom_row: 1852, zoom_col: 1080, cards: "terrace/weapons_6547c/racks_rgba.png", cards_distance: 6.03, soft_edge: 1 },
  "his card, preview": { ...base, ...fg, preview: true },
  "his card, quick check preview": { ...base, ...fg, preview: true, quick_check: true },
  "his card, aim lock, full size": { ...base, ...fg, ...lock },
  "keyframes, aim lock, 3D subject, finish": {
    ...base, ...fg, ...lock, keyframes: keys,
    subject3d: { id: "8bfd443f-0000-4000-8000-000000000000", depth: 1, smooth: 0.02, setback: 0.1, head: 0.2, headBlend: 0.16, keys: [{ frame: 94, depth: 0.5 }, { frame: 192, depth: 1 }] },
    finish: { f_stop: 11, ppm: 1190 },
  },
  "3D subject, preview": { ...base, ...fg, preview: true, subject3d: { id: "8bfd443f-0000-4000-8000-000000000000", depth: 1 } },
};

const HERE = dirname(fileURLToPath(import.meta.url));

/** The plan for one scenario, with this checkout's own folder taken out of the script paths. */
export function planned(planCommands, settings) {
  const plan = planCommands("meditate-crane", {
    root: "/studio",
    blender: "blender",
    python: "python3",
    outDir: "/tmp/out",
    settings,
    subject3dFile: settings.subject3d ? "/tmp/out/subject.json" : null,
    exists: (p) => p.endsWith("terrace_set2.py") ? p.startsWith(HERE) : p.startsWith("/studio/"),
  });
  if (!plan.ok) return { ok: false, error: plan.error };
  return { ok: true, commands: plan.commands.map((argv) => argv.map((part) => String(part).split(HERE).join("<worker>"))) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { planCommands } = await import("./allowlist.mjs");
  const out = Object.fromEntries(Object.entries(SCENARIOS).map(([name, settings]) => [name, planned(planCommands, settings)]));
  process.stdout.write(`${JSON.stringify(out, null, 1)}\n`);
}
