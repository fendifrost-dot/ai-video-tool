import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import * as worker from "./craneMove.mjs";
import * as edge from "../../supabase/functions/_shared/crane/move.ts";

const keys = [
  { frame: 1, rise: 0, push: 0, side: 0, tilt: 0, pan: 0, zoom: 1, ease: "sine" },
  { frame: 49, rise: 2, push: 4, side: 1, tilt: -30, pan: 40, zoom: 3, ease: "snap" },
];

describe("crane move rules stay the same in the worker and the edge function", () => {
  it("matches bounds, the c16 fixture, a snap sample, and a close-up that is not an error", () => {
    expect(edge.BOUNDS).toEqual(worker.BOUNDS);
    expect(edge.C16_REGRESSION_INPUTS).toEqual(worker.C16_REGRESSION_INPUTS);
    expect(edge.keysArgument(keys)).toBe(worker.keysArgument(keys));
    expect(edge.sampleMove(keys, 13)).toEqual(worker.sampleMove(keys, 13));
    expect(worker.sampleMove(keys, 13).push).toBeLessThan(0.5);
    const blank = worker.blankCrane();
    expect(worker.queueErrors(blank).join(" ")).not.toMatch(/close|soft|wide|proven/i);
    const close = worker.withCloseUp(blank);
    expect(close.closeUp).toBe(true);
    expect(close.push).toBeNull();
    expect(close.zoomEnd).toBeNull();
    const dolly = worker.withDollyZoom({ ...blank, push: 4 });
    expect(dolly.dollyZoom).toBe(true);
    expect(dolly.zoomEnd).toBeNull();
  });

  it("round-trips a snap key through the terrace keys parser", () => {
    const text = worker.keysArgument([
      { frame: 1, side: 0, push: 0, rise: 0, tilt: 0, pan: 0, zoom: 1, ease: "sine" },
      { frame: 192, side: 0.05, push: 4, rise: 2.5, tilt: -18, pan: 0.6, zoom: 3, zoomRow: 1852, zoomCol: 1080, ease: "snap" },
    ]);
    expect(text).toBe("1:0,0,0,0,0,1:e;192:0.05,4,2.5,-18,0.6,3,1852,1080:n");
    const parsed = JSON.parse(execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, "workers/blender")
from terrace_keys import parse_keys
print(json.dumps(parse_keys(sys.argv[1])))
`, text], { encoding: "utf8" }));
    expect(parsed[0]).toMatchObject({ frame: 1, side: 0, push: 0, rise: 0, ease: "e" });
    expect(parsed[1]).toMatchObject({ frame: 192, side: 0.05, push: 4, rise: 2.5, tilt: -18, pan: 0.6, zoom: 3, zrow: 1852, zcol: 1080, ease: "n" });
  });

  it("names the frame where a big rise and tilt leave the set, and does not shrink the move", () => {
    const move = { ...worker.blankCrane(), frames: 192, rise: 4, tilt: -18, ease: "sine" };
    expect(worker.setWarning(move)).toMatch(/leaves the set at about frame \d+/);
    expect(move.rise).toBe(4);
    const inside = worker.withInsideSet(move);
    expect(inside.rise).toBe(4);
    expect(inside.tilt).toBe(-18);
    expect(inside.zoomEnd).toBeNull();
    expect(inside.insideReport).toMatch(/was not changed/);
    expect(worker.setWarning(inside)).toMatch(/leaves the set/);
    expect(worker.queueErrors({ ...move, plate: "a", clean: "b", layers: "c", prow: 926, pct: 200, push: 0, side: 0, pan: 0 })).toEqual([]);
    const noSize = { ...move, plate: "a", clean: "b", layers: "c", prow: 926, pct: null, push: 0, side: 0, pan: 0 };
    expect(worker.queueErrors(noSize, { preview: true })).toEqual([]);
    expect(worker.queueErrors(noSize).join(" ")).toMatch(/final render needs it/);
  });

  it("does not send a hand-solved zoom aim for the T1 close-up", () => {
    const move = {
      ...worker.blankCrane(),
      frames: 192,
      rise: 1.2,
      push: 1.5,
      side: 0,
      tilt: -12,
      pan: 0,
      ease: "sine",
      zoomStart: 1,
      zoomEnd: 3,
      closeUp: true,
      subjectRow: 1080,
      subjectCol: 500,
      fgDistance: 2.2461,
    };
    const inputs = worker.jobInputs({ ...move, zoomRow: 1080, zoomCol: 500 });
    expect(inputs.subject_lock).toBeUndefined();
    expect(inputs.zoom_row).toBe(1080);
    expect(inputs.zoom_col).toBe(500);
    expect(inputs.zoom_end).toBe(3);
    const locked = worker.jobInputs({ ...move, lockOn: true, lockX: 0.2, lockY: 0.9, lockFollow: 0, lockTargetRow: 900, lockTargetCol: 1080, lockAngleCap: 1.5 });
    expect(locked.subject_lock).toBe(true);
    expect(locked.lock.follow).toBe(0);
    expect(locked.lock.angle_cap).toBe(1.5);
    expect(locked.lock_target_row).toBe(900);
    expect(locked.lock_target_col).toBe(1080);
    const parsed = worker.parseCrane({ lock_target_u: 0.5, lock_target_v: 0.2, lock_angle_cap: 0 });
    expect(parsed.move.lockTargetU).toBe(0.5);
    expect(parsed.move.lockTargetV).toBe(0.2);
    expect(parsed.move.lockAngleCap).toBe(0);
    expect(edge.parseCrane({ lock_target_row: 900, lock_target_col: 1080 }).move.lockTargetRow).toBe(900);
    expect(locked.zoom_end).toBe(3);
    const carried = worker.withCarriedEntry(
      { frames: 100, exitFrom: 90, pan: 20, rise: 0, push: 0, side: 0, tilt: 0, ease: "linear", keyframes: [] },
      { frames: 48, pan: 0, rise: 1, push: 0, side: 0, tilt: 0, zoomStart: 1, zoomEnd: 2, ease: "sine", entryFrames: 10, keyframes: [] },
    );
    expect(carried.zoomEnd).toBe(2);
    expect(carried.keyframes[0].pan).toBe(0);
    expect(carried.keyframes[1].pan).not.toBe(0);
    expect(carried.keyframes.at(-1).rise).toBe(1);
    expect(carried.carryReport).toMatch(/zoom was not changed/);
  });

  it("frames C1 with the zoom included, and the same numbers every time", () => {
    // Shot C1 a1fdce07, the saved move, not rewritten here.
    // Rise 2.5, push 4, side 0.05, tilt -6, pan 0.6, zoom 1 to 3, sine, 192 frames.
    // Frame 48 and 14% is that camera before the zoom (the rise passes 0.35 m, and 0.35/2.5 is 14%).
    // The picture is the zoomed frame, so the warning is frame 57 and 42%. That is the number to show.
    const warning = worker.setWarning({
      frames: 192,
      rise: 2.5,
      push: 4,
      side: 0.05,
      tilt: -6,
      pan: 0.6,
      ease: "sine",
      zoomStart: 1,
      zoomEnd: 3,
      closeUp: true,
      keyframes: [],
    });
    expect(warning).toBe("The camera leaves the set at about frame 57. At the end of the move the set covers about 42% of the frame.");
  });

  it("does not fill c16 when the move is empty", () => {
    const parsed = worker.parseCrane({});
    expect(parsed.ok).toBe(true);
    expect(parsed.move.rise).toBeNull();
    expect(parsed.move.push).toBeNull();
    expect(worker.jobInputs(parsed.move).rise).toBe("");
  });
  it("keeps the 3D subject off unless a shot switches it on, and keys its depth", () => {
    for (const lib of [edge, worker]) {
      const blank = lib.parseCrane({});
      expect(blank.move.subject3dOn).toBe(false);
      expect(lib.jobInputs(blank.move).subject3d).toBeUndefined();
      const id = "0B0B0B0B-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
      const on = lib.parseCrane({
        plate: "p.jpg", clean: "c.jpg", layers: "l", prow: 926, fg_dir: "him/fg", subject3d_on: true, subject3d_id: id, subject3d_depth: 0.7,
        keyframes: [
          { frame: 1, rise: 0, push: 0, side: 0, tilt: 0, pan: 0, depth: 0 },
          { frame: 48, rise: 0.2, push: 0.3, side: 0, tilt: -2, pan: 0, depth: 1.2 },
        ],
      });
      expect(on.ok).toBe(true);
      expect(lib.queueErrors(on.move, { preview: true })).toEqual([]);
      expect(lib.jobInputs(on.move, { preview: true }).subject3d).toEqual({ id: id.toLowerCase(), depth: 0.7, keys: [{ frame: 1, depth: 0 }, { frame: 48, depth: 1.2 }] });
      // picked but switched off: nothing goes to the job
      expect(lib.jobInputs(lib.parseCrane({ fg_dir: "him/fg", subject3d_id: id }).move).subject3d).toBeUndefined();
      // on with none picked, or with no card of him, is named before a job is queued
      expect(lib.queueErrors(lib.parseCrane({ plate: "p", clean: "c", layers: "l", subject3d_on: true }).move).join(" ")).toContain("none is picked");
      expect(lib.queueErrors(lib.parseCrane({ plate: "p", clean: "c", layers: "l", subject3d_on: true, subject3d_id: id }).move).join(" ")).toContain("needs his card folder");
      expect(lib.parseCrane({ subject3d_id: "../../etc" }).errors.join(" ")).toContain("not one AVT built");
      expect(lib.parseCrane({ subject3d_depth: 9 }).errors.join(" ")).toContain("How deep he is must be from 0 to 3");
      // his head: nothing is sent unless this shot sets it, 0 (rounded) is a setting and is kept, and it is bounded
      const headOf = (extra: Record<string, unknown>) => lib.jobInputs(lib.parseCrane({ fg_dir: "him/fg", subject3d_on: true, subject3d_id: id, ...extra }).move).subject3d;
      expect(headOf({})).toEqual({ id: id.toLowerCase(), depth: 1 });
      expect(headOf({ subject3d_head: 0, subject3d_head_blend: 0.25 })).toEqual({ id: id.toLowerCase(), depth: 1, head: 0, headBlend: 0.25 });
      expect(headOf({ subject3dHead: 0.3 })).toEqual({ id: id.toLowerCase(), depth: 1, head: 0.3 });
      expect(lib.parseCrane({ subject3d_head: 0.9 }).errors.join(" ")).toContain("Where his head ends must be from 0 to 0.6");
      expect(lib.parseCrane({ subject3d_head_blend: 0 }).errors.join(" ")).toContain("How far his head eases into his chest must be from 0.02 to 0.5");
    }
  });
  it("sends the soft edge only when the shot names an amount above 0, in the worker and the edge function alike", () => {
    for (const lib of [worker, edge]) {
      expect(lib.jobInputs(lib.parseCrane({}).move).soft_edge).toBeUndefined();
      expect(lib.jobInputs(lib.parseCrane({ soft_edge: 0 }).move).soft_edge).toBeUndefined();
      expect(lib.jobInputs(lib.parseCrane({ soft_edge: 1.2 }).move).soft_edge).toBe(1.2);
      expect(lib.jobInputs(lib.parseCrane({ softEdge: 0.8 }).move, { preview: true }).soft_edge).toBe(0.8);
      expect(lib.parseCrane({ soft_edge: 7 }).errors.join(" ")).toContain("Soft edge on the set's outline must be from 0 to 6");
      // saved and read back, the amount stays on the shot
      expect(lib.parseCrane(lib.parseCrane({ soft_edge: 1.2 }).move).move.softEdge).toBe(1.2);
    }
  });
  it("sends the finish only when the shot switches it on, with only the numbers the shot set, in the worker and the edge function alike", () => {
    for (const lib of [worker, edge]) {
      expect(lib.jobInputs(lib.parseCrane({ fg_dir: "him/fg" }).move).finish).toBeUndefined();
      // numbers alone do not switch it on, and neither does the switch without his card
      expect(lib.jobInputs(lib.parseCrane({ fg_dir: "him/fg", finish_f_stop: 8 }).move).finish).toBeUndefined();
      expect(lib.jobInputs(lib.parseCrane({ finish_on: true }).move).finish).toBeUndefined();
      expect(lib.queueErrors(lib.parseCrane({ plate: "p", clean: "c", layers: "l", frames: 8, finish_on: true }).move).join(" ")).toContain("The finish needs his card folder");
      expect(lib.jobInputs(lib.parseCrane({ fg_dir: "him/fg", finish_on: true }).move).finish).toEqual({});
      const set = lib.parseCrane({ fg_dir: "him/fg", finish_on: true, finish_f_stop: 8, finishGrain: 0, finish_scene_gain: "1, 0.9 0.8" });
      expect(set.errors).toEqual([]);
      expect(lib.jobInputs(set.move).finish).toEqual({ f_stop: 8, grain: 0, scene_gain_rgb: [1, 0.9, 0.8] });
      // saved and read back, it stays on the shot
      expect(lib.jobInputs(lib.parseCrane(set.move).move, { preview: true }).finish).toEqual({ f_stop: 8, grain: 0, scene_gain_rgb: [1, 0.9, 0.8] });
      expect(lib.parseCrane({ finish_wrap: 0.5 }).errors.join(" ")).toContain("Finish: light wrap on his outline must be from 0 to 0.15");
      expect(lib.parseCrane({ finish_scene_gain: "1, 2" }).errors.join(" ")).toContain("three numbers");
      // a field holding only spaces is an empty field, not an error
      expect(lib.parseCrane({ fg_dir: "him/fg", finish_on: true, finish_scene_gain: "   " }).errors).toEqual([]);
      // a dropped digit on his pixels per metre is refused: it would widen his outline band tenfold
      expect(lib.parseCrane({ finish_ppm: 119 }).errors.join(" ")).toContain("must be from 300 to 10000");
      expect(lib.parseCrane({ finish_ppm: 1190 }).errors).toEqual([]);
      // what the worker API reads at the claim: a full render that asks for the finish, never a preview
      const full = { inputs: lib.jobInputs(set.move) };
      expect(lib.jobAsksFinish(full)).toBe(true);
      expect(lib.jobAsksFinish({ inputs: lib.jobInputs(set.move, { preview: true }) })).toBe(false);
      expect(lib.jobAsksFinish({ ...full, preflight: { preview: true } })).toBe(false);
      expect(lib.jobAsksFinish({ inputs: lib.jobInputs(lib.parseCrane({ fg_dir: "him/fg" }).move) })).toBe(false);
      for (const odd of [null, undefined, "x", { inputs: { finish: true } }, { inputs: { finish: [] } }]) expect(lib.jobAsksFinish(odd)).toBe(false);
      // the finish is measured at 4K: a full render at another size is stopped before it is queued, a preview is not
      const half = lib.parseCrane({ plate: "p", clean: "c", layers: "l", frames: 8, pct: 100, fg_dir: "him/fg", finish_on: true }).move;
      expect(lib.queueErrors(half).join(" ")).toContain("2160×3840");
      expect(lib.queueErrors(half, { preview: true }).join(" ")).not.toContain("2160×3840");
      expect(lib.FINISH_CHAIN).toEqual({
        scene_gain_rgb: [0.701, 0.724, 0.679], white_plate: [163, 161, 157], white_source: [163, 161, 157], ppm: 1190, eye: 0.8, exposure: 0,
        f_stop: 11, wrap: 0.15, softness: 0, edge_tween: 6, edge_colour: 3, edge_choke: 0.15, grain: 1.7, vignette: 0.15,
      });
    }
  });
  it("keeps the 3D subject's keyed depth when another shot's end speed is carried in", () => {
    for (const lib of [edge, worker]) {
      const source = lib.parseCrane({ frames: 48, rise: 0.4, push: 0.2, side: 0, tilt: -2, pan: 4, ease: "linear" }).move;
      const into = lib.parseCrane({
        frames: 96, fg_dir: "him/fg", subject3d_on: true, subject3d_id: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b",
        keyframes: [
          { frame: 1, rise: 0, push: 0, side: 0, tilt: 0, pan: 0, depth: 0 },
          { frame: 48, rise: 0.1, push: 0.2, side: 0, tilt: 0, pan: 0, depth: 0.5 },
          { frame: 96, rise: 0.2, push: 0.4, side: 0, tilt: 0, pan: 0, depth: 1 },
        ],
      }).move;
      const carried = lib.withCarriedEntry(source, into);
      const keys = lib.jobInputs(carried, { preview: true }).subject3d.keys;
      expect(keys[0]).toEqual({ frame: 1, depth: 0 });
      expect(keys[keys.length - 1]).toEqual({ frame: 96, depth: 1 });
      for (const key of keys) expect(key.depth).toBeCloseTo(lib.depthAt(into.keyframes, key.frame), 3);
      // a move with no keyed depth gains none
      const plain = lib.withCarriedEntry(source, lib.parseCrane({ frames: 96, rise: 0, push: 0, side: 0, tilt: 0, pan: 0 }).move);
      expect(plain.keyframes.every((key) => key.depth === undefined)).toBe(true);
    }
  });
});
