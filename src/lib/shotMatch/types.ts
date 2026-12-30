// All measurements are in display-referred 8-bit SDR, grain size in source pixels.
export type Profile = {
  black: number;
  mid: number;
  white: number;
  warmth: number;
  tint: number;
  saturation: number;
  grain: number;
  size: number;
  samples: number;
  warnings: string[];
};

export type Look = {
  // null leaves that channel untouched. A target is either measured or a preset.
  color: Profile | null;
  grain: Profile | null;
  colorStrength: number; // 0..1
  grainStrength: number; // 0..1
  exposure: number; // -2..2 stops
  contrast: number; // 0.5..1.5
  temperature: number; // -30..30
  tint: number; // -30..30
  saturation: number; // 0..2
  grainAmount: number; // -10..10 additive offset to target RMS
  grainSize: number; // 0.5..2 multiplier
};
