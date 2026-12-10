// A shot's own camera (focal, height, tilt) and his size, from the shot to the commands.
// Every one is optional and empty by default. With all of them empty the commands are the ones main planned.
// ONE deliberate difference from main, and only one: the camera row. On main a shot with no row planned commands
// with no --prow, so the set was built with the script's fallback 960 while the aim lock aimed with 926. Now that
// shot is not planned at all (CAMERA_ROW_EMPTY). A shot that has a row plans exactly what main planned.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cameraMoveArgs, planCommands, repoTerracePath } from "./allowlist.mjs";
import { SCENARIOS, planned } from "./craneArgvScenarios.mjs";
import { WORKER_CAN } from "./worker.mjs";
import * as worker from "./craneMove.mjs";
import * as edge from "../../supabase/functions/_shared/crane/move.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const before = JSON.parse(readFileSync(resolve(HERE, "__fixtures__/crane_argv_before_camera_fields.json"), "utf8"));

// take 6550's camera and the size the locked shot used (docs/videos/meditate/build): numbers a real shot carries
const CAMERA_6550 = { camera_focal: 782.225, camera_height: 0.2713, camera_tilt: -0.681 };
const HIS_SIZE = { fg_scale: 0.9, fg_pivot_x: -0.0402, fg_pivot_y: -1, fg_pivot_z: -2.5414 };
const NEW_FLAGS = ["--F", "--H", "--tilt-cam", "--fg-scale", "--focal", "--fg-fold"];

const base = SCENARIOS["scene and distance, full size"];
const withCard = { ...base, fg_dir: "STUDIO/terrace/fg_c16", fg_distance: 2.2461 };
const lock = { subject_lock: true, lock: { x: 0.5, y: 0.45, follow: 100, from: 1, to: 192 }, subject_row: 2110, subject_col: 995 };
const subject3d = { id: "8bfd443f-0000-4000-8000-000000000000", depth: 1 };

function plan(settings: Record<string, unknown>, { studioCopy = false } = {}) {
  return planCommands("meditate-crane", {
    root: "/studio",
    blender: "blender",
    python: "python3",
    outDir: "/tmp/out",
    settings,
    subject3dFile: settings.subject3d ? "/tmp/out/subject.json" : null,
    exists: (p: string) => (p.endsWith("terrace_set2.py") ? (studioCopy ? p.startsWith("/studio/") : p === repoTerracePath()) : p.startsWith("/studio/")),
  });
}

const passOf = (argv: string[]) => argv[argv.indexOf("--pass") + 1];
const valueOf = (argv: string[], flag: string) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
const terracePasses = (commands: string[][]) => commands.filter((argv) => argv.includes("--pass"));

const NO_ROW = "no camera row, no resampling";
const hasRow = (settings: Record<string, unknown>) => settings.prow !== "" && settings.prow != null;

/** A command with its `--prow <row>` pair taken out: what main planned for a shot that had no row. */
function withoutRow(argv: string[]) {
  const at = argv.indexOf("--prow");
  return at < 0 ? argv : [...argv.slice(0, at), ...argv.slice(at + 2)];
}

describe("a shot with no camera and no size named", () => {
  it("plans every command exactly as main did", () => {
    expect(Object.keys(before).sort()).toEqual(Object.keys(SCENARIOS).sort());
    expect(Object.entries(SCENARIOS).filter(([, settings]) => !hasRow(settings)).map(([name]) => name)).toEqual([NO_ROW]);
    for (const [name, settings] of Object.entries(SCENARIOS)) {
      if (!hasRow(settings)) continue;
      const now = planned(planCommands, settings);
      expect(now, name).toEqual(before[name]);
      expect(now.ok, name).toBe(true);
      for (const argv of now.commands ?? []) for (const flag of NEW_FLAGS) expect(argv, `${name}: ${flag}`).not.toContain(flag);
    }
    // the fixture covers every kind of command the planner writes
    const all = Object.values(before as Record<string, { commands: string[][] }>).flatMap((p) => p.commands);
    expect(new Set(terracePasses(all).map(passOf))).toEqual(new Set(["env", "depth", "fg"]));
    expect(all.some((argv) => argv.some((a) => a.endsWith("crane_launch.py")))).toBe(true);
    expect(all.some((argv) => argv.some((a) => a.endsWith("subject3d_relief.py")))).toBe(true);
    expect(all.some((argv) => argv.some((a) => a.endsWith("crane_finish.py")))).toBe(true);
    expect(all.some((argv) => argv.includes("--lock-json"))).toBe(true);
    expect(all.some((argv) => argv.includes("--keys"))).toBe(true);
  });

  it("the one difference from main: a shot with no camera row is not planned, where main built the set at 960", () => {
    // main planned this shot, with no --prow in any command
    expect(before[NO_ROW].ok).toBe(true);
    for (const argv of before[NO_ROW].commands) expect(argv).not.toContain("--prow");
    // now it is refused, with the reason and nothing else
    const now = planCommands("meditate-crane", { root: "/studio", blender: "blender", python: "python3", outDir: "/tmp/out", settings: SCENARIOS[NO_ROW], exists: (p: string) => p.endsWith("terrace_set2.py") ? p === repoTerracePath() : p.startsWith("/studio/") });
    expect(now.ok).toBe(false);
    if (!now.ok) expect(now.missing).toEqual([worker.CAMERA_ROW_EMPTY]);
    // and with the row named, the commands are main's with that one pair added to each pass
    const named = planned(planCommands, { ...SCENARIOS[NO_ROW], prow: 926 });
    expect(named.ok).toBe(true);
    expect(named.commands.map(withoutRow)).toEqual(before[NO_ROW].commands);
    for (const argv of named.commands) expect(valueOf(argv, "--prow")).toBe("926");
    expect(worker.CAMERA_ROW_EMPTY).toContain("926");
    expect(worker.CAMERA_ROW_EMPTY).toContain("960");
  });

  it("is also what empty strings and nulls plan: an empty box is not a zero", () => {
    const empty = { camera_focal: "", camera_height: null, camera_tilt: undefined, fg_scale: "", fg_pivot_x: null, fg_pivot_y: "", fg_pivot_z: undefined };
    for (const [name, settings] of Object.entries(SCENARIOS)) if (hasRow(settings)) expect(planned(planCommands, { ...settings, ...empty }), name).toEqual(before[name]);
  });

  it("is not queued without a camera row, in the app and over MCP, preview or full, keyed or not", () => {
    for (const lib of [worker, edge]) {
      const plain = { plate: "p", clean: "c", layers: "l", frames: 8, pct: 200, rise: 0, push: 0, side: 0, tilt: 0, pan: 0 };
      const keyed = { plate: "p", clean: "c", layers: "l", pct: 200, keyframes: [{ frame: 1, rise: 0, push: 0, side: 0, tilt: 0, pan: 0 }, { frame: 8, rise: 0.1, push: 0, side: 0, tilt: 0, pan: 0 }] };
      for (const raw of [plain, keyed]) {
        const saved = lib.parseCrane(raw);
        // saving a shot with no row is allowed: it is a draft
        expect(saved.errors).toEqual([]);
        for (const preview of [false, true]) {
          expect(lib.queueErrors(saved.move, { preview })).toEqual([lib.CAMERA_ROW_EMPTY]);
          expect(lib.queueErrors(lib.parseCrane({ ...raw, prow: 926 }).move, { preview })).toEqual([]);
        }
      }
    }
    expect(edge.CAMERA_ROW_EMPTY).toBe(worker.CAMERA_ROW_EMPTY);
  });

  it("says the camera numbers a job will use, so an empty box is never a hidden number", () => {
    for (const lib of [worker, edge]) {
      expect(lib.cameraSummary(lib.parseCrane({ prow: 926 }).move)).toBe(
        "A job from this shot uses: camera row 926; focal 1564.45 px of 1080 (the set's own, camera 6547's); height 1 m (the set's own, camera 6547's); tilt 0° (the set's own, camera 6547's); his card unscaled.",
      );
      expect(lib.cameraSummary(lib.blankCrane())).toContain("camera row EMPTY, so the job will not be queued");
      expect(lib.cameraSummary(lib.blankCrane())).not.toContain("960");
      expect(lib.cameraSummary(lib.parseCrane({ prow: 948, ...CAMERA_6550, ...HIS_SIZE }).move)).toBe(
        "A job from this shot uses: camera row 948; focal 782.225 px of 1080 (this shot's); height 0.2713 m (this shot's); tilt -0.681° (this shot's); his size 0.9 about the floor point -0.0402, -1, -2.5414.",
      );
    }
    // the numbers the summary calls the set's own are the ones terrace_set2.py and the launcher fall back to
    const set = readFileSync(resolve(HERE, "terrace_set2.py"), "utf8");
    expect(set).toContain(`g("--F", ${worker.SET_FOCAL})`);
    expect(set).toContain(`g("--H", ${worker.SET_HEIGHT.toFixed(1)})`);
    expect(set).toContain(`g("--tilt-cam", ${worker.SET_TILT.toFixed(1)})`);
  });

  it("parses to an empty move and sends nothing to the job, in the worker and in the edge copy", () => {
    for (const lib of [worker, edge]) {
      const blank = lib.blankCrane();
      for (const field of ["cameraFocal", "cameraHeight", "cameraTilt", "fgScale", "fgPivotX", "fgPivotY", "fgPivotZ"]) expect(blank[field], field).toBeNull();
      const parsed = lib.parseCrane({ plate: "p", clean: "c", layers: "l", frames: 8, pct: 200, rise: 0, push: 0, side: 0, tilt: 0, pan: 0, prow: 926 });
      expect(parsed.errors).toEqual([]);
      expect(lib.queueErrors(parsed.move)).toEqual([]);
      const inputs = lib.jobInputs(parsed.move);
      for (const key of lib.CAMERA_INPUT_KEYS) expect(inputs, key).not.toHaveProperty(key);
      expect(lib.jobAsksCamera({ inputs })).toBe(false);
      expect(lib.namesOwnCamera(parsed.move)).toBe(false);
    }
  });
});

describe("a shot that names its own camera", () => {
  it("gives the same camera to every pass, and to the launcher that reads it for the aim lock", () => {
    for (const extra of [{}, { preview: true }, lock, { ...lock, finish: { ppm: 600 } }]) {
      const p = plan({ ...withCard, ...CAMERA_6550, ...HIS_SIZE, ...extra });
      expect(p.ok, JSON.stringify(extra)).toBe(true);
      if (!p.ok) continue;
      const passes = terracePasses(p.commands);
      expect(passes.length).toBeGreaterThanOrEqual(2);
      for (const argv of passes) {
        expect(valueOf(argv, "--F")).toBe("782.225");
        expect(valueOf(argv, "--H")).toBe("0.2713");
        expect(valueOf(argv, "--tilt-cam")).toBe("-0.681");
        expect(valueOf(argv, "--prow")).toBe("926");
        expect(valueOf(argv, "--fg-scale")).toBe("0.9,-0.0402,-1,-2.5414");
        expect(argv).not.toContain("--fg-fold");
        // the set reads its flags in pairs after three paths: a flag without its value would shift every one after it
        const flags = argv.slice(argv.indexOf("--") + 1).filter((a) => !a.endsWith("terrace_set2.py")).slice(3);
        expect(flags.length % 2).toBe(0);
      }
      const moves = passes.map((argv) => JSON.stringify(cameraMoveArgs(argv)));
      expect(new Set(moves).size).toBe(1);
    }
  });

  it("gives the aim lock the set's own command line: one camera row and one focal, from one place", () => {
    // row named and the rest empty; then every number named
    for (const camera of [{}, CAMERA_6550, { ...CAMERA_6550, prow: 948 }]) {
      const p = plan({ ...withCard, ...lock, ...camera });
      expect(p.ok).toBe(true);
      if (!p.ok) continue;
      const passes = terracePasses(p.commands);
      expect(passes.map(passOf)).toEqual(["fg", "env", "depth"]);
      for (const argv of passes) {
        // the launcher is the script Blender runs, and the set is its first argument: both read the tokens after it
        const dash = argv.indexOf("--");
        expect(argv[dash - 1].endsWith("crane_launch.py")).toBe(true);
        expect(argv[dash + 1]).toBe(repoTerracePath());
        expect(argv).toContain("--lock-json");
        // each camera flag appears once, so the launcher's read and the set's read cannot differ
        for (const flag of ["--prow", "--F", "--H", "--tilt-cam", "--fg-scale"]) expect(argv.filter((a) => a === flag).length, flag).toBeLessThanOrEqual(1);
        expect(valueOf(argv, "--prow")).toBe(String((camera as { prow?: number }).prow ?? 926));
        expect(valueOf(argv, "--F")).toBe("camera_focal" in camera ? "782.225" : undefined);
      }
    }
    // no row: there is no command for the lock to read a second row from
    expect(plan({ ...withCard, ...lock, prow: "" }).ok).toBe(false);
  });

  it("sends only the numbers the shot set", () => {
    const p = plan({ ...base, camera_height: 0.2713 });
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    for (const argv of terracePasses(p.commands)) {
      expect(valueOf(argv, "--H")).toBe("0.2713");
      for (const flag of ["--F", "--tilt-cam", "--fg-scale"]) expect(argv).not.toContain(flag);
    }
    expect(p.notes.join(" ")).toContain("This shot's own camera: height 0.2713 m.");
    expect(p.notes.join(" ")).toContain("the set's own (focal 1564.45, height 1 m, level)");
  });

  it("names the flags the set, the launcher and the relief step really read", () => {
    const set = readFileSync(resolve(HERE, "terrace_set2.py"), "utf8");
    for (const flag of ['g("--F", 1564.45)', 'g("--prow", 960.0)', 'g("--H", 1.0)', 'g("--tilt-cam", 0.0)', 'opt["--fg-scale"]']) expect(set).toContain(flag);
    const launch = readFileSync(resolve(HERE, "crane_launch.py"), "utf8");
    for (const flag of ['"--F"', '"--prow"', '"--tilt-cam"', '"--fg-scale"']) expect(launch).toContain(`peek_option(rest, ${flag})`);
    // the launcher's defaults for a flag that is not sent are the set's own
    expect(launch).toContain("DEFAULT_F_BASE = 1564.45");
    expect(launch).toContain("DEFAULT_PROW = 960.0");
    const relief = readFileSync(resolve(HERE, "subject3d_relief.py"), "utf8");
    for (const flag of ['num("--focal", 1564.45)', 'num("--tilt-cam", 0.0)', 'num("--prow", 960.0)']) expect(relief).toContain(flag);
  });

  it("gives the 3D subject's relief step the shot's lens, and the tilt only when the camera tilts", () => {
    const tilted = plan({ ...withCard, ...CAMERA_6550, subject3d, preview: true });
    expect(tilted.ok).toBe(true);
    if (!tilted.ok) return;
    const first = tilted.commands[0];
    expect(first.some((a: string) => a.endsWith("subject3d_relief.py"))).toBe(true);
    expect(first.join(" ")).toContain("--card-m 2.2461 --focal 782.225 --tilt-cam -0.681 --prow 926");
    const level = plan({ ...withCard, camera_focal: 782.225, camera_tilt: 0, subject3d, preview: true });
    expect(level.ok).toBe(true);
    if (!level.ok) return;
    expect(level.commands[0].join(" ")).toContain("--card-m 2.2461 --focal 782.225");
    expect(level.commands[0]).not.toContain("--tilt-cam");
    expect(level.commands[0]).not.toContain("--prow");
  });

  it("never sends the fold: the crane tool has no fold, tilted camera or not", () => {
    for (const settings of [{ ...withCard, ...CAMERA_6550 }, { ...withCard, ...CAMERA_6550, fg_fold: "0.5,0.1", "fg-fold": "0.5,0.1" }]) {
      const p = plan(settings);
      expect(p.ok).toBe(true);
      if (p.ok) for (const argv of p.commands) expect(argv).not.toContain("--fg-fold");
    }
    expect(readFileSync(resolve(HERE, "allowlist.mjs"), "utf8")).not.toContain("fg-fold");
  });

  it("refuses a slipped key, with the range", () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ camera_focal: 15 }, "camera_focal must be a number from 50 to 40000"],
      [{ camera_height: 0 }, "camera_height must be a number from 0.01 to 50"],
      [{ camera_tilt: 681 }, "camera_tilt must be a number from -89 to 89"],
      [{ ...HIS_SIZE, fg_scale: 0 }, "fg_scale must be a number from 0.01 to 100"],
      [{ ...HIS_SIZE, fg_pivot_z: 5000 }, "fg_pivot must be a number from -1000 to 1000"],
      [{ ...HIS_SIZE, fg_pivot_z: "far" }, "fg_pivot_z must be a number"],
    ];
    for (const [extra, reason] of cases) {
      const p = plan({ ...withCard, ...extra });
      expect(p.ok).toBe(false);
      if (!p.ok) expect(p.error).toContain(reason);
    }
    // wide on purpose: a long lens, a camera on the floor, one on a crane, a steep look down
    for (const extra of [{ camera_focal: 9000 }, { camera_height: 0.05 }, { camera_height: 12 }, { camera_tilt: 60 }, { camera_tilt: -60 }, { ...HIS_SIZE, fg_scale: 3 }]) {
      expect(plan({ ...withCard, ...extra }).ok, JSON.stringify(extra)).toBe(true);
    }
  });

  it("refuses the Studio's older copy of the set, which would draw his card bent or ignore the camera", () => {
    for (const extra of [{ camera_focal: 782.225 }, { camera_height: 0.2713 }, { camera_tilt: -0.681 }, HIS_SIZE]) {
      const p = plan({ ...withCard, ...extra }, { studioCopy: true });
      expect(p.ok).toBe(false);
      if (!p.ok) expect(p.missing).toContain("The shot's own camera and his size need AVT's own terrace_set2.py and this worker is using the Studio's older copy. Update the worker (pull and restart), or clear the camera and his size on the shot.");
    }
    // a shot that names neither still runs on the Studio's copy, as before
    expect(plan(withCard, { studioCopy: true }).ok).toBe(true);
  });

  it("refuses the finish with another lens and camera 6547's pixels per metre", () => {
    const finish = { ...withCard, ...CAMERA_6550, finish: {} };
    const refused = plan(finish);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.missing).toEqual([worker.FINISH_NEEDS_PPM]);
    expect(plan({ ...finish, finish: { ppm: 600 } }).ok).toBe(true);
    // the set's own focal named in full is camera 6547's lens: nothing is borrowed from another camera
    expect(plan({ ...withCard, camera_focal: 1564.45, finish: {} }).ok).toBe(true);
    // a height or a tilt alone does not change his pixels per metre
    expect(plan({ ...withCard, camera_height: 0.5, camera_tilt: 3, finish: {} }).ok).toBe(true);
    // a preview is never finished, so it is not stopped
    expect(plan({ ...finish, preview: true }).ok).toBe(true);
    for (const lib of [worker, edge]) {
      const move = lib.parseCrane({ plate: "p", clean: "c", layers: "l", prow: 948, frames: 8, pct: 200, rise: 0, push: 0, side: 0, tilt: 0, pan: 0, fg_dir: "him/fg", finish_on: true, camera_focal: 782.225 }).move;
      expect(lib.queueErrors(move)).toEqual([lib.FINISH_NEEDS_PPM]);
      expect(lib.queueErrors(move, { preview: true })).toEqual([]);
      expect(lib.queueErrors({ ...move, finishPpm: 600 })).toEqual([]);
    }
  });
});

describe("his size", () => {
  it("is all four numbers or none: no floor point is made up", () => {
    for (const drop of ["fg_scale", "fg_pivot_x", "fg_pivot_y", "fg_pivot_z"]) {
      const part = { ...HIS_SIZE, [drop]: "" };
      const p = plan({ ...withCard, ...part });
      expect(p.ok, drop).toBe(false);
      if (!p.ok) expect(p.missing).toEqual([worker.HIS_SIZE_PARTIAL]);
      for (const lib of [worker, edge]) {
        const parsed = lib.parseCrane(part);
        expect(parsed.ok).toBe(false);
        expect(parsed.errors).toEqual([lib.HIS_SIZE_PARTIAL]);
        // and a part of it never reaches a job
        expect(lib.jobInputs(parsed.move)).not.toHaveProperty("fg_scale");
        expect(lib.jobInputs(parsed.move)).not.toHaveProperty("fg_pivot_x");
      }
    }
    expect(worker.HIS_SIZE_PARTIAL).toContain("No floor point is assumed");
  });

  it("a floor point at zero is a number, not an empty box", () => {
    const p = plan({ ...withCard, fg_scale: 0.9, fg_pivot_x: 0, fg_pivot_y: -1, fg_pivot_z: -2.5 });
    expect(p.ok).toBe(true);
    if (p.ok) expect(valueOf(terracePasses(p.commands)[0], "--fg-scale")).toBe("0.9,0,-1,-2.5");
    for (const lib of [worker, edge]) {
      const parsed = lib.parseCrane({ fgScale: 0.9, fgPivotX: 0, fgPivotY: -1, fgPivotZ: -2.5 });
      expect(parsed.errors).toEqual([]);
      expect(lib.jobInputs(parsed.move)).toMatchObject({ fg_scale: 0.9, fg_pivot_x: 0, fg_pivot_y: -1, fg_pivot_z: -2.5 });
    }
  });

  it("says so when the shot has no card of him to scale", () => {
    const p = plan({ ...base, ...HIS_SIZE });
    expect(p.ok).toBe(true);
    if (p.ok) expect(p.notes.join(" ")).toContain("His size is set and the shot has no card of him");
  });
});

describe("the shot's camera in the move rules, worker and edge copy alike", () => {
  it("reads both spellings, keeps the numbers through a save, and sends them to the job", () => {
    for (const lib of [worker, edge]) {
      const snake = lib.parseCrane({ ...CAMERA_6550, ...HIS_SIZE });
      const camel = lib.parseCrane({ cameraFocal: 782.225, cameraHeight: 0.2713, cameraTilt: -0.681, fgScale: 0.9, fgPivotX: -0.0402, fgPivotY: -1, fgPivotZ: -2.5414 });
      expect(snake.errors).toEqual([]);
      expect(camel.move).toEqual(snake.move);
      expect(snake.move).toMatchObject({ cameraFocal: 782.225, cameraHeight: 0.2713, cameraTilt: -0.681, fgScale: 0.9, fgPivotX: -0.0402, fgPivotY: -1, fgPivotZ: -2.5414 });
      // what is saved on the shot is the move: read back, it is the same
      expect(lib.parseCrane(JSON.parse(JSON.stringify(snake.move))).move).toEqual(snake.move);
      const inputs = lib.jobInputs(snake.move);
      expect(inputs).toMatchObject({ ...CAMERA_6550, ...HIS_SIZE });
      expect(lib.jobAsksCamera({ inputs })).toBe(true);
      expect(lib.jobAsksCamera({ inputs: { fg_scale: 0.9 } })).toBe(true);
      expect(lib.jobAsksCamera({ inputs: { camera_tilt: 0 } })).toBe(true);
      for (const odd of [null, undefined, "x", {}, { inputs: [] }, { inputs: { camera_focal: "" } }, { inputs: { camera_focal: null } }]) expect(lib.jobAsksCamera(odd)).toBe(false);
      expect(lib.parseCrane({ camera_focal: 15 }).errors).toEqual(["Camera focal length must be from 50 to 40000"]);
      expect(lib.parseCrane({ camera_tilt: 681 }).errors).toEqual(["Camera tilt must be from -89 to 89"]);
    }
    expect(edge.BOUNDS).toEqual(worker.BOUNDS);
    expect(edge.CAMERA_INPUT_KEYS).toEqual(worker.CAMERA_INPUT_KEYS);
    expect(edge.HIS_SIZE_PARTIAL).toBe(worker.HIS_SIZE_PARTIAL);
    expect(edge.FINISH_NEEDS_PPM).toBe(worker.FINISH_NEEDS_PPM);
    expect(edge.OWN_CAMERA_SET_NOTE).toBe(worker.OWN_CAMERA_SET_NOTE);
  });

  it("is something this worker says it can do, so AVT never hands such a job to an older worker", () => {
    expect(WORKER_CAN).toContain("camera");
    const api = readFileSync(resolve(HERE, "../../supabase/functions/edit-render-worker-api/index.ts"), "utf8");
    expect(api).toContain('jobAsksCamera(row.settings) && !(Array.isArray(body.can) && body.can.includes("camera"))');
  });

  it("does not give 6547's leaves-the-set estimate for another camera", () => {
    const far = { plate: "p", clean: "c", layers: "l", frames: 48, pct: 200, rise: 3, push: 4, side: 0, tilt: -30, pan: 0 };
    for (const lib of [worker, edge]) {
      const plain = lib.parseCrane(far).move;
      expect(lib.setWarning(plain)).toMatch(/leaves the set at about frame \d+/);
      for (const extra of [{ camera_focal: 782.225 }, { camera_height: 0.2713 }, { camera_tilt: 0 }]) {
        const own = lib.parseCrane({ ...far, ...extra }).move;
        expect(lib.setWarning(own)).toBe(lib.OWN_CAMERA_SET_NOTE);
        const inside = lib.withInsideSet(own);
        expect(inside.insideReport).toContain(lib.OWN_CAMERA_SET_NOTE);
        expect(inside.insideReport).toContain("The move was not changed.");
        expect(inside.proposedZoomEnd).toBeUndefined();
        expect(inside.rise).toBe(3);
      }
      // his size alone is not a camera: the estimate is 6547's and still stands
      expect(lib.setWarning(lib.parseCrane({ ...far, ...HIS_SIZE }).move)).toMatch(/leaves the set/);
    }
  });

  it("projects his point through the shot's own camera", () => {
    for (const lib of [worker, edge]) {
      const still = { rise: 0, push: 0, side: 0, tilt: 0, pan: 0 };
      // at the still camera's own pose a point of his card is at its own plate pixel, whatever the camera
      for (const camera of [{}, { prow: 926 }, CAMERA_6550, { camera_focal: 1564.45, camera_tilt: 13.9, camera_height: 0.68, prow: 948 }]) {
        const move = lib.parseCrane({ ...camera, subject_row: 2110, subject_col: 995, fg_distance: 2.2461 }).move;
        const at = lib.projectSubject(move, still);
        expect(at.col).toBeCloseTo(995, 6);
        expect(at.row).toBeCloseTo(2110, 6);
      }
      // the camera is read in the shot's own units: base pixels in, plate pixels used
      expect(lib.shotCamera(lib.parseCrane({ camera_focal: 782.225, prow: 948, camera_height: 0.2713, camera_tilt: -0.681 }).move)).toEqual({
        focalPx: 1564.45, principalCol: 1080, principalRow: 1896, height: 0.2713, tiltDeg: -0.681,
      });
      expect(lib.shotCamera(lib.blankCrane())).toEqual({ focalPx: 3128.9, principalCol: 1080, principalRow: 1852, height: 1, tiltDeg: 0 });
      // a rise moves him down the picture by rise x focal / distance on a level camera: half as far through half the focal
      const level = lib.parseCrane({ prow: 926, subject_row: 1852, subject_col: 1080, fg_distance: 2 }).move;
      const wide = lib.parseCrane({ prow: 926, camera_focal: 782.225, subject_row: 1852, subject_col: 1080, fg_distance: 2 }).move;
      const up = { ...still, rise: 0.1 };
      expect(lib.projectSubject(level, up).row - 1852).toBeCloseTo((0.1 * 3128.9) / 2, 6);
      expect(lib.projectSubject(wide, up).row - 1852).toBeCloseTo((0.1 * 1564.45) / 2, 6);
      // his size moves his point toward the floor point: at 0.9 it sits 0.9 of the way out from it
      const sized = lib.parseCrane({ prow: 926, subject_row: 1500, subject_col: 1080, fg_distance: 2, fg_scale: 0.9, fg_pivot_x: 0, fg_pivot_y: -1, fg_pivot_z: -2 }).move;
      const floorRow = 1852 + (1 / 2) * 3128.9;
      expect(lib.projectSubject(sized, still).row).toBeCloseTo(floorRow + 0.9 * (1500 - floorRow), 6);
    }
  });
});

// Number() reads " ", false and [] as 0, true as 1 and "0x10" as 16. A camera row of 0 would build the set on the
// frame's top edge. The camera row and the numbers added with it take a finite number or a plain decimal string only.
describe("the camera row and the numbers added with it are read strictly", () => {
  const NOT_NUMBERS: [string, unknown][] = [
    ['" "', " "], ["false", false], ["true", true], ["[]", []], ["{}", {}], ['"0x10"', "0x10"], ['"1e3"', "1e3"],
    ['"abc"', "abc"], ['"9 26"', "9 26"], ['"926px"', "926px"], ['"-"', "-"], ['"."', "."], ["NaN", NaN], ["Infinity", Infinity], ['"Infinity"', "Infinity"],
  ];
  const NUMBERS: [unknown, number][] = [["926", 926], ["926 ", 926], [" 926", 926], [926, 926], ["926.5", 926.5], ["+926", 926], ["0926", 926], ["926.", 926]];
  const OTHERS: [string, string, string, string, number][] = [
    // crane_json field, job input, the app's words, the worker's words, a number the field takes
    ["cameraFocal", "camera_focal", "Camera focal length", "camera_focal", 782.225],
    ["cameraHeight", "camera_height", "Camera height", "camera_height", 0.2713],
    ["cameraTilt", "camera_tilt", "Camera tilt", "camera_tilt", -0.681],
    ["fgScale", "fg_scale", "His size", "fg_scale", 0.9],
    ["fgPivotX", "fg_pivot_x", "His size, floor point x", "fg_pivot_x", -0.0402],
    ["fgPivotY", "fg_pivot_y", "His size, floor point y", "fg_pivot_y", -1],
    ["fgPivotZ", "fg_pivot_z", "His size, floor point z", "fg_pivot_z", -2.5414],
  ];

  it("plainNumber: null for an empty box, NaN for what is not a number, the number otherwise", () => {
    for (const lib of [worker, edge]) {
      for (const empty of [undefined, null, ""]) expect(lib.plainNumber(empty)).toBeNull();
      for (const [name, value] of NOT_NUMBERS) expect(lib.plainNumber(value), name).toBeNaN();
      for (const [value, n] of NUMBERS) expect(lib.plainNumber(value), JSON.stringify(value)).toBe(n);
      expect(lib.plainNumber("-0.681")).toBe(-0.681);
      expect(lib.plainNumber(".5")).toBe(0.5);
      expect(lib.plainNumber(0)).toBe(0);
      expect(lib.plainNumber("0")).toBe(0);
    }
  });

  it("a camera row that is not a number is the empty row's refusal at the save, never row 0, 1 or 16", () => {
    for (const lib of [worker, edge]) {
      for (const [name, value] of NOT_NUMBERS) {
        const parsed = lib.parseCrane({ prow: value });
        expect(parsed.ok, name).toBe(false);
        expect(parsed.errors, name).toEqual([lib.CAMERA_ROW_EMPTY]);
        expect(parsed.move.prow, name).toBeNull();
        expect(lib.cameraSummary(parsed.move), name).toContain("camera row EMPTY");
      }
      for (const [value, n] of NUMBERS) {
        const parsed = lib.parseCrane({ prow: value });
        expect(parsed.ok, JSON.stringify(value)).toBe(true);
        expect(parsed.move.prow, JSON.stringify(value)).toBe(n);
      }
      // a real row out of range keeps its own reason
      expect(lib.parseCrane({ prow: 9000 }).errors).toEqual(["Camera row must be from 0 to 8000"]);
    }
  });

  it("a camera row that is not a number is refused in the worker, and no command is planned", () => {
    for (const [name, value] of NOT_NUMBERS) {
      const p = plan({ ...withCard, prow: value });
      expect(p.ok, name).toBe(false);
      if (!p.ok) {
        expect(p.missing, name).toEqual([worker.CAMERA_ROW_EMPTY]);
        expect((p as { commands?: unknown }).commands, name).toBeUndefined();
      }
    }
    for (const [value, n] of NUMBERS) {
      const p = plan({ ...withCard, prow: value });
      expect(p.ok, JSON.stringify(value)).toBe(true);
      if (p.ok) for (const argv of terracePasses(p.commands)) expect(valueOf(argv, "--prow"), JSON.stringify(value)).toBe(String(n));
    }
    const far = plan({ ...withCard, prow: 9000 });
    expect(far.ok).toBe(false);
    if (!far.ok) expect(far.missing).toEqual(["prow must be a number from 0 to 8000"]);
  });

  it("the other new numbers say \"must be a number\", at the save in both spellings and in the worker", () => {
    for (const [field, input, label, key] of OTHERS) {
      for (const [name, value] of NOT_NUMBERS) {
        for (const lib of [worker, edge]) {
          for (const spelling of [field, input]) {
            const parsed = lib.parseCrane({ prow: 926, [spelling]: value });
            expect(parsed.ok, `${spelling} ${name}`).toBe(false);
            expect(parsed.errors, `${spelling} ${name}`).toContain(`${label} must be a number`);
            expect(parsed.move[field], `${spelling} ${name}`).toBeNull();
          }
        }
        const p = plan({ ...withCard, ...CAMERA_6550, ...HIS_SIZE, [input]: value });
        expect(p.ok, `${input} ${name}`).toBe(false);
        if (!p.ok) expect(p.missing, `${input} ${name}`).toContain(`${key} must be a number`);
      }
    }
  });

  it("the other new numbers take a number, or a plain decimal with spaces round it", () => {
    for (const [field, input, , , good] of OTHERS) {
      for (const value of [good, String(good), ` ${good} `]) {
        for (const lib of [worker, edge]) expect(lib.parseCrane({ prow: 926, ...CAMERA_6550, ...HIS_SIZE, [input]: value }).move[field], `${input} ${JSON.stringify(value)}`).toBe(good);
        const p = plan({ ...withCard, ...CAMERA_6550, ...HIS_SIZE, [input]: value });
        expect(p.ok, `${input} ${JSON.stringify(value)}`).toBe(true);
        expect(p, `${input} ${JSON.stringify(value)}`).toEqual(plan({ ...withCard, ...CAMERA_6550, ...HIS_SIZE }));
      }
    }
  });

  it("a blank or false tilt or floor point is not a zero", () => {
    // Number(" ") and Number(false) are 0, and 0 is a real tilt and a real floor point
    for (const value of [" ", false, []]) {
      const tilt = plan({ ...withCard, camera_tilt: value });
      expect(tilt.ok).toBe(false);
      if (!tilt.ok) expect(tilt.missing).toEqual(["camera_tilt must be a number"]);
      const pivot = plan({ ...withCard, ...HIS_SIZE, fg_pivot_x: value });
      expect(pivot.ok).toBe(false);
      if (!pivot.ok) expect(pivot.missing).toEqual(["fg_pivot_x must be a number"]);
    }
    // three numbers and one box that is not a number: refused as not a number, and not dropped to "three of four"
    const three = plan({ ...withCard, fg_scale: 0.9, fg_pivot_x: 0, fg_pivot_y: -1, fg_pivot_z: "0x10" });
    expect(three.ok).toBe(false);
    if (!three.ok) expect(three.missing).toEqual(["fg_pivot_z must be a number"]);
  });
});
