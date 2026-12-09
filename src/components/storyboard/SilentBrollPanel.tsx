import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { PLATE_MODELS } from "@/lib/composite/plateMotion";
import { supabase } from "@/lib/supabase";
import { RECIPE_F_ID, silentBrollPreflight } from "@/lib/verifiedMethods/catalog";

const VERIFIED_MODEL = "seedance-2.5-reference";

type Props = {
  projectId: string;
  shotId: string;
  shotKey: string;
  shotType: string | null | undefined;
  /** One line of what the shot shows, sent as the scene line. */
  sceneLine: string;
  busy?: boolean;
};

/**
 * "Him in the scene, not rapping" on the shot screen. The checklist is visible before the call.
 * Acknowledging it is the Run button. Nothing here refuses the call (Fendi, 8 Dec 2026).
 */
export function SilentBrollPanel({ projectId, shotId, shotKey, shotType, sceneLine, busy }: Props) {
  const [modelId, setModelId] = useState(VERIFIED_MODEL);
  const [seconds, setSeconds] = useState(4);
  const [clipId, setClipId] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const check = useMemo(
    () => silentBrollPreflight({ shotType, modelId, referenceSeconds: seconds, hasSilentClip: clipId.trim().length > 0 }),
    [shotType, modelId, seconds, clipId],
  );

  async function run() {
    setSending(true);
    setNote(null);
    try {
      const body = {
        projectId,
        shotId,
        shotKey,
        lines: sceneLine.slice(0, 1200),
        sync: "loose" as const,
        motion: "calm" as const,
        methodId: RECIPE_F_ID,
        ...(clipId.trim() ? { reference: { assetId: clipId.trim() } } : {}),
        preflight: {
          acknowledged: true,
          methodId: check.methodId,
          deviations: check.deviations,
          expectedUsd: check.expectedUsd,
          advisory: check.advisory,
        },
        // The price is on the card. This press does not spend: Fendi has not set a test budget.
        // A later press with dryRun false is the paid call, after that budget exists.
        dryRun: true,
      };
      const { data, error } = await supabase.functions.invoke("montage-shot", { body });
      if (error) throw new Error(error.message);
      const answer = data as { estimateUsd?: number; advisory?: string; note?: string } | null;
      setNote(
        answer?.note ??
          `Dry run only. Expected list $${check.expectedUsd.toFixed(3)}. ${answer?.advisory ?? check.advisory ?? "Nothing was sent."}`,
      );
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="space-y-2 rounded-lg border border-border/70 bg-white/[0.03] p-3" data-testid="silent-broll">
      <div>
        <p className="text-sm font-medium">Him in the scene, not rapping</p>
        <p className="text-[11px] leading-snug text-foreground/60">
          A new picture of him from a silent clip, mouth at rest. This is not the Montage button, and it is not a shot of the place with nobody in it.
        </p>
      </div>
      <label className="block space-y-1 text-[11px]">
        <span className="uppercase tracking-wide text-foreground/50">Video model</span>
        <select
          className="h-9 w-full rounded-md border border-border bg-background/60 px-2 text-xs"
          value={modelId}
          aria-label="Video model for him in the scene, not rapping"
          data-testid="silent-broll-model"
          onChange={(e) => setModelId(e.target.value)}
        >
          <option value={VERIFIED_MODEL}>Seedance 2.5 reference · 720p · verified for this</option>
          {PLATE_MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label} · {m.look}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1 text-[11px]">
        <span className="uppercase tracking-wide text-foreground/50">Silent clip length (seconds)</span>
        <input
          className="h-9 w-full rounded-md border border-border bg-background/60 px-2 text-xs"
          type="number"
          min={1}
          max={12}
          step={1}
          value={seconds}
          aria-label="Silent clip length in seconds"
          data-testid="silent-broll-seconds"
          onChange={(e) => setSeconds(Number(e.target.value))}
        />
      </label>
      <label className="block space-y-1 text-[11px]">
        <span className="uppercase tracking-wide text-foreground/50">Silent clip id, if you have one</span>
        <input
          className="h-9 w-full rounded-md border border-border bg-background/60 px-2 text-xs"
          value={clipId}
          placeholder="None of the assets is marked silent yet"
          aria-label="Silent clip id"
          data-testid="silent-broll-clip"
          onChange={(e) => setClipId(e.target.value)}
        />
      </label>
      <div className="space-y-1 rounded-md border border-border/60 p-2 text-[11px] leading-snug" data-testid="silent-broll-preflight">
        <p>Method: {check.methodId}</p>
        <p data-testid="silent-broll-price">Expected list ${check.expectedUsd.toFixed(3)} at {Math.min(12, Math.max(4, seconds || 4))} s, 720p, with a reference that long.</p>
        {check.deviations.length > 0 && (
          <ul className="list-disc pl-4 text-foreground/70">
            {check.deviations.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        )}
        {check.advisory && <p data-testid="silent-broll-advisory">{check.advisory}</p>}
        <p className="text-foreground/50">Run records that you saw this and asks for the plan. It does not spend. A paid send waits until a test budget is chosen.</p>
      </div>
      <Button type="button" variant="outline" disabled={!!busy || sending} onClick={() => void run()} data-testid="silent-broll-run">
        {sending ? "Asking…" : `Run · see $${check.expectedUsd.toFixed(3)} · record this checklist`}
      </Button>
      {note && <p className="text-[11px] text-foreground/70" data-testid="silent-broll-result">{note}</p>}
    </section>
  );
}
