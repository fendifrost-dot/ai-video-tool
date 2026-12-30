import type { Look, Profile } from "./types";

const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(x, high));
const mix = (a: number, b: number, amount: number) => a + (b - a) * amount;
const round = (x: number) => Math.round(100 * x) / 100;

function median(values: number[]) {
  if (!values.length) return 0;
  values.sort((a, b) => a - b);
  const m = values.length >> 1;
  return values.length % 2 ? values[m] : (values[m - 1] + values[m]) / 2;
}

function percentile(histogram: Uint32Array, count: number, p: number) {
  let remaining = Math.ceil(count * p);
  for (let i = 0; i < histogram.length; i++) {
    if ((remaining -= histogram[i]) <= 0) return i;
  }
  return histogram.length - 1;
}

function preset(overrides: Partial<Profile>): Profile {
  return {
    black: 22,
    mid: 114,
    white: 226,
    warmth: 0,
    tint: 0,
    saturation: 40,
    grain: 1.7,
    size: 1.2,
    samples: 0,
    warnings: [],
    ...overrides,
  };
}

export const COLOR_PRESETS: Record<string, Profile> = {
  Neutral: preset({}),
  "Warm film": preset({ black: 19, mid: 108, white: 216, warmth: 8, tint: 2, saturation: 37 }),
  "Cool night": preset({ black: 12, mid: 80, white: 194, warmth: -8, tint: -3, saturation: 30 }),
  "Soft daylight": preset({ black: 33, mid: 143, white: 235, warmth: 3, saturation: 34 }),
  "High contrast": preset({ black: 10, mid: 104, white: 239, saturation: 48 }),
  Monochrome: preset({ black: 17, mid: 110, white: 231, saturation: 0 }),
};

export const GRAIN_PRESETS: Record<string, Profile> = {
  Fine: preset({}),
  Clean: preset({ grain: 0, size: 1 }),
  "Light texture": preset({ grain: 2.6, size: 1.5 }),
  "Medium film": preset({ grain: 4, size: 2 }),
  "Coarse film": preset({ grain: 6, size: 3 }),
};

const NO_PATCH = "No reliable flat areas for measuring grain.";
const NO_NEUTRAL = "Few neutral pixels. Check the color balance.";
const FLAT = "Low contrast limits tone matching.";

// Fixed point Rec.709 display luminance. The same coefficients drive analysis and rendering.
function luma(r: number, g: number, b: number) {
  return (54 * r + 183 * g + 19 * b) / 256;
}

// Native-pixel patches only. Fit and remove a plane before measuring noise so that
// smooth lighting gradients don't read as grain. Adjacent differences estimate
// correlation, separating coarse clumps from fine noise at the same RMS.
function grainStats({ width, height, data }: ImageData, warnings: string[]) {
  const n = 20;
  const area = n * n;
  const step = Math.max(n, Math.ceil(Math.sqrt((width * height) / 320)));
  const block = new Float32Array(area);
  const patches: { sigma: number; size: number }[] = [];
  const center = (n - 1) / 2;
  const inertia = (area * (area - 1)) / 12;
  for (let top = (height % step) >> 1; top + n <= height; top += step) {
    for (let left = (width % step) >> 1; left + n <= width; left += step) {
      let sum = 0,
        slopeX = 0,
        slopeY = 0;
      for (let y = 0; y < n; y++) {
        let i = ((top + y) * width + left) * 4;
        for (let x = 0; x < n; x++, i += 4) {
          const v = luma(data[i], data[i + 1], data[i + 2]);
          block[y * n + x] = v;
          sum += v;
          slopeX += (x - center) * v;
          slopeY += (y - center) * v;
        }
      }
      const mean = sum / area;
      slopeX /= inertia;
      slopeY /= inertia;
      if (mean < 12 || mean > 243 || Math.abs(slopeX) + Math.abs(slopeY) > 1.6) continue;
      let residual = 0,
        diff = 0,
        peak = 0;
      for (let i = 0; i < area; i++) {
        const x = i % n;
        const v = block[i] - mean - slopeX * (x - center) - slopeY * (Math.floor(i / n) - center);
        block[i] = v;
        residual += v * v;
        peak = Math.max(peak, Math.abs(v));
        if (x) diff += (v - block[i - 1]) ** 2;
        if (i >= n) diff += (v - block[i - n]) ** 2;
      }
      const variance = residual / (area - 3);
      const sigma = Math.sqrt(variance);
      const adjacent = diff / (4 * n * (n - 1));
      const size = variance < 0.05 ? 1 : variance / Math.max(0.001, adjacent);
      // Sparse edges, broad scene structure and severe texture are not grain.
      if (peak > 5 * sigma + 1 || size > 6 || sigma > 18) continue;
      patches.push({ sigma, size: clamp(size, 1, 5) });
    }
  }
  if (!patches.length) {
    warnings.push(NO_PATCH);
    return { grain: 0, size: 1 };
  }
  if (patches.length < 6) warnings.push("Few flat areas. Check the grain at full size.");
  patches.sort((a, b) => a.sigma - b.sigma);
  // Prefer quieter patches without letting a handful of solid graphics decide.
  const selected = patches.slice(Math.floor(patches.length * 0.1), Math.ceil(patches.length * 0.6));
  return {
    grain: round(median(selected.map((p) => p.sigma))),
    size: round(median(selected.map((p) => p.size))),
  };
}

export function measureFrame(frame: ImageData): Profile {
  const { width, height, data } = frame;
  const warnings: string[] = [];
  const stride = Math.max(1, Math.ceil(Math.sqrt((width * height) / 60000)));
  const light = new Uint32Array(256);
  const spans = new Uint32Array(256);
  const pixels: number[] = [];
  let neutrals = 0;
  for (let y = 0; y < height; y += stride) {
    for (let x = ((y / stride) * 7) % stride; x < width; x += stride) {
      const i = (y * width + x) * 4;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      if (!data[i + 3]) continue;
      const v = Math.round(luma(r, g, b));
      // Keep letterbox bars out of the black point and neutral estimate.
      if (v <= 2 && (y < height / 4 || y >= height * 0.75 || x < width / 4 || x >= width * 0.75))
        continue;
      light[v]++;
      pixels.push(i);
      if (v > 20 && v < 235) {
        spans[Math.max(r, g, b) - Math.min(r, g, b)]++;
        neutrals++;
      }
    }
  }
  if (!pixels.length) throw new Error("No visible pixels in the sampled frame.");
  const limit = Math.min(46, percentile(spans, neutrals, 0.25) + 4);
  const warm: number[] = [],
    magenta: number[] = [];
  for (const i of pixels) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const v = luma(r, g, b);
    if (v <= 20 || v >= 235 || Math.max(r, g, b) - Math.min(r, g, b) > limit) continue;
    warm.push((r - b) / 2);
    magenta.push((r + b) / 2 - g);
  }
  const reliable = warm.length >= 0.025 * pixels.length;
  if (!reliable) warnings.push(NO_NEUTRAL);
  const warmth = reliable ? median(warm) : 0;
  const tint = reliable ? median(magenta) : 0;
  // Measure color spread relative to the neutral cast, independently of white balance.
  spans.fill(0);
  for (const i of pixels) {
    const r = data[i] - warmth - tint,
      g = data[i + 1],
      b = data[i + 2] + warmth - tint;
    spans[Math.min(255, Math.round(Math.max(r, g, b) - Math.min(r, g, b)))]++;
  }
  const black = percentile(light, pixels.length, 0.05);
  const mid = percentile(light, pixels.length, 0.5);
  const white = percentile(light, pixels.length, 0.95);
  if (white - black < 32) warnings.push(FLAT);
  if ((light[0] + light[255]) / pixels.length > 0.03)
    warnings.push("Clipped tones cannot be recovered.");
  return {
    black,
    mid,
    white,
    warmth,
    tint,
    saturation: percentile(spans, pixels.length, 0.65),
    ...grainStats(frame, warnings),
    samples: 1,
    warnings,
  };
}

export function combineProfiles(frames: Profile[]): Profile {
  if (!frames.length) throw new Error("No frames available to measure.");
  const usable = frames.filter((p) => p.white > 10 && p.black < 245);
  const selected = usable.length ? usable : frames;
  const grainFrames = selected.filter((p) => !p.warnings.includes(NO_PATCH));
  const neutralFrames = selected.filter((p) => !p.warnings.includes(NO_NEUTRAL));
  const warnings = [...new Set(selected.flatMap((p) => p.warnings))].filter(
    (w) => selected.filter((p) => p.warnings.includes(w)).length >= selected.length / 2,
  );
  // A few usable frames are still evidence. Only disable a channel
  // outright when no usable measurement for that channel exists.
  if (grainFrames.length && warnings.includes(NO_PATCH)) {
    warnings.splice(warnings.indexOf(NO_PATCH), 1, "Only some frames have measurable grain.");
  }
  if (neutralFrames.length && warnings.includes(NO_NEUTRAL)) {
    warnings.splice(warnings.indexOf(NO_NEUTRAL), 1, "Only some frames have neutral areas.");
  }
  if (selected.length < 3) warnings.push("Fewer than three usable frames. Check the preview.");
  const mid = selected.map((p) => p.mid);
  if (Math.max(...mid) - Math.min(...mid) > 65)
    warnings.push("Lighting varies across the clip. Check more than one frame.");
  return {
    black: median(selected.map((p) => p.black)),
    mid: median(mid),
    white: median(selected.map((p) => p.white)),
    warmth: median(neutralFrames.map((p) => p.warmth)),
    tint: median(neutralFrames.map((p) => p.tint)),
    saturation: median(selected.map((p) => p.saturation)),
    grain: round(median(grainFrames.map((p) => p.grain))),
    size: round(median(grainFrames.map((p) => p.size))) || 1,
    samples: selected.length,
    warnings,
  };
}

// A monotone cubic through the measured toe, midpoint and shoulder. Keep
// the endpoints fixed and limit extreme slopes for clips with unlike lighting.
function toneCurve(source: Profile, target: Profile, look: Look) {
  const x = [0],
    y = [0];
  const mid = clamp(source.mid, 1, 254);
  const key = clamp(
    target.mid === source.mid ? mid : target.mid,
    Math.max(mid * 0.35, 255 - (255 - mid) * 3),
    Math.min(mid * 3, 255 - (255 - mid) * 0.35),
  );
  const fitRange = source.white - source.black >= Math.max(32, source.grain * 5);
  if (fitRange && source.black > 0 && mid - source.black >= 6) {
    const d = mid - source.black;
    x.push(source.black);
    y.push(
      clamp(
        key - (target.mid - target.black),
        Math.max(0.3 * source.black, key - 2.5 * d),
        Math.min(4 * source.black, key - 0.3 * d),
      ),
    );
  }
  x.push(mid);
  y.push(key);
  if (fitRange && source.white < 255 && source.white - mid >= 6) {
    const d = source.white - mid;
    x.push(source.white);
    y.push(
      clamp(
        key + target.white - target.mid,
        Math.max(255 - 4 * (255 - source.white), key + 0.3 * d),
        Math.min(255 - 0.3 * (255 - source.white), key + 2.5 * d),
      ),
    );
  }
  x.push(255);
  y.push(255);
  const slopes = x.slice(1).map((v, i) => (y[i + 1] - y[i]) / (v - x[i]));
  const tangents = x.map((_, i) => {
    if (!i) return slopes[0];
    if (i === slopes.length) return slopes[i - 1];
    return 2 / (1 / slopes[i - 1] + 1 / slopes[i]);
  });
  const gain = 2 ** look.exposure;
  return (v: number) => {
    if (v <= 0 || v >= 255) return clamp(v, 0, 255);
    let i = 0;
    while (x[i + 1] < v) i++;
    const dx = x[i + 1] - x[i];
    const t = (v - x[i]) / dx;
    const curve =
      mix(y[i], y[i + 1], t * t * (3 - 2 * t)) +
      t * (1 - t) * dx * ((1 - t) * tangents[i] - t * tangents[i + 1]);
    // A sigmoid trim rolls off at the boundaries instead of clipping the ends.
    return 255 / (1 + ((255 - curve) / curve) ** look.contrast / gain);
  };
}

// Calibration of a synthesized field measured through the same 20 px patch
// estimator on constant gray. Removing a plane removes more energy from
// larger clumps. Map the requested *measured* width back to filter parameters.
function fieldSettings(size: number) {
  const response = [
    // observed width, filter width, observed / input RMS
    [1, 1, 0.99],
    [1.44, 1.5, 0.975],
    [1.84, 2, 0.954],
    [2.19, 2.5, 0.93],
    [2.5, 3, 0.907],
    [3, 4, 0.86],
    [3.36, 5, 0.814],
    [3.62, 6, 0.77],
    [3.81, 7, 0.731],
    [4, 8.5, 0.678],
  ];
  const i = response.findIndex(([width], j) => j > 0 && width >= size);
  const a = response[i - 1],
    b = response[i];
  const blend = (size - a[0]) / (b[0] - a[0]);
  return {
    correlation: 1 - 1 / mix(a[1], b[1], blend),
    scale: 1 / mix(a[2], b[2], blend),
  };
}

export type Match = {
  target: Profile;
  toneDelta: Float32Array;
  saturation: number;
  red: number;
  green: number;
  blue: number;
  reduction: Float32Array;
  added: Float32Array;
  radius: number;
  variance: number;
  correlation: number;
  synthesize: boolean;
  unchanged: boolean;
  warnings: string[];
};

export function prepareMatch(source: Profile, look: Look): Match {
  const warnings: string[] = [];
  const color = look.color;
  const cs = color ? clamp(look.colorStrength, 0, 1) : 0;
  const toneDelta = new Float32Array(4096);
  let saturation = 1,
    red = 0,
    green = 0,
    blue = 0,
    toneChanged = false;
  if (color && cs > 0) {
    const tone = toneCurve(source, color, look);
    for (let i = 0; i < toneDelta.length; i++) {
      const v = i / 16;
      toneDelta[i] = (tone(v) - v) * cs;
      if (Math.abs(toneDelta[i]) > 0.0001 && v <= 255) toneChanged = true;
    }
    const gain =
      color.samples && color.saturation === source.saturation
        ? 1
        : color.saturation === 0
          ? 0
          : clamp(color.saturation / Math.max(1, source.saturation), 0.4, 1.65);
    if (color.saturation > source.saturation * 1.65)
      warnings.push("Saturation gain limited to protect color detail.");
    saturation = mix(1, gain * look.saturation, cs);
    const useNeutrals =
      !source.warnings.includes(NO_NEUTRAL) && !color.warnings.includes(NO_NEUTRAL);
    const autoWarm = useNeutrals ? clamp(color.warmth - source.warmth, -16, 16) : 0;
    const autoTint = useNeutrals ? clamp(color.tint - source.tint, -16, 16) : 0;
    const monochrome = look.saturation === 0 || (gain === 0 && !color.samples);
    const warmth =
      cs * look.temperature + (monochrome ? 0 : cs * autoWarm + (1 - saturation) * source.warmth);
    const tint = cs * look.tint + (monochrome ? 0 : cs * autoTint + (1 - saturation) * source.tint);
    const offset = luma(tint + warmth, 0, tint - warmth);
    red = tint + warmth - offset;
    green = -offset;
    blue = tint - warmth - offset;
  }

  let gs = look.grain ? clamp(look.grainStrength, 0, 1) : 0;
  if (gs && (source.warnings.includes(NO_PATCH) || look.grain?.warnings.includes(NO_PATCH))) {
    warnings.push("Grain skipped because the source or reference lacks measurable flat areas.");
    gs = 0;
  }
  const requestedSize = (look.grain?.size ?? 1) * look.grainSize;
  const size = clamp(requestedSize, 1, 4);
  const preserveSize = source.size === requestedSize;
  if (gs && requestedSize !== size && !preserveSize)
    warnings.push("Grain size limited to 1–4 pixels.");
  const { correlation, scale } = fieldSettings(size);
  const amount = clamp((look.grain?.grain ?? 0) + look.grainAmount, 0, 20);
  const reduction = new Float32Array(256);
  const added = new Float32Array(256);
  let radius = 0,
    synthesize = false;
  if (gs) {
    // Compensate the amount for middle-gray weighting using this clip's
    // graded tone anchors. Bound the gain so dark scenes stay quiet.
    function envelope(v: number) {
      const u = clamp((v + toneDelta[Math.round(v * 16)]) / 255, 0, 1);
      return 0.35 + 0.65 * (4 * u * (1 - u)) ** 0.6;
    }
    const strength = Math.min(
      1.2,
      4 / (envelope(source.black) + 2 * envelope(source.mid) + envelope(source.white)),
    );
    // A change in size requires reducing some existing texture, even at equal RMS.
    const replace = preserveSize
      ? 0
      : Math.min(0.9, 2.5 * Math.abs(1 / size - 1 / source.size)) * gs;
    for (let i = 0; i < 256; i++) {
      const low = Math.max(i - 4, 0),
        high = Math.min(i + 4, 255);
      const slope = 1 + (toneDelta[high * 16] - toneDelta[low * 16]) / (high - low);
      const current = source.grain * clamp(slope, 0.25, 3);
      const wanted = mix(current, amount, gs);
      const retained = Math.min(current, wanted) * (1 - replace);
      const remove = current > 0.05 ? clamp(1.08 * (1 - retained / current), 0, 1) : 0;
      reduction[i] = remove;
      if (remove > 0.001) radius = clamp(Math.ceil(source.size * 3), 3, 12);
      // Independent noise adds in variance, not amplitude. Roll off new grain
      // toward the toe and shoulder so near-black areas stay dark.
      added[i] =
        Math.sqrt(Math.max(0, wanted ** 2 - retained ** 2)) * envelope(i) * strength * scale;
      if (added[i] > 0.01) synthesize = true;
    }
  }
  return {
    target: {
      black: round(source.black + toneDelta[Math.round(16 * source.black)]),
      mid: round(source.mid + toneDelta[Math.round(16 * source.mid)]),
      white: round(source.white + toneDelta[Math.round(16 * source.white)]),
      warmth: round(source.warmth * saturation + (red - blue) / 2),
      tint: round(source.tint * saturation + (red + blue) / 2 - green),
      saturation: round(Math.min(255, source.saturation * saturation)),
      grain: round(mix(source.grain, amount, gs)),
      size: preserveSize ? source.size : round(mix(source.size, size, gs)),
      samples: 0,
      warnings,
    },
    toneDelta,
    saturation,
    red,
    green,
    blue,
    reduction,
    added,
    radius,
    variance: source.grain ** 2,
    correlation,
    synthesize,
    unchanged:
      !toneChanged && saturation === 1 && !red && !green && !blue && !radius && !synthesize,
    warnings,
  };
}

// Intended measurements after strengths and manual trims, before gamut,
// edge protection, scene variation and video compression affect the result.
export function targetProfile(source: Profile, look: Look): Profile {
  return prepareMatch(source, look).target;
}

// Streaming box statistics on original luma. Store a few rows rather than
// another 4K frame. Large local variance protects edges and fine detail.
function denoiseRows({ width, height, data }: ImageData, { radius, variance, reduction }: Match) {
  const span = radius * 2 + 1;
  const ring = new Float32Array(width * span);
  const columns = new Float64Array(width);
  const squares = new Float64Array(width);
  const delta = new Float32Array(width);
  let next = 0;
  return (y: number) => {
    for (; next <= y + radius; next++) {
      const base = (next % span) * width;
      for (let x = 0; x < width; x++) {
        const old = ring[base + x];
        const i = (next * width + x) * 4;
        const v = next < height ? luma(data[i], data[i + 1], data[i + 2]) : 0;
        ring[base + x] = v;
        columns[x] += v - old;
        squares[x] += v * v - old * old;
      }
    }
    let sum = 0,
      square = 0;
    const rows = Math.min(y + radius + 1, height) - Math.max(y - radius, 0);
    const base = (y % span) * width;
    for (let x = -radius; x < width; x++) {
      if (x + radius < width) {
        sum += columns[x + radius];
        square += squares[x + radius];
      }
      if (x < 0) continue;
      if (x > radius) {
        sum -= columns[x - radius - 1];
        square -= squares[x - radius - 1];
      }
      const count = rows * (Math.min(x + radius + 1, width) - Math.max(x - radius, 0));
      const v = ring[base + x];
      const mean = sum / count;
      const local = Math.max(0.001, square / count - mean * mean);
      delta[x] = (mean - v) * Math.min(1, (1.75 * variance) / local) * reduction[Math.round(v)];
    }
    return delta;
  };
}

export function applyMatch(frame: ImageData, match: Match, frameNumber: number): void {
  if (match.unchanged) return;
  const { width, height, data } = frame;
  const { toneDelta, saturation, red, green, blue, correlation, added } = match;
  const denoise = match.radius ? denoiseRows(frame, match) : null;
  // A fresh separable, spatially correlated process per frame. The variance
  // normalization keeps the amount independent of the requested clump size.
  const previous = match.synthesize ? new Float32Array(width) : null;
  const norm = Math.sqrt(1 - correlation * correlation);
  let state = Math.imul(frameNumber | 0, 0x9e3779b1) ^ 0x23af94f7 || 1;
  for (let y = 0, i = 0; y < height; y++) {
    const correction = denoise?.(y);
    let horizontal = 0;
    for (let x = 0; x < width; x++, i += 4) {
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const v = luma(r, g, b);
      const clean = v + (correction ? correction[x] : 0);
      let target = clean + toneDelta[Math.round(clean * 16)];
      if (previous) {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        const noise = ((state & 65535) + (state >>> 16) - 65535) * (Math.sqrt(6) / 65536);
        horizontal = x ? norm * noise + correlation * horizontal : noise;
        const field = y ? norm * horizontal + correlation * previous[x] : horizontal;
        previous[x] = field;
        target += field * added[Math.round(v)];
      }
      // Preserve pure matte bars and peak whites even when grain is on.
      if (!data[i + 3] || v === 0 || v === 255) continue;
      target = clamp(target, 0, 255);
      // Compress chroma as a unit at gamut boundaries instead of clipping
      // channels separately and rotating hue in skin, shadows and highlights.
      const cr = (r - v) * saturation + red;
      const cg = (g - v) * saturation + green;
      const cb = (b - v) * saturation + blue;
      const high = Math.max(cr, cg, cb);
      const low = Math.min(cr, cg, cb);
      const scale = Math.min(
        high + target > 255 ? (255 - target) / high : 1,
        low + target < 0 ? -target / low : 1,
      );
      data[i] = target + scale * cr;
      data[i + 1] = target + scale * cg;
      data[i + 2] = target + scale * cb;
    }
  }
}
