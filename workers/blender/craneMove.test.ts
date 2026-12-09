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
    expect(close.push).toBe(2.4);
    expect(close.zoomEnd).toBe(3);
    expect(worker.queueErrors({ ...close, plate: "a", clean: "b", layers: "c", frames: 48, pct: 200, rise: 0, side: 0, tilt: 0, pan: 0, ease: "snap" })).toEqual([]);
    const dolly = worker.withDollyZoom({ ...blank, push: 4 });
    expect(dolly.zoomStart).toBe(1);
    expect(dolly.zoomEnd).toBe(0.65);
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
    expect(worker.setWarning(inside)).toBeNull();
    expect(inside.insideReport).toMatch(/Kept the rise at 4 m/);
    expect(inside.insideReport).toMatch(/fills the frame|stays in frame/);
  });

  it("keeps this close-up aim on the 6547 plate", () => {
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
    const keys = worker.trackingKeys(move);
    const start = keys.find((k) => k.frame === 1);
    const end = keys.find((k) => k.frame === 192);
    expect(start.zoomRow).toBe(1080);
    expect(start.zoomCol).toBe(500);
    for (const key of keys) {
      expect(key.zoomRow).toBeGreaterThanOrEqual(0);
      expect(key.zoomRow).toBeLessThan(worker.PLATE.height);
      expect(key.zoomCol).toBeGreaterThanOrEqual(0);
      expect(key.zoomCol).toBeLessThan(worker.PLATE.width);
    }
    const card = worker.projectSubject(move, { rise: 1.2, push: 1.5, side: 0, tilt: -12, pan: 0 });
    const fitted = worker.clampAim(card.row, card.col);
    expect(end.zoomRow).toBe(Math.round(fitted.row));
    expect(end.zoomCol).toBe(Math.round(fitted.col));
    expect(card.row).toBeGreaterThan(3000);
    expect(card.row).toBeLessThan(worker.PLATE.height);
  });

  it("does not fill c16 when the move is empty", () => {
    const parsed = worker.parseCrane({});
    expect(parsed.ok).toBe(true);
    expect(parsed.move.rise).toBeNull();
    expect(parsed.move.push).toBeNull();
    expect(worker.jobInputs(parsed.move).rise).toBe("");
  });
});
