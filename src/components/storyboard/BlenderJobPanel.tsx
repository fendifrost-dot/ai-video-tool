import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { BLENDER_METHODS, CRANE_LOCKED, RELIGHT_INPUTS, blenderPreflight, type BlenderMethodId } from "@/lib/blender/methods";

type Props = {
  projectId: string;
  shotId: string;
  shotType: string | null | undefined;
};

const CRANE_FIELDS = [
  ["plate", "Plate still, under the Studio root"],
  ["clean", "Clean plate, under the Studio root"],
  ["layers", "Layers folder on the Studio"],
  ["frames", "Frames"],
  ["rise", "Rise, metres"],
  ["push", "Push, metres"],
  ["side", "Side, metres"],
  ["tilt", "Tilt, degrees"],
  ["pan", "Pan"],
] as const;

/**
 * Queue a Blender job for the Mac Studio. $0. The checklist is shown and recorded.
 * It does not refuse the queue (Fendi, 8 Dec 2026). The SQL function has to be applied first.
 */
export function BlenderJobPanel({ projectId, shotId, shotType }: Props) {
  const [methodId, setMethodId] = useState<BlenderMethodId>("his-take-in-a-built-plate");
  const [fields, setFields] = useState<Record<string, string>>({ ...CRANE_LOCKED, layers: "" });
  const [note, setNote] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const check = useMemo(() => blenderPreflight({ methodId, shotType, inputs: fields }), [methodId, shotType, fields]);
  const method = BLENDER_METHODS.find((m) => m.id === methodId)!;

  function setField(key: string, value: string) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  function inputsFor(id: BlenderMethodId) {
    if (id === "meditate-crane") {
      return {
        plate: fields.plate?.trim() ?? "",
        clean: fields.clean?.trim() ?? "",
        layers: fields.layers?.trim() ?? "",
        frames: Number(fields.frames || CRANE_LOCKED.frames),
        pct: Number(fields.pct || CRANE_LOCKED.pct),
        rise: Number(fields.rise || CRANE_LOCKED.rise),
        push: Number(fields.push || CRANE_LOCKED.push),
        side: Number(fields.side || CRANE_LOCKED.side),
        tilt: Number(fields.tilt || CRANE_LOCKED.tilt),
        pan: Number(fields.pan || CRANE_LOCKED.pan),
        ease: fields.ease === "linear" ? "linear" : "sine",
        passes: ["env", "depth"],
      };
    }
    const out: Record<string, string | number> = {};
    for (const [key] of RELIGHT_INPUTS) {
      const raw = fields[key]?.trim() ?? "";
      out[key] = key === "first" || key === "last" ? (raw === "" ? "" : Number(raw)) : raw;
    }
    return out;
  }

  async function queue() {
    setSending(true);
    setNote(null);
    try {
      const { data, error } = await supabase.rpc(
        "queue_blender_job" as never,
        {
          p_project_id: projectId,
          p_shot_id: shotId,
          p_method_id: methodId,
          p_preflight: {
            acknowledged: true,
            methodId: check.methodId,
            deviations: check.deviations,
            expectedUsd: 0,
            advisory: check.advisory,
          },
          p_inputs: inputsFor(methodId),
        } as never,
      );
      if (error) throw new Error(error.message);
      setNote(`Queued. Job ${String(data)}. Cost $0. The Studio worker runs it when it is on. The file comes back as a silent review draft, not the selected take.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  const shown = methodId === "meditate-crane" ? CRANE_FIELDS : RELIGHT_INPUTS;

  return (
    <section className="space-y-2 rounded-lg border border-border/70 bg-white/[0.03] p-3" data-testid="blender-job">
      <div>
        <p className="text-sm font-medium">Blender on the Studio</p>
        <p className="text-[11px] leading-snug text-foreground/60">{method.shotQuestion} The song stays off this file. Cost $0.</p>
      </div>
      <label className="block space-y-1 text-[11px]">
        <span className="uppercase tracking-wide text-foreground/50">Verified method</span>
        <select
          className="h-9 w-full rounded-md border border-border bg-background/60 px-2 text-xs"
          value={methodId}
          aria-label="Blender method"
          data-testid="blender-job-method"
          onChange={(e) => setMethodId(e.target.value as BlenderMethodId)}
        >
          {BLENDER_METHODS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        {shown.map(([key, label]) => (
          <label key={key} className="block space-y-1 text-[11px]">
            <span className="uppercase tracking-wide text-foreground/50">{label}</span>
            <input
              className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs"
              value={fields[key] ?? ""}
              aria-label={label}
              onChange={(e) => setField(key, e.target.value)}
            />
          </label>
        ))}
      </div>
      <div className="space-y-1 rounded-md border border-border/60 p-2 text-[11px] leading-snug" data-testid="blender-job-preflight">
        <p>Method: {check.methodId}</p>
        <p data-testid="blender-job-price">Expected cost $0. This is a local render.</p>
        <p className="text-foreground/60">{method.where}</p>
        {check.deviations.length > 0 && (
          <ul className="list-disc pl-4 text-foreground/70">
            {check.deviations.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        )}
        {check.advisory && <p>{check.advisory}</p>}
      </div>
      <Button type="button" variant="outline" disabled={sending} onClick={() => void queue()} data-testid="blender-job-run">
        {sending ? "Queuing…" : "Queue on the Studio · $0 · record this checklist"}
      </Button>
      {note && <p className="text-[11px] text-foreground/70" data-testid="blender-job-result">{note}</p>}
    </section>
  );
}
