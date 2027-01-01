import { describe, expect, it } from "vitest";
import { blenderWorkerIdOf, claimWorkerIdOf, workerMayClaim } from "./blenderTarget.ts";

describe("blender worker targeting", () => {
  it("accepts the ids the two workers send, and treats a missing target as none", () => {
    expect(blenderWorkerIdOf("gcp-l4-blender")).toBe("gcp-l4-blender");
    expect(blenderWorkerIdOf("  mac-studio-blender  ")).toBe("mac-studio-blender");
    expect(blenderWorkerIdOf(undefined)).toBeNull();
    expect(blenderWorkerIdOf("")).toBeNull();
    expect(blenderWorkerIdOf(null)).toBeNull();
  });

  it("refuses a target that is not a worker id", () => {
    expect(() => blenderWorkerIdOf("../x")).toThrow(/worker id/);
    expect(() => blenderWorkerIdOf("gcp l4")).toThrow(/worker id/);
    expect(() => blenderWorkerIdOf(1)).toThrow(/worker id/);
  });

  it("lets any worker take an untargeted job, and only the named worker take a targeted one", () => {
    expect(workerMayClaim(null, "mac-studio-blender")).toBe(true);
    expect(workerMayClaim("", "")).toBe(true);
    expect(workerMayClaim("gcp-l4-blender", "gcp-l4-blender")).toBe(true);
    expect(workerMayClaim("gcp-l4-blender", "mac-studio-blender")).toBe(false);
    expect(workerMayClaim("gcp-l4-blender", "")).toBe(false);
    expect(workerMayClaim("gcp-l4-blender", undefined)).toBe(false);
  });

  it("reads the id a claim sent, and treats a missing one as empty", () => {
    expect(claimWorkerIdOf("gcp-l4-blender")).toBe("gcp-l4-blender");
    expect(claimWorkerIdOf(undefined)).toBe("");
    expect(claimWorkerIdOf(null)).toBe("");
  });
});
