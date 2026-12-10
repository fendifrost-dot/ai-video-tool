import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { mediaRefKey, useSignedRefs, type MediaRef } from "@/components/storyboard/signedUrls";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { ProjectAsset } from "@/integrations/supabase/aliases";
import { bucketOfAsset } from "@/lib/queries/storyboard";
import { isUsableSync, type MediaAsset, type TakeSync } from "@/lib/storyboard/media";
import { anySubject3dActive, subject3dReportLines, subject3dState, takeLabel, type Subject3dJob, type Subject3dRow } from "@/lib/storyboard/subject3dJob";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

/** The most other views one build reads (the worker refuses more). */
const MAX_VIEWS = 6;
const POLL_MS = 4000;
const selectClass = "h-8 rounded-md border border-border bg-background/60 px-2 text-xs text-foreground";

const subject3dKeys = {
  forProject: (projectId: string) => ["subjects_3d", "project", projectId] as const,
};

type Loaded = {
  subjects: Subject3dRow[];
  /** The build job of each subject that has not ended, by job id. */
  jobs: Record<string, Subject3dJob>;
  /** Where each ready subject's report sheet is kept, by asset id. */
  sheets: Record<string, MediaRef>;
};

/** `subjects_3d` is newer than the generated types: its rows are read through an untyped name, like `queue_take_sync`. */
const SUBJECTS = "subjects_3d" as never;

async function loadSubjects(projectId: string): Promise<Loaded> {
  const { data, error } = await supabase.from(SUBJECTS).select("*").eq("project_id", projectId).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const subjects = (data ?? []) as unknown as Subject3dRow[];
  const jobs: Record<string, Subject3dJob> = {};
  const jobIds = subjects.filter((s) => s.status !== "ready" && s.status !== "failed" && s.build_render_id).map((s) => s.build_render_id as string);
  if (jobIds.length) {
    const { data: rows, error: jobError } = await supabase.from("edit_renders").select("id, status, progress, error").in("id", jobIds);
    if (jobError) throw new Error(jobError.message);
    for (const row of rows ?? []) jobs[row.id] = row;
  }
  const sheets: Record<string, MediaRef> = {};
  const sheetIds = subjects.filter((s) => s.status === "ready" && s.report_asset_id).map((s) => s.report_asset_id as string);
  if (sheetIds.length) {
    // a sheet that cannot be found is a subject shown without its picture, not a card that fails to load
    const { data: assets } = await supabase.from("project_assets").select("id, asset_type, file_url, metadata_json").in("id", sheetIds);
    for (const a of (assets ?? []) as Pick<ProjectAsset, "id" | "asset_type" | "file_url" | "metadata_json">[]) {
      if (a.file_url) sheets[a.id] = { bucket: bucketOfAsset(a), path: a.file_url };
    }
  }
  return { subjects, jobs, sheets };
}

const jobOf = (loaded: Loaded | undefined) => (s: Subject3dRow) => (s.build_render_id ? (loaded?.jobs[s.build_render_id] ?? null) : null);

/**
 * Front-view relief (named "3D subject" until 10 Dec 2026; the identifiers keep that name). Measured once per
 * performer per video from his own takes, on the Studio: his front take laid on his measured depth. It is not a full
 * 3D model. The director picks the takes, presses one button, and reads the result here; nothing is generated.
 */
export function Subject3dCard({ projectId, takes, syncs }: { projectId: string; takes: MediaAsset[]; syncs: TakeSync[] }) {
  const qc = useQueryClient();
  const [name, setName] = useState("Him");
  const [frontId, setFrontId] = useState("");
  const [viewIds, setViewIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const query = useQuery<Loaded>({
    queryKey: subject3dKeys.forProject(projectId),
    queryFn: () => loadSubjects(projectId),
    // asks again every 4 s only while a build has not ended; stops by itself, and when the page is left
    refetchInterval: (q) => (q.state.data && anySubject3dActive(q.state.data.subjects, jobOf(q.state.data)) ? POLL_MS : false),
  });
  const loaded = query.data;
  const subjects = loaded?.subjects ?? [];

  // a sync he rejected is not a place on the song: the build would refuse the take
  const linedUp = useMemo(() => new Set(syncs.filter((s) => s.status !== "rejected").map((s) => s.performanceAssetId)), [syncs]);
  // measured, and nobody has confirmed it yet: it can be used, and he is told
  const unconfirmed = useMemo(() => new Set(syncs.filter((s) => s.status !== "rejected" && !isUsableSync(s)).map((s) => s.performanceAssetId)), [syncs]);
  const names = useMemo(() => new Map(takes.map((t) => [t.id, t.name])), [takes]);
  const nameOf = (assetId: string) => names.get(assetId) ?? null;

  const sheetRefs = useMemo(() => Object.values(loaded?.sheets ?? {}), [loaded?.sheets]);
  const sheetUrls = useSignedRefs(sheetRefs);

  /** Read the list again now. A read already on its way started before the change, so it is dropped first. */
  const reload = async () => {
    await qc.cancelQueries({ queryKey: subject3dKeys.forProject(projectId) });
    await qc.invalidateQueries({ queryKey: subject3dKeys.forProject(projectId) });
  };

  const pickFront = (id: string) => {
    setFrontId(id);
    setViewIds((prev) => prev.filter((v) => v !== id));
  };
  const toggleView = (id: string, on: boolean) => setViewIds((prev) => (on ? (prev.includes(id) || prev.length >= MAX_VIEWS ? prev : [...prev, id]) : prev.filter((v) => v !== id)));

  const usableTakes = takes.filter((t) => linedUp.has(t.id));
  // a take that was since marked "not a take" is no longer one of the views, nor the front take
  const front = names.has(frontId) ? frontId : "";
  const views = viewIds.filter((id) => names.has(id) && id !== front);
  const missing = !name.trim() ? "Give it a name." : !front ? "Pick the front take." : views.length === 0 ? "Tick at least one other view." : null;

  const build = async () => {
    if (missing) return;
    setSending(true);
    setRefused(null);
    try {
      const { error } = await supabase.rpc("queue_subject_3d_build" as never, { p_project_id: projectId, p_name: name.trim(), p_front_asset_id: front, p_view_asset_ids: views } as never);
      if (error) {
        setRefused(error.message);
        return;
      }
      toast.success("Sent to the Studio");
      await reload();
    } catch (e) {
      setRefused(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };

  const remove = async (id: string) => {
    setDeleting(id);
    try {
      const { error } = await supabase.from(SUBJECTS).delete().eq("id", id);
      if (error) throw new Error(error.message);
      setAsking(null);
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleting(null);
    }
  };

  return (
    <Card className="space-y-4 p-4 md:p-5" data-testid="setup-subject-3d">
      <div>
        <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Front-view relief</h2>
        <p className="mt-1 text-xs text-foreground/55">
          Measures his depth from his own takes and lays his front take on it, so a camera move near the front view sees depth in him and not a flat card. His real pixels only. $0, on your Studio. It needs two or more takes of the same
          performance from different angles, each lined up to the song above.
        </p>
        <p className="mt-1 text-xs text-foreground/55" data-testid="setup-subject-3d-limit">
          His front take with depth. Not a full 3D model: there is nothing of his sides or back, so the camera cannot go around him. On Meditate B1 it held to about 12° of sideways travel and his robe smeared from about 17°.
        </p>
      </div>

      {takes.length === 0 ? (
        <p className="text-xs text-foreground/45" data-testid="setup-subject-3d-empty">
          Add your performance takes above first.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-[10px] text-foreground/50">
              Name
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="mt-0.5 h-8 w-36 text-xs" data-testid="setup-subject-3d-name" />
            </label>
            <label className="min-w-[14rem] flex-1 text-[10px] text-foreground/50">
              Front take (the take the shots use)
              <select className={cn(selectClass, "mt-0.5 block w-full")} value={front} onChange={(e) => pickFront(e.target.value)} data-testid="setup-subject-3d-front">
                <option value="">Pick the front take…</option>
                {takes.map((t) => (
                  <option key={t.id} value={t.id} disabled={!linedUp.has(t.id)}>
                    {t.name}
                    {!linedUp.has(t.id) ? " (line it up to the song first)" : unconfirmed.has(t.id) ? " (measured, not confirmed yet)" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <fieldset className="min-w-0 space-y-1" data-testid="setup-subject-3d-views">
            <legend className="text-[10px] text-foreground/50">Other views of the same performance (1 to {MAX_VIEWS})</legend>
            <ul className="divide-y divide-border/50">
              {takes
                .filter((t) => t.id !== front)
                .map((t) => {
                  const ready = linedUp.has(t.id);
                  const on = views.includes(t.id);
                  const full = !on && views.length >= MAX_VIEWS;
                  return (
                    <li key={t.id} className="py-1.5" data-testid="setup-subject-3d-view" data-asset-id={t.id} data-ready={ready ? "true" : "false"}>
                      <label className={cn("flex items-center gap-2 text-xs", ready ? "text-foreground/85" : "text-foreground/40")}>
                        <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={on} disabled={!ready || full} onChange={(e) => toggleView(t.id, e.target.checked)} />
                        <span className="min-w-0 flex-1 truncate">{t.name}</span>
                        {!ready && <span className="shrink-0 text-[10px] text-amber-300/90">line it up to the song first</span>}
                        {ready && unconfirmed.has(t.id) && <span className="shrink-0 text-[10px] text-foreground/45">measured, not confirmed yet</span>}
                      </label>
                    </li>
                  );
                })}
            </ul>
            {usableTakes.length < 2 && <p className="text-[11px] text-amber-200/90">Two takes lined up to the song are needed: the front take and one from another angle.</p>}
          </fieldset>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" className="h-8 text-[11px]" disabled={sending || !!missing} onClick={() => void build()} data-testid="setup-subject-3d-build">
              {sending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Build front-view relief
            </Button>
            {missing && <span className="text-[11px] text-foreground/45">{missing}</span>}
          </div>
          {refused && (
            <p className="text-[11px] text-amber-200/90" data-testid="setup-subject-3d-error">
              {refused}
            </p>
          )}
        </div>
      )}

      {query.error && (
        <p className="text-[11px] text-amber-200/90" data-testid="setup-subject-3d-load-error">
          The front-view reliefs could not be read: {query.error instanceof Error ? query.error.message : String(query.error)}
        </p>
      )}

      {subjects.length > 0 && (
        <ul className="space-y-2" data-testid="setup-subject-3d-list">
          {subjects.map((s) => {
            const state = subject3dState(s, jobOf(loaded)(s), nameOf);
            const sheetRef = s.report_asset_id ? loaded?.sheets[s.report_asset_id] : undefined;
            const sheetUrl = sheetRef ? sheetUrls[mediaRefKey(sheetRef)] : undefined;
            // the first line of the report is already said beside "Ready."
            const lines = state.phase === "ready" ? subject3dReportLines(s.report, nameOf).slice(1) : [];
            const from = [s.front_asset_id ? `${takeLabel(nameOf(s.front_asset_id))} (front)` : null, ...(s.view_asset_ids ?? []).map((id) => takeLabel(nameOf(id)))].filter(Boolean).join(", ");
            return (
              <li key={s.id} className="space-y-2 rounded-lg border border-border p-3" data-testid="setup-subject-3d-row" data-subject-id={s.id} data-state={state.phase}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground/90">{s.name?.trim() || "Front-view relief"}</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-medium",
                      state.phase === "ready" ? "bg-emerald-500/15 text-emerald-300" : state.phase === "failed" ? "bg-red-500/15 text-red-300" : "bg-amber-500/15 text-amber-300",
                    )}
                    data-testid="setup-subject-3d-state"
                  >
                    {state.phase === "ready" ? "ready" : state.phase === "failed" ? "failed" : state.phase === "building" ? "building" : "waiting"}
                  </span>
                  {asking === s.id ? (
                    <span className="flex items-center gap-2 text-[11px] text-foreground/70" data-testid="setup-subject-3d-delete-confirm">
                      Delete?
                      <button type="button" className="underline hover:text-foreground" disabled={deleting === s.id} onClick={() => void remove(s.id)} data-testid="setup-subject-3d-delete-yes">
                        Yes
                      </button>
                      <button type="button" className="underline hover:text-foreground" disabled={deleting === s.id} onClick={() => setAsking(null)} data-testid="setup-subject-3d-delete-no">
                        No
                      </button>
                    </span>
                  ) : (
                    <button type="button" className="text-[10px] text-foreground/40 underline hover:text-foreground/70" onClick={() => setAsking(s.id)} data-testid="setup-subject-3d-delete">
                      Delete
                    </button>
                  )}
                </div>
                <p className={cn("flex items-start gap-1.5 text-[11px]", state.phase === "failed" ? "text-amber-200/90" : "text-foreground/55")} data-testid="setup-subject-3d-line">
                  {state.active && <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin" />}
                  <span>{state.line}</span>
                </p>
                {from && <p className="text-[10px] text-foreground/40">Built from {from}.</p>}
                {state.phase === "ready" && sheetUrl && (
                  <a href={sheetUrl} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-border/60 bg-black" title="Open the report sheet at full size">
                    <img src={sheetUrl} alt={`Report sheet for ${s.name?.trim() || "this front-view relief"}`} className="w-full" loading="lazy" data-testid="setup-subject-3d-sheet" />
                  </a>
                )}
                {lines.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-foreground/70" data-testid="setup-subject-3d-report">
                    {lines.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
