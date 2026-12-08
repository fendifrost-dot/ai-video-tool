import { useEffect, useMemo, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useSongAnalysis } from "@/lib/queries/songAnalyses";
import {
  FORMAT_REMAKE_MODE,
  STARTER_MONTHLY_CU,
  commitScenarioSpend,
  planFormatRemake,
  readStoredAnalysis,
  type ClipTier,
  type FormatRemakePlan,
  type FormatRole,
  type ScenarioOptIn,
} from "@/lib/formatRemake";

const ROLES: FormatRole[] = ["hook", "build", "turn", "ending"];

const EMPTY: Record<FormatRole, ScenarioOptIn> = {
  hook: { image: false, clip: false, sound: false },
  build: { image: false, clip: false, sound: false },
  turn: { image: false, clip: false, sound: false },
  ending: { image: false, clip: false, sound: false },
};

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      {children}
    </label>
  );
}

const inputClass = "rounded-md border border-border bg-background px-3 py-2";

export default function FormatRemakePage({ projectId }: { projectId: string }) {
  const analysisQuery = useSongAnalysis(projectId);
  const stored = useMemo(() => readStoredAnalysis(analysisQuery.data), [analysisQuery.data]);
  const [kind, setKind] = useState<"link" | "upload">("link");
  const [link, setLink] = useState("");
  const [fileName, setFileName] = useState("");
  const [durationText, setDurationText] = useState("");
  const [durationSource, setDurationSource] = useState<"typed" | "file_metadata" | "song_analysis">("typed");
  const [idea, setIdea] = useState("");
  const [trackTitle, setTrackTitle] = useState("");
  const [outline, setOutline] = useState("");
  const [useStored, setUseStored] = useState(true);
  const [variationName, setVariationName] = useState("Format Remake");
  const [clipTier, setClipTier] = useState<ClipTier>("draft_480p");
  const [spentText, setSpentText] = useState("");
  const [scenario, setScenario] = useState(EMPTY);
  const [confirmed, setConfirmed] = useState(false);
  const [commitNote, setCommitNote] = useState<string | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);

  const durationSeconds = durationText.trim() === "" ? undefined : Number(durationText);
  const spentCu = spentText.trim() === "" ? undefined : Number(spentText);

  const planResult = useMemo(() => {
    const hasReference = kind === "link" ? link.trim().length > 0 : fileName.trim().length > 0;
    if (!hasReference) return null;
    if (!idea.trim() && !trackTitle.trim()) return null;
    return planFormatRemake({
      projectId,
      reference: kind === "link" ? { kind: "link", url: link } : { kind: "upload", fileName },
      idea,
      trackTitle,
      durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : stored.durationSeconds && useStored ? stored.durationSeconds : undefined,
      durationSource: durationText.trim() === "" && useStored && stored.durationSeconds ? "song_analysis" : durationSource,
      outline,
      sections: useStored ? stored.sections : undefined,
      beatTimes: useStored ? stored.beatTimes : undefined,
      scenario,
      clipTier,
      spentCu: spentText.trim() === "" ? undefined : spentCu,
      variationName,
    });
  }, [beatTimesKey(stored.beatTimes), clipTier, durationSeconds, durationSource, durationText, fileName, idea, kind, link, outline, projectId, scenario, spentCu, spentText, stored.durationSeconds, stored.sections, trackTitle, useStored, variationName]);

  const plan = planResult && planResult.ok ? planResult.value : null;
  const totalCu = plan?.estimate.totalCu ?? null;

  useEffect(() => {
    setConfirmed(false);
    setCommitNote(null);
  }, [totalCu]);

  function setFlag(role: FormatRole, key: keyof ScenarioOptIn, value: boolean) {
    setScenario((current) => ({ ...current, [role]: { ...current[role], [key]: value } }));
  }

  function onFile(file: File | undefined) {
    if (!file) return;
    setFileName(file.name);
    setKind("upload");
    const url = URL.createObjectURL(file);
    const media = document.createElement(file.type.startsWith("audio/") ? "audio" : "video");
    media.preload = "metadata";
    media.src = url;
    media.onloadedmetadata = () => {
      if (Number.isFinite(media.duration) && media.duration > 0) {
        setDurationText(String(Math.round(media.duration * 1000) / 1000));
        setDurationSource("file_metadata");
      }
      URL.revokeObjectURL(url);
    };
    media.onerror = () => URL.revokeObjectURL(url);
  }

  function confirmSpend(next: FormatRemakePlan) {
    if (!confirmed) return;
    const result = commitScenarioSpend(next, { confirmed: true, totalCu: next.estimate.totalCu });
    setCommitNote(result.error ?? result.reason ?? "");
  }

  async function copyApply(next: FormatRemakePlan) {
    const text = JSON.stringify(next.apply, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setCopyNote("Copied the avt_shot_list_apply payload. This page did not run it.");
    } catch {
      setCopyNote("Clipboard is unavailable. The payload is in the box below.");
    }
  }

  return (
    <div className="flex flex-col gap-6 p-4 md:p-8" data-testid="format-remake-page">
      <PageHeader
        title={FORMAT_REMAKE_MODE}
        subtitle="Take a reel's structure and rebuild it with his idea. His footage is the default. Scenario is opt-in, and nothing is sent."
        variant="compact"
        context={projectId.slice(0, 8)}
      />

      <section className="rounded-xl border border-border bg-card/80 p-4 text-sm text-foreground/80">
        <p>
          The four beats are the hook, the build (a climbing number), the turn, and the ending. A link is not
          downloaded. Timings come from a paste, from the song analysis already on this project, or from four equal
          parts of a duration. Generation is not wired: confirming a CU total still sends nothing.
        </p>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Reference">
          <select
            className={inputClass}
            value={kind}
            onChange={(event) => setKind(event.target.value === "upload" ? "upload" : "link")}
            data-testid="format-remake-kind"
          >
            <option value="link">Link</option>
            <option value="upload">Upload</option>
          </select>
        </Field>
        {kind === "link" ? (
          <Field label="Link (kept as text, not fetched)">
            <input
              className={inputClass}
              value={link}
              placeholder="https://"
              onChange={(event) => setLink(event.target.value)}
              data-testid="format-remake-link"
            />
          </Field>
        ) : (
          <Field label="File (duration is read here, the file is not uploaded)">
            <input
              className={inputClass}
              type="file"
              accept="video/*,audio/*"
              onChange={(event) => onFile(event.target.files?.[0])}
              data-testid="format-remake-file"
            />
          </Field>
        )}
        <Field label="His idea, one line">
          <input
            className={inputClass}
            value={idea}
            onChange={(event) => setIdea(event.target.value)}
            data-testid="format-remake-idea"
          />
        </Field>
        <Field label="Track title (optional if the idea is set)">
          <input className={inputClass} value={trackTitle} onChange={(event) => setTrackTitle(event.target.value)} />
        </Field>
        <Field label="Duration, seconds">
          <input
            className={inputClass}
            inputMode="decimal"
            value={durationText}
            onChange={(event) => {
              setDurationText(event.target.value);
              setDurationSource("typed");
            }}
            data-testid="format-remake-duration"
          />
        </Field>
        <Field label="Clip estimate tier">
          <select
            className={inputClass}
            value={clipTier}
            onChange={(event) => setClipTier(event.target.value as ClipTier)}
          >
            <option value="draft_480p">480p draft (206 CU / 10s)</option>
            <option value="p720">720p (464 CU / 10s)</option>
            <option value="p1080">1080p (1138 CU / 10s)</option>
          </select>
        </Field>
        <Field label="Variation name for the shot-list apply">
          <input className={inputClass} value={variationName} onChange={(event) => setVariationName(event.target.value)} />
        </Field>
        <Field label="CU already used this month (optional, not looked up)">
          <input
            className={inputClass}
            inputMode="numeric"
            value={spentText}
            onChange={(event) => setSpentText(event.target.value)}
          />
        </Field>
      </div>

      <Field label="Timings, optional. One beat per line, such as 0-2 hook">
        <textarea
          className={`${inputClass} min-h-28 font-mono text-xs`}
          value={outline}
          onChange={(event) => setOutline(event.target.value)}
          placeholder={"0-2 hook\n2-6 build\n6-8 turn\n8-10 ending"}
          data-testid="format-remake-outline"
        />
      </Field>

      <label className="flex items-center gap-2 text-sm" data-testid="format-remake-stored">
        <input
          type="checkbox"
          checked={useStored}
          onChange={(event) => setUseStored(event.target.checked)}
        />
        Use the stored song analysis ($0, already on the project).{" "}
        {analysisQuery.isLoading
          ? "Checking…"
          : stored.durationSeconds
            ? `${stored.bpm ?? "—"} BPM, ${stored.beatTimes.length} beats, ${stored.sections.length} sections.`
            : "None stored. Run it from the project song card, or paste timings."}
      </label>

      {planResult === null && (
        <p className="text-sm text-foreground/70" data-testid="format-remake-waiting">
          Add a reference and a one-line idea or a track title.
        </p>
      )}
      {planResult && !planResult.ok && (
        <p className="text-sm text-destructive" data-testid="format-remake-error">
          {planResult.error}
        </p>
      )}

      {plan && (
        <div className="flex flex-col gap-4" data-testid="format-remake-map">
          <section className="rounded-xl border border-border p-4 text-sm">
            <h2 className="font-medium">Format map</h2>
            <p className="mt-1 text-foreground/70" data-testid="format-remake-path">
              {plan.map.analysis.path.replaceAll("_", " ")} · {plan.map.durationSeconds}s · ${plan.map.analysis.costUsd}
            </p>
            <ul className="mt-2 list-disc pl-5 text-foreground/80">
              {plan.map.analysis.calls.map((call) => (
                <li key={call}>{call}</li>
              ))}
            </ul>
          </section>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-foreground/60">
                <tr>
                  <th className="px-3 py-2 font-medium">Beat</th>
                  <th className="px-3 py-2 font-medium">Time</th>
                  <th className="px-3 py-2 font-medium">Footage</th>
                  <th className="px-3 py-2 font-medium">Scenario</th>
                  <th className="px-3 py-2 font-medium">Est. CU</th>
                </tr>
              </thead>
              <tbody>
                {plan.map.beats.map((beat) => {
                  const line = plan.estimate.lines.find((item) => item.beatId === beat.id);
                  return (
                    <tr key={beat.id} className="border-t border-border align-top" data-testid={`format-remake-beat-${beat.role}`}>
                      <td className="px-3 py-3">
                        <div className="font-medium">{beat.label}</div>
                        <div className="mt-1 max-w-sm text-foreground/80">{beat.line}</div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {beat.startSeconds}–{beat.endSeconds}s
                      </td>
                      <td className="px-3 py-3" data-testid={`format-remake-source-${beat.role}`}>
                        {beat.source === "own_performance" ? "His own performance" : "Cutaway, no likeness"}
                      </td>
                      <td className="px-3 py-3">
                        {(["image", "clip", "sound"] as const).map((key) => (
                          <label key={key} className="mr-3 inline-flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={scenario[beat.role][key]}
                              onChange={(event) => setFlag(beat.role, key, event.target.checked)}
                              data-testid={`format-remake-${key}-${beat.role}`}
                            />
                            {key}
                          </label>
                        ))}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap" data-testid={`format-remake-cu-${beat.role}`}>
                        {line?.totalCu ?? 0}
                        {line && line.totalCu > 0 && (
                          <div className="text-xs text-foreground/60">
                            {line.imageCu ? `${line.imageCu} image ` : ""}
                            {line.clipCu ? `${line.clipCu} clip ` : ""}
                            {line.soundCu ? `${line.soundCu} sound` : ""}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <section className="rounded-xl border border-border p-4 text-sm" data-testid="format-remake-estimate">
            <p data-testid="format-remake-total-cu">
              Estimated total <strong>{plan.estimate.totalCu} CU</strong> of {STARTER_MONTHLY_CU} on the Starter plan.
              {plan.estimate.remainingCu !== null && ` About ${plan.estimate.remainingCu} CU left after this estimate and the spent figure above.`}
              {plan.estimate.overAllowance && " This estimate is over the monthly allowance."}
            </p>
            <p className="mt-2 text-foreground/70">{plan.estimate.provenance.clip}</p>
            <p className="text-foreground/70">{plan.estimate.provenance.image}</p>
            <p className="text-foreground/70">{plan.estimate.provenance.sound}</p>
            {plan.estimate.totalCu === 0 ? (
              <p className="mt-3" data-testid="format-remake-no-spend">
                No Scenario spend. Every beat stays on his own footage.
              </p>
            ) : (
              <div className="mt-3 flex flex-col gap-2">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(event) => setConfirmed(event.target.checked)}
                    data-testid="format-remake-confirm-check"
                  />
                  I confirm this run&apos;s estimate of {plan.estimate.totalCu} CU. Nothing is sent until this is checked, and this build does not send it either.
                </label>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!confirmed}
                  onClick={() => confirmSpend(plan)}
                  data-testid="format-remake-confirm"
                >
                  Confirm {plan.estimate.totalCu} CU
                </Button>
              </div>
            )}
            {commitNote && (
              <p className="mt-2" data-testid="format-remake-commit">
                {commitNote}
              </p>
            )}
          </section>

          <section className="rounded-xl border border-border p-4 text-sm">
            <h2 className="font-medium">Shot list</h2>
            <p className="mt-1 text-foreground/70">
              Same avt.shot_list document avt_shot_list_apply accepts. make_active is false. Running that tool still
              archives the previous variation; this page does not run it.
            </p>
            <ul className="mt-2 divide-y divide-border">
              {plan.map.beats.map((beat) => (
                <li key={beat.id} className="py-2">
                  <span className="font-mono text-xs">{beat.id}</span> · {beat.line}
                </li>
              ))}
            </ul>
            <Button type="button" variant="outline" className="mt-3" onClick={() => void copyApply(plan)} data-testid="format-remake-copy">
              Copy avt_shot_list_apply payload
            </Button>
            {copyNote && <p className="mt-2">{copyNote}</p>}
            <pre className="mt-3 max-h-64 overflow-auto rounded-md bg-muted p-3 text-xs" data-testid="format-remake-apply">
              {JSON.stringify(plan.apply, null, 2)}
            </pre>
          </section>
        </div>
      )}
    </div>
  );
}

function beatTimesKey(times: number[]): string {
  return times.join(",");
}
