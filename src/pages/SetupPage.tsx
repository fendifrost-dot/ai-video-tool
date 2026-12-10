import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, CircleDashed, Loader2, Minus, Music } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppShell";
import { AssetUploadDropzone } from "@/components/assets/AssetUploadDropzone";
import { AudioUploader, type StagedAudio } from "@/components/projects/AudioUploader";
import { SongAnalysisCard } from "@/components/projects/SongAnalysisCard";
import { LyricsBlock } from "@/components/setup/LyricsBlock";
import { BuiltSetCard } from "@/components/setup/BuiltSetCard";
import { ShotGuideCard } from "@/components/setup/ShotGuideCard";
import { Subject3dCard } from "@/components/setup/Subject3dCard";
import { RangeVideo } from "@/components/storyboard/RangeVideo";
import { mediaRefKey, playbackRef, signRefs } from "@/components/storyboard/signedUrls";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { projectAssetsKeys } from "@/lib/queries/projectAssets";
import type { TablesUpdate } from "@/integrations/supabase/aliases";
import { PROJECT_ASPECTS, aspectLabel, aspectOfProject, isProjectAspect } from "@/lib/project/aspect";
import { projectsKeys, useSetProjectAudio, useUpdateProject } from "@/lib/queries/projects";
import { storyboardKeys, useProjectMedia, useSaveTakeSync, useSetFootageRole, useSetFootageShows, useTakeSyncs } from "@/lib/queries/storyboard";
import { useTreatmentInputs } from "@/lib/queries/treatmentInputs";
import { buildStoragePath, makeUploadFilename, uploadToBucket } from "@/lib/storage";
import { saveTreatment } from "@/lib/storyboard/build";
import { isOriginalTake, isUsableSync, type FootageRole, type MediaAsset, type TakeSync } from "@/lib/storyboard/media";
import { setupStatus, type SetupItem } from "@/lib/storyboard/setup";
import { NoAudioError, TooLargeError, matchTakeInBrowser } from "@/lib/storyboard/syncAudio";
import { isConfidentMatch, type MatchResult } from "@/lib/storyboard/syncMatch";
import { studioSyncState, type StudioSyncJob } from "@/lib/storyboard/takeSyncJob";
import { supabase } from "@/lib/supabase";
import { parseTreatmentDoc } from "@/lib/treatment/treatmentDoc";
import { cn } from "@/lib/utils";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const selectClass = "h-8 rounded-md border border-border bg-background/60 px-2 text-xs text-foreground";

/**
 * Setup — everything real goes in first. The song, the lyrics, the performance takes, the director's own B-roll and
 * the looks; then the tool establishes what it needs from them (the song's beat and length, where each lyric line
 * falls, where each take sits on the song). Only then does Treatment generate. None of this is redone when the
 * storyboard changes.
 */
export default function SetupPage({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const inputs = useTreatmentInputs(projectId);
  const { project, analysis, lyricLines } = inputs;
  const media = useProjectMedia(projectId);
  const syncsData = useTakeSyncs(projectId).data;
  const syncs = useMemo(() => syncsData ?? [], [syncsData]);
  const setRole = useSetFootageRole(projectId);
  const updateProject = useUpdateProject();
  const doc = useMemo(() => parseTreatmentDoc(project?.treatment_json), [project?.treatment_json]);

  const status = useMemo(
    () =>
      setupStatus({
        hasSong: !!media.song,
        songSeconds: analysis?.duration_seconds ?? null,
        analysed: !!analysis,
        bpm: analysis?.bpm ?? null,
        lyricsText: project?.lyrics,
        lyricLines: lyricLines?.length ?? 0,
        media: media.list,
        syncs,
        footageConfirmedAt: doc.footageConfirmedAt,
      }),
    [media.song, media.list, analysis, project?.lyrics, lyricLines, syncs, doc.footageConfirmedAt],
  );

  const takes = media.list.filter(isOriginalTake);
  const broll = media.list.filter((m) => m.footageRole === "b_roll");
  const references = media.list.filter((m) => m.footageRole === "reference");
  const [showAll, setShowAll] = useState(false);
  // footage already in the project that nobody has said what it is: uploads first, everything else on request
  const untagged = media.list.filter((m) => m.isVideo && !m.footageRole && !m.isEffectsPreview && (showAll || m.sourceTool === "manual" || m.assetType === "reference_video"));

  const aspect = aspectOfProject(project);
  const setAspect = async (next: string) => {
    if (!isProjectAspect(next) || next === aspect) return;
    try {
      // (the column is newer than the generated row type)
      await updateProject.mutateAsync({ id: projectId, patch: { aspect_ratio: next } as unknown as TablesUpdate<"video_projects"> });
      toast.success(`Frame set to ${next}`);
    } catch (e) {
      toast.error(message(e));
    }
  };

  const refreshAssets = () => void qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) });

  const confirmFootage = async (on: boolean) => {
    if (!project) return;
    try {
      await saveTreatment(projectId, project.treatment_json, { ...doc, footageConfirmedAt: on ? new Date().toISOString() : null }, project.active_variation_id);
      await qc.invalidateQueries({ queryKey: projectsKeys.detail(projectId) });
    } catch (e) {
      toast.error(message(e));
    }
  };

  if (inputs.projectQuery.isLoading) {
    return (
      <>
        <PageHeader title="Setup" variant="compact" />
        <div className="px-4 py-6 md:px-8">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Setup" subtitle="Everything real goes in first: the song, the lyrics, your performance takes, your own B-roll, your looks." variant="compact" />
      <div className="mx-auto max-w-3xl space-y-5 px-4 py-4 md:px-8 md:py-6" data-testid="setup-page">
        {/* ---- The checklist ---------------------------------------------------- */}
        <Card className="space-y-3 p-4 md:p-5" data-testid="setup-checklist">
          <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Source checklist</h2>
          <ul className="space-y-1.5">
            {status.items.map((item) => (
              <ChecklistRow key={item.id} item={item} />
            ))}
          </ul>
          <label className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-3 text-xs text-foreground/70" data-testid="setup-frame">
            <span className="font-medium text-foreground/85">Frame</span>
            <select
              className={selectClass}
              value={aspect}
              disabled={updateProject.isPending}
              onChange={(e) => void setAspect(e.target.value)}
              aria-label="The shape of the video"
              data-testid="setup-aspect"
            >
              {PROJECT_ASPECTS.map((a) => (
                <option key={a} value={a}>
                  {aspectLabel(a)}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-foreground/45">Images and clips are made in this shape. Footage of another shape is shown whole inside it, never cropped.</span>
          </label>
          <div className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-3">
            {doc.footageConfirmedAt ? (
              <Button size="sm" variant="ghost" className="text-[11px] text-foreground/60" onClick={() => void confirmFootage(false)} data-testid="setup-unconfirm">
                I have more footage to add
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => void confirmFootage(true)} data-testid="setup-confirm">
                <Check className="mr-1.5 h-3.5 w-3.5" /> All my real footage is in
              </Button>
            )}
            <Button asChild size="sm" className="ml-auto" variant={status.ready ? "default" : "outline"}>
              <Link to="/projects/$id/treatment" params={{ id: projectId }} data-testid="setup-continue">
                Continue to Treatment <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
          {!status.ready && (
            <p className="text-[11px] text-amber-200/90" data-testid="setup-blocked">
              Still to do before the treatment can be generated — {status.blockedBy}
            </p>
          )}
        </Card>

        {/* ---- Song and lyrics --------------------------------------------------- */}
        <Card className="space-y-4 p-4 md:p-5" data-testid="setup-song">
          <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Song and lyrics</h2>
          {media.song ? (
            <p className="flex items-center gap-2 text-sm text-foreground/85">
              <Music className="h-4 w-4 text-primary" />
              {(media.song.metadata_json as { original_filename?: string } | null)?.original_filename ?? "Song"}
              {analysis?.duration_seconds ? <span className="text-foreground/45">· {mmss(analysis.duration_seconds)}</span> : null}
            </p>
          ) : (
            <SongUpload projectId={projectId} />
          )}
          {media.song && <SongAnalysisCard projectId={projectId} />}
          <LyricsBlock
            projectId={projectId}
            lyrics={project?.lyrics ?? ""}
            savedLines={lyricLines ?? []}
            song={media.song ? { bucket: "project-audio", path: media.song.file_url } : null}
            songSeconds={analysis?.duration_seconds ?? null}
            bpm={analysis?.bpm ?? null}
          />
        </Card>

        {/* ---- Performance ------------------------------------------------------- */}
        <Card className="space-y-4 p-4 md:p-5" data-testid="setup-performance">
          <div>
            <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Performance footage</h2>
            <p className="mt-1 text-xs text-foreground/55">Your takes, sung to the song. Each one is matched to the song once; after that every shot knows which part of the take it plays.</p>
          </div>
          <AssetUploadDropzone projectId={projectId} footageRole="performance" accept="video/*" hint="Your performance takes." onUploaded={refreshAssets} testId="setup-upload-performance" />
          {takes.length > 0 && (
            <ul className="space-y-2">
              {takes.map((t) => (
                <TakeRow
                  key={t.id}
                  projectId={projectId}
                  take={t}
                  sync={syncs.find((s) => s.performanceAssetId === t.id) ?? null}
                  song={media.song ? { id: media.song.id, bucket: "project-audio", path: media.song.file_url } : null}
                  onUntag={() => setRole.mutate({ assetId: t.id, role: null })}
                />
              ))}
            </ul>
          )}
        </Card>

        {/* ---- Front-view relief (the Subject3dCard) ----------------------------- */}
        <Subject3dCard projectId={projectId} takes={takes} syncs={syncs} />

        {/* ---- Built set --------------------------------------------------------- */}
        <BuiltSetCard projectId={projectId} />

        {/* ---- Shot guides ------------------------------------------------------- */}
        <ShotGuideCard projectId={projectId} />

        {/* ---- B-roll ------------------------------------------------------------ */}
        <Card className="space-y-4 p-4 md:p-5" data-testid="setup-broll">
          <div>
            <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Your B-roll</h2>
            <p className="mt-1 text-xs text-foreground/55">Footage you shot yourself that is not performance. It can be put on any shot of the storyboard.</p>
          </div>
          <AssetUploadDropzone projectId={projectId} footageRole="b_roll" accept="video/*,image/*" hint="Your own non-performance footage." onUploaded={refreshAssets} testId="setup-upload-broll" />
          <FootageList items={broll} onUntag={(id) => setRole.mutate({ assetId: id, role: null })} />
        </Card>

        {/* ---- Looks and references ---------------------------------------------- */}
        <Card className="space-y-4 p-4 md:p-5" data-testid="setup-references">
          <div>
            <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Looks and references</h2>
            <p className="mt-1 text-xs text-foreground/55">
              Outfits, locations, reference images. {inputs.looks.length > 0 ? `${inputs.looks.length} look${inputs.looks.length === 1 ? "" : "s"} on the artist.` : "No looks on the artist yet."}
            </p>
          </div>
          <AssetUploadDropzone projectId={projectId} footageRole="reference" accept="image/*,video/*" hint="Reference images and clips." onUploaded={refreshAssets} testId="setup-upload-reference" />
          <FootageList items={references} onUntag={(id) => setRole.mutate({ assetId: id, role: null })} />
        </Card>

        {/* ---- Footage already in the project ------------------------------------ */}
        <Card className="space-y-3 p-4 md:p-5" data-testid="setup-existing">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Already in this project</h2>
              <p className="mt-1 text-xs text-foreground/55">Videos uploaded before. Say what each one is and it joins the lists above — nothing is uploaded again.</p>
            </div>
            <button type="button" onClick={() => setShowAll((v) => !v)} className="shrink-0 text-[11px] text-foreground/50 underline" data-testid="setup-existing-all">
              {showAll ? "Uploads only" : "Show every video"}
            </button>
          </div>
          {untagged.length === 0 ? (
            <p className="text-xs text-foreground/45">Nothing waiting to be sorted.</p>
          ) : (
            <ul className="divide-y divide-border/50">
              {untagged.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-2 py-2" data-testid="setup-existing-row" data-asset-id={m.id} data-name={m.name}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs text-foreground/85">{m.name}</span>
                    <span className="block text-[10px] text-foreground/40">
                      {m.durationSeconds ? `${mmss(m.durationSeconds)} · ` : ""}
                      {m.createdAt.slice(0, 10)}
                    </span>
                  </span>
                  <select
                    className={selectClass}
                    value=""
                    onChange={(e) => e.target.value && setRole.mutate({ assetId: m.id, role: e.target.value as FootageRole })}
                    aria-label={`What is ${m.name}`}
                    data-testid="setup-existing-role"
                  >
                    <option value="">This is…</option>
                    <option value="performance">A performance take</option>
                    <option value="b_roll">My B-roll</option>
                    <option value="reference">A reference</option>
                  </select>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function ChecklistRow({ item }: { item: SetupItem }) {
  return (
    <li className="flex items-start gap-2 text-xs" data-testid="setup-item" data-item={item.id} data-state={item.state}>
      <span
        className={cn(
          "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full",
          item.state === "done" ? "bg-emerald-500/20 text-emerald-300" : item.state === "todo" ? "bg-amber-500/20 text-amber-300" : "bg-white/5 text-foreground/35",
        )}
      >
        {item.state === "done" ? <Check className="h-3 w-3" /> : item.state === "todo" ? <CircleDashed className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
      </span>
      <span className="min-w-0">
        <span className="font-medium text-foreground/85">{item.label}</span> <span className="text-foreground/50">— {item.detail}</span>
      </span>
    </li>
  );
}

function SongUpload({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const setAudio = useSetProjectAudio();
  const [staged, setStaged] = useState<StagedAudio | null>(null);
  const [busy, setBusy] = useState(false);
  const upload = async () => {
    if (!staged) return;
    setBusy(true);
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("Not signed in");
      const path = buildStoragePath(data.user.id, projectId, makeUploadFilename(staged.file.name));
      await uploadToBucket("project-audio", path, staged.file);
      await setAudio.mutateAsync({
        projectId,
        filePath: path,
        metadata: { original_filename: staged.file.name, size_bytes: staged.file.size, mime_type: staged.file.type, duration_seconds: staged.durationSeconds },
      });
      void qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) });
      setStaged(null);
      toast.success("Song uploaded");
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <AudioUploader staged={staged} onChange={setStaged} disabled={busy} />
      {staged && (
        <Button size="sm" onClick={() => void upload()} disabled={busy}>
          {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Upload song
        </Button>
      )}
    </div>
  );
}

function FootageList({ items, onUntag }: { items: MediaAsset[]; onUntag: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <ul className="divide-y divide-border/50">
      {items.map((m) => (
        <li key={m.id} className="flex items-center gap-2 py-1.5" data-testid="setup-footage-row" data-asset-id={m.id}>
          <span className="min-w-0 flex-1 truncate text-xs text-foreground/85">{m.name}</span>
          <span className="shrink-0 text-[10px] text-foreground/40">{m.durationSeconds ? mmss(m.durationSeconds) : m.isImage ? "image" : ""}</span>
          <button type="button" className="shrink-0 text-[10px] text-foreground/40 underline hover:text-foreground/70" onClick={() => onUntag(m.id)}>
            not this
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * One performance take and its place on the song. Matching is done once, here: by the take's audio when the browser
 * can read it, or by an offset the director gives. The storyboard only ever reads the saved result.
 */
function TakeRow({
  projectId,
  take,
  sync,
  song,
  onUntag,
}: {
  projectId: string;
  take: MediaAsset;
  sync: TakeSync | null;
  song: { id: string; bucket: string; path: string } | null;
  onUntag: () => void;
}) {
  const save = useSaveTakeSync(projectId);
  const saveShows = useSetFootageShows(projectId);
  const [shows, setShows] = useState<string>(take.shows ?? "");
  const [filmedIn, setFilmedIn] = useState<string>(take.filmedIn ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [measured, setMeasured] = useState<MatchResult | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [manual, setManual] = useState<string>(sync ? String(sync.offsetSeconds) : "0");
  const [preview, setPreview] = useState<string | null>(null);
  const usable = !!sync && isUsableSync(sync);
  const qc = useQueryClient();
  const [onStudio, setOnStudio] = useState(false);
  // A measurement that arrives from outside this row (the Studio job finishing after the page stopped waiting)
  // fills the offset box, so Confirm is offered for the number that was measured.
  const autoOffset = sync && sync.status === "auto" ? sync.offsetSeconds : null;
  const autoStamp = sync?.updatedAt ?? null;
  useEffect(() => {
    if (autoOffset !== null) setManual(String(autoOffset));
  }, [autoOffset, autoStamp]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /**
   * The same measurement, on the Studio. A 4K original is too large to decode in a page, so the Studio worker takes
   * the take and the song from this project, measures, and saves the result as "measured — confirm it". $0.
   */
  const measureOnStudio = async () => {
    if (!song) {
      toast.info("Upload the song first");
      return;
    }
    setBusy("Sending this take to the Studio…");
    setOnStudio(true);
    setNote(null);
    try {
      const { data, error } = await supabase.rpc("queue_take_sync" as never, { p_project_id: projectId, p_take_asset_id: take.id, p_song_asset_id: song.id } as never);
      if (error) throw new Error(error.message);
      const jobId = String(data);
      for (let i = 0; i < 225; i++) {
        const { data: job, error: jobError } = await supabase.from("edit_renders").select("status, progress, error, settings").eq("id", jobId).maybeSingle();
        if (!alive.current) return;
        if (jobError) throw new Error(jobError.message);
        const state = studioSyncState(job as StudioSyncJob | null);
        if (state.done) {
          if (state.offsetSeconds !== null && state.ok) setManual(String(state.offsetSeconds));
          await qc.invalidateQueries({ queryKey: storyboardKeys.syncs(projectId) });
          setNote(state.note);
          return;
        }
        setBusy(state.busy);
        await new Promise((r) => setTimeout(r, 4000));
        if (!alive.current) return;
      }
      await qc.invalidateQueries({ queryKey: storyboardKeys.syncs(projectId) });
      setNote("The Studio has not finished yet. The job is still queued: reload this page later and the result will be here.");
    } catch (e) {
      setNote(message(e));
    } finally {
      if (alive.current) {
        setBusy(null);
        setOnStudio(false);
      }
    }
  };

  const match = async () => {
    if (!song) {
      toast.info("Upload the song first");
      return;
    }
    setBusy("Reading the audio of the song and the take…");
    setNote(null);
    try {
      const takeRef = { bucket: take.bucket, path: take.path }; // the file itself: a preview copy may carry no audio
      const signed = await signRefs([song, takeRef]);
      const songUrl = signed[mediaRefKey(song)];
      const takeUrl = signed[mediaRefKey(takeRef)];
      if (!songUrl || !takeUrl) throw new Error("The files could not be opened");
      const m = await matchTakeInBrowser(songUrl, takeUrl);
      if (!m) {
        setNote("The take's audio did not line up with the song anywhere. Enter the offset by hand.");
        return;
      }
      setMeasured(m);
      setManual(String(m.offsetSeconds));
      await save.mutateAsync({
        performanceAssetId: take.id,
        songAssetId: song.id,
        offsetSeconds: m.offsetSeconds,
        driftPpm: m.driftPpm,
        method: m.method,
        status: "auto",
        confidence: m.confidence,
      });
      setNote(
        isConfidentMatch(m)
          ? `Measured: ${m.confidence.windowsConsistent} of ${m.confidence.windowsTotal} parts of the take agree. Check the preview, then confirm.`
          : m.method.endsWith("_rhythm")
            ? `Measured by rhythm: ${m.confidence.rhythmWindowsConsistent ?? 0} of ${m.confidence.rhythmWindowsTotal ?? 0} parts of the take agree, good to about a frame. His voice on set covers the playback on this take — check the preview carefully before confirming.`
            : `Measured, but only ${m.confidence.windowsConsistent} of ${m.confidence.windowsTotal} parts of the take agree — check the preview carefully before confirming.`,
      );
    } catch (e) {
      if (e instanceof NoAudioError) setNote("This file has no sound the browser can read, so it cannot be matched by audio. Enter the offset by hand.");
      else if (e instanceof TooLargeError) setNote(`${e.message}. Use "Measure on the Studio", or enter the offset by hand.`);
      else setNote(message(e));
    } finally {
      setBusy(null);
    }
  };

  const saveOffset = async (status: "manual" | "confirmed") => {
    const offset = Number(manual);
    if (!Number.isFinite(offset)) {
      toast.error("The offset is a number of seconds, e.g. 0.85");
      return;
    }
    setBusy("Saving…");
    try {
      await save.mutateAsync({
        performanceAssetId: take.id,
        songAssetId: song?.id ?? null,
        offsetSeconds: offset,
        driftPpm: status === "confirmed" ? (sync?.driftPpm ?? measured?.driftPpm ?? 0) : 0,
        method: status === "confirmed" ? (sync?.method ?? "manual") : "manual",
        status,
        confidence: status === "confirmed" ? (sync?.confidence ?? measured?.confidence) : undefined,
        notes: status === "manual" ? "offset entered by hand" : null,
      });
      toast.success("Take matched to the song");
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy(null);
    }
  };

  const openPreview = async () => {
    const ref = playbackRef(take);
    const signed = await signRefs([ref]);
    setPreview(signed[mediaRefKey(ref)] ?? null);
  };

  const offsetNow = Number(manual);
  // where the take is when the song is 30 s in: a spot with singing on most songs
  const probeSong = 30;
  const probeTake = Number.isFinite(offsetNow) ? Math.max(0, probeSong - offsetNow) : 0;

  return (
    <li className="space-y-2 rounded-lg border border-border p-3" data-testid="setup-take" data-asset-id={take.id} data-synced={usable ? "true" : "false"}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm text-foreground/90">{take.name}</span>
        <span className="text-[11px] text-foreground/45">{take.durationSeconds ? mmss(take.durationSeconds) : ""}</span>
        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", usable ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300")} data-testid="setup-take-state">
          {usable ? "matched to the song" : sync ? "measured — confirm it" : "not matched yet"}
        </span>
      </div>
      {usable && sync && (
        <p className="text-[11px] text-foreground/55" data-testid="setup-take-offset">
          The take starts {Math.abs(sync.offsetSeconds).toFixed(2)} s {sync.offsetSeconds >= 0 ? "after" : "before"} the song does
          {take.durationSeconds ? ` and covers song ${mmss(Math.max(0, sync.offsetSeconds))}–${mmss(sync.offsetSeconds + take.durationSeconds)}` : ""}.
        </p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <Button size="sm" variant="outline" className="h-8 text-[11px]" disabled={!!busy} onClick={() => void match()} data-testid="setup-take-match">
          {busy && !onStudio ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null} Match by audio
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-8 text-[11px]"
          disabled={!!busy}
          onClick={() => void measureOnStudio()}
          title="For a large original the browser cannot read. The Studio worker measures the file itself. Free."
          data-testid="setup-take-studio"
        >
          {onStudio ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null} Measure on the Studio
        </Button>
        <label className="text-[10px] text-foreground/50">
          Seconds the take starts after the song
          <Input value={manual} onChange={(e) => setManual(e.target.value)} inputMode="decimal" className="mt-0.5 h-8 w-28 text-xs" data-testid="setup-take-offset-input" />
        </label>
        {sync && !usable && Number(manual) === sync.offsetSeconds ? (
          <Button size="sm" className="h-8 text-[11px]" disabled={!!busy} onClick={() => void saveOffset("confirmed")} data-testid="setup-take-confirm">
            Confirm
          </Button>
        ) : (
          <Button size="sm" className="h-8 text-[11px]" disabled={!!busy || (usable && Number(manual) === sync?.offsetSeconds)} onClick={() => void saveOffset("manual")} data-testid="setup-take-save">
            Use this offset
          </Button>
        )}
        <Button size="sm" variant="ghost" className="h-8 text-[11px]" onClick={() => void openPreview()} data-testid="setup-take-preview">
          Check it
        </Button>
        <button type="button" className="ml-auto text-[10px] text-foreground/40 underline hover:text-foreground/70" onClick={onUntag}>
          not a take
        </button>
      </div>
      <div className="space-y-1.5" data-testid="setup-take-describe">
        <p className="text-[10px] text-foreground/50">What this take shows. The treatment is written knowing it; a restaged shot keeps what he wears and replaces the place.</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[14rem] flex-1 text-[10px] text-foreground/50">
            What he wears
            <Input value={shows} onChange={(e) => setShows(e.target.value)} placeholder="e.g. black leather jacket, gold chain, dark sunglasses" className="mt-0.5 h-8 text-xs" maxLength={300} data-testid="setup-take-shows" />
          </label>
          <label className="min-w-[14rem] flex-1 text-[10px] text-foreground/50">
            Where it was filmed
            <Input value={filmedIn} onChange={(e) => setFilmedIn(e.target.value)} placeholder="e.g. waist-up against a white studio wall" className="mt-0.5 h-8 text-xs" maxLength={300} data-testid="setup-take-filmed-in" />
          </label>
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-[11px]"
            disabled={saveShows.isPending || (shows.trim() === (take.shows ?? "") && filmedIn.trim() === (take.filmedIn ?? ""))}
            onClick={() => saveShows.mutate({ assetId: take.id, shows, filmedIn }, { onSuccess: () => toast.success("Saved"), onError: (e) => toast.error(message(e)) })}
            data-testid="setup-take-shows-save"
          >
            Save
          </Button>
        </div>
      </div>
      {busy && <p className="text-[11px] text-foreground/55">{busy}</p>}
      {note && (
        <p className="text-[11px] text-amber-200/90" data-testid="setup-take-note">
          {note}
        </p>
      )}
      {preview && (
        <div className="space-y-1">
          <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
            <RangeVideo src={preview} start={probeTake} end={probeTake + 8} autoPlay showControls />
          </div>
          <p className="text-[10px] text-foreground/45">
            With this offset, this is the take at {mmss(probeSong)} of the song. Unmute it: the words should be the ones sung at {mmss(probeSong)}.
          </p>
        </div>
      )}
    </li>
  );
}
