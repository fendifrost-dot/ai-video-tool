/** The app's calls to elevenlabs-audio: voiceovers and sound effects filed in a project. */
import { supabase } from "@/lib/supabase";
import { functionFailure } from "@/lib/functionsError";
import type { ProjectAsset } from "@/integrations/supabase/aliases";
import type {
  AudioBody,
  AudioKind,
  SpeechModel,
  Voice,
} from "../../../supabase/functions/elevenlabs-audio/contract";

export type { AudioKind, SpeechModel, Voice };
export type ElevenStatus = {
  plan: string | null;
  creditsUsed: number | null;
  creditsLimit: number | null;
};

async function call<T>(body: AudioBody): Promise<T> {
  const { data, error } = await supabase.functions.invoke<{ ok?: boolean } & T>(
    "elevenlabs-audio",
    { body },
  );
  if (error || !data?.ok) throw new Error((await functionFailure(error, data)).reason);
  return data;
}

export const elevenStatus = () => call<ElevenStatus>({ action: "status" });
export const elevenVoices = () =>
  call<{ voices: Voice[]; voicesTruncated: boolean; models: SpeechModel[] }>({ action: "voices" });
export const generateAudio = (body: AudioBody & { action: "speak" | "sound"; projectId: string }) =>
  call<{ asset: ProjectAsset; credits: number | null }>(body);

export type GeneratedAudio = {
  asset: ProjectAsset;
  kind: AudioKind;
  label: string;
  text: string;
  voiceName: string | null;
  filename: string;
};

/** The voiceovers and sound effects among a project's assets. The song and uploaded audio are not in it. */
export function generatedAudioOf(assets: readonly ProjectAsset[]): GeneratedAudio[] {
  return assets.flatMap((asset) => {
    const m = (asset.metadata_json ?? {}) as Record<string, unknown>;
    if (
      asset.asset_type !== "sfx" ||
      (m.audio_kind !== "voiceover" && m.audio_kind !== "sound_effect")
    )
      return [];
    const label = typeof m.label === "string" && m.label ? m.label : "Untitled";
    return [
      {
        asset,
        kind: m.audio_kind,
        label,
        text: typeof m.text === "string" ? m.text : "",
        voiceName: typeof m.voice_name === "string" ? m.voice_name : null,
        filename:
          typeof m.original_filename === "string" && m.original_filename
            ? m.original_filename
            : `${m.audio_kind}.mp3`,
      },
    ];
  });
}

/** The name a file has in the export zip and in a cut's Premiere XML. The id keeps two takes of the same words apart. */
export const exportedAudioName = (a: GeneratedAudio): string =>
  `${a.asset.id.slice(0, 8)}_${a.filename}`;

/** The ones that can still be used: not rejected and not archived. */
export const usableAudioOf = (assets: readonly ProjectAsset[]): GeneratedAudio[] =>
  generatedAudioOf(assets).filter(
    (a) => a.asset.approval_status !== "rejected" && a.asset.approval_status !== "archived",
  );

/** Where each one goes in the export zip. */
export function audioExportFiles(
  assets: readonly ProjectAsset[],
): { folder: string; filename: string; asset: ProjectAsset }[] {
  return usableAudioOf(assets).map((a) => ({
      folder: a.kind === "voiceover" ? "audio/voiceover" : "audio/sound_fx",
      filename: exportedAudioName(a),
      asset: a.asset,
    }));
}

/** The newest speech model on the account's list that suits a finished read, else the first one. */
export function defaultSpeechModel(models: readonly SpeechModel[]): string {
  for (const id of ["eleven_v4", "eleven_v3", "eleven_multilingual_v2"])
    if (models.some((m) => m.id === id)) return id;
  return models[0]?.id ?? "";
}
