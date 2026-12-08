/**
 * The text models the treatment writer and the lyric scene writer may use, and the director's pick.
 *
 * Fendi, 8 Dec 2026: "The treatment writer and lyric concepts tool, again, should have all options available, not just
 * Grok. I never said no Grok. That's not a rule. But for realism, Grok is not the tool to use. But if we shoot a video
 * where we want virtual reality, fantasy, something of that nature, Grok will be the perfect tool."
 *
 * The server's list (routes, upstream names, prices) is supabase/functions/_shared/textModelList.ts; writerModels.test.ts
 * keeps the ids here in step with it. The pick is kept in this browser and used by both writers.
 */
import { useCallback, useEffect, useState } from "react";

export type WriterModel = { id: string; label: string; look: string };

export const WRITER_MODELS: readonly WriterModel[] = [
  {
    id: "grok-4-fast",
    label: "Grok 4 Fast",
    look: "fast and cheap; fantasy, virtual reality, surreal",
  },
  { id: "grok-4.6", label: "Grok 4.6", look: "fantasy, virtual reality, surreal" },
  { id: "gemini-3.1-pro", label: "Gemini 3.1 Pro", look: "realism" },
  { id: "gemini-3-flash", label: "Gemini 3 Flash", look: "realism, fast" },
  { id: "gpt-5.5", label: "GPT-5.5", look: "realism" },
];

/** The server's default when no model is sent (TREATMENT_WRITER_MODEL / LYRIC_VISUALIZER_MODEL, else grok-4-fast). */
export const DEFAULT_WRITER_MODEL = "grok-4-fast";

const STORAGE_KEY = "avt.writerModel";
const EVENT = "avt-writer-model";

/** The model the director picked in this browser, or null: none picked, and the server's own default applies. */
export function readWriterPick(): string | null {
  try {
    const v = globalThis.localStorage?.getItem(STORAGE_KEY) ?? "";
    return WRITER_MODELS.some((m) => m.id === v) ? v : null;
  } catch {
    return null;
  }
}

/** The model the picker shows: the pick, or the default. */
export function readWriterModel(): string {
  return readWriterPick() ?? DEFAULT_WRITER_MODEL;
}

/** The writer model picked in this browser, shared by every picker on the page. */
export function useWriterModel(): [string, (id: string) => void] {
  const [model, setModel] = useState<string>(readWriterModel);
  useEffect(() => {
    const sync = () => setModel(readWriterModel());
    globalThis.addEventListener?.(EVENT, sync);
    return () => globalThis.removeEventListener?.(EVENT, sync);
  }, []);
  const pick = useCallback((id: string) => {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, id);
    } catch {
      /* private mode: the pick lasts for this page */
    }
    setModel(id);
    globalThis.dispatchEvent?.(new Event(EVENT));
  }, []);
  return [model, pick];
}
