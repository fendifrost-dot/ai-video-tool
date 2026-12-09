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
    const inputs = worker.jobInputs(move);
    expect(inputs.subject_lock).toBe(true);
    expect(inputs.subject_row).toBe(1080);
    expect(inputs.subject_col).toBe(500);
    expect(inputs.zoom_row).toBeUndefined();
    expect(inputs.zoom_col).toBeUndefined();
    expect(JSON.stringify(inputs)).not.toContain("3578");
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
});
