import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { mediaRefKey, useSignedRefs, type MediaRef } from "@/components/storyboard/signedUrls";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { anyBuiltSetActive, builtSetBadge, builtSetBuild, builtSetState, type BuiltSetJob, type BuiltSetRow } from "@/lib/storyboard/builtSetJob";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { LIMITS, validatePlan } from "../../../supabase/functions/_shared/setPlan.ts";

const POLL_MS = 4000;
/** How many of the validator's sentences the editor shows at once. The rest are counted. */
const ERRORS_SHOWN = 12;

const builtSetKeys = {
  forProject: (projectId: string) => ["built_sets", "project", projectId] as const,
};

type Loaded = {
  sets: BuiltSetRow[];
  /** The build job of each set that has not ended, by job id. */
  jobs: Record<string, BuiltSetJob>;
};

/** `built_sets` is newer than the generated types: its rows are read through an untyped name, like `subjects_3d`. */
const SETS = "built_sets" as never;
/** The list is read without the plan: a plan is large, and the list is asked for again every few seconds during a build. */
const LIST_COLUMNS = "id, name, status, plan_revision, built_revision, last_job_id, blend_path, report, error, created_at, updated_at";

async function loadSets(projectId: string): Promise<Loaded> {
  const { data, error } = await supabase.from(SETS).select(LIST_COLUMNS).eq("project_id", projectId).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const sets = (data ?? []) as unknown as BuiltSetRow[];
  const jobs: Record<string, BuiltSetJob> = {};
  const jobIds = sets.filter((s) => (s.status === "queued" || s.status === "building") && s.last_job_id).map((s) => s.last_job_id as string);
  if (jobIds.length) {
    const { data: rows, error: jobError } = await supabase.from("edit_renders").select("id, status, progress, error").in("id", jobIds);
    if (jobError) throw new Error(jobError.message);
    for (const row of rows ?? []) jobs[row.id] = row;
  }
  return { sets, jobs };
}

const jobOf = (loaded: Loaded | undefined) => (s: BuiltSetRow) => (s.last_job_id ? (loaded?.jobs[s.last_job_id] ?? null) : null);

type Checked = { ok: true; plan: Record<string, unknown>; summary: string } | { ok: false; errors: string[]; more: number };

/** The plan text as the editor reads it: JSON first, then the same check the server and the Studio run. */
export function checkPlanText(text: string): Checked {
  if (!text.trim()) return { ok: false, errors: ["Paste the plan here: JSON, format version 1."], more: 0 };
  if (text.length > LIMITS.planChars) return { ok: false, errors: [`The plan is ${text.length} characters; it may be ${LIMITS.planChars}.`], more: 0 };
  let plan: unknown;
  try {
    plan = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`This is not JSON yet: ${e instanceof Error ? e.message : String(e)}.`], more: 0 };
  }
  const checked = validatePlan(plan);
  if (!checked.ok) return { ok: false, errors: checked.errors.slice(0, ERRORS_SHOWN), more: Math.max(0, checked.errors.length - ERRORS_SHOWN) };
  const c = checked.counts;
  const summary = `The plan reads: ${c.instances} objects once every repeat is placed, ${c.materials} materials, ${c.views} ${c.views === 1 ? "view" : "views"}, ${c.orbits} ${c.orbits === 1 ? "orbit" : "orbits"} (${c.orbitFrames} frames).`;
  return { ok: true, plan: plan as Record<string, unknown>, summary };
}

/** The plan editor: a name and the plan as JSON text, checked as it is typed. It stores; it does not build. */
function PlanEditor({ projectId, setId, startName, startText, onSaved, onClose }: { projectId: string; setId: string | null; startName: string; startText: string; onSaved: () => Promise<void>; onClose: (() => void) | null }) {
  const [name, setName] = useState(startName);
  const [text, setText] = useState(startText);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const checked = useMemo(() => checkPlanText(text), [text]);
  const untouched = !text.trim();

  const save = async () => {
    if (!checked.ok || !name.trim()) return;
    setSaving(true);
    setRefused(null);
    try {
      const { error } = await supabase.rpc("save_built_set_plan" as never, { p_project_id: projectId, p_set_id: setId, p_name: name.trim(), p_plan: checked.plan } as never);
      if (error) {
        setRefused(error.message);
        return;
      }
      toast.success("Plan saved");
      if (!setId) setText("");
      await onSaved();
    } catch (e) {
      setRefused(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2" data-testid="setup-built-set-editor">
      <label className="block text-[10px] text-foreground/50">
        Name
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="mt-0.5 h-8 w-56 text-xs" data-testid="setup-built-set-name" />
      </label>
      <label className="block text-[10px] text-foreground/50">
        Plan (JSON, metres, Z up)
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          rows={12}
          className="mt-0.5 font-mono text-[11px] leading-snug md:text-[11px]"
          placeholder='{ "version": 1, "name": "…", "materials": {}, "objects": [], "sky": {}, "ground": {}, "views": [], "orbits": [] }'
          data-testid="setup-built-set-plan"
        />
      </label>
      {checked.ok ? (
        <p className="text-[11px] text-emerald-300/90" data-testid="setup-built-set-plan-ok">
          {checked.summary}
        </p>
      ) : (
        <ul className={cn("list-disc space-y-0.5 pl-4 text-[11px]", untouched ? "text-foreground/45" : "text-amber-200/90")} data-testid="setup-built-set-plan-errors">
          {checked.errors.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
          {checked.more > 0 && <li>And {checked.more} more.</li>}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" className="h-8 text-[11px]" disabled={saving || !checked.ok || !name.trim()} onClick={() => void save()} data-testid="setup-built-set-save">
          {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} {setId ? "Save plan" : "Save as a new set"}
        </Button>
        {onClose && (
          <button type="button" className="text-[11px] text-foreground/50 underline hover:text-foreground/80" onClick={onClose} data-testid="setup-built-set-editor-close">
            Close
          </button>
        )}
        {!name.trim() && <span className="text-[11px] text-foreground/45">Give it a name.</span>}
      </div>
      {refused && (
        <p className="text-[11px] text-amber-200/90" data-testid="setup-built-set-error">
          {refused}
        </p>
      )}
    </div>
  );
}

/**
 * Built set. A film set modelled as real geometry from a plan stored with the project, built on the Studio. The
 * director reads here whether every rendered frame saw an object or the sky, and looks at the check pictures.
 * Nothing is generated, and nothing on this card says a set is approved: that is his call.
 */
export function BuiltSetCard({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const query = useQuery<Loaded>({
    queryKey: builtSetKeys.forProject(projectId),
    queryFn: () => loadSets(projectId),
    // asks again every 4 s only while a build has not ended; stops by itself, and when the page is left
    refetchInterval: (q) => (q.state.data && anyBuiltSetActive(q.state.data.sets, jobOf(q.state.data)) ? POLL_MS : false),
  });
  const loaded = query.data;
  const sets = useMemo(() => loaded?.sets ?? [], [loaded?.sets]);
  const builds = useMemo(() => new Map(sets.map((s) => [s.id, builtSetBuild(s)])), [sets]);

  const refs = useMemo(() => {
    const out: MediaRef[] = [];
    for (const build of builds.values()) for (const p of [...(build?.views ?? []), ...(build?.orbits ?? [])]) out.push({ bucket: p.bucket, path: p.path });
    return out;
  }, [builds]);
  const urls = useSignedRefs(refs);

  /** Read the list again now. A read already on its way started before the change, so it is dropped first. */
  const reload = async () => {
    await qc.cancelQueries({ queryKey: builtSetKeys.forProject(projectId) });
    await qc.invalidateQueries({ queryKey: builtSetKeys.forProject(projectId) });
  };

  const build = async (id: string) => {
    setSending(id);
    setRefused(null);
    try {
      // the small size: half the frame and fewer samples, which is what a check needs
      const { error } = await supabase.rpc("queue_set_build" as never, { p_set_id: id, p_preview: true } as never);
      if (error) {
        setRefused({ id, why: error.message });
        return;
      }
      toast.success("Sent to the Studio");
      await reload();
    } catch (e) {
      setRefused({ id, why: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending(null);
    }
  };

  const openEditor = async (id: string) => {
    setOpening(id);
    setRefused(null);
    try {
      const { data, error } = await supabase.from(SETS).select("plan").eq("id", id).maybeSingle();
      if (error) throw new Error(error.message);
      const plan = (data as { plan?: unknown } | null)?.plan;
      setEditing({ id, text: plan && typeof plan === "object" ? JSON.stringify(plan, null, 2) : "" });
    } catch (e) {
      setRefused({ id, why: `The plan could not be read: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setOpening(null);
    }
  };

  const remove = async (id: string) => {
    setDeleting(id);
    try {
      const { error } = await supabase.from(SETS).delete().eq("id", id);
      if (error) throw new Error(error.message);
      setAsking(null);
      if (editing?.id === id) setEditing(null);
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleting(null);
    }
  };

  return (
    <Card className="space-y-4 p-4 md:p-5" data-testid="setup-built-set">
      <div>
        <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Built set</h2>
        <p className="mt-1 text-xs text-foreground/55">
          A set modelled as real geometry from a plan stored with this project: every wall, post and mountain is an object, so a camera can stand anywhere the plan has built. $0, on your Studio, nothing generated. Not yet: no shot or crane move is rendered from a built set, and the performer is not in it. A build renders a check still from
          each named view and a check clip of each orbit, and counts on every frame the pixels where the camera saw no object and no sky. "No void seen" says only that: the far ground closes most views, so it does not say the set is finished. Whether the set looks right is your call. Build makes the half-size preview.
        </p>
      </div>

      {query.error && (
        <p className="text-[11px] text-amber-200/90" data-testid="setup-built-set-load-error">
          The built sets could not be read: {query.error instanceof Error ? query.error.message : String(query.error)}
        </p>
      )}

      {sets.length === 0 && !query.isLoading && !query.error && (
        <p className="text-xs text-foreground/45" data-testid="setup-built-set-empty">
          No set yet. Add a plan below.
        </p>
      )}

      {sets.length > 0 && (
        <ul className="space-y-2" data-testid="setup-built-set-list">
          {sets.map((s) => {
            const state = builtSetState(s, jobOf(loaded)(s));
            const result = builds.get(s.id) ?? null;
            const revision = s.plan_revision ?? 1;
            const older = result !== null && result.revision !== revision;
            const tone = state.phase === "complete" ? "bg-emerald-500/15 text-emerald-300" : state.phase === "failed" ? "bg-red-500/15 text-red-300" : state.phase === "draft" ? "bg-foreground/10 text-foreground/60" : "bg-amber-500/15 text-amber-300";
            return (
              <li key={s.id} className="space-y-2 rounded-lg border border-border p-3" data-testid="setup-built-set-row" data-set-id={s.id} data-state={state.phase}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground/90">{s.name?.trim() || "Built set"}</span>
                  <span className="text-[10px] text-foreground/45" data-testid="setup-built-set-revision">
                    plan revision {revision}
                  </span>
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", tone)} data-testid="setup-built-set-state">
                    {builtSetBadge(state.phase)}
                  </span>
                  {asking === s.id ? (
                    <span className="flex items-center gap-2 text-[11px] text-foreground/70" data-testid="setup-built-set-delete-confirm">
                      Delete?
                      <button type="button" className="underline hover:text-foreground" disabled={deleting === s.id} onClick={() => void remove(s.id)} data-testid="setup-built-set-delete-yes">
                        Yes
                      </button>
                      <button type="button" className="underline hover:text-foreground" disabled={deleting === s.id} onClick={() => setAsking(null)} data-testid="setup-built-set-delete-no">
                        No
                      </button>
                    </span>
                  ) : (
                    <button type="button" className="text-[10px] text-foreground/40 underline hover:text-foreground/70" onClick={() => setAsking(s.id)} data-testid="setup-built-set-delete">
                      Delete
                    </button>
                  )}
                </div>
                <p className={cn("flex items-start gap-1.5 text-[11px]", state.phase === "failed" ? "text-amber-200/90" : "text-foreground/55")} data-testid="setup-built-set-line">
                  {state.active && <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin" />}
                  <span>{state.line}</span>
                </p>

                {result && (
                  <div className="space-y-2" data-testid="setup-built-set-result" data-complete={result.complete ? "true" : "false"}>
                    <p className="text-[10px] text-foreground/40">
                      Build of plan revision {result.revision}
                      {result.objects !== null ? `, ${result.objects} objects` : ""}
                      {result.preview === true ? ", check pictures at half size" : result.preview === false ? ", check pictures at full size" : ""}.{older ? " The plan has been saved since: build again to see it as it is now." : ""}
                    </p>
                    <ul className={cn("list-disc space-y-0.5 pl-4 text-[11px]", result.complete ? "text-foreground/70" : "text-amber-200/90")} data-testid="setup-built-set-report">
                      {result.lines.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                    {(result.views.length > 0 || result.orbits.length > 0) && (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {result.orbits.map((o) => {
                          const url = urls[mediaRefKey(o)];
                          return (
                            <figure key={`orbit-${o.name}`} className="space-y-1">
                              {url ? (
                                <video src={url} controls muted loop playsInline preload="metadata" className="w-full rounded-lg border border-border/60 bg-black" data-testid="setup-built-set-clip" data-orbit={o.name} />
                              ) : (
                                <div className="aspect-[9/16] w-full rounded-lg border border-border/60 bg-black/40" />
                              )}
                              <figcaption className="text-[10px] text-foreground/45">
                                Orbit {o.name}
                                {o.frames ? `, ${o.frames} frames` : ""}, silent
                              </figcaption>
                            </figure>
                          );
                        })}
                        {result.views.map((v) => {
                          const url = urls[mediaRefKey(v)];
                          return (
                            <figure key={`view-${v.name}`} className="space-y-1">
                              {url ? (
                                <a href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-border/60 bg-black" title="Open the check still at full size">
                                  <img src={url} alt={`Check still from view ${v.name}`} className="w-full" loading="lazy" data-testid="setup-built-set-still" data-view={v.name} />
                                </a>
                              ) : (
                                <div className="aspect-[9/16] w-full rounded-lg border border-border/60 bg-black/40" />
                              )}
                              <figcaption className="text-[10px] text-foreground/45">View {v.name}</figcaption>
                            </figure>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" className="h-8 text-[11px]" disabled={state.active || sending === s.id} onClick={() => void build(s.id)} data-testid="setup-built-set-build">
                    {sending === s.id && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} {result && !older ? "Build again" : "Build"}
                  </Button>
                  {editing?.id !== s.id && (
                    <Button size="sm" variant="outline" className="h-8 text-[11px]" disabled={state.active || opening === s.id} onClick={() => void openEditor(s.id)} data-testid="setup-built-set-edit">
                      {opening === s.id && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Edit plan
                    </Button>
                  )}
                  {state.active && <span className="text-[11px] text-foreground/45">The plan can be changed once this build has ended.</span>}
                </div>
                {refused?.id === s.id && (
                  <p className="text-[11px] text-amber-200/90" data-testid="setup-built-set-row-error">
                    {refused.why}
                  </p>
                )}
                {editing?.id === s.id && (
                  <PlanEditor
                    key={`${s.id}-${revision}`}
                    projectId={projectId}
                    setId={s.id}
                    startName={s.name?.trim() || ""}
                    startText={editing.text}
                    onSaved={async () => {
                      setEditing(null);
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

      {adding ? (
        <PlanEditor
          projectId={projectId}
          setId={null}
          startName=""
          startText=""
          onSaved={async () => {
            setAdding(false);
            await reload();
          }}
          onClose={() => setAdding(false)}
        />
      ) : (
        <Button size="sm" variant="outline" className="h-8 text-[11px]" onClick={() => setAdding(true)} data-testid="setup-built-set-add">
          Add a set
        </Button>
      )}
    </Card>
  );
}
