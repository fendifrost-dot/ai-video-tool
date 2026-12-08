import { WRITER_MODELS, useWriterModel } from "@/lib/treatment/writerModels";

/** The text model the writers use: the director picks it by the look (Fendi, 8 Dec 2026). */
export function WriterModelSelect({
  disabled,
  testId = "writer-model",
}: {
  disabled?: boolean;
  testId?: string;
}) {
  const [model, setModel] = useWriterModel();
  return (
    <select
      value={model}
      onChange={(e) => setModel(e.target.value)}
      disabled={disabled}
      aria-label="Writer model"
      title="The model that writes the treatment and the scenes: pick it by the look (Grok for fantasy, virtual reality or surreal; Gemini or GPT for realism)"
      className="h-8 rounded-md border border-border bg-background/60 px-2 text-xs text-foreground/80"
      data-testid={testId}
    >
      {WRITER_MODELS.map((m) => (
        <option key={m.id} value={m.id}>
          {m.label} · {m.look}
        </option>
      ))}
    </select>
  );
}
