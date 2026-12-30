import { describe, expect, it } from "vitest";
import {
  applyMatch,
  combineProfiles,
  measureFrame,
  prepareMatch,
  targetProfile,
  COLOR_PRESETS,
  GRAIN_PRESETS,
} from "./engine";
import type { Look } from "./types";

function frame(
  pixel: (x: number, y: number) => number[] = () => [128, 128, 128],
  width = 340,
  height = 200,
) {
  const data = new Uint8ClampedArray(4 * width * height);
  for (let i = 0; i < width * height; i++) {
    const [r, g, b] = pixel(i % width, Math.floor(i / width));
    data.set([r, g, b, 255], 4 * i);
  }
  return { width, height, data } as ImageData;
}

const defaults: Look = {
  color: null,
  grain: null,
  colorStrength: 1,
  grainStrength: 1,
  exposure: 0,
  contrast: 1,
  temperature: 0,
  tint: 0,
  saturation: 1,
  grainAmount: 0,
  grainSize: 1,
};

const ramp = (warmth: number, tint: number, contrast = 1, exposure = 0) =>
  frame((x) => {
    const v = Math.round(((x - 170) / 2) * contrast) + 118 + exposure;
    return [v + warmth + tint, v, v - warmth + tint];
  });

describe("native shot measurements", () => {
  it("measures the toe, midpoint, shoulder and neutral cast independently of a smooth gradient", () => {
    const p = measureFrame(ramp(6, -3));
    expect(p.black).toBeCloseTo(41, 0);
    expect(p.mid).toBeCloseTo(118, 0);
    expect(p.white).toBeCloseTo(194, 0);
    expect(p.warmth).toBe(6);
    expect(p.tint).toBe(-3);
    expect(p.saturation).toBe(0);
    expect(p.grain).toBeLessThan(0.4);
  });

  it("ignores black leaders and uses a median across frames even with a flash", () => {
    const p = measureFrame(ramp(0, 0));
    const black = measureFrame(frame(() => [0, 0, 0]));
    const flash = measureFrame(frame(() => [239, 239, 239]));
    const clip = combineProfiles([black, p, p, flash, p]);
    expect(clip).toMatchObject({ mid: p.mid, black: p.black, samples: 4 });
    expect(clip.warnings.join(" ")).toContain("Lighting varies");
    expect(() => combineProfiles([])).toThrow();
  });

  it("keeps highly textured patches out of grain estimates", () => {
    const chart = frame((x, y) => {
      const v = x > 125 ? ((x + y) % 2 ? 50 : 180) : 100;
      return [v, v, v];
    });
    expect(measureFrame(chart).grain).toBe(0);
    const tooSmall = measureFrame(frame(undefined, 12, 12));
    expect(tooSmall.warnings.join(" ")).toContain("flat areas");
    const skip = prepareMatch(tooSmall, { ...defaults, grain: GRAIN_PRESETS.Fine });
    expect(skip.unchanged).toBe(true);
    expect(skip.warnings.join(" ")).toContain("Grain skipped");
  });
});

describe("stable color correction", () => {
  it("brings two independent source grades close to a single adjusted reference", () => {
    const reference = measureFrame(ramp(4, 2));
    const look = {
      ...defaults,
      color: reference,
      temperature: 2,
      tint: -3,
      exposure: 0.1,
      contrast: 1.07,
    };
    const rows = [ramp(-4, 0, 0.85, -17), ramp(10, 4, 1.15, 9), ramp(4, 2)].map((f) => {
      const src = measureFrame(f);
      const target = targetProfile(src, look);
      const match = prepareMatch(src, look);
      applyMatch(f, match, 0);
      const actual = measureFrame(f);
      for (const k of ["black", "mid", "white", "warmth", "tint"] as const) {
        expect(Math.abs(actual[k] - target[k])).toBeLessThan(2);
      }
      return actual;
    });
    for (const row of rows) {
      expect(row.mid).toBeGreaterThan(reference.mid);
      expect(row.warmth).toBeCloseTo(6, 0);
      expect(row.tint).toBeCloseTo(-1, 0);
      expect(Math.abs(row.mid - rows[0].mid)).toBeLessThan(2);
    }
  });

  it("never shifts colors with zero strengths, disabled channels or a self match", () => {
    const a = ramp(3, 2);
    const src = measureFrame(a);
    const before = a.data.slice();
    const disabled = { ...defaults, temperature: 22, exposure: 1, grainAmount: 8 };
    for (const look of [
      disabled,
      {
        ...disabled,
        color: COLOR_PRESETS.Neutral,
        grain: GRAIN_PRESETS.Fine,
        colorStrength: 0,
        grainStrength: 0,
      },
      { ...defaults, color: src, grain: src },
    ]) {
      const match = prepareMatch(src, look);
      expect(match.unchanged).toBe(true);
      applyMatch(a, match, 90);
      expect(a.data.every((v, i) => before[i] === v)).toBe(true);
    }
  });

  it("holds endpoints, preserves alpha and never reverses the tone ramp at extreme trims", () => {
    const chart = frame((x) => [x, x, x], 256, 1);
    chart.data[103] = 77;
    const m = prepareMatch(measureFrame(chart), {
      ...defaults,
      color: COLOR_PRESETS["High contrast"],
      exposure: 2,
      contrast: 1.5,
    });
    applyMatch(chart, m, 1);
    const values = chart.data.filter((_, i) => i % 4 === 0);
    expect(values[0]).toBe(0);
    expect(values[255]).toBe(255);
    expect(values.every((v, i) => !i || v >= values[i - 1])).toBe(true);
    expect(chart.data[103]).toBe(77);
  });

  it("renders true monochrome from a heavy cast without adding grain", () => {
    const chart = ramp(21, 0);
    const m = prepareMatch(measureFrame(chart), {
      ...defaults,
      color: COLOR_PRESETS.Monochrome,
      grainAmount: 8,
    });
    applyMatch(chart, m, 40);
    expect(m.synthesize).toBe(false);
    expect(chart.data.every((v, i, a) => i % 4 === 3 || v === a[i - (i % 4)])).toBe(true);
  });
});

describe("native grain correction", () => {
  it("adds repeatable, frame-varying grain at calibrated RMS and size without changing hue", () => {
    const a = frame(() => [138, 128, 118]);
    const b = structuredClone(a),
      c = structuredClone(a);
    const src = measureFrame(a);
    const look = {
      ...defaults,
      grain: GRAIN_PRESETS["Medium film"],
      grainAmount: 1,
      grainSize: 1.5,
      temperature: -23,
    };
    const m = prepareMatch(src, look);
    applyMatch(a, m, 45);
    applyMatch(b, structuredClone(m), 45);
    applyMatch(c, m, 46);
    const actual = measureFrame(a);
    expect(m.target).toMatchObject({ grain: 5, size: 3, warmth: src.warmth });
    expect(Math.abs(actual.grain - m.target.grain)).toBeLessThan(0.25);
    expect(Math.abs(actual.size - m.target.size)).toBeLessThan(0.25);
    expect(actual.warmth).toEqual(src.warmth);
    expect(a.data.every((v, i) => b.data[i] === v)).toBe(true);
    expect(a.data.some((v, i) => c.data[i] !== v)).toBe(true);
  });

  it("reduces excess grain, protects hard edges and can change size at equal RMS", () => {
    const a = frame((x) => (x < 170 ? [80, 80, 80] : [180, 180, 180]));
    applyMatch(
      a,
      prepareMatch(measureFrame(a), { ...defaults, grain: GRAIN_PRESETS["Coarse film"] }),
      47,
    );
    const source = measureFrame(a);
    const b = structuredClone(a);
    applyMatch(a, prepareMatch(source, { ...defaults, grain: GRAIN_PRESETS.Fine }), 93);
    const fine = measureFrame(a);
    expect(fine.grain).toBeLessThan(2.2);
    expect(fine.size).toBeLessThan(1.7);
    expect(a.data[4 * 170] - a.data[4 * 169]).toBeGreaterThan(75);
    applyMatch(b, prepareMatch(source, { ...defaults, grain: source, grainSize: 0.5 }), 93);
    const resized = measureFrame(b);
    expect(resized.size).toBeLessThan(source.size - 0.8);
    expect(Math.abs(resized.grain - source.grain)).toBeLessThan(0.8);
  });

  it("calibrates a graded exposure chart and keeps black bars clean", () => {
    const steps = frame(
      (x, y) => {
        const v = y < 10 ? 0 : 19 + 10 * Math.floor(x / 40);
        return [v, v, v];
      },
      640,
      360,
    );
    const p = measureFrame(steps);
    const m = prepareMatch(p, {
      ...defaults,
      grain: GRAIN_PRESETS["Medium film"],
      grainAmount: 1,
      color: COLOR_PRESETS["Soft daylight"],
      exposure: 0.1,
    });
    applyMatch(steps, m, 0);
    const after = measureFrame(steps);
    expect(Math.abs(after.grain - 5)).toBeLessThan(0.5);
    expect(Math.abs(after.size - 2)).toBeLessThan(0.15);
    expect(steps.data.slice(0, 640 * 10 * 4).every((v, i) => i % 4 === 3 || !v)).toBe(true);
  });

  it("blends color and grain strengths independently and bounds extreme trim values", () => {
    const p = measureFrame(ramp(0, 0));
    const target = targetProfile(p, {
      ...defaults,
      color: { ...p, mid: p.mid + 30 },
      colorStrength: 0.5,
      grain: GRAIN_PRESETS["Coarse film"],
      grainStrength: 0.25,
      grainSize: 2,
    });
    expect(target.mid).toBe(p.mid + 15);
    expect(target.grain).toBeCloseTo(p.grain * 0.75 + 1.5, 1);
    expect(target.warnings.join(" ")).toContain("Grain size");
  });
});
