/**
 * The verified methods a person can pick, in the words of docs/_shared/VERIFIED_METHODS.md.
 * The long form stays in that file. This list is the dropdown and the silent-B-roll card.
 * A call that does not match is an advisory, not a refusal (Fendi, 8 Dec 2026).
 */
import { seedanceUsd } from "@/lib/worldBatch/estimate";

export const RECIPE_F_ID = "recipe-f-silent-broll";

export type VerifiedMethodChoice = {
  id: string;
  /** What the Method menu says. */
  label: string;
  /** The existing production.method this choice also sets, so the route the board already understands stays filled. */
  production: "" | "footage" | "restage" | "generate" | "edit_footage" | "composite" | "multi_shot";
};

export const VERIFIED_METHOD_CHOICES: readonly VerifiedMethodChoice[] = [
  { id: "", label: "from the shot type", production: "" },
  { id: RECIPE_F_ID, label: "Him in the scene, not rapping", production: "generate" },
  { id: "face-preserving-clothing-swap", label: "Change what he wears while he performs", production: "edit_footage" },
  { id: "his-take-in-a-built-plate", label: "Put his real take in a built scene", production: "composite" },
  { id: "broll-without-him", label: "The place, without him", production: "generate" },
  { id: "alter-action", label: "Something happens while he raps", production: "edit_footage" },
  { id: "in-sync-montage", label: "Re-shoot the performance, mouth in sync", production: "restage" },
];

/** Recipe F list price at 720p. The reference is as long as the output. Shorter than 4 s still bills 4 s. */
export function recipeFListUsd(referenceSeconds: number): number {
  const seconds = Math.min(12, Math.max(4, Number.isFinite(referenceSeconds) ? referenceSeconds : 4));
  return Math.round(seedanceUsd("720p", seconds, seconds) * 1000) / 1000;
}

export type SilentBrollPreflight = {
  methodId: string;
  deviations: string[];
  expectedUsd: number;
  /** Set when the call is not the verified path for this shot type. Never a reason to stop. */
  advisory: string | null;
};

const VERIFIED_MODEL = "seedance-2.5-reference";

export function silentBrollPreflight(input: {
  shotType: string | null | undefined;
  modelId: string;
  referenceSeconds: number;
  hasSilentClip: boolean;
}): SilentBrollPreflight {
  const expectedUsd = recipeFListUsd(input.referenceSeconds);
  const deviations: string[] = [];
  const performance = input.shotType === "performance";
  if (!performance) {
    deviations.push(`shot type is ${input.shotType || "unset"}, and Recipe F is for a performance shot`);
  }
  if (input.modelId !== VERIFIED_MODEL) {
    deviations.push(`model is ${input.modelId}; the verified method uses Seedance 2.5 reference at 720p`);
  }
  if (!input.hasSilentClip) {
    deviations.push("no silent clip is marked on this shot");
  }
  const seconds = Math.min(12, Math.max(4, input.referenceSeconds || 4));
  if (seconds !== 4) {
    deviations.push(`reference length ${seconds} s; the shortest verified render is 4 s`);
  }
  const advisory = performance
    ? null
    : "The verified method for a shot he is not performing in is the place montage, without him. This call is “Him in the scene, not rapping”. On a b-roll shot, montage-shot as it works today ignores a silent clip and prices the place montage ($1.849 at 4 s). The call still proceeds.";
  return { methodId: RECIPE_F_ID, deviations, expectedUsd, advisory };
}
