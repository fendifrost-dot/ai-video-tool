/** The app's call to omni-video: Google Gemini Omni 1.2 Flash video, a job the server finishes. */
import { supabase } from "@/lib/supabase";
import { functionFailure } from "@/lib/functionsError";
import {
  OMNI_MAX_SECONDS,
  OMNI_MIN_SECONDS,
  OMNI_MODEL,
  OMNI_SHORT_MAX_SECONDS,
  type OmniAspect,
  type OmniResolution,
} from "../../../supabase/functions/_shared/geminiOmni.ts";

export { OMNI_MAX_SECONDS, OMNI_MIN_SECONDS, OMNI_MODEL, OMNI_SHORT_MAX_SECONDS };
export type { OmniAspect, OmniResolution };
export const OMNI_RESOLUTIONS: readonly OmniResolution[] = ["360p", "720p", "1080p", "4k"];

export type OmniVideoRequest = {
  projectId: string;
  prompt: string;
  shotId?: string | null;
  lookId?: string | null;
  endLookId?: string | null;
  startAssetId?: string | null;
  endAssetId?: string | null;
  videoAssetId?: string | null;
  referenceAssetIds?: string[];
  aspectRatio: OmniAspect;
  resolution: OmniResolution;
  duration: number;
  dryRun?: boolean;
};

export type OmniVideoResult = {
  jobId: string;
  providerJobId: string;
  status: string;
  estimatedUsd: number;
};

export async function generateOmniVideo(input: OmniVideoRequest): Promise<OmniVideoResult> {
  const { data, error } = await supabase.functions.invoke<{ ok?: boolean } & OmniVideoResult>(
    "omni-video",
    {
      body: { ...input, model: OMNI_MODEL },
    },
  );
  if (error || !data?.ok) throw new Error((await functionFailure(error, data)).reason);
  return data;
}

/** Omni's length range for this request: 3 to 10 s with an end frame, otherwise 3 to 15 s. */
export function omniDurationRange(hasEnd: boolean): { min: number; max: number } {
  return { min: OMNI_MIN_SECONDS, max: hasEnd ? OMNI_SHORT_MAX_SECONDS : OMNI_MAX_SECONDS };
}
