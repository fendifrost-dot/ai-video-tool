import { useState } from "react";
import { Link, useBlocker } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Check, CircleAlert, Eye, Film, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppShell";
import { LookControls } from "@/components/shotMatch/LookControls";
import { Measurements, Viewer } from "@/components/shotMatch/Viewer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useVariations, variationsKeys, type VideoVariation } from "@/lib/queries/variations";
import { saveLooks } from "@/lib/queries/shotMatch";
import {
  assign,
  createGroup,
  documentSchema,
  enabled,
  recipeKey,
  type Group,
  type MatchDocument,
} from "@/lib/shotMatch/groups";
import { matchMediaUrl, useMatchSources, type MatchSource } from "@/lib/shotMatch/sources";
import { useMatchSession, reason, type Task } from "@/lib/shotMatch/session";
import { cn } from "@/lib/utils";

export default function ShotMatchPage({ projectId }: { projectId: string }) {
  const catalog = useMatchSources(projectId);
  const variations = useVariations(projectId);
  const variation = variations.data?.find((v) => v.id === catalog.variationId);
  const saved = documentSchema.nullable().safeParse(variation?.shot_match_json ?? null);
  const error = catalog.error ?? variations.error;
  return (
    <>
      <PageHeader
        title="Color & grain"
        context={variation?.name}
        subtitle="Match approved clips to a preset or a reference from your project."
        variant="compact"
      />
      <div className="mx-auto max-w-[1600px] px-4 py-5 lg:px-6">
        {catalog.isLoading || variations.isLoading ? (
          <Loader2 aria-label="Loading clips" className="animate-spin" />
        ) : error || !variation || !saved.success ? (
          <p role="alert" className="text-sm text-destructive">
            {error?.message ??
              (!variation
                ? "Open a video variation first."
                : "The saved look groups could not be read. They have been left intact.")}
          </p>
        ) : !catalog.targets.length ? (
          <div className="space-y-3 rounded-xl border border-dashed p-10 text-center">
            <Film className="mx-auto size-8 text-primary" />
            <h2 className="font-medium">No approved videos yet</h2>
            <p className="text-sm text-muted-foreground">
              Approve a video in Assets or choose a primary video on an approved shot to start
              matching.
            </p>
            <Button asChild>
              <Link to="/projects/$id/assets" params={{ id: projectId }}>
                Open Assets
              </Link>
            </Button>
          </div>
        ) : (
          <Workspace
            key={variation.id}
            projectId={projectId}
            variationId={variation.id}
            initial={saved.data}
            targets={catalog.targets}
            references={catalog.references}
          />
        )}
      </div>
    </>
  );
}

export function Workspace({
  projectId,
  variationId,
  initial,
  targets,
  references,
}: {
  projectId: string;
  variationId: string;
  initial: MatchDocument | null;
  targets: MatchSource[];
  references: MatchSource[];
}) {
  const qc = useQueryClient();
  const [groups, setGroups] = useState<Group[]>(() => initial?.groups ?? [createGroup(1)]);
  const [base, setBase] = useState(() => ({ revision: initial?.revision ?? null, groups }));
  const [active, setActive] = useState(groups[0].id);
  const [focus, setFocus] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [player, setPlayer] = useState<{ id: string; url: string } | null>(null);
  async function watch(id: string) {
    const source = references.find((r) => r.assetId === id);
    if (!source) {
      toast.error("Open the review queue to find this copy.");
      return;
    }
    try {
      const url = await matchMediaUrl(source);
      setPlayer({ id, url });
    } catch (error) {
      toast.error(reason(error));
    }
  }
  const session = useMatchSession(projectId, variationId, references);
  const { busy, notice, results, profiles, frames } = session;
  const group = groups.find((g) => g.id === active)!;
  const byId = new Map(targets.map((t) => [t.id, t]));
  const tasks = groups.flatMap((g) =>
    g.members.flatMap((id) => {
      const source = byId.get(id);
      return source ? [{ source, group: g }] : [];
    }),
  );
  const missing = groups.flatMap((g) => g.members.filter((id) => !byId.has(id)));
  const current = tasks.filter((t) => t.group.id === active);
  const membership = new Map(tasks.map((t) => [t.source.id, t.group]));
  const showing =
    targets.find((t) => t.id === focus) ??
    references.find((r) => r.id === focus) ??
    current[0]?.source ??
    targets[0];
  const visible = targets.filter((t) =>
    t.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  const dirty = JSON.stringify(base.groups) !== JSON.stringify(groups);
  const locked = saving || !!busy;
  useBlocker({
    shouldBlockFn: () =>
      !window.confirm(
        busy
          ? "Stop this batch and leave Color & grain?"
          : "Leave without saving your look groups?",
      ),
    enableBeforeUnload: dirty || locked,
    disabled: !dirty && !locked,
  });

  function switchTo(id: string) {
    setActive(id);
    setFocus(null);
    setSearch("");
  }
  function change(patch: Partial<Group>) {
    setGroups(groups.map((g) => (g.id === active ? { ...g, ...patch } : g)));
  }
  function add() {
    let n = groups.length + 1;
    while (groups.some((g) => g.name === "Look " + n)) n++;
    const next = createGroup(n);
    setGroups([...groups, next]);
    switchTo(next.id);
  }
  function remove() {
    if (
      groups.length === 1 ||
      !window.confirm("Remove this look and unassign its clips? Saved video copies stay in Assets.")
    )
      return;
    const next = groups.filter((g) => g.id !== active);
    setGroups(next);
    switchTo(next[0].id);
  }
  function move(sources: MatchSource[]) {
    const count = sources.filter(
      (s) => membership.has(s.id) && membership.get(s.id)?.id !== active,
    ).length;
    if (
      count &&
      !window.confirm("Move " + count + " clip(s) from other groups to “" + group.name + "”?")
    )
      return;
    setGroups(
      assign(
        groups,
        active,
        sources.map((s) => s.id),
      ),
    );
  }
  async function save() {
    if (groups.some((g) => !g.name.trim())) {
      toast.error("Name each look before saving.");
      return false;
    }
    if (new Set(groups.map((g) => g.name.trim().toLowerCase())).size !== groups.length) {
      toast.error("Give each look a different name.");
      return false;
    }
    setSaving(true);
    try {
      const doc = await saveLooks(projectId, variationId, base.revision, groups);
      setBase(doc);
      setGroups(doc.groups);
      qc.setQueryData<VideoVariation[]>(variationsKeys.forProject(projectId), (prev) =>
        prev?.map((v) => (v.id === variationId ? { ...v, shot_match_json: doc } : v)),
      );
      toast.success("Look groups saved");
      return true;
    } catch (error) {
      toast.error(reason(error));
      return false;
    } finally {
      setSaving(false);
    }
  }
  function preview(source: MatchSource) {
    setFocus(source.id);
    void session.run([{ group, source }], "preview");
  }
  async function render(list: Task[]) {
    const off = list.find((t) => !enabled(t.group, "color") && !enabled(t.group, "grain"));
    if (off) {
      toast.error("Turn on color or grain for “" + off.group.name + "”.");
      return;
    }
    const repeated = list.some(({ source, group: g }) => {
      const last = results.get("render:" + source.id);
      return last?.output && last.key === recipeKey(g);
    });
    if (
      repeated &&
      !window.confirm(
        "Some clips already have a matching copy from this session. Make another copy of each selected clip?",
      )
    )
      return;
    if (dirty && !(await save())) return;
    await session.run(list, "render", showing.assetId);
  }

  const retry = tasks.filter((t) => results.get("render:" + t.source.id)?.error);
  const retryMeasurements = tasks.filter((t) => results.get("measure:" + t.source.id)?.error);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-1 text-sm font-medium">Look groups</h2>
          {groups.map((g) => (
            <button
              key={g.id}
              disabled={locked}
              aria-pressed={g.id === active}
              onClick={() => switchTo(g.id)}
              className={cn(
                "flex h-8 max-w-52 items-center gap-2 rounded-full border px-3 text-xs",
                g.id === active
                  ? "border-primary/60 bg-primary/10 text-primary"
                  : "bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="truncate">{g.name || "Untitled"}</span>
              <span className="font-mono">{g.members.filter((id) => byId.has(id)).length}</span>
            </button>
          ))}
          <Button size="sm" variant="ghost" onClick={add} disabled={locked}>
            <Plus />
            New group
          </Button>
        </div>
        <Button size="sm" variant="outline" onClick={save} disabled={locked || !dirty}>
          {saving ? <Loader2 className="animate-spin" /> : dirty ? <Save /> : <Check />}
          {saving ? "Saving…" : dirty ? "Save groups" : base.revision ? "Saved" : "Save groups"}
        </Button>
      </div>
      {missing.length > 0 && (
        <div className="text-sm text-primary">
          {missing.length} previously selected clips are unavailable or no longer approved. These
          will be skipped.{" "}
          <button
            disabled={locked}
            onClick={() => setGroups(assign(groups, null, missing))}
            className="underline"
          >
            Remove from groups
          </button>
        </div>
      )}
      <fieldset
        disabled={locked}
        className="grid min-w-0 grid-cols-1 items-start gap-4 disabled:opacity-80 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[minmax(14rem,1fr)_minmax(20rem,2fr)_minmax(17rem,1.1fr)]"
      >
        <section className="min-w-0 rounded-xl border bg-card/60 lg:row-span-2 xl:row-span-1">
          <div className="space-y-3 p-3">
            <div className="flex items-center gap-1">
              <Input
                aria-label="Group name"
                className="h-8 min-w-0 font-medium"
                maxLength={56}
                value={group.name}
                onChange={(e) => change({ name: e.target.value })}
              />
              {groups.length > 1 && (
                <Button size="icon" variant="ghost" aria-label="Remove group" onClick={remove}>
                  <Trash2 />
                </Button>
              )}
            </div>
            <div className="flex items-baseline justify-between gap-1 text-sm">
              <h2 className="font-medium">Approved clips</h2>
              <span className="font-mono text-xs text-primary">
                {current.length} / {targets.length}
              </span>
            </div>
            <Input
              type="search"
              aria-label="Find an approved clip"
              placeholder="Find a shot or clip"
              className="h-8 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="flex flex-wrap gap-3 text-xs text-primary">
              <button disabled={!visible.length} onClick={() => move(visible)}>
                {search.trim() ? "All shown" : "All approved"}
              </button>
              <button onClick={() => move(visible.filter((s) => !membership.has(s.id)))}>
                Unassigned
              </button>
              <button onClick={() => change({ members: [] })}>Clear group</button>
            </div>
            <p className="text-xs text-muted-foreground">
              Check clips to assign this look. Select a title to preview.
            </p>
          </div>
          <div className="max-h-64 divide-y overflow-y-auto border-t lg:max-h-[54vh]">
            {!visible.length && (
              <p className="p-4 text-sm text-muted-foreground">No matching clips</p>
            )}
            {visible.map((t) => {
              const owner = membership.get(t.id);
              const checked = owner?.id === active;
              return (
                <div
                  key={t.id}
                  className={cn(
                    "flex items-center gap-2 px-3 py-2.5 hover:bg-accent/40",
                    showing.id === t.id && "bg-primary/5",
                  )}
                >
                  <input
                    type="checkbox"
                    aria-label={"Assign " + t.label}
                    className="size-4 shrink-0 cursor-pointer accent-primary"
                    checked={checked}
                    onChange={() => (checked ? setGroups(assign(groups, null, [t.id])) : move([t]))}
                  />
                  <button
                    className="group min-w-0 flex-1 text-left text-xs"
                    title={t.label}
                    onClick={() => preview(t)}
                  >
                    <span className="line-clamp-2 break-words font-medium group-hover:text-primary">
                      {t.label}
                    </span>
                    <span
                      className={cn(
                        "mt-1 flex items-center gap-1 text-muted-foreground",
                        checked && "text-primary",
                      )}
                    >
                      <span className="truncate">{owner?.name ?? "Unassigned"}</span>
                      {t.duration != null && (
                        <span className="shrink-0">· {t.duration.toFixed(1)}s</span>
                      )}
                      {profiles.has(t.assetId) && (
                        <Eye className="ml-auto size-3 shrink-0" aria-label="Measured" />
                      )}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
        <div className="min-w-0 space-y-2">
          <Viewer
            name={showing.label}
            group={group}
            profiles={profiles}
            analysis={frames.get(showing.assetId)}
            load={() => preview(showing)}
            disabled={locked}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Use this clip as reference</span>
            <div className="flex gap-3 text-primary">
              {(["Color", "Grain", "Both"] as const).map((label) => (
                <button
                  key={label}
                  onClick={() => {
                    const value = "clip:" + showing.assetId;
                    change({
                      ...(label !== "Grain" ? { color: value } : {}),
                      ...(label !== "Color" ? { grain: value } : {}),
                    });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <LookControls
          key={active}
          group={group}
          refs={references}
          change={change}
          inspect={preview}
        />
      </fieldset>
      <section className="space-y-3 rounded-xl border bg-card/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-sm font-medium">
              {tasks.length} of {targets.length} approved clips assigned
            </h2>
            <p className="text-xs text-muted-foreground">
              Full-length MP4 copies go to{" "}
              <Link className="underline" to="/projects/$id/assets" params={{ id: projectId }}>
                Assets
              </Link>{" "}
              for review. Originals and the timeline stay intact.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={locked || !current.length}
              onClick={() => session.run(current, "measure", showing.assetId)}
            >
              Measure group
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={locked || !current.length}
              onClick={() => render(current)}
            >
              Render group ({current.length})
            </Button>
            <Button size="sm" disabled={locked || !tasks.length} onClick={() => render(tasks)}>
              <Film />
              Render all groups ({tasks.length})
            </Button>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Use Rec.709 SDR footage up to 4K. Convert Apple Log or HDR from Blackmagic Camera first.
          Keep this tab open while AVT processes one clip at a time. Grain estimates depend on flat
          areas and may change with compression.
        </p>
        {busy && (
          <div role="status" className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate">
                {busy.index} / {busy.total} · {busy.action} · {busy.name}
              </span>
              <Button size="sm" variant="outline" onClick={session.cancel}>
                Stop
              </Button>
            </div>
            <Progress value={busy.ratio * 100} />
          </div>
        )}
        {notice && (
          <p role="status" className="text-sm text-primary">
            {notice}
          </p>
        )}
      </section>
      {!!results.size && (
        <section className="space-y-3 rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-medium">Results this session</h2>
            {retryMeasurements.length > 0 && (
              <Button
                size="sm"
                disabled={locked}
                variant="outline"
                onClick={() => session.run(retryMeasurements, "measure", showing.assetId)}
              >
                Retry measurements ({retryMeasurements.length})
              </Button>
            )}
            {retry.length > 0 && (
              <Button size="sm" disabled={locked} variant="outline" onClick={() => render(retry)}>
                Retry renders ({retry.length})
              </Button>
            )}
          </div>
          {[...results.values()].map((r) => (
            <details key={r.mode + r.id} className="border-t pt-3 text-sm" open={!!r.error}>
              <summary className="cursor-pointer break-words">
                {r.groupName} · {r.label}{" "}
                <span className="text-xs text-primary">
                  {r.error
                    ? "Failed"
                    : r.mode === "measure"
                      ? "Measured"
                      : r.warnings?.length
                        ? "Review match"
                        : "Saved"}
                </span>
              </summary>
              {r.error && (
                <p className="mt-2 flex gap-1 text-xs text-primary">
                  <CircleAlert className="size-4 shrink-0" />
                  {r.error}
                </p>
              )}
              {r.before && (
                <div className="mt-2 max-w-lg space-y-2">
                  <Measurements before={r.before} aim={r.aim} after={r.after} />
                  {r.warnings?.map((w) => (
                    <p key={w} className="text-xs text-primary">
                      {w}
                    </p>
                  ))}
                  {r.detached && (
                    <p className="text-xs text-muted-foreground">
                      Saved in Assets only. This shot has no unique current specification to link
                      to.
                    </p>
                  )}
                  {r.output && player?.id === r.output && (
                    <video
                      className="max-h-96 w-full rounded-md bg-black"
                      key={player.id}
                      src={player.url}
                      controls
                      playsInline
                      preload="metadata"
                      aria-label={"Rendered copy of " + r.label}
                    />
                  )}
                  {r.output && (
                    <div className="flex items-center gap-4">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          player?.id === r.output ? setPlayer(null) : watch(r.output!)
                        }
                      >
                        {player?.id === r.output ? "Close player" : "Watch copy"}
                      </Button>
                      <Link
                        className="text-xs underline"
                        to="/projects/$id/scorecards"
                        params={{ id: projectId }}
                      >
                        Open review queue
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
