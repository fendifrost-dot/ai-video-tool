import type { ClipTier, CuEstimate, ScenarioOptIn } from "./types";
import { STARTER_MONTHLY_CU } from "./types";

/**
 * Published Scenario rates used as estimates. They are not a quote from a dry run.
 * Clip: 10s, no reference video — 480p 206, 720p 464, 1080p 1,138.
 *   docs/alter/TEST_2026-11-26.md, read from help.scenario.com. Scaling by length is an estimate.
 * Image: 5 CU, the Flux example on the Scenario pricing-plans article. One still per opted-in beat.
 * Sound: Seed Audio, 0.625 CU per second, rounded up, minimum 1, maximum 75.
 *   help.scenario.com Seed Audio essentials (a 10s video is 7 CU, a 30s video is 19 CU).
 * Allowance: Starter, 1,500 CU a month, scenario.com/pricing.
 */
export const CLIP_CU_PER_10_SECONDS: Record<ClipTier, number> = {
  draft_480p: 206,
  p720: 464,
  p1080: 1138,
};

export const IMAGE_CU = 5;
export const SOUND_CU_PER_SECOND = 0.625;
export const SOUND_CU_MIN = 1;
export const SOUND_CU_MAX = 75;

export const CU_PROVENANCE: CuEstimate["provenance"] = {
  clip: "Published 10-second no-reference table (480p 206, 720p 464, 1080p 1138), scaled by this beat's length. Linear scale is an estimate, not a Scenario dry run.",
  image: "5 CU, the published Flux example. One still when the image toggle is on.",
  sound: "Seed Audio at 0.625 CU per second, rounded up, minimum 1, maximum 75. A 10-second beat is 7 CU.",
  allowance: "Starter plan, 1,500 CU a month. This mode does not read the live balance.",
};

export function estimateClipCu(seconds: number, tier: ClipTier): number {
  if (!(seconds > 0) || !Number.isFinite(seconds)) return 0;
  const scaled = (seconds / 10) * CLIP_CU_PER_10_SECONDS[tier];
  return Math.max(1, Math.ceil(scaled - 1e-9));
}

export function estimateSoundCu(seconds: number): number {
  if (!(seconds > 0) || !Number.isFinite(seconds)) return 0;
  const scaled = Math.ceil(seconds * SOUND_CU_PER_SECOND - 1e-9);
  return Math.min(SOUND_CU_MAX, Math.max(SOUND_CU_MIN, scaled));
}

export function estimateBeatCu(seconds: number, opt: ScenarioOptIn, tier: ClipTier): {
  imageCu: number;
  clipCu: number;
  soundCu: number;
  totalCu: number;
} {
  const imageCu = opt.image ? IMAGE_CU : 0;
  const clipCu = opt.clip ? estimateClipCu(seconds, tier) : 0;
  const soundCu = opt.sound ? estimateSoundCu(seconds) : 0;
  return { imageCu, clipCu, soundCu, totalCu: imageCu + clipCu + soundCu };
}

export function remainingAfter(totalCu: number, spentCu: number | null): { remainingCu: number | null; overAllowance: boolean } {
  if (spentCu === null) {
    return { remainingCu: null, overAllowance: totalCu > STARTER_MONTHLY_CU };
  }
  const remainingCu = STARTER_MONTHLY_CU - spentCu - totalCu;
  return { remainingCu, overAllowance: remainingCu < 0 };
}
