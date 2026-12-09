import { useRef } from "react";

/** Where the song should be while a silent draft of a shot is at `clipSeconds`. */
export function songTimeFor(songStart: number, clipSeconds: number): number {
  const start = Number.isFinite(songStart) ? songStart : 0;
  const at = Number.isFinite(clipSeconds) ? clipSeconds : 0;
  return Math.max(0, start + at);
}

/** The song may run this far from the picture before it is put back. Under a frame at 24 fps is not heard. */
const DRIFT_SECONDS = 0.12;

/**
 * A silent review draft, played with the song's own stretch under it.
 * The file is not changed and the song is not re-encoded: the player runs the song beside the picture.
 * Without a song address it is the plain silent clip.
 */
export function ClipWithSong({
  src,
  songUrl,
  songStart,
  testId,
}: {
  src: string;
  songUrl?: string;
  songStart?: number;
  testId: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const withSong = !!songUrl && typeof songStart === "number" && Number.isFinite(songStart);

  function place() {
    const v = video.current;
    const a = audio.current;
    if (!v || !a || !withSong) return;
    // A seek still in flight reports its target; moving it again would chase it.
    if (a.seeking) return;
    const want = songTimeFor(songStart as number, v.currentTime);
    if (Math.abs(a.currentTime - want) > DRIFT_SECONDS) a.currentTime = want;
  }

  function matchSound() {
    const v = video.current;
    const a = audio.current;
    if (!v || !a) return;
    a.volume = v.volume;
    a.muted = v.muted;
    // Half speed on the picture is half speed on the song, or it would be pulled back four times a second.
    a.playbackRate = v.playbackRate;
  }

  function start() {
    const v = video.current;
    const a = audio.current;
    if (!v || !a || !withSong) return;
    const want = songTimeFor(songStart as number, v.currentTime);
    // Play and playing both land here. A song already in place is left alone, so it does not stutter.
    if (!a.seeking && Math.abs(a.currentTime - want) > 0.03) a.currentTime = want;
    matchSound();
    // A browser may refuse sound before a click. The picture still plays.
    void Promise.resolve(a.play()).catch(() => undefined);
  }

  function stop() {
    audio.current?.pause();
  }

  return (
    <div className="space-y-1">
      <video
        ref={video}
        className="w-full rounded-md"
        src={src}
        controls
        data-testid={testId}
        onPlay={start}
        onPause={stop}
        onEnded={stop}
        onWaiting={stop}
        onPlaying={start}
        onSeeked={place}
        onTimeUpdate={place}
        onVolumeChange={matchSound}
        onRateChange={matchSound}
      />
      {withSong && (
        <audio ref={audio} src={songUrl} preload="auto" data-testid={`${testId}-song`} />
      )}
      <p className="text-[11px] text-foreground/55" data-testid={`${testId}-song-note`}>
        {withSong
          ? "Plays with the song's own stretch for this shot. The file itself is silent and the song is not changed."
          : "Silent. Upload the song in Setup to hear it under this draft."}
      </p>
    </div>
  );
}
