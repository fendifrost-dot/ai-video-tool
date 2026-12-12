import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmHost } from "@/components/storyboard/ConfirmHost";
import { mediaRefKey, useSignedRefs, type MediaRef } from "@/components/storyboard/signedUrls";
import type { ConfirmRequest } from "@/components/storyboard/useStoryboardController";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { bucketOfAsset } from "@/lib/queries/storyboard";
import {
  FINISH_BOUNDS,
  FINISH_DEFAULTS,
  MATTE_EDGE_WORDS,
  PLATE_FINISH_WORDS,
  SKY_FINISH_WORDS,
  MATTE_SHAPES_WORDS,
  CONTACT_FINISH_WORDS,
  SHADOW_BASE_FINISH_WORDS,
  MATCH_WORDS,
  RELIGHT_FIELDS,
  RELIGHT_WORDS,
  finishPlaceholder,
  finishRunWords,
  matteShapesLine,
  MASK_IN_JOB_GONE,
  MASK_IN_LIMIT_LINE,
  MASK_IN_WORDS,
  PLATE_FPS,
  anyMaskInActive,
  checkMaskIn,
  faceWords,
  maskInBadge,
  maskInGuideRefusal,
  maskInRender,
  maskInState,
  plateRefusal,
  type MaskInJob,
  type MaskInRender,
  type MaskInRow,
} from "@/lib/storyboard/maskInJob";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const POLL_MS = 4000;
/** `mask_ins` is newer than the generated types: its rows are read through an untyped name, like `built_sets`. */
const MASK_INS = "mask_ins" as never;
/** The list is read without the report: a report holds several numbers for every frame. It is read once for each render. */
const LIST_COLUMNS = "id, guide_id, spec_revision, plate_asset_id, options, status, error, job_id, created_at, updated_at";

const maskInKeys = {
  forGuide: (guideId: string) => ["mask_ins", "guide", guideId] as const,
  render: (maskInId: string, changed: string | null) => ["mask_ins", "render", maskInId, changed] as const,
};

type Loaded = { rows: MaskInRow[]; jobs: Record<string, MaskInJob> };
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const waits = (row: MaskInRow) => row.status === "queued" || row.status === "rendering";
const jobOf = (loaded: Loaded | undefined) => (row: MaskInRow) => (row.job_id ? (loaded?.jobs[row.job_id] ?? null) : waits(row) ? { status: MASK_IN_JOB_GONE } : null);

async function loadMaskIns(projectId: string, guideId: string): Promise<Loaded> {
  const { data, error } = await supabase.from(MASK_INS).select(LIST_COLUMNS).eq("project_id", projectId).eq("guide_id", guideId).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as MaskInRow[];
  const jobs: Record<string, MaskInJob> = {};
  const jobIds = rows.filter((row) => waits(row) && row.job_id).map((row) => row.job_id as string);
  if (jobIds.length) {
    const { data: found, error: jobError } = await supabase.from("edit_renders").select("id, status, progress, error").in("id", jobIds);
    if (jobError) throw new Error(jobError.message);
    // a mask-in that waits on a job whose row is not there would wait for ever: it is told its render is gone
    for (const id of jobIds) jobs[id] = { status: MASK_IN_JOB_GONE };
    for (const row of found ?? []) jobs[row.id] = row;
  }
  return { rows, jobs };
}

type RenderLoaded = { render: MaskInRender | null; clip: (MediaRef & { song: boolean }) | null };

/** One render's report and the clip to play: the copy with the song under it when the render filed one, else the silent clip. */
async function loadRender(projectId: string, maskInId: string): Promise<RenderLoaded> {
  const { data, error } = await supabase.from(MASK_INS).select("status, clip_path, report").eq("id", maskInId).maybeSingle();
  if (error) throw new Error(error.message);
  const render = maskInRender(data as { status?: unknown; clip_path?: unknown; report?: unknown } | null);
  if (!render) return { render: null, clip: null };
  if (render.songCopyAssetId) {
    const copy = await supabase.from("project_assets").select("id, asset_type, file_url, metadata_json").eq("project_id", projectId).eq("id", render.songCopyAssetId).maybeSingle();
    // a copy that cannot be read is not a reason to show nothing: the silent clip is the same pictures
    if (!copy.error && copy.data?.file_url) return { render, clip: { bucket: bucketOfAsset(copy.data), path: copy.data.file_url, song: true } };
  }
  return { render, clip: render.clip ? { ...render.clip, song: false } : null };
}

/** What a mask-in left: its clip, his head at the closest frame (plain, and with what the outline step touched marked), the proof and what there is to know. */
function MaskInResult({ projectId, row }: { projectId: string; row: MaskInRow }) {
  const query = useQuery<RenderLoaded>({ queryKey: maskInKeys.render(row.id, row.updated_at ?? null), queryFn: () => loadRender(projectId, row.id), staleTime: Infinity });
  const clip = query.data?.clip ?? null;
  const render = query.data?.render ?? null;
  const head = render?.headStill ?? null;
  const marked = render?.outlineStill ?? null;
  const refs = useMemo(
    () => [...(clip ? [{ bucket: clip.bucket, path: clip.path }] : []), ...(head ? [{ bucket: head.bucket, path: head.path }] : []), ...(marked ? [{ bucket: marked.bucket, path: marked.path }] : [])],
    [clip, head, marked],
  );
  const urls = useSignedRefs(refs);

  if (query.error) {
    return (
      <p className="text-[11px] text-amber-200/90" data-testid="setup-mask-in-render-error">
        The mask-in could not be read: {message(query.error)}
      </p>
    );
  }
  if (!render) return null;
  const clipUrl = clip ? urls[mediaRefKey(clip)] : undefined;
  const headUrl = head ? urls[mediaRefKey(head)] : undefined;
  const markedUrl = marked ? urls[mediaRefKey(marked)] : undefined;
  const face = faceWords(render.face);
  return (
    <div className="space-y-2" data-testid="setup-mask-in-render">
      <div className="flex flex-wrap items-start gap-3">
        {clip && (
          <figure className="w-[220px] space-y-1">
            {clipUrl ? (
              <video src={clipUrl} controls muted={!clip.song} playsInline preload="metadata" className="w-full rounded-lg border border-border/60 bg-black" data-testid="setup-mask-in-clip" data-sound={clip.song ? "song" : "silent"} />
            ) : (
              <div className="aspect-[9/16] w-full rounded-lg border border-border/60 bg-black/40" />
            )}
            <figcaption className="text-[10px] text-foreground/45">{clip.song ? "His take over the plate, with the song under it, for review. A draft." : "His take over the plate, silent. A draft."}</figcaption>
          </figure>
        )}
        {head && (
          <figure className="w-[220px] space-y-1">
            {headUrl ? <img src={headUrl} alt="His head at the closest frame" className="w-full rounded-lg border border-border/60 bg-black" data-testid="setup-mask-in-head" /> : <div className="aspect-square w-full rounded-lg border border-border/60 bg-black/40" />}
            <figcaption className="text-[10px] text-foreground/45">His head where his face is widest{head.frame !== null ? ` (frame ${head.frame})` : ""}, cut from the frame and not resized. Look at his outline here.</figcaption>
          </figure>
        )}
        {marked && (
          <figure className="w-[220px] space-y-1">
            {markedUrl ? (
              <img src={markedUrl} alt="His head at the closest frame, with the pixels the outline step touched marked" className="w-full rounded-lg border border-border/60 bg-black" data-testid="setup-mask-in-outline-touched" />
            ) : (
              <div className="aspect-square w-full rounded-lg border border-border/60 bg-black/40" />
            )}
            <figcaption className="text-[10px] text-foreground/45" data-testid="setup-mask-in-outline-touched-words">
              The same crop with every pixel the outline step touched marked magenta{marked.pixels !== null ? `: ${marked.pixels.toLocaleString("en-US")} pixels` : ""}
              {marked.pixelsInside !== null ? `, ${marked.pixelsInside.toLocaleString("en-US")} of them inside him and not at his outer edge` : ""}. There, edge pixels take the colour of his own neighbouring pixels. A check picture, not a frame of the clip.
            </figcaption>
          </figure>
        )}
      </div>
      <p className="text-[11px] text-foreground/70" data-testid="setup-mask-in-proof" data-levels={render.proofLevels ?? ""}>
        {render.proofLine}
      </p>
      <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-foreground/60" data-testid="setup-mask-in-his-pixels">
        {render.hisPixels.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
        {render.shown && <li>{render.shown}</li>}
      </ul>
      <div className={cn("space-y-1 text-[11px]", render.warnings.length ? "text-amber-200/90" : "text-foreground/70")} data-testid="setup-mask-in-warnings" data-count={render.warnings.length}>
        <p>{render.headline}</p>
        {render.warnings.length > 0 && (
          <ul className="list-disc space-y-0.5 pl-4">
            {render.warnings.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        )}
      </div>
      {(render.plate.length > 0 || face) && (
        <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-foreground/55" data-testid="setup-mask-in-facts">
          {render.plate.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
          {face && <li>{face}</li>}
          {Object.keys(render.finish).length > 0 && (
            <li>
              Finish as run: {finishRunWords(render.finish)}.
            </li>
          )}
          {render.match && <li data-testid="setup-mask-in-match-run">Matched to the scene: {render.match}.</li>}
        </ul>
      )}
    </div>
  );
}

/**
 * "Mask him in" on a guide's row. The guide's one take card is laid over a plate (a video of this project, named by
 * its id) through the guide's camera, on the Studio, at $0. No model touches him and nothing of him is generated.
 * Closed until it is asked for: the list is read only while it is open. Nothing here says a result is approved.
 */
export function MaskInPanel({ projectId, guideId, people, specRevision }: { projectId: string; guideId: string; people: unknown; specRevision: number }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [plate, setPlate] = useState("");
  const [frameMap, setFrameMap] = useState("");
  const [takeFrameMap, setTakeFrameMap] = useState("");
  const [finish, setFinish] = useState<Record<string, string>>({});
  const [match, setMatch] = useState(false);
  const [relight, setRelight] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<string[] | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const guideRefusal = useMemo(() => maskInGuideRefusal(people), [people]);

  const query = useQuery<Loaded>({
    queryKey: maskInKeys.forGuide(guideId),
    queryFn: () => loadMaskIns(projectId, guideId),
    enabled: open,
    // asks again every 4 s only while a render has not ended; stops by itself, and when the panel is closed
    refetchInterval: (q) => (q.state.data && anyMaskInActive(q.state.data.rows, jobOf(q.state.data)) ? POLL_MS : false),
  });
  const loaded = query.data;
  const rows = loaded?.rows ?? [];

  const reload = async () => {
    await qc.cancelQueries({ queryKey: maskInKeys.forGuide(guideId) });
    await qc.invalidateQueries({ queryKey: maskInKeys.forGuide(guideId) });
  };

  const queue = async () => {
    const checked = checkMaskIn(plate, frameMap, finish, takeFrameMap, { match, relight });
    if (!checked.ok) {
      setRefused(checked.errors);
      return;
    }
    setSending(true);
    setRefused(null);
    try {
      const asset = await supabase.from("project_assets").select("id, asset_type").eq("id", checked.plateAssetId).eq("project_id", projectId).maybeSingle();
      if (asset.error) {
        setRefused([asset.error.message]);
        return;
      }
      const why = plateRefusal(checked.plateAssetId, asset.data);
      if (why) {
        setRefused([why]);
        return;
      }
      const { error } = await supabase.rpc("queue_mask_in" as never, { p_guide_id: guideId, p_plate_asset_id: checked.plateAssetId, p_options: checked.options } as never);
      if (error) {
        setRefused([error.message]);
        return;
      }
      toast.success("Sent to the Studio");
      await reload();
    } catch (e) {
      setRefused([message(e)]);
    } finally {
      setSending(false);
    }
  };

  const remove = async (id: string) => {
    try {
      const { error } = await supabase.from(MASK_INS).delete().eq("id", id);
      if (error) throw new Error(error.message);
      await reload();
    } catch (e) {
      setRefused([`The mask-in was not deleted: ${message(e)}`]);
    }
  };

  if (!open) {
    return (
      <Button size="sm" variant="outline" className="h-8 text-[11px]" onClick={() => setOpen(true)} title="$0. His take on this guide's card, laid over a plate on your Studio. Nothing is generated." data-testid="setup-mask-in-open">
        Mask him in
      </Button>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-border/70 p-3" data-testid="setup-mask-in" data-guide-id={guideId}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Mask him in over a plate</h3>
        <button type="button" className="text-[11px] text-foreground/50 underline hover:text-foreground/80" onClick={() => setOpen(false)} data-testid="setup-mask-in-close">
          Close
        </button>
      </div>
      <p className="text-[11px] text-foreground/60" data-testid="setup-mask-in-words">
        {MASK_IN_WORDS}
      </p>
      <p className="text-[11px] text-foreground/50" data-testid="setup-mask-in-limit">
        {MASK_IN_LIMIT_LINE}
      </p>

      {guideRefusal ? (
        <p className="text-[11px] text-amber-200/90" data-testid="setup-mask-in-guide-refusal">
          {guideRefusal}
        </p>
      ) : (
        <div className="space-y-2" data-testid="setup-mask-in-form">
          <label className="block text-[10px] text-foreground/50">
            Plate (the asset id of a video in this project: the clip generated from this guide's move)
            <Input value={plate} onChange={(e) => setPlate(e.target.value)} spellCheck={false} placeholder="00000000-0000-0000-0000-000000000000" className="mt-0.5 h-8 w-80 max-w-full font-mono text-[11px]" data-testid="setup-mask-in-plate" />
          </label>
          <label className="block text-[10px] text-foreground/50">
            If the plate is not {PLATE_FPS} frames a second
            <select value={frameMap} onChange={(e) => setFrameMap(e.target.value)} className="mt-0.5 block h-8 rounded-md border border-input bg-background px-2 text-[11px] text-foreground" data-testid="setup-mask-in-frame-map">
              <option value="">Stop and say so (a plate is paired frame for frame)</option>
              <option value="index">Pair by frame number: the plate changes speed</option>
              <option value="nearest">Pair by the nearest frame in time: plate frames are dropped or repeated</option>
            </select>
          </label>
          <label className="block text-[10px] text-foreground/50">
            If his take is not {PLATE_FPS} frames a second
            <select value={takeFrameMap} onChange={(e) => setTakeFrameMap(e.target.value)} className="mt-0.5 block h-8 rounded-md border border-input bg-background px-2 text-[11px] text-foreground" data-testid="setup-mask-in-take-frame-map">
              <option value="">Stop and say so (a card shows one take frame on each guide frame)</option>
              <option value="index">Pair by frame number: his take changes speed</option>
            </select>
          </label>
          <label className="flex items-start gap-2 text-[11px] text-foreground/70">
            <input type="checkbox" checked={match} onChange={(e) => setMatch(e.target.checked)} className="mt-0.5" data-testid="setup-mask-in-match" />
            <span>
              Match to the scene: take every look number not given here from the set's light record
              <span className="mt-0.5 block text-[10px] text-foreground/45" data-testid="setup-mask-in-match-help">{MATCH_WORDS}</span>
            </span>
          </label>
          <details className="text-[11px] text-foreground/60" data-testid="setup-mask-in-relight">
            <summary className="cursor-pointer text-[10px] text-foreground/50">Relight his take to the scene's light (left empty, his take keeps the light it was filmed in)</summary>
            <div className="mt-1 flex flex-wrap gap-2">
              {RELIGHT_FIELDS.map((field) => (
                <label key={field.key} className="block text-[10px] text-foreground/50">
                  {field.label}
                  <Input
                    value={relight[field.key] ?? ""}
                    onChange={(e) => setRelight((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    spellCheck={false}
                    inputMode={field.id ? undefined : "decimal"}
                    className={cn("mt-0.5 h-8 text-[11px]", field.id ? "w-80 max-w-full font-mono" : "w-28")}
                    data-testid={`setup-mask-in-relight-${field.key}`}
                  />
                </label>
              ))}
            </div>
            <p className="mt-1 text-[10px] text-foreground/45" data-testid="setup-mask-in-relight-help">{RELIGHT_WORDS}</p>
          </details>
          <details className="text-[11px] text-foreground/60" data-testid="setup-mask-in-finish">
            <summary className="cursor-pointer text-[10px] text-foreground/50">Outline finish (left empty, each is the number in grey; 0 switches a step off, the matte ceiling and the three scene gains are off at 1, the shadow, the contact shadow and the shadow base are off at 0, and the sky is left as it is unless a sky colour is given; matched to the scene, a number shown as "scene" is the set's light record's and a scene gain shown as "computed" is worked out for this plate from its own sky and the scene's)</summary>
            <div className="mt-1 flex flex-wrap gap-2">
              {Object.keys(FINISH_DEFAULTS).map((key) => (
                <label key={key} className="block text-[10px] text-foreground/50">
                  {key.replace(/_/g, " ")} ({FINISH_BOUNDS[key][0]} to {FINISH_BOUNDS[key][1]})
                  <Input value={finish[key] ?? ""} onChange={(e) => setFinish((prev) => ({ ...prev, [key]: e.target.value }))} inputMode="decimal" placeholder={finishPlaceholder(key, finish, match)} className="mt-0.5 h-8 w-24 text-[11px]" data-testid={`setup-mask-in-finish-${key}`} />
                </label>
              ))}
            </div>
            <p className="mt-1 text-[10px] text-foreground/45">The edge tween is written down and not applied: nothing across time is done to his matte. The grain is laid once, last.</p>
            <p className="mt-1 text-[10px] text-foreground/45" data-testid="setup-mask-in-matte-edge-help">{MATTE_EDGE_WORDS}</p>
            <p className="mt-1 text-[10px] text-foreground/45" data-testid="setup-mask-in-plate-finish-help">{PLATE_FINISH_WORDS}</p>
            <p className="mt-1 text-[10px] text-foreground/45" data-testid="setup-mask-in-sky-help">{SKY_FINISH_WORDS}</p>
            <p className="mt-1 text-[10px] text-foreground/45" data-testid="setup-mask-in-contact-help">{CONTACT_FINISH_WORDS}</p>
            <p className="mt-1 text-[10px] text-foreground/45" data-testid="setup-mask-in-shadow-base-help">{SHADOW_BASE_FINISH_WORDS}</p>
            <p className="mt-1 text-[10px] text-foreground/45" data-testid="setup-mask-in-matte-shapes-help">{MATTE_SHAPES_WORDS}</p>
          </details>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" className="h-8 text-[11px]" disabled={sending} onClick={() => void queue()} data-testid="setup-mask-in-queue">
              {sending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Mask him in
            </Button>
            <span className="text-[11px] text-foreground/45" data-testid="setup-mask-in-queue-help">
              $0. Rendered on your Studio through this guide at spec revision {specRevision}. Nothing is generated.{Object.values(relight).some((v) => v.trim() !== "") ? " His own pixels are multiplied by a smooth light ratio: a test until it is judged." : ""}
            </span>
          </div>
        </div>
      )}
      {refused && (
        <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-amber-200/90" data-testid="setup-mask-in-error">
          {refused.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}

      {query.isLoading && (
        <p className="flex items-center gap-1.5 text-xs text-foreground/45" data-testid="setup-mask-in-loading">
          <Loader2 className="h-3 w-3 animate-spin" /> Reading the mask-ins…
        </p>
      )}
      {query.error && (
        <p className="text-[11px] text-amber-200/90" data-testid="setup-mask-in-load-error">
          The mask-ins could not be read: {message(query.error)}
        </p>
      )}
      {rows.length === 0 && !query.isLoading && !query.error && (
        <p className="text-xs text-foreground/45" data-testid="setup-mask-in-empty">
          No mask-in of this guide yet.
        </p>
      )}
      {rows.length > 0 && (
        <ul className="space-y-2" data-testid="setup-mask-in-list">
          {rows.map((row) => {
            const state = maskInState(row, jobOf(loaded)(row));
            const tone = state.phase === "complete" ? "bg-emerald-500/15 text-emerald-300" : state.phase === "failed" ? "bg-red-500/15 text-red-300" : "bg-amber-500/15 text-amber-300";
            const older = typeof row.spec_revision === "number" && row.spec_revision !== specRevision;
            return (
              <li key={row.id} className="space-y-2 rounded-lg border border-border/60 p-2" data-testid="setup-mask-in-row" data-mask-in-id={row.id} data-state={state.phase}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[11px] text-foreground/75">
                    Plate {row.plate_asset_id ? row.plate_asset_id.slice(0, 8) : "deleted since"}, guide at spec revision {row.spec_revision ?? "?"}
                    {row.created_at && (
                      <>
                        , queued <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString()}</time>
                      </>
                    )}
                  </span>
                  {matteShapesLine(row.options) && (
                    <span className="w-full text-[10px] text-foreground/55" data-testid="setup-mask-in-row-shapes">
                      {matteShapesLine(row.options)}
                    </span>
                  )}
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", tone)} data-testid="setup-mask-in-badge">
                    {maskInBadge(state.phase)}
                  </span>
                  <button
                    type="button"
                    className="text-[10px] text-foreground/40 underline hover:text-foreground/70"
                    onClick={() =>
                      setConfirm({
                        title: "Delete this mask-in?",
                        body: "Its record and its report are removed. Clips and stills it already filed on the shot stay in the project. This cannot be taken back.",
                        confirmLabel: "Delete mask-in",
                        testId: "setup-mask-in-delete-yes",
                        onConfirm: () => remove(row.id),
                      })
                    }
                    data-testid="setup-mask-in-delete"
                  >
                    Delete
                  </button>
                </div>
                <p className={cn("flex items-start gap-1.5 text-[11px]", state.phase === "failed" ? "text-amber-200/90" : "text-foreground/55")} data-testid="setup-mask-in-state" data-phase={state.phase}>
                  {state.active && <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin" />}
                  <span>{state.line}</span>
                </p>
                {older && state.phase === "complete" && (
                  <p className="text-[11px] text-amber-200/90" data-testid="setup-mask-in-older">
                    The guide has been saved since (it is at spec revision {specRevision}). This is the move as it was at revision {row.spec_revision}.
                  </p>
                )}
                {state.phase === "complete" && <MaskInResult projectId={projectId} row={row} />}
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmHost request={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
