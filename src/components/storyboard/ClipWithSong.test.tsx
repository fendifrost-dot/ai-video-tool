import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClipWithSong, songTimeFor } from "./ClipWithSong";

describe("songTimeFor", () => {
  it("adds the clip's clock to the shot's start on the song", () => {
    expect(songTimeFor(24.9, 0)).toBeCloseTo(24.9);
    expect(songTimeFor(24.9, 3.5)).toBeCloseTo(28.4);
  });
  it("never goes before the start of the song and survives a bad number", () => {
    expect(songTimeFor(-2, 0.5)).toBe(0);
    expect(songTimeFor(Number.NaN, 1)).toBe(1);
  });
});

describe("a silent draft with the song under it", () => {
  let play: ReturnType<typeof vi.fn>;
  let pause: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    play = vi.fn(async () => undefined);
    pause = vi.fn();
    vi.spyOn(window.HTMLMediaElement.prototype, "play").mockImplementation(play as never);
    vi.spyOn(window.HTMLMediaElement.prototype, "pause").mockImplementation(pause as never);
  });
  afterEach(() => vi.restoreAllMocks());

  it("starts the song at the shot's own place and stops it with the picture", () => {
    render(<ClipWithSong src="clip.mp4" songUrl="song.mp3" songStart={24.9} testId="crane-clip" />);
    const video = screen.getByTestId("crane-clip") as HTMLVideoElement;
    const song = screen.getByTestId("crane-clip-song") as HTMLAudioElement;
    video.currentTime = 2;
    fireEvent.play(video);
    expect(song.currentTime).toBeCloseTo(26.9);
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.pause(video);
    expect(pause).toHaveBeenCalled();
  });

  it("follows a seek, and leaves a song that is already in place alone", () => {
    render(<ClipWithSong src="clip.mp4" songUrl="song.mp3" songStart={10} testId="crane-clip" />);
    const video = screen.getByTestId("crane-clip") as HTMLVideoElement;
    const song = screen.getByTestId("crane-clip-song") as HTMLAudioElement;
    video.currentTime = 5;
    fireEvent.seeked(video);
    expect(song.currentTime).toBeCloseTo(15);
    // a seek while paused moves the song and stays silent
    expect(play).not.toHaveBeenCalled();
    song.currentTime = 15.05;
    fireEvent.timeUpdate(video);
    expect(song.currentTime).toBeCloseTo(15.05);
  });

  it("pulls a drifted song back, and runs it at the picture's speed", () => {
    render(<ClipWithSong src="clip.mp4" songUrl="song.mp3" songStart={10} testId="crane-clip" />);
    const video = screen.getByTestId("crane-clip") as HTMLVideoElement;
    const song = screen.getByTestId("crane-clip-song") as HTMLAudioElement;
    video.currentTime = 4;
    song.currentTime = 14.5;
    fireEvent.timeUpdate(video);
    expect(song.currentTime).toBeCloseTo(14);
    video.playbackRate = 0.5;
    fireEvent.rateChange(video);
    expect(song.playbackRate).toBe(0.5);
  });

  it("is the plain silent clip when there is no song", () => {
    render(<ClipWithSong src="clip.mp4" testId="crane-clip" />);
    expect(screen.queryByTestId("crane-clip-song")).toBeNull();
    expect(screen.getByTestId("crane-clip-song-note").textContent).toMatch(/Silent/);
    fireEvent.play(screen.getByTestId("crane-clip"));
    expect(play).not.toHaveBeenCalled();
  });
});
