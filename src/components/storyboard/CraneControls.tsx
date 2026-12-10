import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { signedUrl, type StorageBucket } from "@/lib/storage";
import {
  BOUNDS,
  CAMERA_ROW_EMPTY,
  CLOSE_UP_NOTE,
  EASES,
  FINISH_CHAIN,
  appliedMove,
  cameraSummary,
  hisSizeError,
  jobInputs,
  parseCrane,
  queueErrors,
  setWarning,
  subjectNote,
  withCarriedEntry,
  withInsideSet,
} from "../../../supabase/functions/_shared/crane/move";
import { ClipWithSong } from "./ClipWithSong";
import { craneJobView, MAX_MISSED_READS, nextPollMs, type CraneJobRow } from "./craneJob";

type KeyDraft = {
  frame: string;
  rise: string;
  push: string;
  side: string;
  tilt: string;
  pan: string;
  zoom: string;
  depth: string;
  ease: string;
};

type LockKeyDraft = { frame: string; x: string; y: string; follow: string; ease: string };

type Draft = {
  frames: string;
  seconds: string;
  pct: string;
  rise: string;
  push: string;
  side: string;
  tilt: string;
  pan: string;
  ease: string;
  zoomStart: string;
  zoomEnd: string;
  zoomRow: string;
  zoomCol: string;
  dollyZoom: boolean;
  closeUp: boolean;
  prow: string;
  cameraFocal: string;
  cameraHeight: string;
  cameraTilt: string;
  fgScale: string;
  fgPivotX: string;
  fgPivotY: string;
  fgPivotZ: string;
  interp: string;
  softEdge: string;
  cards: string;
  cardsDistance: string;
  fgDir: string;
  fgDistance: string;
  subjectRow: string;
  subjectCol: string;
  subjectAuto: boolean;
  lockOn: boolean;
  lockX: string;
  lockY: string;
  lockFollow: string;
  lockFrom: string;
  lockTo: string;
  lockBlendIn: string;
  lockBlendOut: string;
  lockEase: string;
  lockAngleCap: string;
  lockTargetRow: string;
  lockTargetCol: string;
  lockTargetU: string;
  lockTargetV: string;
  lockKeys: LockKeyDraft[];
  exitFrom: string;
  exitLabel: string;
  entryFromShot: string;
  entryFrames: string;
  plate: string;
  clean: string;
  layers: string;
  subject3dOn: boolean;
  subject3dId: string;
  subject3dDepth: string;
  subject3dSmooth: string;
  subject3dSetback: string;
  subject3dHead: string;
  subject3dHeadBlend: string;
  finishOn: boolean;
  finishFStop: string;
  finishWrap: string;
  finishEdgeTween: string;
  finishEdgeColour: string;
  finishEdgeChoke: string;
  finishGrain: string;
  finishVignette: string;
  finishPpm: string;
  finishSceneGain: string;
  keyframes: KeyDraft[];
};

type Subject3d = { id: string; name: string; status: string };

type OtherShot = { id: string; shot_number: number; crane_json: unknown };

const EMPTY_KEY: KeyDraft = { frame: "", rise: "", push: "", side: "", tilt: "", pan: "", zoom: "", depth: "", ease: "sine" };

function blankDraft(): Draft {
  return {
    frames: "",
    seconds: "",
    pct: "",
    rise: "",
    push: "",
    side: "",
    tilt: "",
    pan: "",
    ease: "",
    zoomStart: "",
    zoomEnd: "",
    zoomRow: "",
    zoomCol: "",
    dollyZoom: false,
    closeUp: false,
    prow: "",
    cameraFocal: "",
    cameraHeight: "",
    cameraTilt: "",
    fgScale: "",
    fgPivotX: "",
    fgPivotY: "",
    fgPivotZ: "",
    interp: "",
    softEdge: "",
    cards: "",
    cardsDistance: "",
    fgDir: "",
    fgDistance: "",
    subjectRow: "",
    subjectCol: "",
    subjectAuto: false,
    lockOn: false,
    lockX: "",
    lockY: "",
    lockFollow: "",
    lockFrom: "",
    lockTo: "",
    lockBlendIn: "",
    lockBlendOut: "",
    lockEase: "",
    lockAngleCap: "",
    lockTargetRow: "",
    lockTargetCol: "",
    lockTargetU: "",
    lockTargetV: "",
    lockKeys: [],
    exitFrom: "",
    exitLabel: "",
    entryFromShot: "",
    entryFrames: "",
    plate: "",
    clean: "",
    layers: "",
    subject3dOn: false,
    subject3dId: "",
    subject3dDepth: "",
    subject3dSmooth: "",
    subject3dSetback: "",
    subject3dHead: "",
    subject3dHeadBlend: "",
    finishOn: false,
    finishFStop: "",
    finishWrap: "",
    finishEdgeTween: "",
    finishEdgeColour: "",
    finishEdgeChoke: "",
    finishGrain: "",
    finishVignette: "",
    finishPpm: "",
    finishSceneGain: "",
    keyframes: [],
  };
}

function text(value: number | null | undefined) {
  return value === null || value === undefined ? "" : String(value);
}

function num(value: string) {
  return value.trim() === "" ? null : Number(value);
}

/**
 * The camera row and the numbers beside it go to the move rules as typed, so they are read strictly there
 * (plainNumber): "0x10" is refused, where Number() would read it as 16. An empty box is still empty.
 */
function typed(value: string) {
  return value.trim() === "" ? null : value;
}

function draftFrom(move: {
  frames: number | null;
  pct: number | null;
  rise: number | null;
  push: number | null;
  side: number | null;
  tilt: number | null;
  pan: number | null;
  ease: string | null;
  zoomStart: number | null;
  zoomEnd: number | null;
  zoomRow: number | null;
  zoomCol: number | null;
  dollyZoom: boolean;
  closeUp: boolean;
  prow: number | null;
  cameraFocal?: number | null;
  cameraHeight?: number | null;
  cameraTilt?: number | null;
  fgScale?: number | null;
  fgPivotX?: number | null;
  fgPivotY?: number | null;
  fgPivotZ?: number | null;
  interp: string | null;
  softEdge: number | null;
  cards: string | null;
  cardsDistance: number | null;
  fgDir: string | null;
  fgDistance: number | null;
  subjectRow: number | null;
  subjectCol: number | null;
  subjectAuto?: boolean;
  lockOn?: boolean;
  lockX: number | null;
  lockY: number | null;
  lockFollow: number | null;
  lockFrom: number | null;
  lockTo: number | null;
  lockBlendIn: number | null;
  lockBlendOut: number | null;
  lockEase: string | null;
  lockAngleCap?: number | null;
  lockTargetRow?: number | null;
  lockTargetCol?: number | null;
  lockTargetU?: number | null;
  lockTargetV?: number | null;
  lockKeys?: { frame: number; x: number; y: number; follow: number; ease: string }[];
  exitFrom: number | null;
  exitLabel: string | null;
  entryFromShot: string | null;
  entryFrames: number | null;
  plate: string | null;
  clean: string | null;
  layers: string | null;
  subject3dOn?: boolean;
  subject3dId?: string | null;
  subject3dDepth?: number | null;
  subject3dSmooth?: number | null;
  subject3dSetback?: number | null;
  subject3dHead?: number | null;
  subject3dHeadBlend?: number | null;
  finishOn?: boolean;
  finishFStop?: number | null;
  finishWrap?: number | null;
  finishEdgeTween?: number | null;
  finishEdgeColour?: number | null;
  finishEdgeChoke?: number | null;
  finishGrain?: number | null;
  finishVignette?: number | null;
  finishPpm?: number | null;
  finishSceneGain?: number[] | null;
  keyframes: { frame: number; rise: number; push: number; side: number; tilt: number; pan: number; zoom: number | null; depth?: number | null; ease: string }[];
}): Draft {
  const frames = text(move.frames);
  const n = Number(frames);
  return {
    frames,
    seconds: frames !== "" && Number.isFinite(n) ? String(Math.round((n / 24) * 100) / 100) : "",
    pct: text(move.pct),
    rise: text(move.rise),
    push: text(move.push),
    side: text(move.side),
    tilt: text(move.tilt),
    pan: text(move.pan),
    ease: move.ease ?? "",
    zoomStart: text(move.zoomStart),
    zoomEnd: text(move.zoomEnd),
    zoomRow: text(move.zoomRow),
    zoomCol: text(move.zoomCol),
    dollyZoom: move.dollyZoom,
    closeUp: move.closeUp,
    prow: text(move.prow),
    cameraFocal: text(move.cameraFocal),
    cameraHeight: text(move.cameraHeight),
    cameraTilt: text(move.cameraTilt),
    fgScale: text(move.fgScale),
    fgPivotX: text(move.fgPivotX),
    fgPivotY: text(move.fgPivotY),
    fgPivotZ: text(move.fgPivotZ),
    interp: move.interp ?? "",
    softEdge: text(move.softEdge),
    cards: move.cards ?? "",
    cardsDistance: text(move.cardsDistance),
    fgDir: move.fgDir ?? "",
    fgDistance: text(move.fgDistance),
    subjectRow: text(move.subjectRow),
    subjectCol: text(move.subjectCol),
    subjectAuto: move.subjectAuto === true,
    lockOn: move.lockOn === true,
    lockX: text(move.lockX),
    lockY: text(move.lockY),
    lockFollow: text(move.lockFollow),
    lockFrom: text(move.lockFrom),
    lockTo: text(move.lockTo),
    lockBlendIn: text(move.lockBlendIn),
    lockBlendOut: text(move.lockBlendOut),
    lockEase: move.lockEase ?? "",
    lockAngleCap: text(move.lockAngleCap),
    lockTargetRow: text(move.lockTargetRow),
    lockTargetCol: text(move.lockTargetCol),
    lockTargetU: text(move.lockTargetU),
    lockTargetV: text(move.lockTargetV),
    lockKeys: (move.lockKeys ?? []).map((key) => ({ frame: text(key.frame), x: text(key.x), y: text(key.y), follow: text(key.follow), ease: key.ease || "linear" })),
    exitFrom: text(move.exitFrom),
    exitLabel: move.exitLabel ?? "",
    entryFromShot: move.entryFromShot ?? "",
    entryFrames: text(move.entryFrames),
    plate: move.plate ?? "",
    clean: move.clean ?? "",
    layers: move.layers ?? "",
    subject3dOn: move.subject3dOn === true,
    subject3dId: move.subject3dId ?? "",
    subject3dDepth: text(move.subject3dDepth),
    subject3dSmooth: text(move.subject3dSmooth),
    subject3dSetback: text(move.subject3dSetback),
    subject3dHead: text(move.subject3dHead),
    subject3dHeadBlend: text(move.subject3dHeadBlend),
    finishOn: move.finishOn === true,
    finishFStop: text(move.finishFStop),
    finishWrap: text(move.finishWrap),
    finishEdgeTween: text(move.finishEdgeTween),
    finishEdgeColour: text(move.finishEdgeColour),
    finishEdgeChoke: text(move.finishEdgeChoke),
    finishGrain: text(move.finishGrain),
    finishVignette: text(move.finishVignette),
    finishPpm: text(move.finishPpm),
    finishSceneGain: Array.isArray(move.finishSceneGain) ? move.finishSceneGain.join(", ") : "",
    keyframes: (move.keyframes ?? []).map((k) => ({
      frame: text(k.frame),
      rise: text(k.rise),
      push: text(k.push),
      side: text(k.side),
      tilt: text(k.tilt),
      pan: text(k.pan),
      zoom: text(k.zoom),
      depth: text(k.depth),
      ease: k.ease || "sine",
    })),
  };
}

function rawFrom(draft: Draft) {
  return {
    frames: num(draft.frames),
    pct: num(draft.pct),
    rise: num(draft.rise),
    push: num(draft.push),
    side: num(draft.side),
    tilt: num(draft.tilt),
    pan: num(draft.pan),
    ease: draft.ease || null,
    zoomStart: num(draft.zoomStart),
    zoomEnd: num(draft.zoomEnd),
    zoomRow: num(draft.zoomRow),
    zoomCol: num(draft.zoomCol),
    dollyZoom: draft.dollyZoom,
    closeUp: draft.closeUp,
    prow: typed(draft.prow),
    cameraFocal: typed(draft.cameraFocal),
    cameraHeight: typed(draft.cameraHeight),
    cameraTilt: typed(draft.cameraTilt),
    fgScale: typed(draft.fgScale),
    fgPivotX: typed(draft.fgPivotX),
    fgPivotY: typed(draft.fgPivotY),
    fgPivotZ: typed(draft.fgPivotZ),
    interp: draft.interp || null,
    softEdge: num(draft.softEdge),
    cards: draft.cards,
    cardsDistance: num(draft.cardsDistance),
    fgDir: draft.fgDir,
    fgDistance: num(draft.fgDistance),
    subjectRow: num(draft.subjectRow),
    subjectCol: num(draft.subjectCol),
    subjectAuto: draft.subjectAuto,
    lockOn: draft.lockOn,
    lockX: num(draft.lockX),
    lockY: num(draft.lockY),
    lockFollow: num(draft.lockFollow),
    lockFrom: num(draft.lockFrom),
    lockTo: num(draft.lockTo),
    lockBlendIn: num(draft.lockBlendIn),
    lockBlendOut: num(draft.lockBlendOut),
    lockEase: draft.lockEase || null,
    lockAngleCap: num(draft.lockAngleCap),
    lockTargetRow: num(draft.lockTargetRow),
    lockTargetCol: num(draft.lockTargetCol),
    lockTargetU: num(draft.lockTargetU),
    lockTargetV: num(draft.lockTargetV),
    lockKeys: draft.lockKeys.map((key) => ({ frame: num(key.frame), x: num(key.x), y: num(key.y), follow: num(key.follow), ease: key.ease || "linear" })),
    exitFrom: num(draft.exitFrom),
    exitLabel: draft.exitLabel,
    entryFromShot: draft.entryFromShot,
    entryFrames: num(draft.entryFrames),
    plate: draft.plate,
    clean: draft.clean,
    layers: draft.layers,
    subject3dOn: draft.subject3dOn,
    subject3dId: draft.subject3dId,
    subject3dDepth: num(draft.subject3dDepth),
    subject3dSmooth: num(draft.subject3dSmooth),
    subject3dSetback: num(draft.subject3dSetback),
    subject3dHead: num(draft.subject3dHead),
    subject3dHeadBlend: num(draft.subject3dHeadBlend),
    finishOn: draft.finishOn,
    finishFStop: num(draft.finishFStop),
    finishWrap: num(draft.finishWrap),
    finishEdgeTween: num(draft.finishEdgeTween),
    finishEdgeColour: num(draft.finishEdgeColour),
    finishEdgeChoke: num(draft.finishEdgeChoke),
    finishGrain: num(draft.finishGrain),
    finishVignette: num(draft.finishVignette),
    finishPpm: num(draft.finishPpm),
    finishSceneGain: draft.finishSceneGain,
    keyframes: draft.keyframes.map((k) => ({
      frame: num(k.frame),
      rise: num(k.rise),
      push: num(k.push),
      side: num(k.side),
      tilt: num(k.tilt),
      pan: num(k.pan),
      zoom: num(k.zoom),
      depth: num(k.depth),
      ease: k.ease || "sine",
    })),
  };
}

function Field({
  label,
  value,
  onChange,
  min,
  max,
  step,
  testId,
  note,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min: number;
  max: number;
  step: number;
  testId: string;
  note?: string;
}) {
  return (
    <label className="block min-w-0 space-y-1 text-[11px]">
      <span className="uppercase tracking-wide text-foreground/50">{label}</span>
      {/* In a narrow column the box drops under the slider. Side by side they covered the next field. */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="range"
          className="min-w-0 flex-1 basis-16"
          min={min}
          max={max}
          step={step}
          value={value === "" ? min : Number(value)}
          aria-label={`${label} slider`}
          onChange={(e) => onChange(e.target.value)}
        />
        <input
          className="h-8 w-20 shrink-0 rounded-md border border-border bg-background/60 px-2 text-xs"
          value={value}
          aria-label={label}
          data-testid={testId}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
      {note && <span className="block text-foreground/55">{note}</span>}
    </label>
  );
}

/** A number typed in a box, with no slider: these are measured numbers, not something to drag. Empty stays empty. */
function NumberBox({ label, value, onChange, testId, note }: { label: string; value: string; onChange: (value: string) => void; testId: string; note?: string }) {
  return (
    <label className="block min-w-0 space-y-1 text-[11px]">
      <span className="uppercase tracking-wide text-foreground/50">{label}</span>
      <input
        className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs"
        value={value}
        inputMode="decimal"
        aria-label={label}
        data-testid={testId}
        onChange={(e) => onChange(e.target.value)}
      />
      {note && <span className="block text-foreground/55">{note}</span>}
    </label>
  );
}

/**
 * This shot's crane. Starts blank. A deep push to a close-up is a target, not a warning.
 */
export function CraneControls({
  projectId,
  shotId,
  songUrl,
  songStart,
}: {
  projectId: string;
  shotId: string;
  /** The song's address and where this shot starts on it, so a finished draft plays with the song under it. */
  songUrl?: string;
  songStart?: number;
}) {
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [others, setOthers] = useState<OtherShot[]>([]);
  const [subjects, setSubjects] = useState<Subject3d[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [clip, setClip] = useState<string | null>(null);
  const generation = useRef(0);
  const watching = useRef<string | null>(null);
  const jobBox = useRef<{
    show: (row: CraneJobRow | null, found: boolean, mine: () => boolean) => Promise<string | null>;
    watch: (jobId: string) => Promise<void>;
  }>({
    show: async () => null,
    watch: async () => {},
  });

  useEffect(() => {
    const mine = ++generation.current;
    void (async () => {
      const { data, error } = await supabase.from("shots").select("crane_json").eq("id", shotId).maybeSingle();
      if (generation.current !== mine) return;
      if (error) {
        setNote(error.message);
        return;
      }
      if (data?.crane_json) setDraft(draftFrom(parseCrane(data.crane_json).move));
      const listed = await supabase.from("shots").select("id, shot_number, crane_json").eq("project_id", projectId);
      if (generation.current !== mine || listed.error) return;
      setOthers(
        (listed.data ?? [])
          .filter((row) => row.id !== shotId && row.crane_json)
          .map((row) => ({ id: row.id, shot_number: row.shot_number, crane_json: row.crane_json })),
      );
      // The project's front-view reliefs (table subjects_3d), built on Setup. The table is newer than the generated types.
      const built = await supabase.from("subjects_3d" as never).select("id, name, status, created_at").eq("project_id", projectId);
      if (generation.current !== mine || built.error) return;
      const rows = ((built.data ?? []) as unknown as (Subject3d & { created_at?: string })[]).filter((row) => row.status === "ready" && typeof row.name === "string");
      setSubjects(rows.sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""))));
    })();
    // This shot's latest crane job: its file when it is done, a watch when it is still going. A page that was
    // closed during a render, or a render longer than the page waited, is picked up here.
    setClip(null);
    watching.current = null;
    void (async () => {
      try {
        const last = await supabase
          .from("edit_renders")
          .select("id, status, output_bucket, output_path, error, created_at, settings")
          .eq("project_id", projectId)
          .eq("job_kind", "blender")
          .eq("settings->>shot_id", shotId)
          .eq("settings->>method_id", "meditate-crane")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (generation.current !== mine || watching.current !== null || last.error || !last.data) return;
        const stillOpening = () => generation.current === mine && watching.current === null;
        const running = await jobBox.current.show(last.data as CraneJobRow, true, stillOpening);
        if (running && stillOpening()) void jobBox.current.watch(running);
      } catch {
        // the last job is a convenience; the box works without it
      }
    })();
    return () => {
      generation.current += 1;
    };
  }, [projectId, shotId]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function setFrames(frames: string) {
    const n = Number(frames);
    setDraft((prev) => ({
      ...prev,
      frames,
      seconds: frames.trim() !== "" && Number.isFinite(n) ? String(Math.round((n / 24) * 100) / 100) : "",
    }));
  }

  function setSeconds(seconds: string) {
    const n = Number(seconds);
    setDraft((prev) => ({
      ...prev,
      seconds,
      frames: seconds.trim() !== "" && Number.isFinite(n) ? String(Math.round(n * 24)) : "",
    }));
  }

  function applySwitch(next: Draft) {
    const parsed = parseCrane(rawFrom(next));
    setDraft(draftFrom(appliedMove(parsed.move)));
    if (!parsed.ok) setNote(parsed.errors.join("; "));
  }

  async function copyFrom(id: string) {
    if (!id) return;
    const { data, error } = await supabase.from("shots").select("crane_json").eq("id", id).maybeSingle();
    if (error) {
      setNote(error.message);
      return;
    }
    if (!data?.crane_json) {
      setNote("That shot has no crane move yet.");
      return;
    }
    setDraft(draftFrom(parseCrane(data.crane_json).move));
    setNote("Copied this shot's move. It is not a preset. Save it here if you want to keep it.");
  }

  function currentMove() {
    const parsed = parseCrane(rawFrom(draft));
    if (!parsed.ok) return { error: parsed.errors.join("; "), move: null };
    return { error: null, move: appliedMove(parsed.move) };
  }

  async function save() {
    const ready = currentMove();
    if (!ready.move) {
      setNote(ready.error);
      return;
    }
    const { error } = await supabase.from("shots").update({ crane_json: ready.move }).eq("id", shotId);
    setNote(error ? error.message : "Saved on this shot.");
  }

  /**
   * Put a job's state on the box. Answers the job id when it is still going. `mine` says whether the caller is
   * still the one this box listens to: it is asked again after the link is signed, because another job can be
   * queued, or another shot opened, while that waits.
   */
  async function show(row: CraneJobRow | null, found: boolean, mine: () => boolean): Promise<string | null> {
    const view = craneJobView(row, found);
    if (view.kind === "ready") {
      let url: string;
      try {
        url = await signedUrl(view.bucket as StorageBucket, view.path);
      } catch (e) {
        if (mine()) setNote(`The render is done, but its file could not be opened: ${e instanceof Error ? e.message : String(e)}`);
        return null;
      }
      if (!mine()) return null;
      setClip(url);
      setNote(view.note);
    } else if (view.kind === "failed") {
      setNote(view.note);
    } else if (view.kind === "waiting") {
      if (found) setNote(view.note);
      return view.jobId;
    }
    return null;
  }

  /** Watch one job to its end. Only the newest watch writes to the box. */
  async function watch(jobId: string) {
    const generationAtStart = generation.current;
    watching.current = jobId;
    const mine = () => generation.current === generationAtStart && watching.current === jobId;
    const started = Date.now();
    let misses = 0;
    for (;;) {
      const wait = nextPollMs(Date.now() - started);
      if (wait === null) {
        setNote("Still rendering after three hours. Open this shot again to see it when it is done.");
        return;
      }
      await new Promise((r) => setTimeout(r, wait));
      if (!mine()) return;
      let read: { data: unknown; error: { message: string } | null };
      try {
        read = await supabase
          .from("edit_renders")
          .select("id, status, output_bucket, output_path, error, settings")
          .eq("id", jobId)
          .maybeSingle();
      } catch (e) {
        read = { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
      }
      if (!mine()) return;
      if (read.error) {
        // a dropped connection or a sleeping laptop is not the end of a render: ask again, and give up only after
        // several misses in a row
        misses += 1;
        if (misses >= MAX_MISSED_READS) {
          setNote(`Lost touch with the job (${read.error.message}). Open this shot again to see it when it is done.`);
          return;
        }
        continue;
      }
      misses = 0;
      if (!read.data) {
        setNote("That job is no longer in the queue.");
        return;
      }
      if (!(await show(read.data as CraneJobRow, false, mine))) return;
    }
  }

  // the opening effect reaches the two functions above through a ref, so it runs once per shot and not per render
  jobBox.current = { show, watch };

  async function queue(preview: boolean) {
    const ready = currentMove();
    if (!ready.move) {
      setNote(ready.error);
      return;
    }
    const problems = queueErrors(ready.move, { preview });
    if (problems.length) {
      setNote(problems.join("; "));
      return;
    }
    setSending(true);
    // from here the box belongs to the job being queued: an older job that finishes during the save does not
    // put its clip back
    watching.current = "queuing";
    setClip(null);
    try {
      const { error: saveError } = await supabase.from("shots").update({ crane_json: ready.move }).eq("id", shotId);
      if (saveError) throw new Error(saveError.message);
      const { data, error } = await supabase.rpc("queue_blender_job", {
        p_project_id: projectId,
        p_shot_id: shotId,
        p_method_id: "meditate-crane",
        p_preflight: { acknowledged: true, expectedUsd: 0, preview },
        p_inputs: jobInputs(ready.move, { preview }),
      });
      if (error) throw new Error(error.message);
      const jobId = String(data);
      setNote(preview
        ? `Preview queued. Job ${jobId}. 540×960, every frame, 24 fps. $0.`
        : `Full render queued. Job ${jobId}. One frame at a time. $0.`);
      void watch(jobId);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  const read = parseCrane(rawFrom(draft));
  const leaves = setWarning(read.move);
  const missingHim = subjectNote(read.move);

  return (
    <div className="space-y-3" data-testid="crane-controls">
      <p className="text-[11px] leading-snug text-foreground/70" data-testid="crane-close-up-note">
        {CLOSE_UP_NOTE}
      </p>
      {missingHim && <p className="text-[11px] leading-snug text-foreground/70" data-testid="crane-subject-note">{missingHim}</p>}
      {leaves && <p className="text-[11px] leading-snug text-foreground/80" data-testid="crane-set-warning">{leaves}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-[11px]">
          <span className="uppercase tracking-wide text-foreground/50">Plate still, under the Studio root</span>
          <input className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs" value={draft.plate} aria-label="Plate still, under the Studio root" data-testid="crane-plate" onChange={(e) => set("plate", e.target.value)} />
        </label>
        <label className="block space-y-1 text-[11px]">
          <span className="uppercase tracking-wide text-foreground/50">Clean plate, under the Studio root</span>
          <input className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs" value={draft.clean} aria-label="Clean plate, under the Studio root" data-testid="crane-clean" onChange={(e) => set("clean", e.target.value)} />
        </label>
        <label className="block space-y-1 text-[11px] sm:col-span-2">
          <span className="uppercase tracking-wide text-foreground/50">Layers folder on the Studio</span>
          <input className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs" value={draft.layers} aria-label="Layers folder on the Studio" data-testid="crane-layers" onChange={(e) => set("layers", e.target.value)} />
        </label>
        <Field label="Rise, metres" value={draft.rise} onChange={(v) => set("rise", v)} min={BOUNDS.rise[0]} max={BOUNDS.rise[1]} step={0.01} testId="crane-rise" />
        <Field label="Push, metres" value={draft.push} onChange={(v) => set("push", v)} min={BOUNDS.push[0]} max={BOUNDS.push[1]} step={0.01} testId="crane-push" />
        <Field label="Side, metres" value={draft.side} onChange={(v) => set("side", v)} min={BOUNDS.side[0]} max={BOUNDS.side[1]} step={0.01} testId="crane-side" />
        <Field label="Tilt, degrees" value={draft.tilt} onChange={(v) => set("tilt", v)} min={BOUNDS.tilt[0]} max={BOUNDS.tilt[1]} step={0.1} testId="crane-tilt" />
        <Field label="Pan, degrees" value={draft.pan} onChange={(v) => set("pan", v)} min={BOUNDS.pan[0]} max={BOUNDS.pan[1]} step={0.1} testId="crane-pan" />
        <label className="block space-y-1 text-[11px]">
          <span className="uppercase tracking-wide text-foreground/50">Easing</span>
          <select className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs" value={draft.ease} aria-label="Easing" data-testid="crane-ease" onChange={(e) => set("ease", e.target.value)}>
            <option value="">Choose an easing</option>
            {EASES.map((ease: string) => (
              <option key={ease} value={ease}>{ease}</option>
            ))}
          </select>
          <span className="block text-foreground/55">Sine and linear go out as the single-move flags. Ease-in, ease-out, cubic, and snap go out as keyframe letters. If the script on the Studio does not know a letter, the job fails and says so.</span>
        </label>
        <Field label="Length, frames" value={draft.frames} onChange={setFrames} min={BOUNDS.frames[0]} max={BOUNDS.frames[1]} step={1} testId="crane-frames" />
        <label className="block space-y-1 text-[11px]">
          <span className="uppercase tracking-wide text-foreground/50">Length, seconds at 24 fps</span>
          <input className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs" value={draft.seconds} aria-label="Length, seconds at 24 fps" data-testid="crane-seconds" onChange={(e) => setSeconds(e.target.value)} />
        </label>
        <Field
          label="Picture size, percent"
          value={draft.pct}
          onChange={(v) => set("pct", v)}
          min={BOUNDS.pct[0]}
          max={BOUNDS.pct[1]}
          step={1}
          testId="crane-pct"
          note="200 is 4K. Past 200 the picture is larger than the plate and can look soft. That is allowed."
        />
      </div>
      <div className="space-y-2 rounded-md border border-border/60 p-2">
        <p className="text-[11px] uppercase tracking-wide text-foreground/50">Lens</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Zoom at the start" value={draft.zoomStart} onChange={(v) => set("zoomStart", v)} min={BOUNDS.zoom[0]} max={BOUNDS.zoom[1]} step={0.01} testId="crane-zoom-start" />
          <Field label="Zoom at the end" value={draft.zoomEnd} onChange={(v) => set("zoomEnd", v)} min={BOUNDS.zoom[0]} max={BOUNDS.zoom[1]} step={0.01} testId="crane-zoom-end" />
          <Field label="Zoom aim row" value={draft.zoomRow} onChange={(v) => set("zoomRow", v)} min={BOUNDS.zoom_row[0]} max={BOUNDS.zoom_row[1]} step={1} testId="crane-zoom-row" />
          <Field label="Zoom aim column" value={draft.zoomCol} onChange={(v) => set("zoomCol", v)} min={BOUNDS.zoom_col[0]} max={BOUNDS.zoom_col[1]} step={1} testId="crane-zoom-col" />
        </div>
        <label className="flex items-center gap-2 text-[11px]">
          <input type="checkbox" checked={draft.dollyZoom} data-testid="crane-dolly" onChange={(e) => applySwitch({ ...draft, dollyZoom: e.target.checked, closeUp: e.target.checked ? false : draft.closeUp })} />
          Dolly zoom. The lens changes with the push. Fills an empty end zoom. Does not shrink a move you already set.
        </label>
        <label className="block space-y-1 text-[11px] sm:col-span-2">
          <span className="uppercase tracking-wide text-foreground/50">His card folder, under the Studio root</span>
          <input className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs" value={draft.fgDir} aria-label="His card folder, under the Studio root" data-testid="crane-fg" onChange={(e) => set("fgDir", e.target.value)} />
          <span className="block text-foreground/55">The folder of his foreground frames. Without it the render is the set only, and he is not in the picture.</span>
        </label>
        <Field label="How far he sits, metres" value={draft.fgDistance} onChange={(v) => set("fgDistance", v)} min={BOUNDS.fg_distance[0]} max={BOUNDS.fg_distance[1]} step={0.01} testId="crane-fg-distance" />
        <Field label="His row, plate pixels from the top" value={draft.subjectRow} onChange={(v) => set("subjectRow", v)} min={BOUNDS.zoom_row[0]} max={BOUNDS.zoom_row[1]} step={1} testId="crane-subject-row" note="Same grid as the zoom aim. The 6547 plate is 2160 wide by 3840 tall." />
        <Field label="His column, plate pixels from the left" value={draft.subjectCol} onChange={(v) => set("subjectCol", v)} min={BOUNDS.zoom_col[0]} max={BOUNDS.zoom_col[1]} step={1} testId="crane-subject-col" />
        <label className="flex items-center gap-2 text-[11px]">
          <input
            type="checkbox"
            checked={draft.closeUp}
            data-testid="crane-close-up"
            onChange={(e) => applySwitch({ ...draft, closeUp: e.target.checked, dollyZoom: e.target.checked ? false : draft.dollyZoom })}
          />
          Mark this shot as a close-up. Does not set a push, a zoom, or an aim.
        </label>
        <label className="flex items-center gap-2 text-[11px]">
          <input type="checkbox" checked={draft.subjectAuto} data-testid="crane-subject-auto" onChange={(e) => set("subjectAuto", e.target.checked)} />
          Measure his face on the card when the job runs. The centre of the face is the point. Does not aim unless the aim lock is on.
        </label>
        <Button type="button" size="sm" variant="ghost" data-testid="crane-inside" onClick={() => {
          const fit = withInsideSet(parseCrane(rawFrom(draft)).move);
          setNote(fit.insideReport ?? null);
        }}>
          Show what would keep this inside the set
        </Button>
      </div>
      <div className="space-y-2 rounded-md border border-border/60 p-2" data-testid="crane-subject3d">
        <p className="text-[11px] uppercase tracking-wide text-foreground/50">Front-view relief, optional</p>
        <p className="text-[11px] text-foreground/55">Off unless you turn it on. It lays his front take on the depth measured from his own takes, so a camera moving near the front view sees depth in him and not a flat card. His pixels are not redrawn, and the first frame is the same picture. It does not frame him or move the camera.</p>
        <p className="text-[11px] text-foreground/55" data-testid="crane-subject3d-limit">His front take with depth. Not a full 3D model: there is nothing of his sides or back, so the camera cannot go around him. On Meditate B1 it held to about 12° of sideways travel and his robe smeared from about 17°.</p>
        <label className="flex items-center gap-2 text-[11px]">
          <input type="checkbox" checked={draft.subject3dOn} data-testid="crane-subject3d-on" onChange={(e) => set("subject3dOn", e.target.checked)} />
          Use a front-view relief on this shot
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] text-foreground/60">Which one</span>
          <select
            className="h-9 w-full rounded-md border border-border bg-background/60 px-2 text-sm"
            value={draft.subject3dId}
            data-testid="crane-subject3d-id"
            onChange={(e) => set("subject3dId", e.target.value)}
          >
            <option value="">None picked</option>
            {draft.subject3dId && !subjects.some((row) => row.id === draft.subject3dId) && <option value={draft.subject3dId}>Saved on this shot (not in the list of ready ones)</option>}
            {subjects.map((row) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </select>
          {subjects.length === 0 && <span className="block text-[11px] text-foreground/50">None is built yet. Build one on the Setup page, under Front-view relief.</span>}
        </label>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Depth" value={draft.subject3dDepth} onChange={(v) => set("subject3dDepth", v)} min={BOUNDS.relief_depth[0]} max={BOUNDS.relief_depth[1]} step={0.05} testId="crane-subject3d-depth" note="0 is the flat card. 1 is as measured. Empty means 1. A keyframe can carry its own." />
          <Field label="Smoothing" value={draft.subject3dSmooth} onChange={(v) => set("subject3dSmooth", v)} min={BOUNDS.relief_smooth[0]} max={BOUNDS.relief_smooth[1]} step={0.002} testId="crane-subject3d-smooth" note="A share of his height. More is softer between his hands and his chest. Empty means 0.012." />
          <Field label="Shins behind the card, metres" value={draft.subject3dSetback} onChange={(v) => set("subject3dSetback", v)} min={BOUNDS.relief_setback[0]} max={BOUNDS.relief_setback[1]} step={0.01} testId="crane-subject3d-setback" note="Empty means 0.08." />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="His head is flat down to" value={draft.subject3dHead} onChange={(v) => set("subject3dHead", v)} min={BOUNDS.relief_head[0]} max={BOUNDS.relief_head[1]} step={0.01} testId="crane-subject3d-head" note="A share of his height from the top. His head is held as one flat plane so a close camera cannot bend his face. Empty finds his chin on this shot's frames. 0 leaves his head rounded." />
          <Field label="Head eases into his chest over" value={draft.subject3dHeadBlend} onChange={(v) => set("subject3dHeadBlend", v)} min={BOUNDS.relief_head_blend[0]} max={BOUNDS.relief_head_blend[1]} step={0.01} testId="crane-subject3d-head-blend" note="A share of his height. Empty means 0.16. Shorter squeezes his collar when the camera is above him." />
        </div>
      </div>
      <div className="space-y-2 rounded-md border border-border/60 p-2" data-testid="crane-finish">
        <p className="text-[11px] uppercase tracking-wide text-foreground/50">Finish, optional</p>
        <p className="text-[11px] text-foreground/55">Off unless you turn it on. On a full render it brings the scene to his white, blurs the scene with the lens of the phone that shot him, cleans his outline, darkens the corners a little, and adds one film grain. His pixels are not redrawn and no gain is put on his colour; the corner darkening and the grain cover the whole picture, him included. A preview stays unfinished. The file is silent. This is the finish step only: it does not relight or grade him.</p>
        <label className="flex items-center gap-2 text-[11px]">
          <input type="checkbox" checked={draft.finishOn} data-testid="crane-finish-on" onChange={(e) => set("finishOn", e.target.checked)} />
          Finish the full render of this shot
        </label>
        <details className="text-[11px]">
          <summary className="cursor-pointer text-foreground/60">The finish's numbers (empty = as the Meditate chain ran it)</summary>
          <div className="mt-2 grid grid-cols-4 gap-2">
            <Field label="Lens f-stop" value={draft.finishFStop} onChange={(v) => set("finishFStop", v)} min={BOUNDS.finish_f_stop[0]} max={BOUNDS.finish_f_stop[1]} step={0.5} testId="crane-finish-f-stop" note={`Empty means ${FINISH_CHAIN.f_stop}. A lens zoom is counted by the tool: do not divide this by the zoom. The blur has a ceiling, so a close, zoomed frame gets less than the lens asks; the job log says on how many frames.`} />
            <Field label="Film grain" value={draft.finishGrain} onChange={(v) => set("finishGrain", v)} min={BOUNDS.finish_grain[0]} max={BOUNDS.finish_grain[1]} step={0.1} testId="crane-finish-grain" note={`Empty means ${FINISH_CHAIN.grain}, his take's own reading. 0 is none.`} />
            <Field label="Vignette" value={draft.finishVignette} onChange={(v) => set("finishVignette", v)} min={BOUNDS.finish_vignette[0]} max={BOUNDS.finish_vignette[1]} step={0.01} testId="crane-finish-vignette" note={`Empty means ${FINISH_CHAIN.vignette}. It darkens the corners of the whole picture, him included. 0 is none.`} />
            <Field label="Light wrap on his outline" value={draft.finishWrap} onChange={(v) => set("finishWrap", v)} min={BOUNDS.finish_wrap[0]} max={BOUNDS.finish_wrap[1]} step={0.01} testId="crane-finish-wrap" note={`Empty means ${FINISH_CHAIN.wrap}. More than that gave a pale rim.`} />
            <Field label="Outline blend, pixels" value={draft.finishEdgeTween} onChange={(v) => set("finishEdgeTween", v)} min={BOUNDS.finish_edge_tween[0]} max={BOUNDS.finish_edge_tween[1]} step={1} testId="crane-finish-edge-tween" note={`Empty means ${FINISH_CHAIN.edge_tween}.`} />
            <Field label="Outline colour from inside, pixels" value={draft.finishEdgeColour} onChange={(v) => set("finishEdgeColour", v)} min={BOUNDS.finish_edge_colour[0]} max={BOUNDS.finish_edge_colour[1]} step={0.5} testId="crane-finish-edge-colour" note={`Empty means ${FINISH_CHAIN.edge_colour}.`} />
            <Field label="Outline choke" value={draft.finishEdgeChoke} onChange={(v) => set("finishEdgeChoke", v)} min={BOUNDS.finish_edge_choke[0]} max={BOUNDS.finish_edge_choke[1]} step={0.01} testId="crane-finish-edge-choke" note={`Empty means ${FINISH_CHAIN.edge_choke}.`} />
            <Field label="His take's pixels per metre" value={draft.finishPpm} onChange={(v) => set("finishPpm", v)} min={BOUNDS.finish_ppm[0]} max={BOUNDS.finish_ppm[1]} step={10} testId="crane-finish-ppm" note={`Empty means ${FINISH_CHAIN.ppm}, read at his face on camera 6547. Another camera needs its own.`} />
          </div>
          <label className="mt-2 block space-y-1">
            <span className="text-[11px] text-foreground/60">Scene to his white: red, green, blue gains</span>
            <input className="h-9 w-full rounded-md border border-border bg-background/60 px-2 text-sm" value={draft.finishSceneGain} placeholder={FINISH_CHAIN.scene_gain_rgb.join(", ")} data-testid="crane-finish-scene-gain" onChange={(e) => set("finishSceneGain", e.target.value)} />
            <span className="block text-[11px] text-foreground/50">Empty means {FINISH_CHAIN.scene_gain_rgb.join(", ")}: the terrace's white brought to his white pillow.</span>
          </label>
        </details>
      </div>
      <div className="space-y-2 rounded-md border border-border/60 p-2">
        <p className="text-[11px] uppercase tracking-wide text-foreground/50">Aim lock, optional</p>
        <p className="text-[11px] text-foreground/55">Off unless you turn it on. It does not change your keyframes or your zoom. 0 follow, or a frame outside the range, lets the camera go past him.</p>
        <label className="flex items-center gap-2 text-[11px]">
          <input type="checkbox" checked={draft.lockOn} data-testid="crane-lock" onChange={(e) => set("lockOn", e.target.checked)} />
          Hold a point while this is on
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Target across, 0 to 1" value={draft.lockX} onChange={(v) => set("lockX", v)} min={0} max={1} step={0.01} testId="crane-lock-x" />
          <Field label="Target down, 0 to 1" value={draft.lockY} onChange={(v) => set("lockY", v)} min={0} max={1} step={0.01} testId="crane-lock-y" />
          <Field label="Follow, 0 to 100" value={draft.lockFollow} onChange={(v) => set("lockFollow", v)} min={0} max={100} step={1} testId="crane-lock-follow" />
          <Field label="Lock from frame" value={draft.lockFrom} onChange={(v) => set("lockFrom", v)} min={BOUNDS.frames[0]} max={BOUNDS.frames[1]} step={1} testId="crane-lock-from" />
          <Field label="Lock until frame" value={draft.lockTo} onChange={(v) => set("lockTo", v)} min={BOUNDS.frames[0]} max={BOUNDS.frames[1]} step={1} testId="crane-lock-to" />
          <Field label="Blend in, frames" value={draft.lockBlendIn} onChange={(v) => set("lockBlendIn", v)} min={0} max={BOUNDS.frames[1]} step={1} testId="crane-blend-in" note="Empty is 24 frames. The aim slerps, easing in and out, from where this frame already puts the point. 0 snaps." />
          <Field label="Blend out, frames" value={draft.lockBlendOut} onChange={(v) => set("lockBlendOut", v)} min={0} max={BOUNDS.frames[1]} step={1} testId="crane-blend-out" note="Empty holds through the last lock frame. 0 snaps off." />
          <Field label="Turn cap" value={draft.lockAngleCap} onChange={(v) => set("lockAngleCap", v)} min={0} max={BOUNDS.angle_cap[1]} step={0.1} testId="crane-angle-cap" note="Empty is off. The blend then finishes on its own frame count. Set this to limit the aim's turn to that many times the move's own per-frame turn." />
          <Field label="Lock point row" value={draft.lockTargetRow} onChange={(v) => set("lockTargetRow", v)} min={BOUNDS.zoom_row[0]} max={BOUNDS.zoom_row[1]} step={1} testId="crane-lock-target-row" note="Optional. Plate pixels from the top. With the column, this is the point the lock holds. The face is used when both are empty." />
          <Field label="Lock point column" value={draft.lockTargetCol} onChange={(v) => set("lockTargetCol", v)} min={BOUNDS.zoom_col[0]} max={BOUNDS.zoom_col[1]} step={1} testId="crane-lock-target-col" />
          <Field label="Lock point across the card" value={draft.lockTargetU} onChange={(v) => set("lockTargetU", v)} min={0} max={1} step={0.01} testId="crane-lock-target-u" note="Optional. 0 to 1 across the card, used when the row and column are empty." />
          <Field label="Lock point down the card" value={draft.lockTargetV} onChange={(v) => set("lockTargetV", v)} min={0} max={1} step={0.01} testId="crane-lock-target-v" note="Optional. 0 at the top of the card, 1 at the bottom." />
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={() => set("lockKeys", [...draft.lockKeys, { frame: "", x: "", y: "", follow: "", ease: "linear" }])}>Add an aim key</Button>
        {draft.lockKeys.map((key, index) => (
          <div key={index} className="grid grid-cols-5 gap-1">
            {(["frame", "x", "y", "follow"] as const).map((field) => (
              <input key={field} className="h-8 rounded-md border border-border bg-background/60 px-2 text-xs" value={key[field]} aria-label={`Aim key ${index + 1} ${field}`} placeholder={field} onChange={(e) => {
                const lockKeys = draft.lockKeys.slice();
                lockKeys[index] = { ...key, [field]: e.target.value };
                set("lockKeys", lockKeys);
              }} />
            ))}
            <select className="h-8 rounded-md border border-border bg-background/60 px-1 text-xs" value={key.ease} aria-label={`Aim key ${index + 1} ease`} onChange={(e) => {
              const lockKeys = draft.lockKeys.slice();
              lockKeys[index] = { ...key, ease: e.target.value };
              set("lockKeys", lockKeys);
            }}>
              {EASES.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
        ))}
      </div>
      <div className="space-y-2 rounded-md border border-border/60 p-2">
        <p className="text-[11px] uppercase tracking-wide text-foreground/50">Exit and entry, optional</p>
        <p className="text-[11px] text-foreground/55">A name does not set a move. Carry writes the other shot's end speed into this start, then keeps your end pose and your zoom.</p>
        <Field label="Exit starts at frame" value={draft.exitFrom} onChange={(v) => set("exitFrom", v)} min={BOUNDS.frames[0]} max={BOUNDS.frames[1]} step={1} testId="crane-exit-from" />
        <label className="block space-y-1 text-[11px]">
          <span className="uppercase tracking-wide text-foreground/50">Exit name</span>
          <input className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs" value={draft.exitLabel} aria-label="Exit name" data-testid="crane-exit-label" placeholder="whip, push-through, pan-off, fly-past, or your own words" onChange={(e) => set("exitLabel", e.target.value)} />
        </label>
        <label className="block space-y-1 text-[11px]">
          <span className="uppercase tracking-wide text-foreground/50">Entry from shot</span>
          <select className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs" aria-label="Entry from shot" data-testid="crane-entry" value={draft.entryFromShot} onChange={(e) => set("entryFromShot", e.target.value)}>
            <option value="">None</option>
            {others.map((shot) => <option key={shot.id} value={shot.id}>Shot {shot.shot_number}</option>)}
          </select>
        </label>
        <Field label="Frames the carried speed runs" value={draft.entryFrames} onChange={(v) => set("entryFrames", v)} min={BOUNDS.frames[0]} max={BOUNDS.frames[1]} step={1} testId="crane-entry-frames" />
        <Button type="button" size="sm" variant="ghost" data-testid="crane-carry" onClick={() => {
          const other = others.find((shot) => shot.id === draft.entryFromShot);
          if (!other) {
            setNote("Pick the shot whose exit this one should follow.");
            return;
          }
          const carried = withCarriedEntry(parseCrane(other.crane_json).move, parseCrane(rawFrom(draft)).move);
          setDraft(draftFrom(carried));
          setNote(carried.carryReport ?? null);
        }}>
          Carry that exit into this start
        </Button>
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[11px] uppercase tracking-wide text-foreground/50">Keyframes</p>
          <Button type="button" size="sm" variant="ghost" onClick={() => set("keyframes", [...draft.keyframes, { ...EMPTY_KEY }])}>Add a keyframe</Button>
        </div>
        <p className="text-[11px] text-foreground/55">Two or more replace the single rise, push, side, tilt, and pan. The easing on a key is the easing into that key.</p>
        {draft.keyframes.map((key, index) => (
          <div key={index} className="grid grid-cols-4 gap-1" data-testid="crane-key">
            {(["frame", "rise", "push", "side", "tilt", "pan", "zoom", "depth"] as const).map((field) => (
              <input
                key={field}
                className="h-8 rounded-md border border-border bg-background/60 px-2 text-xs"
                value={key[field]}
                aria-label={`Keyframe ${index + 1} ${field}`}
                placeholder={field}
                onChange={(e) => {
                  const keyframes = draft.keyframes.slice();
                  keyframes[index] = { ...key, [field]: e.target.value };
                  set("keyframes", keyframes);
                }}
              />
            ))}
            <select
              className="h-8 rounded-md border border-border bg-background/60 px-1 text-xs"
              value={key.ease}
              aria-label={`Keyframe ${index + 1} easing`}
              onChange={(e) => {
                const keyframes = draft.keyframes.slice();
                keyframes[index] = { ...key, ease: e.target.value };
                set("keyframes", keyframes);
              }}
            >
              {EASES.map((ease: string) => (
                <option key={ease} value={ease}>{ease}</option>
              ))}
            </select>
            <Button type="button" size="sm" variant="ghost" onClick={() => set("keyframes", draft.keyframes.filter((_, i) => i !== index))}>Remove</Button>
          </div>
        ))}
      </div>
      {/* The camera the set is built with. Nothing here is filled in, and nothing here frames him. */}
      <div className="space-y-2 rounded-md border border-border/60 p-2" data-testid="crane-camera-group">
        <p className="text-[11px] uppercase tracking-wide text-foreground/50">Camera this shot was filmed with</p>
        <p className="text-[11px] leading-snug text-foreground/70" data-testid="crane-camera-summary">{cameraSummary(read.move)}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <NumberBox label="Camera row, rows of the 1080×1920 frame" value={draft.prow} onChange={(v) => set("prow", v)} testId="crane-prow" note="Needed. Camera 6547's terrace is 926. No row is filled in for you." />
          <NumberBox label="Focal length, pixels of the 1080-wide frame, optional" value={draft.cameraFocal} onChange={(v) => set("cameraFocal", v)} testId="crane-camera-focal" note="Empty is the set's own, 1564.45 (camera 6547)." />
          <NumberBox label="Lens height above the floor, metres, optional" value={draft.cameraHeight} onChange={(v) => set("cameraHeight", v)} testId="crane-camera-height" note="Empty is the set's own, 1 m." />
          <NumberBox label="Camera tilt, degrees below level, optional" value={draft.cameraTilt} onChange={(v) => set("cameraTilt", v)} testId="crane-camera-tilt" note="Empty is level. Negative looks up. This is the take's own camera, not the move's tilt." />
        </div>
        {read.move.prow == null && <p className="text-[11px] leading-snug text-foreground/80" data-testid="crane-camera-row-empty">{CAMERA_ROW_EMPTY}</p>}
        <p className="pt-1 text-[11px] uppercase tracking-wide text-foreground/50">His size, optional</p>
        <p className="text-[11px] leading-snug text-foreground/55">His whole card made larger or smaller about one point of the floor, so he stays on the same spot. All four numbers, or none. No floor point is assumed.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <NumberBox label="Scale (1 is his card as filmed)" value={draft.fgScale} onChange={(v) => set("fgScale", v)} testId="crane-fg-scale" />
          <NumberBox label="Floor point, metres right of the lens" value={draft.fgPivotX} onChange={(v) => set("fgPivotX", v)} testId="crane-fg-pivot-x" />
          <NumberBox label="Floor point, metres above the lens" value={draft.fgPivotY} onChange={(v) => set("fgPivotY", v)} testId="crane-fg-pivot-y" note="The floor is below the lens: minus the lens height on a level camera." />
          <NumberBox label="Floor point, metres toward the camera" value={draft.fgPivotZ} onChange={(v) => set("fgPivotZ", v)} testId="crane-fg-pivot-z" note="In front of the lens is negative." />
        </div>
        {hisSizeError(read.move) && <p className="text-[11px] leading-snug text-foreground/80" data-testid="crane-his-size-partial">{hisSizeError(read.move)}</p>}
      </div>
      <details className="text-[11px]">
        <summary className="cursor-pointer uppercase tracking-wide text-foreground/50">Advanced</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="uppercase tracking-wide text-foreground/50">Resampling</span>
            <select className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs" value={draft.interp} aria-label="Resampling" data-testid="crane-interp" onChange={(e) => set("interp", e.target.value)}>
              <option value="">Leave unset</option>
              <option value="Cubic">Cubic</option>
              <option value="Linear">Linear</option>
              <option value="Closest">Closest</option>
            </select>
          </label>
          <Field label="Soft edge on the set's outline (set pixels, empty = hard cut)" value={draft.softEdge} onChange={(v) => set("softEdge", v)} min={BOUNDS.soft_edge[0]} max={BOUNDS.soft_edge[1]} step={0.1} testId="crane-soft-edge" />
          <label className="block space-y-1 sm:col-span-2">
            <span className="uppercase tracking-wide text-foreground/50">Card picture, under the Studio root</span>
            <input className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs" value={draft.cards} aria-label="Card picture, under the Studio root" data-testid="crane-cards" onChange={(e) => set("cards", e.target.value)} />
          </label>
          <Field label="How far the card is" value={draft.cardsDistance} onChange={(v) => set("cardsDistance", v)} min={BOUNDS.cards_distance[0]} max={BOUNDS.cards_distance[1]} step={0.01} testId="crane-cards-distance" />
        </div>
      </details>
      {others.length > 0 && (
        <label className="block space-y-1 text-[11px]">
          <span className="uppercase tracking-wide text-foreground/50">Copy the move from another shot</span>
          <select className="h-8 w-full rounded-md border border-border bg-background/60 px-2 text-xs" aria-label="Copy the move from another shot" data-testid="crane-copy" defaultValue="" onChange={(e) => void copyFrom(e.target.value)}>
            <option value="">Choose a shot</option>
            {others.map((shot) => (
              <option key={shot.id} value={shot.id}>Shot {shot.shot_number}</option>
            ))}
          </select>
        </label>
      )}
      <p className="text-[11px] text-foreground/60">Expected cost $0. This is a local render. The file comes back as a silent review draft, not the selected take.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={sending} onClick={() => void save()} data-testid="crane-save">Save on this shot</Button>
        <Button type="button" size="sm" variant="outline" disabled={sending} onClick={() => void queue(true)} data-testid="crane-preview">{sending ? "Queuing…" : "Preview · $0"}</Button>
        <Button type="button" size="sm" variant="outline" disabled={sending} onClick={() => void queue(false)} data-testid="crane-render">{sending ? "Queuing…" : "Full render · $0"}</Button>
      </div>
      {note && <p className="text-[11px] text-foreground/70" data-testid="crane-note">{note}</p>}
      {clip && <ClipWithSong src={clip} songUrl={songUrl} songStart={songStart} testId="crane-clip" />}
    </div>
  );
}
