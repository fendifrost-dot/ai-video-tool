import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OFFERED_GENERATION_MODELS } from "../../../supabase/functions/_shared/modelChoice.ts";
import { confirmModelInApp, loadConfirmedModels, type ConfirmedModel } from "@/lib/generation/modelChoiceClient";
import { plateModelOf } from "@/lib/composite/plateMotion";

/**
 * The owner confirms which model this project, or this shot, may generate with.
 * Paid calls are refused until that row exists. An agent does not confirm here:
 * an agent records his words and the time with avt_model_choice_record.
 */
export function ModelChoice({ projectId, shotId, plateModelId }: { projectId: string; shotId: string; plateModelId: string }) {
  const [rows, setRows] = useState<ConfirmedModel[]>([]);
  const [scope, setScope] = useState<"project" | "shot">("project");
  const [model, setModel] = useState(plateModelOf(plateModelId).modelVariant);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void loadConfirmedModels(projectId).then((result) => {
      if (live && result.ok) setRows(result.rows);
    });
    return () => {
      live = false;
    };
  }, [projectId]);

  useEffect(() => {
    setModel(plateModelOf(plateModelId).modelVariant);
  }, [plateModelId]);

  const offered = OFFERED_GENERATION_MODELS.find((item) => item.sends === model || item.id === model);
  const active = rows.filter((row) => (scope === "shot" ? row.shot_id === shotId : row.shot_id == null));
  const summary = active.length
    ? active.map((row) => row.model).join(", ")
    : "none confirmed";

  async function confirm() {
    setBusy(true);
    const result = await confirmModelInApp({
      projectId,
      shotId: scope === "shot" ? shotId : null,
      model,
      jobKind: offered?.kind ?? "motion",
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(`Confirmed ${model} for this ${scope}`);
    const loaded = await loadConfirmedModels(projectId);
    if (loaded.ok) setRows(loaded.rows);
  }

  return (
    <div className="space-y-1 rounded-md border border-border/70 px-2 py-2" data-testid="model-choice">
      <p className="text-[11px] text-foreground/70">
        Confirmed for this {scope}: {summary}. A paid generation uses one of these. Ask before adding another.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Model to confirm"
          value={model}
          onChange={(event) => setModel(event.target.value)}
          className="h-8 rounded-md border border-border bg-background/60 px-2 text-xs"
        >
          {OFFERED_GENERATION_MODELS.map((item) => (
            <option key={item.id} value={item.sends}>
              {item.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Confirm for the project or this shot"
          value={scope}
          onChange={(event) => setScope(event.target.value === "shot" ? "shot" : "project")}
          className="h-8 rounded-md border border-border bg-background/60 px-2 text-xs"
        >
          <option value="project">This project</option>
          <option value="shot">This shot</option>
        </select>
        <Button type="button" variant="outline" className="h-8 px-2 text-xs" disabled={busy} onClick={() => void confirm()}>
          {busy ? "Confirming…" : "Confirm model"}
        </Button>
      </div>
    </div>
  );
}
