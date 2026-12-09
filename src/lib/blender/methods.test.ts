import { describe, expect, it } from "vitest";
import { blenderPreflight } from "./methods";

describe("blender preflight", () => {
  it("is free and does not forbid a non-performance shot", () => {
    const row = blenderPreflight({ methodId: "his-take-in-a-built-plate", shotType: "b_roll" });
    expect(row.expectedUsd).toBe(0);
    expect(row.advisory).toMatch(/still queued/);
    expect(row.deviations.join(" ")).toMatch(/b_roll/);
  });

  it("is quiet on a performance shot once the layers folder is set", () => {
    const row = blenderPreflight({
      methodId: "meditate-crane",
      shotType: "performance",
      inputs: {
        layers: "STUDIO/terrace/layers_6547_c16",
        plate: "STUDIO/terrace/plates/c16.png",
        clean: "STUDIO/terrace/plates/c16_clean.png",
        rise: "0.30",
        push: "0.22",
        side: "0.05",
        tilt: "-6",
      },
    });
    expect(row.advisory).toBeNull();
    expect(row.deviations).toEqual([]);
  });

  it("names a missing plate and clean plate", () => {
    const row = blenderPreflight({
      methodId: "meditate-crane",
      shotType: "performance",
      inputs: { layers: "STUDIO/terrace/layers_6547_c16" },
    });
    expect(row.deviations.join(" ")).toMatch(/Plate is not set/);
    expect(row.deviations.join(" ")).toMatch(/Clean plate is not set/);
  });

  it("does not warn that a deep push-in or a big rise is too close", () => {
    const row = blenderPreflight({
      methodId: "meditate-crane",
      shotType: "performance",
      inputs: {
        layers: "STUDIO/terrace/layers_6547_c16",
        plate: "STUDIO/terrace/plates/c16.png",
        clean: "STUDIO/terrace/plates/c16_clean.png",
        rise: "2.5",
        push: "4",
        tilt: "-30",
      },
    });
    expect(row.expectedUsd).toBe(0);
    expect(row.deviations.join(" ")).not.toMatch(/proven|close|wide|soft/i);
    expect(row.advisory ?? "").not.toMatch(/refused|blocked|soft/i);
  });
});
