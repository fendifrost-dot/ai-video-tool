// The writer models (ids, labels, upstream names, list prices). No imports: the contracts and the client's tests read it.
// Fendi, 8 Dec 2026: every model we have, the user picks; Grok for fantasy, virtual reality and surreal, not realism.
// Routes and keys: textModels.ts. The client's copy of ids and labels: src/lib/treatment/writerModels.ts.

export type TextModel = {
  id: string;
  label: string;
  look: string;
  via: "xai" | "gateway";
  /** The model name the upstream API is sent. */
  upstream: string;
  price: { input: number; output: number };
};

export const TEXT_MODELS: readonly TextModel[] = [
  { id: "grok-4-fast", label: "Grok 4 Fast", look: "fast and cheap; fantasy, virtual reality, surreal", via: "xai", upstream: "grok-4-fast", price: { input: 0.2, output: 0.5 } },
  { id: "grok-4.6", label: "Grok 4.6", look: "fantasy, virtual reality, surreal", via: "xai", upstream: "grok-4.6", price: { input: 3, output: 15 } },
  { id: "gemini-3.1-pro", label: "Gemini 3.1 Pro", look: "realism", via: "gateway", upstream: "google/gemini-3.1-pro-preview", price: { input: 2, output: 12 } },
  { id: "gemini-3-flash", label: "Gemini 3 Flash", look: "realism, fast", via: "gateway", upstream: "google/gemini-3-flash-preview", price: { input: 0.5, output: 3 } },
  { id: "gpt-5.5", label: "GPT-5.5", look: "realism", via: "gateway", upstream: "openai/gpt-5.5", price: { input: 1.25, output: 10 } },
];

const UNKNOWN_PRICE = { input: 5, output: 25 };

/**
 * The model with this id (or this upstream name). An unlisted grok-* name still goes to xAI (the writers took any
 * xAI model name before the list existed); anything else unlisted is null and refused.
 */
export function textModelOf(id: string | null | undefined): TextModel | null {
  const name = (id ?? "").trim();
  if (!name) return null;
  const known = TEXT_MODELS.find((m) => m.id === name || m.upstream === name);
  if (known) return known;
  if (/^grok-[\w.-]+$/.test(name)) return { id: name, label: name, look: "", via: "xai", upstream: name, price: UNKNOWN_PRICE };
  return null;
}

export function priceOf(id: string): { input: number; output: number } {
  return textModelOf(id)?.price ?? UNKNOWN_PRICE;
}

export function unknownModelMessage(id: string): string {
  return `Unknown writer model "${id}". Choose one of: ${TEXT_MODELS.map((m) => m.id).join(", ")}.`;
}
