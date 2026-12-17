import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import type { GeneratedAudio } from "@/lib/audio/elevenlabs";
import { cn } from "@/lib/utils";
import {
  MAX_DUCK_DB,
  MAX_GAIN_DB,
  MIN_GAIN_DB,
  durationSeconds,
  gainDbOf,
  songDuckDbOf,
  soundClips,
  type EditClip,
  type EditSequence,
} from "../../../supabase/functions/edit-render/model";

const KIND = { A3: "Voiceover", A4: "Sound effect" } as Record<string, string>;
const isLocked = (seq: EditSequence, c: EditClip) => seq.locked === true || c.locked === true;

/** A number that is applied on Enter or when the field is left, not while it is being typed. */
function NumberField({
  label,
  value,
  min,
  max,
  step,
  disabled,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  onCommit: (v: number) => void;
}) {
  const shown = String(Math.round(value * 100) / 100);
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const apply = () => {
    const v = Number(draft);
    if (draft.trim() === "" || !Number.isFinite(v) || draft === shown) setDraft(shown);
    else onCommit(Math.min(max, Math.max(min, v)));
  };
  return (
    <label className="flex flex-col gap-0.5 text-[10px] text-muted-foreground">
      {label}
      <input
        type="number"
        className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground disabled:opacity-50"
        value={draft}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === "Enter") apply();
        }}
      />
    </label>
  );
}

/** Place a saved voiceover or sound effect in the cut, and set when it starts, how loud it is, and the song under it. */
export function SoundPanel({
  projectId,
  sequence,
  saved,
  playhead,
  onPlace,
  onChange,
  onRemove,
}: {
  projectId: string;
  sequence: EditSequence;
  saved: GeneratedAudio[];
  playhead: number;
  /** Resolves to why it was not placed, or null. */
  onPlace: (a: GeneratedAudio) => Promise<string | null>;
  onChange: (id: string, change: { start?: number; gainDb?: number; songDuckDb?: number }) => void;
  onRemove: (id: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const placed = soundClips(sequence);
  const cut = durationSeconds(sequence);
  const pastEnd = playhead >= cut;

  return (
    <div className="rounded-xl border border-border bg-card" data-testid="sound-panel">
      <div className="border-b border-border px-3 py-2">
        <h2 className="font-display text-sm font-semibold text-foreground">Voiceover & FX</h2>
        <p className="text-[11px] text-muted-foreground">
          {sequence.locked
            ? "This cut is locked, so its sounds cannot be changed."
            : "Plays over the song in the preview, the export and the Premiere file. The song does not move."}
        </p>
      </div>
      <div className="max-h-[420px] space-y-3 overflow-y-auto p-2">
        {placed.map((c) => {
          const locked = isLocked(sequence, c);
          return (
            <div
              key={c.id}
              className="space-y-2 rounded-lg border border-border/70 p-2"
              data-testid="placed-sound"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 truncate text-xs text-foreground" title={c.name}>
                  {KIND[c.track]}: {c.name}
                </p>
                <Button size="sm" variant="ghost" disabled={locked} onClick={() => onRemove(c.id)}>
                  Remove
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <NumberField
                  label="Starts at (s)"
                  value={c.timelineIn}
                  min={0}
                  max={Math.max(0, cut - 1 / sequence.fps)}
                  step={0.1}
                  disabled={locked}
                  onCommit={(start) => onChange(c.id, { start })}
                />
                <NumberField
                  label="Level (dB)"
                  value={gainDbOf(c)}
                  min={MIN_GAIN_DB}
                  max={MAX_GAIN_DB}
                  step={1}
                  disabled={locked}
                  onCommit={(gainDb) => onChange(c.id, { gainDb })}
                />
                <NumberField
                  label="Lower song (dB)"
                  value={songDuckDbOf(c)}
                  min={0}
                  max={MAX_DUCK_DB}
                  step={1}
                  disabled={locked}
                  onCommit={(songDuckDb) => onChange(c.id, { songDuckDb })}
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={locked || pastEnd}
                onClick={() => onChange(c.id, { start: playhead })}
              >
                Start at playhead
              </Button>
              {c.timelineOut > cut + 1 / sequence.fps && (
                <p className="text-[11px] text-amber-200">
                  Runs {(c.timelineOut - cut).toFixed(1)} s past the end of the cut and is cut off
                  there.
                </p>
              )}
            </div>
          );
        })}

        {saved.length === 0 ? (
          <p className="px-1 text-xs text-muted-foreground">
            No saved voiceovers or effects yet.{" "}
            <Link to="/projects/$id/voiceover" params={{ id: projectId }} className="underline">
              Make one
            </Link>
          </p>
        ) : (
          <ul className="space-y-1">
            {saved.map((a) => (
              <li key={a.asset.id} className="flex items-center justify-between gap-2 px-1">
                <span
                  className="min-w-0 truncate text-xs text-muted-foreground"
                  title={a.text || a.label}
                >
                  {a.label}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  aria-label={`Place ${a.label} at the playhead`}
                  disabled={sequence.locked === true || pastEnd || busy !== null}
                  onClick={() => {
                    setBusy(a.asset.id);
                    setNote(null);
                    onPlace(a)
                      .then(setNote, (e) =>
                        setNote(e instanceof Error ? e.message : "It was not placed."),
                      )
                      .finally(() => setBusy(null));
                  }}
                >
                  {busy === a.asset.id ? "Placing…" : "Place at playhead"}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {note && (
          <p className="px-1 text-xs text-destructive" role="alert">
            {note}
          </p>
        )}
      </div>
    </div>
  );
}

/** The placed sounds under the song. Drag one to move it; click one to go to its start. */
export function SoundLane({
  sequence,
  pxPerSecond,
  playhead,
  onSeek,
  onMove,
}: {
  sequence: EditSequence;
  pxPerSecond: number;
  playhead: number;
  onSeek: (t: number) => void;
  onMove: (id: string, start: number) => void;
}) {
  const drag = useRef<{ id: string; x: number; from: number; last: number; moved: boolean } | null>(
    null,
  );
  const sounds = soundClips(sequence);
  if (!sounds.length) return null;
  const cut = durationSeconds(sequence);
  const tracks = (["A3", "A4"] as const).filter((t) => sounds.some((c) => c.track === t));
  return (
    <div
      className="my-1 space-y-1"
      style={{ width: Math.max(320, cut * pxPerSecond) }}
      data-testid="sound-lane"
    >
      {tracks.map((track) => (
        <div
          key={track}
          className="relative h-7 overflow-hidden rounded-md border border-border bg-[#101417]"
        >
          {sounds
            .filter((c) => c.track === track)
            .map((c) => (
              <button
                key={c.id}
                type="button"
                title={`${KIND[c.track]}: ${c.name}`}
                className={cn(
                  "absolute inset-y-0.5 touch-none truncate rounded px-1.5 text-left text-[10px] text-white",
                  track === "A3" ? "bg-primary/60" : "bg-generation/60",
                  isLocked(sequence, c) ? "cursor-default" : "cursor-grab",
                )}
                style={{
                  left: c.timelineIn * pxPerSecond,
                  width: Math.max(8, (c.timelineOut - c.timelineIn) * pxPerSecond),
                }}
                data-testid="sound-clip"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  drag.current = {
                    id: c.id,
                    x: e.clientX,
                    from: c.timelineIn,
                    last: c.timelineIn,
                    moved: false,
                  };
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (!d || d.id !== c.id || isLocked(sequence, c)) return;
                  const frame = Math.round(
                    (d.from + (e.clientX - d.x) / pxPerSecond) * sequence.fps,
                  );
                  const last = Math.round(cut * sequence.fps) - 1;
                  const start = Math.min(last, Math.max(0, frame)) / sequence.fps;
                  if (Math.abs(start - d.last) < 1e-6) return;
                  drag.current = { ...d, last: start, moved: true };
                  onMove(c.id, start);
                }}
                onPointerUp={() => {
                  if (drag.current && !drag.current.moved) onSeek(c.timelineIn);
                  drag.current = null;
                }}
                onPointerCancel={() => {
                  drag.current = null;
                }}
              >
                {c.name}
              </button>
            ))}
          <div
            className="pointer-events-none absolute top-0 h-full w-0.5 bg-primary"
            style={{ left: playhead * pxPerSecond }}
          />
        </div>
      ))}
    </div>
  );
}
