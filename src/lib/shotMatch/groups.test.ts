import { describe, expect, it } from "vitest";
import { assign, createGroup, documentSchema, referenceIds, resolveLook } from "./groups";
import { COLOR_PRESETS, GRAIN_PRESETS } from "./engine";

describe("Approved shot look groups", () => {
  it("keeps 2 / 10 / 5 assignments through a save and moves only the named shot", () => {
    const ids = Array.from({ length: 17 }, (_, i) => String(i));
    let groups = [1, 2, 3].map(createGroup);
    groups = assign(groups, groups[0].id, ids.slice(0, 2));
    groups = assign(groups, groups[1].id, ids.slice(2, 12));
    groups = assign(groups, groups[2].id, ids.slice(12));
    const saved = documentSchema.parse(
      JSON.parse(JSON.stringify({ version: 1, revision: crypto.randomUUID(), groups })),
    );
    expect(saved.groups.map((g) => g.members.length)).toEqual([2, 10, 5]);
    const moved = assign(saved.groups, groups[0].id, ["8", "8"]);
    expect(moved.map((g) => g.members.length)).toEqual([3, 9, 5]);
    expect(moved[2]).toEqual(groups[2]);
    expect(assign(moved, groups[2].id, ids).map((g) => g.members.length)).toEqual([0, 0, 17]);
    expect(assign(moved, null, ["8"])[0].members).toEqual(["0", "1"]);
    saved.groups[2].members.push("0");
    expect(documentSchema.safeParse(saved).success).toBe(false);
  });

  it("supports separate references, trims and keeping either original channel", () => {
    const color = Object.values(COLOR_PRESETS)[0],
      grain = Object.values(GRAIN_PRESETS)[0];
    const input = new Map([
      ["a", color],
      ["b", grain],
    ]);
    const g = { ...createGroup(1), color: "clip:a", grain: "clip:b" };
    g.trims.exposure = 0.5;
    expect(resolveLook(g, input)).toMatchObject({ color, grain, exposure: 0.5 });
    expect(() => resolveLook(g, new Map())).toThrow(/color/);
    g.grain = g.color;
    expect(referenceIds(g)).toEqual(["a"]);
    g.color = "keep";
    expect(resolveLook(g, input).color).toBeNull();
    g.trims.grainStrength = 0;
    expect(referenceIds(g)).toEqual([]);
    expect(() => resolveLook(g, input)).toThrow(/Turn on/);
  });
});
