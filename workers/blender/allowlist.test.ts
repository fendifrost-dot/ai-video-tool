import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cameraMoveArgs, planCommands, reliefScriptPath, repoTerracePath, studioPath, FINISH_TRACK_POINT, finishScriptPath } from "./allowlist.mjs";
import { C16_REGRESSION_INPUTS, CAMERA_ROW_EMPTY, sampleMove } from "./craneMove.mjs";

const craneSettings = {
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

const PLATE = "/studio/STUDIO/terrace/plates/c16.png";
const CLEAN = "/studio/STUDIO/terrace/plates/c16_clean.png";

function craneExists(p: string) {
  return p.endsWith("terrace_set2.py") || p === PLATE || p === CLEAN;
}

describe("blender allowlist", () => {
  it("falls back to the Studio set only when the AVT copy is missing, and says so", () => {
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "/Applications/Blender.app/Contents/MacOS/Blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: craneSettings,
      exists: (p: string) => p === "/studio/STUDIO/terrace/terrace_set2.py" || p === PLATE || p === CLEAN,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.commands[0][6]).toBe("/studio/STUDIO/terrace/terrace_set2.py");
    expect(JSON.stringify(plan)).toContain("came from the Studio");
  });

  it("builds the locked crane command only for a script that is on disk", () => {
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "/Applications/Blender.app/Contents/MacOS/Blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: craneSettings,
      exists: craneExists,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.commands).toHaveLength(2);
    expect(plan.commands[0].slice(0, 6)).toEqual([
      "/Applications/Blender.app/Contents/MacOS/Blender",
      "--python-exit-code",
      "1",
      "-b",
      "--factory-startup",
      "-P",
    ]);
    // The set ships with AVT (9 Dec 2026): the repo copy, not the Studio file.
    expect(plan.commands[0][6]).toBe(repoTerracePath());
    expect(plan.commands[0][6].endsWith("workers/blender/terrace_set2.py")).toBe(true);
    const joined = plan.commands[0].join(" ");
    expect(joined).toContain("--rise 0.3");
    expect(joined).toContain("--push 0.22");
    expect(joined).toContain("--side 0.05");
    expect(joined).toContain("--tilt -6");
    expect(joined).toContain("--pan 0.6");
    expect(joined).toContain("--ease sine");
    expect(joined).toContain("--frames 192");
    expect(joined).toContain("--pct 200");
    expect(joined).toContain("--pass env");
    expect(plan.commands[1].join(" ")).toContain("--pass depth");
    expect(joined).not.toMatch(/audio|song|finish_rap|perfmatch/i);
    expect(scriptArgs(plan.commands[0]).positionals).toEqual([PLATE, CLEAN, "/tmp/out/env"]);
    expect(scriptArgs(plan.commands[1]).positionals).toEqual([PLATE, CLEAN, "/tmp/out/depth"]);
  });

  it("uses a plate staged in the scratch dir when it is not under the Studio root", () => {
    const staged = "/tmp/out/STUDIO/terrace/plates/c16.png";
    const stagedClean = "/tmp/out/STUDIO/terrace/plates/c16_clean.png";
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: craneSettings,
      exists: (p) => p.endsWith("terrace_set2.py") || p === staged || p === stagedClean,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(scriptArgs(plan.commands[0]).positionals).toEqual([staged, stagedClean, "/tmp/out/env"]);
  });

  it("names a missing plate instead of launching terrace_set2.py without it", () => {
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: { layers: craneSettings.layers, clean: craneSettings.clean },
      exists: (p) => p.endsWith("terrace_set2.py") || p === CLEAN,
    });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.error).toMatch(/plate is not set/);
  });

  it("matches terrace_set2.py argparse: three positionals, then only documented flags", () => {
    const cli = terraceCli();
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: craneSettings,
      exists: craneExists,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    for (const argv of plan.commands) {
      const parsed = scriptArgs(argv);
      expect(parsed.positionals).toHaveLength(cli.positionals.length);
      expect(cli.positionals).toEqual(["plate", "clean", "out_dir"]);
      for (const [flag, value] of parsed.flags) {
        expect(cli.options.has(flag), `${cli.source} has no --${flag}`).toBe(true);
        if (flag === "pass") expect(cli.passChoices.has(value)).toBe(true);
      }
      const flag = Object.fromEntries(parsed.flags);
      expect(Number(flag.rise)).toBeCloseTo(0.3, 5);
      expect(Number(flag.push)).toBeCloseTo(0.22, 5);
      expect(Number(flag.side)).toBeCloseTo(0.05, 5);
      expect(Number(flag.tilt)).toBe(-6);
      expect(Number(flag.pan)).toBeCloseTo(0.6, 5);
      expect(flag.ease).toBe("sine");
      expect(flag.frames).toBe("192");
      expect(flag.pct).toBe("200");
    }
  });

  it("names a missing Meditate script instead of inventing one", () => {
    const plan = planCommands("his-take-in-a-built-plate", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: {},
      exists: () => false,
    });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.error).toMatch(/relight_plate.py/);
    expect(plan.error).toMatch(/apply_grade_placed.py/);
  });

  it("builds relight then grade with the locked flags and no song mux", () => {
    const plan = planCommands("his-take-in-a-built-plate", {
      root: "/studio",
      blender: "blender",
      python: "/Users/workhard/.avt-venv/bin/python",
      outDir: "/tmp/out",
      exists: (p) => p.endsWith("relight_plate.py") || p.endsWith("apply_grade_placed.py"),
      settings: {
        model: "beeble_test/relight/model.npz",
        passes: "E4x/passes",
        take_frames: "E4x/take",
        placed_frames: "E4x/static_fg",
        homography: "relight_sunB/take_to_placed_H.npy",
        fold: "integrate/fold_dump.npy",
        first: 1,
        last: 96,
      },
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.commands[0][0]).toBe("/Users/workhard/.avt-venv/bin/python");
    expect(plan.commands[0]).toContain("-I");
    expect(plan.commands[0]).toContain("--face");
    expect(plan.commands[0]).toContain("0.85");
    expect(plan.commands[1]).toContain("--sat");
    expect(plan.commands[1].join(" ")).not.toMatch(/finish_rap|perfmatch|\.wav/);
  });

  it("gives env and depth separate folders and reviews the env frames", () => {
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: craneSettings,
      exists: craneExists,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.reviewDir).toBe("/tmp/out/env");
    expect(plan.passDirs).toEqual({ env: "/tmp/out/env", depth: "/tmp/out/depth" });
    expect(plan.commands[0].join(" ")).not.toContain("--cards");
  });

  it("does not invent a distance for the racks card", () => {
    const card = "terrace/weapons_6547c/racks_rgba.png";
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: { ...craneSettings, cards: card },
      exists: (p: string) => craneExists(p) || p === `/studio/${card}`,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.commands[0].join(" ")).not.toContain("--cards");
    expect(plan.notes.join(" ")).toMatch(/No distance is filled in/);
    const cli = terraceCli();
    expect(cli.options.has("cards")).toBe(true);
  });

  it("passes the verified 6547 camera row and interpolation: --prow 926 --interp Cubic", () => {
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: craneSettings,
      exists: craneExists,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    for (const argv of plan.commands) {
      const flags = Object.fromEntries(scriptArgs(argv).flags);
      expect(Number(flags.prow)).toBe(926);
      expect(flags.interp).toBe("Cubic");
    }
  });

  it("refuses a path that leaves the Studio root", () => {
    expect(studioPath("/studio", "../etc/passwd")).toBeNull();
    expect(studioPath("/studio", "/etc/passwd")).toBeNull();
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: { layers: "../secret" },
      exists: () => true,
    });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.error).toMatch(/relative path/);
  });

  it("refuses an id that is not verified", () => {
    expect(planCommands("anything", { root: "/studio", blender: "b", python: "p", outDir: "/o" }).ok).toBe(false);
  });

  it("does not fill the c16 move when rise is left empty", () => {
    const { rise: _rise, ...rest } = craneSettings;
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: rest,
      exists: craneExists,
    });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.error).toMatch(/rise is not set/);
    expect(plan.error).not.toMatch(/0\.3/);
  });

  it("does not pass interp unless the shot set it, and does not run without a camera row", () => {
    const { prow: _prow, interp: _interp, ...rest } = craneSettings;
    const planOf = (settings: Record<string, unknown>) => planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings,
      exists: craneExists,
    });
    const plan = planOf({ ...rest, prow: 926 });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const joined = plan.commands[0].join(" ");
    expect(joined).toContain("--prow 926");
    expect(joined).not.toContain("--interp");
    expect(joined).toContain("--step 1");
    // the script's own fallback row (960) is no camera's: an empty row stops the job with the reason
    for (const empty of [{}, { prow: "" }, { prow: null }]) {
      const refused = planOf({ ...rest, ...empty });
      expect(refused.ok).toBe(false);
      if (!refused.ok) expect(refused.missing).toEqual([CAMERA_ROW_EMPTY]);
    }
  });

  it("draws the set's outline soft only when the shot names an amount above 0", () => {
    const planWith = (extra: Record<string, unknown>, exists = craneExists) =>
      planCommands("meditate-crane", { root: "/studio", blender: "blender", python: "python3", outDir: "/tmp/out", settings: { ...craneSettings, ...extra }, exists });
    for (const off of [{}, { soft_edge: 0 }, { soft_edge: "" }, { soft_edge: null }]) {
      const plan = planWith(off);
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      expect(plan.commands.map((argv) => argv.join(" ")).join(" ")).not.toContain("--soft-edge");
    }
    const on = planWith({ soft_edge: 1.2, passes: ["env", "depth"] });
    expect(on.ok).toBe(true);
    if (!on.ok) return;
    expect(on.commands).toHaveLength(2);
    // the scene and its depth are cut the same way, so the depth of field sees the same outline
    for (const argv of on.commands) expect(argv.join(" ")).toContain("--soft-edge 1.2");
    // nothing but the outline changes: the same command with the flag taken out is the hard-cut command
    const hard = planWith({ passes: ["env", "depth"] });
    if (!hard.ok) return;
    const without = (argv: string[]) => argv.filter((part, i) => part !== "--soft-edge" && argv[i - 1] !== "--soft-edge");
    expect(on.commands.map(without)).toEqual(hard.commands);
    expect(planWith({ soft_edge: 9 }).ok).toBe(false);
    expect(planWith({ soft_edge: -1 }).ok).toBe(false);
    // an older copy of the set would ignore the flag and render the hard cut without a word
    const repoSet = repoTerracePath();
    const old = planWith({ soft_edge: 1 }, (path: string) => path !== repoSet && (craneExists(path) || path === "/studio/STUDIO/terrace/terrace_set2.py"));
    expect(old.ok).toBe(false);
    if (!old.ok) expect(old.error).toContain("The soft edge needs AVT's own terrace_set2.py");
  });

  it("adds the finish only when the shot switches it on, on the full-size render, after the three passes", () => {
    const fgDir = "terrace/c16/fg";
    const exists = (path: string) => craneExists(path) || path === `/studio/${fgDir}`;
    const planWith = (extra: Record<string, unknown>, has = exists) =>
      planCommands("meditate-crane", { root: "/studio", blender: "blender", python: "py", outDir: "/tmp/out", settings: { ...craneSettings, pct: 200, fg_dir: fgDir, fg_distance: 2.2461, ...extra }, exists: has });
    const off = planWith({});
    expect(off.ok).toBe(true);
    if (!off.ok) return;
    expect(off.finishFile).toBeNull();
    expect(off.commands.map((argv) => argv.join(" ")).join(" ")).not.toContain("crane_finish.py");
    expect(off.commands.map((argv) => argv.join(" ")).join(" ")).not.toContain("--track");

    const on = planWith({ finish: {}, passes: ["env"] });
    expect(on.ok).toBe(true);
    if (!on.ok) return;
    // the scene, the distance and his card are all rendered, then the finish runs last
    const passes = on.commands.filter((argv) => argv.includes("--pass")).map((argv) => argv[argv.indexOf("--pass") + 1]);
    expect([...passes].sort()).toEqual(["depth", "env", "fg"]);
    const last = on.commands[on.commands.length - 1];
    expect(last.slice(0, 3)).toEqual(["py", "-I", finishScriptPath()]);
    expect(last.slice(3, 13)).toEqual(["--env", "/tmp/out/env", "--depth", "/tmp/out/depth", "--fg", "/tmp/out/fg", "--out", "/tmp/out/finish", "--frames", "192"]);
    expect(on.finishFile).toBe("/tmp/out/finish/finished.mp4");
    // an empty finish is the chain's own numbers, every one of them written on the command
    expect(JSON.parse(last[last.indexOf("--settings") + 1])).toEqual({
      scene_gain_rgb: [0.701, 0.724, 0.679], white_plate: [163, 161, 157], white_source: [163, 161, 157], ppm: 1190, eye: 0.8, exposure: 0,
      f_stop: 11, wrap: 0.15, softness: 0, edge_tween: 6, edge_colour: 3, edge_choke: 0.15, grain: 1.7, vignette: 0.15,
    });
    // his pass writes the track the finish reads; the scene passes do not, and the camera move is the same on all three
    const pass = (name: string) => on.commands.find((argv) => argv[argv.indexOf("--pass") + 1] === name) ?? [];
    expect(pass("fg").join(" ")).toContain(`--track ${FINISH_TRACK_POINT}`);
    expect(pass("env").join(" ")).not.toContain("--track");
    expect(cameraMoveArgs(pass("fg"))).toEqual(cameraMoveArgs(pass("env")));
    expect(cameraMoveArgs(pass("depth"))).toEqual(cameraMoveArgs(pass("env")));
    // the passes themselves are the ones an unfinished render makes
    const plain = planWith({ passes: ["env", "depth", "fg"] });
    if (!plain.ok) return;
    const noTrack = (argv: string[]) => argv.filter((part, i) => part !== "--track" && argv[i - 1] !== "--track");
    expect(on.commands.slice(0, -1).map(noTrack).sort()).toEqual([...plain.commands].sort());

    // a shot's own numbers replace the chain's, one by one
    const own = planWith({ finish: { f_stop: 8, grain: 0, wrap: 0.1, scene_gain_rgb: [1, 1, 1] } });
    expect(own.ok).toBe(true);
    if (!own.ok) return;
    const sent = JSON.parse(own.commands[own.commands.length - 1].at(-1) ?? "{}");
    expect([sent.f_stop, sent.grain, sent.wrap, sent.scene_gain_rgb, sent.edge_tween]).toEqual([8, 0, 0.1, [1, 1, 1], 6]);
    // he is never softened and his colour is not changed here, whatever the job row says
    const pushy = planWith({ finish: { softness: 3, exposure: 1, white_plate: [255, 0, 0] } });
    if (!pushy.ok) return;
    const kept = JSON.parse(pushy.commands[pushy.commands.length - 1].at(-1) ?? "{}");
    expect([kept.softness, kept.exposure, kept.white_plate]).toEqual([0, 0, [163, 161, 157]]);

    for (const bad of [{ wrap: 0.5 }, { f_stop: 0 }, { grain: 99 }, { scene_gain_rgb: [1, 1] }, { scene_gain_rgb: [1, 1, 9] }]) expect(planWith({ finish: bad }).ok).toBe(false);
    const small = planWith({ finish: {}, pct: 100 });
    expect(small.ok).toBe(false);
    if (!small.ok) expect(small.error).toContain("2160×3840");
    const noCard = planCommands("meditate-crane", { root: "/studio", blender: "blender", python: "py", outDir: "/tmp/out", settings: { ...craneSettings, pct: 200, finish: {} }, exists: craneExists });
    expect(noCard.ok).toBe(false);
    if (!noCard.ok) expect(noCard.error).toContain("no card of him");
    const repoSet = repoTerracePath();
    // the scene gain and the pixels per metre are the terrace's own: the job log says so when the shot set neither
    expect(on.notes.join(" ")).toContain("The finish used the Meditate terrace's own measurement for the scene gain (the terrace to his white pillow) and his pixels per metre (camera 6547)");
    expect(planWith({ finish: { scene_gain_rgb: [1, 1, 1], ppm: 2000 } }).notes.join(" ")).not.toContain("own measurement");
    expect(planWith({ finish: { ppm: 119 } }).ok).toBe(false);
    const old = planWith({ finish: {} }, (path: string) => path !== repoSet && (exists(path) || path === "/studio/STUDIO/terrace/terrace_set2.py"));
    expect(old.ok).toBe(false);
    if (!old.ok) expect(old.error).toContain("The finish needs AVT's own terrace_set2.py");
  });

  it("leaves a preview unfinished and says so", () => {
    const fgDir = "terrace/c16/fg";
    const plan = planCommands("meditate-crane", {
      root: "/studio", blender: "blender", python: "py", outDir: "/tmp/out",
      settings: { ...craneSettings, fg_dir: fgDir, fg_distance: 2.2461, preview: true, finish: { f_stop: 8 } },
      exists: (path: string) => craneExists(path) || path === `/studio/${fgDir}`,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.finishFile).toBeNull();
    expect(plan.commands.map((argv) => argv.join(" ")).join(" ")).not.toContain("crane_finish.py");
    expect(plan.commands.some((argv) => argv[argv.indexOf("--pass") + 1] === "depth")).toBe(false);
    expect(plan.notes).toContain("The finish runs on the full render only. This preview is unfinished.");
  });

  it("does not put the soft edge on his card's pass", () => {
    const fgDir = "terrace/c16/fg";
    const plan = planCommands("meditate-crane", {
      root: "/studio", blender: "blender", python: "python3", outDir: "/tmp/out",
      settings: { ...craneSettings, soft_edge: 1, fg_dir: fgDir, fg_distance: 2.2461, preview: true },
      exists: (path: string) => craneExists(path) || path === `/studio/${fgDir}`,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const fgCmd = plan.commands.find((argv) => argv[argv.indexOf("--pass") + 1] === "fg");
    const envCmd = plan.commands.find((argv) => argv[argv.indexOf("--pass") + 1] === "env");
    expect(fgCmd?.join(" ")).not.toContain("--soft-edge");
    expect(envCmd?.join(" ")).toContain("--soft-edge 1");
    // the soft edge is not part of the camera move: his card and the scene still move alike
    expect(cameraMoveArgs(envCmd ?? [])).toEqual(cameraMoveArgs(fgCmd ?? []));
  });

  it("rebuilds the c16 command from the regression fixture, including step 1, and not as a default", () => {
    const card = C16_REGRESSION_INPUTS.cards;
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: C16_REGRESSION_INPUTS,
      exists: (p: string) => craneExists(p) || p === `/studio/${card}`,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const joined = plan.commands[0].join(" ");
    expect(joined).toContain("--rise 0.3");
    expect(joined).toContain("--push 0.22");
    expect(joined).toContain("--side 0.05");
    expect(joined).toContain("--tilt -6");
    expect(joined).toContain("--pan 0.6");
    expect(joined).toContain("--ease sine");
    expect(joined).toContain("--frames 192");
    expect(joined).toContain("--pct 200");
    expect(joined).toContain("--prow 926");
    expect(joined).toContain("--interp Cubic");
    expect(joined).toContain(`--cards /studio/${card}:6.03`);
    expect(joined).toContain("--step 1");
    expect(joined).not.toContain("--keys");
    expect(joined).not.toContain("--zoom");
  });

  it("accepts a deep push, a tight zoom, and a fast preview", () => {
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: { ...craneSettings, push: 4, zoom_start: 1, zoom_end: 3, preview: true },
      exists: craneExists,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const joined = plan.commands[0].join(" ");
    expect(joined).toContain("--push 4");
    expect(joined).toContain("--zoom0 1");
    expect(joined).toContain("--zoom1 3");
    expect(joined).toContain("--pct 50");
    expect(joined).toContain("--step 2");
    expect(joined).toContain("--samples 4");
    expect(joined).not.toContain("--frames-list");
    expect(joined).toContain("crane_launch.py");
    expect(joined).not.toContain("--only");
    expect(joined).not.toContain("--step 4");
    expect(joined).toContain("--frames 192");
    expect(plan.commands).toHaveLength(1);
    expect(plan.frameStep).toBe(1);
    expect(plan.sampled).toBeNull();
    expect(plan.commands.some((argv) => argv.includes("depth"))).toBe(false);
  });

  it("skips frames only when quick_check is on", () => {
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: { ...craneSettings, preview: true, quick_check: true },
      exists: craneExists,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const joined = plan.commands[0].join(" ");
    expect(joined).toMatch(/--frames-list 1,5,[0-9,]*192/);
    expect(plan.frameStep).toBe(4);
    expect(plan.sampled?.[0]).toBe(1);
    expect(plan.sampled?.[plan.sampled.length - 1]).toBe(192);
  });

  it("locks the close-up in Blender and does not send a zoom aim", () => {
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: {
        ...craneSettings,
        rise: 1.2,
        push: 1.5,
        side: 0,
        tilt: -12,
        pan: 0,
        zoom_start: 1,
        zoom_end: 3,
        subject_lock: true,
        lock: { x: 0.2, y: 0.8, follow: 40 },
        subject_row: 1080,
        subject_col: 500,
        fg_distance: 2.2461,
        preview: true,
      },
      exists: craneExists,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const joined = plan.commands.map((argv) => argv.join(" ")).join("\n");
    expect(joined).toContain("--subject-row 1080");
    expect(joined).toContain("--subject-col 500");
    expect(joined).toContain("--lock-distance 2.2461");
    expect(joined).toContain("--lock-json");
    expect(joined).toContain("--python-exit-code 1");
    expect(joined).not.toContain("--zoom-row");
    expect(joined).not.toContain("--zoom-col");
    expect(joined).toContain("crane_launch.py");
  });

  it("uses the same camera on the env pass and the fg pass", () => {
    const fg = "/studio/him/placed4k/static_fg";
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: {
        ...craneSettings,
        rise: 1.2,
        push: 1.5,
        tilt: -12,
        zoom_start: 1,
        zoom_end: 3,
        frames: 192,
        subject_lock: true,
        lock: { x: 0.5, y: 0.35, follow: 100, from: 40, to: 192 },
        lock_target_row: 2110,
        lock_target_col: 995,
        fg_dir: "him/placed4k/static_fg",
        fg_distance: 2.2461,
        preview: true,
      },
      exists: (path) => craneExists(path) || path === fg,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const env = plan.commands.find((argv) => argv.includes("--pass") && argv[argv.indexOf("--pass") + 1] === "env");
    const card = plan.commands.find((argv) => argv.includes("--pass") && argv[argv.indexOf("--pass") + 1] === "fg");
    expect(env).toBeTruthy();
    expect(card).toBeTruthy();
    expect(cameraMoveArgs(env)).toEqual(cameraMoveArgs(card));
    expect(plan.commands.indexOf(card)).toBeLessThan(plan.commands.indexOf(env));
    expect(card.join(" ")).toContain("--fg-dir");
    expect(env.join(" ")).not.toContain("--fg-dir");
    expect(env.join(" ")).toContain("--subject-row 2110");
    expect(card.join(" ")).toContain("--subject-row 2110");
    expect(env.join(" ")).toContain("--lock-distance 2.2461");
    expect(card.join(" ")).toContain("--lock-distance 2.2461");
  });

  it("aims the lock at the override point, not the saved subject point", () => {
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: {
        ...craneSettings,
        subject_lock: true,
        lock: { x: 0.5, y: 0.35, follow: 100 },
        subject_row: 2054,
        subject_col: 1007,
        lock_target_row: 900,
        lock_target_col: 1080,
        fg_distance: 2.2461,
        preview: true,
      },
      exists: craneExists,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const joined = plan.commands[0].join(" ");
    expect(joined).toContain("--subject-row 900");
    expect(joined).toContain("--subject-col 1080");
    expect(joined).not.toContain("--subject-row 2054");
  });

  it("stops the job when the aim lock has no point", () => {
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: {
        ...craneSettings,
        subject_lock: true,
        lock: { x: 0.5, y: 0.35, follow: 100 },
        fg_distance: 2.2461,
        preview: true,
      },
      exists: craneExists,
    });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.error).toMatch(/aim lock is on/);
  });

  it("sends a snap as keyframes and does not soften it back to sine", () => {
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: { ...craneSettings, ease: "snap", push: 4 },
      exists: craneExists,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const joined = plan.commands[0].join(" ");
    expect(joined).toContain("--keys");
    expect(joined).toContain(":n");
    expect(joined).not.toContain("--ease");
    expect(joined).not.toContain("--rise");
  });

  it("uses the home mirror when a T7 card path is unreadable", () => {
    const previous = process.env.AVT_MEDITATE_MIRROR;
    process.env.AVT_MEDITATE_MIRROR = "/mirror";
    try {
      const plan = planCommands("meditate-crane", {
        root: "/Volumes/T7/STUDIO",
        blender: "blender",
        python: "python3",
        outDir: "/tmp/out",
        settings: { ...craneSettings, fg_dir: "him/fg4k" },
        exists: (p: string) => p.endsWith("terrace_set2.py") || p.endsWith("c16.png") || p.endsWith("c16_clean.png") || p === "/mirror/him/fg4k",
      });
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      expect(plan.commands.some((argv) => argv.includes("--fg-dir") && argv.includes("/mirror/him/fg4k"))).toBe(true);
      expect(plan.notes.join(" ")).toMatch(/T7/);
    } finally {
      if (previous === undefined) delete process.env.AVT_MEDITATE_MIRROR;
      else process.env.AVT_MEDITATE_MIRROR = previous;
    }
  });

  it("renders his card with the same move and skips depth on a preview", () => {
    const fg = "him/fg4k_c13f";
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: { ...craneSettings, fg_dir: fg, fg_distance: 2.2461, preview: true, subject_row: 1852, subject_col: 1080, zoom_row: 1852, zoom_col: 1080 },
      exists: (p: string) => craneExists(p) || p === `/studio/${fg}`,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const fgCmd = plan.commands.find((argv) => argv.includes("fg"));
    expect(fgCmd?.join(" ")).toContain(`--fg-dir /studio/${fg}`);
    expect(fgCmd?.join(" ")).toContain("--fg-s 2.2461");
    expect(fgCmd?.join(" ")).toContain("--zoom-row 1852");
    expect(fgCmd?.join(" ")).toContain("--zoom-col 1080");
    expect(plan.commands.some((argv) => argv.includes("depth"))).toBe(false);
    expect(plan.composite).toBe(true);
  });

  describe("the 3D subject on a shot", () => {
    const fg = "him/fg4k_c13f";
    const plan3d = (subject3d: unknown, extra: Record<string, unknown> = {}, file: string | null = "/tmp/out/subject.json") =>
      planCommands("meditate-crane", {
        root: "/studio",
        blender: "blender",
        python: "/venv/python",
        outDir: "/tmp/out",
        settings: { ...craneSettings, fg_dir: fg, fg_distance: 2.2461, preview: true, ...(subject3d ? { subject3d } : {}), ...extra },
        exists: (p: string) => craneExists(p) || p === `/studio/${fg}`,
        subject3dFile: file,
      });

    it("adds nothing when the shot does not ask for it", () => {
      const plan = plan3d(null);
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      expect(plan.commands.flat().some((a) => String(a).includes("relief"))).toBe(false);
      expect(plan.commands.every((argv) => argv[0] === "blender")).toBe(true);
    });

    it("measures his depth for this shot first, then gives it to his pass only", () => {
      const plan = plan3d({ id: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b", depth: 0.8, smooth: 0.02, setback: 0.1, keys: [{ frame: 96, depth: 1 }, { frame: 1, depth: 0 }] });
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      const [first, ...rest] = plan.commands;
      expect(first[0]).toBe("/venv/python");
      expect(first[2]).toBe(reliefScriptPath());
      expect(first.join(" ")).toContain(`--subject /tmp/out/subject.json --fg-dir /studio/${fg} --out /tmp/out/fg_relief.npy --frames 192 --card-m 2.2461 --smooth 0.02 --setback 0.1`);
      const fgCmd = rest.find((argv) => argv.includes("fg"));
      const envCmd = rest.find((argv) => argv.includes("env"));
      expect(fgCmd?.join(" ")).toContain("--fg-relief /tmp/out/fg_relief.npy --fg-relief-gain 0.8 --fg-relief-keys 1:0,96:1");
      expect(envCmd?.join(" ")).not.toContain("relief");
      expect(cameraMoveArgs(envCmd ?? [])).toEqual(cameraMoveArgs(fgCmd ?? []));
    });

    it("leaves his head to the relief step unless the shot sets it, and passes a rounded head (0) through", () => {
      const id = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
      const auto = plan3d({ id });
      expect(auto.ok).toBe(true);
      if (!auto.ok) return;
      expect(auto.commands[0].join(" ")).not.toContain("--head-");
      const set = plan3d({ id, head: 0, headBlend: 0.25 });
      expect(set.ok).toBe(true);
      if (!set.ok) return;
      expect(set.commands[0].join(" ")).toContain("--head-until 0 --head-blend 0.25");
      const bad = plan3d({ id, head: 2 });
      expect(bad.ok).toBe(false);
    });

    it("takes the depth as measured when the shot names none", () => {
      const plan = plan3d({ id: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b" });
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      expect(plan.commands.find((argv) => argv.includes("fg"))?.join(" ")).toContain("--fg-relief-gain 1");
    });

    it("uses the shot's own depth when only one keyframe carries one, and says so", () => {
      const plan = plan3d({ id: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b", depth: 0.6, keys: [{ frame: 48, depth: 1.5 }] });
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      const fgCmd = plan.commands.find((argv) => argv.includes("fg"));
      expect(fgCmd?.join(" ")).toContain("--fg-relief-gain 0.6");
      expect(fgCmd?.join(" ")).not.toContain("--fg-relief-keys");
      expect(plan.notes.join(" ")).toContain("a change of depth needs two");
    });

    it("refuses the Studio's older copy of the set, which would render him flat without a word", () => {
      const repoSet = repoTerracePath();
      const plan = planCommands("meditate-crane", {
        root: "/studio", blender: "blender", python: "python3", outDir: "/tmp/out", subject3dFile: "/tmp/out/subject.json",
        settings: { ...craneSettings, fg_dir: fg, fg_distance: 2.2461, preview: true, subject3d: { id: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b" } },
        exists: (p: string) => p !== repoSet && (craneExists(p) || p === `/studio/${fg}` || p === "/studio/STUDIO/terrace/terrace_set2.py"),
      });
      expect(plan.ok).toBe(false);
      if (!plan.ok) expect(plan.error).toContain("needs AVT's own terrace_set2.py");
    });

    it("never reads the subject from a path in the job", () => {
      const plan = plan3d({ id: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b", file: "/etc/passwd", subject: "/etc/passwd" }, { subject3d_file: "/etc/passwd" }, null);
      expect(plan.ok).toBe(false);
      if (plan.ok) return;
      expect(plan.error).toContain("AVT did not hand it to this worker");
    });

    it("stops when the shot has no card of him, or a depth outside its range", () => {
      const noCard = planCommands("meditate-crane", {
        root: "/studio", blender: "blender", python: "python3", outDir: "/tmp/out", exists: craneExists, subject3dFile: "/tmp/out/subject.json",
        settings: { ...craneSettings, preview: true, subject3d: { id: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b" } },
      });
      expect(noCard.ok).toBe(false);
      if (!noCard.ok) expect(noCard.error).toContain("no card of him");
      const tooDeep = plan3d({ id: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b", depth: 9 });
      expect(tooDeep.ok).toBe(false);
      if (!tooDeep.ok) expect(tooDeep.error).toContain("relief_depth must be a number from 0 to 3");
    });
  });

  it("sends stored keyframes and the midpoint of a snap is still near the start", () => {
    const keys = [
      { frame: 1, rise: 0, push: 0, side: 0, tilt: 0, pan: 0, zoom: 1, ease: "sine" },
      { frame: 49, rise: 2, push: 4, side: 1, tilt: -30, pan: 40, zoom: 3, ease: "snap" },
    ];
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: { ...craneSettings, keyframes: keys },
      exists: craneExists,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const joined = plan.commands[0].join(" ");
    expect(joined).toContain("--keys");
    expect(joined).not.toContain("--rise");
    const mid = sampleMove(keys, 13);
    expect(mid.push).toBeLessThan(0.5);
  });
});

/** Args after Blender's `--`, the way terrace_set2.py receives them. */
function scriptArgs(argv: string[]) {
  const rest = argv.slice(argv.indexOf("--") + 1);
  const positionals: string[] = [];
  const flags: [string, string][] = [];
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (!token.startsWith("--")) {
      positionals.push(token);
      continue;
    }
    const name = token.slice(2);
    const value = rest[i + 1];
    if (value !== undefined && !value.startsWith("--")) {
      flags.push([name, value]);
      i += 1;
    } else flags.push([name, ""]);
  }
  return { positionals, flags };
}

/**
 * terrace_set2.py is workers/blender/terrace_set2.py (9 Dec 2026). It reads its flags by hand, not argparse,
 * so when no argparse is found the contract is the usage
 * in docs/videos/meditate/build/05_BLENDER_SET.md, plus --layers from the render
 * lines, plus the three required positionals <plate> <clean> <out_dir>.
 */
function terraceCli() {
  const fromScript = readTerraceScript();
  if (fromScript) return fromScript;
  return {
    source: "documented usage (terrace_set2.py reads flags by hand)",
    positionals: ["plate", "clean", "out_dir"],
    options: new Set([
      "F", "H", "tilt-cam", "prow", "cards", "frames", "rise", "push", "side", "tilt", "pan", "pct", "interp",
      "zoom0", "zoom1", "zoom-row", "zoom-col", "ease", "t0", "t1", "keys", "mblur", "samples", "pass",
      "fg-dir", "fg-s", "fg-fold", "fg-foot", "fg-scale", "fg-interp", "fg-relief", "fg-relief-gain", "fg-relief-keys",
      "filter", "track", "step", "only", "frames-list", "soft-edge",
      "layers",
    ]),
    passChoices: new Set(["env", "fg", "depth", "previz"]),
  };
}

function readTerraceScript() {
  const candidates = [
    resolve("scripts/edit/terrace_set2.py"),
    resolve("scripts/edit/blender/terrace_set2.py"),
    resolve("STUDIO/terrace/terrace_set2.py"),
    resolve("terrace/terrace_set2.py"),
  ];
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    const parsed = parseArgparse(readFileSync(path, "utf8"));
    if (parsed) return { source: path, ...parsed, passChoices: parsed.passChoices ?? new Set(["env", "fg", "depth", "previz"]) };
  }
  return null;
}

/** Pull add_argument names out of a Python argparse script. Nested calls are skipped when the parens do not balance. */
function parseArgparse(source: string) {
  const positionals: string[] = [];
  const options = new Set<string>();
  let passChoices: Set<string> | null = null;
  const marker = "add_argument(";
  let at = 0;
  while (at < source.length) {
    const start = source.indexOf(marker, at);
    if (start < 0) break;
    const open = start + marker.length - 1;
    const body = balanced(source, open);
    if (body == null) break;
    const strings = [...body.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
    const flags = strings.filter((s) => s.startsWith("-"));
    if (flags.length) {
      for (const flag of flags) options.add(flag.replace(/^-+/, ""));
      const choices = body.match(/choices\s*=\s*[\(\[]([^\)\]]+)[\)\]]/);
      if (choices && flags.some((f) => f === "--pass" || f === "-pass")) {
        passChoices = new Set([...choices[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]));
      }
    } else if (strings[0] && !strings[0].startsWith("-")) positionals.push(strings[0]);
    at = open + body.length + 2;
  }
  if (!positionals.length && options.size === 0) return null;
  return { positionals, options, passChoices };
}

function balanced(source: string, open: number) {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (ch === "\\") { i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; continue; }
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  return null;
}
