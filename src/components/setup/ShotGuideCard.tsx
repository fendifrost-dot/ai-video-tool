import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { MaskInPanel } from "@/components/setup/MaskInPanel";
import { ConfirmHost } from "@/components/storyboard/ConfirmHost";
import { mediaRefKey, useSignedRefs, type MediaRef } from "@/components/storyboard/signedUrls";
import type { ConfirmRequest } from "@/components/storyboard/useStoryboardController";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { bucketOfAsset } from "@/lib/queries/storyboard";
import {
  JOB_GONE,
  anyShotGuideActive,
  checkGuideText,
  hasTakeCard,
  shotGuideBadge,
  shotGuideRender,
  shotGuideState,
  shotLabel,
  takeCardAssetIds,
  takeCardRefusal,
  type ShotGuideJob,
  type ShotGuideRender,
  type ShotGuideRow,
} from "@/lib/storyboard/shotGuideJob";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const POLL_MS = 4000;

const shotGuideKeys = {
  forProject: (projectId: string) => ["shot_guides", "project", projectId] as const,
  render: (guideId: string, jobId: string | null, revision: number | null, changed: string | null) => ["shot_guides", "render", guideId, jobId, revision, changed] as const,
};

/** The words that are always on the card: what a guide is, and what it is not. */
export const GUIDE_WORDS = "A guide is the layout for a shot: where things are, where people are, how the camera moves. It is not the final picture. The picture is generated from it later, by a paid step that is not on this card.";
/** The words wherever a guide has the performer's take on a card. What a card is, not a rule about a move. */
export const TAKE_CARD_WORDS = "His take on its card is one flat view. It reads only while the camera stays near its front.";

type SetRow = { id: string; name?: string | null; plan_revision?: number | null };
type ShotRow = { id: string; timestamp_start?: number | null; timestamp_end?: number | null };

type Loaded = {
  guides: ShotGuideRow[];
  /** The render job of each guide that has not ended, by job id. */
  jobs: Record<string, ShotGuideJob>;
  /** The project's built sets, by id: a guide names one, and the plan revision it was written for. */
  sets: Record<string, SetRow>;
  shots: Record<string, ShotRow>;
};

/**
 * The list is read without the spec and without the report. A report holds several numbers for every frame, and the
 * list is asked for again every few seconds during a render. The two things the list needs from the spec are read
 * off it by name; the report is read once for each render (GuideRender below).
 */
const LIST_COLUMNS = "id, name, status, shot_id, set_id, spec_revision, rendered_revision, last_job_id, error, created_at, updated_at, set_plan_revision:spec->set->plan_revision, people:spec->people";

async function loadGuides(projectId: string): Promise<Loaded> {
  const { data, error } = await supabase.from("shot_guides").select(LIST_COLUMNS).eq("project_id", projectId).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const guides = (data ?? []) as unknown as ShotGuideRow[];

  const jobs: Record<string, ShotGuideJob> = {};
  const jobIds = guides.filter((g) => (g.status === "queued" || g.status === "rendering") && g.last_job_id).map((g) => g.last_job_id as string);
  if (jobIds.length) {
    const { data: rows, error: jobError } = await supabase.from("edit_renders").select("id, status, progress, error").in("id", jobIds);
    if (jobError) throw new Error(jobError.message);
    // a guide that waits on a job whose row is not there would wait for ever: it is told its render is gone
    for (const id of jobIds) jobs[id] = { status: JOB_GONE };
    for (const row of rows ?? []) jobs[row.id] = row;
  }

  const { data: setRows, error: setError } = await supabase.from("built_sets").select("id, name, plan_revision").eq("project_id", projectId);
  if (setError) throw new Error(setError.message);
  const sets: Record<string, SetRow> = {};
  for (const row of (setRows ?? []) as unknown as SetRow[]) sets[row.id] = row;

  const shots: Record<string, ShotRow> = {};
  const shotIds = [...new Set(guides.map((g) => g.shot_id).filter((id): id is string => typeof id === "string"))];
  if (shotIds.length) {
    const { data: shotRows, error: shotError } = await supabase.from("shots").select("id, timestamp_start, timestamp_end").in("id", shotIds);
    if (shotError) throw new Error(shotError.message);
    for (const row of shotRows ?? []) shots[row.id] = row;
  }
  return { guides, jobs, sets, shots };
}

const waits = (g: ShotGuideRow) => g.status === "queued" || g.status === "rendering";
/** The guide's render job as the list read it. A guide that waits and names no job has no render to wait for. */
const jobOf = (loaded: Loaded | undefined) => (g: ShotGuideRow) => (g.last_job_id ? (loaded?.jobs[g.last_job_id] ?? null) : waits(g) ? { status: JOB_GONE } : null);
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Saved = { id: string; name: string; revision: number | null };

/** The guide editor: a name and the spec as JSON text, checked as it is typed. It stores; it does not render. */
function GuideEditor({ projectId, guideId, startName, startText, sets, onSaved, onClose }: { projectId: string; guideId: string | null; startName: string; startText: string; sets: SetRow[]; onSaved: (saved: Saved) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(startName);
  const [text, setText] = useState(startText);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const checked = useMemo(() => checkGuideText(text), [text]);
  const untouched = !text.trim();

  /** What the database and the Studio would refuse later, said now. Null when the guide may be saved. */
  const refusal = async (spec: Record<string, unknown>): Promise<string | null> => {
    const named = spec.set as { id: string; plan_revision: number };
    const set = await supabase.from("built_sets").select("id, name, plan_revision").eq("id", named.id).eq("project_id", projectId).maybeSingle();
    if (set.error) return set.error.message;
    if (!set.data) return "The guide was not saved. Its built set (set.id) was not found in this project.";
    if (set.data.plan_revision !== named.plan_revision) {
      return `The guide was not saved. It says plan_revision ${named.plan_revision} and the set's plan is at revision ${set.data.plan_revision}. Check the move against the plan as it is now, then save the guide with that revision.`;
    }
    const shot = await supabase
      .from("shots")
      .select("id")
      .eq("id", spec.shot_id as string)
      .eq("project_id", projectId)
      .maybeSingle();
    if (shot.error) return shot.error.message;
    if (!shot.data) return "The guide was not saved. Its shot (shot_id) was not found in this project.";
    const ids = takeCardAssetIds(spec);
    if (!ids.length) return null;
    const assets = await supabase.from("project_assets").select("id, asset_type").eq("project_id", projectId).in("id", ids);
    if (assets.error) return assets.error.message;
    return takeCardRefusal(spec, assets.data ?? []);
  };

  const save = async () => {
    if (!checked.ok || !name.trim()) return;
    setSaving(true);
    setRefused(null);
    try {
      const why = await refusal(checked.spec);
      if (why) {
        setRefused(why);
        return;
      }
      const { data, error } = await supabase.rpc("save_shot_guide" as never, { p_project_id: projectId, p_guide_id: guideId, p_name: name.trim(), p_spec: checked.spec } as never);
      if (error) {
        setRefused(error.message);
        return;
      }
      const savedId = typeof data === "string" ? data : guideId;
      if (!savedId) {
        setRefused("The guide was saved but no guide id came back. Read the list again.");
        return;
      }
      // the door returns the guide's id; its revision is read off the row it wrote
      const read = await supabase.from("shot_guides").select("id, spec_revision").eq("id", savedId).maybeSingle();
      toast.success("Guide saved");
      await onSaved({ id: savedId, name: name.trim(), revision: read.data?.spec_revision ?? null });
    } catch (e) {
      setRefused(message(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2" data-testid="setup-shot-guide-editor">
      <label className="block text-[10px] text-foreground/50">
        Name
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="mt-0.5 h-8 w-56 text-xs" data-testid="setup-shot-guide-name" />
      </label>
      <label className="block text-[10px] text-foreground/50">
        Guide (JSON, guide format version 1, the set's metres, Z up)
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          rows={12}
          className="mt-0.5 font-mono text-[11px] leading-snug md:text-[11px]"
          placeholder='{ "version": 1, "set": { "id": "…", "plan_revision": 1 }, "shot_id": "…", "frames": 96, "camera": { "keys": [] }, "people": [] }'
          data-testid="setup-shot-guide-spec"
        />
      </label>
      {sets.length > 0 && (
        <p className="text-[10px] text-foreground/45" data-testid="setup-shot-guide-sets">
          Built sets in this project: {sets.map((s) => `${s.name?.trim() || "Built set"} (id ${s.id}, plan revision ${s.plan_revision ?? 1})`).join("; ")}.
        </p>
      )}
      <div className={cn("space-y-1 text-[11px]", checked.ok ? "text-emerald-300/90" : untouched ? "text-foreground/45" : "text-amber-200/90")} data-testid="setup-shot-guide-spec-ok" data-ok={checked.ok ? "true" : "false"}>
        {checked.ok ? (
          <p>{checked.summary}</p>
        ) : (
          <>
            {!untouched && <p>The spec does not pass yet.</p>}
            <ul className="list-disc space-y-0.5 pl-4" data-testid="setup-shot-guide-spec-errors">
              {checked.errors.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </>
        )}
      </div>
      {checked.ok && checked.takeCard && (
        <p className="text-[11px] text-foreground/60" data-testid="setup-shot-guide-take-card-words">
          {TAKE_CARD_WORDS}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" className="h-8 text-[11px]" disabled={saving || !checked.ok || !name.trim()} onClick={() => void save()} data-testid="setup-shot-guide-save">
          {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} {guideId ? "Save guide" : "Save as a new guide"}
        </Button>
        <button type="button" className="text-[11px] text-foreground/50 underline hover:text-foreground/80" onClick={onClose} data-testid="setup-shot-guide-editor-close">
          Close
        </button>
        {!name.trim() && <span className="text-[11px] text-foreground/45">Give it a name.</span>}
      </div>
      {refused && (
        <p className="text-[11px] text-amber-200/90" data-testid="setup-shot-guide-error">
          {refused}
        </p>
      )}
    </div>
  );
}

type RenderLoaded = { render: ShotGuideRender | null; clip: (MediaRef & { song: boolean }) | null };

/** One render's report and the clip to play: the copy with the song under it when the render filed one, else the silent clip. */
async function loadRender(projectId: string, guideId: string): Promise<RenderLoaded> {
  const { data, error } = await supabase.from("shot_guides").select("rendered_revision, clip_path, report").eq("id", guideId).maybeSingle();
  if (error) throw new Error(error.message);
  const render = shotGuideRender(data);
  if (!render) return { render: null, clip: null };
  if (render.songCopyAssetId) {
    const copy = await supabase.from("project_assets").select("id, asset_type, file_url, metadata_json").eq("project_id", projectId).eq("id", render.songCopyAssetId).maybeSingle();
    // a copy that cannot be read is not a reason to show nothing: the silent clip is the same pictures
    if (!copy.error && copy.data?.file_url) return { render, clip: { bucket: bucketOfAsset(copy.data), path: copy.data.file_url, song: true } };
  }
  return { render, clip: render.clip ? { ...render.clip, song: false } : null };
}

/**
 * What a render left: the clip, and what its report warns about. Read once for each state of the guide's row: the
 * row's own time of change is in the key, because a second render of the same spec revision ends with the same
 * revision and the job it was queued with. While the new one is read, the one before it stays on screen.
 */
function GuideRender({ projectId, guide, stale }: { projectId: string; guide: ShotGuideRow; stale: boolean }) {
  const revision = guide.rendered_revision ?? null;
  const query = useQuery<RenderLoaded>({
    queryKey: shotGuideKeys.render(guide.id, guide.last_job_id ?? null, revision, guide.updated_at ?? null),
    queryFn: () => loadRender(projectId, guide.id),
    staleTime: Infinity,
    placeholderData: (previous) => previous,
  });
  const clip = query.data?.clip ?? null;
  const refs = useMemo(() => (clip ? [{ bucket: clip.bucket, path: clip.path }] : []), [clip]);
  const urls = useSignedRefs(refs);
  const render = query.data?.render ?? null;

  if (query.error) {
    return (
      <p className="text-[11px] text-amber-200/90" data-testid="setup-shot-guide-render-error">
        The render could not be read: {message(query.error)}
      </p>
    );
  }
  if (!render) return null;
  const url = clip ? urls[mediaRefKey(clip)] : undefined;
  return (
    <div className="space-y-2" data-testid="setup-shot-guide-render">
      <p className="text-[10px] text-foreground/40">
        Render of spec revision {render.revision}
        {render.frames !== null ? `, ${render.frames} frames` : ""}
        {render.width !== null && render.height !== null ? ` at ${render.width} by ${render.height}` : ""}.{stale ? " The guide has been saved since: render it again to see it as it is now." : ""}
      </p>
      {clip && (
        <figure className="max-w-[220px] space-y-1">
          {url ? (
            <video src={url} controls muted={!clip.song} playsInline preload="metadata" className="w-full rounded-lg border border-border/60 bg-black" data-testid="setup-shot-guide-clip" data-sound={clip.song ? "song" : "silent"} />
          ) : (
            <div className="aspect-[9/16] w-full rounded-lg border border-border/60 bg-black/40" />
          )}
          <figcaption className="text-[10px] text-foreground/45">{clip.song ? "Guide clip with the song under it, for review. Not the final picture." : "Guide clip, silent. Not the final picture."}</figcaption>
        </figure>
      )}
      <div className={cn("space-y-1 text-[11px]", render.warnings.length ? "text-amber-200/90" : "text-foreground/70")} data-testid="setup-shot-guide-warnings" data-count={render.warnings.length}>
        <p>{render.headline}</p>
        {render.warnings.length > 0 && (
          <ul className="list-disc space-y-0.5 pl-4">
            {render.warnings.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        )}
      </div>
      {render.notes.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-foreground/55" data-testid="setup-shot-guide-notes">
          {render.notes.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Shot guides. One shot's camera move and blocking, stored as a spec with the project and rendered from a built set
 * on the Studio. The director reads here what a render warns about and plays its clip. Nothing is generated, no
 * framing rule is applied to a move, and nothing on this card says a guide is approved: that is his call.
 */
export function ShotGuideCard({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  const query = useQuery<Loaded>({
    queryKey: shotGuideKeys.forProject(projectId),
    queryFn: () => loadGuides(projectId),
    // asks again every 4 s only while a render has not ended; stops by itself, and when the page is left
    refetchInterval: (q) => (q.state.data && anyShotGuideActive(q.state.data.guides, jobOf(q.state.data)) ? POLL_MS : false),
  });
  const loaded = query.data;
  const guides = useMemo(() => loaded?.guides ?? [], [loaded?.guides]);
  const sets = useMemo(() => Object.values(loaded?.sets ?? {}), [loaded?.sets]);

  /** Read the list again now. A read already on its way started before the change, so it is dropped first. */
  const reload = async () => {
    await qc.cancelQueries({ queryKey: shotGuideKeys.forProject(projectId) });
    await qc.invalidateQueries({ queryKey: shotGuideKeys.forProject(projectId) });
  };

  const queue = async (id: string) => {
    setSending(id);
    setRefused(null);
    try {
      const { error } = await supabase.rpc("queue_shot_guide", { p_guide_id: id });
      if (error) {
        setRefused({ id, why: error.message });
        return;
      }
      toast.success("Sent to the Studio");
      await reload();
    } catch (e) {
      setRefused({ id, why: message(e) });
    } finally {
      setSending(null);
    }
  };

  const openEditor = async (id: string) => {
    setOpening(id);
    setRefused(null);
    try {
      const { data, error } = await supabase.from("shot_guides").select("spec").eq("id", id).maybeSingle();
      if (error) throw new Error(error.message);
      const spec = data?.spec;
      setSaved(null);
      setEditing({ id, text: spec && typeof spec === "object" ? JSON.stringify(spec, null, 2) : "" });
    } catch (e) {
      setRefused({ id, why: `The guide could not be read: ${message(e)}` });
    } finally {
      setOpening(null);
    }
  };

  const remove = async (id: string) => {
    try {
      const { error } = await supabase.from("shot_guides").delete().eq("id", id);
      if (error) throw new Error(error.message);
      if (editing?.id === id) setEditing(null);
      if (saved?.id === id) setSaved(null);
      await reload();
    } catch (e) {
      setRefused({ id, why: `The guide was not deleted: ${message(e)}` });
    }
  };

  const askDelete = (g: ShotGuideRow) =>
    setConfirm({
      title: `Delete the guide "${g.name?.trim() || "Shot guide"}"?`,
      body: "Its spec and its render report are removed. Clips and stills a render already filed on the shot stay in the project. This cannot be taken back.",
      confirmLabel: "Delete guide",
      testId: "setup-shot-guide-delete-yes",
      onConfirm: () => remove(g.id),
    });

  return (
    <Card className="space-y-4 p-4 md:p-5" data-testid="setup-shot-guides">
      <div>
        <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Shot guides</h2>
        <p className="mt-1 text-xs text-foreground/55" data-testid="setup-shot-guide-words">
          {GUIDE_WORDS}
        </p>
        <p className="mt-1 text-xs text-foreground/45">
          A guide names one shot and one built set, and is rendered from that set's plan on your Studio. The camera goes where its keys say. A render lists what there is to know about the move, and changes nothing. Whether the move is right is your call.
        </p>
      </div>

      {query.isLoading && (
        <p className="flex items-center gap-1.5 text-xs text-foreground/45" data-testid="setup-shot-guide-loading">
          <Loader2 className="h-3 w-3 animate-spin" /> Reading the guides…
        </p>
      )}

      {query.error && (
        <p className="text-[11px] text-amber-200/90" data-testid="setup-shot-guide-load-error">
          The shot guides could not be read: {message(query.error)}
        </p>
      )}

      {guides.length === 0 && !query.isLoading && !query.error && (
        <p className="text-xs text-foreground/45" data-testid="setup-shot-guide-empty">
          No guide yet. Add one below.
        </p>
      )}

      {guides.length > 0 && (
        <ul className="space-y-2" data-testid="setup-shot-guide-list">
          {guides.map((g) => {
            const state = shotGuideState(g, jobOf(loaded)(g));
            const revision = g.spec_revision ?? 1;
            const rendered = g.rendered_revision ?? null;
            const set = g.set_id ? (loaded?.sets[g.set_id] ?? null) : null;
            const wanted = typeof g.set_plan_revision === "number" ? g.set_plan_revision : null;
            const planMoved = set !== null && wanted !== null && typeof set.plan_revision === "number" && set.plan_revision !== wanted;
            const tone = state.phase === "complete" ? "bg-emerald-500/15 text-emerald-300" : state.phase === "failed" ? "bg-red-500/15 text-red-300" : state.phase === "draft" ? "bg-foreground/10 text-foreground/60" : "bg-amber-500/15 text-amber-300";
            return (
              <li key={g.id} className="space-y-2 rounded-lg border border-border p-3" data-testid="setup-shot-guide-row" data-guide-id={g.id} data-state={state.phase}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground/90">{g.name?.trim() || "Shot guide"}</span>
                  <span className="text-[10px] text-foreground/45">
                    spec revision {revision}
                    {rendered !== null ? `, rendered at revision ${rendered}` : ", never rendered"}
                  </span>
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", tone)} data-testid="setup-shot-guide-badge">
                    {shotGuideBadge(state.phase)}
                  </span>
                  <button type="button" className="text-[10px] text-foreground/40 underline hover:text-foreground/70" onClick={() => askDelete(g)} data-testid="setup-shot-guide-delete">
                    Delete
                  </button>
                </div>
                <p className="text-[10px] text-foreground/45" data-testid="setup-shot-guide-about">
                  {shotLabel(g.shot_id, g.shot_id ? loaded?.shots[g.shot_id] : null)}. Built set {set?.name?.trim() || (g.set_id ?? "").slice(0, 8) || "unknown"}
                  {wanted !== null ? `, plan revision ${wanted}` : ""}.
                  {g.updated_at && (
                    <>
                      {" "}
                      Changed <time dateTime={g.updated_at}>{new Date(g.updated_at).toLocaleString()}</time>.
                    </>
                  )}
                </p>
                <p className={cn("flex items-start gap-1.5 text-[11px]", state.phase === "failed" ? "text-amber-200/90" : "text-foreground/55")} data-testid="setup-shot-guide-state" data-phase={state.phase}>
                  {state.active && <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin" />}
                  <span>{state.line}</span>
                </p>
                {planMoved && (
                  <p className="text-[11px] text-amber-200/90" data-testid="setup-shot-guide-plan-moved">
                    This guide was written for plan revision {wanted} and the set's plan is now at revision {set?.plan_revision}. Check the move against the plan as it is now and save the guide with that revision. It cannot be rendered until then.
                  </p>
                )}
                {hasTakeCard(g.people) && (
                  <p className="text-[11px] text-foreground/60" data-testid="setup-shot-guide-take-card-words">
                    {TAKE_CARD_WORDS}
                  </p>
                )}

                {rendered !== null && <GuideRender projectId={projectId} guide={g} stale={rendered !== revision} />}

                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" className="h-8 text-[11px]" disabled={state.active || sending === g.id} onClick={() => void queue(g.id)} title="$0. Rendered on your Studio. Nothing is generated." aria-describedby={`shot-guide-queue-help-${g.id}`} data-testid="setup-shot-guide-queue">
                    {sending === g.id && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} {rendered !== null && rendered === revision ? "Render guide again" : "Render guide"}
                  </Button>
                  {editing?.id !== g.id && (
                    <Button size="sm" variant="outline" className="h-8 text-[11px]" disabled={state.active || opening === g.id} onClick={() => void openEditor(g.id)} data-testid="setup-shot-guide-edit">
                      {opening === g.id && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Edit
                    </Button>
                  )}
                  <span className="text-[11px] text-foreground/45" id={`shot-guide-queue-help-${g.id}`} data-testid="setup-shot-guide-queue-help">
                    {state.active ? "The guide can be changed once this render has ended." : "$0. Rendered on your Studio. Nothing is generated."}
                  </span>
                </div>
                {refused?.id === g.id && (
                  <p className="text-[11px] text-amber-200/90" data-testid="setup-shot-guide-row-error">
                    {refused.why}
                  </p>
                )}
                {/* his take on this guide's card, laid over a plate: its own job, its own list, closed until asked for */}
                {hasTakeCard(g.people) && <MaskInPanel projectId={projectId} guideId={g.id} people={g.people} specRevision={revision} />}
                {editing?.id === g.id && (
                  <GuideEditor
                    key={`${g.id}-${revision}`}
                    projectId={projectId}
                    guideId={g.id}
                    startName={g.name?.trim() || ""}
                    startText={editing.text}
                    sets={sets}
                    onSaved={async (done) => {
                      setEditing(null);
                      setSaved(done);
                      await reload();
                    }}
                    onClose={() => setEditing(null)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {saved && (
        <p className="text-[11px] text-emerald-300/90" data-testid="setup-shot-guide-saved" data-guide-id={saved.id}>
          Saved "{saved.name}"{saved.revision !== null ? " at " : ""}
          {saved.revision !== null && <span data-testid="setup-shot-guide-revision">spec revision {saved.revision}</span>}. Nothing is rendered yet.
        </p>
      )}

      {adding ? (
        <GuideEditor
          projectId={projectId}
          guideId={null}
          startName=""
          startText=""
          sets={sets}
          onSaved={async (done) => {
            setAdding(false);
            setSaved(done);
            await reload();
          }}
          onClose={() => setAdding(false)}
        />
      ) : (
        <Button
          size="sm"
          variant="outline"
          className="h-8 text-[11px]"
          onClick={() => {
            setSaved(null);
            setAdding(true);
          }}
          data-testid="setup-shot-guide-add"
        >
          New guide
        </Button>
      )}

      <ConfirmHost request={confirm} onClose={() => setConfirm(null)} />
    </Card>
  );
}
