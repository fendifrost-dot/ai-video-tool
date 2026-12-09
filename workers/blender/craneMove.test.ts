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

  it("does not fill c16 when the move is empty", () => {
    const parsed = worker.parseCrane({});
    expect(parsed.ok).toBe(true);
    expect(parsed.move.rise).toBeNull();
    expect(parsed.move.push).toBeNull();
    expect(worker.jobInputs(parsed.move).rise).toBe("");
  });
});
