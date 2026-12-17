// Voiceovers and sound effects placed in a cut. Pure: no Deno, no network, no provider calls.
//
// A placed sound is an edit_clips row on its own track: A3 for a voiceover, A4 for a sound effect. A1 and A2 stay the
// song. A sound never moves the song, never changes the cut's length (what runs past the end is cut off), and plays at
// speed 1. `gainDb` is its level. `songDuckDb` is how many dB the song is lowered while it plays; 0 leaves the song be.
//
// The song's level at a moment is written once (songGainAt) and once as an ffmpeg expression (songGainExpression); a
// test holds the two together, so the preview and the render lower the song by the same amount at the same time.

import type { EditClip, EditSequence } from "./editModel.ts";

export const SOUND_TRACKS = ["A3", "A4"] as const;
export type SoundTrack = (typeof SOUND_TRACKS)[number];
export type SoundKind = "voiceover" | "sound_effect";
export const SOUND_TRACK_OF: Record<SoundKind, SoundTrack> = {
  voiceover: "A3",
  sound_effect: "A4",
};

/** The same ranges are check constraints on edit_clips. */
export const MIN_GAIN_DB = -60;
export const MAX_GAIN_DB = 12;
export const MAX_DUCK_DB = 40;
/** The song goes down over this long before a sound starts, and comes back over this long after it ends. */
export const DUCK_RAMP_SECONDS = 0.2;
export const MIX_SAMPLE_RATE = 48000;

/** What a render worker says when it can mix placed sounds. A cut that has some is handed only to one that says so. */
export const SOUND_CLIPS_CAN = "sound_clips";

export function isSoundTrack(track: string): track is SoundTrack {
  return (SOUND_TRACKS as readonly string[]).includes(track);
}

/** Every placed sound that is switched on, in the order it plays. */
export function soundClips(seq: Pick<EditSequence, "clips">): EditClip[] {
  return seq.clips
    .filter((c) => isSoundTrack(c.track) && c.enabled)
    .sort((a, b) => a.timelineIn - b.timelineIn || a.order - b.order);
}

export const dbToGain = (db: number): number => Math.pow(10, db / 20);
export const gainDbOf = (c: EditClip): number => c.gainDb ?? 0;
export const songDuckDbOf = (c: EditClip): number => c.songDuckDb ?? 0;

/** What is wrong with a placed sound, or null. */
export function soundProblem(c: EditClip): string | null {
  if (!isSoundTrack(c.track)) return null;
  const gain = gainDbOf(c);
  const duck = songDuckDbOf(c);
  if (!c.assetId) return `${c.name}: a placed sound needs its file`;
  if (c.speed !== 1) return `${c.name}: a placed sound plays at speed 1`;
  if (!(c.timelineIn >= 0)) return `${c.name}: a placed sound starts at 0 or later`;
  if (!(gain >= MIN_GAIN_DB && gain <= MAX_GAIN_DB))
    return `${c.name}: its level is ${MIN_GAIN_DB} to ${MAX_GAIN_DB} dB`;
  if (!(duck >= 0 && duck <= MAX_DUCK_DB))
    return `${c.name}: the song is lowered by 0 to ${MAX_DUCK_DB} dB`;
  return null;
}

// ---------------------------------------------------------------------------------------------------------- edits

const toFrame = (seconds: number, fps: number) => Math.round(seconds * fps);

/** Placed at a frame, its whole length kept. The end is rounded up to a frame so its last word is not clipped. */
function placedAt(c: EditClip, start: number, fps: number): EditClip {
  const inFrame = Math.max(0, toFrame(start, fps));
  const outFrame = Math.max(
    inFrame + 1,
    inFrame + Math.ceil((c.sourceOut - c.sourceIn) * fps - 1e-6),
  );
  return {
    ...c,
    timelineIn: inFrame / fps,
    timelineOut: outFrame / fps,
    timelineInFrame: inFrame,
    timelineOutFrame: outFrame,
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A locked cut, or a locked clip, is handed back as it was: these three never change one. */
export function addSound(
  seq: EditSequence,
  sound: {
    id?: string;
    kind: SoundKind;
    assetId: string;
    name: string;
    fileName: string;
    durationSeconds: number;
    start: number;
    gainDb?: number;
    songDuckDb?: number;
  },
): EditSequence {
  if (seq.locked || !(sound.durationSeconds > 0)) return seq;
  const track = SOUND_TRACK_OF[sound.kind];
  const base: EditClip = {
    id: sound.id ?? crypto.randomUUID(),
    track,
    order: 1 + seq.clips.reduce((top, c) => (c.track === track ? Math.max(top, c.order) : top), 0),
    shotId: null,
    shotKey: null,
    assetId: sound.assetId,
    name: sound.name,
    fileName: sound.fileName,
    sourceIn: 0,
    sourceOut: sound.durationSeconds,
    timelineIn: 0,
    timelineOut: sound.durationSeconds,
    speed: 1,
    transition: "cut",
    transitionSeconds: 0,
    labelColor: null,
    placeholder: false,
    comment: "",
    enabled: true,
    mediaDuration: sound.durationSeconds,
    mouth: null,
    gainDb: clamp(sound.gainDb ?? 0, MIN_GAIN_DB, MAX_GAIN_DB),
    songDuckDb: clamp(sound.songDuckDb ?? 0, 0, MAX_DUCK_DB),
  };
  return { ...seq, clips: [...seq.clips, placedAt(base, sound.start, seq.fps)] };
}

export function updateSound(
  seq: EditSequence,
  id: string,
  change: { start?: number; gainDb?: number; songDuckDb?: number },
): EditSequence {
  const target = seq.clips.find((c) => c.id === id);
  if (!target || !isSoundTrack(target.track) || seq.locked || target.locked) return seq;
  if (Object.values(change).some((v) => v !== undefined && !Number.isFinite(v))) return seq;
  let next = target;
  if (change.start !== undefined) next = placedAt(next, change.start, seq.fps);
  if (change.gainDb !== undefined)
    next = { ...next, gainDb: clamp(change.gainDb, MIN_GAIN_DB, MAX_GAIN_DB) };
  if (change.songDuckDb !== undefined)
    next = { ...next, songDuckDb: clamp(change.songDuckDb, 0, MAX_DUCK_DB) };
  return { ...seq, clips: seq.clips.map((c) => (c.id === id ? next : c)) };
}

export function removeSound(seq: EditSequence, id: string): EditSequence {
  const target = seq.clips.find((c) => c.id === id);
  if (!target || !isSoundTrack(target.track) || seq.locked || target.locked) return seq;
  return { ...seq, clips: seq.clips.filter((c) => c.id !== id) };
}

/** What is heard of the placed sounds, so two versions of a cut can be compared. Row order does not matter. */
export function soundFingerprint(clips: readonly EditClip[]): string {
  return JSON.stringify(
    clips
      .filter((c) => isSoundTrack(c.track))
      .map((c) => [
        c.id,
        c.track,
        c.assetId,
        c.sourceIn,
        c.sourceOut,
        c.timelineIn,
        c.timelineOut,
        gainDbOf(c),
        songDuckDbOf(c),
        c.enabled,
      ])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
}

/** A locked cut keeps the sounds it was locked with. */
export function lockedSoundReason(
  stored: { locked?: boolean; clips: readonly EditClip[] } | null,
  next: { clips: readonly EditClip[] },
  unlock = false,
): string | null {
  if (!stored?.locked || unlock) return null;
  return soundFingerprint(stored.clips) === soundFingerprint(next.clips)
    ? null
    : "This cut is locked: its voiceovers and sound effects cannot be changed.";
}

// ----------------------------------------------------------------------------------------------------- song level

type Dip = { from: number; to: number; gain: number };

function dips(seq: Pick<EditSequence, "clips">, cutSeconds: number): Dip[] {
  return soundClips(seq)
    .filter((c) => songDuckDbOf(c) > 0 && c.timelineIn < cutSeconds)
    .map((c) => ({ from: c.timelineIn, to: c.timelineOut, gain: dbToGain(-songDuckDbOf(c)) }));
}

/** The song's level at a timeline time, 1 = untouched. Where two sounds overlap the lower level holds; they do not add. */
export function songGainAt(
  seq: Pick<EditSequence, "clips">,
  cutSeconds: number,
  t: number,
): number {
  return dips(seq, cutSeconds).reduce((level, d) => {
    const depth = clamp(
      Math.min(t - d.from + DUCK_RAMP_SECONDS, d.to + DUCK_RAMP_SECONDS - t) / DUCK_RAMP_SECONDS,
      0,
      1,
    );
    return Math.min(level, 1 - (1 - d.gain) * depth);
  }, 1);
}

/** songGainAt as an ffmpeg volume expression in `t`, or null when nothing lowers the song. */
export function songGainExpression(
  seq: Pick<EditSequence, "clips">,
  cutSeconds: number,
): string | null {
  const n = (v: number) => v.toFixed(6);
  const each = dips(seq, cutSeconds).map(
    (d) =>
      `(1-${n(1 - d.gain)}*clip(min(t-${n(d.from - DUCK_RAMP_SECONDS)},${n(d.to + DUCK_RAMP_SECONDS)}-t)/${n(DUCK_RAMP_SECONDS)},0,1))`,
  );
  // paired up rather than nested end to end: ffmpeg limits how deep an expression may go
  const lowest = (list: string[]): string =>
    list.length === 1
      ? list[0]!
      : `min(${lowest(list.slice(0, list.length >> 1))},${lowest(list.slice(list.length >> 1))})`;
  return each.length ? lowest(each).replace(/t--/g, "t+") : null;
}

/** The song's level as keyframes on the cut's frames, for the Premiere XML. Empty when nothing lowers it. */
export function songGainKeyframes(
  seq: Pick<EditSequence, "clips">,
  cutSeconds: number,
  fps: number,
): { frame: number; gain: number }[] {
  const list = dips(seq, cutSeconds);
  if (!list.length) return [];
  const last = toFrame(cutSeconds, fps);
  const times = list.flatMap((d) => [
    d.from - DUCK_RAMP_SECONDS,
    d.from,
    d.to,
    d.to + DUCK_RAMP_SECONDS,
  ]);
  const frames = [...new Set([0, last, ...times.map((t) => clamp(toFrame(t, fps), 0, last))])];
  return frames
    .sort((a, b) => a - b)
    .map((frame) => ({ frame, gain: songGainAt(seq, cutSeconds, frame / fps) }));
}

// -------------------------------------------------------------------------------------------------------- render

const seconds = (v: number) => (Math.floor(v * 1e6 + 1e-4) / 1e6).toFixed(6);

/**
 * The filters that lay sounds over the song. `song` is the song's own chain up to its label, unchanged from a cut with
 * no sounds. The mix adds the files as they are (no automatic levelling); the limiter acts only on peaks over full scale.
 */
export function mixChains(
  seq: Pick<EditSequence, "clips">,
  cutSeconds: number,
  song: string,
  sounds: readonly { clip: EditClip; input: number; sourceEnd: number }[],
): string[] {
  // A mono file goes to both sides at its own level, as a browser plays it; a stereo file passes through as it is.
  // (ffmpeg's own mono-to-stereo puts each side 3 dB down.)
  const format = `aresample=${MIX_SAMPLE_RATE},aformat=sample_fmts=fltp,pan=stereo|FL=FL+FC|FR=FR+FC`;
  const level = songGainExpression(seq, cutSeconds);
  return [
    `${song},${format}${level ? `,asetnsamples=n=240:p=0,volume=volume='${level}':eval=frame` : ""},apad=whole_dur=${seconds(cutSeconds)}[song]`,
    ...sounds.map(
      ({ clip, input, sourceEnd }, i) =>
        `[${input}:a]atrim=start=${seconds(clip.sourceIn)}:end=${seconds(sourceEnd)},asetpts=PTS-STARTPTS,${format},volume=${gainDbOf(clip).toFixed(3)}dB,adelay=delays=${Math.round(clip.timelineIn * MIX_SAMPLE_RATE)}S:all=1[s${i}]`,
    ),
    `[song]${sounds.map((_, i) => `[s${i}]`).join("")}amix=inputs=${sounds.length + 1}:duration=first:normalize=0,alimiter=limit=1:level=0:latency=1[a]`,
  ];
}
