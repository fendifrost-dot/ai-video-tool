import { describe, expect, it } from "vitest";
import { recipeFListUsd, silentBrollPreflight, VERIFIED_METHOD_CHOICES } from "./catalog";

describe("recipe F price", () => {
  it("follows the published ladder, scaled by the reference length", () => {
    expect(recipeFListUsd(4)).toBe(2.219);
    expect(recipeFListUsd(5)).toBe(2.773);
    expect(recipeFListUsd(6)).toBe(3.328);
    expect(recipeFListUsd(8)).toBe(4.438);
    expect(recipeFListUsd(12)).toBe(6.656);
    expect(recipeFListUsd(1.3)).toBe(2.219);
  });
});

describe("silent B-roll preflight", () => {
  it("names the method and lists gaps without forbidding the call", () => {
    const on = silentBrollPreflight({
      shotType: "performance",
      modelId: "seedance-2.5-reference",
      referenceSeconds: 4,
      hasSilentClip: false,
    });
    expect(on.methodId).toBe("recipe-f-silent-broll");
    expect(on.expectedUsd).toBe(2.219);
    expect(on.advisory).toBeNull();
    expect(on.deviations).toEqual(["no silent clip is marked on this shot"]);
  });

  it("advises when the shot is not a performance, and still returns a price", () => {
    const off = silentBrollPreflight({
      shotType: "b_roll",
      modelId: "kling-2.5-turbo-pro-i2v",
      referenceSeconds: 8,
      hasSilentClip: true,
    });
    expect(off.advisory).toMatch(/place montage/);
    expect(off.expectedUsd).toBe(4.438);
    expect(off.deviations.join(" ")).toMatch(/b_roll/);
    expect(off.deviations.join(" ")).toMatch(/kling/);
  });
});

describe("method menu", () => {
  it("lists the verified methods in plain language, including from the shot type", () => {
    expect(VERIFIED_METHOD_CHOICES.map((m) => m.label)).toContain("from the shot type");
    expect(VERIFIED_METHOD_CHOICES.map((m) => m.label)).toContain("Him in the scene, not rapping");
    expect(VERIFIED_METHOD_CHOICES.map((m) => m.label)).toContain("Change what he wears while he performs");
  });
});
