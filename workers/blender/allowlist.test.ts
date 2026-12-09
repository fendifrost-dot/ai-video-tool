import { describe, expect, it } from "vitest";
import { planCommands, studioPath } from "./allowlist.mjs";

const craneSettings = { layers: "STUDIO/terrace/layers_6547_c16" };

describe("blender allowlist", () => {
  it("builds the locked crane command only for a script that is on disk", () => {
    const plan = planCommands("meditate-crane", {
      root: "/studio",
      blender: "/Applications/Blender.app/Contents/MacOS/Blender",
      python: "python3",
      outDir: "/tmp/out",
      settings: craneSettings,
      exists: (p) => p.endsWith("terrace_set2.py"),
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.commands).toHaveLength(2);
    expect(plan.commands[0].slice(0, 5)).toEqual([
      "/Applications/Blender.app/Contents/MacOS/Blender",
      "-b",
      "--factory-startup",
      "-P",
      "/studio/STUDIO/terrace/terrace_set2.py",
    ]);
    const joined = plan.commands[0].join(" ");
    expect(joined).toContain("--rise 0.3");
    expect(joined).toContain("--push 0.22");
    expect(joined).toContain("--tilt -6");
    expect(joined).toContain("--pass env");
    expect(plan.commands[1].join(" ")).toContain("--pass depth");
    expect(joined).not.toMatch(/audio|song|finish_rap|perfmatch/i);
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
});
